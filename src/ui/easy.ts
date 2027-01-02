/**
 * The «Чайник» mode: what the playful screen says and remembers. Pure functions, no DOM; the world is only read here.
 */
import { OXIDATIVE_LETHAL_DAMAGE } from "../sim/chemistry/phase17.ts";
import type { SimSpeed } from "../sim/world/shared.ts";
import type { BloodLook } from "./blood-look.ts";
import { conditionOf, energyShare, STARVING } from "./cell-condition.ts";
import { type Sky, sleepReason } from "./drop-env.ts";
import type { CellDetails } from "./inspect.ts";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

/** «Чайник» shows the drop and big bubbles; «Наука» shows every panel. */
export type UiMode = "easy" | "science";
export type WorldKind = "water" | "blood" | "lake";

export const MODE_KEY = "kaplya-mode";
export const WORLD_KEY = "kaplya-world";

function read(storage: Pick<Storage, "getItem"> | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(storage: Pick<Storage, "setItem"> | null, key: string, value: string) {
  try {
    storage?.setItem(key, value);
  } catch {
    /* private mode: the choice lasts until the page is closed */
  }
}

export const loadMode = (storage: Pick<StorageLike, "getItem"> | null): UiMode => (read(storage, MODE_KEY) === "science" ? "science" : "easy");
export const saveMode = (storage: Pick<StorageLike, "setItem"> | null, mode: UiMode) => write(storage, MODE_KEY, mode);

/** The start screen is shown until a world was chosen once. */
export function worldChosen(storage: Pick<StorageLike, "getItem"> | null): boolean {
  const kind = read(storage, WORLD_KEY);
  return kind === "water" || kind === "blood" || kind === "lake";
}
export const saveWorld = (storage: Pick<StorageLike, "setItem"> | null, kind: WorldKind) => write(storage, WORLD_KEY, kind);

/**
 * First words over the drop in «Наука». Both texts are about life in water, so the drop of blood never shows them;
 * «Чайник» has no such panel at all.
 */
export function introOf(world: WorldKind, mode: UiMode, wants: { hint: boolean; news: boolean }): "hint" | "news" | null {
  if (world === "blood" || mode === "easy") return null;
  return wants.hint ? "hint" : wants.news ? "news" : null;
}

export const EASY_SPEEDS: readonly SimSpeed[] = [1, 5, 20];

export type Face = "happy" | "calm" | "sad" | "sick" | "sleepy";
/** A bubble that is filled to `share`; the number itself is never shown. */
export type Level = { share: number; word: string; low: boolean };
export type EasyCell = { health: Level; power: Level; mood: { face: Face; text: string } };

const level = (share: number, words: readonly [string, string, string], low: number): Level => {
  const s = Math.min(1, Math.max(0, share));
  return { share: s, word: s < low ? words[0] : s < 0.6 ? words[1] : words[2], low: s < low };
};

/** A salt lover is hurt by the lack of salt, every other cell by too much of it. */
const saltText = (d: CellDetails) => (d.form === "halo" ? "Ей пресно, нужна соль" : "Щиплет от соли");

function waterMood(d: CellDetails, sky?: Sky): { face: Face; text: string } {
  switch (conditionOf(d)) {
    case "infected":
      return { face: "sick", text: "Внутри вирус" };
    case "resting":
      return { face: "sleepy", text: sleepReason(d, sky) };
    case "damaged":
      return { face: "sick", text: "Сильно ранена" };
    case "poisoned":
      return { face: "sick", text: "Тошнит от яда" };
    case "hypoxic":
      return { face: "sad", text: "Тяжело дышать" };
    case "salted":
      return { face: "sad", text: saltText(d) };
    case "exhausted":
      return { face: "sad", text: "Сил совсем нет" };
    case "starving":
      return { face: "sad", text: "Очень хочет есть" };
    case "stressed": {
      const s = d.stresses;
      const worst = Math.max(s.heat, s.ph, s.osmotic, s.hypoxia, s.toxin, s.nutrient);
      if (worst > 0 && worst === s.ph) return { face: "sad", text: d.medium.pH < 7 ? "Щиплет от кислоты" : "Щиплет от щёлочи" };
      if (worst > 0 && worst === s.heat) return { face: "sad", text: d.medium.temperatureC < 20 ? "Мёрзнет" : "Ей жарко" };
      if (worst > 0 && worst === s.nutrient) return { face: "sad", text: "Не хватает еды" };
      if (worst > 0 && worst === s.hypoxia) return { face: "sad", text: "Тяжело дышать" };
      if (worst > 0 && worst === s.osmotic) return { face: "sad", text: saltText(d) };
      if (worst > 0 && worst === s.toxin) return { face: "sad", text: "Подташнивает от яда" };
      return { face: "sad", text: "Беспокоится" };
    }
    case "ready":
      return { face: "happy", text: "Сытая, скоро поделится" };
    case "fine":
      return energyShare(d.energy) > 0.5 ? { face: "happy", text: "Сытая и довольна" } : { face: "calm", text: "Всё спокойно" };
  }
}

function bloodMood(b: BloodLook): { face: Face; text: string } {
  if (b.stage === 2) return { face: "sick", text: "Паразит вот-вот вырвется" };
  if (b.stage !== null) return { face: "sick", text: "Внутри растёт паразит" };
  if (b.infected) return { face: "sick", text: "Внутри вирус" };
  if (b.tagged) return { face: "sad", text: "Облеплена метками, её скоро съедят" };
  if (b.tied && b.form === "erythrocyte") return { face: "sad", text: "Застряла в сгустке" };
  if (b.raging) return { face: "sick", text: "Сбилась и бьёт своих" };
  if (b.trained) return { face: "happy", text: "Боец: ищет раковые клетки" };
  if (b.stuck) return { face: "sad", text: "Слиплась в комок, кислород не разносит" };
  if (b.caught) return { face: "sad", text: "Застряла в комке серпов" };
  if (b.sickle) return { face: "sad", text: "Изогнулась серпом" };
  if (b.form === "plasmocyte") return { face: "sick", text: "Гонит лишний белок" };
  if (b.form === "platelet") return b.tied ? { face: "calm", text: "Держит липкую сеть" } : { face: "calm", text: "Плывёт и ищет сгусток" };
  if (b.form === "mast") return b.resting ? { face: "sad", text: "Только что выбросила гистамин" } : { face: "sleepy", text: "Спит, вся в зёрнах" };
  if (b.form === "candida") return { face: "calm", text: "Пускает почки и нити" };
  if (b.tough) return { face: "happy", text: "Не боится антибиотика" };
  if (b.form === "blast") return b.damage > 0.3 ? { face: "sick", text: "Ранена лекарством" } : { face: "calm", text: "Растёт без остановки" };
  if (b.swelling > 0.5) return { face: "sad", text: "Раздулась от воды" };
  if (b.damage > 0.3) return { face: "sick", text: "Лекарство задело и её" };
  if (b.energy <= 25) return { face: "sad", text: "Устала, мало сил" };
  if (b.load > 0) return { face: "happy", text: "Съела врага и довольна" };
  if (b.state === "activated") return { face: "calm", text: "Проснулась и ищет врага" };
  if (b.state === "memory") return { face: "happy", text: "Помнит врага в лицо" };
  if (b.state === "resting") return { face: "sleepy", text: "Отдыхает на посту" };
  if (b.form === "erythrocyte") return { face: "happy", text: "Развозит кислород" };
  if (b.form === "bacterium") return { face: "calm", text: "Ищет еду и делится" };
  return { face: "calm", text: "Сторожит каплю" };
}

/** Health, 0..1: the damage of the model, held down by a virus, by swelling and by what grows inside. */
export function healthOf(damage: number, ill: boolean, blood: BloodLook | null): number {
  let health = 1 - damage / OXIDATIVE_LETHAL_DAMAGE;
  if (ill) health = Math.min(health, 0.45);
  if (blood) {
    health = Math.min(health, 1 - blood.damage, 1 - Math.max(0, blood.swelling) * 0.9);
    if (blood.stage !== null) health = Math.min(health, 0.6 - blood.stage * 0.2);
    if (blood.infected) health = Math.min(health, 0.45);
  }
  return Math.min(1, Math.max(0, health));
}

/** Three bubbles instead of a table: health, strength and mood of one cell. `sky`: weather and salt of the whole drop. */
export function easyCell(d: CellDetails, blood: BloodLook | null, sky?: Sky): EasyCell {
  const health = healthOf(d.physiology.damage, d.infection !== null && !d.infection.lysogenic, blood);
  return {
    health: level(health, ["Плохое", "Так себе", "Крепкое"], 0.4),
    power: level(energyShare(d.energy), ["Мало", "Хватает", "Много"], blood ? 0.28 : STARVING),
    mood: blood ? bloodMood(blood) : waterMood(d, sky),
  };
}
