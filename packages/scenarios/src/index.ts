import { distance, type Grid } from '../../search/src/index.ts';
import { OPEN, WALL, randomFrom, shuffle, type Scenario } from '../../core/src/index.ts';

const city = { width: 72, height: 40 };

/** A road on every side keeps each lot connected. Each cutout opens to a street. */
function buildLot(grid: Grid, terrain: Uint8Array, left: number, top: number, rng: () => number): void {
  const w = 3 + Math.floor(rng() * 4);
  const h = 3 + Math.floor(rng() * 4);
  const x = left + 1 + Math.floor(rng() * (7 - w));
  const y = top + 1 + Math.floor(rng() * (7 - h));
  const shape = Math.floor(rng() * 6);
  const mx = Math.ceil(w / 2);
  const my = Math.ceil(h / 2);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      if (shape === 1 && dx >= mx && dy >= my) continue;
      if (shape === 2 && dx < mx - 1 && dy < my) continue;
      if (shape === 3 && w > 4 && dx === mx - 1) continue;
      if (shape === 4 && dy === 0 && dx >= 2) continue;
      terrain[(y + dy) * grid.width + x + dx] = WALL;
    }
  }
}

export function district(seed: number, count = 16): Scenario {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Invalid seed');
  if (!Number.isInteger(count) || count < 1 || count > 200) throw new RangeError('Expected 1–200 agents');
  const random = randomFrom(seed);
  const terrain = new Uint8Array(city.width * city.height).fill(OPEN);
  for (let y = 0; y < city.height; y += 8) {
    for (let x = 0; x < city.width; x += 8) buildLot(city, terrain, x, y, random);
  }

  // Place targets before choosing agents so population changes preserve the rescue task.
  const cells = shuffle([...terrain.keys()].filter(i => terrain[i] === OPEN), random);
  const targets: number[] = [];
  for (const cell of cells) {
    if (targets.every(t => distance(city.width, cell, t) >= 6)) targets.push(cell);
    if (targets.length === 16) break;
  }
  const starts = cells.filter(cell => !targets.includes(cell)).slice(0, count);
  return { ...city, name: 'Harbor District', seed, terrain, starts, targets };
}

export { streetDrill, passingLane } from './drill.ts';
export { connectedCells, deploy, landscape, type Landscape } from './worlds.ts';
