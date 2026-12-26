import type { World } from "../sim/world.ts";

/**
 * The cell between the fingers. The views only read it, to draw the cell under the finger at once; the page puts the
 * cell there through `World.placeCell` on every frame until it is let go, because the model goes on around it.
 */
export class CellHand {
  id: number | null = null;
  x = 0;
  y = 0;
  /** Height above the glass, µm; undefined keeps the height that the cell has. */
  zUm: number | undefined = undefined;

  take(world: World, id: number): boolean {
    const o = world.find(id);
    if (!o) return false;
    this.id = id;
    this.x = o.x;
    this.y = o.y;
    this.zUm = undefined;
    return true;
  }

  to(x: number, y: number, zUm?: number) {
    this.x = x;
    this.y = y;
    this.zUm = zUm;
  }

  /** Puts the cell where the finger is, or at the nearest place inside the drop. False when the cell is no more. */
  hold(world: World): boolean {
    if (this.id === null) return false;
    const o = world.placeCell(this.id, this.x, this.y, this.zUm) ? world.find(this.id) : null;
    if (!o) {
      this.id = null;
      return false;
    }
    this.x = o.x;
    this.y = o.y;
    if (this.zUm !== undefined) this.zUm = o.z;
    return true;
  }

  /** The cell stays at rest where it was left. */
  drop(world: World): number | null {
    const id = this.id;
    if (id !== null) this.hold(world);
    this.id = null;
    return id;
  }
}

/** One for the page. */
export const cellHand = new CellHand();
