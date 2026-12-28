import assert from "node:assert/strict";
import { test } from "node:test";
import { timelineAt } from "../public/friday-release-timeline.js";

test("timeline clips in-progress spans without leaking future events or endpoints", () => {
  const events = [
    { id: 3, at: 90, type: "wait", actor: "operator", stage: "repair",
      temporal: { start: 20, end: 90, category: "unstaffed" } },
    { id: 1, at: 10, type: "signal" },
    { id: 2, at: 50, type: "action" },
    { id: 4, at: 70, type: "future" },
    { id: 5, at: 80, type: "not-yet-started", temporal: { start: 50, end: 80, category: "wait" } },
  ];
  const before = structuredClone(events);
  const visible = timelineAt(events, 50);
  assert.deepEqual(visible.map(event => event.type), ["signal", "action", "wait"]);
  assert.deepEqual(visible[2], {
    type: "wait", actor: "operator", stage: "repair", at: 50, clipped: true,
    temporal: { start: 20, end: 50, category: "unstaffed", duration: 30, ongoing: true },
  });
  assert.deepEqual(events, before);
  const completed = timelineAt(events, 90).find(event => event.type === "wait");
  assert.equal(completed.temporal.end, 90);
  assert.equal(completed.temporal.duration, 70);
  assert.equal(completed.temporal.ongoing, false);
  assert.deepEqual(timelineAt(events, 0), []);
});
