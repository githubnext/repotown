import { observationProvenance, recordConfirmation } from "./testing-provenance.js";
import { clamp, fail, isObject } from "./util.js";

const MAX_DEFECT_EVIDENCE = 64;
export const MAX_EVIDENCE_RECEIPTS = 4096;
const archivedByCheck = new WeakMap();
const opaqueIds = new WeakMap();

const identifier = value => typeof value === "string" && value.length > 0;
const time = value => Number.isFinite(value) && value >= 0;

function revisionOf(value) {
  return typeof value === "string" && String(Number(value)) === value && Number.isSafeInteger(Number(value))
    ? Number(value) : value;
}

// JSON tuples distinguish null from "none" and arbitrary delimiters within IDs.
function identity(row) {
  return [row.defectId, revisionOf(row.revision), row.channel, row.strategy, row.assetId ?? null, row.actorId, row.checkId, row.attempt ?? 0];
}

function validateIdentity(row, historical = false) {
  const validRevision = identifier(row.revision) || Number.isSafeInteger(row.revision) && row.revision >= 0;
  const validActor = identifier(row.actorId) || historical && row.actorId == null;
  if (!identifier(row.defectId) || !validRevision || !validActor || !identifier(row.checkId) ||
      !identifier(row.channel) || !identifier(row.strategy) || row.assetId != null && !identifier(row.assetId) ||
      !Number.isSafeInteger(row.attempt ?? 0) || row.attempt < 0 || !identifier(row.evidenceId)) {
    fail("Invalid testing evidence identity");
  }
}

function archivedRow(defect, evidenceId) {
  const receipts = defect.evidenceReceipts;
  if (!receipts || !Object.hasOwn(receipts, evidenceId)) return null;
  const receipt = receipts[evidenceId];
  // Generated IDs already encode the identity. Only opaque caller IDs need a second tuple.
  let tuple = receipt.identity;
  if (tuple == null) {
    try {
      tuple = JSON.parse(evidenceId);
    } catch {
      fail("Invalid saved testing evidence receipt identity");
    }
  }
  if (!Array.isArray(tuple) || tuple.length !== 8) fail("Invalid saved testing evidence receipt identity");
  const [defectId, revision, channel, strategy, assetId, actorId, checkId, attempt] = tuple;
  return {
    evidenceId, defectId, revision, channel, strategy, assetId, actorId, checkId, attempt,
    observedAt: receipt.observedAt,
    confirmedAt: receipt.confirmedAt,
    confidence: receipt.confidence ?? 0.5,
    ...(receipt.provenance && { provenance: receipt.provenance }),
    ...(receipt.investigationId && { investigationId: receipt.investigationId }),
    ...(receipt.investigationIds && { investigationIds: [...receipt.investigationIds] }),
  };
}

function findEvidence(defect, evidenceId) {
  return defect.evidence?.find(row => row.evidenceId === evidenceId) ?? archivedRow(defect, evidenceId);
}

export function evidenceReceiptStatus(defect, evidenceId) {
  const row = findEvidence(defect, evidenceId);
  if (!row) return null;
  return Object.freeze({
    evidenceId, checkId: row.checkId, observedAt: row.observedAt, confirmedAt: row.confirmedAt,
    confirmed: row.confirmedAt != null, retained: defect.evidence.includes(row),
  });
}

function indexCheck(index, row) {
  if (!index.has(row.checkId)) index.set(row.checkId, new Set());
  index.get(row.checkId).add(row.evidenceId);
}

// Only investigations need a reverse index. Do not serialize it or mutate a frozen snapshot.
export function evidenceForCheck(defect, checkId) {
  const rows = (defect.evidence ?? []).filter(row => row.checkId === checkId);
  const receipts = defect.evidenceReceipts;
  if (!receipts) return rows;
  let index = archivedByCheck.get(receipts);
  if (!index) {
    index = new Map();
    for (const id of Object.keys(receipts)) indexCheck(index, archivedRow(defect, id));
    archivedByCheck.set(receipts, index);
  }
  for (const id of index.get(checkId) ?? []) rows.push(archivedRow(defect, id));
  return rows;
}

export function linkEvidenceInvestigation(defect, evidenceId, investigationId) {
  const row = defect.evidence.find(entry => entry.evidenceId === evidenceId) ??
    (Object.hasOwn(defect.evidenceReceipts ?? {}, evidenceId) && defect.evidenceReceipts[evidenceId]);
  if (!row || !identifier(investigationId)) fail("Invalid testing evidence investigation reference");
  const prior = row.investigationIds ?? (row.investigationId ? [row.investigationId] : []);
  row.investigationIds = [...new Set([...prior, investigationId])];
  row.investigationId = investigationId;
}

