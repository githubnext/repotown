import { clamp } from "../util.js";
import { failedStep } from "../actions.js";
import { HOUR, DAY, WEEK, STEERING, competency, developer, regionsOf } from "./settings.js";
import { quoteDebt } from "../debt.js";
import { compare, draw, isMeeting, minutes, sample } from "./manifest.js";
import { assigned, attention, suspended, threshold } from "./board.js";
import { destination } from "./planning.js";
import { advanceCoding, agentJob, coding, inCoding, startCoding, startThinking } from "./coding.js";
import { assignFindings, workOnFinding } from "./repairs.js";
import { machine } from "./statebyte.js";
import developerTask from "./developer-task.sb.json" with { type: "json" };
import agentSession from "./agent-session.sb.json" with { type: "json" };

const WINDOW = 30 * 60, TTL = 5 * 60;
const personal = machine(developerTask), session = machine(agentSession);
const taskOf = job => agentJob(job) ? session : personal;
const gated = job => job.action === "repair" || job.action === "review";
const focusWindow = (ctx, job) => gated(job) && !ctx.config.focusPercent ? 60 : WINDOW;
export const onDuty = t => t % WEEK < 5 * DAY && t % DAY >= 9 * HOUR && t % DAY < 17 * HOUR;
export const meeting = (ctx, id) => ctx.meeting?.people.includes(id);
export const buildBand = minutes => minutes < 5 ? "fast" : minutes > 10 ? "slow" : "standard";

export function scheduledMeetings(ctx, eligibleOnly = true) {
  const meetings = ctx.config.meetings.map((m, i) => ({ ...m, id: `calendar:${i}`, action: "meeting" }));
  for (const book of ctx.books.values()) if (book.enabled) for (const rule of book.rules) {
    if (!isMeeting(rule.action.id) || eligibleOnly && (!rule.targets.size || threshold(rule))) continue;
    meetings.push({ ...rule.action.meeting, id: rule.id, action: rule.action.id, people: book.developers.map(d => d.id) });
  }
  return meetings.sort((a, b) => a.start - b.start || compare(a.id, b.id));
}

export function calendarDeadline(ctx) {
  const midnight = ctx.now - ctx.now % DAY;
  let next = midnight + DAY;
  for (const offset of [9 * HOUR, 17 * HOUR, ...scheduledMeetings(ctx).map(m => 60 * m.start)]) {
    if (midnight + offset > ctx.now) next = Math.min(next, midnight + offset);
  }
  const leave = ctx.meeting?.room?.leave;
  return Math.min(next, ctx.meeting?.end ?? Infinity, leave > ctx.now ? leave : Infinity);
}

export function interrupt(ctx, job, resume) {
  if (!job?.units || agentJob(job) || job.action === "investigate" || (!job.streak && !job.flow)) return;
  if (job.flow) ctx.stats.flowBreaks++;
  job.flow = false;
  job.streak = 0;
  job.nextFocus = null;
  if (resume) job.recovery = 60 * ctx.config.recoveryMinutes;
}

