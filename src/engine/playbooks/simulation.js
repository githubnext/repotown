import { fail } from "../util.js";
import { childGate, childOf, landChild, objectiveSnapshot, refreshChild, restoreObjective, selectChild, shipObjective, startObjective } from "./objective.js";
import { becameReady, checksAllowMerge, failedStep, validateWorkflowSuite, workflowCI } from "../actions.js";
import { pullStatus, updatePullStatus } from "../model.js";
import { defineQuality } from "../quality.js";
import { readQuote } from "../debt.js";
import { VALUE } from "../economy.js";
import { AVATARS, CAFETERIA, HALL, MAX_ENTITIES, MAX_PEOPLE } from "../catalog.js";
import { ACTIONS, bindings, CHAT_TEMPLATES, compare, definePlaybook, DOMAINS, draw, fields, materialize, MAX_BOOKS, PM_ACTIONS, validateChat, validateRoom, whole } from "./manifest.js";
import { DAY, HOUR, WEEK, competency, developer, domainOf, headOf, localChecks, protectedPull, regionsOf, responsible, settings } from "./settings.js";
import { assigned, attention, awaitingCI, chatRef, cooldownKey, decide, describe, eligible, needsRepair, overflow, pruneReceipts,
  qualifiedStaff, recordVerdict, rememberedClaims, reviewEligibility as reviewOffers, seat, sessions, suspended, targetsHead, threshold } from "./board.js";
import { reviewDispatchCut, reviewerEligibility } from "./review-queue-measurement.js";
import { reviewRequirements } from "./review-requirements.js";
import { byHead, enroll, goal, identity, overlap, projectedReview, validateRoute } from "./review-path.js";
import { cancelRun, grant, H, requestRun, resolveChecks, runnerPool, runnerTotals, runs, same, validatePool } from "./runners.js";
import { recordFailure, recoveryDecision, recoverySnapshot, validateRecovery } from "./recovery.js";
import { enqueue, entryFor, forget, granted, integrate, integration, invalidate, queueWake, recheck, remove, settleGroups, validateQueue } from "./integration.js";
import { attachPipeline, observeProduction, samplePipeline, validatePipeline } from "./pipeline.js";
import { assignment, beginTransition, buildBand, calendar, ciSeconds, DINNER_WALK, finishAttempt, idle, interval, morale, onDuty, onDutyFor, rework, scheduledMeetings, startBuild, testFlakePercent, transition, validTaskPhase } from "./attention.js";
import { coordinationLeft, humanPhase, requiresRoute, travelLeft } from "./work-transition.js";
import { changeHistory, defectLedger, findDefects, known, MINUTE, produce, retire, revise, suites, validateDefects } from "./quality.js";
import { agentJob, coding, copilotPullBody, fork, mergeFiles, pathsOf, validateCoding, validateFiles } from "./coding.js";
import { assignFindings, consequences, publicRepair, repairRow, waitFor, workOnFinding } from "./repairs.js";
import { availableSeconds, calendarFor, overlapSeconds, scheduledSeconds, secondsToUtc, simulationStart, simulationStep, TICKS_PER_SECOND as SCALE } from "./calendar.js";
import { assigneeFor, destination } from "./planning.js";
import { communityState, communitySummary, communityWake, restoreCommunity, stepCommunity } from "./community.js";
import { adoptionSnapshot, incidentReports, population, restorePopulation, stepPopulation } from "./adoption.js";
import { observeUsage, productChanges } from "./product.js";
import { outsideQuestion, outsideWake, stepOutsideReplies, validateOutsideReplies } from "./outside-replies.js";
import { advanceOrganization, availableActor, changeRole, initializeOrganization, organizationSnapshot, participate, syncResidents } from "./organization.js";
import { accepted, expertReviewer, invest, investing, manageProduct, register, settleProjects, steward, trackPaths } from "./organization.js";
import { evidence } from "./reputation.js";
import { landKnowledge, practice, remember } from "./knowledge.js";
import { reviewPaths } from "./decision.js";
import { createCognition } from "./cognition.js";
import { discussionView, communicate, reconsider } from "./deliberation.js";
import { settled } from "./deliberation-governance.js";
import { discussionComment, discussionMetrics, initializeDiscussion, interveneDiscussion, outcome, reviewRelationship, stepDiscussion } from "./deliberation-town.js";
import { connect } from "./relationships.js";
import { accept, cognitive, details as cognition, flowRow, notify, releaseFocus, requestFor, resident, restoreFlow, restoreTask, reviewQueue, service, sufficient } from "./flow.js";
import { ARTIFACTS, DEVELOPMENT, SPEC_ACTIONS, changeRequirement, createSpecification, publicSpecification, runSpecificationActions, runSpecificationTree,
  specificationBlocked, specificationMetrics, validateSpecification, validateSpecificationTree, workSpecification } from "./specification.js";
import { closeReviewRequests, createReviewLedger, recordReviewEvent, recordReviewLifecycle, recordReviewRequest, restoreReviewLedger, reviewLedgerSnapshot, supersedeReviewRequests, syncReviewRequestRequirements } from "./review-ledger.js";
import { nativeLabor, payrollReceipt } from "../economic-accounting.js";
import { cancelTransition, createHumanAccounting, humanAccountingSnapshot, recordCancelledHumanWork, recordHumanBoardBlocker, recordTransition, restoreHumanAccounting } from "./human-accounting.js";
import { canAdvanceHumanInterval, evaluateHumanAvailability, pausedHumanReason, releasePayrollClaim, reservePayrollClaim } from "./resource-claims.js";
import { commitAndPush, gitGraph, mergeGit, publicGit, settleBranchRuns, validateGit } from "./git.js";
import { createArchitecture } from "../software/graph.js";
import { exposure, observeExposure } from "../software/exposure.js";
import { architectureGate, architectureReport, architectureSummary, architectureTelemetry, architectureView, checkArchitecture, externalPlan, factoryQuote,
  mergeArchitecture, packageChanges, restoreArchitecture, submitArchitecture, validatePlan } from "./architecture.js";
import { aiSummary, deliverAI, evaluateOutput, initializeAI, nextAI, observeHead, recordChoice, recordSubmission,
  sampleAI, saveAI, syncAI } from "./ai-metrics.js";
import { applyMergeToTesting, evaluateExploratoryReviewTesting, evaluateTestingOnPRCheck, initializeTesting,
  inspectActorQualityBeliefs, inspectTestingCheck, inspectTestingDefect, inspectTestingEvidence, inspectTestingIncident, interveneTesting, notifyTestingIncident,
  produceTestingDefects, qualitySummary, recordTestingInvestigation, recordTestingTriageAndRepair,
  observeTestingStudy, saveTesting, stepTestingOrganization, testingSnapshot } from "./testing.js";
import {
  recordCompletedDeveloperTask,
  recordDeveloperBeliefEvidence,
  recordDeveloperConfidenceEvidence,
} from "../developer-model.js";

const TRACE = 100, SAVE_VERSION = 8;
const isWork = e => e?.kind === "pull" || e?.kind === "issue";
const isTarget = e => e?.kind === "hall" || isWork(e) && (e.state === "open" || e.state === "draft");
const byOwner = (a, b) => compare(a.owner, b.owner) || compare(a.seat, b.seat);
const visiting = job => job.response && job.response.phase !== "preparing";
const onSite = (ctx, id) => sessions(ctx, id).find(visiting) ?? assigned(ctx, id);
const linked = model => new Set(model.entities.filter(e => e.kind === "pull" && e.state !== "closed" && e.closes).map(e => e.closes));
const booksOf = ctx => [...ctx.books.values()].map(({ manifest, developers, enabled }) => ({ manifest, developers, enabled }));
const activeIds = ctx => [...new Set([...ctx.books.values()].filter(b => b.enabled).flatMap(b => b.developers.map(d => d.id)))].sort();

function compile(host, model, input, people, enabled = true) {
  const manifest = definePlaybook(input);
  const developers = !enabled && Array.isArray(people) && !people.length ? [] : bindings(people);
  return { manifest, developers, enabled, ...materialize(manifest, model, host.intelligence) };
}
function bind(ctx, ...entries) {
  const books = new Map(ctx.books);
  for (const entry of entries) books.set(entry.manifest.id, entry);
  if (books.size > MAX_BOOKS) fail(`At most ${MAX_BOOKS} playbooks per town`);
  return new Map([...books].sort(([a], [b]) => compare(a, b)));
}
function opening(ctx, id) {
  const episode = (ctx.epochs.get(id) ?? 0) + 1;
  ctx.epochs.set(id, episode);
  return episode;
}
function item(ctx, e, initial = false) {
  const episode = opening(ctx, e.id), head = headOf(e);
  const author = e.work?.authorId ?? (AVATARS.includes(e.author) ?
    ctx.model.people.find(person => person.id === e.author)?.id ?? ctx.model.people.filter(person => person.avatar === e.author).map(p => p.id).sort()[0] : null);
  const sponsor = e.work?.sponsor ?? null;
  const domain = domainOf(e), regions = regionsOf(ctx.seed, e, ctx.model.name);
  const result = {
    id: e.id, kind: e.kind, key: JSON.stringify([e.repo || ctx.model.name, e.id, episode, head]), episode, head, opened: ctx.now,
    domain, priority: e.work?.priority ?? "maintenance", regions,
    specification: createSpecification(ctx.config.specifications, e, ctx.seed),
    ...(e.kind === "pull" && { initial, repo: e.repo || ctx.model.name, identity: identity(ctx.model, e),
      ...(!e.repo && ctx.model.repositoryId && { repositoryId: ctx.model.repositoryId }),
      files: e.work?.files ?? fork(ctx.main, domain, regions),
      history: changeHistory(ctx, e.repo || ctx.model.name, domain, regions) }),
    author, sponsor, contributors: [author, sponsor].filter(Boolean), required: e.work?.requiredReviewers ?? ctx.config.requiredReviewers,
    votes: [], reviewers: [], bugs: [], revision: 0, conflicts: 0, extra: 0,
  };
  if (ctx.architecture && e.kind === "pull") Object.assign(result, { architecture: externalPlan(ctx, result) });
  return result;
}
function observeAlert(ctx, p, e) {
  if (e.checks === "failure" && !p.alert) p.alert = { since: ctx.now, episode: opening(ctx, p.id) };
  if (e.checks === "success") delete p.alert;
}
function eligibleFailure(ctx, run) {
  return run?.test && (ctx.config.recovery ? ctx.pool.recovery.episodes[run.episodeId].action === "investigate" : !run.attempt);
}
function investigationRun(ctx, p, serial = undefined) {
  const failures = [p.failedReadyRun, p.failedRun];
  if (serial !== undefined) return failures.find(run => run && run.serial === serial);
  return failures.find(run => eligibleFailure(ctx, run)) ?? (ctx.testing && failures.find(run => run?.testingCheckId));
}
function fresh(host, step, restoring = false) {
  const { model, game } = host;
  let config = game.simulation;
  if (host.history) {
    const { runnerSlots: _slots, mergeQueue: _queue, recovery: _recovery, architecture: _architecture, deliberation: _discussion, testing: _testing, ...base } = config;
    config = settings({ ...base, explain: false, reviewerPolicy: "board", conflictModel: "region", agentReviewRoute: "human", specifications: [] });
  }
  const elapsed = host.frame * step, now = simulationStart(config) + Math.floor(elapsed / SCALE);
  const ctx = {
    model, config, ci: workflowCI(model, "pull_request"), mainCI: null, seed: game.seed ?? model.name, quality: game.quality, suites: suites(config),
    roster: host.roster, actor: host.actor, editing: host.editing, capacity: host.capacity, canSubmit: host.canSubmit, canPlan: host.canPlan, emit: host.emit,
    portfolioLease: host.portfolioLease, finishReview: host.finishReview,
    minds: new Map(), waiting: new Set(), morale: new Map(), ready: host.ready,
    canDelegate: game.features.agents && game.features.sessions, canChat: game.features.clover, now, fraction: elapsed % SCALE,
    books: new Map(), items: new Map(), epochs: new Map(), jobs: new Map(), cooldowns: new Map(), last: new Map(), main: new Map(),
    linked: linked(model), held: new Set(), meeting: null, reports: [], trace: [], dirty: true, wake: Infinity, nextChoice: null, error: null,
    payroll: { period: Math.floor(now / WEEK), issued: config.weeklyCoins, available: config.weeklyCoins, reserved: 0, paid: 0, expired: 0 },
    observingSince: now, merges: [], history: host.history, receipts: [], overlaps: {},
    reviewLedger: createReviewLedger(),
    previousWork: config.workTransition ? new Map() : null,
    humanAccounting: createHumanAccounting(now, { workTransition: config.workTransition }),
    pool: runnerPool(), actions: host.history ? null : host.actions, checkService: host.history ? null : host.checkService,
    integration: config.mergeQueue ? integration() : null,
    outcomes: new Map(), specificationOutcomes: new Map(), specificationMain: new Map(), capacitySeconds: 0,
    branches: new Map(), branchRuns: new Map(), nextCommit: 1, gitMain: "base", gitHistory: [],
    stats: { managedMerges: 0, defectiveMerges: 0, calls: 0, hits: 0, tokenCost: 0, cacheReads: 0, cacheWrites: 0, inputTokens: 0, outputTokens: 0,
      retries: 0, ciDebtSeconds: 0, prTests: 0, prTestBreaks: 0, prFlakes: 0, prFindingRuns: 0,
      mainTests: 0, mainTestBreaks: 0, mainFlakes: 0, mainFindingRuns: 0,
      groupTests: 0, groupTestBreaks: 0, groupFlakes: 0, groupFindingRuns: 0, collisionSeconds: 0, reviewSeconds: 0,
      branchTests: 0, branchTestBreaks: 0, branchFlakes: 0, branchFindingRuns: 0,
      botPosts: 0, botUndeliverable: 0, botDropped: 0, botDeferred: 0, botAccepted: 0, botReadSeconds: 0,
      arrivals: 0, closed: 0, replaced: 0, changes: 0,
      collisions: 0, rerouted: 0, flowBreaks: 0, issuesDelivered: 0, issueLeadSeconds: 0, featuresShipped: 0,
      flowSeconds: 0, steeringSeconds: 0, meetingSeconds: 0, travelSeconds: 0, reviews: 0, repairs: 0, submissions: 0, merges: 0 },
    ledger: defectLedger(), community: communityState(),
  };
  if (config.architecture && !restoring) ctx.architecture = createArchitecture(config.architecture);
  for (const e of model.entities) if (e.kind === "pull" && e.state === "merged" && (!ctx.integration || protectedPull(model, e))) {
    mergeFiles(ctx.main, e.work?.files ?? fork(ctx.main, domainOf(e), regionsOf(ctx.seed, e, model.name)));
  }
  ctx.gitHistory.push({ id: "base", parents: [], by: "RepoTown", at: now, target: model.name,
    files: [...ctx.main.values()], artifacts: null });
  for (const e of model.entities) if (isTarget(e)) {
    const p = item(ctx, e, true);
    ctx.items.set(e.id, p);
    observeAlert(ctx, p, e);
  }
  if (config.objective && !host.history && !restoring) {
    for (const c of config.objective.children) {
      const issue = model.byId.get(c.id);
      if (issue?.kind !== "issue" || !same(issue.work?.regions, c.regions)) fail("Objective child needs matching issue regions");
    }
    ctx.objective = startObjective(config.objective, now);
  }
  initializeAI(ctx);
  if (!restoring) initializeTesting(ctx);
  if (!restoring) initializeOrganization(ctx);
  if (!restoring && config.deliberation) initializeDiscussion(ctx);
  if (!restoring && config.adoption) ctx.adoption = population(ctx);
  return ctx;
}

