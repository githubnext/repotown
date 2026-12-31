import { clamp, fail, oneOf } from "../util.js";
import { fields, validateFocus, whole } from "./manifest.js";
import { competency, DAY, developer, HOUR } from "./settings.js";
import { agentJob, inCoding } from "./coding.js";
import { focusDecision } from "./townbyte.js";
import { recordWork } from "./recovery.js";
import { workTransition } from "./work-transition.js";
import { availableSeconds, calendarFor, hasCalendarConfig, inReviewWindow, nextAvailabilityChange, onDuty } from "./calendar.js";

const sources = ["review", "assignment", "question", "ci", "agent", "meeting", "incident", "voluntary", "shift"];
const urgencies = ["routine", "urgent", "emergency"];
const limit = 16;
const unit = n => clamp(n, 0, 1);
const counts = keys => Object.fromEntries(keys.map(k => [k, 0]));
const idle = () => ({ state: "available", task: null, target: null, level: 0, threshold: 0,
  seconds: 0, exposure: 0, initial: 0, recovery: 0, rate: 0 });
const counters = () => ({ duty: 0, flow: 0, concentrating: 0, recovering: 0, blocked: 0, intervals: 0,
  uninterrupted: 0, acquisitions: 0, acquisitionSeconds: 0, interruptions: 0, related: 0, unrelated: 0,
  voluntary: 0, lost: 0, deferred: 0, wait: 0, coded: 0, reviews: 0, reviewLatency: 0, dropped: 0 });

export function resident(ctx, id) {
  let m = ctx.minds.get(id);
  if (!m) {
    m = { ...idle(), retained: [], pending: [], reviews: [], history: [], last: null, until: 0,
      totals: counters(), sources: counts(sources), urgencies: counts(urgencies) };
    ctx.minds.set(id, m);
  }
  return m;
}

export const cognitive = job => job.action === "review" ? ["working", "validating"].includes(job.phase) :
  !agentJob(job) && inCoding(job);
export const taskKey = (p, action) => JSON.stringify([p.key, p.head, action]);
const threshold = (ctx, action) => (action === "review" ? ctx.config.reviewThreshold : ctx.config.codingThreshold) / 100;
export const sufficient = (ctx, job) => {
  const m = ctx.minds.get(job.owner);
  return m?.state === "inFlow" && m.task === job.task && m.level >= threshold(ctx, job.action);
};
const context = (ctx, entry) => entry.level * Math.exp(-Math.LN2 * (ctx.now - entry.at) *
  (entry.checkpoint ? 1 - ctx.config.checkpointPercent / 100 : 1) / (60 * ctx.config.contextHalfLife));

function log(ctx, m, event) {
  const row = { time: ctx.now, ...event };
  m.history.push(row);
  if (m.history.length > limit) m.history.shift();
  const { type, ...detail } = row;
  if (event.bot) {
    if (event.status === "accepted") {
      ctx.stats.botAccepted++;
      ctx.stats.botReadSeconds += event.seconds;
    } else if (event.status === "dropped") ctx.stats.botDropped++;
    else if (event.status === "deferred") ctx.stats.botDeferred++;
  }
  ctx.note?.("focus", event.status ?? event.state, { actor: event.owner, target: event.target, at: row.time });
  ctx.emit?.(`playbook:${type}`, detail);
}

function matches(ctx, m, when, task, request, owner = request?.owner) {
  switch (when) {
    case "always": return true;
    case "sufficient": return m?.task === task && m.state === "inFlow" && m.level >= m.threshold;
    case "concentrating": case "recovering": case "inFlow": return m?.state === when;
    case "interruptible": return !m || !["inFlow", "recovering"].includes(m.state);
    case "retained": return m?.retained.some(r => r.task === task && context(ctx, r) > 0);
    case "suspended": return !!m?.retained.length;
    case "boundary": return !m?.task || m.state === "interrupted";
    case "urgent": return request ? request.urgency !== "routine" : m?.pending.some(r => r.urgency !== "routine");
    case "related": return request?.relationship === "related";
    case "reviewWindow": return inReviewWindow(ctx.config, owner, ctx.now);
  }
}

export function requestFor(ctx, owner, source, activity, target, urgency = "routine", seconds = 0) {
  const active = ctx.minds.get(owner)?.target, e = ctx.model.byId.get(target);
  const related = active && (active === target || e?.closes === active || ctx.model.byId.get(active)?.closes === target ||
    e?.related?.some(link => link.id === active) || ctx.model.byId.get(active)?.related?.some(link => link.id === target));
  return { owner, source, activity, target, urgency, seconds, created: ctx.now,
    relationship: related ? "related" : "unrelated" };
}

