import { isDeepStrictEqual as same } from "node:util";
import historical from "../../spec/empirical/fixtures/agent-adoption-qualification-v1.json" with { type: "json" };
import design from "../../spec/empirical/fixtures/agent-adoption-morris-screen-v1.json" with { type: "json" };
import { adoptionSeries } from "../engine/adoption-factorial.js";
import { interventionExposure, missingMorrisExposure, qualifyExposure } from "../engine/adoption-exposure.js";
import { mean, sum, group } from "../engine/experiment-statistics.js";
import { pairedDifference } from "../engine/paired-difference.js";
import { validationStudyError } from "./definitions.mjs";
import { recordedStudyFingerprints, sha256Hex } from "./provenance.mjs";
import { productionMetrics } from "./adoption-production.mjs";
import { queueMetrics } from "./adoption-queues.mjs";
import { screenAdoptionPanels } from "./adoption-sensitivity.mjs";
import { transferStudy } from "./adoption-transfer.mjs";

const { replication: { seeds, arms }, response: { outcomes } } = design;
const contrasts = ["balanced", "B-A", "F-E", "(F-E)-(B-A)", "C-A", "D-B", "(D-C)-(B-A)"];
const byKey = (keys, read) => Object.fromEntries(keys.map(k => [k, read(k)]));
const requireEvidence = (ok, reason) => {
  if (!ok) throw validationStudyError(`Adoption mechanisms: ${reason}`);
};
const completeMean = values => values.every(Number.isFinite) ? mean(values) : null;
const cell = row => `${row.arm}:${row.seed}`;

export function auditRun({ manifest: m, state, trials, checkpoints, results, onDiskResults }, spec) {
  const { definitionSha256, seedManifestSha256 } = recordedStudyFingerprints(m);
  const total = Object.keys(spec.arms).length * spec.seeds.length;
  requireEvidence(state.status === "completed" && state.runId === m.runId && m.templateId === spec.template &&
    state.definitionSha256 === definitionSha256 && m.fingerprints.definitionSha256 === definitionSha256 &&
    seedManifestSha256 === m.fingerprints.seedManifestSha256 && m.protocol.measurementVersion === 1 &&
    same(m.design.arms, spec.arms) && same(m.design.seeds, spec.seeds) && m.design.steps === 1 &&
    m.trialsPlan.length === total && checkpoints.size === total && trials.length === total && same(results, onDiskResults) &&
    (spec.template === "cross-model-convergence" || Array.isArray(results.adoption?.inactive)),
  `incomplete or incompatible run ${m.runId}`);
  const hashes = trials.map((t, i) => {
    const p = m.trialsPlan[i], cp = checkpoints.get(i);
    requireEvidence(p.trialIndex === i && p.arm === Object.keys(spec.arms)[Math.floor(i / spec.seeds.length)] &&
      p.seed === spec.seeds[i % spec.seeds.length] && same(p.config, spec.arms[p.arm]) && p.steps === 1 &&
      cp.trialId === p.trialId && t.arm === p.arm && t.seed === p.seed && t.position.step === p.steps &&
      same(t.config, p.config) && cp.sha256 === sha256Hex(t), `mismatched cell ${m.runId}/${i}`);
    return cp.sha256;
  });
  return { runId: m.runId, revision: m.fingerprints.gitCommit, implementation: m.fingerprints.implementationDigest,
    node: m.environment.nodeVersion, definitionSha256, seedManifestSha256, trialDigest: sha256Hex(hashes),
    cells: total, elapsedMs: state.elapsedMs,
    ...(results.adoption && { historicalGateInactive: results.adoption.inactive }) };
}

