import { WALL, type Snapshot } from '../../../../packages/core/src/index.ts';

type Context = CanvasRenderingContext2D;
export type Layer = 'team' | 'private' | 'scent';

function roof(ctx: Context, u: number, boundaries: boolean[], seed: number): void {
  const [north, east, south, west] = boundaries;
  ctx.fillStyle = ['#2a4051', '#2c4253', '#2b4152'][seed % 3];
  ctx.fillRect(0, 0, u + 0.4, u + 0.4);
  ctx.fillStyle = '#172839';
  if (south) ctx.fillRect(0, u * 0.75, u + 0.4, u * 0.25);
  if (east) ctx.fillRect(u * 0.87, 0, u * 0.13, u);
  const bottom = south ? u * 0.75 : u + 0.4;
  const width = east ? u * 0.87 : u + 0.4;
  ctx.fillStyle = '#516477';
  if (north) ctx.fillRect(0, 0, width, 0.9);
  if (west) ctx.fillRect(0, 0, 0.9, bottom);
  ctx.fillStyle = '#405668';
  if (east) ctx.fillRect(width - 0.8, 0, 0.8, bottom);
  if (south) ctx.fillRect(0, bottom - 0.8, width, 0.8);
  if (seed % 9 === 0 && u > 7) {
    ctx.fillStyle = '#213545';
    ctx.fillRect(u * 0.24, u * 0.27, u * 0.44, u * 0.34);
    ctx.fillStyle = '#3a5062';
    ctx.fillRect(u * 0.24, u * 0.2, u * 0.44, u * 0.3);
  }
}

function terrain(ctx: Context, frame: Snapshot, layer: Layer, u: number): void {
  const { width, height, focus, signal, surveyed } = frame;
  const local = layer === 'private';
  const map = local ? focus.known : frame.terrain;
  const scanned = (i: number) => local ? map[i] === 1 : surveyed[i] === 1;
  const visible = new Set(focus.visible);
  ctx.fillStyle = '#0b1923';
  ctx.fillRect(0, 0, width * u, height * u);

  for (let i = 0; i < map.length; i++) {
    const x = i % width;
    const y = Math.floor(i / width);
    ctx.save();
    ctx.translate(x * u, y * u);
    if (map[i] === WALL) {
      roof(ctx, u, [
        map[i - width] !== WALL, x === width - 1 || map[i + 1] !== WALL,
        map[i + width] !== WALL, x === 0 || map[i - 1] !== WALL,
      ], i * 17 % 103);
    } else {
      if (layer === 'scent' && signal[i] > 0.01) {
        ctx.fillStyle = 'rgba(52,233,197,' + Math.min(0.9, Math.sqrt(signal[i]) * 0.87) + ')';
        ctx.fillRect(0, 0, u, u);
      } else if (scanned(i) && layer !== 'scent') {
        ctx.fillStyle = visible.has(i) ? '#1c645e' : '#103c3e';
        ctx.fillRect(0, 0, u + 0.45, u + 0.45);
        ctx.fillStyle = '#33887b9c';
        if (!scanned(i - width) && map[i - width] !== WALL) ctx.fillRect(0, 0, u, 1);
        if (!scanned(i + width) && map[i + width] !== WALL) ctx.fillRect(0, u - 1, u, 1);
        if (!scanned(i - 1) && map[i - 1] !== WALL) ctx.fillRect(0, 0, 1, u);
        if (!scanned(i + 1) && map[i + 1] !== WALL) ctx.fillRect(u - 1, 0, 1, u);
      }
      ctx.fillStyle = '#8fb9ce16';
      ctx.fillRect(0, 0, u, 0.65);
      ctx.fillRect(0, 0, 0.65, u);
      if (x % 8 === 0 && y % 8 === 0 && x > 0 && y > 0) {
        ctx.fillStyle = '#8fc4d266';
        ctx.fillRect(-2.5, -0.5, 5, 1);
        ctx.fillRect(-0.5, -2.5, 1, 5);
      }
    }
    ctx.restore();
  }
  if (local) {
    ctx.fillStyle = '#83e3ec';
    for (const i of focus.frontiers) {
      ctx.fillRect((i % width + 0.35) * u, (Math.floor(i / width) + 0.35) * u, u * 0.3, u * 0.3);
    }
  }
}

function beacon(ctx: Context, r: number): void {
  const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 2.5);
  glow.addColorStop(0, '#ffb24492');
  glow.addColorStop(1, '#ff962000');
  ctx.fillStyle = glow;
  ctx.fillRect(-3 * r, -3 * r, 6 * r, 6 * r);
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.44, 0, 2 * Math.PI);
  ctx.strokeStyle = '#ffb64d78';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, 2 * Math.PI);
  ctx.fillStyle = '#4d381f';
  ctx.fill();
  ctx.strokeStyle = '#ffbc62';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#ffd080';
  ctx.fillRect(-r * 0.56, -r * 0.14, r * 1.12, r * 0.28);
  ctx.fillRect(-r * 0.14, -r * 0.56, r * 0.28, r * 1.12);
}

export function baseMap(ctx: Context, frame: Snapshot, layer: Layer, u: number): void {
  terrain(ctx, frame, layer, u);
  const { width, focus } = frame;
  for (const cell of frame.located) {
    if (layer === 'private' && !focus.known[cell]) continue;
    ctx.save();
    ctx.translate((cell % width + 0.5) * u, (Math.floor(cell / width) + 0.5) * u);
    beacon(ctx, Math.max(u * 0.64, 3.7));
    ctx.restore();
  }
  if (layer === 'scent') return;
  for (const robot of frame.robots) {
    if (!robot.active || (layer === 'private' && robot.id !== focus.id)) continue;
    const { trail } = robot;
    ctx.lineCap = 'round';
    for (let k = 1; k < trail.length; k++) {
      const a = trail[k - 1];
      const b = trail[k];
      ctx.beginPath();
      ctx.moveTo((a % width + 0.5) * u, (Math.floor(a / width) + 0.5) * u);
      ctx.lineTo((b % width + 0.5) * u, (Math.floor(b / width) + 0.5) * u);
      ctx.strokeStyle = 'rgba(93,241,191,' + (0.08 + 0.7 * k / trail.length) + ')';
      ctx.lineWidth = Math.max(1, u * 0.12);
      ctx.stroke();
    }
  }
}
