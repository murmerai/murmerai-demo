import { OPEN, WALL, type Blueprint } from '../../../../packages/core/src/index.ts';
import { connectedCells } from '../../../../packages/scenarios/src/index.ts';
import { geoJSON, geoXML, project, type Drawing } from './vector.ts';

export interface MaskSettings { size: number; threshold: number; invert: boolean; roads: boolean }

type Adapter = (options: MaskSettings) => Blueprint;

function surface(w: number, h: number, dark: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = dark ? '#000' : '#fff';
  ctx.fillRect(0, 0, w, h);
  return ctx;
}

function raster(ctx: CanvasRenderingContext2D, name: string, options: MaskSettings): Blueprint {
  const { width, height } = ctx.canvas;
  const { data } = ctx.getImageData(0, 0, width, height);
  const cells = Array.from({ length: width * height }, (_, i) => {
    const j = i * 4;
    const light = 0.2126 * data[j] + 0.7152 * data[j + 1] + 0.0722 * data[j + 2];
    return (light < options.threshold) !== options.invert ? WALL : OPEN;
  });
  return { width, height, cells, name };
}

function vector(name: string, drawing: Drawing): Adapter {
  return options => {
    const { width, height, polygons, streets, pins } = project(drawing, options.size);
    const ctx = surface(width, height, options.roads || (!polygons.length && !!streets.length));
    ctx.fillStyle = '#000';
    for (const polygon of polygons) {
      ctx.beginPath();
      for (const ring of polygon) {
        ring.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.closePath();
      }
      ctx.fill('evenodd');
    }
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const line of streets) {
      ctx.beginPath();
      line.forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.stroke();
    }
    const result = raster(ctx, name, options);
    result.targets = pins.map(([x, y]) => Math.floor(y) * width + Math.floor(x));
    return result;
  };
}

export function fromGrid(value: unknown): Blueprint {
  const grid = value as Blueprint;
  if (!Array.isArray(grid.cells) || typeof grid.name !== 'string') throw new Error('Invalid Murmur world');
  const map: Blueprint = { width: grid.width, height: grid.height, name: grid.name.slice(0, 48), cells: grid.cells };
  connectedCells(map);
  for (const key of ['targets', 'starts'] as const) {
    const markers = grid[key];
    if (markers !== undefined) {
      if (!Array.isArray(markers) || markers.length > (key === 'targets' ? 128 : 200) ||
          !markers.every(Number.isInteger)) throw new Error('Invalid map markers');
      map[key] = markers;
    }
  }
  if (grid.base !== undefined) {
    if (!Number.isInteger(grid.base)) throw new Error('Invalid clinic');
    map.base = grid.base;
  }
  return map;
}

export async function openWorld(file: File): Promise<Adapter> {
  if (file.size > 10 * 1024 * 1024) throw new Error('Select a local file smaller than 10 MB');
  const name = file.name.replace(/\.[^.]+$/, '').slice(0, 48);
  if (/\.(png|jpg|jpeg|webp)$/i.test(file.name)) {
    const image = await createImageBitmap(file);
    return options => {
      const k = options.size / Math.max(image.width, image.height);
      const ctx = surface(Math.max(8, Math.round(image.width * k)), Math.max(8, Math.round(image.height * k)), false);
      ctx.drawImage(image, 0, 0, ctx.canvas.width, ctx.canvas.height);
      return raster(ctx, name, options);
    };
  }
  if (/\.kmz$/i.test(file.name)) throw new Error('Export uncompressed .kml or extract the KML inside the KMZ first');
  const text = await file.text();
  if (text.trimStart().startsWith('<')) return vector(name, geoXML(text));
  const data: unknown = JSON.parse(text);
  if (data && typeof data === 'object' && 'cells' in data) {
    const map = fromGrid(data);
    return () => map;
  }
  return vector(name, geoJSON(data));
}
