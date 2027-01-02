import { detectorAssessments } from "../../engine/modules/testing-provenance.js";
import { defectKey } from "../../engine/modules/defect-identity.js";

function generatedConfirmations(testing, accepted, distinctDetections, confirmations) {
  const counts = { independentDetections: 0, correlatedDetections: 0, unknownDetections: 0 };
  const records = [...testing.defects.flatMap(([, defects]) => defects), ...testing.resolvedDefects, ...testing.retiredDefects];
  let confirmed = 0;
  for (const defect of records) {
    const hits = detectorAssessments(defect).filter(row => accepted.has(row.assetId));
    if (hits.length) confirmed++;
    for (const { classification, sharedDimensions, unknownDimensions, assetId } of hits) {
      counts[`${classification}Detections`]++;
      confirmations?.push({ defect: defectKey(defect.identity), assetId, classification, sharedDimensions, unknownDimensions });
    }
  }
  if (confirmed !== distinctDetections) throw new Error("Incomplete generated detector provenance");
  return counts;
}

// Record at the pipeline and execution boundaries. A seeded AI suite is not a
// generated candidate, and a check may fail before its selected assets run.
export function prepareTesting(seed, scenario, { testingMode, horizonDays, structuralDetection = false }, demand = []) {
  const targeted = testingMode === "matched-regions";
  const mode = targeted ? "matched" : testingMode;
  const componentIds = targeted ? [...new Set(demand.flat().flatMap(task => task.slice(4)))] : undefined;
  if (!["natural", "scheduled", "failure", "change-targeted", "matched"].includes(mode) ||
      seed !== scenario.game.seed || !scenario.game.simulation.testing)
    throw new Error("Invalid adoption testing treatment");
  const accepted = new Map(), executed = new Set(), detecting = new Set();
  const opportunities = [], targets = [];
  const detectionTrace = structuralDetection ? [] : null;
  const confirmations = structuralDetection ? [] : null;
  const detectedDefects = new Set(), exclusiveFirst = new Set();
  const investment = { checks: 0, checkedChanges: 0, overlapExecutions: 0, usefulExecutions: 0 };
  const counts = {
    days: 0, actorDays: 0, triggers: 0, noParticipant: 0, failedChecks: 0,
    naturalAttempts: 0, policyAttempts: 0, executions: 0, blockedExecutions: 0,
    observations: 0, detections: 0, seededExecutions: 0, seededDetections: 0,
  };
  let policy;
  function attach(world) {
    policy = world.playbooks.observeTestingStudy({
      mode,
      ...(structuralDetection && { traceDetection: true }),
      ...(targeted && { componentIds }),
      day({ actors, trigger, participant }) {
        counts.days++;
        counts.actorDays += actors;
        if (trigger) counts.triggers++;
        if (trigger && !participant) counts.noParticipant++;
      },
      candidate({ source, id, candidateId, tick, assetId, componentIds, useful }) {
        opportunities.push(JSON.stringify([seed, id, candidateId, tick]));
        if (source === "natural") counts.naturalAttempts++;
        else counts.policyAttempts++;
        const target = { source, componentIds, assetId, useful };
        targets.push(target);
        if (assetId) accepted.set(assetId, target);
      },
      check({ failed, executed: ran, assets, evidence, firstCheck, regions, participant, checkId, revision, evaluations, cause, coverage }) {
        investment.checks++;
        if (firstCheck) {
          investment.checkedChanges++;
          if (mode === "change-targeted") {
            counts.triggers++;
            if (!participant) counts.noParticipant++;
          }
        }
        if (failed) counts.failedChecks++;
        const otherHits = new Set(evidence.filter(e => e.detected && !accepted.has(e.assetId)).map(e => e.defect));
        for (const asset of assets) {
          const target = accepted.get(asset);
          if (target && detectionTrace) {
            detectionTrace.push({ checkId, revision, assetId: asset, regions: [...regions], ran, cause, coverage: coverage.get(asset),
              evaluations: evaluations.filter(e => e.assetId === asset).map(({ assetId, ...e }) =>
                ({ ...e, otherHit: otherHits.has(e.defect) })) });
          }
          if (!target) {
            if (ran && asset.startsWith("suite:")) counts.seededExecutions++;
          } else if (ran) {
            executed.add(asset);
            counts.executions++;
            if (regions?.some(id => target.componentIds.includes(id))) {
              investment.overlapExecutions++;
              if (target.useful) investment.usefulExecutions++;
            }
          } else counts.blockedExecutions++;
        }
        for (const { assetId, detected, defect, known } of evidence) {
          if (accepted.has(assetId)) {
            counts.observations++;
            if (detected) {
              counts.detections++;
              detecting.add(assetId);
              detectedDefects.add(defect);
              if (!known && !otherHits.has(defect)) exclusiveFirst.add(defect);
            }
          } else if (detected && assetId.startsWith("suite:")) counts.seededDetections++;
        }
      },
    });
  }

  function observe(world) {
    const { testing, config } = world.playbooks.save();
    const { decisionCounts, decisionsLog, agenticLog, assets, ledger, stats } = testing;
    const decisions = decisionsLog.length;
    const recentFailureDecisions = decisionsLog.filter(d => d.checkFailed).length;
    const automation = decisionCounts["invest-in-automation"] ?? 0;
    const regression = decisionCounts["add-regression-protection"] ?? 0;
    const investments = automation + regression;
    const replaced = mode === "matched" ? investments : 0;
    const requests = investments - replaced + counts.triggers - counts.noParticipant;
    const eligible = policy.eligible ? requests : 0;
    const selected = policy.selected ? eligible : 0;
    const generated = opportunities.length;
    const rejected = stage => agenticLog.filter(c => c.rejectedStage === stage).length;
    const rejection = {
      rejectedBuild: rejected("builds"), rejectedReliability: rejected("runs-reliably"),
      rejectedProtection: rejected("adds-protection"), rejectedReview: rejected("review"),
    };
    const total = counts => Object.values(counts).reduce((a, b) => a + b, 0);
    if (counts.days !== horizonDays || decisions !== total(decisionCounts) || decisions > counts.actorDays ||
        generated !== selected || generated !== agenticLog.length || new Set(opportunities).size !== generated ||
        accepted.size + total(rejection) !== generated || [...detecting].some(id => !executed.has(id)))
      throw new Error("Unreconciled adoption testing funnel");
    return {
      mode: testingMode, ...(targeted && { componentIds }), opportunities,
      resolved: policy.resolved, firstAutomated: policy.firstAutomated,
      strategyEligible: policy.eligible, strategySelected: policy.selected,
      independentSpecifications: config.testing.agentIndependence.independentSpecifications,
      ...counts, decisions, excludedParticipation: counts.actorDays - decisions,
      recentFailureDecisions, otherDecisions: decisions - recentFailureDecisions - investments,
      automation, regression, investments, replaced, requests, unavailable: requests - eligible,
      eligible, suppressed: eligible - selected, selected, generated, ...rejection,
      sharedAssumptionErrors: agenticLog.filter(c => c.sharedAssumptionError).length,
      accepted: accepted.size, unexecuted: accepted.size - executed.size, executed: executed.size,
      ...(detectionTrace && { detectionTrace, confirmations }),
      detecting: detecting.size, withoutDetection: executed.size - detecting.size,
      ...(mode !== "matched" && policy.firstAutomated === "ai-generated" && { investment: {
        ...investment, targets, decisionCounts,
        distinctDetections: detectedDefects.size, exclusiveFirstDetections: exclusiveFirst.size,
        ...generatedConfirmations(testing, accepted, detectedDefects.size, confirmations),
        maintenanceHours: stats.maintenanceHours, maintenanceSpendUsd: ledger.categories.maintenance,
        maintenanceBacklogUsd: assets.reduce((n, a) => n + (a.status === "retired" ? 0 : a.maintenanceDebt), 0),
        candidateReviewHours: stats.automationHours, inferenceUsd: ledger.categories.inference,
      } }),
    };
  }
  return { attach, observe };
}
