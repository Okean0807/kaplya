import type { PackedGenome } from "../genetics/genome.ts";
import { isBloodForm } from "../world/species22.ts";
import type { ScalarField } from "../physics/diffusion.ts";
import { clusterPatches, erodeMatrix, matrixResistance, type PatchCell } from "./biofilm.ts";
import { metabolismScale, stepPhysio } from "./dormancy.ts";
import type { Domain } from "../chemistry/phase12.ts";
import type { CellForm } from "../chemistry/phase21.ts";
import { isVirusKind, stepViruses, virusGenome } from "./euk-virus.ts";
import { phageDefence, receptorSpread, stepPhages, type PhageHost } from "./phage.ts";
import { cheatsSignal, heardLevel, producesSignal, quorumStep, signalCarbon, signalChannel } from "./signals.ts";
import type { BiofilmPatch, FreePhage, MicrobialView, PhageGenome, PhysioState, RngLike, VirusKind } from "./types.ts";

export type MicroBody = {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  radius: number;
  lineage: number;
  dead: boolean;
  armor: number;
  latch: number;
  school: number;
  spore: number;
  life: number;
  sense: number;
  photo: number;
  graze?: number;
  hunt?: number;
  filter?: number;
  energy: number;
  reduced: number;
  biomass: number;
  dormant: boolean;
  attached: boolean;
  quorumOn: boolean;
  physio: PhysioState;
  revivalLeft: number;
  lysogenic: boolean;
  infection: import("./types.ts").Infection | null;
  aggregate: number;
  nutrientStress: number;
  hypoxia: number;
  toxinStress: number;
  osmoticHurt: number;
  heatHurt: number;
  phHurt: number;
  genes?: PackedGenome;
  domain?: Domain;
  form?: CellForm;
};

export type MicroStep = {
  dt: number;
  orgs: MicroBody[];
  harsh: boolean;
  /** Phase 21B: harsh for a cell that tolerates salt. Absent: the same as `harsh`. */
  harshNoSalt?: boolean;
  volumeUl: number;
  signals: [ScalarField, ScalarField, ScalarField];
  sampleSignal: (o: MicroBody) => [number, number, number];
  sampleUv: (o: MicroBody) => { u: number; v: number; w: number };
  cells: number;
  heightUm: number;
  cellSize: number;
  epsAt: (x: number, y: number) => number;
  rng: RngLike;
  flow: (x: number, y: number) => { x: number; y: number };
  kill: (o: MicroBody) => void;
  transduce: (host: MicroBody, locus: number, alleleValue: number) => void;
  say: (kind: string, text: string) => void;
};

const MAX_PHAGE = 480;

export class MicrobialProcesses {
  phages: FreePhage[] = [];
  patches: BiofilmPatch[] = [];
  private nextId = 1;
  private ages = new Map<number, number>();
  lysisWindow = 0;
  private lysisTime = 1;
  revivalWindow = 0;

  clear() {
    this.phages = [];
    this.patches = [];
    this.ages.clear();
    this.nextId = 1;
    this.lysisWindow = 0;
    this.lysisTime = 1;
    this.revivalWindow = 0;
  }

  seed(n: number, rng: RngLike, anchors: { x: number; y: number; lineage: number; armor: number }[]) {
    for (let i = 0; i < n; i++) {
      const host =
        anchors.length > 0
          ? anchors[Math.floor(rng.next() * anchors.length)]!
          : { x: 500, y: 500, lineage: -1, armor: 0.2 };
      const ang = rng.next() * Math.PI * 2;
      const genome: PhageGenome = {
        receptor: Math.min(1, Math.max(0, host.armor + (rng.next() - 0.5) * 0.2)),
        breadth: 0.25 + rng.next() * 0.35,
        adsorption: 0.55,
        latent: 12 + rng.next() * 6,
        burst: 7 + Math.floor(rng.next() * 4),
        decay: 0.018,
        prefers: rng.next() < 0.7 ? host.lineage : -1,
        locus: Math.floor(rng.next() * 12),
        snippet: rng.next(),
      };
      this.phages.push({
        id: this.nextId++,
        x: host.x + Math.cos(ang) * 18,
        y: host.y + Math.sin(ang) * 18,
        vx: Math.cos(ang) * 8,
        vy: Math.sin(ang) * 8,
        age: 0,
        genome,
      });
    }
  }

  /** Phase 21A: viruses of complex cells, each next to one of the given hosts. */
  seedViruses(kind: VirusKind, n: number, rng: RngLike, anchors: { x: number; y: number; lineage: number; armor: number }[]) {
    if (anchors.length === 0) return;
    for (let i = 0; i < n; i++) {
      const host = anchors[Math.floor(rng.next() * anchors.length)]!;
      const ang = rng.next() * Math.PI * 2;
      const [cos, sin] = [Math.cos(ang), Math.sin(ang)];
      this.phages.push({ id: this.nextId++, x: host.x + cos * 18, y: host.y + sin * 18, vx: cos * 8, vy: sin * 8, age: 0, genome: virusGenome(kind, host, rng) });
    }
  }

