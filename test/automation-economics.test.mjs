import assert from "node:assert/strict";
import { test } from "node:test";
import { automationEconomics } from "../src/engine/automation-economics.js";
import { reconcileEconomics, transaction } from "../src/engine/economic-accounting.js";
import { automationAsset } from "../src/engine/automation-lifecycle.js";
import { createPortfolio, replayPortfolio, restorePortfolio } from "../src/engine/portfolio.js";
import { observeAutomation } from "../scripts/empirical/automation.mjs";
import { resolveStudy, studyValue } from "../public/studies.js";
import { run } from "../scripts/study.mjs";
import archive from "../spec/empirical/automation-economics-results.json" with { type: "json" };

test("economic receipts supersede holds once, without converting modeled gains into cash", () => {
  const hold = transaction({ id: "a", stage: "reserved", source: "portfolio", time: 1, clock: "hour",
    category: "implementation", actor: "dev", automation: "ci", quantities: { humanHours: 2 }, currency: "USD",
    amounts: { expenditure: 90, avoidedCost: 180, counterfactualBenefit: 120 } });
  const commitment = { ...hold, stage: "committed", time: 2 };
  const paid = { ...hold, stage: "settled", time: 3 };
  const released = { ...paid, stage: "released" };
  const pending = reconcileEconomics([commitment, hold, commitment]);
  assert.deepEqual(pending.outstanding, { humanHours: 2 });
  assert.equal(pending.currencies.USD.committed, 90);
  assert.deepEqual(reconcileEconomics([hold, released]).quantities, {});
  const { currencies, quantities } = reconcileEconomics([paid, hold, paid, commitment,
    { ...paid, id: "b", currency: "coin", quantities: {}, amounts: { expenditure: 5 } }]);
  assert.deepEqual(quantities, { humanHours: 2 });
  assert.equal(currencies.coin.expenditure, 5);
  assert.equal(currencies.USD.expenditure, 90);
  assert.equal(currencies.USD.revenue, 0);
  for (const earlier of [[hold, { ...hold, time: 2 }], [commitment, { ...hold, time: 3 }]])
    assert.throws(() => reconcileEconomics([paid, ...earlier]), /Conflicting/);
  for (const other of [released, { ...paid, automation: "other" }, { ...hold, time: 4 },
    { ...paid, allocation: "other" }, { ...paid, quantities: { humanHours: 3 } }])
    assert.throws(() => reconcileEconomics([paid, other]), /Conflicting/);
});

test("a live revision remains operational through replacement, not suspension or retirement", () => {
  const asset = { id: "checks", repo: "app", owner: "dev", head: "h1", pending: "h2" };
  const fixing = automationAsset(asset);
  assert.equal(fixing.status, "under-repair");
  assert.equal(fixing.operational, true);
  assert.equal(automationAsset({ ...asset, stage: "testing" }).status, "under-verification");
  assert.equal(automationAsset({ ...asset, disabled: true }).operational, false);
  assert.equal(automationAsset({ ...asset, retired: true }).operational, false);
});

function protectedRepo(branch = "trunk") {
  return {
    organizations: [{ id: "org", members: ["owner", "reviewer", "second"], owners: ["owner"], baseRole: "write" }],
    actors: [{ id: "owner" }, { id: "reviewer" }, { id: "second" },
      { id: "bot", kind: "app", installations: { app: "write" } }],
    repositories: [{ id: "app", org: "org", defaultBranch: "trunk",
      rulesets: [{ branch: "trunk", approvals: 2, checks: ["ci"] }] }],
    workflows: [{ id: "weekly", actor: "bot", org: "org", repositories: ["app"],
      asset: { owner: "owner", kind: "actions" } }],
    work: [{ id: "install", repo: "app", actor: "owner", reviewers: ["owner", "reviewer"], effort: 2, ci: 1,
      branch, path: ".github/workflows/weekly.yml", workflowChange: { id: "weekly", operation: "publish" } },
    { id: "early", repo: "app", actor: "owner", workflow: "weekly", effort: 1, at: 8 },
    { id: "late", repo: "app", actor: "owner", workflow: "weekly", effort: 1, at: 16 }],
  };
}

