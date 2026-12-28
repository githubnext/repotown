import assert from "node:assert/strict";
import { test } from "node:test";
import { securityMarketplace } from "../src/engine/ecosystem/security-marketplace.js";
import { resolveStudy } from "../public/studies.js";
import { run } from "../scripts/study.mjs";
import { summarize } from "../scripts/security-marketplace.mjs";

function finish(config, seed = 7) {
  const m = securityMarketplace(seed, config);
  for (let day = 1; day <= 30; day++) m.advance();
  return m;
}

test("market separates private reports from matched intake and accounts for all customer-days", () => {
  const control = finish({}).evaluate();
  const market = securityMarketplace(7, { program: "hybrid", sponsors: 2 });
  market.advance();
  const desk = market.deskView();
  assert.ok(desk.cases.length && desk.metrics.pending);
  assert.doesNotMatch(JSON.stringify(desk), /visibility|undiscovered|unseen|introduced|customerDays|condition|parents/);
  assert.throws(() => market.evaluate(), /completed/);
  desk.cases.length = 0;
  assert.ok(market.deskView().cases.length);
  for (let i = 1; i < 30; i++) market.advance();
  assert.throws(() => market.advance(), /horizon/);
  const result = market.evaluate();
  const intake = r => r.conditions.filter(c => !c.regression).map(({ stage, case: report, attempts, ...traits }) => traits);
  assert.deepEqual(intake(control), intake(result));
  for (const r of [control, result]) {
    const noRepairs = intake(r).reduce((n, c) => n + (31 - c.day) * c.users.reduce((a, b) => a + b), 0);
    assert.equal(r.metrics.customerDays + r.metrics.ecosystemBenefit, noRepairs);
    assert.equal(r.metrics.privateBenefit + r.metrics.externality, r.metrics.ecosystemBenefit);
  }
});

test("an independently verified recovery follows retest, production and every downstream adoption", () => {
  const market = finish({ program: "hybrid", sponsors: 2 });
  const { events, conditions, metrics } = market.evaluate();
  const recovered = events.filter(e => e.type === "verified");
  assert.equal(recovered.length, metrics.verified);
  assert.ok(metrics.incomplete && metrics.regressions && metrics.duplicates && metrics.invalid);
  assert.ok(conditions.some(c => c.stage === "adoptionDays"));
  assert.ok(recovered.some(r => r.parents.length === 3));
  for (const r of recovered) {
    const c = conditions.find(row => row.case === r.subject);
    assert.equal(r.parents.length, c.users.filter(Boolean).length);
    for (const id of r.parents) {
      const adoption = events[id - 1], deployment = events[adoption.parents[0] - 1];
      assert.equal(adoption.type, "adopted");
      assert.equal(deployment.type, "deployed");
      assert.equal(events[deployment.parents[0] - 1].type, "retested");
      if (c.project === 2) assert.ok(deployment.at < adoption.at);
    }
  }
  const advisory = market.deskView().cases.find(c => c.cveState === "published");
  assert.match(advisory.cve, /^CVE-2026-\d{5}$/);
  assert.ok(advisory.trace.find(e => e.type === "CVE assigned").day >=
    advisory.trace.find(e => e.type === "prioritized").day + 3);
});

test("limited scope, delayed awards and duplicate reports cannot overspend a cost center", () => {
  assert.throws(() => securityMarketplace(7, { sponsors: 2, budget: 20 }), /Pooled/);
  assert.throws(() => securityMarketplace(7, { scope: "unknown" }), /scope/);
  const market = finish({ program: "fixed", budget: 18, reward: 6, scope: "application",
    delay: 30, disclosure: "private" });
  const { metrics: m, projects, cases } = market.deskView();
  assert.equal(m.spent, 0);
  assert.equal(m.committed, 18);
  assert.ok(m.duplicates);
  assert.ok(projects.slice(1).every(p => !p.effort));
  assert.ok(cases.every(c => c.state !== "published" && !c.cve && c.trace.filter(e => e.type === "award").length <= 1));
  const pooled = finish({ program: "hybrid", sponsors: 2, agents: 1, engineers: 1 }).deskView();
  for (const center of [...pooled.centers, pooled.pool]) assert.ok(center.actual + center.committed <= center.funding);
  assert.equal(pooled.metrics.spent, pooled.centers.reduce((n, c) => n + c.actual, 0));
});

test("registered market observations reproduce the worker; missing or duplicated pairs are rejected", async () => {
  const { runs } = await resolveStudy("security-marketplace");
  const rows = runs.map(({ arm, config, seed, steps }) => ({ arm, seed, config, position: { step: steps },
    state: finish(config, seed).measures() }));
  const sample = runs.findIndex(r => r.arm === "Shared" && r.seed === 7);
  assert.deepEqual((await run(runs[sample])).state, rows[sample].state);
  const { default: saved } = await import("../spec/empirical/market-observations.json", { with: { type: "json" } });
  assert.deepEqual(await summarize(rows.reverse()), saved);
  await assert.rejects(summarize([...rows.slice(1), rows.at(-1)]), /Missing/);
});
