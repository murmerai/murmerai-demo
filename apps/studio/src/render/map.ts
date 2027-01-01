import type { Snapshot } from '../../../../packages/core/src/index.ts';
import { baseMap, type Layer } from './terrain.ts';

type Context = CanvasRenderingContext2D;
type Point = { x: number; y: number };

function context(canvas: HTMLCanvasElement): Context {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable');
  return ctx;
}

function glyph(ctx: Context, u: number, active: boolean, selected: boolean): void {
  const r = Math.max(u * 0.82, 4.5);
  ctx.save();
  if (selected) {
    ctx.fillStyle = '#7fffe32c';
    ctx.strokeStyle = '#c2ffed';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(0, 0, 1.6 * r, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(-r * 0.8, -r * 0.71);
  ctx.lineTo(-r * 0.43, 0);
  ctx.lineTo(-r * 0.8, r * 0.71);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#092d2e';
  ctx.stroke();
  ctx.fillStyle = active ? (selected ? '#f1fffc' : '#70ffd2') : '#718092';
  if (active) {
    ctx.shadowColor = '#3dffc7b0';
    ctx.shadowBlur = 8;
  }
  ctx.fill();
  ctx.restore();
}

/** Cache terrain and traces per tick. Interpolation redraws only moving glyphs. */
export class MapView {
  readonly #canvas: HTMLCanvasElement;
  readonly #base = document.createElement('canvas');
  #frame?: Snapshot;
  #layer: Layer = 'team';
  #u = 1;
  #offset = { x: 0, y: 0 };
  #animation = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    const observer = new ResizeObserver(() => {
      if (this.#frame) this.render(this.#frame, this.#layer);
    });
    observer.observe(canvas);
  }

  #point(cell: number): Point {
    const width = this.#frame!.width;
    return { x: (cell % width + 0.5) * this.#u, y: (Math.floor(cell / width) + 0.5) * this.#u };
  }

  hit(event: MouseEvent): { x: number; y: number; robot?: number } {
    const rect = this.#canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left - this.#offset.x) / this.#u;
    const y = (event.clientY - rect.top - this.#offset.y) / this.#u;
    let nearest = 1.65;
    let robot: number | undefined;
    const frame = this.#frame;
    if (frame) {
      for (const r of frame.robots) {
        if (this.#layer === 'private' && r.id !== frame.focus.id && !frame.focus.visible.includes(r.at)) continue;
        const pos = this.#point(r.at);
        const d = Math.hypot(x - pos.x / this.#u, y - pos.y / this.#u);
        if (d < nearest) {
          nearest = d;
          robot = r.id;
        }
      }
    }
    return { x: Math.floor(x), y: Math.floor(y), robot };
  }

  render(frame: Snapshot, layer: Layer, duration = 0): void {
    cancelAnimationFrame(this.#animation);
    this.#frame = frame;
    this.#layer = layer;
    const { width, height } = this.#canvas.getBoundingClientRect();
    if (!width || !height) return;
    const dpi = Math.min(2, devicePixelRatio || 1);
    for (const canvas of [this.#canvas, this.#base]) {
      if (canvas.width !== Math.round(width * dpi)) canvas.width = Math.round(width * dpi);
      if (canvas.height !== Math.round(height * dpi)) canvas.height = Math.round(height * dpi);
    }
    const u = Math.min(width / (frame.width + 2), height / (frame.height + 2));
    this.#u = u;
    this.#offset = { x: (width - u * frame.width) / 2, y: (height - u * frame.height) / 2 };
    const { x, y } = this.#offset;
    const background = context(this.#base);
    background.setTransform(dpi, 0, 0, dpi, 0, 0);
    background.fillStyle = '#08131b';
    background.fillRect(0, 0, width, height);
    background.translate(x, y);
    baseMap(background, frame, layer, u);
    const ctx = context(this.#canvas);
    const start = performance.now();

    const draw = (now: number) => {
      const t = duration > 0 ? Math.min(1, (now - start) / duration) : 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.#base, 0, 0);
      ctx.setTransform(dpi, 0, 0, dpi, x * dpi, y * dpi);
      this.#route(ctx, frame);
      for (const robot of frame.robots) {
        const selected = robot.id === frame.focus.id;
        if (layer === 'private' && !selected && !frame.focus.visible.includes(robot.at)) continue;
        const from = this.#point(robot.last);
        const to = this.#point(robot.at);
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const px = from.x + dx * t;
        const py = from.y + dy * t;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(dx || dy ? Math.atan2(dy, dx) : -Math.PI / 2);
        glyph(ctx, u, robot.active, selected);
        ctx.restore();
        if (selected && u >= 7) this.#label(ctx, px, py, frame);
      }
      if (t < 1) this.#animation = requestAnimationFrame(draw);
    };
    draw(start);
  }

  #route(ctx: Context, frame: Snapshot): void {
    const path = frame.focus.decision?.route.path;
    if (!path?.length) return;
    ctx.save();
    ctx.beginPath();
    for (const cell of path) {
      const { x, y } = this.#point(cell);
      ctx.lineTo(x, y);
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#f5fffe';
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    const { x, y } = this.#point(path[path.length - 1]);
    const r = this.#u * 0.32;
    ctx.strokeRect(x - r, y - r, 2 * r, 2 * r);
    ctx.restore();
  }

  #label(ctx: Context, x: number, y: number, frame: Snapshot): void {
    ctx.save();
    const px = Math.max(0, Math.min(frame.width * this.#u - 46, x - 23));
    const py = y < 43 ? y + this.#u * 1.9 : y - this.#u * 1.9 - 19;
    ctx.fillStyle = '#adffe3';
    ctx.beginPath();
    ctx.roundRect(px, py, 46, 19, 4);
    ctx.fill();
    ctx.fillStyle = '#0a2e29';
    ctx.font = '11px Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('A-' + String(frame.focus.id + 1).padStart(2, '0'), px + 23, py + 13);
    ctx.restore();
  }
}
