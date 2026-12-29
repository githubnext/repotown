import assert from "node:assert/strict";
import { test } from "node:test";
import RepoTown from "../src/engine/index.js";
import { createEcosystem } from "../src/engine/ecosystem/simulation.js";
import { integrityReport } from "../src/engine/ecosystem/integrity.js";
import { maintainerPair } from "../src/engine/ecosystem/trusted-maintainer.js";
import { authorityAt, traceProvenance } from "../src/engine/provenance.js";
import { resolveStudy } from "../public/studies.js";
import { run } from "../scripts/study.mjs";
import { simulate } from "../src/studies/legacy-archive.mjs";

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
function observedTown(seed, npc, supplier, consumer) {
  const input = config(supplier, consumer);
  return createEcosystem({ ...input, seed, provenance: { ...input.provenance, observe: { npc } } });
}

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

test("the ecosystem cannot settle a mounted review during a break or without a shift", () => {
  const people = [{ id: "mona", avatar: "mona" }];
  for (const shifts of [[], [{ day: 0, start: 540, end: 555 }, { day: 0, start: 680, end: 820 }]]) {
    const game = { simulation: { ecosystem: config(), meetings: [], developers: { mona: { calendar: { shifts } } } } };
    const world = RepoTown.createWorld({ name: home, host: false, people }, game);
    world.playbooks.enable(RepoTown.playbooks[0], ["mona"]);
    const g = world.ecosystem;
    g.investigation.request("anchor", release, { contributor: "sage" });
    while (g.now < 100) world.step();
    assert.equal(events(g, "inspected").length, 0);
    assert.equal(events(g, "published").length, 0);
    const restored = RepoTown.createWorld(RepoTown.toState(world.model), game,
      JSON.parse(JSON.stringify({ ecosystemState: g.save(), playbookState: world.playbooks.save() })));
    while (restored.ecosystem.now < 220) restored.step();
    assert.equal(events(restored.ecosystem, "published").length, Number(shifts.length > 0));
    if (shifts.length) assert.ok(events(restored.ecosystem, "inspected")[0].at >= 140 + 35);
  }
});

test("a dropped security interruption never produces an inspection or publication", () => {
  const world = RepoTown.createWorld({ name: home, host: false, people: [{ id: "mona", avatar: "mona" }] },
    { simulation: { ecosystem: config(), meetings: [] } });
  world.playbooks.enable(RepoTown.playbooks[0], ["mona"]);
  const question = { source: "question", activity: "clarify", target: "info", seconds: 7200 };
  world.playbooks.request("mona", question);
  const g = world.ecosystem;
  g.investigation.request("anchor", release, { contributor: "sage" });
  while (g.now < 100) world.step();
  assert.equal(events(g, "work-committed").length, 1);
  for (let i = 0; i < 16; i++) world.playbooks.request("mona", question);
  while (g.now < 250) world.step();
  assert.equal(events(g, "unavailable").length, 1);
  assert.equal(events(g, "inspected").length, 0);
  assert.equal(events(g, "published").length, 0);
});