export function response(ctx, plan, request, task) {
  if (request.urgency === "emergency") return "accept";
  const m = ctx.minds.get(request.owner);
  const decision = focusDecision(plan, "request", when => matches(ctx, m, when, task, request));
  if (decision) return decision;
  return m?.task && request.source === "review" ? "defer" : "accept";
}

function closeInterval(m) {
  if (m.seconds) {
    m.totals.intervals++;
    m.totals.uninterrupted += m.seconds;
  }
  m.seconds = 0;
}

function suspend(ctx, m, job, request) {
  const checkpoint = request.urgency !== "emergency" &&
    !!focusDecision(job?.focus, "checkpoint", when => matches(ctx, m, when, m.task, request));
  const demand = request.source === "shift" ? 0 : request.urgency === "emergency" ? .9 :
    (request.activity === "review" ? .65 : .4) + .2 * Math.min(1, request.seconds / HOUR);
  const related = request.relationship === "related" && request.urgency !== "emergency";
  const severity = unit(demand * (m.state === "inFlow" ? 1 : .8) * (checkpoint ? .75 : 1) * (related ? .2 : 1));
  const loss = m.level * severity;
  if (m.state === "inFlow") ctx.stats.flowBreaks++;
  m.totals.lost += loss;
  closeInterval(m);
  m.level *= 1 - severity;
  m.state = "interrupted";
  m.last = { ...request, time: ctx.now, loss, checkpoint, interrupted: m.target };
  m.retained.push({ task: m.task, target: m.target, level: m.level, at: ctx.now, checkpoint });
  if (m.retained.length > 2) m.retained.shift();
  return loss;
}

export function accept(ctx, job, request, forceSwitch = false) {
  const m = resident(ctx, request.owner), t = m.totals;
  t.wait += ctx.now - request.created;
  if (request.observed != null) {
    const calendar = calendarFor(ctx.config, request.owner);
    const working = at => availableSeconds(at, calendar);
    const discovery = working(request.observed) - working(request.created);
    const deferred = working(ctx.now) - working(request.observed);
    Object.assign(request, { acknowledged: ctx.now, discovery, deferred,
      calendarWait: ctx.now - request.created - discovery - deferred });
  }
  const disrupt = m.task && m.state !== "interrupted" &&
    (forceSwitch || request.relationship !== "related" || request.urgency === "emergency");
  if (m.task && m.state !== "interrupted" && request.source !== "shift") {
    t.interruptions++;
    t[request.relationship]++;
    if (request.source === "voluntary") t.voluntary++;
    m.sources[request.source]++;
    m.urgencies[request.urgency]++;
  }
  const loss = disrupt ? suspend(ctx, m, job, request) : 0;
  log(ctx, m, { ...request, type: "interruption", status: request.urgency === "emergency" ? "escalated" : "accepted", loss });
}

function validateRequest(r) {
  oneOf(r.source, sources, "interruption source");
  oneOf(r.urgency, urgencies, "interruption urgency");
  whole(r.seconds, 0, r.source === "review" ? Number.MAX_SAFE_INTEGER : DAY, "interruption seconds");
  for (const key of ["activity", "target"]) if (typeof r[key] !== "string" || !r[key] || r[key].length > 120)
    fail(`Invalid interruption ${key}`);
}

export function notify(ctx, owner, input, bot = false, securityWork = undefined) {
  fields(input, ["source", "activity", "target", "urgency", "seconds"], "interruption");
  const r = requestFor(ctx, owner, input.source, input.activity, input.target, input.urgency, input.seconds);
  if (hasCalendarConfig(ctx.config)) r.delivered = ctx.now;
  if (bot) r.bot = true;
  if (securityWork != null) r.securityWork = securityWork;
  validateRequest(r);
  const m = resident(ctx, owner);
  if (m.pending.length >= limit) {
    const index = m.pending.findIndex(p => p.urgency === "routine");
    m.totals.dropped++;
    if (index < 0 && r.urgency !== "emergency") {
      log(ctx, m, { ...r, type: "interruption", status: "dropped" });
      return false;
    }
    const [dropped] = m.pending.splice(Math.max(0, index), 1);
    if (dropped.securityWork != null) ctx.finishReview(dropped.securityWork, false);
    log(ctx, m, { ...dropped, type: "interruption", status: "dropped" });
  }
  m.pending.push(r);
  log(ctx, m, { ...r, type: "interruption", status: "pending" });
  ctx.dirty = true;
  return true;
}

function defer(ctx, m, r) {
  if (r.status === "deferred") return;
  r.status = "deferred";
  m.totals.deferred++;
  log(ctx, m, { ...r, type: "interruption" });
}

