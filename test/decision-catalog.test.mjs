import { test } from "node:test";
import assert from "node:assert/strict";
import { decisionCatalog, decisionCatalogDocumentation, validateDecisionCatalog } from "../src/engine/net/decision-catalog.js";

test("the built-in decision catalog is valid and immutable", () => {
  assert.doesNotThrow(() => validateDecisionCatalog(decisionCatalog));
  assert.deepEqual(decisionCatalog.slice(0, 2).map(({ id, version }) => [id, version]), [
    ["issue.impact", 1], ["issue.readiness", 1],
  ]);
  assert.equal(decisionCatalog.filter(d => d.visibility === "public").length, 18);
  assert.ok(decisionCatalog.some(d => d.id === "npc.verify" && d.visibility === "private"));
  assert.throws(() => decisionCatalog[0].options.push("MAYBE"), TypeError);
  assert.match(decisionCatalogDocumentation(), /issue\.agent-suitability \(v1\)/);
});

test("catalog rejects ambiguous bindings, versions, evidence and answers", () => {
  const copy = () => structuredClone(decisionCatalog);
  const invalid = [
    catalog => { catalog[1].id = catalog[0].id; },
    catalog => { catalog[0].version = 0; },
    catalog => { catalog[1].townbyte = catalog[0].townbyte; },
    catalog => { catalog[0].evidence.push("hiddenDefects"); },
    catalog => { catalog[0].required.push("hiddenDefects"); },
    catalog => { catalog[0].options.pop(); },
    catalog => { catalog[0].refresh.push("future"); },
    catalog => { catalog[0].priority = 101; },
  ];
  for (const change of invalid) {
    const catalog = copy();
    change(catalog);
    assert.throws(() => validateDecisionCatalog(catalog), TypeError);
  }
});
