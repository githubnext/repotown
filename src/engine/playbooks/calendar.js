import { fail } from "../util.js";
import { DAY as GAME_DAY } from "../economy.js";

export const HOUR = 3600, DAY = 24 * HOUR, WEEK = 7 * DAY;
export const TICKS_PER_SECOND = 1000000;
export const simulationStep = seconds => Math.round(seconds * DAY / GAME_DAY * TICKS_PER_SECOND);
const UTC_ORIGIN = 4 * DAY;

export function utcToSeconds(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value))
    fail("Calendar date must be a UTC timestamp such as 2026-12-25T16:00:00Z");
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds) || new Date(milliseconds).toISOString() !== value.replace("Z", ".000Z") ||
      milliseconds < UTC_ORIGIN * 1000) fail("Invalid or unsupported UTC calendar date");
  return milliseconds / 1000 - UTC_ORIGIN;
}

export function secondsToUtc(seconds) {
  if (!Number.isSafeInteger(seconds) || seconds < 0 || !Number.isFinite(new Date((seconds + UTC_ORIGIN) * 1000).getTime()))
    fail("Simulation time cannot be represented as a UTC date");
  return new Date((seconds + UTC_ORIGIN) * 1000).toISOString().replace(".000Z", "Z");
}

export const simulationStart = config => config.startDate ? utcToSeconds(config.startDate) : config.startSecond ?? 9 * HOUR;
const instant = value => typeof value === "string" ? utcToSeconds(value) : value;

// Fiscal years are named by their starting year. Boundaries are UTC midnight.
export function fiscalPeriod(now, startMonth = 1) {
  if (!Number.isInteger(startMonth) || startMonth < 1 || startMonth > 12) fail("Invalid fiscal startMonth");
  const date = new Date(secondsToUtc(now));
  const offset = date.getUTCMonth() + 1 - startMonth;
  const year = date.getUTCFullYear() - Number(offset < 0);
  const month = (offset + 12) % 12;
  const next = months => Date.UTC(year, startMonth - 1 + months, 1) / 1000 - UTC_ORIGIN;
  const quarter = Math.floor(month / 3) + 1;
  return { year, quarter, month: month + 1, nextMonth: next(month + 1), nextQuarter: next(quarter * 3), nextYear: next(12) };
}

// Always derive anniversaries from the original due date, so February
// can shorten a January 31 renewal without moving the March one.
export function monthAnniversary(origin, months) {
  if (!Number.isSafeInteger(months) || months < 0) fail("Invalid month interval");
  const date = new Date(secondsToUtc(origin));
  const month = date.getUTCMonth() + months;
  const last = new Date(Date.UTC(date.getUTCFullYear(), month + 1, 0)).getUTCDate();
  date.setUTCMonth(month, Math.min(last, date.getUTCDate()));
  if (!Number.isFinite(date.getTime())) fail("Invalid calendar anniversary");
  return date.getTime() / 1000 - UTC_ORIGIN;
}

// Simulation time starts at midnight on Monday; intervals are half-open.
export const WORK_START = 9 * HOUR, WORK_END = 17 * HOUR;

const defaultShifts = Array.from({ length: 5 }, (_, day) => ({ day, start: WORK_START / 60, end: WORK_END / 60 }));

export function calendarFor(config, id) {
  const person = Object.hasOwn(config.developers, id) ? config.developers[id] : undefined;
  const team = person?.team;
  return person?.calendar ?? (team && config.teamCalendars && Object.hasOwn(config.teamCalendars, team) ?
    config.teamCalendars[team] : undefined) ?? config.calendar;
}

export const hasCalendarConfig = config => config.startDate != null || config.startSecond != null ||
  config.calendar != null || config.teamCalendars != null || Object.values(config.developers).some(person => person.calendar != null);

