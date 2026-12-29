import assert from "node:assert/strict";
import test from "node:test";
import RepoTown from "../src/engine/index.js";
import { epidemicPair } from "../src/engine/ecosystem/phishing-epidemic.js";
import { responseDesk } from "../src/engine/ecosystem/response.js";
import { createProvenance, observeProvenance, temporalEvidence, traceProvenance } from "../src/engine/provenance.js";
import { utcToSeconds } from "../src/engine/playbooks/calendar.js";
import { district } from "../public/cracktro/studies/epidemic-investigation.js";
import { resolveStudy } from "../public/studies.js";
import { run } from "../scripts/study.mjs";
import { simulate } from "../src/studies/legacy-archive.mjs";

function finish(input = {}) {
  const pair = epidemicPair(7, input);
  for (let i = 0; i < 14; i++) pair.advance();
  return pair;
}

test("desk investigations pause across weekends and holidays on the responder's calendar", () => {
  const events = [];
  const desk = responseDesk({ responders: ["r"], continuous: true, distributed: false, automated: false, threshold: 2,
    warning: "none", staffing: { start: utcToSeconds("2026-12-18T16:45:00Z"),
      calendars: { r: { holidays: ["2026-12-21"] } } },
    record: (type, subject, actor, data) => events.push({ type, subject, actor, ...data }),
    inspect: () => "uncertain", feedback() {}, notify() {} });
  desk.submit({ actor: "a", subject: "case", origin: "o", independent: true, team: 0 });
  const until = end => { for (let at = 15; at <= end; at += 15) desk.serve(at); };
  until(15);
  assert.equal(desk.metrics().investigatorMinutes, 15);
  for (let at = 30; at <= 3 * 1440 + 975; at += 15) desk.serve(at);
  assert.equal(desk.metrics().investigatorMinutes, 15);
  assert.equal(events.filter(e => e.type === "triage").length, 0);
  desk.serve(3 * 1440 + 990);
  desk.serve(3 * 1440 + 1005);
  assert.equal(desk.metrics().investigatorMinutes, 45);
  assert.equal(events.find(e => e.type === "triage").actor, "r");
});

test("desk staffing uses each responder's local shift and rejects missing calendars", () => {
  const options = { responders: ["r", "s"], continuous: true, distributed: false, automated: true, threshold: 2,
    warning: "none", record: () => 1, inspect: () => "uncertain", feedback() {}, notify() {} };
  const start = utcToSeconds("2026-12-21T08:00:00Z");
  assert.throws(() => responseDesk({ ...options, staffing: { start, calendars: { r: {} } } }), /Missing response desk calendar/);
  const desk = responseDesk({ ...options, staffing: { start, calendars: { r: {}, s: { offsetMinutes: 60 } } } });
  desk.submit({ actor: "a", subject: "case", origin: "o", independent: true, team: 0 });
  desk.serve(15);
  assert.deepEqual(desk.metrics(), { pending: 0, investigatorMinutes: 15, utilization: 1, unresolved: 1 });
  for (let at = 30; at <= 75; at += 15) desk.serve(at);
  assert.equal(desk.metrics().utilization, 1 / 6);
  assert.throws(() => desk.serve(75), /Invalid response desk time/);
  assert.throws(() => desk.serve(105), /Invalid response desk time/);
});

test("calendar-aware desk records contention, off-duty waiting and service as causal intervals", () => {
  let at = 0;
  const log = createProvenance();
  const record = (type, subject, actor, data) => log.append({ type, subject, actor, at, ...data });
  const desk = responseDesk({ responders: ["r"], continuous: true, distributed: false, automated: true, threshold: 2,
    warning: "none", staffing: { start: utcToSeconds("2026-12-18T16:45:00Z"), calendars: { r: {} } },
    record, inspect: () => "uncertain", feedback() {}, notify() {} });
  for (const subject of ["first", "second"]) {
    const origin = record("interaction", subject, "source", {});
    const cause = record("encounter", subject, "a", { parents: [origin] });
    desk.submit({ actor: "a", subject, cause, origin, independent: true, team: 0 });
  }
  desk.serve(at = 15);
  desk.serve(at = 30);
  while (at < 2 * 1440 + 990) desk.serve(at += 15);
  const triage = log.events().find(e => e.type === "triage" && e.subject === "second");
  const intervals = traceProvenance(log.events(), triage.id)
    .filter(e => e.type === "desk-wait" || e.type === "desk-service");
  assert.deepEqual(intervals.map(e => [e.type, e.temporal.category, e.temporal.end - e.temporal.start]), [
    ["desk-wait", "contention", 15], ["desk-wait", "unstaffed", 3840], ["desk-service", "service", 15],
  ]);
  assert.deepEqual(temporalEvidence(log.events(), triage.id).totals,
    { contention: 15, unstaffed: 3840, service: 15 });
});

