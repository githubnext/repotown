import assert from "node:assert/strict";
import test from "node:test";
import { adoptionQuality } from "../public/cracktro/studies/adoption-quality.js";

function observe({ open = [], settled = [], retired = [], merges = [], issuesDelivered = 0, attempts = [], values = {} }) {
  const state = {
    now: 10 * 3600, stats: { issuesDelivered }, merges,
    testing: { defects: [["pull", open]], resolvedDefects: settled, retiredDefects: retired },
  };
  return adoptionQuality({ playbooks: { save: () => state } }, {
    merges: 0, cleanMerges: 0, defectiveMerges: 0, introducedDefects: 0, escapedDefects: 0,
    reviewInspectionHours: 0, reviewEvents: 0, openPulls: 0, pendingVerifications: 0, ...values,
  }, { attempts });
}

test("adoption quality separates delivered issues, accepted PRs, defect exposure and inspection effort", () => {
  const result = observe({
    merges: [{ time: 6 * 3600 }, { time: 8 * 3600 }], issuesDelivered: 1,
    open: [
      { status: "suspected", introducedAt: 8 * 3600, severity: .45 },
      { status: "confirmed", introducedAt: 9 * 3600, severity: .8 },
    ],
    settled: [
      { status: "fixed", introducedAt: 0, fixedAt: 3600, severity: .45 },
      { status: "escaped", introducedAt: 3600, escapedAt: 6 * 3600, severity: .8, escapedObserved: false },
      { status: "escaped", introducedAt: 0, confirmedAt: 3600, escapedAt: 6 * 3600, severity: .8, escapedObserved: true },
    ],
    retired: [{ status: "retired", introducedAt: 0, retiredAt: 3 * 3600, severity: .45 }],
    attempts: [
      { verdict: "changes", discoveries: 1, confirmations: 2, inspectionSeconds: 3600 },
      { status: "right_censored", verdict: null, partial: true, inspectionSeconds: 1800 },
    ],
    values: { merges: 2, cleanMerges: 1, defectiveMerges: 1, introducedDefects: 6, escapedDefects: 2,
      reviewInspectionHours: 1.5, reviewEvents: 1, reviewDiscoveries: 0, firstDiscoveries: 3 },
  });
  const v = result.values;
  assert.equal(v.escapedDefectsPerAcceptedChange, 1);
  assert.equal(v.escapedDefectsPerDeliveredUnit, 2);
  assert.equal(v.escapeProbability, 2 / 6);
  assert.equal(v.cleanAcceptanceRate, .5);
  assert.equal(v.discoveriesPerInspectionHour, 1 / 1.5);
  assert.equal(v.partialInspectionHours, .5);
  assert.equal(v.defectHoursAtRisk, 2 + 1 + 1 + 5 + 6 + 3);
  assert.equal(v.acceptedChangeObservationHours, 6);
  assert.equal(v.censoredDefects, 2);
  assert.equal(v.outstandingLatentDefects, 2);
  assert.equal(v.hiddenEscapes, 1);
  assert.equal(result.censoring.pendingInspections, 1);
  assert.deepEqual(result.severityDistribution.introduced, { "0.45": 3, "0.8": 3 });
  assert.deepEqual(result.severityDistribution.escaped, { "0.8": 2 });
  assert.ok(result.latent.includes("escapeProbability"));
  assert.ok(Object.values(v).every(Number.isFinite));
});

test("empty denominators are missing; truncated histories cannot masquerade as zero exposure", () => {
  const { values } = observe({});
  for (const key of ["escapedDefectsPerAcceptedChange", "escapedDefectsPerDeliveredUnit", "escapeProbability",
    "cleanAcceptanceRate", "discoveriesPerInspectionHour"]) assert.equal(values[key], null);
  assert.equal(values.defectHoursAtRisk, 0);
  assert.throws(() => observe({ values: { introducedDefects: 1 } }), /Incomplete adoption quality/);
  assert.throws(() => observe({ values: { reviewInspectionHours: 1 } }), /Unreconciled adoption inspection/);
  assert.throws(() => observe({ values: { introducedDefects: 1 },
    settled: [{ status: "fixed", introducedAt: 3600, fixedAt: 3599 }] }), /Invalid adoption defect exposure/);
});
