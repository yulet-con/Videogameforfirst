import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  ALL_ZONE_IDS,
  COIN_SPAWNS,
  EXIT_GATE_POS,
  INITIAL_LASERS,
  PLAYER_RADIUS,
  POLICE_PATROL_WAYPOINTS,
  POLICE_SPAWNS,
  PRISONER_SPAWNS,
  ROOM_OBJECTIVES,
  SEARCHLIGHTS,
  ZONES,
  getZoneAt,
  hasLineOfSight,
  isInsideHazardWire,
  resolveCollisions,
} from './src/game/prisonMap.ts';
import {
  SHOP_ITEMS,
  type ClientInput,
  type ClientMessage,
  type CoinItem,
  type GameEvent,
  type KeyState,
  type LaserGate,
  type MatchSnapshot,
  type PlayerSnapshot,
  type Role,
  type RoomObjectiveState,
  type ServerMessage,
  type ShopItemId,
  type ZoneId,
} from './src/game/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const TICK_RATE = 20; // Hz
const TICK_DT = 1 / TICK_RATE;
const MATCH_DURATION = 420; // 7 minutes for longer tactical matches
const TARGET_POLICE_COUNT = 5;
const LASER_WARNING_SEC = 0.9;

interface PlayerState extends PlayerSnapshot {
  ws: WebSocket | null;
  vy: number;
  input: ClientInput;
  botWaypointIdx: number;
  botPatrolIdx: number;
  botTargetZone: ZoneId | null;
  botDecisionTimer: number;
  lastWireDamageAt: number;
  lastLaserDamageAt: number;
  lastLightDamageAt: number;
  lastSeenBy: number;
  hitFlashUntil: number;
}

interface RoomState {
  id: string;
  phase: 'lobby' | 'playing' | 'ended';
  winner: 'prisoners' | 'police' | null;
  winReason: string;
  timeRemaining: number;
  elapsed: number;
  gateOpen: boolean;
  key: KeyState;
  roomObjectives: RoomObjectiveState[];
  players: Map<string, PlayerState>;
  coins: CoinItem[];
  lasers: LaserGate[];
  searchlights: { id: string; originX: number; originZ: number; radius: number; sweepDist: number; speed: number; phase: number; spotX: number; spotZ: number }[];
  events: GameEvent[];
  nextEventId: number;
  lastHumanSeenAt: number;
  policeTotalCount: number;
}

const rooms = new Map<string, RoomState>();
const socketMeta = new WeakMap<WebSocket, { roomId: string; playerId: string }>();

function sanitizeRoomId(raw: string): string {
  const cleaned = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return cleaned || 'BLOQ';
}

function sanitizeName(raw: string): string {
  const cleaned = String(raw || '').trim().replace(/[<>]/g, '').slice(0, 16);
  return cleaned || 'Jugador';
}

function randomId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function pushEvent(
  room: RoomState,
  type: GameEvent['type'],
  text: string,
  x?: number,
  z?: number
) {
  room.events.push({
    id: room.nextEventId++,
    type,
    text,
    x,
    z,
    timestamp: Date.now(),
  });
  if (room.events.length > 18) {
    room.events.splice(0, room.events.length - 18);
  }
}

function createRoom(roomId: string): RoomState {
  const room: RoomState = {
    id: roomId,
    phase: 'lobby',
    winner: null,
    winReason: '',
    timeRemaining: MATCH_DURATION,
    elapsed: 0,
    gateOpen: false,
    key: { status: 'carried_by_police', carrierId: null, x: 0, z: -20 },
    roomObjectives: ROOM_OBJECTIVES.map((o) => ({ ...o, completed: false, progress: 0 })),
    players: new Map(),
    coins: COIN_SPAWNS.map((c) => ({ ...c, active: true, respawnAt: 0 })),
    lasers: INITIAL_LASERS.map((l) => ({ ...l })),
    searchlights: SEARCHLIGHTS.map((s) => ({ ...s })),
    events: [],
    nextEventId: 1,
    lastHumanSeenAt: Date.now(),
    policeTotalCount: TARGET_POLICE_COUNT,
  };
  rooms.set(roomId, room);
  return room;
}

function makeDefaultInput(): ClientInput {
  return { moveX: 0, moveZ: 0, yaw: 0, sprint: false, crouching: false, jump: false, attack: false };
}

