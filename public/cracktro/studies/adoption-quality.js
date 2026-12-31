import { group, ratio, sum } from "../../engine/modules/experiment-statistics.js";
import { HOUR } from "../../engine/modules/playbooks/calendar.js";
import { isPlayerObservableDefect } from "../../engine/modules/testing-model.js";

const severityCounts = defects => group(defects, d => d.severity, rows => rows.length);

// Escape is a merge event. Discovery alone does not remove a defect from risk.
function exposure(d, cutoff) {
  const end = d.status === "escaped" ? d.escapedAt : d.status === "fixed" ? d.fixedAt :
    d.status === "retired" ? d.retiredAt : cutoff;
  if (!Number.isFinite(d.introducedAt) || !Number.isFinite(end) || d.introducedAt < 0 ||
      end < d.introducedAt || end > cutoff) throw new Error("Invalid adoption defect exposure");
  return end - d.introducedAt;
}

export function adoptionQuality(world, values, service) {
  const { now, stats, testing, merges } = world.playbooks.save();
  const { introducedDefects, escapedDefects, cleanMerges, reviewInspectionHours } = values;
  const open = testing.defects.flatMap(([, defects]) => defects);
  const escaped = testing.resolvedDefects.filter(d => d.status === "escaped");
  const introduced = [...open, ...testing.resolvedDefects, ...testing.retiredDefects];
  if (introduced.length !== introducedDefects || escaped.length !== escapedDefects ||
      merges.length !== values.merges || cleanMerges + values.defectiveMerges !== values.merges)
    throw new Error("Incomplete adoption quality history");

  const { attempts } = service;
  const verdicts = attempts.filter(a => a.verdict != null);
  const inspectionSeconds = sum(attempts.map(a => a.inspectionSeconds));
  if (verdicts.length !== values.reviewEvents || inspectionSeconds / HOUR !== reviewInspectionHours ||
      verdicts.some(a => !Number.isSafeInteger(a.discoveries) || a.discoveries < 0))
    throw new Error("Unreconciled adoption inspection evidence");
  // Verdict findings include manual and exploratory first discoveries on the
  // same inspection, unlike the narrower firstDiscoverySource === "review".
  const inspectionDiscoveries = sum(verdicts.map(a => a.discoveries));
  const latentOpenDefects = open.filter(d => !isPlayerObservableDefect(d)).length;
  const hiddenEscapes = escaped.filter(d => !isPlayerObservableDefect(d)).length;
  const deliveredUnits = stats.issuesDelivered;
  return {
    values: {
      deliveredUnits,
      escapedDefectsPerAcceptedChange: ratio(escapedDefects, values.merges),
      escapedDefectsPerDeliveredUnit: ratio(escapedDefects, deliveredUnits),
      escapeProbability: ratio(escapedDefects, introducedDefects),
      cleanAcceptanceRate: ratio(cleanMerges, values.merges),
      inspectionDiscoveries, discoveriesPerInspectionHour: ratio(inspectionDiscoveries, reviewInspectionHours),
      partialInspectionHours: sum(attempts.filter(a => a.partial).map(a => a.inspectionSeconds)) / HOUR,
      latentOpenDefects, hiddenEscapes, outstandingLatentDefects: latentOpenDefects + hiddenEscapes,
      censoredDefects: open.length, defectHoursAtRisk: sum(introduced.map(d => exposure(d, now))) / HOUR,
      acceptedChangeObservationHours: sum(merges.map(m => now - m.time)) / HOUR,
    },
    latent: ["introducedDefects", "escapedDefects", "escapedSeverity", "cleanMerges", "defectiveMerges",
      "detectionFraction", "escapeFraction", "escapeProbability", "escapedDefectsPerAcceptedChange", "escapedDefectsPerDeliveredUnit",
      "cleanAcceptanceRate", "latentOpenDefects", "hiddenEscapes", "outstandingLatentDefects", "censoredDefects",
      "defectHoursAtRisk", "severityDistribution"],
    severityDistribution: {
      scale: "Testing defect severity, not the native escapedSeverity point total",
      introduced: severityCounts(introduced), escaped: severityCounts(escaped),
    },
    denominators: {
      acceptedChanges: values.merges, deliveredIssues: deliveredUnits, introducedDefects,
      activeInspectionHours: reviewInspectionHours,
    },
    censoring: {
      cutoffSeconds: now, openPulls: values.openPulls, pendingVerifications: values.pendingVerifications,
      openDefects: open.length, pendingInspections: attempts.filter(a => a.status === "right_censored").length,
      exposure: "Defects: introduction to escape, fix, retirement or cutoff. Accepted changes: merge to cutoff.",
      interpretation: "Open defects are right-censored for escape. Rates include only events through cutoff and all partial inspection time.",
    },
  };
}