export function validateCalendar(calendar, at) {
  if (!calendar || typeof calendar !== "object" || Array.isArray(calendar) ||
      Object.keys(calendar).some(key => !["shifts", "reviewWindows", "absences", "offsetMinutes", "transitions", "holidays"].includes(key)))
    fail(`${at} contains unsupported calendar settings`);
  if ("holidays" in calendar) {
    if (!Array.isArray(calendar.holidays) || calendar.holidays.length > 128) fail(`Invalid ${at}.holidays`);
    for (const date of calendar.holidays) {
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(`Invalid ${at} holiday`);
      utcToSeconds(`${date}T00:00:00Z`);
    }
  }
  const offset = n => Number.isInteger(n) && n >= -840 && n <= 840;
  if ("offsetMinutes" in calendar && !offset(calendar.offsetMinutes)) fail(`Invalid ${at} offsetMinutes`);
  const transitions = "transitions" in calendar ? calendar.transitions : [];
  if (!Array.isArray(transitions) || transitions.length > 512) fail(`${at}.transitions must contain at most 512 entries`);
  for (let i = 0; i < transitions.length; i++) {
    const transition = transitions[i];
    const time = instant(transition?.at), previous = i ? instant(transitions[i - 1].at) : 0;
    if (!transition || typeof transition !== "object" || Array.isArray(transition) ||
        Object.keys(transition).some(key => !["at", "offsetMinutes"].includes(key)) ||
        !Number.isSafeInteger(time) || time <= 0 ||
        i && time <= previous || !offset(transition.offsetMinutes))
      fail(`Invalid ${at} time-zone transition`);
  }
  const shifts = "shifts" in calendar ? calendar.shifts : defaultShifts;
  if ("reviewWindows" in calendar) validateCalendar({ shifts: calendar.reviewWindows }, `${at}.reviewWindows`);
  if (!Array.isArray(shifts) || shifts.length > 28) fail(`${at}.shifts must contain at most 28 intervals`);
  for (const shift of shifts) {
    if (!shift || typeof shift !== "object" || Array.isArray(shift) ||
        Object.keys(shift).some(key => !["day", "start", "end"].includes(key)) ||
        !Number.isInteger(shift.day) || shift.day < 0 || shift.day > 6 ||
        !Number.isInteger(shift.start) || !Number.isInteger(shift.end) ||
        shift.start < 0 || shift.end > 1440 || shift.start >= shift.end) fail(`Invalid ${at} shift`);
  }
  const sorted = [...shifts].sort((a, b) => a.day - b.day || a.start - b.start);
  if (sorted.some((s, i) => i && s.day === sorted[i - 1].day && s.start < sorted[i - 1].end))
    fail(`${at} shifts overlap`);
  const absences = "absences" in calendar ? calendar.absences : [];
  if (!Array.isArray(absences) || absences.length > 128) fail(`${at}.absences must contain at most 128 intervals`);
  for (let i = 0; i < absences.length; i++) {
    const a = absences[i];
    const start = instant(a?.start), end = instant(a?.end), previous = i ? instant(absences[i - 1].end) : 0;
    if (!a || typeof a !== "object" || Array.isArray(a) ||
        Object.keys(a).some(key => !["start", "end"].includes(key)) ||
        !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
        start < 0 || start >= end || i && start < previous)
      fail(`Invalid or overlapping ${at} absence`);
  }
}

// Intersect a local civil day with each constant-offset segment. This also
// handles a skipped or repeated midnight without assuming a 24-hour holiday.
function holidayIntervals(date, calendar) {
  const midnight = utcToSeconds(`${date}T00:00:00Z`);
  const intervals = [];
  let from = 0, offset = (calendar.offsetMinutes ?? 0) * 60;
  for (const transition of [...calendar.transitions ?? [], { at: Infinity }]) {
    const start = Math.max(from, midnight - offset), end = Math.min(transition.at, midnight + DAY - offset);
    if (start < end) intervals.push({ start, end });
    if (transition.at > midnight + 2 * DAY) break;
    from = transition.at;
    offset = transition.offsetMinutes * 60;
  }
  return intervals;
}

