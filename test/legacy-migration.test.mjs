import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { catalog, resolveStudy } from "../public/studies.js";
import entries from "../public/studies.json" with { type: "json" };
import { run, runTrials } from "../scripts/study.mjs";
import {
  archive,
  listArchiveRecords,
  load,
  loadArchiveRecord,
  show,
  showArchiveRecord,
  unpack,
  unpackArchiveRecord,
} from "../src/studies/legacy-archive.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const baselinePath = process.env.REPOTOWN_ARCHIVE_BASELINE_PATH ?? "";

const migratedIds = [
  "playbook-policies", "playbook-settings", "playbook-search", "playbook-holdout", "playbook-followup",
  "agent-delegation", "review-bonus", "waypoint-placement", "change-bursts", "quality-path",
  "developer-flow", "recovery-policy", "decomposition", "rollout-policy", "repair",
  "production", "production-feedback", "review-integration", "review-overlap", "review-routing",
  "review-assignment", "review-recipe", "review-explanation", "review-capacity",
  "silent-dependency", "phishing-overload",
];

const frozenSnapshots = {
  "developer-flow": {
    arms: ["protected", "quiet"],
    seeds: [0],
    expected: [
      {
        arm: "protected",
        seed: 0,
        config: { panel: "2026-12-16-flow-policies", policy: "protected" },
        position: { time: 1, step: 1 },
        state: {
          townSeed: "flow-panel-01",
          merges: 13,
          escaped: 3,
          cappedHours: 96.03076388888888,
          reviews: 14,
          submissions: 21,
          unreviewed: 13,
          clean: 10,
          flowPct: 46.35888888888889,
          interruptions: 53,
          recoveryHours: 14.829444444444444,
          incidents: 1,
        },
      },
      {
        arm: "quiet",
        seed: 0,
        config: { panel: "2026-12-16-flow-policies", policy: "quiet" },
        position: { time: 1, step: 1 },
        state: {
          townSeed: "flow-panel-01",
          merges: 12,
          escaped: 2,
          cappedHours: 95.97505555555554,
          reviews: 13,
          submissions: 21,
          unreviewed: 14,
          clean: 10,
          flowPct: 49.21597222222222,
          interruptions: 35,
          recoveryHours: 12.575555555555555,
          incidents: 1,
        },
      },
    ],
  },
  repair: {
    arms: ["control", "small"],
    seeds: [0],
    expected: [
      {
        arm: "control",
        seed: 0,
        config: { panel: "repair", policy: "control" },
        position: { time: 1, step: 1 },
        state: {
          townSeed: "repair-development-0",
          merges: 6,
          open: 0,
          escaped: 2,
          reviews: 8,
          submissions: 0,
          initial: 5,
          principal: 9,
          cleanMerges: 4,
          activeMinutes: 364.067,
          humanMinutes: 364.067,
          agentMinutes: 0,
        },
      },
      {
        arm: "small",
        seed: 0,
        config: { panel: "repair", policy: "small" },
        position: { time: 1, step: 1 },
        state: {
          townSeed: "repair-development-0",
          merges: 6,
          open: 0,
          escaped: 1,
          reviews: 8,
          submissions: 0,
          initial: 3,
          principal: 8,
          cleanMerges: 5,
          activeMinutes: 5.017,
          humanMinutes: 5.017,
          agentMinutes: 0,
        },
      },
    ],
  },
  production: {
    arms: ["baseline", "lowDebt"],
    seeds: [0],
    expected: [
      {
        arm: "baseline",
        seed: 0,
        config: { panel: "production", policy: "baseline" },
        position: { time: 1, step: 1 },
        state: {
          townSeed: "production-0",
          pending: 0,
          recoveryHours: 12,
          unresolved: 0,
          affected: 3,
          failed: 11880,
          incidents: 3,
          deployments: 28,
          frozenHours: 0,
          operationalHours: 15.650000000000018,
          featureHours: 154.8500000000001,
          nightPages: 2,
        },
      },
      {
        arm: "lowDebt",
        seed: 0,
        config: { panel: "production", policy: "lowDebt" },
        position: { time: 1, step: 1 },
        state: {
          townSeed: "production-0",
          pending: 0,
          recoveryHours: 8,
          unresolved: 0,
          affected: 2,
          failed: 9720,
          incidents: 2,
          deployments: 28,
          frozenHours: 0,
          operationalHours: 13.450000000000015,
          featureHours: 155.3000000000001,
          nightPages: 1,
        },
      },
    ],
  },
  "silent-dependency": {
    arms: ["ordinary", "attestation"],
    seeds: [0],
    expected: [
      {
        arm: "ordinary",
        seed: 0,
        config: { panel: "silent-dependency", policy: "ordinary" },
        position: { time: 1, step: 1 },
        state: {
          townSeed: "port-1",
          backlog: 0,
          deployments: 5,
          exposureMinutes: 2970,
          customerMinutes: 384720,
          breadth: 2,
          observedBreadth: 2,
          residual: 0,
          merged: 6,
          contained: 0,
        },
      },
      {
        arm: "attestation",
        seed: 0,
        config: { panel: "silent-dependency", policy: "attestation" },
        position: { time: 1, step: 1 },
        state: {
          townSeed: "port-1",
          backlog: 0,
          deployments: 3,
          exposureMinutes: 0,
          customerMinutes: 0,
          breadth: 0,
          observedBreadth: 0,
          residual: 0,
          merged: 2,
          contained: 1,
        },
      },
    ],
  },
  "phishing-overload": {
    arms: ["One desk", "Two desks"],
    seeds: [7],
    expected: [
      {
        arm: "One desk",
        seed: 7,
        config: { panel: "2026-12-28-phishing-overload-corrected", policy: "One desk" },
        position: { time: 1, step: 1 },
        state: {
          townSeed: "7",
          pending: 16,
          unresolved: 13,
          affected: 28,
          customerMinutes: 16893000,
          reports: 112,
          recognized: 13,
          contained: 10,
          investigatorMinutes: 5970,
          falseSuspicion: 25,
        },
      },
      {
        arm: "Two desks",
        seed: 7,
        config: { panel: "2026-12-28-phishing-overload-corrected", policy: "Two desks" },
        position: { time: 1, step: 1 },
        state: {
          townSeed: "7",
          pending: 6,
          unresolved: 11,
          affected: 28,
          customerMinutes: 9390000,
          reports: 97,
          recognized: 14,
          contained: 11,
          investigatorMinutes: 5955,
          falseSuspicion: 25,
        },
      },
    ],
  },
};

