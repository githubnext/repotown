import { defectKey, defectReference } from "../defect-identity.js";
import { assertEvidenceCapacity } from "../testing-evidence.js";
import { createTestingBeliefState, recordTestingEvidence, updateTestingBeliefs } from "../testing-model.js";
import { fail } from "../util.js";
import {
  ensureTestingPopulationState,
  lookupTestingDefect,
  MAX_ACTIVITY_RECEIPTS,
  MAX_SETTLED_DEFECTS,
  recordActorBelief,
} from "./testing-state.js";

const MAX_ATTRIBUTIONS = 64;
const statuses = ["unknown", "suspected", "confirmed", "rejected", "superseded"];

function ids(values = []) {
  if (!Array.isArray(values) || values.some(value => typeof value !== "string" || !value)) {
    fail("Invalid testing incident identifiers");
  }
  return [...new Set(values)];
}

function resolveEscapes(t, targets) {
  const defects = new Map();
  for (const target of targets) {
    const defect = lookupTestingDefect(t, target);
    if (defect?.status !== "escaped") fail("Incident attribution requires an unambiguous escaped defect");
    defects.set(defectKey(defect.identity), defect);
  }
  return [...defects.values()];
}

function report(t, input) {
  const { investigationId = null, defectRefs = [] } = input;
  const componentIds = ids(input.componentIds);
  const evidenceIds = ids(input.evidenceIds);
  if (!Array.isArray(defectRefs) || defectRefs.some(ref => !ref || typeof ref !== "object")) {
    fail("Invalid testing incident defect references");
  }
  const targets = [...ids(input.defectIds), ...defectRefs];
  const explicit = input.attributionStatus ?? input.status;
  const status = explicit ?? (targets.length ? "confirmed" : componentIds.length ? "suspected" : "unknown");
  if (!statuses.includes(status) || investigationId != null && (typeof investigationId !== "string" || !investigationId)) {
    fail("Invalid incident attribution");
  }
  // Only trusted scenario calls can supply a direct link in lieu of an investigation.
  const scenario = !explicit && targets.length && investigationId == null && !evidenceIds.length;
  if (!scenario && ["confirmed", "rejected", "superseded"].includes(status) && (!investigationId || !evidenceIds.length)) {
    fail("Incident diagnosis requires an investigation and evidence");
  }
  if (status === "confirmed" && !targets.length) fail("Confirmed incident requires a defect reference");
  const defects = status === "confirmed" ? resolveEscapes(t, targets) : [];
  if (componentIds.length && defects.some(d =>
    !d.identity.affectedComponents.some(component => componentIds.includes(component)))) {
    fail("Confirmed defect outside incident investigation scope");
  }
  const attribution = {
    status, investigationId, evidenceIds, componentIds,
    source: scenario ? "scenario" : investigationId ? "investigation" : "report",
    defectRefs: defects.map(d => defectReference(d.identity)),
  };
  return { attribution, defects };
}

function sameAttribution(a, b) {
  const same = (left, right) => {
    const ids = new Set(right);
    return left.length === ids.size && left.every(id => ids.has(id));
  };
  return a.status === b.status && a.investigationId === b.investigationId &&
    same(a.evidenceIds, b.evidenceIds) && same(a.componentIds, b.componentIds) &&
    same(a.defectRefs.map(ref => defectKey(ref)), b.defectRefs.map(ref => defectKey(ref)));
}

function charge(t, incident, now, defect = null) {
  const result = t.ledger.chargeIncident({
    incidentId: incident.incidentId,
    ...(defect && { defectId: defectKey(defect.identity) }),
    severity: defect?.severity ?? 0,
    tick: now,
    attribution: { valuation: "realized-incident", investigationId: incident.investigationId },
  });
  incident.sharedBaseCost += result.baseCharged;
  incident.marginalSeverityCost += result.severityCharged;
  incident.deduplicatedIncidentCost += result.amount;
  incident.sharedBaseDeduplicated ||= result.sharedBaseDeduplicated;
  if (defect) {
    defect.remediationCostCharged = (defect.remediationCostCharged ?? 0) + result.amount;
    defect.sharedIncidentBaseDeduplicated ||= result.sharedBaseDeduplicated;
  }
}

// Allocate a shared model base to the first *visible* association, independently
// of privileged posting order. No second ledger charge or labor is created.
export function revealModeledCost(t, defect) {
  const hidden = t.hiddenEscapeStats;
  const group = defect.modeledIncidentId;
  const shared = Boolean(group && t.observableModeledIncidents.has(group));
  if (group && !shared) {
    t.observableModeledIncidents.add(group);
    hidden.incidentBases--;
  }
  const amount = (defect.remediationCostCharged ?? 0) +
    (Number(Boolean(defect.sharedIncidentBaseDeduplicated)) - Number(shared)) * t.ledger.pricing.incidentBaseCost;
  hidden.costUsd = Math.max(0, hidden.costUsd - amount);
  hidden.entries--;
  if (shared) hidden.deduplicatedEntries--;
  defect.observableModeledCost = amount;
  defect.visibleSharedBase = shared;
  return amount;
}

function confirmEscape(t, incident, defect, evidence) {
  if (incident.valuation === "realized-incident") {
    charge(t, incident, evidence.confirmedAt, defect);
  } else if (!defect.escapedObserved && (defect.modeledEntryId || defect.remediationCostCharged > 0)) {
    incident.revealedModeledCost += revealModeledCost(t, defect);
  }
  if (defect.incidentObservedAt == null) {
    defect.incidentId = incident.incidentId;
    defect.incidentObservedAt = evidence.confirmedAt;
  }
  defect.escapedObserved = true;
  if (recordTestingEvidence(defect, evidence)) defect.firstDiscoverySource ??= "incident";
}