test("desk flush exposes unfinished work without duplicating intervals", () => {
  let at = 0;
  const log = createProvenance();
  const record = (type, subject, actor, data) => log.append({ type, subject, actor, at, ...data });
  const desk = responseDesk({ responders: ["r"], continuous: true, distributed: false, automated: false, threshold: 2,
    warning: "none", staffing: { start: utcToSeconds("2026-12-21T09:00:00Z"), calendars: { r: {} } },
    record, inspect: () => "uncertain", feedback() {}, notify() {} });
  const origin = record("interaction", "case", "source", {});
  const cause = record("encounter", "case", "a", { parents: [origin] });
  desk.submit({ actor: "a", subject: "case", cause, origin, independent: true, team: 0 });
  desk.serve(at = 15);
  desk.flush();
  const partial = log.events().at(-1);
  assert.deepEqual(temporalEvidence(log.events(), partial.id).totals, { service: 15 });
  desk.flush();
  assert.equal(log.events().at(-1).id, partial.id);
  desk.serve(at = 30);
  desk.serve(at = 45);
  const triage = log.events().at(-1);
  assert.equal(triage.type, "triage");
  assert.deepEqual(temporalEvidence(log.events(), triage.id).totals, { service: 45 });
});

test("an explicit handoff consumes responder time and preserves interrupted investigation work", () => {
  let at = 0;
  const create = handoffMinutes => {
    const log = createProvenance();
    const record = (type, subject, actor, data) => log.append({ type, subject, actor, at, ...data });
    const desk = responseDesk({ responders: ["r", "s"], continuous: true, distributed: false, automated: false, threshold: 2,
      warning: "none", staffing: { start: utcToSeconds("2026-12-18T16:45:00Z"), handoffMinutes, calendars: {
        r: { shifts: [{ day: 4, start: 1005, end: 1020 }] },
        s: { shifts: [{ day: 0, start: 540, end: 1020 }] },
      } }, record, inspect: () => "uncertain", feedback() {}, notify() {} });
    const origin = record("interaction", "case", "source", {});
    const cause = record("encounter", "case", "a", { parents: [origin] });
    desk.submit({ actor: "a", subject: "case", cause, origin, independent: true, team: 0 });
    return { desk, log };
  };
  const fixed = create(0), relay = create(30);
  while (at < 2 * 1440 + 1035) {
    at += 15;
    fixed.desk.serve(at);
    relay.desk.serve(at);
  }
  assert.equal(fixed.desk.metrics().pending, 1);
  assert.equal(fixed.desk.metrics().investigatorMinutes, 15);
  assert.equal(relay.desk.metrics().pending, 0);
  assert.equal(relay.desk.metrics().investigatorMinutes, 75);
  const events = relay.log.events();
  const triage = events.find(e => e.type === "triage");
  assert.equal(triage.actor, "s");
  assert.deepEqual(temporalEvidence(events, triage.id).totals, { service: 45, unstaffed: 3840, handoff: 30 });
  assert.equal(events.find(e => e.type === "desk-handoff").from, "r");
});