function createPlayerState(
  id: string,
  name: string,
  role: Role,
  ws: WebSocket | null,
  isBot: boolean,
  spawnX: number,
  spawnZ: number,
  isCommander: boolean = false
): PlayerState {
  const maxHp = role === 'police' ? (isCommander ? 150 : 95) : 200;
  const maxShield = role === 'police' ? (isCommander ? 25 : 10) : 0;
  const startZone = getZoneAt(spawnX, spawnZ);
  return {
    id,
    name,
    role,
    isBot,
    isCommander,
    ws,
    x: spawnX,
    y: 0,
    z: spawnZ,
    vy: 0,
    yaw: role === 'prisoner' ? 0 : Math.PI,
    speed: 0,
    hp: maxHp,
    maxHp,
    shield: maxShield,
    maxShield,
    alive: true,
    coins: role === 'prisoner' ? 25 : 25,
    hasKey: false,
    visitedZones: role === 'prisoner' && startZone ? [startZone] : [],
    attackCooldown: 0,
    attackAnim: 0,
    stunnedUntil: 0,
    stealthUntil: 0,
    boostUntil: 0,
    detectedByLight: false,
    crouching: false,
    weaponLevel: 1,
    hasBoots: false,
    empCharges: 0,
    cutterCharges: 0,
    stealthCharges: 0,
    boostCharges: 0,
    medkitCharges: 0,
    kills: 0,
    input: makeDefaultInput(),
    botWaypointIdx: 0,
    botPatrolIdx: 0,
    botTargetZone: null,
    botDecisionTimer: 0,
    lastWireDamageAt: 0,
    lastLaserDamageAt: 0,
    lastLightDamageAt: 0,
    lastSeenBy: 0,
    hitFlashUntil: 0,
  };
}

function startMatch(room: RoomState) {
  // Remove previous bots
  for (const [id, p] of room.players) {
    if (p.isBot) room.players.delete(id);
  }

  room.phase = 'playing';
  room.winner = null;
  room.winReason = '';
  room.timeRemaining = MATCH_DURATION;
  room.elapsed = 0;
  room.gateOpen = false;
  room.events = [];
  room.coins = COIN_SPAWNS.map((c) => ({ ...c, active: true, respawnAt: 0 }));
  room.lasers = INITIAL_LASERS.map((l) => ({ ...l, disabledUntil: 0 }));
  room.roomObjectives = ROOM_OBJECTIVES.map((o) => ({ ...o, completed: false, progress: 0 }));

  const humanPrisoners: PlayerState[] = [];
  const humanPolice: PlayerState[] = [];
  for (const p of room.players.values()) {
    if (p.role === 'prisoner') humanPrisoners.push(p);
    else humanPolice.push(p);
  }

  // Spawn human prisoners
  humanPrisoners.forEach((p, idx) => {
    const sp = PRISONER_SPAWNS[idx % PRISONER_SPAWNS.length];
    Object.assign(p, createPlayerState(p.id, p.name, 'prisoner', p.ws, false, sp.x, sp.z, false));
  });

  // Spawn human police
  humanPolice.forEach((p, idx) => {
    const sp = POLICE_SPAWNS[idx % POLICE_SPAWNS.length];
    const isCmd = idx === 0;
    Object.assign(p, createPlayerState(p.id, p.name, 'police', p.ws, false, sp.x, sp.z, isCmd));
  });

  // Fill remaining Police slots with AI bots up to TARGET_POLICE_COUNT
  const policeNames = ['Comandante Vega', 'Oficial Reyes', 'Oficial Mora', 'Oficial Cruz', 'Oficial Silva'];
  const neededPolice = Math.max(0, TARGET_POLICE_COUNT - humanPolice.length);
  for (let i = 0; i < neededPolice; i++) {
    const slotIdx = humanPolice.length + i;
    const isCmd = humanPolice.length === 0 && i === 0;
    const sp = POLICE_SPAWNS[slotIdx % POLICE_SPAWNS.length];
    const bot = createPlayerState(
      randomId('bot_pol'),
      isCmd ? 'Comandante Vega' : policeNames[slotIdx % policeNames.length],
      'police',
      null,
      true,
      sp.x,
      sp.z,
      isCmd
    );
    bot.botPatrolIdx = slotIdx % POLICE_PATROL_WAYPOINTS.length;
    room.players.set(bot.id, bot);
  }

  // Ensure at least 1 Prisoner AI ally when solo so the breakout feels lively
  if (humanPrisoners.length === 0) {
    const bot = createPlayerState(randomId('bot_pri'), 'Reo #402', 'prisoner', null, true, PRISONER_SPAWNS[0].x, PRISONER_SPAWNS[0].z);
    room.players.set(bot.id, bot);
  } else if (humanPrisoners.length === 1 && humanPolice.length === 0) {
    const ally = createPlayerState(randomId('bot_pri'), 'Reo #718', 'prisoner', null, true, PRISONER_SPAWNS[1].x, PRISONER_SPAWNS[1].z);
    room.players.set(ally.id, ally);
  }

  // Set key carrier to the commander police officer
  let commander: PlayerState | null = null;
  let policeCount = 0;
  for (const p of room.players.values()) {
    if (p.role === 'police') {
      policeCount++;
      if (p.isCommander) commander = p;
    }
  }
  room.policeTotalCount = policeCount;
  room.key = {
    status: 'carried_by_police',
    carrierId: commander ? commander.id : null,
    x: commander ? commander.x : 0,
    z: commander ? commander.z : -20,
  };

  pushEvent(room, 'info', '¡Fuga iniciada! Explora las 5 zonas y derrota a los policías para conseguir la llave.');
}

function sendMsg(ws: WebSocket | null, msg: ServerMessage) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // ignore closed socket error
  }
}

