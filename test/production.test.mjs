import { test } from "node:test";
import assert from "node:assert/strict";
import C from "../public/engine/city.js";
import { createProduction, flightAt, forecastProduction, intensities, restoreProduction } from "../src/engine/production.js";
import { defineProduction, decideResponse } from "../src/engine/playbooks/on-call.js";
import { observeTraffic } from "../src/engine/telemetry.js";

const initial = { id: "initial", quality: 1, debt: 0, size: 0 };
const bad = { id: "bad", quality: 0, debt: 1, size: 500 };
const create = (config = {}, seed = 3) => createProduction({ seed, initial, roster: ["a", "b"], config });
test("production pool shocks survive journal replay and couple separate repositories", () => {
  const make = (repository, pool = "west") => createProduction({ seed: 42, repository, initial, roster: ["a"],
    config: { baseline: .2, rollout: { stages: [.5], window: 2 } },
    dependenceProfile: { pool, model: "shock", share: 1 } });
  assert.throws(() => make("a", ""), /production pool/);
  const a = make("a"), b = make("b");
  const history = advance(a, 144).healthHistory;
  assert.deepEqual(history, advance(b, 144).healthHistory);
  assert.notDeepEqual(history, advance(make("b", "east"), 144).healthHistory);
  const restored = restoreProduction(a.save());
  assert.deepEqual(advance(a, 12), advance(restored, 12));
});
function advance(sim, n = 1) {
  for (let i = 0; i < n; i++) sim.step();
  return sim.snapshot();
}

test("production staffing uses resident calendars but on-call response remains available", () => {
  const calendars = { a: { shifts: [{ day: 0, start: 600, end: 1020 }] } };
  const p = createProduction({ seed: 3, initial, roster: ["a", "b"], calendars,
    config: { baseline: 0, rollout: { stages: [.5], window: 2 } } });
  assert.equal(advance(p).engineers[0].activity, "resting");
  assert.equal(advance(p, 3).engineers[0].activity, "monitoring");
  const copy = restoreProduction(JSON.parse(JSON.stringify(p.save())));
  assert.deepEqual(advance(copy, 4), advance(p, 4));

  const incident = createProduction({ seed: 3, initial, roster: ["a", "b"], calendars,
    config: { baseline: 1, weather: "storm", delay: 0 } });
  incident.request(bad);
  const s = advance(incident);
  assert.equal(s.engineers[0].activity, "responding");
  assert.equal(s.engineers[0].efficiency, 0);
  assert.equal(s.engineers[1].activity, "developing");
});

test("a page during an explicit absence waits for the responder to return", () => {
  const incident = createProduction({ seed: 3, initial, roster: ["a", "b"],
    calendars: { a: { absences: [{ start: 9 * 3600, end: 10 * 3600 }] } },
    config: { baseline: 1, weather: "storm", delay: 0, rollout: { stages: [.5], window: 2 } } });
  incident.request(bad);
  const pending = advance(incident, 3);
  assert.equal(pending.incident.stage, "detected");
  assert.equal(pending.incident.engineeringHours, 0);
  assert.equal(pending.engineers[0].activity, "resting");
  const copy = restoreProduction(JSON.parse(JSON.stringify(incident.save())));
  const back = advance(incident);
  assert.deepEqual(advance(copy), back);
  assert.equal(back.engineers[0].activity, "responding");
  assert.equal(back.incident.stage, "acknowledged");
});

test("town production receives the resident calendar", () => {
  const input = { ...C.emptyCity("sample/airport"), deployments: [{ id: "site" }] };
  const world = C.createWorld(input, { production: { baseline: 0, order: ["mona"] }, step: .25,
    simulation: { developers: { mona: { calendar: { shifts: [] } } } } });
  world.step();
  assert.equal(world.production.engineers.find(e => e.id === "mona").activity, "resting");
});

