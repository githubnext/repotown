import { fail } from "./util.js";

/**
 * @typedef {Object} DefectIdentity
 * @property {string} defectId
 * @property {string} repositoryId
 * @property {string} originatingChangeId
 * @property {string} originatingRevision
 * @property {number | null} introducedAt
 * @property {string[]} affectedComponents
 * @property {string} [parentDefectId]
 * @property {string} [originatingRepairId]
 */

/**
 * @typedef {Omit<DefectIdentity, "originatingRevision" | "introducedAt"> & {
 *   originatingRevision: string | number,
 *   introducedAt?: number | null,
 * }} DefectIdentityInput
 */

/**
 * @param {string | number} changeId
 * @param {string | number} nativeDefectId
 * @returns {string}
 */
export function defectIdentityId(changeId, nativeDefectId) {
  if (changeId == null || String(changeId) === "" || nativeDefectId == null || String(nativeDefectId) === "") {
    fail("Defect identity requires a change and native defect ID");
  }
  const change = String(changeId);
  const native = String(nativeDefectId);
  return change.includes(":bug:") || native.includes(":bug:") || change.endsWith(":bug") ||
    native.startsWith("bug:") || change.startsWith("[")
    ? JSON.stringify([change, native])
    : `${change}:bug:${native}`;
}

// Local IDs remain sampling keys. Aggregators supply the run/branch namespace,
// never a display name, commit SHA or random seed in place of repository identity.
export function defectReference(identity) {
  const { repositoryId, originatingChangeId: changeId, defectId } = validateDefectIdentity(identity);
  return { repositoryId, changeId, defectId };
}

export function defectKey(identity, executionId = "") {
  const { repositoryId, changeId = identity.originatingChangeId, defectId } = identity;
  if (![repositoryId, changeId, defectId].every(s => typeof s === "string" && s) || typeof executionId !== "string") {
    fail("Invalid qualified defect reference");
  }
  if (!executionId && repositoryId === "default" && !defectId.startsWith("[") &&
      defectId.startsWith(`${changeId}:bug:`) && !changeId.includes(":bug:")) return defectId;
  return JSON.stringify([executionId, repositoryId, changeId, defectId]);
}

/**
 * @param {DefectIdentity} input
 * @returns {DefectIdentity}
 */
export function validateDefectIdentity(input) {
  if (!input || typeof input !== "object") fail("Defect identity is required");
  const {
    defectId,
    repositoryId,
    originatingChangeId,
    originatingRevision,
    introducedAt,
    affectedComponents,
    parentDefectId,
    originatingRepairId,
  } = input;
  if (typeof defectId !== "string" || !defectId ||
      typeof repositoryId !== "string" || !repositoryId ||
      typeof originatingChangeId !== "string" || !originatingChangeId ||
      typeof originatingRevision !== "string" || !originatingRevision ||
      introducedAt != null && (!Number.isFinite(introducedAt) || introducedAt < 0) ||
      !Array.isArray(affectedComponents) || !affectedComponents.length ||
      affectedComponents.some(component => typeof component !== "string" || !component)) {
    fail("Invalid defect identity");
  }
  if (parentDefectId != null && (typeof parentDefectId !== "string" || !parentDefectId) ||
      originatingRepairId != null && (typeof originatingRepairId !== "string" || !originatingRepairId)) {
    fail("Invalid defect lineage");
  }
  return input;
}

/**
 * @param {DefectIdentityInput} input
 * @returns {DefectIdentity}
 */
export function createDefectIdentity(input) {
  if (!input || typeof input !== "object") fail("Defect identity is required");
  const {
    defectId,
    repositoryId,
    originatingChangeId,
    originatingRevision,
    introducedAt,
    affectedComponents,
    parentDefectId,
    originatingRepairId,
  } = input;
  if (originatingRevision == null ||
      typeof originatingRevision === "number" && (!Number.isSafeInteger(originatingRevision) || originatingRevision < 0) ||
      typeof originatingRevision === "string" && !originatingRevision ||
      !["string", "number"].includes(typeof originatingRevision)) {
    fail("Invalid defect origin revision");
  }
  if (!Array.isArray(affectedComponents)) fail("Invalid defect identity");
  const identity = {
    defectId,
    repositoryId,
    originatingChangeId,
    originatingRevision: String(originatingRevision),
    introducedAt: introducedAt ?? null,
    affectedComponents: [...new Set(affectedComponents)],
    ...(parentDefectId != null ? { parentDefectId } : {}),
    ...(originatingRepairId != null ? { originatingRepairId } : {}),
  };
  return validateDefectIdentity(identity);
}

