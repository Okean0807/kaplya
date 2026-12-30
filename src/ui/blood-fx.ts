import type { Organism, World } from "../sim/world.ts";
import { DRIP_ACTS, PATCH, STEROID_ACTS, type Patch, type PatchKind } from "../sim/blood/clinic.ts";
import { HIS, histamineTotal } from "../sim/blood/allergy.ts";
import { CLUMP, TEAR, woundPoint } from "../sim/blood/vessel.ts";
import { proteinTotal, SICKLE, THICK } from "../sim/blood/traits.ts";
import { CX, CY } from "../sim/world/shared.ts";
import { antibodyCover } from "./blood-look.ts";
import type { FxShape, Rgb, Sprite } from "./drop-fx.ts";

/**
 * What the clinic (A058) looks like over the cells: clouds of drugs, antibodies, fibrin, hyphae, phages and viruses.
 * Reads the world only. Both views draw the same list of sprites, so nothing here knows about a canvas or a camera.
 */
const DRUG_TONE: Record<PatchKind, Rgb> = {
  antibiotic: [255, 132, 150],
  antiviral: [120, 196, 255],
  antiparasite: [255, 196, 92],
  antifungal: [150, 240, 170],
  chemo: [196, 130, 255],
  lytic: [120, 246, 230],
  steroid: [150, 176, 255],
  antihistamine: [160, 236, 220],
  cooler: [176, 232, 255],
  serum: [255, 236, 150],
  vaccine: [190, 255, 150],
  filter: [226, 250, 255],
  drip: [150, 230, 255],
  toxin: [166, 214, 60],
};
const WHITE: Rgb = [255, 255, 255];
const FIBRIN: Rgb = [255, 236, 196];
const HYPHA: Rgb = [246, 222, 150];
const SPY: Rgb = [150, 150, 255];
const STORM: Rgb = [255, 146, 60];
const RAGE: Rgb = [255, 70, 60];
const GOLD: Rgb = [255, 214, 90];

/** So many of each are drawn at most: the picture stays light on a phone. */
export const FX_LIMIT = { patches: 14, threads: 100, tagged: 30, viruses: 90, young: 24, escaped: 60, coated: 24, nets: 6, pollen: 60, haze: 14, veil: 9 } as const;
/** The most sprites that blood asks for in one frame. */
export const MAX_BLOOD_SPRITES = 14 * 8 + 100 + 30 * 4 + 90 + 24 + 48 + 40 + 60 * 2 + 24 * 3 + 6 + TEAR.max + CLUMP.most + 60 + 14 + SICKLE.links + FX_LIMIT.veil;

const PLUG_HAZE: Rgb = [255, 150, 170];
const CLUMP_HAZE: Rgb = [188, 112, 168];
const POLLEN: Rgb = [255, 218, 96];
const HISTAMINE: Rgb = [255, 176, 84];
const MICROCLOT: Rgb = [112, 24, 66];
const VEIL: Rgb = [240, 220, 178];

/** Where antibodies turn away more than this share of the entries, the drop shows them on the enemies. */
export const COATED = 0.35;
/** A net is drawn when the plasma holds so many bacteria, at a neutrophil with a few of them this close. */
export const NET_GERMS = { drop: 12, near: 3, reach: 90 } as const;
const PALE: Rgb = [206, 226, 255];

const EASE_MS = 260;
/** The model steps a few times a second; the small things glide between its steps. Kept by the thing itself, never written to it. */
let glides = new WeakMap<object, { x: number; y: number; at: number }>();
export const forgetGlides = () => {
  glides = new WeakMap();
};

function glide(p: { x: number; y: number }, now: number): { x: number; y: number } {
  const g = glides.get(p);
  if (!g || Math.hypot(g.x - p.x, g.y - p.y) > 60) {
    const fresh = { x: p.x, y: p.y, at: now };
    glides.set(p, fresh);
    return fresh;
  }
  const k = 1 - Math.exp(-Math.min(200, Math.max(0, now - g.at)) / EASE_MS);
  g.x += (p.x - g.x) * k;
  g.y += (p.y - g.y) * k;
  g.at = now;
  return g;
}

