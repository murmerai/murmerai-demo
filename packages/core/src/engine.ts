import { distance, inside, neighbors, search } from '../../search/src/index.ts';
import {
  defaults, OPEN, WALL, type Decision, type Edit, type Metrics, type Perception, type Phase,
  type Policy, type Rules, type Scenario, type Snapshot,
} from './model.ts';
import { createMemory, learnTerrain, navigation, observe, sense, type Memory } from './perception.ts';
import { randomFrom, shuffle } from './random.ts';
import { intervention } from './dispatch.ts';
import { Incident, type Responder } from './incident.ts';
import { clinic, markLane, reachable, validate, validateRules } from './world.ts';
import { Traffic, type Intent } from './traffic.ts';

interface Unit extends Responder {
  memory: Memory;
  decision: Decision | null;
}

/** Fixed-tick simulation. No clock, drawing or input handlers. */
export class Simulation {
  readonly #world: Scenario;
  readonly #policy: Policy;
  readonly #missionStarts: readonly number[];
  #eligible: Set<number>;
  #rules: Rules;
  readonly #units: Unit[] = [];
  readonly #metrics: Metrics;
  readonly #surveyed: Uint8Array;
  readonly #footprints: Uint8Array;
  readonly #signal: Float32Array;
  readonly #incident: Incident;
  readonly #traffic = new Traffic();
  readonly #occupied = new Set<number>();
  readonly #reserved = new Set<number>();