function broadcastSnapshot(room: RoomState) {
  let policeAlive = 0;
  let prisonersAlive = 0;
  const players: PlayerSnapshot[] = [];

  for (const p of room.players.values()) {
    if (p.role === 'police' && p.alive) policeAlive++;
    if (p.role === 'prisoner' && p.alive) prisonersAlive++;
    players.push({
      id: p.id,
      name: p.name,
      role: p.role,
      isBot: p.isBot,
      isCommander: p.isCommander,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      speed: p.speed,
      hp: Math.round(p.hp),
      maxHp: p.maxHp,
      shield: Math.round(p.shield),
      maxShield: p.maxShield,
      alive: p.alive,
      coins: p.coins,
      hasKey: p.hasKey,
      visitedZones: p.visitedZones,
      attackCooldown: p.attackCooldown,
      attackAnim: p.attackAnim,
      stunnedUntil: p.stunnedUntil,
      stealthUntil: p.stealthUntil,
      boostUntil: p.boostUntil,
      detectedByLight: p.detectedByLight,
      crouching: p.crouching,
      weaponLevel: p.weaponLevel,
      hasBoots: p.hasBoots,
      empCharges: p.empCharges,
      cutterCharges: p.cutterCharges,
      stealthCharges: p.stealthCharges,
      boostCharges: p.boostCharges,
      medkitCharges: p.medkitCharges,
      kills: p.kills,
    });
  }

  // Build live dynamic Key Clue based on completed room objectives & key status
  const completedCount = room.roomObjectives.filter((o) => o.completed).length;
  let keyClue = 'Completa objetivos de sala para revelar pistas sobre la Llave Única.';
  if (room.key.status === 'dropped') {
    const kz = getZoneAt(room.key.x, room.key.z);
    const zName = ZONES.find((z) => z.id === kz)?.name || 'la prisión';
    keyClue = `¡LLAVE CAÍDA en ${zName}! Recógela y corre al Portón Norte.`;
  } else if (room.key.status === 'carried_by_prisoner') {
    const carrier = room.players.get(room.key.carrierId || '');
    keyClue = `${carrier?.name || 'Un prisionero'} tiene la llave. Explora las 5 zonas y ve al Portón Norte.`;
  } else if (room.key.status === 'escaped') {
    keyClue = 'La Llave Única abrió el Portón Norte.';
  } else {
    const carrier = room.players.get(room.key.carrierId || '');
    const cz = carrier ? getZoneAt(carrier.x, carrier.z) : null;
    const zName = ZONES.find((z) => z.id === cz)?.name || 'Ala de Seguridad';
    if (completedCount >= 5) {
      keyClue = `Rastreador: El último policía (${carrier?.name || 'Comandante'}) está en ${zName}.`;
    } else if (completedCount >= 2) {
      keyClue = `Pista (${completedCount}/5): Vigilan la llave cerca de ${zName}. Derrota a todos los policías.`;
    } else if (completedCount === 1) {
      keyClue = `Pista (1/5): El Comandante custodia la llave. Completa más salas para rastrearlo.`;
    }
  }

  const snapshot: MatchSnapshot = {
    roomId: room.id,
    phase: room.phase,
    winner: room.winner,
    winReason: room.winReason,
    timeRemaining: Math.max(0, Math.ceil(room.timeRemaining)),
    serverTime: Date.now(),
    policeAliveCount: policeAlive,
    policeTotalCount: room.policeTotalCount,
    prisonersAliveCount: prisonersAlive,
    key: { ...room.key },
    keyClue,
    roomObjectives: room.roomObjectives.map((o) => ({ ...o })),
    gateOpen: room.gateOpen,
    players,
    coins: room.coins.map((c) => ({ ...c })),
    lasers: room.lasers.map((l) => ({
      id: l.id,
      active: l.active,
      warning: Boolean(l.warning),
      disabledUntil: l.disabledUntil,
    })),
    searchlights: room.searchlights.map((s) => ({ id: s.id, spotX: s.spotX, spotZ: s.spotZ })),
    recentEvents: room.events.slice(-6),
  };

  const payload = JSON.stringify({ type: 'snapshot', data: snapshot } satisfies ServerMessage);
  for (const p of room.players.values()) {
    if (p.ws && p.ws.readyState === WebSocket.OPEN) {
      try {
        p.ws.send(payload);
      } catch {
        // skip
      }
    }
  }
}

