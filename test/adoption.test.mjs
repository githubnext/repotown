import assert from "node:assert/strict";
import test from "node:test";
import C from "../public/engine/city.js";
import { saveOf } from "../src/engine/picker.js";
import { createProduction, restoreProduction } from "../src/engine/production.js";
import { observeTraffic } from "../src/engine/telemetry.js";

const day = 80;
const tick = (world, n) => {
  for (let i = 0; i < n; i++) world.step();
  assert.deepEqual(world.errors, []);
};
const data = { ...C.emptyCity("sample/adoption"), host: false, issues: [], pulls: [] };
const game = (adoption, simulation = {}) => ({ seed: 17, step: .25, simulation: { meetings: [], ...simulation, adoption } });
function town(adoption, rows = {}, simulation = {}, options = {}) {
  const w = C.createWorld({ ...data, ...rows }, { ...game(adoption, simulation), ...options });
  w.playbooks.enable(C.playbooks[0], ["ducky"]);
  return w;
}
const json = value => JSON.parse(JSON.stringify(value));
const resume = (w, save) => C.createWorld(save.data, w.game, { playbookState: save.playbooks, lots: save.lots });
const market = { population: 20000, initialActive: 10000, reporting: 100, contribution: 100, quality: 35 };

test("adoption is opt-in, requires a board and rejects inconsistent markets", () => {
  const off = town(null);
  tick(off, day);
  assert.equal(off.playbooks.adoption(), null);
  assert.equal(off.playbooks.snapshot().organization, undefined);
  assert.equal(off.playbooks.save().adoption, undefined);
  assert.equal(C.createWorld(data, game({})).playbooks.adoption(), null);
  assert.equal(C.createWorld(data, game({}), { live: true }).playbooks, null);
  for (const input of [{ population: 2, initialActive: 3 }, { quality: -1 }, { mode: "both" },
    { cohorts: [{ id: "ops", need: "missing" }] }, { capabilities: [{ id: "core" }, { id: "core" }] },
    { changes: [{ target: "pr", effect: "instant", capability: "api" }] }])
    assert.throws(() => C.defineGame(game(input)), /RepoTown/);
});

test("a declining market resumes with the same identities, unfinished investments and outcomes", () => {
  const w = town({ ...market, initialActive: market.population }, {}, { explain: true });
  tick(w, 3 * day);
  w.playbooks.product("onboarding", "ducky");
  tick(w, 2);
  const save = json(saveOf(w)), restored = resume(w, save);
  assert.ok(save.playbooks.adoption.metrics.velocity < 0);
  assert.ok(save.playbooks.organization.projects[0].left > 0);
  for (const world of [w, restored]) tick(world, 3 * day);
  assert.deepEqual(restored.playbooks.adoption(), w.playbooks.adoption());
  assert.deepEqual(C.toState(restored.model).issues, C.toState(w.model).issues);
  const a = w.playbooks.adoption();
  assert.equal(a.metrics.onboarding, 65);
  assert.equal(a.metrics.invested, 7200);
  for (const row of a.cohorts) {
    assert.equal(row.potential + row.trial + row.active + row.dormant + row.former, row.size);
    assert.ok(row.survival.every((v, i) => !i || v <= row.survival[i - 1]));
  }
  assert.equal(a.metrics.reports, a.metrics.actionable + a.metrics.duplicates);
  assert.ok(a.metrics.reports && a.metrics.duplicates && a.metrics.contributions && a.metrics.silentChurn);
  const r = a.reports.find(r => r.pull);
  assert.equal(w.model.byId.get(r.pull).closes, r.id);
  assert.equal(w.model.byId.get(r.pull).work.authorId, r.owner);
  assert.ok(w.playbooks.organization().actors.some(p => p.id === r.owner && p.reports && p.pulls));
  save.playbooks.adoption.cohorts[0].active++;
  assert.throws(() => resume(w, save), /Invalid saved adoption/);
});

test("hybrid keeps the exogenous clocks and user work never settles a gh-aw output", () => {
  const simulation = { community: { issuesPerWeek: 45 }, explain: true };
  const [external, hybrid, endogenous] = ["exogenous", "hybrid", "endogenous"].map(mode =>
    town({ ...market, mode }, {}, simulation));
  for (const w of [external, hybrid, endogenous]) tick(w, day * 4);
  assert.deepEqual(hybrid.playbooks.community().arrivals, external.playbooks.community().arrivals);
  assert.ok(hybrid.playbooks.community().arrivals.issue > 0);
  assert.equal(endogenous.playbooks.community().arrivals.issue, 0);
  assert.equal(external.playbooks.adoption().metrics.reports, 0);
  for (const w of [hybrid, endogenous]) {
    const { metrics } = w.playbooks.adoption();
    assert.ok(metrics.reports && metrics.deliveredValue > metrics.realizedValue && metrics.stars !== metrics.active);
    assert.equal(w.economy().adoption.delivered, 0);
    assert.equal(w.economy().adoption.rate, null);
    assert.equal(w.economy().value, 0);
  }
});

