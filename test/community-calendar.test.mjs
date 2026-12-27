import { strict as assert } from "node:assert";
import { test } from "node:test";
import { communitySettings, weeklyArrival } from "../src/engine/playbooks/community.js";

const HOUR = 3600, WEEK = 168 * HOUR;

test("weekly intensity integrates across inactive hours and weeks", () => {
  const weights = Array(168).fill(0);
  weights[0] = 100;
  const drawFor = seconds => 1 - Math.exp(-seconds / WEEK);
  assert.equal(weeklyArrival(HOUR, 1, drawFor(1800), weights), WEEK + 1800);
  assert.equal(weeklyArrival(0, 1, drawFor(5400), weights), WEEK + 1800);
  assert.equal(weeklyArrival(0, 1, 0.5, Array(168).fill(0)), Number.MAX_SAFE_INTEGER);
});

test("constant intensity matches stationary arrival times", () => {
  const weights = Array(168).fill(100);
  for (const from of [0, HOUR - 1, 5 * WEEK + 9876]) {
    for (const u of [0, 0.001, 0.3, 0.9, 0.999]) {
      const expected = from + Math.max(1, Math.ceil(-Math.log(1 - u) * WEEK / 9));
      assert.equal(weeklyArrival(from, 9, u, weights), expected);
    }
  }
});

test("weekly profiles reject invalid and sparse input", () => {
  assert.throws(() => communitySettings({ issueHourlyPercent: [] }), /168 hourly/);
  assert.throws(() => communitySettings({ issueHourlyPercent: Array(168) }), /issueHourlyPercent/);
  assert.throws(() => communitySettings({ pullHourlyPercent: Array(168).fill(-1) }), /pullHourlyPercent/);
});
