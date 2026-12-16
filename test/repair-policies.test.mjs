import assert from "node:assert/strict";
import { test } from "node:test";
import { assigned, attention, decide, describe, needsRepair, sessions, suspended } from "../src/engine/playbooks/board.js";
import { definePlaybook, materialize } from "../src/engine/playbooks/manifest.js";
import { projectPlaybook, toManifest } from "../src/engine/playbooks/language.js";
import { settings } from "../src/engine/playbooks/settings.js";
import { cityTest } from "./city-browser.mjs";

const rule = (policy = undefined, repair = undefined, id = "repair") => ({
  action: { id, targets: "open", ...(policy !== undefined && { policy }) },
  priority: 10, cooldownMinutes: 0, ...(repair !== undefined && { repair }),
});
const book = (...rules) => ({ version: 1, id: "feedback", contributes: [
  { id: "open", point: "simulation.queries", query: { kind: "pull", state: "open" } },
  ...rules.map((rule, i) => ({ id: `offer${i}`, point: "simulation.rules", rule })),
] });

function board(...rules) {
  const pull = { id: "pr", state: "open", kind: "pull", size: 600, checks: "success", closes: "source", requireCI: true };
  const issue = { id: "source", state: "open", kind: "issue" }, entities = [pull, issue];
  const model = { name: "demo", entities, byId: new Map(entities.map(e => [e.id, e])) };
  const finding = { id: "known", found: "review", blocking: true, remainingMinutes: 30, severity: 1 };
  const p = { id: "pr", kind: "pull", key: "head", head: "a", episode: 1, revision: 0, opened: 0, priority: "maintenance",
    domain: "ui", regions: ["panel"], author: "dev", contributors: [], reviewers: [], required: 1, votes: [],
    conflicts: 0, extra: 0, bugs: [finding], quality: 25, lastSize: 40,
    repair: { observedQuality: 80, activeMinutes: 0, requestedAt: 60, implementationSeconds: 3600 } };
  const ctx = {
    config: settings({ developers: { dev: { skills: { ui: 85 } } } }), model, seed: "test", now: 120, canDelegate: true,
    minds: new Map(), jobs: new Map(), cooldowns: new Map(), items: new Map([[p.id, p]]), reports: [], payroll: { available: 20 },
    books: new Map([["feedback", { enabled: true, developers: [{ id: "dev" }], ...materialize(definePlaybook(book(...rules)), model) }]]),
  };
  const pick = () => decide(ctx, ["dev"], () => null, { claimsOnly: true })[0].pick;
  return { ctx, p, pull, issue, finding, pick };
}

test("repair policy and conditions have closed, action-specific types in both editor directions", () => {
  const input = book(rule("immediate", { urgent: false, minWorkload: 0, maxFamiliarity: 99 }));
  const graph = projectPlaybook(input);
  assert.deepEqual(toManifest(graph), input);
  graph.nodes[1].row.rule.action.id = "review";
  assert.throws(() => toManifest(graph), /policy/);
  assert.throws(() => definePlaybook(book(rule("invalid"))), /policy/);
  for (const bad of [{}, { hiddenQuality: 0 }, { pending: 1 }, { minSize: -1 }, { minObservedQuality: 101 },
    { minFindings: 1.5 }, { minIterations: 3, maxIterations: 2 }])
    assert.throws(() => definePlaybook(book(rule("adaptive", bad))), /repair/);
  assert.throws(() => definePlaybook(book(rule(undefined, { blocking: true }, "investigate"))), /repair/);
});

test("one materialized rule rechecks observed facts per decision, without sampling hidden defects or mutating state", () => {
  const { ctx, p, pick } = board(rule("adaptive", {
    pending: true, blocking: true, assigned: true, boundary: true, urgent: false, minWorkload: 30, maxFindings: 1,
    minSize: 600, minObservedQuality: 80, maxIterations: 0, minAgeMinutes: 2, maxEstimateMinutes: 30,
    minFamiliarity: 100, budgetExceeded: false, iterationExceeded: false,
  }));
  assert.ok(!pick());
  ctx.now += 60;
  const snapshot = structuredClone({ p, jobs: ctx.jobs, payroll: ctx.payroll });
  const offer = describe(pick());
  assert.equal(offer.estimateMinutes, 30);
  assert.deepEqual({ p, jobs: ctx.jobs, payroll: ctx.payroll }, snapshot);
  p.quality = 0;
  p.bugs.push({ ...p.bugs[0], id: "latent", found: null, severity: 3, remainingMinutes: 500 });
  assert.deepEqual(describe(pick()), offer);
  p.repair.observedQuality--;
  assert.ok(!pick());
});

test("adaptive preemption needs urgency or shared work; immediate can outrank a deferred same-seat rule only while busy", () => {
  const { ctx, p, pick } = board(rule());
  const busy = { owner: "dev", target: "other", action: "code", domain: "ui", regions: ["menu"], phase: "edit", task: "active" };
  ctx.jobs.set("issue:other", busy);
  assert.ok(!pick());
  busy.regions.push("panel");
  assert.equal(pick().preempt, true);
  busy.regions.pop();
  p.priority = "security";
  assert.equal(pick().preempt, true);
  const same = board({ ...rule("deferred"), priority: 99 }, rule("immediate", { reviewFlow: false, currentReviewFlow: true }));
  assert.equal(same.pick().policy, "deferred");
  busy.action = "review";
  busy.phase = "working";
  same.ctx.minds.set("dev", { task: busy.task, state: "inFlow", level: 1 });
  same.ctx.jobs.set("pull:other", busy);
  assert.equal(same.pick().policy, "immediate");
  busy.regions.push("panel");
  assert.ok(!same.pick());
  for (const change of [{ phase: "traveling" }, { returning: 1 }, { action: "repair" }]) {
    ctx.jobs.set("issue:other", { ...busy, ...change });
    assert.ok(!pick());
  }
  ctx.jobs.set("issue:other", busy);
  ctx.jobs.set("old", { ...busy, parked: true });
  assert.ok(!pick());
  ctx.jobs.delete("old");
  ctx.jobs.set("agent", { owner: "dev", action: "delegate", phase: "verify" });
  assert.ok(!pick());
});

