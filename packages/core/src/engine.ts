import { distance, inside, neighbors, search } from '../../search/src/index.ts';
import {
  defaults, OPEN, WALL, type Decision, type Edit, type Metrics, type Perception, type Phase,
  type Policy, type Robot, type Rules, type Scenario, type Snapshot,
} from './model.ts';
import { createMemory, learnTerrain, navigation, observe, sense, type Memory } from './perception.ts';
import { randomFrom, shuffle } from './random.ts';
import { Incident, type Responder } from './incident.ts';
import { clinic, markLane, reachable, validate, validateRules } from './world.ts';

interface Unit extends Responder {
  memory: Memory;
  decision: Decision | null;
}

/** Fixed-tick simulation. No clock, drawing or input handlers. */
export class Simulation {
  readonly #world: Scenario;
  readonly #policy: Policy;
  #rules: Rules;
  readonly #units: Unit[] = [];
  readonly #metrics: Metrics;
  readonly #surveyed: Uint8Array;
  readonly #footprints: Uint8Array;
  readonly #signal: Float32Array;
  readonly #incident: Incident;
  readonly #occupied = new Set<number>();

  constructor(world: Scenario, policy: Policy, rules: Rules = defaults) {
    this.#world = structuredClone(world);
    this.#policy = policy;
    this.#rules = structuredClone(rules);
    const accessible = validate(world, rules);
    this.#metrics = {
      tick: 0, active: 0, found: 0, total: world.targets.length, safe: 0, carried: 0, messages: 0,
      covered: 0, accessible, moves: 0, revisits: 0, conflicts: 0,
    };
    const size = world.terrain.length;
    this.#surveyed = new Uint8Array(size);
    this.#footprints = new Uint8Array(size);
    this.#signal = new Float32Array(size);
    this.#incident = new Incident(world.targets, this.#metrics, rules.objective === 'rescue' ? clinic(world) : null);
    for (const start of world.starts) this.#deploy(start);
    this.#observeAndPlan();
  }

  #deploy(at: number): void {
    const memory = createMemory(this.#signal.length);
    const base = this.#incident.base;
    if (base !== null) markLane(this.#world, memory, at, base);
    this.#footprints[at] = 1;
    this.#signal[at] = 1;
    this.#metrics.active++;
    this.#units.push({
      robot: { id: this.#units.length, at, last: at, active: true, moves: 0, trail: [at], cargo: null },
      memory, visible: [], decision: null, reports: new Map(),
    });
  }

  get metrics(): Metrics { return { ...this.#metrics }; }

  get phase(): Phase {
    const m = this.#metrics;
    if (this.#incident.base === null && m.found === m.total) return 'located';
    if (m.safe === m.total) return 'evacuated';
    if (m.active === 0) return 'offline';
    return this.#rules.limit && m.tick >= this.#rules.limit ? 'timeout' : 'searching';
  }

  #view({ robot, memory, visible, reports }: Unit): Perception {
    const { tick } = this.#metrics;
    const { decay, planner, weights } = this.#rules;
    const occupied = new Set(visible.filter(c => c !== robot.at && this.#occupied.has(c)));
    const base = this.#incident.base;
    return {
      width: this.#world.width, height: this.#world.height, id: robot.id, at: robot.at,
      known: memory.known, frontiers: memory.frontiers, occupied, visible, planner, weights,
      carrying: robot.cargo !== null, base,
      contacts: base === null ? [] : [...reports].filter(([, report]) => report.present).map(([cell]) => cell),
      scent: cell => memory.signal[cell] * (1 - decay) ** (tick - memory.observedAt[cell]),
    };
  }

  #observeAndPlan(): void {
    const world = this.#world;
    const m = this.#metrics;
    this.#occupied.clear();
    for (const unit of this.#units) {
      if (unit.robot.active) this.#occupied.add(unit.robot.at);
      else { unit.visible = []; unit.decision = null; continue; }
      unit.visible = sense(world, unit.robot.at, this.#rules.radius);
      observe(world, unit.memory, unit.visible, this.#signal, m.tick);
      for (const cell of unit.visible) {
        if (!this.#surveyed[cell] && world.terrain[cell] === OPEN) {
          this.#surveyed[cell] = 1;
          m.covered++;
        }
      }
    }
    const radio = this.#policy.id === 'swarm' ? this.#rules.radio : 0;
    this.#incident.process(world, this.#units, radio);
    const running = this.phase === 'searching';
    for (const unit of this.#units) {
      unit.decision = running && unit.robot.active ? this.#policy.decide(this.#view(unit)) : null;
      const base = this.#incident.base;
      if (running && base !== null && unit.robot.cargo !== null && unit.decision?.purpose !== 'return' &&
          (unit.robot.trail.slice(-6).filter(c => c === unit.robot.at).length >= 3 || m.tick % 16 === 0)) {
        // Request a replacement egress lane when the original is obstructed.
        markLane(world, unit.memory, unit.robot.at, base, this.#occupied);
        unit.decision = this.#policy.decide(this.#view(unit));
      }
    }
    if (running && this.#incident.base !== null) this.#relieveCongestion();
  }

  /** Idle responders move aside when they obstruct a carrier. */
  #relieveCongestion(): void {
    for (const unit of this.#units) {
      if (!unit.robot.active) continue;
      const { robot } = unit;
      const looping = robot.trail.slice(-8).filter(cell => cell === robot.at).length >= 3;
      if (unit.decision?.route.path.length && (!looping || robot.cargo !== null)) continue;
      const view = this.#view(unit);
      if (!view.occupied.size) continue;
      const free = neighbors(view, view.at).filter(cell => view.known[cell] === OPEN && !view.occupied.has(cell));
      if (free.length === 0) continue;
      const alternatives = free.filter(c => c !== robot.last && c !== unit.decision?.route.path[1]);
      const exits = alternatives.length ? alternatives : free;
      const goal = exits[(unit.robot.id + this.#metrics.tick) % exits.length];
      const route = search(navigation(view, goal), view.planner);
      unit.decision = { purpose: 'yield', goal, route, utility: null };
    }
  }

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
          unit.memory.known[next] !== OPEN || this.#world.terrain[next] !== OPEN ||
          this.#occupied.has(next) || accepted.has(next)) {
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

  #remove(unit: Unit): void {
    unit.robot.active = false;
    this.#metrics.active--;
    this.#incident.detach(unit.robot, this.#units);
  }

  disable(ratio: number): void {
    if (!(ratio > 0 && ratio <= 1)) throw new RangeError('Ratio must be in (0, 1]');
    if (this.phase !== 'searching') return;
    const active = this.#units.filter(unit => unit.robot.active);
    const rng = randomFrom(this.#world.seed ^ this.#metrics.tick ^ active.length);
    const count = Math.ceil(active.length * ratio);
    for (const unit of shuffle(active, rng).slice(0, count)) this.#remove(unit);
    this.#observeAndPlan();
  }

  #road(cell: number, value: number): void {
    const { terrain } = this.#world;
    const incident = this.#incident;
    if (terrain[cell] === value) throw new RangeError('That cell has not changed');
    if (this.#occupied.has(cell) || incident.base === cell || incident.ground.includes(cell)) {
      throw new RangeError('Keep occupied streets and the clinic open');
    }
    const starts = [...this.#occupied];
    const previous = terrain[cell];
    terrain[cell] = value;
    const area = reachable(this.#world, incident.base === null ? starts : [incident.base]);
    if (!starts.length || [...starts, ...incident.ground].some(c => !area.has(c))) {
      terrain[cell] = previous;
      throw new RangeError('Leave a route to every team and survivor');
    }
    this.#surveyed[cell] = 0;
    this.#signal[cell] = 0;
    this.#metrics.accessible = area.size;
    this.#metrics.covered = 0;
    for (const i of area) this.#metrics.covered += this.#surveyed[i];
    for (const { memory } of this.#units) {
      if (memory.known[cell]) learnTerrain(this.#world, memory, [cell]);
    }
    incident.record('edit', value === WALL ? 'Road blocked' : 'Road reopened', cell);
  }

  /** Operator commands take effect at a tick boundary. Invalid edits are rejected before commit. */
  edit(edit: Edit): void {
    const world = this.#world;
    const incident = this.#incident;
    if (edit.kind === 'half') return this.disable(0.5);
    if (edit.kind === 'tune') {
      const rules = structuredClone({ ...this.#rules, ...edit.rules });
      if (rules.objective !== this.#rules.objective) throw new RangeError('Start a new mission to change the objective');
      validateRules(rules);
      this.#rules = rules;
      incident.record('edit', 'Live settings updated', -1);
    } else if (edit.kind === 'disable') {
      const unit = this.#units[edit.id];
      if (!unit?.robot.active) throw new RangeError('Choose an active responder');
      this.#remove(unit);
    } else {
      const { cell, kind } = edit;
      if (!inside(world, cell)) throw new RangeError('Select a location within the map');
      if (kind === 'wall' || kind === 'clear') {
        this.#road(cell, kind === 'wall' ? WALL : OPEN);
      } else {
        if (world.terrain[cell] !== OPEN) throw new RangeError('Choose an open cell');
        const sources = incident.base !== null ? [incident.base] : [...this.#occupied];
        if (sources.length && !reachable(world, sources).has(cell)) throw new RangeError('Choose a connected street');
        if (kind === 'person') {
          if (incident.ground.includes(cell) || cell === incident.base) throw new RangeError('Choose a vacant street');
          incident.report(cell, this.#units);
        } else if (kind === 'agent') {
          if (this.#units.length >= 200 || this.#occupied.has(cell)) throw new RangeError('Choose a vacant street. Maximum 200 units');
          this.#deploy(cell);
          incident.record('edit', 'Reinforcement deployed', cell, this.#units.length - 1);
        } else {
          if (incident.base === null) throw new RangeError('Clinic placement requires rescue mode');
          incident.base = cell;
          incident.record('edit', 'Clinic relocated', cell);
        }
      }
      if (incident.base !== null && ['base', 'wall', 'clear'].includes(kind)) {
        for (const { robot, memory } of this.#units) {
          if (robot.active) markLane(world, memory, robot.at, incident.base);
        }
      }
    }
    this.#observeAndPlan();
  }

  snapshot(id = 0): Snapshot {
    const { name, seed, width, height, terrain } = this.#world;
    const unit = this.#units[id];
    if (!unit) throw new RangeError('Unknown robot');
    const { memory, decision, visible } = unit;
    const goal = decision?.goal;
    const view = this.#view(unit);
    const problem = goal == null ? null : navigation(view, goal);
    return structuredClone({
      name, seed, width, height, terrain, phase: this.phase, metrics: this.metrics,
      surveyed: this.#surveyed, signal: this.#signal, located: this.#incident.pending,
      base: this.#incident.base, events: this.#incident.events, links: this.#incident.links, rules: this.#rules,
      robots: this.#units.map(unit => unit.robot),
      focus: {
        id, known: memory.known, visible, contacts: [...view.contacts], frontiers: [...memory.frontiers], decision,
        comparison: problem ? { astar: search(problem, 'astar'), bfs: search(problem, 'bfs') } : null,
      },
    });
  }
}