test("a second handoff restarts an interrupted transfer without losing completed investigation", () => {
  let at = 0;
  const log = createProvenance();
  const record = (type, subject, actor, data) => log.append({ type, subject, actor, at, ...data });
  const desk = responseDesk({ responders: ["r", "s", "t"], continuous: true, distributed: false, automated: false, threshold: 2,
    warning: "none", staffing: { start: utcToSeconds("2026-12-18T16:45:00Z"), handoffMinutes: 30, calendars: {
      r: { shifts: [{ day: 4, start: 1005, end: 1020 }] },
      s: { shifts: [{ day: 0, start: 540, end: 555 }] },
      t: { shifts: [{ day: 0, start: 555, end: 1020 }] },
    } }, record, inspect: () => "uncertain", feedback() {}, notify() {} });
  const origin = record("interaction", "case", "source", {});
  const cause = record("encounter", "case", "a", { parents: [origin] });
  desk.submit({ actor: "a", subject: "case", cause, origin, independent: true, team: 0 });
  while (at < 2 * 1440 + 1050) desk.serve(at += 15);
  const rows = log.events(), triage = rows.find(e => e.type === "triage");
  assert.equal(triage.actor, "t");
  assert.deepEqual(rows.filter(e => e.type === "desk-handoff").map(e => [e.from, e.actor]), [["r", "s"], ["s", "t"]]);
  assert.deepEqual(temporalEvidence(rows, triage.id).totals, { service: 45, unstaffed: 3840, handoff: 45 });
  assert.equal(desk.metrics().investigatorMinutes, 90);
});

test("containment waits for an explicit authorized decision and consumes desk service", () => {
  let at = 0, approval;
  const log = createProvenance();
  const record = (type, subject, actor, data) => log.append({ type, subject, actor, at, ...data });
  const options = { responders: ["r"], continuous: true, distributed: false, automated: true, threshold: 2,
    warning: "none", record, inspect: () => "concern", feedback() {}, notify() {} };
  assert.throws(() => responseDesk({ ...options, requireAuthorization: true }), /authorization policy/);
  const desk = responseDesk({ ...options, requireAuthorization: true,
    canAuthorize: (actor, subject, cause) => actor === "approver" && subject === "case" && cause === approval });
  for (const actor of ["a", "b"]) {
    const origin = record("interaction", "case", actor, {});
    const cause = record("encounter", "case", actor, { parents: [origin] });
    desk.submit({ actor, subject: "case", cause, origin, independent: true, team: 0 });
  }
  while (at < 120) desk.serve(at += 15);
  desk.flush();
  assert.equal(log.events().at(-1).type, "authorization-wait");
  while (at < 150) desk.serve(at += 15);
  assert.equal(desk.metrics().pendingAuthorization, 1);
  assert.equal(desk.hold("case"), undefined);
  approval = record("approval", "case", "approver", {});
  assert.throws(() => desk.authorizeContainment("case", "r", approval), /authorization denied/);
  desk.authorizeContainment("case", "approver", approval);
  assert.throws(() => desk.authorizeContainment("case", "approver", approval), /authorization denied/);
  assert.equal(desk.metrics().pendingAuthorization, 0);
  while (at < 210) desk.serve(at += 15);
  const rows = log.events(), hold = desk.hold("case");
  assert.ok(hold);
  const chain = traceProvenance(rows, hold);
  for (const type of ["inspection", "containment-request", "authorization-wait", "approval", "containment-authorized", "contain"])
    assert.ok(chain.some(e => e.type === type), type);
  assert.deepEqual(temporalEvidence(rows, hold).totals, { "authorization-wait": 60 });
  assert.equal(desk.metrics().investigatorMinutes, 150);
});

test("configured autonomous containment is limited to the inspected subject", () => {
  let at = 0;
  const log = createProvenance();
  const record = (type, subject, actor, data) => log.append({ type, subject, actor, at, ...data });
  const options = { responders: ["r"], continuous: true, distributed: false, automated: true, threshold: 2,
    warning: "none", record, inspect: () => "concern", feedback() {}, notify() {} };
  assert.throws(() => responseDesk({ ...options, autonomousContainment: true, requireAuthorization: true, canAuthorize: () => true }),
    /autonomous containment policy/);
  const desk = responseDesk({ ...options, autonomousContainment: true });
  for (const actor of ["a", "b"]) {
    const origin = record("interaction", "case", actor, {});
    const cause = record("encounter", "case", actor, { parents: [origin] });
    desk.submit({ actor, subject: "case", cause, origin, independent: true, team: 0 });
  }
  while (at < 90) desk.serve(at += 15);
  const hold = log.events().find(e => e.id === desk.hold("case"));
  assert.equal(hold.actor, "automation");
  assert.equal(hold.scope, "case");
  assert.ok(traceProvenance(log.events(), hold.id).some(e => e.type === "inspection"));
  assert.equal(desk.hold("other"), undefined);
  assert.equal(desk.metrics().investigatorMinutes, 90);
});

