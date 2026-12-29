import assert from "node:assert/strict";
import test from "node:test";
import { governance } from "../src/engine/governance.js";
import { exportGovernor, governorConfig, securityGovernor } from "../src/engine/ecosystem/security-governor.js";
import { resolveStudy } from "../public/studies.js";
import { run } from "../scripts/study.mjs";
import archive from "../spec/empirical/security-governor-results.json" with { type: "json" };

function trial(config, days = 56) {
  const model = securityGovernor(7, config);
  const path = Array.from({ length: days }, () => model.advance());
  return { path, last: path.at(-1), log: model.decisions };
}

test("authority is deterministic; missing evidence, delay and commitments cannot be bypassed", () => {
  const control = (scope, value) => ({ scope, id: scope, interval: 1, rights: ["capacity"],
    propose: ({ day }) => [{ key: "capacity", value: day > 2 ? 1 : value }] });
  const loop = governance({ initial: { capacity: 2 }, objective: { limit: 3 },
    actuators: { capacity: { min: 1, max: 3, delay: 2, minimum: 3, cost: 2, needsEvidence: true } },
    controllers: [control("agent", 1), control("enterprise", 3)] });
  loop.step(1, null, 2);
  assert.deepEqual(loop.history.map(d => d.outcome), ["unknown", "unknown"]);
  assert.equal(loop.step(2, {}, 2).cost, 2);
  assert.equal(loop.history[3].authority, "enterprise");
  assert.equal(loop.history[3].outcome, "deny");
  assert.equal(loop.step(3, {}, 2).active.capacity, 2);
  assert.equal(loop.history[4].outcome, "defer");
  assert.equal(loop.step(4, {}, 2).active.capacity, 3);
  loop.measure(4, { completed: 2 });
  assert.deepEqual(loop.history[2].result, { completed: 2 });
  for (const day of [5, 6, 7]) assert.equal(loop.step(day, {}, 1).cost, 0);
  assert.equal(loop.step(8, {}, 2).cost, 2);
});

test("decision history snapshots reused observations and nested controller memory", () => {
  const loop = governance({ initial: { capacity: 1 }, objective: { limit: 2 },
    actuators: { capacity: { min: 1, max: 2, delay: 1, minimum: 0, cost: 1 } },
    controllers: [{ id: "planner", scope: "workflow", interval: 1, rights: ["capacity"],
      propose({ observation }, state) {
        (state.samples ??= []).push(observation.queue);
        return [{ key: "capacity", value: 2 }];
      } }] });
  const receipt = { queue: 3 };
  loop.step(1, receipt, 1);
  receipt.queue = 5;
  loop.step(2, receipt, 1);
  assert.equal(loop.history[0].observation.queue, 3);
  assert.deepEqual(loop.history[0].state.samples, [3]);
});

test("operational observation is delayed, censored and independent of ground truth", () => {
  const config = { coverage: 100, sampling: 100, uncertainty: 0, latency: 5 };
  const { path, log } = trial(config);
  assert.equal(path[4].observation, null);
  assert.equal(path[5].observation.at, 1);
  for (const { observation: o } of log) {
    if (!o) continue;
    for (const key of ["stock", "latent", "debt", "verified", "introduced", "eliminated", "exposure"])
      assert.ok(!Object.hasOwn(o, key));
  }
  const blind = trial({ ...config, retention: 5 });
  assert.ok(blind.path.every(r => r.estimate === -1));
  assert.equal(blind.last.switches, 0);
  assert.ok(blind.last.debt > 0);
});

test("shadow changes no execution, lease or spending and replays deterministically", () => {
  const shadow = trial({ shadow: 1, delegated: 1 });
  assert.deepEqual(shadow.path, trial({ controller: "open" }).path);
  assert.ok(shadow.log.some(d => d.shadow));
  assert.deepEqual(shadow.log, trial({ shadow: 1, delegated: 1 }).log);
  assert.equal(trial({ controller: "adaptive", shadow: 1 }).last.overhead, 0);
  const adaptive = trial({ controller: "adaptive" });
  assert.equal(adaptive.log[0].day, 14);
  assert.equal(adaptive.log[0].applied, 21);
});