test("town production applies team and individual calendar precedence", () => {
  const input = { ...C.emptyCity("sample/airport"), deployments: [{ id: "site" }] };
  const world = C.createWorld(input, { production: { baseline: 0, order: ["mona"] }, step: .25,
    simulation: { calendar: { shifts: [] }, teamCalendars: { blue: {} },
      developers: { mona: { team: "blue", calendar: { shifts: [] } }, ducky: { team: "blue" } } } });
  world.step();
  assert.equal(world.production.engineers.find(e => e.id === "mona").activity, "resting");
  assert.equal(world.production.engineers.find(e => e.id === "ducky").activity, "developing");
});

test("production staffing follows a Friday simulation start", () => {
  const input = { ...C.emptyCity("sample/airport"), deployments: [{ id: "site" }] };
  const world = C.createWorld(input, { production: { baseline: 0, order: ["mona"] }, step: .25,
    simulation: { startSecond: 4 * 24 * 3600 + 16 * 3600 } });
  world.step();
  assert.equal(world.production.engineers.find(e => e.id === "mona").activity, "monitoring");
  for (let i = 0; i < 3; i++) world.step();
  assert.equal(world.production.engineers.find(e => e.id === "mona").activity, "resting");
});

test("production staffing follows the UTC scenario start", () => {
  const input = { ...C.emptyCity("sample/airport"), deployments: [{ id: "site" }] };
  const world = C.createWorld(input, { production: { baseline: 0, order: ["mona"] }, step: .25,
    simulation: { startDate: "2026-12-25T16:00:00Z" } });
  world.step();
  assert.equal(world.production.engineers.find(e => e.id === "mona").activity, "monitoring");
  for (let i = 0; i < 3; i++) world.step();
  assert.equal(world.production.engineers.find(e => e.id === "mona").activity, "resting");
});

test("production staffing observes a configured UTC holiday", () => {
  const input = { ...C.emptyCity("sample/airport"), deployments: [{ id: "site" }] };
  const world = C.createWorld(input, { production: { baseline: 0, order: ["mona"] }, step: .25,
    simulation: { startDate: "2026-12-25T16:00:00Z",
      calendar: { absences: [{ start: "2026-12-25T00:00:00Z", end: "2026-12-26T00:00:00Z" }] } } });
  world.step();
  assert.equal(world.production.engineers.find(e => e.id === "mona").activity, "resting");
});

test("aircraft interpolate measured traffic without running ahead of production", () => {
  const sample = traffic => advance(createProduction({ seed: 3, initial, roster: ["a"], startHours: 10, config: { baseline: 0, traffic } }));
  const quiet = sample(450), busy = sample(900), capped = sample(9000);
  for (const batch of [quiet, busy, capped]) {
    assert.equal(flightAt(batch, 10.25), 0);
    assert.equal(flightAt(batch, 10.375), batch.flight / 2);
    assert.equal(flightAt(batch, 11), batch.flight);
  }
  assert.ok(flightAt(busy, 10.375) > flightAt(quiet, 10.375));
});

test("Production.tla: admission reads the previous freeze, recovery needs consecutive observations", () => {
  const sim = create({ baseline: .05, weather: "storm", delay: 0 });
  const prior = sim.snapshot().version;
  sim.request(bad);
  const outage = advance(sim);
  assert.equal(outage.health, "unavailable");
  assert.equal(outage.incident.stage, "detected");
  assert.deepEqual(outage.freeze.reasons, ["critical"]);
  assert.equal(sim.request({ ...initial, kind: "fix", incident: 1 }), false);
  sim.request({ ...initial, id: "first", size: 40 });
  sim.request({ ...initial, id: "latest", size: 160 });
  for (const stage of ["acknowledged", "investigating", "mitigating"]) {
    const s = advance(sim);
    assert.equal(s.incident.stage, stage);
    assert.equal(s.version.id, "bad");
    assert.equal(s.engineers[0].efficiency, 0);
    assert.equal(s.pending.ordinary, 2);
  }
  const restored = advance(sim);
  assert.equal(restored.history.at(-1).kind, "rollback");
  assert.deepEqual(restored.version, prior);
  assert.equal(restored.health, "unavailable");
  assert.equal(restored.weather, "storm");
  assert.equal(restored.budget, outage.budget);
  assert.equal(restored.flight, 0);
  const recovering = advance(sim);
  assert.ok(recovering.freeze && recovering.flight > 0);
  assert.equal(recovering.incident, null);
  assert.equal(recovering.incidents[0].resolved, 1.5);
  assert.ok(advance(sim, 2).freeze);
  const eligible = advance(sim);
  assert.equal(eligible.freeze, null);
  assert.equal(eligible.freezes[0].duration, eligible.metrics.frozenHours);
  assert.deepEqual(eligible.freezes[0].triggeredBy, ["critical"]);
  assert.equal(eligible.pending.ordinary, 2);
  const delivered = advance(sim);
  assert.equal(delivered.version.id, "latest");
  assert.equal(delivered.version.size, 200);
  assert.equal(delivered.metrics.postFreezeRisk, .4);
  assert.equal(delivered.metrics.resumeHours, .25);
});

