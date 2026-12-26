import { decisionCatalog, validateDecisionCatalog } from "./decision-catalog.js";
import { evidenceFingerprint, projectDecisionEvidence } from "./decision-evidence.js";

/**
 * @typedef {{status: "answered" | "unknown" | "tied" | "refused" | "unavailable", answer: string | null,
 *   reason?: string, model?: string}} Result
 * @typedef {{
 *   id: string, kind?: "rules" | "copilot-decisions" | "recorded" | "distilled" | "mock", model?: string,
 *   evaluate: (request: {definition: typeof decisionCatalog[number], evidence: object},
 *     options: {signal: AbortSignal}) => Promise<Result>
 * }} Provider
 */

const unavailable = reason => ({ status: /** @type {const} */ ("unavailable"), answer: null, reason, expiresAt: null });

/**
 * The runtime owns no world state. Callers must supply an actor's observable entity,
 * not a simulation item containing private state. Evidence is explicitly projected.
 * @param {{provider: Provider, timeoutMs: number, budget: number, concurrency: number,
 *   report: (error: unknown) => void, catalog?: Readonly<typeof decisionCatalog>,
 *   now?: () => number, recorder?: ReturnType<typeof import("./assessment-trace.js").createAssessmentTrace>,
 *   simulationNow?: () => number}} options
 */
