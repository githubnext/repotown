import { test } from "node:test";
import assert from "node:assert/strict";
import { decisionCatalog, validateDecisionCatalog } from "../src/engine/net/decision-catalog.js";

test("the built-in decision catalog is valid and immutable", () => {
  assert.doesNotThrow(() => validateDecisionCatalog(decisionCatalog));
  assert.deepEqual(decisionCatalog.map(({ id, version }) => [id, version]), [
    ["issue.impact", 1], ["issue.readiness", 1],
  ]);
  assert.throws(() => decisionCatalog[0].options.push("MAYBE"), TypeError);
});

test("catalog rejects ambiguous bindings, versions, evidence and answers", () => {
  const copy = () => structuredClone(decisionCatalog);
  const invalid = [
    catalog => { catalog[1].id = catalog[0].id; },
    catalog => { catalog[0].version = 0; },
    catalog => { catalog[1].townbyte = catalog[0].townbyte; },
    catalog => { catalog[0].evidence.push("hiddenDefects"); },
    catalog => { catalog[0].options.pop(); },
    catalog => { catalog[0].refresh.push("future"); },
  ];
  for (const change of invalid) {
    const catalog = copy();
    change(catalog);
    assert.throws(() => validateDecisionCatalog(catalog), TypeError);
  }
});
