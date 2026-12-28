import assert from "node:assert/strict";
import test from "node:test";
import { fridayPair } from "../public/cracktro/studies/friday-release-model.js";
import { scenario } from "../public/cracktro/studies/monday-morning-model.js";
import recipe from "../public/cracktro/studies/friday-release.json" with { type: "json" };
import registered from "../spec/empirical/friday-release-registered.json" with { type: "json" };
import { runTrials } from "../scripts/study.mjs";
import { summarizeFriday } from "../scripts/friday-release.mjs";
import { replayFriday } from "../scripts/friday-release-replay.mjs";
import { createPortfolio } from "../src/engine/portfolio.js";
import { portfolioObserver } from "../src/engine/portfolio-provenance.js";
import { portfolioCalendars, slotAvailable } from "../src/engine/portfolio-calendars.js";
import { createProvenance, authorityAt, temporalBetween, traceProvenance } from "../src/engine/provenance.js";
import { responseDesk } from "../src/engine/ecosystem/response.js";
import { weekendPortfolio } from "../src/engine/enterprise-example.js";
import { random } from "../src/engine/util.js";
import * as calendar from "../src/engine/playbooks/calendar.js";

const tools = { scenario, createPortfolio, portfolioObserver, createProvenance, authorityAt, temporalBetween,
  responseDesk, weekendPortfolio, random, portfolioCalendars, slotAvailable, ...calendar };
const pair = policy => fridayPair(1, policy, tools);

test("Friday response preserves causal order, exposure union and the measurement boundary", () => {
  const run = pair({ release: "continuous", staffing: "local" });
  for (let hour = 0; hour < 12 * 168; hour++) run.step();
  const end = run.read();
  for (let hour = 0; hour < 2 * 168; hour++) run.step();
  const result = run.read(), rows = run.events();
  assert.equal(result.humanHours, end.humanHours);
  assert.equal(result.pending, end.pending);
  assert.ok(result.triggered > 0 && result.contained > 0 && result.recovered > 0);
  assert.ok(result.reopened > 0);
  assert.ok(result.operatorHours > 0 && result.operatorWaitHours > 0);
  assert.ok(result.contained <= result.acknowledged && result.recovered <= result.contained);
  assert.equal(result.incidents.length, result.triggered);
  for (const incident of result.incidents) {
    assert.ok(incident.onset >= 2 * 168 * 60 && incident.onset < 12 * 168 * 60);
    for (const stage of ["detection", "acknowledgement", "containment", "recovery"])
      assert.ok(incident[stage] === -1 || incident[stage] >= incident.onset);
  }

  const signals = rows.filter(e => e.type === "signal");
  const holds = new Map(rows.filter(e => e.type === "contain").map(e => [e.subject, e.at]));
  const recovery = new Map(rows.filter(e => e.type === "verified-recovery").map(e => [e.subject, e.at]));
  let exposure = 0;
  for (let minute = 2 * 168 * 60; minute < 12 * 168 * 60; minute += 15) {
    const active = new Set(signals.filter(e => e.at <= minute && (holds.get(e.subject) ?? Infinity) > minute &&
      (recovery.get(e.subject) ?? Infinity) > minute).flatMap(e => e.services));
    exposure += 15 * ((active.has("application") ? 500 : 0) + (active.has("platform") ? 250 : 0));
  }
  assert.equal(result.customerMinutes, exposure);
  const humanService = rows.filter(e => ["work", "approve", "reconstruct", "deployment-operator"].includes(e.type) &&
    ["sam", "bea"].includes(e.actor));
  assert.equal(new Set(humanService.map(e => `${e.actor}:${e.at}`)).size, humanService.length);
  for (const signal of signals.filter(e => Number(e.subject.split("-")[2]) === 0)) {
    const deployment = rows[signal.parents[0] - 1];
    assert.equal(deployment.type, "deploy");
    assert.ok(deployment.at < signal.at);
  }
  for (const service of rows.filter(e => e.type === "desk-service" && e.stage === "triage")) {
    const report = traceProvenance(rows, service.id).find(e => e.type === "report" && e.subject === service.subject);
    assert.ok(report && service.temporal.start >= report.at);
  }
  const hold = rows.find(e => e.type === "contain");
  const chain = traceProvenance(rows, hold.id);
  assert.ok(chain.some(e => e.type === "containment-authorized"));
  assert.ok(chain.some(e => e.type === "authorization-decision"));
  assert.ok(chain.some(e => e.type === "inspection"));
  const signal = chain.find(e => e.type === "signal" && e.subject === hold.subject);
  const response = temporalBetween(rows, signal.id, hold.id);
  assert.equal(Object.values(response.totals).reduce((a, b) => a + b, 0), hold.at - signal.at);
  const explanation = run.explain(hold.subject);
  assert.equal(explanation.onset, signal.at);
  assert.deepEqual(explanation.stages.containment.evidence, response);
  assert.equal(explanation.stages.recovery.at, recovery.get(hold.subject));
  assert.throws(() => run.explain("missing"), /Unknown or unstarted/);
  const reopened = rows.find(e => e.type === "reopen" && recovery.has(e.subject));
  assert.ok(reopened);
  const verified = rows.find(e => e.type === "verified-recovery" && e.subject === reopened.subject);
  assert.ok(verified && traceProvenance(rows, verified.id).some(e => e.id === reopened.id));
  const cleanRows = run.events("benign");
  assert.ok(cleanRows.every(e => !Object.hasOwn(e, "clean")));
  const observations = events => events.filter(e => e.type === "observation" && e.subject.endsWith("-1"))
    .map(({ subject, actor, repo, at }) => ({ subject, actor, repo, at }));
  assert.deepEqual(observations(rows), observations(cleanRows));
  assert.throws(() => run.step(), /ends at week 14/);
});

