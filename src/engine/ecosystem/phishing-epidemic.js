import { clamp, fail, oneOf, random } from "../util.js";
import { fields, whole } from "../playbooks/manifest.js";
import { advanceDiscussion, communicate, createDiscussion, opinion } from "../playbooks/deliberation.js";
import { utcToSeconds } from "../playbooks/calendar.js";
import { createProvenance } from "../provenance.js";
import { securityReview } from "./policy.js";
import { revise } from "./security.js";
import { responseDesk } from "./response.js";

const day = 1440;
const repos = ["port/anchor", "port/buoy", "harbor/ferry", "harbor/cargo", "market/tickets", "market/maps"];
const channels = ["issue", "direct", "email", "invitation", "notification"];
const unit = x => clamp(x, 0, 1);
const defaults = { training: 0, friction: .35, participation: .72, safety: .7, champions: false,
  responders: 1, continuous: false, distributed: false, automated: false, warning: "verified", threshold: 2,
  connectivity: .6, topology: "bridged", workload: .25, turnover: .02, automationBias: .4,
  schedule: "legacy", handoffMinutes: 0 };

function settings(input) {
  fields(input, Object.keys(defaults), "epidemic");
  const policy = { ...defaults, ...input };
  whole(policy.responders, 0, 6, "responders");
  whole(policy.threshold, 1, 5, "threshold");
  whole(policy.handoffMinutes, 0, 1440, "handoffMinutes");
  oneOf(policy.warning, ["none", "early", "verified"], "warning");
  oneOf(policy.topology, ["bridged", "silos", "mesh"], "topology");
  oneOf(policy.schedule, ["legacy", "workweek", "follow-the-sun"], "desk schedule");
  if (policy.handoffMinutes % 15 || policy.schedule === "legacy" && policy.handoffMinutes ||
      policy.schedule !== "legacy" && policy.continuous) fail("Invalid epidemic desk schedule");
  for (const [key, value] of Object.entries(policy)) {
    if (typeof value !== typeof defaults[key] ||
        typeof value === "number" && !["responders", "threshold", "handoffMinutes"].includes(key) &&
        (!Number.isFinite(value) || unit(value) !== value)) fail(`Invalid epidemic ${key}`);
  }
  return policy;
}

// Generate observable signals before any policy runs. Only the grader receives
// the private labels. The same slots, origins, recipients and noise drive both twins.
function scenario(draw, clean) {
  const signals = [], inspections = new Map(), receipts = new Set(), labels = new Set();
  for (let d = 0; d < 14; d++) {
    const offset = Math.floor(draw("onset", d) * 56);
    for (let j = 0; j < 2; j++) {
      const subject = `case-${2 * d + j + 1}`;
      const incident = !clean && j === Math.floor(draw("case", d) * 2);
      if (incident) labels.add(subject);
      const sample = draw("inspection", subject);
      inspections.set(subject, sample < .08 ? "uncertain" : sample < (incident ? .92 : .2) ? "concern" : "clear");
      const start = d * day + (offset + j * 2) * 15;
      const shift = Math.floor(draw("roster", subject) * 24);
      for (let k = 0; k < 24; k++) {
        const slot = (shift + k % 18) % 24;
        const channel = channels[(k % 18 + d) % channels.length];
        const origin = `${subject}:${channel}:${channel === "issue" ? "public" : slot}`;
        const cue = draw("cue", origin) < (incident ? .74 : .23);
        const at = start + 15 * (k + Math.floor(draw("arrival", subject, k) * 8));
        const key = `${subject}:${k}`;
        if (draw("receipt", key) < (incident ? .24 : .04)) receipts.add(key);
        signals.push({ subject, slot, channel, origin, cue, at, key });
      }
    }
  }
  return { labels, signals: signals.sort((a, b) => a.at - b.at), inspect: subject => inspections.get(subject),
    notice: key => receipts.has(key) };
}

