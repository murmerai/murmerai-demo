import { neighbors, type Grid, type Problem } from '../../search/src/index.ts';
import { OPEN, UNKNOWN, type Perception, type Scenario } from './model.ts';

export function createMemory(size: number) {
  return {
    known: new Uint8Array(size),
    signal: new Float32Array(size),
    observedAt: new Uint32Array(size),
    frontiers: new Set<number>(),
  };
}

export type Memory = ReturnType<typeof createMemory>;

/** A graph-distance sensor sees a wall face, but cannot expand through it. */
export function sense(world: Scenario, at: number, radius: number): number[] {
  const cells = [at];
  const seen = new Set(cells);
  let head = 0;
  for (let step = 0; step < radius; step++) {
    const end = cells.length;
    while (head < end) {
      const current = cells[head++];
      if (world.terrain[current] !== OPEN) continue;
      for (const cell of neighbors(world, current)) {
        if (!seen.has(cell)) {
          seen.add(cell);
          cells.push(cell);
        }
      }
    }
  }
  return cells;
}

/** Only a changed cell and its neighbors can change frontier status. */
export function observe(
  world: Scenario, memory: Memory, visible: number[], signal: Float32Array, tick: number,
): void {
  learnTerrain(world, memory, visible);
  for (const cell of visible) {
    memory.signal[cell] = signal[cell];
    memory.observedAt[cell] = tick;
  }
}

export function learnTerrain(world: Scenario, memory: Memory, visible: readonly number[]): void {
  const dirty = new Set<number>();
  for (const cell of visible) {
    if (memory.known[cell] !== world.terrain[cell]) {
      memory.known[cell] = world.terrain[cell];
      dirty.add(cell);
      for (const neighbor of neighbors(world, cell)) dirty.add(neighbor);
    }
  }
  for (const cell of dirty) {
    if (isFrontier(world, memory.known, cell)) memory.frontiers.add(cell);
    else memory.frontiers.delete(cell);
  }
}

function isFrontier(grid: Grid, known: Uint8Array, cell: number): boolean {
  return known[cell] === OPEN && neighbors(grid, cell).some(next => known[next] === UNKNOWN);
}

export function navigation(view: Perception, goal: number): Problem {
  return {
    width: view.width, height: view.height, start: view.at, goal,
    walkable: cell => view.known[cell] === OPEN && !view.occupied.has(cell),
  };
}