function applyDamage(room: RoomState, target: PlayerState, amount: number, attacker: PlayerState | null, now: number) {
  if (!target.alive) return;
  let remaining = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed;
    remaining -= absorbed;
  }
  target.hp = Math.max(0, target.hp - remaining);
  target.hitFlashUntil = now + 220;

  // Knockback away from attacker
  if (attacker) {
    const dx = target.x - attacker.x;
    const dz = target.z - attacker.z;
    const len = Math.hypot(dx, dz) || 1;
    const pushed = resolveCollisions(target.x + (dx / len) * 0.9, target.z + (dz / len) * 0.9, PLAYER_RADIUS, room.gateOpen);
    target.x = pushed.x;
    target.z = pushed.z;
  }

  if (target.hp <= 0) {
    target.alive = false;
    target.speed = 0;

    if (attacker) {
      attacker.kills++;
      const bounty = target.role === 'police' ? (target.isCommander ? 60 : 35) : 40;
      attacker.coins += bounty;
      pushEvent(
        room,
        target.role === 'police' ? 'gold' : 'arrest',
        target.role === 'police'
          ? `${attacker.name} derrotó a ${target.name} (+${bounty} monedas)`
          : `${attacker.name} arrestó a ${target.name}`,
        target.x,
        target.z
      );
    }

    // Drop key if a prisoner carrying it is eliminated
    if (target.role === 'prisoner' && target.hasKey) {
      target.hasKey = false;
      room.key = {
        status: 'dropped',
        carrierId: null,
        x: target.x,
        z: target.z,
      };
      pushEvent(room, 'key', '¡La Llave Única ha caído al suelo!', target.x, target.z);
    }

    // Check if that was the LAST police officer standing!
    if (target.role === 'police') {
      const alivePolice = Array.from(room.players.values()).filter((p) => p.role === 'police' && p.alive);
      if (alivePolice.length === 0 && room.key.status === 'carried_by_police') {
        room.key = {
          status: 'dropped',
          carrierId: null,
          x: target.x,
          z: target.z,
        };
        pushEvent(room, 'key', '¡ÚLTIMO POLICÍA DERROTADO! La Llave Única cayó en el mapa.', target.x, target.z);
      } else if (alivePolice.length === 1 && !alivePolice[0].isCommander) {
        // Promote remaining officer visually as last carrier
        alivePolice[0].isCommander = true;
        alivePolice[0].shield = Math.max(alivePolice[0].shield, 25);
        room.key.carrierId = alivePolice[0].id;
        pushEvent(room, 'danger', `¡${alivePolice[0].name} es el último policía y porta la Llave Única!`, alivePolice[0].x, alivePolice[0].z);
      }
    }

    checkWinConditions(room);
  }
}

function checkWinConditions(room: RoomState) {
  if (room.phase !== 'playing') return;

  const prisonersAlive = Array.from(room.players.values()).filter((p) => p.role === 'prisoner' && p.alive);
  if (prisonersAlive.length === 0) {
    room.phase = 'ended';
    room.winner = 'police';
    room.winReason = 'Todos los prisioneros han sido capturados por la policía.';
    pushEvent(room, 'arrest', room.winReason);
    return;
  }

  if (room.timeRemaining <= 0) {
    room.phase = 'ended';
    room.winner = 'police';
    room.winReason = 'Se acabó el tiempo. La prisión permanece bajo control.';
    pushEvent(room, 'arrest', room.winReason);
  }
}

function handleBuyItem(room: RoomState, player: PlayerState, itemId: ShopItemId) {
  if (!player.alive || room.phase !== 'playing') return;
  const def = SHOP_ITEMS.find((i) => i.id === itemId);
  if (!def) return;
  if (def.role !== 'both' && def.role !== player.role) return;
  if (player.coins < def.cost) return;

  if (itemId === 'baton_upgrade') {
    if (player.weaponLevel >= 3) return;
    player.coins -= def.cost;
    player.weaponLevel++;
    pushEvent(room, 'info', `${player.name} mejoró su arma (Nv.${player.weaponLevel})`);
  } else if (itemId === 'kevlar_vest') {
    if (player.shield >= 60) return;
    player.coins -= def.cost;
    player.maxShield = Math.max(player.maxShield, 60);
    player.shield = Math.min(player.maxShield, player.shield + 60);
  } else if (itemId === 'turbo_boots') {
    if (player.hasBoots) return;
    player.coins -= def.cost;
    player.hasBoots = true;
  } else if (itemId === 'laser_cutter') {
    player.coins -= def.cost;
    player.cutterCharges++;
  } else if (itemId === 'emp_smoke') {
    player.coins -= def.cost;
    player.empCharges++;
  } else if (itemId === 'stealth_cloak') {
    player.coins -= def.cost;
    player.stealthCharges++;
  } else if (itemId === 'speed_drink') {
    player.coins -= def.cost;
    player.boostCharges++;
  } else if (itemId === 'medkit') {
    if (player.hp < player.maxHp) {
      player.coins -= def.cost;
      player.hp = Math.min(player.maxHp, player.hp + 75);
    } else {
      player.coins -= def.cost;
      player.medkitCharges++;
    }
  }
}

