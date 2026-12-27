import { createAssessmentReplay, createAssessmentTrace } from "../net/assessment-trace.js";
import { replayEvidenceFingerprint } from "../net/evidence-digest.js";
import { cognitionBudget } from "../net/cognition-budget.js";
import { cognitionAnswers, cognitionRules, prepareBatch, ruleChoice, validateProvider } from "../net/cognition-providers.js";
import { collect, observation, preferences, questions } from "./cognition-evidence.js";
import { discussionObservation } from "./deliberation-policy.js";
import { fields } from "./manifest.js";

const slot = (target, actor, id) => JSON.stringify([target, actor, id]);
const append = (list, row) => { list.push(row); if (list.length > 50) list.shift(); };

// One scheduler per authoritative synthetic town. Only event handlers enqueue;
// previews, diagnostics and TownByte reads cannot initiate inference.
export function createCognition(options, current) {
  fields(options, ["provider", "smallModel", "trace", "hybrid", "cooldown", "timeoutMs", "decisionIds",
    "report", "budget", "now"], "cognition");
  const { provider = cognitionRules(), smallModel, trace, hybrid = false, cooldown = 300, timeoutMs = 5000,
    decisionIds = questions.map(d => d.id), report = console.error } = options;
  validateProvider(provider);
  if (smallModel) {
    validateProvider(smallModel);
    if (trace || smallModel.outputPerQuestion > provider.outputPerQuestion ||
        Object.keys(provider.pricing).some(key => smallModel.pricing[key] > provider.pricing[key]))
      throw new TypeError("Cognition downgrade cannot increase prices or output bounds");
  }
  const selected = questions.filter(d => Array.isArray(decisionIds) && decisionIds.includes(d.id));
  if (!Array.isArray(decisionIds) || !selected.length || selected.length !== decisionIds.length ||
      !Number.isSafeInteger(cooldown) || cooldown < 0 || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 ||
      typeof report !== "function" || typeof hybrid !== "boolean" ||
      "trace" in options && (!trace || hybrid || options.provider))
    throw new TypeError("Invalid cognition configuration");
  const replay = trace && createAssessmentReplay(trace), recorder = createAssessmentTrace();
  const budget = cognitionBudget(options.budget, options.now);
  const cache = new Map(), pending = new Map(), queue = new Map(), controllers = new Set(), delayed = new Set();
  const events = new Set(), targets = new Set(), turns = new Map(), lastUse = new Map();
  // Removing and re-enabling a book at the same simulation instant must not
  // create a second trace entry for the very same decision.
  const instant = new Map();
  let instantAt = -1;
  const recent = [], consumers = [], categories = {};
  const stats = { hits: 0, deduplicated: 0, stale: 0, cancelled: 0, latencyMs: 0, failures: 0, downgrades: 0,
    fallbacks: 0, resolved: 0, changes: 0, consumed: 0, flips: 0, cooldowns: 0 };
  let scheduled = false, all = false, closed = false, turn = 0, wake = Infinity, retryAt = Infinity;
  let waiters = [];
  const time = () => current()?.now ?? 0;
  function settled() {
    if (scheduled || queue.size || controllers.size) return;
    for (const resolve of waiters) resolve();
    waiters = [];
  }
  function valid(job) {
    const observe = job.definition.entity === "discussion" ? discussionObservation : observation;
    return !closed && pending.get(job.key) === job &&
      JSON.stringify(observe(current(), job.target, job.actor)) === job.text;
  }
  function finish(job, answer, source = provider.kind, model = provider.model, reason = null) {
    if (!valid(job)) {
      if (pending.get(job.key) === job) pending.delete(job.key);
      stats.stale++;
      return;
    }
    pending.delete(job.key);
    if (!answer || answer.status !== "answered") {
      stats.fallbacks++;
      if (hybrid) {
        const value = ruleChoice(job.definition.key, job.evidence);
        if (value !== "UNKNOWN") {
          answer = { status: "answered", answer: value };
          source = "rules";
          model = "playbook-rules";
        }
      }
    }
    const row = { ...job.identity, provider: source, model, status: answer?.status ?? "unavailable",
      answer: answer?.answer ?? null, reason: answer ? null : reason, availableAt: time(), policy: null, action: null };
    recorder.record(row);
    if (instantAt === row.requestedAt) instant.set(job.key, { ...row, text: job.text, fresh: row.status !== "unavailable" });
    stats.resolved++;
    const previous = cache.get(job.key);
    if (previous?.answer && row.answer && previous.answer !== row.answer) stats.flips++;
    cache.set(job.key, { ...row, text: job.text, fresh: row.status !== "unavailable" });
    append(recent, { ...row, event: job.event, fallback: reason });
    current().dirty = true;
  }
  function playback(job) {
    const result = replay.read(job.identity, time());
    if (result.status === "pending") {
      delayed.add(job);
      wake = Math.min(wake, result.availableAt);
    } else if ("provider" in result) finish(job, result, result.provider, result.model, result.reason);
    else finish(job, null, "recorded", null, "insufficient-evidence");
  }
  async function dispatch(jobs, batch, settle, active) {
    const controller = new AbortController(), { signal } = controller;
    controllers.add(controller);
    for (const job of jobs) job.batch = { jobs, controller };
    const start = performance.now(), timer = setTimeout(() => controller.abort("timeout"), timeoutMs);
    let charged = false;
    try {
      const abort = new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
      const response = await Promise.race([active.ask(batch.request, { signal }), abort]);
      charged = true;
      settle(response?.usage);
      const answers = cognitionAnswers(batch.request, response);
      for (const job of jobs) finish(job, answers.get(job.definition.key), active.kind, active.model);
    } catch (error) {
      if (!signal.aborted) { stats.failures++; report(error); }
      for (const job of jobs) finish(job, null, active.kind, active.model, signal.aborted ? "timeout" : "provider-error");
    } finally {
      clearTimeout(timer);
      if (!charged) settle();
      stats.latencyMs += performance.now() - start;
      controllers.delete(controller);
      pump();
    }
  }
  function dequeue(job) {
    const bucket = queue.get(job.actor);
    if (bucket?.delete(job) && !bucket.size) queue.delete(job.actor);
  }
  const concurrency = budget.snapshot(0).limits.concurrency;
  function pump() {
    while (!closed && queue.size && controllers.size < concurrency) {
      // Break fairness ties with the highest-priority pending question.
      const priority = actor => queue.get(actor).values().next().value.priority;
      const actor = [...queue.keys()].sort((a, b) =>
        (turns.get(a) ?? 0) - (turns.get(b) ?? 0) || priority(b) - priority(a))[0];
      const bucket = queue.get(actor);
      const first = bucket.values().next().value;
      if (!valid(first)) { discard(first); stats.stale++; continue; }
      const jobs = [];
      for (const job of bucket) {
        if (job.target === first.target && job.text === first.text) jobs.push(job);
        if (jobs.length === provider.limits.maxQuestions) break;
      }
      let batch, settle, active = provider;
      while (jobs.length) {
        batch = prepareBatch(provider, jobs, timeoutMs);
        settle = batch && budget.reserve(time(), jobs.length, batch.input, batch.output, provider.pricing);
        if (!settle && smallModel && jobs.length === 1) {
          active = smallModel;
          batch = prepareBatch(active, jobs, timeoutMs);
          settle = batch && budget.reserve(time(), 1, batch.input, batch.output, active.pricing);
          if (settle) stats.downgrades++;
        }
        if (settle || jobs.length === 1) break;
        jobs.pop();
      }
      for (const job of jobs) dequeue(job);
      turns.set(first.actor, ++turn);
      if (!settle) {
        finish(first, null, provider.kind, provider.model, batch ? "budget" : "incompatible-provider");
        continue;
      }
      for (const job of jobs) categories[job.definition.id] = (categories[job.definition.id] ?? 0) + 1;
      void dispatch(jobs, batch, settle, active);
    }
    settled();
  }
  function discard(job) {
    pending.delete(job.key);
    dequeue(job);
    delayed.delete(job);
    if (job.batch?.jobs.every(j => pending.get(j.key) !== j)) job.batch.controller.abort("cancelled");
  }
  function refresh() {
    scheduled = false;
    if (closed) { settled(); return; }
    const ctx = current(), event = [...events].join(", ");
    if (instantAt !== ctx.now) { instant.clear(); instantAt = ctx.now; }
    events.clear();
    const changed = all ? new Set(ctx.items.keys()) : new Set(targets);
    if (all && ctx.discussion) changed.add(ctx.discussion.target);
    targets.clear();
    const touched = row => all || changed.has(row.entityId);
    const seen = new Set();
    for (const entry of collect(ctx, changed, selected)) {
      const { target, actor, definition: d, evidence } = entry;
      const key = slot(target, actor, d.id), text = JSON.stringify(evidence);
      if (seen.has(key)) { stats.deduplicated++; continue; }
      seen.add(key);
      const previous = cache.get(key) ?? instant.get(key), old = pending.get(key);
      if (old?.text === text) { stats.deduplicated++; continue; }
      if (old) discard(old);
      if (previous?.text === text && (previous.status !== "unavailable" || time() < previous.availableAt + Math.max(1, cooldown))) {
        cache.set(key, previous);
        stats.hits++;
        continue;
      }
      if (previous && time() < previous.availableAt + Math.max(1, cooldown)) {
        retryAt = Math.min(retryAt, previous.availableAt + Math.max(1, cooldown));
        wake = Math.min(wake, retryAt);
        stats.cooldowns++;
        continue;
      }
      const identity = { decisionId: d.id, definitionVersion: d.version, entityId: target, actorId: actor,
        scope: d.visibility, evidenceFingerprint: replayEvidenceFingerprint(text), requestedAt: time() };
      const urgency = ("incident" in evidence && evidence.incident ? 10 : 0) +
        ("checks" in evidence && evidence.checks === "failure" ? 5 : 0) +
        ("priority" in evidence && evidence.priority === "security" ? 3 : 0);
      const job = { ...entry, identity, key, text, event, priority: d.priority + urgency };
      pending.set(key, job);
      if (replay) playback(job);
      else {
        if (!queue.has(actor)) queue.set(actor, new Set());
        queue.get(actor).add(job);
      }
    }
    for (const job of pending.values()) if (touched(job.identity) && !seen.has(job.key)) discard(job);
    for (const [key, row] of cache) if (touched(row) && !seen.has(key)) cache.delete(key);
    all = false;
    for (const [actor, bucket] of queue) queue.set(actor, new Set([...bucket].sort((a, b) => b.priority - a.priority)));
    pump();
  }
  function notify(event, target = null) {
    if (closed || !current()) return;
    events.add(event);
    if (target == null) all = true; else targets.add(target);
    if (!scheduled) { scheduled = true; queueMicrotask(refresh); }
  }
  function read(actor, target) {
    const ctx = current(), assessments = {};
    let own, shared, discussion;
    for (const d of selected) {
      const id = d.visibility === "private" ? actor : null;
      const row = cache.get(slot(target, id, d.id));
      if (!row || !row.fresh) continue;
      const text = d.entity === "discussion" ? discussion ??= JSON.stringify(discussionObservation(ctx, target, actor)) :
        id === null ? shared ??= JSON.stringify(observation(ctx, target, null)) :
        own ??= JSON.stringify(observation(ctx, target, actor));
      if (text === row.text) assessments[d.id] = row;
    }
    return assessments;
  }
  function consume(pick, baseline) {
    if (!pick.decisions?.length) return;
    const { owner: actorId, rule: policy, action, target } = pick;
    const changed = !baseline || baseline.rule !== policy || baseline.target !== target;
    if (changed) stats.changes++;
    for (const result of pick.decisions) {
      const { decisionId, definitionVersion, evidenceFingerprint, requestedAt, provider, model, answer, availableAt } = result;
      const row = { decisionId, definitionVersion, entityId: target, evidenceFingerprint, requestedAt, actorId, policy, action, at: time() };
      recorder.consume(row);
      const detail = { ...row, provider, model, answer, availableAt, changed,
        previous: changed ? baseline?.target : null, previousAction: changed ? baseline?.action : null };
      append(consumers, detail);
      lastUse.set(actorId, detail);
      stats.consumed++;
    }
  }
  const api = Object.freeze({
    metrics: () => structuredClone({ ...stats, pending: pending.size, budget: budget.snapshot(time()), recent,
      consumers, categories, provider: replay ? "recorded" : provider.kind, model: replay ? null : provider.model }),
    trace: () => recorder.export(),
    idle: () => new Promise(resolve => { waiters.push(resolve); settled(); }),
    close() {
      closed = true;
      stats.cancelled += pending.size;
      for (const job of pending.values()) discard(job);
      cache.clear();
      wake = Infinity;
      settled();
    },
  });
  return {
    api,
    notify, read, consume,
    preference(action, assessments, offer) {
      const decisions = Object.values(assessments).filter(row => row.status === "answered" &&
        preferences[row.decisionId]?.includes(action));
      const score = decisions.reduce((n, row) => n + (row.answer !== "YES" ? 0 : row.decisionId === "npc.postpone" ? -4 :
        row.decisionId === "npc.abandon" ? offer.abandon ? 4 : -4 : 4), 0);
      return { decisions, score: Math.max(-8, Math.min(8, score)) };
    },
    inspect: actor => structuredClone(lastUse.get(actor)),
    get wake() { return wake; },
    resume() {
      wake = Infinity;
      for (const job of [...delayed]) {
        delayed.delete(job);
        playback(job);
      }
      if (time() >= retryAt) {
        retryAt = Infinity;
        notify("cooldown");
      } else wake = Math.min(wake, retryAt);
    },
  };
}