test("flow predicates distinguish related coding from an unrelated current task", () => {
  const { ctx, pick } = board(rule("immediate", { codingFlow: true, currentCodingFlow: true }));
  const busy = { owner: "dev", target: "other", action: "code", domain: "ui", regions: ["menu"], phase: "edit", task: "active" };
  ctx.minds.set("dev", { task: busy.task, state: "inFlow", level: 1 });
  ctx.jobs.set("issue:other", busy);
  assert.ok(!pick());
  busy.target = "source";
  assert.equal(pick().preempt, true);
  ctx.minds.get("dev").task = "unrelated";
  assert.ok(!pick());
});

test("advisory findings are opt-in and re-review weighs only the new patch", () => {
  const normal = board(rule()), batch = board(rule("batched"));
  normal.finding.blocking = batch.finding.blocking = false;
  assert.ok(!normal.pick());
  assert.equal(batch.pick().policy, "batched");
  normal.finding.blocking = true;
  normal.finding.found = "test";
  normal.pull.requireCI = false;
  normal.pull.checks = "failure";
  assert.equal(needsRepair(normal.p, normal.pull), false);
  normal.pull.requireCI = true;
  assert.equal(needsRepair(normal.p, normal.pull), true);
  const review = board(rule(undefined, { readyForReview: true }, "review"));
  review.p.bugs = [];
  assert.ok(!review.pick());
  review.p.revision++;
  assert.equal(review.pick().size, 1);
  review.p.lastSize = 160;
  assert.equal(review.pick().size, 2);
});

test("escalation requires senior skill for expensive work; replacement needs a cheaper open issue", () => {
  const senior = board(rule("senior"));
  assert.equal(senior.pick().escalate, false);
  senior.finding.remainingMinutes = 150;
  assert.equal(senior.pick().escalate, true);
  senior.ctx.config = settings({ developers: { dev: { skills: { ui: 60 } } } });
  assert.ok(!senior.pick());
  const rewrite = board(rule("rewrite"));
  rewrite.finding.remainingMinutes = 60;
  assert.equal(rewrite.pick().abandon, false);
  rewrite.finding.remainingMinutes++;
  assert.equal(rewrite.pick().abandon, true);
  rewrite.issue.state = "closed";
  assert.equal(rewrite.pick().abandon, false);
});

test("agent repair uses a real session, not a second personal slot or a parked job", () => {
  const { ctx, pick } = board(rule("agent", { agentEligible: true }));
  const busy = { owner: "dev", target: "other", action: "review", phase: "working" };
  ctx.jobs.set("other", busy);
  const offer = pick();
  assert.equal(offer.assisted, true);
  assert.equal(offer.localChecks, "test");
  assert.equal(offer.preempt, false);
  const agent = { ...offer, phase: "brief" };
  ctx.jobs.set(offer.seat, agent);
  assert.deepEqual(sessions(ctx, "dev"), [agent]);
  assert.equal(assigned(ctx, "dev"), busy);
  for (const phase of ["brief", "edit", "ci", "verify"]) {
    agent.phase = phase;
    const automated = phase === "edit" || phase === "ci";
    assert.equal(suspended(agent), automated);
    assert.equal(attention(ctx, "dev"), automated ? busy : agent);
  }
  ctx.jobs.delete(offer.seat);
  ctx.canDelegate = false;
  assert.ok(!pick());
  ctx.canDelegate = true;
  ctx.config = settings({ repair: { agentCoverage: 0 } });
  assert.ok(!pick());
  ctx.config = settings({ developers: { dev: { sessionLimit: 0 } } });
  assert.ok(!pick());
});

cityTest("gallery repair policies and typed conditions are editable without starting the board", async ({ evaluate, navigate }) => {
  const data = { name: "sample/repairs", host: false, people: [{ id: "mona", avatar: "mona" }], pulls: [{ id: "pr", number: 1 }] };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data, game: { seed: "repairs" } }))}`);
  const edited = await evaluate(async window => {
    const v = window.town.viewer, board = v.world.playbooks;
    await v.ui.ready;
    v.editPlaybooks("playbook:+");
    const table = v.el.querySelector('[data-table="playbook"]');
    const find = s => table.querySelector(s);
    const set = (name, value) => {
      const input = find(`[aria-label="${name}"]`);
      input.value = value;
      input.dispatchEvent(new Event(input.type === "select-one" ? "change" : "input"));
    };
    find(".ccity-tile-gallery").open = true;
    await new Promise(resolve => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
    set("Gallery page", "example.repair.immediate");
    find('[data-gallery="example.repair.immediate"] button').click();
    find('[data-tab="rules"]').click();
    set("fix repair policy", "batched");
    set("fix Blocking repair", "false");
    set("fix add repair condition", "minFindings");
    set("fix Minimum findings", "3");
    const inert = !board.snapshot() && !board.entries().length;
    find('[data-control="playbooks.save"]').click();
    const { action, repair } = board.entries()[0].manifest.contributes.at(-1).rule;
    return { policy: action.policy, repair, inert };
  });
  assert.deepEqual(edited, { policy: "batched", repair: { blocking: false, minFindings: 3 }, inert: true });
});
