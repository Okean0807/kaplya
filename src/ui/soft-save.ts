import type { World } from "../sim/world.ts";

type Write = (text: string) => void;

/**
 * The save of a crowded drop is a text of three million letters; writing it in one go stops the picture for 50 ms.
 * Here the text is written in small pieces, one a frame, while the clock holds the drop still. The result is letter for
 * letter `JSON.stringify(world.capture())`. If the person changes the drop meanwhile, the pieces do not fit together any
 * more: they are thrown away and the save is tried again.
 */
export const SAVE_PIECE_MS = 8;
/** Letters of one element are not known beforehand, so the time is looked at after this many. */
const LOOK_EVERY = 4;

function* textOf(value: Record<string, unknown>): Generator<string> {
  let first = true;
  for (const key of Object.keys(value)) {
    const item = value[key];
    const plain = Array.isArray(item) || typeof (item as { toJSON?: unknown } | null)?.toJSON !== "function";
    if (plain && Array.isArray(item) && item.length > 0) {
      yield `${first ? "" : ","}${JSON.stringify(key)}:[`;
      first = false;
      for (let i = 0; i < item.length; i++) yield (i > 0 ? "," : "") + (JSON.stringify(item[i]) ?? "null");
      yield "]";
      continue;
    }
    const text = JSON.stringify(item);
    if (text === undefined) continue;
    yield `${first ? "" : ","}${JSON.stringify(key)}:${text}`;
    first = false;
  }
}

/** Changes with every step and with everything that a hand can do to the drop. */
function stateMark(w: World): string {
  let sum = 0;
  for (const o of w.orgs) sum += o.x * 3 + o.y * 5 + o.z * 7 + o.energy * 11 + o.radius * 13 + o.structuralC * 1e6 + (o.favored ? 17 : 0) + (o.dead ? 19 : 0) + (o.phys?.damage ?? 0) * 23;
  const c = w.chemicals;
  const fields = [c.oxygen, c.doc, c.nitrate, c.signalA, c.signalB, c.signalC, c.phosphate, c.ammonium, c.carbonDioxide, c.eps, c.dissolvedSolids, ...Object.values(c.lazy?.fields ?? {})];
  let changes = 0;
  for (const f of fields) changes += f?.generation ?? 0;
  return [
    w.time, w.rng.state, w.orgs.length, w.pending.length, w.nextOrg, w.eventSeq, w.lineages.size, w.motes.length, w.plankton.length, w.detritus.length, w.nectar.length, w.spores.length, w.parcels.length, w.toxins.length,
    sum, changes, fields.length, w.light.x, w.light.y, w.lightPower, w.temp, w.chemistry, w.mutation, w.volume, w.speed, w.paused, w.weather, w.season, w.salt, w.stirPower, w.selectedId, w.highlightLineage, w.fieldView, w.substrate, w.incline, w.blood !== null,
  ].join();
}

export class SoftSave {
  private world: World | null = null;
  private pieces: Generator<string> | null = null;
  private text: string[] = [];
  private mark = "";
  private failed = 0;
  private write: Write = () => {};
  /** The finished text; it is handed over in a frame of its own. */
  private whole: string | null = null;
  private whose: World | null = null;
  private savedMark = "";

  /** Asked for, but the drop was in the middle of a step. */
  private wanted: { world: World; write: Write } | null = null;

  get busy() {
    return this.pieces !== null;
  }

  /** The drop has to be whole and stand still for the next piece. */
  get waits() {
    return this.pieces !== null || this.wanted !== null;
  }

  /** `write` gets the whole text when the last piece is done. */
  begin(world: World, write: Write) {
    if (this.pieces || this.whole !== null) return;
    if (world.midStep) {
      this.wanted = { world, write };
      return;
    }
    this.wanted = null;
    this.mark = stateMark(world);
    // a drop on a pause is saved once, not every few seconds
    if (world.paused && this.mark === this.savedMark) return;
    this.world = world;
    this.write = write;
    this.text = ["{"];
    this.pieces = textOf(world.capture() as unknown as Record<string, unknown>);
  }

  cancel() {
    this.pieces = null;
    this.world = null;
    this.wanted = null;
    this.text = [];
    this.whole = null;
  }

  /** One piece. Call once a frame. */
  piece(world: World, timer: () => number = () => performance.now()) {
    if (this.wanted && !world.midStep) this.begin(this.wanted.world, this.wanted.write);
    if (this.whole !== null) {
      const text = this.whole;
      this.whole = null;
      // a hand has changed the drop since: the text is of a drop that is gone
      if (world !== this.whose || stateMark(world) !== this.mark) return;
      this.savedMark = this.mark;
      this.write(text);
      return;
    }
    if (!this.pieces) return;
    if (world !== this.world || stateMark(world) !== this.mark) {
      this.cancel();
      // a hand that never rests must not leave the drop unsaved
      if (++this.failed >= 3) {
        this.failed = 0;
        this.write(JSON.stringify(world.capture()));
      }
      return;
    }
    const until = timer() + SAVE_PIECE_MS;
    for (let n = 1; ; n++) {
      const next = this.pieces.next();
      if (next.done) break;
      this.text.push(next.value);
      if (n % LOOK_EVERY === 0 && timer() >= until) return;
    }
    this.text.push("}");
    const whole = this.text.join("");
    this.cancel();
    this.failed = 0;
    this.whose = world;
    this.whole = whole;
  }
}

/** The save of the drop on the screen: the page asks for it, the picture that is running does it. */
export const softSave = new SoftSave();
