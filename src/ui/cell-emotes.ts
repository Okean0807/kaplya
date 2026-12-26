import type { Organism } from "../sim/world/shared.ts";
import type { World } from "../sim/world.ts";
import type { EmoteKind } from "./drop-fx.ts";
import { energyShare, STARVING } from "./cell-condition.ts";

/** What was seen at the last look. */
export type EmoteWatch = { time: number; lastId: number; ill: Set<number>; asleep: Set<number>; blood: boolean };

/** New signs of one look at most: a bright event, not a screen full of badges. */
export const EMOTES_PER_LOOK = 2;

function ill(w: World, o: Organism): boolean {
  const b = w.blood;
  return o.infection !== null ? !o.lysogenic : b !== null && (b.disease.parasites.has(o.id) || b.adaptive.infected.has(o.id));
}

/** The lasting trouble of one cell, or null. */
export function troubleOf(w: World, o: Organism): EmoteKind | null {
  if (ill(w, o)) return "infected";
  if (o.dormant) return "sleep";
  if (o.toxinStress > 0.3) return "sick";
  return energyShare(o.energy) < STARVING && !w.blood ? "hungry" : null;
}

/** Pure look at the drop: bright events since the last one. A jump back in time or another drop only sets the marks. */
export function detectEmotes(prev: EmoteWatch | null, w: World): { watch: EmoteWatch; found: { cell: number; kind: EmoteKind }[] } {
  const watch: EmoteWatch = { time: w.time, lastId: 0, ill: new Set(), asleep: new Set(), blood: w.blood !== null };
  const found: { cell: number; kind: EmoteKind }[] = [];
  const known = prev !== null && w.time >= prev.time && prev.blood === watch.blood;
  for (const o of w.orgs) {
    if (o.dead) continue;
    if (o.id > watch.lastId) watch.lastId = o.id;
    if (ill(w, o)) {
      watch.ill.add(o.id);
      if (known && !prev.ill.has(o.id)) found.push({ cell: o.id, kind: "infected" });
    } else if (o.dormant) {
      watch.asleep.add(o.id);
      if (known && !prev.asleep.has(o.id)) found.push({ cell: o.id, kind: "sleep" });
    } else if (known && o.id > prev.lastId && o.parentId >= 0) found.push({ cell: o.id, kind: "divide" });
  }
  // rare news first
  found.sort((a, b) => Number(a.kind === "divide") - Number(b.kind === "divide"));
  return { watch, found: found.slice(0, EMOTES_PER_LOOK) };
}

/** Page milliseconds between two news, and between two reminders of a lasting trouble. */
const NEWS_GAP_MS = 550;
const TROUBLE_GAP_MS = 2600;

/** Decides on the poll of the interface which signs appear. Keeps marks of its own and never writes to the drop. */
export class EmoteDirector {
  private watch: EmoteWatch | null = null;
  private newsAt = Number.NEGATIVE_INFINITY;
  private troubleAt = Number.NEGATIVE_INFINITY;
  private turn = 0;

  look(w: World, now: number): { cell: number; kind: EmoteKind }[] {
    const { watch, found } = detectEmotes(this.watch, w);
    this.watch = watch;
    const out: { cell: number; kind: EmoteKind }[] = [];
    if (found.length > 0 && now - this.newsAt >= NEWS_GAP_MS) {
      this.newsAt = now;
      out.push(...found);
    }
    if (now - this.troubleAt >= TROUBLE_GAP_MS) {
      this.troubleAt = now;
      const chosen = w.selectedId === null ? undefined : w.find(w.selectedId);
      if (chosen && !chosen.dead) {
        const kind = troubleOf(w, chosen);
        if (kind) out.push({ cell: chosen.id, kind });
      } else if (w.orgs.length > 0) {
        // the next cell in trouble after the last one shown, so that each gets its turn
        for (let i = 1; i <= w.orgs.length; i++) {
          const at = (this.turn + i) % w.orgs.length;
          const o = w.orgs[at]!;
          const kind = o.dead ? null : troubleOf(w, o);
          if (!kind) continue;
          this.turn = at;
          out.push({ cell: o.id, kind });
          break;
        }
      }
    }
    return out;
  }
}
