import assert from "node:assert/strict";
import { test } from "node:test";
import { authorityAt, createProvenance, observeProvenance, temporalBetween, temporalCriticalPath, temporalEvidence, traceProvenance } from "../src/engine/provenance.js";
import { createPortfolio, portfolioProvenance } from "../src/engine/portfolio.js";
import { portfolioObserver } from "../src/engine/portfolio-provenance.js";
import { responseDesk } from "../src/engine/ecosystem/response.js";
import { migrationPortfolio } from "../src/engine/portfolio-migration.js";
import { createEcosystem } from "../src/engine/ecosystem/simulation.js";
import { integrityReport } from "../src/engine/ecosystem/integrity.js";
import { silentDependency } from "../src/engine/ecosystem/silent-dependency.js";
import { securityReview } from "../src/engine/ecosystem/policy.js";
import recipe from "../spec/empirical/silent-dependency.json" with { type: "json" };

test("temporal grants and delegation cannot survive revocation and regrant", () => {
  const log = createProvenance();
  const grant = { type: "granted", repo: "org/tool", subject: "sponsor", right: "publish" };
  log.append({ type: "identity", at: 0, subject: "agent", actor: "Builder" });
  const root = log.append({ ...grant, at: 0 });
  const delegated = log.append({ ...grant, at: 1, type: "delegated", actor: "sponsor", subject: "agent", parents: [root] });
  log.append({ ...grant, at: 2, type: "revoked" });
  log.append({ type: "identity", at: 3, subject: "agent", actor: "New name" });
  log.append({ ...grant, at: 4 });
  const lookup = at => authorityAt(log.events(), "agent", "org/tool", "publish", at);
  assert.deepEqual(lookup(1), { identity: "Builder", allowed: true, chain: [delegated, root] });
  assert.equal(lookup(2).allowed, false);
  assert.deepEqual(lookup(4), { identity: "New name", allowed: false, chain: [] });
  assert.throws(() => log.append({ ...grant, at: 3 }), /ordering/);
  assert.throws(() => log.append({ ...grant, at: 4, parents: [7] }), /parents/);
  assert.throws(() => log.events()[2].parents.pop(), TypeError);
});

test("projection latency, retention, redaction and private recipients constrain both trace directions", () => {
  const log = createProvenance();
  const a = log.append({ at: 0, type: "message", actor: "Ada", witnesses: ["Pip"] });
  const b = log.append({ at: 3, type: "change", actor: "Pip", parents: [a] });
  const c = log.append({ at: 3, type: "review", actor: "Sam", inferred: [b], correlated: [a] });
  const d = log.append({ at: 4, type: "release", public: true, parents: [b, c] });
  const policies = { telemetry: { coverage: 0 }, investigator: { latency: 2, retention: 6, uncertainty: 1 } };
  const read = (scope, at, actor = null) => observeProvenance(log.events(), policies, 7, scope, at, actor);
  assert.deepEqual(read("telemetry", 6), []);
  assert.deepEqual(read("npc", 3, "Pip").map(e => e.id), [a, b]);
  assert.deepEqual(read("npc", 3, "Sam").map(e => e.inferred), [[]]);
  assert.deepEqual(read("public", 6).map(e => e.parents), [[]]);
  assert.deepEqual(read("investigator", 5).map(e => e.id), [a, b, c]);
  const rows = read("investigator", 6);
  assert.ok(rows.every(e => e.uncertain && !e.actor && !e.witnesses));
  assert.deepEqual(traceProvenance(rows, d).map(e => e.id), [b, c, d]);
  assert.deepEqual(traceProvenance(rows, b, "forward").map(e => e.id), [b, d]);
  assert.deepEqual(traceProvenance(rows, a, "forward"), []);
  assert.throws(() => read("truth", 6));
});