function policy(ctx, p) {
  if (p.managed) return true;
  if (ctx.model.byId.get(p.id)?.state === "draft") return false;
  for (const book of ctx.books.values()) if (book.enabled && book.rules.some(rule =>
    (["review", "repair"].includes(rule.action.id) || SPEC_ACTIONS.includes(rule.action.id)) &&
    targetsHead(ctx, book, rule, p))) return true;
  return false;
}
function pendingChecks(ctx) {
  for (const p of ctx.items.values()) if (p.kind === "pull" && !p.H && policy(ctx, p)) return true;
  return false;
}
// All heads see the same query results. Publishing one finding at a time would change the
// denominator or threshold halfway through enrollment and make the result depend on row order.
function checkBatch(ctx, preview = false, passedTests = null) {
  const changes = new Map();
  for (const [id, item] of ctx.items) {
    if (item.kind !== "pull" || item.tested && !(item.architecture && !item.H && policy(ctx, item))) continue;
    const e = ctx.model.byId.get(id), ci = workflowCI(ctx.model, "pull_request", e.base || ctx.model.branch.label,
      { activity: item.revision ? "synchronize" : item.openingActivity ?? "opened", changedFiles: e.work?.files?.map(f => f.path) });
    // A workflow can check an imported draft without taking over its review policy.
    const managed = policy(ctx, item);
    if (!managed && !item.readyCI && !item.readyRun && !item.ci && !((item.specification || item.architecture) && ci)) continue;
    const p = preview ? structuredClone(item) : item;
    if (preview) ctx.items.set(id, p);
    if (p.pendingNotice) {
      delete p.pendingNotice;
      if (p.ci) changes.set(id, { checks: "pending" });
    }
    if (ctx.config.recovery) {
      for (const [key, result] of [["ci", "openingResult"], ["readyRun", "readyResult"]]) {
        const run = p[key];
        if (run?.start == null && run?.deadline <= ctx.now) {
          cancelRun(ctx, run, false);
          p[key] = null;
          p[result] = "failure";
          changes.set(id, { checks: p.ci || p.readyRun ? "pending" : "failure" });
        }
      }
      if (changes.has(id) && !p.ci && !p.readyRun) { p.tested = true; continue; }
    }
    // A configured test runs against the patch even without a review playbook.
    const assess = managed || !!p.architecture;
    const initial = assess && p.quality == null;
    const initialHazard = initial && produce(ctx, p, e);
    if (ctx.testing && !preview && p.quality != null) produceTestingDefects(ctx, p);
    if (initial && !preview && ctx.implementationStudy) {
      const traits = ctx.testing?.defects.get(p.key);
      ctx.implementationStudy.assessed({
        target: e.closes, pull: id, quality: p.quality, matched: ctx.implementationStudy.matchDefects,
        ...(initialHazard && { initialHazard }),
        defects: p.bugs.map(({ type, kind, severity, blocking, initialMinutes }, index) => ({
          type, kind, severity, blocking, initialMinutes,
          discoverability: structuredClone(traits?.[index]?.discoverability),
          authorAssumptionFault: traits?.[index]?.authorAssumptionFault,
        })),
      });
    }
    if (p.readyCI) {
      p.openingResult ??= e.checks === "failure" ? "failure" : p.ci ? null : "success";
      p.readyRun = startBuild(ctx, null, { ...p.readyCI, trigger: "ready_for_review" }, "pr", H(p));
      delete p.readyCI;
      changes.set(id, { checks: p.openingResult === "failure" ? "failure" : "pending" });
    }
    if (p.readyRun?.due != null && p.readyRun.due <= ctx.now) {
      const run = p.readyRun;
      let failure = finishAttempt(ctx, run, [p.key, p.head, "ready_for_review"], p.files, p.specification ?
        checks => runSpecificationActions(p.specification, checks, p.head, ctx.now, "ready_for_review", p.files, ctx.seed) : null);
      const workflowFailure = failure;
      if (run.ranTests && ctx.testing && (assess || failure)) {
        failure = evaluateTestingOnPRCheck(ctx, p, run, preview, failure);
      }
      if (!workflowFailure && run.ranTests && assess) {
        if (!ctx.testing) findDefects(ctx, p);
        if (managed && !preview) observeHead(ctx, p);
      }
      if (!workflowFailure && run.ranTests && (failure || checkArchitecture(ctx, p, run) || p.bugs.some(b => b.blocking && b.found === "test"))) {
        failure ??= "test";
        if (failure === "flake") ctx.stats.prFlakes++;
        else ctx.stats.prFindingRuns++;
        ctx.pool.counts.pr.failed++;
        recordFailure(ctx, run, failure);
      }
      if (failure && run.episodeId) p.recoveryId = run.episodeId;
      if (failure === "flake" || failure && run.testingCheckId) p.failedReadyRun = run;
      if (failure && failure !== "flake") p.failedCheck = failure;
      p.readyResult = failure ? "failure" : "success";
      if (!preview) resolveChecks(ctx, run, failure);
      p.readyRun = null;
      const checks = p.ci ? "pending" : p.openingResult === "failure" || failure ? "failure" : "success";
      changes.set(id, { checks });
      if (!p.ci) { p.tested = !p.failedRun && !p.failedReadyRun; continue; }
    }
    p.managed = managed;
    if (managed) {
      const enrolling = !p.H;
      enroll(ctx, p, e);
      if (enrolling) recordReviewRequest(ctx.reviewLedger, ctx, p);
      if (enrolling) ctx.note?.("review", "enrolled", { target: id });
    }
    if (p.readyRun && !p.ci && !p.agentCI) continue;
    const timed = p.ci ?? p.agentCI, suite = timed ?? ci;
    delete p.agentCI;
    if (p.ci) {
      if (p.ci.due == null || ctx.now < p.ci.due) continue;
      const key = p.ci.trigger ? [p.key, p.head, p.ci.trigger] : [p.key, p.head];
      const failure = finishAttempt(ctx, p.ci, key, p.files, p.specification ?
        checks => runSpecificationActions(p.specification, checks, p.head, ctx.now,
          p.revision ? "synchronize" : p.openingActivity ?? "opened", p.files, ctx.seed) : null);
      if (p.repair) p.repair.ciSeconds += p.ci.seconds;
      p.ci = null;
      ctx.note?.("ci", "checked", { target: id, ref: ["run", timed.serial], cause: timed.cause });
      if (ctx.testing && failure && timed.ranTests) {
        evaluateTestingOnPRCheck(ctx, p, timed, preview, failure);
        if (!preview) p.failedRun = timed;
      }
      if (failure === "flake") {
        if (!preview) resolveChecks(ctx, timed, failure);
        if (suite.episodeId) p.recoveryId = suite.episodeId;
        p.openingResult = "failure";
        p.failedRun = suite;
        changes.set(id, { checks: p.readyRun ? "pending" : "failure" });
        continue;
      }
      p.failedCheck = failure;
    } else if (e.checks !== "success") {
      if (e.checks === "failure" && !p.failedRun && !p.failedReadyRun) p.failedCheck = failedStep(suite, p.files);
      if (ci && !e.checks && !p.alert) {
        p.ci = startBuild(ctx, null, ci, "pr", H(p));
        p.ci.cause = ctx.note?.("ci", "queued", { target: id, ref: ["run", p.ci.serial] });
        changes.set(id, { checks: "pending" });
      }
      continue;
    } else p.failedCheck = failedStep(suite, p.files);
    // A supplied green run has already elapsed, but may reveal a modeled finding.
    const tests = !p.failedCheck && (timed ? timed.ranTests : suite?.test);
    let testingFailure = null;
    if (tests && assess) {
      if (ctx.testing) testingFailure = evaluateTestingOnPRCheck(ctx, p, timed ?? suite, preview);
      else findDefects(ctx, p);
      if (managed && !preview) observeHead(ctx, p);
    }
    const behaviorFailure = !timed && suite?.test && p.specification && runSpecificationActions(p.specification, suite, p.head, ctx.now,
      p.revision ? "synchronize" : p.openingActivity ?? "opened", p.files, ctx.seed);
    const finding = testingFailure || tests && (checkArchitecture(ctx, p, suite) || p.bugs.some(b => b.blocking && b.found === "test")) || behaviorFailure;
    if (timed && finding && !p.failedCheck) {
      if (testingFailure === "flake") ctx.stats.prFlakes++;
      else ctx.stats.prFindingRuns++;
      ctx.pool.counts[timed.kind].failed++;
      recordFailure(ctx, timed, testingFailure || "test");
      if (testingFailure) p.failedRun = timed;
    }
    p.openingResult = p.failedCheck || finding ? "failure" : "success";
    if (timed && !preview) resolveChecks(ctx, timed, p.failedCheck || testingFailure || (finding ? "test" : null));
    if (timed?.episodeId && p.openingResult === "failure") p.recoveryId = timed.episodeId;
    const checks = p.readyRun ? "pending" : p.openingResult === "failure" || p.readyResult === "failure" ? "failure" : "success";
    // Report what actually ran, even if the workflow was edited while this head was in CI.
    if (timed?.ranTests && checks === "success") passedTests?.add(id);
    p.tested = !p.readyRun && !p.failedRun && !p.failedReadyRun && (managed || !!p.specification || !!p.architecture);
    if (checks !== e.checks) changes.set(id, { checks });
  }
  return changes;
}
function projectChecks(view) {
  const changes = checkBatch(view, true);
  if (!changes.size) return;
  const byId = new Map(view.model.byId);
  for (const [id, patch] of changes) {
    const e = { ...byId.get(id), ...patch };
    observeAlert(view, view.items.get(id), e);
    byId.set(id, e);
  }
  view.model = { ...view.model, byId, entities: view.model.entities.map(e => byId.get(e.id)) };
  for (const [id, b] of view.books) view.books.set(id, { ...b, ...materialize(b.manifest, view.model) });
}
function approved(p, pull) {
  return pull.state === "open" && p.managed && p.H && same(p.H, H(p)) && p.botState !== "pending" &&
    checksAllowMerge(pull) && !p.extra && !needsRepair(p, pull) && reviewRequirements(p).met;
}
function unavailable(ctx, person, ready) {
  return evaluateHumanAvailability(ctx, person.id, { ready, capacityOf: ctx.capacity }).reason;
}
function clockWake(ctx) {
  if (ctx.nextChoice <= ctx.now) ctx.nextChoice = null;
  ctx.wake = ctx.nextChoice ?? Infinity;
  if (ctx.discussion) {
    const d = ctx.discussion;
    ctx.wake = Math.min(ctx.wake, d.pending[0]?.at ?? Infinity, d.deadline > ctx.now ? d.deadline : Infinity);
  }
  if (ctx.ai) ctx.wake = Math.min(ctx.wake, nextAI(ctx));
  for (const m of ctx.minds.values()) if (m.until > ctx.now) {
    ctx.wake = Math.min(ctx.wake, m.until);
    if (m.incidentResponse?.coordinationLeft) ctx.wake = Math.min(ctx.wake, ctx.now + m.incidentResponse.coordinationLeft);
  }
  if (ctx.mainCI?.due != null) ctx.wake = Math.min(ctx.wake, ctx.mainCI.due);
  for (const run of ctx.branchRuns.values()) if (run.due != null) ctx.wake = Math.min(ctx.wake, run.due);
  if (ctx.integration) queueWake(ctx);
  ctx.wake = Math.min(ctx.wake, communityWake(ctx), outsideWake(ctx));
  if (ctx.org) ctx.wake = Math.min(ctx.wake, (ctx.org.day + 1) * DAY);
  for (const [key, due] of ctx.cooldowns) {
    if (due <= ctx.now) ctx.cooldowns.delete(key);
    else ctx.wake = Math.min(ctx.wake, due);
  }
  ctx.reports = ctx.reports.filter(r => r.expires > ctx.now);
  for (const r of ctx.reports) ctx.wake = Math.min(ctx.wake, r.expires);
  for (const job of ctx.jobs.values()) if (job.broadcast) {
    if (job.broadcast.expires <= ctx.now) delete job.broadcast;
    else ctx.wake = Math.min(ctx.wake, job.broadcast.expires);
  }
  for (const p of ctx.items.values()) {
    if (ctx.config.recovery) for (const run of [p.ci, p.readyRun]) {
      if (run?.attempt && run.start == null)
        ctx.wake = Math.min(ctx.wake, run.notBefore > ctx.now ? run.notBefore : run.deadline);
    }
    if (p.ci?.due != null) ctx.wake = Math.min(ctx.wake, p.ci.due);
    if (p.readyRun?.due != null) ctx.wake = Math.min(ctx.wake, p.readyRun.due);
    if (p.botState === "pending") ctx.wake = Math.min(ctx.wake, p.botDue);
    if (p.offerAt > ctx.now) ctx.wake = Math.min(ctx.wake, p.offerAt);
    const due = p.opened + ctx.config.bonusAfterHours * HOUR;
    if (due > ctx.now) ctx.wake = Math.min(ctx.wake, due);
  }
  for (const book of ctx.books.values()) if (book.enabled) for (const rule of book.rules) {
    if (!rule.repair) continue;
    const { minAgeMinutes, maxAgeMinutes } = rule.repair;
    if (minAgeMinutes == null && maxAgeMinutes == null) continue;
    for (const id of rule.targets.keys()) {
      const p = ctx.items.get(id);
      if (!p) continue;
      const start = p.repair?.requestedAt ?? p.opened;
      for (const age of [minAgeMinutes, maxAgeMinutes == null ? null : maxAgeMinutes + 1]) {
        if (age == null) continue;
        const at = start + age * 60;
        if (at > ctx.now) ctx.wake = Math.min(ctx.wake, at);
      }
    }
  }
}

// A merge is the only collision opportunity for a given pair of open revisions.
function collide(ctx, p, before) {
  const candidates = [...ctx.items.values()].filter(q => q !== p && q.kind === "pull" &&
    before.byId.get(q.id)?.state === "open" && policy(ctx, q)).sort(byHead);
  for (const q of candidates) {
    const result = overlap(ctx, p, q);
    if (!result) continue;
    const { seconds, bucket } = result;
    const totals = ctx.overlaps[bucket] ??= { exposed: 0, hits: 0, seconds: 0 };
    totals.exposed++;
    if (!seconds) continue;
    totals.hits++;
    totals.seconds += seconds;
    ctx.stats.collisionSeconds += seconds;
    q.conflicts++;
    q.extra += seconds;
    ctx.stats.collisions++;
    const job = ctx.jobs.get(seat("review", q.id));
    if (job) rework(job, seconds);
    const entry = ctx.integration && entryFor(ctx.integration, q);
    if (entry) remove(ctx, entry, "conflict");
  }
}

// Where each attendee sat before a briefing and how long their walk to or from the meeting room has left.
function validRoom(room, end) {
  const { leave, seats, walkers } = room;
  return Number.isSafeInteger(leave) && leave <= end && seats && typeof seats === "object" && walkers && typeof walkers === "object" &&
    Object.values(seats).every(s => (s.lot === null || typeof s.lot === "string") && typeof s.sit === "boolean" && typeof s.trip === "boolean") &&
    Object.entries(walkers).every(([id, left]) => Object.hasOwn(seats, id) && Number.isSafeInteger(left) && left > 0);
}

