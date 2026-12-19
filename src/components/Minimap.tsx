import { useEffect, useRef } from 'react';
import { EXIT_GATE_POS, INITIAL_LASERS, MAP_BOUNDS, OBSTACLES, ZONES } from '../game/prisonMap.ts';
import type { MatchSnapshot } from '../game/types.ts';

interface MinimapProps {
  snapshot: MatchSnapshot;
  localPlayerId: string | null;
}

export function Minimap({ snapshot, localPlayerId }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const worldW = MAP_BOUNDS.maxX - MAP_BOUNDS.minX;
    const worldD = MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ;
    const pad = 8;
    const sx = (w - pad * 2) / worldW;
    const sz = (h - pad * 2) / worldD;

    const toX = (x: number) => pad + (x - MAP_BOUNDS.minX) * sx;
    const toY = (z: number) => pad + (z - MAP_BOUNDS.minZ) * sz;

    // Background
    ctx.fillStyle = 'rgba(11, 15, 22, 0.9)';
    ctx.fillRect(0, 0, w, h);

    const localPlayer = snapshot.players.find((p) => p.id === localPlayerId);

    // Zone fills (unvisited highlighted gently for prisoners)
    for (const z of ZONES) {
      const visited = localPlayer?.visitedZones.includes(z.id);
      ctx.fillStyle =
        localPlayer?.role === 'prisoner' && !visited
          ? `${z.color}26`
          : 'rgba(51, 65, 85, 0.25)';
      ctx.fillRect(toX(z.x - z.w / 2), toY(z.z - z.d / 2), z.w * sx, z.d * sz);

      ctx.fillStyle = visited ? 'rgba(148, 163, 184, 0.55)' : 'rgba(241, 245, 249, 0.78)';
      ctx.font = '600 8px Plus Jakarta Sans, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(z.shortName, toX(z.x), toY(z.z) + 3);
    }

    // Walls & Obstacles
    for (const ob of OBSTACLES) {
      ctx.fillStyle = ob.kind === 'bars' || ob.kind === 'fence' ? 'rgba(148, 163, 184, 0.55)' : 'rgba(100, 116, 139, 0.85)';
      ctx.fillRect(toX(ob.x - ob.w / 2), toY(ob.z - ob.d / 2), Math.max(1.5, ob.w * sx), Math.max(1.5, ob.d * sz));
    }

    // Lasers (support both X-axis and Z-axis gates)
    for (const laser of INITIAL_LASERS) {
      const state = snapshot.lasers.find((l) => l.id === laser.id);
      ctx.fillStyle = state?.active ? '#ef4444' : state?.warning ? '#f59e0b' : 'rgba(100, 116, 139, 0.35)';
      if (laser.axis === 'z') {
        ctx.fillRect(toX(laser.x - 0.5), toY(laser.z - laser.d / 2), 2.5, Math.max(4, laser.d * sz));
      } else {
        ctx.fillRect(toX(laser.x - laser.w / 2), toY(laser.z - 0.5), Math.max(4, laser.w * sx), 2.5);
      }
    }

    // Room Objectives (terminals)
    for (const obj of snapshot.roomObjectives) {
      const ox = toX(obj.x);
      const oy = toY(obj.z);
      ctx.fillStyle = obj.completed ? '#22c55e' : obj.progress > 0 ? '#f59e0b' : '#38bdf8';
      ctx.strokeStyle = '#0b0f16';
      ctx.lineWidth = 1;
      ctx.fillRect(ox - 2.8, oy - 2.8, 5.6, 5.6);
      ctx.strokeRect(ox - 2.8, oy - 2.8, 5.6, 5.6);
    }

    // Exit Gate marker
    ctx.fillStyle = snapshot.gateOpen ? '#22c55e' : '#ef4444';
    ctx.fillRect(toX(-5), toY(-38.2), 10 * sx, 3.2);
    ctx.fillStyle = snapshot.gateOpen ? '#86efac' : '#fca5a5';
    ctx.font = '700 8px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SALIDA', toX(EXIT_GATE_POS.x), toY(-40.8));

    // Coins
    ctx.fillStyle = '#fbbf24';
    for (const c of snapshot.coins) {
      if (!c.active) continue;
      ctx.beginPath();
      ctx.arc(toX(c.x), toY(c.z), 1.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dropped Master Key
    if (snapshot.key.status === 'dropped') {
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(toX(snapshot.key.x), toY(snapshot.key.z), 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Players & Police
    const serverNow = snapshot.serverTime;
    for (const p of snapshot.players) {
      if (!p.alive) continue;
      // Hide stealth prisoners from police minimap
      if (localPlayer?.role === 'police' && p.role === 'prisoner' && serverNow < p.stealthUntil) continue;

      const px = toX(p.x);
      const py = toY(p.z);
      ctx.beginPath();
      if (p.id === localPlayerId) {
        ctx.fillStyle = '#ffffff';
        ctx.arc(px, py, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (p.role === 'police') {
        ctx.fillStyle = p.isCommander ? '#fbbf24' : '#3b82f6';
        ctx.arc(px, py, p.isCommander ? 3.8 : 2.9, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#fb923c';
        ctx.arc(px, py, 2.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [snapshot, localPlayerId]);

  return (
    <div className="border border-slate-700/80 bg-[#0b0f16]/90 overflow-hidden shadow-lg">
      <canvas ref={canvasRef} width={154} height={162} className="block" />
    </div>
  );
}
