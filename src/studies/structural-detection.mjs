import { isDeepStrictEqual as same } from "node:util";
import { resolveTreatment } from "../engine/adoption-treatment.js";
import { group, mean, ratio, sum } from "../engine/experiment-statistics.js";
import { pairedDifference } from "../engine/paired-difference.js";
import { createAgentTestingBom, createLatentDefect, createTestAsset, DEFECT_CATEGORIES,
  evaluateCheckExecution, recordTestingEvidence } from "../engine/testing-model.js";
import { detectorAssessments } from "../engine/testing-provenance.js";

const count = (rows, predicate) => rows.filter(predicate).length;
const byKey = (keys, read) => Object.fromEntries(keys.map(k => [k, read(k)]));
const classifications = ["independent", "correlated", "unknown"];
const overlap = (left, right) => left.some(id => right.includes(id));
const pair = ({ assetId, defect }) => JSON.stringify([assetId, defect]);

function stages(rows) {
  const triggered = count(rows, r => r.triggered);
  const observed = count(rows, r => r.observed);
  const recognized = count(rows, r => r.recognized);
  return { pairs: rows.length, triggered, observed, recognized,
    missedTrigger: rows.length - triggered, missedObservation: triggered - observed, missedRecognition: observed - recognized,
    triggerRate: ratio(triggered, rows.length), observeGivenTrigger: ratio(observed, triggered),
    recognizeGivenObservation: ratio(recognized, observed), detectionRate: ratio(recognized, rows.length),
    expectedTriggers: sum(rows.map(r => r.pTrigger)), expectedObservations: sum(rows.map(r => r.pObserved)),
    expectedDetections: sum(rows.map(r => r.pDetect)), blindSpots: count(rows, r => r.correlatedBlindSpot) };
}

// Repeated checks and different assets may reach different stages on one
// defect. Count the first gate that none passed, not the first check's result.
function firstLoss(identities, pairs, confirmations) {
  const evaluations = group(pairs, e => e.defect, rows => rows);
  const hits = group(confirmations, c => c.defect, rows => rows);
  const losses = { noEvaluation: 0, noAffectedComponent: 0, missedTrigger: 0, missedObservation: 0,
    missedRecognition: 0, correlated: 0, unknown: 0, mixedProvenance: 0, independent: 0 };
  for (const defect of identities) {
    const rows = evaluations[defect];
    if (!Object.hasOwn(evaluations, defect)) losses.noEvaluation++;
    else if (!rows.some(e => e.affected)) losses.noAffectedComponent++;
    else if (!rows.some(e => e.triggered)) losses.missedTrigger++;
    else if (!rows.some(e => e.observed)) losses.missedObservation++;
    else if (!rows.some(e => e.recognized)) losses.missedRecognition++;
    else {
      const sources = new Set(hits[defect].map(c => c.classification));
      if (sources.has("independent")) losses.independent++;
      else if (sources.size > 1) losses.mixedProvenance++;
      else if (sources.has("unknown")) losses.unknown++;
      else losses.correlated++;
    }
  }
  return losses;
}

