import { fail } from "../util.js";

export const HOUR = 3600, DAY = 24 * HOUR, WEEK = 7 * DAY;

// Simulation time starts at midnight on Monday; intervals are half-open.
export const WORK_START = 9 * HOUR, WORK_END = 17 * HOUR;

const defaultShifts = Array.from({ length: 5 }, (_, day) => ({ day, start: 540, end: 1020 }));

export function validateCalendar(calendar, at) {
  if (!calendar || typeof calendar !== "object" || Array.isArray(calendar) ||
      Object.keys(calendar).some(key => !["shifts", "absences"].includes(key))) fail(`${at} must contain shifts or absences`);
  const shifts = calendar.shifts ?? defaultShifts;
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
  const absences = calendar.absences ?? [];
  if (!Array.isArray(absences) || absences.length > 128) fail(`${at}.absences must contain at most 128 intervals`);
  for (let i = 0; i < absences.length; i++) {
    const a = absences[i];
    if (!a || typeof a !== "object" || Array.isArray(a) ||
        Object.keys(a).some(key => !["start", "end"].includes(key)) ||
        !Number.isSafeInteger(a.start) || !Number.isSafeInteger(a.end) ||
        a.start < 0 || a.start >= a.end || i && a.start < absences[i - 1].end)
      fail(`Invalid or overlapping ${at} absence`);
  }
}

export function onDuty(now, calendar) {
  if (!calendar) return now % WEEK < 5 * DAY && now % DAY >= WORK_START && now % DAY < WORK_END;
  if (calendar.absences?.some(a => now >= a.start && now < a.end)) return false;
  const day = Math.floor(now % WEEK / DAY), minute = now % DAY / 60;
  return (calendar.shifts ?? defaultShifts).some(s => s.day === day && minute >= s.start && minute < s.end);
}

function weeklySeconds(now, shifts) {
  const weeks = Math.floor(now / WEEK), rest = now % WEEK;
  return shifts.reduce((total, shift) => {
    const start = shift.day * DAY + shift.start * 60, length = (shift.end - shift.start) * 60;
    return total + weeks * length + Math.min(length, Math.max(0, rest - start));
  }, 0);
}

// Scheduled seconds between simulation time zero and now, before absences.
export function scheduledSeconds(now, calendar) {
  if (calendar) return weeklySeconds(now, calendar.shifts ?? defaultShifts);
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
  const week = Math.floor(now / WEEK) * WEEK;
  let next = Infinity;
  for (const s of calendar?.shifts ?? defaultShifts) for (const minute of [s.start, s.end]) {
    let boundary = week + s.day * DAY + minute * 60;
    if (boundary <= now) boundary += WEEK;
    next = Math.min(next, boundary);
  }
  for (const a of calendar?.absences ?? []) {
    if (a.start > now) next = Math.min(next, a.start);
    if (a.end > now) next = Math.min(next, a.end);
  }
  return next;
}
