import { independentEvidence } from "../../engine/modules/ecosystem/response.js";
import { securityReview } from "../../engine/modules/ecosystem/policy.js";
import { collectProvenance } from "../../engine/modules/provenance.js";
import { assess } from "../../engine/modules/investigation.js";
import { eventUniform } from "../../forecast/sampling.js";

const week = 168;
const rotation = { monitor: true, desk: true, authority: true, operator: true };
export const policies = {
  local: {}, cutoff: { cutoff: true }, emergency: { cutoff: true, emergency: true },
  monitor: { monitor: true }, desk: { monitor: true, desk: true },
  authorized: { monitor: true, desk: true, authority: true },
  bounded: { monitor: true, autonomous: true }, call: rotation,
  rested: { ...rotation, rested: true }, fixed: { fixed: true },
};
export const factors = ["monitor", "desk", "authority", "operator", "emergency", "stagger", "handoff", "autonomous"];
export const stages = ["monitoring", "triage", "investigation", "authorization", "containment", "repair", "deployment", "verification"];
export const constraints = ["calendar", "contention", "evidence", "authority", "policy", "coordination"];
const profile = { verification: .95, literacy: .9, vigilance: .95, authoritySensitivity: .45,
  automationBias: .2, reporting: .95, psychologicalSafety: .9 };
const role = { triage: "desk", investigation: "desk", containment: "desk", verification: "desk",
  authorization: "engineer", crosscheck: "engineer", repair: "engineer", review: "engineer", deployment: "operator" };

// Address individual draws, including repeated arrivals, before choosing a policy.
export function demand(seed, inputs = {}) {
  const env = { size: 2, concentration: .5, volume: 22, severity: .35, staff: 2,
    cluster: 0, holiday: 0, zone: 0, ...inputs };
  const rows = [], draw = (...key) => eventUniform(seed, "incident", ...key);
  for (let w = 0; w < 26; w++) {
    const shared = w * week + (w === 3 ? 166 : Math.floor(draw(w, "shared") * week));
    const burst = env.cluster && draw(w, "burst") < .45;
    for (let i = 0; i < (burst ? 5 : 2); i++) {
      const id = `case-${w}-${i}`, release = i === 0;
      const at = release ? w * week + Math.floor(draw(id, "arrival") * week) : shared;
      const service = Math.floor(draw(id, "service") * env.size);
      const services = !release && draw(id, "shared") < env.concentration ?
        Array.from({ length: env.size }, (_, i) => i) : [service];
      rows.push({ at, id, release, services, severe: draw(id, "severity") < env.severity,
        advisory: release && draw(id, "advisory") < .25 ? at + 16 : null });
    }
    for (let i = 0; i < env.volume; i++) {
      const id = `change-${w}-${i}`;
      rows.push({ at: w * week + Math.floor(draw(id) * (i % 2 ? 65 : week)), id, ordinary: true });
    }
  }
  return { seed, env, rows: rows.sort((a, b) => a.at - b.at) };
}

function reading(seed, id, at, policy, verification) {
  const events = Array.from({ length: verification ? 1 : 4 }, (_, i) => ({
    id: `${id}:${verification ? "probe" : i}`, at: (at + i + 1) * 60, source: i % 2 ? "audit" : "application",
    type: verification ? "healthy" : i < 2 ? "report" : i === 2 ? "manifest" : "scope",
  }));
  const records = collectProvenance(events, { investigator: {
    coverage: policy.coverage, ingestion: policy.ingestion * 60, retention: policy.retention * 60,
  } }, seed, "investigator");
  return records.map(({ row, ingestedAt, expires }) => ({
    type: row.type, source: row.source, available: ingestedAt / 60, expires: expires / 60,
  }));
}

function note(job, at, reasons, actor = undefined, decision = undefined) {
  if (!job.spans) return;
  const last = job.spans.at(-1);
  if (last?.stage === job.stage && last.actor === actor && !decision && !last.decision &&
      last.reasons.join() === reasons.join()) last.end++;
  else job.spans.push({ start: at, end: at + 1, stage: job.stage, actor, reasons, decision });
}

function assign(job, stage, hours = 1) {
  job.stage = stage;
  job.remaining = hours;
  job.owner = null;
  job.transfer = 0;
}

function begin(job, now, policy, seed) {
  job.onset = now;
  job.records = reading(seed, job.id, now, policy, false);
  job.seen = [];
  assign(job, "monitoring");
}

// Only receipts visible at this hour, not future records or the scope
// being graded, enter the desk's evidence and authority decisions.
function query(job, now, budget) {
  for (const r of job.records) {
    if (!budget) break;
    if (!r.read && r.available <= now && now < r.expires) {
      r.read = true;
      job.seen.push({ type: r.type, source: r.source });
      budget--;
    }
  }
}

