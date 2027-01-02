import "../i18n/tsx-hook.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { World } from "../sim/world.ts";
import { CX, CY } from "../sim/world/shared.ts";
import { cellShape, shadowShape, trianglesOf } from "../view3d/cell-shapes.ts";
import { collectOrganisms, createOrgFrame, recordPoses } from "../view3d/data.ts";
import { PoseBuffer } from "../view3d/interp.ts";
import { OrganismLayer } from "../view3d/organisms.ts";
import { MAX_CRYSTALS, MAX_OIL } from "../sim/world/lake.ts";
import { speciesByName } from "../sim/world/species21.ts";
import { LivingCell } from "../view3d/xray/living-cell.ts";
import { planOf } from "../view3d/xray/plan.ts";
import { visualOf } from "../view3d/xray/visual.ts";
import { readXrayState } from "./xray-state.ts";
import { buildSample, sampleParts } from "../view3d/xray/sample.ts";
import { Workshop } from "../view3d/xray/paint.ts";
import { ATLAS, sowEntry } from "./atlas.ts";
import { bodyOf } from "./bodies.ts";
import { liveKindOf } from "./live-body.ts";
import { sleepReason, readFactors, waterState } from "./drop-env.ts";
import { applyElement, actWithTool, RESIDENTS, TOYS, touchWithToy } from "./easy-tools.ts";
import { easyCell, worldChosen } from "./easy.ts";
import { applyEnvironmentProfile } from "./environment-profiles.ts";
import { readCellDetails } from "./inspect.ts";
import { keepLakeCalm, LAKE_BRINE, LAKE_FLOOR, pinkOf, putInLake } from "./lake.ts";
import { waterNow } from "./water-colors.ts";
import { HOME_PROFILE, kindOf, kindOfProfile } from "./world-switch.ts";
import { kindOf as xrayKind } from "./xray-kind.ts";

const { WorldChoice } = await import("../components/easy/world-choice.tsx");

const DT = 1 / 30;
const lake = () => {
  const w = new World(5);
  applyEnvironmentProfile(w, "salt-lake");
  return w;
};
const halos = (w: World) => w.orgs.filter((o) => !o.dead && o.form === "halo");
const run = (w: World, seconds: number) => {
  for (let i = 0; i < seconds / DT; i++) {
    keepLakeCalm(w);
    w.step(DT);
  }
};
const fx = { splash() {} } as unknown as Parameters<typeof touchWithToy>[4];

describe("the salt lake is a drop of its own", () => {
  it("starts with brine, salt lovers, crystals and a calm sky", () => {
    const w = lake();
    assert.equal(w.brine, LAKE_BRINE);
    assert.equal(w.weather, "clear");
    assert.equal(w.crystals?.length, 3);
    assert.equal(halos(w).length, 24);
    assert.equal(kindOf(w), "lake");
    assert.equal(kindOfProfile(HOME_PROFILE.lake), "lake");
    assert.equal(kindOf(new World(1)), "water");
  });

  it("does not share its water with the pond, in either direction", () => {
    const w = lake();
    applyEnvironmentProfile(w, "glass-slide", { resetCommunity: false });
    assert.equal(w.brine, null);
    assert.equal(w.crystals, null);
    assert.equal(halos(w).length, 0, "another world starts anew even when the community was to be kept");
    applyEnvironmentProfile(w, "salt-lake", { resetCommunity: false });
    assert.equal(w.brine, LAKE_BRINE);
    assert.equal(halos(w).length, 24);
  });

  it("is a saved choice and a third card", () => {
    assert.equal(worldChosen({ getItem: () => "lake" }), true);
    const html = renderToStaticMarkup(createElement(WorldChoice, { current: "lake", onChoose() {}, onAbout() {} }));
    assert.match(html, /Солёное озеро/);
    assert.equal(html.match(/Водная капля|Капля крови|>Солёное озеро</g)!.length >= 3, true);
  });

  it("one press of rain thins the brine, and no amount of rain kills the salt lovers in two minutes", () => {
    const w = lake();
    run(w, 5);
    const before = w.salt;
    applyElement(w, "rain");
    assert.ok(w.salt < before - 0.2, `${before} -> ${w.salt}`);
    let least = w.salt;
    for (let s = 0; s < 120; s++) {
      if (s < 40) applyElement(w, "rain");
      run(w, 1);
      least = Math.min(least, w.salt);
    }
    assert.ok(least > 0.25, `salt fell to ${least}`);
    assert.ok(halos(w).length >= 6, `${halos(w).length} salt lovers`);
    assert.equal(w.weather, "clear", "a shower ends by itself");
  });

  it("rain from the model itself is cut at the floor too", () => {
    const w = lake();
    w.weather = "rain";
    w.weatherLeft = 150;
    let least = 1;
    for (let s = 0; s < 120; s++) {
      run(w, 1);
      least = Math.min(least, w.salt);
    }
    assert.ok(least > 0.25 && least >= LAKE_FLOOR - 0.1, `${least}`);
  });
});