export function normalizeCalendar(calendar, at, closures = []) {
  validateCalendar(calendar, at);
  const { holidays, ...profile } = calendar;
  const normalized = { ...profile,
    ...("absences" in calendar && { absences: calendar.absences.map(a => ({ start: instant(a.start), end: instant(a.end) })) }),
    ...("transitions" in calendar && { transitions: calendar.transitions.map(t => ({ at: instant(t.at), offsetMinutes: t.offsetMinutes })) }) };
  if (!holidays?.length && !closures.length) return normalized;
  const all = [...normalized.absences ?? [], ...closures, ...(holidays ?? []).flatMap(date => holidayIntervals(date, normalized))];
  const absences = [];
  for (const { start, end } of all.sort((a, b) => a.start - b.start)) {
    const previous = absences.at(-1);
    if (previous && previous.end >= start) previous.end = Math.max(previous.end, end);
    else absences.push({ start, end });
  }
  if (absences.length > 128) fail(`${at} exceeds 128 combined absence intervals`);
  return { ...normalized, absences };
}

function offsetAt(now, calendar) {
  let offset = calendar?.offsetMinutes ?? 0;
  for (const transition of calendar?.transitions ?? []) {
    if (transition.at > now) break;
    offset = transition.offsetMinutes;
  }
  return offset * 60;
}

export const localSecond = (now, calendar) => ((now + offsetAt(now, calendar)) % DAY + DAY) % DAY;
export const localWeekday = (now, calendar) => {
  const day = Math.floor((now + offsetAt(now, calendar)) / DAY);
  return (day % 7 + 7) % 7;
};

export function absentDuring(calendar, start, end = undefined) {
  return calendar?.absences?.some(a => start < a.end && (end === undefined ? start >= a.start : end > a.start)) ?? false;
}

export function onDuty(now, calendar) {
  if (!calendar) return now % WEEK < 5 * DAY && now % DAY >= WORK_START && now % DAY < WORK_END;
  if (absentDuring(calendar, now)) return false;
  const local = now + offsetAt(now, calendar), week = ((local % WEEK) + WEEK) % WEEK;
  const day = Math.floor(week / DAY), minute = week % DAY / 60;
  return (calendar.shifts ?? defaultShifts).some(s => s.day === day && minute >= s.start && minute < s.end);
}

export function inReviewWindow(config, id, now) {
  const calendar = calendarFor(config, id);
  const minute = localSecond(now, calendar) / 60;
  if (!calendar?.reviewWindows) return minute >= config.reviewStart && minute < config.reviewStart + config.reviewMinutes;
  const day = localWeekday(now, calendar);
  return calendar.reviewWindows.some(w => w.day === day && minute >= w.start && minute < w.end);
}

export function nextReviewBoundary(config, calendar, now) {
  if (calendar.reviewWindows) return nextBoundary(now, { ...calendar, shifts: calendar.reviewWindows });
  const minute = localSecond(now, calendar) / 60;
  const start = config.reviewStart, end = start + config.reviewMinutes;
  return now - localSecond(now, calendar) + (minute < start ? start : minute < end ? end : start + 1440) * 60;
}

function weeklySeconds(now, shifts) {
  const weeks = Math.floor(now / WEEK), rest = now - weeks * WEEK;
  return shifts.reduce((total, shift) => {
    const start = shift.day * DAY + shift.start * 60, length = (shift.end - shift.start) * 60;
    return total + weeks * length + Math.min(length, Math.max(0, rest - start));
  }, 0);
}

