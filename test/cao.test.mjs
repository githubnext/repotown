import assert from "node:assert/strict";
import { test } from "node:test";
import { createActionRuntime } from "../src/engine/action-runtime.js";
import { createCAO, inventoryBatch } from "../src/engine/cao.js";
import { reconcileEconomics } from "../src/engine/economic-accounting.js";
import { repoAssist, repoAssistAdapter, repoSignals } from "../src/engine/repo-assist.js";
import { createAutomation, campaignFactorial } from "../src/engine/automation-study.js";
import { pairedTeams } from "../src/engine/automation-analysis.js";
import { resolveStudy } from "../public/studies.js";
import { runTrials } from "../scripts/study.mjs";

function advance(sim, steps) {
  for (let i = 0; i < steps; i++) sim.step();
  return sim.read();
}

const inventory = [4, 1, 3, 2].map(id => ({ id, name: `org/r${id}` }));

test("an unstarted cancellation releases the claim without spending credits or runner time", () => {
  const runtime = createActionRuntime({ capacity: 1 });
  const cao = createCAO({ seed: 1, inventory, campaigns: [repoAssist({ repositories: 4 })], budget: 30, concurrency: 2 },
    { runtime: () => runtime, observe: () => null }, { "repo-assist": repoAssistAdapter });
  cao.tick(0);
  runtime.cancel(cao.save().jobs[0].run);
  cao.tick(1);
  const { history, spent, reserved } = cao.snapshot();
  const rows = history.flatMap(e => e.transaction ? [e.transaction] : []);
  assert.deepEqual(rows.map(r => r.stage), ["reserved", "released"]);
  assert.equal(spent + reserved, 0);
  assert.deepEqual(reconcileEconomics(rows).outstanding, {});
  assert.deepEqual(runtime.transactions(), []);
});

test("a CAO reservation rejoins its Actions attempt after JSON restore and settles once", () => {
  const config = { seed: 1, inventory, campaigns: [repoAssist({ repositories: 4 })], budget: 30, concurrency: 2 };
  const open = (runtime, saved = null) => createCAO(config, { runtime: () => runtime, observe: () => null },
    { "repo-assist": repoAssistAdapter }, saved);
  const runtime = createActionRuntime({ capacity: 1 }), cao = open(runtime);
  cao.tick(0);
  runtime.advance(10);
  const [actions, wallet] = JSON.parse(JSON.stringify([runtime.snapshot(), cao.save()]));
  wallet.jobs[0].reservation = Object.fromEntries(Object.entries(wallet.jobs[0].reservation).reverse());
  const restoredRuntime = createActionRuntime({}, actions), restored = open(restoredRuntime, wallet);
  assert.equal(restored.snapshot().reserved, 1);
  assert.throws(() => open(restoredRuntime, { ...wallet, bank: { ...wallet.bank, wallet: 0 } }), /Unbalanced CAO wallet/);
  wallet.jobs[0].credits++;
  assert.throws(() => open(restoredRuntime, wallet), /reservation/);
  for (const [runner, coordinator] of [[runtime, cao], [restoredRuntime, restored]]) {
    runner.advance(3600);
    coordinator.tick(1);
  }
  assert.deepEqual(restored.snapshot(), cao.snapshot());
  const claims = restored.snapshot().history.flatMap(e => e.transaction ? [e.transaction] : []);
  const services = restoredRuntime.transactions();
  const report = reconcileEconomics([...claims, ...services, ...claims, ...services]);
  assert.equal(report.transactions, 2);
  assert.equal(report.quantities.credits, 1);
  assert.equal(report.quantities.runnerHours, services[0].quantities.runnerHours);
  assert.deepEqual(report.outstanding, {});
});

