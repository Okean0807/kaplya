import assert from "node:assert/strict";
import { it } from "node:test";
import { readCellDetails } from "../../ui/inspect.ts";
import { kindOf } from "../../ui/xray-kind.ts";
import { makeBenchWorld } from "../bench.ts";
import { pickSubject, SUBJECTS, subjectOf } from "../bench-subject.ts";

it("the speed test finds or adds every subject", () => {
  const w = makeBenchWorld();
  for (const s of SUBJECTS) {
    const thing = pickSubject(w, s);
    if (s === "virus") assert.equal(thing?.kind, "phage");
    else if (s === "spore") assert.equal(thing?.kind, "spore");
    else if (s === "1") assert.ok(w.find(w.selectedId));
    else assert.equal(kindOf(readCellDetails(w, w.selectedId)!), s);
  }
  assert.equal(subjectOf("cat"), null);
  assert.equal(subjectOf(null), null);
});
