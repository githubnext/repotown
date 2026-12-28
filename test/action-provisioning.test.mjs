import assert from "node:assert/strict";
import { test } from "node:test";
import { createActionRuntime } from "../src/engine/action-runtime.js";
import { defineActions } from "../src/engine/actions.js";
import { forecast } from "../src/engine/action-provisioning.js";
import { provisioningWorkload } from "../public/cracktro/studies/provisioning-workload.js";

const event = { repository: "org/api", organization: "org", type: "push" };
const workflow = (n = 1) => defineActions({ on: ["push"], jobs: [{ id: "test",
  strategy: { matrix: { i: Array.from({ length: n }, (_, i) => i) } }, steps: [{ step: "test", seconds: 20 }] }] });
const pool = { id: "cpu", organization: "org", labels: ["ubuntu-latest"], max: 4, provision: 10, cooldown: 5, idleExpiry: 5 };
const runtime = (control = {}, overrides = {}) => createActionRuntime({
  provisioning: { policy: "reactive", interval: 5, ...control }, pools: [{ ...pool, ...overrides }] });
const events = (r, type) => r.inspect().events.filter(e => e.type === type);

test("pending starts are counted once, replay through startup and drain conserves runner seconds", () => {
  const r = runtime({ quotas: { org: 2 } }, { pendingLimit: 1, startup: { samples: [10, 10] } });
  r.submit(event, "ci", workflow(4));
  r.advance(9);
  assert.equal(events(r, "requested").length, 1);
  assert.equal(events(r, "fleet decision").at(-1).pending, 1);
  const replay = createActionRuntime({}, JSON.parse(JSON.stringify(r.snapshot())));
  for (const sim of [r, replay]) {
    sim.advance(20);
    assert.equal(events(sim, "requested").length, 2);
    assert.equal(sim.inspect().runners.filter(row => row.phase === "busy").length, 2);
    sim.resize("cpu", 0);
    sim.advance(21);
    assert.ok(sim.inspect().runners.every(row => row.phase === "draining"));
    sim.advance(50);
    sim.check();
    assert.equal(sim.inspect().runners.length, 0);
    assert.equal(sim.inspect().totals.service, 40);
    assert.equal(sim.inspect().totals.offline, 20);
    assert.equal(events(sim, "terminated").length, 2);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(r.snapshot())), JSON.parse(JSON.stringify(replay.snapshot())));
});

test("failed starts consume credits, respect backoff and do not leak capacity", () => {
  const r = runtime({ policy: "budget-constrained", budget: 2, budgetHorizon: 1 }, { startupFailure: 1, startupCost: 1 });
  r.submit(event, "ci", workflow());
  r.advance(100);
  assert.deepEqual(events(r, "requested").map(e => e.at), [0, 15]);
  assert.equal(events(r, "failed").length, 2);
  assert.equal(r.inspect().totals.infrastructure, 2);
  assert.equal(r.inspect().runners.length, 0);
  assert.equal(r.inspect().totals.service, 0);
  r.check();
});

test("warm reservations expire in prepaid quanta and never overrun the shared organization budget", () => {
  const r = runtime({ budget: 5, up: 3 }, { warm: 1, idlePrice: .1, quantum: 10, startupCost: 2 });
  r.advance(41);
  assert.equal(r.inspect().totals.infrastructure, 5);
  assert.equal(r.inspect().runners.length, 0);
  assert.equal(events(r, "requested").length, 1);
});

