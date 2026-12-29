import { ingest } from "./receipts.mjs";

// Tiny invented receipt panel for exercising the import, not for inference.
export function learningExample() {
  const batches = ["one", "two"].map((repo, i) => ({ source: "enterprise", repo,
    coverage: [0, 672].map(start => ({ start, end: start + 672, observedAt: start + 671,
      status: "complete", types: ["arrive"] })),
    events: (i ? [120, 801] : [4, 180, 680]).map(at => ({ type: "arrive", kind: "incident", object: at,
      at, observedAt: at + 1, labels: [at < 672 ? "runtime" : "permissions"], priority: 2 })) }));
  const store = ingest(batches, "synthetic-test-only");
  const id = at => store.events.find(e => e.at === at).objects[0].id;
  const diagnosis = (start, at, hours, source = null) => ({ id: id(start), at, observedAt: at + 1, hours, source,
    ...(source && { correct: true }) });
  const repositories = [...new Set(store.events.map(e => e.repo))];
  return { store, diagnoses: [diagnosis(4, 44, 3), diagnosis(120, 180, 5, id(4)), diagnosis(180, 194, 1.5),
    diagnosis(680, 760, 4), diagnosis(801, 860, 2)],
    training: { start: 0, end: 672, repositories, months: 1, seeds: [31, 32],
      ownership: { start: 0, observedAt: 670, repairHours: [3, 7] } },
    holdouts: [{ start: 672, end: 1344, repositories, months: 1, seeds: [41, 42] }],
    settings: { strategy: "Local", frequency: 40, learning: { policy: "enterprise" } },
    bounds: { recurrence: [60, 61] }, trials: 2 };
}

if (import.meta.main) console.log(JSON.stringify(learningExample(), null, 2));
