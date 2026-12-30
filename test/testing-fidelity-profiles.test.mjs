import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createStudiesService } from "../src/studies/api.mjs";
import { validateAndResolveStudy } from "../src/studies/definitions.mjs";
import { buildProvenanceManifest } from "../src/studies/provenance.mjs";
import { executeTrialInWorker } from "../src/studies/store.mjs";

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));
const PROFILE_FIELDS = [
  "executionPath",
  "granularity",
  "time",
  "workload",
  "resources",
  "interventions",
  "limitations",
  "basis",
];
const STUDIES = [
  { id: "testing-strategy-comparison", weeks: 16, arms: 8, distinction: /three repository defect-mix profiles/ },
  { id: "testing-automation-roi", weeks: 24, arms: 7, distinction: /suite coupling/ },
  { id: "testing-automation-saturation", weeks: 18, arms: 7, distinction: /20-week/ },
  { id: "testing-flakiness-trust", weeks: 18, arms: 6, distinction: /34%/ },
  { id: "testing-agent-independence", weeks: 16, arms: 6, distinction: /factorial/ },
  { id: "testing-organizational-maturity", weeks: 20, arms: 7, distinction: /runner capacity/ },
  { id: "testing-adaptive-allocation", weeks: 18, arms: 7, distinction: /phased regime shifts/ },
];

test("Testing Studies A–G fidelity profiles transport as discovery metadata only", async () => {
  const service = createStudiesService({ cwd: REPO_ROOT, repoRoot: REPO_ROOT });
  const recipeIds = new Set();

  for (const expected of STUDIES) {
    const definition = await service.describe(expected.id);
    const profile = definition.fidelityProfile;
    assert.ok(profile, `${expected.id} has a catalog profile`);
    assert.deepEqual(Object.keys(profile).sort(), [...PROFILE_FIELDS].sort());
    assert.match(profile.executionPath, /testing-schema\.js.*testingSimulation.*testing-study\.js/);
    assert.match(profile.granularity, /default.*retain only.*terminal.*aggregates?.*--trajectory captures per-week snapshots/i);
    assert.match(profile.time, /advances .*168-hour week.*default runs return only the terminal aggregate.*--trajectory opts into the weekly states/i);
    assert.match(profile.time, new RegExp(`${expected.weeks} (?:steps|one-week)`));
    assert.match(profile.limitations, expected.distinction);
    assert.equal(profile.basis, "spec/empirical/testing-effectiveness.md#14-experimental-study-suite-studies-ag");

    const recipe = JSON.parse(await readFile(
      new URL(`../public/cracktro/studies/${expected.id}.json`, import.meta.url),
      "utf8",
    ));
    assert.equal(recipe.steps, expected.weeks);
    assert.equal(Object.keys(recipe.arms).length, expected.arms);
    assert.equal(recipe.model, `./${expected.id}.js`);
    assert.notEqual(recipe.id, expected.id);
    assert.equal(recipeIds.has(recipe.id), false, `${expected.id} has a distinct executable recipe`);
    recipeIds.add(recipe.id);

    const listing = await service.search({ query: expected.id, details: true });
    const row = listing.studies.find(item => item.id === expected.id);
    assert.ok(row);
    assert.ok("definition" in row);
    assert.deepEqual(row.definition, definition);
    assert.deepEqual((await service.schema(expected.id))["x-repotown-study"].scientificContext.fidelityProfile, profile);
    assert.deepEqual((await service.plan(expected.id)).fidelityProfile, profile);
    assert.deepEqual((await service.estimate(expected.id)).fidelityProfile, profile);

    const variant = { id: `${expected.id}-short-profile`, template: expected.id, seeds: [7], steps: 1 };
    assert.deepEqual((await service.describe(variant)).fidelityProfile, profile);
    assert.deepEqual((await service.plan(variant)).fidelityProfile, profile);

    const resolved = (await validateAndResolveStudy(expected.id, { cwd: REPO_ROOT, repoRoot: REPO_ROOT })).resolved;
    assert.ok(resolved);
    const { fidelityProfile, ...legacyDefinition } = resolved.definition;
    assert.ok(fidelityProfile);
    const manifestArgs = {
      runId: `fidelity-${expected.id}`,
      studyDef: resolved.definition,
      spec: { template: expected.id },
      design: resolved.design,
      trialsPlan: resolved.trialsPlan,
      workerFilePath: new URL(`../public/cracktro/studies/${expected.id}.js`, import.meta.url).pathname,
      recipeFilePath: new URL(`../public/cracktro/studies/${expected.id}.json`, import.meta.url).pathname,
      repoRoot: REPO_ROOT,
    };
    const manifest = buildProvenanceManifest(manifestArgs);
    const priorShapeManifest = buildProvenanceManifest({ ...manifestArgs, studyDef: legacyDefinition });
    assert.equal(manifest.fingerprints.definitionSha256, priorShapeManifest.fingerprints.definitionSha256);
    assert.equal(Object.hasOwn(manifest, "fidelityProfile"), false);
    assert.equal(Object.hasOwn(manifest.studyMetadata ?? {}, "fidelityProfile"), false);
  }

  const recipe = JSON.parse(await readFile(
    new URL("../public/cracktro/studies/testing-strategy-comparison.json", import.meta.url),
    "utf8",
  ));
  const trial = {
    model: new URL("../public/cracktro/studies/testing-strategy-comparison.js", import.meta.url).href,
    arm: "Scripted manual",
    seed: 7,
    config: recipe.arms["Scripted manual"],
    steps: 2,
  };
  const terminal = await executeTrialInWorker(trial);
  assert.equal(terminal.state.week, 2);
  assert.equal(Object.hasOwn(terminal, "states"), false);

  const trajectory = await executeTrialInWorker({ ...trial, trajectory: true });
  assert.ok("states" in trajectory);
  assert.equal(trajectory.states.length, 2);
  assert.deepEqual(trajectory.states.at(-1), trajectory.state);
});
