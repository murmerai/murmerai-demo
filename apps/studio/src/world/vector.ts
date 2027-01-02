export type Point = [number, number];
export type Polygon = Point[][];
export interface Bounds { left: number; right: number; top: number; bottom: number }
export interface Drawing {
  polygons: Polygon[];
  multipart?: boolean;
  regions: Polygon[];
  blocks: Polygon[];
  streets: Point[][];
  pins: Point[];
  source: 'geojson' | 'kml' | 'osm';
}

function empty(source: Drawing['source']): Drawing {
  return { polygons: [], regions: [], blocks: [], streets: [], pins: [], source };
}

function point(value: unknown): Point {
  if (!Array.isArray(value) || !Number.isFinite(value[0]) || !Number.isFinite(value[1])) {
    throw new Error('Invalid coordinate pair');
  }
  return [value[0], value[1]];
}

type Tags = Record<string, unknown>;

function polygons(drawing: Drawing, tags: Tags): Polygon[] {
  if (tags.building || tags.barrier || tags.natural === 'water' || tags.water || tags.obstacle) return drawing.blocks;
  if (tags.boundary || tags.admin_level || tags.ISO_A3 || tags.ADM0_A3 || tags.shapeISO || tags.region ||
      tags.kind === 'boundary' || tags.role === 'boundary' || tags.type === 'boundary') return drawing.regions;
  return drawing.polygons;
}

function isStreet(tags: Tags): boolean {
  if (tags.highway) return !['construction', 'proposed', 'abandoned', 'razed'].includes(String(tags.highway));
  return !(tags.waterway || tags.railway || tags.boundary || tags.power || tags.barrier || tags.natural);
}

export function geoJSON(value: unknown): Drawing {
  const drawing = empty('geojson');
  function visit(item: unknown, depth: number, tags: Tags): void {
    if (depth > 8 || !item || typeof item !== 'object') throw new Error('Invalid GeoJSON geometry');
    const feature = item as Tags;
    const coordinates = feature.coordinates;
    const children = feature.features ?? feature.geometries;
    if (Array.isArray(children)) {
      for (const child of children) visit(child, depth + 1, tags);
    } else if (feature.type === 'Feature') {
      const properties = feature.properties as Tags | null;
      if (feature.geometry) visit(feature.geometry, depth + 1, { ...properties, ...(properties?.tags as Tags) });
    } else if (Array.isArray(coordinates)) {
      switch (feature.type) {
        case 'Point':
          if (!tags.amenity && !tags.highway && !tags.place && !tags.shop) drawing.pins.push(point(coordinates));
          break;
        case 'Polygon': polygons(drawing, tags).push(coordinates.map(ring => ring.map(point))); break;
        case 'LineString':
          if (isStreet(tags) && coordinates.length > 1) drawing.streets.push(coordinates.map(point));
          break;
        case 'MultiPolygon':
          for (const rings of coordinates) {
            const group = polygons(drawing, tags);
            if (group === drawing.polygons) drawing.multipart = true;
            group.push(rings.map((ring: unknown[]) => ring.map(point)));
          }
          break;
        case 'MultiLineString': case 'MultiPoint':
          for (const part of coordinates) visit({ type: feature.type.slice(5), coordinates: part }, depth + 1, tags);
      }
    }
  }
  visit(value, 0, {});
  return drawing;
}

/** Read both Overpass out geom and exports with separate nodes and ways. */
export function overpass(value: unknown): Drawing {
  const json = value as { elements?: Tags[]; remark?: string };
  if (!Array.isArray(json?.elements) || json.remark) throw new Error('Incomplete OpenStreetMap response. Choose a smaller area.');
  const drawing = empty('osm');
  const nodes = new Map<unknown, Point>();
  for (const n of json.elements) if (n.type === 'node') nodes.set(n.id, point([n.lon, n.lat]));
  for (const way of json.elements) {
    if (way.type !== 'way' || !way.tags) continue;
    const tags = way.tags as Tags;
    const path = Array.isArray(way.geometry) ? way.geometry.map(p => p && point([p.lon, p.lat])) :
      Array.isArray(way.nodes) ? way.nodes.map(id => nodes.get(id)) : [];
    if (path.length < 2 || !path.every((p): p is Point => !!p)) continue;
    if (tags.highway && isStreet(tags)) drawing.streets.push(path);
    else if (tags.building) drawing.blocks.push([path]);
  }
  return drawing;
}