function handleUseItem(
  room: RoomState,
  player: PlayerState,
  itemId: 'laser_cutter' | 'emp_smoke' | 'stealth_cloak' | 'speed_drink' | 'medkit',
  now: number
) {
  if (!player.alive || room.phase !== 'playing') return;

  if (itemId === 'medkit' && player.medkitCharges > 0 && player.hp < player.maxHp) {
    player.medkitCharges--;
    player.hp = Math.min(player.maxHp, player.hp + 75);
  } else if (itemId === 'speed_drink' && player.boostCharges > 0) {
    player.boostCharges--;
    player.boostUntil = now + 7000;
  } else if (itemId === 'stealth_cloak' && player.stealthCharges > 0 && player.role === 'prisoner') {
    player.stealthCharges--;
    player.stealthUntil = now + 7000;
  } else if (itemId === 'laser_cutter' && player.cutterCharges > 0) {
    player.cutterCharges--;
    let disabledCount = 0;
    for (const laser of room.lasers) {
      if (Math.hypot(laser.x - player.x, laser.z - player.z) <= 18) {
        laser.disabledUntil = now + 10000;
        laser.active = false;
        disabledCount++;
      }
    }
    pushEvent(
      room,
      'laser',
      disabledCount > 0 ? `${player.name} desactivó los láseres cercanos (10s)` : 'Cortador usado (sin láseres cerca)',
      player.x,
      player.z
    );
  } else if (itemId === 'emp_smoke' && player.empCharges > 0) {
    player.empCharges--;
    let hits = 0;
    for (const other of room.players.values()) {
      if (!other.alive || other.role === player.role) continue;
      const dist = Math.hypot(other.x - player.x, other.z - player.z);
      if (dist <= 9.0) {
        other.stunnedUntil = now + 3800;
        hits++;
      }
    }
    // Also briefly disable lasers in range
    for (const laser of room.lasers) {
      if (Math.hypot(laser.x - player.x, laser.z - player.z) <= 12) {
        laser.disabledUntil = Math.max(laser.disabledUntil, now + 6000);
        laser.active = false;
      }
    }
    pushEvent(room, 'emp', `¡Pulso EMP de ${player.name}! (${hits} aturdidos)`, player.x, player.z);
  }
}

function performAttack(room: RoomState, attacker: PlayerState, now: number) {
  if (!attacker.alive || attacker.attackCooldown > 0 || now < attacker.stunnedUntil) return;
  attacker.attackCooldown = attacker.role === 'police' ? 0.95 : 0.55;
  attacker.attackAnim = 0.28;

  const range = 2.6 + (attacker.weaponLevel - 1) * 0.45;
  const baseDamage = attacker.role === 'police' ? (attacker.isCommander ? 16 : 12) : 26;
  const damage = baseDamage + (attacker.weaponLevel - 1) * 16;

  const fwdX = Math.sin(attacker.yaw);
  const fwdZ = Math.cos(attacker.yaw);

  let hitSomeone = false;
  for (const target of room.players.values()) {
    if (!target.alive || target.id === attacker.id || target.role === attacker.role) continue;
    const dx = target.x - attacker.x;
    const dz = target.z - attacker.z;
    const dist = Math.hypot(dx, dz);
    if (dist > range) continue;
    const dot = (dx * fwdX + dz * fwdZ) / (dist || 1);
    if (dot > -0.15 || dist < 1.35) {
      applyDamage(room, target, damage, attacker, now);
      hitSomeone = true;
    }
  }

  if (hitSomeone) {
    pushEvent(room, 'hit', '', attacker.x, attacker.z);
  }
}

