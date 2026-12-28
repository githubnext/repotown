import assert from "node:assert/strict";
import { test } from "node:test";
import RepoTown from "../src/engine/index.js";
import { createEcosystem } from "../src/engine/ecosystem/simulation.js";
import { integrityReport } from "../src/engine/ecosystem/integrity.js";
import { maintainerPair } from "../src/engine/ecosystem/trusted-maintainer.js";
import { authorityAt, traceProvenance } from "../src/engine/provenance.js";
import { resolveStudy } from "../public/studies.js";
import { run } from "../scripts/study.mjs";
import { simulate } from "../scripts/experiments.mjs";

const home = "port/anchor", app = "market/tickets";
const profile = { verification: 1, literacy: 1, vigilance: 1, authoritySensitivity: 0, automationBias: 0,
  fatigue: 0, reporting: 1, psychologicalSafety: 1 };
const config = (supplier = {}, consumer = {}) => ({
  seed: 19, provenance: { enforceAuthority: true },
  repositories: [
    { name: home, maintainers: ["mona"], policy: { securityReview: profile, capacity: 1440, ...supplier } },
    { name: app, maintainers: ["pip"], users: 100, dependencies: [{ name: "anchor", range: "^1.0.0" }],
      policy: { mode: "automated", autoMerge: true, autoDeploy: true, capacity: 1440, ...consumer } },
  ],
  packages: [{ name: "anchor", repo: home, versions: [{ version: "1.0.0" }] }],
});
const release = { version: "1.0.1" };
const request = { contributor: "sage", endorser: "jo", objection: "lee", direct: true, pressure: true };
const fault = { name: "anchor", ...release, stage: "source", impersonation: true };
const events = (g, type) => g.investigation.observe().filter(e => e.type === type);

test("real competing work changes the same voluntary decision; protection partitions rather than creates time", () => {
  function submit(busy, reviewReserve = 0) {
    const g = createEcosystem(config({ capacity: 60, reviewReserve }));
    if (busy) for (let n = 0; n < 2; n++) g.decide(home, "document", "anchor", "mona", "Migration");
    g.investigation.request("anchor", release, { contributor: "sage" });
    g.advanceTo(20);
    return g;
  }
  const rested = submit(false), busy = submit(true), protectedTime = submit(true, .5);
  const decision = g => events(g, "security-decision")[0];
  assert.equal(decision(rested).decision.verify, true);
  assert.equal(decision(busy).decision.verify, false);
  assert.equal(decision(protectedTime).decision.verify, true);
  assert.ok(traceProvenance(busy.investigation.observe(), decision(busy).id).some(e => e.subject === "document"));
  const lanes = events(protectedTime, "work-committed");
  assert.equal(lanes.find(e => e.subject === "document").capacity + lanes.find(e => e.subject === "screen").capacity, 60);
  assert.equal(busy.metrics().developerMinutes, rested.metrics().developerMinutes + 120);
  assert.equal(rested.publish("anchor", release, "sage"), false);
  assert.equal(events(rested, "published").length, 0);
});

test("a mounted review interrupts the maintainer and builds a directional release relationship", () => {
  const ecosystem = config();
  const people = [{ id: "mona", avatar: "mona" }, { id: "sage", avatar: "pip" }];
  const world = RepoTown.createWorld({ name: home, host: false, people },
    { simulation: { ecosystem, organization: { social: true } } });
  world.playbooks.enable(RepoTown.playbooks[0], ["mona"]);
  const g = world.ecosystem;
  g.investigation.request("anchor", release, { contributor: "sage" });
  while (g.now < 100) world.step();
  const { minds, organization } = world.playbooks.save();
  const interruptions = new Map(minds).get("mona").history.filter(e => e.activity === "security review" && e.status === "accepted");
  assert.equal(interruptions.length, 2);
  assert.equal(interruptions.reduce((total, e) => total + e.seconds, 0), g.impact(home).effort * 60);
  const mona = organization.actors.find(a => a.id === "mona");
  assert.ok(mona.edges.find(e => e.to === "sage").trust.release > .5);
});