export function testingSummary(rows) {
  if (!rows.length) return { cells: 0, firstAutomated: {}, exits: {}, totals: {}, realized: null };
  const counts = rows.map(r => r.testingFunnel);
  const keys = Object.keys(counts[0]).filter(k => typeof counts[0][k] === "number");
  const exclusion = f => f.generated ? "generated" : !f.requests ? "noRequest" :
    !f.eligible ? "unavailable" : "suppressed";
  for (const f of counts) {
    requireEvidence(Object.keys(f).filter(k => typeof f[k] === "number").length === keys.length &&
      keys.every(k => Number.isSafeInteger(f[k]) && f[k] >= 0) &&
      f.decisions + f.excludedParticipation === f.actorDays && f.investments === f.automation + f.regression &&
      f.requests === f.unavailable + f.eligible &&
      f.investments + f.otherDecisions + f.recentFailureDecisions === f.decisions &&
      f.requests === f.investments - f.replaced + f.triggers - f.noParticipant &&
      f.requests === f.unavailable + f.suppressed + f.generated &&
      f.eligible === f.selected + f.suppressed && f.generated === f.selected &&
      f.generated === f.naturalAttempts + f.policyAttempts && f.opportunities.length === f.generated &&
      f.generated === f.accepted + f.rejectedBuild + f.rejectedReliability + f.rejectedProtection + f.rejectedReview &&
      f.accepted === f.unexecuted + f.executed && f.executed === f.detecting + f.withoutDetection &&
      f.detecting <= f.detections && f.detections <= f.observations, "invalid testing funnel");
  }
  const totals = byKey(keys, k => sum(counts.map(f => f[k])));
  const qualifications = rows.map(r => qualifyExposure(interventionExposure(r).strategy, "realized"));
  return { cells: rows.length, firstAutomated: group(counts, f => f.firstAutomated, xs => xs.length),
    exits: group(counts, exclusion, xs => xs.length), totals,
    realized: { qualification: qualifications.find(q => q.status === "unsupported") ?? qualifications[0],
      groups: group(rows, r => r.testingFunnel.generated ? "generation" : "noGeneration", xs => xs.length) } };
}

export function exposureDiagnosis(trials) {
  const rows = trials.map(t => JSON.parse(t.state.evidence));
  if (!rows.length || rows.some(r => !r.resolved.testingMode)) return null;
  const stages = rows.map(interventionExposure);
  const interventions = byKey(Object.keys(stages[0]), key => {
    const samples = stages.map(row => row[key]);
    return {
      assignments: group(samples, s => s.assignment, xs => xs.length),
      available: samples.filter(s => s.availability).length,
      ...byKey(["eligibility", "selection", "execution", "deliveredEffect"], stage => ({
        positive: samples.filter(s => s[stage] > 0).length,
        zero: samples.filter(s => s[stage] === 0).length,
        unknown: samples.filter(s => s[stage] === null).length,
      })),
    };
  });
  return { cells: rows.length, interventions, testing: testingSummary(rows),
    estimands: {
      availability: "All assigned cells, including zero use. Check outcome support separately.",
      realized: "Descriptive only: opportunity, selection and execution are post-treatment.",
      controlled: "Requires matched opportunity IDs in a separate comparison, not identified by one run.",
    } };
}

function point(rows) {
  const series = adoptionSeries(rows, seeds);
  for (const levels of Object.values(series)) {
    levels.balanced = seeds.map((_, i) => completeMean(arms.map(arm => levels[arm][i])));
  }
  return series;
}

function summarize(series) {
  return byKey(Object.keys(series), metric => {
    const x = series[metric];
    const estimate = byKey([...arms, ...contrasts], k => completeMean(x[k]));
    const missing = Object.keys(estimate).filter(k => estimate[k] === null);
    return { ...estimate, ...(missing.length && { observed: byKey(missing, k => x[k].filter(Number.isFinite).length) }) };
  });
}

// Keep the declared policy ranking separate from the post-hoc exposure audit.
// Counts describe opportunities on the affected arms, never a subset of outcome pairs.
function switchSupport([factor, from, to], points, contrast) {
  const block = contrast === "balanced" ? arms : arms.filter(a => contrast.includes(a));
  const probe = {
    implementation: "matchedImplementationClaims", defects: "matchedDefectExposures",
    specifications: "executed", regions: "executed", preparation: "preparationBypasses",
    interruption: "interruptionBypasses", staffing: "extraPeerInspectionHours",
    minutes: "quotationOrDelegation", testing: "generated", schedule: "policyAttempts", failure: "policyAttempts",
    arrivals: "arrivals", horizon: "arrivals",
  }[factor];
  const rows = block.filter(a => factor === "staffing" ? "EFGH".includes(a) :
    factor !== "minutes" || "BCDFGH".includes(a));
  const values = rows.flatMap(a => points[to][probe][a]);
  const exposed = values.filter(v => v > 0).length;
  const noOverlap = factor === "specifications" && rows.every(a =>
    points[from].targetedRegions[a].every(count => count === 0) && points[to].targetedRegions[a].every(count => count === 0));
  const status = factor === "horizon" ? "different-window" : !rows.length ? "inapplicable" :
    values.some(v => !Number.isFinite(v)) ? "unknown" : !exposed || noOverlap ? "dormant" : "measured";
  return { status, probe, cells: values.length, exposed, ...(noOverlap && { reason: "no-component-overlap" }) };
}

