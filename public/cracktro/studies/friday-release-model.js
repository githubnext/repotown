import { FRIDAY_START } from "../../engine/modules/ecosystem/response.js";

// Synthetic research model; private labels are used only by inspection and grading.
const HOUR = 60, DAY = 24 * HOUR, WEEK = 7 * DAY;
const WARM = 2 * WEEK, MEASURE = 12 * WEEK, END = 14 * WEEK;
export { FRIDAY_START };
const shifts = (days, start, end) => days.map(day => ({ day, start, end }));
const allDays = [0, 1, 2, 3, 4, 5, 6];
const schedules = {
  cutoff: { shifts: [...shifts([0, 1, 2, 3], 0, 1440), ...shifts([4], 0, 900)] },
  staffed: { shifts: shifts([0, 1, 2, 3, 4], 540, 1020) },
  risk: { shifts: shifts([0, 1, 2, 3, 4], 540, 1020) },
};

export const fridayPolicies = {
  continuous: { release: "continuous", staffing: "local" },
  cutoff: { release: "cutoff", staffing: "local" },
  staffed: { release: "staffed", staffing: "local" },
  risk: { release: "risk", staffing: "local" },
  emergency: { release: "cutoff", staffing: "local", emergency: true },
  oncall: { release: "continuous", staffing: "oncall" },
  sun: { release: "continuous", staffing: "sun" },
  overlap: { release: "continuous", staffing: "overlap" },
  holiday: { release: "continuous", staffing: "local", holiday: true },
  monitoring: { release: "continuous", staffing: "local", monitoring: true },
  autonomous: { release: "continuous", staffing: "local", automation: true },
  protected: { release: "continuous", staffing: "local", protected: true },
  // A replay-only sensitivity, not a thirteenth registered arm.
  discretionary: { release: "continuous", staffing: "local", discretionary: true },
};

function configuration(seed, policy, { scenario, weekendPortfolio, random }) {
  const input = scenario(seed, "continuous", { weekendPortfolio, random });
  if (input.startDate !== FRIDAY_START) throw new Error("Friday Release requires the expected portfolio clock");
  input.organizations[0].credits = 12 * 35;
  for (const actor of input.actors) {
    if (["sam", "bea"].includes(actor.id)) actor.compensatoryHours = 1;
    if (actor.id === "lee") actor.workCalendar = { offsetMinutes: -300 };
    const offset = policy.staffing === "sun" ? 480 : policy.staffing === "overlap" ? 240 : 0;
    if (offset && actor.id === "sam") actor.workCalendar = { offsetMinutes: -offset };
    if (offset && actor.id === "bea") actor.workCalendar = { offsetMinutes: offset };
    if (policy.holiday && ["sam", "bea"].includes(actor.id))
      actor.workCalendar = { ...actor.workCalendar, holidays: ["2027-01-25"] };
    if (policy.protected && actor.id === "bea") {
      actor.strategy = "dedicated";
      actor.allocation = { security: 1 };
    }
  }
  for (const repo of input.repositories) {
    repo.deploymentOperators = ["sam", "bea", "lee"];
    if (schedules[policy.release]) repo.releaseCalendar = schedules[policy.release];
    if (policy.release === "risk") repo.releaseRiskThreshold = .35;
    if (policy.emergency) repo.emergencyRelease = true;
  }
  input.repositories.push({ id: "security", org: "harbor", approvals: 0, grants: { bea: "write", sam: "write" } });
  for (const item of input.work) if (item.actions) {
    item.deploy = 1;
    item.releaseRisk = random(JSON.stringify([seed, "risk", item.id]))();
  }
  // Monday Morning supplies the weekend surge. Keep weekday demand running too.
  for (let week = 0; week < 12; week++) for (const hour of [81, 105, 129, 153]) {
    const id = `weekday-${week}-${hour}`;
    input.work.push({ id, at: week * 168 + hour, actor: "dependencies-bot", repo: "platform",
      reviewers: ["sam", "bea"], effort: 2, ci: 1, deploy: 1, credits: 1,
      releaseRisk: random(JSON.stringify([seed, "risk", id]))() });
  }
  const cases = [];
  const draw = (...key) => random(JSON.stringify([seed, ...key]))();
  for (let week = 0; week < 12; week++) for (let i = 0; i < 2; i++) {
    const id = `case-${week}-${i}`;
    const stratum = (week * 2 + i + seed % 28) % 28;
    // One matched sentinel is discovered at 16:30 UTC on a measured Friday.
    const sentinel = week === 3 && i === 1;
    const hour = week * 168 + (sentinel ? 166 : stratum * 6 + Math.floor(draw(id, "phase") * 6));
    const repo = i === 1 ? "platform" : draw(id, "repo") < .5 ? "application" : "platform";
    const services = i === 1 ? ["application", "platform"] : [repo];
    const severity = draw(id, "severity") < .35 ? 2 : 1;
    const source = i === 0 ? `release-${week}` : null;
    const naturalDelay = sentinel ? 150 : (1 + Math.floor(draw(id, "detect") * 32)) * 15;
    const corroboration = (1 + Math.floor(draw(id, "corroborate") * 8)) * 15;
    cases.push({ id, repo, services, severity, source, at: hour * HOUR, naturalDelay, corroboration,
      findings: Array.from({ length: 14 }, (_, round) => draw(id, "finding", round)) });
    if (source) input.work.push({ id: source, at: hour, repo, actor: "maintenance", reviewers: ["sam", "bea"],
      effort: 2, ci: 1, deploy: 1, credits: 1, releaseRisk: severity === 2 ? .8 : .2 });
  }
  return { input, cases };
}