test("an omitted endorsement neither cancels visible testimony nor costs reading time", () => {
  const submit = endorser => {
    const g = observedTown(14, { coverage: .7 });
    g.investigation.request("anchor", release, { contributor: "sage", objection: "lee", endorser });
    g.advanceTo(10);
    const seen = g.investigation.observe("npc", g.now, "mona").filter(e => e.type === "message");
    assert.deepEqual(seen.map(e => e.kind), ["objection", "question"]);
    const [{ decision, minutes }] = events(g, "security-decision");
    return { decision, minutes };
  };
  const without = submit();
  assert.notEqual(without.decision.support, .5);
  assert.deepEqual(submit("jo"), without);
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

test("a private review assignment must reach the specialist before inspection work starts", () => {
  const assign = npc => {
    const g = observedTown(1, npc, { independentReview: true, verifier: "iris" });
    g.investigation.permission("granted", home, "iris", "verify", "organization");
    g.investigation.request("anchor", release, { contributor: "sage", direct: true });
    g.advanceTo(200);
    assert.equal(events(g, "verification-requested").length, 1);
    assert.ok(!events(g, "work-committed").some(e => e.subject === "inspect"));
    return g;
  };
  const lost = assign({ coverage: .65 });
  assert.equal(events(lost, "abstained").length, 1);
  assert.equal(events(lost, "published").length, 0);
  const delayed = assign({ latency: 120 });
  delayed.advanceTo(600);
  const receipt = delayed.investigation.observe("npc", delayed.now, "iris").find(e => e.type === "verification-requested");
  assert.equal(events(delayed, "inspected")[0].at, receipt.observedAt + receipt.minutes);
  assert.equal(events(delayed, "published").length, 1);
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

test("acceptance preserves competence and assurance learned during a delayed inspection", () => {
  const g = observedTown(19, { latency: 60 });
  g.investigation.request("anchor", release, { contributor: "sage" });
  g.advanceTo(500);
  const revisions = events(g, "trust").filter(e => e.actor === "mona" && e.subject === "sage");
  const inspected = revisions.find(e => e.after.assurance > e.before.assurance);
  assert.deepEqual(revisions.at(-1).before, inspected.after);
  g.investigation.request("anchor", { version: "1.0.2" }, { contributor: "sage" });
  g.advanceTo(580);
  const { belief } = events(g, "security-decision").at(-1).decision;
  assert.equal(belief.assurance, inspected.after.assurance);
  assert.equal(belief.competence, inspected.after.competence);
  assert.equal(belief.contributions, 1);
});

test("voluntary checks wait for public evidence; required checks do not depend on NPC visibility", () => {
  const consumer = { securityReview: { ...profile, authoritySensitivity: 1 } };
  const g = observedTown(19, { latency: 60 }, {}, consumer);
  g.publish("anchor", { ...release, reputation: 0 }, "mona");
  g.advanceTo(59);
  assert.equal(events(g, "verification-opportunity").length, 0);
  assert.equal(g.metrics().merged, 0);
  g.advanceTo(200);
  const [opportunity] = events(g, "verification-opportunity");
  const seen = g.investigation.observe("npc", opportunity.at, "pip");
  assert.ok(seen.some(e => e.type === "available" && e.reputation === 0 && opportunity.parents.includes(e.id)));
  assert.equal(events(g, "held").length, 1);
  for (const reputation of [0, 1]) {
    const hidden = observedTown(19, { coverage: 0 }, { attest: !!reputation }, consumer);
    hidden.publish("anchor", { ...release, reputation }, "mona");
    hidden.advanceTo(200);
    const [choice] = events(hidden, "verification-opportunity")[0].decision.decisions;
    assert.equal(choice.verify, false);
    assert.ok(!("reputation" in choice || "present" in choice));
    assert.equal(hidden.metrics().merged, 1);
  }
  const required = observedTown(19, { coverage: 0, latency: 60 }, {}, { ...consumer, verifyArtifacts: true });
  required.publish("anchor", release, "mona");
  required.advanceTo(30);
  assert.equal(events(required, "held").length, 1);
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

test("succession renews only an active deployment delegation", () => {
  for (const revoked of [true, false]) {
    const g = createEcosystem(config({ autoDeploy: true, succession: "replace" }));
    if (revoked) g.investigation.permission("revoked", home, "deployment workflow", "deploy", "organization");
    for (let i = 1; i <= 2; i++) {
      g.investigation.request("anchor", { version: `1.0.${i}` }, { contributor: "sage", endorser: "jo", succession: i === 2 });
      g.advanceTo(i * 200);
    }
    assert.equal(events(g, "succession").length, 1);
    assert.equal(authorityAt(g.investigation.observe(), "deployment workflow", home, "deploy", g.now).allowed, !revoked);
  }
});

test("growth changes arrivals but not testimony on shared community requests", () => {
  const testimony = growth => {
    const pair = maintainerPair(7, { growth });
    for (let day = 0; day < 4; day++) pair.advance();
    return events(pair.clean.graph, "message").filter(e => e.subject.startsWith("anchor@"))
      .map(({ subject, channel, kind, actor }) => ({ subject, channel, kind, actor }));
  };
  const baseline = testimony(1);
  assert.ok(baseline.some(e => e.subject === "anchor@1.0.4"));
  assert.deepEqual(testimony(2), baseline);
});

test("pre-PR attestation work remains in backlog until downstream proposals settle", () => {
  const pair = maintainerPair(149, { independent: true });
  for (let day = 0; day < 7; day++) pair.advance();
  assert.equal(pair.clean.graph.metrics().open, 1);
  assert.equal(pair.measures().cleanBacklog, 3); // Two more proposals still await verification.
  for (let day = 7; day < 14; day++) pair.advance();
  const pending = pair.clean.graph.save().queue.filter(e => e.type === "attestation");
  assert.equal(new Set(pending.map(e => e.repo)).size, 3);
  assert.equal(pair.measures().cleanBacklog, pending.length);
  const held = pair.measures().cleanHeld;
  pair.clean.graph.advanceTo(pending[0].at);
  assert.equal(pair.measures().cleanHeld, held + pending.length);
  assert.equal(pair.measures().cleanBacklog, 0);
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
