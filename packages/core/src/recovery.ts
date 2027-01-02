import { neighbors, type Grid } from '../../search/src/index.ts';
import type { Intent } from './model.ts';

/**
 * A stalled leader may need several parked peers to move in sequence.
 * Find a short displacement chain ending at free space. Try side streets
 * before pushing deeper into the requested lane. No partial plan escapes.
 */
export function displacement(grid: Grid, lead: Intent, occupants: ReadonlyMap<number, Intent>,
  protectedIds: ReadonlySet<number>, claimed: ReadonlySet<number>, depth: number): Map<number, number> {
  const moves = new Map<number, number>();
  const seen = new Set([lead.at]);
  const lane = new Set(lead.route);
  function clear(cell: number, left: number): boolean {
    if (seen.has(cell) || claimed.has(cell)) return false;
    const blocker = occupants.get(cell);
    if (!blocker) return true;
    if (!left || blocker.fixed || protectedIds.has(blocker.id)) return false;
    seen.add(cell);
    const options = neighbors(grid, cell).filter(blocker.open);
    options.sort((a, b) => Number(lane.has(a)) - Number(lane.has(b)));
    for (const next of options) {
      if (clear(next, left - 1)) {
        moves.set(blocker.id, next);
        return true;
      }
    }
    seen.delete(cell);
    return false;
  }
  if (lead.route.length > 1) clear(lead.route[1], depth);
  return moves;
}