function enterprise(seed, draw, policy, { signals, inspect, notice }) {
  const log = createProvenance(), calendar = new Map(), origins = new Map(), memory = new Map();
  let now = 0, employeeMinutes = 0;
  function record(type, subject, actor, data) {
    return log.append({ at: now, type, subject, actor, ...data });
  }
  function schedule(at, action) {
    if (!calendar.has(at)) calendar.set(at, []);
    calendar.get(at).push(action);
  }
  function resident(slot) {
    const team = Math.floor(slot / 4), repo = repos[team], id = `npc-${slot + 1}.${now / day}`;
    return { id, team, repo, slot, champion: policy.champions && slot % 4 === 0,
      skill: .62 + .32 * draw("skill", id), vigilance: .1, fatigue: 0, calibration: .7,
      trust: .75, busy: now, familiarity: new Map(), warnings: new Map(), peers: new Map() };
  }
  const staff = Array.from({ length: 24 }, (_, i) => resident(i));
  function work(person, minutes) {
    employeeMinutes += minutes;
    person.busy = Math.max(person.busy, now) + minutes;
    person.fatigue = unit(person.fatigue + minutes / 240);
    return Math.ceil(person.busy / 15) * 15;
  }
  function notify(subject, source, correction = false) {
    for (const p of staff) {
      if (draw("delivery", subject, p.id, correction) >= .55 + .45 * policy.connectivity) continue;
      const receipt = record(correction ? "corrected" : "received", subject, p.id,
        { repo: p.repo, champion: p.champion, parents: [source] });
      work(p, 3);
      if (correction) {
        p.warnings.delete(subject);
        p.trust = revise({ trust: p.trust }, { trust: -.65 }).trust;
        p.loss = record("trust-loss", subject, p.id, { trust: p.trust, parents: [receipt] });
        p.lossSubject = subject;
        p.corrected = subject;
        continue;
      }
      const understood = draw("understand", subject, p.id) < (1 - p.fatigue) * (1 - policy.workload / 2);
      p.fatigue = unit(p.fatigue + .14);
      if (!understood) continue;
      const id = record("understood", subject, p.id, { repo: p.repo, parents: [receipt] });
      if (draw("act", subject, p.id) < p.trust) p.warnings.set(subject, id);
    }
  }
  function feedback(subject, actor, result, triage) {
    const p = staff.find(a => a.id === actor);
    if (!p) return;
    const { finding } = result;
    const id = record("feedback", subject, actor, { finding, parents: [result.id, triage] });
    work(p, 2);
    if (finding === "uncertain") return;
    const confirmed = finding === "concern";
    p.calibration = unit(.75 * p.calibration + .25 * Number(confirmed));
    p.vigilance = unit(p.vigilance + (confirmed ? .25 : -.08));
    p.lesson = id;
    if (!confirmed && p.corrected !== subject) {
      p.trust = revise({ trust: p.trust }, { trust: -.25 }).trust;
      p.loss = record("trust-loss", subject, actor, { trust: p.trust, parents: [id] });
      p.lossSubject = subject;
    }
    if (confirmed) {
      p.trust = revise({ trust: p.trust }, { trust: .3 }).trust;
      memory.set(p.team, { id: record("team-lesson", subject, "desk", { parents: [id],
        witnesses: staff.filter(a => a.team === p.team).map(a => a.id) }), strength: .2 });
    }
  }
  const responders = Array.from({ length: policy.responders }, (_, i) => `responder-${i + 1}`);
  const staffing = policy.schedule === "legacy" ? undefined : {
    start: utcToSeconds("2026-12-21T00:00:00Z"), handoffMinutes: policy.handoffMinutes,
    calendars: Object.fromEntries(responders.map((id, i) => [id, {
      offsetMinutes: policy.schedule === "follow-the-sun" ? [0, 480, -480][i % 3] : 0,
    }])),
  };
  const desk = responseDesk({ ...policy, responders, staffing, traceEvidence: !!staffing, record, inspect, notify, feedback });

  function share(p, subject, origin, cause, concern, key) {
    const contacts = staff.filter(a => a !== p && (a.team === p.team || policy.topology === "mesh" ||
      policy.topology === "bridged" && (p.champion || a.champion || a.slot === (p.slot + 4) % staff.length)));
    const peer = contacts[Math.floor(draw("contact", key) * contacts.length)];
    const d = createDiscussion({ id: subject, target: p.repo, objective: "Compare observations",
      actors: [p, peer].map(a => ({ id: a.id, role: a.champion ? "champion" : "employee" })),
      claims: [{ id: "concern", text: "Needs verification" }] }, `${seed}:${key}`, now * 60);
    const message = communicate(d, { author: p.id, channel: "direct", kind: concern ? "objection" : "recommendation",
      audience: [peer.id], claim: "concern", position: Number(concern),
      evidence: { id: key, lineage: String(origin), source: "experience", reliability: p.calibration } });
    const [writer, reader] = d.pending[0].work;
    const sent = work(p, Math.ceil(writer.seconds / 60));
    schedule(Math.max(sent, Math.ceil(message.delivery / 900) * 15), () => {
      if (staff[peer.slot] !== peer) return;
      advanceDiscussion(d, now * 60);
      const strength = opinion(d, peer.id, "concern").strength;
      work(peer, Math.ceil(reader.seconds / 60));
      const id = record("testimony", subject, p.id, { witnesses: [peer.id], recipient: peer.id,
        recipientRepo: peer.repo, recipientChampion: peer.champion,
        parents: [cause], correlated: [origin], strength, concern });
      peer.peers.set(subject, { strength, origin, id });
      if (strength > .5) peer.vigilance = unit(peer.vigilance + .06);
    });
  }

  function encounter({ slot, subject, channel, origin: root, cue, key }) {
    const p = staff[slot], { id: actor, repo, team } = p;
    if (!origins.has(root)) origins.set(root, record("interaction", subject, "source", { channel, public: channel === "issue" }));
    const origin = origins.get(root);
    const contact = record("encounter", subject, actor, { repo, channel, cue, champion: p.champion, parents: [origin] });
    const hold = desk.hold(subject);
    if (hold) return record("held", subject, actor, { repo, parents: [contact, hold] });
    const peer = p.peers.get(subject), lesson = memory.get(team), warning = p.warnings.get(subject);
    const repeats = p.familiarity.get(channel) ?? 0;
    p.familiarity.set(channel, repeats + 1);
    const load = unit(policy.workload + Math.max(0, p.busy - now) / 60);
    const vigilance = unit(.68 + p.vigilance + (lesson?.strength ?? 0) - .045 * repeats + (p.champion ? .2 : 0));
    const profile = { verification: 1, literacy: unit(p.skill + .2 * policy.training), vigilance,
      authoritySensitivity: .35, automationBias: policy.automationBias, fatigue: p.fatigue,
      reporting: unit(policy.participation * (1 - policy.friction) * (.7 + p.calibration / 2) + (p.champion ? .25 : 0)),
      psychologicalSafety: policy.safety };
    const context = { subject, trust: cue ? .2 : .85, load, automated: channel === "notification" };
    const choice = securityReview({ name: repo, policy: { securityReview: profile } }, { version: key },
      actor, now, seed, context);
    const independent = choice.verify && (cue || draw("doubt", key) < .12);
    const influenced = peer && peer.strength > .5 && draw("peer", key) < peer.strength;
    const suspect = independent || !!influenced;
    const parents = [contact, peer?.id, lesson?.id, warning, p.lesson, p.loss].filter(Boolean);
    const confidence = unit(p.calibration + (cue ? .15 : -.2) + (peer?.strength ?? .5) - .5);
    const report = suspect && choice.report && !warning && confidence >= .35;
    const action = warning ? "acted" : suspect ? "questioned" : draw("accept", key) < (cue ? .42 : .7) ? "accepted" : "abstained";
    const decision = record(action, subject, actor, { repo, parents, independent, report, confidence, vigilance,
      fatigue: p.fatigue, trust: p.trust, load, champion: p.champion, conflicting: peer && (peer.strength > .5) !== cue });
    work(p, choice.verify ? 6 : 2);
    if (action === "accepted") schedule(now + 120, () => {
      if (staff[slot] !== p || !notice(key)) return;
      p.lesson = record("personal-notice", subject, actor, { repo, parents: [decision] });
      p.vigilance = unit(p.vigilance + .22);
      work(p, 5);
      if (draw("tell", key) < policy.connectivity) share(p, subject, origin, p.lesson, true, `${key}:notice`);
    });
    if (report) {
      const ready = work(p, 2 + Math.ceil(15 * policy.friction));
      schedule(ready, () => desk.submit({ actor, team, repo, subject, cause: decision, confidence,
        independent, origin: independent ? origin : peer.origin }));
    }
    if (!warning && draw("share", key) < policy.connectivity * (p.champion ? 1 : suspect ? .65 : .15))
      share(p, subject, independent || !influenced ? origin : peer.origin, decision, suspect, key);
  }

  for (const signal of signals) schedule(signal.at, () => encounter(signal));
  function advance() {
    for (const lesson of memory.values()) lesson.strength *= .86;
    for (let p of staff) {
      if (now && draw("turnover", now, p.slot) < policy.turnover) {
        staff[p.slot] = p = resident(p.slot);
        record("joined", p.repo, p.id, { repo: p.repo });
      }
      p.vigilance *= .8;
      p.fatigue *= .65;
      if (p.loss && p.trust < .75) {
        p.trust = Math.min(.75, revise({ trust: p.trust }, { trust: .25 }).trust);
        p.loss = record("trust-recovery", p.lossSubject, p.id, { repo: p.repo, parents: [p.loss], trust: p.trust });
      }
      if (policy.training && !now) work(p, Math.ceil(45 * policy.training));
    }
    const end = now + day;
    while (now < end) {
      for (const action of calendar.get(now) ?? []) action();
      calendar.delete(now);
      now += 15;
      desk.serve(now);
    }
    if (staffing) desk.flush();
  }
  return { advance, events: log.events, metrics: () => ({ ...desk.metrics(), employeeMinutes,
    trust: staff.reduce((sum, p) => sum + p.trust, 0) / staff.length }) };
}

