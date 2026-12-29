import assert from "node:assert/strict";
import test from "node:test";
import { audit, designPilot, monitor } from "../scripts/empirical/pilot-design.mjs";
import { analyze } from "../scripts/empirical/pilot-analysis.mjs";
import { collect, native } from "../scripts/empirical/pilot-forecast.mjs";
import { referenceOutcomes } from "../scripts/empirical/pilot-reference.mjs";
import { example, register, registryEntry, reveal, validation } from "../scripts/empirical/pilot.mjs";
import { classes } from "../scripts/empirical/receipts.mjs";

test("Phase 4 has no supported regime, even with complete batched observations", () => {
  const { supported, cells } = audit();
  assert.equal(supported.length, 0);
  assert.ok(cells.some(c => c.h === 672 && c.coverage === "complete" && c.target === "product" &&
    c.mode === "conditional" && c.status === "Abstain"));
  assert.throws(() => register({ ...example(), confirmatory: true }), /Confirmation prohibited/);
});

test("an exported pilot randomizes whole units, protects approvals and detects cross-unit exposure", () => {
  const spec = example("pairs");
  const plan = designPilot(spec);
  assert.deepEqual(designPilot(spec), plan);
  assert.notDeepEqual(designPilot({ ...spec, seed: 7 }).assignment, plan.assignment);
  assert.equal(plan.assignment.filter(r => r.sequence.every(v => v === 1)).length, 10);
  assert.throws(() => designPilot({ ...spec, authority: [] }), /authority/);
  assert.throws(() => designPilot({ ...spec, evidence: "prospective" }), /authorization/);
  assert.throws(() => designPilot({ ...spec, constraints: { ...spec.constraints, minimumApprovals: 2 } }), /constraints/);
  for (const channel of ["reviewers", "runners", "dependencies", "communication"]) {
    const s = structuredClone(spec);
    s.units[1][channel] = s.units[0][channel] = ["shared"];
    const blocked = designPilot(s);
    assert.equal(blocked.links[0].channel, channel);
    assert.ok(blocked.isolationGroups.some(g => g.includes(s.units[0].id) && g.includes(s.units[1].id)));
    const obs = referenceOutcomes(s, blocked.assignment, "benefit", 2);
    assert.equal(analyze(s, blocked, obs).estimates, null);
  }
});

test("independent potential outcomes recover ITT and reject violations in every design", () => {
  const v = validation();
  assert.deepEqual(v.results.filter(r => !r.passed), []);
  const cases = v.results.filter(r => r.generator === "queues");
  assert.ok(cases.some(c => c.scenario === "partial" && c.complier === 2 * c.observed && c.observed > 0));
  assert.ok(cases.some(c => c.design === "wedge" && c.scenario === "delayed" && c.target > 0 && c.target < 4));
  assert.ok(cases.some(c => c.design === "did" && c.scenario === "pretrend" && c.observed === null));
  assert.ok(cases.some(c => c.design === "synthetic" && c.scenario === "pretrend" && c.observed === null));
  assert.ok(cases.some(c => c.scenario === "maintenance" && c.target < 0));
});

test("weak uptake does not manufacture an adopter effect and partial monitoring cannot reveal early", () => {
  const s = { ...example("pairs"), exclusion: true, monotonicity: true };
  const plan = designPilot(s);
  const obs = referenceOutcomes(s, plan.assignment, "maintenance", 5);
  for (const r of obs.rows) r.adoption.fill(0);
  const analysis = analyze(s, plan, obs);
  assert.equal(analysis.estimates[0].product.complier, null);
  assert.ok(analysis.compliance.violations.length);
  const rows = obs.rows.map(r => ({ ...r, adoption: [0], values: Object.fromEntries(
    Object.entries(r.values).map(([k, v]) => [k, [v[0]]])) }));
  assert.equal(monitor(s, plan, rows).action, "Continue monitoring");
  assert.throws(() => analyze(s, plan, { rows, flags: [] }), /periods/);
});

test("GitHub and Actions measurement requires complete, authorized unit coverage", t => {
  const previous = process.env.REPOTOWN_STUDY_KEY;
  process.env.REPOTOWN_STUDY_KEY = "synthetic-pilot-observations";
  t.after(() => {
    if (previous === undefined) delete process.env.REPOTOWN_STUDY_KEY;
    else process.env.REPOTOWN_STUDY_KEY = previous;
  });
  const s = { ...example(), secondary: ["failed", "reviews"] };
  const at = s.origin;
  const coverage = { start: at, end: at + 24, status: "complete", types: Object.values(classes).flat() };
  const batch = { source: "github", repo: "sample/test", observedAt: at + 24, coverage: [coverage],
    jobs: [{ id: 12, created_at: at, completed_at: at + 1, conclusion: "failure" }],
    issues: [{ number: 1, created_at: at, closed_at: at + 7, state_reason: "completed" }] };
  const row = { authorized: true, classified: true, measured: true, batches: [batch], known: at + 25, adoption: [1] };
  assert.deepEqual(collect(s, row).values, { product: [1], failed: [1], reviews: [0] });
  assert.throws(() => collect(s, { ...row, authorized: false }), /contract/);
  coverage.status = "partial";
  assert.throws(() => collect(s, row), /coverage/);
});

test("CAO adoption uses native dispatch and preserves the shared worker ceiling", () => {
  const s = { model: "cao", primary: "credits", secondary: ["runnerHours"], period: 24, post: 2 };
  const policy = { policy: "capacity", reviewers: 3, every: 6, outstanding: 2, concurrency: 3, dispatches: 4 };
  const manual = native(s, { ...policy, policy: "human" }, 100, "usual");
  const campaign = native(s, policy, 100, "usual");
  assert.ok(manual.every(r => r.credits === 0));
  assert.ok(campaign.some(r => r.credits > 0));
});

test("prefix-only ABC freeze replays, retains negative results, binds reveal and reserves units", () => {
  const s = example();
  const archive = register(s);
  const { body, fingerprint } = archive;
  assert.ok(body.populations.every(p => p.fit.mixture.length && p.initial.length > 1));
  assert.ok(body.draws.some(d => d.effects[1].automated > 0));
  assert.equal(register(s).fingerprint, fingerprint);
  const { rows, flags } = referenceOutcomes(s, body.plan.assignment, "maintenance", 53, "queues");
  const data = { fingerprint, rows, flags };
  const report = reveal(JSON.parse(JSON.stringify(archive)), data);
  assert.ok(report.comparisons[0].observed.effect < 0);
  assert.ok(report.comparisons[0].bias > 0);
  assert.ok(report.reasons.includes("safety stop"));
  assert.equal(report.recommendation, null);
  assert.equal(report.mode, "exploratory");
  assert.throws(() => reveal(archive, { ...data, fingerprint: "other" }), /registration/);
  const changed = structuredClone(archive);
  changed.body.draws[0].effects[1].product++;
  assert.throws(() => reveal(changed, data), /seal/);
  const entry = registryEntry(archive, data);
  assert.equal(entry.body.replication.status, "not established");
  assert.throws(() => register(s, null, [entry]), /Cohort already used/);
});
