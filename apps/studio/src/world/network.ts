
import { OPEN, WALL, type Blueprint } from '../../../../packages/core/src/index.ts';
import { extent, project, type Bounds, type Drawing, type Point, type Polygon } from './vector.ts';

export interface StreetOptions {
  size: number;
  polygons?: 'auto' | 'boundary' | 'obstacles';
  travel?: 'auto' | 'roads' | 'open';
  streetWidth?: number;
  overlay?: Drawing;
  crop?: Bounds;
}

/** Scan each ring at cell centers. Sorting crossings per polygon preserves
 * interior holes, while separate polygons form a union. */
function fill(width: number, height: number, shapes: Polygon[]): Uint8Array {
  const mask = new Uint8Array(width * height);
  for (const rings of shapes) {
    const rows = new Map<number, number[]>();
    for (const ring of rings) {
      if (ring.length < 3) throw new Error('A polygon ring needs at least three coordinates');
      let [x, y] = ring[ring.length - 1];
      for (const [a, b] of ring) {
        const start = Math.max(0, Math.ceil(Math.min(y, b) - 0.5));
        const end = Math.min(height, Math.ceil(Math.max(y, b) - 0.5));
        for (let j = start; j < end; j++) {
          const edges = rows.get(j) ?? [];
          edges.push(x + (j + 0.5 - y) * (a - x) / (b - y));
          rows.set(j, edges);
        }
        x = a;
        y = b;
      }
    }
    for (const [j, edges] of rows) {
      edges.sort((a, b) => a - b);
      for (let i = 1; i < edges.length; i += 2) {
        const start = Math.max(0, Math.ceil(edges[i - 1] - 0.5));
        const end = Math.min(width, Math.ceil(edges[i] - 0.5));
        if (end > start) mask.fill(1, j * width + start, j * width + end);
      }
    }
  }
  return mask;
}

/** Clip before stepping. A country-scale segment crossing a district must
 * cost only as much as the visible portion. Bridge diagonal cell changes
 * so the four-neighbor planner can drive along one-cell streets. */
function streets(width: number, height: number, lines: Point[][], diameter: number): Uint8Array {
  const result = new Uint8Array(width * height);
  const r = Math.floor(diameter / 2);
  const mark = (x: number, y: number) => {
    for (let j = Math.max(0, y - r); j <= Math.min(y + r, height - 1); j++) {
      result.fill(1, j * width + Math.max(0, x - r), j * width + Math.min(width, x + r + 1));
    }
  };
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const [x, y] = line[i - 1];
    const dx = line[i][0] - x, dy = line[i][1] - y;
    let low = 0, high = 1;
    for (const [a, d, limit] of [[x, dx, width], [y, dy, height]]) {
      if (d === 0) {
        if (a < 0 || a >= limit) high = -1;
        continue;
      }
      low = Math.max(low, ((d > 0 ? 0 : limit) - a) / d);
      high = Math.min(high, ((d > 0 ? limit : 0) - a) / d);
    }
    if (low > high) continue;
    // Quantize the endpoints once. Repeatedly flooring projected floats can
    // jump across a whole column on a long one-cell-wide street.
    const cell = (v: number, limit: number) => Math.min(limit - 1, Math.max(0, Math.floor(v)));
    const x0 = cell(x + low * dx, width), y0 = cell(y + low * dy, height);
    const x1 = cell(x + high * dx, width), y1 = cell(y + high * dy, height);
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    let lastX = x0, lastY = y0;
    mark(x0, y0);
    for (let n = 1; n <= steps; n++) {
      const a = Math.round(x0 + (x1 - x0) * n / steps);
      const b = Math.round(y0 + (y1 - y0) * n / steps);
      if (a !== lastX && b !== lastY) {
        if (a > lastX) mark(lastX, b);
        else mark(a, lastY);
      }
      mark(a, b);
      lastX = a;
      lastY = b;
    }
  }
  return result;
}

/** A national outline should not shrink a small embedded road network to
 * a single cell. Preserve full extent for comparable layers and open land. */
function roadBounds(regions: Polygon[], lines: Point[][]): Bounds | undefined {
  if (!regions.length || !lines.length) return;
  const bounds = extent(regions.flat(2)), roads = extent(lines.flat());
  const span = (b: Bounds) => Math.max(b.right - b.left, b.top - b.bottom);
  return span(roads) * 4 < span(bounds) ? roads : undefined;
}

export function vectorWorld(name: string, input: Drawing, options: StreetOptions) {
  const { overlay, size, polygons = 'auto', travel = 'auto' } = options;
  const region = polygons === 'boundary' || (polygons === 'auto' && input.source === 'geojson' &&
    !input.regions.length && (input.polygons.length === 1 || input.multipart));
  const lines = [...input.streets, ...(overlay?.streets ?? [])];
  if (travel === 'roads' && !lines.length) throw new Error('No streets. Add a street layer or choose open terrain.');
  const roadsOnly = travel === 'roads' || (travel === 'auto' && lines.length > 0 &&
    (input.source !== 'kml' || !input.polygons.length || !!overlay));
  const regions = [...input.regions, ...(region ? input.polygons : [])];
  const blocks = [...input.blocks, ...(region ? [] : input.polygons), ...(overlay?.blocks ?? [])];
  const crop = options.crop ?? (overlay ? extent(overlay.streets.flat()) :
    roadsOnly ? roadBounds(regions, lines) : undefined);
  const fit = project({ ...input, polygons: [], regions, blocks, streets: lines }, size, crop);
  const { width, height } = fit;
  const inside = fill(width, height, fit.regions);
  const walls = fill(width, height, fit.blocks);
  const paths = streets(width, height, fit.streets, options.streetWidth ?? 3);
  const surface = Array<number>(width * height).fill(0);
  let roadCells = 0;
  const cells = Array.from({ length: width * height }, (_, i) => {
    if (regions.length && !inside[i]) { surface[i] = 2; return WALL; }
    if (walls[i] && !(paths[i] && input.source === 'kml')) return WALL;
    if (paths[i]) { surface[i] = 1; roadCells++; return OPEN; }
    if (roadsOnly) { surface[i] = 3; return WALL; }
    return OPEN;
  });
  if (lines.length && !roadCells) throw new Error('No streets overlap the area. Check coordinates and the polygon role.');
  const osm = input.source === 'osm' || overlay?.source === 'osm';
  const map: Blueprint = { name, width, height, cells, geography: { surface, lines: lines.length, osm } };
  map.targets = fit.pins.filter(([x, y]) => x >= 0 && x < width && y >= 0 && y < height)
    .map(([x, y]) => Math.floor(y) * width + Math.floor(x));
  const info = [regions.length + ' boundaries', blocks.length + ' obstacles', lines.length + ' street lines',
    roadCells + ' street cells', roadsOnly ? 'Street travel' : 'Open terrain'];
  if (crop && !options.crop) info.push('Fitted to street extent');
  if (fit.pins.length !== map.targets.length) info.push('Pins outside this view excluded');
  if (!lines.length) info.push('No street geometry. Add a street layer, get OSM streets or run on open terrain.');
  return { map, fit, info: info.join(' · ') };
}
