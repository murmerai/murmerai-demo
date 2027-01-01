type Point = [number, number];
export interface Drawing { polygons: Point[][][]; streets: Point[][]; pins: Point[] }

function point(value: unknown): Point {
  if (!Array.isArray(value) || !Number.isFinite(value[0]) || !Number.isFinite(value[1])) {
    throw new Error('Invalid coordinate pair');
  }
  return [value[0], value[1]];
}

export function geoJSON(value: unknown): Drawing {
  const drawing: Drawing = { polygons: [], streets: [], pins: [] };
  function visit(item: unknown, depth: number): void {
    if (depth > 8 || !item || typeof item !== 'object') throw new Error('Invalid GeoJSON geometry');
    const feature = item as Record<string, unknown>;
    const coordinates = feature.coordinates;
    const children = feature.features ?? feature.geometries;
    if (Array.isArray(children)) {
      for (const child of children) visit(child, depth + 1);
    } else if (feature.type === 'Feature') {
      if (feature.geometry) visit(feature.geometry, depth + 1);
    } else if (Array.isArray(coordinates)) {
      switch (feature.type) {
        case 'Point': drawing.pins.push(point(coordinates)); break;
        case 'Polygon': drawing.polygons.push(coordinates.map(ring => ring.map(point))); break;
        case 'LineString': drawing.streets.push(coordinates.map(point)); break;
        case 'MultiLineString': case 'MultiPolygon': case 'MultiPoint':
          for (const part of coordinates) visit({ type: feature.type.slice(5), coordinates: part }, depth + 1);
      }
    }
  }
  visit(value, 0);
  return drawing;
}

export function geoXML(text: string): Drawing {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('Use a plain KML or OSM export');
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Invalid XML map');
  const drawing: Drawing = { polygons: [], streets: [], pins: [] };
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
    if (keys.includes('building')) drawing.polygons.push([path]);
    else if (keys.includes('highway')) drawing.streets.push(path);
  }
  return drawing;
}

/** Fit a local lon/lat drawing with equal horizontal and vertical scale. */
export function project(drawing: Drawing, size: number) {
  const { polygons, streets, pins } = drawing;
  const points = [...polygons.flat(2), ...streets.flat(), ...pins];
  if (!points.length || points.length > 120000 || pins.length > 128) {
    throw new Error('Use a local area with 1–120,000 vertices and up to 128 markers');
  }
  let left = Infinity, right = -Infinity, top = -Infinity, bottom = Infinity;
  for (const [x, y] of points) {
    left = Math.min(x, left);
    right = Math.max(x, right);
    top = Math.max(top, y);
    bottom = Math.min(bottom, y);
  }
  const k = Math.abs(top) <= 90 && Math.abs(bottom) <= 90 ? Math.max(0.05, Math.cos((top + bottom) * Math.PI / 360)) : 1;
  const w = (right - left) * k;
  const h = top - bottom;
  const scale = (size - 8) / (Math.max(w, h) || 1);
  const width = Math.max(20, Math.round(w * scale + 8));
  const height = Math.max(20, Math.round(h * scale + 8));
  const fit = ([x, y]: Point): Point => [(width - w * scale) / 2 + (x - left) * scale * k,
    (height - h * scale) / 2 + (top - y) * scale];
  return { width, height, polygons: polygons.map(p => p.map(ring => ring.map(fit))),
    streets: streets.map(line => line.map(fit)), pins: pins.map(fit) };
}