test("bounded numeric discovery, exact-target routing, rollout, worker ceiling and suspension", () => {
  const batch = inventoryBatch(inventory, { "cell-count": 2, "cell-index": 0, "batch-size": 1, "batch-index": 1 });
  assert.deepEqual(batch.map(r => r.id), [4]);
  const spec = repoAssist({ capability: 100, rollout: 25, repositories: 4, dispatches: 12 });
  spec.policy.targets = { "Org/R1": { mode: "live" } };
  spec.policy.workers["issue-fix"]["max-mode"] = "review";
  spec.policy.workers.maintenance.enabled = false;
  const runtime = createActionRuntime({ capacity: 3 });
  const applied = [], signals = { current: [1] };
  const model = { ...repoAssistAdapter,
    plan(row) {
      assert.deepEqual(row, signals);
      assert.notEqual(row, signals);
      assert.throws(() => row.current.push(2), TypeError);
      return { score: 1, reason: "eligible", tasks: ["maintenance", "issue-triage", "issue-triage", "issue-fix"]
        .map(worker => ({ worker, target: "issue" })) };
    },
    outcome: () => ({ outcome: "success", effect: "label", evidence: { target: "issue" } }),
    apply: (_context, task) => { applied.push(task.worker); return { status: "triaged" }; },
  };
  const setup = (saved = null) => createCAO({ inventory, campaigns: [spec], budget: 30, concurrency: 3, seed: 1 },
    { runtime: () => runtime, observe: () => signals, context: () => ({ private: true }) }, { "repo-assist": model }, saved);
  const cao = setup();
  const tick = hour => { runtime.advance(hour * 3600); cao.tick(hour); };
  tick(0);
  assert.equal(cao.snapshot().reserved, 1);
  tick(.25);
  assert.equal(cao.snapshot().reserved, 12);
  const checkpoint = JSON.parse(JSON.stringify(cao.save()));
  assert.deepEqual(setup(checkpoint).snapshot(), cao.snapshot());
  const review = checkpoint.jobs.find(job => job.trace.mode === "review");
  review.trace.mode = "live";
  assert.throws(() => setup(checkpoint), /reservation/);
  review.trace.mode = "review";
  checkpoint.jobs[0].task.target = "different";
  assert.throws(() => setup(checkpoint), /reservation/);
  tick(2);
  assert.deepEqual(runtime.transactions().filter(row => row.automation !== spec.id).map(row => row.work), ["issue", "issue"]);
  const { history, bundles, spent, pending } = cao.snapshot();
  assert.equal(pending, 0);
  assert.equal(spent, 13);
  assert.equal(history.filter(e => e.stage === "candidate" && e.eligible).length, 4);
  assert.deepEqual(history.filter(e => e.stage === "selected").map(e => e.repo), ["org/r1"]);
  assert(history.some(e => e.reason === "duplicate tuple"));
  assert.deepEqual(applied, ["issue-triage"]);
  assert.equal(bundles[0].worker, "issue-fix");
  assert.equal(bundles[0].destination, "synthetic/control");
  cao.suspend(spec.id);
  tick(6);
  assert.equal(cao.snapshot().pending, 0);
  cao.suspend(spec.id, false);
  tick(12);
  assert.equal(cao.snapshot().pending, 1);
  spec.policy.targets["org/r1"] = { mode: "review" };
  assert.throws(setup, /Duplicate/);
  spec.policy.targets = { "org/other": { mode: "live" } };
  assert.throws(setup, /out-of-scope/);
});

test("review spends real service without publishing; live writes bounded work, not merges", () => {
  const simulate = mode => {
    const spec = repoAssist({ mode, capability: 100, dispatches: 12, repositories: 5, stop: 6, concurrency: 10 });
    const sim = createAutomation(109, { policy: "evidence", teams: 2, budget: 120, backlog: 5, concurrency: 10 }, [spec]);
    const b = sim.boards[0], name = b.profiles[0].name;
    const projected = repoSignals(b.context(name, 0));
    assert.deepEqual(Object.keys(projected).sort(), ["blockers", "coverage", "issues", "outstanding", "pressure", "recent"]);
    assert(!JSON.stringify(projected).match(/defect|trust|quality|principal|arrivals|future/i));
    const state = advance(sim, 1);
    const { bundles, history } = sim.cao.snapshot();
    assert(state.credits > 0 && state.campaignSeconds > 0);
    assert.equal(state.failed + state.partial, 0);
    assert.equal(state.credits, history.filter(e => e.stage === "executed").reduce((a, e) => a + e.credits, 0));
    assert.equal(state.accepted, 0);
    return { world: b.world, state, bundles, history };
  };
  const review = simulate("review"), live = simulate("live");
  assert(review.bundles.length > 0);
  assert.equal(review.state.proposals + review.state.triaged, 0);
  assert.equal(live.bundles.length, 0);
  const change = live.history.find(e => e.stage === "triaged" && e.assignee);
  const issue = live.world.model.byId.get(change.target);
  assert.equal(issue.work.assigneeId, change.assignee);
  assert(issue.labels.includes(change.label) && issue.body.includes("component tests"));
  assert(!review.world.model.byId.get(change.target).labels.includes(change.label));
  for (const event of live.history.filter(e => e.stage === "proposed")) {
    const pull = live.world.model.byId.get(event.pull);
    assert(pull.requireCI && pull.work.regions.length <= 2 && pull.closes === event.target);
    assert.equal(pull.author, "copilot");
  }
  assert(live.state.proposals > 0);
});

