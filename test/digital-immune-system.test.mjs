import assert from "node:assert/strict";
import test from "node:test";
import { digitalImmuneSystem } from "../src/engine/ecosystem/digital-immune-system.js";
import { securityGovernor } from "../src/engine/ecosystem/security-governor.js";
import { institutionalMemory } from "../src/engine/institutional-memory.js";
import { calibrationWindow, paired } from "../scripts/digital-immune-system.mjs";
import { run } from "../scripts/study.mjs";
import { dashboard, resolveStudy } from "../public/studies.js";
import recipe from "../public/cracktro/studies/digital-immune-system.json" with { type: "json" };
import report from "../spec/empirical/digital-immune-system-results.json" with { type: "json" };

test("the one-slot Governor prefix survives instrumentation and counts only delivered recurrences", () => {
  const study = digitalImmuneSystem(7, recipe.arms.None);
  const original = securityGovernor(7, { controller: "fixed", quota: 1, recovery: 239 });
  for (let day = 1; day <= 365; day++) {
    const r = study.advance();
    for (const [key, value] of Object.entries(original.advance())) assert.deepEqual(r[key], value, `${day}/${key}`);
    assert.equal(r.introduced, r.novel + r.exact + r.related + r.crossRepo + r.regression);
    assert.ok(r.repeats <= r.relevant && r.relevant <= r.delivered);
    assert.ok(Math.abs(r.exposure - r.repeatExposure - r.firstExposure) < 1e-6);
    if (day === 182) assert.equal(r.firstBreach, -1);
  }
  const m = study.measures();
  assert.ok(m.firstBreach > 182 && m.firstBreach <= 365 && m.observed > 0);
  assert.equal(m.learningCost + m.adopted + m.prevented, 0);
});

test("a non-security lesson needs paid work, survives as documentation but not as personal memory", () => {
  for (const policy of ["personal", "repository"]) {
    const site = { repo: "docs", team: 0, lead: "pat", agent: "bot" };
    const board = institutionalMemory({ domain: "ci", policy, sites: [site], halfLife: 180,
      turnover: 100, transfer: 100, restructure: 0, draw: () => 0, replicate: () => true,
      alternatives: () => "pair on setup" });
    let id = 0;
    const tick = d => board.start(d, () => ++id);
    tick(1);
    board.observe({ day: 1, actor: "pat", site, issue: "onboarding", cue: "setup", component: "docs",
      source: "assessment", recommendation: "rehearse setup", evidence: [1], confidence: .9 });
    tick(2);
    board.work(10, () => false);
    assert.equal(board.measures().learningWork, 0);
    assert.equal(board.select(site, site.lead, "setup", "docs"), null);
    for (let d = 3; d < 30; d++) { tick(d); board.work(1, () => true); }
    assert.equal(board.select(site, "pat", "setup", "docs").practice, "rehearse setup");
    tick(91);
    const retained = board.select(site, site.lead, "setup", "docs");
    if (policy === "personal") {
      assert.equal(retained, null);
      assert.equal(board.timeline().at(-1).reason, "departure");
    } else assert.equal(retained.practice, "rehearse setup");
  }
});