  capture(): FreePhage[] {
    return this.phages.map((p) => ({ ...p, genome: { ...p.genome } }));
  }

  restore(raw: FreePhage[] | undefined) {
    this.clear();
    if (!raw) return;
    for (const p of raw) {
      if (!p?.genome || typeof p.x !== "number" || typeof p.y !== "number") continue;
      if (p.genome.kind !== undefined && !isVirusKind(p.genome.kind)) continue;
      const id = typeof p.id === "number" ? p.id : this.nextId++;
      this.phages.push({
        id,
        x: p.x,
        y: p.y,
        vx: p.vx || 0,
        vy: p.vy || 0,
        age: p.age || 0,
        genome: { ...p.genome },
      });
      if (id >= this.nextId) this.nextId = id + 1;
    }
  }

  tick(input: MicroStep) {
    let slept = 0;
    let woke = 0;
    for (const o of input.orgs) {
      // Phase 22D: a blood cell has its own step (blood/), and a stem blast rests as a persister until the drug is gone.
      if (o.dead || isBloodForm(o.form)) continue;
      const result = stepPhysio(o, o.domain === "archaea" ? (input.harshNoSalt ?? input.harsh) : input.harsh, input.dt, () => input.rng.next());
      if (result === "slept") slept++;
      if (result === "woke") woke++;
      const scale = metabolismScale(o.physio);
      if (scale < 0.5) o.energy = Math.max(0, o.energy - input.dt * 0.04);
    }
    if (slept > 3) input.say("cellDormancy", "Часть клеток залегла");
    if (woke > 2) input.say("cellRevival", "Клетки очнулись");
    this.revivalWindow += woke;
    this.applySignals(input);
    this.applyPhages(input);
    this.rebuildPatches(input);
    this.lysisTime += input.dt;
    if (this.lysisTime > 3) {
      this.lysisWindow = 0;
      this.lysisTime = 0;
    }
  }

  private applySignals(input: MicroStep) {
    const { dt, orgs, signals, volumeUl, cells } = input;
    const vol = Math.max(1e-6, volumeUl);
    let fresh = 0;
    for (const o of orgs) {
      if (o.dead || o.physio === "dormant" || o.physio === "reviving" || o.physio === "persister") continue;
      if (!producesSignal(o.genes, o.school, o.armor)) continue;
      const cost = Math.min(o.reduced * 0.03, signalCarbon(true, dt));
      if (cost <= 1e-14 || o.energy < 8) continue;
      o.reduced -= cost;
      o.energy = Math.max(0, o.energy - dt * 0.12);
      const ch = signalChannel(o.lineage);
      const uv = input.sampleUv(o);
      signals[ch].addAt(uv.u, uv.v, uv.w, (cost / vol) * cells);
    }
    for (const o of orgs) {
      if (o.dead) continue;
      const level = heardLevel(signalChannel(o.lineage), input.sampleSignal(o), o.sense);
      const next = quorumStep(o.quorumOn, level);
      if (next && !o.quorumOn) fresh++;
      o.quorumOn = next;
    }
    if (fresh > 4) input.say("quorumActivated", "Сигнал в капле стал громким. Клетки липнут сильнее");
  }

  private applyPhages(input: MicroStep) {
    const hosts: PhageHost[] = [];
    const byId = new Map<number, MicroBody>();
    for (const o of input.orgs) {
      if (o.dead) continue;
      byId.set(o.id, o);
      const crispr = Boolean(o.genes?.mobile.some((m) => m.id === "crispr"));
      hosts.push({
        id: o.id,
        x: o.x,
        y: o.y,
        radius: o.radius,
        lineage: o.lineage,
        dead: false,
        armor: o.armor,
        defence: phageDefence(o.armor, crispr),
        dormant: o.dormant,
        toxinStress: o.toxinStress,
        energy: o.energy,
        infection: o.infection,
        lysogenic: o.lysogenic,
        domain: o.domain,
        engulf: Math.max(o.graze ?? 0, o.hunt ?? 0, o.filter ?? 0),
        walled: o.form === "yeast",
      });
    }
    const sub = Math.min(4, Math.max(1, Math.ceil(input.dt / 0.05)));
    const h = input.dt / sub;
    const viral = this.phages.some((p) => p.genome.kind) || hosts.some((x) => x.infection?.genome.kind);
    let phages = viral ? this.phages.filter((p) => !p.genome.kind) : this.phages;
    let viruses = viral ? this.phages.filter((p) => p.genome.kind) : [];
    let nextId = this.nextId;
    for (let s = 0; s < sub; s++) {
      const result = stepPhages({ phages, hosts, dt: h, rng: input.rng, nextId, flow: input.flow });
      phages = result.phages;
      nextId = result.nextId;
      for (const hit of result.infected) {
        const o = byId.get(hit.hostId);
        if (!o) continue;
        o.infection = hit.infection;
        o.lysogenic = hit.infection.lysogenic;
      }
      for (const burst of result.lysis) {
        const o = byId.get(burst.hostId);
        if (!o || o.dead) continue;
        o.infection = null;
        o.lysogenic = false;
        input.kill(o);
        this.lysisWindow++;
        const carried = burst.burst[0]?.genome;
        if (burst.transduce && carried) input.transduce(o, carried.locus, carried.snippet);
        input.say("phageLysis", "Фаг разорвал клетку");
      }
      if (result.inductions > 0) input.say("phageInduction", "Спящий фаг проснулся");
      if (result.infected.length > 2) input.say("phageInfection", "Фаг сел на клетку");
      if (!viral) continue;
      const v = stepViruses({ viruses, hosts, dt: h, rng: input.rng, nextId, flow: input.flow });
      viruses = v.viruses;
      nextId = v.nextId;
      for (const id of v.lysis) {
        const o = byId.get(id);
        if (!o || o.dead) continue;
        o.infection = null;
        input.kill(o);
        this.lysisWindow++;
        input.say("virusLysis", "Гигантский вирус разорвал сложную клетку");
      }
      if (v.budded > 0) input.say("virusBudding", "Вирус в оболочке отпочковался от живой клетки");
    }
    // ids only grow, so sorting by id keeps the newest particles of both lists under the common limit
    if (viral) phages = [...phages, ...viruses].sort((a, b) => a.id - b.id);
    if (phages.length > MAX_PHAGE) phages = phages.slice(phages.length - MAX_PHAGE);
    this.phages = phages;
    this.nextId = nextId;
    for (const host of hosts) {
      const o = byId.get(host.id);
      if (!o || o.dead) continue;
      o.infection = host.infection;
      o.lysogenic = host.lysogenic;
      if (viral && host.infection?.genome.kind) o.energy = host.energy;
    }
  }

