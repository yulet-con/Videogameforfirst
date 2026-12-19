import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyRound, ShieldAlert, Users } from 'lucide-react';
import { PrisonScene } from './game/PrisonScene.ts';
import { sound } from './game/audio.ts';
import { GameHUD } from './components/GameHUD.tsx';
import type { ClientInput, ClientMessage, MatchSnapshot, Role, ServerMessage, ShopItemId } from './game/types.ts';

function randomRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<PrisonScene | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const localPlayerIdRef = useRef<string | null>(null);
  const lastEventIdRef = useRef<number>(0);

  const [playerName, setPlayerName] = useState(() => {
    try {
      return localStorage.getItem('fuga3d_name') || 'Reo_' + Math.floor(100 + Math.random() * 899);
    } catch {
      return 'Reo_404';
    }
  });
  const [role, setRole] = useState<Role>('prisoner');
  const [roomInput, setRoomInput] = useState('BLOQ');
  const [connected, setConnected] = useState(false);
  const [joining, setJoining] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<MatchSnapshot | null>(null);
  const [shopOpen, setShopOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [gamepadName, setGamepadName] = useState<string | null>(null);

  const sendWs = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const handleQuickAction = useCallback(
    (action: 'emp' | 'cutter' | 'stealth' | 'boost' | 'medkit' | 'shop') => {
      sound.unlock();
      if (action === 'shop') {
        setShopOpen((v) => !v);
        return;
      }
      const map: Record<string, 'laser_cutter' | 'emp_smoke' | 'stealth_cloak' | 'speed_drink' | 'medkit'> = {
        cutter: 'laser_cutter',
        emp: 'emp_smoke',
        stealth: 'stealth_cloak',
        boost: 'speed_drink',
        medkit: 'medkit',
      };
      const itemId = map[action];
      if (itemId) {
        sendWs({ type: 'use_item', itemId });
      }
    },
    [sendWs]
  );

  // Mount isolated 3D scene once (never torn down by React state updates)
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new PrisonScene(
      el,
      (input: ClientInput) => {
        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'input', input } satisfies ClientMessage));
        }
      },
      handleQuickAction,
      () => sound.step(),
      (name) => setGamepadName(name)
    );
    sceneRef.current = engine;
    return () => {
      engine.dispose();
      sceneRef.current = null;
    };
  }, [handleQuickAction]);

  // WebSocket connect & join helper
  const connectAndJoin = useCallback(
    (targetRoom: string, chosenRole: Role, autoStart: boolean) => {
      sound.unlock();
      setErrorMsg(null);
      setJoining(true);
      try {
        localStorage.setItem('fuga3d_name', playerName.trim() || 'Jugador');
      } catch {
        // ignore storage errors
      }

      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // skip
        }
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        ws.send(
          JSON.stringify({
            type: 'join_room',
            roomId: targetRoom.trim().toUpperCase() || 'BLOQ',
            name: playerName.trim() || 'Jugador',
            role: chosenRole,
            autoStart,
          } satisfies ClientMessage)
        );
      };

      ws.onmessage = (ev) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(ev.data) as ServerMessage;
        } catch {
          return;
        }
        if (msg.type === 'welcome') {
          localPlayerIdRef.current = msg.playerId;
          setLocalPlayerId(msg.playerId);
          setJoining(false);
          setRoomInput(msg.roomId);
          sceneRef.current?.resetCameraBehindLocal(chosenRole);
        } else if (msg.type === 'snapshot') {
          const data = msg.data;
          setSnapshot(data);
          sceneRef.current?.updateSnapshot(data, localPlayerIdRef.current);

          // Trigger audio & particle cues for newly arrived events
          for (const e of data.recentEvents) {
            if (e.id <= lastEventIdRef.current) continue;
            lastEventIdRef.current = e.id;
            if (e.type === 'coin') sound.coin();
            else if (e.type === 'hit') {
              sound.hit();
              sceneRef.current?.rumble(0.45, 0.3, 120);
            } else if (e.type === 'laser') {
              sound.laserZap();
              sceneRef.current?.rumble(0.5, 0.4, 160);
            } else if (e.type === 'emp') {
              sound.emp();
              sceneRef.current?.rumble(0.7, 0.55, 220);
              if (e.x !== undefined && e.z !== undefined) {
                sceneRef.current?.spawnBurst(e.x, 1.2, e.z, 0x38bdf8, 16);
              }
            } else if (e.type === 'key') {
              sound.keyFanfare();
              sceneRef.current?.rumble(0.6, 0.6, 300);
              if (e.x !== undefined && e.z !== undefined) {
                sceneRef.current?.spawnBurst(e.x, 1.5, e.z, 0xfbbf24, 22);
              }
            } else if (e.type === 'danger') sound.alarm();
            else if (e.type === 'escape') sound.escapeWin();
          }
        } else if (msg.type === 'error') {
          setErrorMsg(msg.message);
          setJoining(false);
        }
      };

      ws.onerror = () => {
        setErrorMsg('No se pudo conectar con el servidor de juego.');
        setJoining(false);
        setConnected(false);
      };

      ws.onclose = () => {
        setConnected(false);
      };
    },
    [playerName]
  );

  // Close socket on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // skip
        }
      }
    };
  }, []);

  const handleLeaveRoom = () => {
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // skip
      }
    }
    wsRef.current = null;
    setSnapshot(null);
    setLocalPlayerId(null);
    localPlayerIdRef.current = null;
    setShopOpen(false);
  };

  const handleBuyItem = (itemId: ShopItemId) => {
    sound.unlock();
    sound.purchase();
    sendWs({ type: 'buy_item', itemId });
  };

  const handleUseItem = (itemId: 'laser_cutter' | 'emp_smoke' | 'stealth_cloak' | 'speed_drink' | 'medkit') => {
    sound.unlock();
    sendWs({ type: 'use_item', itemId });
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    sound.setMuted(next);
  };

  const localPlayer = snapshot?.players.find((p) => p.id === localPlayerId) || null;
  const humanPlayers = snapshot?.players.filter((p) => !p.isBot) || [];

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0b0f16]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* TITLE / ENTRY OVERLAY (over live orbiting 3D prison camera) */}
      {!snapshot && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10 bg-gradient-to-t from-[#0b0f16]/90 via-[#0b0f16]/25 to-[#0b0f16]/65">
          <div className="flex items-center justify-between">
            <div className="font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-wide text-white">
              FUGA 3D
            </div>
            <div className="text-xs text-slate-300">Multijugador en tiempo real</div>
          </div>

          <div className="pointer-events-auto max-w-lg">
            <h1 className="font-[family-name:var(--font-display)] text-5xl sm:text-6xl font-extrabold leading-[0.95] text-white tracking-tight text-balance">
              Bloque Cero
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-200 max-w-md leading-relaxed">
              Explora las 5 zonas de la prisión, esquiva láseres y focos de vigilancia, recolecta monedas para herramientas y derrota al último policía para conseguir la llave única.
            </p>

            {/* Join / Play Form */}
            <div className="mt-6 border border-slate-700/80 bg-[#0b0f16]/90 p-4 space-y-3.5 max-w-md">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="player-name" className="block text-[11px] font-medium text-slate-400 mb-1">
                    Tu nombre
                  </label>
                  <input
                    id="player-name"
                    type="text"
                    maxLength={16}
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    className="w-full border border-slate-700 bg-slate-900/90 px-2.5 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    placeholder="Ej. Alex"
                  />
                </div>
                <div>
                  <label htmlFor="room-code" className="block text-[11px] font-medium text-slate-400 mb-1">
                    Código de sala
                  </label>
                  <input
                    id="room-code"
                    type="text"
                    maxLength={6}
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                    className="w-full border border-slate-700 bg-slate-900/90 px-2.5 py-2 text-xs font-mono uppercase text-white focus:border-amber-400 focus:outline-none"
                    placeholder="BLOQ"
                  />
                </div>
              </div>

              {/* Role selector */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRole('prisoner')}
                  className={`px-3 py-2 text-xs font-semibold border transition-colors ${
                    role === 'prisoner'
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700 bg-slate-900/60 text-slate-400 hover:text-white'
                  }`}
                >
                  Prisionero (Escapar)
                </button>
                <button
                  type="button"
                  onClick={() => setRole('police')}
                  className={`px-3 py-2 text-xs font-semibold border transition-colors ${
                    role === 'police'
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-slate-700 bg-slate-900/60 text-slate-400 hover:text-white'
                  }`}
                >
                  Policía (Cuidar)
                </button>
              </div>

              {errorMsg && <p className="text-xs text-red-300">{errorMsg}</p>}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={joining}
                  onClick={() => connectAndJoin(roomInput, role, true)}
                  className="flex-1 bg-amber-500 hover:bg-amber-400 disabled:bg-amber-700 px-4 py-2.5 text-sm font-bold text-slate-950 transition-colors whitespace-nowrap"
                >
                  {joining ? 'Entrando...' : 'Jugar ahora'}
                </button>
                <button
                  type="button"
                  disabled={joining}
                  onClick={() => {
                    const code = randomRoomCode();
                    setRoomInput(code);
                    connectAndJoin(code, role, false);
                  }}
                  className="border border-slate-600 bg-slate-900 hover:bg-slate-800 px-3.5 py-2.5 text-xs font-semibold text-slate-200 whitespace-nowrap"
                >
                  Crear sala
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-x-5 gap-y-1 text-xs text-slate-300">
            <span>WASD Mover</span>
            <span>·</span>
            <span>F Atacar</span>
            <span>·</span>
            <span>B Tienda</span>
            <span>·</span>
            <span className={gamepadName ? 'text-emerald-400 font-medium' : 'text-slate-300'}>
              {gamepadName ? `Conectado: ${gamepadName}` : 'Compatible con mando Nintendo Switch USB'}
            </span>
          </div>
        </div>
      )}

      {/* MULTIPLAYER LOBBY (waiting for friends before starting) */}
      {snapshot && snapshot.phase === 'lobby' && localPlayer && (
        <div className="fixed inset-0 z-20 flex items-center justify-center p-4 bg-[#0b0f16]/65">
          <div className="w-full max-w-md border border-slate-700 bg-[#0b0f16]/95 p-6 space-y-4">
            <div className="flex items-baseline justify-between">
              <h2 className="font-[family-name:var(--font-display)] text-3xl font-bold text-white">
                Sala {snapshot.roomId}
              </h2>
              <span className="text-xs text-slate-400">
                <Users className="inline w-3.5 h-3.5 mr-1 -mt-0.5" />
                {humanPlayers.length} {humanPlayers.length === 1 ? 'jugador' : 'jugadores'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Comparte el código <strong className="font-mono text-amber-300">{snapshot.roomId}</strong> para que otros jugadores entren. Los puestos vacíos de policía se completan automáticamente.
            </p>

            <div className="divide-y divide-slate-800 border border-slate-800 bg-slate-900/50">
              {humanPlayers.map((p) => (
                <div key={p.id} className="flex items-center justify-between px-3 py-2 text-xs">
                  <span className="font-medium text-white">
                    {p.name} {p.id === localPlayer.id ? '(Tú)' : ''}
                  </span>
                  <span className={p.role === 'police' ? 'text-sky-300' : 'text-amber-300'}>
                    {p.role === 'police' ? 'Policía' : 'Prisionero'}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => sendWs({ type: 'change_role', role: localPlayer.role === 'prisoner' ? 'police' : 'prisoner' })}
                className="border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3 py-2 text-xs text-slate-200 whitespace-nowrap"
              >
                Cambiar bando
              </button>
              <button
                type="button"
                onClick={() => {
                  sound.unlock();
                  sendWs({ type: 'start_match' });
                }}
                className="flex-1 bg-amber-500 hover:bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950"
              >
                Comenzar partida
              </button>
            </div>
            <button
              type="button"
              onClick={handleLeaveRoom}
              className="w-full text-center text-xs text-slate-400 hover:text-white"
            >
              Volver al inicio
            </button>
          </div>
        </div>
      )}

      {/* ACTIVE GAME HUD */}
      {snapshot && snapshot.phase === 'playing' && localPlayer && (
        <GameHUD
          snapshot={snapshot}
          localPlayer={localPlayer}
          shopOpen={shopOpen}
          onToggleShop={() => setShopOpen((v) => !v)}
          muted={muted}
          onToggleMute={handleToggleMute}
          onBuyItem={handleBuyItem}
          onUseItem={handleUseItem}
          onAttack={() => sceneRef.current?.triggerAttack()}
          onJump={() => sceneRef.current?.triggerJump()}
          onToggleCrouch={() => sceneRef.current?.toggleCrouch()}
          onTouchMove={(x, z, sprint) => sceneRef.current?.setTouchControls(x, z, sprint)}
          onLeaveRoom={handleLeaveRoom}
          onRestart={() => {
            sound.unlock();
            sendWs({ type: 'restart_match' });
            sceneRef.current?.resetCameraBehindLocal(localPlayer?.role);
          }}
          gamepadName={gamepadName}
        />
      )}

      {/* END OF MATCH OVERLAY */}
      {snapshot && snapshot.phase === 'ended' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#0b0f16]/75">
          <div className="w-full max-w-md border border-slate-700 bg-[#0b0f16]/96 p-6 text-center space-y-4">
            <div className="flex justify-center">
              {snapshot.winner === 'prisoners' ? (
                <KeyRound className="w-10 h-10 text-amber-400" />
              ) : (
                <ShieldAlert className="w-10 h-10 text-sky-400" />
              )}
            </div>
            <h2 className="font-[family-name:var(--font-display)] text-4xl font-extrabold text-white">
              {snapshot.winner === 'prisoners' ? '¡Fuga Exitosa!' : '¡Prisión Asegurada!'}
            </h2>
            <p className="text-sm text-slate-300">{snapshot.winReason}</p>

            <div className="divide-y divide-slate-800 border border-slate-800 bg-slate-900/50 text-left text-xs">
              {snapshot.players
                .slice()
                .sort((a, b) => b.kills - a.kills || b.coins - a.coins)
                .slice(0, 6)
                .map((p) => (
                  <div key={p.id} className="flex items-center justify-between px-3 py-2">
                    <span className="text-white font-medium">
                      {p.name}{' '}
                      <span className="text-slate-400 font-normal">
                        · {p.role === 'police' ? 'Policía' : 'Prisionero'}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-amber-300">
                      {p.kills} bajas · {p.coins} mon.
                    </span>
                  </div>
                ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  sound.unlock();
                  sendWs({ type: 'restart_match' });
                  sceneRef.current?.resetCameraBehindLocal(localPlayer?.role);
                }}
                className="flex-1 bg-amber-500 hover:bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950"
              >
                Jugar de nuevo
              </button>
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="border border-slate-600 bg-slate-900 hover:bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200"
              >
                Salir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle connection indicator when inside a room and disconnected */}
      {snapshot && !connected && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 border border-red-500/70 bg-[#0b0f16]/95 px-3 py-1.5 text-xs text-red-200">
          Reconectando al servidor...
        </div>
      )}
    </div>
  );
}