describe("crystal and film among the toys", () => {
  it("are the eight toys", () => {
    assert.equal(TOYS.length, 8);
    assert.deepEqual(TOYS.slice(-2).map((t) => t.id), ["crystal", "oil"]);
  });

  it("a tap puts them, a stroke does not, a second tap lifts the oil", () => {
    const w = new World(3);
    const p = { x: CX, y: CY };
    assert.equal(touchWithToy(w, { kind: "toy", id: "crystal" }, p, true, fx, 0), false);
    assert.equal(touchWithToy(w, { kind: "toy", id: "crystal" }, p, false, fx, 0), true);
    assert.equal(w.crystals?.length, 1);
    assert.equal(touchWithToy(w, { kind: "toy", id: "oil" }, p, false, fx, 0), true);
    assert.equal(w.oil?.length, 1);
    assert.equal(touchWithToy(w, { kind: "toy", id: "oil" }, p, false, fx, 0), true);
    assert.equal(w.oil, null);
  });

  it("the buttons of the science panel put them apart and take the oil away", () => {
    const w = new World(3);
    putInLake(w, "crystal");
    putInLake(w, "crystal");
    assert.equal(w.crystals?.length, 2);
    assert.notDeepEqual([w.crystals![0]!.x, w.crystals![0]!.y], [w.crystals![1]!.x, w.crystals![1]!.y]);
    putInLake(w, "oil");
    assert.ok(w.oil?.length);
    putInLake(w, "no-oil");
    assert.equal(w.oil, null);
  });
});

describe("honest words of the lake", () => {
  it("the salt lover lacks salt where others are stung by it", () => {
    const w = lake();
    const d = readCellDetails(w, halos(w)[0]!.id)!;
    const dry = { ...d, physio: "active" as const, stresses: { ...d.stresses, osmotic: 0.9 } };
    assert.equal(easyCell(dry, null, w).mood.text, "Ей пресно, нужна соль");
    assert.equal(easyCell({ ...dry, form: undefined }, null, w).mood.text, "Щиплет от соли");
    assert.doesNotMatch(sleepReason({ ...d, physio: "dormant" }, { weather: "clear", salt: 0.85 }), /солёно/);
  });

  it("never advises rain against the brine, and asks for salt when it is fresh", () => {
    const w = lake();
    const salt = () => readFactors(w).find((f) => f.id === "salt")!;
    assert.equal(salt().badge, null);
    assert.equal(waterState(readFactors(w))!.text, "Крепкий рассол");
    w.salt = 0.3;
    assert.match(salt().fix!, /Кристалл соли/);
    assert.equal(waterState(readFactors(w))!.text, "Вода пресная");
    const pond = new World(2);
    pond.salt = 0.8;
    assert.match(readFactors(pond).find((f) => f.id === "salt")!.fix!, /Дождь/);
  });

  it("the water is pink while it is brine, and the film is named", () => {
    const w = lake();
    assert.ok(pinkOf(w) > 0.2);
    assert.ok(waterNow(w, true)!.some((t) => t.id === "pink"));
    w.toggleOil(CX, CY);
    assert.ok(waterNow(w, true)!.some((t) => t.id === "oil"));
    w.salt = 0.2;
    assert.equal(pinkOf(w), 0);
    assert.equal(pinkOf(new World(2)), 0);
  });
});