test("bounded interventions conserve debt, campaign offers, runner leases and daily credits", () => {
  assert.throws(() => governorConfig({ warmup: 365 }), /horizon/);
  assert.throws(() => governorConfig({ controller: "fixed", fixed: { extra: 2 } }), /extra/);
  const config = { controller: "fixed", fixed: { extra: 1, pace: 0, admission: 0, release: 3, responders: 1 } };
  assert.deepEqual(JSON.parse(JSON.stringify(exportGovernor(config))).assumptions.fixed, config.fixed);
  const { path, last } = trial(config);
  assert.equal(path[6].online, 1);
  assert.equal(path[7].online, 2);
  assert.equal(last.offered, trial({ controller: "open" }).last.offered);
  assert.ok(last.rejected > 0);
  for (const m of path) {
    if (m.day > 1) assert.equal(m.admission, 0);
    assert.equal(m.stock, m.introduced - m.eliminated);
    assert.equal(m.stock, m.latent + m.findings + m.pending + m.unverified + m.residual);
    assert.equal(m.stock, m.recent + m.middleAge + m.older);
    assert.equal(m.offered, m.rejected + m.automated + m.deferred);
    assert.ok(m.inference + m.overhead + m.leased <= 24 * m.day);
    assert.ok(m.verified <= m.eliminated && m.signoffs >= m.verified);
  }
});

test("a hold-only agent cannot propose new repairs after the autonomy cap takes effect", () => {
  const model = securityGovernor(7, { controller: "fixed", fixed: { autonomy: 2 } });
  for (let day = 1; day <= 56; day++) model.advance();
  const start = model.decisions.find(d => d.key === "autonomy").applied;
  const events = model.events().filter(e => e.day >= start);
  const holds = new Set(events.filter(e => e.type === "hold-approved" && e.actor === "agent").map(e => e.subject));
  const repairs = events.filter(e => e.type === "repair" && holds.has(e.subject));
  assert.ok(repairs.length > 0);
  assert.ok(repairs.every(e => e.actor === "maintainer"));
});

test("fan-out limits count child sessions, not staffed-day human requests", () => {
  const config = { controller: "fixed", scenario: "steady", fixed: { fanout: 0 } };
  assert.equal(trial({ ...config, demand: 1 }, 8).last.rejected, 0);
  const { path } = trial({ ...config, demand: 2 }, 8);
  for (const m of path) assert.equal(m.rejected, m.day - 1);
});

test("transferring a second reviewer cannot add desk time when only one is present", () => {
  function deskClock(responders) {
    const model = securityGovernor(7, { controller: "fixed", scenario: "shortage", warmup: 14, fixed: { responders } });
    for (let day = 1; day <= 28; day++) model.advance();
    return model.events().filter(e => e.type === "requested").map(e => e.at);
  }
  assert.deepEqual(deskClock(2), deskClock(1));
});

test("registered worker agrees with control-room replay through the recovery window", async () => {
  const { runs } = await resolveStudy("security-governor");
  const attempt = runs.find(r => r.arm === "Hybrid" && r.seed === 7);
  const { state } = await run(attempt);
  const { last } = trial(attempt.config, attempt.steps);
  for (const [key, value] of Object.entries(state)) assert.equal(value, last[key], key);
  const recorded = archive.panel.entries.find(e => e.id === attempt.arm).rows.find(r => r.seed === attempt.seed);
  for (const [key, value] of Object.entries(state)) {
    if (Object.hasOwn(recorded, key)) assert.equal(Number(value.toFixed(5)), recorded[key], key);
  }
  assert.ok(last.automated < last.offered);
  const populations = [archive.training, archive.validation.panel, archive.adverse.panel, archive.panel.panel];
  const seeds = [...populations.flatMap(rows => rows.map(r => r.seed)), ...archive.stress.seeds];
  assert.equal(new Set(seeds).size, seeds.length);
});