test("cleared investigations reopen only after an authorized new-evidence decision", () => {
  let at = 0, inspections = 0;
  const log = createProvenance();
  const record = (type, subject, actor, data) => log.append({ type, subject, actor, at, ...data });
  const desk = responseDesk({ responders: ["r"], continuous: true, distributed: false, automated: true, threshold: 2,
    warning: "none", record, inspect: () => ++inspections === 1 ? "clear" : "concern", feedback() {}, notify() {},
    autonomousContainment: true, canReopen: (actor, subject, cause) => actor === "lead" &&
      log.events().some(event => event.id === cause && event.type === "new-evidence" && event.subject === subject) });
  function report(actor) {
    const origin = record("interaction", "case", actor, {});
    const cause = record("encounter", "case", actor, { parents: [origin] });
    desk.submit({ actor, subject: "case", cause, origin, independent: true, team: 0 });
    return { origin, cause };
  }
  const first = report("a");
  report("b");
  while (at < 90) desk.serve(at += 15);
  assert.equal(inspections, 1);
  const evidence = record("new-evidence", "case", "monitor", {});
  assert.throws(() => desk.reopen("case", "other", evidence), /reopen/i);
  const reopen = desk.reopen("case", "lead", evidence);
  assert.throws(() => desk.submit({ actor: "a", subject: "case", ...first, independent: true, team: 0 }),
    /requires new evidence/);
  report("c");
  report("d");
  while (at < 180) desk.serve(at += 15);
  assert.equal(inspections, 2);
  const chain = traceProvenance(log.events(), desk.hold("case"));
  assert.ok(chain.some(event => event.id === reopen));
  assert.equal(chain.filter(event => event.type === "inspection").length, 2);
  assert.throws(() => desk.reopen("case", "lead", evidence), /reopen/i);
});

test("desk evidence waiting ends when independent reports arrive, not when triage completes", () => {
  let at = 0;
  const log = createProvenance();
  const record = (type, subject, actor, data) => log.append({ type, subject, actor, at, ...data });
  const desk = responseDesk({ responders: ["r"], continuous: true, distributed: false, automated: true, threshold: 2,
    warning: "none", traceEvidence: true, record, inspect: () => "uncertain", feedback() {}, notify() {} });
  const submit = actor => {
    const origin = record("interaction", "case", actor, {});
    const cause = record("encounter", "case", actor, { parents: [origin] });
    desk.submit({ actor, subject: "case", cause, origin, independent: true, team: 0 });
  };
  submit("a");
  while (at < 30) desk.serve(at += 15);
  desk.flush();
  assert.equal(log.events().at(-1).type, "evidence-wait");
  desk.serve(at += 15);
  submit("b");
  while (at < 120) desk.serve(at += 15);
  const rows = log.events(), inspection = rows.find(e => e.type === "inspection");
  assert.deepEqual(temporalEvidence(rows, inspection.id).totals, { "missing-evidence": 45 });
  const chain = traceProvenance(rows, inspection.id);
  assert.equal(chain.filter(e => e.type === "report").length, 2);
});

