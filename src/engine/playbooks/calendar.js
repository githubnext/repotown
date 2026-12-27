import { fail } from "../util.js";

export const HOUR = 3600, DAY = 24 * HOUR, WEEK = 7 * DAY;

// Simulation time starts at midnight on Monday; intervals are half-open.
export const WORK_START = 9 * HOUR, WORK_END = 17 * HOUR;

const defaultShifts = Array.from({ length: 5 }, (_, day) => ({ day, start: WORK_START / 60, end: WORK_END / 60 }));

export function calendarFor(config, id) {
  const person = Object.hasOwn(config.developers, id) ? config.developers[id] : undefined;
  const team = person?.team;
  return person?.calendar ?? (team && config.teamCalendars && Object.hasOwn(config.teamCalendars, team) ?
    config.teamCalendars[team] : undefined) ?? config.calendar;
}

export function validateCalendar(calendar, at) {
  if (!calendar || typeof calendar !== "object" || Array.isArray(calendar) ||
      Object.keys(calendar).some(key => !["shifts", "absences", "offsetMinutes", "transitions"].includes(key)))
    fail(`${at} contains unsupported calendar settings`);
  const offset = n => Number.isInteger(n) && n >= -840 && n <= 840;
  if ("offsetMinutes" in calendar && !offset(calendar.offsetMinutes)) fail(`Invalid ${at} offsetMinutes`);
  const transitions = calendar.transitions ?? [];
  if (!Array.isArray(transitions) || transitions.length > 512) fail(`${at}.transitions must contain at most 512 entries`);
  for (let i = 0; i < transitions.length; i++) {
    const transition = transitions[i];
    if (!transition || typeof transition !== "object" || Array.isArray(transition) ||
        Object.keys(transition).some(key => !["at", "offsetMinutes"].includes(key)) ||
        !Number.isSafeInteger(transition.at) || transition.at <= 0 ||
        i && transition.at <= transitions[i - 1].at || !offset(transition.offsetMinutes))
      fail(`Invalid ${at} time-zone transition`);
  }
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

function offsetAt(now, calendar) {
  let offset = calendar?.offsetMinutes ?? 0;
  for (const transition of calendar?.transitions ?? []) {
    if (transition.at > now) break;
    offset = transition.offsetMinutes;
  }
  return offset * 60;
}

export const localSecond = (now, calendar) => ((now + offsetAt(now, calendar)) % DAY + DAY) % DAY;

export function onDuty(now, calendar) {
  if (!calendar) return now % WEEK < 5 * DAY && now % DAY >= WORK_START && now % DAY < WORK_END;
  if (calendar.absences?.some(a => now >= a.start && now < a.end)) return false;
  const local = now + offsetAt(now, calendar), week = ((local % WEEK) + WEEK) % WEEK;
  const day = Math.floor(week / DAY), minute = week % DAY / 60;
  return (calendar.shifts ?? defaultShifts).some(s => s.day === day && minute >= s.start && minute < s.end);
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