test("independent incident arrivals retain their times across release policies", () => {
  const continuous = pair({ release: "continuous", staffing: "local" });
  const cutoff = pair({ release: "cutoff", staffing: "local" });
  for (let hour = 0; hour < 4 * 168; hour++) { continuous.step(); cutoff.step(); }
  const independent = run => run.events().filter(e => e.type === "signal" && e.subject.endsWith("-1"))
    .map(({ subject, at, repo, services, severity }) => ({ subject, at, repo, services, severity }));
  assert.deepEqual(independent(continuous), independent(cutoff));
  assert.ok(independent(continuous).every(event => event.services.length === 2));
  for (let hour = 0; hour < 10 * 168; hour++) cutoff.step();
  assert.ok(cutoff.events().some(event => event.type === "release-wait"));
});

test("incident explanations preserve subsequent simulation outcomes", () => {
  const observed = pair({ release: "continuous", staffing: "local" });
  const control = pair({ release: "continuous", staffing: "local" });
  for (let hour = 0; hour < 4 * 168; hour++) {
    observed.step();
    control.step();
    if (hour % 23 === 0) {
      const signal = observed.events().find(e => e.type === "signal");
      if (signal) {
        const explanation = observed.explain(signal.subject);
        assert.ok(explanation.cutoff >= explanation.onset);
        assert.equal(Object.values(explanation.activity.totals).reduce((a, b) => a + b, 0),
          explanation.cutoff - explanation.onset);
        if (explanation.stages.containment)
          assert.ok(explanation.stages.containment.evidence.elapsed >= 0);
      }
    }
  }
  assert.deepEqual(observed.read(), control.read());
});

test("incident replay compares the same independent arrival across policies", () => {
  const replay = replayFriday({ seed: 1, subject: "case-0-1", policies: ["continuous", "sun"], hours: 336 });
  const [local, sun] = replay.arms;
  assert.equal(local.status, "observed");
  assert.equal(sun.status, "observed");
  assert.ok("explanation" in local && "explanation" in sun && "timeline" in local);
  assert.equal(local.explanation.onset, sun.explanation.onset);
  assert.ok(local.timeline.some(e => e.type === "observation"));
  assert.equal(local.explanation.cutoff, 336 * 60);
  assert.equal(replayFriday({ seed: 1, subject: "case-11-0", policies: ["continuous"], hours: 0 }).arms[0].status,
    "not-observed");
  assert.equal(replayFriday({ seed: 1, subject: "case-0-1", policies: ["continuous"], hours: 24,
    capture: true }).arms[0].calendar.length, 24);
  assert.throws(() => replayFriday({ seed: 1, subject: "bad", policies: ["continuous"], hours: 1 }), /Invalid Friday replay/);
  assert.throws(() => replayFriday({ seed: 1, subject: "case-0-1", policies: ["unknown"], hours: 1 }), /Invalid Friday replay/);
});