/**
 * @param {DefectIdentity} left
 * @param {DefectIdentity} right
 * @returns {boolean}
 */
export function sameDefectIdentity(left, right) {
  validateDefectIdentity(left);
  validateDefectIdentity(right);
  return left.defectId === right.defectId &&
    left.repositoryId === right.repositoryId &&
    left.originatingChangeId === right.originatingChangeId &&
    left.originatingRevision === right.originatingRevision &&
    left.introducedAt === right.introducedAt &&
    left.parentDefectId === right.parentDefectId &&
    left.originatingRepairId === right.originatingRepairId &&
    left.affectedComponents.length === right.affectedComponents.length &&
    left.affectedComponents.every((component, index) => component === right.affectedComponents[index]);
}

/**
 * Index native defects on a change item by canonical `defectId`, rejecting ambiguous or duplicate mappings.
 *
 * @param {any} item
 * @param {any[]} defects
 * @returns {Map<string, any>}
 */
export function indexNativeDefects(item, defects) {
  if (!item || item.id == null || String(item.id) === "" || !Array.isArray(defects)) {
    fail("Cannot index native defects without a change ID and defect list");
  }
  const unstable = defects.filter(bug => bug?.id == null && !bug?.identity);
  if (unstable.length > 1) fail(`Cannot resolve multiple defects without stable IDs for ${item.id}`);
  const byId = new Map();
  const changeId = String(item.id);
  const repositoryId = item.repositoryId ?? item.repo ?? "default";
  for (const [index, bug] of defects.entries()) {
    if (!bug || typeof bug !== "object") fail(`Invalid native defect in ${item.id}`);
    const expectedId = bug.id != null
      ? defectIdentityId(changeId, bug.id)
      : bug.identity?.defectId ?? defectIdentityId(changeId, index);
    const identity = bug.identity
      ? validateDefectIdentity(bug.identity)
      : createDefectIdentity({
        defectId: expectedId,
        repositoryId,
        originatingChangeId: String(bug.pr ?? changeId),
        originatingRevision: bug.origin ?? item.revision ?? 0,
        introducedAt: Number.isFinite(bug.introducedAt) ? bug.introducedAt : null,
        affectedComponents: bug.components?.length ? bug.components
          : item.regions?.length ? item.regions : [item.domain ?? "core"],
        parentDefectId: bug.parentDefectId,
        originatingRepairId: bug.originatingRepairId,
      });
    const expectedComponents = Array.isArray(bug.components) && bug.components.length
      ? [...new Set(bug.components)]
      : null;
    if (identity.defectId !== expectedId ||
        (bug.id == null && !identity.defectId.startsWith(`${changeId}:bug:`) &&
          identity.defectId !== defectIdentityId(changeId, index)) ||
        identity.repositoryId !== repositoryId ||
        identity.originatingChangeId !== changeId ||
        bug.origin != null && identity.originatingRevision !== String(bug.origin) ||
        expectedComponents && (identity.affectedComponents.length !== expectedComponents.length ||
          !expectedComponents.every((component, i) => identity.affectedComponents[i] === component))) {
      fail(`Native defect identity does not match ${item.id}`);
    }
    if (byId.has(identity.defectId)) fail(`Duplicate native defect identity ${identity.defectId}`);
    bug.identity ??= identity;
    byId.set(identity.defectId, bug);
  }
  return byId;
}

/**
 * Resolve a testing defect record to its native defect by canonical `DefectIdentity`.
 *
 * @param {any} defect
 * @param {Map<string, any>} byId
 * @returns {any}
 */
export function resolveNativeDefect(defect, byId) {
  const identity = defect?.identity ? validateDefectIdentity(defect.identity) : null;
  const id = identity?.defectId ?? defect?.id;
  if (typeof id !== "string" || !id) fail("Testing defect has no stable identity");
  if (identity && defect.id != null && identity.defectId !== defect.id) {
    fail(`Testing defect identity mismatch for ${defect.id}`);
  }
  const bug = byId.get(id);
  if (!bug) fail(`Testing defect ${id} has no matching native defect`);
  if (identity && bug.identity && !sameDefectIdentity(identity, bug.identity)) {
    fail(`Testing defect identity mismatch for ${id}`);
  }
  return bug;
}