test("Repo Assist reaches all four effects, with new checks after actual repairs and conserved attribution", () => {
  const sim = createAutomation(109, { teams: 2, policy: "evidence", budget: 300, start: 0, stop: 96,
    dispatches: 12, concurrency: 9, every: 3, backlog: 5, reviewers: 2 });
  const state = advance(sim, 16);
  const { downstream, history, truth } = sim.trace();
  assert.deepEqual(new Set(history.filter(e => ["proposed", "triaged", "revised"].includes(e.stage)).map(e => e.worker)),
    new Set(["issue-triage", "issue-fix", "maintenance", "pr-upkeep"]));
  const revision = history.find(e => e.stage === "revised");
  const checks = downstream.filter(e => e.pull === revision.pull && e.stage === "checks");
  assert(checks.some(e => e.head !== revision.head && e.result === "failure" && e.hour < revision.hour));
  assert(checks.some(e => e.head === revision.head && e.hour > revision.hour));
  assert.equal(truth.deliveries.length, state.merges);
  assert.equal(truth.deliveries.reduce((n, r) => n + r.value, 0), state.value);
  assert.equal(truth.campaigns[0].delivered, truth.deliveries.filter(e => e.contributors.length).length);
  assert.equal(state.pending + state.executed, state.admitted);
  assert.equal(state.campaignSeconds + state.ciSeconds, Math.round(state.runnerHours * 3600));
  assert.equal(state.merges + state.unfinished, state.demand);
});

test("zero credits, disabled campaigns and runner/review starvation do not manufacture outcomes", () => {
  const options = { teams: 2, policy: "evidence", start: 0 };
  const disabled = repoAssist();
  disabled.policy.enabled = false;
  const noCampaign = advance(createAutomation(7, options, [disabled]), 3);
  assert.deepEqual(noCampaign, advance(createAutomation(7, { ...options, policy: "human" }), 3));
  const zero = advance(createAutomation(7, { ...options, budget: 0 }), 3);
  assert.equal(zero.dispatched + zero.credits + zero.reserved, 0);
  assert.equal(zero.value, noCampaign.value);
  const queued = advance(createAutomation(7, { ...options, runners: 0 }), 1);
  assert(queued.pending && queued.reserved);
  assert.equal(queued.runnerHours + queued.credits + queued.proposals, 0);
  const blocked = advance(createAutomation(7, { ...options, reviewers: 0 }), 8);
  assert.equal(blocked.merges + blocked.reviews, 0);
  assert(blocked.peak > 10 && blocked.unreviewed > 10 && blocked.unfinished === blocked.demand);
});

test("competing campaigns cannot reserve the same credits and the paired interaction includes neither", () => {
  const campaigns = ["one", "two"].map(id => repoAssist({ id, mode: "live", stop: 6 }));
  const options = { teams: 2, policy: "evidence", budget: 1 };
  const sim = createAutomation(4, options, campaigns);
  const state = advance(sim, 1);
  assert.equal(state.credits, 1);
  assert(sim.trace().history.some(e => e.campaign === "two" && e.reason === "enterprise budget"));
  const { interaction, cells } = campaignFactorial(4, options, campaigns, 1, "credits");
  assert.deepEqual(cells.map(c => c.value), [0, 1, 1, 1]);
  assert.equal(interaction, -1);
});

test("triage and repair campaigns share delivery credit but pay for their own runs", () => {
  const campaigns = ["classify", "repair"].map(id => repoAssist({ id, mode: "live", stop: 96,
    dispatches: 12, repositories: 6, concurrency: 6, capability: 100 }));
  for (const campaign of campaigns) for (const [key, worker] of Object.entries(campaign.policy.workers))
    worker.enabled = (key === "issue-triage") === (campaign.id === "classify");
  const sim = createAutomation(109, { teams: 2, policy: "evidence", budget: 400,
    concurrency: 12, start: 0, stop: 96, backlog: 5, reviewers: 2 }, JSON.parse(JSON.stringify(campaigns)));
  const state = advance(sim, 16);
  const { history, truth } = sim.trace();
  const touched = truth.deliveries.filter(row => row.contributors.length);
  const source = new Map(history.map(e => [e.dispatch, e.campaign]));
  assert(touched.some(row => new Set(row.contributors.map(id => source.get(id))).size === 2));
  const total = key => truth.campaigns.reduce((sum, c) => sum + c[key], 0);
  assert.equal(total("delivered"), touched.length);
  assert.equal(total("value"), touched.reduce((sum, row) => sum + row.value, 0));
  assert.equal(total("spent"), state.credits);
  assert.equal(total("seconds"), state.campaignSeconds);
});

test("Cracktro workers preserve paired results across worker counts and team effects need not be uniform", async () => {
  const { design, url } = await resolveStudy({ id: "tiny", template: "cost-of-automation",
    seeds: [41, 73], arms: ["Local", "Evidence"], steps: 4 });
  const rows = await runTrials(design, url, 2);
  assert.deepEqual(rows, await runTrials(design, url, 1));
  assert.deepEqual(pairedTeams({ value: 6, teamValues: [5, 1] }, { value: 6, teamValues: [3, 3] }),
    { beneficiaries: .5, harmed: .5, bottom: -2 });
});