test("Friday critical paths conserve elapsed minutes and separate structural waits from competing work", () => {
  const [local, oncall] = replayFriday({ seed: 42, subject: "case-3-1", policies: ["continuous", "oncall"], hours: 1600 }).arms;
  for (const arm of [local, oncall]) {
    assert.ok("critical" in arm);
    const { stages, onset } = arm.explanation;
    assert.equal(arm.earliest.detection, stages.detection.at);
    assert.ok(arm.earliest.recovery < stages.recovery.at);
    for (const key of ["containment", "recovery"]) {
      const { path, delays } = arm.critical[key];
      assert.equal(path.at(-1).event, stages[key].event);
      assert.equal(delays.reduce((n, d) => n + d.end - d.start, 0), stages[key].at - onset);
      assert.ok(delays.every((d, i) => d.start === (i ? delays[i - 1].end : onset)));
      assert.ok(path.some(e => e.type === "authorization-decision"));
      assert.ok(traceProvenance(arm.episodes, stages[key].event).some(e => e.type === "granted"));
    }
    assert.ok(arm.critical.recovery.delays.some(d => d.stage === "deployment" && d.reason === "contention"));
  }
  assert.ok("critical" in local && "critical" in oncall);
  assert.ok(local.critical.containment.delays.some(d => d.reason === "unstaffed" && d.end - d.start > 60 * 60));
  assert.ok(oncall.explanation.stages.containment.at < local.earliest.containment);
  assert.ok(oncall.timeline.some(e => e.type === "desk-handoff"));
});

test("discretionary verification consumes a second authorized person's time before containment", () => {
  const [arm] = replayFriday({ seed: 111, subject: "case-3-1", policies: ["discretionary"], hours: 840 }).arms;
  assert.ok("episodes" in arm);
  const chain = traceProvenance(arm.episodes, arm.explanation.stages.containment.event);
  const choice = chain.find(e => e.type === "security-decision");
  const review = chain.find(e => e.type === "work" && e.subject.startsWith("crosscheck:"));
  assert.ok(choice.decision.verify && review.actor !== choice.actor);
  assert.equal(review.actor, choice.decision.verifier);
  assert.ok(review.at >= choice.at && review.at < chain.find(e => e.type === "authorization-decision").at);
  assert.equal(arm.explanation.stages.recovery, null);
  assert.ok(!arm.critical.recovery);
});

test("hourly calendar frames preserve exposure and deployment accounting", () => {
  const run = pair({ release: "continuous", staffing: "local" });
  for (let hour = 0; hour < 2 * 168; hour++) run.step();
  const before = run.read(), frames = [];
  for (let hour = 0; hour < 24; hour++) {
    run.step();
    frames.push(run.frame());
  }
  const after = run.read();
  assert.equal(frames.reduce((sum, frame) => sum + frame.customerMinutes, 0), after.customerMinutes - before.customerMinutes);
  assert.equal(frames.reduce((sum, frame) => sum + frame.deployments, 0), after.deployments - before.deployments);
  assert.ok(frames.every(frame => frame.operators.length === 3 && frame.deskMinutes >= 0 &&
    frame.operators.every(operator => operator.minute >= 0 && operator.minute < 1440)));
  assert.equal(frames[0].at, (2 * 168 + 1) * 60);
});

test("additional on-call desk slots rotate weekly", () => {
  const run = pair({ release: "continuous", staffing: "oncall" });
  for (let hour = 0; hour < 4 * 168; hour++) run.step();
  const service = run.events().filter(e => e.type === "desk-service" && e.actor.startsWith("oncall-"));
  assert.ok(service.length > 0);
  for (const event of service) {
    const week = Math.floor(event.temporal.start / (168 * 60));
    assert.equal(event.actor, `oncall-${week % 3 + 1}`);
  }
});

test("reopening accepts fresh observations after an inspection in the same time slot", () => {
  const logs = [], callbacks = [];
  const instrumented = { ...tools,
    createProvenance: () => { const log = createProvenance(); logs.push(log); return log; },
    responseDesk: options => { callbacks.push(options.canReopen); return responseDesk(options); },
  };
  fridayPair(1, { release: "continuous", staffing: "local" }, instrumented);
  const log = logs.at(-1), canReopen = callbacks.at(-1);
  assert.ok(log && canReopen);
  const inspection = log.append({ at: 0, type: "inspection", subject: "case", finding: "clear" });
  const evidence = log.append({ at: 0, type: "observation", subject: "case" });
  assert.equal(canReopen("monitor", "case", evidence), true);
  assert.equal(canReopen("monitor", "case", inspection), false);
});

