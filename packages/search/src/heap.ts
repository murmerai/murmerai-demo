// Equal priorities retain insertion order so replay never depends on sort behavior.
type Entry = { cell: number; g: number; h: number; order: number };

function before(a: Entry, b: Entry): boolean {
  const delta = a.g + a.h - (b.g + b.h);
  if (delta !== 0) return delta < 0;
  return a.h === b.h ? a.order < b.order : a.h < b.h;
}

export class MinHeap {
  #data: Entry[] = [];
  #order = 0;

  push(cell: number, g: number, h: number): void {
    const entry = { cell, g, h, order: this.#order++ };
    let i = this.#data.length;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!before(entry, this.#data[parent])) break;
      this.#data[i] = this.#data[parent];
      i = parent;
    }
    this.#data[i] = entry;
  }

  pop(): Entry | undefined {
    const data = this.#data;
    const first = data[0];
    const last = data.pop();
    if (!last || data.length === 0) return first;
    let i = 0;
    while (2 * i + 1 < data.length) {
      let child = 2 * i + 1;
      if (child + 1 < data.length && before(data[child + 1], data[child])) child++;
      if (!before(data[child], last)) break;
      data[i] = data[child];
      i = child;
    }
    data[i] = last;
    return first;
  }
}
