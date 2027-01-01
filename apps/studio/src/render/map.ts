import type { Snapshot } from '../../../../packages/core/src/index.ts';
import { baseMap, beacon, type Layer } from './terrain.ts';
import { Camera, buildings } from './city.ts';

type Context = CanvasRenderingContext2D;

function glyph(ctx: Context, u: number, active: boolean, selected: boolean, carrying: boolean): void {
  const r = Math.max(4, u * 0.76);
  const color = !active ? '#8f9baa' : carrying ? '#ffc171' : '#61ffd1';
  if (selected || carrying) {
    ctx.beginPath();
    ctx.arc(0, 0, r * (selected ? 1.65 : 1.13), 0, 2 * Math.PI);
    ctx.fillStyle = color + '26';
    ctx.fill();
    ctx.strokeStyle = selected ? '#e7fff8' : color;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(-r * 0.8, -r * 0.71);
  ctx.lineTo(-r * 0.43, 0);
  ctx.lineTo(-r * 0.8, r * 0.71);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = '#09232b';
  ctx.stroke();
  ctx.fillStyle = selected && !carrying ? '#efffff' : color;
  ctx.shadowColor = color;
  ctx.shadowBlur = active ? 7 : 0;
  ctx.fill();
}

export class MapView {
  readonly #canvas: HTMLCanvasElement;
  readonly #base = document.createElement('canvas');
  readonly camera = new Camera();
  #frame?: Snapshot;
  #layer: Layer = 'team';
  #animation = 0;
  #yaw = -0.24;
  #pitch = 0.69;
  hover: number | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    new ResizeObserver(() => this.redraw()).observe(canvas);
  }

  redraw(): void {
    if (this.#frame) this.render(this.#frame, this.#layer);
  }

  adjust(zoom: number, dx: number, dy: number): void {
    const c = this.camera;
    c.zoom = Math.max(0.65, Math.min(5, c.zoom * zoom));
    c.dx = Math.min(this.#canvas.clientWidth / 2, Math.max(-this.#canvas.clientWidth / 2, c.dx + dx));
    c.dy = Math.min(this.#canvas.clientHeight / 2, Math.max(-this.#canvas.clientHeight / 2, c.dy + dy));
    this.redraw();
  }

  orient(spatial: boolean, yaw = this.#yaw, pitch = this.#pitch): void {
    this.#yaw = yaw;
    this.#pitch = pitch;
    this.camera.angle = spatial ? yaw : 0;
    this.camera.tilt = spatial ? pitch : 0;
    this.redraw();
  }

  fit(): void {
    this.camera.zoom = 1;
    this.camera.dx = 0;
    this.camera.dy = 0;
    this.orient(!!this.camera.tilt, -0.24, 0.69);
  }

  hit(event: MouseEvent) {
    const rect = this.#canvas.getBoundingClientRect();
    const px = event.clientX - rect.left, py = event.clientY - rect.top;
    const [x, y] = this.camera.ground(px, py);
    let nearest = Math.max(7, 1.25 * this.camera.scale);
    let robot: number | undefined;
    const f = this.#frame;
    if (f) {
      for (const r of f.robots) {
        if (this.#layer === 'private' && r.id !== f.focus.id && !f.focus.visible.includes(r.at)) continue;
        const [rx, ry] = this.camera.point(r.at);
        const d = Math.hypot(px - rx, py - ry);
        if (d < nearest) { nearest = d; robot = r.id; }
      }
    }
    return { x, y, robot };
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
    const cam = this.camera;
    cam.fit(width, height, frame);
    const u = cam.scale;
    const bg = this.#base.getContext('2d')!;
    bg.setTransform(dpi, 0, 0, dpi, 0, 0);
    const gradient = bg.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, width * 0.62);
    gradient.addColorStop(0, '#143440');
    gradient.addColorStop(1, '#071018');
    bg.fillStyle = gradient;
    bg.fillRect(0, 0, width, height);
    bg.fillStyle = '#6caaba38';
    for (let x = 10; x < width; x += 18) for (let y = 10; y < height; y += 18) bg.fillRect(x, y, 1, 1);
    bg.save();
    bg.translate(...cam.project(0, 0));
    bg.scale(1, Math.cos(cam.tilt));
    bg.rotate(cam.angle);
    bg.fillStyle = '#1e3944';
    bg.fillRect(0, 0.4 * u, u * frame.width, u * frame.height);
    baseMap(bg, frame, layer, u);
    bg.strokeStyle = '#416373';
    bg.strokeRect(0, 0, u * frame.width, u * frame.height);
    bg.restore();
    if (cam.tilt) buildings(bg, frame, layer, cam);
    this.#overlay(bg, frame, layer);
    const ctx = this.#canvas.getContext('2d')!;
    const start = performance.now();
    const draw = (now: number) => {
      const t = duration > 0 ? Math.min(1, (now - start) / duration) : 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.#base, 0, 0);
      ctx.setTransform(dpi, 0, 0, dpi, 0, 0);
      for (const robot of frame.robots) {
        const selected = robot.id === frame.focus.id;
        if (layer === 'private' && !selected && !frame.focus.visible.includes(robot.at)) continue;
        const [x, y] = cam.point(robot.last);
        const [endX, endY] = cam.point(robot.at);
        const dx = endX - x, dy = endY - y;
        const px = x + dx * t, py = y + dy * t;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(dx || dy ? Math.atan2(dy, dx) : -Math.PI / 2);
        glyph(ctx, u, robot.active, selected, robot.cargo !== null);
        ctx.restore();
        if (selected && u > 5) {
          const left = Math.max(1, Math.min(width - 48, px - 24));
          const top = py < 55 ? py + u * 1.6 : py - u * 1.6 - 21;
          ctx.fillStyle = robot.cargo !== null ? '#ffd095' : '#adffe3';
          ctx.beginPath();
          ctx.roundRect(left, top, 48, 20, 4);
          ctx.fill();
          ctx.fillStyle = '#0a2e29';
          ctx.font = '12px Mono, monospace';
          ctx.textAlign = 'center';
          ctx.fillText('A-' + String(robot.id + 1).padStart(2, '0'), left + 24, top + 14);
        }
      }
      if (t < 1) this.#animation = requestAnimationFrame(draw);
    };
    draw(start);
  }

  #overlay(ctx: Context, f: Snapshot, layer: Layer): void {
    const c = this.camera, u = c.scale;
    if (layer === 'radio') {
      for (const [i, j] of f.links) {
        const [a, b] = c.point(f.robots[i].at);
        const [x, y] = c.point(f.robots[j].at);
        const focused = [i, j].includes(f.focus.id);
        ctx.strokeStyle = focused ? '#bdccff' : '#88baff88';
        ctx.lineWidth = focused ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(a, b);
        ctx.quadraticCurveTo((a + x) / 2, (b + y) / 2 - 20, x, y);
        ctx.stroke();
      }
    }
    if (f.base !== null) {
      const [x, y] = c.point(f.base);
      const r = Math.max(7, Math.min(19, u));
      ctx.fillStyle = '#487af1';
      ctx.strokeStyle = '#c6ddff';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.roundRect(x - r, y - r, r * 2, r * 2, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'white';
      ctx.fillRect(x - r * 0.61, y - r * 0.16, r * 1.22, r * 0.32);
      ctx.fillRect(x - r * 0.16, y - r * 0.61, r * 0.32, r * 1.22);
    }
    const contacts = layer === 'private' && f.base !== null ? f.focus.contacts : f.located;
    for (const cell of contacts) {
      if (layer === 'private' && !f.focus.known[cell]) continue;
      ctx.save();
      ctx.translate(...c.point(cell));
      beacon(ctx, Math.max(u * 0.64, 3.7));
      ctx.restore();
    }
    const path = f.focus.decision?.route.path;
    if (path?.length) {
      ctx.beginPath();
      for (const cell of path) ctx.lineTo(...c.point(cell));
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#081b2a';
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#e1ffff';
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      const [x, y] = c.point(path[path.length - 1]);
      ctx.strokeRect(x - u * 0.35, y - u * 0.35, u * 0.7, u * 0.7);
    }
    if (this.hover !== null) {
      const [x, y] = c.point(this.hover);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(6, u * 0.91), 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff39c';
      ctx.stroke();
    }
  }
}
