
import { WALL, type Snapshot } from '../../../../packages/core/src/index.ts';
import { buildings, type Camera } from './city.ts';
import { beacon, coverage, streets, type Layer } from './terrain.ts';

type Context = CanvasRenderingContext2D;

function clearSurface(canvas: HTMLCanvasElement, width: number, height: number): Context {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.resetTransform();
  ctx.clearRect(0, 0, width, height);
  return ctx;
}

function ground(ctx: Context, cam: Camera): void {
  ctx.translate(...cam.project(0, 0));
  ctx.scale(1, Math.cos(cam.tilt));
  ctx.rotate(cam.angle);
}

function markers(ctx: Context, frame: Snapshot, layer: Layer, cam: Camera): void {
  const u = cam.scale;
  if (frame.base !== null) {
    const [x, y] = cam.point(frame.base);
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
  const contacts = layer === 'private' && frame.base !== null ? frame.focus.contacts : frame.located;
  for (const cell of contacts) {
    if (layer === 'private' && !frame.focus.known[cell]) continue;
    ctx.save();
    ctx.translate(...cam.point(cell));
    beacon(ctx, Math.max(u * 0.64, 3.7));
    ctx.restore();
  }
}

function sameWalls(a: Uint8Array | undefined, b: Uint8Array): boolean {
  if (!a || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if ((a[i] === WALL) !== (b[i] === WALL)) return false;
  }
  return true;
}

/** Two bounded viewport buffers. An overscan margin lets a following camera
 * slide over the last paint without rebuilding the city on each video frame. */
export class Scenery {
  readonly #architecture = document.createElement('canvas');
  readonly #composite = document.createElement('canvas');
  #key = '';
  #frame?: Snapshot;
  #layer?: Layer;
  #walls?: Uint8Array;
  #surface?: number[];
  #x = 0;
  #y = 0;

  paint(ctx: Context, f: Snapshot, layer: Layer, cam: Camera, dpi: number, following: boolean): void {
    const pad = following ? Math.ceil(Math.min(160, cam.scale * 5) * dpi) : 0;
    const w = ctx.canvas.width + pad * 2, h = ctx.canvas.height + pad * 2;
    const key = [w, h, pad, dpi, cam.angle, cam.tilt, cam.scale, f.width, f.height, f.seed, f.name].join('|');
    const walls = layer === 'private' ? f.focus.known : f.terrain;
    const dirty = this.#frame !== f || this.#layer !== layer;
    const shiftX = (cam.cx - this.#x) * dpi;
    const shiftY = (cam.cy - this.#y) * dpi;
    const surface = f.geography?.surface;
    const changedSurface = dirty && (this.#surface?.length !== surface?.length ||
      surface?.some((v, i) => v !== this.#surface?.[i]));
    const rebuild = changedSurface || key !== this.#key || Math.abs(shiftX) > pad || Math.abs(shiftY) > pad ||
      (dirty && !sameWalls(this.#walls, walls));
    if (rebuild) {
      this.#key = key;
      this.#x = cam.cx;
      this.#y = cam.cy;
      this.#walls = walls;
      this.#surface = surface;
      const bg = clearSurface(this.#architecture, w, h);
      bg.setTransform(dpi, 0, 0, dpi, pad, pad);
      bg.save();
      ground(bg, cam);
      streets(bg, f, layer, cam.scale, !!cam.tilt);
      bg.strokeStyle = '#416373';
      bg.lineWidth = 1;
      bg.strokeRect(0, 0, cam.scale * f.width, cam.scale * f.height);
      bg.restore();
      if (cam.tilt) buildings(bg, f, layer, cam);
    }
    const dx = rebuild ? 0 : shiftX, dy = rebuild ? 0 : shiftY;
    if (dirty || rebuild) {
      this.#frame = f;
      this.#layer = layer;
      const bg = clearSurface(this.#composite, w, h);
      bg.save();
      bg.setTransform(dpi, 0, 0, dpi, pad - dx, pad - dy);
      ground(bg, cam);
      coverage(bg, f, layer, cam.scale);
      bg.restore();
      bg.drawImage(this.#architecture, 0, 0);
      bg.setTransform(dpi, 0, 0, dpi, pad - dx, pad - dy);
      markers(bg, f, layer, cam);
    }
    ctx.resetTransform();
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.drawImage(this.#composite, dx - pad, dy - pad);
    ctx.setTransform(dpi, 0, 0, dpi, 0, 0);
  }
}