test("the desk rematches witnesses to independent origins and charges every report but teaches once", () => {
  let at = 0;
  const log = createProvenance(), learned = [];
  const record = (type, subject, actor, data) => log.append({ type, at, actor, subject, ...data });
  const desk = responseDesk({ responders: ["r"], continuous: false, distributed: false, automated: true, threshold: 2,
    warning: "verified", record, inspect: () => "uncertain", feedback: (_, actor) => learned.push(actor),
    notify: () => assert.fail("Uncertain warning") });
  const submit = (actor, origin, independent) => desk.submit({ actor, origin, independent, subject: "item",
    cause: record("encounter", "item", actor, { parents: [origin] }), team: 0 });
  const first = record("interaction", "item", "source"), second = record("interaction", "item", "source");
  submit("a", first, true);
  submit("b", first, true);
  submit("c", second, false);
  submit("a", first, true);
  const until = end => { while (at < end) desk.serve(at += 15); };
  until(540);
  assert.equal(desk.metrics().pending, 4);
  until(600);
  assert.equal(desk.metrics().investigatorMinutes, 60);
  assert.equal(log.events().some(e => e.type === "sufficient"), false);
  submit("a", second, true);
  const sufficient = log.events().at(-1);
  assert.equal(sufficient.type, "sufficient");
  assert.deepEqual(sufficient.parents.map(id => log.events()[id - 1].actor), ["b", "a"]);
  until(615);
  assert.equal(log.events().at(-1).type, "verify-request");
  until(675);
  assert.equal(desk.hold("item"), undefined);
  assert.equal(desk.metrics().unresolved, 1);
  const reports = traceProvenance(log.events(), log.events().at(-1).id).filter(e => e.type === "report");
  assert.deepEqual(reports.map(r => [r.actor, ...r.correlated]), [["b", first], ["a", second]]);
  submit("b", first, true);
  submit("d", second, true);
  until(705);
  assert.deepEqual(learned, ["a", "b", "c", "d"]);
  assert.equal(log.events().filter(e => e.type === "triage").length, 7);
  assert.equal(log.events().filter(e => e.type === "recognized").length, 1);
});

test("escalation finds three independent reports even when two earlier assignments must change", () => {
  const events = [];
  const desk = responseDesk({ responders: ["r"], continuous: true, distributed: false, automated: true, threshold: 3,
    warning: "none", record: (type, _subject, actor, data) => events.push({ type, actor, ...data }),
    inspect: () => "concern", feedback() {}, notify() {} });
  for (const [actor, origin] of [["a", 1], ["a", 2], ["b", 2], ["b", 3], ["c", 1]])
    desk.submit({ actor, origin, independent: true, subject: "item", team: 0 });
  for (let at = 15; at <= 75; at += 15) desk.serve(at);
  const request = events.find(e => e.type === "verify-request");
  const reports = request.parents.map(id => events[id - 1]).filter(e => e.type === "triage")
    .map(e => events[e.parents[0] - 1]);
  assert.deepEqual(reports.map(r => [r.actor, ...r.correlated]).sort(), [["a", 2], ["b", 3], ["c", 1]]);
});

test("warning and testimony recipients appear in their own team even before an encounter", () => {
  const { events } = finish({ champions: true }).investigation();
  for (const type of ["received", "testimony"]) {
    const e = events.find(r => r.type === type);
    const { people } = district([e], {});
    const person = people.find(p => p.id === (e.recipient ?? e.actor));
    assert.equal(person.home, `house:${e.recipientRepo ?? e.repo}`);
    assert.equal(person.label.startsWith("Champion"), e.recipientChampion ?? e.champion);
  }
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

test("calendar schedules retain matched arrivals while desk service follows the configured roster", async () => {
  const config = { responders: 2, schedule: "workweek", handoffMinutes: 30 };
  const scheduled = finish(config), baseline = finish({ responders: 2 });
  const rows = scheduled.investigation().events;
  const contacts = events => events.filter(e => e.type === "encounter").map(e => [e.subject, e.at, e.actor, e.channel, e.repo]);
  assert.deepEqual(contacts(rows), contacts(baseline.investigation().events));
  const work = rows.filter(e => e.type === "desk-service" || e.type === "desk-handoff");
  assert.ok(work.length);
  for (const { temporal: { start, end } } of work) {
    assert.ok(Math.floor(start / 1440) % 7 < 5);
    assert.ok(start % 1440 >= 540 && (end - 1) % 1440 < 1020);
  }
  const sun = finish({ ...config, schedule: "follow-the-sun" });
  assert.deepEqual(contacts(sun.investigation().events), contacts(rows));
  const { runs } = await resolveStudy("phishing-epidemic");
  const trial = runs.find(r => r.arm === "Shared desk" && r.seed === 7);
  const { state } = await run({ ...trial, config });
  assert.deepEqual(state, scheduled.measures());
  assert.throws(() => epidemicPair(7, { handoffMinutes: 30 }), /desk schedule/);
  assert.throws(() => epidemicPair(7, { schedule: "workweek", continuous: true }), /desk schedule/);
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
  assert.equal(recovery.subject, loss.subject);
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
