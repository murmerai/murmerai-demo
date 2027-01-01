import test from 'node:test';
import assert from 'node:assert/strict';
import { initial } from '../packages/protocol/src/index.ts';
import { createMission } from '../apps/studio/src/mission.ts';
import { action, coordinate, percent } from '../apps/studio/src/ui/format.ts';

test('a 200-agent configuration keeps all active positions unique', () => {
  const mission = createMission({ ...initial, count: 200, radius: 1 });
  for (let i = 0; i < 10; i++) {
    mission.step();
    const { robots } = mission.snapshot();
    assert.equal(new Set(robots.map(r => r.at)).size, 200);
  }
});

test('the teaching example contains a real A* and BFS comparison', () => {
  const mission = createMission(initial);
  for (let i = 0; i < 24; i++) mission.step();
  const { focus, robots, width, metrics } = mission.snapshot(12);
  assert.equal(metrics.found, 11);
  assert.equal(percent(100 * metrics.covered / metrics.accessible), '63.7%');
  const { astar, bfs } = focus.comparison;
  assert.equal(astar.cost, 3);
  assert.equal(bfs.cost, 3);
  assert.equal(astar.expanded.length, 3);
  assert.equal(bfs.expanded.length, 17);
  assert.equal(coordinate(robots[12].at, width), '(36, 20)');
  assert.equal(coordinate(focus.decision.goal, width), '(36, 23)');
  assert.equal(action(robots[12].at, astar.path[1], width), 'Move south');
  assert.equal(action(robots[12].at, undefined, width), 'Wait');
});

test('BFS can drive the agents rather than just populate the comparison panel', () => {
  const mission = createMission({ ...initial, planner: 'bfs' });
  for (let i = 0; i < 20; i++) {
    const { focus } = mission.snapshot();
    assert.deepEqual(focus.decision.route, focus.comparison.bfs);
    mission.step();
  }
});

test('a host without module workers can still run and reset the demo', async () => {
  const { connect } = await import('../apps/studio/src/transport.ts');
  const frames = [];
  const send = connect('unused', event => frames.push(event));
  send({ type: 'load', config: initial, preview: 24 });
  send({ type: 'step' });
  send({ type: 'load', config: initial, preview: 0 });
  assert.deepEqual(frames.map(f => f.snapshot.metrics.tick), [24, 25, 0]);
  assert.equal(frames[0].history.length, 25);
});

test('the trace graphic follows the selected expansion budget and matches the documented sample', async () => {
  const { readFileSync } = await import('node:fs');
  const { traceLength, traceSvg } = await import('../apps/studio/src/render/trace.ts');
  const mission = createMission(initial);
  for (let i = 0; i < 24; i++) mission.step();
  const frame = mission.snapshot(12);
  assert.equal(traceLength(frame), 17);
  const intermediate = traceSvg(frame, 3);
  assert.match(intermediate, /3 expanded · cost 3/);
  assert.match(intermediate, /3 expanded · cost —/);
  const published = readFileSync(new URL('../docs/assets/search-trace.svg', import.meta.url), 'utf8');
  assert.equal(traceSvg(frame, 17), published.trim());
});