function restore(host, step, input) {
  const saved = structuredClone(input), ctx = fresh(host, step, true);
  if (saved.version !== SAVE_VERSION || saved.repo !== ctx.model.name || saved.step !== step ||
      !Array.isArray(saved.books) || !saved.books.length && !saved.config?.architecture && !saved.config?.deliberation && !saved.config?.testing || saved.books.length > MAX_BOOKS ||
      !(typeof saved.seed === "string" || Number.isFinite(saved.seed))) fail("Incompatible playbook save");
  ctx.config = settings(saved.config);
  if (!same(ctx.config.workTransition, host.game.simulation.workTransition)) fail("Incompatible saved work transition policy");
  ctx.nextCommit = saved.nextCommit;
  ctx.gitHistory = saved.gitHistory;
  ctx.architecture = restoreArchitecture(saved.architecture, ctx.config.architecture, ctx.gitHistory);
  if (!Array.isArray(saved.specificationMain) || saved.specificationMain.length > 128) fail("Invalid saved default branch specifications");
  for (const [issue, row] of saved.specificationMain) {
    if (typeof issue !== "string" || typeof row.id !== "string" || ctx.specificationMain.has(issue)) fail("Invalid saved default branch specification");
    validateSpecification(row.specification);
    if (row.specification.issue !== issue) fail("Invalid saved specification identity");
    ctx.specificationMain.set(issue, row);
  }
  if (!Array.isArray(saved.specificationOutcomes) || saved.specificationOutcomes.length > MAX_ENTITIES)
    fail("Invalid saved specification outcomes");
  for (const [id, row] of saved.specificationOutcomes) {
    if (typeof id !== "string" || ctx.specificationOutcomes.has(id) || !["merged", "closed"].includes(row.state))
      fail("Invalid saved specification outcome");
    validateSpecification(row.specification);
    ctx.specificationOutcomes.set(id, row);
  }
  if (host.history && (ctx.config.mergeQueue || ctx.config.runnerSlots || ctx.config.explain)) fail("Synthetic board cannot resume in history");
  if (host.game.simulation.mergeQueue && !same(ctx.config.mergeQueue, host.game.simulation.mergeQueue)) fail("Incompatible saved merge queue");
  ctx.pool = saved.pool;
  ctx.integration = saved.integration;
  ctx.receipts = saved.receipts;
  ctx.overlaps = saved.overlaps;
  ctx.reviewLedger = restoreReviewLedger(saved.reviewLedger, ctx.model.byId);
  ctx.quality = defineQuality(saved.quality);
  ctx.suites = suites(ctx.config);
  ctx.seed = saved.seed;
  ctx.capacitySeconds = whole(saved.capacitySeconds, 0, Number.MAX_SAFE_INTEGER, "saved capacity");
  if (!Array.isArray(saved.outcomes) || saved.outcomes.length > MAX_ENTITIES ||
      saved.outcomes.some(r => typeof r?.id !== "string" || !["closed", "merged"].includes(r.state) ||
        Object.values(r).some(v => v != null && !["boolean", "number", "string"].includes(typeof v))))
    fail("Invalid saved repair outcomes");
  ctx.outcomes = new Map(saved.outcomes.map(row => [row.id, row]));
  validateFiles(saved.main, null, "saved main");
  ctx.main.clear();
  mergeFiles(ctx.main, saved.main);
  ctx.now = whole(saved.now, 0, Number.MAX_SAFE_INTEGER - WEEK, "saved clock");
  const verdicts = new Set();
  if (!Array.isArray(ctx.receipts) || ctx.receipts.some((r, i) => !Number.isSafeInteger(r.at) ||
      r.at < Math.max(0, ctx.now - WEEK) || r.at > ctx.now || i && r.at < ctx.receipts[i - 1].at ||
      typeof r.owner !== "string" || !Array.isArray(r.H) || r.H.length !== 2 || r.H.some(part => typeof part !== "string") ||
      !Array.isArray(r.paths) || !r.paths.length || r.paths.length > 8 || new Set(r.paths).size !== r.paths.length ||
      r.paths.some(path => typeof path !== "string") || verdicts.add(JSON.stringify([r.owner, r.H])).size !== i + 1))
    fail("Invalid saved reviewer receipts");
  ctx.observingSince = whole(saved.observingSince, 0, ctx.now, "saved observation start");
  ctx.humanAccounting = restoreHumanAccounting(saved.humanAccounting, ctx.now, ctx.observingSince);
  if (!!ctx.config.workTransition !== !!ctx.humanAccounting.transitions) fail("Incompatible saved transition accounting");
  if (!!saved.aiTrust !== !!ctx.config.aiTrust) fail("Missing or unexpected saved AI state");
  initializeAI(ctx, saved.aiTrust);
  if (!!saved.testing !== !!(ctx.config.testing && !ctx.history)) fail("Missing or unexpected saved testing state");
  initializeTesting(ctx, saved.testing);
  if (!Array.isArray(saved.merges) || saved.merges.some(m =>
    !Number.isSafeInteger(m?.time) || m.time < Math.max(ctx.observingSince, ctx.now - WEEK) || m.time > ctx.now ||
    typeof m.repo !== "string" || !DOMAINS.includes(m.domain) || !Array.isArray(m.regions) ||
    !m.regions.length || m.regions.length > 8 || m.regions.some(r => typeof r !== "string"))) fail("Invalid saved merge history");
  ctx.merges = saved.merges;
  ctx.fraction = whole(saved.fraction, 0, SCALE - 1, "saved clock fraction");
  ctx.community = restoreCommunity(saved.community, ctx.now);
  if (ctx.config.adoption || saved.adoption) ctx.adoption = restorePopulation(ctx, saved.adoption);
  if (!!saved.organization !== !!(ctx.config.organization && !ctx.history)) fail("Missing or unexpected organization save");
  initializeOrganization(ctx, saved.organization);
  if (!!saved.discussion !== !!ctx.config.deliberation) fail("Missing or unexpected saved discussion");
  if (saved.discussion) initializeDiscussion(ctx, saved.discussion);
  const outsideRevision = validateOutsideReplies(ctx);
  for (const entry of saved.books) {
    if (ctx.books.has(entry.manifest.id) || typeof entry.enabled !== "boolean") fail("Invalid saved playbook");
    ctx.books = bind(ctx, compile(host, ctx.model, entry.manifest, entry.developers, entry.enabled));
  }
  const open = ctx.items.size;
  for (const field of ["items", "epochs", "cooldowns", "last", "jobs", "branches", "branchRuns"]) {
    if (!Array.isArray(saved[field])) fail(`Invalid saved ${field}`);
    ctx[field] = new Map(saved[field]);
    if (ctx[field].size !== saved[field].length) fail(`Duplicate saved ${field}`);
  }
  const counts = (row, template) => Object.keys(template).every(key => Number.isSafeInteger(row?.[key]) && row[key] >= 0);
  if (!counts(saved.stats, ctx.stats) || !counts(saved.payroll, ctx.payroll)) fail("Invalid saved playbook counters");
  if (!ctx.overlaps || typeof ctx.overlaps !== "object" || Array.isArray(ctx.overlaps)) fail("Invalid saved overlaps");
  const exposures = Object.values(ctx.overlaps);
  if (exposures.some(r => !counts(r, { exposed: 0, hits: 0, seconds: 0 }) || r.hits > r.exposed) ||
      exposures.reduce((sum, r) => sum + r.hits, 0) !== saved.stats.collisions ||
      exposures.reduce((sum, r) => sum + r.seconds, 0) !== saved.stats.collisionSeconds) fail("Invalid saved overlap counts");
  if (saved.stats.defectiveMerges > saved.stats.managedMerges || saved.stats.managedMerges > saved.stats.merges)
    fail("Invalid saved merge counts");
  if (saved.stats.prTestBreaks + saved.stats.prFlakes + saved.stats.prFindingRuns > saved.stats.prTests ||
      saved.stats.retries > saved.stats.prFlakes ||
      saved.stats.mainTestBreaks + saved.stats.mainFlakes + saved.stats.mainFindingRuns > saved.stats.mainTests || saved.stats.mainTests > saved.stats.merges ||
      saved.stats.groupTestBreaks + saved.stats.groupFlakes + saved.stats.groupFindingRuns > saved.stats.groupTests ||
      saved.stats.branchTestBreaks + saved.stats.branchFlakes + saved.stats.branchFindingRuns > saved.stats.branchTests ||
      saved.stats.botAccepted + saved.stats.botDropped + saved.stats.botUndeliverable > saved.stats.botPosts ||
      saved.stats.botReadSeconds !== saved.stats.botAccepted * ctx.config.botReadSeconds)
    fail("Invalid saved test counts");
  for (const [type, fields] of Object.entries(ctx.ledger)) {
    const row = saved.ledger?.[type];
    if (!counts(row, fields) || row.initial + row.regressions !== row.removed + row.escaped + row.pending ||
        row.test + row.review !== row.removed + row.knownPending + row.knownEscaped ||
        row.knownEscaped > row.escaped || row.knownPending > row.pending || row.withdrawn > row.pending || row.knownWithdrawn > row.withdrawn)
      fail(`Invalid saved ${type} ledger`);
  }
  for (const field of ["meeting", "reports", "trace", "payroll", "stats", "ledger", "nextChoice"]) ctx[field] = saved[field];
  if (!Array.isArray(ctx.trace) || ctx.trace.length > TRACE || ctx.trace.some(event =>
    typeof event?.type !== "string" || !Number.isSafeInteger(event.time) || event.time < 0 || event.time > ctx.now ||
    event.type === "enabled" && (!Array.isArray(event.developers) || !event.developers.length ||
      event.developers.length > MAX_PEOPLE || event.developers.some(id => typeof id !== "string"))))
    fail("Invalid saved playbook activity");
  if (open !== ctx.items.size || !Array.isArray(ctx.reports) ||
      ctx.meeting && (!Number.isSafeInteger(ctx.meeting.end) || ctx.meeting.end < ctx.now || !Array.isArray(ctx.meeting.people) ||
        !Array.isArray(ctx.meeting.reports) || ctx.meeting.room && !validRoom(ctx.meeting.room, ctx.meeting.end)) ||
      ctx.nextChoice != null && !Number.isSafeInteger(ctx.nextChoice)) fail("Invalid saved board");
  for (const r of [...ctx.reports, ...(ctx.meeting?.reports ?? [])]) {
    if (!Array.isArray(r.to) || !Array.isArray(r.regions)) fail("Invalid saved briefing");
  }
  const trip = id => !!ctx.meeting?.room?.seats[id]?.trip;
  const validBuild = (ci, finished = false) => ci &&
    (ci.workflows === undefined || validateWorkflowSuite(ci)) &&
    (ci.due == null || Number.isSafeInteger(ci.due) && (finished ? ci.due <= ctx.now : ci.due >= ctx.now)) &&
    (ci.trigger === undefined || ci.trigger === "ready_for_review") &&
    (ci.attempt === 0 || Number.isInteger(ci.attempt) && ci.attempt > 0 && ci.attempt <= (ctx.config.recovery?.maxRetries ?? 1)) &&
    typeof ci.build === "boolean" && typeof ci.test === "boolean" && (ci.test || !ci.flakePercent && !ci.attempt) &&
    Number.isInteger(ci.flakePercent) && ci.flakePercent >= 0 && ci.flakePercent <= 99 &&
    Number.isSafeInteger(ci.seconds) && ci.seconds > 0 && (ci.start == null ? !finished && !("due" in ci) :
      Number.isSafeInteger(ci.start) && ci.start >= 0 && ci.start <= ctx.now && Number.isSafeInteger(ci.due) &&
      (finished ? ci.due <= ctx.now : ci.due >= ctx.now) && (ci.executions || ci.due === ci.start + ci.seconds));
  validateGit(ctx, validBuild);
  if (saved.mainCI != null) {
    const run = saved.mainCI;
    if (!validBuild(run) || run.attempt !== 0 || typeof run.target !== "string") fail("Invalid saved main CI");
    ctx.mainCI = run;
    if (run.specifications) validateSpecificationTree(run.specifications);
  }
  for (const [id, p] of ctx.items) {
    const e = ctx.model.byId.get(id);
    validatePlan(p.architecture, ctx.architecture);
    if (ctx.architecture && p.kind === "pull" && !p.architecture) fail("Missing architecture head");
    if (p.specification) validateSpecification(p.specification);
    if (p.workingSpecification) {
      validateSpecification(p.workingSpecification);
      if (p.kind !== "pull" || p.workingSpecification.issue !== p.specification?.issue) fail("Invalid working specification");
    }
    if (!isTarget(e) || p.id !== id || p.kind !== e.kind || p.head !== headOf(e) ||
        p.domain !== domainOf(e) || p.required !== (e.work?.requiredReviewers ?? ctx.config.requiredReviewers) ||
        !Array.isArray(p.bugs) || p.bugs.some(b => !Object.hasOwn(ctx.ledger, b.type)) || !Array.isArray(p.regions) ||
        !Array.isArray(p.contributors) || !Array.isArray(p.reviewers) || !Array.isArray(p.votes) ||
        new Set(p.votes).size !== p.votes.length || p.votes.some(id => !p.reviewers.includes(id) || p.contributors.includes(id)) ||
        p.readyCI && (p.kind !== "pull" || typeof p.readyCI.build !== "boolean" || typeof p.readyCI.test !== "boolean" || p.tested) ||
        p.readyRun && (p.kind !== "pull" || p.tested || !validBuild(p.readyRun) || p.readyRun.trigger !== "ready_for_review") ||
        p.ci && (!p.managed && !p.specification && !p.architecture && !outsideRevision(p, e) && !p.ci.external && p.ci.trigger !== "ready_for_review" ||
          p.tested || !e.requiredChecks && e.checks !== "pending" || p.ci.target != null || !validBuild(p.ci)) ||
        p.agentCI && (!p.managed || p.tested || p.agentCI.target != null || !validBuild(p.agentCI, true)) ||
        p.failedReadyRun && p.failedReadyRun.trigger !== "ready_for_review" ||
        [p.failedRun, p.failedReadyRun].some(run => run &&
          (!p.managed && !p.specification && !p.architecture && !outsideRevision(p, e) && run.trigger !== "ready_for_review" || p.tested ||
          e.checks !== "failure" && !(e.checks === "pending" && (p.ci || p.readyRun)) || !run.test || run.target != null ||
          !validBuild(run, true)))) fail("Stale saved playbook item");
    if (p.kind === "pull") {
      if ((p.repositoryId ?? p.repo) !== (e.repo || ctx.model.repositoryId || ctx.model.name) ||
          !Number.isSafeInteger(p.opened) || p.opened < 0 || p.opened > ctx.now ||
          !Number.isSafeInteger(p.episode) || p.episode < 1 || !(ctx.epochs.get(id) >= p.episode) ||
          !same(JSON.parse(p.key).slice(0, 3), [p.repo, id, p.episode]) || !same(p.regions, regionsOf(ctx.seed, e, p.repo)) ||
          !p.revision && p.key !== JSON.stringify([p.repo, id, p.episode, p.head])) fail("Invalid saved pull identity");
      validateRoute(ctx, p, e);
      validateDefects(p);
      validateFiles(p.files, pathsOf(p.domain, p.regions), "saved pull");
      if (!Array.isArray(p.history) || p.history.length && p.history.length !== p.regions.length ||
          p.history.some((row, i) => row?.region !== p.regions[i] || !counts(row, { recent: 0, prior: 0 })))
        fail("Invalid saved pull history");
      if (e.work?.files && JSON.stringify(e.work.files) !== JSON.stringify(p.files)) fail("Stale saved branch");
    }
  }
  const people = new Set(host.roster()), busy = new Set(), actors = new Map(saved.actors);
  if (ctx.config.workTransition) {
    if (!Array.isArray(saved.previousWork) || saved.previousWork.length > people.size) fail("Invalid saved work transitions");
    for (const [id, previous] of saved.previousWork) {
      if (!people.has(id) || ctx.previousWork.has(id) || !previous || !Object.hasOwn(ACTIONS, previous.action) ||
          typeof previous.target !== "string" || typeof previous.repository !== "string" ||
          previous.team != null && typeof previous.team !== "string") fail("Invalid previous work identity");
      ctx.previousWork.set(id, previous);
    }
  }
  if (!Array.isArray(saved.morale)) fail("Invalid saved morale");
  for (const [id, value] of saved.morale) {
    if (!people.has(id)) fail("Invalid saved dinner resident");
    ctx.morale.set(id, whole(value, 0, 100, "saved morale"));
  }
  if (ctx.meeting?.action === "dinner" && (!Array.isArray(ctx.meeting.invited) || !Array.isArray(ctx.meeting.diners) ||
      !ctx.meeting.diners.every(id => ctx.meeting.people.includes(id)))) fail("Invalid saved dinner");
  if (typeof saved.dirty !== "boolean" || !Array.isArray(saved.waiting) || new Set(saved.waiting).size !== saved.waiting.length ||
      saved.waiting.some(id => !people.has(id))) fail("Invalid saved decision state");
  ctx.waiting = new Set(saved.waiting);
  ctx.dirty = saved.dirty;
  let held = 0;
  for (const [key, job] of ctx.jobs) {
    if (job.pushRun && job.phase === "ci") {
      const run = ctx.branchRuns.get(job.pushRun);
      if (!run || run.head !== job.pushedHead || run.target !== job.target) fail("Invalid saved agent push run");
      job.ci = run;
    }
    if (job.specification) validateSpecification(job.specification);
    if (job.development !== undefined && !DEVELOPMENT.includes(job.development) ||
        job.artifact !== undefined && !ARTIFACTS.includes(job.artifact) ||
        job.specificationEdited !== undefined && typeof job.specificationEdited !== "boolean")
      fail("Invalid saved specification claim");
    if (job.debtPlan) readQuote(job.debtPlan);
    validatePlan(job.architecture, ctx.architecture);
    if (job.action === "chat") validateChat(job.template);
    const p = ctx.items.get(job.target);
    if (!people.has(job.owner) || !actors.has(job.owner) || !p || p.head !== job.head || key !== job.seat ||
        !Object.hasOwn(ACTIONS, job.action) || key !== seat(job.action, job.target) || !validTaskPhase(job) ||
        job.draft !== undefined && (job.draft !== true || !["code", "delegate"].includes(job.action)) ||
        job.action === "ready" && ctx.model.byId.get(job.target).state !== "draft" ||
        !ctx.books.has(job.rule.split("/")[0]) ||
        !Array.isArray(job.key) || job.phase === "ci" && !job.ci ||
        job.ci && ((!job.pushRun && job.ci.target != null) || job.ci.attempt ||
          !validBuild(job.ci, job.phase === "verify")) ||
        job.ciFailure != null && (!job.ci || job.phase !== "verify" || !["build", "test", "flake", "execution", "cancelled"].includes(job.ciFailure)) ||
        job.returning != null && (job.action === "delegate" || !Number.isSafeInteger(job.returning) || job.returning < 0 ||
          !ctx.config.workTransition?.secondsPerTile && job.returning > HOUR) ||
        visiting(job) && attention(ctx, job.owner) !== job ||
        travelLeft(job) && onSite(ctx, job.owner) === job && actors.get(job.owner).walk?.target !== destination(job) && !trip(job.owner) ||
        job.response?.phase === "answering" && requiresRoute(ctx, job) && !ctx.meeting?.room?.seats[job.owner] && actors.get(job.owner).lot !== job.target)
      fail("Invalid saved playbook claim");
    if ("coordinationLeft" in job || "waitingLeft" in job) {
      const minutes = ctx.config.workTransition?.minutes;
      if (!minutes || suspended(job)) fail("Invalid saved work transition");
      const { waiting = 0, incidentEscalation: _incident, ...effort } = minutes;
      if ("waitingLeft" in job) whole(job.waitingLeft, 1, waiting * 60, "saved waitingLeft");
      if ("coordinationLeft" in job)
        whole(job.coordinationLeft, 1, Object.values(effort).reduce((n, v) => n + v, 0) * 60, "saved coordinationLeft");
    }
    if (job.broadcast !== undefined) {
      fields(job.broadcast, ["to", "expires"], "saved claim broadcast");
      const { to, expires } = job.broadcast;
      if (!isWork(p) || ctx.model.byId.get(p.id).repo || !Array.isArray(to) || !to.length || to.length >= MAX_PEOPLE || new Set(to).size !== to.length ||
          to.some(id => id === job.owner || !people.has(id)) || !Number.isSafeInteger(expires) ||
          expires < ctx.now || expires > ctx.now + 60 * ctx.config.claimTtlMinutes) fail("Invalid saved claim broadcast");
      if (!ctx.canChat) delete job.broadcast;
    }
    if (coding(job.action) || agentJob(job)) {
      const checks = agentJob(job) ? "test" : localChecks(ctx.config, developer(ctx.config, job.owner));
      if (job.localChecks !== checks || job.after !== (checks === "test" ? 0 : ctx.config.manualMinutes * 60))
        fail("Invalid saved local checks");
    }
    if (coding(job.action) || job.action === "delegate" && job.phase !== "brief") validateCoding(job, p);
    if ((coding(job.action) || agentJob(job)) && job.phase !== "brief") validateCoding(job, p);
    if (job.action === "repair") {
      if (job.rebaseTargets !== undefined || job.rebaseArchitecture !== undefined) {
        if (!Number.isSafeInteger(job.rebaseArchitecture) || !(job.rebaseArchitecture > p.architecture?.basedOn) ||
            !(job.rebaseArchitecture <= p.architecture.stale) || !Array.isArray(job.rebaseTargets) || !job.rebaseTargets.length ||
            new Set(job.rebaseTargets).size !== job.rebaseTargets.length ||
            job.rebaseTargets.some(id => !p.architecture.invalidated.includes(id)) ||
            job.rebaseArchitecture === p.architecture.stale && !same(job.rebaseTargets, p.architecture.invalidated))
          fail("Invalid saved architecture repair assignment");
      }
      if (!p.repair || !Array.isArray(job.findings) || new Set(job.findings).size !== job.findings.length ||
          !Array.isArray(job.findingIndexes) || job.findingIndexes.length !== job.findings.length ||
          job.findings.some((id, i) => {
            const b = p.bugs[job.findingIndexes[i]];
            return !b?.found || !b.assigned || b.id !== id;
          }) ||
          !Number.isFinite(job.speed) || job.speed < 1 || job.speed > 1000) fail("Invalid saved repair assignment");
      whole(job.cursor, 0, job.findings.length, "saved repair cursor");
      const remaining = job.findingIndexes.map(index => p.bugs[index].units);
      if (!Number.isSafeInteger(job.units) || remaining.some((units, i) => (i < job.cursor) !== (units === 0)) ||
          remaining.reduce((n, units) => n + units, 0) > job.units)
        fail("Missing saved repair workload");
    }
    restoreTask(ctx, job);
    if (job.parked) {
      if (agentJob(job) || ![...ctx.jobs.values()].some(other => other.owner === job.owner && !other.parked && !agentJob(other) &&
        (coding(job.action) && other.action === "review" || ["code", "review"].includes(job.action) && other.action === "repair")) ||
        [...ctx.jobs.values()].filter(other => other.owner === job.owner && other.parked).length !== 1) fail("Invalid suspended assignment");
    } else if (!agentJob(job)) {
      if (busy.has(job.owner) || coding(job.action) && awaitingCI(ctx, job.owner) && !job.resumed) fail("Duplicate saved assignment");
      busy.add(job.owner);
    }
    for (const name of ["units", "left", "ready", "effort", "after", "productiveSeconds"]) whole(job[name], 0, Number.MAX_SAFE_INTEGER, `saved ${name}`);
    held += whole(job.pay, 0, 200, "reserved coins");
  }
  restoreFlow(ctx, people, saved.minds);
  restoreObjective(ctx, saved.objective);
  validateQueue(ctx, validBuild);
  validatePool(ctx);
  validateRecovery(ctx, runs(ctx));
  validatePipeline(ctx, saved.explanation);
  for (const a of saved.work?.adoptions ?? []) if (a.authorized && (!ctx.integration ||
      ctx.model.byId.get(a.target)?.state !== "merged" && (!ctx.items.has(a.target) || !same(a.authorized, H(ctx.items.get(a.target))))))
    fail("Invalid saved adoption head");
  const { issued, reserved, available, paid, expired } = ctx.payroll;
  if (held !== reserved || issued !== reserved + available + paid + expired || ctx.jobs.size > MAX_PEOPLE * 10 ||
      ctx.items.size > MAX_ENTITIES) fail("Invalid saved playbook ledger");
  if (actors.size !== saved.actors.length) fail("Duplicate saved developer");
  for (const [id, actor] of actors) {
    if (!people.has(id) || sessions(ctx, id).length > developer(ctx.config, id).sessionLimit) fail("Invalid saved developer");
    host.restore(id, actor);
    ctx.held.add(id);
  }
  host.resumeWork(saved.work);
  if (!saved.work.actions && ctx.actions) grant(ctx, granted);
  if (!ctx.dirty) clockWake(ctx);
  return ctx;
}