/** A number of its own for a swarm, given in the order of first sight and kept by the thing itself. */
const numbers = new WeakMap<object, number>();
let numbered = 0;
function seedOf(thing: object): number {
  let n = numbers.get(thing);
  if (n === undefined) numbers.set(thing, (n = ++numbered));
  return n;
}

/** Even spread without random numbers. */
const spread = (i: number, salt: number) => {
  const v = Math.sin(i * 91.7 + salt * 47.3) * 9631.7;
  return v - Math.floor(v);
};

function patchSprites(p: Patch, time: number, out: Sprite[]) {
  const tone = DRUG_TONE[p.kind];
  // a steroid and a drip work for a few seconds; after that only a faint trace says that their effect still holds
  const acts = p.kind === "steroid" ? STEROID_ACTS : p.kind === "drip" ? DRIP_ACTS : null;
  const spent = acts !== null && p.life <= PATCH[p.kind].life - acts;
  const alpha = Math.min(1, p.life / 1.2) * (spent ? 0.35 : 1);
  const add = (shape: FxShape, dx: number, dy: number, size: number, a: number, turn = 0, colour = tone, lift = 0.6) => out.push({ shape, x: p.x + dx, y: p.y + dy, size, tone: colour, alpha: a * alpha, turn, rim: null, lift });
  add("cloud", 0, 0, p.r * (p.kind === "toxin" ? 2.4 : 2.2), p.kind === "toxin" ? 0.6 : 0.42, time * 0.12 + p.x, tone, 0.45);
  if (p.kind === "toxin" || spent) return;
  if (p.kind === "filter") {
    for (let i = 0; i < 3; i++) {
      const t = (time * 0.7 + i / 3) % 1;
      add("ring", 0, 0, p.r * 2 * (1 - t), Math.sin(t * Math.PI) * 0.8);
    }
    return;
  }
  const small: FxShape = p.kind === "serum" ? "antibody" : p.kind === "vaccine" ? "plus" : p.kind === "drip" ? "bubble" : "grain";
  const many = p.kind === "serum" ? 7 : 5;
  for (let i = 0; i < many; i++) {
    const a = i * 2.4 + p.x + time * (0.1 + 0.1 * spread(i, 1));
    const far = p.r * (0.2 + 0.68 * spread(i, 2)) + Math.sin(time + i) * 4;
    add(small, Math.cos(a) * far, Math.sin(a) * far, small === "antibody" ? 19 : small === "grain" ? 11 : 13, 0.95, a + time * 0.5, small === "bubble" ? WHITE : tone, 0.3 + 0.5 * spread(i, 3));
  }
}

