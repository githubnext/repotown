import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateRefactoring, formatScorecard } from "../scripts/eval-studies-refactor.mjs";

test("refactoring quality evaluator produces a structured 8-dimension scorecard and validates the CLI wrapper", async () => {
  const report = await evaluateRefactoring();
  assert.equal(report.dimensions.length, 8);
  assert.ok(report.total >= 15);
  assert.ok(report.passed >= 3);
  const wrapperDim = report.dimensions.find(d => d.id === "cli-wrapper");
  assert.equal(wrapperDim.complete, true, JSON.stringify(wrapperDim.checks));
  const text = formatScorecard(report);
  assert.match(text, /RepoTown Studies Refactoring Evaluation:/);
});
