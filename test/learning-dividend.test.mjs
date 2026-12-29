import assert from "node:assert/strict";
import test from "node:test";
import { centralization } from "../src/engine/centralization.js";
import { learningPolicies, experienceGain } from "../src/engine/automation-learning.js";
import { maintenanceMemory } from "../src/engine/institutional-memory.js";
import { resolveStudy } from "../public/studies.js";
import { runTrials } from "../scripts/study.mjs";

const workload = { repositories: 20, frequency: 30 };
function trial(learning, options = {}, months = 24) {
  const receipts = [], model = centralization(42, { ...workload, ...options, learning }, e => receipts.push(e));
  for (let i = 0; i < months; i++) model.step();
  const result = model.read();
  assert(Object.values(result).every(Number.isFinite));
  assert.equal(result.workforce, result.product + result.manualHours + result.localHours + result.platformCapacity);
  assert.equal(result.investment + result.incorrectHours, receipts.filter(e => e.kind.startsWith("knowledge:"))
    .reduce((sum, e) => sum + e.hours, 0));
  return { ...result, events: model.inspect().knowledge.events };
}

test("disabled learning preserves every ownership field, including native migrations", () => {
  for (const strategy of ["Local", "Templates", "Reusable", "CAO", "Hybrid"]) {
    const settings = { ...workload, strategy, start: "migration", estimand: "native" };
    const original = centralization(42, settings), control = centralization(42, { ...settings, learning: { policy: "none" } });
    for (let i = 0; i < 12; i++) {
      const a = original.step(), b = control.step();
      for (const key of Object.keys(a)) assert.equal(b[key], a[key], `${strategy}/${key}`);
      assert.equal(b.investment, 0);
      assert.equal(b.applications, 0);
    }
  }
});

test("knowledge policies preserve matched service opportunities and obey transfer and novelty controls", () => {
  const ref = trial({ policy: "none" });
  for (const policy of learningPolicies.slice(1)) {
    const fresh = trial({ policy, recurrence: 0 });
    assert.equal(fresh.applications, 0);
    assert.equal(fresh.duplicates, 0);
    const local = trial({ policy, transfer: 0, diversity: 1 });
    assert.equal(local.transfers, 0);
    assert(local.validatedApplications > 0);
    for (const r of [fresh, local]) for (const key of ["demand", "attempts", "potential", "workforce"])
      assert.equal(r[key], ref[key]);
  }
});

test("retention endpoints, finite half-life and bounded learning curves", () => {
  for (const [life, strength] of [[-1, .8], [0, 0], [13, .4]]) {
    const board = maintenanceMemory(life, 1);
    board.start(0);
    const entry = { scope: "repo:1", key: "one", owner: "lead", cue: "runtime", confidence: .8, source: "documentation" };
    board.install(entry);
    board.start(13);
    assert.equal(board.strength(entry), strength);
  }
  for (const curve of ["power", "exponential", "saturating"]) {
    const gain = n => experienceGain(curve, 35, n);
    assert.equal(gain(0), 0);
    assert(gain(1) > gain(2) - gain(1) && gain(2) > gain(1) && gain(100) <= 1);
  }
  assert.equal(trial({ policy: "continuous", halfLife: 0 }).applications, 0);
  assert.throws(() => centralization(1, { learning: { transfer: 101 } }), /transfer/);
});

test("propagating unverified advice creates correlated loss and paid recovery; replay and pilots contain it", () => {
  const settings = { policy: "enterprise", trace: 1, recurrence: 100, diversity: 1, human: 0, misleading: 100,
    trust: 100, turnover: 0, canary: 0, validation: 0 };
  const bad = trial(settings), checked = trial({ ...settings, validation: 1, canary: 1 });
  assert(bad.incorrect > checked.incorrect && bad.knowledgeDowntime > checked.knowledgeDowntime);
  assert(bad.incorrectHours > 0 && bad.revoked > 0 && bad.benefit < checked.benefit);
  assert(checked.rejected > 0);
  const contradicted = bad.events.filter(e => e.type === "contradicted");
  assert(contradicted.some(e => contradicted.some(f => f.lesson === e.lesson && e.repo !== f.repo)));
  assert(bad.events.every(e => !["family", "required", "matches", "duplicate", "causal"].some(k => k in e)));
});

test("worker releases require completed paid stages and are linked to previous evidence", () => {
  const config = { policy: "continuous", trace: 1, diversity: 1, recurrence: 100, canary: 0 };
  const output = trial(config);
  const deployed = output.events.find(e => e.type === "deployed");
  assert(output.improvementHours > 0 && output.workerVersions > 0);
  const use = output.events.find(e => e.type === "applied" && e.revision);
  const release = output.events.find(e => e.type === "deployed" && e.lesson === use.lesson);
  assert.equal(use.revision, release.revision);
  assert(Number.isInteger(release.practice));
  const trail = [];
  for (let e = deployed; e; e = output.events[e.parents[0] - 1]) trail.push(e.type);
  assert.deepEqual(trail.slice(0, 8), ["deployed", "published", "deployment", "validation", "review",
    "implementation", "proposed", "resolved"]);
  assert.equal(trial({ ...config, improvement: 0 }).workerVersions, 0);
  const stalled = trial({ ...config, specialists: 1 }, { staff: 0 });
  assert(stalled.platformBacklog > 0);
  assert.equal(stalled.workerVersions, 0);
  assert.equal(stalled.improvementHours, 0);
});

test("study worker count does not change policy order or results", async () => {
  const { design, url } = await resolveStudy({ id: "matched-learning", template: "learning-dividend",
    arms: ["Local enterprise", "CAO continuous"], seeds: [7, 19] });
  assert.deepEqual(await runTrials(design, url, 1), await runTrials(design, url, 2));
});