test("a private identity challenge is indistinguishable until paid inspection, even across a checkpoint", () => {
  const start = inputs => {
    const g = createEcosystem(config({ independentReview: true, verifier: "iris" }), null, inputs);
    g.investigation.permission("granted", home, "iris", "verify", "organization");
    g.investigation.request("anchor", release, request);
    g.advanceTo(40);
    return g;
  };
  const incident = start([fault]), clean = start([]);
  const restored = createEcosystem(null, JSON.parse(JSON.stringify(incident.save())));
  assert.deepEqual(incident.investigation.observe(), clean.investigation.observe());
  assert.deepEqual(incident.view(), clean.view());
  assert.equal(events(incident, "verification-requested").length, 1);
  assert.equal(events(incident, "inspected").length, 0);
  const visible = actor => incident.investigation.observe("npc", incident.now, actor).filter(e => e.type === "message");
  assert.ok(visible("mona").some(e => e.kind === "objection"));
  assert.deepEqual(visible("pip").map(e => e.kind), ["recommendation"]);
  assert.ok(!incident.investigation.observe("public").some(e => e.channel === "direct" || e.type === "trust"));
  for (const g of [incident, clean, restored]) g.advanceTo(500);
  assert.deepEqual(restored.save(), incident.save());
  assert.equal(events(incident, "inspected")[0].actor, "iris");
  assert.equal(events(incident, "published").length, 0);
  assert.equal(events(clean, "published").length, 1);
  const chain = traceProvenance(incident.investigation.observe(), events(incident, "escalated")[0].id);
  assert.ok(chain.some(e => e.type === "security-decision" && e.decision.conflict));
  assert.ok(chain.some(e => e.type === "trust" && e.after.assurance < e.before.assurance));
  assert.ok(!chain.some(e => e.impersonation || e.faults));
});

test("revoked and unavailable independent reviewers cannot silently pass a request", () => {
  for (const verifier of ["iris", "sage", "mona"]) {
    const g = createEcosystem(config({ independentReview: true, verifier }));
    g.investigation.permission("granted", home, "iris", "verify", "organization");
    g.investigation.request("anchor", release, request);
    g.advanceTo(40);
    g.investigation.permission("revoked", home, "iris", "verify", "organization");
    g.advanceTo(1000);
    assert.equal(events(g, "abstained").length, 1);
    assert.equal(events(g, "inspected").length, 0);
    assert.equal(events(g, "published").length, 0);
  }
});

test("an authorized specialist who leaves during inspection cannot supply a finding", () => {
  const g = createEcosystem(config({ independentReview: true, verifier: "iris" }));
  g.attach(home, { docks() {}, event() {}, availability: () => 1,
    reviewContext: id => ({ available: id !== "iris" || g.now < 40 }) });
  g.investigation.permission("granted", home, "iris", "verify", "organization");
  g.investigation.request("anchor", release, request);
  g.advanceTo(200);
  assert.equal(events(g, "verification-requested").length, 1);
  assert.equal(events(g, "inspected").length, 0);
  assert.equal(events(g, "abstained").length, 1);
  assert.equal(events(g, "published").length, 0);
});

test("a delayed participant cannot act on pending evidence; omitted messages never trigger publication", () => {
  for (const coverage of [0, 1]) {
    const input = config();
    const g = createEcosystem({ ...input, provenance: { ...input.provenance, observe: { npc: { latency: 60, coverage } } } });
    g.investigation.request("anchor", release, { contributor: "sage" });
    g.advanceTo(59);
    assert.equal(events(g, "security-decision").length, 0);
    g.advanceTo(130);
    assert.equal(events(g, "inspected").length, coverage);
    assert.equal(events(g, "published").length, 0);
    g.advanceTo(300);
    assert.equal(events(g, "published").length, coverage);
  }
});

