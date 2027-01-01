import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { resolveStudy } from "../public/studies.js";
import { runTrials } from "../scripts/study.mjs";
import matrix from "../spec/modeling-convergence.json" with { type: "json" };
import { TESTING_VALIDATION_DISCREPANCIES } from "../src/engine/testing-validation.js";
import { compareStudyArms } from "../src/engine/study-semantics.js";
import { spatialProtocol } from "../src/engine/convergence-spatial.js";
import { boundPayloadSize, MAX_MCP_RESPONSE_BYTES } from "../src/mcp/server.mjs";
import { completionComparability, convergenceReport } from "../src/studies/convergence-report.mjs";
import { compareConvergence } from "../src/studies/convergence.mjs";
import { validateAndResolveStudy } from "../src/studies/definitions.mjs";
import { buildMetricsMetadata, explainStudyResults, reduceStudyResults } from "../src/studies/semantics.mjs";

test("completion comparability separates semantic, numerical and policy evidence", () => {
  const compare = (models, count = 4) => {
    const rows = Object.entries(models).flatMap(([model, values]) => values.flatMap((value, index) =>
      Array.from({ length: count }, (_, seed) => ({
        seed, model, arm: "ABCD"[index], mode: "fixed", digest: `cohort-${seed}`,
        values: { completed: typeof value === "function" ? value(seed) : value },
      }))));
    const fixed = compareConvergence(rows, { completed: { tolerance: .25, direction: "higher" } });
    return { fixed, view: completionComparability(fixed) };
  };
  const reversal = compare({ a: [0, 4, 2, 6], b: [0, 2, 4, 6] });
  const [pair] = reversal.view.comparisons;
  assert.equal(reversal.view.semantic.status, "conditional-proxy");
  assert.equal(reversal.fixed.metrics.completed.comparisons[0].arms.A.exact, true);
  assert.equal(pair.numerical.status, "outside-margin");
  assert.deepEqual(pair.policy.contrasts["B-C"], { status: "reversal", reference: "B", candidate: "C" });
  assert.equal(reversal.fixed.reversals[0].contrast, "B-C");

  const offset = compare({ a: [0, 2, 4, 6], b: [10, 12, 14, 16] }).view.comparisons[0];
  assert.equal(offset.numerical.status, "outside-margin");
  assert.equal(offset.policy.contrasts["B-A"].status, "agreement");
  const exact = compare({ a: [0, 2, 4, 6], b: [0, 2, 4, 6] }).view.comparisons[0];
  assert.equal(exact.numerical.status, "observed-exact");
  assert.equal(exact.policy.contrasts["B-A"].status, "agreement");
  assert.equal(compare({ a: [0, 0, 4, 6], b: [0, 0, 4, 6] }).view.comparisons[0]
    .policy.contrasts["B-A"].status, "inconclusive");
  assert.equal(compare({ a: [0, 2, 4, 6], b: [.1, 2.1, 4.1, 6.1] }).view.comparisons[0]
    .numerical.status, "within-margin");
  assert.equal(compare({ a: [0, 2, 4, 6], b: [0, 2, 4, 6] }, 2).view.comparisons[0].numerical.status, "inconclusive");
  const missing = compare({ a: [null, 4, 2, 6], b: [null, 2, 4, 6] }).view.comparisons[0];
  assert.equal(missing.numerical.status, "unsupported");
  assert.equal(missing.policy.contrasts["B-A"].status, "unsupported");
  assert.equal(missing.policy.contrasts["B-C"].status, "reversal");
  const partial = compare({ a: [seed => seed ? 0 : null, 4, 2, 6], b: [0, 2, 4, 6] }).view.comparisons[0];
  assert.equal(partial.numerical.status, "inconclusive");
  assert.equal(partial.policy.contrasts["B-A"].status, "inconclusive");
  assert.equal(partial.policy.contrasts["B-C"].status, "reversal");
  const noisy = compare({ a: [10, 4, 2, 6], b: [seed => seed % 2 ? 20 : 0, 4, 2, 6] });
  assert.equal(noisy.fixed.metrics.completed.comparisons[0].arms.A.delta, 0);
  assert.equal(noisy.view.comparisons[0].numerical.status, "inconclusive");
});

test("browser and host reject relabeled convergence treatments, including omitted masks", async () => {
  const spec = { id: "convergence-variant", template: matrix.study, seeds: [7] };
  for (const arms of [{ A: { mask: 3 } }, { other: { mask: 0 } }, { D: { mask: 1 } }]) {
    await assert.rejects(resolveStudy({ ...spec, arms }), /registered treatment masks/);
    const { errors } = await validateAndResolveStudy({ ...spec, arms });
    assert.ok(errors.some(e => e.message.includes("registered treatment masks")));
  }
  await assert.rejects(resolveStudy({ ...spec, arms: { D: {} } }), /registered treatment masks/);
  const { runs } = await resolveStudy({ ...spec, arms: { D: { mask: 3 } } });
  assert.equal(runs[0].config.mask, 3);
});