test("known schedules anticipate matrix demand only on compatible hardware", () => {
  const r = createActionRuntime({ provisioning: { policy: "hybrid", interval: 10, quotas: { org: 2 } },
    pools: [pool, { ...pool, id: "gpu", gpu: 1, labels: ["gpu"], provision: 30 }] });
  r.register(event.repository, "sweep", defineActions({ on: ["schedule"], cron: "1 * * * *", jobs: [
    { id: "build", runsOn: "gpu", hardware: { gpu: 1 }, steps: [{ step: "build", seconds: 20 }] },
    { id: "test", needs: ["build"], runsOn: "gpu", strategy: { matrix: { i: [1, 2, 3] } },
      steps: [{ step: "test", seconds: 20 }] },
  ] }), { organization: "org" });
  r.advance(19);
  assert.equal(events(r, "requested").length, 0);
  r.advance(50);
  assert.deepEqual(events(r, "requested").map(e => [e.at, e.pool]), [[20, "gpu"], [20, "gpu"]]);
  assert.equal(r.inspect().runs.length, 0);
  r.advance(130);
  assert.equal(r.inspect().totals.successful, 1);
  r.check();
});

test("latent service, failures and future outages cannot change earlier forecasts", () => {
  const decisions = seconds => {
    const r = runtime({ policy: "predictive" }, { outages: [{ start: seconds, end: seconds + 1 }] });
    r.submit(event, "ci", workflow(), { durations: { test: seconds }, failure: seconds === 100 });
    r.advance(15);
    return events(r, "fleet decision");
  };
  assert.deepEqual(decisions(100), decisions(200));
  const uniform = Array.from({ length: 100 }, (_, i) => i);
  const { paths, lower, upper } = forecast(uniform, 40, 1, 1);
  assert.equal(paths.length, 100);
  assert.equal(uniform.filter(x => x + 40 >= lower && x + 40 <= upper).length, 80);
});

test("fixed inventory preserves the original static grant order and service", () => {
  const outcomes = [undefined, { policy: "static" }].map(provisioning => {
    const r = createActionRuntime({ capacity: 2, provisioning });
    r.submit(event, "ci", workflow(5));
    r.advance(120);
    r.check();
    return [r.inspect().totals, r.inspect().runs, r.inspect().resources];
  });

  test("bounded lifecycle exploration preserves grant, pending and retirement invariants", () => {
    function explore(r, depth) {
      r.check();
      const { runners, fleet, totals, resources } = r.inspect();
      const [s] = fleet.pools;
      assert.ok(runners.length <= 2 && totals.infrastructure <= 4);
      assert.equal(s.requests, s.ready + s.failed + runners.filter(row => row.phase === "provisioning").length);
      assert.ok(resources.occupied + totals.offline <= totals.capacity);
      if (!depth) return;
      for (const action of ["submit", "cancel", "tick", "outage"]) {
        const next = r.branch();
        if (action === "submit") next.submit(event, "ci", workflow(2));
        if (action === "cancel" && next.pending) next.cancel(next.inspect().runs.find(run => !run.conclusion).id);
        if (action === "outage") next.setOnline("cpu", false);
        next.advance(next.now + 5);
        explore(next, depth - 1);
      }
    }
    explore(runtime({ budget: 4, quotas: { org: 2 } }, { startupCost: 1, pendingLimit: 1 }), 4);
  });
  assert.deepEqual(outcomes[0], outcomes[1]);
});

test("unseen regime pairs offers, incident clocks and common latent executions across policies", () => {
  const [a, b] = ["reactive", "hybrid"].map(scaling => {
    const w = provisioningWorkload({ scenario: "shift", scaling }, 151);
    w.advance(3600);
    return w;
  });
  assert.deepEqual(a.offers, b.offers);
  assert.equal(a.offers.filter(o => o.at === 2030).length, 30);
  assert.deepEqual(a.outages, b.outages);
  const jobs = w => new Map(w.runtime.inspect().runs.flatMap(r => r.jobs.filter(j => j.conclusion === "success")
    .map(j => [JSON.stringify([r.options.sampleKey, j.id, j.matrix, j.attempt]), j.usage])));
  const x = jobs(a), y = jobs(b);
  const paired = [...x.keys()].filter(key => y.has(key));
  assert.ok(paired.length > 10);
  for (const key of paired) assert.ok(Math.abs(x.get(key) - y.get(key)) < 1e-8);
});
