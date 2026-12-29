import assert from "node:assert/strict";
import { test } from "node:test";
import { createActionRuntime } from "../src/engine/action-runtime.js";
import { defineActions } from "../src/engine/actions.js";
import { verifyLedger } from "../src/engine/action-enterprise.js";
import { actionsConsole, enterpriseView, npcAdministrator, planes } from "../src/engine/action-administration.js";
import { enterpriseWorkload } from "../public/cracktro/studies/enterprise-workload.js";

const ci = defineActions({ on: ["push"], jobs: [{ id: "build", steps: [{ step: "build", seconds: 100 }] }] });
const train = defineActions({ on: ["push"], runsOn: "gpu", jobs: [{ id: "train", steps: [{ step: "test", seconds: 300 }] }] });

function town({ enterprise = true, budget = 1, ...extra } = {}) {
  const runtime = createActionRuntime({ seed: 3, policy: "fifo", cleanup: 5,
    ...enterprise ? { enterprise: { id: "acme", billing: { quantum: 60, rates: { standard: .5, gpu: 4 } },
      runnerGroups: [{ id: "gpu", owner: "enterprise", organizations: ["alpha"] }],
      budgets: [{ id: "beta", scope: "organization", target: "beta", limit: budget, stop: true }],
      infrastructure: [{ id: "registry", operators: ["olu"] }] } } : {},
    pools: [
      { id: "hosted", capacity: 2, labels: ["ubuntu-latest"], cpu: 2 },
      { id: "gpu", kind: "persistent", capacity: 1, labels: ["gpu"], gpu: 1,
        ...enterprise ? { group: "gpu", operators: ["olu"], dependencies: ["registry"] } : {} },
    ], ...extra });
  for (const org of ["alpha", "beta"]) {
    runtime.register(`${org}/app`, "ci", ci);
    runtime.register(`${org}/app`, "train", train);
  }
  for (let i = 0; i < 6; i++) for (const org of ["alpha", "beta"]) {
    runtime.advance(i * 200);
    runtime.publish({ repository: `${org}/app`, organization: org, ...enterprise ? { enterprise: "acme" } : {},
      type: "push", sha: `${org}${i}` });
  }
  return runtime;
}

const directory = { enterprise: { id: "acme", owners: ["ent"] },
  organizations: [{ id: "alpha", owners: ["ao"] }, { id: "beta", owners: ["bo"] }],
  repositories: [{ id: "alpha/app", org: "alpha", grants: { dev: "write" } }, { id: "beta/app", org: "beta" }],
  actors: [{ id: "ent" }, { id: "ao" }, { id: "bo" }, { id: "dev" }, { id: "olu" }, { id: "bot", kind: "agent" }] };

test("runner group access keeps unauthorized organizations queued and records the violation", () => {
  const runtime = town();
  runtime.advance(8000);
  runtime.check();
  const m = /** @type {any} */ (runtime.inspect());
  const jobs = org => m.runs.filter(r => r.event.organization === org && r.workflow === "train").flatMap(r => r.jobs);
  assert.ok(jobs("alpha").every(j => j.conclusion === "success"));
  assert.ok(jobs("beta").every(j => j.phase === "capacity" && !j.conclusion));
  assert.equal(m.ledger.violations, 6);
  assert.equal(m.ledger.by.pool.gpu.attempts, 6);
});

test("a stop budget holds new billable work without preempting it", () => {
  const runtime = town();
  runtime.advance(8000);
  const m = /** @type {any} */ (runtime.inspect()), [budget] = m.ledger.budgets;
  assert.ok(budget.spent >= budget.limit && budget.exhaustedAt != null);
  assert.ok(m.runs.some(r => r.event.organization === "beta" && r.jobs.some(j => j.phase === "budget")));
  assert.equal(m.ledger.by.organization.beta.attempts, 1);
});

test("the ledger conserves billing and chargeback and detects duplicate billing", () => {
  const runtime = town({ enterprise: true });
  runtime.advance(8000);
  const m = runtime.inspect();
  assert.equal(verifyLedger(m.ledger, m.totals), true);
  assert.ok(m.ledger.total.billed > 0);
  for (const rows of Object.values(m.ledger.by))
    assert.equal(Object.values(rows).reduce((n, r) => n + r.attempts, 0), m.ledger.entries.length);
  const doubled = structuredClone(m.ledger);
  doubled.entries[0].billed *= 2;
  assert.throws(() => verifyLedger(doubled, m.totals), /Duplicate or missing billing/);
  assert.throws(() => verifyLedger(m.ledger, { ...m.totals, billed: m.totals.billed + 1 }), /kernel totals/);
});

