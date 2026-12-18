import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import evidence from "../spec/empirical/evidence.json" with { type: "json" };

const base = new URL("../spec/empirical/", import.meta.url);
const read = path => readFileSync(new URL(path, base), "utf8");

function resolve(reference) {
  const [file, pointer] = reference.split("#/");
  const value = pointer.split("/").reduce((row, key) => row[key], JSON.parse(read(file)));
  assert.notEqual(value, undefined, reference);
  return value;
}

test("ODD records identify mechanisms and distinguish assumptions from estimates", () => {
  const { study, parameters, submodels } = evidence;
  const odd = read("odd.md");
  for (const path of [study.collector, study.observations, study.runner, study.benchmark, study.estimator, study.validator]) {
    assert.ok(read(path));
  }
  for (const field of ["method", "limitations", "observationWindow", "uncertainty"]) assert.ok(study[field].trim());
  for (const [id, record] of Object.entries({ ...parameters, ...submodels })) {
    assert.ok(odd.includes(`\`${id}\``), id);
    assert.ok(["measured", "inferred", "assumed", "pedagogical"].includes(record.status), id);
    for (const field of ["method", "limitations", "uncertainty"]) assert.ok(record[field].trim(), id);
    if ("model" in record) assert.ok(Object.hasOwn(submodels, record.model), id);
    else assert.ok(read(record.source) && read(record.implementation), id);
  }
  assert.deepEqual(Object.keys(submodels).sort(), ["ci", "coding", "community", "merge", "review"]);
});

test("evidence resolves to the frozen recipe, fitted ranges and held-out results", () => {
  const { study, parameters } = evidence;
  assert.ok(resolve(study.source).trim());
  assert.ok(Number.isFinite(Date.parse(resolve(study.collected))));
  const windows = resolve(study.population);
  assert.ok(windows.every(row => row.repo && Date.parse(row.start) < Date.parse(row.end)));
  assert.ok(windows.some(row => row.split === "training"));
  const heldOut = windows.filter(row => row.split === "validation");
  assert.ok(heldOut.length);
  const validation = resolve(study.validation);
  const design = resolve(study.design);
  assert.equal(validation.length, heldOut.length);
  for (const { repo, start } of heldOut) {
    const result = validation.find(row => row.repo === repo && row.start === start);
    const scores = result.scores.filter(row => row.arm === study.validationArm);
    assert.deepEqual(scores.map(row => row.seed).sort(), [...design.testSeeds].sort());
    assert.ok(scores.every(row => Number.isFinite(row.loss)));
  }
  const fit = resolve(study.calibration);
  assert.deepEqual(fit.parameters, JSON.parse(read("recipe.json")).parameters);
  assert.deepEqual(Object.keys(parameters).sort(), Object.keys(fit.parameters).sort());
  for (const [id, record] of Object.entries(parameters)) {
    const estimate = resolve(record.estimate);
    const range = resolve(record.uncertainty);
    assert.equal(estimate, fit.parameters[id], id);
    assert.deepEqual(range, fit.uncertainty.ranges[id], id);
    assert.ok(range[0] <= estimate && estimate <= range[1], id);
  }
});
