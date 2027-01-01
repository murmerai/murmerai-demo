import test from 'node:test';
import assert from 'node:assert/strict';
import { distance, neighbors, search } from '../packages/search/src/index.ts';
import { randomFrom } from '../packages/core/src/index.ts';

const square = { width: 3, height: 3, start: 0, goal: 8, walkable: () => true };

test('row boundaries do not wrap and Manhattan distance is cardinal', () => {
  assert.deepEqual(neighbors(square, 2), [5, 1]);
  assert.deepEqual(neighbors(square, 3), [0, 4, 6]);
  assert.equal(distance(3, 2, 3), 3);
});

for (const planner of ['astar', 'bfs']) {
  test(planner + ' solves the 3 × 3 lecture example', () => {
    const result = search(square, planner);
    assert.equal(result.cost, 4);
    assert.deepEqual(result.path, [0, 1, 2, 5, 8]);
    assert.equal(result.expanded.length, planner === 'astar' ? 4 : 8);
  });
  test(planner + ' handles zero-length, unreachable and invalid goals', () => {
    assert.deepEqual(search({ ...square, goal: 0 }, planner), { path: [0], cost: 0, expanded: [] });
    const blocked = search({ ...square, walkable: i => ![1, 3].includes(i) }, planner);
    assert.equal(blocked.cost, null);
    assert.deepEqual(blocked.path, []);
    assert.equal(search({ ...square, walkable: i => i !== 8 }, planner).cost, null);
    assert.throws(() => search({ ...square, goal: 9 }, planner), RangeError);
  });
}

test('A* and BFS agree on reachability and cost on 200 reproducible obstacle grids', () => {
  for (let seed = 0; seed < 200; seed++) {
    const rng = randomFrom(seed);
    const free = Array.from({ length: 99 }, () => rng() > 0.28);
    const problem = {
      width: 11, height: 9, start: 0, goal: 98,
      walkable: i => i === 0 || i === 98 || free[i],
    };
    const a = search(problem, 'astar');
    const b = search(problem, 'bfs');
    assert.equal(a.cost, b.cost, 'seed ' + seed);
    for (const route of [a, b]) {
      assert.equal(new Set(route.expanded).size, route.expanded.length);
      if (route.cost === null) continue;
      assert.equal(route.path.length, route.cost + 1);
      assert.equal(route.path[0], problem.start);
      assert.equal(route.path.at(-1), problem.goal);
      for (let i = 1; i < route.path.length; i++) {
        assert.equal(distance(problem.width, route.path[i - 1], route.path[i]), 1);
        assert.ok(problem.walkable(route.path[i]));
      }
    }
  }
});
