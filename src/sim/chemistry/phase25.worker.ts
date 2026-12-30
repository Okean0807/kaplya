import { parentPort, workerData } from "node:worker_threads";
import { CX, CY, World } from "../world.ts";

/** What phase25.test.ts counts over many drops; the drops do not depend on each other, so several threads share them. */
export type EdgeCount = { drops: number; spores: number; low: number; edge: number; edgeLow: number; way: number };

const DT = 1 / 30;
const lower = (x: number, y: number) => {
  const a = Math.atan2(y - CY, x - CX);
  return a > Math.PI / 4 && a <= (3 * Math.PI) / 4;
};

const n: EdgeCount = { drops: 0, spores: 0, low: 0, edge: 0, edgeLow: 0, way: 0 };
for (const seed of workerData as number[]) {
  const w = new World(seed);
  // a still lamp in the middle, as in the test
  w.orbit = false;
  w.light.x = CX;
  w.light.y = CY;
  for (let i = 1; i <= 90 / DT; i++) {
    w.step(DT);
    if (i % 30 || i < 30 / DT) continue;
    for (const s of w.spores) {
      n.spores++;
      if (lower(s.x, s.y)) n.low++;
      n.way += (s.y - CY) / w.membraneRadius(Math.PI / 2);
    }
    for (const o of w.orgs) {
      if (o.dead || Math.hypot(o.x - CX, o.y - CY) < w.membraneRadius(Math.atan2(o.y - CY, o.x - CX)) * 0.8) continue;
      n.edge++;
      if (lower(o.x, o.y)) n.edgeLow++;
    }
  }
  n.drops++;
}
parentPort!.postMessage(n);