export function geoXML(text: string): Drawing {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('Use a plain KML or OSM export');
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Invalid XML map');
  const drawing = empty(doc.documentElement.localName === 'osm' ? 'osm' : 'kml');
  const all = (parent: Document | Element, name: string) => [...parent.getElementsByTagNameNS('*', name)];
  const points = (e: Element) => (e.textContent ?? '').trim().split(/\s+/).map(pair => point(pair.split(',').map(Number)));
  for (const e of all(doc, 'Polygon')) drawing.polygons.push(all(e, 'coordinates').map(points));
  for (const e of all(doc, 'LineString')) {
    for (const line of all(e, 'coordinates')) drawing.streets.push(points(line));
  }
  for (const e of all(doc, 'Point')) {
    for (const marker of all(e, 'coordinates')) drawing.pins.push(points(marker)[0]);
  }
  const nodes = new Map<string, Point>();
  for (const node of all(doc, 'node')) {
    nodes.set(node.getAttribute('id')!, point([Number(node.getAttribute('lon')), Number(node.getAttribute('lat'))]));
  }
  for (const way of all(doc, 'way')) {
    const keys = all(way, 'tag').map(tag => tag.getAttribute('k'));
    const path = all(way, 'nd').map(n => nodes.get(n.getAttribute('ref')!));
    if (!path.every((p): p is Point => !!p)) continue;
    if (keys.includes('building')) drawing.blocks.push([path]);
    else if (keys.includes('highway')) drawing.streets.push(path);
  }
  return drawing;
}

export function extent(points: Point[]): Bounds {
  if (!points.length) throw new Error('No usable points, streets or area geometry in this layer');
  let left = Infinity, right = -Infinity, top = -Infinity, bottom = Infinity;
  for (const [x, y] of points) {
    left = Math.min(x, left);
    right = Math.max(x, right);
    top = Math.max(top, y);
    bottom = Math.min(bottom, y);
  }
  return { left, right, top, bottom };
}

/** Fit all layers with one projection. Keep an inverse for picking a neighborhood. */
export function project(drawing: Drawing, size: number, crop?: Bounds) {
  const { polygons, regions, blocks, streets, pins } = drawing;
  if (!Number.isInteger(size) || size < 20 || size > 160) throw new Error('Use a 20–160 cell resolution');
  const points = [...polygons.flat(2), ...regions.flat(2), ...blocks.flat(2), ...streets.flat(), ...pins];
  if (points.length > 120000 || pins.length > 128) {
    throw new Error('Use a local area with up to 120,000 vertices and 128 markers');
  }
  const bounds = crop ?? extent(points);
  const { left, right, top, bottom } = bounds;
  const k = Math.abs(top) <= 90 && Math.abs(bottom) <= 90 ? Math.max(0.05, Math.cos((top + bottom) * Math.PI / 360)) : 1;
  const w = (right - left) * k, h = top - bottom;
  if (!Number.isFinite(w + h) || w < 0 || h < 0) throw new Error('Invalid geographic extent');
  const scale = (size - 8) / (Math.max(w, h) || 1);
  const width = Math.max(20, Math.round(w * scale + 8));
  const height = Math.max(20, Math.round(h * scale + 8));
  const ox = (width - w * scale) / 2, oy = (height - h * scale) / 2;
  const fit = ([x, y]: Point): Point => [ox + (x - left) * scale * k, oy + (top - y) * scale];
  const unproject = (x: number, y: number): Point => [left + (x - ox) / (scale * k), top - (y - oy) / scale];
  const shapes = (areas: Polygon[]) => areas.map(p => p.map(ring => ring.map(fit)));
  return { width, height, bounds, unproject, polygons: shapes(polygons), regions: shapes(regions),
    blocks: shapes(blocks), streets: streets.map(line => line.map(fit)), pins: pins.map(fit) };
}