test("validated controls consume real runner service and never send the answer key to learners or calibration", () => {
  const model = digitalImmuneSystem(7);
  for (let i = 0; i < 30; i++) model.advance();
  const orders = model.decisions().filter(e => e.key === "learning");
  const order = orders.find(d => d.outcome === "allow");
  assert.equal(orders[0].outcome, "unknown");
  assert.ok(order.observation.at < order.day && order.due > order.day);
  assert.equal(model.measures().learningWork, 0);
  for (let i = 30; i < 365; i++) model.advance();
  assert.equal(order.applied, undefined);
  assert.ok(Object.isFrozen(order.observation));
  const events = model.events(), timeline = model.timeline(), r = model.measures();
  const work = events.filter(e => e.type === "learning-work");
  assert.ok(work.every(e => e.day >= order.due));
  assert.equal(work.length, r.learningWork);
  assert.equal(work.reduce((a, e) => a + e.credits, 0), r.investment);
  const jobs = events.filter(e => e.type === "control");
  const sessions = new Set(jobs.map(e => e.session));
  const artifacts = events.filter(e => e.type === "artifact" && sessions.has(e.session));
  assert.ok(artifacts.length > 0 && r.falseAlarms > 0 && r.migrations > 0);
  for (const job of jobs) {
    const installation = events[job.materials[0] - 1];
    assert.ok(["adopted", "migrated"].includes(installation.type));
    assert.equal(installation.version, job.version);
    assert.ok(installation.day <= job.day);
  }
  assert.equal(artifacts.length, r.controlRuns);
  assert.equal(jobs.reduce((a, e) => a + e.inference, 0) + artifacts.reduce((a, e) => a + e.seconds / 240, 0), r.controlSpend);
  assert.equal(r.candidates - r.prevented + r.harmful, r.introduced);
  assert.equal(r.adopted, r.retained + r.lost);
  assert.ok(timeline.some(e => e.type === "control-rejected"));
  assert.ok(timeline.some(e => e.type === "control-accepted"));
  for (const e of timeline.filter(e => e.type === "adopted")) {
    const integration = events[e.parents[0] - 1];
    assert.equal(integration.type, "integrated");
    assert.ok(integration.day <= e.day);
    assert.equal(e.origin.startsWith("commons/"), e.repo.startsWith("commons/"));
  }
  assert.doesNotMatch(JSON.stringify([timeline, model.receipts(), model.decisions()]),
    /"(family|lineage|requirement|fixed|candidate|eliminated|debt|prevented|introduced)":/);
  const observed = calibrationWindow(model, 7, 365);
  assert.deepEqual(Object.keys(observed), Object.keys(recipe.calibration.observables));
  assert.ok(observed.repeatReports[0] <= r.repeatReports && observed.lessonTransit.length <= r.received);
});

test("registered worker matches the archive; unavailable ratios and unmatched seeds are not averaged in", async () => {
  const selection = await resolveStudy({ id: "memory-test", template: "digital-immune-system", seeds: [7],
    arms: ["None", "Validated"] });
  const results = await Promise.all(selection.runs.map(run));
  for (const { arm, state } of results) {
    const recorded = report.rows[arm].find(row => row.seed === 7);
    for (const [key, value] of Object.entries(state))
      assert.equal(Number(value.toFixed(6)), recorded[key], key);
  }
  const [none, validated] = dashboard(selection, results);
  const index = selection.entry.metrics.indexOf("transferEffect");
  assert.deepEqual(none.observations[index], []);
  assert.equal(validated.observations[index].length, 1);
  assert.throws(() => paired(report.rows.None.toReversed(), report.rows.Validated, recipe.seeds));
  const incomplete = report.rows.Validated.slice(1);
  assert.throws(() => paired(incomplete, report.rows.None, recipe.seeds));
  const { training, test: heldOut } = report.prediction;
  const populations = [...training, ...heldOut, ...report.confirmation.sample];
  assert.equal(new Set(populations.map(r => r.seed)).size, 3 * recipe.experiment.points);
  for (const row of populations) {
    const particle = report.calibration.mixture.find(p => p.id === row.particle);
    for (const [key, value] of Object.entries(particle.config)) assert.equal(row.config[key], value);
  }
});

test("ecosystem dissemination pays for disclosure before a supplier crossing; local copies pay separately", () => {
  const disclosure = digitalImmuneSystem(7, recipe.arms.Disclosure);
  const copies = digitalImmuneSystem(7, recipe.arms.Copies);
  for (let i = 0; i < 365; i++) { disclosure.advance(); copies.advance(); }
  const timeline = disclosure.timeline();
  const grants = new Map(timeline.filter(e => e.type === "sponsored").map(e => [e.id, e]));
  const crossings = timeline.filter(e => e.type === "sent" && e.repo.startsWith("commons/") !== e.to.startsWith("commons/"));
  assert.ok(crossings.length > 0);
  for (const send of crossings) {
    const grant = grants.get(send.parents[0]);
    assert.equal(grant.to, send.to);
    assert.ok(grant.day <= send.day && grant.credits > 0);
  }
  const rows = copies.timeline();
  assert.ok(copies.measures().duplicated > 0);
  assert.ok(rows.some(e => e.type === "adopted" && e.repo !== e.origin));
  assert.ok(rows.filter(e => e.type === "adopted").every(e => e.owner === e.repo));
});
