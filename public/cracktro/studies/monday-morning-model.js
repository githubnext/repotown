const week = 168, warmup = 2 * week;
const shifts = (days, start, end) => days.map(day => ({ day, start, end }));
const schedules = {
  window: { mode: "window" },
  outside: { mode: "outside" },
  "review-capacity": { mode: "review-capacity" },
  weekend: { mode: "window", calendar: { shifts: shifts([5, 6], 0, 1440) } },
  cutoff: { mode: "window", calendar: { shifts: [...shifts([0, 1, 2, 3], 0, 1440), ...shifts([4], 0, 900)] } },
};

export function scenario(seed, policy, { weekendPortfolio, random }) {
  if (!Object.hasOwn(schedules, policy) &&
      !["continuous", "human", "short", "screen", "relay", "distributed", "holiday", "incident", "rest"].includes(policy))
    throw new Error(`Unknown Monday policy: ${policy}`);
  const input = weekendPortfolio(seed, schedules[policy]);
  input.organizations[0].credits = 12 * 27;
  for (const actor of input.actors) {
    if (!["sam", "bea"].includes(actor.id)) continue;
    actor.compensatoryHours = policy === "rest" ? 1 : 0;
    if (policy === "short") actor.workCalendar = { shifts: shifts([0, 1, 2, 3], 540, 1020) };
    if (policy === "holiday") actor.workCalendar = { absences: [
      { start: "2027-01-25T00:00:00Z", end: "2027-02-01T00:00:00Z" },
    ] };
    if (actor.id === "bea" && ["relay", "distributed"].includes(policy))
      actor.workCalendar = { offsetMinutes: policy === "relay" ? 480 : 240 };
  }
  const faults = random(`${seed}:build`);
  input.work = [];
  input.objectives = [];
  for (let i = 0; i < 12; i++) {
    const tape = weekendPortfolio(i ? `${seed}:${i}` : seed);
    for (const item of tape.work) {
      if (item.incident) {
        if (!["incident", "rest"].includes(policy)) continue;
        if (i % 2) {
          item.actor = "bea";
          item.reviewers = ["sam"];
          item.onCall = "secondary";
          item.secondaryOnCall = "primary";
        }
      }
      item.id = `${i}-${item.id}`;
      item.at = i * week + (item.at ?? 0);
      if (item.actions) {
        item.files[0].build = faults() >= .05;
        if (policy === "human") {
          item.actor = "lee";
          item.credits = 0;
        }
        if (policy === "screen") item.actions.jobs = [{ id: "test", steps: ["checkout", "setup-node", "install", "build", "test"] }];
        input.objectives.push({ id: `value-${item.id}`, needs: [item.id], value: 1 });
      }
      input.work.push(item);
    }
  }
  return input;
}

const open = w => !["scheduled", "done", "failed"].includes(w.phase);
const count = (state, predicate) => state.work.filter(predicate).length;
function totals(state) {
  const humans = new Set(state.config.actors.filter(a => !a.kind).map(a => a.id));
  const sum = field => state.actors.reduce((n, a) => n + (humans.has(a.id) ? a[field] ?? 0 : 0), 0);
  return {
    merges: state.delivered.length,
    escaped: count(state, w => w.actions && w.phase === "done" && !w.files[0].build),
    failed: count(state, w => w.phase === "failed"),
    credits: state.pools[0].spent, humanHours: sum("spent"), overtime: sum("afterHours"),
    recovery: sum("compensatoryTaken"), switches: sum("lost"),
  };
}

export function trial(world, { HOUR, simulationStart, normalizeCalendar, availableSeconds }) {
  let baseline, initial = 0;
  const mondays = [];
  function step() {
    if (world.time === warmup) {
      const state = world.snapshot();
      baseline = totals(state);
      initial = count(state, open);
      mondays.length = 0;
    }
    world.step();
    if (world.time % week === 65) mondays.push(world.report().awaitingReview);
  }
  function read() {
    const state = world.snapshot(), result = totals(state);
    if (baseline) for (const key of Object.keys(result)) result[key] -= baseline[key];
    const start = simulationStart(state.config);
    const calendars = new Map(state.config.actors.map(a => [a.id, normalizeCalendar(a.workCalendar ?? {}, a.id)]));
    const checked = new Map();
    let reviews = 0, elapsed = 0, working = 0;
    for (const e of state.events) {
      if (e.type === "ci") checked.set(e.work, e.time + 1);
      if (e.type !== "approve" || baseline && e.time < warmup) continue;
      const ready = checked.get(e.work);
      if (ready == null) continue;
      const at = hour => availableSeconds(start + hour * HOUR, calendars.get(e.actor));
      reviews++;
      elapsed += e.time + 1 - ready;
      working += (at(e.time + 1) - at(ready)) / HOUR;
    }
    const pending = count(state, open);
    return { ...result, reviews, elapsed, working, pending, growth: pending - initial,
      monday: mondays.length ? mondays.reduce((a, b) => a + b, 0) / mondays.length : 0,
      mondays: [...mondays], review: count(state, w => w.phase === "review"),
      queued: count(state, w => w.phase === "queued"),
      due: state.actors.reduce((n, a) => n + (a.compensatoryDue ?? 0), 0) };
  }
  return { step, read };
}