function observe(ctx, r) {
  if (!hasCalendarConfig(ctx.config) || r.observed != null) return;
  const calendar = calendarFor(ctx.config, r.owner);
  const start = r.delivered ?? r.created;
  r.firstAvailable = onDuty(start, calendar) ? start : nextAvailabilityChange(start, calendar);
  r.observed = ctx.now;
}

// The claims board owns eligibility. Keep only a bounded sample of the oldest outstanding offers.
export function reviewQueue(ctx, m, offers, selected) {
  if (selected?.source === "review" && hasCalendarConfig(ctx.config)) {
    const prior = m.reviews.find(p => p.target === selected.target && p.created === selected.created);
    if (prior) Object.assign(selected, { observed: prior.observed, firstAvailable: prior.firstAvailable });
    observe(ctx, selected);
  }
  if (!offers) return;
  m.reviews = offers.slice(0, limit).map(r => {
    const prior = m.reviews.find(p => p.target === r.target && p.created === r.created);
    if (prior) return prior;
    observe(ctx, r);
    defer(ctx, m, r);
    return r;
  });
}

// Review requests are offers on the board, not timed notifications. Never grant a vote here.
export function service(ctx, id, job, onTransition) {
  const m = ctx.minds.get(id);
  if (!m?.pending.length) return;
  m.pending.sort((a, b) => urgencies.indexOf(b.urgency) - urgencies.indexOf(a.urgency));
  for (const r of [...m.pending]) {
    // A shared interruption deadline cannot attribute overlapping services.
    const timedIncident = r.source === "incident" && r.seconds && ctx.config.workTransition;
    const legacy = ctx.config.workTransition?.mode === "legacy";
    if (!legacy && m.until > ctx.now && (m.incidentResponse || timedIncident)) break;
    if (m.until > ctx.now && r.urgency !== "emergency") break;
    observe(ctx, r);
    r.relationship = requestFor(ctx, id, r.source, r.activity, r.target).relationship;
    const decision = m.task ? response(ctx, job?.focus, r, job?.task) : "accept";
    if (decision === "defer") { defer(ctx, m, r); continue; }
    if (job?.action === "review" && ctx.reviewStudy?.noInterruption && r.urgency !== "emergency") {
      if (r.status !== "deferred") ctx.reviewStudy.exposure?.("noInterruption");
      defer(ctx, m, r);
      continue;
    }
    m.pending.splice(m.pending.indexOf(r), 1);
    accept(ctx, job, r, decision === "suspend");
    if (r.securityWork != null) m.securityWork = r.securityWork;
    if (r.source === "ci" && ctx.config.recovery)
      recordWork(ctx, ctx.items.get(r.target)?.recoveryId, id, r.activity === "escalate failure" ? "escalate" : "interrupt", r.seconds);
    const occupied = m.until > ctx.now;
    if (r.seconds) {
      if (legacy) delete m.incidentResponse;
      m.until = Math.max(ctx.now, m.until) + r.seconds;
    }
    if (timedIncident) {
      const incident = { owner: id, action: "incident", target: r.target };
      const decision = workTransition(ctx, incident, null, "incident", 0);
      // Legacy may append to another interruption. Leave that combined interval
      // to its historical owner rather than claiming the entire block as response.
      if (!occupied) m.incidentResponse = { ...incident, coordinationLeft: decision.coordinationSeconds };
      m.until += decision.coordinationSeconds;
      onTransition(ctx, incident, decision);
    }
  }
}

export function releaseFocus(ctx, job, valid) {
  const m = ctx.minds.get(job.owner);
  if (!m || !job.task) return;
  if (valid && job.action === "review") {
    m.totals.reviews++;
    const opened = ctx.items.get(job.target).opened;
    m.totals.reviewLatency += ctx.now - opened;
    if (hasCalendarConfig(ctx.config)) {
      const calendar = calendarFor(ctx.config, job.owner);
      m.totals.reviewWorkingLatency = (m.totals.reviewWorkingLatency ?? 0) +
        availableSeconds(ctx.now, calendar) - availableSeconds(opened, calendar);
    }
  }
  if (valid && job.action === "code") m.totals.coded++;
  if (m.task === job.task) {
    closeInterval(m);
    Object.assign(m, idle());
  }
  m.retained = m.retained.filter(r => r.task !== job.task);
}

// Use a fixed origin and integer capacity-seconds, not repeated floating-point updates per frame.
export function concentrationRate(config, owner, domain, breadth) {
  const d = developer(config, owner);
  const fit = .6 + (competency(d, domain) ?? 0) / 200 + (d.affinity[domain] ?? 0) / 500;
  return fit / (Math.sqrt(breadth) * config.focusMinutes * 60);
}