function enterprise(seed, policy, clean, tools, isolated = null, end = END) {
  const { createPortfolio, portfolioObserver, createProvenance, authorityAt, temporalBetween, responseDesk, utcToSeconds } = tools;
  const { input, cases: arrivals } = configuration(seed, policy, tools);
  const tape = isolated ? arrivals.filter(c => c.id === isolated.subject) : arrivals;
  if (isolated) {
    input.work = [];
    input.objectives = [];
    // Condition on actual production onset. Only the response is rescheduled.
    tape[0].source = null;
    tape[0].at = isolated.onset;
  }
  const log = createProvenance(), causes = new Map(), pending = [], mature = [], timed = new Map();
  const cases = new Map(tape.map(row => [row.id, {
    ...row, started: false, recovered: false, onset: null, detectedAt: null, acknowledged: null, contained: null, recoveredAt: null,
    lastFinding: null, inspections: 0, activeRound: 0,
  }]));
  const sources = new Map(tape.filter(row => row.source).map(row => [row.source, row.id]));
  const stages = new Map(), service = new Map();
  const users = { application: 500, platform: 250 };
  let now = 0, desk, world, captured = null, measuredEnd = null;
  let mondaySum = 0, mondayCount = 0, mondayFirst = 0, mondayLast = 0;
  let customerMinutes = 0, unattended = 0, followExposure = 0, deployments = 0, releaseDays = new Set();
  let operatorHours = 0, operatorWaitHours = 0, defensiveHours = 0, ordinaryDeployments = 0;
  let slotExposure = 0, slotDeployments = 0;
  const observations = { detected: 0, detectionMinutes: 0, acknowledged: 0, acknowledgementMinutes: 0,
    contained: 0, containmentMinutes: 0, recovered: 0, recoveryMinutes: 0, falseHolds: 0,
    authorizationMinutes: 0, reopened: 0 };
  const at = (time, action) => {
    if (!timed.has(time)) timed.set(time, []);
    timed.get(time).push(action);
  };
  const measured = c => c.onset >= WARM && c.onset < MEASURE;
  const record = (type, subject, actor, data = {}) => {
    const id = log.append({ at: now, type, subject, actor, ...data });
    const c = cases.get(subject);
    if (!c) return id;
    if (type === "triage" && c.acknowledged == null) {
      c.acknowledged = now;
      if (measured(c)) { observations.acknowledged++; observations.acknowledgementMinutes += now - c.onset; }
    }
    if (type === "containment-request") pending.push({ kind: "authorize", subject, cause: id });
    if (type === "authorization-wait" && measured(c))
      observations.authorizationMinutes += data.temporal.end - data.temporal.start;
    if (type === "inspection") c.lastFinding = data.finding;
    if (type === "reopen") {
      c.lastFinding = null;
      if (measured(c)) observations.reopened++;
    }
    if (type === "contain") {
      c.contained = now;
      if (measured(c)) {
        observations.contained++;
        observations.containmentMinutes += now - c.onset;
        if (clean) observations.falseHolds++;
      }
      pending.push({ kind: "repair", subject, cause: id });
    }
    return id;
  };
  const observer = portfolioObserver({ log, scale: 60, causes: work => causes.get(work) ?? [] });
  const watching = {
    access: observer.access,
    event(event, index) {
      observer.event(event, index);
      if (policy.discretionary && ["work", "approve", "reconstruct", "deployment-operator"].includes(event.type)) {
        const previous = service.get(event.actor);
        service.set(event.actor, { slot: event.time, streak: previous?.slot === event.time - 1 ? previous.streak + 1 : 1 });
      }
      if (event.time * HOUR >= WARM && event.time * HOUR < MEASURE) {
        if (event.type === "deployment-operator") operatorHours++;
        if (event.type === "operator-wait") operatorWaitHours++;
        if (stages.has(event.work) && ["work", "approve", "reconstruct", "deployment-operator"].includes(event.type))
          defensiveHours++;
        if (event.type === "deploy" && !stages.has(event.work)) ordinaryDeployments++;
      }
      if (event.type === "deploy" && sources.has(event.work)) {
        mature.push({ kind: "source", subject: sources.get(event.work), cause: log.events().at(-1).id,
          when: (event.time + 1) * HOUR });
      }
      if (event.type === "deploy") {
        slotDeployments++;
        if (stages.has(event.work)) stages.get(event.work).operator = event.actor;
      }
      if (event.type === "deploy" && event.time * HOUR >= WARM && event.time * HOUR < MEASURE) {
        deployments++;
        releaseDays.add(Math.floor((event.time + 16) / 24));
      }
      if (event.type === "complete" && stages.has(event.work)) {
        mature.push({ ...stages.get(event.work), cause: log.events().at(-1).id, when: (event.time + 1) * HOUR });
      }
    },
  };
  world = createPortfolio(input, null, watching);
  const operatorClock = tools.portfolioCalendars(input);
  const responders = ["desk-1", "desk-2", "desk-3"];
  const offset = policy.staffing === "sun" ? 480 : policy.staffing === "overlap" ? 240 : 0;
  /** @type {Record<string, { offsetMinutes?: number, holidays?: string[], shifts?: { day: number, start: number, end: number }[], absences?: { start: string, end: string }[] }>} */
  const calendars = Object.fromEntries(responders.map((id, i) => [id, {
    offsetMinutes: [0, offset, -offset][i], ...(policy.holiday && { holidays: ["2027-01-25"] }),
  }]));
  if (policy.staffing === "oncall") {
    const utc = minute => new Date(Date.parse(input.startDate) + minute * 60000).toISOString().replace(".000Z", "Z");
    for (let i = 0; i < 3; i++) {
      const id = `oncall-${i + 1}`;
      responders.push(id);
      calendars[id] = { shifts: shifts(allDays, 0, 1440),
        absences: Array.from({ length: 14 }, (_, week) => week).filter(week => week % 3 !== i)
          .map(week => ({ start: utc(week * WEEK), end: utc((week + 1) * WEEK) })) };
    }
  }
  const profiles = responders.map(id => tools.normalizeCalendar(calendars[id], id));
  const start = utcToSeconds(input.startDate);
  desk = responseDesk({ responders, continuous: false, distributed: false, automated: policy.automation,
    threshold: 2, warning: "none", traceEvidence: true,
    staffing: { start, calendars, handoffMinutes: 30 }, requireAuthorization: !policy.automation,
    autonomousContainment: policy.automation,
    canAuthorize(actor, subject, cause) {
      const event = log.events().find(e => e.id === cause);
      return ["sam", "bea"].includes(actor) && event?.type === "authorization-decision" && event.subject === subject &&
        authorityAt(log.events(), actor, "security", "write", now).allowed;
    },
    canReopen(actor, subject, cause) {
      const rows = log.events();
      const evidence = rows.find(e => e.id === cause);
      const previous = rows.findLast(e => e.type === "inspection" && e.subject === subject);
      return actor === "monitor" && evidence?.type === "observation" && evidence.subject === subject &&
        previous?.finding === "clear" && evidence.id > previous.id;
    },
    record, inspect(subject) {
      const c = cases.get(subject);
      const round = c.inspections++;
      const finding = c.findings[round] ?? tools.random(JSON.stringify([seed, subject, "finding", round]))();
      return finding < (clean ? .1 : .9) ? "concern" : "clear";
    },
    notify() {}, feedback() {} });

  function begin(subject, cause = undefined) {
    const c = cases.get(subject);
    if (c.started) return;
    c.started = true;
    c.onset = now;
    const source = record("signal", subject, "monitor", {
      repo: c.repo, services: c.services, severity: c.severity, ...(cause && { parents: [cause] }),
    });
    const delay = policy.monitoring ? Math.min(c.naturalDelay, 30) : c.naturalDelay;
    for (let round = 0; now + delay + round * WEEK <= end; round++) for (let i = 0; i < 2; i++) at(now + delay + round * WEEK + i * c.corroboration, () => {
      const actor = `witness-${i + 1}`;
      const origin = record("observation-origin", subject, actor, { repo: c.repo, parents: [source] });
      const cause = record("observation", subject, actor, { repo: c.repo, parents: [origin] });
      if (round && !i && c.lastFinding === "clear") {
        desk.reopen(subject, "monitor", cause);
        c.activeRound = round;
      }
      if (c.activeRound === round)
        desk.submit({ actor, subject, cause, origin, repo: c.repo, team: 0, independent: true, confidence: .7 });
      if (!round && !i) {
        c.detectedAt = now;
        if (measured(c)) { observations.detected++; observations.detectionMinutes += now - c.onset; }
      }
    });
  }
  for (const c of cases.values()) if (!c.source) at(c.at, () => begin(c.id));

  function enqueue(action) {
    const c = cases.get(action.subject), id = `${action.kind}:${c.id}`;
    const repair = action.kind === "repair";
    const actor = action.kind === "crosscheck" || policy.staffing === "oncall" && Math.floor(now / WEEK) % 2 ? "sam" : "bea";
    const patch = repair ?
      { repo: c.repo, actor: "sam", reviewers: ["bea"], effort: c.severity + 1, ci: 1, deploy: 1,
        incident: true, releaseRisk: 1 } :
      { repo: "security", actor, effort: 1, incident: true,
        ...(policy.staffing === "oncall" && { onCall: actor === "sam" ? "primary" : "secondary" }) };
    causes.set(id, [action.cause]);
    stages.set(id, { kind: action.kind, subject: c.id, actor: patch.actor });
    world.command({ by: "devon", org: "harbor", kind: "work", id, patch: { ...patch, at: world.time } });
  }
  function authorize(item) {
    let cause = item.cause;
    if (policy.discretionary && item.kind === "authorize") {
      const profile = { verification: .95, literacy: .9, vigilance: .95, authoritySensitivity: .45,
        automationBias: 0, reporting: 1, psychologicalSafety: 1 };
      const last = service.get(item.actor);
      const context = { subject: item.subject, trust: .5, pressure: 0,
        load: Math.min(1, (desk.metrics().pendingAuthorization - 1) / 8),
        fatigue: Math.min(1, last.streak / 8) };
      const { verify } = tools.securityReview({ name: "security", policy: { securityReview: profile } },
        { version: item.subject }, item.actor, now, seed, context);
      cause = record("security-decision", item.subject, item.actor, { parents: [cause],
        decision: { ...context, verify, verifier: verify ? "sam" : item.actor } });
      if (verify) {
        pending.push({ kind: "crosscheck", subject: item.subject, cause });
        return;
      }
    }
    const approval = record("authorization-decision", item.subject, item.actor, { parents: [cause] });
    desk.authorizeContainment(item.subject, item.actor, approval);
  }
  function boundary() {
    const ready = mature.filter(item => item.when <= now);
    for (const item of ready) {
      mature.splice(mature.indexOf(item), 1);
      const c = cases.get(item.subject);
      if (item.kind === "source") begin(item.subject, item.cause);
      else if (item.kind === "authorize" || item.kind === "crosscheck") authorize(item);
      else if (item.kind === "repair") {
        const cause = record("repair-deployed", item.subject, item.operator, { parents: [item.cause], repo: c.repo });
        pending.push({ kind: "verify", subject: item.subject, cause });
      }
      else if (item.kind === "verify") {
        c.recovered = true;
        c.recoveredAt = now;
        record("verified-recovery", item.subject, item.actor, { parents: [item.cause] });
        if (measured(c)) { observations.recovered++; observations.recoveryMinutes += now - c.onset; }
      }
    }
    for (const action of pending.splice(0)) enqueue(action);
  }
  function snapshot() {
    const labor = world.humanLabor(), open = world.activeWork();
    return { open: open.length, unreleased: open.filter(w => w.deploy > 0).length,
      deferredFixes: open.filter(w => w.id.startsWith("repair:")).length,
      spent: labor.spent, overtime: labor.afterHours, interruptions: labor.interruptions,
      recovery: labor.compensatoryTaken, due: labor.compensatoryDue, switches: labor.lost,
      fatigue: labor.fatigue, desk: desk.metrics().investigatorMinutes };
  }
  function staffed(from, end) {
    return profiles.some(profile => tools.availableSeconds(start + end * 60, profile) -
      tools.availableSeconds(start + from * 60, profile) === (end - from) * 60);
  }
  function integrate(from, end) {
    if (clean) return;
    const affected = new Set([...cases.values()].filter(c => c.started && c.contained == null && !c.recovered &&
      c.onset <= from).flatMap(c => c.services));
    const total = [...affected].reduce((n, repo) => n + users[repo] * (end - from), 0);
    slotExposure += total;
    if (from < WARM) return;
    if (from < MEASURE) {
      customerMinutes += total;
      if (!staffed(from, end)) unattended += total;
    } else followExposure += total;
  }
  function step() {
    if (now >= end) throw new Error(`Friday Release ends at week ${end / WEEK}`);
    slotExposure = 0;
    slotDeployments = 0;
    if (now === WARM) captured = snapshot();
    if (now === MEASURE) measuredEnd = snapshot();
    boundary();
    world.step();
    for (let i = 0; i < 4; i++) {
      const next = now + 15;
      integrate(now, next);
      now = next;
      desk.serve(now);
      for (const action of timed.get(now) ?? []) action();
      timed.delete(now);
    }
    if (now % WEEK === 65 * HOUR && now >= WARM && now < MEASURE) {
      const current = snapshot().open;
      if (!mondayCount) mondayFirst = current;
      mondayLast = current;
      mondaySum += current;
      mondayCount++;
    }
    if (now % DAY === 0) {
      desk.flush();
      observer.events(world.time);
    }
  }
  function read() {
    const follow = snapshot(), s = measuredEnd ?? follow;
    const b = captured ?? { open: 0, spent: 0, overtime: 0, interruptions: 0, recovery: 0, switches: 0, desk: 0 };
    const active = [...cases.values()].filter(c => c.started && !c.recovered);
    const cohort = [...cases.values()].filter(c => c.started && measured(c));
    return { ...observations, customerMinutes, unattended, followExposure, pending: s.open,
      unreleased: s.unreleased, deferredFixes: s.deferredFixes, backlogGrowth: s.open - b.open,
      monday: mondayCount ? mondaySum / mondayCount : 0, mondayDrift: mondayCount > 1 ? mondayLast - mondayFirst : 0,
      humanHours: s.spent - b.spent, overtime: s.overtime - b.overtime, interruptions: s.interruptions - b.interruptions,
      recovery: s.recovery - b.recovery, recoveryDebt: s.due, switches: s.switches - b.switches,
      fatigue: s.fatigue, deskMinutes: s.desk - b.desk, deployments,
      operatorHours, operatorWaitHours, defensiveHours, ordinaryDeployments,
      batchSize: releaseDays.size ? deployments / releaseDays.size : 0,
      activeIncidents: active.length, followPending: follow.open,
      triggered: cohort.length, uncontained: cohort.filter(c => c.contained == null).length,
      unrecovered: cohort.filter(c => !c.recovered).length,
      incidents: cohort.map(c => ({ id: c.id, kind: c.source ? "release" : "infrastructure",
        severity: c.severity, scheduled: c.at, onset: c.onset, detection: c.detectedAt ?? -1,
        acknowledgement: c.acknowledged ?? -1, containment: c.contained ?? -1, recovery: c.recoveredAt ?? -1 })) };
  }
  function explain(subject) {
    const c = cases.get(subject);
    if (!c?.started) throw new Error(`Unknown or unstarted Friday incident: ${subject}`);
    desk.flush();
    const rows = observer.events(world.time);
    const signal = rows.find(e => e.type === "signal" && e.subject === subject);
    const descendants = new Set([signal.id]), referenced = new Set();
    for (const event of rows) if (event.parents.some(id => descendants.has(id))) {
      descendants.add(event.id);
      for (const id of event.parents) if (descendants.has(id)) referenced.add(id);
    }
    const cutoff = { id: rows.at(-1).id + 1, at: now, type: "observation-cutoff",
      parents: [...descendants].filter(id => !referenced.has(id)) };
    const types = { detection: "observation", acknowledgement: "triage", inspection: "inspection",
      ...(!policy.automation && { authorization: "authorization-decision" }),
      containment: "contain", deployment: "repair-deployed", recovery: "verified-recovery" };
    const stages = Object.fromEntries(Object.entries(types).map(([stage, type]) => {
      const event = rows.find(e => e.type === type && e.subject === subject);
      return [stage, event ? { event: event.id, at: event.at,
        evidence: temporalBetween(rows, signal.id, event.id) } : null];
    }));
    return { subject, signal: signal.id, onset: signal.at, cutoff: now, stages,
      activity: temporalBetween([...rows, cutoff], signal.id, cutoff.id) };
  }
  function frame() {
    const slot = Math.max(0, world.time - 1), at = operatorClock.start + slot * 3600;
    const operators = input.repositories[0].deploymentOperators.map(id => ({
      id, weekday: tools.localWeekday(at, operatorClock.calendars.get(id)),
      minute: Math.floor(tools.localSecond(at, operatorClock.calendars.get(id)) / 60),
      scheduled: tools.slotAvailable(operatorClock, id, slot),
    }));
    const deskMinutes = profiles.reduce((sum, profile) => sum +
      (tools.availableSeconds(start + now * 60, profile) -
        tools.availableSeconds(start + Math.max(0, now - HOUR) * 60, profile)) / 60, 0);
    const open = world.activeWork();
    const metrics = desk.metrics();
    return { at: now, operators, deskMinutes, deskPending: metrics.pending,
      authorizationPending: metrics.pendingAuthorization ?? 0, open: open.length,
      unreleased: open.filter(w => w.deploy > 0).length,
      deferredFixes: open.filter(w => w.id.startsWith("repair:")).length,
      deployments: slotDeployments, customerMinutes: slotExposure };
  }
  for (const action of timed.get(0) ?? []) action();
  timed.delete(0);
  function earliest(subject) {
    const onset = cases.get(subject)?.onset;
    if (onset == null) throw new Error(`Unobserved Friday incident: ${subject}`);
    const replay = enterprise(seed, policy, clean, tools, { subject, onset });
    for (let minute = 0; minute < now; minute += HOUR) replay.step();
    return replay.explain(subject).stages;
  }
  function cohort() {
    const incidents = [...cases.values()].map(({ id, source, services, at, onset, contained, recoveredAt }) =>
      ({ id, kind: source ? "release" : "infrastructure", services, at, onset, contained, recoveredAt }));
    const affected = new Set([...cases.values()].filter(c => c.started && c.contained == null).flatMap(c => c.services));
    const { open, unreleased, deferredFixes, due } = snapshot();
    return { minute: now, exposure: customerMinutes + followExposure, open, unreleased, deferredFixes, due,
      outstandingCustomers: [...affected].reduce((sum, repo) => sum + users[repo], 0),
      dormant: incidents.filter(c => c.onset == null).length,
      unresolved: incidents.filter(c => c.onset != null && c.recoveredAt == null).length, incidents };
  }
  return { step, read, explain, frame, earliest, events: log.events, cohort };
}

