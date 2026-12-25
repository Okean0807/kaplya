import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import { World } from "../../sim/world.ts";
import { readCellDetails } from "../../ui/inspect.ts";
import { readXrayState } from "../../ui/xray-state.ts";
import { buildCell } from "./cells.ts";
import { Workshop } from "./paint.ts";
import { partsIn, pickZone, type Zone } from "./parts.ts";
import { planOf } from "./plan.ts";
import { bodyScale, healthy, isWalled, SHRINK, storeScale, zonesNow } from "./symptoms.ts";
import { visualOf } from "./visual.ts";

const point = (part: Zone["part"], x: number, r = 0.05): Zone => ({ part, points: [new THREE.Vector3(x, 0, 0)], r });
const down = new THREE.Vector3(0, -1, 0);
const at = (zones: readonly Zone[], x: number) => pickZone(zones, new THREE.Vector3(x, 3, 0), down, 0);

describe("signs of trouble in the section", () => {
  it("a healthy cell is drawn and tapped as before", () => {
    const zones = [point("wall", 1), point("membrane", 0.9)];
    assert.equal(zonesNow(zones, healthy()), zones);
    assert.equal(bodyScale(0), 1);
    assert.equal(storeScale(1), 1);
  });

  it("salt draws the body away from a firm wall, the taps go with it", () => {
    const signs = healthy();
    signs.squeeze.value = 1;
    const zones = zonesNow([point("wall", 1), point("membrane", 0.9), point("biofilm", 1.4)], signs);
    assert.equal(at(zones, 1), "wall");
    assert.equal(at(zones, 0.9), null);
    assert.equal(at(zones, 0.9 * (1 - SHRINK)), "membrane");
    assert.equal(at(zones, 1.4), "biofilm");
    const soft = zonesNow([point("membrane", 0.9), point("flagellum", 1.2)], signs);
    assert.equal(at(soft, 1.2 * (1 - SHRINK)), "flagellum", "without a wall all of the body shrinks");
  });

  it("an empty store is smaller for a finger as well", () => {
    const signs = healthy();
    signs.stores.value = 0;
    const [z] = zonesNow([point("sapVacuole", 0, 0.2)], signs);
    assert.ok(Math.abs(z!.r - 0.2 * storeScale(0)) < 1e-9);
  });

  it("every part keeps its zone in every kind of cell under full load", () => {
    const w = new World(7);
    const signs = healthy();
    signs.squeeze.value = 1;
    signs.stores.value = 0;
    for (const domain of ["prokaryote", "eukaryote"] as const) {
      const cell = w.orgs.find((o) => o.domain === domain)!;
      const shop = new Workshop();
      buildCell(shop, planOf(readCellDetails(w, cell.id)!, "medium"));
      assert.deepEqual(partsIn(zonesNow(shop.zones, signs)), partsIn(shop.zones));
      if (domain === "prokaryote") assert.equal(isWalled(shop.zones), true);
      shop.dispose();
    }
  });

  it("poison dims the assembly of proteins, the reading keeps the number of the model", () => {
    const w = new World(7);
    const cell = w.orgs[0]!;
    cell.mol = { dna: 0, growth: 0, stress: 0, repair: 0, eps: 0, translation: 0.8 };
    cell.toxinStress = 1;
    const state = readXrayState(w, readCellDetails(w, cell.id)!)!;
    assert.equal(state.translation, 0.8);
    assert.ok(Math.abs(visualOf(state).levels.ribosome - 0.4) < 1e-9);
  });

  it("a starving cell fades and slows down, a cell with energy does not", () => {
    const w = new World(7);
    const cell = w.orgs[0]!;
    const look = (energy: number) => {
      cell.energy = energy;
      return visualOf(readXrayState(w, readCellDetails(w, cell.id)!)!);
    };
    assert.equal(look(40).signs.hunger, 0);
    assert.ok(look(13).signs.hunger > 0.3);
    assert.ok(look(3).signs.hunger > 0.8 && look(3).pace < look(40).pace * 0.6);
  });
});