test("failure leaves live characteristics intact; admission copies the requested artifact", () => {
  const p = create({ baseline: 0 });
  const prior = p.snapshot().version;
  p.request(bad, false);
  assert.deepEqual(advance(p).version, prior);
  assert.equal(p.snapshot().history[0].status, "failure");
  const mutable = { ...bad };
  p.request(mutable);
  mutable.debt = 0;
  const deployed = advance(p);
  assert.equal(deployed.version.debt, 1);
  deployed.version.quality = 1;
  assert.equal(p.snapshot().version.quality, 0);
});

test("the budget can keep healthy traffic frozen after an authorized fix", () => {
  const p = create({ weather: "storm", baseline: .05, delay: 0, rollback: false, budgetFreeze: true });
  p.request(bad);
  advance(p);
  p.request(initial);
  const s = advance(p, 4);
  assert.equal(s.history.at(-1).kind, "fix");
  assert.equal(s.history.at(-1).incident, s.incidents[0].id);
  assert.equal(s.pending.ordinary, 1);
  assert.ok(s.freeze.reasons.includes("budget"));
  assert.ok(s.budget >= 1);
});

test("observations lag, count request outcomes once, and distinguish no traffic from outage", () => {
  const measure = observeTraffic(defineProduction({ delay: 1, sample: 1, window: 2 }), () => 0);
  assert.equal(measure(.25, "v1", "degraded").observation, null);
  const { observation: o } = measure(.5, "v2", "healthy");
  assert.equal(o.seen.version, "v1");
  assert.equal(o.seen.traces[0].attributes["service.version"], "v1");
  assert.equal(o.seen.logs[0].count, o.failed);
  assert.equal(o.seen.success + o.failed, o.requests);
  assert.equal(o.severity, "major");
  assert.deepEqual(o.notices, ["burn", "budget"]);
  assert.equal(measure(.75, "v2", "healthy").observation.failed, o.failed);
  assert.equal(measure(1, "v2", "healthy").observation.failed, 0);
  const quiet = observeTraffic(defineProduction({ traffic: 0, delay: 0 }), () => 0)(1, "v", "unavailable");
  assert.equal(quiet.observation.budget, null);
  assert.deepEqual(quiet.observation.symptoms, []);
  assert.deepEqual(quiet.telemetry.traces, []);
});

test("storm replay and rotation are independent of response, trace sampling and failure streams", () => {
  const replay = config => {
    const p = create(config);
    const schedule = [];
    for (let i = 0; i < 1344; i++) {
      if (i === 30) p.setWeather("storm");
      if (i === 96) p.setWeather(null);
      p.step();
      const { owner, weather, engineers, incident, health, telemetry } = p.snapshot(false);
      schedule.push(weather);
      assert.equal(owner, Math.floor((i + 1) / 672) % 2 ? "b" : "a");
      assert.ok(!incident || incident.owner === owner);
      assert.equal(health === "unavailable", telemetry.success === 0);
      assert.ok(engineers.every(e => e.fatigue >= 0 && e.fatigue <= 1 && (!e.efficiency || e.activity !== "responding")));
    }
    assert.ok(schedule.slice(30, 96).every(w => w === "storm"));
    return { schedule, state: p.snapshot(), truth: p.truth() };
  };
  const first = replay({});
  assert.deepEqual(first, replay({}));
  assert.deepEqual(first.schedule, replay({ intervention: false, sample: 0, baseline: 1 }).schedule);
  assert.ok(!("faults" in first.state) && first.truth.faults.length > 0);
});

