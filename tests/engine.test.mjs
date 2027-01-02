import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation, OPEN, WALL, UNKNOWN, defaults, sense } from '../packages/core/src/index.ts';
import { district } from '../packages/scenarios/src/index.ts';
import { policies } from '../packages/behaviors/src/index.ts';
import { initial } from '../packages/protocol/src/index.ts';
import { compare, createMission } from '../apps/studio/src/mission.ts';

const corridor = {
  width: 10, height: 1, terrain: new Uint8Array(10).fill(OPEN),
  starts: [0], targets: [9], seed: 7, name: 'Corridor',
};
const run = (scenario = corridor, rules = defaults) => new Simulation(scenario, policies.swarm, rules);

test('a wall is visible but occludes the cell behind it', () => {
  const world = structuredClone(corridor);
  world.terrain[2] = WALL;
  assert.deepEqual(sense(world, 0, 5), [0, 1, 2]);
  assert.throws(() => run(world), /Unreachable/);
  world.targets = [1];
  assert.equal(run(world).metrics.accessible, 2);
});

test('unseen survivor positions have no influence on decisions or observer frames', () => {
  const a = run();
  const b = run({ ...corridor, targets: [8] });
  for (let i = 0; i < 5; i++) {
    assert.deepEqual(a.snapshot(), b.snapshot());
    assert.equal(a.snapshot().focus.known[8], UNKNOWN);
    a.step();
    b.step();
  }
  assert.equal(b.phase, 'located');
  assert.equal(a.phase, 'searching');
});

test('perception excludes global state and other agents’ observations', () => {
  const observations = [];
  const policy = { id: 'probe', decide(view) {
    observations.push(view);
    return policies.swarm.decide(view);
  } };
  new Simulation({ ...corridor, starts: [0, 5] }, policy);
  assert.equal(observations[1].known[7], OPEN);
  assert.equal(observations[0].known[7], UNKNOWN);
  assert.equal(observations[0].scent(5), 0);
  assert.equal(observations[0].occupied.size, 0);
  for (const key of ['terrain', 'targets', 'robots', 'surveyed']) assert.ok(!(key in observations[0]));
});

test('frontiers are known cells, progression costs one, and a terminal step is inert', () => {
  const sim = run();
  assert.deepEqual(sim.snapshot().focus.frontiers, [3]);
  assert.equal(sim.snapshot().focus.decision.goal, 3);
  while (sim.phase === 'searching') sim.step();
  assert.equal(sim.metrics.moves, 6);
  assert.equal(sim.metrics.tick, 6);
  assert.equal(sim.phase, 'located');
  const frozen = sim.snapshot();
  sim.step();
  sim.disable(1);
  assert.deepEqual(sim.snapshot(), frozen);
});

test('evaporation, time limits, invalid settings and defensive copies', () => {
  const sim = run(corridor, { ...defaults, decay: 0.25, limit: 1 });
  const frame = sim.snapshot();
  frame.terrain.fill(WALL);
  frame.robots[0].trail.push(9);
  sim.step();
  const after = sim.snapshot();
  assert.equal(after.terrain[0], OPEN);
  assert.deepEqual(after.robots[0].trail, [0, 1]);
  assert.equal(after.signal[0], 0.75);
  assert.equal(after.signal[1], 1);
  assert.equal(sim.phase, 'timeout');
  assert.throws(() => run(corridor, { ...defaults, decay: NaN }), RangeError);
  assert.throws(() => run({ ...corridor, starts: [0, 0] }), RangeError);
  assert.throws(() => district(1, 201), RangeError);
});

test('only one intent wins an empty cell and teleporting is rejected', () => {
  const force = cell => ({
    id: 'force', decide: view => ({ goal: null, utility: 0,
      route: { path: [view.at, cell], expanded: [], cost: 1 } }),
  });
  const sim = new Simulation({ ...corridor, starts: [0, 2] }, force(1));
  sim.step();
  assert.deepEqual(sim.snapshot().robots.map(r => r.at), [1, 2]);
  assert.equal(sim.metrics.conflicts, 1);
  const invalid = new Simulation(corridor, force(4));
  invalid.step();
  assert.equal(invalid.metrics.moves, 0);
});

test('two observers cannot double-count a target', () => {
  const sim = run({ ...corridor, starts: [0, 2], targets: [1, 9] });
  assert.equal(sim.metrics.found, 1);
  assert.deepEqual(sim.snapshot().located, [1]);
});

test('seeded replays, including failures, have identical outcomes with unique active positions', () => {
  const a = createMission(initial);
  const b = createMission(initial);
  for (let i = 0; i < 45; i++) {
    if (i === 12) {
      a.disable(0.5);
      b.disable(0.5);
      assert.equal(a.metrics.active, 8);
    }
    a.step();
    b.step();
    const frame = a.snapshot();
    assert.deepEqual(frame, b.snapshot());
    const cells = frame.robots.filter(r => r.active).map(r => r.at);
    assert.equal(new Set(cells).size, cells.length);
    assert.ok(cells.every(c => frame.terrain[c] === OPEN));
    assert.ok(frame.metrics.covered <= frame.metrics.accessible);
  }
  a.disable(1);
  assert.equal(a.phase, 'offline');
});

test('the default mission finishes with all survivors located', () => {
  const sim = createMission(initial);
  while (sim.phase === 'searching') sim.step();
  assert.equal(sim.phase, 'located');
  assert.equal(sim.metrics.found, sim.metrics.total);
});

test('paired trials share initial observations and respect their budget', () => {
  const [a, b] = compare(initial, 10);
  const first = sample => ({ ...sample, settings: { ...sample.settings, strategy: undefined } });
  assert.deepEqual(first(a.samples[0]), first(b.samples[0]));
  assert.equal(a.samples[0].settings.strategy, a.strategy);
  assert.equal(b.samples[0].settings.strategy, b.strategy);
  assert.equal(a.samples.length, 11);
  assert.equal(b.samples.length, 11);
  assert.notEqual(a.strategy, b.strategy);
  assert.deepEqual(district(31).targets, district(31, 48).targets);
});
