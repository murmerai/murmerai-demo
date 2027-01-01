
import type { Robot, Snapshot } from '../../../../packages/core/src/index.ts';
import type { Camera } from './city.ts';
import type { Pose } from './motion.ts';

type Context = CanvasRenderingContext2D;
export interface ScreenPose extends Pose { px: number; py: number }

export function project(cam: Camera, pose: Pose): ScreenPose {
  const [px, py] = cam.project(pose.x, pose.y);
  const angle = pose.heading + cam.angle;
  const heading = Math.atan2(Math.sin(angle) * Math.cos(cam.tilt), Math.cos(angle));
  return { ...pose, px, py, heading };
}

export function trail(ctx: Context, cam: Camera, r: Robot, p: ScreenPose, selected: boolean): void {
  const length = r.trail.length - p.ahead;
  if (!r.active || length < 1) return;
  const [x, y] = cam.point(r.trail[0]);
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 1; i < length; i++) {
    const [a, b] = cam.point(r.trail[i]);
    const [c, d] = i + 1 < length ? cam.point(r.trail[i + 1]) : [p.px, p.py];
    ctx.quadraticCurveTo(a, b, a + (c - a) * 0.35, b + (d - b) * 0.35);
  }
  ctx.lineTo(p.px, p.py);
  ctx.lineWidth = Math.max(1, Math.min(3, cam.scale * 0.105));
  const color = p.carrying ? '#ffc171' : '#5df1bf';
  if (Math.hypot(p.px - x, p.py - y) > 2) {
    const fade = ctx.createLinearGradient(x, y, p.px, p.py);
    fade.addColorStop(0, color + '0d');
    fade.addColorStop(1, color + (selected ? 'eb' : 'aa'));
    ctx.strokeStyle = fade;
  } else ctx.strokeStyle = color + '55';
  ctx.stroke();
}

/** The lamp illustrates the selected unit's bearing. Clip it to its sensor
 * footprint so even a zoomed-in light cannot reveal an unseen street. */
export function lamp(ctx: Context, f: Snapshot, cam: Camera, p: ScreenPose): void {
  const r = Math.min(3.3, f.rules.radius + 0.5) * cam.scale;
  if (r < 12 || !f.robots[f.focus.id].active) return;
  ctx.save();
  ctx.beginPath();
  ctx.save();
  ctx.translate(...cam.project(0, 0));
  ctx.scale(1, Math.cos(cam.tilt));
  ctx.rotate(cam.angle);
  ctx.scale(cam.scale, cam.scale);
  for (const c of f.focus.visible) {
    if (f.focus.known[c] === 1) ctx.rect(c % f.width, Math.floor(c / f.width), 1, 1);
  }
  ctx.restore();
  ctx.clip();
  ctx.translate(p.px, p.py);
  ctx.rotate(p.heading);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  light.addColorStop(0, '#e8fff69c');
  light.addColorStop(1, '#a5ffef00');
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r, -0.56, 0.56);
  ctx.fill();
  ctx.restore();
}

function chassis(ctx: Context, color: string, carrying: boolean, active: boolean): void {
  ctx.fillStyle = '#04101cdc';
  ctx.beginPath();
  ctx.roundRect(-0.88, -0.69, 1.8, 1.44, 0.26);
  ctx.fill();
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#19313e';
    ctx.fillRect(-0.8, side * 0.56 - 0.12, 1.53, 0.24);
    ctx.fillStyle = '#899aa5';
    for (let i = 0; i < 6; i++) ctx.fillRect(-0.71 + i * 0.26, side * 0.58 - 0.08, 0.065, 0.16);
    ctx.fillStyle = active ? '#ff796e' : '#53626a';
    ctx.fillRect(-0.82, side * 0.36 - 0.1, 0.14, 0.2);
    ctx.fillStyle = active ? 'white' : '#53626a';
    ctx.fillRect(0.7, side * 0.35 - 0.1, 0.21, 0.2);
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-0.69, -0.47, 1.38, 0.94, 0.14);
  ctx.fill();
  ctx.fillStyle = '#143a46';
  ctx.fillRect(0.32, -0.36, 0.25, 0.72);
  if (carrying) {
    ctx.fillStyle = '#753e19';
    ctx.fillRect(-0.31, -0.33, 0.19, 0.66);
    ctx.fillRect(-0.55, -0.095, 0.66, 0.19);
  } else {
    ctx.beginPath();
    ctx.moveTo(0.14, 0);
    ctx.lineTo(-0.44, -0.32);
    ctx.lineTo(-0.29, 0);
    ctx.lineTo(-0.44, 0.32);
    ctx.fill();
  }
}

export function vehicle(ctx: Context, u: number, p: ScreenPose, r: Robot, selected: boolean, time: number): void {
  const color = !r.active ? '#8f9baa' : p.carrying ? '#ffc171' : '#61ffd1';
  const size = Math.max(4, Math.min(23, u * (u < 16 ? 0.71 : 0.62)));
  ctx.save();
  ctx.translate(p.px, p.py);
  if (r.service && time >= r.service.start) {
    const ratio = Math.min(1, (time - r.service.start) / (r.service.end - r.service.start));
    const radius = size * 1.38;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#172832';
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = r.service.kind === 'boarding' ? '#ffce85' : '#97c8ff';
    ctx.beginPath();
    ctx.arc(0, 0, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
    ctx.stroke();
  }
  ctx.rotate(p.heading);
  if (selected || p.carrying) {
    ctx.beginPath();
    ctx.arc(0, 0, size * (selected ? 1.61 : 1.16), 0, 2 * Math.PI);
    ctx.fillStyle = color + '26';
    ctx.fill();
    ctx.strokeStyle = selected ? '#e7fff8' : color;
    ctx.lineWidth = selected ? 1.4 : 1;
    ctx.stroke();
  }
  if (u >= 16) {
    ctx.scale(size, size);
    chassis(ctx, color, p.carrying, r.active);
  } else {
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.8, -size * 0.71);
    ctx.lineTo(-size * 0.43, 0);
    ctx.lineTo(-size * 0.8, size * 0.71);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#09232b';
    ctx.stroke();
    ctx.fillStyle = selected && r.active && !p.carrying ? '#efffff' : color;
    ctx.fill();
  }
  ctx.restore();
}