function notifyActors(ctx, incident, recipients, defects) {
  const notified = [];
  for (const actorId of recipients) {
    if (incident.notifiedActors.includes(actorId)) continue;
    const beliefs = ctx.testing.beliefs;
    if (!beliefs.has(actorId)) beliefs.set(actorId, createTestingBeliefState());
    updateTestingBeliefs(beliefs.get(actorId), { type: "escaped-defect", severity: incident.severity });
    if (defects.some(d => d.authorBom)) {
      recordActorBelief(ctx, actorId, "confirmed-agent-defect",
        `incident:${incident.incidentId}:agent:${actorId}`, incident.severity);
    }
    incident.notifiedActors.push(actorId);
    notified.push(actorId);
  }
  return notified;
}

/**
 * Component hints are observations, never a query against hidden defects. A later
 * investigation can revise attribution without repeating the incident or its costs.
 * @param {any} ctx
 * @param {Record<string, any>} [input]
 */
export function notifyTestingIncident(ctx, input = {}) {
  const t = ctx?.testing;
  const { incidentId, severity = 0.7 } = input;
  if (!t) return { matchedDefectIds: [], notifiedActors: [] };
  if (typeof incidentId !== "string" || !incidentId || !Number.isFinite(severity) || severity < 0 || severity > 1) {
    fail("Invalid testing incident report");
  }
  ensureTestingPopulationState(t);
  const seen = t.notifiedIncidentSet.has(incidentId);
  if (!seen && t.notifiedIncidentSet.size >= MAX_ACTIVITY_RECEIPTS) fail("Testing incident receipt capacity exceeded");
  const prior = seen ? t.incidents.find(row => row.incidentId === incidentId) : null;
  if (seen && !prior?.attributionHistory) {
    if (input.investigationId || input.defectIds?.length || input.defectRefs?.length ||
        ["confirmed", "rejected", "superseded"].includes(input.attributionStatus ?? input.status)) {
      fail("New diagnosis unsupported for an archived testing incident");
    }
    return { matchedDefectIds: [...(prior?.defectIds ?? [])], notifiedActors: [] };
  }
  const { attribution, defects } = report(t, input);
  const now = ctx.now ?? 0;
  const incident = prior ?? {
    incidentId, observedAt: now, severity,
    valuation: ctx.config.testing.escapeValuationPolicy === "realized-incident" ? "realized-incident" : "modeled-expected",
    attributionHistory: [], notifiedActors: [],
    sharedBaseCost: 0, marginalSeverityCost: 0, deduplicatedIncidentCost: 0,
    sharedBaseDeduplicated: false, revealedModeledCost: 0,
  };
  const history = incident.attributionHistory;
  const staleReport = prior && attribution.source === "report" &&
    (attribution.status === "unknown" || !["unknown", "suspected"].includes(prior.attributionStatus));
  if (staleReport || history.some(row => sameAttribution(row, attribution))) {
    return { matchedDefectIds: [...prior.defectIds], notifiedActors: [] };
  }
  if (history.length >= MAX_ATTRIBUTIONS) fail("Testing incident attribution history limit reached");
  const roster = new Set(ctx.roster?.() ?? t.beliefs.keys());
  const participants = ids(input.participants).filter(id => roster.has(id));
  const recipients = input.broadcast === true ? [...roster] : participants;
  const previous = new Set(history.flatMap(row => row.defectRefs.map(ref => defectKey(ref))));
  const newLinks = new Map();
  // Preflight the whole diagnosis before posting a base or disclosing any of its links.
  for (const defect of defects) {
    const key = defectKey(defect.identity);
    if (previous.has(key)) continue;
    if (defect.escapedAt > incident.observedAt) fail("Incident predates the attributed escape");
    const evidence = {
      evidenceId: JSON.stringify(["incident", incidentId, key]),
      strategy: "production-incident",
      actor: participants[0] ?? "production",
      channel: "incident",
      checkId: `incident:${incidentId}`,
      investigationId: attribution.investigationId,
      observedAt: incident.observedAt,
      confirmedAt: now,
    };
    assertEvidenceCapacity(defect, [evidence]);
    newLinks.set(defect, evidence);
  }
  // Retractions change the current diagnosis, not what was observed or spent in the past.
  const supersedesInvestigationId = prior?.investigationId === attribution.investigationId ? null : prior?.investigationId ?? null;
  history.push({ ...attribution, at: now, supersedesInvestigationId });
  incident.attributionStatus = attribution.status;
  incident.investigationId = attribution.investigationId;
  incident.evidenceIds = attribution.evidenceIds;
  incident.componentIds = attribution.componentIds;
  incident.defectRefs = attribution.defectRefs;
  incident.defectIds = defects.map(d => d.id);
  if (!prior && !defects.length && incident.valuation === "realized-incident") charge(t, incident, now);
  for (const [defect, evidence] of newLinks) confirmEscape(t, incident, defect, evidence);
  if (!prior) {
    t.notifiedIncidentIds.push(incidentId);
    t.notifiedIncidentSet.add(incidentId);
    t.incidents.push(incident);
    if (t.incidents.length > MAX_SETTLED_DEFECTS) {
      t.incidents.shift();
      t.archivedTotals.incidents++;
    }
  }
  const notifiedActors = defects.length ? notifyActors(ctx, incident, recipients, defects) : [];
  return { matchedDefectIds: [...incident.defectIds], notifiedActors };
}

export function inspectTestingIncident(ctx, incidentId) {
  const incident = ctx?.testing?.incidents?.find(row => row.incidentId === incidentId);
  return incident ? structuredClone(incident) : null;
}
