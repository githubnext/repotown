import assert from "node:assert/strict";
import test from "node:test";
import { continuation } from "../public/cracktro/studies/continuation-model.js";
import { run } from "../scripts/study.mjs";
import { asOf, classes, ingest } from "../scripts/empirical/receipts.mjs";
import { boundary, ensemble, partitions, reconstruct } from "../scripts/empirical/reconstruction.mjs";
import { acceptance, freezeAdequacy, projectPolicy, scoreAdequacy, summarize } from "../scripts/empirical/adequacy.mjs";
import { evolvingSchedule, portfolioDraw, syntheticPanel } from "../scripts/empirical/adequacy-panel.mjs";
import { performance, targets, trace } from "../scripts/empirical/adequacy-metrics.mjs";
import { objectives } from "../scripts/empirical/inference.mjs";
import { group } from "../scripts/policy/statistics.mjs";

const key = "synthetic-portfolio-study";
const repo = "private/example";
const install = { type: "install", kind: "automation", object: "publish", at: 0, owner: "alice",
  debt: 180, documentation: false, pins: { runtime: "1.0.0" }, assetKind: "actions" };
function panel(extra = []) {
  const events = [install, { kind: "runner", type: "capacity", object: "shared", at: 0, capacity: 1 },
    ...["alice", "bob"].map(actor => ({ kind: "actor", type: "responsible", object: actor, actor, at: 0 })),
    { kind: "issue", type: "arrive", object: "before", at: 3 },
    { kind: "issue", type: "complete", object: "before", at: 5 },
    { kind: "issue", type: "arrive", object: "after", at: 25, observedAt: 25 }, ...extra];
  const coverage = [{ start: 0, end: 48, status: "complete", types: Object.values(classes).flat() }];
  return { store: ingest([{ source: "enterprise", repo, events, coverage, observedAt: 0 }], key),
    plan: boundary(), start: 0, origins: [24], end: 48 };
}
function initial() {
  const state = reconstruct(asOf(panel().store, 24));
  return portfolioDraw(state, ensemble(state, 1, 4).draws[0]);
}

test("workflow revisions, exposure, repair and retirement respect both clocks and never disclose the owner", () => {
  const source = { source: "github", repo, observedAt: 1, assets: [
    { ...install, id: 17 }, { type: "maintain", at: 4, id: 17, observedAt: 8, debt: 0, cost: 25 },
    { type: "remove", at: 10, id: 17, observedAt: 9 }],
  runs: [{ workflow_id: 17, id: 1, created_at: 1, run_started_at: 2, completed_at: 3, conclusion: "failure", observedAt: 4 }] };
  const store = ingest([source], key);
  assert.doesNotMatch(JSON.stringify(store), /alice|private\/example/);
  const bank = [];
  const at = t => Object.values(reconstruct(asOf(store, t), bank, 1).inventory)[0];
  assert.equal(at(4).usage, undefined);
  assert.deepEqual([at(8).debt, at(8).failures, at(8).pins.runtime], [180, 1, "1.0.0"]);
  assert.deepEqual([at(10).installed, at(10).cost, at(10).debt], [true, 25, 0]);
  assert.equal(at(11).installed, false);
  assert.deepEqual(reconstruct(asOf(store, 11), bank), reconstruct(asOf(store, 11)));
  assert.throws(() => ingest([{ ...source, assets: [{ ...install, id: 17, pins: { runtime: "secret" } }] }], key), /pin/);
});

test("future maintenance, late portfolio changes and outcomes cannot move a single predictive draw", () => {
  const base = panel();
  const changed = panel([{ ...install, type: "maintain", at: 12, observedAt: 24, debt: 60 },
    { ...install, type: "maintain", at: 24, observedAt: 20, debt: 600 },
    { kind: "maintenance", type: "arrive", object: "unknown", at: 26, observedAt: 27 },
    { kind: "remediation", type: "arrive", object: "unknown2", at: 28, observedAt: 29 },
    { kind: "issue", type: "complete", object: "after", at: 31, observedAt: 32 }]);
  const frozen = freezeAdequacy(base, 24, 3);
  assert.deepEqual(freezeAdequacy(changed, 24, 3), frozen);
  assert.equal(frozen.incoming.length, 1);
  const first = scoreAdequacy(frozen, base), second = scoreAdequacy(frozen, changed);
  assert.equal(second.rows[0].observed, 2);
  assert.notEqual(first.rows[0].scores.phase2.error, second.rows[0].scores.phase2.error);
  assert.equal(first.rows[0].scores.calibrated, undefined);
  assert.equal(first.rows[0].scores.seasonal, null);
  assert.ok(acceptance(summarize([first]), [first], []).length);
  assert.throws(() => scoreAdequacy(frozen, panel([{ ...install, type: "maintain", at: 12, observedAt: 23 }])), /partition/);
});

test("revealing intervening outcomes cannot reorder simultaneous intake at a later origin", () => {
  const projected = syntheticPanel(42), revealed = syntheticPanel(42, true);
  for (const origin of projected.origins) {
    const inputs = p => partitions(p.store, origin, origin + 2016, p.plan);
    const before = inputs(projected);
    assert.deepEqual(before.fingerprints, inputs(revealed).fingerprints);
    assert.ok(before.incoming.every(i => i.kind === "issue"));
    assert.deepEqual(before.schedule, []);
    const draw = ensemble(reconstruct(before.prefix, [], Number.MAX_SAFE_INTEGER), 1, 17).draws[0];
    const shifts = evolvingSchedule(before.prefix, draw, [], 672, 4);
    assert.ok(shifts.length);
    for (const s of shifts) assert.ok(before.prefix.events.some(e => e.actor === s.actor && e.calendar === s.calendar));
    const fixed = { ...shifts[0], calendar: [true] };
    const revised = evolvingSchedule(before.prefix, draw, [fixed], 672, 4);
    assert.deepEqual(revised.filter(e => e.actor === fixed.actor), [fixed]);
  }
});