export const levelAt = (initial, exposure) => unit(initial - (1 - initial) * Math.expm1(-exposure));

export function prepare(ctx, job) {
  const m = resident(ctx, job.owner);
  if (m.task === job.task && m.state !== "interrupted") return m;
  const saved = m.retained.find(r => r.task === job.task);
  const action = saved ? "resume" : "concentrate";
  const study = job.action === "review" ? ctx.reviewStudy : null;
  if (!study?.noCognitive && focusDecision(job.focus, action, when => matches(ctx, m, when, job.task, null, job.owner)) === false) return null;
  const rate = concentrationRate(ctx.config, job.owner, job.domain, ctx.items.get(job.target).regions.length);
  const initial = saved ? context(ctx, saved) : 0;
  m.retained = m.retained.filter(r => r !== saved);
  Object.assign(m, idle(), { state: saved ? "recovering" : "concentrating", task: job.task, target: job.target,
    initial, level: initial, threshold: threshold(ctx, job.action), rate });
  if (study?.noCognitive || saved && study?.noContext) {
    study.exposure?.(study.noCognitive ? "noCognitive" : "noContext");
    m.state = "inFlow";
    m.initial = m.level = Math.max(initial, m.threshold);
  }
  log(ctx, m, { type: "focus", owner: job.owner, target: m.target, state: m.state, level: m.level });
  return m;
}

const capacity = (ctx, job) => Math.max(1, Math.round(100 * ctx.capacity(job.owner)));
export function focusDeadline(ctx, job, m) {
  if (m.initial >= m.threshold) return 1;
  const needed = (Math.log1p(-m.initial) - Math.log1p(-m.threshold)) * 100 / m.rate;
  return Math.max(1, Math.ceil((needed - m.exposure) / capacity(ctx, job)));
}
export function accumulate(ctx, job, dt) {
  const m = ctx.minds.get(job.owner), ready = sufficient(ctx, job);
  m.seconds += dt;
  m.exposure += dt * capacity(ctx, job);
  m.level = levelAt(m.initial, m.rate * m.exposure / 100);
  if (ready) {
    ctx.stats.flowSeconds += dt;
    m.totals.flow += dt;
  } else {
    m.totals[m.state] += dt;
    if (m.state === "recovering") m.recovery = m.initial >= m.threshold ? 1 : unit((m.level - m.initial) / (m.threshold - m.initial));
    if (m.level >= m.threshold) {
      m.state = "inFlow";
      m.totals.acquisitions++;
      m.totals.acquisitionSeconds += m.seconds;
      log(ctx, m, { type: "focus", time: ctx.now + dt, state: m.state, target: m.target, owner: job.owner, level: m.level });
      ctx.dirty = true;
    }
  }
  return ready;
}

export function flowRow(ctx, id) {
  const m = ctx?.minds.get(id);
  if (!m) return null;
  const t = m.totals, pending = m.pending.filter(r => r.status === "deferred").concat(m.reviews);
  return { cognitiveState: m.state, cognitiveTask: m.target, flowLevel: m.level, flowThreshold: m.threshold,
    recoveryProgress: m.recovery, uninterruptedSeconds: m.seconds, flowSeconds: t.flow, dutySeconds: t.duty,
    flowPct: t.duty ? 100 * t.flow / t.duty : 0, concentratingPct: t.duty ? 100 * t.concentrating / t.duty : 0,
    concentratingSeconds: t.concentrating, recoverySeconds: t.recovering, blockedSeconds: t.blocked,
    meanInterval: (t.uninterrupted + m.seconds) / Math.max(1, t.intervals + Number(m.seconds > 0)),
    meanAcquisition: t.acquisitionSeconds / Math.max(1, t.acquisitions), interruptions: t.interruptions,
    related: t.related, unrelated: t.unrelated, voluntary: t.voluntary, external: t.interruptions - t.voluntary,
    flowLost: t.lost, deferred: t.deferred, pendingRequests: pending.length, waitSeconds: t.wait,
    reviewInterruptions: m.sources.review, assignmentInterruptions: m.sources.assignment,
    questionInterruptions: m.sources.question, ciInterruptions: m.sources.ci, agentInterruptions: m.sources.agent,
    meetingInterruptions: m.sources.meeting, incidentInterruptions: m.sources.incident,
    routineInterruptions: m.urgencies.routine, urgentInterruptions: m.urgencies.urgent, emergencies: m.urgencies.emergency,
    oldestDeferred: pending.reduce((max, r) => Math.max(max, ctx.now - r.created), 0),
    coded: t.coded, reviews: t.reviews, meanReviewLatency: t.reviewLatency / Math.max(1, t.reviews),
    ...(hasCalendarConfig(ctx.config) && { meanReviewWorkingLatency: t.reviews ? t.reviewWorkingLatency / t.reviews : null }) };
}

