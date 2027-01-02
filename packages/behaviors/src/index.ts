import { distance, neighbors, search } from '../../search/src/index.ts';
import { UNKNOWN, navigation, type Candidate, type Decision, type Perception, type Policy } from '../../core/src/index.ts';

export type Strategy = 'swarm' | 'independent' | 'coordinated';

/** Preserve raw factors so the inspector can explain the exact decision. */
function score(view: Perception, cell: number, cooperative: boolean): Candidate {
  const adjacent = neighbors(view, cell);
  const gain = adjacent.filter(next => view.known[next] === UNKNOWN).length;
  const travel = distance(view.width, view.at, cell);
  let trail = 0;
  let crowd = 0;
  if (cooperative) {
    trail = view.scent(cell);
    for (const next of adjacent) trail += 0.5 * view.scent(next);
    for (const other of view.occupied) crowd += Math.max(0, 4 - distance(view.width, cell, other));
  }
  const w = view.weights;
  const utility = w.gain * gain - w.travel * travel - (w.trail * trail + w.crowd * crowd);
  return { cell, gain, travel, trail, crowd, utility };
}

function choose(view: Perception, cooperative: boolean): Decision {
  const candidates: Candidate[] = [];
  const rank = (cell: number) => Math.imul(cell ^ (view.id * 7919), 0x9e3779b1) >>> 0;
  const prioritize = (a: number, b: number) =>
    distance(view.width, view.at, a) - distance(view.width, view.at, b) || rank(a) - rank(b);
  const destinations = view.carrying && view.base !== null
    ? [view.base, ...neighbors(view, view.base)].sort(prioritize)
    : [...view.contacts].sort(prioritize);
  for (const goal of destinations) {
    if (view.occupied.has(goal) || view.at === goal || view.known[goal] === UNKNOWN) continue;
    const route = search(navigation(view, goal), view.planner);
    if (route.cost !== null) {
      return { goal, route, utility: null, purpose: view.carrying ? 'return' : 'collect' };
    }
  }
  for (const cell of view.frontiers) {
    if (!view.occupied.has(cell)) candidates.push(score(view, cell, cooperative));
  }
  candidates.sort((a, b) => b.utility - a.utility || rank(a.cell) - rank(b.cell));
  for (const candidate of candidates) {
    const route = search(navigation(view, candidate.cell), view.planner);
    if (route.cost !== null) {
      const shown = candidates.slice(0, 4);
      if (!shown.includes(candidate)) shown.push(candidate);
      return { goal: candidate.cell, route, utility: candidate.utility, purpose: 'explore', candidates: shown };
    }
    candidate.blocked = true;
  }
  return { goal: null, utility: null, purpose: 'wait', candidates: candidates.slice(0, 4),
    route: { path: [], cost: null, expanded: [] } };
}

export const policies: Record<Strategy, Policy> = {
  coordinated: { id: 'coordinated', decide: view => choose(view, true) },
  swarm: { id: 'swarm', decide: view => choose(view, true) },
  independent: { id: 'independent', decide: view => choose(view, false) },
};