test("the Friday worker has deterministic serial and parallel results", async () => {
  const design = { ...recipe, seeds: [7], arms: {
    Continuous: recipe.arms.Continuous, "Autonomous containment": recipe.arms["Autonomous containment"],
  } };
  const url = new URL("../public/cracktro/studies/friday-release.json", import.meta.url);
  const serial = await runTrials(design, url, 1);
  const parallel = await runTrials(design, url, 2);
  assert.deepEqual(parallel, serial);
  for (const { state } of serial)
    assert.equal(state.defensiveMinutes, state.defensiveHours * 60 + state.deskMinutes);
});

test("every registered Friday arm reproduces the first archived seed through follow-up", async () => {
  assert.deepEqual(registered.recipe, recipe);
  const summary = summarizeFriday(registered.observations);
  assert.equal(summary.blocks, recipe.seeds.length);
  const sentinel = summary.arms["On-call desk"].matchedTiming.fridaySentinel;
  assert.equal(sentinel.containment.pairs, recipe.seeds.length);
  assert.equal(sentinel.detection.minutes, 0);
  assert.ok(sentinel.containment.minutes < 0);
  const url = new URL("../public/cracktro/studies/friday-release.json", import.meta.url);
  const rows = await runTrials({ ...recipe, seeds: [recipe.seeds[0]] }, url, 4);
  assert.deepEqual(rows, registered.observations.filter(row => row.seed === recipe.seeds[0]));
  assert.equal(rows.length, Object.keys(recipe.arms).length);
  for (const { position, state } of rows) {
    assert.equal(position.step, recipe.steps);
    assert.ok(state.triggered > 0);
    assert.equal(state.incidents.length, state.triggered);
    assert.ok(state.contained <= state.acknowledged && state.recovered <= state.contained);
    assert.ok(state.customerMinutes >= state.unattended);
  }
});

test("release replay keeps actual production onset, not scheduled intake, in isolation", () => {
  const seed = recipe.seeds[0], subject = "case-1-0";
  const { arms } = replayFriday({ seed, subject, policies: ["continuous", "cutoff"], hours: 700 });
  for (const arm of arms) {
    assert.ok("explanation" in arm);
    const trial = registered.observations.find(r => r.seed === seed && r.config.policy === arm.policy);
    const incident = trial.state.incidents.find(c => c.id === subject);
    assert.ok(incident.scheduled < incident.onset);
    assert.equal(arm.explanation.onset, incident.onset);
    assert.equal(arm.earliest.detection, incident.detection);
    assert.equal(arm.explanation.stages.containment.at, incident.containment);
    assert.ok(arm.episodes.some(e => e.type === "deploy" && e.at + 60 === incident.onset));
  }
});

test("Friday summaries preserve paired seed blocks and reject incomplete panels", () => {
  const design = { ...recipe, seeds: [7, 19], arms: {
    Continuous: recipe.arms.Continuous, "Friday cutoff": recipe.arms["Friday cutoff"],
  } };
  const state = pair({ release: "continuous", staffing: "local" }).read();
  const rows = Object.entries(design.arms).flatMap(([arm, config]) => design.seeds.map((seed, i) => ({
    arm, config, seed, position: { step: design.steps },
    state: { ...state, customerMinutes: i * 10 + (arm === "Continuous" ? 0 : 3) },
  })));
  const summary = summarizeFriday(rows.toReversed(), design);
  assert.equal(summary.arms["Friday cutoff"].customerMinutes.pairedDifference, 3);
  assert.deepEqual(summary.arms["Friday cutoff"].customerMinutes.paired95, [3, 3]);
  assert.equal(summary.arms.Continuous.customerMinutes.p95, null);
  assert.throws(() => summarizeFriday(rows.slice(1), design), /Missing matched/);
  assert.throws(() => summarizeFriday([...rows, rows[0]], design), /duplicate/);
});