function measure(row, independent) {
  const { arm, seed, resolved, effective, testingFunnel: f } = row;
  const m = f?.investment;
  if (resolved.arm !== arm || !same(resolved, resolveTreatment(row.requested)) ||
      !resolved.structuralDetection || resolved.testingMode !== "change-targeted" ||
      Boolean(resolved.independentSpecifications) !== independent || effective.independentSpecifications !== independent ||
      f?.independentSpecifications !== independent || f.mode !== resolved.testingMode ||
      !Array.isArray(f.detectionTrace) || !Array.isArray(f.confirmations) || !m)
    throw new Error(`Invalid detection treatment or missing trace: ${seed}/${arm}`);
  const assets = new Map(m.targets.filter(t => t.assetId).map(t => [t.assetId, t]));
  const identities = new Set(row.quality.lineage.defects.map(d => d.defectKey));
  if (identities.size !== row.quality.lineage.defects.length || identities.size !== row.values.introducedDefects ||
      [...identities].some(id => typeof id !== "string" || !id))
    throw new Error(`Incomplete detection lineage: ${seed}/${arm}`);
  const selected = new Set(), executed = new Set(), pairs = [], hits = new Set(), exclusive = new Set();
  let executions = 0, overlapping = 0, useful = 0, noLiveDefect = 0, noAffectedComponent = 0;
  for (const { assetId, checkId, ran, evaluations, regions, coverage } of f.detectionTrace) {
    const target = assets.get(assetId);
    const key = JSON.stringify([assetId, checkId]);
    if (!target || !checkId || selected.has(key) || typeof ran !== "boolean" || !ran && evaluations.length ||
        !Number.isSafeInteger(coverage?.testRevision) || coverage.testRevision < 1 ||
        typeof coverage.encodesIncorrectBehavior !== "boolean" ||
        ![coverage.codeCoverage, coverage.behavioralCoverage, coverage.oracleQuality]
          .every(p => Number.isFinite(p) && p >= 0 && p <= 1))
      throw new Error("Invalid or duplicate generated asset selection");
    selected.add(key);
    if (!ran) continue;
    executed.add(assetId);
    executions++;
    if (overlap(regions, target.componentIds)) {
      overlapping++;
      if (target.useful) useful++;
    }
    if (!evaluations.length) noLiveDefect++;
    else if (!evaluations.some(e => overlap(e.affectedComponents, target.componentIds))) noAffectedComponent++;
    const evaluated = new Set();
    for (const e of evaluations) {
      const affected = overlap(e.affectedComponents, target.componentIds);
      if (!identities.has(e.defect) || evaluated.has(e.defect) ||
          ![e.triggered, e.observed, e.recognized, e.known, e.otherHit].every(value => typeof value === "boolean") ||
          e.observed && !e.triggered || e.recognized && !e.observed || e.detected !== e.recognized ||
          ![e.pTrigger, e.pObserveGivenTrigger, e.pRecognizeGivenObserve].every(p => Number.isFinite(p) && p >= 0 && p <= 1) ||
          !affected && e.pTrigger !== 0 || e.pObserved !== e.pTrigger * e.pObserveGivenTrigger ||
          e.pDetect !== e.pObserved * e.pRecognizeGivenObserve || e.triggered && !e.pTrigger ||
          e.observed && !e.pObserved || e.detected && !e.pDetect)
        throw new Error("Invalid generated asset–defect evaluation");
      evaluated.add(e.defect);
      pairs.push({ ...e, affected, useful: target.useful, assetId, coverage });
      if (e.detected) {
        hits.add(pair({ assetId, defect: e.defect }));
        if (!e.known && !e.otherHit) exclusive.add(e.defect);
      }
    }
  }
  const positives = pairs.filter(e => e.detected);
  if (m.targets.length !== f.generated || assets.size !== f.accepted || executed.size !== f.executed ||
      selected.size !== f.executions + f.blockedExecutions || executions !== f.executions ||
      overlapping !== m.overlapExecutions || useful !== m.usefulExecutions ||
      count(pairs, e => e.observed) !== f.observations || positives.length !== f.detections ||
      new Set(positives.map(e => e.defect)).size !== m.distinctDetections || exclusive.size !== m.exclusiveFirstDetections ||
      f.confirmations.some(c => !hits.delete(pair(c)) ||
        c.classification !== (c.sharedDimensions.length ? "correlated" : c.unknownDimensions.length ? "unknown" : "independent")) ||
      hits.size || classifications.some(k => count(f.confirmations, c => c.classification === k) !== m[`${k}Detections`]))
    throw new Error(`Unreconciled generated detection trace: ${seed}/${arm}`);
  const totals = {
    ...byKey(["investments", "generated", "accepted", "executed", "blockedExecutions", "executions", "observations",
      "detections", "sharedAssumptionErrors", "seededExecutions", "seededDetections", "rejectedBuild",
      "rejectedReliability", "rejectedProtection", "rejectedReview"], k => f[k]),
    ...byKey(["overlapExecutions", "usefulExecutions", "distinctDetections", "exclusiveFirstDetections",
      "maintenanceHours", "maintenanceBacklogUsd", "candidateReviewHours", "inferenceUsd",
      ...classifications.map(k => `${k}Detections`)], k => m[k]),
    ...byKey(["introducedDefects", "cleanMerges", "escapedDefects", "censoredDefects", "netValueUsd"], k => row.values[k]),
    noLiveDefect, noAffectedComponent, executionsWithAffectedDefect: executions - noLiveDefect - noAffectedComponent,
    livePairs: pairs.length, affectedPairs: count(pairs, e => e.affected), priorDiscoveries: count(pairs, e => e.known),
    affectedUniqueDefects: new Set(pairs.filter(e => e.affected).map(e => e.defect)).size,
    distinctDetectorDefectPairs: f.confirmations.length,
  };
  return { arm, seed, totals, pairs, confirmations: f.confirmations, executions: f.detectionTrace.filter(d => d.ran),
    firstLoss: firstLoss(identities, pairs, f.confirmations) };
}

