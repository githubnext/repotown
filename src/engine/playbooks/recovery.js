import { fail, oneOf } from "../util.js";
import { draw, fields, whole } from "./manifest.js";

export const recoveryPolicies = ["fail-fast", "one-immediate", "backoff", "classified", "budgeted", "adaptive"];
export const failureClasses = ["code", "flake", "environment", "dependency", "rate-limit", "authorization", "timeout", "ambiguous", "unknown"];
const transient = ["flake", "environment", "dependency", "rate-limit", "timeout"];
export const MAX_RETRIES = 10;
const limits = {
  maxRetries: [2, 0, MAX_RETRIES], budget: [10, 0, 100000], deadlineSeconds: [14400, 1, 604800],
  backoffSeconds: [300, 1, 86400], jitterPercent: [25, 0, 100], overload: [2, 1, 1000],
  incidentPercent: [0, 0, 100], windowSeconds: [3600, 1, 86400], durationSeconds: [900, 1, 86400],
  classifierPercent: [100, 0, 100], unsafePercent: [0, 0, 100], duplicatePercent: [0, 0, 100],
  escalationSeconds: [600, 1, 86400], operationPercent: [0, 0, 100],
};

export function recoverySettings(input) {
  const at = "game.simulation.recovery";
  fields(input, ["policy", "provenance", "operationClass", ...Object.keys(limits)], at);
  oneOf(input.policy, recoveryPolicies, `${at}.policy`);
  const { policy, provenance = "synthetic:teaching", operationClass = "timeout" } = input;
  oneOf(operationClass, ["rate-limit", "authorization", "ambiguous", "timeout", "dependency"], `${at}.operationClass`);
  if (typeof provenance !== "string" || !provenance.trim() || provenance.length > 160) fail("Invalid recovery provenance");
  const values = Object.fromEntries(Object.entries(limits).map(([key, [initial, lo, hi]]) =>
    [key, whole(key in input ? input[key] : initial, lo, hi, `${at}.${key}`)]));
  if (values.durationSeconds > values.windowSeconds) fail("Incident duration exceeds window");
  return { policy, provenance, operationClass, ...values };
}

// Counter-based tickets: unrelated attempts never advance the incident stream.
export function environment(seed, time, config) {
  const window = Math.floor(time / config.windowSeconds);
  const ticket = [seed, "recovery", window];
  if (draw(100, ...ticket, "active") >= config.incidentPercent) return null;
  const start = window * config.windowSeconds + draw(config.windowSeconds - config.durationSeconds + 1, ...ticket, "start");
  const end = start + config.durationSeconds;
  if (time < start || time >= end) return null;
  const kind = ["network", "dependency", "runner", "provider"][draw(4, ...ticket, "kind")];
  return { id: `${kind}:${window}`, kind, start, end, scope: kind === "runner" ? "repository" : "provider" };
}

export function classify(failure, incident, confidence, ticket) {
  const truth = incident ? incident.kind === "dependency" ? "dependency" : "environment" :
    ["build", "test"].includes(failure) ? "code" : failureClasses.includes(failure) ? failure : "unknown";
  const failureClass = ticket < confidence ? truth : "unknown";
  return { failureClass, confidence, retryable: transient.includes(failureClass),
    scope: incident?.scope ?? (truth === "code" ? "workflow" : "attempt") };
}

export function workflowFailure(ctx, run) {
  const config = ctx.config.recovery;
  if (!config) return false;
  run.incident = environment(ctx.seed, run.start, config);
  if (run.incident) return true;
  if (config.operationPercent && draw(100, ctx.seed, run.ref, run.trigger, "operation", run.attempt) < config.operationPercent) {
    run.operationFailure = config.operationClass;
    return true;
  }
  return false;
}

const budgeted = policy => policy === "budgeted" || policy === "adaptive";
const retryLimit = ({ policy, maxRetries }) => policy === "fail-fast" ? 0 :
  policy === "one-immediate" ? Math.min(1, maxRetries) : maxRetries;
