import { zoneAt } from "../physics/boundary.ts";
import { humidityOf } from "../physics/evaporation.ts";
import { genomeSize as locusCount, type PackedGenome } from "../genetics/genome.ts";
import { alleleMean, effectiveSize, geneDiversity, heterozygosity } from "../genetics/population.ts";
import { depositionChance, dropletPhase, edgeEvapWeight, phaseLabel, substrateOf, surfaceTension, waterGap } from "../physics/surface.ts";
import { webEdges, type WebNode } from "../ecology/foodweb.ts";
import { evenness, growthRate, shannon, simpson, type Population } from "../ecology/metrics.ts";
import { defaultPhys, describePhysiology, distribution, type PhysiologyCard } from "../physiology/model.ts";
import type { World } from "../world.ts";
import { CX, CY, TRAITS, behaviorsOf, columnMeanOf, emptyHist, radiusOf, roleOf } from "./shared.ts";
import type { EcologyView, FieldView, GeneticsView, HgtView, Lineage, MediumView, PedigreeNode, PhysicsView, Snapshot } from "./shared.ts";
import * as climate from "./climate.ts";
import { substanceByView } from "../chemistry/substances.ts";

/** Views that show one dissolved substance of the registry (the older ones have their own branches above). */
const SUBSTANCE_VIEWS = new Set<string>(["ammonium", "nitrate", "phosphate", "salt", "glucose", "antibiotic", "copper", "acid", "base", "bicarbonate", "peroxide", "chelator", "hardness"]);

export function conservation(w: World) {
  const stores = w.stores();
  const gap = w.chemicals.audit(w.geometry.volumeUl, stores.c, stores.n, stores.p);
  const books = w.chemicals.books;
  return {
    water: {
      initial: w.water.initial,
      input: w.water.input,
      output: w.water.evaporated,
      overflow: w.water.overflow,
      current: w.geometry.volumeUl,
      residual: w.waterAudit(),
    },
    carbon: { initial: books.carbon0, input: books.carbonIn, output: books.carbonOut, residual: gap.carbon },
    nitrogen: { initial: books.nitrogen0, input: books.nitrogenIn, output: books.nitrogenOut, residual: gap.nitrogen },
    phosphorus: { initial: books.phosphorus0, input: books.phosphorusIn, output: books.phosphorusOut, residual: gap.phosphorus },
    oxygen: { initial: books.oxygen0, input: books.oxygenIn, output: books.oxygenOut, residual: gap.oxygen },
    biomassPg: stores.pg,
  };
}

/** Visible numerical failures. Nothing here is repaired. */
export function numerics(w: World): string[]  {
  const issues: string[] = [];
  const vol = w.geometry.volumeUl;
  if (!Number.isFinite(vol) || vol < 0) issues.push("negative volume");
  const t = w.temperature.celsius;
  if (!Number.isFinite(t) || t < -5 || t > 80) issues.push("unstable temperature");
  const means = [w.chemicals.oxygen.mean(), w.chemicals.doc.mean(), w.chemicals.phosphate.mean(), w.chemicals.carbonDioxide.mean()];
  for (const m of means) {
    if (!Number.isFinite(m)) issues.push("NaN concentration");
    else if (m < -1e-8) issues.push("negative concentration");
  }
  let badV = false;
  let negBio = false;
  for (const o of w.orgs) {
    if (o.dead) continue;
    if ((o.biomass ?? 0) < 0) negBio = true;
    if (!Number.isFinite(o.x) || !Number.isFinite(o.y) || !Number.isFinite(o.vx) || Math.hypot(o.vx, o.vy) > 8000) badV = true;
  }
  if (negBio) issues.push("negative biomass");
  if (badV) issues.push("unstable velocity");
  if (w.living() > w.birthCap + 80) issues.push("population explosion");
  return [...new Set(issues)];
}