export function rankSwitches(edges, points, metric, contrast, support = null) {
  const transitions = edges.map(([factor, from, to], i) => {
    const a = points[from][metric][contrast], b = points[to][metric][contrast];
    const pairs = b.map((v, i) => v === null || a[i] === null ? null : v - a[i]);
    return { factor, from, to, pairs, change: completeMean(pairs), status: support?.[i].status ?? "measured" };
  });
  function ranks(omit, all) {
    const scores = group(transitions, t => t.factor, rows => mean(rows.filter(t => t.change !== null && (all || t.status === "measured"))
      .map(t => Math.abs(mean(t.pairs.filter((_, i) => i !== omit))))));
    return byKey(Object.keys(scores), k => ({ magnitude: scores[k], rank: scores[k] === null ? null :
      1 + Object.values(scores).filter(x => x !== null && x > scores[k]).length }));
  }
  function statistics(all) {
    const full = ranks(-1, all);
    const omitted = seeds.map((_, i) => ranks(i, all));
    return byKey(Object.keys(full), k => ({ ...full[k], leaveOneOutRanks: omitted.map(r => r[k].rank) }));
  }
  return {
    supported: transitions.filter(t => t.change !== null).length,
    measured: transitions.filter(t => t.change !== null && t.status === "measured").length,
    transitions: transitions.map(({ factor, from, to, pairs, change, status }) =>
      ({ factor, from, to, change, status, missingSeeds: seeds.filter((_, i) => pairs[i] === null) })),
    statistics: statistics(false), ...(support?.some(s => s.status !== "measured") && { allAssigned: statistics(true) }),
  };
}

function availability(policy) {
  const panels = design.points.map(p => policy[p.index]);
  // Descending steps can produce -0. Compare at the published JSON boundary,
  // without letting non-finite measurements masquerade as missing values.
  const original = JSON.parse(JSON.stringify(screenAdoptionPanels(panels), (_, value) => {
    requireEvidence(typeof value !== "number" || Number.isFinite(value), "non-finite historical estimate");
    return value;
  }));
  const observed = screenAdoptionPanels(panels, { estimand: "policy-availability" });
  const ai = panels.filter(p => p.point.strategy === "ai-generated");
  const aiRows = ai.flatMap(p => p.rows);
  const mismatches = ai.flatMap(p => {
    const missing = p.rows.filter(r => !r.testingFunnel.generated).map(cell);
    const expected = historical.morris.points[p.index].noGeneratedCandidate;
    return same(missing.sort(), [...expected].sort()) ? [] : [p.index];
  });
  return {
    matchingHistoricalScreen: same(original.balanced, historical.morris.balanced) &&
      same(original.supplemental, historical.morris.supplemental),
    nonGenerationMismatchPoints: mismatches,
    testing: testingSummary(aiRows), zeroGeneration: testingSummary(aiRows.filter(r => !r.testingFunnel.generated)),
    points: panels.map(p => ({ index: p.index, inactive: p.inactive.length,
      ...(p.point.strategy === "ai-generated" && { testing: testingSummary(p.rows) }) })),
    ...observed,
  };
}

function diagnosticRows(rows) {
  return rows.map(r => {
    const inspectedOverrides = interventionExposure(r).verificationMinutes.execution;
    return { arm: r.arm, seed: r.seed, values: {
      ...byKey(outcomes, k => r.values[k]), ...productionMetrics(r), ...queueMetrics(r),
      extraPeerInspectionHours: r.values.extraPeerInspectionHours,
      inspectedOverrides, delegations: r.values.delegations,
      quotationOrDelegation: Number(inspectedOverrides > 0 || r.values.delegations > 0),
      preparationBypasses: r.resolved.noPreparation ? r.reviewBypasses.noPreparation ?? 0 : null,
      interruptionBypasses: r.resolved.noInterruption ? r.reviewBypasses.noInterruption ?? 0 : null,
      // The v1 organizational pipeline defaults to core-1. This is potential
      // overlap with intake, not a count of live defect/asset encounters.
      targetedRegions: r.demand.flat().filter(task =>
        task.slice(4).some(id => (r.testingFunnel.componentIds ?? ["core-1"]).includes(id))).length,
      ...byKey(["generated", "accepted", "executed", "detections", "policyAttempts"], k => r.testingFunnel[k]),
    } };
  });
}

