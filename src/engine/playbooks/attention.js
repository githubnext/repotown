import { accept, accumulate, cognitive, focusDeadline, prepare, requestFor, sufficient, taskKey } from "./flow.js";
import { failedStep } from "../actions.js";
import { accountChild, claimChild } from "./objective.js";
import { CAFETERIA } from "../catalog.js";
import { HOUR, DAY, WEEK, STEERING, competency, developer, regionsOf } from "./settings.js";
import { expertise, knowledge, practice } from "./knowledge.js";
import { availableActor } from "./organization.js";
import { connect } from "./relationships.js";
import { interpret } from "./deliberation-town.js";
import { quoteDebt } from "../debt.js";
import { planArchitecture } from "./architecture.js";
import { assignReview } from "./review-quotation.js";
import { indexOfGraph } from "../software/graph.js";
import { costOfAdaptation } from "../software/planning.js";
import { compare, draw, isMeeting, minutes, sample } from "./manifest.js";
import { assigned, attention, suspended, threshold } from "./board.js";
import { destination } from "./planning.js";
import { advanceCoding, agentJob, coding, inCoding, startCoding, startThinking } from "./coding.js";
import { assignFindings, workOnFinding } from "./repairs.js";
import { machine } from "./statebyte.js";
import { completeRun, executedChecks, requestRun } from "./runners.js";
import { recordWork, workflowFailure } from "./recovery.js";
import developerTask from "./developer-task.sb.json" with { type: "json" };
import agentSession from "./agent-session.sb.json" with { type: "json" };
import { implementSpecification, repairSpecification, checkSpecification } from "./specification.js";
import { commitAndPush } from "./git.js";
import { calendarFor, inReviewWindow, nextBoundary, nextReviewBoundary, onDuty, WORK_END, WORK_START } from "./calendar.js";
import { developerProductivityMultiplier, retainDeveloperPractice } from "../developer-model.js";
import { accountSupervision, supervisionDemand } from "./supervision.js";
import { classifyJobPrimaryActivity, recordHumanWorkIntervals, recordPresentation, recordTransition } from "./human-accounting.js";
import { coordinationLeft, requiresRoute, transitionPolicy, travelLeft, workIdentity, workTransition } from "./work-transition.js";
import { canAdvanceHumanInterval } from "./resource-claims.js";
import { accountReviewLedgerInterval } from "./review-ledger.js";

export { onDuty } from "./calendar.js";
export const onDutyFor = (ctx, id) => onDuty(ctx.now, calendarFor(ctx.config, id));

const TTL = 5 * 60;
export const DINNER_WALK = 5 * 60;
const DINNER = 18 * HOUR;
export const morale = (ctx, id) => ctx.morale.get(id) ?? 50;
const personal = machine(developerTask), session = machine(agentSession);
const taskOf = job => agentJob(job) ? session : personal;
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
  if (!ctx.history && ctx.now < midnight + DINNER - DINNER_WALK) next = midnight + DINNER - DINNER_WALK;
  const { reviewStart, reviewMinutes } = ctx.config;
  for (const offset of [WORK_START, WORK_END, reviewStart * 60, (reviewStart + reviewMinutes) * 60, ...scheduledMeetings(ctx).map(m => 60 * m.start)]) {
    if (midnight + offset > ctx.now) next = Math.min(next, midnight + offset);
  }
  for (const id of ctx.held) {
    const profile = calendarFor(ctx.config, id);
    if (profile) next = Math.min(next, nextBoundary(ctx.now, profile), nextReviewBoundary(ctx.config, profile, ctx.now));
  }
  const leave = ctx.meeting?.room?.leave;
  return Math.min(next, ctx.meeting?.end ?? Infinity, leave > ctx.now ? leave : Infinity);
}

function interrupt(ctx, id, source, activity, target, seconds = 0) {
  const job = assigned(ctx, id);
  if (job?.action === "review" && ctx.reviewStudy?.noInterruption &&
      (source === "question" || source === "agent" || source === "voluntary")) {
    ctx.reviewStudy.exposure?.("noInterruption");
    return;
  }
  if (!job?.task || job.parked || ctx.minds.get(id)?.task !== job.task) return;
  accept(ctx, job, requestFor(ctx, id, source, activity, target, "routine", seconds));
}

