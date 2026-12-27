import { calendarFor, hasCalendarConfig, normalizeCalendar, simulationStart, WORK_END, WORK_START } from "./playbooks/calendar.js";
import { settings } from "./playbooks/settings.js";
import { fail } from "./util.js";

const human = actor => !["app", "agent"].includes(actor.kind);
const clockFields = input => Object.fromEntries(["startSecond", "startDate"].filter(key => key in input).map(key => [key, input[key]]));
const hasClock = input => "startSecond" in input || "startDate" in input;
const defaultShifts = Array.from({ length: 5 }, (_, day) => ({ day, start: WORK_START / 60, end: WORK_END / 60 }));
const signature = calendar => JSON.stringify({
  shifts: [...calendar?.shifts ?? defaultShifts].sort((a, b) => a.day - b.day || a.start - b.start)
    .map(({ day, start, end }) => [day, start, end]),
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
  const enabled = hasClock(config) || config.actors.some(actor => Object.hasOwn(actor, "workCalendar")) ||
    nativeSettings.some(row => hasCalendarConfig(row.config));
  if (!enabled) return null;

  const source = hasClock(config) ? config : native.find(repo => hasClock(repo.town.simulation ?? {}))?.town.simulation ?? {};
  const clock = clockFields(source), start = simulationStart(settings(clock));
  const calendars = new Map();
  for (const actor of config.actors) {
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
  return { start, clock, calendars };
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