// Scheduled seconds between simulation time zero and now, before absences.
export function scheduledSeconds(now, calendar) {
  if (calendar) {
    const shifts = calendar.shifts ?? defaultShifts;
    let seconds = 0, start = 0, offset = (calendar.offsetMinutes ?? 0) * 60;
    for (const transition of calendar.transitions ?? []) {
      if (transition.at >= now) break;
      seconds += weeklySeconds(transition.at + offset, shifts) - weeklySeconds(start + offset, shifts);
      start = transition.at;
      offset = transition.offsetMinutes * 60;
    }
    return seconds + weeklySeconds(now + offset, shifts) - weeklySeconds(start + offset, shifts);
  }
  const day = Math.floor(now % WEEK / DAY);
  return (Math.floor(now / WEEK) * 5 + Math.min(day, 5)) * (WORK_END - WORK_START) +
    (day < 5 ? Math.min(WORK_END - WORK_START, Math.max(0, now % DAY - WORK_START)) : 0);
}

export function availableSeconds(now, calendar) {
  let seconds = scheduledSeconds(now, calendar);
  for (const absence of calendar?.absences ?? []) {
    if (absence.start >= now) break;
    seconds -= scheduledSeconds(Math.min(now, absence.end), calendar) - scheduledSeconds(absence.start, calendar);
  }
  return seconds;
}

export function nextBoundary(now, calendar) {
  const offset = offsetAt(now, calendar), week = Math.floor((now + offset) / WEEK) * WEEK;
  let next = Infinity;
  for (const s of calendar?.shifts ?? defaultShifts) for (const minute of [s.start, s.end]) {
    let boundary = week + s.day * DAY + minute * 60 - offset;
    if (boundary <= now) boundary += WEEK;
    next = Math.min(next, boundary);
  }
  for (const transition of calendar?.transitions ?? []) if (transition.at > now) {
    next = Math.min(next, transition.at);
    break;
  }
  for (const a of calendar?.absences ?? []) {
    if (a.start > now) next = Math.min(next, a.start);
    if (a.end > now) next = Math.min(next, a.end);
  }
  return next;
}

// Weekly boundaries can be redundant (adjacent shifts or a long absence).
export function nextAvailabilityChange(now, calendar) {
  let at = now, limit = now + WEEK;
  for (;;) {
    const boundary = nextBoundary(at, calendar);
    if (!Number.isFinite(boundary)) return Infinity;
    if (boundary <= limit && onDuty(boundary - 1, calendar) !== onDuty(boundary, calendar)) return boundary;
    if (boundary < limit) { at = boundary; continue; }
    let exception = Infinity;
    for (const transition of calendar?.transitions ?? []) if (transition.at > at) {
      exception = Math.min(exception, transition.at);
      break;
    }
    for (const absence of calendar?.absences ?? []) {
      if (absence.start > at) exception = Math.min(exception, absence.start);
      if (absence.end > at) exception = Math.min(exception, absence.end);
    }
    if (!Number.isFinite(exception)) return Infinity;
    at = exception - 1;
    limit = exception + WEEK;
  }
}

export function overlapSeconds(start, end, calendars) {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || end - start > 100 * 366 * DAY ||
      !Array.isArray(calendars) || !calendars.length) fail("Invalid calendar overlap interval");
  if (calendars.length === 1) return availableSeconds(end, calendars[0]) - availableSeconds(start, calendars[0]);
  let at = start, overlap = 0;
  while (at < end) {
    let next = end, available = true;
    for (const calendar of calendars) {
      const active = onDuty(at, calendar), change = nextAvailabilityChange(at, calendar);
      if (!active && !Number.isFinite(change)) return overlap;
      available &&= active;
      next = Math.min(next, change);
    }
    if (available) overlap += next - at;
    at = next;
  }
  return overlap;
}

export function calendarObservation(config, id, now) {
  const calendar = calendarFor(config, id), active = onDuty(now, calendar);
  const next = nextAvailabilityChange(now, calendar);
  const start = active ? now : next;
  const end = Number.isFinite(start) ? nextAvailabilityChange(start, calendar) : Infinity;
  return { weekday: localWeekday(now, calendar), minute: Math.floor(localSecond(now, calendar) / 60),
    available: active, nextAvailableMinutes: Number.isFinite(start) ? Math.ceil((start - now) / 60) : null,
    availableMinutes: Number.isFinite(end) ? Math.floor((end - start) / 60) : null };
}