/** One local board per world. There is no polling timer or shared RNG stream. */
export function createPlaybooks(host, saved) {
  const step = simulationStep(host.game.step);
  // Operator diagnostics are pulled from here, never emitted: world events reach NPC scripts.
  let reviewDispatches = null, lastReviewDispatch = null, reviewDispatchContext = null;
  let reviewStudy = null;
  // Until the first assignment, store only declarations. Designing a playbook must not
  // start the simulation clock, open failure episodes or change the next decision.
  const unassigned = new Map();
  if (saved?.unassigned !== undefined) {
    fields(saved, ["version", "repo", "unassigned"], "playbook save");
    if (saved.version !== 1 || saved.repo !== host.model.name || !Array.isArray(saved.unassigned) ||
        !saved.unassigned.length || saved.unassigned.length > MAX_BOOKS) fail("Incompatible playbook save");
    for (const input of saved.unassigned) {
      const book = definePlaybook(input);
      if (unassigned.has(book.id)) fail("Duplicate saved playbook");
      unassigned.set(book.id, book);
    }
  }
  let ctx = saved == null || unassigned.size ? null : restore(host, step, saved), version = 0, catalogVersion = 0;
  if (!ctx && (host.game.simulation.architecture || host.game.simulation.deliberation || host.game.simulation.testing) && !host.history) ctx = fresh(host, step);
  const advisor = host.cognition ? createCognition(host.cognition, () => ctx) : null;
  if (ctx && advisor) {
    ctx.advisor = advisor;
    advisor.notify("restored");
  }
  const pinHead = id => {
    const p = ctx?.items.get(id);
    return p?.kind === "pull" ? { id, H: H(p), humanGoal: reviewRequirements(p).required } : null;
  };
  const exempt = p => p?.managed && p.humanGoal === 0 && same(p.H, H(p));
  function queueReady(p) {
    if (host.portfolioLease && !host.portfolioLease.canLand(p)) return false;
    if (architectureGate(ctx, p)) return false;
    if (ctx.objective && !childGate(ctx, p)) return false;
    const e = ctx.model.byId.get(p.id);
    return protectedPull(ctx.model, e) && pullStatus(e, !!e.stack.blockingPR, exempt(p)).ready && host.canLand([p.id]) &&
      (!policy(ctx, p) || approved(p, e)) && !host.awaitsAdoption(p.id, H(p));
  }
  function queueStatus(id) {
    const p = ctx?.items.get(id);
    if (!p) return { H: null, ready: false, queued: false, position: null, reason: "Waiting for playbook assignment" };
    const s = ctx.integration, entry = entryFor(s, p), position = s.queue.indexOf(entry) + 1;
    const g = s.groups[position - 1], reason = g?.phase === "missing" ? "Missing merge_group checks" :
      entry ? g?.phase ?? "Waiting for build credit" : s.latches.find(l => same(l.H, H(p)))?.reason ?? null;
    return { H: H(p), ready: !!queueReady(p), queued: !!entry, position: position || null, reason };
  }
  function command(id, head, by, explicit, drop = false) {
    const p = ctx?.items.get(id);
    if (!ctx?.integration || p?.kind !== "pull" || !same(H(p), head) || typeof by !== "string" || by.length > 120) return false;
    const entry = entryFor(ctx.integration, p);
    if (drop) {
      if (!entry) return false;
      remove(ctx, entry, "manual", by);
    } else {
      if (!queueReady(p)) return false;
      if (entry) return true;
      if (!enqueue(ctx, p, by, explicit)) return false;
    }
    version++;
    samplePipeline(ctx);
    return true;
  }
  function refreshGate(p) {
    const e = ctx.model.byId.get(p.id);
    if (e?.kind !== "pull" || e.state !== "open") return;
    const status = pullStatus(e, !!e.stack.blockingPR, exempt(p));
    if (policy(ctx, p) && !approved(p, e) || ctx.objective && !childGate(ctx, p) || architectureGate(ctx, p)) status.ready = false;
    if (status.ready !== e.stack.ready || status.blocked !== e.stack.blocked) {
      updatePullStatus(ctx.model, e, status);
      host.gateChanged();
    }
  }
  if (ctx) {
    for (const p of ctx.items.values()) if (p.managed) refreshGate(p);
    attachPipeline(ctx, host);
  }
  function current() {
    if (ctx) return ctx;
    const view = fresh(host, step);
    if (reviewStudy) view.reviewStudy = reviewStudy;
    view.advisor = advisor;
    for (const book of unassigned.values()) view.books.set(book.id, compile(host, host.model, book, [], false));
    return view;
  }
  const ready = id => host.capacity(id) > 0 && (ctx?.held.has(id) || host.ready(id));
  function record(type, detail, attribution = {}) {
    if (advisor && ["claimed", "completed", "cancelled", "enabled", "disabled", "organization", "suspended"].includes(type))
      advisor.notify(type === "claimed" ? "workload" : detail.action === "depart" ? "departure" : type);
    const event = { time: ctx.now, ...detail };
    if (host.skills && ["completed", "cancelled", "checks", "merged", "suspended"].includes(type))
      host.skills.event(type, event);
    ctx.trace.push({ type, ...event });
    if (ctx.trace.length > TRACE) ctx.trace.shift();
    host.emit(`playbook:${type}`, { ...structuredClone(event), ...attribution });
    version++;
  }
  // A detour replaces the actor's route, not their personal claim or remaining work.
  function resumePersonal(id) {
    const job = assigned(ctx, id);
    if (!job || job.phase === "preparing") return;
    if (coordinationLeft(job)) return;
    const seat = ctx.meeting?.room?.seats[id];
    if (seat && requiresRoute(ctx, job)) {
      seat.trip = true;
      if (!travelLeft(job)) seat.resume = true;
      return;
    }
    const travel = beginTransition(ctx, job, host, "return", !!travelLeft(job));
    if (travel === false) release(job, "route unavailable", false);
    else if (!travelLeft(job)) job.returning = travel;
  }
  function release(job, result, valid) {
    const walking = travelLeft(job) && onSite(ctx, job.owner) === job;
    if (!ctx.jobs.delete(job.seat)) return;
    if (job.phase === "ci" && !job.pushRun) cancelRun(ctx, job.ci);
    const { payroll, now } = ctx, { owner, target, action, rule, pay } = job;
    if (!valid && action === "review") ctx.reviewStudy?.reviewCancelled?.({ actorId: owner, pull: target, head: job.head, at: now });
    releaseFocus(ctx, job, valid);
    releasePayrollClaim(payroll, job, valid, ctx.jobs);
    if (!valid) recordCancelledHumanWork(ctx.humanAccounting, job);
    if (job.cooldown) ctx.cooldowns.set(cooldownKey(rule, target), now + job.cooldown * 60);
    const p = ctx.items.get(target);
    const profile = ctx.org?.actors.get(owner)?.developerProfile;
    if (profile && agentJob(job)) profile.supervision[valid ? "completed" : "abandoned"]++;
    if (valid) {
      participate(ctx, owner, action);
      if (ctx.config.developerModel && action === "review" && result === "Changes requested" && p) {
        if (p.author && p.author !== owner && !p.identity?.engine) {
          const authorProfile = ctx.org?.actors.get(p.author)?.developerProfile;
          if (authorProfile) {
            recordDeveloperConfidenceEvidence(authorProfile, {
              id: `${p.id}:r${p.revision ?? 0}:review:${owner}`,
              at: now,
              outcome: "review-rejection",
              strength: 0.25,
            });
            recordDeveloperBeliefEvidence(authorProfile, {
              id: `${p.id}:r${p.revision ?? 0}:policy-reject:${owner}`,
              at: now,
              evidenceType: "policy-rejection",
              strength: 0.35,
            });
          }
        } else if (p.identity?.engine && p.sponsor && p.sponsor !== owner) {
          const sponsorProfile = ctx.org?.actors.get(p.sponsor)?.developerProfile;
          if (sponsorProfile) {
            recordDeveloperBeliefEvidence(sponsorProfile, {
              id: `${p.id}:r${p.revision ?? 0}:policy-reject:${owner}`,
              at: now,
              evidenceType: "policy-rejection",
              strength: 0.35,
            });
          }
        }
      }
      const task = action === "review" || action === "reviewSpec" ? "review" :
        action === "explore" || action === "checkBehavior" ? "recognition" :
          action === "writeTests" || action === "stabilizeTests" ? "test-design" :
            action === "investigate" ? "investigation" :
              SPEC_ACTIONS.includes(action) ? "specification" :
                action === "repair" ? "correction" :
                  action === "code" || action === "delegate" ? "implementation" : null;
      const role = action === "review" || action === "reviewSpec" ? "reviewer" :
        action === "explore" || action === "checkBehavior" ? "verifier" :
          action === "investigate" ? "investigator" :
            action === "repair" ? "fixer" :
              action === "delegate" ? "sponsor" :
                action === "code" || action === "writeTests" || action === "stabilizeTests" || SPEC_ACTIONS.includes(action)
                  ? (agentJob(job) ? "sponsor" : "implementer")
                  : "author";
      const workKey = `job:${job.seat}:${owner}:r${p?.revision ?? 0}:${now}`;
      if (ctx.config.developerModel && profile && task) {
        const strategy = agentJob(job) ? developer(ctx.config, owner).interactionStrategy ?? "delegator" : "manual";
        const feedback = p?.failedCheck ? 0.8 :
          result === "Changes requested" ? 0.75 :
            result === "Approved" ? 0.65 : 0.45;
        const challenge = Math.min(1, 0.3 + (p?.revision ? 0.2 : 0) + (p?.regions?.length ?? 0) * 0.05);
        recordCompletedDeveloperTask(profile, {
          task,
          strategy,
          effortSeconds: job.productiveSeconds ?? 0,
          steering: agentJob(job) ? job.steering ?? { brief: 0, ask: 0, verify: 0 } : undefined,
          feedback,
          challenge,
          at: now,
          role,
          workKey,
          context: p ? {
            target: p.id,
            domain: p.domain ?? "unknown",
            components: p.regions ?? [],
            revision: p.revision ?? 0,
          } : undefined,
          evidence: p ? {
            action,
            outcome: String(result ?? ""),
            revision: p.revision ?? 0,
          } : undefined,
        });
      }
      if (["review", "repair", "investigate", "writeTests", "explore"].includes(action))
        practice(ctx, owner, p, action === "review" ? .65 : 1, "resident", workKey);
    }
    if (ctx.ai && valid) {
      if (action === "review" && p?.identity?.engine) ctx.ai.verificationPayroll += pay;
      if (action === "repair") ctx.ai.reworkPayroll += pay;
    }
    if (action === "investigate" && p?.alert) p.alert.outcome = result;
    if (walking && !ctx.meeting?.room?.seats[owner]) host.stop(owner);
    if (visiting(job) && host.roster().includes(owner)) resumePersonal(owner);
    if (action === "review" || action === "repair" && !job.assisted) {
      const parked = [...ctx.jobs.values()].find(j => j.owner === owner && j.parked);
      if (parked) {
        delete parked.parked;
        if (parked.action === "review")
          recordReviewLifecycle(ctx.reviewLedger, ctx, ctx.items.get(parked.target), "resumed", { job: parked });
        host.skills?.event("resumed", { time: now, owner, target: parked.target });
        if (action === "repair") parked.resumed = true;
        if (host.roster().includes(owner) && !sessions(ctx, owner).some(visiting)) resumePersonal(owner);
      }
    }
    const previous = ctx.last.get(owner);
    const last = { owner, action, rule, target, result, ...(job.head && { head: job.head }),
      ...(host.skills && valid && { publishedHead: p?.head ?? null, handoff: job.handoff ?? null }),
      time: now, pay: valid ? pay : 0, earned: (previous?.earned ?? 0) + (valid ? pay : 0),
      ...(action === "review" && { reviewSeconds: job.reviewSeconds ?? 0 }),
      ...(valid && job.reviewTiming && { reviewTiming: { ...job.reviewTiming, responded: now } }) };
    ctx.last.set(owner, last);
    ctx.note?.("rule", valid ? "completed" : "cancelled", { actor: owner, target, rule, cause: job.cause });
    record(valid ? "completed" : "cancelled", last, {
      ...host.study?.skillSignals && valid && { publishedHead: p?.head ?? null },
      ...pay && { transaction: payrollReceipt(ctx.model.name, job, valid ? "settled" : "released", now) },
    });
    if (valid && action === "chat") host.say(owner, result);
    ctx.dirty = true;
  }
  function cancel(id, reason) {
    for (const job of ctx.jobs.values()) if (job.target === id) release(job, reason, false);
  }

  // Called at mutation boundaries, not on the next render: green followed by red is a new episode even in one tick.
  function observe(before, model, landing) {
    if (!ctx) return;
    const changedRepository = (before.repositoryId ?? before.name) !== (model.repositoryId ?? model.name);
    if (changedRepository) ctx.seed = host.game.seed ?? model.name;
    ctx.model = model;
    if (ctx.discussion && changedRepository) {
      delete ctx.discussion;
      const { deliberation: _removed, ...config } = ctx.config;
      ctx.config = config;
    }
    if (ctx.architecture && changedRepository) ctx.architecture = createArchitecture(ctx.config.architecture);
    if (ctx.adoption) {
      if (changedRepository) ctx.adoption = population(ctx);
      else productChanges(ctx, before, host.production);
    }
    const s = ctx.integration;
    if (s && !landing) {
      const workflows = m => m.entities.filter(e => e.kind === "run" &&
        e.workflow.on.some(t => t === "pull_request" || t === "merge_group")).map(e => [e.id, e.workflow]);
      if (changedRepository || before.branch.label !== model.branch.label ||
          before.branch.townbyte?.main !== model.branch.townbyte?.main || !same(before.branch.files, model.branch.files)) {
        s.baseVersion++;
        invalidate(ctx, 0, "base changed");
      } else if (!same(workflows(before), workflows(model)) || !same(before.requiredChecks, model.requiredChecks) ||
          !same(before.branch.requiredChecks, model.branch.requiredChecks)) invalidate(ctx, 0, "workflow changed");
    }
    for (const e of model.entities) if (e.kind === "feature" && e.state === "shipped" && before.byId.get(e.id)?.state !== "shipped")
      ctx.stats.featuresShipped++;
    const ci = workflowCI(model, "pull_request");
    if (ci?.build !== ctx.ci?.build || ci?.test !== ctx.ci?.test) ctx.dirty = true;
    ctx.ci = ci;
    const ids = new Set([...(landing ?? []), ...[...before.entities, ...model.entities].filter(e => isWork(e) || e.kind === "hall").map(e => e.id)]);
    const people = new Set(host.roster());
    if (advisor && before.people !== model.people) {
      if (before.people.some(person => !model.byId.has(person.id))) advisor.notify("departure");
      else if (model.people.some(person => !before.byId.has(person.id))) advisor.notify("team");
    }
    if (changedRepository && ctx.org) {
      ctx.community = communityState();
      initializeOrganization(ctx, undefined, []);
    } else if (before.people !== model.people) syncResidents(ctx, before.people);
    syncAI(ctx);
    for (const id of ctx.morale.keys()) if (!people.has(id)) ctx.morale.delete(id);
    if (ctx.previousWork) for (const id of ctx.previousWork.keys()) if (!people.has(id)) ctx.previousWork.delete(id);
    for (const id of ctx.minds.keys()) if (!people.has(id)) {
      const m = ctx.minds.get(id);
      if (m.incidentResponse) cancelTransition(ctx.humanAccounting, m.incidentResponse);
      for (const job of [m, ...m.pending]) if (job.securityWork != null) ctx.finishReview(job.securityWork, false);
      ctx.minds.delete(id);
      ctx.waiting.delete(id);
    }
    for (const id of ctx.held) if (!people.has(id) || before.byId.get(id)?.script !== model.byId.get(id)?.script) {
      for (const job of ctx.jobs.values()) if (job.owner === id) release(job, "Developer unavailable", false);
      ctx.held.delete(id);
    }
    for (const id of ids) {
      const old = before.byId.get(id), e = model.byId.get(id);
      if (!changedRepository && old && e && old.kind === e.kind && old.state === e.state &&
          old.checks === e.checks && old.requireCI === e.requireCI && old.stack?.ciBlocked === e.stack?.ciBlocked &&
          JSON.stringify(old.requiredChecks) === JSON.stringify(e.requiredChecks) &&
          old.mergeSha === e.mergeSha && old.review === e.review && old.author === e.author && old.assignee === e.assignee &&
          old.closes === e.closes && old.size === e.size && old.repo === e.repo && old.branch === e.branch &&
          old.base === e.base && old.sourceMerge?.head === e.sourceMerge?.head && old.sourceMerge?.base === e.sourceMerge?.base &&
          old.stack?.blockingPR === e.stack?.blockingPR &&
          JSON.stringify(old.reviewers) === JSON.stringify(e.reviewers) &&
          JSON.stringify(old.related) === JSON.stringify(e.related) &&
          JSON.stringify(old.work) === JSON.stringify(e.work) &&
          JSON.stringify(old.debtMetrics) === JSON.stringify(e.debtMetrics) &&
          (!host.intelligence && !advisor || old.label === e.label && old.body === e.body && JSON.stringify(old.labels) === JSON.stringify(e.labels))) continue;
      advisor?.notify(e?.checks === "failure" ? "CI failure" : `${e?.kind ?? old?.kind} ${old ? "updated" : "created"}`, id);
      ctx.dirty = true;
      for (const book of ctx.books.values()) book.update(id, e);
      let p = ctx.items.get(id);
      if (!isTarget(e)) {
        if (p?.specification && p.kind === "pull") {
          ctx.specificationOutcomes.set(id, { state: e?.state === "merged" ? "merged" : "closed", specification: p.specification });
          if (ctx.specificationOutcomes.size > MAX_ENTITIES) ctx.specificationOutcomes.delete(ctx.specificationOutcomes.keys().next().value);
        }
        if (p?.repair) {
          ctx.outcomes.set(id, repairRow(ctx, p, e?.state === "merged" ? "merged" : "closed"));
          if (ctx.outcomes.size > MAX_ENTITIES) ctx.outcomes.delete(ctx.outcomes.keys().next().value);
        }
        if (p?.kind === "issue" && e?.state === "closed" && ctx.linked.has(id)) {
          ctx.stats.issuesDelivered++;
          ctx.stats.issueLeadSeconds += ctx.now - p.opened;
        }
        if (p) {
          if (e?.state === "merged") evaluateOutput(ctx, p, true, "merge");
          if (p.kind === "pull")
            closeReviewRequests(ctx.reviewLedger, ctx, id, { withdrawn: e?.state !== "merged" });
          forget(ctx, p);
          cancelRun(ctx, p.ci);
          cancelRun(ctx, p.readyRun);
          retire(ctx, p, e?.state === "merged");
          if (ctx.testing && p.kind === "pull") applyMergeToTesting(ctx, p, e?.state === "merged");
          if (p.kind === "pull" && e?.state !== "merged") host.revoke(id);
        }
        if (old?.kind === "pull" && (old.state === "open" || old.state === "draft") &&
            e?.kind === "pull" && e.state === "closed") {
          ctx.stats.closed++;
          record("closed", { target: id, ...(p && { H: H(p) }), reason: e.work?.closeReason ?? "unknown" });
        }
        if (p && e?.state === "merged") {
          if (ctx.config.developerModel && ctx.org && p.kind === "pull") {
            ctx.org.escapedSeverity = (ctx.org.escapedSeverity ?? 0) + p.bugs.reduce((n, b) => n + b.severity, 0);
          }
          if (ctx.org && p.kind === "pull") {
            const author = p.author ?? p.sponsor;
            participate(ctx, author, "merged");
            landKnowledge(ctx, p);
            accepted(ctx, p);
            if (availableActor(ctx, author)) for (const reviewer of p.votes)
              connect(ctx, author, reviewer, p.domain, "accepted");
          }
          if (ctx.objective && p.kind === "pull") landChild(ctx, p, e);
          if (p.kind === "pull" && (!s || protectedPull(model, e))) {
            ctx.actions?.merged();
            if (s && !landing) {
              s.baseVersion++;
              invalidate(ctx, 0, "external merge");
            }
            ctx.merges = ctx.merges.filter(m => m.time >= ctx.now - WEEK);
            ctx.merges.push({ time: ctx.now, repo: old.repo || before.name, domain: p.domain, regions: p.regions });
            const head = `push:${ctx.stats.merges + 1}`;
            mergeArchitecture(ctx, p, head);
            if (ctx.discussion) outcome(ctx, p, e);
            mergeGit(ctx, p, e.work?.files ?? p.files, head);
            if (p.specification) ctx.specificationMain.set(p.specification.issue, { id, specification: structuredClone(p.specification) });
            for (const row of ctx.specificationMain.values()) row.specification.head = head;
            const push = !host.history && workflowCI(model, "push", model.branch.label, { changedFiles: e.work?.files?.map(f => f.path) });
            // Only the latest merged head can update Town Hall.
            if (!landing || id === landing.at(-1)) {
              cancelRun(ctx, ctx.mainCI);
              ctx.mainCI = push ? { ...startBuild(ctx, null, push, "push", [id, ctx.stats.merges + 1]), target: id } : null;
              if (ctx.mainCI && ctx.specificationMain.size) {
                ctx.mainCI.specifications = structuredClone([...ctx.specificationMain.values()]);
              }
            }
          }
          if (p.kind === "pull") collide(ctx, p, landing ? before : model);
          ctx.stats.merges++;
          record("merged", { target: id, head: p.head, H: H(p), humanGoal: p.humanGoal });
        }
        cancel(id, "Target no longer open");
        ctx.items.delete(id);
        continue;
      }
      const same = p && p.kind === e.kind && !changedRepository && old?.repo === e.repo;
      if (!same || p.head !== headOf(e) || p.domain !== domainOf(e) || old?.author !== e.author ||
          old?.base !== e.base || old?.mergeSha !== e.mergeSha || old?.sourceMerge?.head !== e.sourceMerge?.head || old?.sourceMerge?.base !== e.sourceMerge?.base ||
          old?.work?.reviewRoute !== e.work?.reviewRoute ||
          ctx.architecture && JSON.stringify(old?.work?.operations) !== JSON.stringify(e.work?.operations) ||
          JSON.stringify(old?.work?.responsePlan) !== JSON.stringify(e.work?.responsePlan) ||
          old?.work?.authorId !== e.work?.authorId || old?.work?.sponsor !== e.work?.sponsor ||
          JSON.stringify(p.regions) !== JSON.stringify(regionsOf(ctx.seed, e, p.repo ?? model.name)) ||
          (e.work?.files ? JSON.stringify(p.files) !== JSON.stringify(e.work.files) : old?.work?.files)) {
        cancel(id, "Target replaced");
        const alert = same && p.alert;
        if (p) {
          forget(ctx, p);
          cancelRun(ctx, p.ci);
          cancelRun(ctx, p.readyRun);
          host.revoke(id);
          retire(ctx, p, false);
          if (ctx.testing && p.kind === "pull") applyMergeToTesting(ctx, p, false);
          if (p.kind === "pull") {
            closeReviewRequests(ctx.reviewLedger, ctx, id, { replaced: true });
            ctx.stats.replaced++;
            record("replaced", { target: id, H: H(p) });
          }
        } else if (e.kind === "pull") ctx.stats.arrivals++;
        ctx.outcomes.delete(id);
        ctx.specificationOutcomes.delete(id);
        p = item(ctx, e);
        trackPaths(ctx, p);
        if (p.identity?.engine) register(ctx, p.identity.engine, "agent");
        else if (p.kind === "pull" && p.author) register(ctx, p.author);
        if (!old && e.kind === "pull") participate(ctx, p.author ?? p.sponsor, "pull");
        if (!old && e.kind === "pull") practice(ctx, p.author ?? p.sponsor, p, 1, "resident", `open-pull:${p.id}`);
        if (old?.state === "closed" && e.kind === "pull") p.openingActivity = "reopened";
        if (alert) p.alert = alert;
        ctx.items.set(id, p);
        if (!ctx.internal && !host.history && e.kind === "pull" && before.name === model.name &&
            (!old && (!e.checks || e.requiredChecks) || old?.state === "closed" || old && (headOf(old) !== p.head || old.mergeSha !== e.mergeSha))) {
          const activity = p.openingActivity ?? (old ? "synchronize" : "opened");
          const suite = workflowCI(model, "pull_request", e.base || model.branch.label,
            { activity, changedFiles: e.work?.files?.map(f => f.path) });
          if (suite) {
            p.ci = startBuild(ctx, null, { ...suite, external: true }, "pr", H(p));
            p.pendingNotice = true;
          }
          if (!e.checkObservations?.length && (suite || e.checks === "success" || e.checks === "pending")) {
            e.checks = suite ? "pending" : "";
            updatePullStatus(model, e, pullStatus(e, !!e.stack.blockingPR));
          }
        }
      }
      p.priority = e.work?.priority ?? "maintenance";
      p.required = e.work?.requiredReviewers ?? ctx.config.requiredReviewers;
      if (p.H) {
        p.humanGoal = goal(p);
        syncReviewRequestRequirements(ctx.reviewLedger, ctx, p);
      }
      if (p.ci && !e.requiredChecks && e.checks !== "pending") {
        cancelRun(ctx, p.ci);
        p.ci = null;
      }
      if (!host.history && becameReady(before, model, e)) {
        const readyCI = workflowCI(model, "ready_for_review", e.base || model.branch.label,
          { changedFiles: e.work?.files?.map(f => f.path) });
        if (readyCI) {
          p.readyCI = readyCI;
          p.tested = false;
        }
      }
      if (e.checks !== "failure" && !p.readyRun && !p.ci) {
        delete p.failedRun;
        delete p.failedReadyRun;
      }
      if (e.checks === "success" && p.alert) {
        p.failedCheck = null;
        const claim = ctx.jobs.get(seat("investigate", id));
        if (claim) release(claim, "Checks recovered", false);
      }
      const recipient = e.kind === "issue" ? e.work?.assigneeId : p.author || p.sponsor;
      if (recipient && ctx.held.has(recipient)) {
        if (e.kind === "issue" && old?.work?.assigneeId !== recipient)
          notify(ctx, recipient, { source: "assignment", activity: "read assignment", target: id, seconds: 60 });
        if (e.checks === "failure" && !p.alert)
          notify(ctx, recipient, { source: "ci", activity: "inspect failure", target: id, seconds: 120 });
      }
      observeAlert(ctx, p, e);
    }
    ctx.linked = linked(model);
    for (const job of ctx.jobs.values()) {
      if (job.broadcast) {
        job.broadcast.to = job.broadcast.to.filter(id => people.has(id) && before.byId.get(id)?.script === model.byId.get(id)?.script);
        if (!job.broadcast.to.length) delete job.broadcast;
      }
      const p = ctx.items.get(job.target);
      if (p.head !== job.head) { release(job, "Target replaced", false); continue; }
      if (job.action === "investigate" || job.submitting) continue;
      const reason = eligible(ctx, developer(ctx.config, job.owner), p, job.action);
      if (reason && reason !== "Waiting for a team briefing") release(job, reason, false);
    }
    for (const p of ctx.items.values()) if (p.managed) refreshGate(p);
    if (s && !landing) recheck(ctx, queueReady);
    if (!ctx.internal) {
      ctx.note?.("world", "external");
      samplePipeline(ctx);
    }
  }

  function publish(p, changes, event = null) {
    host.publish(new Map([[p.id, changes]]), event && { id: p.id, ...event });
  }
  function directMerge(p) {
    if (host.portfolioLease && !host.portfolioLease.canLand(p)) return;
    if (architectureGate(ctx, p)) return;
    if (ctx.objective && !childGate(ctx, p)) return;
    if (host.merge(p.id)) ctx.note?.("world", "landed", { target: p.id, head: p.head, episode: p.episode });
  }
  function reconcile(p) {
    const pull = ctx.model.byId.get(p.id);
    if (pull.state === "draft") return waitFor(p, ctx.now, null);
    if (!p.H) return;
    if (ctx.objective && !childGate(ctx, p, true)) {
      refreshGate(p);
      return;
    }
    const requirements = reviewRequirements(p);
    if (ctx.objective && !ctx.jobs.has(seat("review", p.id)))
      waitFor(p, ctx.now, !p.ci && checksAllowMerge(pull) && !needsRepair(p, pull) && requirements.needed ? "review" : null);
    const positive = requirements.required > 0 && requirements.met && !needsRepair(p, pull);
    if (pull.review === "approved" && !positive) publish(p, { review: "pending" });
    else if (positive && pull.review !== "approved") publish(p, { review: "approved" });
    refreshGate(p);
    if (!approved(p, ctx.model.byId.get(p.id))) return;
    if (ctx.objective) selectChild(ctx, p);
    if (ctx.integration && protectedPull(ctx.model, pull)) {
      if (ctx.config.mergeQueue.autoEnter && queueReady(p)) enqueue(ctx, p, "Developers", false);
    } else directMerge(p);
    const ready = approved(p, pull);
    if (!ctx.jobs.has(seat("repair", p.id)))
      waitFor(p, ctx.now, p.ci || ready ? null : needsRepair(p, pull) ? "repair" : "review");
    if (pull.review === "approved" && !ready) publish(p, { review: "pending" });
    if (ready && p.humanGoal > 0) {
      if (pull.review !== "approved") publish(p, { review: "approved" });
    }
  }

  function syncIntent(branch, current) {
    if (current.intentRevision === branch.intentRevision) return;
    branch.reference = structuredClone(current.reference);
    branch.intentRevision = current.intentRevision;
    for (const b of branch.behaviors) if (current.behaviors.find(row => row.id === b.id).question) b.question = true;
  }

  // A completed external repair must still win the PR seat and push against
  // the observed head. Keep undiscovered defects and the normal re-review path.
  function factoryRepair(target, head, agentQuality, minutes) {
    const p = ctx?.items.get(target), pull = ctx?.model.byId.get(target);
    if (!p?.repair || !p.identity?.engine || pull.state !== "open" || p.head !== head ||
        p.ci || ctx.jobs.has(seat("repair", target)) || !needsRepair(p, pull)) return false;
    const finding = known(p).sort((a, b) => Number(b.blocking) - Number(a.blocking))[0];
    if ((finding?.remainingMinutes ?? 0) + p.extra / 60 > minutes) return false;
    const files = structuredClone(p.files);
    const broken = files.find(f => !f.build || !f.test);
    if (!finding && !broken && !p.extra && !p.conflicts) return false;
    if (broken) { broken.build = true; broken.test = true; }
    const job = { target, owner: p.identity.engine, assisted: true, agentQuality, files, changedLines: 8 };
    assignFindings(job, p);
    workOnFinding(job, p, minutes * MINUTE);
    p.extra = p.conflicts = 0;
    p.repair.agentSeconds += minutes * 60;
    publishRepair(p, job);
    return true;
  }
  function publishRepair(p, job) {
    const { owner, target } = job;
    if (ctx.testing) recordTestingTriageAndRepair(ctx, p, owner, job.productiveSeconds ?? 300);
    supersedeReviewRequests(ctx.reviewLedger, ctx, p.id);
    cancelRun(ctx, p.readyRun);
    for (const key of ["readyRun", "readyCI", "readyResult", "openingResult", "failedRun", "failedReadyRun"]) delete p[key];
    forget(ctx, p);
    host.revoke(p.id);
    revise(ctx, p, developer(ctx.config, owner), job);
    if (ctx.testing) produceTestingDefects(ctx, p);
    if (ctx.objective) refreshChild(ctx, p);
    if (ctx.ai && job.assisted) p.agentRevision = p.revision;
    if (job.pushedHead) p.head = job.pushedHead;
    if (job.specification) {
      syncIntent(job.specification, p.specification);
      p.specification = job.specification;
      p.specification.head = p.head;
    }
    delete p.H;
    delete p.route;
    delete p.humanGoal;
    delete p.botState;
    delete p.offerAt;
    delete p.botDue;
    delete p.firstHumanAt;
    delete p.firstBotAt;
    delete p.enrolledAt;
    p.files = job.files;
    const pull = ctx.model.byId.get(p.id), ci = workflowCI(ctx.model, "pull_request", pull.base || ctx.model.branch.label,
      { activity: "synchronize", changedFiles: p.files.map(f => f.path) });
    p.ci = (!job.assisted || !job.ci || job.pushedHead) && ci ? startBuild(ctx, owner, { ...ci, activity: "synchronize" }, "pr", H(p)) : null;
    if (p.ci && ctx.config.recovery) Object.assign(ctx.pool.recovery.episodes[p.ci.episodeId],
      { session: job.key, workflow: job.workflowEpisode, localDebug: !!job.retry, repairs: p.recoveryId });
    if (ctx.note && p.ci) p.ci.cause = ctx.note("ci", "queued", { target, ref: ["run", p.ci.serial], cause: job.cause });
    if (!job.pushedHead) {
      if (job.ciFailure === "flake") {
        p.failedRun = job.ci;
        if (ctx.testing) evaluateTestingOnPRCheck(ctx, p, job.ci, false, job.ciFailure);
      }
      else if (job.assisted && job.ci) p.agentCI = job.ci;
    }
    p.failedCheck = null;
    p.tested = false;
    ctx.stats.repairs++;
    if (job.seat) release(job, "Submitted repair", true);
    publish(p, { size: pull.size + job.changedLines, checks: p.ci ? "pending" : job.ci ? (job.ciFailure ? "failure" : "success") : null, review: "pending",
      work: { ...pull.work, regions: p.regions, files: p.files, head: p.head } },
      { type: "pull:repaired", by: owner, assisted: job.assisted, revision: p.revision });
    record("rerequested", { target, head: p.head, by: owner, findings: job.findings });
  }

  function finish(job) {
    const { target, action, owner } = job, p = ctx.items.get(target), d = developer(ctx.config, owner);
    if (!p || p.head !== job.head || !ctx.held.has(owner)) return release(job, "Assignment expired", false);
    const reason = eligible(ctx, d, p, action, job);
    if (reason && reason !== "Waiting for a team briefing") return release(job, reason, false);
    if (SPEC_ACTIONS.includes(action)) {
      const changed = ["specify", "clarify", "writeTests", "stabilizeTests"].includes(action);
      const specification = p.workingSpecification ?? (changed && p.kind === "pull" ? structuredClone(p.specification) : p.specification);
      if (action === "commitPush") {
        specification.seconds.commitPush += job.productiveSeconds;
        const commit = commitAndPush(ctx, { target, owner, head: p.head, files: p.files, specification });
        if (p.kind === "pull") {
          p.specification = specification;
          delete p.workingSpecification;
          commitSpecification(p, owner, commit.head);
        }
      } else workSpecification(specification, action, owner, competency(d, p.domain), [ctx.seed, p.key],
        specification.head, ctx.now, job.productiveSeconds);
      if (changed && p.kind === "pull") {
        if (specification.dirty) p.workingSpecification = specification;
        else p.specification = specification;
      }
      release(job, `Completed ${action}`, true);
      if (p.kind === "pull" && !p.workingSpecification && !changed && action !== "commitPush" &&
          specificationBlocked(p.specification, false))
        publish(p, { review: "changes" }, { type: "pull:specification", by: owner, action });
      record("specification", { target, action, owner, head: p.head });
      return;
    }
    if (action === "ready") {
      job.submitting = true;
      const marked = host.markReady(target, owner);
      return release(job, marked ? "Ready for review" : "Not a draft", marked);
    }
    if (action === "chat") {
      const template = CHAT_TEMPLATES[job.template];
      if (!template.includes("{count}")) return release(job, template, true);
      const kind = job.template === "issues" ? "issue" : "pull";
      const matches = ctx.model.entities.filter(e => e.kind === kind && e.state === "open" &&
        (job.template !== "failing" || e.checks === "failure"));
      const refs = matches.slice(0, 3).map(chatRef);
      if (matches.length > refs.length) refs.push(`+${matches.length - refs.length} more`);
      const text = template.replace("{count}", String(matches.length))
        .replace(" ({items})", () => refs.length ? ` (${refs.join(", ")})` : "");
      return release(job, text, true);
    }
    if (action === "investigate") {
      const config = ctx.config.recovery, ledger = ctx.pool.recovery;
      const run = investigationRun(ctx, p, job.investigationSerial);
      if (ctx.testing && run?.testingCheckId && job.productiveSeconds > 0) {
        recordTestingTriageAndRepair(ctx, p, owner, job.productiveSeconds, run.testingCheckId, true);
        const episode = config && ledger.episodes[run.episodeId];
        if (episode) recordTestingInvestigation(ctx, owner, run, episode.failureClass, episode.confidence / 100);
        else recordTestingInvestigation(ctx, owner, run);
      }
      if (job.outcome !== "rerun") return release(job, job.outcome, true);
      if (!eligibleFailure(ctx, run)) return release(job, "No eligible failed run", true);
      if (config) {
        const episode = ledger.episodes[run.episodeId];
        const queued = runs(ctx).filter(r => r.start == null).length;
        const decision = ctx.jobs.has(seat("repair", target)) ? { action: "repair" } :
          recoveryDecision(config, episode, ctx.now, queued, ledger.remaining, ctx.seed);
        Object.assign(episode, decision, { authorizedBy: owner });
        episode.attempts.at(-1).decision = { ...decision, by: owner, at: ctx.now };
        if (decision.action === "escalate")
          notify(ctx, owner, { source: "ci", target, activity: "escalate failure", urgency: "urgent", seconds: config.escalationSeconds });
        if (!decision.action.startsWith("retry-")) return release(job, decision.action, true);
      }
      release(job, "rerun", true);
      const retry = requestRun(ctx, { ...run, owner: null, attempt: run.attempt + 1 }, "pr", H(p));
      delete retry.testingCheckId;
      retry.previousRun = run.serial;
      if (run.trigger === "ready_for_review") {
        p.readyRun = retry;
        p.readyResult = null;
      } else p.ci = retry;
      p.tested = false;
      if (run === p.failedReadyRun) delete p.failedReadyRun;
      else delete p.failedRun;
      if (config && config.policy !== "one-immediate" || eligibleFailure(ctx, p.failedRun) || eligibleFailure(ctx, p.failedReadyRun)) delete p.alert;
      retry.cause = ctx.note?.("ci", "queued", { target, ref: ["run", retry.serial] });
      ctx.stats.retries++;
      publish(p, { checks: "pending" });
      return;
    }
    if (PM_ACTIONS.includes(action)) {
      job.submitting = true;
      if (action === "place") {
        const { unplaced: _unplaced, ...work } = ctx.model.byId.get(target).work;
        host.publish(new Map([[target, { work }]]), { type: "issue:placed", id: target, by: owner });
        release(job, `Placed ${target}`, true);
      } else if (action === "assign") {
        const id = assigneeFor(ctx, p, job.assignment), e = ctx.model.byId.get(target);
        host.publish(new Map([[target, { assignee: ctx.model.byId.get(id).avatar, work: { ...e.work, assigneeId: id } }]]),
          { type: "issue:assigned", id: target, assignee: id, by: owner });
        if (host.skills) job.handoff = { actor: id, target };
        release(job, `Assigned to ${id}`, true);
      } else if (action === "closeEpic") {
        release(job, `Closed ${target}`, true);
        host.closeIssue(target, owner);
      } else {
        const domain = DOMAINS[draw(DOMAINS.length, ...job.key, ctx.now, action)];
        const ids = host.createPlan({ domain, epic: action === "createEpic" }, owner);
        release(job, `Created ${ids.join(", ")}`, true);
      }
      return;
    }
    if (action === "code" || action === "delegate") {
      const agent = action === "delegate", e = ctx.model.byId.get(target);
      const work = { domain: p.domain, priority: p.priority, regions: job.regions, files: job.files, head: job.pushedHead ?? `submission:${p.episode}`, [agent ? "sponsor" : "authorId"]: owner };
      if (e.work?.requireCI != null) work.requireCI = e.work.requireCI;
      job.submitting = true;
      if (job.strategy) work.strategy = job.strategy;
      if (job.reviewRoute) work.reviewRoute = job.reviewRoute;
      if (job.requiredReviewers) work.requiredReviewers = Math.max(ctx.config.requiredReviewers, job.requiredReviewers);
      const suite = workflowCI(ctx.model, "pull_request", ctx.model.branch.label,
        { activity: "opened", changedFiles: job.files?.map(f => f.path) });
      const checks = !job.pushedHead && agent && job.ci ? (job.ciFailure ? "failure" : "success") : suite ? "pending" : null;
      const id = host.submit(e.id, agent ? "copilot" : ctx.model.byId.get(owner).avatar, owner, work, checks, job.debtPlan, job.changedLines,
        agent ? copilotPullBody : "", job.draft ? "draft" : "open", job.pushedBranch);
      if (!id) return release(job, "Town capacity reached", false);
      ctx.stats.submissions++;
      const child = childOf(ctx, target);
      if (child) Object.assign(child, { submitted: ctx.now, pull: id });
      const pull = ctx.items.get(id);
      if (job.architecture) submitArchitecture(ctx, pull, job.architecture);
      if (ctx.org && job.requestExpert) {
        const reviewer = expertReviewer(ctx, pull);
        if (reviewer) {
          const avatar = ctx.model.byId.get(reviewer).avatar;
          publish(pull, { reviewers: [avatar] }, { type: "pull:review-requested", by: owner, reviewer });
        }
      }
      if (ctx.ai) recordSubmission(ctx, pull, job);
      pull.openingActivity = "opened";
      if (job.specification) {
        syncIntent(job.specification, p.specification);
        pull.specification = job.specification;
        pull.specification.head = pull.head;
      }
      pull.managed = true;
      pull.implementationSeconds = job.productiveSeconds;
      if (job.ci) pull.implementationCISeconds = job.ci.seconds;
      if (!job.pushedHead) {
        if (job.ciFailure === "flake") {
          pull.failedRun = job.ci;
          if (ctx.testing) evaluateTestingOnPRCheck(ctx, pull, job.ci, false, job.ciFailure);
        }
        else if (job.ci) pull.agentCI = job.ci;
      }
      if (checks === "pending") {
        pull.ci = startBuild(ctx, owner, suite, "pr", H(pull));
        if (ctx.config.recovery) Object.assign(ctx.pool.recovery.episodes[pull.ci.episodeId],
          { session: job.key, workflow: job.workflowEpisode, localDebug: !!job.retry });
        if (ctx.note) pull.ci.cause = ctx.note("ci", "queued", { target: id, ref: ["run", pull.ci.serial], cause: job.cause });
      }
      if (host.skills) job.handoff = { target: id };
      release(job, `Submitted ${id}`, true);
      return;
    }
    p.extra = job.lateConflict ?? 0;
    p.conflicts = Number(!!p.extra);
    if (action === "repair") return publishRepair(p, job);

    function commitSpecification(p, owner, head) {
      supersedeReviewRequests(ctx.reviewLedger, ctx, p.id);
      forget(ctx, p);
      host.revoke(p.id);
      p.revision++;
      p.head = head;
      p.specification.head = p.head;
      p.contributors = [...new Set([p.author, p.sponsor, owner].filter(Boolean))];
      p.votes = [];
      p.reviewers = [];
      for (const key of ["H", "route", "humanGoal", "botState", "offerAt", "botDue", "firstHumanAt", "firstBotAt",
        "enrolledAt", "agentCI", "failedRun", "failedReadyRun", "readyCI", "openingResult", "readyResult"]) delete p[key];
      cancelRun(ctx, p.ci);
      cancelRun(ctx, p.readyRun);
      p.readyRun = null;
      const pull = ctx.model.byId.get(p.id), ci = workflowCI(ctx.model, "pull_request", pull.base || ctx.model.branch.label,
        { activity: "synchronize", changedFiles: p.files.map(f => f.path) });
      p.ci = ci ? startBuild(ctx, owner, { ...ci, activity: "synchronize" }, "pr", H(p)) : null;
      p.failedCheck = null;
      p.tested = false;
      p.opened = ctx.now;
      publish(p, { checks: p.ci ? "pending" : null, review: "pending", work: { ...pull.work, head: p.head } },
        { type: "pull:specification", by: owner });
    }
    p.reviewers.push(owner);
    p.firstHumanAt ??= ctx.now;
    recordVerdict(ctx, p, owner);
    if (p.repair) p.repair.reviews++;
    const effort = host.reviewEffort?.(owner, ctx.now, job.productiveSeconds) ?? job.productiveSeconds;
    const foundByReview = findDefects(ctx, p, d, effort);
    const foundByExploration = ctx.testing ? evaluateExploratoryReviewTesting(ctx, p, owner, effort) : false;
    const foundArchitectureViolation = !!(job.design?.rejectViolations && p.architecture?.check?.head === p.head &&
      p.architecture.violations.some(v => !(v.waivedUntil > ctx.now)));
    const changes = foundByReview || foundByExploration || foundArchitectureViolation;
    recordReviewEvent(ctx.reviewLedger, ctx, p, owner, changes ? "changes" : "approved", job.productiveSeconds,
      { job, effectiveEffortSeconds: effort });
    connect(ctx, owner, p.identity?.engine ?? p.author, p.domain, changes ? "review" : "accepted",
      "resident", p.identity?.engine ? "agent" : "resident");
    connect(ctx, p.author ?? p.sponsor, owner, p.domain, changes ? "assist" : "review");
    observeHead(ctx, p, owner, changes);
    if (ctx.discussion) discussionComment(ctx, p.id, owner, changes ? "requestChanges" : "agreement", "submission", true);
    if (!changes) p.votes.push(owner);
    else ctx.stats.changes++;
    ctx.stats.reviews++;
    release(job, changes ? "Changes requested" : "Approved", true);
    const positive = reviewRequirements(p).met;
    publish(p, { review: changes ? "changes" : positive ? "approved" : "pending" },
      { type: "pull:reviewed", by: owner, verdict: changes ? "changes" : "approved", H: H(p), humanGoal: p.humanGoal });
    ctx.note?.("review", changes ? "changes" : "approved", { actor: owner, target });
    if (!ctx.config.runnerSlots && p.route === "human" && approved(p, ctx.model.byId.get(p.id))) directMerge(p);
  }

  // Briefed residents walk to the meeting room, take a place at the table and walk back before it ends.
  // Anyone interrupted mid-trip resumes that trip from the room once the meeting is over.
  function convene(was) {
    const m = ctx.meeting;
    if (was?.room && was !== m) for (const [id, s] of Object.entries(was.room.seats)) {
      const job = onSite(ctx, id);
      if (s.resume && job && ctx.held.has(id)) resumePersonal(id);
      else if (s.trip && ctx.held.has(id) && travelLeft(job)) {
        const travel = beginTransition(ctx, job, host, "return", true);
        if (travel === false) release(job, "route unavailable", false);
      }
    }
    if (!m) return;
    if (!m.room) {
      if (m.people.length && !m.id.startsWith("calendar:")) record("meeting", { rule: m.id, action: m.action });
      const dinner = m.action === "dinner";
      if (dinner) for (const id of m.people) ctx.held.add(id);
      const ids = m.people.filter(id => ctx.held.has(id)), walk = dinner ? DINNER_WALK : Math.floor((m.end - ctx.now) / 4);
      m.room = { leave: m.end - walk, seats: {}, walkers: {} };
      if (!requiresRoute(ctx, m)) m.room.arrival = ctx.now + walk;
      if (walk) ids.forEach((id, i) => {
        const actor = host.actor(id), job = onSite(ctx, id);
        const lot = actor.walk?.presentationLeft ? actor.walk.target : actor.lot;
        if (!host.meet(id, i, ids.length, dinner ? CAFETERIA : undefined)) return;
        m.room.seats[id] = { lot, sit: !!lot && actor.seated === lot, trip: travelLeft(job) > 0 };
        m.room.walkers[id] = walk;
      });
      ctx.dirty = true;
    } else if (ctx.now >= m.room.leave && !m.room.adjourned) {
      m.room.adjourned = true;
      for (const [id, s] of Object.entries(m.room.seats)) {
        const job = onSite(ctx, id), lot = !s.trip ? s.lot : travelLeft(job) || s.resume ? null : HALL;
        if (lot && ctx.held.has(id) && host.walk(id, lot, !s.trip && s.sit)) m.room.walkers[id] = m.end - ctx.now;
      }
      ctx.dirty = true;
    }
  }
  function checks() {
    const passedTests = new Set();
    const changes = checkBatch(ctx, false, passedTests);
    if (changes.size) {
      host.publish(changes);
      for (const [id, { checks }] of changes) {
        const p = ctx.items.get(id);
        record("checks", { target: id, head: p.head, checks, findings: known(p).map(b => b.type),
          ...(passedTests.has(id) && { testPassed: true }) });
      }
    }
  }
  function stepBoard() {
    host.skills?.advance(ctx.now);
    ctx.actions?.advance(ctx.now);
    ctx.checkService?.flush();
    if (ctx.actions) grant(ctx, granted, true);
    if (ctx.org && ctx.now >= (ctx.org.day + 1) * DAY) {
      const active = advisor && ctx.roster().filter(id => availableActor(ctx, id));
      advanceOrganization(ctx);
      if (active?.some(id => !availableActor(ctx, id))) advisor.notify("departure");
      for (const job of ctx.jobs.values()) if (!availableActor(ctx, job.owner)) release(job, "Not participating", false);
    }
    if (ctx.org?.projects.length) settleProjects(ctx, record);
    if (ctx.ai) deliverAI(ctx);
    if (ctx.testing) stepTestingOrganization(ctx);
    settleBranchRuns(ctx);
    if (ctx.wake <= ctx.now) ctx.dirty = true;
    if (ctx.dirty && !host.history) {
      for (const [type, detail] of stepCommunity(ctx, host)) record(type, detail);
      if (ctx.adoption) stepPopulation(ctx, host, record);
      stepOutsideReplies(ctx, host, publishRepair, record);
    }
    const run = ctx.mainCI;
    if (run?.due != null && run.due <= ctx.now) {
      ctx.mainCI = null;
      const files = [...ctx.main.values()];
      const failure = finishAttempt(ctx, run, ["push", ctx.model.name, run.target, run.ref[1]], files, run.specifications?.length ?
        checks => runSpecificationTree(run.specifications, checks, ctx.now, files, ctx.seed) : null);
      for (const row of run.specifications ?? []) ctx.specificationMain.set(row.specification.issue, row);
      const flake = failure === "flake";
      const status = failure ? "failure" : "success";
      if (!failure && ctx.objective?.joined != null && ctx.objective.delivered == null && ctx.config.objective.boundary === "green-main")
        ctx.objective.delivered = ctx.now;
      host.publish(new Map([[HALL, { status }]]));
      ctx.note?.("ci", "checked", { target: run.target, ref: ["run", run.serial], cause: run.cause });
      record("main-checks", { target: run.target, checks: status, failedCheck: flake ? "test" : failure, flake, flakePercent: run.flakePercent });
    }
    const jobs = [...ctx.jobs.values()].sort(byOwner), pool = ctx.config.runnerSlots;
    if (pool) {
      for (const job of jobs) if (job.phase === "ci" && job.ci.due != null && job.ci.due <= ctx.now) {
        transition(ctx, job, host);
        ctx.note?.("ci", "checked", { target: job.target, ref: ["run", job.ci.serial] });
      }
      if (ctx.dirty) checks();
      if (ctx.integration) settleGroups(ctx);
    }
    for (const job of jobs) {
      if (ctx.jobs.get(job.seat) !== job || humanPhase(job) === "preparing") continue;
      if (pool && job.phase === "ci") continue;
      const answering = job.response?.phase === "answering";
      const event = transition(ctx, job, host);
      if (job.phase === "ci" && job.ci.queuedAt === ctx.now && !job.ci.cause)
        job.ci.cause = ctx.note?.("ci", "queued", { target: job.target, ref: ["run", job.ci.serial] });
      if (answering && !job.response) resumePersonal(job.owner);
      if (event === "complete") finish(job);
      else if (event) release(job, event, false);
    }
    if (ctx.dirty) {
      if (!pool) checks();
      for (const p of ctx.items.values()) if (p.botState === "pending" && p.botDue <= ctx.now) {
        p.botState = "posted";
        p.firstBotAt = ctx.now;
        host.postReview(p.id);
        ctx.stats.botPosts++;
        if (ctx.config.botReadSeconds) comment({ target: p.id, agent: "review-bot", by: "Review bot", text: "", bot: true });
        record("posted", { target: p.id, H: H(p) });
        ctx.note?.("review", "posted", { actor: "review-bot", target: p.id });
      }
      const items = ctx.integration ? [...ctx.items.values()].sort(byHead) : ctx.items.values();
      for (const p of items) if (p.managed && ctx.items.has(p.id)) reconcile(p);
      if (ctx.integration) integrate(ctx, queueReady, (batch, groups) => {
        host.land(batch.map(p => pinHead(p.id)), groups);
        ctx.note?.("queue", "landed", { target: batch.at(-1).id, children: batch.map(p => p.id) });
      }, p => policy(ctx, p), host.canLand);
      grant(ctx, granted);
    }
    const was = ctx.meeting;
    calendar(ctx);
    if (ctx.payroll.period !== ctx.lastPeriod) {
      ctx.lastPeriod = ctx.payroll.period;
      ctx.note?.("world", "payroll");
    }
    convene(was);
    for (const job of ctx.jobs.values()) if (humanPhase(job) === "preparing" && !job.left) {
      const event = transition(ctx, job, host);
      if (event) release(job, event, false);
    }
    if (!ctx.dirty) return;
    if (ctx.discussion) stepDiscussion(ctx, advisor, record);
    for (const id of ctx.held) {
      const m = ctx.minds.get(id);
      if (m?.pending.length && canAdvanceHumanInterval(ctx, id, host.capacity, { allowInvesting: true, allowInterruption: true })) service(ctx, id, assigned(ctx, id), recordTransition);
    }
    clockWake(ctx);
    ctx.dirty = false;
    const error = overflow(ctx);
    if (error && ctx.error !== error) { record("blocked", { reason: error }); host.report(error); }
    ctx.error = error;
    if (error) return;
    // A batch may have activated another threshold. Observe it on the next positive step
    // rather than reviewing an untested head or recursively firing rules at this timestamp.
    if (pendingChecks(ctx)) {
      ctx.wake = ctx.nextChoice = ctx.now + 1;
      return;
    }
    if (!onDuty(ctx.now) && ![...ctx.held].some(id => calendarFor(ctx.config, id) && onDutyFor(ctx, id))) return;
    const ids = [...staff].filter(id => ctx.held.has(id));
    ctx.waiting.clear();
    const canAct = person => unavailable(ctx, person, ready);
    const baseline = advisor && new Map(decide(ctx, ids, canAct, { claimsOnly: true }).map(row => [row.id, row.pick]));
    const reviewCut = reviewDispatches ? reviewDispatchCut(ctx) : null;
    for (const { id, pick, reasons, todo, reason, deferred, rejectedCount, comparison } of decide(ctx, ids, canAct,
      { claimsOnly: true, recordLifecycle: true, study: host.study, cognition: advisor, skills: host.skills, reviewCut })) {
      recordHumanBoardBlocker(ctx.humanAccounting, id, pick ? null : reason);
      if (ctx.org && pick && (investing(ctx, id) || !assigned(ctx, id) && steward(ctx, pick, record))) continue;
      if (ctx.ai) recordChoice(ctx, id, pick, comparison, describe);
      const m = ctx.minds.get(id);
      if (m) {
        reviewQueue(ctx, m, deferred, pick?.request);
        if (!pick && !assigned(ctx, id) && (awaitingCI(ctx, id) || deferred?.length || reason === "Not enough payroll")) ctx.waiting.add(id);
      }
      if (!pick) {
        if (ctx.explanation) {
          const rejection = reasons.find(r => r.reason === reason);
          const gate = rejection?.gate ?? { reason: reason ?? "No actionable offer" };
          const signature = JSON.stringify([gate, rejection?.rule, rejection?.target]);
          if (ctx.explanation.blockers[id] !== signature) {
            ctx.explanation.blockers[id] = signature;
            ctx.note("rule", deferred?.length ? "deferred" : "blocked", { actor: id, gate, rejected: reasons.slice(0, 3),
              rule: rejection?.rule, target: rejection?.target, omitted: Math.max(0, (rejectedCount ?? reasons.length) - 3) });
          }
        }
        continue;
      }
      if (ctx.explanation) delete ctx.explanation.blockers[id];
      const item = ctx.items.get(pick.target);
      if (!item) continue;
      advisor?.consume(pick, baseline.get(id));
      if (pick.abandon) {
        record("abandoned", describe(pick));
        publish(item, { state: "closed" }, { type: "pull:closed", by: pick.owner });
        continue;
      }
      if (pick.request) {
        const personal = assigned(ctx, id);
        accept(ctx, personal, pick.request, true);
        if (personal) {
          personal.parked = true;
          if (personal.action === "review")
            recordReviewLifecycle(ctx.reviewLedger, ctx, ctx.items.get(personal.target), "interrupted", { job: personal });
          record("suspended", { owner: id, target: personal.target, for: pick.target });
        }
        for (const other of ctx.minds.values()) if (other.reviews.length)
          other.reviews = other.reviews.filter(r => r.target !== pick.target);
      }
      if (pick.action === "repair") waitFor(item, ctx.now, "repair");
      if (pick.action === "review" || pick.action === "repair") waitFor(item, ctx.now, null);
      const skill = pick.skill && host.skills.commit(pick.skill.proposal, pick.skill.index);
      const job = assignment(ctx, pick);
      if (ctx.testing && job.action === "investigate") {
        // A second trigger can fail while this developer is investigating the first.
        const run = investigationRun(ctx, item);
        job.investigationSerial = run?.serial ?? null;
        job.investigationEpisode = run?.episodeId ?? null;
      }
      if (pick.request?.source === "review" && pick.request.acknowledged != null) {
        const { created, firstAvailable, observed, acknowledged, discovery, deferred, calendarWait } = pick.request;
        job.reviewTiming = { created, firstAvailable, observed, acknowledged, discovery, deferred, calendarWait };
      }
      if (!reservePayrollClaim(ctx.payroll, job, ctx.jobs)) fail("Payroll seat already reserved");
      if (job.pay) job.claimedAt = ctx.now;
      ctx.jobs.set(job.seat, job);
      if (job.action === "review") {
        reviewCut?.assigned(id, job.target);
        recordReviewLifecycle(ctx.reviewLedger, ctx, item, "assigned", { job, size: pick.size });
      }
      if (ctx.discussion?.target === job.target && ctx.discussion.state === "accepted" && ["code", "delegate"].includes(job.action)) {
        ctx.discussion.state = "implementing";
        ctx.discussion.records.at(-1).state = "implementing";
      }
      if (host.intelligence?.consume) {
        for (const book of ctx.books.values()) {
          const rule = book.rules.find(candidate => candidate.id === pick.rule);
          const evaluation = rule?.assessments.get(pick.target);
          if (evaluation) host.intelligence.consume({ entityId: pick.target, actorId: id, policy: pick.rule,
            action: pick.action, decisionIds: evaluation.inputs.map(input => input.decisionId) });
        }
      }
      if (ctx.note) job.cause = ctx.note("rule", "claimed", { actor: id, target: job.target, rule: job.rule,
        parts: { ...describe(pick).parts, ...pick.arbitration },
        ...(pick.when && { gate: { metric: pick.when.metric, numerator: pick.when.counts[0],
          denominator: pick.when.counts[1], abovePercent: pick.when.abovePercent, reason: "Threshold passed" } }),
        alternatives: todo.filter(o => o !== pick).slice(0, 3).map(describe), rejected: reasons.slice(0, 3),
        omitted: Math.max(0, todo.length - 4) + Math.max(0, (rejectedCount ?? reasons.length) - 3) });
      if (job.broadcast) ctx.wake = Math.min(ctx.wake, job.broadcast.expires);
      record("claimed", { ...describe(pick), head: job.head, episode: job.key[3], ...(skill && { skill }),
        alternatives: todo.filter(o => o !== pick).slice(0, 3).map(describe), rejected: reasons.slice(0, 3) },
      job.pay ? { transaction: payrollReceipt(ctx.model.name, job, "reserved", ctx.now) } : {});
      if (pick.announcement) host.say(job.owner, pick.announcement);
      if (!agentJob(job) && ctx.canDelegate) {
        // A personal commitment can free a different issue for supervision. Never re-enter selection at this instant.
        ctx.nextChoice = ctx.now + 1;
        ctx.wake = Math.min(ctx.wake, ctx.nextChoice);
      }
      if (!job.left) {
        const event = transition(ctx, job, host);
        if (event) release(job, event, false);
      }
    }
    if (reviewCut) {
      lastReviewDispatch = reviewCut.result(ids);
      reviewDispatchContext = ctx;
      const { cuts, capacity } = reviewDispatches;
      cuts.push(structuredClone(lastReviewDispatch));
      if (cuts.length > capacity) { cuts.shift(); reviewDispatches.dropped++; }
    }
  }

  let staffVersion = -1, staff, developerCount, idleUntil = 0, idleActionsVersion, idleGroupVersion, intelligenceRevision;
  const blocked = new Set(host.portfolioLease ? saved?.blockedResidents : []);
  function tick() {
    if (!ctx) return;
    ctx.internal = true;
    if (intelligenceRevision !== host.intelligence?.revision) {
      intelligenceRevision = host.intelligence?.revision;
      ctx.dirty = true;
    }
    if (staffVersion !== catalogVersion) {
      staff = new Set(activeIds(ctx));
      developerCount = [...staff].filter(id => responsible(ctx.config.developers[id], "engineering")).length;
      staffVersion = catalogVersion;
    }
    // Disabling a rule stops new claims, but its owners still finish existing jobs.
    let ids = staff;
    for (const job of ctx.jobs.values()) if (!ids.has(job.owner)) {
      if (ids === staff) ids = new Set(staff);
      ids.add(job.owner);
    }
    for (const id of ctx.meeting?.people ?? []) if (ctx.held.has(id) && !ids.has(id)) {
      if (ids === staff) ids = new Set(staff);
      ids.add(id);
    }
    for (const id of blocked) if (!ids.has(id) || host.capacity(id)) {
      blocked.delete(id);
      ctx.dirty = true;
    }
    for (const id of ctx.held) if (!ids.has(id) && ctx.minds.get(id)?.securityWork == null &&
      (!ctx.minds.get(id)?.incidentResponse || ctx.config.workTransition.mode === "legacy")) ctx.held.delete(id);
    for (const id of ids) {
      if (!host.capacity(id)) blocked.add(id);
      if (!ctx.held.has(id) && host.ready(id)) { ctx.held.add(id); ctx.dirty = true; }
      if (!ctx.held.has(id) || !responsible(ctx.config.developers[id], "engineering")) continue;
      if (ctx.meeting?.action === "dinner" && !staff.has(id) && !ctx.minds.has(id)) continue;
      const m = resident(ctx, id), incident = host.incident(id);
      if ((incident || m.incident) && incident !== m.incident) advisor?.notify("incident");
      if (incident && incident !== m.incident) {
        accept(ctx, assigned(ctx, id), requestFor(ctx, id, "incident", "respond", `incident:${incident}`, "emergency"));
        ctx.dirty = true;
      }
      m.incident = incident;
    }
    const ticks = ctx.fraction + step, end = ctx.now + Math.floor(ticks / SCALE);
    const customCalendars = [...staff].some(id => calendarFor(ctx.config, id));
    if (customCalendars) {
      for (const id of staff) {
        if (!responsible(ctx.config.developers[id], "engineering") || !availableActor(ctx, id) ||
            host.portfolioLease && !host.capacity(id)) continue;
        const profile = calendarFor(ctx.config, id);
        ctx.capacitySeconds += availableSeconds(end, profile) - availableSeconds(ctx.now, profile);
      }
    } else {
      const scheduled = scheduledSeconds(end) - scheduledSeconds(ctx.now);
      if (scheduled) {
        const available = ctx.org || host.portfolioLease ? [...staff].filter(id => availableActor(ctx, id) &&
          (!host.portfolioLease || host.capacity(id)) && responsible(ctx.config.developers[id], "engineering")).length : developerCount;
        ctx.capacitySeconds += scheduled * available;
      }
    }
    ctx.fraction = ticks % SCALE;
    if (ctx.integration && idleGroupVersion !== ctx.checkService?.groupVersion) ctx.dirty = true;
    if (!ctx.dirty && ctx.now < idleUntil && idleActionsVersion === ctx.actions?.version) idle(ctx, Math.min(end, idleUntil), host);
    while (ctx.now < end) {
      if (ctx.ai) sampleAI(ctx);
      stepBoard();
      idleUntil = interval(ctx, end, host) ?? 0;
      idleActionsVersion = ctx.actions?.version;
      idleGroupVersion = ctx.checkService?.groupVersion;
    }
    ctx.internal = false;
    ctx.actions?.advance(ctx.now);
    if (ctx.discussion) ctx.discussion.now = ctx.now;
    if (advisor && ctx.now >= advisor.wake) advisor.resume();
    pruneReceipts(ctx);
    samplePipeline(ctx);
    version++;
  }
  function entry(input, people) {
    const book = compile(host, host.model, input, people), ids = host.roster();
    for (const d of book.developers) if (!ids.includes(d.id)) fail(`Not an available resident: ${d.id}`);
    return book;
  }
  // A resident edits just their column of the board. Pinned rules and other residents' bindings
  // come from the current board, never from the editor's snapshot.
  function withAssignments(view, id, assignments, leaving = false) {
    if (!host.roster().includes(id)) fail(`Not an available resident: ${id}`);
    if (!Array.isArray(assignments) || assignments.length > MAX_BOOKS) fail(`Expected up to ${MAX_BOOKS} playbook assignments`);
    const selected = new Set(), changes = [];
    for (const assignment of assignments) {
      fields(assignment, ["manifest", "priority"], "assignment");
      const { manifest, ...override } = assignment;
      const key = manifest?.id, current = view.books.get(key);
      if (selected.has(key)) fail(`Duplicate playbook assignment: ${key}`);
      selected.add(key);
      const person = { id, ...override };
      if (!current) {
        changes.push(compile(host, host.model, manifest, [person]));
        continue;
      }
      if (JSON.stringify(current.manifest) !== JSON.stringify(definePlaybook(manifest)))
        fail(`${key} has different shared rules. Reopen the crafting table.`);
      const active = current.enabled ? current.developers : [];
      const developers = bindings([...active.filter(d => d.id !== id), person]);
      const prior = active.find(d => d.id === id);
      if (!prior || prior.priority !== person.priority) changes.push({ ...current, enabled: true, developers });
    }
    for (const book of view.books.values()) {
      if ((!book.enabled && !leaving) || selected.has(book.manifest.id)) continue;
      const developers = book.developers.filter(d => d.id !== id);
      if (developers.length === book.developers.length) continue;
      changes.push({ ...book, developers, enabled: book.enabled && developers.length > 0 });
    }
    return bind(view, ...changes);
  }
  function project(view, books) {
    const draft = { ...view, books, preview: true, emit: null, note: null, explanation: null,
      pool: structuredClone(view.pool), integration: structuredClone(view.integration), receipts: structuredClone(view.receipts),
      reviewLedger: structuredClone(view.reviewLedger), humanAccounting: structuredClone(view.humanAccounting),
      minds: structuredClone(view.minds), ledger: structuredClone(view.ledger), stats: { ...view.stats },
      jobs: structuredClone(view.jobs), reports: structuredClone(view.reports), payroll: { ...view.payroll },
      items: new Map(view.items), epochs: new Map(view.epochs) };
    projectChecks(draft);
    calendar(draft);
    const error = overflow(draft);
    if (error) fail(error);
    const pending = pendingChecks(draft);
    const choices = decide(draft, activeIds(draft), d => pending ? "Waiting for checks" : unavailable(draft, d, ready),
      { cognition: advisor });
    return choices.map(({ id, pick, reason, reasons }) => ({ id, pick: pick ? describe(pick) : null, reason, reasons }));
  }
  function preview(input, people) {
    const book = Array.isArray(people) && !people.length ? compile(host, host.model, input, [], false) : entry(input, people);
    const view = current(), books = bind(view, book);
    const choices = book.enabled ? project(view, books) : [];
    const rules = books.get(book.manifest.id).rules.map(rule => {
      if (rule.error) fail(rule.error);
      return { id: rule.id, count: rule.targets.size, counts: rule.counts?.map(set => set.size), reason: threshold(rule) };
    });
    return { rules, choices };
  }
  function previewAssignments(id, assignments) {
    const view = current();
    return project(view, withAssignments(view, id, assignments)).find(choice => choice.id === id) ?? null;
  }
  function apply(view, books, by = "You") {
    const error = overflow({ books });
    if (error) fail(error);
    const meetings = scheduledMeetings({ ...view, books }, false);
    validateRoom(meetings);
    const changed = [...books.values()].filter(book => view.books.get(book.manifest.id) !== book);
    if (!changed.length) return;
    ctx = view;
    ctx.books = books;
    if (ctx.config.explain && !ctx.explanation) attachPipeline(ctx, host);
    if (meetings.length) host.ensureMeetingRoom();
    unassigned.clear();
    catalogVersion++;
    ctx.dirty = true;
    for (const book of changed) {
      const id = book.manifest.id;
      const attribution = { by, secondary: book !== changed[0] };
      if (book.enabled) record("enabled", { id, developers: book.developers.map(d => d.id) }, attribution);
      else record("disabled", { id }, attribution);
    }
  }
  function requireEditor() {
    if (!host.game.features.npcEditor) fail("NPC behavior editing is locked in this town");
  }
  function pin(input) {
    requireEditor();
    const manifest = definePlaybook(input);
    if (!ctx) {
      if (!unassigned.has(manifest.id) && unassigned.size >= MAX_BOOKS) fail(`At most ${MAX_BOOKS} playbooks per town`);
      unassigned.set(manifest.id, manifest);
    } else {
      const existing = ctx.books.get(manifest.id);
      if (existing?.enabled) fail(`Disable ${manifest.id} before saving it without activating`);
      ctx.books = bind(ctx, compile(host, host.model, manifest, existing?.developers ?? [], false));
    }
    version++;
    catalogVersion++;
    host.emit("playbook:pinned", { id: manifest.id, by: "You" });
  }
  function enable(input, people, by = "You") {
    requireEditor();
    const view = current();
    apply(view, bind(view, entry(input, people)), by);
  }
  function setAssignments(id, assignments) {
    requireEditor();
    const view = current();
    apply(view, withAssignments(view, id, assignments));
  }
  function disable(id) {
    requireEditor();
    if (unassigned.has(id)) return;
    const book = ctx?.books.get(id);
    if (!book) fail(`Unknown playbook ${id}`);
    book.enabled = false;
    ctx.dirty = true;
    catalogVersion++;
    record("disabled", { id }, { by: "You" });
  }
  const activity = job => {
    const m = ctx.minds.get(job.owner);
    const state = job.task && m?.task === job.task ? m.state : null;
    return { action: job.action, target: job.target, cognitiveState: state,
      phase: !job.returning && state && state !== "inFlow" ? state : humanPhase(job) };
  };
  const paused = id => pausedHumanReason(ctx, id, host);
  // The map needs current work without ranking offers or copying the inspector history each frame.
  function currentWork(id) {
    if (!ctx?.jobs.size || paused(id) && ctx.minds.get(id)?.state !== "interrupted") return null;
    const job = attention(ctx, id);
    return job ? activity(job) : null;
  }
  function assessmentRules(target = null, person = null, pick = null) {
    const rows = [];
    for (const book of ctx.books.values()) {
      if (!book.enabled || person && !book.developers.some(developer => developer.id === person)) continue;
      for (const rule of book.rules) for (const [id, evaluation] of rule.assessments) {
        if (target && id !== target) continue;
        rows.push({ rule: rule.id, target: id, ...evaluation,
          ...(person && { previewSelected: pick?.rule === rule.id && pick?.target === id }) });
        if (rows.length === 32) return rows;
      }
    }
    return rows;
  }
  function status(id) {
    if (!ctx || !host.roster().includes(id)) return null;
    const claims = rememberedClaims(ctx, id);
    if (!claims.length && !ctx.last.has(id) && !ctx.held.has(id) && !ctx.morale.has(id) && !activeIds(ctx).includes(id)) return null;
    const [result] = ctx.error ? [{ reason: ctx.error, todo: [], reasons: [] }] : decide(ctx, [id], d => unavailable(ctx, d, ready), { cognition: advisor });
    const doing = attention(ctx, id), personal = assigned(ctx, id), preempted = onDutyFor(ctx, id) && !host.capacity(id);
    const details = job => ({ rule: job.rule, ...activity(job),
      ...(job.phase === "debug" && { failure: { check: job.fault.check, path: job.files[job.fault.index].path } }),
      score: job.score, flow: cognitive(job) && sufficient(ctx, job),
      uninterruptedSeconds: job.task && ctx.minds.get(id)?.task === job.task ? ctx.minds.get(id).seconds : 0, pay: job.pay });
    const parked = [...ctx.jobs.values()].find(j => j.owner === id && j.parked);
    return structuredClone({
      cognition: cognition(ctx, id), morale: morale(ctx, id),
      ...(advisor && { decision: advisor.inspect(id) }),
      ...(host.skills && { skill: host.skills.inspect(id) }),
      doing: !preempted && doing ? details(doing) : null,
      interrupted: preempted && doing ? details(doing) : personal && personal !== doing ? details(personal) : parked ? details(parked) : null,
      awaitingCI: awaitingCI(ctx, id), sessions: sessions(ctx, id).map(job => ({ ...details(job), phase: job.phase })),
      paused: paused(id), rememberedClaims: claims,
      reason: result.reason, todo: result.todo.map(describe), rejected: result.reasons, last: ctx.last.get(id),
      ...(host.intelligence && { assessmentRules: assessmentRules(null, id, result.pick) }),
    });
  }
  function inspect(id) {
    const p = ctx?.items.get(id);
    if (!p) return null;
    const assessments = host.intelligence?.read(ctx.model.byId.get(id))?.assessments;
    const owners = [...ctx.jobs.values()].filter(job => job.target === id).map(j => j.owner);
    const managed = p.kind === "pull" && policy(ctx, p);
    const pull = p.kind === "pull" && ctx.model.byId.get(id);
    const head = pull && projectedReview(ctx, p, pull);
    const requirements = head && reviewRequirements(head);
    const offers = pull && ["open", "draft"].includes(pull.state) && requirements.needed
      ? reviewOffers(ctx, id, d => unavailable(ctx, d, ready), advisor) : null;
    let reason = ctx.error;
    if (!reason && owners.length) reason = `Claimed by ${owners.join(", ")}`;
    if (!reason && ctx.model.byId.get(id).state === "draft") reason = "Draft not ready for review";
    if (!reason && p.architecture) reason = architectureGate(ctx, p);
    if (!reason && managed) reason = waiting(head, offers, requirements);
    if (!reason && p.alert?.outcome) reason = `${p.alert.outcome} - checks still failing`;
    const files = ctx.jobs.get(seat(p.kind === "pull" ? "repair" : "code", id))?.files ?? p.files;
    const job = ctx.jobs.get(seat("repair", id));
    const repair = p.repair && { ...publicRepair(p, ctx.now), owner: job?.action === "repair" ? job.owner : null,
      phase: job && activity(job).phase, flow: job && cognitive(job) && sufficient(ctx, job), paused: job && !agentJob(job) ?
        paused(job.owner) || (job.parked ? "Reviewing another PR" : attention(ctx, job.owner) !== job ? "Steering an agent" : null) : null };
    return structuredClone({ managed, head: p.head, domain: p.domain, files, owners, reason, votes: p.votes, required: p.required,
      ...(offers && { reviewEligibility: offers }),
      ...(p.architecture?.check?.head === p.head && { architectureChecks: p.architecture.violations }),
      ...(assessments && { assessments, assessmentRules: assessmentRules(id) }),
      specification: publicSpecification(p.specification),
      workingSpecification: publicSpecification(p.workingSpecification),
      git: publicGit(ctx).find(g => g.target === id || g.target === ctx.model.byId.get(id)?.closes) ?? null,
      H: H(p), route: p.route, humanGoal: managed ? requirements.required : p.humanGoal, botState: p.botState, firstHumanAt: p.firstHumanAt,
      firstBotAt: p.firstBotAt, offerAt: p.offerAt, queue: ctx.integration && p.kind === "pull" ? queueStatus(id) : null, repair,
      failedCheck: p.failedCheck, history: p.history,
      findings: known(p).map(({ id, type, found: source, category, kind, severity, blocking, remainingMinutes }) =>
        ({ id, type, source, category, kind, severity, blocking, remainingMinutes })), conflicts: p.conflicts, alert: p.alert });
  }
  function reviewEligibility(target, reviewer) {
    if (!ctx) fail("Review eligibility requires an active playbook board");
    const item = ctx.items.get(target);
    if (!item || item.kind !== "pull") fail("Review eligibility requires a known pull request");
    if (!ctx.roster().includes(reviewer)) fail("Review eligibility requires an active resident");
    return reviewerEligibility(ctx, item, reviewer);
  }
  function repairs(truth = false) {
    if (!ctx) return [];
    const rows = [...ctx.outcomes.values()];
    for (const p of ctx.items.values()) if (p.repair) rows.push(repairRow(ctx, p, ctx.model.byId.get(p.id).state, truth === true));
    return structuredClone(rows.map(row => ({ ...row, capacityMinutes: ctx.capacitySeconds / 60 })));
  }
  function specifications(truth = false) {
    if (!ctx) return [];
    const rows = [...ctx.specificationOutcomes].map(([id, row]) => ({ id, ...row }));
    for (const row of ctx.specificationMain.values()) rows.push({ ...row, state: "main" });
    for (const p of ctx.items.values()) if (p.specification)
      rows.push({ id: p.id, state: ctx.model.byId.get(p.id).state, specification: p.specification,
        ...(p.workingSpecification && { workingSpecification: p.workingSpecification }) });
    return structuredClone(rows.map(({ id, state, specification, workingSpecification }) => truth === true ?
      specificationMetrics(specification, state, id) : { id, state, specification: publicSpecification(specification),
        ...(workingSpecification && { workingSpecification: publicSpecification(workingSpecification) }) }));
  }
  function git() { return ctx ? structuredClone(publicGit(ctx)) : []; }
  function changeSpecificationRequirement(id, behavior, expected) {
    requireEditor();
    const p = ctx?.items.get(id);
    if (!p?.specification) fail("Select a specification scenario");
    if (!changeRequirement(p.specification, behavior, expected)) return false;
    const d = ctx.discussion;
    if (d && d.target === p.specification.issue) {
      d.revision++;
      for (const c of d.claims) if (c.behavior === behavior) {
        if (expected === c.positive || expected === c.negative) c.truth = expected === c.positive;
        else delete c.truth;
      }
      if (settled.includes(d.state)) reconsider(d, "Requirement changed");
    }
    if (p.workingSpecification) changeRequirement(p.workingSpecification, behavior, expected);
    ctx.dirty = true;
    version++;
    record("requirement-changed", { target: id, behavior }, { by: "You" });
    return true;
  }
  function waiting(p, offers, requirements) {
    const id = p.id, pull = ctx.model.byId.get(id);
    if (p.ci && !checksAllowMerge(pull)) return "Waiting for CI";
    const repair = needsRepair(p, pull);
    if (!repair && p.botState === "pending" && requirements.met) return "Waiting for bot comment";
    if (!repair && !checksAllowMerge(pull))
      return pull.checks ? "Waiting for green checks" : "Required CI check is missing";
    if (!repair && approved(p, pull)) {
      if (pull.stack?.blockingPR) return `Waiting for ${pull.stack.blockingPR}`;
      if (host.awaitsAdoption(id, H(p))) return "Waiting for adoption";
      return ctx.integration && protectedPull(ctx.model, pull) ? queueStatus(id).reason ?? "Waiting for merge queue" : "Waiting for merge";
    }
    const action = repair ? "repair" : "review";
    const qualified = qualifiedStaff(ctx, p, action, advisor);
    if (repair && !qualified.length) return "Repair needed: no qualified developer assigned";
    if (!repair && qualified.length < requirements.outstanding) return "Not enough qualified reviewers";
    if (!repair && offers) {
      const rows = new Map(offers.reviewers.map(row => [row.id, row]));
      const reviewers = qualified.map(id => rows.get(id));
      if (reviewers.some(row => row.offerAvailable)) return "Waiting for review";
      return [...new Set(reviewers.map(row => row.reason))].join("; ");
    }
    const choices = decide(ctx, qualified, d => unavailable(ctx, d, ready), { onlyTarget: id, onlyAction: action, cognition: advisor });
    if (choices.some(c => c.pick)) return repair ? "Repair needed" : "Waiting for review";
    const reasons = [...new Set(choices.map(c => c.reason))].join("; ");
    return repair ? `Repair needed: ${reasons}` : reasons;
  }
  function delivery() {
    if (!ctx) return null;
    const { stats } = ctx, cleanMerges = stats.managedMerges - stats.defectiveMerges;
    const value = ctx.objective?.delivered != null ? ctx.config.objective.value : 0;
    return { cleanMerges, features: stats.featuresShipped, teamValue: (cleanMerges - (ctx.objective?.clean ?? 0)) * VALUE["create-pull-request"].value + value,
      ...(ctx.discussion && { discussionSeconds: ctx.discussion.metrics.effort, discussionMessages: ctx.discussion.metrics.messages,
        decisionCount: ctx.discussion.metrics.decisions, decisionReversals: ctx.discussion.metrics.reversals }),
      meanIssueLead: stats.issuesDelivered ? stats.issueLeadSeconds / stats.issuesDelivered : null };
  }
  function snapshot() {
    if (!ctx) return null;
    const { now, payroll, stats, trace, ledger, meeting: briefing } = ctx;
    const seconds = ciSeconds(ctx);
    const publicRun = run => run?.specifications ? { ...run, specifications: run.specifications.map(r => ({
      ...r, specification: publicSpecification(r.specification) })) } : run;
    const integration = ctx.integration && { ...ctx.integration,
      groups: ctx.integration.groups.map(g => g.run ? { ...g, run: publicRun(g.run) } : g) };
    return structuredClone({ now, ...(ctx.config.startDate && { utc: secondsToUtc(now) }), payroll, stats, trace, ledger, runners: runnerTotals(ctx), integration,
      ...(host.skills && { skillTrace: host.skills.trace() }),
      ...(ctx.architecture && { architecture: architectureSummary(ctx) }),
      ...(ctx.discussion && { deliberation: discussionMetrics(ctx.discussion) }),
      ...(ctx.org && { organization: organizationSnapshot(ctx) }),
      ...(ctx.adoption && { adoption: adoptionSnapshot(ctx) }),
      ...(ctx.objective && { objective: objectiveSnapshot(ctx) }),
      ...(ctx.config.recovery && { recovery: recoverySnapshot(ctx, runs(ctx)) }),
      ...(ctx.testing && { testing: testingSnapshot(ctx, false) }),
      overlaps: ctx.overlaps, receipts: ctx.receipts, reviewLedger: reviewLedgerSnapshot(ctx.reviewLedger, ctx.now),
      humanAccounting: humanAccountingSnapshot(ctx.humanAccounting, ctx.capacitySeconds),
      flow: [...ctx.minds.keys()].map(id => ({ id, ...flowRow(ctx, id) })),
      delivery: delivery(), community: communitySummary(ctx), repairs: repairs(),
      specifications: specifications(), git: git(),
      main: [...ctx.main.values()], meeting: briefing?.action === "dinner" ? null : briefing?.end ?? null, onDuty: onDuty(now),
      morale: Object.fromEntries(ctx.roster().map(id => [id, morale(ctx, id)])),
      error: ctx.error, ciSeconds: seconds, flakePercent: testFlakePercent(ctx),
      mainCI: publicRun(ctx.mainCI), build: buildBand(seconds / 60) });
  }
  function save() {
    if (!ctx) return unassigned.size ? { version: 1, repo: host.model.name, unassigned: [...unassigned.values()] } : null;
    const { seed, config, now, fraction, meeting, reports, trace, payroll, stats, ledger } = ctx;
    return structuredClone({ version: SAVE_VERSION, minds: [...ctx.minds], repo: ctx.model.name, main: [...ctx.main.values()], mainCI: ctx.mainCI, seed, config, step, now, fraction, meeting, reports, trace, payroll, stats, ledger,
      ...(ctx.ai && { aiTrust: saveAI(ctx.ai) }),
      ...(ctx.previousWork && { previousWork: [...ctx.previousWork] }),
      ...(ctx.testing && { testing: saveTesting(ctx.testing) }),
      ...(ctx.adoption && { adoption: ctx.adoption }),
      ...(ctx.org && { organization: { ...ctx.org, actors: [...ctx.org.actors.values()], components: [...ctx.org.components.values()] } }),
      ...(ctx.objective && { objective: ctx.objective }),
      ...(ctx.architecture && { architecture: ctx.architecture }),
      ...(ctx.discussion && { discussion: ctx.discussion }),
      morale: [...ctx.morale], pool: ctx.pool, integration: ctx.integration, receipts: ctx.receipts, overlaps: ctx.overlaps,
      reviewLedger: ctx.reviewLedger, humanAccounting: ctx.humanAccounting, explanation: ctx.explanation ?? null,
      ...(host.portfolioLease && { blockedResidents: [...blocked] }),
      outcomes: [...ctx.outcomes.values()], capacitySeconds: ctx.capacitySeconds, community: ctx.community,
      specificationOutcomes: [...ctx.specificationOutcomes],
      specificationMain: [...ctx.specificationMain],
      branches: [...ctx.branches], branchRuns: [...ctx.branchRuns], nextCommit: ctx.nextCommit, gitHistory: ctx.gitHistory,
      observingSince: ctx.observingSince, merges: ctx.merges.filter(m => m.time >= now - WEEK),
      quality: ctx.quality, dirty: ctx.dirty || ctx.wake <= now, waiting: [...ctx.waiting], nextChoice: ctx.nextChoice, work: host.saveWork(),
      books: booksOf(ctx), actors: [...ctx.held].map(id => [id, host.actor(id)]), items: [...ctx.items], epochs: [...ctx.epochs],
      jobs: [...ctx.jobs], cooldowns: [...ctx.cooldowns], last: [...ctx.last] });
  }
  function room() {
    const m = ctx?.meeting;
    return structuredClone({ meetings: ctx ? scheduledMeetings(ctx) : host.game.simulation.meetings, now: ctx?.now ?? null,
      session: m ? { id: m.id, action: m.action, mandatory: m.mandatory, end: m.end, people: m.people,
        knowledge: m.reports.map(r => ({ target: r.key, sharingPercent: r.sharingPercent ?? ctx.config.sharingPercent })),
        present: m.action === "dinner" ? m.diners.filter(id => host.arrived(id, CAFETERIA) && ctx.now < m.room.leave) :
          Object.keys(m.room?.seats ?? {}) } : null });
  }
  function request(id, input) {
    requireEditor();
    if (!ctx || !activeIds(ctx).includes(id) || !responsible(developer(ctx.config, id), "engineering")) fail("Select an active developer");
    return notify(ctx, id, input);
  }
  function comment({ target, agent, by, text, bot = false, delivered = false }) {
    const mirrored = ctx?.discussion && !delivered && discussionComment(ctx, target, agent ?? by,
      text?.includes("?") ? "question" : "argument", agent ? "workflow" : ctx.model.byId.get(target)?.kind === "pull" ? "review" : "issue");
    const discussion = ctx?.org && ctx.items.get(target);
    if (discussion && !bot && !delivered && text && by)
      for (const path of reviewPaths(ctx, discussion)) remember(ctx, path, "discussion", by, .4);
    if (!ctx || delivered || host.history || !agent && !text?.includes("?")) return;
    const item = ctx.items.get(target);
    if (!item) return;
    if (!agent && !bot) outsideQuestion(ctx, target, by);
    const recipient = item.kind === "issue" ? ctx.model.byId.get(target).work?.assigneeId ?? ctx.jobs.get(seat("code", target))?.owner :
      bot ? item.sponsor ?? item.author : item.author ?? item.sponsor;
    if (!recipient || !ctx.held.has(recipient) || by === recipient || !responsible(developer(ctx.config, recipient), "engineering")) {
      if (bot) ctx.stats.botUndeliverable++;
      return;
    }
    // The native recipient already pays for this notification, including bot telemetry.
    if (mirrored) {
      const work = mirrored.work.find(w => w.actor === recipient);
      if (work) work.notified = true;
    }
    notify(ctx, recipient, { source: agent ? "agent" : "question", activity: agent ? "read comment" : "answer question",
      target, seconds: bot ? ctx.config.botReadSeconds : 60 }, bot);
  }
  function addRunner() {
    requireEditor();
    if (!ctx?.config.runnerSlots || host.history || host.model.host || !host.game.playerActions)
      fail("Runner expansion requires an active synthetic runner pool");
    if (ctx.config.actions?.pools) fail("Resize an explicitly configured runner pool by ID");
    const runnerSlots = whole(ctx.config.runnerSlots + 1, 1, 100, "runnerSlots");
    ctx.config = { ...ctx.config, runnerSlots };
    ctx.actions.resize("town", runnerSlots);
    ctx.dirty = true;
    record("capacity", { runnerSlots }, { by: "You" });
  }
  function intervene(action, id, options = {}) {
    requireEditor();
    if (!ctx?.org || host.history || host.model.host || !(changeRole(ctx, id, action) || invest(ctx, action, id, options)))
      fail("Unavailable contributor action");
    if (!availableActor(ctx, id)) for (const job of ctx.jobs.values()) if (job.owner === id) release(job, "Not participating", false);
    record("organization", { action, target: id, by: "You" });
  }
  function product(action, id) {
    requireEditor();
    if (!ctx?.adoption || host.history || host.model.host || !manageProduct(ctx, action, id))
      fail("Unavailable product action");
    record("product", { action, target: id, by: "You" });
    return true;
  }
  function discuss(action, options = {}) {
    requireEditor();
    if (!ctx?.discussion || host.history || host.model.host || host.model.byId.get(ctx.discussion.target)?.repo)
      fail("Select a local synthetic discussion");
    stepDiscussion(ctx, advisor, record);
    ctx.dirty = true;
    if (action === "send") return communicate(ctx.discussion, options);
    return interveneDiscussion(ctx, action, options, record);
  }
  function scheduleOverlap(ids, start, end) {
    if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length ||
        ids.some(id => !host.roster().includes(id))) fail("Calendar overlap requires distinct residents");
    const config = ctx?.config ?? host.game.simulation;
    return overlapSeconds(start, end, ids.map(id => calendarFor(config, id)));
  }
  const busy = id => ctx && (investing(ctx, id) || ctx.meeting?.people.includes(id) || [...ctx.jobs.values()].some(job => job.owner === id));
  const api = Object.freeze({ pin, enable, disable, preview, previewAssignments, setAssignments, addRunner, currentWork, status, inspect, reviewEligibility, snapshot, delivery, save, room,
    transactions: () => ctx ? nativeLabor(ctx.model.name, ctx.now, ctx.humanAccounting, ctx.payroll, ctx.jobs) : [],
    observeImplementationStudy(options) {
      requireEditor();
      if (!host.scientific || !ctx || ctx.now !== ctx.observingSince || ctx.implementationStudy)
        fail("Implementation studies require a fresh local scientific town");
      if (typeof options?.matchImplementation !== "boolean" || typeof options.matchDefects !== "boolean" ||
          typeof options.claimed !== "function" || typeof options.assessed !== "function")
        fail("Invalid implementation study options");
      const { agentHazard } = options;
      if (agentHazard !== undefined && (options.matchDefects || !Number.isFinite(agentHazard) || agentHazard < .5 || agentHazard > 2.5))
        fail("Invalid native agentHazard");
      ctx.implementationStudy = { ...options };
    },
    observeTestingStudy(options) {
      requireEditor();
      if (!host.scientific || !ctx?.testing || ctx.now !== ctx.observingSince || ctx.testingStudy)
        fail("Testing studies require a fresh local scientific town with testing enabled");
      return observeTestingStudy(ctx, options);
    },
    observeReviewerStudy(options) {
      requireEditor();
      if (!host.scientific) fail("Reviewer studies require scientific mode in a local synthetic town");
      if (!options || typeof options !== "object" || Array.isArray(options)) fail("Expected reviewer study options");
      if (options.transit != null && !["zero", "remote", "coordination"].includes(options.transit))
        fail("Invalid review transit treatment");
      for (const key of ["noPreparation", "noCognitive", "noContext", "noInterruption"]) {
        if (options[key] !== undefined && typeof options[key] !== "boolean") fail(`Expected a boolean for ${key}`);
      }
      reviewStudy = options;
      if (ctx) ctx.reviewStudy = options;
    },
    observeReviewDispatch(enabled, { capacity = 256 } = {}) {
      if (typeof enabled !== "boolean") fail("Expected a boolean");
      if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 1024) fail("capacity must be an integer from 1 to 1024");
      reviewDispatches = enabled ? { capacity, dropped: 0, cuts: [] } : null;
      lastReviewDispatch = reviewDispatchContext = null;
    },
    reviewDispatch: () => reviewDispatches && reviewDispatchContext === ctx ? structuredClone(lastReviewDispatch) : null,
    takeReviewDispatches() {
      if (!reviewDispatches) return null;
      const { capacity, dropped, cuts } = reviewDispatches;
      reviewDispatches = { capacity, dropped: 0, cuts: [] };
      return { capacity, dropped, cuts };
    },
    architecture: (target = undefined, actor = undefined) => architectureView(ctx, target, actor),
    discussion: (actor = undefined) => ctx?.discussion ? discussionView(ctx.discussion, actor) : null,
    deliberationMetrics: () => discussionMetrics(ctx?.discussion), discuss,
    get architectureStatus() {
      const g = ctx?.architecture;
      if (!g) return null;
      const { added, removed, adapted, principal, interest } = g.totals;
      return { revision: g.revision, components: g.components.length, dependencies: g.structural.length,
        added, removed, adapted, principal, interest };
    },
    architectureReport: () => architectureReport(ctx),
    architectureTelemetry: () => architectureTelemetry(ctx),
    adoption: () => adoptionSnapshot(ctx), product, busy,
    organization: () => organizationSnapshot(ctx), intervene,
    aiTrust: () => aiSummary(ctx, delivery()?.teamValue),
    testing: (truth = false) => testingSnapshot(ctx, truth === true),
    inspectDefect: (defectId, truth = false) => inspectTestingDefect(ctx, defectId, truth === true),
    inspectTestingCheck: (checkId, truth = false) => inspectTestingCheck(ctx, checkId, truth === true),
    inspectTestingIncident: id => inspectTestingIncident(ctx, id),
    inspectTestingEvidence: (id, evidenceId) => inspectTestingEvidence(ctx, id, evidenceId),
    inspectQualityBeliefs: actorId => inspectActorQualityBeliefs(ctx, actorId),
    qualitySummary: (truth = false) => qualitySummary(ctx, truth === true),
    testingIntervene: (action, options = {}) => {
      requireEditor();
      if (host.history || host.model.host) fail("Unavailable testing action");
      const ok = interveneTesting(ctx, action, options);
      if (ok) {
        ctx.dirty = true;
        version++;
        record("testing", { action, ...options, by: "You" });
      }
      return ok;
    },
    request, repairs, specifications, git, changeRequirement: changeSpecificationRequirement,
    flow: id => flowRow(ctx, id), community: () => ctx ? structuredClone(communitySummary(ctx)) : null, scheduleOverlap,
    roster: host.roster, entries: () => ctx ? structuredClone(booksOf(ctx)) :
      [...unassigned.values()].map(manifest => ({ manifest, developers: [], enabled: false })),
    coverage: () => structuredClone(ctx?.suites ?? suites(host.game.simulation)),
    get catalogVersion() { return catalogVersion; },
    get version() { return version; }, get settings() { return ctx?.config ?? host.game.simulation; },
  });
  return { api, advisor: advisor?.api, tick, observe, comment, holds: id => ctx?.held.has(id), pinHead, queueStatus, enqueue: command,
    gitGraph: () => gitGraph(ctx),
    remove: (id, head, by) => command(id, head, by, true, true),
    get active() { return !!ctx; },
    consequences: id => consequences(ctx?.items.get(id)),
    reliability: id => ctx?.outcomes.get(id)?.reliability,
    get product() { return ctx?.adoption?.next; },
    get exposure() { return exposure(ctx?.architecture, ctx?.config.architecture); },
    factoryRepair,
    factoryQuote: (target, owner, regions) => factoryQuote(ctx, target, owner, regions),
    factorySubmission: (id, plan) => submitArchitecture(ctx, ctx.items.get(id), plan),
    packageChanges: (contracts, initialize = false) => packageChanges(ctx, contracts, initialize),
    get workload() { return ctx?.adoption?.metrics.workload; },
    get capacity() { return ctx?.adoption?.capacity; },
    get pipeline() { return ctx?.pipeline ?? null; },
    shipped(pulls) {
      if (ctx?.config.objective?.boundary !== "production") return;
      shipObjective(ctx, pulls);
      version++;
    },
    incidentReports: incident => ctx?.adoption && incidentReports(ctx, incident),
    production(state, usage = []) {
      if (ctx?.architecture) for (const sample of usage) observeExposure(ctx, sample);
      if (ctx?.adoption) for (const sample of usage) observeUsage(ctx, sample);
      const incident = state?.incidents.at(-1);
      if (ctx?.org && !state) delete ctx.org.resolution;
      if (ctx?.testing && incident && !incident.unverified) {
        notifyTestingIncident(ctx, {
          incidentId: String(incident.id),
          componentIds: incident.suspect && incident.suspect !== "unknown" ? [incident.suspect] : [],
          severity: 0.75,
          participants: incident.owner ? [incident.owner] : [],
          broadcast: false,
        });
      }
      if (ctx?.org && incident?.resolved && !incident.unverified && ctx.org.resolution !== incident.id && availableActor(ctx, incident.owner)) {
        ctx.org.resolution = incident.id;
        // Recovery establishes operations experience, not knowledge of a suspected cause.
        const p = { repo: ctx.model.name, domain: "ops", regions: ["incident-response"] };
        const effortSeconds = Math.round(incident.engineeringHours * HOUR);
        participate(ctx, incident.owner, "response", effortSeconds);
        practice(ctx, incident.owner, p, 1, "resident", `incident:${incident.id}:${incident.owner}`);
        evidence(ctx, incident.owner, "response", "ops", true);
        if (ctx.config.developerModel) {
          const responderProfile = ctx.org.actors.get(incident.owner)?.developerProfile;
          if (responderProfile) {
            recordCompletedDeveloperTask(responderProfile, {
              task: "incident-recovery",
              strategy: "manual",
              effortSeconds,
              feedback: 0.85,
              challenge: 0.75,
              at: ctx.now,
              role: "investigator",
              workKey: `incident:${incident.id}:${incident.owner}`,
              context: {
                target: String(incident.id),
                domain: "ops",
                components: [],
                revision: 0,
              },
              evidence: {
                action: "response",
                outcome: "resolved",
                revision: 0,
              },
            });
          }
        }
        for (const id of ctx.roster()) if (availableActor(ctx, id)) connect(ctx, id, incident.owner, "ops", "recovery");
      }
      if (ctx) observeProduction(ctx, state);
      if (!ctx?.explanation) return;
      samplePipeline(ctx);
      version++;
    },
    pushStatus(id) {
      if (!ctx || host.history) return;
      const changedFiles = ctx.model.byId.get(id)?.work?.files?.map(f => f.path);
      if (workflowCI(ctx.model, "push", ctx.model.branch.label, { changedFiles })) return "running";
      if (ctx.mainCI) return "pending";
    },
    hasContributor: id => ctx?.org?.actors.has(id),
    reviewContext(from, to) {
      if (!ctx || !ctx.roster().includes(from)) return;
      return { ...reviewRelationship(ctx, from, to, "release"), busy: !!busy(from) || ctx.minds.get(from)?.until > ctx.now,
        available: availableActor(ctx, from) && onDutyFor(ctx, from) };
    },
    securityWork(actor, target, minutes, token) {
      if (!host.roster().includes(actor)) return;
      if (!ctx || !activeIds(ctx).includes(actor) || !availableActor(ctx, actor)) return false;
      return notify(ctx, actor, { target, source: "review", activity: "security review", seconds: minutes * 60 }, false, token);
    },
    reviewed(from, to, outcome) {
      if (ctx) connect(ctx, from, to, "release", outcome);
    },
    availability() {
      if (!ctx?.org) return 1;
      const ids = ctx.roster();
      return ids.filter(id => availableActor(ctx, id)).length / Math.max(1, ids.length);
    },
    removeResident(id) {
      const a = ctx?.org?.actors.get(id);
      if (a) { a.employed = false; changeRole(ctx, id, "depart"); }
      if (ctx) apply(ctx, withAssignments(ctx, id, [], true), "Team");
    },
    busy,
    manages: id => !!ctx?.items.get(id)?.managed,
    enrolled: id => !!ctx?.items.has(id) && policy(ctx, ctx.items.get(id)),
    permits(id, action) {
      const p = ctx?.items.get(id);
      if (action === "merge" && p && architectureGate(ctx, p)) return false;
      if (action === "merge" && ctx?.objective && p && !childGate(ctx, p)) return false;
      if (action === "merge" && !host.history && (ctx?.integration || host.game.simulation.mergeQueue) && protectedPull(host.model, host.model.byId.get(id))) return false;
      if (action === "merge" && p?.readyCI && ctx.model.byId.get(id).requireCI !== false) return false;
      return !p || !policy(ctx, p) || (action === "merge" && approved(p, ctx.model.byId.get(id)));
    },
  };
}