test("temporal evidence keeps overlapping causes and unobserved gaps distinct", () => {
  const log = createProvenance();
  const first = log.append({ at: 5, type: "wait", temporal: { start: 0, end: 5, category: "unstaffed" } });
  const second = log.append({ at: 7, type: "wait", temporal: { start: 3, end: 7, category: "authority" } });
  const last = log.append({ at: 10, type: "work", parents: [first, second],
    temporal: { start: 9, end: 10, category: "service" } });
  const result = temporalEvidence(log.events(), last);
  assert.deepEqual(result.totals, { unstaffed: 3, overlap: 2, authority: 2, unattributed: 2, service: 1 });
  assert.deepEqual(result.intervals.map(({ start, end, categories }) => [start, end, categories]), [
    [0, 3, ["unstaffed"]], [3, 5, ["authority", "unstaffed"]], [5, 7, ["authority"]],
    [7, 9, []], [9, 10, ["service"]],
  ]);
  assert.deepEqual(temporalEvidence(log.events().filter(e => e.id !== second), last).totals,
    { unstaffed: 5, unattributed: 4, service: 1 });
  assert.deepEqual(temporalEvidence(log.events(), last, { start: 2, end: 9 }).totals,
    { unstaffed: 1, overlap: 2, authority: 2, unattributed: 2 });
  const noIntervals = log.append({ at: 20, type: "cutoff" });
  assert.deepEqual(temporalEvidence(log.events(), noIntervals, { start: 10, end: 20 }), {
    intervals: [{ start: 10, end: 20, categories: [], events: [] }],
    totals: { unattributed: 10 },
  });
  assert.throws(() => temporalEvidence(log.events(), last, { start: 0, end: 11 }), /Invalid temporal window/);
  assert.throws(() => temporalEvidence(log.events(), last, { start: 4, end: 4 }), /Invalid temporal window/);
  assert.throws(() => temporalEvidence(log.events(), 999, { start: 0, end: 1 }), /Invalid temporal window/);
  assert.throws(() => log.append({ at: 20, type: "bad", temporal: { start: 19, end: 21, category: "service" } }),
    /Invalid temporal evidence/);
});

test("temporal segments require an observed causal path and retain unexplained time", () => {
  const log = createProvenance();
  const start = log.append({ at: 2, type: "detected" });
  const unrelated = log.append({ at: 3, type: "unrelated" });
  const wait = log.append({ at: 6, type: "wait", parents: [start],
    temporal: { start: 4, end: 6, category: "unstaffed" } });
  const end = log.append({ at: 9, type: "contained", parents: [wait] });
  assert.deepEqual(temporalBetween(log.events(), start, end), {
    start: 2, end: 9, elapsed: 7,
    intervals: [{ start: 2, end: 4, categories: [], events: [] },
      { start: 4, end: 6, categories: ["unstaffed"], events: [wait] },
      { start: 6, end: 9, categories: [], events: [] }],
    totals: { unattributed: 5, unstaffed: 2 },
  });
  assert.deepEqual(temporalBetween(log.events(), end, end),
    { start: 9, end: 9, elapsed: 0, intervals: [], totals: {} });
  assert.throws(() => temporalBetween(log.events(), unrelated, end), /Invalid temporal causal segment/);
  assert.throws(() => temporalBetween(log.events(), end, start), /Invalid temporal causal segment/);
});

test("critical path follows the binding prerequisite, not the latest flush or a correlation", () => {
  const log = createProvenance();
  const start = log.append({ at: 0, type: "signal" });
  const first = log.append({ at: 5, type: "approval", parents: [start] });
  const tied = log.append({ at: 5, type: "review", parents: [start] });
  const late = log.append({ at: 7, type: "wait", parents: [start], temporal: { start: 1, end: 4, category: "unstaffed" } });
  const correlation = log.append({ at: 8, type: "other", parents: [start] });
  const end = log.append({ at: 9, type: "deploy", parents: [late, tied, first], correlated: [correlation] });
  const path = temporalCriticalPath(log.events(), start, end);
  assert.deepEqual(path.map(node => node.event), [start, first, end]);
  assert.deepEqual(path.at(-1).ties, [tied]);
  assert.equal(path.reduce((n, node) => n + node.end - node.start, 0), 9);
  assert.throws(() => temporalCriticalPath(log.events(), correlation, end), /causal segment/);
});

test("shared provenance connects incident evidence to portfolio work on one scaled clock", () => {
  const log = createProvenance();
  let at = 0, desk;
  const observer = portfolioObserver({ log, scale: 60, causes: work => work === "repair" ? [desk.hold("incident")] : [] });
  const sim = createPortfolio({
    startDate: "2026-12-21T09:00:00Z", switchCost: 0,
    organizations: [{ id: "org", members: ["a"], owners: ["a"], baseRole: "write" }],
    actors: [{ id: "a" }],
    repositories: [{ id: "app", org: "org", releaseCalendar: { shifts: [{ day: 1, start: 540, end: 1020 }] } }],
    work: [{ id: "repair", repo: "app", actor: "a", at: 3, effort: 1, deploy: 1 }],
  }, null, observer);
  const record = (type, subject, actor, data) => log.append({ type, subject, actor, at, ...data });
  desk = responseDesk({ responders: ["r"], continuous: true, distributed: false, automated: true, threshold: 1,
    warning: "none", record, inspect: () => "concern", feedback() {}, notify() {} });
  const origin = record("interaction", "incident", "source", {});
  const cause = record("encounter", "incident", "a", { parents: [origin] });
  desk.submit({ actor: "a", subject: "incident", cause, origin, independent: true, team: 0 });
  for (let hour = 0; hour < 6; hour++) {
    sim.step();
    for (let quarter = 1; quarter <= 4; quarter++) desk.serve(at = hour * 60 + quarter * 15);
  }
  const rows = observer.events(sim.time);
  const wait = rows.find(e => e.type === "release-wait");
  const chain = traceProvenance(rows, wait.id);
  assert.ok(chain.some(e => e.type === "contain" && e.subject === "incident"));
  assert.ok(chain.some(e => e.type === "inspection" && e.subject === "incident"));
  assert.equal(wait.temporal.end, 360);
  assert.equal(wait.temporal.end - wait.temporal.start, sim.snapshot().work[0].releaseWait * 60);
  assert.throws(() => portfolioObserver({ log, scale: 0 }), /provenance clock/);
});

