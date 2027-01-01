import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import audit from "../spec/agent-adoption-mechanisms.json" with { type: "json" };
import evidence from "../spec/empirical/testing-evidence.json" with { type: "json" };
import developerEvidence from "../spec/empirical/developer-behavior-evidence.json" with { type: "json" };
import { aiTrustTown } from "../public/cracktro/studies/ai-trust-town.js";
import { STARTERS } from "../src/engine/playbooks/manifest.js";
import { developer, settings, STEERING } from "../src/engine/playbooks/settings.js";
import { trustSettings } from "../src/engine/playbooks/ai-trust.js";
import { testingSettings } from "../src/engine/playbooks/testing.js";
import { createTestAsset } from "../src/engine/testing-model.js";

const inventory = audit.parameterEvidence;
const source = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const defaults = new Map(inventory.parameters.map(row => [row.identity, row.default.value]));

test("parameter evidence retains source ownership, scoped unknowns and the historical mechanism audit", () => {
  assert.match(inventory.sourceRevision, /^[a-f\d]{40}$/);
  assert.equal(new Set(inventory.parameters.map(row => row.identity)).size, inventory.parameters.length);
  const required = ["identity", "implementation", "units", "default", "population", "empiricalSource",
    "plausibleRangePrior", "correlations", "evidenceStrength", "calibration", "identifiability",
    "sensitivity", "lastValidationRevision"];
  const mechanisms = new Set(audit.mechanisms.map(row => row.id));
  const references = new Map([
    ["spec/empirical/testing-evidence.json", new Set(evidence.references.map(row => row.id))],
    ["spec/empirical/developer-behavior-evidence.json", new Set(developerEvidence.references.map(row => row.id))],
  ]);
  for (const row of inventory.parameters) {
    for (const field of required) assert.ok(row[field] != null && row[field] !== "", `${row.identity}: ${field}`);
    assert.ok(row.default.scope && row.population && row.implementation.length && row.mechanisms.length);
    for (const id of row.mechanisms) assert.ok(mechanisms.has(id), `${row.identity}: unknown mechanism ${id}`);
    for (const link of row.implementation) {
      assert.ok(!link.path.startsWith("/") && !link.path.split("/").includes(".."));
      assert.ok(source(link.path).includes(link.symbol), `${row.identity}: missing owner ${link.symbol}`);
    }
    assert.equal(row.plausibleRangePrior.empirical, "unknown");
    assert.equal(row.correlations.status, "unknown");
    assert.equal(row.lastValidationRevision, "unknown");
    if (typeof row.empiricalSource === "string") {
      assert.equal(row.empiricalSource, "unknown");
    } else {
      assert.ok(references.has(row.empiricalSource.path));
      assert.match(row.empiricalSource.applicability, /no estimate/);
      for (const id of row.empiricalSource.referenceIds) assert.ok(references.get(row.empiricalSource.path).has(id));
    }
  }
  assert.equal(audit.mechanisms.length, audit.audit.counts.mechanisms);
  for (const [kind, count] of Object.entries(audit.audit.counts))
    if (kind !== "mechanisms") assert.equal(audit.mechanisms.filter(row => row.class === kind).length, count);
  assert.ok(audit.scientificDiscrepancies.every(row => row.status === "unresolved"));
});

test("recorded defaults match native owners without substituting study overrides or empirical priors", () => {
  for (const [action, field] of [["code", "workHours"], ["delegate", "workMinutes"], ["review", "workHours"]]) {
    const model = STARTERS.find(row => row.id === `town.${action}`).contributes.find(row => row.rule).rule.model;
    assert.deepEqual(defaults.get(`rule.model.${field}/${action}`), model[field]);
  }
  const config = settings();
  const person = developer(config, "ada");
  const native = [
    ["game.simulation.delegationSpeedPercent", config.delegationSpeedPercent],
    ["developers.sessionLimit", person.sessionLimit],
    ["developers.supervisionCapacity", person.supervisionCapacity],
    ["STEERING", STEERING],
    ["game.simulation.aiTrust.verificationMinutes", trustSettings({}).verificationMinutes],
    ["game.simulation.repair.defectDensity", config.repair.defectDensity],
    ["game.simulation.testing.hourlyEngineeringCost", testingSettings().hourlyEngineeringCost],
    ["game.simulation.testing.runnerCostPerMinute", testingSettings().runnerCostPerMinute],
  ];
  for (const [id, value] of native) assert.deepEqual(defaults.get(id), value, id);
  const oracle = defaults.get("TestAsset.oracleQuality/createTestAsset");
  assert.ok(oracle && typeof oracle === "object" && !Array.isArray(oracle) &&
    "other" in oracle && "generated-assertions" in oracle);
  assert.equal(oracle.other, createTestAsset().oracleQuality);
  assert.equal(oracle["generated-assertions"], createTestAsset({ strategy: "ai-generated" }).oracleQuality);
  const town = aiTrustTown(7, { policy: "open" });
  assert.equal(defaults.get("game.quality.copilot.mean/aiTrustTown"), town.game.quality.copilot.mean);
  assert.notEqual(town.game.simulation.developers.ada.sessionLimit, defaults.get("developers.sessionLimit"));
  assert.notEqual(town.game.simulation.repair.defectDensity, defaults.get("game.simulation.repair.defectDensity"));
  assert.notEqual(town.game.simulation.aiTrust.verificationMinutes,
    defaults.get("game.simulation.aiTrust.verificationMinutes"));
  const economics = source("public/cracktro/studies/adoption-economics.js");
  for (const field of ["usdPerMillionTokenEquivalents", "cleanMergeValueUsd"])
    assert.ok(economics.includes(`${field}: ${defaults.get(`adoptionEconomics.${field}`)}`));
});
