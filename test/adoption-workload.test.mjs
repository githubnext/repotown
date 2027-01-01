import assert from "node:assert/strict";
import test from "node:test";
import town from "../public/engine/modules/index.js";
import { aiTrustTown, arrivals } from "../public/cracktro/studies/ai-trust-town.js";
import { prepareWorkload } from "../public/cracktro/studies/adoption-workload.js";
import { defineQuality } from "../src/engine/quality.js";
import { defectLedger, produce, revise } from "../src/engine/playbooks/quality.js";
import { settings } from "../src/engine/playbooks/settings.js";

function run(adopters, changes = {}, rewrite = false) {
  const seed = 223;
  const treatment = { policy: "open", minutes: 15, developerModel: true, adopters,
    interactionStrategy: adopters ? "delegator" : "manual", horizonDays: 4,
    panel: "matched", implementation: "matched", defects: "matched", ...changes };
  const scenario = aiTrustTown(seed, treatment);
  if (rewrite) Object.assign(scenario.game.simulation.repair, {
    sigma: 0, blockingPercent: 100,
    categories: [{ kind: "architecture", weight: 100, meanMinutes: 240, category: "functional" }],
  });
  const workload = prepareWorkload(seed, scenario, treatment);
  const world = town.createWorld(scenario.data, scenario.game, { scientific: true });
  for (const { manifest, developers } of scenario.playbooks) {
    const book = structuredClone(town.playbooks.find(b => b.id === manifest));
    if (rewrite && manifest === "town.repair") book.contributes.find(row => row.rule).rule.action.policy = "rewrite";
    world.playbooks.enable(book, developers);
  }
  const submissions = Array.from({ length: 4 }, () => new Set());
  let day = 0;
  world.on("pull:built", ({ by }) => submissions[day].add(by));
  for (; day < 4; day++) workload.advance(town, world, day);
  assert.deepEqual(world.errors, []);
  const values = workload.observe(world);
  const { stats, outcomes } = world.playbooks.save();
  assert.equal(values.tasksStarted + values.unstartedTasks, workload.demand.flat().length);
  assert.equal(values.implementationClaims, stats.submissions + values.implementationsInProgress + values.cancelledImplementations);
  return { ...workload, values, submissions, outcomes };
}

test("matched task quotes and initial defect traits survive different producers and submission order", () => {
  const manual = run(0), access = run(4), nativeTimes = run(4, { implementation: "native" });
  const nativeDefects = run(4, { defects: "native" });
  assert.deepEqual(access.demand, manual.demand);
  assert.ok(manual.values.unstartedTasks > 0 && manual.values.implementationsInProgress > 0);
  assert.equal(manual.values.concurrentAuthorTasks, 1);
  assert.ok(access.values.concurrentAuthorTasks > 1);
  assert.equal(access.values.matchedImplementationClaims, access.values.implementationClaims);
  assert.equal(access.values.matchedDefectExposures, access.values.initialDefectExposures);
  assert.equal(nativeTimes.values.matchedImplementationClaims, 0);
  assert.equal(nativeDefects.values.matchedDefectExposures, 0);
  const claims = trial => new Map(trial.receipts.claims.map(row => [row.target, [row.delay, row.base]]));
  const quotes = claims(manual);
  for (const trial of [access, nativeDefects]) {
    const observed = claims(trial);
    for (const [target, quote] of quotes) assert.deepEqual(observed.get(target), quote);
  }
  assert.ok(nativeTimes.receipts.claims.some(row => row.action === "delegate" && row.base !== quotes.get(row.target)?.[1]));
  for (const trial of [access, nativeTimes]) {
    let reordered = false;
    for (const { target, pull, quality, defects } of manual.receipts.assessments) {
      const other = trial.receipts.assessments.find(row => row.target === target);
      if (other.pull !== pull && defects.length) reordered = true;
      assert.equal(other.quality, quality);
      assert.deepEqual(other.defects, defects);
    }
    assert.ok(reordered);
  }
  assert.notEqual(nativeDefects.values.initialDefects, access.values.initialDefects);
});

test("native agent hazard scales the same human count stream, not producer quality or regressions", () => {
  function assess(agent, agentHazard, defectDensity = 4) {
    const config = settings({ developers: { ada: { skills: { api: 75 } } }, repair: { defectDensity } });
    const pull = { size: 200, author: agent ? "copilot" : "mona" };
    const p = { key: "p", id: "p", episode: 1, domain: "api", regions: ["a"], revision: 0, quality: null, history: [], bugs: [],
      ...(agent ? { sponsor: "ada" } : { author: "ada" }) };
    const ctx = { config, ledger: defectLedger(), now: 0, seed: 4, model: { byId: new Map([[p.id, pull]]) },
      quality: defineQuality({ copilot: { mean: 40, spread: 0 } }), implementationStudy: { agentHazard } };
    produce(ctx, p, pull);
    const { quality, bugs } = p;
    revise(ctx, p, { id: "ada", skills: { api: 75 } }, { changedLines: 200, findings: [] });
    return { quality, bugs, regressions: p.bugs.slice(bugs.length) };
  }
  const historical = assess(true), human = assess(false);
  assert.notEqual(historical.quality, human.quality);
  assert.ok(historical.regressions.length);
  const counts = [];
  for (const ratio of [.5, 1, 2.5]) {
    const delegated = assess(true, ratio);
    assert.equal(delegated.quality, historical.quality);
    assert.deepEqual(delegated.bugs, assess(false, undefined, 4 * ratio).bugs);
    assert.deepEqual(delegated.regressions, historical.regressions);
    counts.push(delegated.bugs.length);
  }
  assert.ok(counts[0] < counts[1] && counts[1] < counts[2]);
});

test("native hazard receipts cover only delegated initial assessments", () => {
  const native = { defects: "native", agentHazard: 1 };
  const { claims, assessments } = run(4, native).receipts;
  assert.ok(assessments.some(a => a.initialHazard?.humanIntensity > 0));
  for (const { target, initialHazard } of assessments) {
    assert.equal(Boolean(initialHazard), claims.find(c => c.target === target).action === "delegate");
    if (initialHazard) assert.equal(initialHazard.intensity, initialHazard.humanIntensity);
  }
  assert.deepEqual(run(0, native).receipts, run(0, { defects: "native" }).receipts);
  assert.throws(() => run(4, { agentHazard: 1 }), /agentHazard/);
  assert.throws(() => run(4, { ...native, agentHazard: NaN }), /agentHazard/);
});

test("endogenous releases retain the common tape and add one opportunity per previous-day submitter", () => {
  for (const adopters of [0, 4]) {
    const { demand, values, submissions } = run(adopters, { panel: "endogenous", implementation: "native" });
    assert.ok(values.extraTasks > 0);
    for (const [day, rows] of demand.entries()) {
      const expected = arrivals(223, day, 2).filter(({ work }, i) => i < 4 || submissions[day - 1]?.has(work.assigneeId));
      assert.deepEqual(rows, expected.map(({ id, work }) => [id, work.assigneeId, work.domain, work.priority, ...work.regions]));
    }
  }
});

test("explicit rewrite abandonments remain separate from unfinished claims and repeat starts", () => {
  const { values, outcomes } = run(4, { implementation: "native", defects: "native", defectDensity: 30 }, true);
  assert.ok(values.abandoned > 0);
  assert.equal(values.abandoned, outcomes.filter(row => row.state === "closed").length);
  assert.ok(values.implementationClaims > values.tasksStarted);
});