test("portfolio replay follows actual work gates, not inferred channel reads or today's roles", () => {
  const sim = createPortfolio(migrationPortfolio());
  sim.run(40);
  sim.command({ org: "harbor", by: "devon", kind: "actor", id: "sam", patch: { employed: false } });
  const rows = portfolioProvenance(sim.snapshot());
  assert.equal(authorityAt(rows, "sam", "platform", "write", 39).allowed, true);
  assert.equal(authorityAt(rows, "sam", "platform", "write", 40).allowed, false);
  const delivery = rows.find(e => e.type === "deliver" && e.subject === "migration");
  const path = traceProvenance(rows, delivery.id);
  assert.ok(path.some(e => e.type === "approve" && e.subject === "contract"));
  assert.ok(path.some(e => e.type === "read" && e.inferred.length));
  assert.ok(!path.some(e => e.type === "publish" || e.subject === "cache"));
});

test("after-hours work is a consequence of the shift, not a cause of the next step", () => {
  const sim = createPortfolio({ startDate: "2026-12-27T23:00:00Z", day: 24, switchCost: 0,
    organizations: [{ id: "org", members: ["a"], owners: ["a"], baseRole: "write" }],
    actors: [{ id: "a", compensatoryHours: 2 }], teams: [{ id: "ops", org: "org", members: ["a"] }],
    repositories: [{ id: "service", org: "org" }],
    work: [{ id: "outage", repo: "service", actor: "a", effort: 2, incident: true, onCall: "ops" }] });
  sim.run(14);
  const rows = portfolioProvenance(sim.snapshot()), pick = type => rows.filter(e => e.type === type);
  const [first, second] = pick("work");
  assert.deepEqual(pick("after-hours").map(e => e.parents.includes(first.id) || e.parents.includes(second.id)), [true, true]);
  assert.ok(second.parents.includes(first.id));
  assert.ok(!traceProvenance(rows, pick("complete")[0].id).some(e => e.type === "after-hours"));
  assert.deepEqual(pick("compensatory-rest").map(e => e.actor), ["a", "a", "a", "a"]);
});

const fault = { name: "parcel", version: "1.1.0", stage: "build" };
const fixture = () => ({
  provenance: { enforceAuthority: true },
  repositories: [{ name: "org/parcel", maintainers: ["Ada"] },
    ...["app", "dev", "immune"].map(id => ({ name: `other/${id}`, users: 3, maintainers: ["Sam"],
      susceptibility: id === "immune" ? 0 : 1, policy: { mode: "automated", autoMerge: true, autoDeploy: true },
      dependencies: [{ name: "parcel", range: "^1.0.0", kind: id === "dev" ? "development" : "runtime" }] }))],
  packages: [{ name: "parcel", repo: "org/parcel", versions: [{ version: "1.0.0" }] }],
});

test("the exploratory review propensity distinguishes underreporting from mandatory evidence checks", () => {
  const securityReviewProfile = { literacy: 1, vigilance: 1, verification: 1, fatigue: 0, authoritySensitivity: 0,
    automationBias: 0, psychologicalSafety: 0, reporting: 1 };
  const r = { name: "other/app", available: 0, generation: 1, policy: { securityReview: securityReviewProfile, verifyArtifacts: false } };
  const assess = () => securityReview(r, { version: "1.0.1" }, "Dependabot", 0, 1);
  assert.deepEqual(assess(), { verify: true, report: false });
  r.available = 1440;
  assert.equal(assess().verify, false);
  r.policy.verifyArtifacts = true;
  assert.equal(assess().verify, true);
});