export const DEFECT_EXISTENCE_STATES = Object.freeze(["introduced", "active", "resolved", "retired"]);
export const DEFECT_EVIDENCE_STATES = Object.freeze(["unobserved", "suspected", "confirmed"]);
export const DEFECT_EXPOSURE_STATES = Object.freeze(["pre-merge", "merged"]);
export const DEFECT_REPAIR_STATES = Object.freeze(["unassigned", "in-progress", "fixed"]);
export const DEFECT_VERIFICATION_STATES = Object.freeze(["not-needed", "pending", "passed", "failed"]);
export const DEFECT_OPERATIONAL_IMPACTS = Object.freeze(["none", "escaped-latent", "incident"]);

/**
 * Project orthogonal defect lifecycle dimensions from native quality and/or testing defect state.
 *
 * @param {{
 *   bug?: any,
 *   defect?: any,
 *   merged?: boolean,
 *   retired?: boolean,
 *   justIntroduced?: boolean,
 * }} [input]
 */
export function projectDefectLifecycle(input = {}) {
  const { bug = null, defect = null, merged = false, retired = false, justIntroduced = false } = input;
  const isRetired = Boolean(retired || defect?.status === "retired");
  const isResolved = !isRetired && Boolean(bug?.resolved || defect?.status === "fixed");
  const isMerged = !isRetired && Boolean(merged || defect?.status === "escaped" || defect?.escapedAt != null);

  /** @type {"introduced" | "active" | "resolved" | "retired"} */
  const existence = isRetired ? "retired" : isResolved ? "resolved" : justIntroduced ? "introduced" : "active";

  /** @type {"unobserved" | "suspected" | "confirmed"} */
  const evidence = bug?.found || defect?.confirmedAt != null || defect?.status === "confirmed" || defect?.status === "fixed"
    ? "confirmed"
    : defect?.firstObservedAt != null || defect?.status === "suspected"
      ? "suspected"
      : "unobserved";

  /** @type {"pre-merge" | "merged"} */
  const exposure = isMerged ? "merged" : "pre-merge";

  /** @type {"unassigned" | "in-progress" | "fixed"} */
  const repair = isResolved
    ? "fixed"
    : bug?.assigned || defect?.repairStatus === "in-progress"
      ? "in-progress"
      : "unassigned";

  /** @type {"not-needed" | "pending" | "passed" | "failed"} */
  const verification = defect?.verificationStatus ?? bug?.verificationStatus ?? (isResolved ? "pending" : "not-needed");

  const hasIncident = Boolean(
    defect?.incidentAt != null ||
    defect?.incidentObservedAt != null ||
    (defect?.escapedObserved === true && defect?.incidentId != null) ||
    defect?.operationalImpact === "incident"
  );
  /** @type {"none" | "escaped-latent" | "incident"} */
  const operationalImpact = hasIncident
    ? "incident"
    : isMerged && !isResolved
      ? "escaped-latent"
      : "none";

  return {
    existence,
    evidence,
    exposure,
    repair,
    verification,
    operationalImpact,
  };
}

/**
 * Reconcile defect population conservation over an interval:
 * `activeEnd === activeStart + introduced + reopened - resolved - retired`.
 *
 * @param {{
 *   activeStart?: number,
 *   introduced?: number,
 *   reopened?: number,
 *   resolved?: number,
 *   retired?: number,
 *   activeEnd?: number,
 * }} [counts]
 */
export function reconcileDefectPopulation(counts = {}) {
  const activeStart = Number(counts.activeStart ?? 0);
  const introduced = Number(counts.introduced ?? 0);
  const reopened = Number(counts.reopened ?? 0);
  const resolved = Number(counts.resolved ?? 0);
  const retired = Number(counts.retired ?? 0);
  const activeEnd = Number(counts.activeEnd ?? 0);
  const expectedActiveEnd = activeStart + introduced + reopened - resolved - retired;
  const residual = activeEnd - expectedActiveEnd;
  return {
    activeStart,
    introduced,
    reopened,
    resolved,
    retired,
    activeEnd,
    expectedActiveEnd,
    residual,
    conserved: residual === 0,
  };
}

