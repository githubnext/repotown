import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import recipe from "../public/cracktro/studies/monday-morning.json" with { type: "json" };
import { dashboard, resolveStudy } from "../public/studies.js";
import { runTrials } from "./study.mjs";

export async function mondayRuns(record) {
  const study = await resolveStudy("monday-morning");
  assert.deepEqual(record.seeds, study.design.seeds.map(String));
  assert.deepEqual(record.policies, policies());
  assert.equal(record.steps, study.design.steps);
  const rows = await runTrials(study.design, study.url, 2);
  dashboard(study, rows);
  return Object.fromEntries(Object.keys(record.policies).map(arm => [arm,
    rows.filter(r => r.arm === arm).map(({ seed, state }) => {
      const { mondays, ...metrics } = state;
      assert.equal(mondays.length, 10);
      for (const [index, value] of mondays.entries()) metrics[`monday${index + 1}`] = value;
      return { seed: String(seed), metrics };
    })]));
}

function policies() {
  return Object.fromEntries(Object.entries(recipe.arms).map(([arm, config]) =>
    [arm, { experiment: "monday-morning", ...config }]));
}

if (import.meta.main) {
  const { pack, saveExperiment } = await import("../src/studies/legacy-archive.mjs");
  const [, , flag, id] = process.argv;
  assert(flag === "--record" && id, "Use --record YYYY-MM-DD-slug");
  const git = (...args) => execFileSync("git", args, { cwd: import.meta.dirname, encoding: "utf8" }).trim();
  assert(!git("status", "--porcelain", "--", ".", "../src/engine", "../public/cracktro/studies", "../public/studies.json"),
    "Commit the model before recording");
  const record = { id, commit: git("rev-parse", "HEAD"), node: process.version, question: recipe.question,
    steps: recipe.steps, seeds: recipe.seeds.map(String), policies: policies(), reference: "Continuous",
    references: { "Compensatory rest": "Sunday incident" } };
  saveExperiment(pack(record, await mondayRuns(record)));
}