export function calendar(ctx) {
  const { now, config, payroll } = ctx;
  const period = Math.floor(now / WEEK);
  if (period > payroll.period) {
    payroll.expired += payroll.available;
    payroll.available = config.weeklyCoins;
    payroll.issued += payroll.available;
    payroll.period = period;
    ctx.dirty = true;
  }
  if (ctx.meeting && ctx.meeting.end <= now) {
    for (const report of ctx.meeting.reports) {
      if (draw(100, ctx.seed, now, report.key, "share") >= (report.sharingPercent ?? config.sharingPercent)) continue;
      for (const r of ctx.reports) if (r.key === report.key) r.to = r.to.filter(id => !report.to.includes(id));
      ctx.reports = ctx.reports.filter(r => r.to.length);
      ctx.reports.push({ ...report, expires: now + config.retentionHours * HOUR });
    }
    ctx.meeting = null;
    ctx.dirty = true;
  }
  if (!onDuty(now)) {
    if (now % DAY === 17 * HOUR) for (const job of ctx.jobs.values()) interrupt(ctx, job, false);
    return;
  }
  if (now % DAY === 9 * HOUR) ctx.dirty = true;
  const scheduled = scheduledMeetings(ctx).find(m => now % DAY >= 60 * m.start && now % DAY < 60 * (m.start + m.minutes));
  if (!scheduled || ctx.meeting) return;
  const attends = id => (!scheduled.teams || scheduled.teams.includes(developer(config, id).team)) &&
    (!scheduled.people || scheduled.people.includes(id));
  const roster = ctx.roster();
  const people = roster.filter(id => attends(id) && ctx.capacity(id) &&
    (scheduled.mandatory !== false || !attention(ctx, id)));
  for (const id of people) interrupt(ctx, assigned(ctx, id), true);
  const reports = [];
  for (const p of ctx.items.values()) {
    if (p.kind !== "pull" || ((p.author || p.sponsor) && !people.includes(p.author || p.sponsor))) continue;
    if (scheduled.action === "standup" && !p.author && !p.sponsor) continue;
    const team = developer(config, p.author || p.sponsor || people[0]).team;
    const teamSize = roster.filter(id => developer(config, id).team === team).length;
    const sharingPercent = Math.floor((scheduled.sharingPercent ?? config.sharingPercent) /
      (scheduled.action === "standup" ? Math.max(1, teamSize) : 1));
    reports.push({ key: p.key, head: p.head, domain: p.domain, regions: p.regions, to: people, sharingPercent });
  }
  ctx.meeting = { id: scheduled.id, action: scheduled.action, mandatory: scheduled.mandatory !== false,
    people, reports, end: now - now % DAY + 60 * (scheduled.start + scheduled.minutes) };
  ctx.dirty = true;
}

// Only reports available at planning time may influence a choice. Actual occupancy is used at merge.
function footprint(ctx, job) {
  const e = ctx.model.byId.get(job.target), regions = regionsOf(ctx.seed, e);
  if (!e.work?.alternatives?.length || (job.action === "delegate" && draw(100, ...job.key, "briefed") >= ctx.config.briefPercent)) return regions;
  const reports = ctx.reports.filter(r => r.domain === job.domain && r.expires > ctx.now && r.to.includes(job.owner));
  const overlaps = plan => reports.filter(r => r.regions.some(v => plan.includes(v))).length;
  const selected = e.work.alternatives.reduce((best, next) => overlaps(next) < overlaps(best) ? next : best, regions);
  if (selected !== regions) ctx.stats.rerouted++;
  return selected;
}

function plan(ctx, job) {
  job.regions = footprint(ctx, job);
  const e = ctx.model.byId.get(job.target), person = developer(ctx.config, job.owner);
  job.debtPlan = quoteDebt(ctx.model.debt, e, job.regions, job.effort / 60, job.strategy, competency(person, job.domain));
  job.effort += (job.debtPlan?.extra ?? 0) * 60;
  job.units = job.action === "delegate" ? 0 : job.effort * 100;
  startCoding(ctx, job, ctx.items.get(job.target));
}

// The outer machine sees one coding action. The clock and saves see its current local phase.
function advanceTask(job, event) {
  const result = taskOf(job).step(job, event, { from: inCoding(job) ? "coding" : job.phase });
  if (result) return result;
  if (job.phase === "coding") startThinking(job);
  else if (job.phase === "working") job.left = 0;
}

export function validTaskPhase(job) {
  if (job.phase === "ask") return job.action === "delegate" && job.clarify === true && !job.retry &&
    ["preparing", "traveling", "answering"].includes(job.response?.phase) &&
    (job.response.phase !== "preparing" || !job.left);
  if (job.response || job.phase === "answering") return false;
  if (agentJob(job) && (typeof job.clarify !== "boolean" ||
      job.clarify && (job.retry || !["brief", "think", "edit"].includes(job.phase)))) return false;
  if (inCoding(job)) return true;
  return job.phase !== "coding" && taskOf(job).phases.has(job.phase) &&
    !(coding(job.action) && (job.phase === "working" || job.phase === "validating"));
}

export function rework(job, seconds) {
  if (job.assisted && (job.phase === "ci" || job.phase === "verify")) {
    // This patch has already left the editor. Do not silently absorb a later conflict.
    job.lateConflict = (job.lateConflict ?? 0) + seconds;
    return;
  }
  if (job.assisted && inCoding(job)) startThinking(job);
  else if (job.phase === "validating" || job.action === "repair" && inCoding(job)) advanceTask(job, "rework");
  job.units += seconds * 100;
}

