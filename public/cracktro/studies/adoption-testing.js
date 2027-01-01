// Record at the pipeline and execution boundaries. A seeded AI suite is not a
// generated candidate, and a check may fail before its selected assets run.
export function prepareTesting(seed, scenario, { testingMode, horizonDays }, demand = []) {
  const targeted = testingMode === "matched-regions";
  const mode = targeted ? "matched" : testingMode;
  const componentIds = targeted ? [...new Set(demand.flat().flatMap(task => task.slice(4)))] : undefined;
  if (!["natural", "scheduled", "failure", "matched"].includes(mode) ||
      seed !== scenario.game.seed || !scenario.game.simulation.testing)
    throw new Error("Invalid adoption testing treatment");
  const accepted = new Set(), executed = new Set(), detecting = new Set();
  const opportunities = [];
  const counts = {
    days: 0, actorDays: 0, triggers: 0, noParticipant: 0, failedChecks: 0,
    naturalAttempts: 0, policyAttempts: 0, executions: 0, blockedExecutions: 0,
    observations: 0, detections: 0, seededExecutions: 0, seededDetections: 0,
  };
  let policy;
  function attach(world) {
    policy = world.playbooks.observeTestingStudy({
      mode,
      ...(targeted && { componentIds }),
      day({ actors, trigger, participant }) {
        counts.days++;
        counts.actorDays += actors;
        if (trigger) counts.triggers++;
        if (trigger && !participant) counts.noParticipant++;
      },
      candidate({ source, id, candidateId, tick, assetId }) {
        opportunities.push(JSON.stringify([seed, id, candidateId, tick]));
        if (source === "natural") counts.naturalAttempts++;
        else counts.policyAttempts++;
        if (assetId) accepted.add(assetId);
      },
      check({ failed, executed: ran, assets, evidence }) {
        if (failed) counts.failedChecks++;
        for (const asset of assets) {
          if (!accepted.has(asset)) {
            if (ran && asset.startsWith("suite:")) counts.seededExecutions++;
          } else if (ran) {
            executed.add(asset);
            counts.executions++;
          } else counts.blockedExecutions++;
        }
        for (const { assetId, detected } of evidence) {
          if (accepted.has(assetId)) {
            counts.observations++;
            if (detected) {
              counts.detections++;
              detecting.add(assetId);
            }
          } else if (detected && assetId.startsWith("suite:")) counts.seededDetections++;
        }
      },
    });
  }

  function observe(world) {
    const { testing: { decisionCounts, decisionsLog, agenticLog }, config } = world.playbooks.save();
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
      detecting: detecting.size, withoutDetection: executed.size - detecting.size,
    };
  }
  return { attach, observe };
}
