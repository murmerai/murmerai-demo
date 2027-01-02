import { neighbors } from '../../search/src/index.ts';
import { OPEN, WALL, randomFrom, shuffle, type Blueprint, type Scenario } from '../../core/src/index.ts';

export function connectedCells(map: Blueprint): number[] {
  const { width, height, cells } = map;
  if (![width, height].every(n => Number.isInteger(n) && n >= 4 && n <= 160) ||
    cells.length !== width * height || cells.some(c => c !== OPEN && c !== WALL)) {
    throw new RangeError('Use a 4–160 cell grid per side with valid streets and walls');
  }
  const seen = new Set<number>();
  let largest: number[] = [];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] !== OPEN || seen.has(i)) continue;
    const group = [i];
    seen.add(i);
    for (const cell of group) {
      for (const other of neighbors(map, cell)) {
        if (!seen.has(other) && cells[other] === OPEN) {
          group.push(other);
          seen.add(other);
        }
      }
    }
    if (group.length > largest.length) largest = group;
  }
  return largest;
}

export function deploy(map: Blueprint, seed: number, count: number, total: number): Scenario {
  if (!Number.isInteger(count) || count < 1 || count > 200 ||
      !Number.isInteger(total) || total < 1 || total > 128) throw new RangeError('Invalid team or survivor count');
  const { width, height, name, cells, base } = map;
  const streets = shuffle(connectedCells(map), randomFrom(seed));
  const fixed = [...(map.targets ?? []), ...(map.starts ?? []), ...(base === undefined ? [] : [base])];
  if (fixed.some(c => !streets.includes(c)) || new Set(fixed).size !== fixed.length) {
    throw new RangeError('Place distinct markers in the largest connected street network');
  }
  const available = streets.filter(i => i !== base && !map.starts?.includes(i));
  const targets = map.targets?.length ? map.targets : available.slice(0, total);
  const starts = map.starts?.length ? map.starts : available.filter(i => !targets.includes(i)).slice(0, count);
  if (starts.length !== count || targets.length !== total) throw new RangeError('Too few connected streets. Reduce the counts or change the mask');
  return { name, seed, width, height, geography: map.geography, terrain: Uint8Array.from(cells), targets, starts, base };
}

export type Landscape = 'forest' | 'warehouse' | 'delta' | 'plaza';

export function landscape(kind: Landscape, seed: number): Blueprint {
  const [width, height, name] = ({
    forest: [56, 38, 'Pine Reserve'], warehouse: [62, 34, 'Freight Terminal'],
    delta: [84, 48, 'River Crossing'], plaza: [44, 28, 'Training Ground'],
  } as const)[kind];
  const random = randomFrom(seed);
  const phase = random() * 5;
  const cells = Array.from({ length: width * height }, (_, i) => {
    const x = i % width;
    const y = Math.floor(i / width);
    if (!x || !y || x === width - 1 || y === height - 1) return OPEN;
    switch (kind) {
      case 'forest':
        return random() + 0.13 * Math.sin(x * 0.5 + y * 0.34) < 0.24 ? WALL : OPEN;
      case 'warehouse':
        return x % 6 >= 2 && x % 6 < 5 && y % 11 > 2 ? WALL : OPEN;
      case 'delta': {
        const river = Math.abs(x - width / 2 - Math.sin(y * 0.16 + phase) * 9);
        if (river < 7) return y % 15 < 3 ? OPEN : WALL;
        return x % 9 < 4 && y % 8 < 4 ? WALL : OPEN;
      }
      case 'plaza': return OPEN;
    }
  });
  return { name, width, height, cells };
}