export function recoveryDecision(config, episode, now, queued, remaining, seed) {
  const { policy, backoffSeconds, jitterPercent } = config;
  const retries = episode.attempts.length - 1;
  if (now >= episode.deadline) return { action: "cancel" };
  if (policy === "fail-fast") return { action: "fail-final" };
  if (episode.failureClass === "code") return { action: "repair" };
  if (["ambiguous", "authorization"].includes(episode.failureClass) ||
      policy === "adaptive" && (!episode.idempotent || !episode.retryable)) return { action: "escalate" };
  if (policy === "classified" && !episode.retryable) return { action: "fail-final" };
  if (policy === "adaptive" && (queued >= config.overload || retries && episode.failureClass === "flake"))
    return { action: "quarantine" };
  if (retries >= retryLimit(config) || budgeted(policy) && !remaining)
    return { action: policy === "adaptive" ? "escalate" : "fail-final" };
  const base = backoffSeconds * 2 ** retries;
  const spread = Math.floor(base * jitterPercent / 100);
  const delay = ["backoff", "adaptive"].includes(policy) ?
    base - spread + draw(2 * spread + 1, seed, episode.correlationId, "jitter", retries) : 0;
  const earliest = now + delay;
  return earliest >= episode.deadline ? { action: "cancel" } : { action: delay ? "retry-later" : "retry-now", earliest };
}

export function queueAttempt(ctx, run) {
  const config = ctx.config.recovery;
  if (!config) return;
  const ledger = ctx.pool.recovery ??= { remaining: config.budget, episodes: {} };
  if (!run.attempt) {
    run.episodeId = `run:${run.serial}`;
    const correlationId = JSON.stringify([run.kind, run.ref, run.trigger ?? "opened"]);
    ledger.episodes[run.episodeId] = { id: run.episodeId, correlationId, kind: run.kind, ref: run.ref,
      idempotent: draw(100, ctx.seed, correlationId, "unsafe") >= config.unsafePercent,
      attempts: [], first: null, eventual: null, masked: false, human: [], duplicateEffects: 0 };
  }
  const episode = ledger.episodes[run.episodeId];
  if (episode?.attempts.length !== run.attempt || run.attempt && (run.kind !== "pr" || !episode.authorizedBy ||
      run.attempt > retryLimit(config) || JSON.stringify(run.ref) !== JSON.stringify(episode.ref) ||
      !["retry-now", "retry-later"].includes(episode.action) || episode.earliest < ctx.now || episode.earliest >= episode.deadline))
    fail("Invalid recovery admission");
  if (run.attempt) {
    if (budgeted(config.policy)) {
      if (!ledger.remaining) fail("Exhausted recovery budget");
      ledger.remaining--;
    }
    run.notBefore = episode.earliest;
    run.deadline = episode.deadline;
    episode.action = "queued";
  }
  episode.attempts.push({ serial: run.serial, queuedAt: ctx.now, earliest: run.notBefore ?? ctx.now,
    ...(run.attempt && { by: episode.authorizedBy, remaining: ledger.remaining }) });
}

export function settleAttempt(ctx, run, failure, cancelled = false) {
  if (!ctx.config.recovery) return;
  const config = ctx.config.recovery, episode = ctx.pool.recovery.episodes[run.episodeId];
  const attempt = episode.attempts.at(-1);
  if (attempt.serial !== run.serial || attempt.outcome) fail("Duplicate recovery settlement");
  const outcome = cancelled ? "cancelled" : failure ? "failure" : "success";
  Object.assign(attempt, { start: run.start ?? null, end: ctx.now, outcome });
  if (run.attempt && run.start != null && (!episode.idempotent || episode.attempts.at(-2).ambiguous) &&
      draw(100, ctx.seed, episode.correlationId, "duplicate", run.attempt) < config.duplicatePercent) episode.duplicateEffects++;
  episode.first ??= outcome;
  episode.eventual = outcome;
  episode.masked = episode.first === "failure" && outcome === "success";
  episode.action = cancelled ? "cancel" : failure ? "fail-final" : "complete";
  if (failure) recordFailure(ctx, run, failure);
  if (episode.repairs && outcome === "success") ctx.pool.recovery.episodes[episode.repairs].remediatedBy = episode.id;
}

