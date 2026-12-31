import { mean, sum } from "../engine/experiment-statistics.js";
import { canonical } from "../engine/util.js";
import { pairedDifference } from "./convergence.mjs";
import { handoffs as minutes, spatialProtocol } from "../engine/convergence-spatial.js";

const modes = ["legacy", "remote", "coordination", "physical"];
/** @type {number} */
const center = spatialProtocol.adoptionHandoffMinutes;
const actions = ["code", "delegate", "review", "repair", "testing", "investigate"];
const clocks = ["count", "crossRepository", "interrupted", "physicalSeconds", "coordinationSeconds",
  "waitingSeconds", "occupiedSeconds", "serviceSeconds", "unattributedSeconds"];
const byKey = (keys, read) => Object.fromEntries(keys.map(key => [key, read(key)]));
const same = (a, b) => canonical(a) === canonical(b);
const close = (a, b) => Math.abs(a - b) < 1e-7;
const normal = arm => arm === "A" || arm === "B";
const charged = row => row.physicalSeconds + row.coordinationSeconds;

function auditCell({ seed, arm, endogenous }, cell, mode, handoff = center) {
  const { policy, values: v, transitions: t } = cell;
  if (cell.seed !== seed || cell.arm !== arm ||
      !same(policy, { version: 1, mode, ...(mode === "coordination" && { minutes: { handoff } }) }) ||
      mode === "legacy" && Object.entries(endogenous.values).some(([k, x]) => v[k] !== x))
    throw new Error("Unmatched adoption receipt");
  const rows = Object.values(t.byAction);
  if ([t, ...rows].some(r => clocks.some(k => !Number.isFinite(r[k]) || r[k] < 0) ||
      ![r.count, r.interrupted, r.crossRepository].every(Number.isSafeInteger) ||
      r.interrupted > r.count || r.crossRepository > r.count || charged(r) + r.serviceSeconds > r.occupiedSeconds + 1e-7) ||
      clocks.some(k => !close(t[k], sum(rows.map(r => r[k])))) ||
      !(Number.isFinite(t.presentationSeconds) && t.presentationSeconds >= 0) ||
      t.unattributedSeconds || t.waitingSeconds || t.crossRepository ||
      (mode === "remote" || mode === "coordination") && t.physicalSeconds ||
      (mode !== "coordination" || !handoff) && t.coordinationSeconds ||
      !close(t.occupiedSeconds, v.occupiedHours * 3600) || !close(t.serviceSeconds, v.productiveHours * 3600) ||
      !close(t.physicalSeconds, v.travelHours * 3600) || !close(t.coordinationSeconds, v.coordinationHours * 3600) ||
      !close(t.byAction.review?.physicalSeconds ?? 0, v.reviewTransitHours * 3600) ||
      !close(t.byAction.review?.coordinationSeconds ?? 0, v.reviewCoordinationHours * 3600) ||
      !close(t.byAction.code?.serviceSeconds ?? 0, v.effectiveImplementationHours * 3600))
    throw new Error("Unreconciled adoption transitions");
  if (v.accountingResidualHours !== 0 || v.reviewResidualHours !== 0 || v.unattributedIntervals !== 0 ||
      !close(v.scheduledHours, v.occupiedHours + v.idleHours + v.blockedHours) ||
      !close(v.scheduledReviewerHours, v.reviewerOccupiedHours + v.reviewerIdleHours + v.reviewerBlockedHours) ||
      ["scheduledHours", "scheduledAuthorHours", "scheduledReviewerHours", "arrivals", "observedDays"]
        .some(k => v[k] !== endogenous.values[k]) ||
      v.obligationResidual !== 0 || v.obligationEnd !== v.obligationStart + v.obligationArrived -
        v.obligationCompleted - v.obligationSuperseded - v.obligationWithdrawn ||
      v.arrivals !== v.unfinishedDemand + v.merges || v.cleanMerges + v.defectiveMerges !== v.merges ||
      v.activeAdopters > endogenous.effective.adopters || v.authorReviewEvents !== 0)
    throw new Error("Unreconciled adoption outcomes");
}

function audit(row) {
  const { seed, arm, endogenous, adoption } = row;
  const { matchedInputs, requested, effective, intendedReviewers } = endogenous;
  if (!same(adoption.receipt, { seed, arm, matchedInputs, requested, effective, intendedReviewers }) ||
      effective.reviewEffort !== "verification" || effective.verificationMinutes !== 15 ||
      !same(Object.keys(adoption.modes).sort(), [...modes].sort()) ||
      !same(Object.keys(adoption.handoff), normal(arm) ? minutes.filter(m => m !== center).map(String) : []))
    throw new Error("Unmatched adoption assignment");
  for (const mode of modes) auditCell(row, adoption.modes[mode], mode);
  for (const [m, cell] of Object.entries(adoption.handoff)) auditCell(row, cell, "coordination", Number(m));
}

function exposure(rows) {
  const totals = byKey(clocks, k => mean(rows.map(r => r?.[k] ?? 0)));
  return { ...totals, status: totals.count ? (charged(totals) ? "charged" : "zero-cost") :
    totals.occupiedSeconds ? "no-separate-transition" : "zero-exposure" };
}

