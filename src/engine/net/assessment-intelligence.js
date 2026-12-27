import { createAssessmentRuntime } from "./assessment-runtime.js";
import { decisionCatalog } from "./decision-catalog.js";
import { decisionEntityEvidence, projectDecisionEvidence } from "./decision-evidence.js";

/**
 * Bridge asynchronous observations to the playbook's synchronous, read-only view.
 * @param {Parameters<typeof createAssessmentRuntime>[0] & {decisionIds: string[], retryAfterMs?: number}} options
 * @param {() => any} model
 * @param {() => boolean} present
 */
export function createAssessmentIntelligence(options, model, present) {
  const { decisionIds, catalog = decisionCatalog } = options;
  if (!Array.isArray(decisionIds) || !decisionIds.length || new Set(decisionIds).size !== decisionIds.length ||
      decisionIds.some(id => !catalog.some(definition => definition.id === id && definition.visibility === "public")))
    throw new TypeError("Select unique assessment definitions");
  const runtime = createAssessmentRuntime(options), entries = new Map(), controllers = new Set();
  const consumption = {};
  const definitions = new Map(catalog.map(definition => [definition.id, definition]));
  const now = options.now ?? Date.now;
  const retryAfterMs = options.retryAfterMs ?? 15 * 60_000;
  if (!Number.isSafeInteger(retryAfterMs) || retryAfterMs < 1)
    throw new TypeError("Invalid assessment retry interval");
  let revision = 0;

  function discard(id) {
    const entry = entries.get(id);
    if (!entry) return;
    for (const controller of entry.pending.values()) controller.abort();
    entries.delete(id);
    runtime.invalidate(id);
    revision++;
  }

  function refresh() {
    if (!present() || model().host) return;
    const current = model();
    for (const [id, entry] of entries) {
      if (decisionEntityEvidence(current.byId.get(id), current)?.key !== entry.key) discard(id);
    }
    let count = 0;
    for (const entity of current.entities) {
      const observation = decisionEntityEvidence(entity, current);
      if (!observation) continue;
      let entry = entries.get(entity.id);
      if (!entry) {
        entry = { key: observation.key, results: {}, pending: new Map() };
        entries.set(entity.id, entry);
      }
      for (const decisionId of decisionIds) {
        if (definitions.get(decisionId).entity !== entity.kind) continue;
        const previous = entry.results[decisionId];
        if (previous && ((previous.expiresAt !== null && previous.expiresAt <= now()) ||
            (previous.retryAt !== null && previous.retryAt <= now()))) {
          delete entry.results[decisionId];
          revision++;
        }
        if (Object.hasOwn(entry.results, decisionId) || entry.pending.has(decisionId)) continue;
        if (++count > 200) return;
        const controller = new AbortController();
        entry.pending.set(decisionId, controller);
        controllers.add(controller);
        const target = entry;
        runtime.assess({ decisionId, entityId: entity.id, entity, model: current, signal: controller.signal }).then(result => {
          if (controller.signal.aborted || !present() || model().host || entries.get(entity.id) !== target ||
              decisionEntityEvidence(model().byId.get(entity.id), model())?.key !== target.key) return;
          const attempted = !["insufficient-evidence", "budget", "incompatible-provider"].includes(result.reason);
          target.results[decisionId] = { ...result, fresh: result.status !== "unavailable",
            expiresAt: result.expiresAt ?? null, definitionVersion: definitions.get(decisionId).version,
            retryAt: result.status === "unavailable" &&
              !["insufficient-evidence", "budget", "incompatible-provider", "rule-not-configured"].includes(result.reason) ?
              now() + retryAfterMs : null,
            provider: attempted ? options.provider.id : null,
            model: attempted ? result.model ?? options.provider.model ?? null : null,
            evidenceFields: Object.keys(projectDecisionEvidence(definitions.get(decisionId), entity, current).text) };
          revision++;
        }).catch(options.report).finally(() => {
          if (target.pending.get(decisionId) === controller) target.pending.delete(decisionId);
          controllers.delete(controller);
        });
      }
    }
  }

  return {
    refresh,
    cancel() { for (const controller of controllers) controller.abort(); },
    close() { for (const controller of controllers) controller.abort(); runtime.close(); },
    get revision() { return revision; },
    read(entity) {
      if (model().host || !entity) return;
      const entry = entries.get(entity.id);
      if (!entry || entry.key !== decisionEntityEvidence(entity, model())?.key) return;
      const results = Object.fromEntries(Object.entries(entry.results).map(([id, result]) => [id, {
        ...result, fresh: result.fresh && (result.expiresAt === null || result.expiresAt > now()),
      }]));
      for (const id of entry.pending.keys()) if (!Object.hasOwn(results, id)) {
        const definition = definitions.get(id);
        results[id] = { status: "unavailable", answer: null, fresh: false, pending: true,
          definitionVersion: definition.version, provider: options.provider.id, model: options.provider.model ?? null,
          evidenceFields: Object.keys(projectDecisionEvidence(definition, entity, model())?.text ?? {}) };
      }
      const value = id => {
        const result = results[id];
        return result?.fresh && result.status === "answered" ? ({ YES: 1, NO: 0 })[result.answer] ?? -1 : -1;
      };
      return {
        ...(Object.hasOwn(results, "issue.impact") && { impact: value("issue.impact") }),
        ...(Object.hasOwn(results, "issue.readiness") && { ready: value("issue.readiness") }),
        assessments: results,
      };
    },
    consume({ entityId, actorId, policy, action, decisionIds }) {
      const entry = entries.get(entityId), entity = model().byId.get(entityId);
      if (!entry || entry.key !== decisionEntityEvidence(entity, model())?.key) return;
      for (const decisionId of new Set(decisionIds)) {
        const result = entry.results[decisionId], definition = definitions.get(decisionId);
        if (!result || !definition) continue;
        const domain = decisionId.split(".")[0];
        consumption[domain] = (consumption[domain] ?? 0) + 1;
        if (!options.recorder || !result.fingerprint || result.traceRequestedAt == null) continue;
        try {
          options.recorder.consume({ decisionId, definitionVersion: definition.version, entityId,
            evidenceFingerprint: result.fingerprint, actorId, policy, action,
            requestedAt: result.traceRequestedAt, at: options.simulationNow() });
        } catch (error) {
          options.report(error);
        }
      }
    },
    coverage() {
      let eligible = 0, available = 0;
      const current = model();
      if (current.host) return { eligible, available };
      for (const entity of current.entities) for (const decisionId of decisionIds) {
        const definition = definitions.get(decisionId);
        const projected = definition.entity === entity.kind && projectDecisionEvidence(definition, entity, current);
        if (!projected || definition.required.some(field => {
          const value = projected.text[field];
          return typeof value === "string" ? !value.trim() : !Array.isArray(value) || !value.length;
        })) continue;
        eligible++;
        const entry = entries.get(entity.id), result = entry?.results[decisionId];
        if (entry?.key === decisionEntityEvidence(entity, current)?.key && result?.status !== "unavailable" &&
            result?.fresh && (result.expiresAt === null || result.expiresAt > now())) available++;
      }
      return { eligible, available };
    },
    metrics() { return { ...runtime.metrics(), consumption: { ...consumption } }; },
  };
}