// Continue the mixed enterprise only; the registered pair still stops at END.
export function fridayCohort(seed, policy, tools) {
  const run = enterprise(seed, policy, false, tools, null, 52 * WEEK);
  const cuts = [];
  for (let week = 1; week <= 52; week++) {
    for (let hour = 0; hour < 168; hour++) run.step();
    if (week < 12) continue;
    const cut = run.cohort();
    const done = !cut.dormant && !cut.unresolved;
    if (week === 12 || week === 14 || week > 14 && (done || week === 52)) cuts.push(cut);
    if (week >= 14 && done) break;
  }
  return cuts;
}

export function fridayPair(seed, policy, tools) {
  const incident = enterprise(seed, policy, false, tools), benign = enterprise(seed, policy, true, tools);
  return {
    step() { incident.step(); benign.step(); },
    read() {
      const mixed = incident.read(), clean = benign.read();
      return { ...mixed, falseHolds: clean.falseHolds, cleanHumanHours: clean.humanHours,
        cleanPending: clean.pending, cleanDeskMinutes: clean.deskMinutes,
        displacedDeployments: clean.ordinaryDeployments - mixed.ordinaryDeployments,
        defensiveMinutes: mixed.defensiveHours * 60 + mixed.deskMinutes };
    },
    frame(twin = "incident") { return (twin === "benign" ? benign : incident).frame(); },
    explain(subject, twin = "incident") { return (twin === "benign" ? benign : incident).explain(subject); },
    earliest: incident.earliest,
    events(twin = "incident") { return (twin === "benign" ? benign : incident).events(); },
  };
}

