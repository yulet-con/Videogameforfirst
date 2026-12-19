import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Coins,
  Compass,
  KeyRound,
  Shield,
  ShoppingBag,
  Swords,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ALL_ZONE_IDS, ZONES } from '../game/prisonMap.ts';
import { SHOP_ITEMS, type MatchSnapshot, type PlayerSnapshot, type ShopItemId } from '../game/types.ts';
import { Minimap } from './Minimap.tsx';

interface GameHUDProps {
  snapshot: MatchSnapshot;
  localPlayer: PlayerSnapshot;
  shopOpen: boolean;
  onToggleShop: () => void;
  muted: boolean;
  onToggleMute: () => void;
  onBuyItem: (itemId: ShopItemId) => void;
  onUseItem: (itemId: 'laser_cutter' | 'emp_smoke' | 'stealth_cloak' | 'speed_drink' | 'medkit') => void;
  onAttack: () => void;
  onJump: () => void;
  onToggleCrouch: () => void;
  onTouchMove: (x: number, z: number, sprint: boolean) => void;
  onLeaveRoom: () => void;
  onRestart: () => void;
  gamepadName: string | null;
}

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function GameHUD({
  snapshot,
  localPlayer,
  shopOpen,
  onToggleShop,
  muted,
  onToggleMute,
  onBuyItem,
  onUseItem,
  onAttack,
  onJump,
  onToggleCrouch,
  onTouchMove,
  onLeaveRoom,
  onRestart,
  gamepadName,
}: GameHUDProps) {
  const [showHelp, setShowHelp] = useState(false);

  const serverNow = snapshot.serverTime;
  const isStunned = serverNow < localPlayer.stunnedUntil;
  const isStealth = serverNow < localPlayer.stealthUntil;
  const isBoosted = serverNow < localPlayer.boostUntil;

  const keyStatusLabel =
    snapshot.key.status === 'carried_by_police'
      ? 'Con último policía'
      : snapshot.key.status === 'dropped'
        ? '¡Llave en el suelo!'
        : snapshot.key.status === 'carried_by_prisoner'
          ? localPlayer.hasKey
            ? 'En tu poder'
            : 'Con un prisionero'
          : 'Salida abierta';

  const latestEvent = snapshot.recentEvents
    .filter((e) => e.text.length > 0)
    .slice(-1)[0];

  const objectivesCompleted = snapshot.roomObjectives.filter((o) => o.completed).length;
  const objectivesTotal = snapshot.roomObjectives.length;
  const activeObjective = snapshot.roomObjectives.find((o) => !o.completed && o.progress > 0) || null;

  const availableItems = SHOP_ITEMS.filter(
    (item) => item.role === 'both' || item.role === localPlayer.role
  );

  const isOwnedMax = (id: ShopItemId) => {
    if (id === 'baton_upgrade') return localPlayer.weaponLevel >= 3;
    if (id === 'kevlar_vest') return localPlayer.shield >= 60;
    if (id === 'turbo_boots') return localPlayer.hasBoots;
    return false;
  };

  const getCharge = (id: ShopItemId): number => {
    if (id === 'laser_cutter') return localPlayer.cutterCharges;
    if (id === 'emp_smoke') return localPlayer.empCharges;
    if (id === 'stealth_cloak') return localPlayer.stealthCharges;
    if (id === 'speed_drink') return localPlayer.boostCharges;
    if (id === 'medkit') return localPlayer.medkitCharges;
    return 0;
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4">
      {/* Top HUD Row */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Player Status */}
        <div className="pointer-events-auto border border-slate-700/80 bg-[#0b0f16]/88 px-3.5 py-2.5 min-w-[196px]">
          <div className="flex items-center justify-between gap-3 text-xs text-slate-300">
            <span className="font-semibold text-white truncate max-w-[110px]">
              {localPlayer.name}
            </span>
            <span className="text-[11px] font-mono text-amber-400">
              {localPlayer.role === 'prisoner' ? 'Prisionero' : 'Policía'}
            </span>
          </div>

          {/* HP Bar */}
          <div className="mt-2 flex items-center gap-2">
            <div className="h-2.5 flex-1 bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-[width] duration-150"
                style={{ width: `${Math.max(0, Math.min(100, (localPlayer.hp / localPlayer.maxHp) * 100))}%` }}
              />
            </div>
            <span className="w-10 text-right font-mono text-[11px] tabular-nums text-slate-200">
              {localPlayer.hp}
            </span>
          </div>

          {/* Shield Bar (only shown if > 0 or police) */}
          {(localPlayer.shield > 0 || localPlayer.maxShield > 0) && (
            <div className="mt-1 flex items-center gap-2">
              <div className="h-1.5 flex-1 bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-sky-400 transition-[width] duration-150"
                  style={{
                    width: `${Math.max(0, Math.min(100, (localPlayer.shield / Math.max(1, localPlayer.maxShield)) * 100))}%`,
                  }}
                />
              </div>
              <span className="w-10 text-right font-mono text-[10px] tabular-nums text-sky-300">
                <Shield className="inline w-2.5 h-2.5 mr-0.5 -mt-0.5" />
                {localPlayer.shield}
              </span>
            </div>
          )}

          {/* Coins & Room info (unboxed inline metadata) */}
          <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-400">
            <span className="flex items-center gap-1 font-mono font-bold tabular-nums text-amber-400">
              <Coins className="w-3.5 h-3.5" />
              {localPlayer.coins}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[11px] text-slate-400">Sala {snapshot.roomId}</span>
          </div>
        </div>

        {/* Top-Center: Objective Strip */}
        <div className="hidden md:flex flex-col items-center gap-1.5">
          <div className="border border-slate-700/80 bg-[#0b0f16]/88 px-4 py-2 flex items-center gap-4 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Policías</span>
              <span className="font-mono font-bold tabular-nums text-white">
                {snapshot.policeAliveCount}/{snapshot.policeTotalCount}
              </span>
            </div>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Zonas</span>
              <span className="font-mono font-bold tabular-nums text-amber-300">
                {localPlayer.role === 'prisoner'
                  ? `${localPlayer.visitedZones.length}/${ALL_ZONE_IDS.length}`
                  : `${ALL_ZONE_IDS.length}`}
              </span>
            </div>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Objetivos</span>
              <span className="font-mono font-bold tabular-nums text-sky-300">
                {objectivesCompleted}/{objectivesTotal}
              </span>
            </div>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <div className="flex items-center gap-1.5">
              <KeyRound className={`w-3.5 h-3.5 ${snapshot.key.status === 'dropped' || localPlayer.hasKey ? 'text-amber-400' : 'text-slate-400'}`} />
              <span className={snapshot.key.status === 'dropped' || localPlayer.hasKey ? 'font-semibold text-amber-300' : 'text-slate-200'}>
                {keyStatusLabel}
              </span>
            </div>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="font-mono font-bold tabular-nums text-slate-100">
              {formatTime(snapshot.timeRemaining)}
            </span>
          </div>

          {/* Unboxed Zone exploration checklist for prisoners */}
          {localPlayer.role === 'prisoner' && (
            <div className="flex items-center gap-2 text-[11px] bg-[#0b0f16]/75 px-3 py-0.5 text-slate-400">
              {ZONES.map((z, idx) => {
                const done = localPlayer.visitedZones.includes(z.id);
                const obj = snapshot.roomObjectives.find((o) => o.zoneId === z.id);
                return (
                  <span key={z.id} className="flex items-center gap-2">
                    <span className={obj?.completed ? 'text-emerald-400 font-semibold' : done ? 'text-sky-300' : 'text-slate-400'}>
                      {obj?.completed ? '✓ ' : done ? '• ' : ''}
                      {z.shortName}
                    </span>
                    {idx < ZONES.length - 1 && <span aria-hidden="true" className="text-slate-600">/</span>}
                  </span>
                );
              })}
            </div>
          )}

          {/* Live Key Clue bar */}
          {snapshot.keyClue && (
            <div className="flex items-center gap-1.5 text-[11px] bg-[#0b0f16]/85 border border-amber-500/40 px-3 py-1 text-amber-200 max-w-[520px] truncate">
              <Compass className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate">{snapshot.keyClue}</span>
            </div>
          )}

          {/* Latest live event line */}
          {latestEvent && (
            <div
              className={`text-xs px-3 py-1 bg-[#0b0f16]/80 border ${
                latestEvent.type === 'key' || latestEvent.type === 'escape'
                  ? 'border-amber-500/60 text-amber-200'
                  : latestEvent.type === 'danger' || latestEvent.type === 'laser'
                    ? 'border-red-500/50 text-red-200'
                    : 'border-slate-700/60 text-slate-200'
              }`}
            >
              {latestEvent.text}
            </div>
          )}
        </div>

        {/* Top-Right: Audio & Exit */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            className="border border-slate-700/80 bg-[#0b0f16]/88 px-2.5 py-2 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
          >
            Controles
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Activar sonido' : 'Silenciar'}
            className="border border-slate-700/80 bg-[#0b0f16]/88 p-2 text-slate-200 hover:bg-slate-800"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onLeaveRoom}
            className="border border-slate-700/80 bg-[#0b0f16]/88 px-2.5 py-2 text-xs text-slate-300 hover:bg-slate-800 hover:text-white whitespace-nowrap"
          >
            Salir
          </button>
        </div>
      </div>

      {/* Compact mobile objective bar */}
      <div className="md:hidden mt-1 self-center flex flex-col items-center gap-1">
        <div className="border border-slate-700/80 bg-[#0b0f16]/85 px-3 py-1 flex items-center gap-2.5 text-[11px] font-mono tabular-nums">
          <span>Pol {snapshot.policeAliveCount}/{snapshot.policeTotalCount}</span>
          {localPlayer.role === 'prisoner' && <span className="text-sky-300">Obj {objectivesCompleted}/{objectivesTotal}</span>}
          <span className="text-amber-400">{keyStatusLabel}</span>
          <span>{formatTime(snapshot.timeRemaining)}</span>
        </div>
        {snapshot.keyClue && (
          <div className="border border-amber-500/40 bg-[#0b0f16]/85 px-2.5 py-0.5 text-[10px] text-amber-200 max-w-[92vw] truncate">
            {snapshot.keyClue}
          </div>
        )}
      </div>

      {/* Active terminal objective progress bar */}
      {activeObjective && localPlayer.alive && (
        <div className="self-center mt-2 border border-sky-500/70 bg-[#0b0f16]/92 px-4 py-2 w-[260px]">
          <div className="flex items-center justify-between text-[11px] text-sky-200 mb-1">
            <span className="truncate font-semibold">{activeObjective.title}</span>
            <span className="font-mono tabular-nums ml-2">{Math.round(activeObjective.progress * 100)}%</span>
          </div>
          <div className="h-2 w-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-[width] duration-100"
              style={{ width: `${Math.min(100, Math.round(activeObjective.progress * 100))}%` }}
            />
          </div>
        </div>
      )}

      {/* Subtle status banners */}
      {(isStunned || isStealth || isBoosted || localPlayer.crouching || localPlayer.detectedByLight || !localPlayer.alive) && (
        <div className="pointer-events-auto self-center mt-auto mb-3 border border-slate-600 bg-[#0b0f16]/94 px-4 py-2 text-xs font-medium text-white flex items-center gap-3">
          <span>
            {!localPlayer.alive
              ? 'Has sido eliminado (Láser mortal o captura). Observando...'
              : isStunned
                ? 'Aturdido por pulso EMP'
                : localPlayer.detectedByLight
                  ? '¡Detectado por el foco de la torre!'
                  : isStealth
                    ? 'Sigilo Sombra activo'
                    : isBoosted
                      ? 'Adrenalina activa'
                      : 'Agachado (sigilo)'}
          </span>
          {!localPlayer.alive && (
            <button
              type="button"
              onClick={onRestart}
              className="bg-amber-500 hover:bg-amber-400 px-3 py-1 text-[11px] font-bold text-slate-950 whitespace-nowrap"
            >
              Reintentar
            </button>
          )}
        </div>
      )}

      {/* Optional Controls Guide */}
      {showHelp && (
        <div className="pointer-events-auto self-end mr-0 mt-2 mb-auto border border-slate-700 bg-[#0b0f16]/95 p-3 text-xs text-slate-300 max-w-[260px] space-y-1">
          <div className="font-semibold text-white mb-1">Teclado y Mouse</div>
          <div>WASD / Flechas · Moverse</div>
          <div>Arrastrar mouse · Girar cámara</div>
          <div>Shift · Correr · Espacio · Saltar</div>
          <div>C / Ctrl · Agacharse (sigilo)</div>
          <div>F · Atacar · B · Tienda</div>
          <div>1 Cortador · E EMP · Q Sombra · 2 Adrenalina · R Botiquín</div>

          <div className="pt-2 mt-2 border-t border-slate-700/80">
            <div className="font-semibold text-amber-300 mb-1">Mando Nintendo Switch USB</div>
            <div className={gamepadName ? 'text-emerald-400 mb-1' : 'text-slate-400 mb-1'}>
              {gamepadName ? `Conectado: ${gamepadName}` : 'Conéctalo por USB y pulsa cualquier botón'}
            </div>
            <div>Stick izq. · Moverse · Stick der. · Cámara</div>
            <div>Abajo / R3 · Agacharse (sigilo)</div>
            <div>ZL / L3 · Correr · B · Saltar</div>
            <div>A / ZR · Atacar · + · Tienda</div>
            <div>L Cortador · Y EMP · X Sombra · R Botiquín · − Adrenalina</div>
          </div>
        </div>
      )}

      {/* Bottom Row: Touch Controls / Collapsible Shop Dock / Minimap */}
      <div className="mt-auto flex items-end justify-between gap-3">
        {/* Bottom-Left: Touch-friendly D-pad on small/touch screens, quick action hint on desktop */}
        <div className="pointer-events-auto flex flex-col gap-2">
          <div className="hidden lg:flex items-center gap-2 text-[11px] text-slate-300 bg-[#0b0f16]/80 border border-slate-700/70 px-3 py-1.5">
            <span>WASD Mover</span>
            <span className="text-slate-600">·</span>
            <span>C Agacharse</span>
            <span className="text-slate-600">·</span>
            <span>F Atacar</span>
          </div>

          <div className="lg:hidden grid grid-cols-3 gap-1 w-[114px]">
            <div />
            <button
              type="button"
              onPointerDown={() => onTouchMove(0, -1, true)}
              onPointerUp={() => onTouchMove(0, 0, false)}
              onPointerLeave={() => onTouchMove(0, 0, false)}
              className="h-10 border border-slate-600 bg-[#0b0f16]/85 text-xs font-bold"
            >
              ↑
            </button>
            <div />
            <button
              type="button"
              onPointerDown={() => onTouchMove(-1, 0, true)}
              onPointerUp={() => onTouchMove(0, 0, false)}
              onPointerLeave={() => onTouchMove(0, 0, false)}
              className="h-10 border border-slate-600 bg-[#0b0f16]/85 text-xs font-bold"
            >
              ←
            </button>
            <button
              type="button"
              onPointerDown={() => onTouchMove(0, 1, true)}
              onPointerUp={() => onTouchMove(0, 0, false)}
              onPointerLeave={() => onTouchMove(0, 0, false)}
              className="h-10 border border-slate-600 bg-[#0b0f16]/85 text-xs font-bold"
            >
              ↓
            </button>
            <button
              type="button"
              onPointerDown={() => onTouchMove(1, 0, true)}
              onPointerUp={() => onTouchMove(0, 0, false)}
              onPointerLeave={() => onTouchMove(0, 0, false)}
              className="h-10 border border-slate-600 bg-[#0b0f16]/85 text-xs font-bold"
            >
              →
            </button>
          </div>
        </div>

        {/* Bottom-Center: Collapsible Equipment & Shop Dock */}
        <div className="pointer-events-auto flex flex-col items-center max-w-[min(780px,92vw)]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onAttack}
              className="border border-amber-500/70 bg-amber-600/90 hover:bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
            >
              <Swords className="w-3.5 h-3.5" />
              Atacar (F)
            </button>
            <button
              type="button"
              onClick={onToggleCrouch}
              className={`border px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                localPlayer.crouching
                  ? 'border-sky-400 bg-sky-600/90 text-white'
                  : 'border-slate-600 bg-[#0b0f16]/90 text-slate-200 hover:bg-slate-800'
              }`}
            >
              {localPlayer.crouching ? 'De pie (C)' : 'Agacharse (C)'}
            </button>
            <button
              type="button"
              onClick={onJump}
              className="lg:hidden border border-slate-600 bg-[#0b0f16]/90 px-3 py-1.5 text-xs font-semibold text-slate-200 whitespace-nowrap"
            >
              Saltar
            </button>
            <button
              type="button"
              onClick={onToggleShop}
              className="border border-slate-700/90 bg-[#0b0f16]/92 hover:bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-100 flex items-center gap-1.5 whitespace-nowrap"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-amber-400" />
              Tienda y Equipo (B)
              {shopOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          </div>

          {shopOpen && (
            <div className="mt-1.5 w-full border border-slate-700/90 bg-[#0b0f16]/94 p-2.5 shadow-2xl">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {availableItems.map((item) => {
                  const maxed = isOwnedMax(item.id);
                  const charge = getCharge(item.id);
                  const canAfford = localPlayer.coins >= item.cost && !maxed;
                  return (
                    <div
                      key={item.id}
                      className="border border-slate-700/70 bg-slate-900/70 p-2 flex flex-col justify-between gap-1.5"
                    >
                      <div>
                        <div className="flex items-baseline justify-between gap-1">
                          <span className="text-xs font-semibold text-white truncate">{item.name}</span>
                          <span className="text-[10px] text-slate-400 shrink-0">{item.category}</span>
                        </div>
                        <p className="mt-0.5 text-[10px] leading-snug text-slate-400">{item.desc}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() => onBuyItem(item.id)}
                          className={`flex-1 px-2 py-1 text-[11px] font-mono font-bold tabular-nums transition-colors ${
                            maxed
                              ? 'bg-slate-800 text-emerald-400 cursor-default'
                              : canAfford
                                ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {maxed ? 'Máximo' : `${item.cost} mon.`}
                        </button>
                        {item.consumable && charge > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              onUseItem(
                                item.id as 'laser_cutter' | 'emp_smoke' | 'stealth_cloak' | 'speed_drink' | 'medkit'
                              )
                            }
                            className="px-2 py-1 text-[11px] font-semibold bg-sky-600 text-white hover:bg-sky-500 whitespace-nowrap"
                          >
                            Usar ({charge})
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick consumable bar when shop is collapsed */}
          {!shopOpen && (localPlayer.cutterCharges > 0 || localPlayer.empCharges > 0 || localPlayer.stealthCharges > 0 || localPlayer.boostCharges > 0 || localPlayer.medkitCharges > 0) && (
            <div className="mt-1.5 flex items-center gap-1.5 flex-wrap justify-center">
              {localPlayer.cutterCharges > 0 && (
                <button type="button" onClick={() => onUseItem('laser_cutter')} className="border border-amber-500/60 bg-[#0b0f16]/90 px-2.5 py-1 text-[11px] text-amber-300">
                  1 · Cortador ({localPlayer.cutterCharges})
                </button>
              )}
              {localPlayer.empCharges > 0 && (
                <button type="button" onClick={() => onUseItem('emp_smoke')} className="border border-sky-500/60 bg-[#0b0f16]/90 px-2.5 py-1 text-[11px] text-sky-300">
                  E · EMP ({localPlayer.empCharges})
                </button>
              )}
              {localPlayer.stealthCharges > 0 && (
                <button type="button" onClick={() => onUseItem('stealth_cloak')} className="border border-indigo-400/60 bg-[#0b0f16]/90 px-2.5 py-1 text-[11px] text-indigo-200">
                  Q · Sombra ({localPlayer.stealthCharges})
                </button>
              )}
              {localPlayer.boostCharges > 0 && (
                <button type="button" onClick={() => onUseItem('speed_drink')} className="border border-emerald-400/60 bg-[#0b0f16]/90 px-2.5 py-1 text-[11px] text-emerald-300">
                  2 · Adrenalina ({localPlayer.boostCharges})
                </button>
              )}
              {localPlayer.medkitCharges > 0 && (
                <button type="button" onClick={() => onUseItem('medkit')} className="border border-emerald-400/60 bg-[#0b0f16]/90 px-2.5 py-1 text-[11px] text-emerald-300">
                  R · Botiquín ({localPlayer.medkitCharges})
                </button>
              )}
            </div>
          )}
        </div>

        {/* Bottom-Right: Live Tactical Minimap */}
        <div className="pointer-events-auto hidden sm:block">
          <Minimap snapshot={snapshot} localPlayerId={localPlayer.id} />
        </div>
      </div>
    </div>
  );
}
