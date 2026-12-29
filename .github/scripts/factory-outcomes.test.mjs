import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeFactoryOutcomes } from "./factory-outcomes.mjs";

test("unavailable public outcomes remain distinguishable from an empty sample", () => {
  assert.equal(summarizeFactoryOutcomes(null), null);
  assert.deepEqual(summarizeFactoryOutcomes([]), {
    terminal_count: 0,
    sufficient_history: false,
    outcomes: [],
  });
});

test("snapshot counts and includes only terminal outcomes", () => {
  const sample = [
    { id: 1, workflow_id: 10, timestamp: "2026-12-01T00:00:00Z", outcome: "success" },
    { id: 2, workflow_id: 10, timestamp: "2026-12-02T00:00:00Z", outcome: null },
    { id: 3, workflow_id: 10, timestamp: "2026-12-03T00:00:00Z", outcome: "failure" },
  ];

  assert.deepEqual(summarizeFactoryOutcomes(sample), {
    terminal_count: 2,
    sufficient_history: false,
    outcomes: [sample[0], sample[2]],
  });
});

test("five terminal outcomes meet the history threshold", () => {
  const sample = Array.from({ length: 5 }, (_, index) => ({
    id: index + 1,
    workflow_id: 10,
    timestamp: `2026-12-0${index + 1}T00:00:00Z`,
    outcome: "success",
  }));

  assert.equal(summarizeFactoryOutcomes(sample).sufficient_history, true);
});