// Restrict controlled first-generation comparisons to common task identities.
// They are post-treatment survivors; the all-intake switch remains separate.
function commonOpportunities(tasks, from, to, key) {
  const pairs = tasks[from].map((left, i) => {
    const right = tasks[to][i];
    const field = key === "defects" ? "assessments" : "claims";
    const read = key === "defects" ? row => row.defects.length : row => row.base / 3600;
    const a = left[field], b = right[field];
    const index = rows => group(rows, r => r.target, items => items.length === 1 ? read(items[0]) : null);
    const before = index(a), after = index(b);
    const common = Object.keys(before).filter(id => Number.isFinite(before[id]) && Number.isFinite(after[id]));
    return { from: a.length, to: b.length, common: common.length,
      before: mean(common.map(id => before[id])), after: mean(common.map(id => after[id])) };
  });
  return { from, to, key, unit: key === "defects" ? "initial defects per task" : "nominal hours per task",
    status: "descriptive-post-treatment", arms: byKey(arms, (arm) => {
      const start = arms.indexOf(arm) * seeds.length;
      const block = pairs.slice(start, start + seeds.length);
      return { ...byKey(["from", "to", "common"], k => sum(block.map(r => r[k]))),
        ...byKey(["before", "after"], k => completeMean(block.map(r => r[k]))) };
    }) };
}

function anchor(rows) {
  const samples = ["A", "B"].map(arm => rows.filter(r => r.arm === arm).sort((a, b) => a.seed - b.seed));
  requireEvidence(samples.every(xs => xs.length === 80 && xs.every((r, i) => r.seed === 810001 + i)),
    "incomplete historical anchor");
  const result = byKey(Object.keys(samples[0][0].values), key => {
    const [a, b] = samples.map(xs => xs.map(r => r.values[key]));
    const { nPairs, missing, delta, ci95 } = pairedDifference(b, a, 0, `anchor:${key}`);
    return { A: completeMean(a), B: completeMean(b), nPairs, missing, delta: missing ? null : delta, ci95 };
  });
  // Residual means are published in the v1 ODD, not the family receipt.
  requireEvidence(result.cleanMerges.delta === historical.cohort.phase2g.family["B-A"].delta &&
    result.unfinishedDemand.A === 10.1 && result.unfinishedDemand.B === 9.625 &&
    result.censoredDefects.A === 2.65 && result.censoredDefects.B === 6.625, "historical anchor drift");
  return result;
}

export function mechanismScorecard(report) {
  const { availability: a, anchor, intervals, transfer, levels, sensitivity, runs, testing } = report;
  const counts = screen => byKey(Object.keys(screen.balanced), k =>
    sum(Object.values(screen.balanced[k].statistics).map(stat => stat.n)));
  const staffing = "(F-E)-(B-A)";
  const pilot = ["native", "implementation", "defects", "both"];
  return {
    source: "published Phase 2G.2 synthetic panels, not this run",
    status: report.status, cells: sum(Object.values(runs).map(r => r.cells)),
    historicalAgreement: a.matchingHistoricalScreen, mismatchedPoints: a.nonGenerationMismatchPoints,
    aiTesting: { cells: a.testing.cells, exits: a.testing.exits, totals: a.testing.totals,
      panels: byKey(["natural", "scheduled", "failure", "matched", "independent", "regions", "regions-independent"],
        name => byKey(["generated", "accepted", "executed", "detections"], k => testing[name].totals[k])) },
    historicalSteps: counts(historical.morris), policySteps: counts(a), policyRanks: a.balanced.cleanMerges.statistics,
    switches: byKey(["controlled", "organization"], key => sensitivity[key].balanced.cleanMerges.statistics),
    D1: byKey(["implementationHours", "occupiedHours", "supervisionHours", "repairHours", "unfinishedDemand"], k => anchor[k]),
    D2: { anchor: byKey(["submissions", "introducedDefects", "repairDefects", "introducedDefectsPer100ChangedLines"], k => anchor[k]),
      pairedPilot: byKey(pilot, k => levels[k].introducedDefects["B-A"]) },
    D3: byKey(["offeredSeats", "requestedInspectionHours", "unassignedSeats", "reviewerSaturation", "reviewWaitingHours"], k => anchor[k]),
    D4: byKey([...pilot, "reallocated", "sustained", "drain"], k => intervals[k][staffing]),
    cleanMergePilot: byKey(pilot, k => intervals[k]["B-A"]),
    D5: byKey(["admissions", "size"], k => transfer[k].endpoints.completed.transfer),
    limits: "Assignment includes non-use. Realized exposure is post-treatment. Four-seed ablations are exploratory. " +
      "Unassigned effort, integration and full rework remain unknown. Only review service transfers; workplace effects are unidentified.",
  };
}

