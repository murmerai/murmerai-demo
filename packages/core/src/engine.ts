import { distance, inside, neighbors, search } from '../../search/src/index.ts';
import {
  defaults, OPEN, WALL, type Decision, type Metrics, type Perception, type Phase,
  type Policy, type Robot, type Rules, type Scenario, type Snapshot,
} from './model.ts';
import { createMemory, navigation, observe, sense, type Memory } from './perception.ts';
import { randomFrom, shuffle } from './random.ts';

interface Unit {
  robot: Robot;
  memory: Memory;
  visible: number[];
  decision: Decision | null;
}

function validate(world: Scenario, rules: Rules): number {
  const { width, height, terrain, starts, targets } = world;
  if (![width, height].every(n => Number.isInteger(n) && n > 0) ||
      width * height !== terrain.length || terrain.some(c => c !== OPEN && c !== WALL)) {
    throw new RangeError('Expected a rectangular grid of open cells and walls');
  }
  if (!Number.isInteger(rules.radius) || rules.radius < 1 || rules.radius > 16 ||
      !Number.isInteger(rules.limit) || rules.limit < 1 ||
      !(rules.decay >= 0 && rules.decay <= 1) || !['astar', 'bfs'].includes(rules.planner)) {
    throw new RangeError('Invalid sensor, tick limit, evaporation rate or planner');
  }
  for (const cells of [starts, targets]) {
    if (!cells.length || new Set(cells).size !== cells.length ||
        cells.some(cell => !inside(world, cell) || terrain[cell] !== OPEN)) {
      throw new RangeError('Place distinct agents and distinct targets on open cells');
    }
  }

  // Count the union of all starting components. Sealed rooms cannot dilute coverage.
  const reachable = new Set(starts);
  for (const cell of reachable) {
    for (const next of neighbors(world, cell)) {
      if (terrain[next] === OPEN) reachable.add(next);
    }
  }
  if (targets.some(t => !reachable.has(t))) throw new RangeError('Unreachable survivor');
  return reachable.size;
}

/** Fixed-tick simulator. A clock, input devices and rendering are deliberately absent. */
export class Simulation {
  readonly #world: Scenario;
  readonly #policy: Policy;
  readonly #rules: Rules;
  readonly #units: Unit[];
  readonly #metrics: Metrics;
  readonly #surveyed: Uint8Array;
  readonly #footprints: Uint8Array;
  readonly #signal: Float32Array;
  readonly #targets: Set<number>;
  readonly #found = new Set<number>();
  readonly #occupied = new Set<number>();