export function assignment(ctx, offer) {
  const { owner, action, target, model, rule, key, size } = offer;
  const person = developer(ctx.config, owner), item = ctx.items.get(target);
  const samples = [...key, rule];
  const delay = sample(minutes(model, "startDelay"), ...samples, "delay") * 60;
  const effort = sample(minutes(model, "work"), ...samples, "work") * 60 * size;
  const agent = action === "delegate" || offer.assisted, cognitive = action !== "investigate", task = taskOf(offer);
  const steering = STEERING[person.proficiency];
  const job = {
    owner, target, action, rule, key, strategy: offer.strategy, seat: offer.seat, pay: offer.pay, period: ctx.payroll.period,
    ...(offer.broadcast && { broadcast: offer.broadcast }),
    score: offer.score, cooldown: offer.cooldown, head: item.head, domain: item.domain,
    phase: task.start, ready: ctx.now, productiveSeconds: 0,
    left: delay + (agent ? steering.brief * 60 : cognitive ? ctx.config.setupMinutes * 60 : 0),
    effort, after: cognitive && offer.localChecks !== "test" ? ctx.config.manualMinutes * 60 : 0, recovery: 0,
    localChecks: offer.localChecks,
    units: (effort + (action === "review" || action === "repair" ? item.extra : 0)) * 100,
    flow: false, streak: 0, opportunity: 0,
    entry: !ctx.config.focusPercent ? 0 : clamp(ctx.config.focusPercent + (action === "code" || person.affinity[item.domain] > 0 ? 15 : 0)
      - (size === 4 || item.conflicts ? 15 : 0), 0, 100),
    outcome: cognitive ? null : sample(model.outcome, ...samples, "outcome"),
    ...task.initial,
  };
  if (action === "repair") {
    job.policy = offer.policy;
    job.assisted = !!offer.assisted;
    job.speed = job.assisted ? ctx.config.repair.agentSpeed : 40 + .6 * competency(person, job.domain) + .3 * offer.familiarity;
    if (offer.escalate) {
      item.repair.escalations++;
      job.left += ctx.config.repair.transferMinutes * 60;
    }
    assignFindings(job, item);
    job.patchLines = job.findingIndexes.reduce((n, index) => n + item.bugs[index].components.length, 0);
  }
  if (agent) {
    interrupt(ctx, assigned(ctx, owner), true);
    job.clarify = !job.assisted && draw(100, ...samples, "clarify") < steering.clarify;
  } else if (action === "chat") job.template = offer.template;
  else if (action === "code") plan(ctx, job);
  else if (action === "repair") startCoding(ctx, job, item);
  return job;
}

// Each automated phase scans main and pays for outstanding remediation work.
const checkOverhead = ctx => ctx.main.size + Math.ceil((ctx.model.debt?.principal ?? 0) / 3);
export function ciSeconds(ctx, checks = ctx.ci) {
  const phases = Number(!!checks?.build) + Number(!!checks?.test);
  return ctx.config.buildMinutes * 60 + phases * checkOverhead(ctx);
}
export function testFlakePercent(ctx, checks = ctx.ci) {
  if (!checks?.test) return 0;
  const debt = ctx.model.debt?.principal ?? 0;
  return Math.min(99, ctx.config.flakePercent + Math.min(40, Math.floor(debt / 15)));
}
export function startBuild(ctx, owner = null, checks = ctx.ci) {
  const seconds = ciSeconds(ctx, checks);
  return { ...checks, start: ctx.now, attempt: 0, seconds, due: ctx.now + seconds, owner, flakePercent: testFlakePercent(ctx, checks) };
}
export function finishAttempt(ctx, ci, key, files) {
  // Count time beyond one four-minute run, including the full cost of retries.
  ctx.stats.ciDebtSeconds += ci.attempt ? ci.seconds : Math.max(0, ci.seconds - 240);
  const failure = failedStep(ci, files);
  if (!ci.test || failure === "build") return failure;
  const main = ci.target != null;
  ctx.stats[main ? "mainTests" : "prTests"]++;
  if (failure) {
    ctx.stats[main ? "mainTestBreaks" : "prTestBreaks"]++;
    return failure;
  }
  if (draw(100, ctx.seed, key, "flake", ci.attempt) >= ci.flakePercent) return null;
  ctx.stats[main ? "mainFlakes" : "prFlakes"]++;
  return "flake";
}

