import { distance, type Grid } from '../../search/src/index.ts';
import type { Metrics, MissionEvent, Robot } from './model.ts';

/** Confirmations propagate one hop per tick. A newer negative sighting clears a stale report. */
export interface Responder {
  robot: Robot;
  visible: number[];
  reports: Map<number, { tick: number; present: boolean }>;
}

export class Incident {
  readonly #cases: { cell: number; state: 'hidden' | 'waiting' | 'aboard' | 'safe' }[];
  readonly #metrics: Metrics;
  readonly events: MissionEvent[] = [];
  links: [number, number][] = [];
  base: number | null;

  constructor(cells: readonly number[], metrics: Metrics, base: number | null) {
    this.#cases = cells.map(cell => ({ cell, state: 'hidden' }));
    this.#metrics = metrics;
    this.base = base;
  }

  record(kind: MissionEvent['kind'], detail: string, cell: number, agent: number | null = null, peer?: number): void {
    this.events.unshift({ tick: this.#metrics.tick, agent, cell, kind, detail, peer });
    this.events.length = Math.min(64, this.events.length);
  }

  get pending(): number[] {
    return this.#cases.filter(c => c.state === 'waiting').map(c => c.cell);
  }

  get ground(): number[] {
    return this.#cases.filter(c => c.state === 'hidden' || c.state === 'waiting').map(c => c.cell);
  }

  report(cell: number, units: Responder[]): void {
    this.#metrics.total++;
    if (this.base === null) {
      this.#cases.push({ cell, state: 'hidden' });
      this.record('edit', 'Search area updated', -1);
      return;
    }
    this.#cases.push({ cell, state: 'waiting' });
    this.#metrics.found++;
    this.broadcast(cell, units);
    this.record('dispatch', 'New distress call', cell);
  }

  broadcast(cell: number, units: Responder[]): void {
    for (const unit of units) {
      if (unit.robot.active) unit.reports.set(cell, { tick: this.#metrics.tick, present: true });
    }
  }

  detach(robot: Robot, units: Responder[]): void {
    robot.assignment = null;
    robot.service = null;
    if (robot.cargo !== null) {
      const casualty = this.#cases[robot.cargo];
      casualty.cell = robot.at;
      casualty.state = 'waiting';
      robot.cargo = null;
      this.#metrics.carried--;
      this.broadcast(robot.at, units);
      this.record('dispatch', 'Carrier lost · pickup requested', robot.at, robot.id);
    }
    this.record('loss', 'Agent offline', robot.at, robot.id);
  }

  refreshLinks(grid: Grid, units: Responder[], range: number): void {
    const active = units.filter(u => u.robot.active);
    this.links = [];
    if (!range || this.base === null) return;
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        if (distance(grid.width, active[i].robot.at, active[j].robot.at) <= range) {
          this.links.push([active[i].robot.id, active[j].robot.id]);
        }
      }
    }
  }

  process(grid: Grid, units: Responder[], range: number, handling: number, communicate = true): void {
    const m = this.#metrics;
    const active = units.filter(u => u.robot.active);
    for (const { robot, visible } of active) {
      for (const c of this.#cases) {
        if (c.state !== 'hidden' || !visible.includes(c.cell)) continue;
        c.state = 'waiting';
        m.found++;
        this.record('sight', 'Survivor located', c.cell, robot.id);
      }
      if (this.base === null) continue;
      const atClinic = distance(grid.width, robot.at, this.base) <= 1;
      if (robot.service?.kind === 'handoff' && !atClinic) robot.service = null;
      if (robot.service && m.tick < robot.service.end) continue;
      const handedOver = robot.service?.kind === 'handoff';
      robot.service = null;
      if (robot.cargo === null) {
        const id = this.#cases.findIndex(c => c.state === 'waiting' && c.cell === robot.at);
        if (id !== -1) {
          this.#cases[id].state = 'aboard';
          robot.cargo = id;
          m.carried++;
          this.record('load', 'Survivor aboard', robot.at, robot.id);
          if (handling) {
            robot.service = { kind: 'boarding', start: m.tick, end: m.tick + handling };
            continue;
          }
        }
      }
      if (robot.cargo !== null && atClinic) {
        if (handling && !handedOver) {
          robot.service = { kind: 'handoff', start: m.tick, end: m.tick + handling };
          this.record('dispatch', 'Clinic handoff started', robot.at, robot.id);
          continue;
        }
        this.#cases[robot.cargo].state = 'safe';
        robot.cargo = null;
        m.carried--;
        m.safe++;
        this.record('safe', 'Delivered to clinic', robot.at, robot.id);
      }
    }
    const waiting = new Set(this.pending);
    for (const { reports, visible, robot } of active) {
      if (robot.assignment !== null && (robot.cargo !== null || !waiting.has(robot.assignment))) {
        robot.assignment = null;
      }
      for (const cell of visible) {
        if (waiting.has(cell) || reports.has(cell)) reports.set(cell, { tick: m.tick, present: waiting.has(cell) });
      }
    }
    this.refreshLinks(grid, units, range);
    if (!communicate || !range || this.base === null) return;
    const outbox = active.map(unit => new Map(unit.reports));
    const connections = new Set(this.links.map(([a, b]) => `${a}:${b}`));
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i].robot;
        const b = active[j].robot;
        if (!connections.has(`${a.id}:${b.id}`)) continue;
        for (const [from, to] of [[i, j], [j, i]]) {
          const receiver = active[to];
          for (const [cell, report] of outbox[from]) {
            const old = receiver.reports.get(cell);
            if (old && (old.tick > report.tick || (old.tick === report.tick && !old.present))) continue;
            if (!old && !report.present) continue;
            receiver.reports.set(cell, report);
            if (old?.present === report.present) continue;
            m.messages++;
            this.record('radio', report.present ? 'Pickup relayed' : 'Pickup cleared',
              cell, active[from].robot.id, receiver.robot.id);
          }
        }
      }
    }
  }
}
