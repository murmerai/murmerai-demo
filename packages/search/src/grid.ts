export interface Grid {
  readonly width: number;
  readonly height: number;
}

export function inside(grid: Grid, cell: number): boolean {
  return Number.isInteger(cell) && cell >= 0 && cell < grid.width * grid.height;
}

export function distance(width: number, a: number, b: number): number {
  return Math.abs(a % width - b % width) + Math.abs(Math.floor(a / width) - Math.floor(b / width));
}

/** Clockwise from north. Row boundaries must never wrap. */
export function neighbors({ width, height }: Grid, cell: number): number[] {
  const result: number[] = [];
  if (cell >= width) result.push(cell - width);
  if (cell % width < width - 1) result.push(cell + 1);
  if (cell < width * (height - 1)) result.push(cell + width);
  if (cell % width > 0) result.push(cell - 1);
  return result;
}