function share(ctx, reports) {
  const { now, config } = ctx;
  for (const report of reports) {
    if (draw(100, ctx.seed, now, report.key, "share") >= (report.sharingPercent ?? config.sharingPercent)) continue;
    for (const r of ctx.reports) if (r.key === report.key) r.to = r.to.filter(id => !report.to.includes(id));
    ctx.reports = ctx.reports.filter(r => r.to.length);
    ctx.reports.push({ ...report, expires: now + config.retentionHours * HOUR });
    if (ctx.org) {
      const p = [...ctx.items.values()].find(item => item.key === report.key);
      if (p) for (const id of report.to) if (id !== p.author) {
        practice(ctx, id, p, .15, "resident", `share:${report.key}:${id}:${now}`);
        connect(ctx, id, p.author ?? p.sponsor, p.domain, "brief");
      }
    }
  }
}

export function calendar(ctx) {
  const { now, config, payroll } = ctx;
  for (const id of ctx.held) {
    const profile = calendarFor(config, id);
    if (!profile || !now) continue;
    if (inReviewWindow(config, id, now - 1) !== inReviewWindow(config, id, now)) ctx.dirty = true;
    if (onDuty(now - 1, profile) === onDuty(now, profile)) continue;
    if (!onDuty(now, profile)) interrupt(ctx, id, "shift", "off duty", "shift");
    ctx.dirty = true;
  }
  const period = Math.floor(now / WEEK);
  if (period > payroll.period) {
    payroll.expired += payroll.available;
    payroll.available = config.weeklyCoins;
    payroll.issued += payroll.available;
    payroll.period = period;
    ctx.dirty = true;
  }
  if (ctx.meeting && ctx.meeting.end <= now) {
    share(ctx, ctx.meeting.reports);
    ctx.meeting = null;
    ctx.dirty = true;
  }
  if (!onDuty(now)) {
    if (now % DAY === WORK_END) for (const id of ctx.held) {
      if (!calendarFor(config, id)) interrupt(ctx, id, "shift", "off duty", "shift");
    }
    if (!ctx.history && !ctx.meeting && now % DAY === DINNER - DINNER_WALK) {
      const invited = ctx.roster().filter(id => availableActor(ctx, id) && !onDutyFor(ctx, id));
      const people = invited.filter(id => ctx.capacity(id) && (ctx.held.has(id) || ctx.ready(id)));
      ctx.meeting = { id: "calendar:dinner", action: "dinner", mandatory: false, invited, people,
        diners: people, reports: [], end: now + HOUR + 2 * DINNER_WALK };
      ctx.dirty = true;
    }
    return;
  }
  if (now % DAY === WORK_START || now % DAY === config.reviewStart * 60 ||
      now % DAY === (config.reviewStart + config.reviewMinutes) * 60) ctx.dirty = true;
  const scheduled = scheduledMeetings(ctx).find(m => (!m.days || m.days.includes(Math.floor(now % WEEK / DAY))) &&
    now % DAY >= 60 * m.start && now % DAY < 60 * (m.start + m.minutes));
  if (!scheduled || ctx.meeting) return;
  const attends = id => (!scheduled.teams || scheduled.teams.includes(developer(config, id).team)) &&
    (!scheduled.people || scheduled.people.includes(id));
  const roster = ctx.roster();
  const end = now - now % DAY + 60 * (scheduled.start + scheduled.minutes);
  const people = roster.filter(id => availableActor(ctx, id) && onDutyFor(ctx, id) &&
    (!calendarFor(config, id) || nextBoundary(now, calendarFor(config, id)) >= end) &&
    attends(id) && ctx.capacity(id) && (scheduled.mandatory !== false || !attention(ctx, id)));
  for (const id of people) interrupt(ctx, id, "meeting", scheduled.action, scheduled.id, scheduled.minutes * 60);
  const reports = briefing(ctx, scheduled, people, roster);
  ctx.meeting = { id: scheduled.id, action: scheduled.action, mandatory: scheduled.mandatory !== false,
    people, reports, end };
  ctx.dirty = true;
}

