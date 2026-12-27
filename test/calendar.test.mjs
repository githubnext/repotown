import { test } from "node:test";
import assert from "node:assert/strict";
import { availableSeconds, nextBoundary, onDuty, scheduledSeconds, validateCalendar } from "../src/engine/playbooks/calendar.js";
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

test("individual shifts and absences share boundaries with scheduled-time accounting", () => {
  const calendar = { shifts: [{ day: 0, start: 540, end: 720 }, { day: 0, start: 780, end: 1020 },
    { day: 6, start: 0, end: 120 }], absences: [{ start: 10 * HOUR, end: 11 * HOUR }] };
  validateCalendar(calendar, "calendar");
  assert.equal(nextBoundary(9 * HOUR, calendar), 10 * HOUR);
  assert.equal(onDuty(10 * HOUR, calendar), false);
  assert.equal(nextBoundary(10 * HOUR, calendar), 11 * HOUR);
  assert.equal(scheduledSeconds(DAY, calendar), 7 * HOUR);
  assert.equal(availableSeconds(DAY, calendar), 6 * HOUR);
  assert.equal(availableSeconds(WEEK, calendar), 8 * HOUR);
  for (let now = 0; now < 2 * WEEK; now += 60)
    assert.equal(availableSeconds(now + 60, calendar) - availableSeconds(now, calendar), onDuty(now, calendar) ? 60 : 0);
});

test("invalid or overlapping shifts and absences are rejected", () => {
  assert.throws(() => validateCalendar({ shifts: [{ day: 0, start: 540, end: 600 }, { day: 0, start: 599, end: 700 }] }, "calendar"), /overlap/);
  assert.throws(() => validateCalendar({ absences: [{ start: 5, end: 10 }, { start: 9, end: 11 }] }, "calendar"), /absence/);
  assert.throws(() => validateCalendar({ shifts: [{ day: 7, start: 0, end: 10 }] }, "calendar"), /shift/);
});
