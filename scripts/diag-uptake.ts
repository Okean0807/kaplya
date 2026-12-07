// node --experimental-strip-types scripts/diag-uptake.ts [out.json]
// Phase 12: uptake rate against concentration for DOC and glucose, one scavenger, everything else in excess.
import { writeFileSync } from "node:fs";
import { relativeMonod } from "../src/sim/chemistry/rates.ts";
import { GLUCOSE_HALF, GLUCOSE_REF, GLUCOSE_VMAX_RATIO } from "../src/sim/chemistry/phase11.ts";
import { uptakeCapacity, uptakeFactor } from "../src/sim/ecology/trophic.ts";
import { PRESETS } from "../src/sim/world.ts";

const g = PRESETS.scavenger!;
const lin = (c: number) => c; // factor (1): linear multiplier m.doc / m.glucose
const doc = (c: number) => lin(c) * Math.min(1.5, relativeMonod(c, 0.08, 0.24)) * uptakeFactor(g, c, 0.24);
const glu = (c: number) => lin(c) * Math.min(1.5, relativeMonod(c, GLUCOSE_HALF, GLUCOSE_REF)) * GLUCOSE_VMAX_RATIO * uptakeFactor(g, c, 0.24);
const gluFixed = (c: number) => GLUCOSE_REF * relativeMonod(c, GLUCOSE_HALF, GLUCOSE_REF) * GLUCOSE_VMAX_RATIO * uptakeCapacity(g);
const pure = (k: number, vmaxRatio: number) => (c: number) => (vmaxRatio * c) / (k + c);
const cs: number[] = [];
for (let i = 0; i <= 60; i++) cs.push(0.002 * Math.pow(500, i / 60));
const order = (f: (c: number) => number, c: number) => Math.log(f(c * 1.1) / f(c)) / Math.log(1.1);
const out = {
  concentration: cs,
  doc: cs.map(doc),
  glucose: cs.map(glu),
  glucoseFixed: cs.map(gluFixed),
  orderAt: [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5].map((c) => ({ c, doc: order(doc, c), glucose: order(glu, c), glucoseFixed: order(gluFixed, c) })),
  ratioGlucoseOverDoc: [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5].map((c) => ({ c, ratio: glu(c) / doc(c) })),
  kHalfOfValueAt1: { doc: cs.find((c) => doc(c) >= doc(1) / 2), glucose: cs.find((c) => glu(c) >= glu(1) / 2), glucoseFixed: cs.find((c) => gluFixed(c) >= gluFixed(1) / 2) },
  intendedMonod: { docHalf: 0.08, glucoseHalf: GLUCOSE_HALF, f: cs.map(pure(0.08, 1)).length },
};
console.log(JSON.stringify({ orderAt: out.orderAt, ratioGlucoseOverDoc: out.ratioGlucoseOverDoc, kHalfOfValueAt1: out.kHalfOfValueAt1 }, null, 1));
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(out));
