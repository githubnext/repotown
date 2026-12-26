import assert from "node:assert/strict";
import test from "node:test";
import { organizationMetrics } from "../src/engine/playbooks/organization-metrics.js";
import { initializeOrganization, organizationSnapshot, participate } from "../src/engine/playbooks/organization.js";
import { remember, studyPath } from "../src/engine/playbooks/knowledge.js";
import { DAY, settings } from "../src/engine/playbooks/settings.js";

const person = (id, fields = {}) => ({ id, origin: "outside", stage: "user", joined: 0, first: 0,
  firstMerge: null, left: null, skills: [], edges: [], evidence: [], career: [], ...fields });
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} vs ${expected}`);

test("a live organization snapshot distinguishes missing measurements, zero coverage and knowledge decay", () => {
  const ctx = { config: settings({ organization: { halfLifeDays: 1 } }), roster: () => ["ada"],
    seed: 1, model: { name: "sample/org" }, now: 0 };
  assert.equal(organizationMetrics(organizationSnapshot(ctx)), null);
  initializeOrganization(ctx);
  const measure = () => organizationMetrics(organizationSnapshot(ctx));
  const initial = measure();
  assert.equal(initial.activation, 0);
  assert.equal(initial.retention, null);
  assert.equal(initial.coverage, null);
  assert.equal(initial.truckFactor, null);
  assert.equal(initial.acquisition, 1);
  const path = JSON.stringify(["sample/org", "ui", "menu"]);
  studyPath(ctx, ctx.org.actors.get("ada"), path, 10);
  remember(ctx, path, "documentation", "ada", .8);
  participate(ctx, "ada", "document");
  assert.equal(measure().coverage, 1);
  ctx.now += 2 * DAY;
  const after = measure();
  assert.equal(after.truckFactor, 0);
  assert.equal(after.coverage, 0);
  assert.equal(after.documentation, 1);
  assert.equal(after.freshness, .2);
  assert.equal(after.density, null);
  assert.equal(after.uncertainty, null);
});

test("cohorts count inactive joiners; survival respects censoring and tied events since activation", () => {
  const actors = [
    person("left", { first: DAY, left: 3 * DAY, stage: "departed" }),
    person("recent", { joined: 8 * DAY, first: 8 * DAY }),
    person("idle", { stage: "dormant", career: [{ event: "dormant", at: DAY }] }),
    person("back", { returns: 1, firstMerge: 3 * DAY, career: [{ event: "core", at: 4 * DAY }] }),
    person("later", { left: 5 * DAY, stage: "departed" }),
    person("observer", { first: null }),
    person("bot", { origin: "agent" }),
  ];
  const snapshot = { now: 10 * DAY, actors, components: [] }, before = structuredClone(snapshot);
  const m = organizationMetrics(snapshot);
  assert.deepEqual(snapshot, before);
  assert.deepEqual(m.cohorts.map(r => [r.week, r.acquisition, r.activation, r.active]), [[0, 5, .8, 1], [1, 1, 1, 1]]);
  assert.equal(m.retention, .4);
  assert.equal(m.churn, .4);
  assert.equal(m.reactivationRate, .5);
  assert.equal(m.returning, 1);
  assert.equal(m.firstContributionDays, .2);
  assert.equal(m.firstMergeDays, 3);
  assert.equal(m.independentDays, 4);
  assert.deepEqual(m.survival.map(s => [s.days, s.atRisk, s.departed, s.censored]), [[2, 5, 1, 1], [5, 3, 1, 0], [10, 2, 0, 2]]);
  close(m.survival[0].survival, .8);
  close(m.survival[1].survival, .8 * 2 / 3);
  close(m.survival[2].survival, .8 * 2 / 3);
});

test("only promotions at or after role losses fill vacancies, including departure while dormant", () => {
  const promote = at => ({ maintainer: true, pulls: 2, merges: 1, promotions: 1, career: [{ at, event: "promote" }] });
  const actors = [person("early", promote(0)), person("late", promote(3)), person("eligible", { pulls: 2, merges: 1 }),
    person("resigned", { career: [{ at: 0, event: "maintainer" }, { at: 1, event: "resign" }] }),
    person("left", { stage: "departed", left: 3, career: [
      { at: 0, event: "maintainer" }, { at: 2, event: "dormant" }, { at: 3, event: "departed" }] })];
  const m = organizationMetrics({ now: 4, actors, components: [] });
  assert.equal(m.maintainers, 2);
  assert.equal(m.promotionRate, 2 / 3);
  assert.equal(m.maintainerReplacement, .5);
});

test("critical dependencies use distinct available humans, inclusive expertise threshold and tracked paths", () => {
  const skills = [{ path: "a", value: .3 }, { path: "b", value: .7 }, { path: "old", value: 1 }];
  const actors = [person("ada", { skills }), person("bo", { skills: [{ path: "a", value: .299 }, skills[1]] }),
    person("away", { stage: "dormant", skills }), person("bot", { origin: "agent", skills })];
  const components = ["a", "b", "c"].map(path => ({ path, sources: [{ kind: "tests", freshness: 1 }] }));
  const m = organizationMetrics({ now: 0, actors, components });
  assert.equal(m.coverage, 2 / 3);
  assert.equal(m.redundancy, 1 / 3);
  assert.equal(m.documentation, 0);
  assert.equal(m.truckFactor, 1);
  close(m.concentration, 5 / 9);
  assert.deepEqual(m.criticalDependencies, [{ path: "a", owner: "ada" }]);
});

test("network counts directed collaborations, weak components, matched trust and pooled evidence once", () => {
  const edge = (to, trust) => ({ to, trust: { ui: trust }, collaboration: .2, since: 0, at: 0 });
  const actors = [
    person("a", { edges: [{ ...edge("b", .75), at: 7 * DAY }] }),
    person("b", { pulls: 2, merges: 1, edges: [{ ...edge("a", .5), mentorship: .5 }], evidence: [
      { kind: "reliability", domain: "ui", good: 3, bad: 1, mean: .6, confidence: .5, uncertainty: .1 },
      { kind: "reliability", domain: "*", good: 3, bad: 1, mean: .6, confidence: .5, uncertainty: .1 },
      { kind: "delivery", domain: "*", good: 1, bad: 0, mean: .7, confidence: .5, uncertainty: .2 }] }),
    person("c", { joined: DAY, first: DAY, edges: [edge("b", .25)] }),
    person("d", { joined: DAY, first: DAY, edges: [{ ...edge("a", .5), collaboration: .05 }] }),
  ];
  const m = organizationMetrics({ now: 30 * DAY, actors, components: [] });
  assert.equal(m.density, 3 / 12);
  assert.equal(m.centralization, 5 / 9);
  assert.equal(m.reciprocity, 2 / 3);
  assert.equal(m.persistence, 1 / 3);
  assert.equal(m.mentoring, .25);
  assert.equal(m.fragmentation, .5);
  assert.equal(m.newcomerIntegration, .5);
  assert.equal(m.trustCalibrationError, .25);
  assert.equal(m.evidenceCoverage, .25);
  close(m.uncertainty, .15);
  close(m.reputation, .65);
  close(m.reputationError, .2);
  assert.equal(m.reputationConcentration, 1);
  close(m.newcomerDisadvantage, .1625);
});