test("legacy experiment modules, inputs and archive catalog flags are retired across src, scripts and public", () => {
  for (const removed of ["scripts/experiments.mjs", "public/cracktro/studies/experiment.js", "public/engine/experiment-inputs.json"]) {
    assert(!existsSync(join(root, removed)), `Obsolete file still exists: ${removed}`);
  }
  const forbidden = /(?<![a-z0-9-])experiments\.mjs\b|(?<![a-z0-9-])experiment\.js\b|experiment-inputs\.json\b/;
  for (const folder of ["src", "scripts", "public"]) {
    const dir = join(root, folder);
    for (const file of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
      if (!/\.(?:mjs|js|json|html)$/.test(file)) continue;
      const full = join(dir, file);
      const text = readFileSync(full, "utf8");
      assert(!forbidden.test(text), `Legacy experiment reference in ${folder}/${file}`);
    }
  }
  for (const entry of entries) {
    assert(!Object.hasOwn(entry, "archive"), `Unexpected archive key on ${entry.id}`);
  }
  for (const id of migratedIds) {
    const entry = catalog.get(id);
    assert(entry, `Missing migrated study ${id}`);
    assert(typeof entry.historicalDoc === "string" && entry.historicalDoc.length > 0, `Missing historicalDoc on ${id}`);
    assert.equal(entry.exploreMode, "snapshot");
    assert.equal(entry.singleStepTrial, true);
    const recipe = JSON.parse(readFileSync(join(root, `public/cracktro/studies/${id}.json`), "utf8"));
    for (const panel of Object.values(recipe.panels ?? {})) {
      assert(!Object.hasOwn(panel, "measurements"), `Historical measurements leaked into ${id}.json`);
    }
  }
});

test("all registered studies resolve to their own dedicated ./<id>.js worker model", async () => {
  assert.deepEqual([...catalog.keys()].sort(), entries.map(({ id }) => id).sort(),
    "The catalog must contain each declared study exactly once");
  for (const id of catalog.keys()) {
    const workerPath = join(root, `public/cracktro/studies/${id}.js`);
    const recipePath = join(root, `public/cracktro/studies/${id}.json`);
    assert(existsSync(workerPath), `Missing worker ${workerPath}`);
    assert(existsSync(recipePath), `Missing recipe ${recipePath}`);
    const recipe = JSON.parse(readFileSync(recipePath, "utf8"));
    assert.equal(recipe.model, `./${id}.js`, `Wrong model for ${id}`);
    const resolved = await resolveStudy(id);
    assert.equal(resolved.design.model, `./${id}.js`);
  }
});

test("migrated studies preserve bit-for-bit trial parity and reject unknown policy overrides", async () => {
  for (const [template, { arms, seeds, expected }] of Object.entries(frozenSnapshots)) {
    const sample = await resolveStudy({ id: `parity-${template}`, template, arms, seeds });
    const rows = await runTrials(sample.design, sample.url, 1);
    assert.deepEqual(rows, expected, `Parity mismatch on ${template}`);
    const [trial] = sample.runs;
    await assert.rejects(run({ ...trial, config: { ...trial.config, policy: "missing" } }), /Unknown .* arm/i);
  }
  if (baselinePath && existsSync(baselinePath)) {
    const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
    for (const [template, expected] of Object.entries(baseline)) {
      if (Object.hasOwn(frozenSnapshots, template)) continue;
      const arms = [...new Set(expected.map(row => row.arm))];
      const seeds = [...new Set(expected.map(row => row.seed))];
      const sample = await resolveStudy({ id: `base-${template}`, template, arms, seeds });
      const rows = await runTrials(sample.design, sample.url, 1);
      assert.deepEqual(rows, expected, `Baseline parity mismatch on ${template}`);
    }
  }
});

test("legacy archive compatibility reader loads and unpacks all 64 Format v1 records", () => {
  assert.equal(archive, listArchiveRecords);
  assert.equal(load, loadArchiveRecord);
  assert.equal(unpack, unpackArchiveRecord);
  assert.equal(show, showArchiveRecord);
  const files = readdirSync(join(root, "spec/experiments")).filter(name => name.endsWith(".json")).sort();
  assert.equal(files.length, 64);
  const records = [...listArchiveRecords()];
  assert.equal(records.length, 64);
  assert.deepEqual(records.map(r => `${r.id}.json`), files);
  for (const record of records) {
    const rows = unpackArchiveRecord(record);
    assert.deepEqual(Object.keys(rows).sort(), Object.keys(record.policies).sort());
  }
  for (const id of ["2026-12-14-flow", "2026-12-21-recovery-policy", "2026-12-22-decomposition", "2026-12-26-rollout-policy", "2026-12-27-monday-morning"]) {
    const summary = showArchiveRecord(loadArchiveRecord(id));
    assert.equal(summary.id, id);
    assert(!("measurements" in summary));
  }
});
