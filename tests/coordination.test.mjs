import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distance, Reservations, timedRoute } from '../packages/search/src/index.ts';
import { Traffic, waitCycles } from '../packages/core/src/traffic.ts';
import { passingLane, streetDrill } from '../packages/scenarios/src/index.ts';
import { rescue } from '../packages/protocol/src/index.ts';
import { compare, createMission } from '../apps/studio/src/mission.ts';
import { createSession } from '../apps/studio/src/session.ts';

const config = { ...rescue, strategy: 'coordinated', map: passingLane(), total: 1, count: 3 };
const line = { width: 5, height: 1 };
const intent = (id, route, urgency = 1) => ({
  id, route, urgency, at: route[0], open: () => true, fixed: false, looping: false,
});

function checkSlots(frame) {
  const { traffic, robots, width } = frame;
  assert.equal(traffic.length, robots.filter(r => r.active).length);
  for (const p of traffic) {
    assert.equal(p.path.length, 6);
    assert.equal(p.path[0], robots[p.id].at);
    for (const [t, cell] of p.path.entries()) {
      assert.equal(frame.terrain[cell], 1);
      if (t) assert.ok(distance(width, p.path[t - 1], cell) <= 1);
      for (const other of traffic) if (other !== p) {
        assert.notEqual(cell, other.path[t]);
        if (t) assert.notEqual(cell, other.path[t - 1]);
      }
    }
  }
}

test('a crossing slot forces a wait, including the tick its owner leaves', () => {
  const table = new Reservations(5);
  table.hold(0, 0);
  table.hold(1, 4);
  table.reserve(1, [4, 1, 4, 4, 4, 4]);
  const grid = { width: 3, height: 2 };
  const path = timedRoute(grid, table, 0, 0, 2, c => c < 3);
  assert.deepEqual(path, [0, 0, 0, 1, 2, 2]);
  assert.throws(() => table.reserve(0, [0, 1, 2, 2, 2, 2]), /Conflicting/);
  table.reserve(0, path);
});

test('DFS isolates a wait ring, protects service and ages a blocked request', () => {
  assert.deepEqual(waitCycles(new Map([[0, 1], [1, 2], [2, 3], [3, 1]])), new Set([1, 2, 3]));
  const t = new Traffic();
  const pair = [intent(0, [1, 2, 3]), { ...intent(1, [2]), fixed: true }];
  t.plan(line, pair, 0);
  assert.equal(t.plans.get(0).mode, 'blocked');
  t.advance();
  t.plan(line, pair, 1);
  assert.equal(t.plans.get(0).priority, 2);
  assert.deepEqual(t.plans.get(1).path, [2, 2, 2, 2, 2, 2]);
  t.plan(line, pair, 1);
  assert.equal(t.plans.get(0).age, 1);
});

test('head-on agents agree on a bay and keep it across priority changes', () => {
  const t = new Traffic();
  const grid = { width: 5, height: 2 };
  const road = (id, route, urgency) => ({ ...intent(id, route, urgency), open: c => c < 5 || c === 7 });
  t.plan(grid, [road(0, [1, 2, 3], 12), road(1, [2, 1, 0], 1)], 0);
  assert.equal(t.plans.get(1).cycle, true);
  assert.equal(t.plans.get(1).path[1], 7);
  assert.equal(t.plans.get(0).path[1], 1);
  t.advance();
  t.plan(grid, [road(0, [1, 2, 3], 1), road(1, [7, 2, 1], 15)], 1);
  assert.equal(t.plans.get(1).mode, 'hold');
  assert.equal(t.plans.get(0).path[1], 2);
});

test('an impossible swap stays blocked rather than teleporting through a peer', () => {
  const t = new Traffic();
  const actors = [intent(0, [0, 1]), intent(1, [1, 0])];
  for (let tick = 0; tick < 12; tick++) {
    t.plan({ width: 2, height: 1 }, actors, tick);
    for (const p of t.plans.values()) {
      assert.equal(p.mode, 'blocked');
      assert.equal(p.path[1], p.id);
    }
    t.advance();
  }
});

