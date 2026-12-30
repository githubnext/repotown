import assert from "node:assert/strict";
import test from "node:test";
import { sampleAI } from "../src/engine/playbooks/ai-metrics.js";
import { attachPipeline } from "../src/engine/playbooks/pipeline.js";
import { measureReviewQueue } from "../src/engine/playbooks/review-queue-measurement.js";
import { runnerPool } from "../src/engine/playbooks/runners.js";

function measure({ state = "open", item = {}, pull = {}, job = null, adoption = false, managed = true } = {}) {
  const id = "p";
  const entity = { id, kind: "pull", state, author: "human", checks: "success", stack: {}, ...pull };
  const record = { id, key: id, head: 1, kind: "pull", managed: true, H: [id, 1], humanGoal: 1, required: 1,
    votes: [], bugs: [], route: "human", botState: "off", firstHumanAt: null, opened: 0, ...item };
  const items = new Map(managed ? [[id, record]] : []);
  const ctx = {
    now: 0, observingSince: 0, config: { explain: true, aiTrust: {} }, items,
    model: { name: "test/repo", entities: [entity], byId: new Map([[id, entity]]) },
    jobs: new Map(job ? [[`pull:${id}`, job]] : []), branchRuns: new Map(), pool: runnerPool(),
    ai: { people: new Map(), timeline: [] }, ledger: {}, stats: {}, payroll: { available: 10, reserved: 0, paid: 0, expired: 0 },
    minds: new Map(), receipts: [], linked: new Set(), pipeline: null, emit() {},
  };
  sampleAI(ctx);
  attachPipeline(ctx, { production: null, awaitsAdoption: () => adoption });
  return { backlog: ctx.ai.timeline[0].backlog, stock: ctx.pipeline.stock, row: ctx.pipeline.items[0],
    review: measureReviewQueue(ctx, { includeLegacyAIBacklog: true }) };
}

test("review observations preserve distinct queues, approvals, assignments and readiness", () => {
  const cases = [
    { name: "awaiting review", args: {}, backlog: 1, seats: 1, claims: 0, stage: "review", owner: null },
    { name: "assigned review", args: { job: { action: "review", owner: "r" } },
      backlog: 0, seats: 1, claims: 1, stage: "review", owner: "r" },
    { name: "active review", args: { job: { action: "review", owner: "r", phase: "working" } },
      backlog: 0, seats: 1, claims: 1, stage: "review", owner: "r", active: 1 },
    { name: "assigned repair", args: { job: { action: "repair", owner: "r" } },
      backlog: 0, seats: 1, claims: 0, stage: "review", owner: "r" },
    { name: "route not enrolled", args: { item: { H: null } },
      backlog: 0, seats: 1, claims: 0, stage: "review", owner: null },
    { name: "approval complete", args: { item: { votes: ["r"] } },
      backlog: 0, seats: 0, claims: 0, stage: "ready", owner: null },
    { name: "re-review ready but approval outstanding",
      args: { item: { revision: 1 } }, backlog: 1, seats: 1, claims: 0, stage: "review", owner: null,
      ready: 1 },
    { name: "legacy approval requirement", args: { item: { humanGoal: undefined } },
      backlog: 1, seats: 1, claims: 0, stage: "review", owner: null },
    { name: "approved but assigned", args: { item: { votes: ["r"] }, job: { action: "review", owner: "r" } },
      backlog: 0, seats: 0, claims: 1, stage: "ready", owner: "r" },
    { name: "bot outstanding", args: { item: { humanGoal: 0, botState: "pending" } },
      backlog: 0, seats: 0, claims: 0, stage: "review", owner: null },
    { name: "first offer delayed", args: { item: { offerAt: 60 } },
      backlog: 1, seats: 1, claims: 0, stage: "review", owner: null },
    { name: "stack conflict", args: { pull: { stack: { conflict: true } } },
      backlog: 1, seats: 1, claims: 0, stage: "review", owner: null, waits: ["review", "stack"] },
    { name: "adoption pending", args: { item: { votes: ["r"] }, adoption: true },
      backlog: 0, seats: 0, claims: 0, stage: "adoption", owner: null },
    { name: "failing checks", args: { pull: { checks: "failure", requireCI: true } },
      backlog: 0, seats: 1, claims: 0, stage: "repair", owner: null },
    { name: "running CI", args: { item: { ci: { kind: "pr", queuedAt: 0, serial: 1 } } },
      backlog: 0, seats: 1, claims: 0, stage: "review", owner: null },
  ];
  for (const { name, args, backlog, seats, claims, stage, owner, waits, active = 0, ready = 0 } of cases) {
    const result = measure(args);
    assert.equal(result.backlog, backlog, name);
    assert.equal(result.stock.open, 1, name);
    assert.equal(result.stock.humanSeats, seats, name);
    assert.equal(result.stock.humanClaims, claims, name);
    assert.equal(result.review.legacyAIBacklog, backlog, name);
    assert.equal(result.review.reviewRequired, seats > 0 ? 1 : 0, name);
    assert.equal(result.review.humanSeats, seats, name);
    assert.equal(result.review.assignedReviewWork, claims, name);
    assert.equal(result.review.activeReviewWork, active, name);
    assert.equal(result.review.readyForRereview, ready, name);
    assert.equal(result.row.stage, stage, name);
    assert.equal(result.row.owner, owner, name);
    if (waits) assert.deepEqual(result.row.waits, waits, name);
  }
});

test("drafts and unmanaged pulls have distinct pipeline stock and review observations", () => {
  const draft = measure({ state: "draft", managed: false, pull: { author: "copilot" } });
  assert.equal(draft.backlog, 0);
  assert.equal(draft.stock.open, 0);
  assert.equal(draft.stock.agentDrafts, 1);
  assert.equal(draft.stock.humanSeats, 0);
  assert.equal(draft.row.stage, "draft");

  const unmanaged = measure({ managed: false });
  assert.equal(unmanaged.backlog, 0);
  assert.equal(unmanaged.stock.open, 1);
  assert.equal(unmanaged.stock.humanSeats, 0);
  assert.equal(unmanaged.row.stage, "draft");
});