  private rebuildPatches(input: MicroStep) {
    const cells: PatchCell[] = [];
    for (const o of input.orgs) {
      if (o.dead || !o.attached) continue;
      cells.push({
        ix: Math.floor(o.x / input.cellSize),
        iy: Math.floor(o.y / input.cellSize),
        lineage: o.lineage,
        biomass: o.biomass,
        attached: true,
        z: o.z,
      });
    }
    const before = this.patches.length;
    this.patches = clusterPatches(
      cells,
      (ix, iy) => input.epsAt((ix + 0.5) * input.cellSize, (iy + 0.5) * input.cellSize),
      this.ages,
      input.dt,
      input.heightUm,
    );
    if (before === 0 && this.patches.length > 0) input.say("biofilmFormed", "На стенке собралась плёнка");
  }

  disrupt(kind: string, orgs: { attached: boolean }[], eps: ScalarField, doc: ScalarField) {
    const hard = kind === "drying" || kind === "dilution" || kind === "salinityShock" || kind === "temperatureShock";
    if (!hard) return 0;
    const lost = erodeMatrix(eps, doc, kind === "dilution" ? 0.55 : 0.4);
    for (const o of orgs) o.attached = false;
    return lost;
  }

  view(orgs: MicroBody[], eps: number, signal: number): MicrobialView {
    const viruses = this.phages.filter((p) => p.genome.kind).length;
    let biofilm = 0;
    let attached = 0;
    let free = 0;
    let infected = 0;
    let lysogenic = 0;
    let dormant = 0;
    let coop = 0;
    let cheat = 0;
    let quorum = 0;
    for (const o of orgs) {
      if (o.dead) continue;
      const mass = o.biomass || 0;
      if (o.attached) {
        attached += mass;
        biofilm += mass;
      } else free += mass;
      if (o.infection && !o.lysogenic) infected++;
      if (o.lysogenic) lysogenic++;
      if (o.dormant || o.physio === "dormant" || o.physio === "reviving") dormant++;
      if (o.quorumOn) quorum++;
      if (producesSignal(o.genes, o.school, o.armor)) coop++;
      else if (cheatsSignal(o.genes, o.school, o.armor, o.latch)) cheat++;
    }
    return {
      biofilmBiomass: biofilm,
      attachedBiomass: attached,
      freeBiomass: free,
      eps,
      signal,
      phages: this.phages.length - viruses,
      infected,
      lysogenic,
      lysisRate: this.lysisWindow / Math.max(0.25, this.lysisTime),
      dormant,
      revivalRate: this.revivalWindow,
      cooperators: coop,
      cheaters: cheat,
      quorum,
      patches: this.patches.length,
      phageDiversity: receptorSpread(viruses > 0 ? this.phages.filter((p) => !p.genome.kind) : this.phages),
      ...(viruses > 0 ? { viruses } : {}),
    };
  }

  density(nx: number, ny: number, cx: number, cy: number, radius: number): Float64Array {
    const out = new Float64Array(nx * ny);
    const span = Math.max(1, radius * 2);
    for (const p of this.phages) {
      const u = (p.x - (cx - radius)) / span;
      const v = (p.y - (cy - radius)) / span;
      if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
      const i = Math.min(nx - 1, Math.floor(u * nx));
      const j = Math.min(ny - 1, Math.floor(v * ny));
      out[i + nx * j] = (out[i + nx * j] ?? 0) + 1;
    }
    return out;
  }
}

export { matrixResistance };