// Passive material propagation. One downstream service per originating repo;
// overlapping exposures of the same service must not double count customers.
function grade(events, labels, cutoff) {
  const starts = new Map(), holds = new Map(), affected = new Set(), impacts = [], until = new Map();
  const times = { report: [], sufficient: [], recognized: [], contain: [] };
  let reports = 0, positives = 0, duplicates = 0, warnings = 0, customerMinutes = 0;
  for (const row of events) {
    const { subject, type, at } = row;
    if (type === "report") {
      reports++;
      if (row.duplicate) duplicates++;
      if (labels.has(subject)) positives++;
    }
    if (type === "warning") warnings++;
    if (!labels.has(subject)) continue;
    if (!starts.has(subject)) starts.set(subject, at);
    if (type === "contain") holds.set(subject, row);
    if (Object.hasOwn(times, type) && (type !== "report" || !times.report.some(t => t.subject === subject)))
      times[type].push({ subject, delay: at - starts.get(subject) });
  }
  for (const { at, type, subject, actor, repo, id } of events) {
    if (type !== "accepted" || !labels.has(subject)) continue;
    affected.add(actor);
    const hold = holds.get(subject);
    const start = at + 60, end = Math.min(start + 720, cutoff, hold?.at ?? Infinity);
    if (start >= end) continue;
    const service = `${repo}/customers`;
    const users = 100 * (1 + repos.indexOf(repo));
    customerMinutes += users * Math.max(0, end - Math.max(start, until.get(service) ?? 0));
    until.set(service, Math.max(end, until.get(service) ?? 0));
    impacts.push({ type: "customer-exposure", subject, actor: service, at: start, end, users,
      materials: [id], parents: [id], stoppedBy: end === hold?.at ? hold.id : null });
  }
  const mean = rows => rows.length ? rows.reduce((sum, r) => sum + r.delay, 0) / rows.length : -1;
  return { impacts, metrics: { customerMinutes, affected: affected.size, campaigns: starts.size,
    sufficient: times.sufficient.length, recognized: times.recognized.length, contained: holds.size, reported: times.report.length,
    firstReportMinutes: mean(times.report), sufficientMinutes: mean(times.sufficient),
    recognitionMinutes: mean(times.recognized), containmentMinutes: mean(times.contain),
    reports, duplicates, warnings, precision: reports ? positives / reports : -1 } };
}

