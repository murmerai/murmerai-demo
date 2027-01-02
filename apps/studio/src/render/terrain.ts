import { WALL, type Snapshot } from '../../../../packages/core/src/index.ts';

type Context = CanvasRenderingContext2D;
export type Layer = 'team' | 'private' | 'scent' | 'radio' | 'traffic';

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

/** The grid and roofs change only after editing, moving the camera or
 * revealing new walls. One grid path replaces per-cell canvas state. */
export function streets(ctx: Context, frame: Snapshot, layer: Layer, u: number, spatial: boolean): void {
  const { width, height } = frame;
  const map = layer === 'private' ? frame.focus.known : frame.terrain;
  ctx.strokeStyle = '#8fb9ce19';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  for (let x = 1; x < width; x++) {
    ctx.moveTo(x * u, 0);
    ctx.lineTo(x * u, height * u);
  }
  for (let y = 1; y < height; y++) {
    ctx.moveTo(0, y * u);
    ctx.lineTo(width * u, y * u);
  }
  ctx.stroke();
  ctx.fillStyle = '#8fc4d266';
  for (let x = 8; x < width; x += 8) for (let y = 8; y < height; y += 8) {
    ctx.fillRect(x * u - 2.5, y * u - 0.5, 5, 1);
    ctx.fillRect(x * u - 0.5, y * u - 2.5, 1, 5);
  }
  if (spatial) return;
  for (let i = 0; i < map.length; i++) {
    if (map[i] !== WALL || (frame.geography?.surface[i] ?? 0) >= 2) continue;
    const x = i % width, y = Math.floor(i / width);
    ctx.save();
    ctx.translate(x * u, y * u);
    roof(ctx, u, [
      map[i - width] !== WALL, x === width - 1 || map[i + 1] !== WALL,
      map[i + width] !== WALL, x === 0 || map[i - 1] !== WALL,
    ], i * 17 % 103);
    ctx.restore();
  }
}

/** Imported streets stay visible beneath coverage, including in open travel mode.
 * Outside land and off-network areas are impassable, with zero building height. */
function geography(ctx: Context, frame: Snapshot, layer: Layer, u: number): void {
  const { width, geography: geo, focus } = frame;
  if (!geo) return;
  const surface = geo.surface;
  const colors = ['', '#5a9ec985', '#050d14', '#15262c'];
  const hidden = (i: number) => layer === 'private' && !focus.known[i];
  for (let i = 0; i < surface.length;) {
    const value = surface[i];
    if (value === 0 || hidden(i)) { i++; continue; }
    const start = i++;
    while (i % width && surface[i] === value && !hidden(i)) i++;
    ctx.fillStyle = colors[value];
    ctx.fillRect(start % width * u, Math.floor(start / width) * u, (i - start) * u + 0.35, u + 0.35);
  }
}

/** Merge adjacent scanned cells into horizontal strips. */
export function coverage(ctx: Context, frame: Snapshot, layer: Layer, u: number): void {
  const { width, height, focus, signal, surveyed } = frame;
  ctx.fillStyle = '#0b1923';
  ctx.fillRect(0, 0, width * u, height * u);
  if (layer === 'scent') {
    ctx.fillStyle = '#34e9c5';
    for (let i = 0; i < signal.length; i++) {
      if (signal[i] <= 0.01) continue;
      ctx.globalAlpha = Math.min(0.9, Math.sqrt(signal[i]) * 0.87);
      ctx.fillRect(i % width * u, Math.floor(i / width) * u, u, u);
    }
    ctx.globalAlpha = 1;
    geography(ctx, frame, layer, u);
    return;
  }
  const scanned = layer === 'private' ? focus.known : surveyed;
  ctx.fillStyle = '#10383b';
  for (let i = 0; i < scanned.length;) {
    if (scanned[i] !== 1) { i++; continue; }
    const first = i++;
    while (i % width && scanned[i] === 1) i++;
    ctx.fillRect(first % width * u, Math.floor(first / width) * u, (i - first) * u + 0.4, u + 0.4);
  }
  geography(ctx, frame, layer, u);
  ctx.fillStyle = '#1c645e';
  for (const i of focus.visible) {
    if (scanned[i] === 1) ctx.fillRect(i % width * u, Math.floor(i / width) * u, u, u);
  }
  if (layer === 'private') {
    ctx.fillStyle = '#83e3ec';
    for (const i of focus.frontiers) {
      ctx.fillRect((i % width + 0.35) * u, (Math.floor(i / width) + 0.35) * u, u * 0.3, u * 0.3);
    }
  }
}

export function beacon(ctx: Context, r: number): void {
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