function summarize(cells) {
  const pairs = cells.flatMap(cell => cell.pairs);
  const confirmations = cells.flatMap(cell => cell.confirmations);
  const dimensions = key => group(confirmations.flatMap(c => c[key]), d => d, rows => rows.length);
  const affected = pairs.filter(e => e.affected);
  const executions = cells.flatMap(c => c.executions);
  const coverage = byKey(["all", "flaggedIncorrect", "notFlagged"], name => {
    const match = d => name === "all" || d.coverage.encodesIncorrectBehavior === (name === "flaggedIncorrect");
    const runs = executions.filter(match);
    return { executions: runs.length, ...byKey(["codeCoverage", "behavioralCoverage", "oracleQuality"],
      k => mean(runs.map(r => r.coverage[k]))), affected: stages(affected.filter(match)) };
  });
  const aggregate = key => byKey(Object.keys(cells[0][key]), k => sum(cells.map(c => c[key][k])));
  return { cells: cells.length, totals: aggregate("totals"), firstLoss: aggregate("firstLoss"), coverage,
    affected: stages(affected), useful: stages(affected.filter(e => e.useful)),
    previouslyUnknown: stages(affected.filter(e => !e.known)),
    byAuthor: group(affected, e => e.agentAuthored ? "agent" : "human", stages),
    byCategory: group(affected, e => e.category, stages),
    sharedDimensions: dimensions("sharedDimensions"), missingDimensions: dimensions("unknownDimensions") };
}

// Use the same check, evidence and provenance paths as CI. Sources differ only
// in the specified controls; the asset and fault draw addresses stay fixed.
function probe({ independentSpecifications = false, separate = false, offTarget = false, oracleQuality = 0.95,
  codeCoverage = 1, behavioralCoverage = 1, observability = 1, clean = false, sources = {},
  encodesIncorrectBehavior = false, brokenAssertion = 0 }) {
  const rows = [], confirmations = [];
  let failedChecks = 0, nonDefectFailures = 0;
  const bom = id => createAgentTestingBom(id, { actorId: id, organizationId: id, sharedContextGroupId: id, library: id });
  const asset = createTestAsset({ id: "generated", strategy: "ai-generated", agentBom: { ...bom(separate ? "beta" : "alpha"), ...sources },
    componentIds: [offTarget ? "other" : "api"], oracleQuality, codeCoverage, behavioralCoverage,
    relevance: 1, flakiness: 0, encodesIncorrectBehavior, brokenAssertion });
  for (const category of DEFECT_CATEGORIES) for (let seed = 1; seed <= 32; seed++) {
    const defect = createLatentDefect({ id: `fault:${category}`, category, seed, affectedComponents: ["api"],
      authorBom: bom("alpha"), discoverability: { reproducibility: 1, observability, triggerComplexity: 0 } });
    const { observable, latent } = evaluateCheckExecution({ seed, assets: [asset], defects: clean ? [] : [defect],
      traceDetection: true, infrastructureFailureRate: 0, timeoutPressure: 0, environmentFidelity: 1,
      requirementsQuality: 1, independence: { independentSpecifications } });
    if (observable.conclusion === "failure") {
      failedChecks++;
      if (!latent.detectedDefects.length) nonDefectFailures++;
    }
    rows.push(...latent.evaluations);
    for (const event of latent.evidence) recordTestingEvidence(defect, { ...event, checkId: "probe",
      observedAt: 1, confirmedAt: event.detected ? 1 : null });
    confirmations.push(...detectorAssessments(defect));
  }
  return { checks: DEFECT_CATEGORIES.length * 32, failedChecks, nonDefectFailures, ...stages(rows),
    confirmations: byKey(classifications, k => count(confirmations, c => c.classification === k)) };
}

