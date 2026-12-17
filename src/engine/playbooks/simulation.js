import { fail } from "../util.js";
import { becameReady, checksAllowMerge, failedStep, workflowCI } from "../actions.js";
import { defineQuality } from "../quality.js";
import { readQuote } from "../debt.js";
import { DAY as GAME_DAY, VALUE } from "../economy.js";
import { AVATARS, HALL, MAX_ENTITIES, MAX_PEOPLE } from "../catalog.js";
import { ACTIONS, bindings, CHAT_TEMPLATES, compare, definePlaybook, DOMAINS, draw, fields, materialize, MAX_BOOKS, PM_ACTIONS, sample, validateChat, whole } from "./manifest.js";
import { DAY, HOUR, WEEK, competency, developer, domainOf, headOf, localChecks, regionsOf, settings } from "./settings.js";
import { assigned, attention, awaitingCI, chatRef, cooldownKey, decide, describe, eligible, needsRepair, overflow, rememberedClaims, seat, sessions, threshold } from "./board.js";
import { assignment, buildBand, calendar, ciSeconds, finishAttempt, humanPhase, idle, interval, meeting, onDuty, rework, scheduledMeetings, startBuild, testFlakePercent, transition, travelLeft, validTaskPhase } from "./attention.js";
import { changeHistory, defectLedger, findDefects, known, migrateDefects, produce, retire, revise, suites, validateDefects } from "./quality.js";
import { agentJob, coding, copilotPullBody, fork, inCoding, mergeFiles, pathsOf, validateCoding, validateFiles } from "./coding.js";
import { assignFindings, consequences, publicRepair, repairRow, scheduledSeconds, waitFor } from "./repairs.js";
import { assigneeFor, destination } from "./planning.js";
import { communityState, communitySummary, communityWake, restoreCommunity, stepCommunity } from "./community.js";
import { accept, cognitive, details as cognition, flowRow, notify, releaseFocus, requestFor, resident, restoreFlow, restoreTask, reviewQueue, service, sufficient } from "./flow.js";

const SCALE = 1000000, TRACE = 100;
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
function item(ctx, e) {
  const episode = opening(ctx, e.id), head = headOf(e);
  const author = e.work?.authorId ?? (AVATARS.includes(e.author) ?
    ctx.model.people.find(person => person.id === e.author)?.id ?? ctx.model.people.filter(person => person.avatar === e.author).map(p => p.id).sort()[0] : null);
  const sponsor = e.work?.sponsor ?? null;
  const domain = domainOf(e), regions = regionsOf(ctx.seed, e, ctx.model.name);
  return {
    id: e.id, kind: e.kind, key: JSON.stringify([e.repo || ctx.model.name, e.id, episode, head]), episode, head, opened: ctx.now,
    domain, priority: e.work?.priority ?? "maintenance", regions,
    ...(e.kind === "pull" && { files: e.work?.files ?? fork(ctx.main, domain, regions),
      history: changeHistory(ctx, e.repo || ctx.model.name, domain, regions) }),
    author, sponsor, contributors: [author, sponsor].filter(Boolean), required: e.work?.requiredReviewers ?? ctx.config.requiredReviewers,
    votes: [], reviewers: [], bugs: [], revision: 0, conflicts: 0, extra: 0,
  };
}
function observeAlert(ctx, p, e) {
  if (e.checks === "failure" && !p.alert) p.alert = { since: ctx.now, episode: opening(ctx, p.id) };
  if (e.checks === "success") delete p.alert;
}
function fresh(host, step) {
  const { model, game } = host, config = game.simulation;
  const elapsed = host.frame * step, now = 9 * HOUR + Math.floor(elapsed / SCALE);
  const ctx = {
    model, config, ci: workflowCI(model, "pull_request"), mainCI: null, seed: game.seed ?? model.name, quality: game.quality, suites: suites(config),
    roster: host.roster, actor: host.actor, editing: host.editing, capacity: host.capacity, canSubmit: host.canSubmit, canPlan: host.canPlan, emit: host.emit,
    minds: new Map(), waiting: new Set(),
    canDelegate: game.features.agents && game.features.sessions, canChat: game.features.clover, now, fraction: elapsed % SCALE,
    books: new Map(), items: new Map(), epochs: new Map(), jobs: new Map(), cooldowns: new Map(), last: new Map(), main: new Map(),
    linked: linked(model), held: new Set(), meeting: null, reports: [], trace: [], dirty: true, wake: Infinity, nextChoice: null, error: null,
    payroll: { period: Math.floor(now / WEEK), issued: config.weeklyCoins, available: config.weeklyCoins, reserved: 0, paid: 0, expired: 0 },
    observingSince: now, merges: [], outcomes: new Map(), capacitySeconds: 0,
    stats: { managedMerges: 0, defectiveMerges: 0, calls: 0, hits: 0, tokenCost: 0, cacheReads: 0, cacheWrites: 0, inputTokens: 0, outputTokens: 0,
      retries: 0, ciDebtSeconds: 0, prTests: 0, prTestBreaks: 0, prFlakes: 0, prFindingRuns: 0,
      mainTests: 0, mainTestBreaks: 0, mainFlakes: 0,
      collisions: 0, rerouted: 0, flowBreaks: 0, issuesDelivered: 0, issueLeadSeconds: 0, featuresShipped: 0,
      flowSeconds: 0, steeringSeconds: 0, meetingSeconds: 0, travelSeconds: 0, reviews: 0, repairs: 0, submissions: 0, merges: 0 },
    ledger: defectLedger(), community: communityState(),
  };
  for (const e of model.entities) if (e.kind === "pull" && e.state === "merged") {
    mergeFiles(ctx.main, e.work?.files ?? fork(ctx.main, domainOf(e), regionsOf(ctx.seed, e, model.name)));
  }
  for (const e of model.entities) if (isTarget(e)) {
    const p = item(ctx, e);
    ctx.items.set(e.id, p);
    observeAlert(ctx, p, e);
  }
  return ctx;
}

