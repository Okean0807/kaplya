import { hostsBacteriophage } from "../microbial/phage.ts";
import { simGauss, simRandom } from "../physics/rng.ts";
import type { World } from "../world.ts";
import { CELL, CX, CY, GENE_KEYS } from "./shared.ts";

export function microSay(w: World, kind: string, text: string) {
  const prev = w.microClock[kind] ?? -99;
  if (w.time - prev < 16) return;
  w.microClock[kind] = w.time;
  w.note(kind, text);
  w.pushEvent(text);
}

export function containPhage(w: World, p: { x: number; y: number; vx: number; vy: number }) {
  if (w.contains(p.x, p.y, 6)) return;
  const dx = p.x - CX;
  const dy = p.y - CY;
  const d = Math.hypot(dx, dy) || 1;
  const a = Math.atan2(dy, dx);
  const max = w.membraneRadius(a) - 8;
  p.x = CX + (dx / d) * max;
  p.y = CY + (dy / d) * max;
  p.vx *= -0.4;
  p.vy *= -0.4;
}

export function tickMicrobes(w: World, dt: number) {
  const harshNoSalt = w.weather === "snow" || w.weather === "frost" || w.temp < 0.72;
  const harsh = harshNoSalt || w.salt > 0.62 || (w.weather === "drought" && w.salt > 0.4);
  const foot = w.geometry.footprintRadiusWorld;
  const height = w.geometry.heightUm;
  w.microbes.tick({
    dt,
    orgs: w.orgs,
    harsh,
    harshNoSalt,
    volumeUl: w.geometry.volumeUl,
    signals: [w.chemicals.signalA, w.chemicals.signalB, w.chemicals.signalC],
    sampleSignal: (o) => {
      const uv = w.chemicals.coords(o.x, o.y, o.z, CX, CY, foot, height);
      return [
        w.chemicals.signalA.sample(uv.u, uv.v, uv.w),
        w.chemicals.signalB.sample(uv.u, uv.v, uv.w),
        w.chemicals.signalC.sample(uv.u, uv.v, uv.w),
      ];
    },
    sampleUv: (o) => w.chemicals.coords(o.x, o.y, o.z, CX, CY, foot, height),
    cells: w.chemicals.cells(),
    heightUm: height,
    cellSize: CELL,
    epsAt: (x, y) => {
      const uv = w.chemicals.coords(x, y, 0, CX, CY, foot, height);
      return w.chemicals.eps.sample(uv.u, uv.v, uv.w);
    },
    rng: { next: () => simRandom(), gauss: () => simGauss() },
    flow: (x, y) => w.flowAt(x, y),
    kill: (o) => {
      const host = w.orgs.find((body) => body.id === o.id);
      if (host) w.kill(host, false, "lysis");
    },
    transduce: (host, locus, alleleValue) => {
      const key = GENE_KEYS[locus];
      if (!key) return;
      const body = w.orgs.find((n) => n.id === host.id);
      if (!body || !hostsBacteriophage(body.domain)) return;
      w.collect(host.x, host.y, 40, w.near);
      const neighbor = w.near.find((n) => n.id !== host.id && !n.dead && hostsBacteriophage(n.domain));
      if (!neighbor) return;
      w.integrate(neighbor, key, alleleValue, body.lineage, body.hue, "transduce", key);
    },
    say: (kind, text) => microSay(w, kind, text),
  });
  for (const p of w.microbes.phages) containPhage(w, p);
}
