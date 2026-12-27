import { fail } from "../util.js";
import { DAY, HOUR, normalizeCalendar, utcToSeconds } from "./calendar.js";

// Modern planning assumptions, not a historical database. Materialize the
// rules once so every host replays the same ordinary calendar data.
/** @type {Map<string, [number, string?]>} */
const zones = new Map([
  ["UTC", [0]], ["Asia/Tokyo", [540]], ["Asia/Kolkata", [330]], ["Asia/Singapore", [480]],
  ["America/New_York", [-300, "US"]], ["America/Chicago", [-360, "US"]],
  ["America/Denver", [-420, "US"]], ["America/Los_Angeles", [-480, "US"]],
  ["Europe/London", [0, "EU"]], ["Europe/Paris", [60, "EU"]], ["Europe/Berlin", [60, "EU"]],
]);

export function regionalCalendar({ timeZone, fromYear, throughYear = fromYear, ...calendar }) {
  if (!zones.has(timeZone) || "offsetMinutes" in calendar || "transitions" in calendar)
    fail("Expected a supported timeZone instead of explicit offsets");
  if (!Number.isInteger(fromYear) || !Number.isInteger(throughYear) ||
      fromYear < 2007 || throughYear > 2199 || throughYear < fromYear) fail("Invalid regional calendar planning years");
  const [offsetMinutes, rule] = zones.get(timeZone);
  const transitions = [];
  for (let year = fromYear; rule && year <= throughYear; year++) {
    const sunday = date => {
      const day = utcToSeconds(`${year}-${date}T00:00:00Z`);
      return day - (day / DAY + 1) % 7 * DAY;
    };
    const spring = rule === "US" ? sunday("03-14") + 2 * HOUR - offsetMinutes * 60 : sunday("03-31") + HOUR;
    const fall = rule === "US" ? sunday("11-07") + HOUR - offsetMinutes * 60 : sunday("10-31") + HOUR;
    transitions.push({ at: spring, offsetMinutes: offsetMinutes + 60 }, { at: fall, offsetMinutes });
  }
  return normalizeCalendar({ ...calendar, offsetMinutes, transitions }, "regionalCalendar");
}
