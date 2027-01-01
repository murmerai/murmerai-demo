import { distance, inside, neighbors, search } from '../../search/src/index.ts';
import { OPEN, WALL, type Rules, type Scenario } from './model.ts';
import { learnTerrain, type Memory } from './perception.ts';

export function validateRules(rules: Rules): void {
  const { radius, limit, decay, radio, weights, planner, objective } = rules;
  if (!Number.isInteger(rules.handling) || rules.handling < 0 || rules.handling > 20 ||
      !Number.isInteger(radius) || radius < 1 || radius > 16 ||
      !Number.isSafeInteger(limit) || limit < 0 || !(decay >= 0 && decay <= 1) ||
      !Number.isInteger(radio) || radio < 0 || radio > 48 ||
      !['survey', 'rescue'].includes(objective) || !['astar', 'bfs'].includes(planner) ||
      ![weights.gain, weights.travel, weights.trail, weights.crowd].every(w => w >= 0 && w <= 12)) {
    throw new RangeError('Invalid sensors, budget, radio, weights or mission settings');
  }
}

export function reachable(world: Scenario, sources: readonly number[]): Set<number> {
  const result = new Set(sources);
  for (const cell of result) {
    for (const next of neighbors(world, cell)) if (world.terrain[next] === OPEN) result.add(next);
  }
  return result;
}

export function validate(world: Scenario, rules: Rules): number {
  const { width, height, terrain, starts, targets, base } = world;
  if (![width, height].every(n => Number.isInteger(n) && n > 0) ||
      width * height !== terrain.length || terrain.some(c => c !== OPEN && c !== WALL)) {
    throw new RangeError('Expected a rectangular grid of open cells and walls');
  }
  validateRules(rules);
  for (const cells of [starts, targets]) {
    if (!cells.length || new Set(cells).size !== cells.length ||
        cells.some(cell => !inside(world, cell) || terrain[cell] !== OPEN)) {
      throw new RangeError('Place distinct agents and distinct targets on open cells');
    }
  }
  const area = reachable(world, starts);
  if (targets.some(t => !area.has(t))) throw new RangeError('Unreachable survivor');
  if (base !== undefined && !area.has(base)) throw new RangeError('Clinic must be on a reachable street');
  return area.size;
}

export function clinic(world: Scenario): number {
  const center = Math.floor(world.height / 2) * world.width + Math.floor(world.width / 2);
  const area = reachable(world, [world.starts[0]]);
  if (world.starts.some(c => !area.has(c))) throw new RangeError('All rescue units must have access to a common clinic');
  const junctions = [...area].filter(c => neighbors(world, c).filter(i => area.has(i)).length === 4);
  return world.base ?? (junctions.length ? junctions : [...area]).reduce((a, b) =>
    distance(world.width, center, b) < distance(world.width, center, a) ? b : a);
}

/** A pre-briefed evacuation lane gives each responder a known route home.
 * No survivor or trace is sensed remotely. Only the road cells are distributed.
 */
export function markLane(world: Scenario, memory: Memory, start: number, base: number, occupied?: ReadonlySet<number>): void {
  const path = search({ ...world, start, goal: base,
    walkable: c => world.terrain[c] === OPEN && (c === start || c === base || !occupied?.has(c)),
  }, 'astar').path;
  learnTerrain(world, memory, path);
}