export function fieldRaster(w: World) {
  if (!w.fieldView || w.fieldView === "flow") return null;
  const nx = w.chemicals.nx;
  const ny = w.chemicals.ny;
  if (w.fieldView === "nutrient") {
    const n = w.chemicals.columnMean("nitrogen");
    const p = w.chemicals.columnMean("phosphorus");
    const values = new Float64Array(n.length);
    for (let i = 0; i < n.length; i++) values[i] = Math.min(n[i] ?? 0, p[i] ?? 0);
    return { nx, ny, values, kind: w.fieldView };
  }
  if (w.fieldView === "eps") return { nx, ny, values: columnMeanOf(w.chemicals.eps), kind: w.fieldView };
  if (w.fieldView === "signal") {
    const a = columnMeanOf(w.chemicals.signalA);
    const b = columnMeanOf(w.chemicals.signalB);
    const c = columnMeanOf(w.chemicals.signalC);
    for (let i = 0; i < a.length; i++) a[i] = (a[i] ?? 0) + (b[i] ?? 0) + (c[i] ?? 0);
    return { nx, ny, values: a, kind: w.fieldView };
  }
  if (w.fieldView === "phage") {
    return {
      nx,
      ny,
      values: w.microbes.density(nx, ny, CX, CY, w.membraneRadius(0)),
      kind: w.fieldView,
    };
  }
  if (w.fieldView === "temp" || w.fieldView === "evap" || w.fieldView === "tension" || w.fieldView === "deposit") {
    return { nx, ny, values: physicsRaster(w, nx, ny, w.fieldView), kind: w.fieldView };
  }
  if (SUBSTANCE_VIEWS.has(w.fieldView)) {
    const field = w.chemicals.anyField(substanceByView(w.fieldView)?.id ?? "phosphate");
    // a lazy substance that was never dosed is simply absent: show zeros
    return { nx, ny, values: field ? columnMeanOf(field) : new Float64Array(nx * ny), kind: w.fieldView };
  }
  const name =
    w.fieldView === "co2" ? "carbonDioxide" : w.fieldView === "ph" ? "pH" : w.fieldView === "doc" ? "doc" : "oxygen";
  return { nx, ny, values: w.chemicals.columnMean(name), kind: w.fieldView };
}

export function physicsRaster(w: World, nx: number, ny: number, kind: "temp" | "evap" | "tension" | "deposit") {
  const values = new Float64Array(nx * ny);
  const radius = Math.max(1, w.geometry.footprintRadiusWorld);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x = CX + ((i + 0.5) / nx - 0.5) * radius * 2;
      const y = CY + ((j + 0.5) / ny - 0.5) * radius * 2;
      const radial = Math.min(1, Math.hypot(x - CX, y - CY) / radius);
      let v = 0;
      if (kind === "temp") v = w.temperature.surfaceC - edgeEvapWeight(radial) * 0.15;
      else if (kind === "evap") v = w.lastLossRate * edgeEvapWeight(radial);
      else if (kind === "tension") v = w.tensionAt(x, y, radial);
      else {
        v = depositionChance({
          radial,
          heightFrac: 0.1,
          speed: 2,
          adhesion: substrateOf(w.substrate).adhesion,
          eps: w.chemicals.eps.mean(),
          shear: w.stirPower,
        });
      }
      values[i + nx * j] = v;
    }
  }
  return values;
}