// Quality findings are known only after the workflow has completed.
export function recordFailure(ctx, run, failure) {
  if (!ctx.config.recovery) return;
  const config = ctx.config.recovery, episode = ctx.pool.recovery.episodes[run.episodeId];
  const attempt = episode.attempts.at(-1);
  const classification = classify(run.operationFailure ?? failure, run.incident, config.classifierPercent,
    draw(100, ctx.seed, episode.correlationId, "classifier", run.attempt));
  Object.assign(attempt, classification, { outcome: "failure", incident: run.incident ?? null });
  if (run.operationFailure === "ambiguous") attempt.ambiguous = true;
  if (!run.attempt) episode.first = "failure";
  episode.eventual = "failure";
  episode.masked = false;
  episode.deadline ??= ctx.now + config.deadlineSeconds;
  Object.assign(episode, classification);
  if (episode.repairs) delete ctx.pool.recovery.episodes[episode.repairs].remediatedBy;
  episode.action = failure !== "flake" ? "repair" : run.kind === "pr" && run.attempt < retryLimit(config) ? "investigate" : "fail-final";
}

export function validateRecovery(ctx, active) {
  const config = ctx.config.recovery, ledger = ctx.pool.recovery;
  if (!config || ctx.pool.nextRun === 1) {
    if (ledger || active.some(r => r.episodeId || r.deadline != null || r.notBefore != null)) fail("Unexpected recovery state");
    return;
  }
  const invalid = () => fail("Invalid saved recovery episode");
  if (!ledger?.episodes) invalid();
  const live = new Map(active.map(r => [r.serial, r])), seen = new Set();
  const totals = new Map(Object.keys(ctx.pool.counts).map(kind => [kind, { requested: 0, completed: 0, failed: 0, cancelled: 0 }]));
  let retries = 0;
  for (const [id, e] of Object.entries(ledger.episodes)) {
    if (!Array.isArray(e.attempts) || !e.attempts.length || e.id !== id || id !== `run:${e.attempts[0].serial}` ||
        !totals.has(e.kind) || e.attempts.length > 1 + retryLimit(config) ||
        !Array.isArray(e.human) || typeof e.idempotent !== "boolean" || typeof e.correlationId !== "string") invalid();
    const first = e.attempts[0].outcome ?? null, eventual = e.attempts.findLast(a => a.outcome)?.outcome ?? null;
    if (e.first !== first || e.eventual !== eventual || e.masked !== (first === "failure" && eventual === "success") ||
        first === "failure" && e.deadline !== e.attempts[0].end + config.deadlineSeconds ||
        e.repairs && !Object.hasOwn(ledger.episodes, e.repairs)) invalid();
    whole(e.duplicateEffects, 0, e.attempts.length - 1, "duplicate effects");
    for (const row of e.human) {
      whole(row.seconds, 0, Number.MAX_SAFE_INTEGER, "recovery seconds");
      whole(row.at, 0, ctx.now, "recovery work time");
      if (typeof row.owner !== "string" || !["agent", "review", "repair", "escalate", "investigate", "interrupt"].includes(row.kind)) invalid();
    }
    for (const [index, a] of e.attempts.entries()) {
      const count = totals.get(e.kind);
      count.requested++;
      if (a.outcome === "cancelled") count.cancelled++;
      else if (a.outcome) count.completed++;
      if (a.outcome === "failure") {
        count.failed++;
        if (!failureClasses.includes(a.failureClass) || a.retryable !== transient.includes(a.failureClass) ||
            a.confidence !== config.classifierPercent) invalid();
      }
      whole(a.serial, 1, ctx.pool.nextRun - 1, "recovery serial");
      whole(a.queuedAt, 0, ctx.now, "recovery request");
      const run = live.get(a.serial);
      if (seen.has(a.serial) || !Number.isSafeInteger(a.earliest) || a.earliest < a.queuedAt) invalid();
      seen.add(a.serial);
      if (index) {
        retries++;
        const prior = e.attempts[index - 1];
        if (e.kind !== "pr" || prior.outcome !== "failure" || !a.by || prior.decision?.by !== a.by ||
            !["retry-now", "retry-later"].includes(prior.decision.action) || prior.decision.at !== a.queuedAt ||
            prior.end > a.queuedAt || prior.decision.earliest !== a.earliest || a.earliest >= e.deadline ||
            (a.start ?? run?.start) >= e.deadline || run && (run.notBefore !== a.earliest || run.deadline !== e.deadline)) invalid();
      }
      if (run) {
        if (a.outcome || a.end != null || run.episodeId !== id || run.attempt !== index || run.start < a.earliest ||
            !index && (run.notBefore != null || run.deadline != null) || JSON.stringify(run.ref) !== JSON.stringify(e.ref) ||
            run.queuedAt !== a.queuedAt || e.kind !== run.kind || index !== e.attempts.length - 1) invalid();
      } else if (!["success", "failure", "cancelled"].includes(a.outcome) || !Number.isSafeInteger(a.end) ||
          a.end > ctx.now || a.end < a.queuedAt || (a.start == null ? a.outcome !== "cancelled" :
            !Number.isSafeInteger(a.start) || a.start < a.earliest || a.start > a.end)) invalid();
    }
  }
  for (const [kind, row] of totals) for (const [field, value] of Object.entries(row))
    if (ctx.pool.counts[kind][field] !== value) invalid();
  if (seen.size !== ctx.pool.nextRun - 1 || retries !== ctx.stats.retries ||
      ledger.remaining !== config.budget - (budgeted(config.policy) ? retries : 0) || ledger.remaining < 0) invalid();
  for (const p of ctx.items.values()) {
    if (p.recoveryId && !Object.hasOwn(ledger.episodes, p.recoveryId)) invalid();
    for (const run of [p.failedRun, p.failedReadyRun]) if (run && ledger.episodes[run.episodeId]?.attempts.at(-1).serial !== run.serial) invalid();
  }
}

