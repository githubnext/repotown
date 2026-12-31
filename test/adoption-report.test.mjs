import assert from "node:assert/strict";
import test from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { adoptionReport } from "../src/studies/adoption-report.mjs";
import { arms, validateDesign } from "../src/engine/adoption-treatment.js";

const seed = 2701;
function trial(arm, settings) {
  const config = { mask: arms.indexOf(arm), ...settings };
  const row = adoptionObservation(seed, config);
  return { seed, arm, config, state: { evidence: JSON.stringify(row) } };
}

test("native guarded block separates origin and effort and rejects corrupted receipts", () => {
  const rows = [...arms].map(arm => trial(arm));
  const report = () => adoptionReport(rows, [seed], [...arms]);
  assert.equal(report().status, "descriptive");
  const receipts = rows.map(r => JSON.parse(r.state.evidence));
  assert.ok(receipts.every(r => r.revisions.every(rev => rev.obligations.length === 1)));
  assert.ok(receipts[1].exercised.agentAttempts > 0);
  assert.ok(receipts[1].attempts.every(a => a.quotation.overrideMinutes === null));
  assert.ok(receipts[2].exercised.manualAttempts > 0);
  assert.ok(receipts[2].attempts.every(a => a.quotation.overrideMinutes === 15));
  for (const corrupt of [
    r => r.attempts[0].quotation.minutes++,
    r => r.attempts[0].approvalSeats++,
    r => r.attempts[0].requestKey = "missing",
    r => r.values.inspectionPerCompletedSize = 50,
    r => r.values.inspectionPerReadyObligation = 50,
    r => r.effective.reviewerTeams.eli = "wrong",
    r => r.inputs.weeklyCoins++,
    r => r.tasks.claims[0].action = "delegate",
    r => r.quality.censoring.openDefects++,
    r => r.economics.journal.currencies.coin.expenditure++,
  ]) {
    const changed = structuredClone(receipts[0]);
    corrupt(changed);
    rows[0].state.evidence = JSON.stringify(changed);
    assert.throws(report, /Invalid realized|Unmatched adoption|Unreconciled/);
  }
});

test("cross-training accepts native reviewer order; fixed replay supports service comparisons only", () => {
  const row = trial("A", { staffing: "cross-trained" });
  assert.equal(adoptionReport([row], [seed], ["A"]).status, "unsupported");
  const cells = [..."ACEG"];
  const replay = adoptionReport(cells.map(arm => trial(arm, { panel: "review-ready" })), [seed], cells);
  assert.equal(replay.status, "descriptive");
  assert.ok("metrics" in replay);
  assert.equal(replay.metrics.verdicts.effects["C-A"].nPairs, 1);
  assert.equal(replay.metrics.cleanMerges, undefined);
  assert.throws(() => validateDesign({ B: { mask: 1, panel: "review-ready" } }), /Review-ready/);
  assert.throws(() => validateDesign(Object.fromEntries(cells.map((arm, i) =>
    [arm, { mask: 2 * i, panel: "review-ready", reviewEffort: i % 2 ? "risk-based" : "fixed" }]))), /Inactive/);
  assert.throws(() => validateDesign(Object.fromEntries([...arms].map((arm, mask) =>
    [arm, { mask, reviewEffort: "baseline" }]))), /Inactive/);
});