test('reproduce the original loop and compare identical starts with a five-tick schedule', () => {
  const trials = compare(config, 100, true);
  assert.deepEqual(trials.map(t => t.strategy), ['swarm', 'independent', 'coordinated']);
  assert.deepEqual(trials.map(t => t.samples.at(-1).safe), [0, 0, 1]);
  assert.deepEqual(trials[0].tracks[0].positions, trials[2].tracks[0].positions);
  assert.equal(trials[2].samples.at(-1).tick, 14);
  assert.ok(trials[2].samples.at(-1).yields > 0);
});

test('reservations match executed moves across crowded deployments and handling stops', () => {
  const crowded = passingLane();
  crowded.starts = [46, 47, 48, 49, 50];
  crowded.cells[37] = 2;
  for (const c of [34, 38, 40]) crowded.cells[c] = 1;
  for (const spec of [config, { ...config, count: 5, map: crowded },
    { ...config, count: 5, map: streetDrill(), total: 8, rules: { ...config.rules, handling: 5 } }]) {
    const sim = createMission(spec);
    while (sim.phase === 'searching' && sim.metrics.tick < 180) {
      const before = sim.snapshot();
      checkSlots(before);
      sim.step();
      const after = sim.snapshot();
      for (const plan of before.traffic) {
        assert.equal(plan.path[1], after.robots[plan.id].at);
        if (before.robots[plan.id].service) assert.equal(plan.path[1], plan.path[0]);
      }
      assert.equal(after.metrics.conflicts, 0);
    }
    assert.equal(sim.phase, 'evacuated');
  }
});

test('road edits and loss cancel stale promises and replay the identical schedule', () => {
  let frame;
  const send = createSession(message => { frame = structuredClone(message); });
  send({ type: 'load', config, preview: 0 });
  for (let i = 0; i < 2; i++) send({ type: 'step' });
  assert.ok(frame.snapshot.traffic.some(p => p.path.includes(37)));
  send({ type: 'edit', edit: { kind: 'wall', cell: 37 } });
  assert.ok(frame.snapshot.traffic.every(p => !p.path.includes(37)));
  send({ type: 'edit', edit: { kind: 'disable', id: 2 } });
  assert.ok(frame.snapshot.traffic.every(p => p.id !== 2 && p.peer !== 2));
  send({ type: 'step' });
  const final = frame;
  send({ type: 'seek', tick: 0 });
  send({ type: 'seek', tick: 3 });
  assert.deepEqual(frame, final);
});

test('persistent waits unlock a chain tail first while a transfer remains immovable', () => {
  const t = new Traffic();
  const lead = intent(0, [0, 1, 2, 3], 12);
  const a = intent(1, [1]);
  const b = intent(2, [2]);
  for (let tick = 0; tick < 3; tick++) {
    t.plan(line, [lead, { ...a, fixed: true }, b], tick);
    assert.equal(t.plans.get(0).path[1], 0);
    t.advance();
  }
  t.plan(line, [lead, a, b], 3);
  assert.equal(t.plans.get(2).path[1], 3);
  assert.equal(t.plans.get(1).path[2], 2);
  assert.equal(t.plans.get(0).path[3], 1);
});

test('four-way intersection awards the shared vertex to the highest priority', () => {
  const t = new Traffic();
  t.plan({ width: 3, height: 3 }, [intent(0, [1, 4, 7]), intent(1, [3, 4, 5]),
    intent(2, [5, 4, 3], 12), intent(3, [7, 4, 1])], 0);
  assert.deepEqual([...t.plans.values()].filter(p => p.path[1] === 4).map(p => p.id), [2]);
});

test('a proven single-file obstruction pauses until an operator opens a passing bay', () => {
  const map = passingLane();
  map.cells[37] = 2;
  const sim = createMission({ ...config, map });
  sim.step();
  assert.equal(sim.phase, 'blocked');
  assert.equal(sim.metrics.carried, 1);
  sim.edit({ kind: 'clear', cell: 37 });
  assert.equal(sim.phase, 'searching');
  for (let i = 0; i < 30; i++) sim.step();
  assert.equal(sim.phase, 'evacuated');
});