  constructor(world: Scenario, policy: Policy, rules: Rules = defaults) {
    this.#world = structuredClone(world);
    this.#policy = policy;
    this.#rules = { ...rules };
    const accessible = validate(world, rules);
    this.#targets = new Set(world.targets);
    this.#metrics = {
      tick: 0, active: world.starts.length, found: 0, total: world.targets.length,
      covered: 0, accessible, moves: 0, revisits: 0, conflicts: 0,
    };
    const size = world.terrain.length;
    this.#surveyed = new Uint8Array(size);
    this.#footprints = new Uint8Array(size);
    this.#signal = new Float32Array(size);
    this.#units = world.starts.map((at, id) => {
      this.#footprints[at] = 1;
      this.#signal[at] = 1;
      return {
        robot: { id, at, last: at, active: true, moves: 0, trail: [at] },
        memory: createMemory(size), visible: [], decision: null,
      };
    });
    this.#observeAndPlan();
  }

  get metrics(): Metrics { return { ...this.#metrics }; }

  get phase(): Phase {
    const m = this.#metrics;
    if (m.found === m.total) return 'located';
    if (m.active === 0) return 'offline';
    return m.tick >= this.#rules.limit ? 'timeout' : 'searching';
  }

  #view({ robot, memory, visible }: Unit): Perception {
    const { tick } = this.#metrics;
    const { decay, planner } = this.#rules;
    const occupied = new Set(visible.filter(c => c !== robot.at && this.#occupied.has(c)));
    return {
      width: this.#world.width, height: this.#world.height, id: robot.id, at: robot.at,
      known: memory.known, frontiers: memory.frontiers, occupied, visible, planner,
      // Estimate stale signals locally. A robot cannot query a remote cell in the world.
      scent: cell => memory.signal[cell] * (1 - decay) ** (tick - memory.observedAt[cell]),
    };
  }

  #observeAndPlan(): void {
    const world = this.#world;
    const metrics = this.#metrics;
    this.#occupied.clear();
    for (const unit of this.#units) {
      if (unit.robot.active) this.#occupied.add(unit.robot.at);
    }
    for (const unit of this.#units) {
      unit.decision = null;
      if (!unit.robot.active) {
        unit.visible = [];
        continue;
      }
      unit.visible = sense(world, unit.robot.at, this.#rules.radius);
      observe(world, unit.memory, unit.visible, this.#signal, metrics.tick);
      for (const cell of unit.visible) {
        if (!this.#surveyed[cell] && world.terrain[cell] === OPEN) {
          this.#surveyed[cell] = 1;
          metrics.covered++;
        }
        if (this.#targets.has(cell)) this.#found.add(cell);
      }
    }
    metrics.found = this.#found.size;
    if (this.phase === 'searching') {
      for (const unit of this.#units) {
        if (unit.robot.active) unit.decision = this.#policy.decide(this.#view(unit));
      }
    }
  }

  /** All intents are computed before commit. Occupied cells cannot be entered this tick. */
  step(): void {
    if (this.phase !== 'searching') return;
    const metrics = this.#metrics;
    const accepted = new Map<number, Unit>();
    for (let i = 0; i < this.#units.length; i++) {
      const unit = this.#units[(i + metrics.tick) % this.#units.length];
      const { robot, decision } = unit;
      robot.last = robot.at;
      const next = decision?.route.path[1];
      if (!robot.active || next === undefined) continue;
      if (!inside(this.#world, next) || distance(this.#world.width, robot.at, next) !== 1 ||
          unit.memory.known[next] !== OPEN || this.#occupied.has(next) || accepted.has(next)) {
        metrics.conflicts++;
        continue;
      }
      accepted.set(next, unit);
    }

    for (let i = 0; i < this.#signal.length; i++) this.#signal[i] *= 1 - this.#rules.decay;
    for (const [cell, { robot }] of accepted) {
      robot.at = cell;
      robot.moves++;
      robot.trail.push(cell);
      if (robot.trail.length > 24) robot.trail.shift();
      metrics.moves++;
      metrics.revisits += this.#footprints[cell];
      this.#footprints[cell] = 1;
      this.#signal[cell] = Math.min(3, this.#signal[cell] + 1);
    }
    metrics.tick++;
    this.#observeAndPlan();
  }

  disable(ratio: number): void {
    if (!(ratio > 0 && ratio <= 1)) throw new RangeError('Ratio must be in (0, 1]');
    if (this.phase !== 'searching') return;
    const active = this.#units.filter(unit => unit.robot.active);
    const rng = randomFrom(this.#world.seed ^ this.#metrics.tick ^ active.length);
    const count = Math.ceil(active.length * ratio);
    for (const unit of shuffle(active, rng).slice(0, count)) unit.robot.active = false;
    this.#metrics.active -= count;
    this.#observeAndPlan();
  }

  /** Observer-only data. The UI receives no coordinates for undiscovered targets. */
  snapshot(id = 0): Snapshot {
    const { name, seed, width, height, terrain } = this.#world;
    const unit = this.#units[id];
    if (!unit) throw new RangeError('Unknown robot');
    const { memory, decision, visible } = unit;
    const goal = decision?.goal;
    const problem = goal == null ? null : navigation(this.#view(unit), goal);
    return structuredClone({
      name, seed, width, height, terrain, phase: this.phase, metrics: this.metrics,
      surveyed: this.#surveyed, signal: this.#signal, located: [...this.#found],
      robots: this.#units.map(unit => unit.robot),
      focus: {
        id, known: memory.known, visible, frontiers: [...memory.frontiers], decision,
        comparison: problem ? { astar: search(problem, 'astar'), bfs: search(problem, 'bfs') } : null,
      },
    });
  }
}