function computeBotInput(room: RoomState, bot: PlayerState, dt: number, now: number): ClientInput {
  const input = makeDefaultInput();
  if (!bot.alive || now < bot.stunnedUntil) return input;

  if (bot.role === 'police') {
    // Look for nearest visible prisoner
    let nearestTarget: PlayerState | null = null;
    let nearestDist = Infinity;

    for (const p of room.players.values()) {
      if (p.role !== 'prisoner' || !p.alive) continue;
      const dist = Math.hypot(p.x - bot.x, p.z - bot.z);
      const isStealth = now < p.stealthUntil;
      const sightRange = p.detectedByLight
        ? (p.crouching ? 15 : 22)
        : isStealth
          ? 3.8
          : p.crouching
            ? 5.2
            : 13.0;
      if (dist < sightRange && dist < nearestDist) {
        // Real concrete/cover line-of-sight check (crouching behind lockers/crates hides you!)
        if ((p.detectedByLight && !p.crouching) || hasLineOfSight(bot.x, bot.z, p.x, p.z)) {
          nearestDist = dist;
          nearestTarget = p;
        }
      }
    }

    let goalX = bot.x;
    let goalZ = bot.z;

    if (nearestTarget) {
      goalX = nearestTarget.x;
      goalZ = nearestTarget.z;
      input.sprint = nearestDist > 3.2;
      if (nearestDist <= 2.4) {
        input.attack = true;
      }
    } else {
      // Patrol waypoints
      const patrol = POLICE_PATROL_WAYPOINTS[bot.botPatrolIdx % POLICE_PATROL_WAYPOINTS.length];
      const wp = patrol[bot.botWaypointIdx % patrol.length];
      goalX = wp.x;
      goalZ = wp.z;
      if (Math.hypot(goalX - bot.x, goalZ - bot.z) < 2.2) {
        bot.botWaypointIdx = (bot.botWaypointIdx + 1) % patrol.length;
      }
    }

    const dx = goalX - bot.x;
    const dz = goalZ - bot.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.35) {
      input.moveX = dx / dist;
      input.moveZ = dz / dist;
      input.yaw = Math.atan2(dx, dz);
    }

    // Bots occasionally buy a medkit or vest if rich
    if (bot.hp < 50 && bot.coins >= 25) {
      handleBuyItem(room, bot, 'medkit');
    } else if (bot.shield === 0 && bot.coins >= 50 && bot.isCommander) {
      handleBuyItem(room, bot, 'kevlar_vest');
    }
    return input;
  }

  // Prisoner AI ally behavior
  bot.botDecisionTimer -= dt;
  const nearPolice = Array.from(room.players.values())
    .filter((p) => p.role === 'police' && p.alive)
    .sort((a, b) => Math.hypot(a.x - bot.x, a.z - bot.z) - Math.hypot(b.x - bot.x, b.z - bot.z))[0];

  let goalX = 0;
  let goalZ = 0;

  if (bot.hasKey && bot.visitedZones.length >= ALL_ZONE_IDS.length) {
    goalX = EXIT_GATE_POS.x;
    goalZ = EXIT_GATE_POS.z;
    input.sprint = true;
  } else if (room.key.status === 'dropped') {
    goalX = room.key.x;
    goalZ = room.key.z;
    input.sprint = true;
  } else if (nearPolice && Math.hypot(nearPolice.x - bot.x, nearPolice.z - bot.z) < 6.5 && bot.hp > 45) {
    // Engage police carefully or kite
    goalX = nearPolice.x;
    goalZ = nearPolice.z;
    if (Math.hypot(nearPolice.x - bot.x, nearPolice.z - bot.z) <= 2.5) {
      input.attack = true;
    }
  } else {
    // Pick an unvisited zone or a coin
    const unvisited = ZONES.filter((z) => !bot.visitedZones.includes(z.id));
    if (unvisited.length > 0 && (!bot.botTargetZone || bot.visitedZones.includes(bot.botTargetZone) || bot.botDecisionTimer <= 0)) {
      bot.botTargetZone = unvisited[Math.floor(Math.random() * unvisited.length)].id;
      bot.botDecisionTimer = 6;
    }
    const zDef = ZONES.find((z) => z.id === bot.botTargetZone);
    if (zDef) {
      goalX = zDef.beaconX;
      goalZ = zDef.beaconZ;
    } else if (nearPolice) {
      goalX = nearPolice.x;
      goalZ = nearPolice.z;
    }
  }

  // Buy weapon upgrade / medkit when possible
  if (bot.hp < 50 && bot.coins >= 25) handleBuyItem(room, bot, 'medkit');
  else if (bot.weaponLevel < 2 && bot.coins >= 40) handleBuyItem(room, bot, 'baton_upgrade');

  const dx = goalX - bot.x;
  const dz = goalZ - bot.z;
  const dist = Math.hypot(dx, dz);
  if (dist > 0.35) {
    input.moveX = dx / dist;
    input.moveZ = dz / dist;
    input.yaw = Math.atan2(dx, dz);
  }
  return input;
}

