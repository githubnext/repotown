import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import audit from "../spec/agent-adoption-mechanisms.json" with { type: "json" };
import design from "../spec/empirical/fixtures/agent-adoption-morris-screen-v1.json" with { type: "json" };
import receipt from "../spec/empirical/fixtures/agent-adoption-qualification-v1.json" with { type: "json" };
import { resolveTreatment } from "../src/engine/adoption-treatment.js";
import { aiTrustTown } from "../public/cracktro/studies/ai-trust-town.js";

const { parameters, evidenceClasses, calibrationEligibility } = audit.parameterEvidence;

test("adoption audit separates numeric provenance from contextual sources and legal bounds", () => {
  assert.equal(new Set(parameters.map(row => row.identity)).size, 15);
  const owners = new Map(audit.mechanisms.map(row => [row.id, row.authority]));
  for (const row of parameters) {
    const id = row.identity;
    const paths = row.mechanisms.flatMap(key => owners.get(key));
    assert.ok(row.implementation.some(link => paths.includes(link.path)), `${id}: no mechanism authority`);
    assert.ok(Object.hasOwn(evidenceClasses, row.evidenceClass), id);
    assert.ok(Object.hasOwn(calibrationEligibility, row.calibrationEligibility), id);
    for (const text of [row.assumptionOrigin, row.uncertainty, row.identifiability.limitation]) {
      assert.ok(typeof text === "string" && text.trim() && text !== "unknown", id);
    }
    assert.ok(["hypothetical", "convenience assumption"].includes(row.evidenceClass), id);
    assert.equal(row.calibration, "unknown", id);
    assert.equal(row.lastValidationRevision, "unknown", id);
    assert.equal(row.plausibleRangePrior.empirical, "unknown", id);
    if (typeof row.empiricalSource === "string") assert.equal(row.empiricalSource, "unknown", id);
    else assert.ok(row.empiricalSource.referenceIds.length, id);
    if (row.identifiability.status !== "unknown") assert.ok(row.identifiability.source, id);
  }
  assert.equal(parameters.filter(row => row.evidenceClass === "hypothetical").length, 9);
  assert.equal(parameters.filter(row => row.calibrationEligibility === "fixed-input").length, 5);
  assert.equal(parameters.filter(row => row.empiricalSource !== "unknown").length, 8);
});

test("primary review joins every historical input once, with resolvable context or an explicit gap", () => {
  const { parameters: links, sources } = audit.parameterLiterature;
  const doc = readFileSync(new URL("../spec/empirical/adoption-literature.md", import.meta.url), "utf8");
  const ids = new Set(sources.map(row => row.id));
  assert.equal(ids.size, sources.length);
  assert.deepEqual(links.map(row => row.identity).sort(), parameters.map(row => row.identity).sort());
  for (const source of sources) {
    assert.equal(new URL(source.url).protocol, "https:", source.id);
    assert.ok(doc.includes(`](${source.url})`), source.id);
    for (const field of ["title", "checked", "population", "observation", "uncertainty"])
      assert.ok(source[field]?.trim(), `${source.id}: ${field}`);
  }
  for (const row of links) {
    assert.equal(row.status, row.sourceIds.length ? "context-only" : "gap", row.identity);
    assert.ok(row.applicability.trim() && row.identificationLimit.trim(), row.identity);
    for (const id of row.sourceIds) assert.ok(ids.has(id), `${row.identity}: ${id}`);
  }
  assert.deepEqual(new Set(links.flatMap(row => row.sourceIds)), ids);
});

test("research matrix covers the frozen design without attributing policy effects to parameters", () => {
  const doc = readFileSync(new URL("../spec/empirical/enterprise-calibration.md", import.meta.url), "utf8");
  const table = doc.split("| Factor | Parameter | Sensitivity |")[1].split("\n\n")[0];
  const rows = table.split("\n").slice(2)
    .map(line => line.split("|").slice(1, -1).map(column => column.trim()));
  assert.deepEqual(rows.map(([factor]) => factor), design.generator.factorOrder.map(name => `\`${name}\``));
  for (const [factor, input, sensitivity, strength, identifiability, priority] of rows) {
    const linked = parameters.filter(row => `\`${row.sensitivity.screenFactor}\`` === factor);
    if (factor === "`verificationMinutes`") {
      assert.deepEqual(linked.map(row => `\`${row.identity}\``), [input]);
    } else {
      assert.match(input, /^None \(/);
      assert.equal(linked.length, 0, factor);
    }
    const result = receipt.morris.balanced.cleanMerges.statistics[factor.slice(1, -1)];
    const effect = result.n ? result.muStar.toFixed(3) : "Unsupported";
    assert.equal(sensitivity, `${effect} (${result.n}/${design.generator.trajectories})`, factor);
    assert.ok(strength && identifiability && priority, factor);
  }
  for (const { identity, sensitivity } of parameters) {
    if (sensitivity.screenFactor) {
      assert.equal(sensitivity.screenFactor, "verificationMinutes", identity);
      assert.equal(sensitivity.status, "exploratory-synthetic", identity);
      const [path, pointer] = sensitivity.receipt.split("#");
      assert.equal(pointer, "/morris/balanced");
      assert.deepEqual(JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8")).morris.balanced,
        receipt.morris.balanced);
      assert.ok(Object.values(receipt.morris.balanced).some(outcome =>
        outcome.statistics.verificationMinutes.validTrajectories.length > 0));
    } else assert.equal(sensitivity.status, "unknown", identity);
  }
});

test("the sole direct screen input reaches the named native setting after design rounding", () => {
  const [row] = parameters.filter(row => row.sensitivity.screenFactor);
  const values = new Set(design.points.map(({ point }) => Math.round(point[row.sensitivity.screenFactor])));
  assert.ok(values.size > 1);
  for (const value of values) {
    const treatment = resolveTreatment({ mask: 1, [row.sensitivity.screenFactor]: value });
    const town = aiTrustTown(design.replication.seeds[0], treatment);
    assert.equal(row.identity.split(".").reduce((object, key) => object[key], town), value);
  }
});
