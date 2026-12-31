import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { resolveStudy } from "../public/studies.js";
import { runTrials } from "../scripts/study.mjs";
import matrix from "../spec/modeling-convergence.json" with { type: "json" };
import { TESTING_VALIDATION_DISCREPANCIES } from "../src/engine/testing-validation.js";
import { boundPayloadSize } from "../src/mcp/server.mjs";
import { convergenceReport } from "../src/studies/convergence-report.mjs";
import { buildMetricsMetadata, explainStudyResults, reduceStudyResults } from "../src/studies/semantics.mjs";

test("registered convergence worker separates panels, readiness, uncertainty and unsupported endpoints", async () => {
  const { design, url, entry } = await resolveStudy({ id: "convergence-check", template: matrix.study, seeds: [101] });
  const trials = await runTrials(design, url, 2);
  const metricsMeta = buildMetricsMetadata(entry);
  const summary = reduceStudyResults({
    studyId: entry.id, templateId: entry.id, title: entry.title, question: entry.question, executionStatus: "completed",
    armNames: Object.keys(design.arms), referenceArm: "A", seeds: design.seeds, factorial: entry.factorial, metricsMeta, trials,
  });
  const { fixed, verification, inputs, probes } = summary.convergence;
  assert.equal(summary.scientificOutcome.decision, "abstain");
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
  const { payload, text } = boundPayloadSize(summary);
  assert.ok(Buffer.byteLength(text) <= 200000);
  assert.equal(payload.convergence.truncated, true);
  assert.deepEqual(payload.convergence.diagnostics, summary.convergence.diagnostics);
  assert.equal(convergenceReport(trials.slice(1), design.seeds).status, "inconclusive");
  const alter = edit => {
    const copy = structuredClone(trials);
    const state = copy[0].state;
    const evidence = JSON.parse(state.evidence);
    edit(evidence);
    state.evidence = JSON.stringify(evidence);
    return convergenceReport(copy, design.seeds);
  };
  assert.throws(() => alter(r => r.fixed.rows[0].repository = "other/repo"), /Unmatched/);
  assert.throws(() => alter(r => Object.values(r.fixed.models.native.receipts)[0].delivered = 100), /Unbalanced/);
  assert.throws(() => alter(r => r.fixed.models.portfolio.values.waitingHours = 0), /Unmatched/);
  assert.throws(() => alter(r => r.endogenous.values.accountingResidualHours = 1), /Unreconciled/);
  assert.throws(() => alter(r => r.endogenous.effective.runnerSlots = 1), /Unmatched/);
  assert.equal(alter(r => delete r.endogenous.values.readyRevisions).status, "unsupported");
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
