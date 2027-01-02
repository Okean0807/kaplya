import type { World } from "../sim/world.ts";
import { conditionOf, FRESH_FOR_HALO, SYMPTOM_TEXT } from "./cell-condition.ts";
import type { CellDetails } from "./inspect.ts";
import { domainName } from "./plain-language.ts";
import { cellCard, readCellFacts } from "./xray-cards.ts";
import { isCellPart, type PartId } from "./xray-parts.ts";
import { lookOf, type Thing } from "./xray-target.ts";
import { THING_LIFE, THING_NAME, thingCard, type ThingFacts } from "./xray-things.ts";

type OpenThing = { thing: Thing; gone: { text: string; cellId?: number | null } | null };

/** Line over the section in the «Чайник» mode: who it is, or what happened to it. */
export function easyXrayTitle(cell: CellDetails | null, thing: OpenThing | null, loss: { name: string; reason: string | null } | null): { title: string; note: string; gone: boolean; nextLabel: string } {
  if (thing) {
    const look = lookOf(thing.thing);
    return { title: THING_NAME[look][0], note: thing.gone?.text ?? THING_LIFE[look][0], gone: thing.gone !== null, nextLabel: thing.gone?.cellId != null ? "В клетку" : "Дальше" };
  }
  if (loss) return { title: loss.name, note: loss.reason ? `Погибла: ${loss.reason}` : "Клетка погибла", gone: true, nextLabel: "К соседке" };
  if (!cell) return { title: "Живых клеток нет", note: "Посейте кого-нибудь", gone: false, nextLabel: "Дальше" };
  const what = domainName(cell.domain, false, cell.form);
  // a plasma cell is known by its kind: the model gives every arrival a lineage of its own
  if (cell.form && cell.form !== "yeast" && cell.form !== "cleaner" && cell.form !== "halo") return { title: what, note: "Нажмите на часть клетки", gone: false, nextLabel: "Дальше" };
  return { title: cell.name, note: (cell.form === "halo" && conditionOf(cell) === "salted" ? FRESH_FOR_HALO[0] : SYMPTOM_TEXT[conditionOf(cell)]?.[0]) ?? (what === cell.name ? "Нажмите на часть клетки" : what), gone: false, nextLabel: "Дальше" };
}

/** One sentence about a part, and one about its state right now. */
export function easyPartText(world: World, part: PartId, cell: CellDetails | null, facts: ThingFacts | null): { what: string; now: string } | null {
  if (facts) return isCellPart(part) ? null : thingCard(part, facts, false);
  const cellFacts = cell && isCellPart(part) ? readCellFacts(world, cell) : null;
  return cellFacts && isCellPart(part) ? cellCard(part, cellFacts, false) : null;
}
