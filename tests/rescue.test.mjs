import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation, OPEN, WALL, defaults } from '../packages/core/src/index.ts';
import { policies } from '../packages/behaviors/src/index.ts';
import { rescue } from '../packages/protocol/src/index.ts';
import { createMission, compare } from '../apps/studio/src/mission.ts';
import { createSession } from '../apps/studio/src/session.ts';

const rules = { ...defaults, ...rescue.rules };
const world = {
  name: 'Evacuation lane', seed: 1, width: 9, height: 1,
  terrain: new Uint8Array(9).fill(OPEN), starts: [0], targets: [7], base: 0,
};
const run = (map = {}, options = {}, policy = policies.swarm) =>
  new Simulation({ ...world, ...map }, policy, { ...rules, ...options });
function until(sim, tick) {
  while (sim.phase === 'searching' && sim.metrics.tick < tick) sim.step();
}

test('finding, boarding and delivering are distinct transitions with unit capacity', () => {
  const sim = run();
  until(sim, 4);
  assert.equal(sim.metrics.found, 1);
  assert.equal(sim.metrics.carried, 0);
  assert.equal(sim.phase, 'searching');
  assert.equal(sim.snapshot().focus.decision.purpose, 'collect');
  until(sim, 7);
  assert.equal(sim.metrics.carried, 1);
  assert.equal(sim.metrics.safe, 0);
  assert.equal(sim.snapshot().focus.decision.purpose, 'return');
  assert.deepEqual(sim.snapshot().located, []);
  until(sim, 20);
  assert.equal(sim.phase, 'evacuated');
  assert.equal(sim.metrics.safe, 1);
  assert.equal(sim.metrics.carried, 0);
  sim.edit({ kind: 'person', cell: 4 });
  assert.equal(sim.phase, 'searching');
  until(sim, 40);
  assert.equal(sim.metrics.safe, 2);
});

test('a failed carrier drops its passenger, another agent can recover it exactly once', () => {
  const sim = run();
  until(sim, 7);
  sim.edit({ kind: 'disable', id: 0 });
  assert.equal(sim.phase, 'offline');
  assert.deepEqual(sim.snapshot().located, [7]);
  assert.equal(sim.metrics.carried, 0);
  sim.edit({ kind: 'agent', cell: 6 });
  until(sim, 50);
  assert.equal(sim.phase, 'evacuated');
  assert.equal(sim.metrics.found, 1);
  assert.equal(sim.metrics.safe, 1);
});

test('radio forwards reports one hop at a time. An independent team gets no peer traffic', () => {
  const spec = { starts: [2, 5, 8], targets: [1] };
  const sim = run(spec, { radio: 3, radius: 1 });
  assert.deepEqual(sim.snapshot(0).links, [[0, 1], [1, 2]]);
  assert.deepEqual(sim.snapshot(1).focus.contacts, [1]);
  assert.deepEqual(sim.snapshot(2).focus.contacts, []);
  assert.equal(sim.metrics.messages, 1);
  assert.equal(run(spec, { radio: 0, radius: 1 }).metrics.messages, 0);
  assert.equal(run(spec, { radio: 3, radius: 1 }, policies.independent).metrics.messages, 0);
});

test('invalid closures are atomic, valid closures invalidate navigation and do not reset time', () => {
  const lane = run();
  const before = lane.snapshot();
  assert.throws(() => lane.edit({ kind: 'wall', cell: 4 }), /route/);
  assert.deepEqual(lane.snapshot(), before);
  const sim = run({ height: 2, terrain: new Uint8Array(18).fill(OPEN) });
  until(sim, 4);
  sim.edit({ kind: 'wall', cell: 5 });
  let snapshot = sim.snapshot();
  assert.equal(snapshot.terrain[5], WALL);
  assert.equal(snapshot.metrics.tick, 4);
  assert.ok(!snapshot.focus.decision.route.path.includes(5));
  sim.edit({ kind: 'clear', cell: 5 });
  sim.edit({ kind: 'base', cell: 8 });
  snapshot = sim.snapshot();
  assert.equal(snapshot.base, 8);
  assert.equal(snapshot.terrain[5], OPEN);
  assert.equal(snapshot.metrics.accessible, 18);
});

