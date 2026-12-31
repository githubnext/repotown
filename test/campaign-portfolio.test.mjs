import assert from "node:assert/strict";
import { test } from "node:test";
import { campaignFactorial, createAutomation } from "../src/engine/automation-study.js";
import { campaignAdapters, campaignModels, campaignSpec, measuredUsage } from "../src/engine/campaign-adapters.js";
import { campaignPortfolio, portfolioTrial, restoreCampaign } from "../src/engine/campaign-portfolio.js";
import { reconcileEconomics } from "../src/engine/economic-accounting.js";
import { campaignEffects, contributions, sampleCoalitions } from "../src/engine/campaign-analysis.js";
import { allocatePortfolio, policies, portfolioContract } from "../src/engine/campaign-allocation.js";
import { calibrateCampaigns, campaignEvidence } from "../scripts/empirical/campaign-evidence.mjs";
import { resolveStudy } from "../public/studies.js";
import { runTrials } from "../scripts/study.mjs";

test("monthly campaign journals preserve work, assets, decisions and costs over repeated JSON boundaries", () => {
  const trial = portfolioTrial(7, { trace: 1 });
  let copy = trial;
  for (let i = 0; i < 3; i++) {
    trial.step();
    if (copy !== trial) copy.step();
    copy = restoreCampaign(JSON.parse(JSON.stringify(copy.checkpoint())));
    assert.deepEqual(copy.inspect(), trial.inspect());
  }
});

function run(options, months = 2) {
  const sim = portfolioTrial(7, { trace: 1, ...options });
  for (let i = 0; i < months; i++) sim.step();
  return { ...sim.inspect(), ...sim.read() };
}

test("campaign allocations price the same dispatch once across CAO and ownership views", () => {
  const rows = [];
  const model = campaignPortfolio(7, { version: 1, campaigns: campaignModels, trace: 1 }, r => rows.push(r));
  model.step();
  const state = model.step(), { events, assets } = model.inspect();
  const report = reconcileEconomics([...rows, ...events.flatMap(e => e.transaction ? [e.transaction] : [])]);
  assert.ok(state.credits > 0 && assets.some(a => a.operational));
  assert.equal(report.quantities.credits, state.credits);
  assert.ok(Math.abs(report.quantities.runnerHours - state.runnerHours) < 1e-8);
  assert.ok(Math.abs(report.currencies.USD.expenditure - state.cost) < 1e-8);
  assert.deepEqual(report.outstanding, {});
  assert.equal(report.unattributed, 0);
});

test("upstream advice requires measured coverage and cannot directly write a pull request", () => {
  const spec = campaignSpec("optimization");
  const plan = credits => campaignAdapters.optimization.plan({
    usage: measuredUsage(credits.map(n => ({ workflow: "assist", credits: n }))),
  }, spec).tasks.map(r => r.worker);
  assert.deepEqual(plan([]), []);
  assert.deepEqual(plan([20, 20]), ["token-auditor"]);
  assert.deepEqual(plan([20, 20, null]), ["token-auditor"]);
  assert.deepEqual(plan([20, 20, 5]), ["token-auditor", "token-optimizer"]);
  const sim = createAutomation(7, { policy: "evidence", teams: 2, budget: 180, concurrency: 8 },
    campaignModels.map(model => campaignSpec(model, { mode: "live", capability: 100, repositories: 3, dispatches: 5 })));
  for (let i = 0; i < 4; i++) sim.step();
  const { history } = sim.trace();
  const plans = history.filter(e => e.stage === "planned" && e.campaign === "dependabot");
  assert(plans.length > 0);
  for (const e of plans) assert.equal(sim.boards[0].world.model.byId.get(e.issue).kind, "issue");
  assert(!history.some(e => e.campaign !== "repo-assist" && e.stage === "proposed"));
});

test("all allocations share the same bounded wallet, projections and review gates", () => {
  for (const policy of policies) {
    const r = run({ policy, budget: 23 }, 1);
    assert(r.credits <= 92);
    assert.equal(r.credits + r.unused, 92);
    assert.equal(r.campaigns.reduce((n, c) => n + c.credits, 0), r.credits);
    assert.equal(r.workforce, r.platformCapacity + r.localHours + r.manualHours + r.product);
  }
  assert.equal(run({ budget: 0 }).campaignRuns, 0);
  assert.equal(run({ telemetry: 0 }).proposals, 0);
  assert(run({ telemetry: 0, oracle: 1 }).proposals > 0);
  const blocked = run({ review: 0 });
  assert.equal(blocked.adoptions + blocked.manualDeliveries, 0);
  assert(blocked.reviewQueue > 0 && blocked.credits > 0);
  const privateOnly = { policy: "local", campaigns: [{ model: "repo-assist", runner: "self-hosted" }] };
  assert.equal(run({ ...privateOnly, selfHosted: 0 }).credits, 0);
  assert(run({ ...privateOnly, selfHosted: 1 }).credits > 0);
  const stranded = run({ hosted: 0, selfHosted: 100, campaigns: ["repo-assist"] }, 1);
  assert(stranded.runnerQueue > 0 && stranded.credits === 0);
});