export function recordWork(ctx, id, owner, kind, seconds) {
  if (!id) return;
  const { human } = ctx.pool.recovery.episodes[id];
  const last = human.at(-1);
  if (last?.kind === kind && last.owner === owner && last.at + last.seconds === ctx.now) last.seconds += seconds;
  else human.push({ kind, owner, seconds, at: ctx.now });
}

export function recoverySnapshot(ctx, active) {
  const { remaining = ctx.config.recovery.budget, episodes = {} } = ctx.pool.recovery ?? {};
  const rows = Object.values(episodes), attempts = rows.flatMap(e => e.attempts);
  const count = predicate => rows.filter(predicate).length;
  const total = key => rows.reduce((n, e) => n + (e[key] ?? 0), 0);
  const completed = count(e => e.first !== null);
  const sum = fn => attempts.reduce((n, a) => n + fn(a), 0);
  const work = rows.flatMap(e => e.human);
  const seconds = kind => work.reduce((n, r) => n + (r.kind === kind ? r.seconds : 0), 0);
  const live = new Map(active.map(r => [r.serial, r]));
  const start = a => a.start ?? live.get(a.serial)?.start;
  return { episodes: rows, remaining, metrics: {
    firstSuccess: completed ? count(e => e.first === "success") / completed : null,
    eventualSuccess: completed ? count(e => e.eventual === "success") / completed : null,
    attemptsPerDelivery: ctx.stats.merges ? attempts.length / ctx.stats.merges : null,
    amplification: rows.length ? attempts.length / rows.length : null, attempts: attempts.length,
    retryQueue: active.filter(r => r.attempt && r.start == null).length,
    runnerWait: sum(a => Math.max(0, (start(a) ?? a.end ?? ctx.now) - a.earliest)),
    execution: sum(a => start(a) == null ? 0 : (a.end ?? ctx.now) - start(a)),
    recoveryCI: sum(a => !a.by || start(a) == null ? 0 : (a.end ?? ctx.now) - start(a)),
    investigation: seconds("investigate"), escalation: seconds("escalate"), interruption: seconds("interrupt"),
    repairWork: seconds("repair"), reReview: seconds("review"), agentWork: seconds("agent"),
    masked: count(e => e.masked), quarantined: count(e => e.action === "quarantine"),
    unresolved: count(e => e.eventual === "failure" && !e.remediatedBy),
    superseded: count(e => e.superseded), duplicateEffects: total("duplicateEffects"),
    tokenCost: ctx.stats.tokenCost, rework: ctx.stats.repairs,
    escapedDefects: Object.values(ctx.ledger).reduce((n, row) => n + row.escaped, 0),
  } };
}
