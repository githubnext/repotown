import { isDeepStrictEqual as same } from "node:util";
import { adoptionSeries } from "../engine/adoption-factorial.js";
import { arms, resolveTreatment, validateDesign } from "../engine/adoption-treatment.js";
import { binaryDesign, mean, ratio, sum } from "../engine/experiment-statistics.js";
import { HUMAN_ACTIVITIES } from "../engine/playbooks/human-accounting.js";
import { productionMetrics } from "./adoption-production.mjs";

const byKey = (keys, read) => Object.fromEntries([...keys].map(k => [k, read(k)]));
const unknown = ["taskUnderstanding", "integration", "rework", "remediation"];

// Hypothetical stress tests, not fitted coefficients or attributes inferred from outcomes.
const profiles = binaryDesign(["expertise", "familiarity", "complexity"], {
  expertise: ["lower", "higher"], familiarity: ["new", "familiar"], complexity: ["routine", "complex"],
}).map(({ expertise, familiarity, complexity }) => {
  const expert = expertise === "higher", familiar = familiarity === "familiar", complex = complexity === "complex";
  return {
    id: `${expertise}-${familiarity}-${complexity}`, expertise, familiarity, complexity,
    retainedImplementationFraction: .5 ** (Number(expert) + Number(familiar) + Number(complex)),
    extraHoursPerDelegation: {
      specification: complex ? .5 : .25, supervisionExcludingComprehension: expert ? .25 : .5,
      comprehension: familiar ? .25 : .5,
    },
    extraIntegrationHoursPerAgentSubmission: complex ? 1 : .25,
    extraRemediationHoursPerEscape: complex ? 4 : 1,
  };
});

function laborRow(row, activities) {
  const { labor, values, arm, seed } = row;
  const m = productionMetrics(row);
  const { byActivity } = labor.humanCapacityHours;
  if (labor.protocol !== "repotown.adoption-labor/v1" ||
      !same(Object.keys(byActivity).sort(), activities.toSorted()) ||
      activities.some(k => !Number.isFinite(byActivity[k]) || byActivity[k] < 0) ||
      unknown.some(k => labor.components[k]?.hours !== null) ||
      ![m.outputComprehensionHours, m.scheduledHours, m.occupiedHours, m.blockedHours, m.idleHours]
        .every(v => Number.isFinite(v) && v >= 0) ||
      ![m.agentSubmissions, m.delegatedClaims, values.escapedDefects].every(v => Number.isSafeInteger(v) && v >= 0) ||
      m.outputComprehensionHours !== values.outputComprehensionHours ||
      m.implementationHours !== values.implementationHours || m.supervisionHours !== values.supervisionHours ||
      m.delegatedClaims !== values.delegations)
    throw new Error(`Invalid adoption effort receipt: ${arm}/${seed}`);
  return { arm, seed, values: {
    ...byActivity, occupiedHours: m.occupiedHours, scheduledHours: m.scheduledHours,
    idleHours: m.idleHours, blockedHours: m.blockedHours, outputComprehensionHours: m.outputComprehensionHours,
    delegatedClaims: m.delegatedClaims, agentSubmissions: m.agentSubmissions, escapedDefects: values.escapedDefects,
    cleanMerges: m.cleanMerges, unfinishedDemand: m.unfinishedDemand, censoredDefects: m.censoredDefects,
  } };
}

function contrast(series, key, activities) {
  const delta = metric => mean(series[metric][key]);
  const byActivityDeltaHours = byKey(activities, delta);
  const implementationSavedHours = -delta("implementation");
  const nonImplementationAddedHours = sum(activities.filter(k => k !== "implementation").map(delta));
  const occupiedSavedHours = -delta("occupiedHours");
  if (Math.abs(implementationSavedHours - nonImplementationAddedHours - occupiedSavedHours) > 1e-8)
    throw new Error(`Unreconciled adoption effort: ${key}`);

  const sensitivity = profiles.map(profile => {
    const perClaim = sum(Object.values(profile.extraHoursPerDelegation));
    const extra = series.delegatedClaims[key].map((claims, i) =>
      claims * perClaim + series.agentSubmissions[key][i] * profile.extraIntegrationHoursPerAgentSubmission +
      series.escapedDefects[key][i] * profile.extraRemediationHoursPerEscape);
    const savings = extra.map((hours, i) => {
      const gross = -series.implementation[key][i];
      const offset = series.occupiedHours[key][i] + gross;
      return profile.retainedImplementationFraction * gross - offset - hours;
    });
    return {
      profile: profile.id, additionalHours: mean(extra), netHoursSaved: mean(savings),
      seedsWithHigherLabor: savings.filter(n => n < 0).length,
    };
  });
  return {
    byActivityDeltaHours, implementationSavedHours, nonImplementationAddedHours, occupiedSavedHours,
    breakEvenExtraHoursPerDelegation: ratio(occupiedSavedHours, delta("delegatedClaims")), sensitivity,
  };
}

/** One audited A-H panel, including inactive assignments. Pair within seed, not by completed task. */
export function adoptionEffort(rows) {
  if (!rows.length || !rows[0].labor) throw new Error("Missing adoption effort panel or labor diagnostics");
  const seeds = [...new Set(rows.map(r => r.seed))].sort((a, b) => a - b);
  const configs = Object.fromEntries(rows.map(r => [r.arm, r.requested]));
  validateDesign(configs);
  const inputs = new Map();
  for (const { seed, arm, requested, resolved, demand, inputs: scenario } of rows) {
    if (resolved.panel !== "matched" || resolved.arm !== arm || !same(requested, configs[arm]) ||
        !same(resolved, resolveTreatment(requested)) || seed !== scenario.seed || !same(demand, scenario.demand) ||
        inputs.has(seed) && !same(inputs.get(seed), scenario))
      throw new Error(`Unmatched adoption effort inputs: ${arm}/${seed}`);
    inputs.set(seed, scenario);
  }
  const activities = HUMAN_ACTIVITIES.filter(k => k !== "coordination" || k in rows[0].labor.humanCapacityHours.byActivity);
  const series = adoptionSeries(rows.map(r => laborRow(r, activities)), seeds);
  const metrics = Object.keys(series).filter(k => !activities.includes(k));
  return {
    seeds,
    arms: byKey(arms, arm => ({
      ...byKey(metrics, k => mean(series[k][arm])), byActivityHours: byKey(activities, k => mean(series[k][arm])),
      ...byKey(unknown.map(k => `${k}Hours`), () => null),
    })),
    contrasts: byKey(["B-A", "D-C", "F-E", "H-G"], key => contrast(series, key, activities)),
    profiles: structuredClone(profiles),
  };
}