test("Friday tail losses require independent enterprise blocks", () => {
  const design = { ...recipe, seeds: Array.from({ length: 1000 }, (_, i) => i),
    arms: { Continuous: recipe.arms.Continuous } };
  const state = pair({ release: "continuous", staffing: "local" }).read();
  const rows = design.seeds.map(seed => ({ arm: "Continuous", seed, config: design.arms.Continuous,
    position: { step: design.steps }, state: { ...state, customerMinutes: seed } }));
  const tail = summarizeFriday(rows, design).arms.Continuous.customerMinutes;
  assert.equal(tail.p95, 949.05);
  assert.equal(tail.p99, 989.01);
  assert.equal(tail.cvar95, 974.5);
});

test("matched timings distinguish a displaced release, faster discovery and an unfinished repair", () => {
  const design = { ...recipe, seeds: [7], arms: { Continuous: recipe.arms.Continuous, "Friday cutoff": recipe.arms["Friday cutoff"] } };
  const state = pair({ release: "continuous", staffing: "local" }).read();
  const c = { id: "release", kind: "release", severity: 1, scheduled: 10, onset: 20, detection: 40, containment: 80, recovery: 90 };
  const rows = Object.entries(design.arms).map(([arm, config], i) => {
    const incidents = i ? [{ ...c, onset: 50, detection: 60, containment: 120, recovery: -1 }] : [c, { ...c, id: "other" }];
    return { arm, config, seed: 7, position: { step: design.steps }, state: { ...state, triggered: incidents.length, incidents } };
  });
  const timing = summarizeFriday(rows, design).arms["Friday cutoff"].matchedTiming;
  assert.equal(timing.onlyReference, 1);
  assert.equal(timing.releaseDelay.minutes, 30);
  assert.equal(timing.discoveryDelay.minutes, -10);
  assert.equal(timing.responseDelay.minutes, 20);
  assert.deepEqual(timing.repairAndVerification, { pairs: 0, minutes: null });
  rows[1].state.incidents[0].severity = 2;
  assert.throws(() => summarizeFriday(rows, design), /Unmatched Friday intake/);
});

test("Friday strata retain source, severity, calendar phase and censoring", () => {
  const design = { ...recipe, seeds: [7], arms: { Continuous: recipe.arms.Continuous } };
  const state = pair({ release: "continuous", staffing: "local" }).read();
  const incident = { id: "case", kind: "release", severity: 2, onset: 0, detection: 30, recovery: -1 };
  const rows = [{ arm: "Continuous", seed: 7, config: design.arms.Continuous, position: { step: design.steps },
    state: { ...state, triggered: 1, incidents: [incident] } }];
  const result = summarizeFriday(rows, design).arms.Continuous.strata;
  assert.equal(result["source:release"].cases, 1);
  assert.equal(result["severity:2"].censored, 1);
  assert.equal(result["onset:friday-after-cutoff"].cases, 1);
  assert.equal(result["discovery:friday-after-cutoff"].meanObservedRecoveryMinutes, null);
});

test("Friday strata distinguish the hour before and after UTC boundaries", () => {
  const design = { ...recipe, seeds: [7], arms: { Continuous: recipe.arms.Continuous } };
  const state = pair({ release: "continuous", staffing: "local" }).read();
  const incidents = [
    { id: "before", kind: "release", severity: 1, onset: 7 * 1440 - 120, detection: 7 * 1440 - 60, recovery: -1 },
    { id: "after", kind: "release", severity: 1, onset: 7 * 1440 - 60, detection: 7 * 1440, recovery: -1 },
    { id: "monday", kind: "infrastructure", severity: 2, onset: 3 * 1440 - 480, detection: 3 * 1440 - 420, recovery: -1 },
  ];
  const rows = [{ arm: "Continuous", seed: 7, config: design.arms.Continuous, position: { step: design.steps },
    state: { ...state, triggered: incidents.length, incidents } }];
  const result = summarizeFriday(rows, design).arms.Continuous.strata;
  assert.equal(result["onset-boundary:friday-15-before"].cases, 1);
  assert.equal(result["onset-boundary:friday-15-after"].cases, 1);
  assert.equal(result["discovery-boundary:friday-15-after"].cases, 1);
  assert.equal(result["onset-boundary:utc-09-before"].cases, 1);
  assert.equal(result["discovery-boundary:utc-09-after"].cases, 1);
  assert.equal(result["onset-boundary:friday-15-before"].censored, 1);
});
