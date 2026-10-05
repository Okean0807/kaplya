/** A body the grid can place. Only id, x and y are read. */
export type SpatialEntity = {
  id: number;
  x: number;
  y: number;
};

/**
 * Uniform grid. Buckets keep insertion order, and a radius query walks cells
 * from low y to high y, then low x to high x. That is the order the pond
 * already used, so a query does not reshuffle stochastic encounters.
 */
export class UniformGrid<T extends SpatialEntity> {
  private cell: number;
  private stride: number;
  private map = new Map<number, T[]>();
  private buckets: T[][] = [];
  private bucketId = 0;

  constructor(cell: number, stride = 2048) {
    this.cell = cell;
    this.stride = stride;
  }

  clear() {
    this.map.clear();
    this.bucketId = 0;
  }

  insert(entity: T) {
    const ix = Math.floor(entity.x / this.cell);
    const iy = Math.floor(entity.y / this.cell);
    const key = ix + iy * this.stride;
    let list = this.map.get(key);
    if (!list) {
      list = this.buckets[this.bucketId];
      if (!list) {
        list = [];
        this.buckets[this.bucketId] = list;
      } else list.length = 0;
      this.bucketId++;
      this.map.set(key, list);
    }
    list.push(entity);
  }

  /** Neighbours in cell-scan order. This is the order the live pond consumes. */
  queryRadius(x: number, y: number, radius: number, into: T[]) {
    into.length = 0;
    const r2 = radius * radius;
    const x0 = Math.floor((x - radius) / this.cell);
    const x1 = Math.floor((x + radius) / this.cell);
    const y0 = Math.floor((y - radius) / this.cell);
    const y1 = Math.floor((y + radius) / this.cell);
    for (let iy = y0; iy <= y1; iy++) {
      for (let ix = x0; ix <= x1; ix++) {
        const cell = this.map.get(ix + iy * this.stride);
        if (!cell) continue;
        for (const entity of cell) {
          const dx = entity.x - x;
          const dy = entity.y - y;
          if (dx * dx + dy * dy <= r2) into.push(entity);
        }
      }
    }
  }

  /**
   * Same neighbours, sorted by id. Use this before a new stochastic rule.
   * The live pond does not: its rules were written for cell-scan order.
   */
  queryRadiusSorted(x: number, y: number, radius: number, into: T[]) {
    this.queryRadius(x, y, radius, into);
    into.sort((a, b) => a.id - b.id);
  }
}