function prepare(defect, observation) {
  if (!isObject(observation)) fail("Invalid testing evidence identity");
  // An explicit reference may confirm a previous revision without supplying its tuple again.
  const referenced = observation.evidenceId != null ? findEvidence(defect, observation.evidenceId) : null;
  const row = {
    defectId: defect.id,
    revision: revisionOf(observation.revision ?? referenced?.revision ?? defect.codeRevision),
    channel: observation.channel ?? referenced?.channel ?? "automated",
    strategy: observation.strategy ?? referenced?.strategy,
    actorId: observation.actor ?? observation.actorId ?? referenced?.actorId,
    assetId: observation.assetId === undefined ? referenced?.assetId ?? null : observation.assetId,
    checkId: observation.checkId ?? referenced?.checkId,
    attempt: observation.attempt ?? referenced?.attempt ?? 0,
  };
  const key = JSON.stringify(identity(row));
  const evidenceId = observation.evidenceId ?? key;
  const candidate = { ...row, evidenceId };
  validateIdentity(candidate);
  if (observation.defectId != null && observation.defectId !== defect.id) fail("Conflicting testing evidence defect");
  const alias = opaqueIds.get(defect.evidence)?.get(key);
  const previous = referenced ?? findEvidence(defect, alias ?? key);
  if (previous && JSON.stringify(identity(previous)) !== key) fail("Conflicting testing evidence identity");
  return { row: previous ?? candidate, previous, key };
}

export function checkEvidenceCapacity(defect, additions) {
  const archived = defect.archivedEvidenceCount ?? 0;
  if (archived && !defect.evidenceReceipts) fail("Unsupported historical testing evidence: missing archived receipts");
  if (archived + (defect.evidence?.length ?? 0) + additions > MAX_EVIDENCE_RECEIPTS) {
    fail(`Testing evidence receipt limit exceeded (${MAX_EVIDENCE_RECEIPTS})`);
  }
}

export function assertEvidenceCapacity(defect, observations) {
  const pending = new Map();
  for (const observation of observations) {
    const { row, previous, key } = prepare(defect, observation);
    if (previous) continue;
    if (pending.has(row.evidenceId) && pending.get(row.evidenceId) !== key) fail("Conflicting testing evidence identity");
    pending.set(row.evidenceId, key);
  }
  checkEvidenceCapacity(defect, new Set(pending.values()).size);
}

function rememberOpaqueId(evidence, key, id) {
  if (key === id) return;
  if (!opaqueIds.has(evidence)) opaqueIds.set(evidence, new Map());
  opaqueIds.get(evidence).set(key, id);
}

function compact(defect, newest) {
  const { evidence } = defect;
  if (evidence.length <= MAX_DEFECT_EVIDENCE) return;
  const removable = row => row !== newest && row !== evidence[0] && row.evidenceId !== defect.firstConfirmationEvidenceId;
  let index = evidence.findIndex(row => removable(row) && row.confirmedAt == null && !row.investigationId);
  if (index < 0) index = evidence.findIndex(row => row.confirmedAt == null && row !== newest);
  if (index < 0 && newest.confirmedAt == null) index = evidence.indexOf(newest);
  if (index < 0) index = evidence.findIndex(row => removable(row) && !row.investigationId && !row.investigationIds?.length);
  if (index < 0) index = evidence.findIndex(removable);
  const [row] = evidence.splice(index, 1);
  const tuple = identity(row);
  const receipt = {
    observedAt: row.observedAt,
    confirmedAt: row.confirmedAt ?? null,
    ...(JSON.stringify(tuple) !== row.evidenceId && { identity: tuple }),
    ...(row.confirmedAt == null && row.provenance && { provenance: row.provenance }),
    ...(row.confirmedAt == null && row.confidence !== 0.5 && { confidence: row.confidence }),
    ...(row.investigationId && { investigationId: row.investigationId }),
    ...(row.investigationIds && { investigationIds: [...row.investigationIds] }),
  };
  // Caller IDs (including "__proto__") are data, never inherited object properties.
  Object.defineProperty(defect.evidenceReceipts ??= {}, row.evidenceId, {
    value: receipt, writable: true, configurable: true, enumerable: true,
  });
  const indexByCheck = archivedByCheck.get(defect.evidenceReceipts);
  if (indexByCheck) indexCheck(indexByCheck, row);
  defect.archivedEvidenceCount = (defect.archivedEvidenceCount ?? 0) + 1;
  if (row.confirmedAt != null) defect.archivedConfirmedEvidenceCount = (defect.archivedConfirmedEvidenceCount ?? 0) + 1;
}

// Native bug rows mirror confirmed findings, but do not own learning or detector counters.
export function recordNativeEvidence(bug, defectId, observation) {
  const row = { ...observation, defectId };
  row.evidenceId = JSON.stringify(identity(row));
  validateIdentity(row);
  const previous = findEvidence(bug, row.evidenceId) ??
    bug.evidence?.find(old => JSON.stringify(identity(old)) === row.evidenceId);
  if (previous) return previous;
  checkEvidenceCapacity(bug, 1);
  (bug.evidence ??= []).push(row);
  compact(bug, row);
  return row;
}