function metrics({ values, transitions: t }, activity) {
  return { ...values, transitions: t.count, interruptedTransitions: t.interrupted,
    presentationHours: t.presentationSeconds / 3600, transitionHours: charged(t) / 3600,
    ...Object.fromEntries(activity.map(a => [`transitionHours:${a}`, t.byAction[a] ? charged(t.byAction[a]) / 3600 : 0])) };
}

function effect(left, right, key) {
  const { delta, ci95, decision, nPairs, missing } = pairedDifference(left, right, 0, key);
  return { delta, ci95, decision: nPairs ? decision : "unsupported", nPairs, missing };
}

function change(current, baseline, interaction) {
  if (!interaction.nPairs) return "unsupported";
  if (interaction.decision === "practically-equivalent") return "unchanged-on-panel";
  if ([current, baseline, interaction].some(e => e.decision === "inconclusive")) return "inconclusive";
  return current.delta * baseline.delta < 0 ? "changed-direction" : "changed-magnitude";
}

// Difference of two within-seed differences. Do not subtract independently
// bootstrapped intervals or treat a missing denominator as a zero effect.
function compare(cells, legacy, contrast, keys, activities, baseline) {
  const [left, right] = contrast.split("-");
  const sample = (panel, arm, k) => panel[arm].map(row => row[k]);
  const difference = (x, y) => x.map((v, i) => v == null || y[i] == null ? null : v - y[i]);
  const effects = {}, interactions = {};
  for (const k of keys) {
    const key = `adoption:${contrast}:${k}`;
    const x = sample(cells, left, k), y = sample(cells, right, k);
    effects[k] = effect(x, y, key);
    const action = k.split(":")[1];
    if (action && !activities[left][action].count && !activities[right][action].count)
      effects[k].decision = "zero-exposure";
    if (!legacy) continue;
    const a = sample(legacy, left, k), b = sample(legacy, right, k);
    const interaction = effect(difference(x, y), difference(a, b), `${key}:interaction`);
    const original = baseline[contrast][k];
    interactions[k] = { ...interaction, change: effects[k].decision === "zero-exposure" && original.decision === "zero-exposure" ?
      "zero-exposure" : change(effects[k], original, interaction) };
  }
  return { effects, interactions };
}

export function adoptionReport(rows) {
  if (!rows.length || rows.some(r => !r.adoption))
    return { status: "unsupported", reason: "Missing bundled adoption receipts." };
  const ordered = [...rows].sort((a, b) => a.seed - b.seed);
  const seeds = [...new Set(ordered.map(r => r.seed))];
  const arms = [..."ABCD"];
  const blocks = byKey(arms, arm => ordered.filter(r => r.arm === arm));
  if (ordered.length !== seeds.length * 4 || arms.some(arm => !same(blocks[arm].map(r => r.seed), seeds)))
    throw new Error("Incomplete adoption panel");
  for (const row of ordered) audit(row);
  const activity = new Set(actions);
  for (const { adoption } of ordered) for (const cell of [...Object.values(adoption.modes), ...Object.values(adoption.handoff)])
    for (const action of Object.keys(cell.transitions.byAction)) activity.add(action);
  const names = [...activity].sort();
  const project = cells => byKey(Object.keys(cells), arm => cells[arm].map(c => metrics(c, names)));
  const legacy = project(byKey(arms, arm => blocks[arm].map(r => r.adoption.modes.legacy)));
  const keys = Object.keys(legacy.A[0]);
  function panel(mode, baseline = null, handoff = center, sensitivity = false) {
    const roster = sensitivity ? arms.filter(normal) : arms;
    const cells = byKey(roster, arm => blocks[arm].map(({ adoption }) =>
      handoff === center ? adoption.modes[mode] : adoption.handoff[handoff]));
    const observations = project(cells);
    const contrasts = sensitivity ? ["B-A"] : ["B-A", "D-C"];
    const activities = byKey(roster, arm => byKey(names, action => exposure(cells[arm].map(c => c.transitions.byAction[action]))));
    const comparisons = byKey(contrasts, c => compare(observations, baseline ? legacy : null, c, keys, activities, baseline));
    return {
      policy: cells.A[0].policy,
      arms: byKey(roster, arm => byKey(keys, k => {
        const values = observations[arm].map(r => r[k]);
        return values.every(Number.isFinite) ? mean(values) : null;
      })),
      activities,
      effects: byKey(contrasts, c => comparisons[c].effects),
      ...(mode !== "legacy" && { interactions: byKey(contrasts, c => comparisons[c].interactions) }),
    };
  }
  const reference = panel("legacy");
  return {
    status: seeds.length < 4 ? "insufficient-evidence" : "measured", seeds: seeds.length,
    modes: byKey(modes, mode => mode === "legacy" ? reference : panel(mode, reference.effects)),
    handoff: byKey(minutes, m => panel("coordination", reference.effects, m, true)),
    zeroExposure: ["crossRepository", "waitingSeconds"],
    unsupported: ["Isolated AI effect: access and interaction strategy change together.",
      "Real-world effectiveness, causal attribution to individual activities, or time to delivery of unfinished issues."],
    interpretation: "Matched seed means; interactions subtract the legacy adoption effect. No inference below four complete pairs. " +
      "Productive code time excludes transitions; review fragmentation is inspection runs per inspected reviewer/request. " +
      "Issue lead time is conditional on delivery. First discoveries and escapes divide by latent introductions. " +
      "Action seconds overlap occupation; presentation never consumes human capacity.",
  };
}