function stepRoom(room: RoomState, dt: number, now: number) {
  if (room.phase !== 'playing') return;

  room.elapsed += dt;
  room.timeRemaining = Math.max(0, room.timeRemaining - dt);

  // Update cycling laser barriers with pre-warning flicker before lethal activation
  for (const laser of room.lasers) {
    if (now < laser.disabledUntil) {
      laser.active = false;
      laser.warning = false;
    } else {
      const cyclePos = (room.elapsed + laser.phaseOffset) % laser.cyclePeriod;
      laser.active = cyclePos < laser.onDuration;
      laser.warning = !laser.active && cyclePos >= laser.cyclePeriod - LASER_WARNING_SEC;
    }
  }

  // Update sweeping searchlights around the watchtower
  for (const light of room.searchlights) {
    const angle = room.elapsed * light.speed + light.phase;
    light.spotX = light.originX + Math.cos(angle) * light.sweepDist;
    light.spotZ = light.originZ + Math.sin(angle) * light.sweepDist;
  }

  // Respawn picked coins after 22s
  for (const coin of room.coins) {
    if (!coin.active && coin.respawnAt > 0 && now >= coin.respawnAt) {
      coin.active = true;
      coin.respawnAt = 0;
    }
  }

  // Update players & bots
  for (const p of room.players.values()) {
    if (!p.alive) continue;

    p.attackCooldown = Math.max(0, p.attackCooldown - dt);
    p.attackAnim = Math.max(0, p.attackAnim - dt);

    const input = p.isBot ? computeBotInput(room, p, dt, now) : p.input;
    const isStunned = now < p.stunnedUntil;

    let moveX = isStunned ? 0 : input.moveX;
    let moveZ = isStunned ? 0 : input.moveZ;
    const mag = Math.hypot(moveX, moveZ);
    if (mag > 1) {
      moveX /= mag;
      moveZ /= mag;
    }

    const isCrouching = Boolean(input.crouching) && p.y <= 0.05 && !isStunned;
    p.crouching = isCrouching;
    const crouchFactor = isCrouching ? 0.62 : 1.0;

    const onWire = isInsideHazardWire(p.x, p.z);
    const wireFactor = onWire ? (p.hasBoots ? 0.78 : 0.52) : 1.0;
    const boostFactor = now < p.boostUntil ? 1.45 : 1.0;
    const bootFactor = p.hasBoots ? 1.2 : 1.0;
    const baseSpeed = p.role === 'police' ? (p.isCommander ? 5.7 : 5.45) : 7.25;
    const sprintFactor = input.sprint && !isCrouching ? (p.role === 'police' ? 1.14 : 1.32) : 1.0;
    const targetSpeed = baseSpeed * sprintFactor * bootFactor * boostFactor * wireFactor * crouchFactor;

    const prevX = p.x;
    const prevZ = p.z;

    if (mag > 0.05) {
      const nextX = p.x + moveX * targetSpeed * dt;
      const nextZ = p.z + moveZ * targetSpeed * dt;
      const resolved = resolveCollisions(nextX, nextZ, PLAYER_RADIUS, room.gateOpen);

      // Bot stuck slide nudge
      if (p.isBot && Math.hypot(resolved.x - prevX, resolved.z - prevZ) < 0.04) {
        const perp = resolveCollisions(p.x - moveZ * targetSpeed * dt, p.z + moveX * targetSpeed * dt, PLAYER_RADIUS, room.gateOpen);
        p.x = perp.x;
        p.z = perp.z;
      } else {
        p.x = resolved.x;
        p.z = resolved.z;
      }
      p.yaw = input.yaw;
    } else if (!p.isBot) {
      p.yaw = input.yaw;
    }

    p.speed = Math.hypot(p.x - prevX, p.z - prevZ) / dt;

    // Simple vertical jump physics
    if (input.jump && p.y <= 0.01 && !isStunned) {
      p.vy = 7.2;
      if (!p.isBot) p.input.jump = false;
    }
    if (p.y > 0 || p.vy > 0) {
      p.y += p.vy * dt;
      p.vy -= 21 * dt;
      if (p.y < 0) {
        p.y = 0;
        p.vy = 0;
      }
    }

    // Attack
    if (input.attack) {
      performAttack(room, p, now);
      if (!p.isBot) p.input.attack = false;
    }

    // Laser collision ELIMINATES prisoners instantly (bypassing shield!)
    if (p.role === 'prisoner') {
      for (const laser of room.lasers) {
        if (!laser.active) continue;
        if (
          Math.abs(p.x - laser.x) <= laser.w / 2 + 0.2 &&
          Math.abs(p.z - laser.z) <= laser.d / 2 + 0.35
        ) {
          p.shield = 0;
          applyDamage(room, p, 9999, null, now);
          pushEvent(room, 'laser', `¡${p.name} fue ELIMINADO por el láser de seguridad!`, p.x, p.z);
          break;
        }
      }

      // Hazard wire chips HP
      if (onWire && !p.hasBoots && now - p.lastWireDamageAt > 900) {
        p.lastWireDamageAt = now;
        applyDamage(room, p, 6, null, now);
      }

      // Searchlight detection
      let inLight = false;
      if (now >= p.stealthUntil) {
        for (const light of room.searchlights) {
          if (Math.hypot(p.x - light.spotX, p.z - light.spotZ) <= light.radius) {
            inLight = true;
            break;
          }
        }
      }
      p.detectedByLight = inLight;
      if (inLight && now - p.lastLightDamageAt > 1800) {
        p.lastLightDamageAt = now;
        // Subtle chip / reveal alert
        pushEvent(room, 'danger', `¡${p.name} fue detectado por el foco de la torre!`, p.x, p.z);
      }

      // Track visited zones (5/5 required for escape!)
      const currentZone = getZoneAt(p.x, p.z);
      if (currentZone && !p.visitedZones.includes(currentZone)) {
        p.visitedZones.push(currentZone);
        p.coins += 15;
        const zoneDef = ZONES.find((z) => z.id === currentZone);
        pushEvent(
          room,
          'gold',
          `${p.name} exploró ${zoneDef?.name || currentZone} (${p.visitedZones.length}/${ALL_ZONE_IDS.length}) +15`,
          p.x,
          p.z
        );
      }

      // Progress interactive Room Objectives when standing near terminal
      for (const obj of room.roomObjectives) {
        if (obj.completed) continue;
        if (Math.hypot(p.x - obj.x, p.z - obj.z) <= 3.0) {
          obj.progress = Math.min(1, obj.progress + dt / 1.4);
          if (obj.progress >= 1) {
            obj.completed = true;
            p.coins += obj.rewardCoins;
            pushEvent(room, 'key', `${obj.title} listo (+${obj.rewardCoins} mon.) — ${obj.clueText}`, obj.x, obj.z);
          }
        }
      }
    }

    // Coin pickup (both roles can collect coins!)
    for (const coin of room.coins) {
      if (!coin.active) continue;
      if (Math.hypot(p.x - coin.x, p.z - coin.z) <= 1.35) {
        coin.active = false;
        coin.respawnAt = now + 22000;
        p.coins += coin.value;
        pushEvent(room, 'coin', '', coin.x, coin.z);
      }
    }

    // Key pickup for prisoners
    if (p.role === 'prisoner' && room.key.status === 'dropped') {
      if (Math.hypot(p.x - room.key.x, p.z - room.key.z) <= 2.1) {
        p.hasKey = true;
        room.key = {
          status: 'carried_by_prisoner',
          carrierId: p.id,
          x: p.x,
          z: p.z,
        };
        pushEvent(room, 'key', `¡${p.name} recogió la LLAVE ÚNICA! Dirígete al Portón Norte.`, p.x, p.z);
      }
    }

    // Keep key position synced with carrier
    if (room.key.carrierId === p.id) {
      room.key.x = p.x;
      room.key.z = p.z;
    }

    // Check Exit Gate unlock & Escape!
    if (p.role === 'prisoner' && p.hasKey) {
      const distGate = Math.hypot(p.x - EXIT_GATE_POS.x, p.z - -37.2);
      if (!room.gateOpen && distGate <= 6.2) {
        if (p.visitedZones.length >= ALL_ZONE_IDS.length) {
          room.gateOpen = true;
          pushEvent(room, 'escape', `¡${p.name} abrió el Portón Norte con la Llave Única!`, EXIT_GATE_POS.x, -37.2);
        } else if (now - p.lastLightDamageAt > 2500) {
          p.lastLightDamageAt = now;
          const missing = ZONES.filter((z) => !p.visitedZones.includes(z.id))
            .map((z) => z.shortName)
            .join(', ');
          pushEvent(room, 'info', `Explora todas las zonas antes de salir. Faltan: ${missing}`);
        }
      }

      if (room.gateOpen && p.z <= -39.2 && Math.abs(p.x) <= 5.5) {
        room.phase = 'ended';
        room.winner = 'prisoners';
        room.key.status = 'escaped';
        room.winReason = `¡${p.name} escapó de la prisión con la Llave Única!`;
        pushEvent(room, 'escape', room.winReason, p.x, p.z);
        return;
      }
    }
  }

  checkWinConditions(room);
}

