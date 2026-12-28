import assert from "node:assert/strict";
import test from "node:test";
import RepoTown from "../src/engine/index.js";
import { epidemicPair } from "../src/engine/ecosystem/phishing-epidemic.js";
import { responseDesk } from "../src/engine/ecosystem/response.js";
import { createProvenance, observeProvenance, traceProvenance } from "../src/engine/provenance.js";
import { district } from "../public/cracktro/studies/epidemic-investigation.js";
import { resolveStudy } from "../public/studies.js";
import { run } from "../scripts/study.mjs";
import { simulate } from "../scripts/experiments.mjs";

function finish(input = {}) {
  const pair = epidemicPair(7, input);
  for (let i = 0; i < 14; i++) pair.advance();
  return pair;
}

test("duplicates, hearsay and repeated witnesses cost service but cannot establish a quorum", () => {
  let at = 0;
  const log = createProvenance();
  const record = (type, subject, actor, data) => log.append({ type, at, actor, subject, ...data });
  const desk = responseDesk({ responders: ["r"], continuous: false, distributed: false, automated: true, threshold: 2,
    warning: "verified", record, inspect: () => "uncertain", feedback() {}, notify: () => assert.fail("Uncertain warning") });
  const submit = (actor, origin, independent) => desk.submit({ actor, origin, independent, subject: "item",
    cause: record("encounter", "item", actor, { parents: [origin] }), team: 0 });
  const first = record("interaction", "item", "source"), second = record("interaction", "item", "source");
  submit("a", first, true);
  submit("b", first, true);
  submit("c", second, false);
  submit("a", second, true);
  const until = end => { while (at < end) desk.serve(at += 15); };
  until(540);
  assert.equal(desk.metrics().pending, 4);
  until(600);
  assert.equal(desk.metrics().investigatorMinutes, 60);
  assert.equal(log.events().some(e => e.type === "sufficient"), false);
  submit("c", second, true);
  assert.equal(log.events().at(-1).type, "sufficient");
  until(615);
  assert.equal(log.events().at(-1).type, "verify-request");
  until(675);
  assert.equal(desk.hold("item"), undefined);
  assert.equal(desk.metrics().unresolved, 1);
  const reports = traceProvenance(log.events(), log.events().at(-1).id).filter(e => e.type === "report");
  assert.deepEqual(reports.map(r => r.actor), ["a", "c"]);
});

test("paired traffic and workload draws are independent of policy; labels never enter the witness log", () => {
  const pair = finish(), mixed = pair.investigation(), benign = pair.investigation("benign");
  const contacts = rows => rows.filter(e => e.type === "encounter").map(e => [e.subject, e.at, e.actor, e.channel, e.repo]);
  assert.deepEqual(contacts(mixed.events), contacts(benign.events));
  const off = finish({ responders: 0 });
  assert.deepEqual(contacts(mixed.events), contacts(off.investigation().events));
  assert.equal(off.measures().reports, off.measures().pending);
  assert.ok(off.measures().sufficient > 0);
  assert.equal(off.measures().recognitionMinutes, -1);
  assert.equal(finish({ participation: 0 }).measures().precision, -1);
  assert.ok(mixed.impacts.length && !benign.impacts.length);
  assert.ok(mixed.events.every(e => !("incident" in e) && !("customerMinutes" in e)));
  const witness = observeProvenance(mixed.events, {}, 7, "npc", mixed.cutoff, "npc-1.0");
  assert.ok(witness.every(e => e.type !== "encounter" || e.actor === "npc-1.0"));
  assert.ok(mixed.events.some(e => e.conflicting));
  for (const impact of mixed.impacts) {
    const decision = mixed.events[impact.materials[0] - 1];
    assert.equal(decision.type, "accepted");
    assert.equal(impact.at, decision.at + 60);
    const hold = mixed.events.find(e => e.type === "contain" && e.subject === impact.subject);
    assert.ok(impact.end <= (hold?.at ?? mixed.cutoff));
  }
});

test("warning actions have a serviced evidence chain; benign corrections carry a recoverable trust cost", () => {
  const { events } = finish().investigation();
  const acted = events.find(e => e.type === "acted");
  const chain = traceProvenance(events, acted.id);
  for (const type of ["recognized", "verify-request", "inspection", "warning", "received", "understood"])
    assert.ok(chain.some(e => e.type === type && e.subject === acted.subject), type);
  const clean = finish({ warning: "early" }).investigation("benign");
  const recovery = clean.events.find(e => e.type === "trust-recovery");
  const loss = clean.events[recovery.parents[0] - 1];
  assert.equal(loss.type, "trust-loss");
  assert.ok(loss.trust < recovery.trust && recovery.trust <= 1);
  assert.ok(clean.events.some(e => e.type === "correction"));
});

test("the registered worker, paired archive and investigation town agree on the same trial", async () => {
  const { runs } = await resolveStudy("phishing-epidemic");
  const trial = runs.find(r => r.arm === "Champions" && r.seed === 7);
  const { state } = await run(trial);
  const pair = finish(trial.config);
  assert.deepEqual(state, pair.measures());
  const { panel } = simulate({ seeds: ["7"], policies: { panel: { ...trial.config, experiment: "phishing-epidemic" } } });
  assert.deepEqual(panel[0].metrics, state);
  const { events } = pair.investigation();
  const first = events.find(e => e.type === "report");
  const data = district(events.filter(e => e.subject === first.subject && e.at <= first.at), trial.config);
  const world = RepoTown.createWorld(data, { game: "town", seed: 7 });
  assert.ok(world.model.byId.get("reports").count >= 1);
  assert.ok(world.model.byId.has(first.actor));
  assert.ok(world.model.people.some(p => p.label.startsWith("Champion")));
  assert.ok(world.model.people.some(p => p.home === "house:desk"));
  assert.ok(world.plan.lots.has("house:warning"));
});