test("campaign execution receipts reconcile with the shared wallet and physical runner costs", () => {
  for (const options of [{ budget: 100 }, { budget: 8, replenish: 4, every: 24 },
    { budget: 100, hosted: 0, selfHosted: 100 }]) {
    const r = run(options, 2);
    const executions = r.events.filter(e => e.stage === "executed");
    const sum = rows => rows.reduce((a, b) => a + b, 0);
    const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
    assert.equal(new Set(executions.map(e => `${e.week}/${e.dispatch}`)).size, executions.length);
    assert.equal(sum(executions.map(e => e.credits)), r.credits);
    for (const campaign of r.campaigns) {
      const events = executions.filter(e => e.campaign === campaign.id);
      assert.equal(campaign.runs, events.length);
      assert.equal(campaign.credits, sum(events.map(e => e.credits)));
    }
    for (const [kind, events] of [
      ["execution", executions.filter(e => e.repo)],
      ["orchestration", executions.filter(e => !e.repo)],
    ]) {
      close(r.costs[kind] ?? 0, sum(events.map(e => e.credits / 100 + e.seconds / 3600 * 2)));
    }
    close(r.runnerHours, sum(executions.map(e => e.seconds / 3600)) + (r.costs.ci ?? 0) / 2);
    close(r.cost, sum(Object.values(r.costs)));
    assert.equal(r.credits + r.unused, r.available);
  }
});

test("campaign scopes, reservations and operational shocks are enforced before work", () => {
  const campaigns = [{ model: "repo-assist", id: "left", include: [1, 2], exclude: [1], reserve: 10 },
    { model: "repo-assist", id: "right", include: [3], requires: ["left"], reserve: 20 }];
  assert.throws(() => campaignPortfolio(1, { version: 1, campaigns, budget: 25 }), /reservation/);
  assert.throws(() => campaignPortfolio(1, { version: 1, campaigns: campaigns.slice(1) }), /enrollment/);
  assert.throws(() => campaignPortfolio(1, { version: 2, campaigns }), /version/);
  const r = run({ campaigns, telemetry: 100, outage: 3, budget: 30 });
  assert.equal(r.events.filter(e => e.stage === "suspended" && e.week === 2).length, 2);
  assert(!r.events.some(e => e.stage === "admitted" && e.week === 2));
  assert(r.events.some(e => e.stage === "recovered"));
  for (const e of r.events.filter(e => e.stage === "candidate"))
    assert.equal(e.repo, e.campaign === "left" ? "enterprise/r2" : "enterprise/r3");
  const p = portfolioContract({ version: 1, campaigns, policy: "demand" });
  const rows = allocatePortfolio(p, 0, p.campaigns.map(c => ({ c, demand: 1, value: 1, cost: 1 })), 30);
  assert.deepEqual(rows.map(x => x.limit), [10, 20]);
});

test("reservations are consumed once per funding period, including weeks without a scheduled launch", () => {
  const r = run({ budget: 8, replenish: 4, every: 24, campaigns: [
    { model: "repo-assist", reserve: 4 },
    { model: "dependabot", reserve: 4, schedule: { every: 336 } },
  ] }, 2);
  for (const c of r.campaigns) assert.equal(c.credits + c.unused, 8);
  assert.equal(r.unused, r.campaigns.reduce((total, c) => total + c.unused, 0));
});

test("weekly replenishment preserves cooldowns and disabled workers do not attract demand shares", () => {
  const r = run({ telemetry: 100, policy: "demand", campaigns: [
    { model: "repo-assist", cooldown: 1000 },
    { model: "dependabot", policy: { workers: {
      "update-planner": { workflow: "dependabot-update-planner", enabled: false },
    } } },
  ] });
  const launches = new Map();
  for (const e of r.events.filter(e => e.stage === "admitted" && e.repo)) {
    const previous = launches.get(e.repo);
    if (previous !== undefined && previous !== e.hour) assert(e.hour - previous >= 1000);
    launches.set(e.repo, e.hour);
  }
  assert(launches.size > 0);
  const allocations = r.events.filter(e => e.stage === "allocated" && e.campaign === "dependabot");
  assert(allocations.length > 0 && allocations.every(e => e.demand === 0));
});

test("deferred recommendations never reach manual fallback or another campaign", () => {
  const r = run({ campaigns: ["repo-assist", { model: "optimization", outstanding: 0 }], budget: 320 }, 6);
  assert(r.events.some(e => e.worker === "token-optimizer" && e.reason === "proposal limit"));
  assert.equal(r.optimizations, 0);
  assert.equal(r.savings, 0);
  assert(!r.outcomes.some(o => o.id.includes("/optimize-")));
});

