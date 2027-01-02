import { distance, inside, neighbors, type Grid } from './grid.ts';
import { MinHeap } from './heap.ts';

export { distance, inside, neighbors, type Grid } from './grid.ts';

export type Planner = 'astar' | 'bfs';
export interface Problem extends Grid {
  readonly start: number;
  readonly goal: number;
  readonly walkable: (cell: number) => boolean;
}

export interface Route {
  /** Includes both endpoints. An empty path means the goal is unreachable. */
  readonly path: readonly number[];
  readonly cost: number | null;
  /** Expanded nodes in order, excluding the goal and stale queue entries. */
  readonly expanded: readonly number[];
}

function reconstruct(parent: Int32Array, goal: number): number[] {
  const reversed: number[] = [];
  for (let i = goal; i !== -1; i = parent[i]) reversed.push(i);
  return reversed.reverse();
}

/** Both algorithms solve exactly the same unit-cost, four-neighbor problem. */
export function search(problem: Problem, algorithm: Planner): Route {
  const { width, height, start, goal, walkable } = problem;
  if (![width, height].every(n => Number.isInteger(n) && n > 0) ||
      !inside(problem, start) || !inside(problem, goal)) {
    throw new RangeError('Invalid grid or endpoint');
  }
  const expanded: number[] = [];
  const failure = { path: [], expanded, cost: null };
  if (!walkable(start) || !walkable(goal)) return failure;

  const parent = new Int32Array(width * height).fill(-1);
  const best = new Float64Array(width * height).fill(Infinity);
  const heap = new MinHeap();
  const queue: number[] = [];
  let head = 0;

  function offer(cell: number, g: number, from: number): void {
    if (g >= best[cell]) return;
    parent[cell] = from;
    best[cell] = g;
    if (algorithm === 'bfs') queue.push(cell);
    else heap.push(cell, g, distance(width, cell, goal));
  }

  offer(start, 0, -1);
  while (true) {
    const next = algorithm === 'astar' ? heap.pop() : undefined;
    const cell = algorithm === 'bfs' ? queue[head++] : next?.cell;
    if (cell === undefined) return failure;
    if (next && next.g !== best[cell]) continue;
    if (cell === goal) return { path: reconstruct(parent, cell), cost: best[cell], expanded };
    expanded.push(cell);
    for (const neighbor of neighbors(problem, cell)) {
      if (walkable(neighbor)) offer(neighbor, best[cell] + 1, cell);
    }
  }
}
export { Reservations, timedRoute } from './reservations.ts';