/** Puts the sprites of the blood into `out`. `place` is where a cell is drawn now. */
export function bloodSprites(w: World, now: number, out: Sprite[], place: (o: Organism) => { x: number; y: number } = (o) => o, quiet = false, seen: (x: number, y: number) => boolean = () => true) {
  const b = w.blood;
  if (!b) return;
  const c = b.clinic;
  const time = quiet ? 0 : now / 1000;
  if (c) {
    for (const p of c.patches.slice(-FX_LIMIT.patches)) patchSprites(p, time, out);
    const at = new Map<number, Organism>();
    for (const o of w.orgs) if (!o.dead) at.set(o.id, o);
    // a dense clot looks the same with a part of its threads; those that hold a red cell are shown first
    let strung = 0;
    for (const holds of [true, false])
      for (const t of c.threads) {
        if (strung >= FX_LIMIT.threads) break;
        const a = at.get(t.a);
        const d = at.get(t.b);
        if (!a || !d || (t.kind === "hypha" || a.form === "erythrocyte" || d.form === "erythrocyte") !== holds) continue;
        const p = place(a);
        const q = place(d);
        const x = (p.x + q.x) / 2;
        const y = (p.y + q.y) / 2;
        if (!seen(x, y)) continue;
        strung++;
        out.push({
          shape: t.kind === "fibrin" ? "fibrin" : "hypha",
          x,
          y,
          size: Math.max(12, Math.hypot(q.x - p.x, q.y - p.y) * 1.16),
          tone: t.kind === "fibrin" ? FIBRIN : HYPHA,
          alpha: 0.95,
          turn: Math.atan2(q.y - p.y, q.x - p.x),
          rim: null,
          zUm: (a.z + d.z) / 2,
          seed: t.a * 31 + t.b,
        });
      }
    let tagged = 0;
    for (const id of c.tags.keys()) {
      const o = at.get(id);
      if (!o || ++tagged > FX_LIMIT.tagged) continue;
      const p = place(o);
      for (let i = 0; i < 4; i++) {
        const a = i * 1.571 + o.id + time * 0.25;
        out.push({ shape: "antibody", x: p.x + Math.cos(a) * (o.radius * 1.15 + 4), y: p.y + Math.sin(a) * (o.radius * 1.15 + 4), size: 12, tone: DRUG_TONE.serum, alpha: 1, turn: a - Math.PI / 2, rim: null, zUm: o.z });
      }
    }
    for (const id of c.cart) {
      const o = at.get(id);
      if (!o) continue;
      const p = place(o);
      out.push({ shape: "star", x: p.x, y: p.y, size: o.radius * 1.5, tone: GOLD, alpha: 1, turn: 0, rim: null, zUm: o.z });
    }
    for (const id of c.resistant) {
      const o = at.get(id);
      if (!o) continue;
      const p = place(o);
      out.push({ shape: "ring", x: p.x, y: p.y, size: o.radius * 3.4, tone: [255, 150, 60], alpha: 0.85, turn: 0, rim: null, zUm: o.z });
    }
    if (c.rage > 0) {
      const beat = 0.6 + 0.35 * Math.sin(time * 6);
      for (const o of at.values()) {
        if (o.form !== "macrophage" && o.form !== "neutrophil" && o.form !== "killer") continue;
        const p = place(o);
        out.push({ shape: "ring", x: p.x, y: p.y, size: o.radius * 3.2, tone: RAGE, alpha: beat * Math.min(1, c.rage / 2), turn: 0, rim: null, zUm: o.z });
      }
    }
    for (const ph of c.phages) {
      const p = glide(ph, now);
      out.push({ shape: "phage", x: p.x, y: p.y, size: 17, tone: [120, 246, 220], alpha: Math.min(1, ph.life), turn: p.x === ph.x ? 0 : Math.atan2(ph.y - p.y, ph.x - p.x) - Math.PI / 2, rim: null, lift: 0.6 });
    }
  }
  for (const v of b.adaptive.particles.slice(0, FX_LIMIT.viruses)) {
    const p = glide(v, now);
    const spy = v.kind === "helperVirus";
    out.push({ shape: spy ? "spiky" : "worm", x: p.x, y: p.y, size: spy ? 13 : 19, tone: spy ? SPY : STORM, alpha: 1, turn: time * (spy ? 0.6 : 0.35) + v.life * 0.01, rim: null, thing: true });
  }
  let young = 0;
  for (const f of b.disease.free) {
    const p = glide(f, now);
    for (let i = 0; i < Math.min(4, Math.ceil(f.n)) && young < FX_LIMIT.young; i++, young++) {
      const a = i * 1.7 + time;
      out.push({ shape: "seedling", x: p.x + Math.cos(a) * 7, y: p.y + Math.sin(a) * 7, size: 10, tone: [206, 140, 255], alpha: 1, turn: a, rim: null, lift: 0.6, seed: seedOf(f) * 4 + i });
    }
  }
  vesselSprites(w, out, place);
  allergySprites(w, now, out);
  traitSprites(w, out, place);
  escapedSprites(w, out, place, time);
  coatSprites(w, out, place);
  netSprites(w, out, place);
}