function policy(ctx, p) {
  if (p.managed) return true;
  if (ctx.model.byId.get(p.id)?.state === "draft") return false;
  for (const book of ctx.books.values()) if (book.enabled && book.rules.some(rule =>
    ["review", "repair"].includes(rule.action.id) && rule.targets.has(p.id) && !threshold(rule))) return true;
  return false;
}
function pendingChecks(ctx) {
  for (const p of ctx.items.values()) if (p.kind === "pull" && !p.managed && policy(ctx, p)) return true;
  return false;
}
// All heads see the same query results. Publishing one finding at a time would change the
// denominator or threshold halfway through enrollment and make the result depend on row order.
function checkBatch(ctx, preview = false) {
  const changes = new Map();
  function startReady(p) {
    p.ci = startBuild(ctx, null, { ...p.readyCI, trigger: "ready_for_review" });
    delete p.readyCI;
    changes.set(p.id, { checks: "pending" });
  }
  for (const [id, item] of ctx.items) {
    if (item.kind !== "pull" || item.tested) continue;
    // A workflow can check an imported draft without taking over its review policy.
    const managed = policy(ctx, item);
    if (!managed && !item.readyCI && !item.ci) continue;
    const e = ctx.model.byId.get(id);
    const p = preview ? structuredClone(item) : item;
    if (preview) ctx.items.set(id, p);
    p.managed = managed;
    if (managed && p.quality == null) produce(ctx, p, e);
    // Readiness is an extra check on this head, not a retry of its opening checks.
    if (p.readyCI && !p.ci && !p.agentCI && (!e.checks || e.checks === "success")) {
      startReady(p);
      continue;
    }
    const timed = p.ci ?? p.agentCI, suite = timed ?? ctx.ci;
    delete p.agentCI;
    if (p.ci) {
      if (ctx.now < p.ci.due) continue;
      const key = p.ci.trigger ? [p.key, p.head, p.ci.trigger] : [p.key, p.head];
      const failure = finishAttempt(ctx, p.ci, key, p.files);
      if (p.repair) p.repair.ciSeconds += p.ci.seconds;
      p.ci = null;
      if (failure === "flake") {
        delete p.readyCI;
        p.failedRun = suite;
        changes.set(id, { checks: "failure" });
        continue;
      }
      p.failedCheck = failure;
    } else if (e.checks !== "success") {
      if (e.checks === "failure" && !p.failedRun) p.failedCheck = failedStep(suite, p.files);
      if (ctx.ci && !e.checks && !p.alert) {
        p.ci = startBuild(ctx);
        changes.set(id, { checks: "pending" });
      }
      continue;
    } else p.failedCheck = failedStep(suite, p.files);
    // A supplied green run has already elapsed, but may reveal a modeled finding.
    const tests = !p.failedCheck && suite?.test;
    if (tests && managed) findDefects(ctx, p);
    const finding = tests && p.bugs.some(b => b.blocking && b.found === "test");
    if (timed && finding) ctx.stats.prFindingRuns++;
    const checks = p.failedCheck || finding ? "failure" : "success";
    if (p.readyCI && checks === "success") {
      startReady(p);
      continue;
    }
    delete p.readyCI;
    p.tested = managed;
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
  return pull.state === "open" && checksAllowMerge(pull) && !p.extra && !needsRepair(p, pull) && p.votes.length >= p.required;
}
function unavailable(ctx, person, ready) {
  const id = person.id;
  if (!ready(id)) return "Waiting for a safe stop";
  if (!onDuty(ctx.now)) return "Off shift";
  if (ctx.minds.get(id)?.until > ctx.now) return "Handling an interruption";
  if (meeting(ctx, id)) return "In a meeting";
  const doing = attention(ctx, id);
  if (doing && agentJob(doing)) return "Steering an agent";
  return null;
}
function clockWake(ctx) {
  if (ctx.nextChoice <= ctx.now) ctx.nextChoice = null;
  ctx.wake = ctx.nextChoice ?? Infinity;
  for (const m of ctx.minds.values()) if (m.until > ctx.now) ctx.wake = Math.min(ctx.wake, m.until);
  if (ctx.mainCI) ctx.wake = Math.min(ctx.wake, ctx.mainCI.due);
  ctx.wake = Math.min(ctx.wake, communityWake(ctx));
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
    if (p.ci) ctx.wake = Math.min(ctx.wake, p.ci.due);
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
function collide(ctx, p) {
  for (const q of ctx.items.values()) {
    if (q === p || q.kind !== "pull" || p.domain !== q.domain || ctx.model.byId.get(q.id)?.state !== "open" || !policy(ctx, q)) continue;
    const pair = [JSON.stringify([p.key, p.head]), JSON.stringify([q.key, q.head])].sort();
    if (!q.regions.some(r => p.regions.includes(r) && draw(100, ctx.seed, pair, r, "collision") < ctx.config.conflictPercent)) continue;
    const seconds = HOUR * sample([[4, 50], [8, 35], [16, 15]], ctx.seed, pair, "rework");
    q.conflicts++;
    q.extra += seconds;
    ctx.stats.collisions++;
    const job = ctx.jobs.get(seat("review", q.id));
    if (job) rework(job, seconds);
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
  const saved = structuredClone(input), ctx = fresh(host, step);
  const legacy = saved.version === 4;
  if (![4, 5, 6].includes(saved.version) || saved.repo !== ctx.model.name || saved.step !== step ||
      !Array.isArray(saved.books) || !saved.books.length || saved.books.length > MAX_BOOKS ||
      !(typeof saved.seed === "string" || Number.isFinite(saved.seed))) fail("Incompatible playbook save");
  ctx.config = settings(saved.config);
  ctx.quality = defineQuality(saved.quality);
  ctx.suites = suites(ctx.config);
  ctx.seed = saved.seed;
  if (saved.version === 6) {
    ctx.capacitySeconds = whole(saved.capacitySeconds, 0, Number.MAX_SAFE_INTEGER, "saved capacity");
    if (!Array.isArray(saved.outcomes) || saved.outcomes.length > MAX_ENTITIES ||
        saved.outcomes.some(r => typeof r?.id !== "string" || !["closed", "merged"].includes(r.state) ||
          Object.values(r).some(v => v != null && !["boolean", "number", "string"].includes(typeof v))))
      fail("Invalid saved repair outcomes");
    ctx.outcomes = new Map(saved.outcomes.map(row => [row.id, row]));
  }
  validateFiles(saved.main, null, "saved main");
  ctx.main.clear();
  mergeFiles(ctx.main, saved.main);
  ctx.now = whole(saved.now, 0, Number.MAX_SAFE_INTEGER - WEEK, "saved clock");
  ctx.observingSince = whole(saved.observingSince, 0, ctx.now, "saved observation start");
  if (!Array.isArray(saved.merges) || saved.merges.some(m =>
    !Number.isSafeInteger(m?.time) || m.time < Math.max(ctx.observingSince, ctx.now - WEEK) || m.time > ctx.now ||
    typeof m.repo !== "string" || !DOMAINS.includes(m.domain) || !Array.isArray(m.regions) ||
    !m.regions.length || m.regions.length > 8 || m.regions.some(r => typeof r !== "string"))) fail("Invalid saved merge history");
  ctx.merges = saved.merges;
  ctx.fraction = whole(saved.fraction, 0, SCALE - 1, "saved clock fraction");
  ctx.community = restoreCommunity(saved.community, ctx.now);
  for (const entry of saved.books) {
    if (ctx.books.has(entry.manifest.id) || typeof entry.enabled !== "boolean") fail("Invalid saved playbook");
    ctx.books = bind(ctx, compile(host, ctx.model, entry.manifest, entry.developers, entry.enabled));
  }
  const open = ctx.items.size;
  for (const field of ["items", "epochs", "cooldowns", "last", "jobs"]) {
    if (!Array.isArray(saved[field])) fail(`Invalid saved ${field}`);
    ctx[field] = new Map(saved[field]);
    if (ctx[field].size !== saved[field].length) fail(`Duplicate saved ${field}`);
  }
  const counts = (row, template) => Object.keys(template).every(key => Number.isSafeInteger(row?.[key]) && row[key] >= 0);
  if (legacy) saved.stats = { travelSeconds: 0, ...saved.stats, flowBreaks: 0, flowSeconds: 0,
    issuesDelivered: 0, issueLeadSeconds: 0, featuresShipped: 0 };
  if (!counts(saved.stats, ctx.stats) || !counts(saved.payroll, ctx.payroll)) fail("Invalid saved playbook counters");
  if (saved.stats.defectiveMerges > saved.stats.managedMerges || saved.stats.managedMerges > saved.stats.merges)
    fail("Invalid saved merge counts");
  if (saved.stats.prTestBreaks + saved.stats.prFlakes + saved.stats.prFindingRuns > saved.stats.prTests ||
      saved.stats.retries > saved.stats.prFlakes ||
      saved.stats.mainTestBreaks + saved.stats.mainFlakes > saved.stats.mainTests || saved.stats.mainTests > saved.stats.merges)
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
  const validBuild = (ci, finished = false) => Number.isSafeInteger(ci?.due) && (finished ? ci.due <= ctx.now : ci.due >= ctx.now) &&
    (ci.trigger === undefined || ci.trigger === "ready_for_review") &&
    (ci.attempt === 0 || ci.attempt === 1) &&
    typeof ci.build === "boolean" && typeof ci.test === "boolean" && (ci.test || !ci.flakePercent && !ci.attempt) &&
    Number.isInteger(ci.flakePercent) && ci.flakePercent >= 0 && ci.flakePercent <= 99 &&
    Number.isSafeInteger(ci.seconds) && ci.seconds > 0 && Number.isSafeInteger(ci.start) && ci.start >= 0 && ci.start <= ctx.now &&
    ci.due === ci.start + ci.seconds;
  if (saved.mainCI != null) {
    const run = saved.mainCI;
    if (!validBuild(run) || run.attempt !== 0 || typeof run.target !== "string") fail("Invalid saved main CI");
    ctx.mainCI = run;
  }
  for (const [id, p] of ctx.items) {
    const e = ctx.model.byId.get(id);
    if (!isTarget(e) || p.id !== id || p.kind !== e.kind || p.head !== headOf(e) ||
        p.domain !== domainOf(e) || p.required !== (e.work?.requiredReviewers ?? ctx.config.requiredReviewers) ||
        !Array.isArray(p.bugs) || p.bugs.some(b => !Object.hasOwn(ctx.ledger, b.type)) || !Array.isArray(p.regions) ||
        !Array.isArray(p.contributors) || !Array.isArray(p.reviewers) || !Array.isArray(p.votes) ||
        new Set(p.votes).size !== p.votes.length || p.votes.some(id => !p.reviewers.includes(id) || p.contributors.includes(id)) ||
        p.readyCI && (p.kind !== "pull" || typeof p.readyCI.build !== "boolean" || typeof p.readyCI.test !== "boolean" || p.tested) ||
        p.ci && (!p.managed && p.ci.trigger !== "ready_for_review" || p.tested || e.checks !== "pending" || p.ci.target != null || !validBuild(p.ci)) ||
        p.agentCI && (!p.managed || p.tested || p.agentCI.target != null || !validBuild(p.agentCI, true)) ||
        p.failedRun && (!p.managed && p.failedRun.trigger !== "ready_for_review" || p.tested || e.checks !== "failure" || !p.failedRun.test || p.failedRun.target != null ||
          !validBuild(p.failedRun, true))) fail("Stale saved playbook item");
    if (p.kind === "pull") {
      if (saved.version < 6 && p.quality != null) migrateDefects(ctx, p, e);
      validateDefects(p);
      validateFiles(p.files, pathsOf(p.domain, regionsOf(ctx.seed, e, ctx.model.name)), "saved pull");
      if (!Array.isArray(p.history) || p.history.length && p.history.length !== p.regions.length ||
          p.history.some((row, i) => row?.region !== p.regions[i] || !counts(row, { recent: 0, prior: 0 })))
        fail("Invalid saved pull history");
      if (e.work?.files && JSON.stringify(e.work.files) !== JSON.stringify(p.files)) fail("Stale saved branch");
    }
  }
  const people = new Set(host.roster()), busy = new Set(), actors = new Map(saved.actors);
  let held = 0;
  for (const [key, job] of ctx.jobs) {
    if (job.debtPlan) readQuote(job.debtPlan);
    if (job.action === "chat") validateChat(job.template);
    const p = ctx.items.get(job.target);
    if (saved.version < 6 && p) {
      job.productiveSeconds = 0;
      if (job.action === "repair") {
        job.policy = "batched";
        job.speed = 100;
        waitFor(p, ctx.now, "repair");
        waitFor(p, ctx.now, null);
        assignFindings(job, p);
        if (job.findings.length && inCoding(job)) {
          job.phase = "edit";
          job.left = 0;
          job.retry = false;
          job.fault = null;
        }
      }
    }
    if (!people.has(job.owner) || !actors.has(job.owner) || !p || p.head !== job.head || key !== job.seat ||
        !Object.hasOwn(ACTIONS, job.action) || key !== seat(job.action, job.target) || !validTaskPhase(job) ||
        job.draft !== undefined && (job.draft !== true || !["code", "delegate"].includes(job.action)) ||
        job.action === "ready" && ctx.model.byId.get(job.target).state !== "draft" ||
        !ctx.books.has(job.rule.split("/")[0]) ||
        !Array.isArray(job.key) || job.phase === "ci" && !job.ci ||
        job.ci && (job.ci.target != null || job.ci.attempt || !validBuild(job.ci, job.phase === "verify")) ||
        job.ciFailure != null && (!job.ci || job.phase !== "verify" || !["build", "test", "flake"].includes(job.ciFailure)) ||
        job.returning != null && (job.action === "delegate" || !Number.isSafeInteger(job.returning) || job.returning < 0 || job.returning > HOUR) ||
        visiting(job) && attention(ctx, job.owner) !== job ||
        travelLeft(job) && onSite(ctx, job.owner) === job && actors.get(job.owner).walk?.target !== destination(job) && !trip(job.owner) ||
        job.response?.phase === "answering" && !ctx.meeting?.room?.seats[job.owner] && actors.get(job.owner).lot !== job.target)
      fail("Invalid saved playbook claim");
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
    if ((coding(job.action) || agentJob(job)) && job.phase !== "brief") validateCoding(job, p);
    if (job.action === "repair") {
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
    restoreTask(ctx, job, legacy);
    if (job.parked) {
      if (agentJob(job) || ![...ctx.jobs.values()].some(other => other.owner === job.owner && !other.parked && !agentJob(other) &&
        (coding(job.action) && other.action === "review" || ["code", "review"].includes(job.action) && other.action === "repair")) ||
        [...ctx.jobs.values()].filter(other => other.owner === job.owner && other.parked).length !== 1) fail("Invalid suspended assignment");
    } else if (!agentJob(job)) {
      if (busy.has(job.owner) || coding(job.action) && awaitingCI(ctx, job.owner) && !job.resumed) fail("Duplicate saved assignment");
      busy.add(job.owner);
    }
    if (legacy) for (const key of ["recovery", "streak", "flow", "opportunity", "entry"]) delete job[key];
    for (const name of ["units", "left", "ready", "effort", "after", "productiveSeconds"]) whole(job[name], 0, Number.MAX_SAFE_INTEGER, `saved ${name}`);
    held += whole(job.pay, 0, 200, "reserved coins");
  }
  if (!legacy) restoreFlow(ctx, people, saved.minds);
  const { issued, reserved, available, paid, expired } = ctx.payroll;
  if (held !== reserved || issued !== reserved + available + paid + expired || ctx.jobs.size > MAX_PEOPLE * 10 ||
      ctx.items.size > MAX_ENTITIES) fail("Invalid saved playbook ledger");
  for (const [id, actor] of actors) {
    if (!people.has(id) || sessions(ctx, id).length > developer(ctx.config, id).sessionLimit) fail("Invalid saved developer");
    host.restore(id, actor);
    ctx.held.add(id);
  }
  host.resumeWork(saved.work);
  return ctx;
}

/** One local board per world. There is no polling timer or shared RNG stream. */
export function createPlaybooks(host, saved) {
  const step = Math.round(host.game.step * DAY / GAME_DAY * SCALE);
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
  function current() {
    if (ctx) return ctx;
    const view = fresh(host, step);
    for (const book of unassigned.values()) view.books.set(book.id, compile(host, host.model, book, [], false));
    return view;
  }
  const ready = id => host.capacity(id) > 0 && (ctx?.held.has(id) || host.ready(id));
  function record(type, detail) {
    const event = { time: ctx.now, ...detail };
    ctx.trace.push({ type, ...event });
    if (ctx.trace.length > TRACE) ctx.trace.shift();
    host.emit(`playbook:${type}`, structuredClone(event));
    version++;
  }
  // A detour replaces the actor's route, not their personal claim or remaining work.
  function resumePersonal(id) {
    const job = assigned(ctx, id);
    if (!job || job.phase === "preparing") return;
    const seat = ctx.meeting?.room?.seats[id];
    if (seat) {
      seat.trip = true;
      if (!travelLeft(job)) job.returning = HOUR;
      return;
    }
    const travel = host.travel(id, destination(job));
    if (travel === false) release(job, "route unavailable", false);
    else if (!travelLeft(job)) job.returning = travel;
  }
  function release(job, result, valid) {
    const walking = travelLeft(job) && onSite(ctx, job.owner) === job;
    if (!ctx.jobs.delete(job.seat)) return;
    const { payroll, now } = ctx, { owner, target, action, rule, pay } = job;
    releaseFocus(ctx, job, valid);
    payroll.reserved -= pay;
    if (valid) payroll.paid += pay;
    else if (payroll.period === job.period) payroll.available += pay;
    else payroll.expired += pay;
    if (job.cooldown) ctx.cooldowns.set(cooldownKey(rule, target), now + job.cooldown * 60);
    const p = ctx.items.get(target);
    if (action === "investigate" && p?.alert) p.alert.outcome = result;
    if (walking && !ctx.meeting?.room?.seats[owner]) host.stop(owner);
    if (visiting(job) && host.roster().includes(owner)) resumePersonal(owner);
    if (action === "review" || action === "repair" && !job.assisted) {
      const parked = [...ctx.jobs.values()].find(j => j.owner === owner && j.parked);
      if (parked) {
        delete parked.parked;
        if (action === "repair") parked.resumed = true;
        if (host.roster().includes(owner) && !sessions(ctx, owner).some(visiting)) resumePersonal(owner);
      }
    }
    const previous = ctx.last.get(owner);
    const last = { owner, action, rule, target, result, time: now, pay: valid ? pay : 0, earned: (previous?.earned ?? 0) + (valid ? pay : 0) };
    ctx.last.set(owner, last);
    record(valid ? "completed" : "cancelled", last);
    if (valid && action === "chat") host.say(owner, result);
    ctx.dirty = true;
  }
  function cancel(id, reason) {
    for (const job of ctx.jobs.values()) if (job.target === id) release(job, reason, false);
  }

  // Called at mutation boundaries, not on the next render: green followed by red is a new episode even in one tick.
  function observe(before, model) {
    if (!ctx) return;
    if (before.name !== model.name) ctx.seed = host.game.seed ?? model.name;
    ctx.model = model;
    for (const e of model.entities) if (e.kind === "feature" && e.state === "shipped" && before.byId.get(e.id)?.state !== "shipped")
      ctx.stats.featuresShipped++;
    const ci = workflowCI(model, "pull_request");
    if (ci?.build !== ctx.ci?.build || ci?.test !== ctx.ci?.test) ctx.dirty = true;
    ctx.ci = ci;
    const ids = new Set([...before.entities, ...model.entities].filter(e => isWork(e) || e.kind === "hall").map(e => e.id));
    const people = new Set(host.roster());
    for (const id of ctx.minds.keys()) if (!people.has(id)) ctx.minds.delete(id);
    for (const id of ctx.held) if (!people.has(id) || before.byId.get(id)?.script !== model.byId.get(id)?.script) {
      for (const job of ctx.jobs.values()) if (job.owner === id) release(job, "Developer unavailable", false);
      ctx.held.delete(id);
    }
    for (const id of ids) {
      const old = before.byId.get(id), e = model.byId.get(id);
      if (before.name === model.name && old && e && old.kind === e.kind && old.state === e.state &&
          old.checks === e.checks && old.requireCI === e.requireCI && old.review === e.review && old.author === e.author && old.assignee === e.assignee &&
          old.closes === e.closes && old.size === e.size && old.repo === e.repo && old.branch === e.branch &&
          JSON.stringify(old.reviewers) === JSON.stringify(e.reviewers) &&
          JSON.stringify(old.related) === JSON.stringify(e.related) &&
          JSON.stringify(old.work) === JSON.stringify(e.work) &&
          JSON.stringify(old.debtMetrics) === JSON.stringify(e.debtMetrics) &&
          (!host.intelligence || old.label === e.label && old.body === e.body && JSON.stringify(old.labels) === JSON.stringify(e.labels))) continue;
      ctx.dirty = true;
      for (const book of ctx.books.values()) book.update(id, e);
      let p = ctx.items.get(id);
      if (!isTarget(e)) {
        if (p?.repair) {
          ctx.outcomes.set(id, repairRow(ctx, p, e?.state === "merged" ? "merged" : "closed"));
          if (ctx.outcomes.size > MAX_ENTITIES) ctx.outcomes.delete(ctx.outcomes.keys().next().value);
        }
        if (p?.kind === "issue" && e?.state === "closed" && ctx.linked.has(id)) {
          ctx.stats.issuesDelivered++;
          ctx.stats.issueLeadSeconds += ctx.now - p.opened;
        }
        if (p) retire(ctx, p, e?.state === "merged");
        if (p && e?.state === "merged") {
          if (p.kind === "pull") {
            ctx.merges = ctx.merges.filter(m => m.time >= ctx.now - WEEK);
            ctx.merges.push({ time: ctx.now, repo: old.repo || before.name, domain: p.domain, regions: p.regions });
            mergeFiles(ctx.main, e.work?.files ?? p.files);
            const push = !host.history && workflowCI(model, "push");
            // Only the latest merged head can update Town Hall.
            ctx.mainCI = push ? { ...startBuild(ctx, null, push), target: id } : null;
          }
          collide(ctx, p);
          ctx.stats.merges++;
          record("merged", { target: id, head: p.head });
        }
        cancel(id, "Target no longer open");
        ctx.items.delete(id);
        continue;
      }
      const same = p && p.kind === e.kind && before.name === model.name && old?.repo === e.repo;
      if (!same || p.head !== headOf(e) || p.domain !== domainOf(e) || old?.author !== e.author ||
          old?.work?.authorId !== e.work?.authorId || old?.work?.sponsor !== e.work?.sponsor ||
          JSON.stringify(p.regions) !== JSON.stringify(regionsOf(ctx.seed, e, model.name)) ||
          (e.work?.files ? JSON.stringify(p.files) !== JSON.stringify(e.work.files) : old?.work?.files)) {
        cancel(id, "Target replaced");
        const alert = same && p.alert;
        if (p) retire(ctx, p, false);
        ctx.outcomes.delete(id);
        p = item(ctx, e);
        if (alert) p.alert = alert;
        ctx.items.set(id, p);
      }
      p.priority = e.work?.priority ?? "maintenance";
      p.required = e.work?.requiredReviewers ?? ctx.config.requiredReviewers;
      if (p.ci && e.checks !== "pending") p.ci = null;
      if (!host.history && becameReady(before, model, e)) {
        const readyCI = workflowCI(model, "ready_for_review");
        if (readyCI && e.checks !== "failure") {
          p.readyCI = readyCI;
          p.tested = false;
        }
      }
      if (e.checks === "failure") delete p.readyCI;
      if (e.checks !== "failure") delete p.failedRun;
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
  }

  function publish(p, changes, event = null) {
    host.publish(new Map([[p.id, changes]]), event && { id: p.id, ...event });
  }
  function reconcile(p) {
    const pull = ctx.model.byId.get(p.id);
    if (pull.state === "draft") return waitFor(p, ctx.now, null);
    const ready = approved(p, pull);
    if (!ctx.jobs.has(seat("repair", p.id)))
      waitFor(p, ctx.now, p.ci || ready ? null : needsRepair(p, pull) ? "repair" : "review");
    if (pull.review === "approved" && !ready) publish(p, { review: "pending" });
    if (ready) {
      if (pull.review !== "approved") publish(p, { review: "approved" });
      host.merge(p.id);
    }
  }

  function finish(job) {
    const { target, action, owner } = job, p = ctx.items.get(target), d = developer(ctx.config, owner);
    if (!p || p.head !== job.head || !ctx.held.has(owner)) return release(job, "Assignment expired", false);
    const reason = eligible(ctx, d, p, action);
    if (reason && reason !== "Waiting for a team briefing") return release(job, reason, false);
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
      if (job.outcome !== "rerun") return release(job, job.outcome, true);
      const run = p.failedRun;
      if (!run || run.attempt || !run.test) return release(job, "No eligible failed run", true);
      release(job, "rerun", true);
      p.ci = { ...run, owner: null, attempt: 1, start: ctx.now, due: ctx.now + run.seconds };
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
      const work = { domain: p.domain, priority: p.priority, regions: job.regions, files: job.files, head: `submission:${p.episode}`, [agent ? "sponsor" : "authorId"]: owner };
      if (e.work?.requireCI != null) work.requireCI = e.work.requireCI;
      job.submitting = true;
      if (job.strategy) work.strategy = job.strategy;
      const checks = agent && job.ci ? (job.ciFailure ? "failure" : "success") : ctx.ci ? "pending" : null;
      const id = host.submit(e.id, agent ? "copilot" : ctx.model.byId.get(owner).avatar, owner, work, checks, job.debtPlan, job.changedLines,
        agent ? copilotPullBody : "", job.draft ? "draft" : "open");
      if (!id) return release(job, "Town capacity reached", false);
      ctx.stats.submissions++;
      const pull = ctx.items.get(id);
      pull.managed = true;
      pull.implementationSeconds = job.productiveSeconds;
      if (job.ci) pull.implementationCISeconds = job.ci.seconds;
      if (job.ciFailure === "flake") pull.failedRun = job.ci;
      else if (job.ci) pull.agentCI = job.ci;
      if (checks === "pending") pull.ci = startBuild(ctx, owner);
      release(job, `Submitted ${job.draft ? "draft " : ""}${id}`, true);
      return;
    }
    p.extra = job.lateConflict ?? 0;
    p.conflicts = Number(!!p.extra);
    if (action === "repair") {
      revise(ctx, p, d, job);
      p.files = job.files;
      p.ci = !job.assisted && ctx.ci ? startBuild(ctx, owner) : null;
      if (job.ciFailure === "flake") p.failedRun = job.ci;
      else if (job.ci) p.agentCI = job.ci;
      p.failedCheck = null;
      p.tested = false;
      ctx.stats.repairs++;
      release(job, "Submitted repair", true);
      const pull = ctx.model.byId.get(p.id);
      publish(p, { size: pull.size + job.changedLines, checks: job.ci ? (job.ciFailure ? "failure" : "success") : p.ci ? "pending" : null, review: "pending",
        work: { ...pull.work, regions: p.regions, files: p.files, head: p.head } },
        { type: "pull:repaired", by: owner, assisted: job.assisted, revision: p.revision });
      record("rerequested", { target, head: p.head, by: owner, findings: job.findings });
      return;
    }
    p.reviewers.push(owner);
    p.repair.reviews++;
    const changes = findDefects(ctx, p, d, job.productiveSeconds);
    if (!changes) p.votes.push(owner);
    ctx.stats.reviews++;
    release(job, changes ? "Changes requested" : "Approved", true);
    const ready = approved(p, ctx.model.byId.get(p.id));
    publish(p, { review: changes ? "changes" : ready ? "approved" : "pending" },
      { type: "pull:reviewed", by: owner, verdict: changes ? "changes" : "approved" });
    if (ready) host.merge(p.id);
  }

  // Briefed residents walk to the meeting room, take a place at the table and walk back before it ends.
  // Anyone interrupted mid-trip resumes that trip from the room once the meeting is over.
  function convene(was) {
    const m = ctx.meeting;
    if (was?.room && was !== m) for (const [id, s] of Object.entries(was.room.seats)) {
      const job = onSite(ctx, id);
      if (s.trip && ctx.held.has(id) && travelLeft(job)) host.travel(id, destination(job));
    }
    if (!m) return;
    if (!m.room) {
      if (m.people.length && !m.id.startsWith("calendar:")) record("meeting", { rule: m.id, action: m.action });
      const ids = m.people.filter(id => ctx.held.has(id)), walk = Math.floor((m.end - ctx.now) / 4);
      m.room = { leave: m.end - walk, seats: {}, walkers: {} };
      if (walk) ids.forEach((id, i) => {
        const { lot, seated } = host.actor(id), job = onSite(ctx, id);
        if (!host.meet(id, i, ids.length)) return;
        m.room.seats[id] = { lot, sit: !!lot && seated === lot, trip: travelLeft(job) > 0 };
        m.room.walkers[id] = walk;
      });
      ctx.dirty = true;
    } else if (ctx.now >= m.room.leave && !m.room.adjourned) {
      m.room.adjourned = true;
      for (const [id, s] of Object.entries(m.room.seats)) {
        const job = onSite(ctx, id), lot = !s.trip ? s.lot : travelLeft(job) ? null : HALL;
        if (lot && ctx.held.has(id) && host.walk(id, lot, !s.trip && s.sit)) m.room.walkers[id] = m.end - ctx.now;
      }
      ctx.dirty = true;
    }
  }
  function stepBoard() {
    if (ctx.wake <= ctx.now) ctx.dirty = true;
    if (ctx.dirty && !host.history) for (const [type, detail] of stepCommunity(ctx, host)) record(type, detail);
    const run = ctx.mainCI;
    if (run && run.due <= ctx.now) {
      ctx.mainCI = null;
      const failure = finishAttempt(ctx, run, ["push", ctx.model.name, run.target, ctx.stats.merges], [...ctx.main.values()]);
      const flake = failure === "flake";
      const status = failure ? "failure" : "success";
      host.publish(new Map([[HALL, { status }]]));
      record("main-checks", { target: run.target, checks: status, failedCheck: flake ? "test" : failure, flake, flakePercent: run.flakePercent });
    }
    for (const job of [...ctx.jobs.values()].sort(byOwner)) {
      if (ctx.jobs.get(job.seat) !== job || humanPhase(job) === "preparing") continue;
      const answering = job.response?.phase === "answering";
      const event = transition(ctx, job, host);
      if (answering && !job.response) resumePersonal(job.owner);
      if (event === "complete") finish(job);
      else if (event) release(job, event, false);
    }
    if (ctx.dirty) {
      const changes = checkBatch(ctx);
      if (changes.size) {
        host.publish(changes);
        for (const [id, { checks }] of changes) {
          const p = ctx.items.get(id);
          record("checks", { target: id, head: p.head, checks, findings: known(p).map(b => b.type) });
        }
      }
      for (const p of ctx.items.values()) if (p.managed) reconcile(p);
    }
    const was = ctx.meeting;
    calendar(ctx);
    convene(was);
    for (const job of ctx.jobs.values()) if (humanPhase(job) === "preparing" && !job.left) {
      const event = transition(ctx, job, host);
      if (event) release(job, event, false);
    }
    if (!ctx.dirty) return;
    if (onDuty(ctx.now)) for (const id of ctx.held) {
      const m = ctx.minds.get(id);
      if (m?.pending.length && !meeting(ctx, id) && host.capacity(id)) service(ctx, id, assigned(ctx, id));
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
    if (!onDuty(ctx.now)) return;
    const ids = [...staff].filter(id => ctx.held.has(id));
    ctx.waiting.clear();
    for (const { id, pick, reasons, todo, reason, deferred } of decide(ctx, ids, person => unavailable(ctx, person, ready), { claimsOnly: true, study: host.study })) {
      const m = ctx.minds.get(id);
      if (m) {
        reviewQueue(ctx, m, deferred);
        if (!pick && !assigned(ctx, id) && (awaitingCI(ctx, id) || deferred?.length || reason === "Not enough payroll")) ctx.waiting.add(id);
      }
      if (!pick) continue;
      const item = ctx.items.get(pick.target);
      if (!item) continue;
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
          record("suspended", { owner: id, target: personal.target, for: pick.target });
        }
        for (const other of ctx.minds.values()) if (other.reviews.length)
          other.reviews = other.reviews.filter(r => r.target !== pick.target);
      }
      if (pick.action === "repair") waitFor(item, ctx.now, "repair");
      if (pick.action === "review" || pick.action === "repair") waitFor(item, ctx.now, null);
      const job = assignment(ctx, pick);
      ctx.payroll.available -= job.pay;
      ctx.payroll.reserved += job.pay;
      ctx.jobs.set(job.seat, job);
      if (job.broadcast) ctx.wake = Math.min(ctx.wake, job.broadcast.expires);
      record("claimed", { ...describe(pick), head: job.head, episode: job.key[3],
        alternatives: todo.filter(o => o !== pick).slice(0, 3).map(describe), rejected: reasons.slice(0, 3) });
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
  }

  let staffVersion = -1, staff, developerCount, idleUntil = 0, intelligenceRevision;
  const blocked = new Set();
  function tick() {
    if (!ctx) return;
    if (intelligenceRevision !== host.intelligence?.revision) {
      intelligenceRevision = host.intelligence?.revision;
      ctx.dirty = true;
    }
    if (staffVersion !== catalogVersion) {
      staff = new Set(activeIds(ctx));
      developerCount = [...staff].filter(id => ctx.config.developers[id]?.role !== "pm").length;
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
    for (const id of ctx.held) if (!ids.has(id)) ctx.held.delete(id);
    for (const id of ids) {
      if (!host.capacity(id)) blocked.add(id);
      if (!ctx.held.has(id) && host.ready(id)) { ctx.held.add(id); ctx.dirty = true; }
      if (!ctx.held.has(id) || ctx.config.developers[id]?.role === "pm") continue;
      const m = resident(ctx, id), incident = host.incident(id);
      if (incident && incident !== m.incident) {
        accept(ctx, assigned(ctx, id), requestFor(ctx, id, "incident", "respond", `incident:${incident}`, "emergency"));
        ctx.dirty = true;
      }
      m.incident = incident;
    }
    const ticks = ctx.fraction + step, end = ctx.now + Math.floor(ticks / SCALE);
    ctx.capacitySeconds += (scheduledSeconds(end) - scheduledSeconds(ctx.now)) * developerCount;
    ctx.fraction = ticks % SCALE;
    if (!ctx.dirty && ctx.now < idleUntil) idle(ctx, Math.min(end, idleUntil));
    while (ctx.now < end) {
      stepBoard();
      idleUntil = interval(ctx, end, host) ?? 0;
    }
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
    const draft = { ...view, books, emit: null, minds: structuredClone(view.minds), ledger: structuredClone(view.ledger), stats: { ...view.stats },
      jobs: structuredClone(view.jobs), reports: structuredClone(view.reports), payroll: { ...view.payroll },
      items: new Map(view.items), epochs: new Map(view.epochs) };
    projectChecks(draft);
    calendar(draft);
    const error = overflow(draft);
    if (error) fail(error);
    const pending = pendingChecks(draft);
    const choices = decide(draft, activeIds(draft), d => pending ? "Waiting for checks" : unavailable(draft, d, ready));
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
  function apply(view, books) {
    const error = overflow({ books });
    if (error) fail(error);
    const meetings = scheduledMeetings({ ...view, books }, false);
    for (let i = 1; i < meetings.length; i++) {
      if (meetings[i].start < meetings[i - 1].start + meetings[i - 1].minutes)
        fail(`Meetings overlap: ${meetings[i - 1].id} and ${meetings[i].id}`);
    }
    const changed = [...books.values()].filter(book => view.books.get(book.manifest.id) !== book);
    if (!changed.length) return;
    ctx = view;
    ctx.books = books;
    if (meetings.length) host.ensureMeetingRoom();
    unassigned.clear();
    catalogVersion++;
    ctx.dirty = true;
    for (const book of changed) {
      const id = book.manifest.id;
      if (book.enabled) record("enabled", { id, developers: book.developers.map(d => d.id) });
      else record("disabled", { id });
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
  }
  function enable(input, people) {
    requireEditor();
    const view = current();
    apply(view, bind(view, entry(input, people)));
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
    record("disabled", { id });
  }
  const activity = job => {
    const m = ctx.minds.get(job.owner);
    const state = job.task && m?.task === job.task ? m.state : null;
    return { action: job.action, target: job.target, cognitiveState: state,
      phase: !job.returning && state && state !== "inFlow" ? state : humanPhase(job) };
  };
  const paused = id => !onDuty(ctx.now) ? "Off shift" : !host.capacity(id) ? "On-call recovery" : meeting(ctx, id) ? "In a meeting" :
    ctx.minds.get(id)?.until > ctx.now ? "Handling an interruption" : null;
  // The map needs current work without ranking offers or copying the inspector history each frame.
  function currentWork(id) {
    if (!ctx?.jobs.size || paused(id) && ctx.minds.get(id)?.state !== "interrupted") return null;
    const job = attention(ctx, id);
    return job ? activity(job) : null;
  }
  function status(id) {
    if (!ctx || !host.roster().includes(id)) return null;
    const claims = rememberedClaims(ctx, id);
    if (!claims.length && !ctx.last.has(id) && !ctx.held.has(id) && !activeIds(ctx).includes(id)) return null;
    const [result] = ctx.error ? [{ reason: ctx.error, todo: [], reasons: [] }] : decide(ctx, [id], d => unavailable(ctx, d, ready));
    const doing = attention(ctx, id), personal = assigned(ctx, id), preempted = onDuty(ctx.now) && !host.capacity(id);
    const details = job => ({ rule: job.rule, ...activity(job),
      ...(job.phase === "debug" && { failure: { check: job.fault.check, path: job.files[job.fault.index].path } }),
      score: job.score, flow: cognitive(job) && sufficient(ctx, job),
      uninterruptedSeconds: job.task && ctx.minds.get(id)?.task === job.task ? ctx.minds.get(id).seconds : 0, pay: job.pay });
    const parked = [...ctx.jobs.values()].find(j => j.owner === id && j.parked);
    return structuredClone({
      cognition: cognition(ctx, id),
      doing: !preempted && doing ? details(doing) : null,
      interrupted: preempted && doing ? details(doing) : personal && personal !== doing ? details(personal) : parked ? details(parked) : null,
      awaitingCI: awaitingCI(ctx, id), sessions: sessions(ctx, id).map(job => ({ ...details(job), phase: job.phase })),
      paused: paused(id), rememberedClaims: claims,
      reason: result.reason, todo: result.todo.map(describe), rejected: result.reasons, last: ctx.last.get(id),
    });
  }
  function inspect(id) {
    const p = ctx?.items.get(id);
    if (!p) return null;
    const owners = [...ctx.jobs.values()].filter(job => job.target === id).map(j => j.owner);
    const managed = p.kind === "pull" && policy(ctx, p);
    let reason = ctx.error;
    if (!reason && owners.length) reason = `Claimed by ${owners.join(", ")}`;
    if (!reason && ctx.model.byId.get(id).state === "draft") reason = "Draft not ready for review";
    if (!reason && managed) reason = waiting(p);
    if (!reason && p.alert?.outcome) reason = `${p.alert.outcome} - checks still failing`;
    const files = ctx.jobs.get(seat(p.kind === "pull" ? "repair" : "code", id))?.files ?? p.files;
    const job = ctx.jobs.get(seat("repair", id));
    const repair = p.repair && { ...publicRepair(p, ctx.now), owner: job?.action === "repair" ? job.owner : null,
      phase: job && activity(job).phase, flow: job && cognitive(job) && sufficient(ctx, job), paused: job && !agentJob(job) ?
        paused(job.owner) || (job.parked ? "Reviewing another PR" : attention(ctx, job.owner) !== job ? "Steering an agent" : null) : null };
    return structuredClone({ managed, head: p.head, domain: p.domain, files, owners, reason, votes: p.votes, required: p.required, repair,
      failedCheck: p.failedCheck, history: p.history,
      findings: known(p).map(({ id, type, found: source, category, kind, severity, blocking, remainingMinutes }) =>
        ({ id, type, source, category, kind, severity, blocking, remainingMinutes })), conflicts: p.conflicts, alert: p.alert });
  }
  function repairs(truth = false) {
    if (!ctx) return [];
    const rows = [...ctx.outcomes.values()];
    for (const p of ctx.items.values()) if (p.repair) rows.push(repairRow(ctx, p, ctx.model.byId.get(p.id).state, truth === true));
    return structuredClone(rows.map(row => ({ ...row, capacityMinutes: ctx.capacitySeconds / 60 })));
  }
  function waiting(p) {
    const id = p.id, pull = ctx.model.byId.get(id);
    if (p.ci && pull.requireCI !== false) return "Waiting for CI";
    const repair = needsRepair(p, pull);
    if (!repair && !checksAllowMerge(pull)) return pull.checks ? "Waiting for green checks" : "Required CI check is missing";
    if (!repair && approved(p, pull)) {
      if (pull.stack?.blockingPR) return `Waiting for ${pull.stack.blockingPR}`;
      return host.awaitsAdoption(id) ? "Waiting for adoption" : "Waiting for merge";
    }
    const action = repair ? "repair" : "review";
    const staff = new Set();
    for (const book of ctx.books.values()) if (book.enabled && book.rules.some(r => r.action.id === action && r.targets.has(id))) {
      for (const d of book.developers) staff.add(d.id);
    }
    const qualified = host.roster().filter(d => staff.has(d) && competency(developer(ctx.config, d), p.domain) != null &&
      (repair || !p.contributors.includes(d) && !p.reviewers.includes(d)));
    if (repair && !qualified.length) return "Repair needed: no qualified developer assigned";
    if (!repair && p.votes.length + qualified.length < p.required) return "Not enough qualified reviewers";
    const choices = decide(ctx, qualified, d => unavailable(ctx, d, ready), { onlyTarget: id, onlyAction: action });
    if (choices.some(c => c.pick)) return repair ? "Repair needed" : "Waiting for review";
    const reasons = [...new Set(choices.map(c => c.reason))].join("; ");
    return repair ? `Repair needed: ${reasons}` : reasons;
  }
  function delivery() {
    if (!ctx) return null;
    const { stats } = ctx, cleanMerges = stats.managedMerges - stats.defectiveMerges;
    return { cleanMerges, features: stats.featuresShipped, teamValue: cleanMerges * VALUE["create-pull-request"].value,
      meanIssueLead: stats.issuesDelivered ? stats.issueLeadSeconds / stats.issuesDelivered : null };
  }
  function snapshot() {
    if (!ctx) return null;
    const { now, payroll, stats, trace, ledger, meeting: briefing } = ctx;
    const seconds = ciSeconds(ctx);
    return structuredClone({ now, payroll, stats, trace, ledger, flow: [...ctx.minds.keys()].map(id => ({ id, ...flowRow(ctx, id) })),
      delivery: delivery(), community: communitySummary(ctx),
      main: [...ctx.main.values()], meeting: briefing?.end ?? null, onDuty: onDuty(now),
      error: ctx.error, ciSeconds: seconds, flakePercent: testFlakePercent(ctx), mainCI: ctx.mainCI, build: buildBand(seconds / 60) });
  }
  function save() {
    if (!ctx) return unassigned.size ? { version: 1, repo: host.model.name, unassigned: [...unassigned.values()] } : null;
    const { seed, config, now, fraction, meeting, reports, trace, payroll, stats, ledger } = ctx;
    return structuredClone({ version: 6, minds: [...ctx.minds], repo: ctx.model.name, main: [...ctx.main.values()], mainCI: ctx.mainCI, seed, config, step, now, fraction, meeting, reports, trace, payroll, stats, ledger,
      outcomes: [...ctx.outcomes.values()], capacitySeconds: ctx.capacitySeconds, community: ctx.community,
      observingSince: ctx.observingSince, merges: ctx.merges.filter(m => m.time >= now - WEEK),
      quality: ctx.quality, nextChoice: ctx.nextChoice, work: host.saveWork(),
      books: booksOf(ctx), actors: [...ctx.held].map(id => [id, host.actor(id)]), items: [...ctx.items], epochs: [...ctx.epochs],
      jobs: [...ctx.jobs], cooldowns: [...ctx.cooldowns], last: [...ctx.last] });
  }
  function room() {
    const m = ctx?.meeting;
    return structuredClone({ meetings: ctx ? scheduledMeetings(ctx) : host.game.simulation.meetings, now: ctx?.now ?? null,
      session: m ? { id: m.id, action: m.action, mandatory: m.mandatory, end: m.end, people: m.people,
        knowledge: m.reports.map(r => ({ target: r.key, sharingPercent: r.sharingPercent ?? ctx.config.sharingPercent })),
        present: Object.keys(m.room?.seats ?? {}) } : null });
  }
  function request(id, input) {
    requireEditor();
    if (!ctx || !activeIds(ctx).includes(id) || developer(ctx.config, id).role !== "developer") fail("Select an active developer");
    return notify(ctx, id, input);
  }
  function comment({ target, agent, by, text }) {
    if (!ctx || host.history || !agent && !text?.includes("?")) return;
    const item = ctx.items.get(target);
    if (!item) return;
    const recipient = item.kind === "issue" ? ctx.model.byId.get(target).work?.assigneeId ?? ctx.jobs.get(seat("code", target))?.owner :
      item.author ?? item.sponsor;
    if (!recipient || !ctx.held.has(recipient) || by === recipient || developer(ctx.config, recipient).role !== "developer") return;
    notify(ctx, recipient, { source: agent ? "agent" : "question", activity: agent ? "read comment" : "answer question",
      target, seconds: 60 });
  }
  const api = Object.freeze({ pin, enable, disable, preview, previewAssignments, setAssignments, currentWork, status, inspect, snapshot, delivery, save, room,
    request, repairs, flow: id => flowRow(ctx, id), community: () => ctx ? structuredClone(communitySummary(ctx)) : null,
    roster: host.roster, entries: () => ctx ? structuredClone(booksOf(ctx)) :
      [...unassigned.values()].map(manifest => ({ manifest, developers: [], enabled: false })),
    coverage: () => structuredClone(ctx?.suites ?? suites(host.game.simulation)),
    get catalogVersion() { return catalogVersion; },
    get version() { return version; }, get settings() { return ctx?.config ?? host.game.simulation; },
  });
  return { api, tick, observe, comment, get active() { return !!ctx; }, holds: id => ctx?.held.has(id),
    consequences: id => consequences(ctx?.items.get(id)),
    reliability: id => ctx?.outcomes.get(id)?.reliability,
    pushStatus() {
      if (!ctx || host.history) return;
      if (workflowCI(ctx.model, "push")) return "running";
      if (ctx.mainCI) return "pending";
    },
    removeResident(id) {
      if (ctx) apply(ctx, withAssignments(ctx, id, [], true));
    },
    busy: id => ctx && (ctx.meeting?.people.includes(id) || [...ctx.jobs.values()].some(job => job.owner === id)),
    manages: id => !!ctx?.items.get(id)?.managed,
    permits(id, action) {
      const p = ctx?.items.get(id);
      if (action === "merge" && p?.readyCI && ctx.model.byId.get(id).requireCI !== false) return false;
      return !p || !policy(ctx, p) || (action === "merge" && approved(p, ctx.model.byId.get(id)));
    },
  };
}
