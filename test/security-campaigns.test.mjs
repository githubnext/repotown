import assert from "node:assert/strict";
import { test } from "node:test";
import { campaignPortfolio, securityTrial } from "../src/engine/campaign-portfolio.js";
import { traceProvenance } from "../src/engine/provenance.js";
import { securityEvidence, simulatorSnapshot } from "../scripts/empirical/security-evidence.mjs";
import fixture from "./fixtures/security-campaigns.json" with { type: "json" };
import { resolveStudy } from "../public/studies.js";
import { runTrials } from "../scripts/study.mjs";

function trial(options, months = 4) {
  const model = securityTrial(7, { ...options, trace: 1 });
  for (let i = 0; i < months; i++) model.step();
  return { ...model.read(), ...model.inspect() };
}

test("missing authorization, telemetry and CAO review mode never produce assessments", () => {
  for (const config of [{ authorization: 0 }, { telemetry: 0 }, { budget: 0 }]) {
    const row = trial(config, 2);
    assert.equal(row.assessments, 0);
    assert.equal(row.findings, 0);
    assert.equal(row.securityDebt, row.arrivals);
    assert(row.undiscovered > 0);
  }
  const model = campaignPortfolio(7, { version: 1, campaigns: [{ model: "assessment", policy: { mode: "review" } }],
    overlap: 100, trace: 1, every: 168 });
  model.step();
  assert(model.inspect().events.some(e => e.stage === "review" && e.worker === "assess"));
  assert.equal(model.read().assessments, 0);
  assert.throws(() => securityTrial(7, { pressure: "unknown" }), /pressure/);
});

test("deployment can reduce debt without verification; discovery alone cannot", () => {
  const blocked = trial({ engineers: 0 }), deployed = trial({ verifiers: 0 }), full = trial({});
  assert(blocked.assessments > 0 && blocked.repairBacklog > 0);
  assert.equal(blocked.securityDebt, blocked.arrivals);
  assert.equal(deployed.verified, 0);
  assert(deployed.unverified > 0);
  assert.equal(deployed.arrivals, blocked.arrivals);
  assert.equal(full.arrivals, full.securityDebt + full.unverified + full.verified);
  assert(full.competitorRuns > 0 && full.credits <= full.available);
  const { events } = full.security;
  const recovery = events.find(e => e.type === "verified recovery");
  const path = traceProvenance(events, recovery.id);
  assert.deepEqual(path.map(e => e.type), ["authorization requested", "authorized", "assessment", "evidence consolidated",
    "finding", "independently validated", "private disclosure", "remediation", "deployment", "independent retest", "verified recovery"]);
  assert(path[3].at > path[2].at);
  assert.equal(new Set(path.map(e => e.repo)).size, 1);
  assert.notEqual(path[7].actor, path[9].actor);
  assert.equal(path[7].campaign, "remediation");
  assert.equal(path[9].campaign, "assurance");
});

test("cloned evidence is not independent and coverage expires even after a successful engagement", () => {
  const cloned = trial({ agents: 10, sources: 1 }), diverse = trial({ agents: 10, sources: 10 });
  assert(cloned.duplicatesReported > 0);
  assert.equal(cloned.independentCoverage, 0);
  assert(diverse.independentCoverage > 0);
  const annual = trial({ interval: 52 }, 12);
  assert(annual.assessments > 0);
  assert.equal(annual.effectiveCoverage, 0);
});

test("transfers do not change physical exposure, damage or matched incident arrivals", () => {
  const insured = trial({ pressure: "systemic" }), bare = trial({ pressure: "systemic", insured: 0 });
  assert(insured.transferred > 0);
  assert.equal(bare.transferred, 0);
  assert.equal(insured.retained + insured.transferred, bare.damage);
  for (const k of ["customerExposure", "damage", "securityIncidents", "arrivals", "verified", "product"])
    assert.equal(insured[k], bare[k]);
});

test("CAO v1 projection separates missing, released, completed, authorized and verified", () => {
  assert.deepEqual(simulatorSnapshot(fixture), { considered: 1, deferred: 1, queued: 0, alerts: 1, members: 1,
    executions: 1, authorized: null, verified: null, securityDebt: null });
  assert.equal(simulatorSnapshot({ ...fixture, ledger: null }).queued, null);
  assert.equal(simulatorSnapshot({ ...fixture, ledger: fixture.ledger.slice(0, 3) }).queued, 1);
  assert.throws(() => simulatorSnapshot({ ...fixture, version: 2 }), /Unsupported/);
  assert.throws(() => simulatorSnapshot({ ...fixture, ledger: fixture.ledger.slice(1) }), /chain/);
  const { events, campaignRuns } = trial({}, 2);
  const key = "synthetic fixture only";
  const mapped = securityEvidence(events, 8 * 168, key);
  assert.equal(mapped.attempts, campaignRuns);
  assert.equal(mapped.summaries.remediated.estimate, null);
  assert.equal(mapped.summaries.accepted.observed, 0);
  assert.equal(securityEvidence(events, 0, key).attempts, 0);
  assert.doesNotMatch(JSON.stringify(mapped), /enterprise\/r|securityDebt|customerExposure/);
});

test("registered security workers match the portfolio clock and preserve paired order", async () => {
  const { design, url } = await resolveStudy({ id: "security-smoke", template: "security-campaigns",
    arms: ["Continuous", "The Annual Pen Test"], seeds: [7], steps: 2 });
  const rows = await runTrials(design, url, 1);
  assert.deepEqual(await runTrials(design, url, 2), rows);
  assert.equal(rows[0].state.customerExposure, trial({}, 2).customerExposure);
  assert.equal(rows[0].state.arrivals, rows[1].state.arrivals);
  assert(rows.every(r => Object.values(r.state).every(Number.isFinite)));
});
