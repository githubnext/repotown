import { absentDuring, availableSeconds, calendarFor, hasCalendarConfig, HOUR, localSecond, localWeekday, normalizeCalendar, scheduledSeconds, simulationStart, WORK_END, WORK_START } from "./playbooks/calendar.js";
import { settings } from "./playbooks/settings.js";
import { fail } from "./util.js";

const human = actor => !["app", "agent"].includes(actor.kind);
const clockFields = input => Object.fromEntries(["startSecond", "startDate"].filter(key => key in input).map(key => [key, input[key]]));
const hasClock = input => "startSecond" in input || "startDate" in input;
const defaultShifts = Array.from({ length: 5 }, (_, day) => ({ day, start: WORK_START / 60, end: WORK_END / 60 }));
const signature = calendar => JSON.stringify({
  shifts: [...calendar?.shifts ?? defaultShifts].sort((a, b) => a.day - b.day || a.start - b.start)
    .map(({ day, start, end }) => [day, start, end]),
  reviewWindows: calendar?.reviewWindows?.map(({ day, start, end }) => [day, start, end]),
  offset: calendar?.offsetMinutes ?? 0,
  transitions: (calendar?.transitions ?? []).map(({ at, offsetMinutes }) => [at, offsetMinutes]),
  absences: (calendar?.absences ?? []).map(({ start, end }) => [start, end]),
});

// A portfolio slot is one hour. All native towns and portfolio work must use
// the same instant and one effective calendar for each resident.
export function portfolioCalendars(config) {
  const native = config.repositories.filter(repo => repo.town);
  const actors = new Map(config.actors.map(actor => [actor.id, actor]));
  const nativeSettings = native.map(repo => ({ repo, config: settings(repo.town.simulation) }));
  const enabled = hasClock(config) || "closures" in config || config.repositories.some(r => "releaseCalendar" in r) ||
    config.actors.some(actor => "workCalendar" in actor || "automationSchedule" in actor || "compensatoryHours" in actor) ||
    nativeSettings.some(row => hasCalendarConfig(row.config));
  if (!enabled) return null;

  const source = hasClock(config) ? config : native.find(repo => hasClock(repo.town.simulation ?? {}))?.town.simulation ?? {};
  const clock = clockFields(source), start = simulationStart(settings(clock));
  const calendars = new Map(), automation = new Map(), releases = new Map();
  for (const repo of config.repositories) if ("releaseCalendar" in repo)
    releases.set(repo.id, normalizeCalendar(repo.releaseCalendar, `portfolio.repositories.${repo.id}.releaseCalendar`));
  for (const actor of config.actors) {
    if ("compensatoryHours" in actor && (!human(actor) || !Number.isSafeInteger(actor.compensatoryHours) ||
        actor.compensatoryHours < 0)) fail(`Invalid compensatoryHours for ${actor.id}`);
    if ("automationSchedule" in actor) {
      const policy = actor.automationSchedule, at = `portfolio.actors.${actor.id}.automationSchedule`;
      if (human(actor) || !policy || !["window", "outside", "review-capacity"].includes(policy.mode) ||
          Object.keys(policy).some(key => !["mode", "calendar"].includes(key)) ||
          policy.mode === "review-capacity" && "calendar" in policy) fail(`Invalid ${at}`);
      automation.set(actor.id, { mode: policy.mode,
        calendar: "calendar" in policy ? normalizeCalendar(policy.calendar, `${at}.calendar`) : undefined });
    }
    if (!Object.hasOwn(actor, "workCalendar")) continue;
    if (!human(actor)) fail(`Automation cannot have a human workCalendar: ${actor.id}`);
    calendars.set(actor.id, normalizeCalendar(actor.workCalendar, `portfolio.actors.${actor.id}.workCalendar`));
  }
  for (const { repo, config: local } of nativeSettings) {
    if (hasClock(repo.town.simulation ?? {}) && simulationStart(local) !== start)
      fail(`Native town ${repo.id} has a different portfolio clock`);
    for (const id of repo.town.residents) {
      const actor = actors.get(id);
      if (Object.hasOwn(actor, "workCalendar")) continue;
      const calendar = calendarFor(local, id);
      if (calendars.has(id) && signature(calendars.get(id)) !== signature(calendar))
        fail(`Conflicting calendars for portfolio resident ${id}; configure its workCalendar`);
      calendars.set(id, calendar);
    }
  }
  for (const actor of config.actors) if (human(actor) && !calendars.has(actor.id)) calendars.set(actor.id, undefined);
  if ("closures" in config) {
    const closures = normalizeCalendar({ absences: config.closures }, "portfolio.closures").absences;
    for (const [id, calendar] of calendars)
      calendars.set(id, normalizeCalendar(calendar ?? {}, `portfolio.actors.${id}.workCalendar`, closures));
  }
  return { start, clock, calendars, automation, releases };
}

