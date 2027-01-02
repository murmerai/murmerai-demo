
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation, OPEN, WALL, defaults } from '../packages/core/src/index.ts';
import { policies } from '../packages/behaviors/src/index.ts';
import { rescue } from '../packages/protocol/src/index.ts';
import { createSession } from '../apps/studio/src/session.ts';
import { connect } from '../apps/studio/src/transport.ts';

const config = { ...rescue, count: 1, total: 1,
  map: { name: 'Lane', width: 10, height: 4, cells: Array(40).fill(OPEN), base: 10, starts: [11], targets: [18] } };
const mission = (rules = {}, map = {}) => new Simulation({
  ...config.map, ...map, terrain: Uint8Array.from(config.map.cells), seed: 3,
}, policies.swarm, { ...defaults, ...rescue.rules, ...rules });
function advance(sim, tick) {
  while (sim.phase === 'searching' && sim.metrics.tick < tick) sim.step();
}

test('dispatch cannot target a hidden person and an assigned route can detour after a closure', () => {
  const m = mission({ radius: 1 });
  const original = m.snapshot();
  assert.throws(() => m.edit({ kind: 'dispatch', id: 0, cell: 18 }), /amber/);
  assert.deepEqual(m.snapshot(), original);
  m.edit({ kind: 'person', cell: 16 });
  m.edit({ kind: 'dispatch', id: 0, cell: 16 });
  assert.equal(m.snapshot().focus.decision.purpose, 'assigned');
  assert.equal(m.snapshot().focus.known[18], 0);
  assert.equal(m.snapshot().focus.decision.route.cost, 5);
  m.edit({ kind: 'wall', cell: 13 });
  const f = m.snapshot();
  assert.equal(f.focus.decision.route.cost, 7);
  assert.ok(!f.focus.decision.route.path.includes(13));
  assert.deepEqual(f.focus.decision.route, f.focus.comparison.astar);
  advance(m, 7);
  assert.equal(m.metrics.carried, 1);
  assert.equal(m.snapshot().robots[0].assignment, null);
  assert.throws(() => m.edit({ kind: 'dispatch', id: 0, cell: 16 }), /available/);
  advance(m, 150);
  assert.equal(m.metrics.safe, 2);
});

test('the operator can transfer a pickup, release it and lose a responder without a stale reservation', () => {
  const m = mission({}, { starts: [11, 12] });
  m.edit({ kind: 'person', cell: 16 });
  const assign = (id, cell) => m.edit({ kind: 'dispatch', id, cell });
  assign(1, 16);
  assign(0, 16);
  assert.deepEqual(m.snapshot().robots.map(r => r.assignment), [16, null]);
  assign(0, null);
  assert.deepEqual(m.snapshot().robots.map(r => r.assignment), [null, null]);
  assign(1, 16);
  m.edit({ kind: 'disable', id: 1 });
  assert.deepEqual(m.snapshot().robots.map(r => r.assignment), [null, null]);
  assert.ok(m.snapshot().focus.contacts.includes(16));
});

test('boarding and handoff each hold the carrier in place for their configured duration', () => {
  const m = mission({ handling: 5 }, { targets: [13] });
  advance(m, 2);
  assert.equal(m.snapshot().focus.decision.purpose, 'boarding');
  assert.equal(m.metrics.carried, 1);
  advance(m, 7);
  assert.equal(m.snapshot().robots[0].at, 13);
  assert.equal(m.snapshot().focus.decision.purpose, 'return');
  advance(m, 9);
  assert.equal(m.snapshot().focus.decision.purpose, 'handoff');
  m.edit({ kind: 'tune', rules: { handling: 0 } });
  advance(m, 13);
  assert.equal(m.metrics.safe, 0);
  advance(m, 14);
  assert.equal(m.metrics.safe, 1);
  assert.equal(m.metrics.moves, 4);
  assert.equal(m.phase, 'evacuated');
  assert.throws(() => m.edit({ kind: 'tune', rules: { handling: 21 } }), RangeError);
});