function bindingDelays(path, discovery) {
  const delays = [];
  function add(start, end, stage, reason) {
    if (end <= start) return;
    const previous = delays.at(-1);
    if (previous && previous.stage === stage && previous.reason === reason && previous.end === start)
      previous.end = end;
    else delays.push({ start, end, stage, reason });
  }
  for (let i = 1; i < path.length; i++) {
    const { start, end, stage, temporal, type, subject } = path[i];
    const before = path[i - 1];
    const task = before.subject?.split(":")[0];
    const phase = task === "authorize" || task === "crosscheck" ? "authorization" : task === "verify" ? "verification" :
      task === "repair" ? (stage === "deployment" || ["approve", "deployment-operator", "deploy"].includes(before.type) ?
        "deployment" : stage === "review" || type === "approve" ? "review" : "remediation") : stage;
    const until = temporal?.start ?? end;
    if (until > start) {
      if (type === "observation-origin") {
        add(start, Math.min(discovery, until), "detection", "missing-evidence");
        add(Math.max(start, discovery), until, "corroboration", "missing-evidence");
      }
      else if (type === "arrive" && before.type !== "complete" && subject !== before.subject)
        add(start, until, "escalation", "cross-team dispatch");
      else {
        const service = Math.min(start + HOUR, until);
        const reason = before.type === "reconstruct" ? "handoff" : before.type === "complete" ?
          (task === "repair" ? "deployment completion" : "completion boundary") :
          ["work", "approve", "ci", "deploy"].includes(before.type) ? before.type : "dispatch";
        add(start, service, task === "repair" && before.type === "complete" ? "deployment" : phase ?? "response", reason);
        add(service, until, phase ?? "response", type === "ci" ? "runner queue" : "unattributed");
      }
    }
    if (temporal) add(Math.max(start, temporal.start), end, phase, temporal.category);
  }
  return delays;
}

