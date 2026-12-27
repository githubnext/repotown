import { decisionCatalog, validateDecisionCatalog } from "./decision-catalog.js";
import { decisionEntityEvidence, projectDecisionEvidence } from "./decision-evidence.js";
import { replayEvidenceFingerprint } from "./evidence-digest.js";
import { createAssessmentReplay } from "./assessment-trace.js";

/**
 * Replay observations synchronously at their recorded simulation times.
 * @param {{decisionIds: string[], trace: import("./assessment-trace.js").AssessmentTrace,
 *   simulationNow: () => number, report: (error: unknown) => void,
 *   catalog?: Readonly<typeof decisionCatalog>}} options
 * @param {() => any} model
 * @param {() => boolean} present
 */
export function createRecordedIntelligence({ decisionIds, trace, simulationNow, report, catalog = decisionCatalog }, model, present) {
  validateDecisionCatalog(catalog);
  if (!Array.isArray(decisionIds) || !decisionIds.length || new Set(decisionIds).size !== decisionIds.length ||
      decisionIds.some(id => !catalog.some(definition => definition.id === id && definition.visibility === "public" && definition.maxAgeMs === null)) ||
      typeof simulationNow !== "function" || typeof report !== "function")
    throw new TypeError("Invalid recorded assessment configuration");
  const definitions = new Map(structuredClone(catalog).map(definition => [definition.id, definition]));
  const replay = createAssessmentReplay(trace, { catalog: [...definitions.values()] }), entries = new Map();
  let revision = 0;
  function refresh() {
    if (!present() || model().host) return;
    const current = model(), now = simulationNow();
    for (const [id, entry] of entries) {
      if (decisionEntityEvidence(current.byId.get(id), current)?.key !== entry.key) {
        entries.delete(id);
        revision++;
      }
    }
    let count = 0;
    for (const entity of current.entities) {
      const observation = decisionEntityEvidence(entity, current);
      if (!observation) continue;
      let entry = entries.get(entity.id);
      if (!entry) {
        entry = { key: observation.key, results: {}, pending: new Map(), retries: new Map() };
        entries.set(entity.id, entry);
      }
      for (const decisionId of decisionIds) {
        const definition = definitions.get(decisionId);
        if (definition.entity !== entity.kind) continue;
        if (Object.hasOwn(entry.results, decisionId)) {
          const retry = entry.retries.get(decisionId);
          if (!retry || now < retry.requestedAt) continue;
          delete entry.results[decisionId];
          entry.retries.delete(decisionId);
          entry.pending.set(decisionId, retry);
          revision++;
        }
        let request = entry.pending.get(decisionId);
        if (!request) {
          if (++count > 200) return;
          const projected = projectDecisionEvidence(definition, entity, current);
          if (!projected || definition.required.some(field => {
            const value = projected.text[field];
            return typeof value === "string" ? !value.trim() : !Array.isArray(value) || !value.length;
          })) {
            entry.results[decisionId] = { status: "unavailable", answer: null, fresh: false,
              definitionVersion: definition.version, evidenceFields: Object.keys(projected?.text ?? {}), recorded: true };
            revision++;
            continue;
          }
          request = { decisionId, definitionVersion: definition.version, entityId: entity.id,
            scope: "public", actorId: null, evidenceFingerprint: replayEvidenceFingerprint(projected.key), requestedAt: now };
          entry.pending.set(decisionId, request);
        }
        const result = replay.read(request, now);
        if (result.status === "pending") continue;
        if (!("decisionId" in result)) report(new Error("Assessment trace is missing a request"));
        entry.pending.delete(decisionId);
        const next = result.status === "unavailable" ? replay.nextRequest(request) : null;
        if (next !== null) entry.retries.set(decisionId, { ...request, requestedAt: next });
        const projected = projectDecisionEvidence(definition, entity, current);
        entry.results[decisionId] = { ...result, answer: "answer" in result ? result.answer : null, definitionVersion: definition.version,
          evidenceFields: Object.keys(projected.text), recorded: true, fresh: result.status !== "unavailable" };
        revision++;
      }
    }
  }
  return {
    refresh,
    cancel() { for (const entry of entries.values()) entry.pending.clear(); },
    close() { entries.clear(); },
    get revision() { return revision; },
    read(entity) {
      if (model().host || !entity) return;
      const entry = entries.get(entity.id);
      if (!entry || entry.key !== decisionEntityEvidence(entity, model())?.key) return;
      const value = id => {
        const result = entry.results[id];
        return result?.fresh && result.status === "answered" ? ({ YES: 1, NO: 0 })[result.answer] ?? -1 : -1;
      };
      const results = { ...entry.results };
      for (const id of entry.pending.keys()) if (!Object.hasOwn(results, id)) {
        const definition = definitions.get(id);
        results[id] = { status: "unavailable", answer: null, fresh: false, pending: true,
          definitionVersion: definition.version, provider: null, model: null,
          evidenceFields: Object.keys(projectDecisionEvidence(definition, entity, model())?.text ?? {}) };
      }
      return {
        ...(Object.hasOwn(entry.results, "issue.impact") && { impact: value("issue.impact") }),
        ...(Object.hasOwn(entry.results, "issue.readiness") && { ready: value("issue.readiness") }),
        assessments: results,
      };
    },
  };
}
