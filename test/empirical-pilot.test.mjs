import assert from "node:assert/strict";
import test from "node:test";
import { audit, designPilot, monitor } from "../scripts/empirical/pilot-design.mjs";
import { analyze } from "../scripts/empirical/pilot-analysis.mjs";
import { collect, native, policyPeriods } from "../scripts/empirical/pilot-forecast.mjs";
import { pilotEvidence } from "../scripts/empirical/pilot-evidence.mjs";
import { digest } from "../scripts/empirical/enterprise-validation.mjs";
import { referenceOutcomes } from "../scripts/empirical/pilot-reference.mjs";
import { referenceCohort } from "../scripts/empirical/predictive-reference.mjs";
import { example, register, registryEntry, reveal, validation } from "../scripts/empirical/pilot.mjs";
import { classes } from "../scripts/empirical/receipts.mjs";

test("Phase 4 has no supported regime, even with complete batched observations", () => {
  const { supported, cells } = audit();
  assert.equal(supported.length, 0);
  assert.ok(cells.some(c => c.h === 672 && c.coverage === "complete" && c.target === "product" &&
    c.mode === "conditional" && c.status === "Abstain"));
  assert.throws(() => register({ ...example(), confirmatory: true }), /Confirmation prohibited/);
});

test("forecast evidence retains source limitations, exact assessments and disagreements without borrowing", () => {
  const { fingerprint: calibration, limitations } = audit();
  const population = { stratum: "steady", archetype: "multi-repository", scope: "enterprise",
    coverage: "complete", regime: "batched" };
  const assessment = (target, status, extra = {}) => ({ ...population, target, status,
    h: 168, mode: "generated", category: "forecast", reasons: [`${target} ${status}`], ...extra });
  const body = { protocol: "prospective-intervention-v1", calibration, s: { primary: "product",
    secondary: ["effort", "reviews"], safety: [{ metric: "effort" }], period: 24, post: 7,
    model: "portfolio", evidence: "simulated" }, populations: [population],
  assessments: [assessment("product", "Supported"), assessment("product", "Abstain"),
    assessment("effort", "Unsupported"), assessment("reviews", "Supported", { h: 24 })] };
  const seal = b => ({ body: b, fingerprint: digest(b) });
  const evidence = pilotEvidence(seal(body));
  assert.equal(evidence.claimScope, "unestablished");
  assert.equal(evidence.declaredEvidence, "simulated");
  assert.equal(evidence.source.binding, "unverified");
  assert.deepEqual(evidence.source.limitations, limitations);
  assert.deepEqual(evidence.outcomes.product.sourceLimitations, limitations);
  assert.deepEqual(evidence.outcomes.product.strata[0].assessments, body.assessments.slice(0, 2));
  assert.equal(evidence.outcomes.product.disagreement, true);
  assert.equal(evidence.outcomes.product.state, "inconclusive");
  assert.equal(evidence.outcomes.effort.state, "inconclusive");
  assert.equal(evidence.outcomes.reviews.state, "inconclusive");
  assert.deepEqual(evidence.outcomes.reviews.strata[0].assessments, []);
  assert.deepEqual(evidence.rankingInputs, ["product", "effort"]);
  const supported = { ...body, assessments: [assessment("product", "Supported")] };
  const forged = pilotEvidence(seal(supported));
  assert.equal(forged.outcomes.product.state, "inconclusive");
  assert.equal(forged.outcomes.product.strata[0].assessments[0].status, "Supported");
  assert.ok(forged.limitations.includes("Archive assessments and calibration linkage are unverified"));
  assert.equal(pilotEvidence(seal({ ...supported, calibration: "unknown" })).outcomes.product.state, "inconclusive");
  assert.equal(pilotEvidence(seal({ ...supported, s: { ...body.s, model: "cao" } })).outcomes.product.state, "inconclusive");
  assert.throws(() => pilotEvidence({ body, fingerprint: "changed" }), /seal/);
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

test("observational comparisons require observed donor and onset histories; randomized ITT does not", () => {
  for (const design of ["did", "synthetic", "pairs"]) {
    const s = example(design), plan = designPilot(s);
    const obs = referenceOutcomes(s, plan.assignment, "benefit", 2);
    for (const r of obs.rows) r.adoption.fill(1);
    const a = analyze(s, plan, obs);
    if (design === "pairs") {
      assert.equal(a.status, "estimated");
      assert.equal(a.estimates[0].product.firstStage, 0);
    } else {
      assert.equal(a.estimates, null);
      assert.match(a.reasons.join(), /donor status/);
    }
  }
});

test("synthetic contrasts never borrow a later-treated unit as a weighted donor", () => {
  const s = example("synthetic");
  s.units.forEach((u, i) => Object.assign(u, i % 3 === 1 ? { start: 2 } : i % 3 === 2 ? { weight: 1 } : {}));
  const plan = designPilot(s);
  const obs = referenceOutcomes(s, plan.assignment, "benefit", 2);
  const result = analyze(s, plan, obs);
  assert.equal(result.status, "conditional");
  assert.deepEqual(result.estimates[0].product.cohorts, { 0: 4, 2: 4 });
  obs.rows.find(r => r.adoption[2] && !r.adoption[1]).adoption[1] = .5;
  assert.equal(analyze(s, plan, obs).estimates, null);
});

test("switchback forecasts match contemporaneous contrasts and detect residual queue effects", () => {
  const s = { ...example("switchback"), secondary: [], safety: [{ metric: "product", maximum: 100 }] };
  const plan = designPilot(s);
  const simulate = sequence => sequence.map((v, t) => ({ product: 10 + v * 4 + (t >= 3 && sequence[0] ? 3 : 0) }));
  const { paths, residualCarryover } = policyPeriods(s, plan, "steady", simulate);
  const rows = plan.assignment.map(({ id, sequence }) => ({ id, adoption: sequence,
    values: { product: simulate(sequence).map(r => r.product) } }));
  const observed = analyze(s, plan, { rows, flags: [] }).estimates[0].product;
  assert.ok(residualCarryover);
  assert.equal(paths[0][0].product, 11.8);
  assert.ok(Math.abs(paths[1][0].product - paths[0][0].product - observed.effect) < 1e-10);
});

test("reference effects follow the policy, not its position in the manifest", () => {
  const s = example();
  const plan = designPilot(s);
  for (const generator of ["constant", "queues"]) {
    const truth = spec => referenceOutcomes(spec, plan.assignment, "maintenance", 7, generator).truth;
    const original = truth(s);
    const swapped = truth({ ...s, alternatives: s.alternatives.toReversed() });
    const duplicate = truth({ ...s, alternatives: [s.alternatives[0], { ...s.alternatives[0], id: "copy" }] });
    const deltas = (rows, arm) => rows.filter(r => r.arm === arm).map(r => r.delta);
    assert.deepEqual(deltas(original, 1), deltas(swapped, 2));
    assert.deepEqual(deltas(duplicate, 1), deltas(duplicate, 2));
    assert.notDeepEqual(deltas(original, 1), deltas(original, 2));
  }
});

function studyKey(t) {
  const previous = process.env.REPOTOWN_STUDY_KEY;
  process.env.REPOTOWN_STUDY_KEY = "synthetic-pilot-observations";
  t.after(() => {
    if (previous === undefined) delete process.env.REPOTOWN_STUDY_KEY;
    else process.env.REPOTOWN_STUDY_KEY = previous;
  });
}

test("GitHub and Actions measurement requires complete, authorized unit coverage", t => {
  studyKey(t);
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

test("native rework seconds and failed campaigns cannot be replaced by unrelated receipt counters", t => {
  studyKey(t);
  const coverage = { start: 0, end: 24, status: "complete", types: Object.values(classes).flat() };
  const row = { authorized: true, classified: true, measured: true, known: 25, adoption: [1],
    batches: [{ source: "github", repo: "sample/a", observedAt: 24, coverage: [coverage],
      jobs: [{ id: 1, completed_at: 10, conclusion: "failure" }] }] };
  for (const [model, primary, measured] of [["cao", "failed", 0], ["decomposition", "rework", 3600]]) {
    const s = { model, primary, secondary: [], origin: 0, period: 24 };
    assert.throws(() => collect(s, row), /explicit measurement/);
    const measuredValues = { [primary]: [measured] };
    assert.deepEqual(collect(s, { ...row, measuredValues }).values, measuredValues);
  }
});

test("unknown job outcomes and labor cannot clear safety checks; recoveries carry across cuts", t => {
  studyKey(t);
  const s = { model: "portfolio", primary: "resolved", secondary: ["security", "arrivals"], origin: 0, period: 24 };
  const coverage = { start: 0, end: 48, status: "complete", types: Object.values(classes).flat() };
  const row = events => ({ authorized: true, classified: true, measured: true, known: 49, adoption: [1, 1],
    batches: [{ source: "enterprise", repo: "sample/a", observedAt: 48, coverage: [coverage], events }] });
  for (const primary of ["workload", "effort"])
    assert.throws(() => collect({ ...s, primary }, row([
      { kind: "maintenance", type: "work", object: 1, at: 3 }])), /actor classification/);
  assert.throws(() => collect({ ...s, primary: "failed" }, row([
    { kind: "job", type: "finish", object: 1, at: 4 }])), /job outcome/);
  const job = { kind: "job", type: "finish", object: 1, at: 4, result: "success" };
  const work = { kind: "maintenance", type: "work", object: 1, at: 3, actorType: "bot" };
  const safety = { ...s, primary: "failed", secondary: ["effort"] };
  assert.throws(() => collect(safety, row([{ ...job, missing: ["outcome"] }])), /job outcome/);
  assert.throws(() => collect(safety, row([{ ...work, missing: ["actor"] }])), /actor classification/);
  assert.deepEqual(collect(safety, row([job, work])).values, { failed: [0, 0], effort: [0, 0] });
  const receipts = row([{ kind: "remediation", type: "arrive", object: 1, at: 3 },
    { kind: "remediation", type: "recover", object: 1, at: 28 },
    { kind: "remediation", type: "complete", object: 1, at: 32 },
    { kind: "remediation", type: "recover", object: 2, at: 4 }]);
  assert.deepEqual(collect(s, receipts).values, { arrivals: [1, 0], resolved: [1, 1], security: [1, 1] });
  coverage.types = coverage.types.filter(k => k !== "recover");
  assert.throws(() => collect(s, receipts), /coverage/);
});

test("older history initializes the pilot; direct prospective reveal and record require verified receipts", t => {
  studyKey(t);
  const spec = example("pairs");
  const { origin } = spec;
  const types = Object.values(classes).flat();
  const [history] = referenceCohort({ confirmation: { generator: "weekly", historyWeeks: 6, firstSeed: 115001 },
    scenarios: ["aging"], horizons: [0] }, "confirmation", false);
  const cohorts = [{ enterprise: "sample", scope: "enterprise", stratum: "steady", authorized: true, measured: true,
    classified: true, archetype: "multi-repository", origins: [origin], start: 24, end: origin,
    batches: [{ source: "enterprise", observedAt: 0, events: history.events,
      coverage: history.repositories.map(repo => ({ repo, start: 0, end: origin, status: "complete", types })) }] }];
  assert.ok(history.events.some(e => e.at < 24));
  const receipt = (id, start) => ({ id, authorized: true, measured: true, classified: true,
    adoption: [0], known: start + 25, batches: [{ source: "github", repo: `sample/${id}`, observedAt: start + 1,
      coverage: [{ start, end: start + 168, status: "complete", types }] }] });
  const s = { ...spec, evidence: "prospective", authorized: true, post: 1, secondary: ["reviews", "effort"] };
  const units = spec.units.filter(u => u.stratum === "steady").map(u => {
    const { values, repositories, receipts } = collect(s, receipt(u.id, origin - 168), true);
    return { ...u, before: values, repositories, receipts };
  });
  const archive = register({ ...s, units }, { cohorts });
  const { fingerprint } = archive;
  const data = { fingerprint, flags: [], registration: { at: origin - 1, receipt: "synthetic test", fingerprint },
    rows: units.map(u => receipt(u.id, origin)) };
  const numeric = units.map(u => ({ id: u.id, adoption: [1], values: { product: [4], reviews: [0], effort: [0] } }));
  assert.throws(() => reveal(archive, { ...data, rows: numeric }), /contract/);
  assert.throws(() => registryEntry(archive, { ...data, rows: numeric }), /contract/);
  assert.equal(reveal(archive, data).status, "estimated");
  data.rows[0].batches[0].repo = "other/repo";
  assert.throws(() => registryEntry(archive, data), /cohort/);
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
  const evidence = pilotEvidence(archive);
  assert.equal(evidence.fingerprint, fingerprint);
  assert.ok(evidence.outcomes.product.strata.some(row => row.assessments.length));
  assert.equal(evidence.outcomes.automated.state, "inconclusive");
  assert.deepEqual(evidence.source.limitations, audit().limitations);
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