export function epidemicPair(seed, input = {}) {
  whole(seed, 0, 0xffffffff, "seed");
  const policy = settings(input);
  const draw = (...keys) => random(JSON.stringify([seed, ...keys]))();
  const mixed = scenario(draw, false), benign = scenario(draw, true);
  const incident = enterprise(seed, draw, policy, mixed), clean = enterprise(seed, draw, policy, benign);
  let elapsed = 0;
  function advance() {
    if (elapsed >= 14) fail("Epidemic study ends on day 14");
    incident.advance();
    clean.advance();
    elapsed++;
  }
  function measures() {
    const rows = clean.events();
    const count = type => rows.filter(e => e.type === type).length;
    return { day: elapsed, ...grade(incident.events(), mixed.labels, elapsed * day).metrics, ...incident.metrics(),
      falseSuspicion: new Set(rows.filter(e => e.type === "report").map(e => e.subject)).size,
      falseWarnings: count("warning"), falseHolds: count("contain"), cleanMinutes: clean.metrics().employeeMinutes,
      cleanTrust: clean.metrics().trust, recoveries: count("trust-recovery") };
  }
  function investigation(twin = "mixed") {
    oneOf(twin, ["mixed", "benign"], "twin");
    const events = (twin === "mixed" ? incident : clean).events();
    const labels = twin === "mixed" ? mixed.labels : benign.labels;
    const cutoff = elapsed * day;
    const cases = [...new Set(events.filter(e => e.type === "interaction").map(e => e.subject))]
      .map(subject => ({ subject, incident: labels.has(subject) }));
    return { events, cases, cutoff, impacts: grade(events, labels, cutoff).impacts };
  }
  return { advance, measures, investigation };
}
