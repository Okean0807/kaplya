/**
 * Cells a writer touched. The live diffusion does not consult this:
 * a Neumann stencil couples every cell, and skipping clean cells
 * would change the field.
 */
export class DirtySet {
  private cells = new Set<number>();

  mark(index: number) {
    this.cells.add(index);
  }

  clear() {
    this.cells.clear();
  }

  get size() {
    return this.cells.size;
  }

  has(index: number) {
    return this.cells.has(index);
  }
}

/** Chemical grid structure is fixed. Rebuild spacing only when the drop actually changes size. */
export function geometryNeedsRebuild(previous: number, next: number, threshold = 1e-4): boolean {
  return Math.abs(previous - next) > threshold;
}