test("workflow fallback delivery cannot activate a user or make an unreleased capability available", () => {
  const w = town({ population: 200, initialActive: 0, organic: 0, imitation: 0 }, {
    issues: [{ id: "i" }], agents: [{ id: "a", engine: "pi", workflow: { outputs: ["close-issue"] } }],
  }, { explain: true }, { seed: 1 });
  w.dispatch("a", "i");
  tick(w, day);
  assert.partialDeepStrictEqual(w.economy().adoption, { delivered: 1, acceptedFallback: 1, acceptedHuman: 0 });
  assert.partialDeepStrictEqual(w.playbooks.adoption().metrics, { active: 0, releases: 0, realizedValue: 0 });
});

const exportMarket = { population: 1000, initialActive: 1000, reporting: 0, quality: 100,
  cohorts: [{ id: "team", need: "export", intensity: 100, churn: 0 }],
  changes: [{ target: "p", capability: "export", effect: "feature" },
    { target: "q", capability: "export", effect: "breaking" }] };
function merge(w, id) {
  const state = C.toState(w.model);
  state.pulls.push({ id, state: "merged", health: 100, size: 10 });
  w.update(state);
}

test("package users wait for publication and can lose compatibility on a later release", () => {
  const w = town({ ...exportMarket, cadenceDays: 2 });
  merge(w, "p");
  tick(w, day);
  assert.equal(w.playbooks.adoption().metrics.deliveredValue, 0);
  tick(w, day);
  assert.ok(w.playbooks.adoption().metrics.deliveredValue > 0);
  assert.equal(w.playbooks.adoption().metrics.unmet, 0);
  merge(w, "q");
  tick(w, day);
  assert.equal(w.playbooks.adoption().metrics.unmet, 0);
  tick(w, day);
  assert.ok(w.playbooks.adoption().metrics.unmet > 0);
});

test("a publication exposes the completed feature and a later release can withdraw it", () => {
  const w = town({ ...exportMarket, cadenceDays: 30, changes: [
    { target: "bundle", capability: "export", effect: "feature" },
    { target: "withdraw", capability: "export", effect: "deprecate" },
  ] }, { features: [{ id: "bundle" }], pulls: [{ id: "part", feature: "bundle", state: "open" }] });
  const state = C.toState(w.model);
  state.pulls[0].state = "merged";
  w.update(state);
  const item = () => w.playbooks.adoption().capabilities.find(p => p.id === "export");
  tick(w, day);
  assert.equal(item().availability, 0);
  w.update({ ...C.toState(w.model), releases: [{ id: "one", tag: "v1" }] });
  tick(w, day);
  assert.equal(item().pull, "part");
  assert.equal(item().availability, 1);
  assert.equal(w.playbooks.adoption().history.at(-1).releases, 1);
  merge(w, "withdraw");
  const next = C.toState(w.model);
  next.releases.push({ id: "two", tag: "v2" });
  w.update(next);
  tick(w, day);
  assert.equal(item().availability, 0);
  assert.ok(item().unmet > 0);
});

test("a canary aborted in its first quarter-hour still reaches the routed users", () => {
  const w = town(exportMarket, { deployments: [{ id: "site" }] }, {},
    { production: { baseline: 0, delay: 0, rollout: { stages: [.25], window: 1, regressionChance: 1, severity: 1, batchShare: 0 } } });
  tick(w, 4);
  merge(w, "p");
  tick(w, 1);
  assert.equal(w.production.rollout.aborted, 1);
  assert.equal(w.production.version.id, "initial");
  const { exposure } = w.playbooks.adoption().cohorts[0];
  assert.equal(exposure.requests, 6000);
  assert.equal(exposure.availability, 250);
  assert.equal(exposure.failed, 250);
});