export function createAssessmentRuntime({ provider, timeoutMs, budget, concurrency, report, catalog = decisionCatalog,
  now = Date.now, recorder, simulationNow }) {
  const kind = provider?.kind ?? provider?.id;
  if (!provider?.id || typeof provider.evaluate !== "function" || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 ||
      !Number.isSafeInteger(budget) || budget < 0 || !Number.isSafeInteger(concurrency) || concurrency < 1 ||
      typeof report !== "function" || typeof now !== "function" || (recorder && typeof simulationNow !== "function") ||
      !["rules", "copilot-decisions", "recorded", "distilled", "mock"].includes(kind))
    throw new TypeError("Invalid assessment runtime configuration");
  validateDecisionCatalog(catalog);
  const definitions = new Map(structuredClone(catalog).map(definition => {
    for (const value of Object.values(definition)) if (Array.isArray(value)) Object.freeze(value);
    return [definition.id, Object.freeze(definition)];
  }));
  const cache = new Map(), pending = new Map(), entityKeys = new Map(), epochs = new Map(), keyEpochs = new Map();
  const queue = [], controllers = new Set(), recorded = new Map();
  const statuses = { answered: 0, unknown: 0, tied: 0, refused: 0, unavailable: 0 };
  let running = 0, calls = 0, scheduled = 0, hits = 0, deduplicated = 0, failures = 0;
  let timeouts = 0, cancellations = 0, latencyMs = 0, closed = false, order = 0;

  function pump() {
    queue.sort((a, b) => b.priority - a.priority || a.order - b.order);
    while (!closed && running < concurrency && queue.length) {
      const job = queue.shift();
      running++;
      calls++;
      run(job).finally(() => { running--; pump(); });
    }
  }

  async function run(job) {
    const controller = new AbortController();
    job.controller = controller;
    const started = globalThis.performance.now();
    controllers.add(controller);
    const timer = setTimeout(() => controller.abort("timeout"), timeoutMs);
    try {
      const abort = new Promise((_, reject) => controller.signal.addEventListener("abort",
        () => reject(new Error(String(controller.signal.reason))), { once: true }));
      const answer = await Promise.race([
        Promise.resolve().then(() => provider.evaluate({ definition: job.definition, evidence: job.evidence }, { signal: controller.signal })),
        abort,
      ]);
      if (!answer || !["answered", "unknown", "tied", "refused", "unavailable"].includes(answer.status) ||
          (answer.model !== undefined && (typeof answer.model !== "string" || !answer.model.length || answer.model.length > 256)) ||
          (answer.status === "answered" ? !job.definition.options.includes(answer.answer) ||
            answer.answer === job.definition.fallback : answer.answer !== null))
        throw new TypeError("Invalid assessment provider response");
      const availableAt = now();
      if (!Number.isFinite(availableAt)) throw new TypeError("Invalid assessment clock");
      const expiresAt = job.definition.maxAgeMs === null ? null : availableAt + job.definition.maxAgeMs;
      const result = Object.freeze({ status: answer.status, answer: answer.answer, expiresAt, model: answer.model ?? provider.model ?? null,
        ...(answer.reason && { reason: String(answer.reason).slice(0, 256) }) });
      statuses[result.status]++;
      if (!closed && keyEpochs.get(job.key) === job.epoch && result.status !== "unavailable") {
        cache.set(job.key, { result, expiresAt: expiresAt ?? Infinity });
      }
      job.resolve(result);
    } catch (error) {
      statuses.unavailable++;
      if (controller.signal.aborted) {
        if (controller.signal.reason === "timeout") timeouts++;
        if (controller.signal.reason === "cancelled") cancellations++;
        job.resolve(unavailable(String(controller.signal.reason)));
      }
      else {
        failures++;
        try { report(error); } catch (reportError) { console.error("Assessment error reporting failed", reportError); }
        job.resolve(unavailable("provider-error"));
      }
    } finally {
      clearTimeout(timer);
      latencyMs += globalThis.performance.now() - started;
      controllers.delete(controller);
      if (pending.get(job.key)?.promise === job.promise) pending.delete(job.key);
    }
  }

  function invalidate(entityId) {
    epochs.set(entityId, (epochs.get(entityId) ?? 0) + 1);
    for (const key of entityKeys.get(entityId) ?? []) {
      keyEpochs.set(key, (keyEpochs.get(key) ?? 0) + 1);
      cache.delete(key);
      pending.delete(key);
    }
    entityKeys.delete(entityId);
  }

  return {
    /**
     * The return value is asynchronous and must not be awaited by a simulation tick.
     * Scope is part of the cache key; callers remain responsible for authorizing access.
     * @param {{decisionId: string, entityId: string, entity: object,
     *   scope?: "public" | "private", actorId?: string, priority?: number, signal?: AbortSignal, model?: object}} request
     */
    async assess({ decisionId, entityId, entity, scope = "public", actorId, priority, signal, model }) {
      if (closed) return unavailable("closed");
      if (typeof entityId !== "string" || !entityId || !["public", "private"].includes(scope) ||
          (scope === "private" && !actorId) || (priority !== undefined && !Number.isFinite(priority)))
        throw new TypeError("Invalid assessment request");
      if (signal?.aborted) return unavailable("cancelled");
      const definition = definitions.get(decisionId);
      if (definition && kind !== "mock" && !definition.providers.includes(kind)) return unavailable("incompatible-provider");
      const observation = definition && projectDecisionEvidence(definition, entity, model);
      if (!definition || !observation || definition.required.some(field => {
        const value = observation.text[field];
        return typeof value === "string" ? !value.trim() : !Array.isArray(value) || !value.length;
      }))
        return unavailable("insufficient-evidence");
      const entityEpoch = epochs.get(entityId) ?? 0;
      const requestedAt = recorder ? simulationNow() : null;
      if (recorder && (!Number.isSafeInteger(requestedAt) || requestedAt < 0))
        throw new RangeError("Invalid assessment simulation time");
      const fingerprint = await evidenceFingerprint(observation.key);
      if (closed) return unavailable("closed");
      if (signal?.aborted) return unavailable("cancelled");
      if ((epochs.get(entityId) ?? 0) !== entityEpoch) return unavailable("stale");
      const key = JSON.stringify([definition.id, definition.version, scope, scope === "private" ? actorId : null, fingerprint]);
      const record = result => {
        if (recorder && result.reason !== "cancelled" && result.reason !== "stale") {
          const identity = JSON.stringify([definition.id, definition.version, entityId, scope,
            scope === "private" ? actorId : null, fingerprint, requestedAt]);
          const outcome = JSON.stringify([result.status, result.answer]);
          if (recorded.has(identity) && recorded.get(identity) !== outcome)
            throw new Error("Conflicting assessment results at the same simulation time");
          if (!recorded.has(identity)) {
            const reason = ["insufficient-evidence", "budget", "incompatible-provider",
              "rule-not-configured", "provider-error", "timeout"].includes(result.reason) ? result.reason : null;
            recorder.record({ decisionId, definitionVersion: definition.version, entityId, scope,
              actorId: scope === "private" ? actorId : null, evidenceFingerprint: fingerprint,
              provider: provider.id, model: result.model ?? provider.model ?? null, status: result.status, answer: result.answer,
              reason: result.status === "unavailable" ? reason : null,
              requestedAt, availableAt: simulationNow(), policy: null, action: null });
            recorded.set(identity, outcome);
          }
          return { ...result, traceRequestedAt: requestedAt };
        }
        return result;
      };
      if (!entityKeys.has(entityId)) entityKeys.set(entityId, new Set());
      entityKeys.get(entityId).add(key);
      if (cache.has(key)) {
        const currentTime = now(), cached = cache.get(key);
        if (!Number.isFinite(currentTime)) throw new TypeError("Invalid assessment clock");
        if (cached.expiresAt > currentTime) { hits++; return record({ ...cached.result, fingerprint }); }
        cache.delete(key);
      }
      let entry = pending.get(key);
      if (entry) deduplicated++;
      else {
        if (scheduled >= budget) return record({ ...unavailable("budget"), fingerprint });
        scheduled++;
        const epoch = keyEpochs.get(key) ?? 0;
        keyEpochs.set(key, epoch);
        let resolve;
        const promise = new Promise(done => { resolve = done; });
        entry = { promise, users: 0, job: null };
        pending.set(key, entry);
        const evidence = Object.freeze(Object.fromEntries(Object.entries(observation.text).map(([field, value]) =>
          [field, Array.isArray(value) ? Object.freeze([...value]) : value])));
        entry.job = { key, epoch, definition, evidence, priority: priority ?? definition.priority,
          order: order++, promise, resolve, controller: null };
        queue.push(entry.job);
        queueMicrotask(pump);
      }
      entry.users++;
      let abort;
      const cancelled = new Promise(resolve => {
        abort = () => resolve(unavailable("cancelled"));
        signal?.addEventListener("abort", abort, { once: true });
        if (signal?.aborted) abort();
      });
      try {
        const result = signal ? await Promise.race([entry.promise, cancelled]) : await entry.promise;
        if ((epochs.get(entityId) ?? 0) !== entityEpoch) return unavailable("stale");
        return record({ ...result, fingerprint });
      } finally {
        signal?.removeEventListener("abort", abort);
        entry.users--;
        if (!entry.users && pending.get(key) === entry) {
          pending.delete(key);
          keyEpochs.set(key, (keyEpochs.get(key) ?? 0) + 1);
          if (entry.job.controller) entry.job.controller.abort("cancelled");
          else {
            const index = queue.indexOf(entry.job);
            if (index >= 0) { queue.splice(index, 1); scheduled--; entry.job.resolve(unavailable("cancelled")); }
          }
        }
      }
    },
    invalidate,
    close() {
      closed = true;
      for (const controller of controllers) controller.abort("closed");
      for (const job of queue.splice(0)) job.resolve(unavailable("closed"));
      pending.clear();
      cache.clear();
    },
    metrics() { return { provider: provider.id, model: provider.model ?? null, calls, scheduled, hits,
      deduplicated, failures, timeouts, cancellations, latencyMs, statuses: { ...statuses }, running, queued: queue.length }; },
  };
}