test("a captured production image cannot pick up a newer lock at activation", () => {
  const config = fixture(), app = "other/app";
  config.provenance.enforceAuthority = false;
  const g = createEcosystem(config, null, [fault]);
  const host = { docks() {}, event() {}, availability: () => 1, users: () => 3, debt: () => 0,
    production: () => true, open: () => "pull", managed: () => false, check() {}, merge: () => true };
  const adapter = g.attach(app, host);
  const before = adapter.artifact(undefined, "build-1");
  g.publish("parcel", { version: fault.version }, "Ada");
  g.advanceTo(1000);
  const model = { byId: new Map([["pull", { state: "merged" }]]) };
  adapter.sync(model, adapter.prepare(model));
  const after = adapter.artifact(undefined, "build-2");
  adapter.deployed(before.edges, before.image);
  const compromised = () => integrityReport(g.save()).states.find(s => s.repo === app).compromised;
  assert.equal(compromised(), false);
  adapter.deployed(after.edges, after.image);
  assert.equal(compromised(), true);
  adapter.deployed(before.edges, before.image);
  assert.equal(compromised(), false);
});

test("only authorized, resolved runtime material propagates; hidden faults are observationally inert until inspection", () => {
  const run = inputs => {
    const g = createEcosystem(fixture(), null, inputs);
    assert.equal(g.publish("parcel", { version: "1.1.0" }, "unknown"), false);
    assert.equal(g.publish("parcel", { version: "1.1.0" }, "Ada"), true);
    g.advanceTo(1000);
    return g;
  };
  const bad = run([fault]), clean = run([]);
  assert.deepEqual(bad.view(), clean.view());
  assert.deepEqual(bad.evidence("other/app", "parcel"), clean.evidence("other/app", "parcel"));
  assert.deepEqual(bad.investigation.observe(), clean.investigation.observe());
  const save = bad.save(), { states, affected } = integrityReport(save);
  assert.deepEqual(states.filter(s => s.exposed).map(s => s.repo), ["other/app", "other/immune"]);
  assert.deepEqual(states.filter(s => s.compromised).map(s => s.repo), ["other/app"]);
  const stages = save.audit.events.filter(e => affected.includes(e.id)).map(e => e.type);
  assert.ok(!stages.includes("source") && stages.includes("artifact"));
  assert.equal(bad.investigation.verify("other/app", "unknown"), false);
  bad.investigation.verify("other/app", "Sam");
  const restored = createEcosystem(null, JSON.parse(JSON.stringify(bad.save())));
  for (const g of [bad, restored]) {
    g.advanceTo(1200);
    assert.equal(g.investigation.observe().at(-1).type, "detected");
    g.status("parcel", "withdrawn", "1.1.0");
    assert.equal(integrityReport(g.save()).metrics.residual, 1);
  }
  assert.deepEqual(restored.investigation.observe(), bad.investigation.observe());
});

test("The Silent Dependency distinguishes remediation, verification, missed evidence and prevention on matched seeds", () => {
  const run = arm => silentDependency(recipe.seeds[0], recipe.policies[arm]);
  const ordinary = run("ordinary"), save = ordinary.save(), rows = ordinary.investigation.observe();
  const service = e => e.repo === "market/tickets";
  const notice = rows.find(e => e.type === "disclosed");
  const early = integrityReport(save, notice.at - 1);
  assert.equal(early.metrics.breadth, 2);
  assert.equal(early.metrics.observedBreadth, 0);
  assert.equal(early.metrics.preDisclosureMinutes, early.metrics.exposureMinutes);
  assert.ok(!ordinary.investigation.observe("public", notice.at - 1).some(e => e.type === "discovered"));
  const customer = rows.find(e => e.type === "consumed" && e.at > 0);
  const path = traceProvenance(rows, customer.id);
  assert.ok(path.some(e => e.type === "delegated" && e.subject === "release agent"));
  assert.ok(path.some(e => e.type === "reviewed" && service(e)));
  const origin = path.find(e => e.type === "artifact" && e.subject === "anchor@1.0.1");
  assert.ok(traceProvenance(rows, origin.id, "forward", "materials").some(e => e.id === customer.id));
  const { metrics } = integrityReport(save);
  assert.equal(metrics.recall, 1);
  assert.equal(metrics.precision, 1);
  assert.equal(metrics.depth, 2);
  assert.equal(metrics.verified, 2);
  assert.equal(metrics.residual, 0);
  const held = integrityReport(run("held").save());
  const current = held.states.find(service);
  assert.ok(current.remediated && current.compromised && current.detected && !current.verified);
  assert.ok(held.metrics.customerMinutes > metrics.customerMinutes);
  const gated = run("attestation"), stopped = integrityReport(gated.save());
  assert.equal(stopped.metrics.contained, 1);
  assert.equal(stopped.metrics.breadth, 0);
  assert.ok(gated.metrics().developerMinutes > 0);
  const partial = run("partial");
  assert.deepEqual(partial.view(), ordinary.view());
  assert.ok(integrityReport(partial.save()).metrics.recall < metrics.recall);
  assert.equal(integrityReport(run("delayed").save()).metrics.reconstructionMinutes, metrics.reconstructionMinutes + 165);
});