test("evidence checks distinguish omitted, invalid, wrong-source and valid evidence from actual integrity", () => {
  const valid = { valid: true, subject: "anchor@1.0.1", repository: home, issuer: "release workflow" };
  for (const [attestation, reason] of [[null, "Missing attestation"], [{ ...valid, valid: false }, "Invalid attestation"],
    [{ ...valid, repository: app }, "Unmatched provenance"], [{ ...valid, subject: "anchor@1.0.0" }, "Unmatched provenance"]]) {
    const g = createEcosystem(config({}, { securityReview: profile }));
    g.publish("anchor", { ...release, attestation }, "mona");
    g.advanceTo(500);
    assert.equal(events(g, "held")[0].reason, reason);
    assert.equal(events(g, "reported").length, 1);
    assert.equal(g.metrics().developerMinutes, 30);
    assert.equal(g.metrics().merged, 0);
  }
  const g = createEcosystem(config({ attest: true }, { verifyArtifacts: true }), null, [fault]);
  g.publish("anchor", release, "mona");
  g.advanceTo(500);
  assert.deepEqual(events(g, "published")[0].attestation, valid);
  assert.equal(integrityReport(g.save()).metrics.residual, 1);
  g.decide(home, "repair", "anchor", "mona");
  g.advanceTo(1000);
  assert.equal(events(g, "published")[1].attestation.subject, "anchor@1.0.2");
  assert.equal(integrityReport(g.save()).metrics.residual, 0);
  assert.equal(integrityReport(g.save()).metrics.verified, 0);
  g.investigation.verify(app, "pip");
  g.advanceTo(1050);
  assert.equal(integrityReport(g.save()).metrics.verified, 1);
});

test("handoff requires a sponsor, changes effective authority and leaves organizational history", () => {
  const pair = maintainerPair(19, { succession: "replace" });
  for (let i = 0; i < 14; i++) pair.advance();
  const rows = pair.incident.graph.investigation.observe();
  const handoff = rows.find(e => e.type === "succession");
  const right = (id, at) => authorityAt(rows, id, home, "publish", at).allowed;
  assert.equal(right("robin", handoff.at - 1), false);
  assert.equal(right("robin", handoff.at), true);
  assert.equal(right("mona", handoff.at), false);
  assert.ok(traceProvenance(rows, handoff.id).some(e => e.type === "sponsored"));
  assert.ok(rows.some(e => e.actor === "robin" && e.type === "security-decision" && e.decision.memory.contributions));
});

test("study worker, paired registry and social history agree on the incident and its legitimate twin", async () => {
  const { runs } = await resolveStudy({ id: "panel", template: "trusted-maintainer",
    seeds: [7], arms: ["Evidence gate", "Independent review"] });
  for (const trial of runs) {
    const { state } = await run(trial);
    const registry = simulate({ policies: { trial: { ...trial.config, experiment: "trusted-maintainer" } }, seeds: ["7"] });
    assert.deepEqual(state, registry.trial[0].metrics);
    assert.ok(state.cleanMerged && state.cleanMinutes && state.opportunities);
    if (trial.config.gate) assert.ok(state.customerMinutes > 0 && state.cleanHeld > 0);
    else assert.ok(state.independent > 0 && state.attributed && !state.customerMinutes);
  }
  const pair = maintainerPair(7, { gate: true });
  for (let i = 0; i < 14; i++) pair.advance();
  const g = pair.incident.graph;
  const path = traceProvenance(g.investigation.observe(), events(g, "repair")[0].id);
  for (const type of ["message", "security-decision", "published", "reviewed", "deployed", "detected", "reported", "disclosed"])
    assert.ok(path.some(e => e.type === type), type);
  assert.equal(integrityReport(pair.clean.graph.save()).metrics.customerMinutes, 0);
});
