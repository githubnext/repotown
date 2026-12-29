import assert from "node:assert/strict";
import { test } from "node:test";
import { centralization } from "../src/engine/centralization.js";
import { crossings, dividend } from "../src/engine/ownership-analysis.js";
import { fitOwnership, ownershipTargets } from "../scripts/empirical/ownership.mjs";
import { resolveStudy } from "../public/studies.js";
import { run } from "../scripts/study.mjs";

const quiet = { repositories: 10, density: 1, frequency: 0, divergence: 0, sharedFailure: 0,
  independentFailure: 0, localFailure: 0, heterogeneity: 0, pins: 0, utilization: 0 };
const strategies = ["Local", "Templates", "Reusable", "CAO", "Hybrid"];
const near = (a, b) => assert(Math.abs(a - b) < 1e-5, `${a} vs ${b}`);
function trial(config, months = 6, seed = 3) {
  const receipts = [], sim = centralization(seed, config, e => receipts.push(e));
  const path = Array.from({ length: months }, () => sim.step());
  return { ...sim.inspect(), ...sim.read(), path, receipts };
}

test("identical installations amortize only the implementation and test, never platform payroll", () => {
  for (const repositories of [10, 20]) {
    const local = trial({ ...quiet, repositories }), cao = trial({ ...quiet, repositories, strategy: "CAO" });
    for (const row of [local, cao]) {
      assert.equal(row.maintenance, 0);
      assert.equal(row.active, repositories);
      assert.equal(row.onboarding, 2);
      assert.equal(row.costs.installation, 60 * repositories);
      assert.equal(row.workforce, 26 * 40 * 2 * repositories / 5);
      assert.equal(row.product, row.workforce - row.displaced);
    }
    assert.equal(local.cost, 20 * 60 * repositories);
    assert.equal(cao.costs.implementation + cao.costs.testing, 18 * 60);
    assert.equal(cao.cost, 26 * 40 * 60);
    assert(cao.costs.reserve > 0 && local.cost < cao.cost);
    assert.equal(local.builds, repositories);
    assert.equal(cao.builds, 1);
  }
  const blocked = trial({ ...quiet, strategy: "CAO", staff: 0, frequency: 100 });
  assert.equal(blocked.active, 0);
  assert.equal(blocked.platformHours, 0);
  assert(blocked.backlog > 0 && blocked.liability > 0);
});

test("a common runtime deprecation is one shared repair, staged recovery and per-consumer adoption", () => {
  const config = { ...quiet, start: "migration", shock: 2 };
  const local = trial(config);
  const existing = { ...config, strategy: "CAO", from: "CAO" };
  const shared = trial(existing), pinned = trial({ ...existing, pins: 100, latency: 3 });
  assert.equal(local.repairs, 10);
  assert.equal(new Set(local.receipts.filter(e => e.kind === "incident").map(e => e.repository)).size, 10);
  assert.equal(shared.repairs, 1);
  assert.equal(shared.adopted, 10);
  assert.equal(shared.recoveryPeak, 9);
  assert.equal(shared.repoHours, (10 * 4 + 9) * 168);
  assert.equal(shared.detection, 168);
  assert.equal(pinned.receipts.filter(e => e.kind === "adoption").length, 10);
  assert(pinned.repoHours > shared.repoHours && pinned.history.some(m => m.skew > 0));
  const canary = trial({ ...existing, sharedFailure: 100 });
  const fleet = trial({ ...existing, sharedFailure: 100, canary: 100 });
  assert.deepEqual([canary.faultBlast, fleet.faultBlast], [1, 10]);
  assert.equal(fleet.openIncidents, 0);
  assert(canary.costs.rollback > 0 && canary.recovery > shared.recovery);
  assert.equal(fleet.repoHours, fleet.history.reduce((sum, h) => sum + h.downHours, 0));
  assert.equal(fleet.repoHours, 7 * 10 * 168, "overlapping faults must not add exposures twice");
});

test("independent faults match across worlds; delegation and deferral change real queues", () => {
  const config = { ...quiet, start: "migration", independentFailure: 25 };
  const a = trial(config), b = trial({ ...config, strategy: "Reusable", from: "Reusable" });
  assert.deepEqual(a.history.map(h => h.downHours), b.history.map(h => h.downHours));
  assert(a.incidents > 0 && a.blast < 10 && !b.faultBlast);
  assert(a.product < trial({ ...config, independentFailure: 0 }).product);
  const delayed = trial({ ...config, divergence: 100, defer: 100, delegation: 1, staff: 0 });
  assert(delayed.deferred > 0 && delayed.platformBacklog > 0 && delayed.openIncidents > 0);
  const abandoned = trial({ ...config, divergence: 100, abandon: 100 }, 12);
  assert(abandoned.abandoned > 0 && abandoned.liability > 0);
});

test("migration keeps sunk local assets until validation, then retires only enrolled workflows", () => {
  const c = { ...quiet, start: "migration", strategy: "CAO", migrate: 3, density: 2, eligibility: "frequent" };
  const pending = trial(c, 3), full = trial(c);
  assert.equal(pending.path[1].cost, 0);
  assert.equal(pending.retired, 0);
  assert.equal(pending.graph.length, 30);
  assert.equal(full.planned, 10);
  assert.equal(full.migrated, full.planned);
  assert.equal(full.duplicated, full.retired);
  assert.equal(full.graph.length, 20);
  assert(full.graph.every(a => a.strategy === (a.workflow === 1 ? "CAO" : "Local")));
  for (const kind of ["migration", "validation", "retirement", "duplicate"]) assert(full.costs[kind] > 0);
  const mixed = trial({ ...quiet, portfolio: strategies.map((strategy, i) => ({ repository: i + 1, strategy })),
    authorization: "local", configuration: "platform" });
  assert.deepEqual(mixed.graph.slice(0, 5).map(a => a.strategy), strategies);
  assert(mixed.graph.every(a => a.authorization === "local" && a.configuration === "platform"));
});

