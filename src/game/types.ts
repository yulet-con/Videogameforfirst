export type Role = 'prisoner' | 'police';

export type ZoneId = 'celdas' | 'patio' | 'comedor' | 'taller' | 'seguridad';

export interface ZoneDef {
  id: ZoneId;
  name: string;
  shortName: string;
  x: number; // center
  z: number;
  w: number;
  d: number;
  color: string;
  beaconX: number;
  beaconZ: number;
}

export type ObstacleKind =
  | 'wall'
  | 'fence'
  | 'bars'
  | 'crate'
  | 'table'
  | 'bench'
  | 'bunk'
  | 'machine'
  | 'console'
  | 'pillar'
  | 'barrier'
  | 'tower_leg'
  | 'gate_post'
  | 'locker'
  | 'barrel';

export interface Obstacle {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  kind: ObstacleKind;
  blocksSight?: boolean;
}

export interface LaserGate {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  axis: 'x' | 'z';
  cyclePeriod: number; // seconds
  onDuration: number; // seconds
  phaseOffset: number;
  active: boolean;
  warning?: boolean;
  disabledUntil: number; // server timestamp ms
}

export interface HazardWire {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface SearchlightDef {
  id: string;
  originX: number;
  originZ: number;
  radius: number;
  sweepDist: number;
  speed: number;
  phase: number;
  spotX: number;
  spotZ: number;
}

export interface CoinItem {
  id: string;
  x: number;
  z: number;
  value: number;
  active: boolean;
  respawnAt: number;
}

export type ShopItemId =
  | 'baton_upgrade'   // Herramienta: Llave inglesa / Bate reforzado (+daño)
  | 'laser_cutter'    // Herramienta: Cortador / Ganzúa (desactiva láseres cercanos)
  | 'emp_smoke'       // Herramienta: Granada EMP/Humo (aturde policías cercanos)
  | 'turbo_boots'     // Poder/Guarnición: Botas de asalto (+velocidad perm.)
  | 'stealth_cloak'   // Poder: Sigilo Sombra (invisibilidad temporal)
  | 'medkit'          // Poder: Botiquín (+60 HP instantáneo)
  | 'kevlar_vest'     // Guarnición: Chaleco blindado (+60 Escudo)
  | 'speed_drink';    // Poder: Adrenalina (sprint turbo temporal)

export interface ShopItemDef {
  id: ShopItemId;
  name: string;
  category: 'Herramienta' | 'Poder' | 'Guarnición';
  cost: number;
  hotkey?: string;
  role: 'both' | 'prisoner' | 'police';
  consumable: boolean;
  desc: string;
}

export const SHOP_ITEMS: ShopItemDef[] = [
  {
    id: 'baton_upgrade',
    name: 'Llave Reforzada',
    category: 'Herramienta',
    cost: 20,
    hotkey: 'F',
    role: 'both',
    consumable: false,
    desc: '+18 de daño y mayor alcance en combate',
  },
  {
    id: 'laser_cutter',
    name: 'Cortador Láser',
    category: 'Herramienta',
    cost: 12,
    hotkey: '1',
    role: 'prisoner',
    consumable: true,
    desc: 'Apaga los láseres cercanos durante 10 s',
  },
  {
    id: 'emp_smoke',
    name: 'Granada EMP',
    category: 'Herramienta',
    cost: 18,
    hotkey: 'E',
    role: 'both',
    consumable: true,
    desc: 'Aturde enemigos en 9 m y apaga láseres',
  },
  {
    id: 'stealth_cloak',
    name: 'Sombra',
    category: 'Poder',
    cost: 15,
    hotkey: 'Q',
    role: 'prisoner',
    consumable: true,
    desc: 'Invisibilidad parcial por 7 s ante focos y guardias',
  },
  {
    id: 'speed_drink',
    name: 'Adrenalina',
    category: 'Poder',
    cost: 10,
    hotkey: '2',
    role: 'both',
    consumable: true,
    desc: 'Velocidad turbo +45% durante 7 s',
  },
  {
    id: 'medkit',
    name: 'Botiquín',
    category: 'Poder',
    cost: 10,
    hotkey: 'R',
    role: 'both',
    consumable: true,
    desc: 'Recupera +75 de vida al instante',
  },
  {
    id: 'kevlar_vest',
    name: 'Chaleco',
    category: 'Guarnición',
    cost: 20,
    role: 'both',
    consumable: false,
    desc: '+60 de escudo blindado contra golpes',
  },
  {
    id: 'turbo_boots',
    name: 'Botas Tácticas',
    category: 'Guarnición',
    cost: 22,
    role: 'both',
    consumable: false,
    desc: '+20% velocidad permanente y menos daño de alambre',
  },
];

export interface RoomObjectiveDef {
  id: string;
  zoneId: ZoneId;
  title: string;
  clueText: string;
  x: number;
  z: number;
  rewardCoins: number;
}

export interface RoomObjectiveState extends RoomObjectiveDef {
  completed: boolean;
  progress: number; // 0 to 1
}

export interface PlayerSnapshot {
  id: string;
  name: string;
  role: Role;
  isBot: boolean;
  isCommander: boolean; // Last/boss police carrier
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  alive: boolean;
  coins: number;
  hasKey: boolean;
  visitedZones: ZoneId[];
  attackCooldown: number;
  attackAnim: number; // > 0 when swinging
  stunnedUntil: number;
  stealthUntil: number;
  boostUntil: number;
  detectedByLight: boolean;
  crouching: boolean;
  weaponLevel: number;
  hasBoots: boolean;
  empCharges: number;
  cutterCharges: number;
  stealthCharges: number;
  boostCharges: number;
  medkitCharges: number;
  kills: number;
}

export interface KeyState {
  status: 'carried_by_police' | 'dropped' | 'carried_by_prisoner' | 'escaped';
  carrierId: string | null;
  x: number;
  z: number;
}

export interface GameEvent {
  id: number;
  type: 'info' | 'danger' | 'gold' | 'hit' | 'emp' | 'key' | 'laser' | 'coin' | 'escape' | 'arrest';
  text: string;
  x?: number;
  z?: number;
  timestamp: number;
}

export interface MatchSnapshot {
  roomId: string;
  phase: 'lobby' | 'playing' | 'ended';
  winner: 'prisoners' | 'police' | null;
  winReason: string;
  timeRemaining: number;
  serverTime: number;
  policeAliveCount: number;
  policeTotalCount: number;
  prisonersAliveCount: number;
  key: KeyState;
  keyClue: string;
  roomObjectives: RoomObjectiveState[];
  gateOpen: boolean;
  players: PlayerSnapshot[];
  coins: CoinItem[];
  lasers: { id: string; active: boolean; warning: boolean; disabledUntil: number }[];
  searchlights: { id: string; spotX: number; spotZ: number }[];
  recentEvents: GameEvent[];
}

export interface ClientInput {
  moveX: number;
  moveZ: number;
  yaw: number;
  sprint: boolean;
  crouching: boolean;
  jump: boolean;
  attack: boolean;
}

export type ClientMessage =
  | { type: 'join_room'; roomId: string; name: string; role: Role; autoStart?: boolean }
  | { type: 'start_match' }
  | { type: 'restart_match' }
  | { type: 'change_role'; role: Role }
  | { type: 'input'; input: ClientInput }
  | { type: 'buy_item'; itemId: ShopItemId }
  | { type: 'use_item'; itemId: 'laser_cutter' | 'emp_smoke' | 'stealth_cloak' | 'speed_drink' | 'medkit' };

export type ServerMessage =
  | { type: 'welcome'; playerId: string; roomId: string }
  | { type: 'snapshot'; data: MatchSnapshot }
  | { type: 'error'; message: string };
