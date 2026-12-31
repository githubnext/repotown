import { ensureTestingPopulationState, lookupTestingDefect, MAX_SETTLED_DEFECTS, recordActorBelief } from "./testing-state.js";

function archiveVerification(totals, attempt) {
  const doneAt = attempt.completedAt ?? attempt.at;
  if (doneAt == null || attempt.verifiedAt == null || !["passed", "failed"].includes(attempt.verificationStatus)) return;
  totals.verificationLatencyHoursSum += Math.max(0, attempt.verifiedAt - doneAt) / 3600;
  totals.verificationLatencyCount++;
}

function hasRepairOutcome(attempt) {
  return attempt.outcome === "resolved" || attempt.outcome === "partial" || attempt.resolvedDefectIds?.length;
}

function archiveRepair(t) {
  const settled = t.repairs.findIndex(r => r.verificationStatus !== "pending");
  const [attempt] = t.repairs.splice(Math.max(0, settled), 1);
  t.repairById.delete(attempt.repairId);
  const doneAt = attempt.completedAt ?? attempt.at;
  if (hasRepairOutcome(attempt) && (attempt.verificationStatus === "pending" || attempt.verifiedAt == null)) {
    t.archivedTotals.pendingVerifications = (t.archivedTotals.pendingVerifications ?? 0) + 1;
  }
  if (doneAt != null && hasRepairOutcome(attempt)) {
    const startAt = attempt.startedAt ?? doneAt - (attempt.effortSeconds ?? 0);
    t.archivedTotals.repairLatencyHoursSum += Math.max(0, doneAt - startAt) / 3600;
    t.archivedTotals.repairLatencyCount++;
  }
  archiveVerification(t.archivedTotals, attempt);
}

export function syncTestingRepairAttempts(t, p) {
  const attempts = p?.repair?.attempts;
  if (!attempts?.length) return;
  // The pull's append-only history outlives the bounded testing index, including across saves.
  const synced = p.repair.testingAttemptCount ?? 0;
  for (const [index, attempt] of attempts.entries()) {
    const existing = t.repairById.get(attempt.repairId);
    if (existing) {
      if (existing.verificationStatus !== attempt.verificationStatus) Object.assign(existing, structuredClone(attempt));
    } else if (index >= synced) {
      const copy = structuredClone(attempt);
      t.repairs.push(copy);
      t.repairById.set(copy.repairId, copy);
      if (t.repairs.length > MAX_SETTLED_DEFECTS) archiveRepair(t);
    }
  }
  p.repair.testingAttemptCount = attempts.length;
}

function hasCoverage(t, p, targets, exercised) {
  const components = new Set();
  for (const id of targets) {
    const repositoryId = p.repositoryId ?? p.repo;
    const ref = repositoryId ? { repositoryId, changeId: String(p.id ?? p.key), defectId: id } : id;
    for (const c of lookupTestingDefect(t, ref)?.discoverability?.affectedComponents ?? []) components.add(c);
  }
  for (const bug of [...(p.bugs ?? []), ...(p.resolved ?? [])]) {
    if (!targets.has(bug.identity?.defectId ?? bug.id)) continue;
    for (const c of bug.components ?? []) components.add(c);
    if (bug.architectureComponent) components.add(bug.architectureComponent);
    if (bug.localComponent) components.add(bug.localComponent);
  }
  if (!components.size) {
    for (const c of p.regions?.length ? p.regions : [p.domain ?? "core"]) components.add(c);
  }
  return [...components].every(c => exercised.has(c) ||
    (c === "core" && [...exercised].some(id => typeof id === "string" && id.startsWith("core-"))));
}

export function verifyTestingRepairs(ctx, p, actorId, checkId, options = {}) {
  const t = ctx.testing;
  if (!t || !p?.repair?.attempts?.length || !actorId || !checkId) return;
  const ci = actorId === "CI";
  if (ci && (!["success", "failure"].includes(options.conclusion) ||
      ["runner-error", "env-error", "timed-out", "no-active-tests"].includes(options.symptom))) return;
  if (!ci && !Array.isArray(options.detectedDefectIds)) return;
  const exercised = new Set(ci
    ? (options.suiteAssets ?? []).filter(a => a.status === "active").flatMap(a => a.componentIds ?? [])
    : options.componentIds);
  if (!exercised.size) return;
  ensureTestingPopulationState(t);
  const revision = p.revision ?? 0;
  const openDefects = t.defects.get(p.key) ?? [];
  for (const [index, attempt] of p.repair.attempts.entries()) {
    const resultingRevision = attempt.resultingRevision ?? attempt.revision ?? 0;
    if (attempt.verificationStatus !== "pending" || revision < resultingRevision) continue;
    if (!attempt.actorId || actorId === attempt.actorId ||
        (options.sharedContextGroupId && options.sharedContextGroupId === attempt.sharedContextGroupId)) continue;

    const targets = new Set([
      ...(attempt.targetDefectIds ?? []),
      ...(attempt.resolvedDefectIds ?? []),
      ...(attempt.defectIds ?? []),
    ]);
    if (!targets.size || !hasCoverage(t, p, targets, exercised)) continue;
    const regression = openDefects.some(d => d.originatingRepairId === attempt.repairId && d.status === "confirmed") ||
      (p.bugs ?? []).some(b => b.identity?.originatingRepairId === attempt.repairId && b.found != null && !b.resolved);
    const failed = regression || (options.detectedDefectIds ?? []).some(id => targets.has(id));
    // An unrelated red check or flake is neither a verification nor evidence that this repair failed.
    if (ci && options.conclusion === "failure" && !failed) continue;
    const verification = {
      verificationStatus: failed ? "failed" : "passed",
      independentlyVerified: !failed,
      verifiedAt: ctx.now,
    };
    Object.assign(attempt, verification, { verifiedBy: actorId, verificationCheckId: checkId });
    if (index < p.repair.testingAttemptCount && !t.repairById.has(attempt.repairId)) {
      if (hasRepairOutcome(attempt)) t.archivedTotals.pendingVerifications--;
      archiveVerification(t.archivedTotals, attempt);
    }
    if (!attempt.assisted) {
      recordActorBelief(ctx, attempt.actorId, failed ? "failed-repair" : "successful-repair",
        `repair:${attempt.repairId}:${attempt.verificationStatus}`, failed ? 0.75 : 0.65);
    }
    for (const bug of p.resolved ?? []) {
      if (bug.resolvedByRepairId === attempt.repairId && bug.verificationStatus === "pending") {
        Object.assign(bug, verification);
      }
    }
    for (const d of t.resolvedDefects) {
      if (d.identity && d.identity.repositoryId !== (p.repositoryId ?? p.repo ?? "default")) continue;
      if (d.verificationStatus !== "pending" || d.status !== "fixed") continue;
      const linked = d.resolvedByRepairId != null
        ? d.resolvedByRepairId === attempt.repairId
        : attempt.resolvedDefectIds?.includes(d.id);
      if (linked) Object.assign(d, verification, { verifiedByCheckId: checkId });
    }
  }
  syncTestingRepairAttempts(t, p);
}