export function details(ctx, id) {
  const m = ctx.minds.get(id);
  return m && { ...flowRow(ctx, id), task: m.task, last: m.last, history: m.history, sources: m.sources,
    urgencies: m.urgencies, pending: m.pending.concat(m.reviews), dropped: m.totals.dropped,
    retained: m.retained.map(r => ({ ...r, level: context(ctx, r) })) };
}

export function restoreFlow(ctx, people, saved) {
  if (!Array.isArray(saved) || saved.length > people.size) fail("Invalid saved cognition");
  const valid = (n, max = Number.MAX_SAFE_INTEGER) => Number.isFinite(n) && n >= 0 && n <= max;
  for (const [id, m] of saved) {
    const jobs = [...ctx.jobs.values()].filter(j => j.owner === id && j.task);
    const current = jobs.find(j => j.task === m.task);
    if (m.incidentResponse) {
      const { owner, action, target, coordinationLeft } = m.incidentResponse;
      if (owner !== id || action !== "incident" || typeof target !== "string" || !ctx.config.workTransition ||
          m.securityWork != null || m.until <= ctx.now || !Number.isSafeInteger(coordinationLeft) ||
          !valid(coordinationLeft, Math.min(m.until - ctx.now, (ctx.config.workTransition.minutes?.incidentEscalation ?? 0) * 60)))
        fail("Invalid saved incident transition");
    }
    if (!people.has(id) || ctx.minds.has(id) || !["available", "concentrating", "recovering", "interrupted", "inFlow"].includes(m.state) ||
        !["level", "initial", "threshold", "recovery", "rate"].every(k => valid(m[k], 1)) ||
        !["seconds", "exposure", "until"].every(k => Number.isSafeInteger(m[k]) && valid(m[k])) ||
        (m.state === "available" ? m.task !== null || m.level !== 0 :
          !current || current.target !== m.target || !m.rate || m.threshold !== threshold(ctx, current.action) ||
          m.state === "inFlow" && m.level < m.threshold) ||
        !Array.isArray(m.retained) || m.retained.length > 2 || m.retained.some(r => !jobs.some(j => j.task === r.task) ||
          !valid(r.level, 1) || !valid(r.at, ctx.now) || typeof r.checkpoint !== "boolean") ||
        !Array.isArray(m.pending) || m.pending.length > limit || !Array.isArray(m.reviews) || m.reviews.length > limit ||
        !Array.isArray(m.history) || m.history.length > limit ||
        !Object.keys(counters()).every(k => valid(m.totals?.[k])) ||
        (hasCalendarConfig(ctx.config) && m.totals?.reviews > 0 && !valid(m.totals?.reviewWorkingLatency)) ||
        !sources.every(k => valid(m.sources?.[k])) ||
        !urgencies.every(k => valid(m.urgencies?.[k]))) fail("Invalid saved cognition");
    for (const r of m.pending.concat(m.reviews)) {
      validateRequest(r);
      if (r.owner !== id || !valid(r.created, ctx.now) ||
          r.delivered != null && (!valid(r.delivered, ctx.now) || r.delivered < r.created) ||
          r.observed != null && (!valid(r.observed, ctx.now) || !valid(r.firstAvailable, r.observed) ||
            r.firstAvailable < (r.delivered ?? r.created))) fail("Invalid saved request");
    }
    ctx.minds.set(id, m);
  }
}

export function restoreTask(ctx, job) {
  if (job.reviewTiming) {
    const { created, firstAvailable, observed, acknowledged, discovery, deferred, calendarWait } = job.reviewTiming;
    if (job.action !== "review" || ![created, firstAvailable, observed, acknowledged, discovery, deferred, calendarWait]
      .every(n => Number.isSafeInteger(n) && n >= 0) ||
      created > firstAvailable || firstAvailable > observed || observed > acknowledged || acknowledged > ctx.now ||
      discovery + deferred + calendarWait !== acknowledged - created) fail("Invalid saved review timing");
  }
  if (job.focus) validateFocus(job.focus, "saved focus");
  if (agentJob(job) || !["code", "repair", "review"].includes(job.action)) return;
  const key = taskKey(ctx.items.get(job.target), job.action);
  if (job.task !== key) fail("Invalid saved cognitive task");
}