function briefing(ctx, scheduled, people, roster) {
  const { config } = ctx, reports = [];
  for (const p of ctx.items.values()) {
    if (p.kind !== "pull" || ((p.author || p.sponsor) && !people.includes(p.author || p.sponsor))) continue;
    if (scheduled.action === "standup" && !p.author && !p.sponsor) continue;
    let sharingPercent = scheduled.sharingPercent ?? config.sharingPercent;
    if (scheduled.action === "standup") {
      const team = developer(config, p.author || p.sponsor).team;
      const teamSize = roster.filter(id => developer(config, id).team === team).length;
      sharingPercent = Math.floor(sharingPercent / Math.max(1, teamSize));
    }
    reports.push({ key: p.key, head: p.head, domain: p.domain, regions: p.regions, to: people, sharingPercent });
  }
  return reports;
}

// Only reports available at planning time may influence a choice. Actual occupancy is used at merge.
function footprint(ctx, job) {
  const e = ctx.model.byId.get(job.target), regions = regionsOf(ctx.seed, e, ctx.model.name);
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
  const minutes = job.effort / 60;
  if (ctx.architecture) job.effort = planArchitecture(ctx, job, minutes) * 60;
  job.debtPlan = quoteDebt(ctx.model.debt, e, job.regions, minutes, { strategy: job.strategy,
    skill: competency(person, job.domain), implementation: job.architecture?.cost.implementation });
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
  const study = (action === "code" || action === "delegate") && ctx.implementationStudy;
  // Match only the issue's base quote. Keep steering and local execution on their native clocks.
  const reference = study?.matchImplementation ? ctx.books.get("town.code").rules.find(r => r.action.id === "code") : null;
  const demand = reference ? [...key, reference.id] : samples;
  const delay = sample(minutes(reference?.model ?? model, "startDelay"), ...demand, "delay") * 60;
  const quotation = action === "review" && assignReview(offer, item);
  const base = (quotation ? quotation.minutes : sample(minutes(reference?.model ?? model, "work"), ...demand, "work") * size) * 60;
  if (study) study.claimed({ target, owner, action, at: ctx.now, delay, base, matched: !!reference });
  let effort = action === "code" && ctx.org ? 60 * Math.ceil(base / 60 * (1 - .35 * knowledge(ctx, owner, item))) : base;
  const profile = ctx.config.developerModel && ctx.org?.actors.get(owner)?.developerProfile;
  if (profile) retainDeveloperPractice(profile, ctx.now);
  if (profile && action === "code")
    effort = 60 * Math.max(1, Math.round(effort / 60 / developerProductivityMultiplier(profile, "manual", "implementation")));
  const agent = action === "delegate" || offer.assisted, cognitive = action !== "investigate", task = taskOf(offer);
  const steering = STEERING[person.proficiency];
  const job = {
    owner, target, action, rule, key, strategy: offer.strategy, seat: offer.seat, pay: offer.pay, period: ctx.payroll.period,
    ...(offer.draft && { draft: true }),
    ...(ctx.org && offer.stewardship?.action === "request-expert" && { requestExpert: true }),
    ...(offer.broadcast && { broadcast: offer.broadcast }),
    ...(offer.reviewRoute && { reviewRoute: offer.reviewRoute }),
    ...(offer.requiredReviewers && { requiredReviewers: offer.requiredReviewers }),
    ...(offer.development && { development: offer.development }),
    ...(offer.design && { design: offer.design }),
    ...(offer.artifact && { artifact: offer.artifact }),
    score: offer.score, cooldown: offer.cooldown, head: item.head, domain: item.domain,
    phase: task.start, ready: ctx.now, productiveSeconds: 0,
    left: delay + (agent ? steering.brief * 60 : cognitive ? ctx.config.setupMinutes * 60 : 0),
    effort, after: cognitive && offer.localChecks !== "test" ? ctx.config.manualMinutes * 60 : 0,
    localChecks: offer.localChecks,
    units: (effort + (action === "review" || action === "repair" ? item.extra : 0)) * 100,
    ...(offer.focus && { focus: offer.focus }), ...(offer.assignment && { assignment: offer.assignment }),
    ...(!agent && (coding(action) || action === "review") && { task: taskKey(item, action) }),
    outcome: cognitive ? null : sample(model.outcome, ...samples, "outcome"),
    ...task.initial,
    ...((item.workingSpecification ?? item.specification) && { specification: structuredClone(item.workingSpecification ?? item.specification) }),
  };
  if (quotation) ctx.reviewStudy?.quotations?.set(job, quotation);
  if (action === "review" && ctx.reviewStudy?.noPreparation && job.left) {
    job.left = 0;
    ctx.reviewStudy.exposure?.("noPreparation");
  }
  if (ctx.objective) claimChild(ctx, job);
  if (action === "repair") {
    job.policy = offer.policy;
    job.assisted = !!offer.assisted;
    job.speed = job.assisted ? ctx.config.repair.agentSpeed : 40 + .6 * expertise(ctx, person, item) + .3 * offer.familiarity;
    if (offer.escalate) {
      item.repair.escalations++;
      if (ctx.config.workTransition) job.escalate = true;
      job.left += ctx.config.repair.transferMinutes * 60;
    }
    assignFindings(job, item);
    if (profile && !job.assisted) job.speed *= developerProductivityMultiplier(profile, "manual", "correction");
    if (item.architecture?.stale && (!job.artifact || job.artifact === "code")) {
      job.rebaseArchitecture = item.architecture.stale;
      job.rebaseTargets = item.architecture.invalidated;
      const nodes = indexOfGraph(ctx.architecture).components;
      const seconds = job.rebaseTargets.reduce((n, id) => n + costOfAdaptation(nodes.get(id)) * 60, 0);
      // A child contract refresh and its architectural rebase are the same edit.
      const covered = job.findings.length && !item.staleContract ? 0 : base;
      job.units += Math.max(0, Math.max(base, seconds) - covered) * 100;
    }
    job.patchLines = job.findingIndexes.reduce((n, index) => n + item.bugs[index].components.length, 0);
  }
  if (agent) {
    if (profile) {
      job.steering = { brief: 0, ask: 0, verify: 0 };
      job.steeringRequestedAt = ctx.now;
    }
    interrupt(ctx, owner, "voluntary", "delegate", target, steering.brief * 60);
    job.clarify = !job.assisted && draw(100, ...samples, "clarify") < steering.clarify;
  } else if (action === "chat") job.template = offer.template;
  else if (action === "code") plan(ctx, job);
  else if (action === "repair") startCoding(ctx, job, item);
  if (agent && ctx.config.workTransition) beginTransition(ctx, job, null, "brief");
  return job;
}