test('turning off a budget resumes from the current state, with new live planner settings', () => {
  const sim = run({}, { limit: 2 });
  until(sim, 10);
  assert.equal(sim.phase, 'timeout');
  sim.edit({ kind: 'tune', rules: { limit: 0, planner: 'bfs', radius: 2, radio: 8, decay: 0.2 } });
  assert.equal(sim.phase, 'searching');
  const { focus, metrics } = sim.snapshot();
  assert.equal(metrics.tick, 2);
  assert.deepEqual(focus.decision.route, focus.comparison.bfs);
  assert.throws(() => sim.edit({ kind: 'tune', rules: { radius: -5 } }), RangeError);
  assert.equal(sim.snapshot().rules.radius, 2);
});

test('a live replay preserves edits and a new branch drops future edits', () => {
  let frame;
  const send = createSession(data => { frame = structuredClone(data); });
  send({ type: 'load', config: rescue, preview: 5 });
  send({ type: 'edit', edit: { kind: 'disable', id: 0 } });
  send({ type: 'step' });
  const after = frame;
  send({ type: 'seek', tick: 3 });
  assert.equal(frame.snapshot.metrics.active, 16);
  send({ type: 'seek', tick: 6 });
  assert.deepEqual(frame, after);
  send({ type: 'seek', tick: 3 });
  send({ type: 'edit', edit: { kind: 'tune', rules: { radius: 2 } } });
  assert.equal(frame.end, 3);
  for (let i = 0; i < 3; i++) send({ type: 'step' });
  assert.equal(frame.snapshot.metrics.active, 16);
});

test('the inspector explains actual weighted alternatives on a private map', () => {
  const sim = createMission(rescue);
  until(sim, 24);
  const { rules: { weights: w }, focus: { decision } } = sim.snapshot(11);
  assert.equal(decision.purpose, 'explore');
  assert.equal(decision.candidates[0].cell, decision.goal);
  for (const c of decision.candidates) {
    assert.ok(Math.abs(c.utility - (w.gain * c.gain - w.travel * c.travel - w.trail * c.trail - w.crowd * c.crowd)) < 1e-8);
  }
});

test('three BFS agents on seed 111 evacuate sixteen people, conserving passenger counts', () => {
  const sim = createMission({ ...rescue, count: 3, planner: 'bfs' });
  while (sim.phase === 'searching' && sim.metrics.tick < 800) {
    sim.step();
    const { metrics, located, robots } = sim.snapshot();
    assert.equal(metrics.found, metrics.safe + located.length + metrics.carried);
    assert.equal(metrics.carried, robots.filter(r => r.cargo !== null).length);
  }
  assert.equal(sim.phase, 'evacuated');
  assert.equal(sim.metrics.safe, 16);
  assert.equal(sim.metrics.tick, 468);
});

test('a long mission continues beyond the previous 500-tick cutoff', () => {
  const sim = createMission({ ...rescue, count: 8, seed: 6 });
  until(sim, 501);
  assert.equal(sim.metrics.tick, 501);
  assert.equal(sim.phase, 'searching');
  until(sim, 900);
  assert.equal(sim.phase, 'evacuated');
});

test('paired playback shares deployment, ticks and configuration while keeping separate positions', () => {
  const [a, b] = compare(rescue, 12, true);
  assert.equal(a.tracks.length, 13);
  assert.deepEqual(a.tracks[0].positions, b.tracks[0].positions);
  assert.notDeepEqual(a.tracks[12].positions, b.tracks[12].positions);
  assert.equal(b.samples.at(-1).messages, 0);
});
