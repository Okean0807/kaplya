/**
 * The threats of «Капля крови»: what each one is, in the words of both modes, and the limit that keeps a drop from being
 * buried under its own sowing. Reads the world only; a threat is sown by the public `World.treat`.
 */
import { countForm } from "../sim/blood/blood.ts";
import { DISEASE_IDS, type DiseaseId } from "../sim/blood/clinic.ts";
import { TEAR } from "../sim/blood/vessel.ts";
import { countBlasts } from "../sim/blood/leukemia.ts";
import type { World } from "../sim/world.ts";
import { CX, CY } from "../sim/world/shared.ts";

type Pair = readonly [plain: string, science: string];

export const THREAT_TEXT: Record<DiseaseId, Pair> = {
  sepsis: [
    "Бактерии делятся на сахаре крови и выделяют яд. Одна из пяти не боится антибиотика.",
    "Бактериемия: деление на глюкозе, токсин и кислота; один из пяти посеянных резистентен к антибиотику.",
  ],
  malaria: ["Паразит прячется в красных клетках и волнами рвёт их.", "Плазмодий: развитие внутри эритроцита, общий разрыв и новые заражения."],
  spyVirus: [
    "Вирус нападает на помощников защиты. Часто затухает сам, но помощников становится меньше.",
    "helperVirus: тропизм к Т-хелперам и скрытое заражение; в этой капле часто выгорает без лечения.",
  ],
  stormVirus: [
    "Вирус прячется в больших пожирателях и поднимает бурю тревоги. Затухает сам, но дорогой ценой.",
    "macrophageVirus: тропизм к макрофагам и всплеск цитокинов; в этой капле выгорает без лечения.",
  ],
  blasts: ["Незрелые клетки делятся без остановки и кислят кровь.", "Бласты: деление, гликолиз и закисление; при делении изредка теряют поверхностный маркер."],
  candida: ["Грибок растит почки и длинные нити. Долго незаметен, потом опасен.", "Candida: почкование и гифы на растворённой органике; фагоциты почти не берут."],
  clot: ["Липкие клетки-заплатки строят сеть и ловят красные клетки.", "Активированные тромбоциты и сеть фибрина; эритроцит в сети получает меньше плазмы."],
  autoimmune: ["Защита на время принимает красные клетки за врагов, потом это проходит.", "Аутоиммунная атака фагоцитов и киллеров на эритроциты, ограниченная по времени."],
};

/** Said next to the sowing buttons of «Наука»: the first touch turns the drop to the rules of the sandbox (A058). */
export const SANDBOX_NOTE = "Первый посев переводит каплю на правила песочницы: болезни идут быстрее, буря мягче.";

/** Ceilings of the sowing. Those of germs, blasts and yeast are the ceilings of the model itself. */
export const THREAT_LIMIT = { living: 220, bacterium: 80, blast: 60, candida: 32, virus: 200, rage: 39 } as const;

const CROWDED = "В капле уже очень тесно: сначала уберите часть угроз";

/** Why one more portion of this threat is refused, or null when it may be sown. */
export function threatRefusal(w: World, id: DiseaseId): string | null {
  const b = w.blood;
  if (!b) return null;
  const crowded = w.living() >= THREAT_LIMIT.living;
  switch (id) {
    case "sepsis":
      return countForm(w, "bacterium") >= THREAT_LIMIT.bacterium ? "Бактерий уже столько, сколько вмещает капля" : crowded ? CROWDED : null;
    case "blasts":
      return countBlasts(w) >= THREAT_LIMIT.blast ? "Раковых клеток уже столько, сколько вмещает капля" : crowded ? CROWDED : null;
    case "candida":
      return countForm(w, "candida") >= THREAT_LIMIT.candida ? "Грибка уже столько, сколько вмещает капля" : crowded ? CROWDED : null;
    case "clot":
      return crowded ? "Тромб добавляет клетки-заплатки, а капля уже переполнена" : null;
    case "malaria":
      return w.orgs.some((o) => !o.dead && o.form === "erythrocyte" && !b.disease.parasites.has(o.id)) ? null : "Заражать некого: свободных красных клеток нет";
    case "spyVirus":
    case "stormVirus":
      return b.adaptive.particles.length >= THREAT_LIMIT.virus ? "Вирусных частиц уже очень много" : null;
    default:
      return (b.clinic?.rage ?? 0) >= THREAT_LIMIT.rage ? "Сбой защиты уже в самом разгаре" : null;
  }
}

/** Why a touch made no tear (A068); null when it can be made. */
export function woundRefusal(w: World, x: number, y: number): string | null {
  const b = w.blood;
  if (!b || !w.contains(x, y, 0)) return null;
  if (Math.hypot(x - CX, y - CY) < w.membraneRadius(Math.atan2(y - CY, x - CX)) * TEAR.from) return "Надрыв ставят у самой кромки капли";
  return "Здесь надрыв уже есть или их уже слишком много";
}

/** Sowing from a button of «Наука»: each threat has its own place around the middle of the drop. */
export function sowThreat(w: World, id: DiseaseId): boolean {
  if (threatRefusal(w, id)) return false;
  const a = (DISEASE_IDS.indexOf(id) / DISEASE_IDS.length) * Math.PI * 2;
  return w.treat(id, CX + Math.cos(a) * 110, CY + Math.sin(a) * 110);
}