test("adoption conserves outcome identity across contributors and changes later quotes", () => {
  const r = run({ budget: 320 }, 6);
  assert(r.optimizations > 0 && r.audits > 0 && r.savings > 0);
  assert(r.outcomes.some(o => new Set(o.parents.map(p => p.campaign)).size > 1));
  assert.equal(new Set(r.outcomes.map(o => o.id)).size, r.outcomes.length);
  assert.equal(r.outcomes.length, r.manualDeliveries + r.adoptions);
  assert(Math.abs(r.campaigns.reduce((s, c) => s + c.delivered, 0) - r.adoptions) < 1e-6);
  const stopped = run({ stop: 5 }, 4);
  assert(!stopped.events.some(e => e.week >= 5 && e.stage === "admitted"));
  assert(stopped.delayed > 0);
});

test("complete overlap splits one benefit; independent and conditional interactions are distinct", () => {
  const names = ["A", "B", "C"];
  const additive = [0, 1, 2, 3, 4, 5, 6, 7];
  assert(campaignEffects(names, additive).every(e => e.interaction === 0));
  assert.deepEqual(contributions(names, additive).map(x => x.shapley), [1, 2, 4]);
  assert.deepEqual(campaignEffects(names, [...additive.slice(0, 7), 12])[0].conditional.map(e => e.effect), [0, 5]);
  assert.deepEqual(contributions(["A", "B"], [0, 1, 1, 1]).map(x => x.shapley), [.5, .5]);
  const sample = sampleCoalitions(names, enabled => ({ value: Object.values(enabled).filter(Boolean).length }), 7, 16);
  assert(sample.contributions.every(r => r.mean === 1));
  const campaigns = names.map(id => campaignSpec("repo-assist", { id: id.toLowerCase(), stop: 1 }));
  const cells = budget => campaignFactorial(4, { policy: "evidence", teams: 2, budget, concurrency: 100, runners: 100 },
    campaigns, 1, "credits");
  assert.deepEqual(cells(1).cells.map(r => r.value), [0, 1, 1, 1, 1, 1, 1, 1]);
  assert(cells(100000).effects.every(e => e.interaction === 0));
});

test("accelerated and quarter-hour traces match; worker count does not change ordered rows", async () => {
  assert.deepEqual(run({ every: 24, offset: 12 }), run({ every: 24, offset: 12, detailed: 1 }));
  assert.deepEqual(run({ budget: 8, replenish: 4, outage: 3, every: 24 }, 2),
    run({ budget: 8, replenish: 4, outage: 3, every: 24, detailed: 1 }, 2));
  const { design, url } = await resolveStudy({ id: "small-portfolio", template: "campaign-portfolio",
    arms: ["Human", "Independent", "Review"], seeds: [7, 19], steps: 1 });
  const rows = await runTrials(design, url, 1);
  assert.deepEqual(await runTrials(design, url, 3), rows);
  assert.equal(rows[2].state.value, run({}, 1).value);
});

test("offline bridge joins attempts once, respects observation time and leaves missing outcomes unidentified", () => {
  const attempt = { "runtime-repository": "org/control", run: 7, "run-attempt": 1, "started-at": 0 };
  const row = { campaign: "campaign-one", operation: "o", worker: "w", target: "secret-project",
    repository: "org/control", run: 7, attempt: 1, credits: 8, observedAt: 3, opportunity: "x" };
  const input = { version: 1, authorized: true, until: 4, batches: [
    { source: "cao", authorized: true, observedAt: 2, attempts: [attempt] },
    { source: "uas", authorized: true, observedAt: 3, recordings: [[{ type: "workflow.info",
      data: { repository: "org/control", runId: 7, runAttempt: 1, startedAt: 0 } }]] },
  ], dashboard: [row, { ...row, run: "7" }, { ...row, accepted: true, observedAt: 5 }] };
  const secret = "synthetic study only";
  const result = campaignEvidence(input, secret);
  assert.equal(result.rows.length, 1);
  assert.equal(result.attempts, 1);
  assert.equal(result.summaries.accepted.estimate, null);
  assert.equal(result.summaries.executed.estimate, 1);
  assert.doesNotMatch(JSON.stringify(result), /secret-project|org\/control/);
  assert.throws(() => campaignEvidence({ ...input, dashboard: [{ ...row, run: null }] }, secret), /attempt identity/);
  const candidate = { ...row, run: null, attempt: null, selected: false, credits: null };
  const frame = campaignEvidence({ ...input, dashboard: [candidate, { ...candidate, opportunity: "y" }] }, secret);
  assert.equal(frame.summaries.selected.observed, 2);
  const joint = campaignEvidence({ ...input, dashboard: [row, { ...row, opportunity: "y" },
    { ...candidate, campaign: "another" }] }, secret);
  assert.equal(joint.summaries.credits.observed, 1);
  assert.equal(joint.overlap, .5);
  const { fit, decision } = calibrateCampaigns(joint, { bounds: { shared: [0, 2] }, trials: 3, seed: "fit" },
    ({ shared }) => ({ selected: 0, executed: 1, credits: 8, overlap: shared / 2 }));
  assert.equal(fit.parameters.shared, 1);
  assert.match(decision, /abstain/);
  assert.throws(() => campaignEvidence({ ...input, authorized: false }, secret), /authorized/);
});