test("only a reviewed default-branch push installs YAML, even across a checkpoint", () => {
  const other = createPortfolio(protectedRepo("topic"));
  other.run(20);
  assert.equal(other.snapshot().work[0].phase, "done");
  assert.equal(other.snapshot().workflowFiles, undefined);
  const config = protectedRepo();
  delete config.work[0].branch;
  Object.assign(config.work[1], { reviewers: ["reviewer"], rejectionRisk: 1 });
  const sim = createPortfolio(config);
  sim.run(12);
  const before = sim.snapshot();
  assert.equal(before.work[0].phase, "review");
  assert.deepEqual(before.work[0].approvals, ["reviewer"]);
  assert.equal(before.work[1].phase, "done");
  assert.equal(before.work[1].actor, "owner");
  assert.equal(before.workflowFiles, undefined);
  const resumed = restorePortfolio(before);
  resumed.command({ kind: "work", by: "owner", org: "org", id: "install", patch: { reviewers: ["reviewer", "second"] } });
  resumed.run(10);
  const state = resumed.snapshot();
  const [[id, file]] = state.workflowFiles;
  assert.equal(id, "weekly");
  assert.equal(file.branch, "trunk");
  assert.match(file.content, /on:\n {2}issues:/);
  assert.equal(file.path, ".github/workflows/weekly.yml");
  assert.deepEqual(state.events.filter(e => e.type === "automate").map(e => [e.work, e.head]), [["late", file.head]]);
  assert.deepEqual(replayPortfolio(state).snapshot(), state);
});

test("capped AW attempts consume the daily budget without publishing a repair", () => {
  const config = protectedRepo();
  config.organizations[0].credits = 10;
  config.work[0].reviewers.push("second");
  Object.assign(config.workflows[0].asset, { kind: "agentic", aw: { on: "issues",
    outputs: ["create-pull-request"], maxAic: .01, maxDailyAic: .01 } });
  for (const job of config.work.slice(1)) Object.assign(job, { at: 8, ci: 1, path: config.work[0].path,
    workflowChange: config.work[0].workflowChange, reviewers: ["reviewer", "second"] });
  const sim = createPortfolio(config);
  sim.run(12);
  const before = sim.snapshot();
  assert.equal(before.pools[0].spent, .01);
  const resumed = restorePortfolio(before);
  resumed.run(10);
  const state = resumed.snapshot();
  assert.equal(state.pools[0].spent, .02);
  assert.deepEqual(state.work.map(w => w.phase), ["done", "failed", "failed"]);
  assert.deepEqual(state.workflowFiles, before.workflowFiles);
  assert.deepEqual(replayPortfolio(state).snapshot(), state);
});

test("service receipts conserve payroll, inference and runner cost including unsuccessful attempts", () => {
  const model = automationEconomics(7, { policy: "managed" });
  for (let i = 0; i < 12; i++) model.advance();
  const state = model.ledger(), m = model.measures(), { assets } = model.snapshot();
  const pool = state.pools[0], automation = new Set(state.work.filter(w => w.automationId).map(w => w.id));
  const runners = state.events.filter(e => automation.has(e.work) && e.type === "ci").length;
  assert.equal(m.human * 60, pool.payroll);
  assert.ok(m.failures && m.rejected && m.accepted < m.runs);
  assert.ok(Math.abs(m.cost - (60 * m.hours + pool.spent / 100 + 2 * runners)) < 1e-8);
  assert.equal(m.net, m.gross - m.hours);
  assert.equal(m.value, 10 * m.product + m.manual + m.accepted);
  for (const a of assets) {
    assert.equal(a.humanHours, Object.values(a.attention).reduce((n, v) => n + Number(v), 0));
    assert.ok(a.history.every(e => ["mona", "ducky"].includes(e.owner)));
    assert.equal(a.debt, a.backlog.reduce((n, b) => n + b.minutes, 0));
  }
  assert.deepEqual(replayPortfolio(state).snapshot(), state);
});