export function snapshot(w: World): Snapshot  {
  const counts = {
    ...emptyHist(),
    total: 0,
    motes: w.motes.length,
    detritus: w.detritus.length,
    plankton: w.plankton.length,
    nectar: w.nectar.length,
    spores: w.spores.length,
  };
  let maxGeneration = 1;
  for (const o of w.orgs) {
    if (o.dead) continue;
    counts.total++;
    counts[roleOf(o)]++;
    if (o.generation > maxGeneration) maxGeneration = o.generation;
  }
  const lineages = [...w.lineages.values()]
    .filter((l) => l.alive > 0)
    .sort((a, b) => b.alive - a.alive)
    .map((l) => ({
      id: l.id,
      name: l.name,
      count: l.alive,
      hue: l.hue,
      generation: l.generation,
      role: roleOf(l.proto),
      parentName: l.parent != null ? (w.lineages.get(l.parent)?.name ?? null) : null,
    }));
  const selectedOrg = w.find(w.selectedId);
  const selectedLine = selectedOrg ? w.lineages.get(selectedOrg.lineage) : undefined;
  const focus = w.highlightLineage ?? selectedOrg?.lineage ?? null;
  let physiology: PhysiologyCard | null = null;
  if (selectedOrg) {
    const energies: number[] = [];
    const stresses: number[] = [];
    const growths: number[] = [];
    for (const mate of w.orgs) {
      if (mate.dead || mate.lineage !== selectedOrg.lineage) continue;
      energies.push(mate.energy);
      stresses.push(mate.phys?.memoryStress ?? 0);
      growths.push(mate.phys?.growth ?? 0);
    }
    physiology = describePhysiology(
      selectedOrg.phys ?? defaultPhys(),
      {
        carbon: selectedOrg.reduced,
        nitrogen: selectedOrg.reducedN,
        phosphorus: selectedOrg.reducedP,
        energy: selectedOrg.energy,
      },
      { energy: distribution(energies), stress: distribution(stresses), growth: distribution(growths) },
    );
  }
  return {
    time: w.time,
    day: Math.floor(w.time / 48) + 1,
    paused: w.paused,
    speed: w.speed,
    temp: w.temp,
    mutation: w.mutation,
    chemistry: w.chemistry,
    volume: w.volume,
    lightPower: w.lightPower,
    orbit: w.orbit,
    season: w.season,
    weather: w.weather,
    exposure: w.exposure,
    mineralRich: w.mineralRich,
    organic: w.organic,
    salt: w.salt,
    silt: w.silt,
    influx: w.influx,
    flood: w.flood,
    sediment: w.sediment,
    counts,
    species: lineages.length,
    maxGeneration,
    lineages,
    pedigree: pedigreeView(w, focus),
    events: w.events.slice(),
    history: w.history.slice(),
    highlightLineage: w.highlightLineage,
    mateId: w.find(w.mateId)?.id ?? null,
    hgt: hgtView(w),
    medium: mediumView(w),
    mode: w.mode,
    exchange: w.exchange,
    fieldView: w.fieldView,
    journal: w.journal.slice(-12),
    ecology: ecologyView(w),
    genetics: geneticsView(w),
    microbial: w.microbes.view(w.orgs, w.chemicals.eps.mean(), w.chemicals.signalMass()),
    physics: physicsView(w),
    pace: w.meter.pace(counts.total, w.chemicals.cells(), w.performanceMode),
    selected: selectedOrg
      ? {
          id: selectedOrg.id,
          name: selectedLine?.name ?? "Неизвестный",
          lineageId: selectedOrg.lineage,
          generation: selectedOrg.generation,
          age: selectedOrg.age,
          energy: selectedOrg.energy,
          minerals: selectedOrg.minerals,
          children: selectedOrg.children,
          hue: selectedOrg.hue,
          role: roleOf(selectedOrg),
          favored: selectedOrg.favored,
          dormant: selectedOrg.dormant,
          behaviors: behaviorsOf(selectedOrg),
          traits: TRAITS.map((t) => ({ key: t.key, label: t.label, value: selectedOrg[t.key] })),
          ancestry: w.ancestryOf(selectedOrg.lineage),
          physiology: physiology ?? describePhysiology(defaultPhys(), { carbon: 0, nitrogen: 0, phosphorus: 0, energy: 0 }, null),
        }
      : null,
  };
}

export function geneticsView(w: World): GeneticsView  {
  const living = w.orgs.filter((o) => !o.dead && o.genes?.a);
  const sample = living.length > 36 ? living.filter((_, i) => i % Math.ceil(living.length / 36) === 0) : living;
  const genes = sample.map((o) => o.genes).filter((g): g is PackedGenome => Boolean(g?.a));
  let extinct = 0;
  let dormantLines = 0;
  for (const line of w.lineages.values()) {
    if (line.extinct) extinct++;
    else if (line.alive === 0 && line.peak >= 4) dormantLines++;
  }
  const diversity = geneDiversity(genes);
  const size = genes.length ? genes.reduce((s, g) => s + locusCount(g), 0) / genes.length : 0;
  return {
    diversity,
    heterozygosity: heterozygosity(genes, "oxygen"),
    effectiveN: effectiveSize(living.length, diversity),
    migrations: living.reduce((s, o) => s + (o.migrations || 0), 0),
    tracked: genes.length,
    oxygenAffinity: alleleMean(genes, "oxygen"),
    genomeSize: size,
    extinct,
    dormantLines,
  };
}

