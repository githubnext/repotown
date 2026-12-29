import assert from "node:assert/strict";
import test from "node:test";
import { largestCorrelatedIncident, paired } from "../scripts/monoculture.mjs";
import { runTrials } from "../scripts/study.mjs";
import { dashboard, resolveStudy } from "../public/studies.js";
import recipe from "../public/cracktro/studies/monoculture.json" with { type: "json" };
import report from "../spec/empirical/monoculture-results.json" with { type: "json" };
import { monoculture } from "../src/engine/ecosystem/monoculture.js";
import { commonCause, concentration, coverage, domains, exposureLedger, portfolioAt, tail } from "../src/engine/technology.js";
import { traceProvenance } from "../src/engine/provenance.js";

function replay(config, trace = false, seed = 7) {
  const model = monoculture(seed, config, trace);
  for (let i = 0; i < recipe.steps; i++) model.advance();
  return model;
}

test("logical diversity does not cancel shared roots; value, workload and critical exposures differ", () => {
  const a = Object.fromEntries(domains.map(key => [key, "A"]));
  const b = Object.fromEntries(domains.map(key => [key, "B"]));
  assert.equal(coverage([a, { ...a, label: "another deployment" }]), 1);
  assert.equal(coverage([a, b]), 2);
  assert.ok(coverage([a, { ...b, dataset: "A" }]) < 2);
  const ledger = exposureLedger();
  ledger.add(a, 3, true);
  ledger.add(b, 1, false);
  const { family } = ledger.report();
  assert.equal(family.critical.hhi, 1);
  assert.equal(family.value.hhi, .625);
  assert.equal(family.workload.diversity, 2);
  assert.equal(concentration([0]).hhi, null);
  assert.throws(() => concentration([-1]));
  assert.equal(tail([0, 0, 2, 8], .625).shortfall, 6);
});

test("common variance changes joint misses, not marginal reliability, including rollover shocks", () => {
  const bill = Object.fromEntries(domains.map(k => [k, k]));
  const N = 8000;
  for (const intensity of [0, 80, 100]) {
    const miss = commonCause(171, intensity, 40);
    let left = 0, right = 0, both = 0;
    for (let i = 0; i < N; i++) {
      const a = miss(bill, "org", 1 + 13 * i, `a:${i}`, i % 2 === 0);
      const b = miss(bill, "org", 1 + 13 * i, `b:${i}`, i % 2 === 0);
      left += Number(a);
      right += Number(b);
      both += Number(a && b);
    }
    for (const n of [left, right]) assert.ok(Math.abs(n / N - .2) < .02);
    if (!intensity) assert.ok(Math.abs(both / N - .04) < .01);
    else if (intensity === 100) assert.equal(both, left);
    else assert.ok(both / N > .1);
  }
});

test("a migration preserves immutable execution ancestry and pending work; decisions do not get the answer key", () => {
  const policy = { ...recipe.arms.Rebuild, budget: 12 };
  const model = replay(policy, true);
  assert.deepEqual(model.measures(), replay(policy).measures());
  const { events, decisions, path } = model.report();
  const before = portfolioAt(events, 52), after = portfolioAt(events, 104);
  assert.equal(new Set(before.map(r => r.assignments.review.family)).size, 1);
  assert.equal(new Set(after.map(r => r.assignments.review.family)).size, 4);
  assert.equal(before[0].assignments.development.version, "grove-0/model-0@4");
  const check = events.find(e => e.type === "verification");
  const sources = traceProvenance(events, check.id, "backward", "materials");
  assert.ok(sources.some(e => e.subject === "dataset:data-0"));
  assert.ok(sources.every(e => e.at <= check.at));
  assert.ok(events.some(e => e.type === "adopted"));
  assert.ok(decisions.some(d => d.outcome === "deny"));
  assert.doesNotMatch(JSON.stringify([events, decisions]), /"(latent|factor|intensity|evidenceShare|errors|mistakes)":/);
  const work = events.filter(e => e.type === "delivery");
  assert.equal(new Set(work.map(e => e.subject)).size, work.length);
  assert.ok(path.some(w => w.backlog > 0));
  for (const [i, w] of path.entries()) {
    assert.equal(w.backlog + w.delivered, w.week * 8);
    assert.ok(w.spent - (path[i - 1]?.spent ?? 0) <= 96);
  }
});

test("offline attribution counts a shared pivotal input once per escape, not mere simultaneous losses", () => {
  for (const intensity of [0, 100]) {
    const config = { stacks: 1, evidenceShare: 100, intensity };
    const model = replay(config, true);
    const { events, path } = model.report();
    const largest = largestCorrelatedIncident(events, config, 7);
    assert.ok(model.measures().escaped > 0);
    if (!intensity) assert.equal(largest.value, 0);
    else {
      assert.ok(largest.repositories > 1);
      assert.ok(largest.value <= path[largest.week - 1].loss);
    }
    assert.ok(model.measures().concurrent <= 2);
    assert.ok(model.measures().concurrent <= model.measures().peakRecovery);
  }
});

test("canary receipts can stop rollout; impossible separation defers rather than rubber-stamps critical work", () => {
  const canary = replay({ rollout: "canary", stacks: 1 }, true, 2);
  assert.ok(canary.measures().rollbacks > 0);
  const pinned = replay({ rollout: "pin" });
  assert.equal(pinned.measures().upgrades, 0);
  const guarded = replay({ strategy: "guarded", evidence: 0 });
  assert.equal(guarded.measures().backlog, 2 * 104);
  assert.ok(guarded.measures().delivered > 0);
  assert.throws(() => monoculture(1, { stacks: 0 }));
  assert.throws(() => monoculture(1, { oracle: 1 }));
});

test("matched workers reproduce observations, reject broken panels and freeze before transfer", async () => {
  const study = await resolveStudy({ id: "mono-test", template: "monoculture", seeds: [7],
    arms: [recipe.reference, "Independent"] });
  const rows = await runTrials(study.design, study.url, 2);
  for (const { arm, state } of rows) {
    const recorded = report.panel[arm].find(r => r.seed === 7);
    for (const [key, value] of Object.entries(state)) assert.equal(Number(value.toFixed(6)), recorded[key], key);
  }
  const [shared, separate] = dashboard(study, rows);
  const idx = study.entry.metrics.indexOf("effective");
  assert.ok(shared.means[idx] < separate.means[idx]);
  const reference = report.panel[recipe.reference];
  assert.throws(() => paired(reference.toReversed(), reference));
  assert.throws(() => paired(reference.slice(1), reference));
  const { training, test: unseen, scores, selected, heldOut } = report.forecast;
  assert.equal(new Set([...training, ...unseen].map(r => r.seed)).size, training.length + unseen.length);
  assert.equal(selected, scores.filter(s => s.feasible).sort((a, b) => a.shortfall - b.shortfall || a.spent - b.spent)[0].name);
  for (const row of [...scores, ...heldOut]) assert.ok(row.prediction90[0] <= row.prediction90[1]);
  for (const c of report.calibration) {
    assert.ok(c.recovery.intensity.covered);
    assert.ok(Math.abs(c.recovery.intensity.error) < 15);
    assert.ok(Math.abs(c.mixture.reduce((s, r) => s + r.weight, 0) - 1) < .0001);
  }
});