// Normalized input-token equivalents: 1k fresh + 500 output at 5x and one 8k prefix per call.
export function agentCost(elapsed) {
  const warm = elapsed < TTL;
  const read = warm ? 8000 : 0, write = warm ? 0 : 8000;
  return { warm, read, write, input: 1000, output: 500, cost: 1000 + 5 * 500 + read * 0.1 + write * 1.25 };
}
function charge(ctx, elapsed, job) {
  const { warm, read, write, input, output, cost } = agentCost(elapsed);
  ctx.stats.tokenCost += job.assisted ? Math.round(cost * ctx.config.repair.agentCost / 100) : cost;
  ctx.stats.cacheReads += read;
  ctx.stats.cacheWrites += write;
  ctx.stats.inputTokens += input;
  ctx.stats.outputTokens += output;
  ctx.stats.calls++;
  if (warm) ctx.stats.hits++;
}
function agentPhase(ctx, job) {
  let event = "done";
  if (job.phase === "brief") {
    if (job.assisted) startCoding(ctx, job, ctx.items.get(job.target));
    else plan(ctx, job);
    event = job.clarify ? "question" : "ready";
  } else if (job.phase === "ask") {
    if (personal.step(job.response, "done") !== "complete") return;
    delete job.response;
    job.effort = 30 * 60;
    event = "answered";
  } else if (job.phase === "ci") {
    job.ciFailure = finishAttempt(ctx, job.ci, job.key, job.files);
    charge(ctx, ctx.now - job.ci.start, job);
    if (job.assisted) ctx.items.get(job.target).repair.ciSeconds += job.ci.seconds;
  } else if (inCoding(job)) {
    if (job.phase === "edit" && job.clarify) event = "clarify";
    else {
      if (advanceCoding(job, checkOverhead(ctx)) !== "complete") return;
      charge(ctx, Infinity, job);
      event = ctx.ci ? "runCI" : "skipCI";
    }
  }
  const result = advanceTask(job, event);
  if (result) return result;
  if (job.phase === "ci") job.ci = startBuild(ctx);
  job.ready = ctx.now;
  if (!suspended(job)) {
    const profile = STEERING[developer(ctx.config, job.owner).proficiency];
    if (job.phase === "ask") job.response = { phase: personal.start };
    else job.left = profile[job.phase] * 60;
    interrupt(ctx, assigned(ctx, job.owner), true);
  }
  ctx.dirty = true;
}

// A question holds the session's seat while its owner runs a separate DeveloperTask.
export const humanPhase = job => job.returning ? "traveling" : job.response?.phase ?? job.phase;
export const travelLeft = job => job?.returning || (job && humanPhase(job) === "traveling" ? job.left : 0);

// Only positive-time work can settle. Collapse zero-length setup, travel and validation phases.
export function transition(ctx, job, host) {
  if (job.parked || job.returning || job.left || job.recovery || (job.phase === "ci" && job.ci.due > ctx.now)) return;
  if (!suspended(job) && !host.capacity(job.owner)) return;
  const task = job.response ?? job;
  if (task.phase === "preparing") {
    if (!onDuty(ctx.now) || meeting(ctx, job.owner) || attention(ctx, job.owner) !== job) return;
    const travel = host.travel(job.owner, destination(job));
    if (travel === false) return "route unavailable";
    personal.step(task, "depart");
    job.left = travel;
    if (travel) return;
  }
  if (task.phase === "traveling") {
    if (!host.arrived(job.owner, destination(job))) return "route unavailable";
    ctx.dirty = true;
    if (job.response) {
      personal.step(task, "answer");
      job.left = STEERING[developer(ctx.config, job.owner).proficiency].answering * 60;
      return;
    }
    advanceTask(job, coding(job.action) ? "code" : "work");
    if (job.left) return;
  }
  if (agentJob(job)) {
    if (job.assisted && job.phase === "edit" && job.units) return;
    return agentPhase(ctx, job);
  }
  if (job.phase === "working" || job.phase === "edit") {
    if (job.units > 0) {
      const window = focusWindow(ctx, job);
      if (job.action !== "investigate" && !job.flow && job.streak >= (job.nextFocus ?? window)) {
        job.flow = gated(job) && !ctx.config.focusPercent ||
          draw(100, ...job.key, "flow", job.opportunity++) < (gated(job) ? Math.max(1, job.entry) : job.entry);
        if (job.flow && ctx.observesFlow) ctx.dirty = true;
        job.nextFocus = job.streak + window;
      }
      return;
    }
    if (job.flow && ctx.observesFlow) ctx.dirty = true;
    job.flow = false;
    job.streak = 0;
    job.nextFocus = null;
    if (job.phase === "working") {
      advanceTask(job, "done");
      job.left = job.after;
      if (job.left) return;
    }
  }
  if (inCoding(job) && advanceCoding(job, checkOverhead(ctx)) !== "complete") return;
  return advanceTask(job, "done");
}

