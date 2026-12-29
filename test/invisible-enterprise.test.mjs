import assert from "node:assert/strict";
import test from "node:test";
import { observe, replay } from "../scripts/empirical/telemetry.mjs";
import { invisibleEnterprise, invisibleReplay } from "../src/engine/ecosystem/invisible-enterprise.js";

test("silent enterprises stay indistinguishable until a diagnosis at the observed frontier", () => {
  const quiet = prevalence => invisibleReplay(7, { prevalence, coverage: 0, audit: 0 }, 14);
  const low = quiet(0), high = quiet(12);
  assert.deepEqual(low.view(3), high.view(3));
  assert.deepEqual(low.telemetry(3), high.telemetry(3));
  assert.throws(() => high.telemetry(4));
  assert.throws(() => high.commit(2, "above"), /latest/);
  assert.throws(() => high.commit(3, "invalid"), /diagnosis/);
  assert.equal(low.commit(3, "below").grade.correct, true);
  assert.equal(high.commit(3, "above").grade.correct, true);
  assert.throws(() => high.commit(3, "above"), /once/);
  assert.equal(high.view(4).grade, undefined);
  assert.equal(high.view(2).canCommit, false);
  assert.throws(() => invisibleReplay(7, { governance: "omniscient" }), /offline/);
});

test("audit receipts join decisions and attempted work in Episodes and enterprise telemetry", () => {
  const plan = { audit: 16, coverage: 0, prevalence: 12, retention: 2, correlation: 100, concentration: 100 };
  const model = invisibleReplay(7, plan, 10);
  const { events, episodes, history } = model.view(1);
  const reports = events.filter(e => e.type === "report");
  assert.ok(reports.length > history[0].alerts, "duplicate reports must not inflate alerts");
  assert.equal(history[0].alerts, new Set(reports.map(e => e.subject)).size);
  assert.ok(reports.every(e => e.source === "audit"));
  assert.deepEqual([...new Set(episodes.flat().map(e => `${e.from}:${e.to}`))],
    ["audit:report", "report:intake", "intake:assessment", "assessment:decision", "decision:repair", "report:repair"]);
  const log = observe(model.telemetry(1), { resolution: 1, sample: 1, identity: 1 }, 7);
  assert.ok("events" in log);
  assert.equal(log.events.reduce((sum, e) => sum + (e["cost"] ?? 0), 0), history[0].spent);
  const repairs = replay(log).filter(o => o.kind === "incident" && o.state === "repair");
  assert.equal(repairs.length, history[0].attempts);
  assert.ok(repairs.every(r => reports.some(e => e.subject === r.id)));
  assert.equal(invisibleReplay(7, { ...plan, independence: 0 }, 10).view(1).history[0].alerts, 0);
  assert.ok(model.view(3).events.every(e => e.at >= 2));
  assert.ok(!model.telemetry(3).events.some(e => e.type === "report" && e.at < 24));
});

test("replay traces the estimator at decision time, never later filter updates or delayed receipts", () => {
  const plan = { governance: "mean", latency: 3, limit: 26 };
  const model = invisibleReplay(19, plan, 14), study = invisibleEnterprise(19, plan, 14);
  const prefix = model.view(5);
  const telemetry = model.telemetry(5);
  const latest = model.view(14);
  assert.ok(latest.events.some(e => e.type === "report" && e.at > 5 && e.at - e.latency <= 5 &&
    !prefix.events.some(r => r.id === e.id)));
  assert.deepEqual(model.telemetry(5), telemetry);
  assert.deepEqual(model.view(5), { ...prefix, canCommit: false });
  for (let day = 1; day <= 14; day++) {
    const row = study.advance(), frame = model.view(day);
    const estimate = frame.events.find(e => e.type === "assessment").estimate;
    assert.equal(Number(estimate >= plan.limit), row.decision);
    assert.equal(frame.history.at(-1).spent, row.spent);
    assert.doesNotMatch(JSON.stringify(frame), /"key"|"family"|"severity"|"component"|"hidden"|"actualDebt"/);
  }
});
