import { test } from "node:test";
import assert from "node:assert/strict";
import { availableSeconds, calendarFor, calendarObservation, nextAvailabilityChange, nextBoundary, onDuty, overlapSeconds, scheduledSeconds, secondsToUtc, utcToSeconds, validateCalendar } from "../src/engine/playbooks/calendar.js";
import { DAY, HOUR, settings, WEEK } from "../src/engine/playbooks/settings.js";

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
  assert.throws(() => validateCalendar({ transitions: [{ at: 1, offsetMinutes: 900 }] }, "calendar"), /transition/);
  assert.throws(() => validateCalendar({ transitions: [{ at: 10, offsetMinutes: 0 }, { at: 10, offsetMinutes: 60 }] }, "calendar"), /transition/);
  assert.throws(() => validateCalendar({ absences: null }, "calendar"), /absences/);
});

test("UTC holiday and clock-transition timestamps normalize to the shared timeline", () => {
  const config = settings({ startDate: "2026-12-25T09:00:00Z",
    calendar: { absences: [{ start: "2026-12-25T00:00:00Z", end: "2026-12-26T00:00:00Z" }],
      transitions: [{ at: "2026-12-27T02:00:00Z", offsetMinutes: 60 }] } });
  const calendar = calendarFor(config, "mona");
  assert.equal(calendar.absences[0].start, utcToSeconds("2026-12-25T00:00:00Z"));
  assert.equal(calendar.transitions[0].at, utcToSeconds("2026-12-27T02:00:00Z"));
  assert.equal(onDuty(utcToSeconds("2026-12-25T09:00:00Z"), calendar), false);
  assert.equal(onDuty(utcToSeconds("2026-12-28T08:00:00Z"), calendar), true);
});

test("availability observations skip redundant shifts and find distant absences", () => {
  const shifts = Array.from({ length: 7 }, (_, day) => ({ day, start: 0, end: 1440 }));
  const start = 30 * WEEK + HOUR, end = start + 10 * WEEK;
  const calendar = { shifts, absences: [{ start, end }] };
  assert.equal(nextAvailabilityChange(0, calendar), start);
  assert.equal(nextAvailabilityChange(start, calendar), end);
  assert.equal(nextAvailabilityChange(end, calendar), Infinity);
  const config = settings({ developers: { a: { calendar } } });
  assert.deepEqual(calendarObservation(config, "a", start), {
    weekday: 0, minute: 60, available: false, nextAvailableMinutes: 10 * 7 * 24 * 60, availableMinutes: null,
  });
});

test("explicit clock changes account for skipped and repeated local hours", () => {
  const sunday = 6 * DAY;
  const shifts = [{ day: 6, start: 60, end: 240 }];
  const spring = { shifts, transitions: [{ at: sunday + 2 * HOUR, offsetMinutes: 60 }] };
  const autumn = { shifts, offsetMinutes: 60, transitions: [{ at: sunday + 2 * HOUR, offsetMinutes: 0 }] };
  for (const calendar of [spring, autumn]) {
    validateCalendar(calendar, "calendar");
    assert.equal(nextBoundary(sunday + HOUR, calendar), sunday + 2 * HOUR);
    for (let now = sunday; now < WEEK; now += 60)
      assert.equal(availableSeconds(now + 60, calendar) - availableSeconds(now, calendar), onDuty(now, calendar) ? 60 : 0);
  }
  assert.equal(availableSeconds(WEEK, spring), 2 * HOUR);
  assert.equal(availableSeconds(WEEK, autumn), 4 * HOUR);
  assert.equal(onDuty(0, { offsetMinutes: -60, shifts: [{ day: 6, start: 1380, end: 1440 }] }), true);
});

test("overlap uses each resident's shifts, absence and offset transitions", () => {
  const utc = {}, east = { offsetMinutes: 120, transitions: [{ at: DAY + 2 * HOUR, offsetMinutes: 180 }],
    absences: [{ start: 10 * HOUR, end: 11 * HOUR }] };
  assert.equal(overlapSeconds(0, 3 * DAY, [utc, east]), 15 * HOUR);
  assert.equal(overlapSeconds(9 * HOUR, 10 * HOUR, [utc, east]), HOUR);
  assert.equal(overlapSeconds(0, WEEK, [{ shifts: [] }, utc]), 0);
  let observed = 0;
  for (let now = 0; now < WEEK; now += 60) if (onDuty(now, utc) && onDuty(now, east)) observed += 60;
  assert.equal(overlapSeconds(0, WEEK, [utc, east]), observed);
  assert.equal(overlapSeconds(0, WEEK, [east]), availableSeconds(WEEK, east));
  assert.throws(() => overlapSeconds(0, -1, [utc]), /overlap/);
  assert.throws(() => overlapSeconds(0, 1, []), /overlap/);
});

test("individual calendars replace team calendars, which replace the organization calendar", () => {
  const config = settings({ calendar: { shifts: [] }, teamCalendars: { blue: { shifts: [{ day: 0, start: 540, end: 600 }] } },
    developers: { a: { team: "blue" }, b: { team: "blue", calendar: { shifts: [] } }, c: { team: "red" } } });
  assert.equal(onDuty(9 * HOUR, calendarFor(config, "a")), true);
  assert.equal(onDuty(9 * HOUR, calendarFor(config, "b")), false);
  assert.equal(onDuty(9 * HOUR, calendarFor(config, "c")), false);
  assert.equal(onDuty(9 * HOUR, calendarFor(config, "toString")), false);
  assert.throws(() => settings({ teamCalendars: { blue: { shifts: [{ day: 8, start: 0, end: 1 }] } } }), /shift/);
});

test("UTC dates use a fixed Monday origin and reject ambiguous or invalid inputs", () => {
  const friday = utcToSeconds("2026-12-25T16:00:00Z");
  assert.equal(secondsToUtc(friday), "2026-12-25T16:00:00Z");
  assert.equal(friday % WEEK, 4 * DAY + 16 * HOUR);
  assert.equal(onDuty(friday), true);
  assert.equal(onDuty(friday + DAY), false);
  for (const date of ["2026-02-29T16:00:00Z", "2026-12-25T16:00:00", "2026-12-25T16:00:00+01:00", "1969-12-25T16:00:00Z"])
    assert.throws(() => utcToSeconds(date), /UTC/);
  assert.throws(() => settings({ startDate: "2026-12-25T16:00:00Z", startSecond: 0 }), /cannot be combined/);
});