test("an AW can propose its own repair but not approve, deploy a failed run or bypass safe outputs", () => {
  const config = protectedRepo();
  Object.assign(config.workflows[0].asset, { kind: "agentic", aw: { on: "issues", outputs: ["add-comment"] } });
  assert.throws(() => createPortfolio(config), /safe output/);
  for (const seed of [1, 4]) {
    const model = automationEconomics(seed, { policy: "player", churn: 0, evolution: 0, capability: 100 });
    model.decide("triage", "agentic");
    model.advance();
    const original = model.snapshot().assets[0].head;
    model.decide("triage", "delegate");
    model.advance();
    const [a] = model.snapshot().assets;
    const push = a.history.filter(e => e.action === "push");
    assert.ok(a.credits > 0);
    assert.ok(push.every(e => e.reviewers.length && !e.reviewers.includes("factory")));
    if (seed === 1) assert.notEqual(a.head, original);
    else {
      assert.equal(a.head, original);
      assert.ok(a.backlog.some(b => b.cause === "repair failed"));
    }
  }
});

test("consolidation changes both files, retirement removes service, and manual work resumes", () => {
  const model = automationEconomics(7, { policy: "player", frequency: 100, evolution: 0, churn: 0 });
  model.decide("notes", "actions");
  model.decide("digest", "script");
  model.advance();
  model.decide("digest", "consolidate");
  model.advance();
  const { assets: [target, source] } = model.snapshot();
  assert.deepEqual(target.covers, ["notes", "digest"]);
  assert.equal(source.stage, "retired");
  assert.equal(source.head, null);
  assert.equal(model.ledger().workflowFiles.length, 1);
  assert.equal(target.head, source.history.find(e => e.operation === "remove").head);
  model.decide("notes", "retire");
  model.advance();
  assert.equal(model.ledger().workflowFiles, undefined);
  const before = model.measures();
  const after = model.advance();
  assert.equal(after.runs, before.runs);
  assert.ok(after.manual > before.manual);
});

test("study workers replay a whole year with policy-independent arrivals and explicit undefined rates", async () => {
  const { runs, entry } = await resolveStudy("automation-economics");
  const trial = runs.find(r => r.arm === "Local" && r.seed === 7);
  const local = automationEconomics(7, trial.config), manual = automationEconomics(7);
  for (let i = 0; i < trial.steps; i++) { local.advance(); manual.advance(); }
  assert.deepEqual(local.snapshot().calendar, manual.snapshot().calendar);
  assert.deepEqual((await run(trial)).state, local.measures());
  assert.equal(studyValue(entry, -1, "net"), -1);
  assert.equal(studyValue(entry, manual.measures().perOutcome, "perOutcome"), null);
  assert.equal(manual.measures().cost, 0);
  assert.ok(archive.results.baseline.summaries.every(r => r.curves.every(c => c.length === trial.steps)));
});

test("offline observations join authorized attempts once, keep ownership distinct and exclude raw identifiers", () => {
  const date = "2026-01-01", repository = "private/test", path = ".github/workflows/private.yml";
  const source = { repository, ownership: [{ path, at: date, owners: [100] }],
    commits: ["added", "modified", "removed"].map(status => ({ sha: status, commit: { committer: { date } },
      author: { id: 101 }, files: [{ status, filename: path }] })),
    issues: [{ created_at: date, labels: ["ci"] }],
    pulls: [{ created_at: date, files: [{ filename: path }], labels: ["dependencies"] }],
    runs: [{ repository: { full_name: repository }, id: 2, run_attempt: 2, created_at: date,
      status: "completed", updated_at: date, conclusion: "failure", path }],
    uas: [[{ type: "workflow.info", timestamp: date, data: { repository, runId: 2, runAttempt: 2, aic: 4 } }]],
    cao: [{ "runtime-repository": repository, run: 2, "run-attempt": 2, "started-at": date, purpose: "maintenance", aic: 4 }] };
  assert.throws(() => observeAutomation(source), /authorization/);
  const { observed, inferred } = observeAutomation({ ...source, authorized: true });
  assert.equal(inferred.humanMinutes, null);
  assert.equal(observed.attempts.length, 1);
  assert.equal(observed.attempts[0].conclusion, "failure");
  assert.equal(observed.attempts[0].rerun, true);
  assert.equal(observed.costs.maintenance, 4);
  assert.deepEqual(observed.history.map(e => e.action), ["create", "modify", "retire"]);
  assert.notEqual(observed.owners[0].maintainers[0], observed.history[1].author);
  assert.equal(observed.work.filter(e => e.update).length, 1);
  assert.doesNotMatch(JSON.stringify(observed), /private/);
  assert.throws(() => observeAutomation({ ...source, authorized: true, cao: [{ ...source.cao[0], aic: 5 }] }), /Conflicting/);
});