export function ecologyView(w: World): EcologyView  {
  const trophic = {
    phototroph: 0,
    heterotroph: 0,
    predator: 0,
    decomposer: 0,
    parasite: 0,
    detritus: w.chemicals.detritusC / 4e-7,
  };
  const zones = { water: 0, surface: 0, substrate: 0 };
  let attached = 0;
  let total = 0;
  const acc = new Map<number, { individuals: number; biomass: number; x: number; y: number; school: number }>();
  for (const o of w.orgs) {
    if (o.dead) continue;
    const pg = o.biomass || 0;
    total += pg;
    trophic[w.trophicBucket(o)] += pg;
    const zone = zoneAt(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
    if (zone === "surface") zones.surface++;
    else if (zone === "bottom" || zone === "contact") zones.substrate++;
    else zones.water++;
    if (o.attached) attached++;
    let row = acc.get(o.lineage);
    if (!row) {
      row = { individuals: 0, biomass: 0, x: 0, y: 0, school: o.school };
      acc.set(o.lineage, row);
    }
    row.individuals++;
    row.biomass += pg;
    row.x += o.x;
    row.y += o.y;
    row.school = Math.max(row.school, o.school);
  }
  const weights: number[] = [];
  const populations: Population[] = [];
  const aggregates: EcologyView["aggregates"] = [];
  const nodes: WebNode[] = [];
  for (const [id, row] of acc) {
    weights.push(row.biomass);
    const line = w.lineages.get(id);
    populations.push({
      lineageId: id,
      speciesId: id,
      individuals: row.individuals,
      biomass: row.biomass,
      births: line?.births ?? 0,
      deaths: line?.deaths ?? 0,
      growthRate: growthRate(line?.births ?? 0, line?.deaths ?? 0, row.individuals),
      x: row.x / Math.max(1, row.individuals),
      y: row.y / Math.max(1, row.individuals),
    });
    if (row.school > 0.45 && row.individuals >= 4) {
      aggregates.push({
        lineageId: id,
        members: row.individuals,
        biomass: row.biomass,
        x: row.x / row.individuals,
        y: row.y / row.individuals,
      });
    }
    if (line) {
      nodes.push({
        id,
        photo: line.proto.photo,
        hunt: line.proto.hunt,
        graze: line.proto.graze,
        scavenge: line.proto.scavenge,
        venom: line.proto.venom,
        latch: line.proto.latch,
        radius: radiusOf(line.proto.size),
      });
    }
  }
  populations.sort((a, b) => b.biomass - a.biomass);
  return {
    totalBiomass: total,
    richness: weights.length,
    lineageCount: w.lineages.size,
    shannon: shannon(weights),
    simpson: simpson(weights),
    evenness: evenness(weights),
    production: w.rates.photo,
    respiration: w.rates.resp,
    predation: w.predationRate,
    decomposition: w.decompositionRate,
    trophic,
    attached,
    zones,
    populations: populations.slice(0, 8),
    aggregates: aggregates.slice(0, 6),
    edges: webEdges(nodes).slice(0, 24),
  };
}

export function physicsView(w: World): PhysicsView  {
  const phase = dropletPhase(w.volume, w.netWaterRate);
  return {
    phase,
    phaseLabel: phaseLabel(phase),
    contactAngle: (w.geometry.contactAngle * 180) / Math.PI,
    tension: surfaceTension(w.temperature.surfaceC, w.salt, w.chemicals.eps.mean()),
    surfaceC: w.temperature.surfaceC,
    bulkC: w.temperature.celsius,
    substrateC: w.temperature.substrateC,
    humidity:
      w.labHumidity != null
        ? w.labHumidity
        : w.dryLock
          ? Math.min(humidityOf(w.weather), 0.22)
          : humidityOf(w.weather),
    lossUlPerSec: w.lastLossRate * w.geometry.volumeUl,
    waterGap: waterGap(w.water, w.geometry.volumeUl),
    incline: (w.incline * 180) / Math.PI,
    substrate: w.substrate,
    drying: w.dryLock,
  };
}

export function mediumView(w: World): MediumView  {
  const stores = w.stores();
  return {
    temperatureC: w.temperatureC,
    pH: w.chemicals.pHMean(),
    oxygen: w.chemicals.oxygen.mean(),
    co2: w.chemicals.carbonDioxide.mean(),
    doc: w.chemicals.doc.mean(),
    nitrogen: w.chemicals.nitrogenMean(),
    phosphorus: w.chemicals.phosphate.mean(),
    volumeUl: w.geometry.volumeUl,
    osmolarity: w.chemicals.dissolvedSolids.mean(),
    biomassPg: stores.pg,
    birthRate: w.rates.birth,
    deathRate: w.rates.death,
    respirationRate: w.rates.resp,
    photosynthesisRate: w.rates.photo,
  };
}

export function hgtView(w: World): HgtView  {
  let dna = 0;
  let phage = 0;
  let vesicles = 0;
  for (const parcel of w.parcels) {
    if (parcel.kind === "dna") dna++;
    else if (parcel.kind === "phage") phage++;
    else vesicles++;
  }
  return { ...w.hgtCounts, dna, phage, vesicles };
}

export function pedigreeView(w: World, focusId: number | null): PedigreeNode[]  {
  const focus = focusId != null ? w.lineages.get(focusId) : undefined;
  if (!focus) return [];
  const chain: Lineage[] = [];
  const seen = new Set<number>();
  let cur: Lineage | undefined = focus;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    chain.push(cur);
    cur = cur.parent != null ? w.lineages.get(cur.parent) : undefined;
  }
  chain.reverse();
  const node = (l: Lineage, depth: number, kind: PedigreeNode["kind"]): PedigreeNode => ({
    id: l.id,
    name: l.name,
    hue: l.hue,
    role: roleOf(l.proto),
    alive: l.alive,
    extinct: l.extinct || l.alive === 0,
    depth,
    kind,
  });
  const nodes = chain.map((l, i) => node(l, i, l.id === focus.id ? "focus" : "ancestor"));
  const depth = chain.length - 1;
  if (focus.parent != null) {
    for (const l of w.lineages.values()) {
      if (l.parent === focus.parent && l.id !== focus.id && l.alive > 0) nodes.push(node(l, depth, "sibling"));
    }
  }
  for (const l of w.lineages.values()) {
    if (l.parent === focus.id && l.alive > 0) nodes.push(node(l, depth + 1, "child"));
  }
  return nodes;
}