test("maintenance consumes the original actors and runner, and only a reviewed push removes captured debt", async () => {
  const draw = initial(), asset = draw.assets[0];
  const intake = Array.from({ length: 10 }, (_, i) => ({ id: `i-${i}`, repo: asset.repo, at: 24,
    type: "arrive", kind: "issue" }));
  const config = { maintenance: true, feedback: true };
  const model = continuation(draw, intake, config, 15);
  model.step();
  assert.ok(model.lifecycles[0].assets[0].debt >= 180);
  for (let i = 1; i < 168; i++) model.step();
  const ledger = model.world.snapshot();
  assert.equal(ledger.pools.length, 1);
  const push = ledger.events.find(e => e.type === "workflow-push");
  assert.ok(push.reviewers.length > 0 && !push.reviewers.includes(asset.owner));
  const repaired = model.lifecycles[0].assets[0];
  assert.ok(repaired.history.some(e => e.cleared?.includes("carry")));
  assert.ok(repaired.backlog.every(b => b.cause !== "carry"));
  assert.equal(repaired.debt, repaired.backlog.reduce((n, b) => n + b.minutes, 0));
  const receipts = model.evidence(), work = receipts.filter(e => e.objects[0].kind === "maintenance");
  assert.ok(work.some(e => e.type === "arrive") && work.some(e => e.type === "complete"));
  assert.equal(model.read().unfinished, receipts.filter(e => e.type === "arrive").length -
    receipts.filter(e => e.type === "complete" || e.type === "abandon").length);
  for (const rows of Object.values(group(ledger.events, e => e.time, xs => xs))) {
    const people = rows.filter(e => ["work", "approve"].includes(e.type)).map(e => e.actor);
    assert.equal(new Set(people).size, people.length);
    assert.ok(rows.filter(e => e.type === "ci").length <= 1);
  }
  const worker = await run({ arm: "Reconstructed", seed: 15, steps: 168,
    model: new URL("../public/cracktro/studies/reconstructed-enterprise.js", import.meta.url).href,
    config: { ...config, initialState: JSON.stringify(draw), demand: JSON.stringify(intake) } });
  assert.equal(worker.state.completed, model.read().completed);
  assert.equal(worker.state.runnerHours, model.read().runnerHours);
  assert.equal(asset.debt, 180);
});

test("shared adoption pays for a reviewed template and keeps recurring duties in the current-practice arm", () => {
  const draw = initial();
  draw.assets = [];
  const run = policy => projectPolicy(draw, [], [], "combined", {}, 14, 2016, policy);
  const current = run("current"), shared = run("shared");
  assert.ok(current.humanHours > 0);
  assert.equal(current.cost, 0);
  assert.ok(shared.cost > 0 && shared.reliability != null);
  assert.deepEqual(run("shared"), shared);
});

test("unsupported stock and censored repair durations do not become zero-valued ABC targets", () => {
  const draw = initial();
  const events = [{ type: "arrive", at: 26, objects: [{ id: "fix", kind: "maintenance" }] }];
  const partial = targets(trace(draw, events, 24, ["complete", "arrive"], "enterprise"));
  assert.deepEqual(partial.upkeepArrivals, []);
  const full = targets(trace(draw, events, 24, Object.values(classes).flat(), "enterprise"));
  assert.deepEqual(full.upkeepArrivals, [1]);
  assert.deepEqual(full.repairHours, []);
  const uncertain = trace({ ...draw, uncertainInventory: true }, events, 24, Object.values(classes).flat(), "enterprise");
  assert.deepEqual(targets(uncertain).activeAssets, []);
  const spec = { study: "adequacy", cutoff: 3, observables: { upkeepArrivals: { scale: 1, observation: 1, structural: 1 } } };
  assert.throws(() => objectives(spec, partial), /support/);
  assert.equal(objectives(spec, full)([partial]).distance, null);
  assert.equal(performance([{ throughput: 2, backlog: 4 }], { throughput: 2, backlog: 7 }).energy, 3);
  assert.throws(() => projectPolicy(draw, [{ kind: "maintenance" }], [], "combined", {}, 10, 24, "delegate"), /Invalid/);
});

test("the acceptance gate requires transfer even when every pooled score improves", () => {
  const rows = ["conditional", "generated"].flatMap(mode => [24, 168, 672, 2016].map(h => ({
    mode, h, enterprises: 2, n: 2, transfer: [-1, -1], observed: 4, predicted: 4,
    scores: { combined: { crps: 1, coverage: 1, energy: 1, sharpness: 2 }, phase2: { crps: 2, energy: 2 },
      seasonal: { crps: 2, sharpness: 2 }, persistence: { crps: 2 }, queueing: { crps: 2 }, bootstrap: { crps: 2 } },
  })));
  const origins = Array.from({ length: 2 }, () => ({ status: "complete", rows: [] }));
  assert.equal(acceptance(rows, origins, []).length, 1);
  assert.deepEqual(acceptance(rows, origins, rows), []);
  rows[2].transfer = [-3, 1];
  assert.ok(acceptance(rows, origins, rows).some(x => x.includes("inconsistent transfer")));
});