function workRate(ctx, job) {
  if (job.assisted) return Math.max(1, Math.round(job.speed));
  if (gated(job) && !job.flow) return 0;
  const rate = job.flow && ctx.config.focusPercent ? ctx.config.flowPercent : 100;
  return Math.max(1, Math.round(rate * ctx.capacity(job.owner) * (job.speed ?? 100) / 100));
}

export function interval(ctx, end, host) {
  const deadline = Math.min(calendarDeadline(ctx), ctx.wake);
  let dt = Math.min(end, deadline) - ctx.now;
  if (!ctx.jobs.size && !ctx.meeting && dt > 0) {
    ctx.now += dt;
    return deadline;
  }
  const active = [], walkers = ctx.meeting?.room?.walkers ?? {};
  for (const left of Object.values(walkers)) dt = Math.min(dt, left);
  for (const job of ctx.jobs.values()) {
    if (job.parked) continue;
    if (job.phase === "ci") { dt = Math.min(dt, job.ci.due - ctx.now); continue; }
    if (!suspended(job) && !host.capacity(job.owner)) {
      interrupt(ctx, job, false);
      continue;
    }
    if (!suspended(job) && (!onDuty(ctx.now) || meeting(ctx, job.owner) || attention(ctx, job.owner) !== job)) continue;
    active.push(job);
    if (job.returning || job.recovery || job.left) dt = Math.min(dt, job.returning || job.recovery || job.left);
    else {
      const rate = workRate(ctx, job);
      if (rate) dt = Math.min(dt, Math.ceil(job.units / rate));
      if (!job.flow && !job.assisted && job.action !== "investigate")
        dt = Math.min(dt, (job.nextFocus ?? focusWindow(ctx, job)) - job.streak);
    }
  }
  if (!(dt > 0)) throw new Error("RepoTown: non-advancing playbook clock");
  if (ctx.meeting) ctx.stats.meetingSeconds += dt * ctx.meeting.people.length;
  // Walks to and from the meeting room take place inside the meeting, so they never delay work.
  for (const [id, left] of Object.entries(walkers)) {
    if (ctx.held.has(id)) host.move(id, dt, left);
    if (left > dt) walkers[id] = left - dt;
    else delete walkers[id];
  }
  for (const job of active) {
    const travel = travelLeft(job);
    const p = ctx.items.get(job.target), repair = job.action === "repair" && p.repair;
    if (travel) {
      ctx.stats.travelSeconds += dt;
      host.move(job.owner, dt, travel);
      if (job.returning) job.returning -= dt;
      else job.left -= dt;
    } else if (job.recovery) {
      if (repair) repair.flowSeconds += dt;
      job.recovery -= dt;
    } else if (job.left) {
      if (agentJob(job) && !suspended(job)) ctx.stats.steeringSeconds += dt;
      if (repair) {
        if (["preparing", "brief", "think"].includes(job.phase)) repair.preparationSeconds += dt;
        else repair.verificationSeconds += dt;
      }
      if (job.action === "delegate" && job.phase === "edit") job.productiveSeconds += dt;
      job.left -= dt;
    } else {
      const done = Math.min(job.units, dt * workRate(ctx, job));
      if (done) {
        job.productiveSeconds += dt;
        if (repair) {
          workOnFinding(job, p, done);
          repair[job.assisted ? "agentSeconds" : "humanSeconds"] += dt;
          repair.activeMinutes = (repair.agentSeconds + repair.humanSeconds) / 60;
        } else if (job.action === "review") p.repair.reviewSeconds += dt;
      } else if (repair) repair.flowSeconds += dt;
      job.units -= done;
      job.streak += dt;
      if (job.flow) ctx.stats.flowSeconds += dt;
    }
  }
  ctx.now += dt;
}