describe("the salt lover on the screen", () => {
  it("is a resident and an atlas entry that sows in one tap", () => {
    assert.ok(RESIDENTS.some((r) => r.id === "halo"));
    const entry = ATLAS.find((e) => e.id === "halo")!;
    const w = lake();
    const before = halos(w).length;
    assert.equal(sowEntry(w, entry, false, false).ok, true);
    assert.ok(halos(w).length > before);
    const empty = new World(1);
    assert.equal(actWithTool(empty, { kind: "resident", id: "halo" }, { x: CX, y: CY }, false), true);
    assert.equal(bodyOf(halos(empty)[0]!), "square");
    assert.equal(liveKindOf(halos(empty)[0]!), "square", "close up and on its card it is no blood cell");
    assert.equal(xrayKind(readCellDetails(empty, halos(empty)[0]!.id)!), "halo");
  });

  it("300 salt lovers with crystals and oil fit in 250 000 triangles", () => {
    const w = lake();
    w.applyLabControls({ birthCap: 520, book: false });
    const gene = speciesByName("halo")!;
    for (let i = 0; w.living() < 300; i++) w.sow(gene, CX + Math.cos(i * 2.4) * i, CY + Math.sin(i * 2.4) * i);
    for (let i = 0; i < 4; i++) putInLake(w, "crystal");
    for (let i = 0; i < 3; i++) putInLake(w, "oil");
    assert.equal(w.crystals!.length, MAX_CRYSTALS);
    assert.ok(w.oil!.length >= 1 && w.oil!.length <= MAX_OIL);
    const poses = new PoseBuffer();
    recordPoses(w, poses, 0);
    const frame = createOrgFrame();
    collectOrganisms(w, poses, 0, frame, 2);
    const layer = new OrganismLayer(1024, 48, true);
    // a crystal is a cube of twelve triangles, a spot of oil two sprites of two
    const things = 12 * MAX_CRYSTALS + 2 * 2 * MAX_OIL;
    const lamp = 6 * frame.count * trianglesOf(shadowShape());
    for (const eye of [new THREE.Vector3(0, 40, 0), new THREE.Vector3(0, 1, 0)]) {
      layer.update(frame, 0, eye);
      const bodies = layer.group.children.reduce((sum, m) => (m instanceof THREE.InstancedMesh && m.visible ? sum + m.count * trianglesOf(m.geometry) : sum), 0);
      assert.ok(bodies + lamp + things <= 250_000, `${bodies + lamp + things}`);
    }
    layer.dispose();
  });

  it("the living X-ray of a salt lover draws with every process at full strength", () => {
    const w = lake();
    const cell = halos(w)[0]!;
    const details = readCellDetails(w, cell.id)!;
    const shop = new Workshop();
    const living = new LivingCell(shop, planOf(details, "high", xrayKind(details), null));
    const v = visualOf(readXrayState(w, details)!);
    v.atp = v.ros = v.wounds = v.proteins = v.breaks = v.repairs = v.shield = 8;
    for (const pool of Object.keys(v.mrna) as (keyof typeof v.mrna)[]) v.mrna[pool] = 8;
    assert.doesNotThrow(() => living.update(v, null, null, DT, DT, false));
    shop.dispose();
  });

  it("stays within the triangles of one cell in 3D, body and X-ray", () => {
    assert.ok(trianglesOf(cellShape("square", "near")) <= 1900);
    assert.ok(trianglesOf(cellShape("square", "far")) <= 760);
    const entry = ATLAS.find((e) => e.id === "halo")!;
    const parts = sampleParts(entry.model!);
    for (const part of ["etherMembrane", "gasVesicles", "rhodopsin", "nucleoid", "ribosomes", "potassium"] as const) assert.ok(parts.includes(part), part);
    const shop = new Workshop();
    buildSample(shop, entry.model!, "high");
    let triangles = 0;
    shop.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const g = o.geometry as THREE.BufferGeometry;
      triangles += ((g.index?.count ?? g.attributes.position!.count) / 3) * (o instanceof THREE.InstancedMesh ? o.count : 1);
    });
    shop.dispose();
    assert.ok(triangles <= 156_866, `${triangles}`);
  });
});