// Authoritative server game loop
setInterval(() => {
  const now = Date.now();
  for (const [roomId, room] of rooms) {
    // Cleanup empty rooms older than 60s
    const hasHumans = Array.from(room.players.values()).some((p) => !p.isBot && p.ws !== null);
    if (!hasHumans && now - room.lastHumanSeenAt > 60000) {
      rooms.delete(roomId);
      continue;
    }
    if (hasHumans) {
      room.lastHumanSeenAt = now;
      stepRoom(room, TICK_DT, now);
      broadcastSnapshot(room);
    }
  }
}, 1000 / TICK_RATE);

async function bootstrap() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket) => {
    ws.on('message', (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientMessage;
      } catch {
        return;
      }

      if (msg.type === 'join_room') {
        const roomId = sanitizeRoomId(msg.roomId);
        let room = rooms.get(roomId);
        if (!room) {
          room = createRoom(roomId);
        }

        // Remove previous membership if rejoining
        const prev = socketMeta.get(ws);
        if (prev) {
          const oldRoom = rooms.get(prev.roomId);
          oldRoom?.players.delete(prev.playerId);
        }

        const playerId = randomId('p');
        const name = sanitizeName(msg.name);
        const role: Role = msg.role === 'police' ? 'police' : 'prisoner';
        const sp = role === 'police' ? POLICE_SPAWNS[0] : PRISONER_SPAWNS[0];
        const player = createPlayerState(playerId, name, role, ws, false, sp.x, sp.z, false);

        room.players.set(playerId, player);
        room.lastHumanSeenAt = Date.now();
        socketMeta.set(ws, { roomId, playerId });

        sendMsg(ws, { type: 'welcome', playerId, roomId });

        if (msg.autoStart && room.phase !== 'playing') {
          startMatch(room);
        }
        broadcastSnapshot(room);
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.roomId);
      const player = room?.players.get(meta.playerId);
      if (!room || !player) return;

      if (msg.type === 'change_role' && room.phase === 'lobby') {
        player.role = msg.role === 'police' ? 'police' : 'prisoner';
        broadcastSnapshot(room);
      } else if (msg.type === 'start_match' || msg.type === 'restart_match') {
        startMatch(room);
        broadcastSnapshot(room);
      } else if (msg.type === 'input') {
        const inp = msg.input;
        player.input.moveX = Number.isFinite(inp.moveX) ? Math.max(-1, Math.min(1, inp.moveX)) : 0;
        player.input.moveZ = Number.isFinite(inp.moveZ) ? Math.max(-1, Math.min(1, inp.moveZ)) : 0;
        player.input.yaw = Number.isFinite(inp.yaw) ? inp.yaw : 0;
        player.input.sprint = Boolean(inp.sprint);
        player.input.crouching = Boolean(inp.crouching);
        if (inp.jump) player.input.jump = true;
        if (inp.attack) player.input.attack = true;
      } else if (msg.type === 'buy_item') {
        handleBuyItem(room, player, msg.itemId);
      } else if (msg.type === 'use_item') {
        handleUseItem(room, player, msg.itemId, Date.now());
      }
    });

    ws.on('close', () => {
      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.roomId);
      if (!room) return;
      const leaving = room.players.get(meta.playerId);
      if (leaving) {
        if (leaving.hasKey && room.phase === 'playing') {
          room.key = { status: 'dropped', carrierId: null, x: leaving.x, z: leaving.z };
          pushEvent(room, 'key', '¡La Llave Única quedó en el suelo!', leaving.x, leaving.z);
        }
        room.players.delete(meta.playerId);
        broadcastSnapshot(room);
      }
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`FUGA 3D server listening on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