export function fridayInvestigation(run, subject, temporalCriticalPath) {
  const started = run.events().some(event => event.type === "signal" && event.subject === subject);
  if (!started) return { status: "not-observed", outcome: run.read() };
  const explanation = run.explain(subject);
  const subjects = new Set([subject, ...["authorize", "crosscheck", "repair", "verify"].map(stage => `${stage}:${subject}`)]);
  const rows = run.events();
  const included = new Set(rows.filter(e => subjects.has(e.subject)).map(e => e.id));
  for (let i = rows.length - 1; i >= 0; i--)
    if (included.has(rows[i].id)) for (const parent of rows[i].parents) included.add(parent);
  const episodes = rows.filter(e => included.has(e.id));
  const timeline = episodes.filter(event => subjects.has(event.subject));
  const critical = {};
  for (const [key, stage] of Object.entries(explanation.stages)) if (stage) {
    const path = temporalCriticalPath(episodes, explanation.signal, stage.event);
    critical[key] = { path, delays: bindingDelays(path, explanation.stages.detection.at) };
  }
  const earliest = Object.fromEntries(Object.entries(run.earliest(subject)).map(([key, stage]) => [key, stage?.at ?? null]));
  return { status: "observed", outcome: run.read(), explanation, timeline, episodes, critical, earliest };
}
