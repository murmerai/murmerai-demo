import { distance, neighbors, Reservations, timedRoute, type Grid } from '../../search/src/index.ts';
import { displacement } from './recovery.ts';
import type { Intent, TrafficPlan } from './model.ts';

export const horizon = 5;

interface Agreement {
  owner: number;
  bay: number;
  until: number;
}

/** DFS over first-step dependencies. A ring is a warning, not proof of permanent deadlock. */
export function waitCycles(edges: ReadonlyMap<number, number>): Set<number> {
  const done = new Set<number>();
  const chain = new Set<number>();
  const cycles = new Set<number>();
  function visit(id: number): void {
    if (chain.has(id)) {
      let node = id;
      do {
        cycles.add(node);
        node = edges.get(node)!;
      } while (node !== id);
    } else if (!done.has(id)) {
      chain.add(id);
      const next = edges.get(id);
      if (next !== undefined) visit(next);
      chain.delete(id);
      done.add(id);
    }
  }
  for (const id of edges.keys()) visit(id);
  return cycles;
}

/** Search the blocker's private map for a side street, or move forward
 * along the lane to reveal a turnout. Never back up through the requester. */
function turnout(grid: Grid, unit: Intent, lane: readonly number[], occupied: Map<number, number>,
  claimed: Set<number>): number | undefined {
  const index = lane.indexOf(unit.at);
  const seen = new Set([unit.at]);
  const queue = [unit.at];
  let forward: number | undefined;
  for (const cell of queue) {
    if (distance(grid.width, cell, unit.at) >= horizon) continue;
    for (const next of neighbors(grid, cell)) {
      if (seen.has(next) || !unit.open(next) || occupied.has(next) || claimed.has(next)) continue;
      seen.add(next);
      const step = lane.indexOf(next);
      if (step < 0) return next;
      if (step > 0) queue.push(next);
      if (step > index) forward = next;
    }
  }
  return forward;
}

export class Traffic {
  readonly plans = new Map<number, TrafficPlan>();
  readonly #agreements = new Map<number, Agreement>();
  readonly #age = new Map<number, number>();

  reset(): void {
    this.#agreements.clear();
    this.plans.clear();
  }

  /** Age only committed waits, never snapshots or repeated edits at the same tick. */
  advance(): void {
    for (const p of this.plans.values()) {
      this.#age.set(p.id, p.mode === 'wait' || p.mode === 'blocked' ? p.age + 1 : 0);
    }
  }

  plan(grid: Grid, intents: Intent[], tick: number): void {
    const table = new Reservations(horizon);
    const occupied = new Map(intents.map(i => [i.at, i.id]));
    const agents = new Map(intents.map(i => [i.id, i]));
    const edges = new Map<number, number>();
    for (const unit of intents) {
      table.hold(unit.id, unit.at);
      const blocker = occupied.get(unit.route[1]);
      if (blocker !== undefined && blocker !== unit.id) edges.set(unit.id, blocker);
    }
    const cycles = waitCycles(edges);
    const priority = (i: Intent) => i.urgency + (this.#age.get(i.id) ?? 0) + (i.looping ? 3 : 0);
    const order = intents.slice().sort((a, b) => priority(b) - priority(a) || a.id - b.id);
    const claimed = new Set<number>();
    const owners = new Set<number>();
    const agreements = this.#agreements;
    for (const [id, deal] of agreements) {
      const agent = agents.get(id);
      const owner = agents.get(deal.owner);
      if (!agent || agent.fixed || !owner || owner.fixed || tick >= deal.until || !agent.open(deal.bay) ||
          (occupied.has(deal.bay) && occupied.get(deal.bay) !== id)) {
        agreements.delete(id);
      } else {
        claimed.add(deal.bay);
        owners.add(deal.owner);
      }
    }
    // Escalate only persistent waits. Chain members plan tail first so
    // followers can reserve the released cell after the clearance tick.
    const rank = new Map<number, number>();
    const held = new Set([...owners, ...agreements.keys()]);
    const occupants = new Map(intents.map(i => [i.at, i]));
    for (const lead of order) {
      if (held.has(lead.id) || lead.fixed || (this.#age.get(lead.id) ?? 0) < 3 || !edges.has(lead.id)) continue;
      const chain = displacement(grid, lead, occupants, held, claimed, horizon - 1);
      if (!chain.size) continue;
      owners.add(lead.id);
      held.add(lead.id);
      for (const [id, bay] of chain) {
        agreements.set(id, { owner: lead.id, bay, until: tick + horizon });
        claimed.add(bay);
        held.add(id);
        rank.set(id, rank.size);
      }
    }
    const priorityLane = new Set<number>();
    // Backtrack to the other side of a face-off if the first side has no exit.
    for (const lead of order) {
      if (priorityLane.has(lead.id) || lead.fixed || agreements.has(lead.id) || lead.route.length < 2) continue;
      const lane = lead.route;
      for (let k = 1; k < lane.length && k <= horizon; k++) {
        const id = occupied.get(lane[k]);
        if (id === undefined || id === lead.id || agreements.has(id) || owners.has(id)) continue;
        if (priorityLane.has(id)) continue;
        const other = agents.get(id)!;
        if (lead.urgency >= 5 && !cycles.has(lead.id)) priorityLane.add(id);
        if (other.fixed) break;
        const following = other.route.length > 1 && other.route[1] === lane[k + 1];
        if (following && lead.urgency <= other.urgency) continue;
        if (other.route.length > 1 && !other.looping && !cycles.has(id) &&
            (priority(other) > priority(lead) || !lane.includes(other.route[1]))) continue;
        const bay = turnout(grid, other, lane, occupied, claimed);
        if (bay === undefined || (following && lane.includes(bay))) continue;
        if (lane.includes(bay) && other.route.length > 1 && !lane.includes(other.route[1])) continue;
        agreements.set(id, { owner: lead.id, bay, until: tick + (lane.includes(bay) ? 1 : horizon) });
        claimed.add(bay);
        owners.add(lead.id);
      }
    }

    // Plan clearing maneuvers before their beneficiaries. Each lower-ranked
    // robot still has a guaranteed legal fallback: hold its original cell.
    const sequence = (id: number) => rank.get(id) ?? (agreements.has(id) ? rank.size : rank.size + 1);
    order.sort((a, b) => sequence(a.id) - sequence(b.id));
    this.plans.clear();
    for (const unit of order) {
      const { id, at, route, open } = unit;
      const deal = agreements.get(id);
      let path = Array.from({ length: horizon + 1 }, (_, t) => route[Math.min(t, route.length - 1)] ?? at);
      let peer = deal?.owner;
      let conflict: number | undefined;
      for (let t = 1; t <= horizon; t++) {
        const blocking = table.blocker(id, path[t], t);
        if (blocking === undefined) continue;
        peer ??= blocking;
        conflict = path[t];
        break;
      }
      if (deal || conflict !== undefined) {
        path = timedRoute(grid, table, id, at, deal?.bay ?? path[horizon], open, deal ? undefined : route[1]);
      }
      table.reserve(id, path);
      const stopped = path[1] === at;
      const mode = deal ? at === deal.bay ? 'hold' : stopped ? 'wait' : 'yield'
        : stopped && route.length > 1 ? path.every(c => c === at) ? 'blocked' : 'wait'
        : conflict !== undefined ? 'detour' : 'clear';
      this.plans.set(id, { id, path, mode, age: this.#age.get(id) ?? 0, priority: priority(unit),
        cycle: cycles.has(id), looping: unit.looping, peer, conflict });
    }
  }
}