test("an unresolved incident crosses the weekend; outgoing owner rests without erasing fatigue", () => {
  const p = create({ baseline: 1, recovery: 0, mitigation: 0, allowFix: false, order: ["b", "a"] });
  const before = advance(p, 671);
  assert.equal(before.owner, "b");
  assert.equal(before.engineers[1].fatigue, 1);
  const after = advance(p);
  assert.equal(after.incident.id, before.incident.id);
  assert.equal(after.incident.owner, "a");
  assert.equal(after.engineers[0].activity, "responding");
  assert.equal(after.engineers[1].activity, "resting");
  assert.ok(after.engineers[1].fatigue > .9);
  assert.ok(advance(p, 17).engineers[1].efficiency > 0);
});

test("a delayed night page wakes one engineer once and costs capacity after recovery", () => {
  const sim = create({ baseline: .05, weather: "storm", delay: 52 });
  sim.request(bad);
  const before = advance(sim, 52);
  assert.equal(before.engineers[0].activity, "sleeping");
  assert.equal(before.incident, null);
  const page = advance(sim);
  assert.equal(page.engineers[0].sleepInterruptions, 1);
  assert.equal(page.engineers[0].interrupted, "sleeping");
  assert.equal(page.engineers[1].nightPages, 0);
  assert.equal(advance(sim, 2).engineers[0].nightPages, 1);
  assert.ok(page.engineers[0].fatigue > 0);
});

test("equal observable histories give equal actions irrespective of hidden faults", () => {
  for (const stage of ["detected", "acknowledged", "investigating", "mitigating"]) {
    const observed = { stage, symptoms: ["errors"], weather: "clear", version: { ...bad, previous: "initial", at: 1 },
      at: 2, affected: "bad", rollback: true, allowFix: true };
    const left = { ...observed, fault: "regression", hazard: 9, future: "storm" };
    const right = { ...observed, fault: null, hazard: 0, future: "clear" };
    assert.deepEqual(decideResponse(left), decideResponse(right));
  }
});

test("one-step failure rate matches the exponential hazard; exposure decays", () => {
  const config = defineProduction({ weather: "clear", baseline: .4 });
  const n = 5000, expected = -Math.expm1(-.4 / 4);
  let failures = 0;
  for (let seed = 0; seed < n; seed++) {
    const p = create(config, seed);
    p.step();
    failures += Number(p.snapshot(false).health !== "healthy");
  }
  assert.ok(Math.abs(failures / n - expected) < 5 * Math.sqrt(expected * (1 - expected) / n));
  const v = { ...bad, at: 0, risk: 1 };
  assert.ok(intensities(v, 1, 12, config) < intensities(v, 1, 0, config));
});

test("only merged work changes queued versions; a synthetic airport files follow-ups, never live data", () => {
  const input = { ...C.emptyCity("sample/airport"), deployments: [{ id: "site", environment: "github-pages", status: "success" }],
    pulls: [{ id: "p", state: "open", health: 20, size: 500 }] };
  const game = { seed: 3, production: { version: 1, contributes: [{ point: "simulation.onCall",
    policy: { order: ["mona"], baseline: 1, weather: "storm", delay: 0 } }] } };
  const world = C.createWorld(input, game);
  assert.equal(world.production.owner, "mona");
  assert.equal(world.production.version.quality, .9);
  world.update({ ...input, pulls: [{ ...input.pulls[0], state: "merged" }] });
  assert.equal(world.production.version.quality, .9);
  for (let i = 0; i < 7; i++) world.step();
  assert.equal(world.production.version.quality, .2);
  assert.equal(world.production.version.size, 500);
  for (let i = 0; i < 600; i++) world.step();
  assert.ok(world.model.entities.some(e => e.kind === "issue" && e.label.startsWith("Improve reliability")));
  assert.deepEqual(world.errors, []);
  assert.equal(C.createWorld(input, game, { live: true }).production, null);
  assert.throws(() => C.defineGame({ production: { delay: -1 } }), /delay/);
});