test("deployed traffic, not merge or a calendar release, determines canary exposure", () => {
  const w = town({ ...exportMarket, cadenceDays: 1 }, { deployments: [{ id: "site" }] }, {},
    { production: { baseline: 0, delay: 0, rollout: { stages: [.25], gate: "manual", batchShare: 0 } } });
  w.freezeDeploys(true);
  merge(w, "p");
  tick(w, day);
  assert.equal(w.production.telemetry.requests, 1000);
  assert.equal(w.playbooks.adoption().metrics.deliveredValue, 0);
  w.freezeDeploys(false);
  tick(w, day * 2);
  assert.equal(w.production.version.id, "initial");
  const exportRow = () => w.playbooks.adoption().capabilities.find(p => p.id === "export");
  assert.equal(exportRow().availability, .25);
  const stage = w.production.stage;
  assert.equal(w.decideRollout("abort", stage.job.candidate.id, stage.index, w.production.owner), true);
  tick(w, day * 2);
  assert.equal(exportRow().availability, 0);
});

test("paid stewardship displaces coding and improves support only after work", () => {
  const w = town({}, { issues: [{ id: "i" }] });
  const book = structuredClone(C.playbooks.find(b => b.id === "town.code"));
  book.contributes.find(row => row.rule).rule.stewardship = { action: "support", everyDays: 3 };
  w.playbooks.enable(book, ["mona"]);
  tick(w, 3);
  assert.ok(w.playbooks.organization().projects.some(p => p.action === "support"));
  assert.equal(w.playbooks.adoption().metrics.support, 20);
  assert.throws(() => w.playbooks.product("documentation", "mona"), /Unavailable/);
  tick(w, 10);
  assert.equal(w.playbooks.adoption().metrics.support, 35);
  assert.equal(w.playbooks.adoption().metrics.invested, 7200);
});

test("incident contacts share the existing follow-up without manufacturing additional defects", () => {
  const w = town({ ...market, quality: 100, documentation: 100, usability: 100, onboarding: 100, support: 100,
    cohorts: [{ id: "group", need: "core", report: 100, ability: 100 }] }, { deployments: [{ id: "site" }] }, {},
  { production: { baseline: .6, delay: 0, recovery: 3, weather: "clear" } });
  tick(w, day);
  const resolved = w.production.incidents.filter(i => i.resolved);
  const issues = C.toState(w.model).issues;
  assert.ok(resolved.length && issues.some(i => i.body.includes("user reports linked")));
  assert.equal(issues.length, resolved.length);
  assert.equal(new Set(issues.map(i => i.title)).size, resolved.length);
  const { metrics } = w.playbooks.adoption();
  assert.ok(metrics.incidentReports > 0 && metrics.exposed > 0 && metrics.satisfaction < 1);
  assert.equal(metrics.reports, 0);
  assert.equal(metrics.reportedDefects, 0);
});

test("Bass first-discovery flow matches its hazard over many seeds, not a fixed growth curve", () => {
  const observations = [];
  for (let seed = 0; seed < 40; seed++) {
    const w = town({ ...exportMarket, population: 10001, mechanism: "bass", organic: 100, imitation: 2500,
      competition: 0 }, {}, {}, { seed });
    tick(w, day);
    observations.push(w.playbooks.adoption().metrics.acquired);
  }
  const expected = 9001 * (1 - Math.exp(-.01 - .25 * 1000 / 10001));
  assert.ok(new Set(observations).size > 1);
  assert.ok(Math.abs(observations.reduce((n, v) => n + v, 0) / observations.length - expected) < .25);
});

test("100 million users keep bounded history, report work and routed fault sampling", { timeout: 15000 }, () => {
  const w = town({ population: 100000000, initialActive: 50000000, reporting: 0 });
  tick(w, 100 * day);
  const a = w.playbooks.adoption();
  assert.equal(a.history.length, 90);
  assert.ok(a.cohorts.every(g => g.visits.length === 30 && g.survival.length === 90));
  assert.ok(a.metrics.dau <= a.metrics.wau && a.metrics.wau <= a.metrics.mau && a.metrics.mau <= a.metrics.population);
  assert.ok(JSON.stringify(a).length < 100000);
  const sim = createProduction({ seed: 1, roster: ["mona"], initial: { id: "v", debt: 0, quality: 1, size: 0 },
    config: { rollout: { sharedChance: 1, sharedSeverity: .5 } } });
  sim.load(100000000, 90000000);
  for (let i = 0; i < 96; i++) sim.step();
  assert.equal(sim.snapshot().metrics.requests, 9600000000);
  assert.deepEqual(restoreProduction(json(sim.save())).snapshot(), sim.snapshot());
});

test("variable traffic uses total requests, not the latest volume, in the production error rate", () => {
  const measure = observeTraffic(C.defineGame({ production: { aggregate: 2, delay: 0 } }).production, () => 1);
  measure(1, "v", "unavailable", null, 90);
  assert.equal(measure(2, "v", "healthy", null, 10).observation.rate, .9);
});