  constructor(world: Scenario, policy: Policy, rules: Rules = defaults) {
    this.#world = structuredClone(world);
    this.#policy = policy;
    this.#missionStarts = [...world.starts];
    this.#rules = structuredClone(rules);
    const accessible = validate(world, rules);
    this.#eligible = reachable(world, world.starts);
    this.#metrics = {
      tick: 0, active: 0, found: 0, total: world.targets.length, safe: 0, carried: 0, messages: 0,
      covered: 0, accessible, moves: 0, revisits: 0, conflicts: 0, waits: 0, yields: 0, cycles: 0, reroutes: 0,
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
      robot: { id: this.#units.length, at, last: at, active: true, moves: 0, trail: [at], cargo: null,
        service: null, assignment: null },
      memory, visible: [], decision: null, reports: new Map(),
    });
  }

  get metrics(): Metrics { return { ...this.#metrics }; }
  get rules(): Rules { return structuredClone(this.#rules); }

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
      contacts: base === null ? [] : [...reports]
        .filter(([cell, report]) => report.present && (!this.#reserved.has(cell) || cell === robot.assignment))
        .map(([cell]) => cell),
      scent: cell => memory.signal[cell] * (1 - decay) ** (tick - memory.observedAt[cell]),
    };
  }

  #sense(): void {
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
  }

  #plan(): void {
    const world = this.#world;
    const m = this.#metrics;
    this.#occupied.clear();
    for (const unit of this.#units) if (unit.robot.active) this.#occupied.add(unit.robot.at);
    const radio = this.#policy.id === 'swarm' || this.#policy.id === 'coordinated' ? this.#rules.radio : 0;
    this.#incident.refreshLinks(this.#world, this.#units, radio);
    this.#reserved.clear();
    for (const { robot } of this.#units) {
      if (robot.assignment !== null) this.#reserved.add(robot.assignment);
    }
    const running = this.phase === 'searching';
    for (const unit of this.#units) {
      if (!running || !unit.robot.active) { unit.decision = null; continue; }
      const view = this.#view(unit);
      unit.decision = intervention(unit.robot, world, unit.memory, view) ?? this.#policy.decide(view);
      if (unit.robot.service) continue;
      const base = this.#incident.base;
      if (base !== null && unit.robot.cargo !== null && unit.decision?.purpose !== 'return' &&
          (unit.robot.trail.slice(-6).filter(c => c === unit.robot.at).length >= 3 || m.tick % 16 === 0)) {
        // Request a replacement egress lane when the original is obstructed.
        markLane(world, unit.memory, unit.robot.at, base, this.#occupied);
        unit.decision = this.#policy.decide(this.#view(unit));
      }
    }
    if (!running) this.#traffic.reset();
    else if (this.#policy.id === 'coordinated') this.#coordinate();
    else if (this.#incident.base !== null) this.#relieveCongestion();
  }

  #observeAndPlan(communicate = true): void {
    this.#sense();
    const radio = this.#policy.id === 'swarm' || this.#policy.id === 'coordinated' ? this.#rules.radio : 0;
    this.#incident.process(this.#world, this.#units, radio, this.#rules.handling, communicate);
    this.#plan();
  }

  #coordinate(): void {
    const intents: Intent[] = [];
    const prior = new Map(this.#traffic.plans);
    for (const unit of this.#units) {
      const { robot, memory, decision } = unit;
      if (!decision) continue;
      const tail = robot.trail.slice(-6);
      const looping = !robot.service && tail.length === 6 && new Set(tail).size <= 3 &&
        tail.filter(c => c === robot.at).length >= 3;
      let route = decision.route.path;
      // Separate a blocked task from a missing task. Advertise the desired
      // lane without treating a moving neighbor as a permanent wall.
      if (!robot.service && (!route.length || looping || (robot.cargo !== null && decision.purpose !== 'return'))) {
        const view = { ...this.#view(unit), occupied: new Set<number>() };
        const desired = robot.assignment === null ? this.#policy.decide(view)
          : intervention(robot, this.#world, memory, view);
        if (desired?.route.path.length) route = desired.route.path;
      }
      const urgency = robot.cargo !== null ? 12 : robot.assignment !== null ? 8 :
        decision.purpose === 'collect' ? 5 : route.length ? 1 : 0;
      intents.push({ id: robot.id, at: robot.at, route, urgency, looping, fixed: !!robot.service,
        open: cell => memory.known[cell] === OPEN });
    }
    this.#traffic.plan(this.#world, intents, this.#metrics.tick);
    for (const plan of this.#traffic.plans.values()) {
      const { id, mode, peer, conflict, cycle, looping } = plan;
      const prev = prior.get(id);
      const position = this.#units[id].robot.at;
      if (cycle && !prev?.cycle) this.#incident.record('traffic', 'Wait cycle detected', position, id);
      if (looping && !prev?.looping) this.#incident.record('traffic', 'Repeated movement detected', position, id);
      if (mode === prev?.mode && peer === prev.peer) continue;
      if (mode === 'clear' && (!prev || prev.mode === 'clear')) continue;
      const detail = {
        clear: 'Lane released', wait: 'Waiting for reserved space', hold: 'Holding passing point',
        blocked: 'No progress in five-tick plan', yield: 'Giving way', detour: 'Adjusted reservation',
      }[mode];
      this.#incident.record('traffic', detail, conflict ?? position, id, peer);
    }
  }

  /** Idle responders move aside when they obstruct a carrier. */
  #relieveCongestion(): void {
    for (const unit of this.#units) {
      if (!unit.robot.active || unit.robot.service || unit.robot.assignment !== null) continue;
      const { robot } = unit;
      const looping = robot.trail.slice(-8).filter(cell => cell === robot.at).length >= 3;
      if (unit.decision?.route.path.length && (!looping || robot.cargo !== null)) continue;
      const view = this.#view(unit);
      if (!view.occupied.size) continue;
      // Two idle neighbors are not a traffic jam. Stay parked until there
      // is nearby work, a blocked frontier or an approaching passenger.
      if (unit.decision?.purpose === 'wait' && !view.contacts.length && !view.frontiers.size &&
          !this.#units.some(other => view.occupied.has(other.robot.at) && other.robot.active &&
            (other.robot.cargo !== null || other.robot.assignment !== null ||
              other.decision?.purpose === 'collect' || other.decision?.purpose === 'explore'))) continue;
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
      const plan = this.#traffic.plans.get(robot.id);
      const next = plan?.path[1] ?? decision?.route.path[1];
      if (plan) {
        if (plan.cycle) metrics.cycles++;
        if (plan.mode === 'yield') metrics.yields++;
        if (plan.mode === 'detour') metrics.reroutes++;
        if (plan.mode === 'wait' || plan.mode === 'hold' || plan.mode === 'blocked') metrics.waits++;
        if (next === robot.at) continue;
      }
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
    this.#traffic.advance();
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
    this.#traffic.reset();
    this.#observeAndPlan(false);
  }

  #dispatch(id: number, cell: number | null): void {
    const unit = this.#units[id];
    const incident = this.#incident;
    if (incident.base === null) throw new RangeError('Dispatch requires rescue mode');
    if (!unit?.robot.active || unit.robot.cargo !== null) throw new RangeError('Select an available responder');
    if (cell === null || unit.robot.assignment === cell) {
      if (unit.robot.assignment === null) throw new RangeError('This responder has no assignment');
      incident.record('dispatch', 'Pickup released', unit.robot.assignment, id);
      unit.robot.assignment = null;
      return;
    }
    if (!incident.pending.includes(cell)) throw new RangeError('Select an amber survivor awaiting pickup');
    for (const { robot } of this.#units) {
      if (robot.assignment === cell) robot.assignment = null;
    }
    unit.robot.assignment = cell;
    unit.reports.set(cell, { tick: this.#metrics.tick, present: true });
    markLane(this.#world, unit.memory, unit.robot.at, cell);
    incident.record('dispatch', 'Priority pickup assigned', cell, id);
  }

  #roads(cells: number[], value: number): void {
    const { terrain } = this.#world;
    const incident = this.#incident;
    if (!cells.length || cells.some(c => !inside(this.#world, c))) throw new RangeError('Paint inside the map');
    const changed = [...new Set(cells)].filter(c => terrain[c] !== value);
    if (!changed.length) throw new RangeError('That cell has not changed');
    const ground = new Set(incident.ground);
    const geo = this.#world.geography;
    if (geo && changed.some(c => geo.surface[c] >= 2)) {
      throw new RangeError('Stay within the imported boundary and street network');
    }
    if (changed.some(c => this.#occupied.has(c) || incident.base === c || ground.has(c))) {
      throw new RangeError('Keep occupied streets and the clinic open');
    }
    const previous = terrain[changed[0]];
    for (const c of changed) terrain[c] = value;
    const sources = incident.base === null ? this.#missionStarts : [incident.base];
    const area = reachable(this.#world, sources.filter(c => terrain[c] === OPEN));
    if (!area.size || [...this.#occupied, ...ground].some(c => !area.has(c))) {
      for (const c of changed) terrain[c] = previous;
      throw new RangeError('Leave a route to every team and survivor');
    }
    for (const c of changed) {
      this.#surveyed[c] = 0;
      this.#signal[c] = 0;
    }
    this.#metrics.accessible = area.size;
    this.#eligible = area;
    this.#metrics.covered = 0;
    for (const i of area) this.#metrics.covered += this.#surveyed[i];
    for (const { memory, robot } of this.#units) {
      learnTerrain(this.#world, memory, changed.filter(c => memory.known[c]));
      if (robot.active && incident.base !== null) markLane(this.#world, memory, robot.at, incident.base);
    }
    const suffix = changed.length > 1 ? ' · ' + changed.length + ' cells' : '';
    incident.record('edit', (value === WALL ? 'Road blocked' : 'Road reopened') + suffix, changed[0]);
  }

  #markers(tool: 'person' | 'agent', cells: number[]): void {
    const world = this.#world;
    const incident = this.#incident;
    const additions = [...new Set(cells)];
    if (!additions.length || additions.some(cell => !inside(world, cell))) {
      throw new RangeError('Paint inside the map');
    }
    if (additions.some(cell => world.terrain[cell] !== OPEN || !this.#eligible.has(cell))) {
      throw new RangeError('Choose connected open streets');
    }
    if (tool === 'agent') {
      if (this.#units.length + additions.length > 200) throw new RangeError('Maximum 200 responders');
      const occupied = new Set(this.#occupied);
      for (const cell of additions) {
        if (occupied.has(cell)) throw new RangeError('Choose vacant streets for responders');
        occupied.add(cell);
      }
      for (const cell of additions) {
        const id = this.#units.length;
        this.#deploy(cell);
        incident.record('edit', 'Reinforcement deployed', cell, id);
      }
    } else {
      if (this.#metrics.total + additions.length > 128) throw new RangeError('Maximum 128 survivors');
      const ground = new Set(incident.ground);
      for (const cell of additions) {
        if (ground.has(cell) || cell === incident.base) throw new RangeError('Choose vacant streets for survivors');
        ground.add(cell);
      }
      for (const cell of additions) incident.report(cell, this.#units);
    }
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
      const previous = this.#rules;
      const sameWeights = (['gain', 'travel', 'trail', 'crowd'] as const)
        .every(key => previous.weights[key] === rules.weights[key]);
      const unchanged = (['planner', 'radius', 'decay', 'limit', 'objective', 'radio', 'handling'] as const)
        .every(key => previous[key] === rules[key]) && sameWeights;
      if (unchanged) return;
      const wasSearching = this.phase === 'searching';
      this.#rules = rules;
      incident.record('edit', 'Live settings updated', -1);
      const limitOnly = previous.planner === rules.planner && previous.radius === rules.radius &&
        previous.decay === rules.decay && previous.objective === rules.objective &&
        previous.radio === rules.radio && previous.handling === rules.handling && sameWeights;
      if (limitOnly) {
        if (!wasSearching || this.phase !== 'searching') this.#plan();
        return;
      }
      this.#traffic.reset();
      this.#observeAndPlan(false);
    } else if (edit.kind === 'dispatch') {
      this.#dispatch(edit.id, edit.cell);
    } else if (edit.kind === 'paint') {
      if (edit.tool === 'wall' || edit.tool === 'clear') {
        this.#roads(edit.cells, edit.tool === 'wall' ? WALL : OPEN);
      } else this.#markers(edit.tool, edit.cells);
    } else if (edit.kind === 'disable') {
      const unit = this.#units[edit.id];
      if (!unit?.robot.active) throw new RangeError('Choose an active responder');
      this.#remove(unit);
    } else {
      const { cell, kind } = edit;
      if (!inside(world, cell)) throw new RangeError('Select a location within the map');
      if (kind === 'wall' || kind === 'clear') {
        this.#roads([cell], kind === 'wall' ? WALL : OPEN);
      } else {
        if (world.terrain[cell] !== OPEN) throw new RangeError('Choose an open cell');
        if ((kind === 'person' || kind === 'agent') && !this.#eligible.has(cell)) {
          throw new RangeError('Choose a connected street');
        }
        if (kind === 'base' && !this.#eligible.has(cell)) throw new RangeError('Choose a connected street');
        if (kind === 'person' || kind === 'agent') {
          this.#markers(kind, [cell]);
        } else {
          if (incident.base === null) throw new RangeError('Clinic placement requires rescue mode');
          incident.base = cell;
          incident.record('edit', 'Clinic relocated', cell);
        }
      }
      if (incident.base !== null && kind === 'base') {
        for (const { robot, memory } of this.#units) {
          if (robot.active) markLane(world, memory, robot.at, incident.base);
        }
      }
    }
    this.#traffic.reset();
    this.#observeAndPlan(false);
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
      name, seed, width, height, terrain, geography: this.#world.geography, phase: this.phase, metrics: this.metrics,
      surveyed: this.#surveyed, signal: this.#signal, located: this.#incident.pending,
      base: this.#incident.base, events: this.#incident.events, links: this.#incident.links, rules: this.#rules,
      robots: this.#units.map(unit => unit.robot), traffic: [...this.#traffic.plans.values()],
      focus: {
        id, known: memory.known, visible, contacts: [...view.contacts], frontiers: [...memory.frontiers], decision,
        comparison: problem ? { astar: search(problem, 'astar'), bfs: search(problem, 'bfs') } : null,
      },
    });
  }
}
