
import type { Snapshot } from '../../../../packages/core/src/index.ts';
import type { Layer } from './terrain.ts';
import { Camera } from './city.ts';
import { Motion } from './motion.ts';
import { Scenery } from './scenery.ts';
import { lamp, project, trail, vehicle, type ScreenPose } from './vehicles.ts';
import { label, radio, route, reservations } from './overlay.ts';

export class MapView {
  readonly #canvas: HTMLCanvasElement;
  readonly #motion = new Motion();
  readonly #scenery = new Scenery();
  readonly camera = new Camera();
  #frame?: Snapshot;
  #layer: Layer = 'team';
  #queued = false;
  #measure = true;
  #width = 0;
  #height = 0;
  #dpi = 1;
  #yaw = -0.24;
  #pitch = 0.69;
  #poses: ScreenPose[] = [];
  #following = false;
  #hover: number | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    new ResizeObserver(() => {
      this.#measure = true;
      this.#schedule();
    }).observe(canvas);
  }

  #schedule(): void {
    if (this.#queued || !this.#frame) return;
    this.#queued = true;
    requestAnimationFrame(now => {
      this.#queued = false;
      this.#paint(now);
    });
  }

  follow(on: boolean): void {
    this.#following = on;
    if (on) this.camera.zoom = Math.max(2.1, this.camera.zoom);
    this.#schedule();
  }

  highlight(cell: number | null): void {
    if (cell === this.#hover) return;
    this.#hover = cell;
    this.#schedule();
  }

  adjust(zoom: number, dx: number, dy: number): void {
    const c = this.camera;
    c.zoom = Math.max(0.65, Math.min(5, c.zoom * zoom));
    const x = this.#width * c.zoom / 2, y = this.#height * c.zoom / 2;
    c.dx = Math.min(x, Math.max(-x, c.dx + dx));
    c.dy = Math.min(y, Math.max(-y, c.dy + dy));
    this.#schedule();
  }

  orient(spatial: boolean, yaw = this.#yaw, pitch = this.#pitch): void {
    this.#yaw = yaw;
    this.#pitch = pitch;
    this.camera.angle = spatial ? yaw : 0;
    this.camera.tilt = spatial ? pitch : 0;
    this.#schedule();
  }

  fit(): void {
    this.camera.zoom = 1;
    this.camera.dx = 0;
    this.camera.dy = 0;
    this.orient(!!this.camera.tilt, -0.24, 0.69);
  }

  #visible(f: Snapshot, id: number): boolean {
    return this.#layer !== 'private' || id === f.focus.id || f.focus.visible.includes(f.robots[id].at);
  }

  hit(event: MouseEvent, findRobot = true) {
    const rect = this.#canvas.getBoundingClientRect();
    const px = event.clientX - rect.left, py = event.clientY - rect.top;
    const [x, y] = this.camera.ground(px, py);
    let nearest = Math.max(7, this.camera.scale * 0.92);
    let robot: number | undefined;
    const f = this.#frame;
    if (findRobot && f) {
      for (const r of f.robots) {
        if (!this.#visible(f, r.id)) continue;
        const p = this.#poses[r.id];
        if (!p) continue;
        const d = Math.hypot(px - p.px, py - p.py);
        if (d < nearest) { nearest = d; robot = r.id; }
      }
    }
    return { x, y, robot };
  }

  render(frame: Snapshot, layer: Layer, period = 0): void {
    this.#motion.accept(frame, period, performance.now());
    this.#frame = frame;
    this.#layer = layer;
    this.#schedule();
  }

  #resize(): void {
    const { width, height } = this.#canvas.getBoundingClientRect();
    this.#width = width;
    this.#height = height;
    if (!width || !height) return;
    this.#measure = false;
    this.#dpi = Math.min(2, devicePixelRatio || 1, Math.sqrt(3600000 / (width * height)));
    const w = Math.round(width * this.#dpi), h = Math.round(height * this.#dpi);
    if (this.#canvas.width !== w) this.#canvas.width = w;
    if (this.#canvas.height !== h) this.#canvas.height = h;
  }

  #paint(now: number): void {
    if (this.#measure) this.#resize();
    const w = this.#width, h = this.#height;
    if (!w || !h) return;
    const f = this.#frame!, layer = this.#layer, cam = this.camera;
    const ctx = this.#canvas.getContext('2d')!;
    const t = this.#motion.progress(now);
    const id = f.focus.id;
    cam.fit(w, h, f);
    if (this.#following) {
      const pos = this.#motion.at(f.robots[id], t);
      const [x, y] = cam.project(pos.x, pos.y);
      cam.dx += w / 2 - x;
      cam.dy += h / 2 - y;
      cam.fit(w, h, f);
    }
    this.#scenery.paint(ctx, f, layer, cam, this.#dpi, this.#following);
    const poses = f.robots.map(r => project(cam, this.#motion.at(r, t)));
    this.#poses = poses;
    const focus = poses[id];
    if (layer !== 'scent' && layer !== 'traffic') {
      for (const r of f.robots) {
        if (layer !== 'private' || r.id === id) trail(ctx, cam, r, poses[r.id], r.id === id);
      }
      lamp(ctx, f, cam, focus);
    }
    if (layer === 'radio') radio(ctx, f, poses, t);
    if (layer === 'traffic') reservations(ctx, f, cam, poses);
    else route(ctx, f, cam, focus);
    const time = f.metrics.tick - 1 + t;
    for (const r of f.robots) {
      if (r.id !== id && this.#visible(f, r.id)) vehicle(ctx, cam.scale, poses[r.id], r, false, time);
    }
    vehicle(ctx, cam.scale, focus, f.robots[id], true, time);
    label(ctx, f, focus, cam.scale, w, h);
    if (this.#hover !== null) {
      const [x, y] = cam.point(this.#hover);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(6, cam.scale * 0.73), 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff39c';
      ctx.stroke();
    }
    if (t < 1) this.#schedule();
  }
}
