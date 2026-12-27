import { decisionCatalog, validateDecisionCatalog } from "./decision-catalog.js";

/**
 * @typedef {{
 *   decisionId: string, definitionVersion: number, entityId: string,
 *   scope: "public" | "private", actorId: string | null, evidenceFingerprint: string,
 *   provider: string, model: string | null,
 *   status: "answered" | "unknown" | "tied" | "refused" | "unavailable",
 *   answer: string | null, reason?: string | null, requestedAt: number, availableAt: number,
 *   policy: string | null, action: string | null
 * }} AssessmentRecord
 * @typedef {{decisionId: string, definitionVersion: number, entityId: string,
 *   evidenceFingerprint: string, actorId: string, policy: string, action: string,
 *   requestedAt: number, at: number}} AssessmentConsumption
 * @typedef {{version: 1, entries: AssessmentRecord[], consumptions?: AssessmentConsumption[]}} AssessmentTrace
 */

const statuses = new Set(["answered", "unknown", "tied", "refused", "unavailable"]);
const unavailableReasons = new Set(["insufficient-evidence", "budget", "incompatible-provider",
  "rule-not-configured", "provider-error", "timeout"]);
const text = value => typeof value === "string" && value.length > 0 && value.length <= 256;
const optionalText = value => value === null || text(value);
const time = value => Number.isSafeInteger(value) && value >= 0;
const identity = row => JSON.stringify([row.decisionId, row.definitionVersion, row.entityId,
  row.scope, row.actorId, row.evidenceFingerprint, row.requestedAt]);

/** @param {AssessmentConsumption} row */
function validateConsumption(row, entries) {
  const assessment = entries.get(identity({ ...row, scope: "private" })) ??
    entries.get(identity({ ...row, scope: "public", actorId: null }));
  if (!assessment || !text(row.actorId) || !text(row.policy) || !text(row.action) ||
      !time(row.at) || row.at < assessment.availableAt)
    throw new TypeError("Invalid assessment trace consumption");
}

/** @param {AssessmentRecord} row */
function validateRecord(row, catalog) {
  const definition = catalog.find(item => item.id === row?.decisionId && item.version === row?.definitionVersion);
  if (!definition || definition.visibility === "private" && row.scope !== "private" ||
      !text(row.entityId) || !["public", "private"].includes(row.scope) ||
      (row.scope === "public" ? row.actorId !== null : !text(row.actorId)) ||
      !/^[0-9a-f]{64}$/.test(row.evidenceFingerprint) ||
      !text(row.provider) || !optionalText(row.model) || !statuses.has(row.status) ||
      (row.reason != null && (row.status !== "unavailable" || !unavailableReasons.has(row.reason))) ||
      !time(row.requestedAt) || !time(row.availableAt) || row.availableAt < row.requestedAt ||
      !optionalText(row.policy) || !optionalText(row.action))
    throw new TypeError("Invalid assessment trace record");
  if (row.status === "answered" ? !definition.options.includes(row.answer) || row.answer === definition.fallback : row.answer !== null)
    throw new TypeError("Invalid assessment trace answer");
}

/**
 * Copy only the trace schema; raw evidence and undeclared provider fields are never exported.
 * @param {AssessmentRecord} row
 * @returns {AssessmentRecord}
 */
function copy(row) {
  return {
    decisionId: row.decisionId, definitionVersion: row.definitionVersion, entityId: row.entityId,
    scope: row.scope, actorId: row.actorId, evidenceFingerprint: row.evidenceFingerprint,
    provider: row.provider, model: row.model, status: row.status, answer: row.answer,
    reason: row.reason ?? null,
    requestedAt: row.requestedAt, availableAt: row.availableAt, policy: row.policy, action: row.action,
  };
}

/**
 * @param {AssessmentTrace} trace
 * @param {Readonly<typeof decisionCatalog>} [catalog]
 */
export function validateAssessmentTrace(trace, catalog = decisionCatalog) {
  validateDecisionCatalog(catalog);
  if (trace?.version !== 1 || !Array.isArray(trace.entries)) throw new TypeError("Invalid assessment trace");
  const seen = new Set();
  const entries = new Map();
  for (const row of trace.entries) {
    validateRecord(row, catalog);
    const key = identity(row);
    if (seen.has(key)) throw new TypeError("Duplicate assessment trace request");
    seen.add(key);
    entries.set(key, row);
  }
  if (trace.consumptions !== undefined && !Array.isArray(trace.consumptions))
    throw new TypeError("Invalid assessment trace consumptions");
  for (const row of trace.consumptions ?? []) validateConsumption(row, entries);
}

/** @param {{catalog?: Readonly<typeof decisionCatalog>}} [options] */
export function createAssessmentTrace({ catalog = decisionCatalog } = {}) {
  validateDecisionCatalog(catalog);
  const definitions = structuredClone(catalog);
  /** @type {AssessmentTrace} */
  const trace = { version: 1, entries: [], consumptions: [] };
  const seen = new Set();
  const entries = new Map();
  return {
    /** @param {AssessmentRecord} row */
    record(row) {
      validateRecord(row, definitions);
      const key = identity(row);
      if (seen.has(key)) throw new TypeError("Duplicate assessment trace request");
      seen.add(key);
      trace.entries.push(copy(row));
      entries.set(key, copy(row));
    },
    /** @param {AssessmentConsumption} row */
    consume(row) {
      validateConsumption(row, entries);
      trace.consumptions.push({
        decisionId: row.decisionId, definitionVersion: row.definitionVersion, entityId: row.entityId,
        evidenceFingerprint: row.evidenceFingerprint, actorId: row.actorId, policy: row.policy,
        action: row.action, requestedAt: row.requestedAt, at: row.at,
      });
    },
    export() { return { version: /** @type {const} */ (1), entries: trace.entries.map(copy),
      consumptions: trace.consumptions.map(row => ({ ...row })) }; },
  };
}

/**
 * Replay is driven by simulation time, never by wall-clock timers or a provider.
 * @param {AssessmentTrace} trace
 * @param {{catalog?: Readonly<typeof decisionCatalog>}} [options]
 */
export function createAssessmentReplay(trace, { catalog = decisionCatalog } = {}) {
  validateAssessmentTrace(trace, catalog);
  const entries = new Map(trace.entries.map(row => [identity(row), copy(row)]));
  return {
    /**
     * @param {Pick<AssessmentRecord, "decisionId" | "definitionVersion" | "entityId" | "scope" | "actorId" | "evidenceFingerprint" | "requestedAt">} request
     * @param {number} now
     */
    read(request, now) {
      if (!time(now) || !time(request.requestedAt) || now < request.requestedAt)
        throw new RangeError("Invalid assessment replay time");
      const row = entries.get(identity(request));
      if (!row) return { status: "unavailable" };
      if (now < row.availableAt) return { status: "pending", availableAt: row.availableAt };
      return copy(row);
    },
    /**
     * @param {Pick<AssessmentRecord, "decisionId" | "definitionVersion" | "entityId" | "scope" | "actorId" | "evidenceFingerprint" | "requestedAt">} request
     */
    nextRequest(request) {
      let next = null;
      for (const row of entries.values()) {
        if (row.decisionId !== request.decisionId || row.definitionVersion !== request.definitionVersion ||
            row.entityId !== request.entityId || row.scope !== request.scope || row.actorId !== request.actorId ||
            row.evidenceFingerprint !== request.evidenceFingerprint || row.requestedAt <= request.requestedAt) continue;
        if (next === null || row.requestedAt < next) next = row.requestedAt;
      }
      return next;
    },
  };
}
