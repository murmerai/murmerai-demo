import test from 'node:test';
import assert from 'node:assert/strict';
import { connectedCells, deploy, landscape, streetDrill } from '../packages/scenarios/src/index.ts';
import { createMission } from '../apps/studio/src/mission.ts';
import { rescue } from '../packages/protocol/src/index.ts';
import { Camera } from '../apps/studio/src/render/city.ts';
import { fromGrid } from '../apps/studio/src/world/import.ts';
import { geoJSON, project } from '../apps/studio/src/world/vector.ts';

test('all built-in landscapes have reproducible deployments and reachable cases', () => {
  const dimensions = new Set();
  for (const key of ['plaza', 'warehouse', 'forest', 'delta']) {
    const map = landscape(key, 111);
    const accessible = new Set(connectedCells(map));
    const first = deploy(map, 111, 16, 16);
    const repeat = deploy(map, 111, 16, 16);
    assert.deepEqual(repeat, first);
    assert.ok([...first.starts, ...first.targets].every(c => accessible.has(c)));
    const sim = createMission({ ...rescue, map });
    sim.step();
    assert.equal(sim.metrics.accessible, accessible.size);
    dimensions.add(map.width);
  }
  assert.equal(dimensions.size, 4);
});

test('Street Rescue starts with a nearby pickup and completes timed transfers under both planners', () => {
  for (const planner of ['astar', 'bfs']) {
    const map = streetDrill();
    const sim = createMission({ ...rescue, planner, map, total: 8, count: 5, rules: { ...rescue.rules, handling: 5 } });
    const start = sim.snapshot(4);
    assert.equal(start.focus.decision.purpose, 'collect');
    assert.equal(start.focus.decision.route.cost, 3);
    assert.equal(start.metrics.messages, 4);
    assert.equal(start.focus.contacts.length, 2);
    for (let i = 0; i < 3; i++) sim.step();
    assert.deepEqual(sim.snapshot(4).robots[4].service, { kind: 'boarding', start: 3, end: 8 });
    while (sim.phase === 'searching' && sim.metrics.tick < 300) sim.step();
    assert.equal(sim.metrics.safe, 8);
    assert.equal(sim.metrics.tick, 146);
  }
});

test('saved terrain round-trips. Invalid markers, tiles and dimensions fail before deployment', () => {
  const map = { ...landscape('plaza', 10), base: 12, starts: [13], targets: [35] };
  assert.deepEqual(fromGrid(JSON.parse(JSON.stringify(map))), map);
  assert.deepEqual(deploy(map, 7, 1, 1).starts, [13]);
  assert.throws(() => deploy({ ...map, base: 13 }, 7, 1, 1), /distinct/);
  assert.throws(() => fromGrid({ ...map, width: 1200 }));
  assert.throws(() => fromGrid({ ...map, targets: ['x'] }));
  assert.throws(() => fromGrid({ ...map, cells: map.cells.map(() => 3) }));
});

test('geographic projection preserves north, fits all shapes and refuses invalid coordinates', () => {
  const geometry = geoJSON({ type: 'FeatureCollection', features: [
    { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[31, 30], [31.1, 30.1], [31.1, 30], [31, 30]]] } },
    { type: 'Feature', geometry: { type: 'MultiLineString', coordinates: [[[31, 30], [31, 30.1]]] } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [31.2, 30.2] } },
  ] });
  const fitted = project(geometry, 80);
  assert.ok(fitted.height <= 80 && fitted.width <= 80);
  assert.equal(fitted.polygons.length, 1);
  assert.ok(fitted.streets[0][0][1] > fitted.streets[0][1][1]);
  assert.ok(fitted.pins[0][1] < fitted.streets[0][1][1]);
  assert.throws(() => geoJSON({ type: 'Point', coordinates: [0, Infinity] }));
  assert.throws(() => project(geoJSON({ type: 'FeatureCollection', features: [] }), 80));
});

test('camera projection and picking are inverse at different rotations, scales and pitches', () => {
  const cam = new Camera();
  for (const angle of [0, -0.24, Math.PI / 2, Math.PI]) {
    cam.angle = angle;
    cam.tilt = angle ? 0.87 : 0;
    cam.zoom = 1.7;
    cam.dx = 85;
    cam.dy = -150;
    cam.fit(853, 502, { width: 72, height: 40 });
    for (const c of [0, 127, 1798, 2879]) {
      assert.deepEqual(cam.ground(...cam.point(c)), [c % 72, Math.floor(c / 72)]);
    }
  }
});