/** A soft haze over the plug of a tear (the 3D view has a tear of its own, `tear-layer.ts`) and one over each clump (A068, A069). */
function vesselSprites(w: World, out: Sprite[], place: (o: Organism) => { x: number; y: number }) {
  const b = w.blood!;
  for (const t of b.wound?.wounds ?? []) {
    if (t.seal >= 1) continue;
    const p = woundPoint(w, t.a);
    out.push({ shape: "cloud", x: p.x, y: p.y, size: 92, tone: PLUG_HAZE, alpha: 0.22 * (1 - 0.5 * t.seal), turn: 0, rim: null, zUm: w.geometry.heightUm / 2, flat: true });
  }
  const stuck = b.groups?.stuck;
  if (!stuck || stuck.size === 0) return;
  const clumps = new Map<number, { x: number; y: number; z: number; n: number }>();
  for (const o of w.orgs) {
    const k = o.dead ? 0 : stuck.get(o.id);
    if (!k) continue;
    const at = place(o);
    const c = clumps.get(k) ?? { x: 0, y: 0, z: 0, n: 0 };
    c.x += at.x;
    c.y += at.y;
    c.z += o.z;
    c.n++;
    clumps.set(k, c);
  }
  for (const c of clumps.values())
    if (c.n > 1) out.push({ shape: "cloud", x: c.x / c.n, y: c.y / c.n, size: 34 + 10 * c.n, tone: CLUMP_HAZE, alpha: 0.16, turn: 0, rim: null, zUm: c.z / c.n });
}

/** Grains of pollen, and a soft haze of histamine over the busiest columns of its field (A071). Reads the model only. */
function allergySprites(w: World, now: number, out: Sprite[]) {
  const a = w.blood!.allergy;
  if (!a) return;
  for (const g of a.pollen.slice(0, FX_LIMIT.pollen)) {
    const p = glide(g, now);
    out.push({ shape: "grain", x: p.x, y: p.y, size: 12, tone: POLLEN, alpha: Math.min(1, g.life / 3), turn: seedOf(g), rim: null, lift: 0.5, thing: true });
  }
  if (!a.his || histamineTotal(a) <= 0) return;
  const { nx, ny } = w.chemicals;
  const span = w.geometry.footprintRadiusWorld * 2;
  const nz = a.his.values.length / (nx * ny);
  const columns: { x: number; y: number; sum: number }[] = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      let sum = 0;
      for (let k = 0; k < nz; k++) sum += a.his.values[i + nx * (j + ny * k)] ?? 0;
      if (sum > HIS.ref * 0.4) columns.push({ x: CX + ((i + 0.5) / nx - 0.5) * span, y: CY + ((j + 0.5) / ny - 0.5) * span, sum });
    }
  columns.sort((p, q) => q.sum - p.sum);
  for (const c of columns.slice(0, FX_LIMIT.haze)) out.push({ shape: "cloud", x: c.x, y: c.y, size: span / nx * 3.2, tone: HISTAMINE, alpha: Math.min(0.5, 0.12 + (0.38 * c.sum) / (HIS.ref * 4)), turn: 0, rim: null, zUm: w.geometry.heightUm / 2 });
}

/** A dark haze where two bent cells hold each other (A073), and a milky veil over thick plasma (A074). Both stand still. */
function traitSprites(w: World, out: Sprite[], place: (o: Organism) => { x: number; y: number }) {
  const t = w.blood!.traits;
  if (!t) return;
  if (t.links.length) {
    const at = new Map<number, Organism>();
    for (const o of w.orgs) if (!o.dead) at.set(o.id, o);
    for (const [a, b] of t.links.slice(0, SICKLE.links)) {
      const p = at.get(a);
      const q = at.get(b);
      if (!p || !q) continue;
      const s = place(p);
      const d = place(q);
      out.push({ shape: "cloud", x: (s.x + d.x) / 2, y: (s.y + d.y) / 2, size: Math.hypot(d.x - s.x, d.y - s.y) + 30, tone: MICROCLOT, alpha: 0.6, turn: 0, rim: null, zUm: (p.z + q.z) / 2 });
    }
  }
  const level = proteinTotal(t) / THICK.half;
  if (level < 0.1) return;
  const span = w.geometry.footprintRadiusWorld;
  for (let i = 0; i < FX_LIMIT.veil; i++) {
    const a = i * 2.39996;
    const r = span * 0.62 * Math.sqrt(i / FX_LIMIT.veil);
    out.push({ shape: "cloud", x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r, size: span * 0.95, tone: VEIL, alpha: Math.min(0.2, 0.04 + 0.1 * level), turn: i, rim: null, zUm: w.geometry.heightUm / 2 });
  }
}

