
import test from 'node:test';
import assert from 'node:assert/strict';
import { OPEN, WALL } from '../packages/core/src/index.ts';
import { connectedCells, deploy } from '../packages/scenarios/src/index.ts';
import { geoJSON, overpass } from '../apps/studio/src/world/vector.ts';
import { vectorWorld } from '../apps/studio/src/world/network.ts';
import { fromGrid } from '../apps/studio/src/world/import.ts';
import { districtBounds, fetchStreets } from '../apps/studio/src/world/overpass.ts';

const outline = [[25, 22], [35, 22], [35, 32], [25, 32], [25, 22]];
const country = { type: 'MultiPolygon', coordinates: [[outline]] };
const road = { type: 'LineString', coordinates: [[31.2, 30.04], [31.25, 30.05]] };
const boundary = geoJSON(country);
const feature = (geometry, properties = {}) => ({ type: 'Feature', properties, geometry });
const site = (shapes, options = {}) => vectorWorld('District', geoJSON({
  type: 'FeatureCollection', features: shapes,
}), { size: 160, ...options });

test('a boundary restricts travel to the interior, excludes holes, and never fabricates roads', () => {
  const hole = [[27, 25], [28, 25], [28, 26], [27, 26], [27, 25]];
  const { map, info, fit } = site([feature({ type: 'Polygon', coordinates: [outline, hole] }, { admin_level: 2 })]);
  assert.ok(info.includes('No street geometry'));
  assert.equal(map.cells[0], WALL);
  assert.equal(map.geography.lines, 0);
  for (let i = 0; i < map.cells.length; i++) {
    const [x,y] = fit.unproject(i % map.width + 0.5, Math.floor(i / map.width) + 0.5);
    if (x > 27 && x < 28 && y > 25 && y < 26) assert.equal(map.cells[i], WALL);
    if (x > 29 && x < 32 && y > 26 && y < 30) assert.equal(map.cells[i], OPEN);
  }
  assert.throws(() => vectorWorld('Area', boundary, { size: 80, travel: 'roads' }), /No streets/);
  const blocked = vectorWorld('Block', boundary, { size: 80, polygons: 'obstacles' }).map;
  assert.equal(blocked.cells[0], OPEN);
  assert.ok(blocked.cells.includes(WALL));
});

test('a small road inside a country works both as a second layer and as embedded geometry', () => {
  for (const streetWidth of [1, 3, 5]) {
    const { map } = site([feature(country), feature(road, { highway: 'primary' })], { streetWidth });
    const overlay = vectorWorld('District', boundary, { size: 160, streetWidth, overlay: geoJSON(road) });
    assert.deepEqual(overlay.map, map);
    const cells = connectedCells(map);
    assert.ok(cells.length >= 150);
    assert.equal(cells.length, map.cells.filter(c => c === OPEN).length);
    const team = deploy(map, 111, 5, 8);
    for (const cell of [...team.starts, ...team.targets]) assert.equal(map.geography.surface[cell], 1);
    assert.deepEqual(fromGrid(JSON.parse(JSON.stringify(map))), map);
  }
  assert.throws(() => vectorWorld('Outside', boundary, {
    size: 80, overlay: geoJSON({ type: 'LineString', coordinates: [[0, 0], [0, 1]] }),
  }), /No streets overlap/);
});

test('tagged buildings and railways do not become roads. Open land can retain a street overlay', () => {
  const block = { type: 'Polygon', coordinates: [[[31.2,30.1],[31.21,30.1],[31.21,30.11],[31.2,30.1]]] };
  const { map } = site([feature(road, { highway: 'service' }), feature(road, { railway: 'rail' }),
    feature(block, { building: 'yes' })], { travel: 'open' });
  assert.equal(map.geography.lines, 1);
  assert.ok(map.geography.surface.includes(1));
  assert.ok(map.cells.includes(WALL));
  assert.ok(map.cells.some((v, i) => v === OPEN && map.geography.surface[i] === 0));
});

test('an explicit district lookup sends only the bounded query and accepts either OSM way format', async t => {
  const bounds = districtBounds(30.05, 31.25, 2);
  assert.throws(() => districtBounds(30.05, 31.25, 100));
  const geometry = [{lon:31.2,lat:30.04}, {lon:31.25,lat:30.05}];
  const way = { type:'way', tags:{ highway:'residential' } };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://overpass-api.de/api/interpreter');
    assert.equal(options.credentials, 'omit');
    assert.deepEqual([...options.body.keys()], ['data']);
    assert.ok(options.body.get('data').includes([bounds.bottom,bounds.left,bounds.top,bounds.right]
      .map(x => x.toFixed(6)).join(',')));
    return Response.json({ elements: [{ ...way, geometry }] });
  });
  const overlay = await fetchStreets(bounds, new AbortController().signal);
  const separate = overpass({elements: [...geometry.map((p, id) => ({ ...p, id, type:'node' })), { ...way, nodes:[0,1] }]});
  assert.deepEqual(overlay, separate);
  const { map } = vectorWorld('Clipped', boundary, { size:160, crop:bounds, overlay });
  assert.equal(map.geography.osm, true);
  assert.ok(connectedCells(map).length > 50);
});
