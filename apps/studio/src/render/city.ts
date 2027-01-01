import { WALL, type Snapshot } from '../../../../packages/core/src/index.ts';
import type { Layer } from './terrain.ts';

type Context = CanvasRenderingContext2D;
type Coordinate = [number, number];

/** Orthographic camera. XY is the navigation plane. Z is the rendered height in cells. */
export class Camera {
  angle = -0.24;
  tilt = 0.69;
  zoom = 1;
  dx = 0;
  dy = 0;
  scale = 1;
  cx = 0;
  cy = 0;
  midX = 0;
  midY = 0;

  fit(width: number, height: number, frame: Snapshot): void {
    const a = Math.abs(Math.cos(this.angle));
    const b = Math.abs(Math.sin(this.angle));
    this.scale = this.zoom * Math.min(width / (a * frame.width + b * frame.height + 2),
      height / ((b * frame.width + a * frame.height) * Math.cos(this.tilt) + (this.tilt ? 6 : 2)));
    this.cx = width / 2 + this.dx;
    this.cy = height / 2 + this.dy + Math.sin(this.tilt) * this.scale;
    this.midX = frame.width / 2;
    this.midY = frame.height / 2;
  }

  project(x: number, y: number, z = 0): Coordinate {
    const a = Math.cos(this.angle), b = Math.sin(this.angle);
    const horizontal = (x - this.midX) * a - (y - this.midY) * b;
    const depth = (x - this.midX) * b + (y - this.midY) * a;
    return [this.cx + horizontal * this.scale,
      this.cy + (depth * Math.cos(this.tilt) - z * Math.sin(this.tilt)) * this.scale];
  }

  point(cell: number, z = 0): Coordinate {
    const width = this.midX * 2;
    return this.project(cell % width + 0.5, Math.floor(cell / width) + 0.5, z);
  }

  ground(px: number, py: number): Coordinate {
    const a = Math.cos(this.angle), b = Math.sin(this.angle);
    const x = (px - this.cx) / this.scale;
    const y = (py - this.cy) / (this.scale * Math.cos(this.tilt));
    return [Math.floor(this.midX + a * x + b * y), Math.floor(this.midY + a * y - b * x)];
  }
}

function face(ctx: Context, points: Coordinate[], color: string, edge?: string): void {
  ctx.beginPath();
  for (const p of points) ctx.lineTo(...p);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (edge) {
    ctx.strokeStyle = edge;
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
}

/** Group adjacent walls into connected roofs and draw their exposed facades back to front. */
export function buildings(ctx: Context, frame: Snapshot, layer: Layer, camera: Camera): void {
  const { width } = frame;
  const raw = layer === 'private' ? frame.focus.known : frame.terrain;
  const surface = frame.geography?.surface;
  const map = surface ? raw.map((cell, i) => surface[i] >= 2 ? 0 : cell) : raw;
  const seen = new Set<number>();
  const pieces: { cell: number; height: number; depth: number }[] = [];
  const woodland = frame.name === 'Pine Reserve';
  const water = frame.name === 'River Crossing';
  for (let i = 0; i < map.length; i++) {
    if (map[i] !== WALL || seen.has(i)) continue;
    const group = [i];
    seen.add(i);
    const height = woodland ? 1.3 : water ? 0.12 : 0.95 + ((i * 43 + frame.seed) % 19) / 8;
    for (const c of group) {
      pieces.push({ cell: c, height, depth: camera.point(c)[1] });
      for (const next of [c - 1, c + 1, c - width, c + width]) {
        if (Math.abs(c % width - next % width) <= 1 && !seen.has(next) && map[next] === WALL) {
          group.push(next);
          seen.add(next);
        }
      }
    }
  }
  const u = camera.scale;
  const point = (i: number, x: number, y: number, z: number) =>
    camera.project(i % width + x, Math.floor(i / width) + y, z);
  for (const { cell: i, height: z } of pieces) {
    const cast = z * 0.48;
    face(ctx, [point(i, -cast, cast, 0), point(i, 1 - cast, cast, 0),
      point(i, 1 - cast, 1 + cast, 0), point(i, -cast, 1 + cast, 0)], '#01071165');
  }
  pieces.sort((a, b) => a.depth - b.depth);
  for (const { cell: i, height: z } of pieces) {
    const p = (x: number, y: number, h = z) => point(i, x, y, h);
    if (woodland) {
      const [x, y] = camera.point(i);
      const h = (0.9 + (i % 7) * 0.12) * u;
      face(ctx, [[x - u * 0.63, y], [x, y - h * 1.5], [x, y + u * 0.25]], '#225749');
      face(ctx, [[x + u * 0.63, y], [x, y - h * 1.5], [x, y + u * 0.25]], '#418471');
      continue;
    }
    const roof = water ? '#1c4a70' : z > 2.3 ? '#476175' : z > 1.65 ? '#3c5468' : '#334a5e';
    const sides = [
      [0, 0, 1, 0, i - width], [1, 0, 1, 1, i + 1], [1, 1, 0, 1, i + width], [0, 1, 0, 0, i - 1],
    ];
    for (const [x, y, ex, ey, n] of sides) {
      if (map[n] === WALL && Math.abs(i % width - n % width) <= 1) continue;
      const [a, b] = p(x, y);
      const [c, d] = p(ex, ey);
      if (c > a) continue;
      face(ctx, [[a, b], [c, d], p(ex, ey, 0), p(x, y, 0)], x === ex ? '#172939' : '#24394b', '#162737');
      if (u > 7 && !water) {
        for (let j = 0.4; j < z; j += 0.65) {
          const offset = j * u * Math.sin(camera.tilt);
          ctx.strokeStyle = (i + Math.floor(j * 2)) % 9 === 0 ? '#ffcc838c' : '#79abc658';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(a * 0.83 + c * 0.17, b * 0.83 + d * 0.17 + offset);
          ctx.lineTo(a * 0.17 + c * 0.83, b * 0.17 + d * 0.83 + offset);
          ctx.stroke();
        }
      }
    }
    face(ctx, [p(-0.025, -0.025), p(1.025, -0.025), p(1.025, 1.025), p(-0.025, 1.025)], roof, roof);
    for (const [x, y, ex, ey, n] of sides) {
      if (map[n] === WALL && Math.abs(i % width - n % width) <= 1) continue;
      ctx.beginPath();
      ctx.moveTo(...p(x, y));
      ctx.lineTo(...p(ex, ey));
      ctx.strokeStyle = '#9fbfce91';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
    if (!water && i % 7 === 0 && u > 7) {
      face(ctx, [p(0.16, 0.28), p(0.75, 0.28), p(0.75, 0.76), p(0.16, 0.76)], '#24384b', '#587588');
    }
  }
}