function advanceLocal(ctx, job) {
  const phase = job.phase;
  if (phase === "commitPush") commitAndPush(ctx, job);
  const result = advanceCoding(job, checkOverhead(ctx));
  if (job.action === "delegate" && job.phase === "edit" && !job.retry)
    job.left = Math.ceil(job.left * 100 / ctx.config.delegationSpeedPercent);
  if (job.specification) {
    if (phase === "edit" && !job.specificationEdited) {
      const skill = competency(developer(ctx.config, job.owner), job.domain);
      if (job.action === "repair") repairSpecification(job.specification, job.artifact ?? "code", job.owner, job.productiveSeconds);
      else implementSpecification(job.specification, skill, job.key, job.productiveSeconds, interpret(ctx, job));
      job.specificationEdited = true;
    }
    if (phase === "test") checkSpecification(job.specification, "local", job.specification.head, ctx.now, null, job.key);
  }
  return result;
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
export function startBuild(ctx, owner = null, checks = ctx.ci, kind = "pr", ref = null) {
  const seconds = ciSeconds(ctx, checks);
  const quote = { ...checks, attempt: 0, seconds, owner, flakePercent: testFlakePercent(ctx, checks) };
  return ctx.pool ? requestRun(ctx, quote, kind, ref) : { ...quote, start: ctx.now, due: ctx.now + seconds };
}
export function finishAttempt(ctx, ci, key, files, evaluate = null) {
  // Count time beyond one four-minute run, including the full cost of retries.
  ctx.stats.ciDebtSeconds += ci.attempt ? ci.seconds : Math.max(0, ci.seconds - 240);
  const checks = executedChecks(ctx, ci);
  let failure = ci.executionFailure ?? failedStep(checks, files);
  const behavioral = !ci.executionFailure && evaluate?.(checks);
  ci.ranTests = checks.test && failure !== "build";
  if (ci.ranTests) {
    const prefix = ci.kind === "branch" ? "branch" : ci.kind === "group" ? "group" : ci.target != null ? "main" : "pr";
    ctx.stats[`${prefix}Tests`]++;
    if (failure === "test") ctx.stats[`${prefix}TestBreaks`]++;
    else if (behavioral) {
      failure = behavioral;
      ctx.stats[`${prefix}${failure === "flake" ? "Flakes" : "FindingRuns"}`]++;
    } else if (!failure) {
      if (workflowFailure(ctx, ci) || !evaluate && draw(100, ctx.seed, key, "flake", ci.attempt) < ci.flakePercent) {
        ctx.stats[`${prefix}Flakes`]++;
        failure = "flake";
      }
    }
  }
  completeRun(ctx, ci, failure);
  return failure;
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
  let event = job.phase === "verify" && job.draft ? "draft" : "done";
  if (job.phase === "brief") {
    if (job.assisted) startCoding(ctx, job, ctx.items.get(job.target));
    else plan(ctx, job);
    event = job.clarify ? "question" : "ready";
  } else if (job.phase === "ask") {
    if (personal.step(job.response, "done") !== "complete") return;
    delete job.response;
    if (!job.architecture) job.effort = 30 * 60;
    event = "answered";
  } else if (job.phase === "ci") {
    if (job.pushRun ? !job.ciFinished : false) return;
    if (!job.pushRun) job.ciFailure = finishAttempt(ctx, job.ci, job.key, job.files);
    charge(ctx, ctx.now - (job.ci.queuedAt ?? job.ci.start), job);
    if (job.assisted) ctx.items.get(job.target).repair.ciSeconds += job.ci.seconds;
  } else if (inCoding(job)) {
    if (job.phase === "edit" && job.clarify) event = "clarify";
    else {
      if (advanceLocal(ctx, job) !== "complete") return;
      charge(ctx, Infinity, job);
      event = job.pushRun ? "runCI" : "skipCI";
    }
  }
  const result = advanceTask(job, event);
  if (result) return result;
  if (job.phase === "ci") job.ci = ctx.branchRuns.get(job.pushRun);
  job.ready = ctx.now;
  if (!suspended(job)) {
    const profile = STEERING[developer(ctx.config, job.owner).proficiency];
    if (job.phase === "ask") job.response = { phase: personal.start };
    else job.left = profile[job.phase] * 60;
    if (job.phase === "verify" && ctx.config.workTransition) beginTransition(ctx, job, null, "verify");
    if (job.steering) {
      job.steeringRequestedAt = ctx.now;
      const { supervisionLoad, saturated } = supervisionDemand(ctx, job.owner);
      // Reconstruct the excess share of context on the same human clock as steering.
      job.reconstruct = saturated ? Math.ceil(ctx.config.setupMinutes * 60 * (1 - 1 / supervisionLoad)) : 0;
      if (job.phase !== "ask") job.left += job.reconstruct;
    }
    interrupt(ctx, job.owner, job.phase === "ask" ? "question" : "agent", job.phase, job.target,
      (job.phase === "ask" ? profile.answering : profile[job.phase]) * 60);
  }
  ctx.dirty = true;
}

// Only the board owns the clocks. Retargeting a paused trip is not another handoff.
export function beginTransition(ctx, job, host, cause, reroute = false) {
  const { owner } = job;
  const { mode } = transitionPolicy(ctx, job);
  const target = destination(job);
  /** @type {number | false} */
  let route = 0;
  if (host && requiresRoute(ctx, job)) {
    route = host.travel(owner, target, mode);
    if (mode === "instant" && route) {
      host.move(owner, route, route);
      if (!host.arrived(owner, target)) route = false;
    }
  } else if (host && ctx.config.workTransition) host.present(owner, target);
  const decision = workTransition(ctx, job, ctx.previousWork?.get(owner), cause, route);
  if (!decision.eligible) return false;
  if (!reroute) {
    if (decision.exposure === "transit") ctx.reviewStudy.exposure?.("transit");
    if (decision.waitingSeconds) job.waitingLeft = decision.waitingSeconds;
    if (decision.coordinationSeconds) job.coordinationLeft = decision.coordinationSeconds;
    if (ctx.previousWork) {
      ctx.previousWork.set(owner, workIdentity(ctx, job));
      recordTransition(ctx, job, decision);
    }
  }
  return decision.physicalSeconds;
}

// Only positive-time work can settle. Collapse zero-length setup, travel and validation phases.
export function transition(ctx, job, host) {
  if (job.action === "delegate" && ctx.portfolioLease && !ctx.portfolioLease.agentAvailable()) return;
  if (job.parked || coordinationLeft(job) || job.returning) return;
  if (job.returnArrival) {
    if (meeting(ctx, job.owner)) return;
    if (!host.arrived(job.owner, destination(job))) return "route unavailable";
    delete job.returnArrival;
  }
  if (job.left || (job.phase === "ci" && (job.ci.due == null || job.ci.due > ctx.now))) return;
  if (!suspended(job) && (!host.capacity(job.owner) || ctx.minds.get(job.owner)?.until > ctx.now)) return;
  const task = job.response ?? job;
  if (task.phase === "preparing") {
    if (!onDutyFor(ctx, job.owner) || meeting(ctx, job.owner) || attention(ctx, job.owner) !== job) return;
    const travel = beginTransition(ctx, job, host, job.response ? "response" : "assignment");
    if (travel === false) return "route unavailable";
    personal.step(task, "depart");
    job.left = travel;
    if (travel || coordinationLeft(job)) return;
  }
  if (task.phase === "traveling") {
    if (requiresRoute(ctx, job) && !host.arrived(job.owner, destination(job))) return "route unavailable";
    ctx.dirty = true;
    if (job.response) {
      personal.step(task, "answer");
      job.left = STEERING[developer(ctx.config, job.owner).proficiency].answering * 60 + (job.reconstruct ?? 0);
      return;
    }
    advanceTask(job, coding(job.action) ? "code" : "work");
    if (job.left) return;
  }
  if (agentJob(job)) {
    if (job.assisted && job.phase === "edit" && job.units) return;
    return agentPhase(ctx, job);
  }
  if (cognitive(job) && !sufficient(ctx, job)) return;
  if (job.phase === "working" || job.phase === "edit") {
    if (job.units > 0) return;
    if (job.phase === "working") {
      advanceTask(job, "done");
      job.left = job.after;
      if (job.left) return;
    }
  }
  if (inCoding(job) && advanceLocal(ctx, job) !== "complete") return;
  return advanceTask(job, job.draft ? "draft" : job.action === "ready" ? "ready" : "done");
}

const workRate = (ctx, job) => Math.max(1, Math.round((job.speed ?? 100) * (job.assisted ? 1 : ctx.capacity(job.owner))));

function accountDuty(ctx, dt) {
  for (const id of ctx.held) {
    const m = ctx.minds.get(id);
    if (!m) continue;
    const working = availableActor(ctx, id) && onDutyFor(ctx, id);
    if (m.incidentResponse) {
      if (ctx.config.workTransition.mode !== "legacy" && (!working || !ctx.capacity(id) || meeting(ctx, id))) m.until += dt;
      else if (ctx.now + dt >= m.until) delete m.incidentResponse;
      else if (m.incidentResponse.coordinationLeft) m.incidentResponse.coordinationLeft -= dt;
    }
    if (m.securityWork != null) {
      if (!working || !ctx.capacity(id) || meeting(ctx, id)) m.until += dt;
      else if (ctx.now + dt >= m.until) {
        ctx.finishReview(m.securityWork, true);
        delete m.securityWork;
      }
    }
    if (!working) continue;
    m.totals.duty += dt;
    if (m.until > ctx.now || !ctx.capacity(id) || meeting(ctx, id) || ctx.waiting.has(id)) m.totals.blocked += dt;
  }
}

export function idle(ctx, end, host = null) {
  const dt = end - ctx.now;
  if (ctx.previousWork && host) recordPresentation(ctx, host.advancePresentation(ctx.held, dt));
  recordHumanWorkIntervals(ctx, [], [], dt, host);
  accountReviewLedgerInterval(ctx, [], dt, host);
  accountDuty(ctx, dt);
  ctx.now = end;
}

export { observeHumanWorkIntervals } from "./human-accounting.js";

// A projection of the scheduler's selected work, not a second resource ledger.
// Engineering retains its historical meaning: human job time excluding travel.
export function observeScheduledHumanWork(active, projects, dt, ctx = null) {
  const rows = [];
  for (const project of projects) {
    for (const id of [project.owner, project.recipient]) if (id) {
      rows.push({
        id,
        actorId: id,
        project,
        seconds: dt,
        elapsedSeconds: dt,
        travelSeconds: 0,
        engineeringSeconds: 0,
        occupation: "occupied",
        activity: "organizational-work",
        allocatedFraction: 1,
        productiveSeconds: dt,
      });
    }
  }
  for (const job of active) {
    if (suspended(job) || job.waitingLeft) continue;
    const travelSeconds = !coordinationLeft(job) && travelLeft(job) ? dt : 0;
    const activity = classifyJobPrimaryActivity(ctx, job);
    const productiveSeconds = !travelSeconds && !coordinationLeft(job) && (!job.left || (job.action === "delegate" && job.phase === "edit")) ? dt : 0;
    rows.push({
      id: job.owner,
      actorId: job.owner,
      job,
      seconds: dt,
      elapsedSeconds: dt,
      travelSeconds,
      engineeringSeconds: coordinationLeft(job) ? 0 : dt - travelSeconds,
      occupation: "occupied",
      activity,
      allocatedFraction: 1,
      productiveSeconds,
    });
  }
  return rows;
}

export function interval(ctx, end, host) {
  const nextCheck = Math.ceil(ctx.checkService?.nextTime() ?? Infinity);
  const deadline = Math.min(calendarDeadline(ctx), ctx.wake, Math.ceil(ctx.actions?.nextTime() ?? Infinity),
    Math.max(ctx.now + 1, nextCheck));
  let dt = Math.min(end, deadline) - ctx.now;
  if (!ctx.jobs.size && !ctx.meeting && !ctx.org?.projects.length && dt > 0) {
    idle(ctx, ctx.now + dt, host);
    return deadline;
  }
  const active = [], walkers = ctx.meeting?.room?.walkers ?? {};
  const projects = ctx.org?.projects.length ? ctx.org.projects.filter(j =>
    [j.owner, j.recipient].every(id => !id || !ctx.org.actors.get(id).employed ||
      canAdvanceHumanInterval(ctx, id, host.capacity, { allowInvesting: true }))) : [];
  for (const j of projects) dt = Math.min(dt, j.left);
  const arrival = ctx.meeting?.room?.arrival;
  if (arrival > ctx.now) dt = Math.min(dt, arrival - ctx.now);
  for (const left of Object.values(walkers)) dt = Math.min(dt, left);
  for (const job of ctx.jobs.values()) {
    if (job.action === "delegate" && ctx.portfolioLease && !ctx.portfolioLease.agentAvailable()) continue;
    if (job.phase === "ci") {
      if (job.ci.due != null) dt = Math.min(dt, job.ci.due - ctx.now);
      continue;
    }
    if (job.parked || !suspended(job) && (!canAdvanceHumanInterval(ctx, job.owner, host.capacity) || attention(ctx, job.owner) !== job)) continue;
    if (coordinationLeft(job)) {
      dt = Math.min(dt, coordinationLeft(job));
      active.push(job);
      continue;
    }
    if (!job.returning && cognitive(job)) {
      const m = prepare(ctx, job);
      if (!m) { ctx.waiting.add(job.owner); continue; }
      if (!sufficient(ctx, job)) {
        dt = Math.min(dt, focusDeadline(ctx, job, m));
        active.push(job);
        continue;
      }
    }
    active.push(job);
    if (job.returning || job.left) dt = Math.min(dt, job.returning || job.left);
    else dt = Math.min(dt, Math.ceil(job.units / workRate(ctx, job)));
  }
  if (!(dt > 0)) throw new Error("RepoTown: non-advancing playbook clock");
  if (ctx.previousWork) recordPresentation(ctx, host.advancePresentation(ctx.held, dt));
  recordHumanWorkIntervals(ctx, active, projects, dt, host);
  accountReviewLedgerInterval(ctx, active, dt, host);
  accountDuty(ctx, dt);
  if (ctx.config.developerModel && ctx.org) accountSupervision(ctx, active, dt);
  for (const j of projects) {
    j.left -= dt;
    ctx.org.invested += dt * (j.recipient ? 2 : 1);
    for (const row of observeScheduledHumanWork([], [j], dt)) ctx.org.actors.get(row.id).seconds += row.seconds;
    if (!j.left) ctx.dirty = true;
  }
  const m = ctx.meeting;
  if (m?.action === "dinner") {
    if (ctx.now >= m.room.leave - HOUR && ctx.now < m.room.leave) {
      const physical = requiresRoute(ctx, m);
      m.diners = m.diners.filter(id => ctx.held.has(id) && host.capacity(id) && (!physical || host.arrived(id, CAFETERIA)));
    }
  } else if (m) ctx.stats.meetingSeconds += dt * m.people.length;
  // Walks to and from the meeting room take place inside the meeting, so they never delay work.
  for (const [id, left] of Object.entries(walkers)) {
    if (ctx.held.has(id)) {
      host.move(id, dt, left);
      if (ctx.previousWork) recordPresentation(ctx, dt);
    }
    if (left > dt) walkers[id] = left - dt;
    else delete walkers[id];
  }
  for (const job of active) {
    const travel = travelLeft(job);
    const human = ctx.org && observeScheduledHumanWork([job], [], dt)[0];
    if (human) {
      const actor = ctx.org.actors.get(human.id);
      actor.seconds += human.seconds;
      actor.last = ctx.now + dt;
      if (human.engineeringSeconds && actor.developerProfile) {
        const clock = actor.developerProfile.supervision;
        clock.humanSeconds += human.engineeringSeconds;
        if (job.action === "repair") clock.reworkSeconds += human.engineeringSeconds;
      }
    }
    if (coordinationLeft(job)) {
      const key = job.waitingLeft ? "waitingLeft" : "coordinationLeft";
      job[key] -= dt;
      if (!job[key]) delete job[key];
      continue;
    }
    if (!travel && ctx.objective) accountChild(ctx, job, dt);
    if (job.action === "review" && !travel && cognitive(job) && sufficient(ctx, job)) {
      ctx.stats.reviewSeconds += dt;
      job.reviewSeconds = (job.reviewSeconds ?? 0) + dt;
    }
    const p = ctx.items.get(job.target), repair = job.action === "repair" && p.repair;
    if (ctx.adoption && !travel && !suspended(job)) {
      const issue = ctx.model.byId.get(job.target)?.closes || job.target;
      if (ctx.adoption.reports.some(r => r.id === issue && r.effect !== "feature"))
        ctx.adoption.metrics.maintenanceSeconds += dt;
    }
    const recoveryId = job.investigationEpisode === undefined ? p?.recoveryId : job.investigationEpisode;
    if (!travel && recoveryId && ["investigate", "repair", "review"].includes(job.action))
      recordWork(ctx, recoveryId, job.owner, job.assisted && suspended(job) ? "agent" : job.action, dt);
    if (travel) {
      ctx.stats.travelSeconds += dt;
      host.move(job.owner, dt, travel);
      if (job.returning) {
        job.returning -= dt;
        if (!job.returning && ctx.config.workTransition && transitionPolicy(ctx, job).mode === "physical") job.returnArrival = true;
      }
      else job.left -= dt;
    } else if (cognitive(job) && !accumulate(ctx, job, dt)) {
      if (repair) repair.flowSeconds += dt;
    } else if (job.left) {
      if (agentJob(job) && !suspended(job)) {
        ctx.stats.steeringSeconds += dt;
        if (ctx.config.developerModel && ctx.org) {
          const state = ctx.org.actors.get(job.owner).developerProfile.supervision;
          const seconds = Math.min(job.reconstruct ?? 0, dt);
          state.steeringSeconds += dt;
          state.reconstructionSeconds += seconds;
          job.reconstruct = (job.reconstruct ?? 0) - seconds;
          job.steering ??= { brief: 0, ask: 0, verify: 0 };
          job.steering[job.phase] += dt - seconds;
        }
      }
      if (repair) {
        if (["preparing", "brief", "think"].includes(job.phase)) repair.preparationSeconds += dt;
        else repair.verificationSeconds += dt;
      }
      if (job.action === "delegate" && job.phase === "edit") job.productiveSeconds += dt;
      job.left -= dt;
    } else {
      const done = Math.min(job.units, dt * workRate(ctx, job));
      job.productiveSeconds += dt;
      if (repair) {
        workOnFinding(job, p, done);
        repair[job.assisted ? "agentSeconds" : "humanSeconds"] += dt;
        repair.activeMinutes = (repair.agentSeconds + repair.humanSeconds) / 60;
      } else if (job.action === "review") p.repair.reviewSeconds += dt;
      job.units -= done;
    }
  }
  ctx.now += dt;
  if (m?.action === "dinner" && ctx.now === m.room.leave) {
    const together = m.diners.length >= 2;
    const roster = ctx.roster();
    for (const id of m.invited) if (roster.includes(id)) {
      const change = together && m.diners.includes(id) ? 5 : -5;
      ctx.morale.set(id, Math.max(0, Math.min(100, morale(ctx, id) + change)));
    }
    if (together) share(ctx, briefing(ctx, { action: "dinner", sharingPercent: 100 }, m.diners, roster));
    ctx.dirty = true;
  }
}