// One observation per detector, channel and attempt. Confirmation is a transition, not a new observation.
export function recordTestingEvidence(defect, observation) {
  const { row, previous, key } = prepare(defect, observation);
  checkEvidenceCapacity(defect, previous ? 0 : 1);
  const { observedAt = previous?.observedAt, confirmedAt = null, confidence, investigationId } = observation;
  if (!time(observedAt) || confirmedAt != null && !time(confirmedAt)) fail("Invalid testing evidence time");
  if (previous && row.confirmedAt != null) return false;
  if (previous && confirmedAt == null) {
    if (investigationId && !row.investigationId) linkEvidenceInvestigation(defect, row.evidenceId, investigationId);
    return false;
  }
  const first = confirmedAt != null && defect.confirmedAt == null;
  const archived = previous && !defect.evidence.includes(row);
  if (!previous) {
    const provenance = observationProvenance(observation);
    if (provenance) row.provenance = structuredClone(provenance);
    row.observedAt = observedAt;
    row.confidence = Number.isFinite(confidence) ? clamp(confidence, 0, 1) : 0.5;
    (defect.evidence ??= []).push(row);
    rememberOpaqueId(defect.evidence, key, row.evidenceId);
  } else if (archived && first) {
    // Promote the first actual confirmation back into the pinned detail window.
    archivedByCheck.get(defect.evidenceReceipts)?.get(row.checkId)?.delete(row.evidenceId);
    delete defect.evidenceReceipts[row.evidenceId];
    defect.archivedEvidenceCount--;
    defect.evidence.push(row);
  } else if (archived) {
    const receipt = defect.evidenceReceipts[row.evidenceId];
    receipt.confirmedAt = confirmedAt;
    if (investigationId) receipt.investigationId ??= investigationId;
    delete receipt.provenance;
    delete receipt.confidence;
    defect.archivedConfirmedEvidenceCount = (defect.archivedConfirmedEvidenceCount ?? 0) + 1;
  }
  if (investigationId) row.investigationId ??= investigationId;
  row.confirmedAt = confirmedAt;
  row.outcome = confirmedAt != null ? "confirmed" : "observed";
  defect.firstObservedAt ??= row.observedAt;
  if (confirmedAt != null) {
    if (!Number.isFinite(confidence)) row.confidence = 1;
    if (first) defect.firstConfirmationEvidenceId = row.evidenceId;
    recordConfirmation(defect, row, previous ? row : observation);
    defect.confirmedAt ??= confirmedAt;
    if (defect.status === "latent" || defect.status === "suspected") defect.status = "confirmed";
    if (!defect.discoveredBy.includes(row.strategy)) defect.discoveredBy.push(row.strategy);
  } else if (defect.status === "latent") {
    defect.status = "suspected";
  }
  compact(defect, row);
  return first;
}

export function restoreEvidenceReceipts(defect) {
  const { evidence, evidenceReceipts = {} } = defect;
  if (!Array.isArray(evidence) || evidence.length > MAX_DEFECT_EVIDENCE || !isObject(evidenceReceipts)) {
    fail("Invalid saved testing evidence");
  }
  const archived = Object.keys(evidenceReceipts);
  checkEvidenceCapacity(defect, 0);
  if (archived.length !== (defect.archivedEvidenceCount ?? 0)) fail("Invalid saved testing evidence receipt count");
  const seen = new Set();
  const tuples = new Set();
  opaqueIds.delete(evidence);
  function verify(row) {
    validateIdentity(row, true);
    if (row.defectId !== defect.id || seen.has(row.evidenceId) || !time(row.observedAt) ||
        row.confirmedAt != null && !time(row.confirmedAt)) fail("Invalid saved testing evidence receipt");
    seen.add(row.evidenceId);
    const key = JSON.stringify(identity(row));
    if (tuples.has(key)) fail("Duplicate saved testing evidence tuple");
    tuples.add(key);
    rememberOpaqueId(evidence, key, row.evidenceId);
  }
  for (const row of evidence) verify(row);
  let confirmed = 0;
  for (const id of archived) {
    if (!isObject(evidenceReceipts[id])) fail("Invalid saved testing evidence receipt");
    const row = archivedRow(defect, id);
    verify(row);
    if (row.confirmedAt != null) confirmed++;
  }
  if (defect.seenEvidenceKeys !== undefined && (!Array.isArray(defect.seenEvidenceKeys) ||
      defect.seenEvidenceKeys.some(id => !seen.has(id)))) fail("Unsupported historical testing evidence: incomplete receipts");
  if (confirmed !== (defect.archivedConfirmedEvidenceCount ?? 0)) fail("Invalid saved testing confirmation count");
  const first = defect.firstConfirmationEvidenceId;
  if (first != null && !evidence.some(row => row.evidenceId === first && row.confirmedAt != null &&
      row.confirmedAt === defect.confirmedAt)) fail("Invalid saved first confirmation");
  if (first == null && defect.confirmedAt != null) {
    const row = evidence.find(entry => entry.confirmedAt === defect.confirmedAt);
    if (row) defect.firstConfirmationEvidenceId = row.evidenceId;
  }
  delete defect.seenEvidenceKeys;
  return defect;
}
