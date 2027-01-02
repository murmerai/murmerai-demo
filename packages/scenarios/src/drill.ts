
import { OPEN, WALL, type Blueprint } from '../../core/src/index.ts';

/** A repeatable five-unit exercise with a divided road, a western
 * underpass and a confirmed pickup next to the selected fifth unit. */
export function streetDrill(): Blueprint {
  const width = 44, height = 28;
  const cells = Array<number>(width * height).fill(OPEN);
  const at = (x: number, y: number) => y * width + x;
  const walls = [
    [14, 0, 1, 3], [14, 5, 1, 16], [15, 5, 7, 1], [24, 5, 7, 1], [20, 10, 1, 14],
    [8, 9, 7, 1], [8, 10, 2, 2], [4, 17, 6, 1], [10, 15, 1, 3], [3, 20, 4, 1],
    [3, 3, 5, 3], [2, 11, 3, 2], [10, 23, 3, 2], [26, 9, 4, 4], [26, 17, 4, 3],
    [25, 23, 9, 2], [35, 4, 5, 3], [34, 11, 2, 8], [36, 15, 5, 1], [38, 21, 3, 3],
  ];
  for (const [left, top, w, h] of walls) {
    for (let y = top; y < top + h; y++) for (let x = left; x < left + w; x++) cells[at(x, y)] = WALL;
  }
  return {
    name: 'Street Rescue', width, height, cells, base: at(22, 14),
    starts: [at(12, 21), at(31, 7), at(38, 18), at(29, 21), at(4, 24)],
    targets: [at(7, 24), at(5, 14), at(10, 21), at(11, 3),
      at(31, 10), at(38, 9), at(40, 18), at(28, 22)],
  };
}

/** Three adjacent starts, a single passing bay and a one-cell clinic approach. */
export function passingLane(): Blueprint {
  const width = 15, height = 7;
  const cells = Array<number>(width * height).fill(WALL);
  const row = 3 * width;
  cells.fill(OPEN, row, row + width);
  cells[row - width + 7] = OPEN;
  return { name: 'Passing Lane', width, height, cells, starts: [row + 1, row + 2, row + 3],
    targets: [row], base: row + 14 };
}
