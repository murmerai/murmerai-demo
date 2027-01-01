import { distance, neighbors, search } from '../../search/src/index.ts';
import { UNKNOWN, navigation, type Decision, type Perception, type Policy } from '../../core/src/index.ts';

export type Strategy = 'swarm' | 'independent';

interface Candidate {
  cell: number;
  utility: number;
}

/** Score targets, not individual moves. Search handles the route separately. */
function score(view: Perception, cell: number, cooperative: boolean): number {
  const adjacent = neighbors(view, cell);
  const gain = adjacent.filter(next => view.known[next] === UNKNOWN).length;
  const travel = distance(view.width, view.at, cell);
  let score = 2 * gain - 0.8 * travel;
  if (cooperative) {
    let repulsion = view.scent(cell);
    for (const next of adjacent) repulsion += 0.5 * view.scent(next);
    for (const other of view.occupied) {
      repulsion += Math.max(0, 4 - distance(view.width, cell, other)) * 0.45;
    }
    score -= 3 * repulsion;
  }
  return score;
}

function choose(view: Perception, cooperative: boolean): Decision {
  const candidates: Candidate[] = [];
  for (const cell of view.frontiers) {
    if (!view.occupied.has(cell)) candidates.push({ cell, utility: score(view, cell, cooperative) });
  }
  // A row-major tie break would pull the whole swarm north on an empty grid.
  const rank = (cell: number) => Math.imul(cell ^ (view.id * 7919), 0x9e3779b1) >>> 0;
  candidates.sort((a, b) => b.utility - a.utility || rank(a.cell) - rank(b.cell));
  for (const { cell, utility } of candidates) {
    const route = search(navigation(view, cell), view.planner);
    if (route.cost !== null) return { goal: cell, route, utility };
  }
  return { goal: null, utility: null, route: { path: [], cost: null, expanded: [] } };
}

export const policies: Record<Strategy, Policy> = {
  swarm: { id: 'swarm', decide: view => choose(view, true) },
  independent: { id: 'independent', decide: view => choose(view, false) },
};