test("host and browser pin spatial work to v2 and leave archived worker inputs unversioned", async () => {
  const spec = { id: "transition-check", template: matrix.study, seeds: [7] };
  const current = await validateAndResolveStudy(spec);
  assert.deepEqual(current.resolved.definition.workTransitions, spatialProtocol);
  const archived = { ...spec, measurementVersion: 1 };
  const historical = await validateAndResolveStudy(archived);
  assert.equal(historical.resolved.definition.workTransitions, undefined);
  const { design, url } = await resolveStudy(archived);
  assert.deepEqual(design.arms.A, { mask: 0 });
  const rows = await runTrials(design, url, 2);
  assert.equal(rows[0].state.measurementVersion, undefined);
  const control = JSON.parse(rows.find(row => row.arm === "A").state.evidence);
  assert.equal(control.spatial, undefined);
  assert.equal(control.economics, undefined);
  assert.equal(control.fixed.models.native.accounting, undefined);
  const report = convergenceReport(rows, design.seeds, 1);
  assert.equal(Object.hasOwn(report, "spatial"), false);
  assert.ok("diagnostics" in report);
  assert.equal(report.diagnostics.economics.status, "unsupported");
  assert.equal(report.completionComparability.semantic.status, "conditional-proxy");
  assert.ok(report.completionComparability.comparisons.every(c => c.numerical.status === "inconclusive"));
  assert.deepEqual(report, JSON.parse(JSON.stringify(report)));
  const mismatch = { ...archived, arms: { A: { mask: 0, measurementVersion: 2 } } };
  await assert.rejects(resolveStudy(mismatch), /measurement version/);
  assert.equal((await validateAndResolveStudy(mismatch)).valid, false);
});