function reports(job, now) {
  const witnesses = new Map();
  for (const r of job.seen) if (r.type === "report") witnesses.set(r.source, new Map([[r.source, r.source]]));
  // The support channel is independent of the telemetry collector.
  for (const age of [12, 24]) if (now >= job.onset + age)
    witnesses.set(`support-${age}`, new Map([[age, age]]));
  return independentEvidence(witnesses);
}

function review(seed, job, person, now, load, learned) {
  const context = { subject: job.id, trust: person.trust, pressure: Number(job.paged) || 0,
    fatigue: Math.min(.95, person.fatigue / 12), load: Math.min(.9, load / 10) };
  const security = { ...profile, psychologicalSafety: Math.min(1, profile.psychologicalSafety + learned) };
  return securityReview({ name: "response", policy: { securityReview: security } },
    { version: job.id }, person.id, now, seed, context);
}

function worker(id, team, index) {
  return { id, team, index, trust: .5, fatigue: 0, debt: 0, busy: false, scheduled: false, resting: false };
}

export function simulate(tape, options, { closed = false, trace = "", remove = new Set() } = {}) {
  const { rows, seed, env } = tape;
  const policy = { coverage: 1, ingestion: 0, retention: 168, budget: 4, ...options };
  if (remove.has("evidence")) Object.assign(policy, { coverage: 1, ingestion: 0, retention: 168, budget: 4 });
  const personnel = {};
  for (const team of ["desk", "engineer", "operator"]) {
    const count = (team === "desk" ? env.staff : 2) + Number(policy.hire === team);
    personnel[team] = Array.from({ length: count }, (_, i) => worker(`${team}-${i}`, team, i));
  }
  const people = Object.values(personnel).flat();
  const queue = [], cases = [], completed = new Map(), cuts = [];
  const exposed = new Set(), detected = new Set(), severe = new Set();
  let now = 0, cursor = 0, learned = 0, done = false;
  const totals = { exposure: 0, observed: 0, severe: 0, fatigue: 0, delivered: 0, cost: 0,
    saturated: 0, prevented: 0, standby: 0, labor: 0, rest: 0, overtime: 0, authorityWait: 0,
    deskHours: 0, authorizedHours: 0, handoffs: 0, checks: 0, attributed: 0, scoped: 0 };
  function calendar() {
    // Monday = 0. The epoch is Friday at 16:00 UTC.
    const utc = (now + 112) % week, local = (utc + env.zone + week) % week;
    const holiday = env.holiday && Math.floor(now / week) % 6 === 5 && local < 24;
    const extra = local === 113 && policy.extra;
    const monitor = policy.monitor || extra === "monitoring" || !holiday && local < 120 && local % 24 >= 9 && local % 24 < 17;
    let desk = 0, authority = 0;
    for (const p of people) {
      const shift = (local + week - (p.team === "desk" && p.index && policy.stagger ? 6 : 0)) % week;
      p.scheduled = !holiday && shift < 120 && shift % 24 >= 9 && shift % 24 < 17;
      p.resting = p.scheduled && p.debt > 0;
      p.busy = false;
      const rotating = Math.floor(now / week) % personnel[p.team].length === p.index;
      p.standby = !p.scheduled && rotating && (p.team === "engineer" ? policy.authority : policy[p.team]);
      p.extra = rotating && role[extra] === p.team ? extra : null;
      if (p.resting) { p.debt--; totals.rest++; }
      if (p.scheduled) totals.labor++;
      if (p.standby || p.extra) totals.standby++;
      if ((p.scheduled && !p.resting) || p.standby) {
        if (p.team === "desk") desk++;
        if (p.team === "engineer") authority++;
      }
    }
    totals.deskHours += desk;
    totals.authorizedHours += authority;
    return { monitor, desk, frozen: policy.cutoff && utc >= 111 && !remove.has("policy") };
  }
  function observe(job, monitor) {
    const watching = monitor || remove.has("calendar") || remove.has("evidence");
    if (watching) query(job, now, policy.budget - job.seen.length);
    const witnesses = reports(job, now);
    if (!witnesses.length) {
      note(job, now, watching ? ["evidence"] : ["calendar", "evidence"]);
      return;
    }
    job.detected ??= now;
    if (witnesses.length < 2) {
      note(job, now, ["evidence"]);
      return;
    }
    job.confidence = assess(witnesses.map((origin, i) =>
      ({ id: i + 1, subject: "reported", signal: "concern", origin })))[0].confidence;
    assign(job, "triage");
  }
  function contain(job, end) {
    job.contained = end;
    assign(job, "repair", (job.severe ? 5 : 2) + (job.scoped ? 0 : 2));
  }
  function finish(job, person, load, end) {
    switch (job.stage) {
      case "review":
        assign(job, "deployment");
        break;
      case "deployment":
        if (job.ordinary) {
          completed.set(job.id, end);
          totals.delivered++;
          job.done = true;
        } else if (job.prevented) {
          totals.prevented++;
          job.done = true;
        } else if (job.onset == null) begin(job, end, policy, seed);
        else {
          job.deployed = end;
          job.records = reading(seed, job.id, end, policy, true);
          assign(job, "verification");
        }
        break;
      case "triage": {
        const escalate = policy.fixed || review(seed, job, person, end, load, learned).report;
        job.acknowledged ??= end;
        job.escalate = escalate;
        assign(job, "investigation", escalate ? 2 : 4);
        break;
      }
      case "investigation": {
        query(job, end, policy.budget - job.seen.length);
        job.attributed = job.seen.some(r => r.type === "manifest");
        job.scoped = job.attributed && job.seen.some(r => r.type === "scope") && !job.lost;
        totals.attributed += Number(job.attributed);
        totals.scoped += Number(job.scoped);
        const delegate = policy.autonomous && job.scoped && job.confidence >= .8;
        if (delegate) {
          job.delegated = true;
          contain(job, end);
        } else {
          job.paged = policy.fixed || job.escalate && eventUniform(seed, "npc", job.id, "page") <
            Math.min(1, job.confidence + learned - person.fatigue / 24 - (job.attributed ? 0 : .25));
          assign(job, "authorization", job.attributed ? 1 : 2);
        }
        break;
      }
      case "authorization": {
        job.approver = person.id;
        const check = !policy.fixed && review(seed, job, person, end, load, learned).verify;
        person.trust = Math.max(.1, Math.min(.85, person.trust + (job.scoped ? .02 : -.08)));
        job.emergency = policy.emergency && (policy.fixed || job.attributed && !job.lost || check);
        if (check) totals.checks++;
        assign(job, check ? "crosscheck" : "containment");
        break;
      }
      case "crosscheck":
        assign(job, "containment");
        break;
      case "containment":
        contain(job, end);
        break;
      case "repair":
        assign(job, "deployment");
        break;
      case "verification":
        query(job, end, policy.budget);
        if (!job.seen.some(r => r.type === "healthy") && !job.manual) {
          job.manual = true;
          assign(job, "verification", 3);
        } else {
          job.recoveredAt = end;
          job.done = true;
          learned = Math.min(.2, learned + .01);
          person.trust = Math.min(.85, person.trust + .03);
        }
    }
  }
  function dispatch(job, clock, load) {
    const stage = job.stage, team = role[stage];
    const approval = stage === "authorization" || stage === "crosscheck";
    const blocked = stage === "deployment" && clock.frozen && !job.emergency;
    const candidates = personnel[team];
    let person, eligible = false;
    for (const p of candidates) {
      if (stage === "crosscheck" && job.approver === p.id) continue;
      const call = p.standby && job.onset != null && (team !== "engineer" || approval && job.paged);
      if (!((p.scheduled && !p.resting) || call || p.extra === stage ||
          remove.has("calendar") || approval && remove.has("authority"))) continue;
      eligible = true;
      if (p.busy && !remove.has("contention")) continue;
      if (!person || p.id === job.owner || !person.scheduled && p.scheduled && person.id !== job.owner) person = p;
    }
    if (blocked || !person) {
      if (approval) totals.authorityWait++;
      if (job.spans) {
        const reasons = [];
        if (blocked) reasons.push("policy");
        if (!person) reasons.push(eligible ? "contention" : "calendar");
        if (approval && !eligible) reasons.push("authority");
        note(job, now, reasons);
      }
      return;
    }
    person.busy = true;
    if (!person.scheduled) {
      totals.overtime++;
      if (!policy.rested) person.debt++;
    }
    if (job.owner && job.owner !== person.id && !remove.has("coordination")) {
      totals.handoffs++;
      job.transfer = policy.handoff ? 0 : 1;
      if (!policy.handoff && !policy.fixed) job.lost = true;
    }
    job.owner = person.id;
    if (job.transfer > 0) {
      job.transfer--;
      note(job, now, ["coordination"], person.id);
    } else if (person.fatigue >= 6 && now % 3 === 0) {
      note(job, now, ["contention"], person.id, "fatigue");
    } else {
      const last = --job.remaining === 0;
      note(job, now, ["execution"], person.id);
      if (last) {
        finish(job, person, load, now + 1);
        if (job.spans && ["triage", "investigation", "authorization", "verification"].includes(stage))
          job.spans.at(-1).decision = stage === "triage" ? (job.escalate ? "escalate" : "delayed escalation") :
            stage === "investigation" ? (job.delegated ? "bounded hold" : job.paged ? "page" : "wait for shift") :
              stage === "authorization" ? (job.stage === "crosscheck" ? "independent check" : "authorize") :
                job.done ? "verified" : "manual probe";
      }
    }
  }
  function step() {
    while (cursor < rows.length && rows[cursor].at === now && (!closed || now < 12 * week)) {
      const job = { ...rows[cursor++] };
      if (job.id === trace) job.spans = [];
      if (job.ordinary || job.release) assign(job, "review");
      else begin(job, now, policy, seed);
      if (!job.ordinary) cases.push(job);
      queue.push(job);
    }
    const clock = calendar();
    exposed.clear(); detected.clear(); severe.clear();
    let load = 0;
    for (const job of queue) {
      if (job.release && job.onset == null && job.advisory === now && (clock.monitor || remove.has("calendar"))) {
        job.prevented = true;
        assign(job, "repair", 3);
      }
      if (job.stage === "monitoring") observe(job, clock.monitor);
      if (role[job.stage] === "desk") load++;
      if (job.onset == null || job.contained != null) continue;
      for (const service of job.services) {
        exposed.add(service);
        if (job.detected != null && (job.scoped || service === job.services[0])) detected.add(service);
        if (job.severe) severe.add(service);
      }
    }
    if (now >= 2 * week) {
      totals.exposure += exposed.size * 15000;
      totals.observed += detected.size * 15000;
      totals.severe += severe.size * 15000;
      if (clock.desk && load >= Math.max(2, clock.desk)) totals.saturated++;
    }
    for (const job of queue) if (!job.ordinary && job.stage !== "monitoring") dispatch(job, clock, load);
    for (const job of queue) if (job.ordinary) dispatch(job, clock, load);
    for (let i = queue.length - 1; i >= 0; i--) if (queue[i].done) queue.splice(i, 1);
    for (const p of people) {
      if (!policy.rested) p.fatigue = Math.max(0, Math.min(12, p.fatigue +
        (p.busy ? (p.scheduled ? .25 : 3) : p.resting ? -1 : -.15)));
      totals.fatigue += p.fatigue;
    }
    totals.cost = totals.labor + totals.standby * .25 + totals.overtime * 2 +
      (now + 1) * ((policy.monitor ? .2 : .05) + policy.coverage * policy.retention / 1680 +
        policy.budget * .02 + (policy.autonomous ? .25 : 0) + (policy.handoff ? .1 : 0));
    now++;
  }
  function snapshot() {
    const active = queue.filter(j => j.onset != null);
    return { ...totals, week: now / week, unresolved: active.length,
      outstanding: new Set(active.filter(j => j.contained == null).flatMap(j => j.services)).size * 250,
      dormant: queue.filter(j => j.release && j.onset == null).length,
      unreleased: queue.filter(j => j.ordinary || j.release && j.onset == null).length,
      deferred: active.filter(j => j.contained != null && j.deployed == null).length,
      debt: people.reduce((sum, p) => sum + p.debt, 0), backlog: queue.length };
  }
  function advance() {
    if (done) return cuts.at(-1);
    for (let h = 0; h < week; h++) step();
    const cut = snapshot();
    cuts.push(cut);
    done = closed ? cut.week >= 14 && !queue.length || cut.week === 52 : cut.week === 26;
    return cut;
  }
  function finishRun() {
    while (!done) advance();
    return { cuts, cases, completed, at: now, target: cases.find(j => j.id === trace)?.recoveredAt };
  }
  return { advance, finish: finishRun };
}

export function fridayTrial(seed, policy) {
  const tape = demand(seed), stream = simulate(tape, policy), cohort = simulate(tape, policy, { closed: true });
  let state = { week: 0, exposure: 0, observed: 0, outstanding: 0, unresolved: 0, unreleased: 0, deferred: 0,
    debt: 0, fatigue: 0, delivered: 0, cost: 0, severe: 0, fixedExposure: 0, cohortExposure: 0, cohortPending: 0,
    cohortWeek: 0, dormant: 0, saturated: 0 };
  return { read: () => state, step() {
    const s = stream.advance(), c = s.week === 26 ? cohort.finish().cuts.at(-1) : cohort.advance();
    for (const key of Object.keys(state)) if (key in s) state[key] = s[key];
    if (s.week <= 12) state.fixedExposure = s.exposure;
    state.cohortExposure = c.exposure;
    state.cohortPending = c.unresolved + c.dormant;
    state.cohortWeek = c.week;
  } };
}