/** A blast without its marker (the number of the model): pale, in a broken outline. The hunters hardly see it. */
function escapedSprites(w: World, out: Sprite[], place: (o: Organism) => { x: number; y: number }, time: number) {
  const { blasts } = w.blood!.leukemia;
  if (blasts.size === 0) return;
  let n = 0;
  for (const o of w.orgs) {
    if (o.dead || (blasts.get(o.id)?.marker ?? 1) > 0) continue;
    if (++n > FX_LIMIT.escaped) break;
    const p = place(o);
    out.push({ shape: "cloud", x: p.x, y: p.y, size: o.radius * 2.6, tone: PALE, alpha: 0.5, turn: 0, rim: null, zUm: o.z });
    out.push({ shape: "escape", x: p.x, y: p.y, size: o.radius * 3.1, tone: PALE, alpha: 1, turn: time * 0.3 + o.id, rim: null, zUm: o.z });
  }
}

/**
 * Antibodies of the field around germs, and bars between coated neighbours. A picture of the number that the model reads
 * (how strongly antibodies turn entries away): the cells do not stick to each other, and nothing is moved.
 */
function coatSprites(w: World, out: Sprite[], place: (o: Organism) => { x: number; y: number }) {
  if (!w.blood!.adaptive.anti) return;
  const tags = w.blood!.clinic?.tags;
  const coated: { x: number; y: number; z: number }[] = [];
  for (const o of w.orgs) {
    if (coated.length >= FX_LIMIT.coated) break;
    if (o.dead || (o.form !== "bacterium" && o.form !== "candida") || tags?.has(o.id) || antibodyCover(w, o) < COATED) continue;
    const p = place(o);
    coated.push({ x: p.x, y: p.y, z: o.z });
    for (const side of [-1, 1]) out.push({ shape: "antibody", x: p.x + side * (o.radius + 5), y: p.y, size: 11, tone: DRUG_TONE.serum, alpha: 0.95, turn: side * -Math.PI / 2, rim: null, zUm: o.z });
  }
  for (let i = 1; i < coated.length; i++) {
    const a = coated[i]!;
    const b = coated.slice(0, i).find((c) => Math.hypot(a.x - c.x, a.y - c.y) < 40);
    if (b) out.push({ shape: "fibrin", x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, size: Math.max(12, Math.hypot(b.x - a.x, b.y - a.y)), tone: DRUG_TONE.serum, alpha: 0.7, turn: Math.atan2(b.y - a.y, b.x - a.x), rim: null, zUm: (a.z + b.z) / 2 });
  }
}

/** A thin web at a neutrophil among many bacteria. A picture only: the model has no such net, and it holds nobody. */
function netSprites(w: World, out: Sprite[], place: (o: Organism) => { x: number; y: number }) {
  const germs = w.orgs.filter((o) => !o.dead && o.form === "bacterium");
  if (germs.length < NET_GERMS.drop) return;
  let n = 0;
  for (const o of w.orgs) {
    if (o.dead || o.form !== "neutrophil") continue;
    let near = 0;
    for (const g of germs) if (Math.hypot(g.x - o.x, g.y - o.y) < NET_GERMS.reach) near++;
    if (near < NET_GERMS.near) continue;
    const p = place(o);
    out.push({ shape: "web", x: p.x, y: p.y, size: NET_GERMS.reach, tone: WHITE, alpha: 0.75, turn: o.id, rim: null, zUm: o.z });
    if (++n >= FX_LIMIT.nets) break;
  }
}