test("paired demand, worker paths, physical capacity, team allocation and prices reconcile", async () => {
  const { runs } = await resolveStudy("centralization-dividend");
  let base;
  for (const strategy of strategies) {
    const a = trial({ strategy, discount: 0 }, 12, 7);
    const eq = [a.attempts, a.potential, a.credits, a.runnerHours, a.demand, a.review, a.workforce];
    base ??= eq;
    assert.deepEqual(eq, base);
    assert.equal(a.useful + a.replaced, a.potential);
    assert.equal(a.workforce, a.platformCapacity + a.localHours + a.product + a.manualHours);
    near(a.cost, (a.localHours + a.platformCapacity) * 60 + a.credits / 100 + a.runnerHours * 2);
    near(a.cost, a.receipts.reduce((sum, e) => sum + e.cost, 0));
    near(a.loss, a.receipts.reduce((sum, e) => sum + (e.loss ?? 0), 0));
    near(a.benefit, a.teams.reduce((sum, t) => sum + t.net, 0));
    near(a.benefit, a.capacityRecovered * 60 - a.runnerHours * 2 - a.credits / 100 - a.loss);
    const config = { strategy, repositories: 10, start: "migration", estimand: "native", growth: 2, churn: 1, shock: 5 };
    const direct = trial(config, 36, 7);
    const { states } = await run({ ...runs[0], config: { ...config, detailed: 1 }, steps: 36, trajectory: true });
    assert.deepEqual(states, direct.path);
    assert(direct.path.every(row => Object.values(row).every(Number.isFinite)));
    assert.equal(direct.history.at(-1).week, 156);
  }
});

test("worker portfolio rules can transfer ownership without changing the workflow family", async () => {
  const { runs: [input] } = await resolveStudy("centralization-dividend");
  const config = { ...quiet, start: "migration", trace: true, portfolio: [
    { repository: 1, strategy: "Local", owner: "platform" },
    { repository: 2, strategy: "CAO", authorization: "local" },
  ] };
  const { state } = await run({ ...input, config });
  const { graph } = JSON.parse(state.evidence);
  assert.equal(state.migrated, 2);
  assert.equal(graph[0].owner, "platform");
  assert.equal(graph[1].authorization, "local");
  assert.equal(graph[1].execution, "platform");
  assert.equal(graph[2].owner, "team-1");
  const hosted = trial({ ...quiet, start: "migration", execution: "platform" });
  assert.equal(hosted.builds, 0);
  assert.equal(hosted.platformCapacity, 26 * 40);
  assert(hosted.costs.inventory > 0 && hosted.costs.operations > 0);
});

test("unfunded variants retain the working predecessor and an outstanding obligation", () => {
  const settings = { ...quiet, start: "migration", heterogeneity: 100, exceptions: 0, customization: 0 };
  for (const strategy of ["CAO", "Hybrid"]) {
    const result = trial({ ...settings, strategy });
    assert(result.abandoned > 0 && result.liability > 0);
    assert.equal(result.uninstalled, result.abandoned);
    assert.equal(result.planned - result.migrated, result.abandoned);
    for (const a of result.graph.filter(a => a.abandoned))
      assert(result.graph.some(b => b.repository === a.repository && b.strategy === "Local" && b.version));
  }
});

test("payback can reverse or never happen; threshold screens retain distinct crossings", () => {
  const path = values => values.map((benefit, i) => ({ month: i + 1, benefit }));
  const local = path([0, 0, 0, 0]);
  assert.deepEqual(dividend(path([0, 1, -1, 2]), local), { first: 2, sustained: 4, differences: [0, 1, -1, 2] });
  assert.equal(dividend(local, local).first, null);
  assert.equal(dividend(path([1, 2, 0, 0]), local).sustained, null);
  assert.throws(() => dividend(path([1]), local), /Unmatched/);
  assert.deepEqual(crossings([-1, 1, -1, 2].map((mean, x) => ({ mean, x }))).transitions.map(t => t.enters),
    [true, false, true]);
});

test("offline ownership calibration distinguishes unobserved data from zero", () => {
  assert.throws(() => ownershipTargets({ repositories: [{ repository: "org/a" }] }), /No observed/);
  const observations = { repositories: [{ repository: "org/a", commits: [] }], repairHours: [1, 3],
    upgradeLatency: [24], versions: [{ current: 2, latest: 2 }, { current: 1, latest: 3 }], support: 0 };
  assert.deepEqual(ownershipTargets(observations), { modifications: 0, support: 0, skewRate: .5, multiVersionLag: .5,
    repairEffort: 2, upgradeLatency: 24 });
  const input = { observations: { repositories: observations.repositories }, settings: { ...quiet, repositories: 1 },
    months: 12, seeds: [3, 4], bounds: { frequency: [0, 10] }, trials: 11 };
  const { fit, profile } = fitOwnership(input);
  assert.equal(fit.loss, 0);
  assert.equal(trial(profile, 12).modifications, 0);
});