test("registered convergence worker separates panels, readiness, uncertainty and unsupported endpoints", async () => {
  const { design, url, entry } = await resolveStudy({ id: "convergence-check", template: matrix.study, seeds: [101] });
  const trials = await runTrials(design, url, 2);
  const metricsMeta = buildMetricsMetadata(entry);
  const summary = reduceStudyResults({
    studyId: entry.id, templateId: entry.id, title: entry.title, question: entry.question, executionStatus: "completed",
    armNames: Object.keys(design.arms), referenceArm: "A", seeds: design.seeds, factorial: entry.factorial, metricsMeta, trials,
  });
  assert.ok("spatial" in summary.convergence && summary.convergence.spatial);
  const { fixed, verification, inputs, probes } = summary.convergence;
  const [panel] = summary.convergence.economics;
  assert.deepEqual([...new Set(panel.comparisons.map(c => c.scenario))],
    ["recurring", "assisted", "ci", "maintenance", "recovery", "escape", "shared", "insolvency"]);
  assert.ok(panel.comparisons.find(c => c.metric === "unpaidInvestment").right > 0);
  assert.ok(panel.comparisons.every(c => c.difference === null || Math.abs(c.difference) < 1e-8 ||
    c.classification === "configuration-difference"));
  assert.equal(summary.convergence.spatial.geography.exact, true);
  assert.equal(summary.convergence.spatial.adoption.modes.remote.interactions["B-A"].cleanMerges.decision, "inconclusive");
  assert.throws(() => convergenceReport(trials, design.seeds, 1), /transition protocol/);
  const { arms, attention } = summary.convergence.reviewerService;
  const d = arms.D.fixed;
  assert.equal(d.time.disagreementHours.mean, 0);
  assert.equal(d.time.occupiedHours.mean, d.time.reviewHours.mean);
  assert.ok(d.time.travelHours.mean > 0 && d.time.cognitiveHours.mean < d.time.preparationHours.mean);
  assert.equal(d.productivity.verificationThroughput.mean, null);
  assert.equal(d.productivity.resumptionHours.mean, null);
  assert.equal(d.productivity.fragmentation.mean, 1);
  assert.equal(d.productivity.inspectionSupply.mean, d.time.inspectionHours.mean / d.time.scheduledHours.mean);
  assert.ok(arms.D.mechanisms.noTransit.inspectionHours.delta > 0);
  assert.ok(arms.D.approximation.shared.error.onsite.nPairs === 1);
  assert.equal(arms.D.approximation.shared.error.onsite.ci95, null);
  assert.equal(arms.D.mechanisms.noTransit.completed.absoluteCi95, null);
  assert.deepEqual(Object.keys(arms.D.adoption.byTeam).sort(), ["North", "South"]);
  assert.equal(attention.noCognitive.exposedSeeds, 1);
  assert.equal(summary.scientificOutcome.decision, "abstain");
  const { resolved: { definition } } = await validateAndResolveStudy(matrix.study);
  const [estimand] = definition.metrics.estimands;
  assert.deepEqual(metricsMeta.filter(m => m.role === "primary").map(m => m.name), ["completionSpread"]);
  assert.equal(estimand.metric, definition.hypotheses[0].primaryMetric);
  assert.equal(estimand.metric, summary.scientificOutcome.primaryMetric);
  assert.equal(estimand.metric, compareStudyArms({ entry, design }, trials).comparisons[0].primaryMetric);
  assert.deepEqual(estimand.models, fixed.models);
  assert.deepEqual(estimand.contrasts, Object.keys(fixed.metrics.completed.comparisons[0].effects));
  assert.equal(estimand.tolerance, fixed.metrics.completed.tolerance);
  const explanation = explainStudyResults(summary);
  assert.ok(explanation.takeaways.some(t => t.includes("insufficient seeds")));
  assert.ok(!explanation.takeaways.some(t => t.includes("Top contrast")));
  assert.equal(inputs.equivalent, true);
  assert.equal(fixed.mode, "fixed");
  assert.ok(fixed.metrics.completed.comparisons.every(c => c.classification === "inconclusive"));
  assert.equal(fixed.metrics.waitingHours.byModel.portfolio.arms.A.mean, null);
  assert.equal(fixed.metrics.waitingHours.comparisons.find(c => c.candidate === "portfolio").classification, "unsupported");
  assert.equal(verification.mode, "endogenous");
  assert.deepEqual(verification.models, ["native"]);
  const b = name => verification.metrics[name].byModel.native.arms.B.mean;
  assert.equal(b("reviewRequests"), 17);
  assert.equal(b("readyRevisions"), 15);
  assert.equal(b("unreadyCensored"), 1);
  assert.equal(b("unreadySuperseded"), 1);
  assert.equal(b("obligationArrived") - b("readyObligations"), 4);
  assert.equal(probes.independentSpecifications.reference, "strategy");
  for (const name of ["cleanMerges", "escapedDefects"])
    assert.equal(metricsMeta.find(m => m.name === name).epistemicStatus, "latent");
  for (const result of [summary, { runId: "foreground", results: summary }]) {
    const { payload, text } = boundPayloadSize(result);
    assert.ok(Buffer.byteLength(text) <= MAX_MCP_RESPONSE_BYTES);
    assert.deepEqual(JSON.parse(text), payload);
    const report = (payload.results ?? payload).convergence;
    assert.equal(report.truncated, true);
    assert.deepEqual(report.diagnostics, summary.convergence.diagnostics);
  }
  assert.throws(() => boundPayloadSize({ results: summary }, 512), /response limit/);
  assert.equal(convergenceReport(trials.slice(1), design.seeds).status, "inconclusive");
  const alter = (edit, arm = "A") => {
    const copy = structuredClone(trials);
    const { state } = copy.find(t => t.arm === arm);
    const evidence = JSON.parse(state.evidence);
    edit(evidence);
    state.evidence = JSON.stringify(evidence);
    return convergenceReport(copy, design.seeds);
  };
  assert.throws(() => alter(r => r.economics.inputs[0].hours++), /Unmatched economic/);
  assert.throws(() => alter(r => r.economics.services.pop()), /Unmatched economic/);
  assert.throws(() => alter(r => r.economics.repair = JSON.stringify(["parcel", "other", "repair", 1, "patch"])), /Unmatched economic/);
  assert.throws(() => alter(r => r.economics.actions[0].stage = "released"), /Unmatched economic/);
  assert.throws(() => alter(r => r.economics.twin.debt = -1), /Unmatched economic/);
  assert.throws(() => alter(r => delete r.economics.twin.credits), /Invalid economic/);
  const economicChange = edit => {
    const report = alter(edit);
    assert.ok("diagnostics" in report);
    return report.diagnostics.economics;
  };
  assert.equal(economicChange(r => r.economics.gameplay.journal.expenditure++).counts["implementation-defect"], 1);
  assert.equal(economicChange(r => r.economics.services[0].expenditure++).counts["unexplained-divergence"], 1);
  assert.equal(economicChange(r => delete r.economics).status, "unsupported");
  assert.throws(() => alter(r => r.fixed.rows[0].repository = "other/repo"), /Unmatched/);
  assert.throws(() => alter(r => Object.values(r.fixed.models.native.receipts)[0].delivered = 100), /Unbalanced/);
  assert.throws(() => alter(r => r.fixed.models.portfolio.values.waitingHours = 0), /Unmatched/);
  assert.throws(() => alter(r => r.fixed.models.native.service.intervals[0].head = "other"), /interval identity/);
  assert.throws(() => alter(r => r.endogenous.service.actors.eli.inspectionSeconds++), /rollup/);
  assert.throws(() => alter(r => r.fixed.mechanisms.noTransit.options.transit = "remote"), /exposure/);
  assert.throws(() => alter(r => r.fixed.mechanisms.remote.exposure = {}), /treatment receipts/);
  assert.throws(() => alter(r => r.fixed.mechanisms.noTransit.completed--), /treatment receipts/);
  assert.throws(() => alter(r => r.endogenous.attention.noContext.completed++, "B"), /attention treatment/);
  assert.throws(() => alter(r => r.endogenous.service.teams.North.inspectionSeconds++), /reviewer teams/);
  assert.throws(() => alter(r => r.fixed.dedicated[0].nativeCompleted--), /approximation/);
  assert.throws(() => alter(r => r.fixed.aggregate.indivisibleCompleted++), /aggregate service/);
  assert.throws(() => alter(r => r.fixed.dedicated[0].onsite++), /approximation/);
  assert.throws(() => alter(r => r.endogenous.values.accountingResidualHours = 1), /Unreconciled/);
  assert.throws(() => alter(r => r.endogenous.effective.runnerSlots = 1), /Unmatched/);
  assert.throws(() => alter(r => r.endogenous.effective.reviewerIds = []), /roster/);
  assert.throws(() => alter(r => r.endogenous.effective.reviewerIds[3] = "gus", "D"), /roster/);
  assert.throws(() => alter(r => r.endogenous.effective.repairerIds = []), /roster/);
  assert.throws(() => alter(r => r.endogenous.probes.authorReview.effective.delegateIds.pop(), "B"), /roster/);
  assert.throws(() => alter(r => r.endogenous.values.readyObligations = 500), /Unreconciled/);
  assert.throws(() => alter(r => r.endogenous.values.readyObligations--, "B"), /Unreconciled/);
  assert.throws(() => alter(r => r.endogenous.revisions.push(r.endogenous.revisions[0])), /revision receipt/);
  assert.throws(() => alter(r => r.endogenous.revisions[0].obligations[0].seatIndex = 0), /obligation receipt/);
  assert.throws(() => alter(r => r.endogenous.revisions = Array(65).fill(r.endogenous.revisions[0])), /overflow/);
  assert.equal(alter(r => delete r.endogenous.values.readyRevisions).status, "unsupported");
  const rebuilt = alter(r => r.fixed.alignment.demand.spread = null);
  assert.ok("alignment" in rebuilt);
  assert.equal(rebuilt.alignment.A.meanCompletionSpread.demand, trials.find(t => t.arm === "A").state.completionSpread);
  assert.throws(() => alter(r => r.fixed.alignment.demand.spread = 999), /ablation/);
  assert.throws(() => alter(r => r.fixed.alignment.order.native = -1), /completion count/);
  assert.throws(() => alter(r => r.fixed.alignment.calendarDemand.calendar.native++), /calendar ablation/);
  const incomplete = alter(r => {
    r.fixed.alignment.order.twin = null;
    delete r.fixed.alignment.calendarDemand.calendar;
    r.fixed.partitioned.pop();
  }, "D");
  assert.ok("alignment" in incomplete);
  const missing = incomplete.alignment.D;
  assert.equal(missing.meanCompletionSpread.order, null);
  assert.equal(missing.calendarDemandInteraction, null);
  assert.equal(missing.partitionMinusShared.portfolio, null);
  assert.deepEqual(missing.unsupported, ["order", "calendarDemandInteraction", "partitionMinusShared.twin", "partitionMinusShared.portfolio"]);
});

test("convergence inventory resolves authorities and retains open validation discrepancies", () => {
  assert.deepEqual(matrix.unresolved, TESTING_VALIDATION_DISCREPANCIES.filter(d => d.status.startsWith("unresolved")).map(d => d.id));
  for (const mechanism of matrix.mechanisms) {
    for (const key of ["id", "classification", "models", "authority", "tests", "units", "resolution", "assumptions",
      "aggregation", "evidence", "limitations", "validation"]) assert.ok(mechanism[key]?.length, `${mechanism.id}: ${key}`);
    assert.ok(Array.isArray(mechanism.interventions));
    for (const file of [...mechanism.authority, ...mechanism.tests]) assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), file);
  }
});
