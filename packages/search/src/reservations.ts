import { distance, neighbors, type Grid } from './grid.ts';
import { MinHeap } from './heap.ts';

/** A cell may only be entered one tick after its previous occupant leaves.
 * This stronger edge constraint also rules out opposing swaps. */
export class Reservations {
  readonly horizon: number;
  readonly slots: Map<number, number>[];

  constructor(horizon: number) {
    if (!Number.isInteger(horizon) || horizon < 1) throw new RangeError('Invalid planning horizon');
    this.horizon = horizon;
    this.slots = Array.from({ length: horizon + 1 }, () => new Map());
  }

  hold(id: number, cell: number): void {
    for (const slot of this.slots) slot.set(cell, id);
  }

  blocker(id: number, cell: number, t: number): number | undefined {
    for (let i = Math.max(0, t - 1); i <= Math.min(this.horizon, t + 1); i++) {
      const owner = this.slots[i].get(cell);
      if (owner !== undefined && owner !== id) return owner;
    }
    return undefined;
  }

  /** Unplanned units start parked. Replace that hold atomically with a full schedule. */
  reserve(id: number, path: readonly number[]): void {
    if (path.length !== this.slots.length || this.slots[0].get(path[0]) !== id ||
        path.some((c, t) => this.blocker(id, c, t) !== undefined)) throw new Error('Conflicting reservation');
    this.slots.forEach((slot, t) => {
      slot.delete(path[0]);
      slot.set(path[t], id);
    });
  }
}

/** A* on (cell, time), including wait. Prefer waiting to an equally fast
 * detour. If the goal is out of reach, keep the closest safe prefix. */
export function timedRoute(grid: Grid, table: Reservations, id: number, start: number, goal: number,
  walkable: (cell: number) => boolean, preferred?: number): number[] {
  const size = grid.width * grid.height;
  const heap = new MinHeap();
  const parent = new Map([[start, -1]]);
  heap.push(start, 0, distance(grid.width, start, goal));
  let best = start;
  let remaining = Infinity;
  for (let entry = heap.pop(); entry; entry = heap.pop()) {
    const { cell: key, g: time, h } = entry;
    const at = key % size;
    if (time === table.horizon) {
      if (h < remaining) { best = key; remaining = h; }
      if (h === 0) break;
      continue;
    }
    const t = time + 1;
    const choices = [at, ...neighbors(grid, at)];
    if (!time && preferred !== undefined && choices.includes(preferred)) choices.unshift(preferred);
    for (const cell of choices) {
      const next = t * size + cell;
      if (parent.has(next) || !walkable(cell) || table.blocker(id, cell, t) !== undefined) continue;
      parent.set(next, key);
      heap.push(next, t, distance(grid.width, cell, goal));
    }
  }
  const path: number[] = [];
  for (let k = best; k !== -1; k = parent.get(k)!) path.push(k % size);
  return path.reverse();
}
