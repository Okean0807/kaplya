import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bloodScenario } from "./blood/scenario.ts";
import { webEdges, type WebNode } from "./ecology/foodweb.ts";
import { ASSUMPTIONS } from "./validate/registry.ts";
import { PRESETS, World } from "./world.ts";
import { PARASITE_DRAIN, think } from "./world/organisms.ts";
import { presetDomain, radiusOf, type Genome, type Organism } from "./world/shared.ts";

/**
 * A078: a parasite in water pulls on its host at 0.6 of the old rate, so an outbreak presses the algae but does not clear
 * them away. In blood the old rate stays.
 */
const DT = 1 / 30;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** One parasite on one alga for one step: what the host lost and the guest got. */
function pull(w: World) {
  const put = (g: Genome): Organism => {
    const o = w.makeOrg(g, w.foundLineage(g, 1, false, null), 1, undefined, presetDomain(g));
    o.energy = 40;
    o.reduced = 1e-3;
    o.reducedN = 1.6e-4;
    o.reducedP = 3e-5;
    w.orgs.push(o);
    return o;
  };
  const host = put(PRESETS.algae!);
  const guest = put(PRESETS.parasite!);
  guest.x = host.x + host.radius;
  guest.y = host.y;
  guest.host = host.id;
  think(w, guest, DT);
  assert.equal(guest.host, host.id, "the parasite holds on");
  const full = guest.latch * (0.62 + (1 - host.armor) * 0.95) * DT;
  return { energy: (40 - host.energy) / full, carbon: (1e-3 - host.reduced) / (full * 0.000045), gain: (guest.energy - 40) / (full * 1.05), nitrogen: (1.6e-4 - host.reducedN) / 1.6e-4, phosphorus: (3e-5 - host.reducedP) / 3e-5, share: (1e-3 - host.reduced) / 1e-3 };
}
const near = (got: number, want: number, what: string) => assert.ok(Math.abs(got - want) < 1e-9, `${what}: ${got} instead of ${want}`);

describe("A078: the pull of a parasite", () => {
  it("is 0.6 of the old rate in water, for energy and matter alike", () => {
    const p = pull(new World(7));
    assert.equal(PARASITE_DRAIN, 0.6);
    for (const key of ["energy", "carbon", "gain"] as const) near(p[key], PARASITE_DRAIN, key);
    near(p.nitrogen, p.share, "nitrogen");
    near(p.phosphorus, p.share, "phosphorus");
  });

  it("is the old rate in blood", () => {
    const w = bloodScenario(1);
    assert.ok(w.blood);
    const p = pull(w);
    for (const key of ["energy", "carbon", "gain"] as const) near(p[key], 1, key);
  });

  it("is written down as an assumption", () => {
    assert.ok(ASSUMPTIONS.some((a) => a.id === "A078"));
  });
});

describe("A078: an outbreak", () => {
  it("presses the algae but does not clear them away, and the parasites live on", () => {
    const lowest: number[] = [];
    const left: number[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const w = new World(seed);
      w.orgs.length = 0;
      w.spores.length = 0;
      w["sowLine"](PRESETS.algae!, 14, 0.08);
      w["sowLine"](PRESETS.parasite!, 20, 0.04);
      const books = w.conservation();
      const count = (is: (o: Organism) => boolean) => w.orgs.filter((o) => !o.dead && is(o)).length;
      let low = Infinity;
      let fed = 0;
      for (let i = 1; i <= 80 / DT; i++) {
        w.step(DT);
        if (i % 30) continue;
        low = Math.min(low, count((o) => o.photo >= 0.5));
        fed += count((o) => o.latch > 0.5 && o.host >= 0);
      }
      for (const key of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(w.conservation()[key].residual - books[key].residual) < 1e-9, key);
      assert.ok(fed > 0, `seed ${seed}: nobody took hold`);
      lowest.push(low);
      left.push(count((o) => o.latch > 0.5));
    }
    // at the old rate: 3 algae in the worst drop, 9 on average of the 14 sown
    assert.ok(Math.min(...lowest) >= 6, `algae left: ${lowest.join(" ")}`);
    assert.ok(mean(lowest) > 11, `algae left on average: ${mean(lowest).toFixed(1)}`);
    assert.ok(left.filter((n) => n > 0).length >= 11, `parasites left: ${left.join(" ")}`);
  });
});

describe("links of the food web", () => {
  const node = (id: number, name: string): WebNode => ({ ...PRESETS[name]!, id, radius: radiusOf(PRESETS[name]!.size) });
  it("show nobody hunting what the model does not let it eat", () => {
    const eats = (a: string, b: string) => webEdges([node(1, a), node(2, b)]).some((e) => e.kind === "predation" && e.from === 1);
    assert.equal(eats("hunter", "algae"), false);
    assert.equal(eats("ambush", "spore"), false);
    assert.equal(eats("hunter", "grazer"), true);
    assert.equal(eats("jelly", "hunter"), false, "too large for this mouth");
    assert.equal(eats("grazer", "algae"), true);
  });
});