test("Pages deploys the dispatch snapshot, not a merge made while the build was running", () => {
  const input = { ...C.emptyCity("sample/airport"), deployments: [{ id: "site", environment: "github-pages" }],
    runs: [{ id: "docs", status: "success", workflow: { on: ["workflow_dispatch"],
      jobs: [{ id: "docs" }, { id: "deploy", needs: ["docs"] }] } }] };
  const w = C.createWorld(input, { production: { baseline: 0 }, seed: 0 });
  w.dispatchRun("docs");
  w.update({ ...input, pulls: [{ id: "late", state: "merged", health: 15, size: 300 }] });
  for (let i = 0; i < 210; i++) w.step();
  assert.equal(w.production.version.id, "build-1");
  assert.equal(w.production.version.quality, .9);
  w.dispatchRun("docs");
  for (let i = 0; i < 210; i++) w.step();
  assert.equal(w.production.version.quality, .15);
  assert.equal(w.production.version.size, 300);
});

test("an operational interruption suspends a real coding claim without dropping its reservation", () => {
  const world = C.createWorld({ ...C.emptyCity("sample/prod"), issues: [{ id: "i" }], deployments: [{ id: "x" }] },
    { production: { order: ["mona"], baseline: 1, delay: 0, recovery: 0, mitigation: 0, allowFix: false },
      seed: 3, simulation: { meetings: [] } });
  world.playbooks.enable(C.playbooks[3], ["mona"]);
  for (let i = 0; i < 65; i++) world.step();
  const board = world.playbooks, job = board.save().jobs[0];
  assert.equal(board.status("mona").interrupted.target, "i");
  assert.equal(board.status("mona").doing, null);
  for (let i = 0; i < 60; i++) world.step();
  assert.deepEqual(board.save().jobs[0], job);
  assert.equal(world.production.engineers.find(e => e.id === "mona").efficiency, 0);
});

test("a person's deploy freeze holds ordinary releases until lifted and a paged responder takes over", () => {
  const sim = create({ baseline: 0, delay: 0 });
  sim.hold(true);
  sim.request({ ...initial, id: "held", size: 50 });
  let s = advance(sim, 8);
  assert.equal(s.version.id, "initial");
  assert.deepEqual(s.freeze.triggeredBy, ["manual"]);
  sim.hold(false);
  s = advance(sim, 4);
  assert.equal(s.freeze, null);
  assert.equal(s.version.id, "held");
  sim.assign("b");
  s = sim.snapshot();
  assert.equal(s.owner, "b");
  assert.equal(s.rotations.at(-1).override, true);
  assert.throws(() => sim.assign("nobody"), /eligible/);
});

test("the production forecast replays the same seeded sky production steps through", () => {
  const sim = create({ baseline: 0, stormChance: .3, rainChance: .3 }, 11);
  const forecast = forecastProduction(11, { stormChance: .3, rainChance: .3 }, 0, 72);
  for (let i = 0; i < 288; i++) {
    const { at, weather } = advance(sim);
    assert.equal(forecast.find(p => p.start <= at && at < p.end).weather, weather);
  }
  assert.ok(new Set(forecast.map(p => p.weather)).size > 1);
});

test("a town forecasts the airport's weather and reports merged pull requests once they reach production", () => {
  const input = { ...C.emptyCity("sample/ship"), deployments: [{ id: "site", environment: "production", status: "success" }],
    pulls: [{ id: "p", state: "open", size: 40 }] };
  const world = C.createWorld(input, { seed: 4, production: { order: ["mona"], baseline: 0, delay: 0 } });
  const shipped = [];
  world.on("production:shipped", event => shipped.push(event));
  const [now] = world.forecast(1);
  assert.equal(now.weather, world.weather);
  world.freezeDeploys(true);
  world.update({ ...input, pulls: [{ ...input.pulls[0], state: "merged" }] });
  for (let i = 0; i < 30; i++) world.step();
  assert.deepEqual(shipped, []);
  world.freezeDeploys(false);
  for (let i = 0; i < 30; i++) world.step();
  assert.deepEqual(shipped.map(e => e.pulls), [["p"]]);
  world.setOnCall("mona");
  assert.throws(() => world.setOnCall("nobody"), /eligible/);
});
