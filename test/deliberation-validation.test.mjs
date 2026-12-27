import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate, frozenWindows } from "../scripts/deliberation-validation.mjs";

function windows() {
  return [
    { split: "training", start: "2025-02-01", end: "2025-02-08", counts: { comments: [1, 0, 0, 1] } },
    { split: "validation", start: "2025-02-08", end: "2025-02-15", counts: { comments: [0, 0, 0, 4] } },
  ];
}

test("fit is blind to validation and treats a top-coded tail as censored", () => {
  const data = windows();
  const { model, validation } = evaluate(data, [
    { comments: [0, 0, 0, 2] }, { comments: [1, 0, 0, 0] }, { comments: [0, 0, 0, 0] },
  ]).results.comments;
  assert.equal(model.repeat, 1);
  assert.equal(validation[0].hurdle, .5);
  assert.equal(validation[0].noRepeat, 1);
  assert.deepEqual(validation[0].synthetic, [0, 1, null]);
  data[1].counts.comments = [4, 0, 0, 0];
  assert.deepEqual(evaluate(data).results.comments.model, model);
});

test("no starts cannot identify continuation; no observations cannot score", () => {
  const data = windows();
  data[0].counts.comments = [3, 0, 0, 0];
  const { model, validation } = evaluate(data).results.comments;
  assert.equal(model.repeat, null);
  assert.equal(validation[0].hurdle, 1);
  assert.deepEqual(validation[0].omitHurdle, [null]);
  const frozen = evaluate(frozenWindows()).results;
  assert.equal(frozen.reviewers.validation[0].baseline, null);
  assert.equal(frozen.reviewers.validation[1].hurdle, .5);
  assert.equal(frozen.reviewMinutes.validation[1].baseline, .4);
});

test("reject overlap, invalid dates, stray text and malformed aggregates", () => {
  const [train, test] = windows();
  assert.throws(() => evaluate([train, { ...test, start: "2025-02-07" }]), /strictly before/);
  assert.throws(() => evaluate([train, { ...test, end: "2025-02-30" }]), /UTC/);
  assert.throws(() => evaluate([train, { ...test, body: "content" }]), /aggregate fields/);
  assert.throws(() => evaluate(windows(), [{ participants: [0, 1, 2, 3], actor: "x" }]), /aggregate fields/);
  for (const comments of [[1, 2], [0, -1, 2, 3], [0, .5, 2, 3], [0, 1, 2, "3"]]) {
    assert.throws(() => evaluate([train, { ...test, counts: { comments } }]), /histogram/);
  }
});
