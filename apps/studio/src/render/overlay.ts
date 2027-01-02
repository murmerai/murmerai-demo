
import type { Snapshot } from '../../../../packages/core/src/index.ts';
import type { Camera } from './city.ts';
import type { ScreenPose } from './vehicles.ts';

type Context = CanvasRenderingContext2D;

export function radio(ctx: Context, f: Snapshot, poses: ScreenPose[], t: number): void {
  for (const [i, j] of f.links) {
    const a = poses[i], b = poses[j];
    const selected = i === f.focus.id || j === f.focus.id;
    if (!selected && f.links.length > 150) continue;
    ctx.strokeStyle = selected ? '#bdccff' : '#88baff70';
    ctx.lineWidth = selected ? 1.8 : 1;
    ctx.beginPath();
    ctx.moveTo(a.px, a.py);
    ctx.quadraticCurveTo((a.px + b.px) / 2, (a.py + b.py) / 2 - 20, b.px, b.py);
    ctx.stroke();
  }
  // Only a report which actually changed a peer's memory emits a pulse.
  const progress = Math.max(0, t);
  for (const e of f.events) {
    if (e.tick !== f.metrics.tick || e.kind !== 'radio' || e.agent === null || e.peer === undefined) continue;
    const a = poses[e.agent], b = poses[e.peer];
    const x = a.px + (b.px - a.px) * progress;
    const y = a.py + (b.py - a.py) * progress - 40 * progress * (1 - progress);
    ctx.fillStyle = '#eeefff';
    ctx.beginPath();
    ctx.arc(x, y, 3.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function route(ctx: Context, f: Snapshot, c: Camera, p: ScreenPose): void {
  const path = f.focus.decision?.route.path;
  if (!path?.length) return;
  const u = c.scale;
  ctx.beginPath();
  ctx.moveTo(p.px, p.py);
  for (const cell of path) ctx.lineTo(...c.point(cell));
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#081b2a';
  ctx.stroke();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#e1ffff';
  ctx.setLineDash([5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  const [x, y] = c.point(path[path.length - 1]);
  ctx.strokeRect(x - u * 0.35, y - u * 0.35, u * 0.7, u * 0.7);
}

export function label(ctx: Context, f: Snapshot, p: ScreenPose, u: number, width: number, height: number): void {
  if (u <= 5 || p.px < 0 || p.px > width || p.py < 0 || p.py > height) return;
  const left = Math.max(1, Math.min(width - 48, p.px - 24));
  const space = Math.min(42, u * 1.45);
  const top = p.py < space + 23 ? p.py + space : p.py - space - 21;
  ctx.fillStyle = !f.robots[f.focus.id].active ? '#c2cfdb' : p.carrying ? '#ffd095' : '#adffe3';
  ctx.beginPath();
  ctx.roundRect(left, top, 48, 20, 4);
  ctx.fill();
  ctx.fillStyle = '#0a2e29';
  ctx.font = '12px Mono, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('A-' + String(f.focus.id + 1).padStart(2, '0'), left + 24, top + 14);
}

/** The scheduler's actual rolling slots, separate from the spatial trace. */
export function reservations(ctx: Context, f: Snapshot, camera: Camera, poses: ScreenPose[]): void {
  ctx.save();
  ctx.lineCap = 'round';
  for (const selected of [false, true]) {
    for (const p of f.traffic) {
      if ((p.id === f.focus.id) !== selected) continue;
      const yielding = p.mode === 'yield' || p.mode === 'hold';
      const color = yielding ? '#ffc377' : selected ? '#71f0c1' : '#89b3ff';
      ctx.globalAlpha = selected || yielding ? 1 : 0.55;
      ctx.strokeStyle = color;
      ctx.lineWidth = selected ? 3 : 1.6;
      ctx.beginPath();
      ctx.moveTo(poses[p.id].px, poses[p.id].py);
      for (const cell of p.path.slice(1)) ctx.lineTo(...camera.point(cell));
      ctx.stroke();
      for (let t = 1; t < p.path.length; t++) {
        if (p.path[t] === p.path[t - 1]) continue;
        const [x, y] = camera.point(p.path[t]);
        const numbered = selected && camera.scale >= 19;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, numbered ? 7 : selected ? 3 : 2, 0, Math.PI * 2);
        ctx.fill();
        if (numbered) {
          ctx.textAlign = 'center';
          ctx.fillStyle = '#081b2a';
          ctx.font = 'bold 10px sans-serif';
          ctx.fillText(String(t), x, y + 3.5);
        }
      }
      if (p.conflict !== undefined) {
        ctx.strokeStyle = '#ff917b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(...camera.point(p.conflict), Math.max(6, camera.scale * 0.43), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}
