import { isDeepStrictEqual } from "node:util";
import { screen } from "../../scripts/empirical/inference.mjs";
import design from "../../spec/empirical/fixtures/agent-adoption-morris-screen-v1.json" with { type: "json" };
import { adoptionSeries } from "../engine/adoption-factorial.js";
import { interventionExposure } from "../engine/adoption-exposure.js";
import { adoptionReport } from "../engine/adoption-report.js";
import { mean } from "../engine/experiment-statistics.js";

const { generator, replication: { arms, seeds, plannedPoints }, response: { outcomes } } = design;
const factors = generator.factorOrder;
const contrasts = ["B-A", "F-E", "(F-E)-(B-A)", "(D-C)-(B-A)"];
const supplemental = outcomes.filter(k => !["implementationHours", "supervisionHours"].includes(k));
const byKey = (keys, read) => Object.fromEntries(keys.map(k => [k, read(k)]));
const observables = byKey([...outcomes, ...contrasts.flatMap(c => supplemental.map(k => `${c}:${k}`))], () => ({}));

function auditPoint({ index, point, screenStreamSeed, record }) {
  const { trials, manifest } = record;
  const report = adoptionReport(trials, seeds, arms, outcomes);
  if (!("inactive" in report)) throw new Error(`Incomplete Morris point ${index}`);
  const unexposed = [], missing = [];
  const staffingService = [];
  let censoredDefects = 0;
  const rows = trials.map(({ arm, seed, state }) => {
    // Read nullable ratios from the audited receipt, not the numeric transport sentinel.
    const row = JSON.parse(state.evidence);
    const { values } = row;
    const { staffing, implementation, defects, strategy } = interventionExposure(row);
    if (staffing.assignment === "cross-trained" || (staffing.assignment === "shared" && staffing.availability)) {
      const { executionMetric: measurement, execution: hours } = staffing;
      staffingService.push({ arm, seed, measurement, hours,
        status: !Number.isFinite(hours) ? "missing" : hours > 0 ? "exercised" : "inactive" });
    }
    const absent = outcomes.filter(k => values[k] === null);
    if (absent.length) missing.push({ arm, seed, outcomes: absent });
    const required = [implementation, defects];
    if (point.strategy === "ai-generated") required.push(strategy);
    const absentExposure = required.filter(stage => !(stage.execution > 0)).map(stage => stage.executionMetric);
    if (absentExposure.length) unexposed.push({ arm, seed, measurements: absentExposure });
    censoredDefects += values.censoredDefects;
    return { arm, seed, values: byKey(outcomes, k => values[k]) };
  });
  return { index, point, screenStreamSeed, runId: manifest.runId, rows,
    inactive: report.inactive, unexposed, staffingService, missing, censoredDefects };
}

function responses({ rows, inactive, unexposed }, estimand) {
  if (estimand === "historical" && (inactive.length || unexposed.length)) return null;
  const series = adoptionSeries(rows, seeds);
  const result = byKey(outcomes, k => seeds.map((_, i) => {
    const values = arms.map(arm => series[k][arm][i]);
    return values.every(Number.isFinite) ? mean(values) : null;
  }));
  for (const c of contrasts) for (const k of supplemental) result[`${c}:${k}`] = series[k][c];
  return result;
}

function ranking(effects, key) {
  const estimates = byKey(factors, factor => effects[factor][key]);
  // Competition ranks preserve ties. Recompute the whole ranking on the same
  // omitted trajectory; an absent effect never becomes a zero or a last place.
  function ranks(omit) {
    const scores = byKey(factors, factor => mean(estimates[factor].transitions
      .filter(t => t.trajectory !== omit && t.status === "complete").map(t => Math.abs(t.effect))));
    return byKey(factors, factor => scores[factor] === null ? null :
      1 + factors.filter(other => scores[other] !== null && scores[other] > scores[factor]).length);
  }
  const full = ranks(null);
  const omitted = Array.from({ length: generator.trajectories }, (_, i) => ranks(i));
  const statistics = byKey(factors, factor => {
    const { n, muStar, sd, completePairs, transitions } = estimates[factor];
    const indices = status => transitions.filter(t => t.status === status).map(t => t.trajectory);
    const valid = transitions.filter(t => t.status === "complete");
    const nominal = generator.parameters[factor].values?.length > 2;
    return { rank: full[factor], n, muStar, sd, completePairs,
      signedMean: nominal ? null : mean(valid.map(t => t.effect)),
      validTrajectories: indices("complete"), missingTransitions: indices("missing"),
      unsupportedTransitions: indices("unsupported"), elementaryEffects: transitions.map(t => t.effect),
      leaveOneOutRanks: n >= 2 ? omitted.map(ranks => ranks[factor]) : null };
  });
  return { ranking: factors.filter(f => full[f] !== null).sort((a, b) => full[a] - full[b]), statistics };
}

/** Pure reduction of audited point panels in the frozen design order. */
export function screenAdoptionPanels(panels, { estimand = "historical" } = {}) {
  if (!["historical", "policy-availability"].includes(estimand))
    throw new Error("Morris screens do not identify effects conditional on realized exposure");
  if (panels.length !== plannedPoints) throw new Error("Incomplete Morris panels");
  let next = 0;
  const effects = screen({ ...generator, observables }, (point, seed) => {
    const panel = panels[next++];
    if (panel.index !== next - 1 || panel.screenStreamSeed !== seed || !isDeepStrictEqual(panel.point, point))
      throw new Error(`Unmatched Morris point or stream at ${next - 1}`);
    return responses(panel, estimand);
  }, { pairedReplicates: seeds.length });
  return {
    balanced: byKey(outcomes, k => ranking(effects, k)),
    supplemental: byKey(contrasts, c => byKey(supplemental, k => ranking(effects, `${c}:${k}`))),
  };
}

/** Accept only the verified, ordered records of the Studies service. */
export function adoptionSensitivity(records) {
  const missingPoints = design.points.flatMap(({ index }) =>
    records[index]?.record?.state.status === "completed" ? [] : [index]);
  const coverage = { plannedPoints, completedPoints: plannedPoints - missingPoints.length, missingPoints };
  if (missingPoints.length) return { status: "incomplete", ...coverage };
  const panels = records.map(auditPoint);
  return { status: "exploratory", ...coverage, seeds, arms, trajectories: generator.trajectories,
    factorOrder: factors, step: generator.step, scale: "prior quantile",
    interpretation: "Synthetic policy assignment sensitivity only; not service effects, causal attribution or empirical validation.",
    points: panels.map(({ index, runId, inactive, unexposed, staffingService, missing, censoredDefects }) =>
      ({ index, runId, inactive, unexposed, staffingService, missing, censoredDefects })),
    ...screenAdoptionPanels(panels) };
}