export function rosterAvailable(actor, disruptions, time) {
  return actor.employed !== false && !(disruptions.get(actor.id) > time) &&
    (!actor.calendar || actor.calendar[time % actor.calendar.length]);
}

function slotSeconds(clock, calendar, time) {
  const start = clock.start + time * HOUR;
  return availableSeconds(start + HOUR, calendar) - availableSeconds(start, calendar);
}

export function releaseAvailable(clock, repo, time) {
  const calendar = clock?.releases.get(repo);
  return !calendar || slotSeconds(clock, calendar, time) === HOUR;
}

export function slotAvailable(clock, id, time) {
  if (!clock) return true;
  const policy = clock.automation.get(id);
  if (!clock.calendars.has(id) && (!policy || policy.mode === "review-capacity")) return true;
  const seconds = slotSeconds(clock, policy ? policy.calendar : clock.calendars.get(id), time);
  return seconds === (policy?.mode === "outside" ? 0 : HOUR);
}

export function emergencyAvailable(clock, id, time) {
  if (!clock) return true;
  const start = clock.start + time * HOUR;
  return clock.calendars.has(id) && !absentDuring(clock.calendars.get(id), start, start + HOUR);
}

// A forecast, not a reservation. Only project already-earned rest and
// existing disruptions; future dispatches can still change this picture.
export function portfolioStaffing({ config, time, actors, disruptions }, members) {
  const clock = portfolioCalendars(config);
  if (!clock) fail("Staffing forecasts require an hourly portfolio calendar");
  const now = clock.start + time * HOUR, blocked = new Map(disruptions);
  const population = new Map(actors.map(actor => [actor.id, actor]));
  const selected = new Set(members);
  const people = [];
  for (const actor of config.actors) {
    const { id } = actor;
    if (!selected.has(id) || !human(actor) || actor.employed === false) continue;
    const calendar = clock.calendars.get(id);
    let due = population.get(id).compensatoryDue ?? 0;
    const hours = Array.from({ length: 168 }, (_, i) => {
      const slot = time + i, at = now + i * HOUR;
      if (!rosterAvailable(actor, blocked, slot)) return "unavailable";
      if (absentDuring(calendar, at, at + HOUR)) return "absent";
      if (!slotAvailable(clock, id, slot)) return "off";
      if (due) { due--; return "rest"; }
      return "available";
    });
    const elapsed = measure => (measure(now, calendar) - measure(clock.start, calendar)) / HOUR;
    people.push({ id, hours, weekday: localWeekday(now, calendar), minute: Math.floor(localSecond(now, calendar) / 60),
      scheduled: elapsed(scheduledSeconds), available: elapsed(availableSeconds) });
  }
  const coverage = Array.from({ length: 168 }, (_, i) => people.filter(p => p.hours[i] === "available").length);
  return { now, people, coverage };
}

export function calendarTown(repo, calendar) {
  if (!calendar) return repo;
  const simulation = repo.town.simulation ?? {}, developers = { ...simulation.developers };
  for (const id of repo.town.residents) {
    const profile = calendar.calendars.get(id);
    if (profile != null) developers[id] = { ...developers[id], calendar: profile };
  }
  return { ...repo, town: { ...repo.town,
    simulation: { ...simulation, ...(!hasClock(simulation) && calendar.clock), developers } } };
}