test('a relocated clinic interrupts handoff and loss during handling reopens the case', () => {
  const m = mission({ handling: 4 }, { targets: [12] });
  advance(m, 6);
  assert.equal(m.snapshot().focus.decision.purpose, 'handoff');
  m.edit({ kind: 'base', cell: 19 });
  assert.equal(m.snapshot().robots[0].service, null);
  assert.equal(m.metrics.safe, 0);
  m.edit({ kind: 'disable', id: 0 });
  assert.equal(m.metrics.carried, 0);
  assert.deepEqual(m.snapshot().located, [11]);
  m.edit({ kind: 'agent', cell: 11 });
  assert.equal(m.snapshot(1).focus.decision.purpose, 'boarding');
  m.edit({ kind: 'disable', id: 1 });
  assert.equal(m.snapshot(1).robots[1].service, null);
  m.edit({ kind: 'agent', cell: 11 });
  advance(m, 80);
  assert.equal(m.metrics.safe, 1);
  assert.equal(m.metrics.found, 1);
});

test('each road batch is atomic, including duplicate cells, protected sites and disconnected lanes', () => {
  const m = mission();
  const paint = cells => m.edit({ kind: 'paint', cells, tool: 'wall' });
  const before = m.snapshot();
  for (const cells of [[2, -1], [3, 11], [4, 10], [2, 18], [5, 15, 25, 35]]) {
    assert.throws(() => paint(cells), RangeError);
    assert.deepEqual(m.snapshot(), before);
  }
  paint([5, 15, 15, 25]);
  assert.deepEqual([5, 15, 25].map(c => m.snapshot().terrain[c]), [WALL, WALL, WALL]);
  assert.equal(m.metrics.accessible, 37);
  m.edit({ kind: 'paint', cells: [5, 15, 25], tool: 'clear' });
  assert.equal(m.metrics.accessible, 40);
});

test('agent and survivor brush strokes add distinct markers atomically', () => {
  const m = mission();
  const before = m.snapshot();
  assert.throws(() => m.edit({ kind: 'paint', tool: 'agent', cells: [13, -1] }), RangeError);
  assert.deepEqual(m.snapshot(), before);
  m.edit({ kind: 'paint', tool: 'agent', cells: [13, 14, 14] });
  assert.equal(m.metrics.active, 3);
  assert.deepEqual(m.snapshot().robots.map(robot => robot.at), [11, 13, 14]);
  m.edit({ kind: 'paint', tool: 'person', cells: [16, 17] });
  assert.equal(m.metrics.total, 3);
  assert.equal(m.metrics.found, 2);
  const after = m.snapshot();
  assert.throws(() => m.edit({ kind: 'paint', tool: 'person', cells: [19, 10] }), /vacant streets/);
  assert.deepEqual(m.snapshot(), after);
});

test('a replay retains dispatch, brush strokes, and transfer timers', () => {
  let state;
  const send = createSession(frame => { state = structuredClone(frame); });
  send({ type: 'load', config, preview: 0 });
  for (const edit of [
    { kind: 'tune', rules: { handling: 4 } }, { kind: 'paint', tool: 'wall', cells: [24, 25] },
    { kind: 'person', cell: 16 }, { kind: 'dispatch', id: 0, cell: 16 },
  ]) send({ type: 'edit', edit });
  for (let i = 0; i < 7; i++) send({ type: 'step' });
  const live = state;
  assert.equal(live.snapshot.focus.decision.purpose, 'boarding');
  send({ type: 'seek', tick: 1 });
  assert.equal(state.snapshot.focus.decision.purpose, 'assigned');
  send({ type: 'seek', tick: 7 });
  assert.deepEqual(state, live);
});

test('incremental playback preserves the complete sample window and replaces same-tick edits', t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const frames = [];
  const send = connect('unused', frame => frames.push(frame));
  send({ type: 'load', config, preview: 3 });
  send({ type: 'play', speed: 1 });
  t.mock.timers.tick(200);
  send({ type: 'edit', edit: { kind: 'person', cell: 36 } });
  send({ type: 'focus', id: 0 });
  t.mock.timers.tick(200);
  const live = frames.at(-1);
  assert.deepEqual(live.history.map(s => s.tick), [0, 1, 2, 3, 4, 5]);
  assert.equal(live.history.at(-2).total, 2);
  assert.equal(frames[0].history.at(-1).total, 1);
  send({ type: 'pause' });
  assert.deepEqual(live.history, frames.at(-1).history);
});