export function detection({ targeted, independent }) {
  const order = rows => rows.toSorted((a, b) => a.seed - b.seed || a.arm.localeCompare(b.arm));
  const baseline = order(targeted), treatment = order(independent);
  const seeds = [...new Set(baseline.map(r => r.seed))], arms = [...new Set(baseline.map(r => r.arm))];
  if (!baseline.length || baseline.length !== seeds.length * arms.length || baseline.length !== treatment.length ||
      new Set(baseline.map(r => `${r.seed}:${r.arm}`)).size !== baseline.length)
    throw new Error("Incomplete detection panel");
  for (const [i, reference] of baseline.entries()) {
    const variant = treatment[i];
    if (reference.seed !== variant.seed || !same(reference.inputs, variant.inputs) ||
        !same(reference.population, variant.population) ||
        !same({ ...reference.resolved, independentSpecifications: true }, variant.resolved))
      throw new Error("Unmatched detection policy comparison");
  }
  const describe = cells => ({ ...summarize(cells), bySeed: group(cells, c => c.seed, summarize) });
  const left = treatment.map(row => measure(row, true)), right = baseline.map(row => measure(row, false));
  const contrast = byKey(["accepted", "usefulExecutions", "affectedPairs", "detections", "exclusiveFirstDetections",
    "independentDetections", "cleanMerges", "escapedDefects", "censoredDefects", "netValueUsd"], key => {
    const series = cells => seeds.map(seed => mean(cells.filter(c => c.seed === seed).map(c => c.totals[key])));
    const { nPairs, delta, ci95 } = pairedDifference(series(left), series(right), 0, `structural-detection:${key}`);
    return { nPairs, delta, ci95 };
  });
  return { seeds, arms, targeted: describe(right), independent: describe(left), contrast,
    probes: { shared: probe({}), independentSpecifications: probe({ independentSpecifications: true }),
      differentSpecification: probe({ sources: { instructions: "spec-beta" } }),
      differentModel: probe({ sources: { family: "family-beta", version: "model-beta@1" } }),
      differentOracle: probe({ sources: { rubric: "assertions-beta" } }),
      executionOnly: probe({ behavioralCoverage: 0 }),
      behavioralOnly: probe({ codeCoverage: 0 }), zeroCoverage: probe({ codeCoverage: 0, behavioralCoverage: 0 }),
      separateSources: probe({ separate: true }),
      separateExecutionOnly: probe({ separate: true, behavioralCoverage: 0 }),
      sharedOracleOnly: probe({ separate: true, sources: { rubric: "assertions-alpha" } }),
      missingOracle: probe({ separate: true, sources: { rubric: null } }),
      incorrectOracle: probe({ separate: true, encodesIncorrectBehavior: true }),
      offTarget: probe({ offTarget: true }), zeroOracle: probe({ oracleQuality: 0 }),
      lowObservability: probe({ observability: 0 }), clean: probe({ clean: true }),
      brokenAssertion: probe({ clean: true, brokenAssertion: 1 }) } };
}
