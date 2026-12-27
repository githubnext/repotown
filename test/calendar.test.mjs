import { test } from "node:test";
import assert from "node:assert/strict";
import { onDuty, scheduledSeconds } from "../src/engine/playbooks/calendar.js";
import { DAY, HOUR, WEEK } from "../src/engine/playbooks/settings.js";

test("the shared work calendar uses weekday half-open shifts", () => {
  for (let day = 0; day < 7; day++) {
    assert.equal(onDuty(day * DAY + 9 * HOUR - 1), false);
    assert.equal(onDuty(day * DAY + 9 * HOUR), day < 5);
    assert.equal(onDuty(day * DAY + 17 * HOUR - 1), day < 5);
    assert.equal(onDuty(day * DAY + 17 * HOUR), false);
  }
  assert.equal(scheduledSeconds(WEEK), 40 * HOUR);
  assert.equal(scheduledSeconds(4 * DAY + 16 * HOUR), 39 * HOUR);
  assert.equal(scheduledSeconds(7 * DAY + 10 * HOUR), 41 * HOUR);
});

test("scheduled time agrees with duty at every minute over several weeks", () => {
  for (let now = 0; now < 3 * WEEK; now += 60) {
    assert.equal(scheduledSeconds(now + 60) - scheduledSeconds(now), onDuty(now) ? 60 : 0);
  }
});