export function analyzeMechanisms({ specs, protocols, edges }, runIds, loadRun) {
  const names = Object.keys(specs);
  requireEvidence(runIds.length === names.length && new Set(runIds).size === names.length,
    `expected ${names.length} distinct completed runs`);
  const runs = {}, policy = [], points = {}, testing = {}, matched = {};
  const intake = new Map(), anchors = [], tasks = {};
  let transfer;
  for (const id of runIds) {
    const record = loadRun(id);
    const name = names.find(key => specs[key].id === record.manifest.studyId);
    requireEvidence(name && !runs[name] && record.manifest.runId === id, `unexpected or duplicate point ${id}`);
    runs[name] = auditRun(record, specs[name]);
    if (name === "transfer") {
      transfer = transferStudy(seeds, record.trials);
      continue;
    }
    const rows = record.trials.map(t => JSON.parse(t.state.evidence));
    for (const r of rows) {
      const { verificationMinutes, demand, ...inputs } = r.inputs;
      const baseline = { ...inputs, demand: demand.slice(0, 4) };
      if (!intake.has(r.seed)) intake.set(r.seed, baseline);
      requireEvidence(verificationMinutes === r.resolved.minutes && same(intake.get(r.seed), baseline) &&
        Object.values(interventionExposure(r)).every(stage =>
        qualifyExposure(stage, "policy-availability").status === "eligible"), `unmatched inputs or assignment: ${id}`);
    }
    if (name.startsWith("anchor-")) {
      anchors.push(...diagnosticRows(rows));
    } else if (name.startsWith("policy-")) {
      const index = Number(name.slice(7));
      const compact = rows.map(({ arm, seed, testingFunnel, resolved, values }) =>
        ({ arm, seed, testingFunnel, resolved, values: byKey([...outcomes, "generatedCandidates"], k => values[k]) }));
      const unexposed = rows.filter(r => missingMorrisExposure(interventionExposure(r)).length).map(cell);
      policy[index] = { ...design.points[index], rows: compact, inactive: record.results.adoption.inactive, unexposed };
    } else {
      points[name] = point(diagnosticRows(rows));
      testing[name] = testingSummary(rows);
      if (["native", "implementation", "defects", "both"].includes(name)) tasks[name] = rows.map(r => r.tasks);
      if (["matched", "independent", "regions", "regions-independent"].includes(name)) {
        matched[name] = rows.map(r => interventionExposure(r).strategy);
      }
    }
  }
  const native = names.filter(k => k !== "transfer");
  requireEvidence(native.every(k => runs[k].implementation === runs.native.implementation &&
    runs[k].node === runs.native.node), "inconsistent adoption worker or Node version");
  for (const name of ["independent", "regions", "regions-independent"]) {
    requireEvidence(matched.matched.every((r, i) =>
      qualifyExposure(r, "controlled", matched[name][i]).status === "eligible"), "unmatched testing attempts");
  }
  const intervals = byKey(Object.keys(points), key => byKey(contrasts.slice(1), contrast => {
    const x = points[key].cleanMerges[contrast];
    const { nPairs, ci95, delta } = pairedDifference(x, seeds.map(() => 0), 0, `${key}:cleanMerges:${contrast}`);
    return { nPairs, delta, ci95 };
  }));
  const sensitivity = byKey(Object.keys(edges), panel => byKey(contrasts, contrast => {
    const support = edges[panel].map(edge => switchSupport(edge, points, contrast));
    return { support, ...byKey([...outcomes, "occupiedHours", "offeredSeats", "detections"], metric =>
      rankSwitches(edges[panel], points, metric, contrast, support)) };
  }));
  const commonTasks = edges.controlled.filter(([key]) => ["implementation", "defects"].includes(key))
    .map(([key, from, to]) => commonOpportunities(tasks, from, to, key));
  return { schemaVersion: "repotown.adoption-mechanisms/v1", status: "exploratory", protocols, seeds, commonTasks,
    runs: byKey(names, k => runs[k]), anchor: anchor(anchors), availability: availability(policy), testing, transfer,
    levels: byKey(Object.keys(points), k => summarize(points[k])), intervals, sensitivity };
}
