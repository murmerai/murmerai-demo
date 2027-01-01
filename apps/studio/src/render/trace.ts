import { OPEN, WALL, type Snapshot } from '../../../../packages/core/src/index.ts';

type Comparison = NonNullable<Snapshot['focus']['comparison']>;
type Planner = keyof Comparison;

/** Each planner is drawn in the same crop of one frozen private map. */
function extent(frame: Snapshot, comparison: Comparison) {
  const { width, height } = frame;
  let left = width;
  let right = 0;
  let top = height;
  let bottom = 0;
  for (const route of Object.values(comparison)) {
    for (const cell of [...route.expanded, ...route.path]) {
      left = Math.min(left, cell % width);
      right = Math.max(right, cell % width);
      top = Math.min(top, Math.floor(cell / width));
      bottom = Math.max(bottom, Math.floor(cell / width));
    }
  }
  return {
    left: Math.max(0, left - 1), top: Math.max(0, top - 1),
    right: Math.min(width - 1, right + 1), bottom: Math.min(height - 1, bottom + 1),
  };
}

export function traceLength(frame: Snapshot): number {
  const pair = frame.focus.comparison;
  return pair ? Math.max(pair.astar.expanded.length, pair.bfs.expanded.length) : 0;
}

export function traceSvg(frame: Snapshot, limit: number): string {
  const { width, focus } = frame;
  const pair = focus.comparison;
  if (!pair) return '';
  const { left, top, right, bottom } = extent(frame, pair);
  const u = Math.min(348 / (right - left + 1), 249 / (bottom - top + 1));
  const x = (cell: number) => 190 + (cell % width - (left + right) / 2) * u;
  const y = (cell: number) => 190 + (Math.floor(cell / width) - (top + bottom) / 2) * u;

  function panel(planner: Planner, comparison: Comparison, dx: number): string {
    const route = comparison[planner];
    const count = Math.min(limit, route.expanded.length);
    const expanded = new Map(route.expanded.slice(0, count).map((cell, i) => [cell, i + 1] as const));
    const solved = count === route.expanded.length;
    const start = route.path[0];
    const end = route.path[route.path.length - 1];
    const accent = planner === 'astar' ? '#71f0c1' : '#89b3ff';
    const shapes = [
      `<g transform="translate(${dx},0)"><rect width="380" height="344" rx="12" fill="#101c27"/>`,
      `<text x="20" y="35" fill="${accent}" font-weight="bold" font-size="20">${planner === 'astar' ? 'A*' : 'BFS'}</text>`,
      `<text x="360" y="35" fill="#d1dce8" font-size="15" text-anchor="end">${count} expanded · cost ${solved ? route.cost : '—'}</text>`,
    ];
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const cell = row * width + col;
        const kind = focus.known[cell];
        const base = kind === WALL ? '#38495a' : kind === OPEN ? '#1c303e' : '#0a131d';
        const fill = cell === start ? '#e6f6ff' : cell === end ? '#ffbd68' : expanded.has(cell) ? accent : base;
        const alpha = expanded.has(cell) && cell !== start ? 0.35 : 1;
        const label = cell === start ? 'S' : cell === end ? 'G' : expanded.get(cell);
        const gap = Math.min(u * 0.14, 2.3);
        const size = u - gap;
        shapes.push(`<rect x="${x(cell) - size / 2}" y="${y(cell) - size / 2}" width="${size}" height="${size}" rx="${gap}" fill="${fill}" opacity="${alpha}"/>`);
        if (label && u >= 15) {
          const color = cell === start || cell === end ? '#091721' : '#ebf5fc';
          shapes.push(`<text text-anchor="middle" x="${x(cell)}" y="${y(cell) + u * 0.135}" fill="${color}" font-size="${u * 0.39}">${label}</text>`);
        }
      }
    }
    if (solved) {
      for (const cell of route.path.slice(1, -1)) {
        shapes.push(`<circle cx="${x(cell)}" cy="${y(cell) + u * 0.31}" r="${u * 0.07}" fill="${accent}"/>`);
      }
    }
    return shapes.join('') + '</g>';
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Expansion order and cost for A* and BFS" viewBox="0 0 776 344" width="776" height="344" font-family="DM,Arial,sans-serif">
    ${panel('astar', pair, 0)}${panel('bfs', pair, 396)}
  </svg>`;
}