/** A scalar field on the chemistry grid, for volume/slice views. Read-only copy. */
export type FieldVolume = {
  kind: FieldView;
  nx: number;
  ny: number;
  nz: number;
  /** Index = i + nx * (j + ny * k); k = 0 is the bottom layer. */
  values: Float32Array;
  min: number;
  max: number;
  /** True when the model only has a 2D map for this field; it is repeated over every layer. */
  planar: boolean;
};

/**
 * The selected FieldView as a 3D array on the 16×16×GRID_NZ chemistry grid (pure read; nothing in the model changes).
 * Fields without a vertical structure in the model (phage, temp, evap, tension, deposit) are repeated over the layers.
 * Returns null when no field is selected, or for "flow" (a vector field).
 */
export function fieldVolume(w: World): FieldVolume | null {
  const view = w.fieldView;
  if (!view || view === "flow") return null;
  const c = w.chemicals;
  const nx = c.nx;
  const ny = c.ny;
  const nz = c.nz;
  const n = nx * ny * nz;
  const values = new Float32Array(n);
  let planar = false;
  if (view === "oxygen") for (let i = 0; i < n; i++) values[i] = c.oxygen.values[i] ?? 0;
  else if (view === "co2") for (let i = 0; i < n; i++) values[i] = c.carbonDioxide.values[i] ?? 0;
  else if (view === "doc") for (let i = 0; i < n; i++) values[i] = c.doc.values[i] ?? 0;
  else if (view === "ph") for (let i = 0; i < n; i++) values[i] = c.pH[i] ?? 7;
  else if (view === "eps") for (let i = 0; i < n; i++) values[i] = c.eps.values[i] ?? 0;
  else if (SUBSTANCE_VIEWS.has(view)) {
    const field = c.anyField(substanceByView(view)?.id ?? "phosphate");
    if (field) for (let i = 0; i < n; i++) values[i] = field.values[i] ?? 0;
  }
  else if (view === "nutrient") {
    for (let i = 0; i < n; i++) {
      const nitrogen = (c.ammonium.values[i] ?? 0) + (c.nitrate.values[i] ?? 0);
      values[i] = Math.min(nitrogen, c.phosphate.values[i] ?? 0);
    }
  } else if (view === "signal") {
    for (let i = 0; i < n; i++) values[i] = (c.signalA.values[i] ?? 0) + (c.signalB.values[i] ?? 0) + (c.signalC.values[i] ?? 0);
  } else {
    const grid = fieldRaster(w);
    if (!grid) return null;
    planar = true;
    const layer = nx * ny;
    for (let k = 0; k < nz; k++) for (let i = 0; i < layer; i++) values[i + layer * k] = grid.values[i] ?? 0;
  }
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = values[i]!;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { kind: view, nx, ny, nz, values, min, max, planar };
}

/**
 * Read-only sample of the model's flow field (µm/s in world axes) at `n` points, for the 3D tracers.
 * `xy` holds x, y pairs (world units); `surface[i]` != 0 samples near the free surface, otherwise the substrate.
 * `World.flowAt` only reads fields and takes no random numbers, so calling this cannot change the model.
 */
export function flowAtMany(w: World, xy: Float32Array, surface: Uint8Array, n: number, out: Float32Array): void {
  const height = w.droplet.heightUm;
  for (let i = 0; i < n; i++) {
    const f = w.flowAt(xy[i * 2]!, xy[i * 2 + 1]!, surface[i] ? height * 0.9 : 0);
    out[i * 2] = f.x;
    out[i * 2 + 1] = f.y;
  }
}

/** Read-only "how much light does the cell get": the model's own lightAt, for the glow of photosynthesizers. */
export function lightLevelAt(w: World, x: number, y: number): number {
  return climate.lightAt(w, x, y);
}