test("each plane is authorized separately and denied commands never reach the kernel", () => {
  const runtime = town();
  const desk = actionsConsole(runtime, directory);
  const decide = (actor, command) => desk.execute(actor, command).decision;
  assert.equal(decide("dev", { type: "resize", pool: "gpu", capacity: 3 }), "denied");
  assert.equal(decide("olu", { type: "resize", pool: "hosted", capacity: 9 }), "denied");
  assert.equal(decide("bo", { type: "access", group: "gpu", organizations: ["alpha", "beta"] }), "denied");
  assert.equal(decide("ao", { type: "budget", id: "beta", scope: "organization", target: "beta", limit: 99, stop: false }), "denied");
  assert.equal(decide("bot", { type: "budget", id: "beta", scope: "organization", target: "beta", limit: 99, stop: false }), "denied");
  assert.equal(decide("ao", { type: "reservation", reservations: [] }), "denied");
  assert.equal(decide("dev", { type: "dispatch", event: { repository: "beta/app", organization: "beta", type: "push" } }), "denied");
  assert.equal(runtime.config.pools.find(p => p.id === "hosted").capacity, 2);
  assert.equal(runtime.config.pools.find(p => p.id === "gpu").capacity, 1);
  assert.deepEqual(runtime.config.enterprise.runnerGroups[0].organizations, ["alpha"]);
  assert.equal(runtime.config.enterprise.budgets[0].limit, 1);
  assert.equal(runtime.config.enterprise.experimental, undefined);

  assert.equal(decide("olu", { type: "resize", pool: "gpu", capacity: 2 }), "allowed");
  assert.equal(decide("ent", { type: "access", group: "gpu", organizations: ["alpha", "beta"] }), "allowed");
  assert.equal(decide("bo", { type: "budget", id: "beta", scope: "organization", target: "beta", limit: 99, stop: true }), "allowed");
  assert.equal(decide("ent", { type: "reservation", reservations: [{ organization: "alpha", pool: "gpu", slots: 1 }] }), "allowed");
  assert.equal(runtime.config.enterprise.experimental, true);
  assert.equal(desk.audit.length, 11);
  assert.deepEqual(planes(directory, runtime)("dev"), { author: true, administrator: false, operator: false });
  assert.deepEqual(planes(directory, runtime)("olu"), { author: false, administrator: false, operator: true });
  runtime.advance(8000);
  const m = runtime.inspect();
  assert.ok(m.runs.filter(r => r.event.organization === "beta" && r.workflow === "train").some(r => r.jobs[0].conclusion === "success"));
  assert.equal(verifyLedger(m.ledger, m.totals), true);
});

test("hypothetical enterprise policies must be labelled experimental", () => {
  assert.throws(() => createActionRuntime({ enterprise: { id: "acme", policies: { shareBy: "organization" } },
    pools: [{ id: "hosted", capacity: 1, labels: ["ubuntu-latest"] }] }), /experimental/);
  assert.throws(() => createActionRuntime({ enterprise: { id: "acme" },
    pools: [{ id: "hosted", capacity: 1, labels: ["ubuntu-latest"], operators: ["olu"] }] }), /no operators/);
});

test("NPC administrators act only through the console", () => {
  const runtime = town();
  runtime.advance(2000);
  const desk = actionsConsole(runtime, directory);
  const raise = { metric: "budgets.0.fraction", above: .9,
    command: view => ({ type: "budget", id: "beta", scope: "organization", target: "beta", limit: view.budgets[0].limit * 4, stop: true }) };
  const view = () => enterpriseView(runtime.inspect(), runtime.config, directory);
  assert.deepEqual(npcAdministrator(desk, "dev", [raise])(view()).map(r => r.decision), ["denied"]);
  assert.deepEqual(npcAdministrator(desk, "bo", [raise])(view()).map(r => r.decision), ["allowed"]);
  assert.equal(runtime.config.enterprise.budgets[0].limit, 4);
});

test("enterprise towns replay deterministically from a snapshot", () => {
  const runtime = town();
  runtime.advance(1500);
  const copy = createActionRuntime(null, runtime.snapshot());
  runtime.advance(9000);
  copy.advance(9000);
  assert.equal(JSON.stringify(copy.snapshot()), JSON.stringify(runtime.snapshot()));
});

test("towns without an enterprise keep their behavior and have no ledger", () => {
  const legacy = town({ enterprise: false });
  legacy.advance(8000);
  legacy.check();
  const m = legacy.inspect();
  assert.equal(m.ledger, undefined);
  assert.ok(m.runs.every(r => r.jobs.every(j => j.conclusion === "success")));
});

test("enterprise study offers are paired across administrator policies", () => {
  const shared = enterpriseWorkload({ regime: "steady" }, 7), dedicated = enterpriseWorkload({ regime: "steady", infrastructure: "dedicated" }, 7);
  assert.deepEqual(dedicated.offers, shared.offers);
  assert.equal(dedicated.outageAt, shared.outageAt);
  shared.advance(1800);
  const state = shared.observe();
  assert.ok(Number.isFinite(state.value) && Number.isFinite(state.costPerAccepted));
  assert.ok(shared.desk.audit.every(r => r.decision !== "invalid"));
});

test("The Enterprise Commons needs administrator decisions and the player's commands are authorized", async () => {
  const { commonsTrial, defaultPlan } = await import("../public/cracktro/studies/enterprise-exercise.js");
  const naive = commonsTrial("commons", defaultPlan("commons"), 41);
  assert.ok(naive.grade.some(g => !g.met));
  const plan = { ...defaultPlan("commons"), reserve: 3, expansion: 2, budgets: { ...defaultPlan("commons").budgets, research: 350 } };
  const tuned = commonsTrial("commons", plan, 41);
  assert.deepEqual(tuned.grade.map(g => g.met), [true, true, true]);
  assert.ok(tuned.audit.filter(r => r.actor === "enterprise-admin").every(r => r.decision === "allowed"));
  assert.ok(tuned.audit.some(r => r.actor === "central-ops" && r.command === "resize" && r.decision === "allowed"));
});
