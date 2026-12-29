import { enterprise, WEEK } from "../../public/cracktro/studies/calibrated-enterprise-model.js";
import { demand, observe } from "./telemetry.mjs";
export { DAY, WEEK } from "../../public/cracktro/studies/calibrated-enterprise-model.js";

export const alphabet = ["arrive", "ready", "work", "automate", "start", "finish", "ci", "switch", "handoff",
  "reconstruct", "approve", "complete", "notify", "failed", "recover"];

// Restrict portfolio inputs to real controls; in particular never treat a
// held-out policy, task ID or free-form label as an estimable parameter.
export function validateControls({ parameters, fixed = {}, excludeTeam }) {
  const range = (min, max) => v => Number.isSafeInteger(v) && v >= min && v <= max;
  const controls = { base: range(1, 100), borrowed: range(0, 100), service: range(1, 96),
    shift: range(1, 12), approvals: range(0, 12), automate: v => typeof v === "boolean",
    staff: v => ["local", "pool", "pair", "matrix", "surge", "incident"].includes(v),
    strategy: v => ["priority", "dedicated", "round-robin", "deadline", "expertise", "demand", "rotation", "reputation"].includes(v) };
  if (excludeTeam && !/^team-(platform|api|web|mobile)$/.test(excludeTeam)) throw new Error("Unmapped team exclusion");
  for (const [name, p] of Object.entries({ ...parameters, ...fixed })) {
    const scoped = /^(service|shift|approvals)(Platform|Api|Web|Mobile)$/.exec(name);
    const key = scoped?.[1] ?? name;
    const values = Object.hasOwn(fixed, name) ? [p] : p.values;
    if (!Object.hasOwn(controls, key) || scoped && excludeTeam === `team-${scoped[2].toLowerCase()}` ||
        !Array.isArray(values) || !values.every(controls[key]))
      throw new Error(`Invalid portfolio control or protected input: ${name}`);
  }
}

// Only observable portfolio activity and job timestamps cross this adapter.
// In particular no future arrival, remaining work, scheduled end or RNG state.
export function project({ time, events, actions, config }) {
  const rows = [], work = new Map(config.work.map(w => [w.id, w])), finished = new Map(), activity = new Map();
  const serial = new Map();
  function add(at, type, item, attributes = {}, links = []) {
    const objects = [{ kind: "issue", id: item.id }, ...links];
    if (item.incident) objects.push({ kind: "incident", id: item.id });
    const key = JSON.stringify([item.id, type, at]);
    serial.set(key, (serial.get(key) ?? 0) + 1);
    rows.push({ id: `${key}:${serial.get(key)}`, at, type, enterprise: "synthetic", organization: "studio",
      team: `team-${item.repo}`, repo: item.repo, objects, ...attributes });
  }
  for (const [, run] of actions.runs) {
    if (run.event.kind !== "pr") continue;
    const item = work.get(run.event.work);
    for (const job of run.jobs) {
      const links = [{ kind: "pull", id: item.id }, { kind: "commit", id: run.event.sha },
        { kind: "workflow", id: run.id }, { kind: "job", id: job.key }];
      if (job.startedAt != null) add(job.startedAt, "start", item, { queue: job.startedAt - job.eligibleAt }, links);
      if (job.endedAt != null && job.startedAt != null) {
        add(job.endedAt, "finish", item, { duration: job.endedAt - job.startedAt }, links);
        finished.set(item.id, job.endedAt);
      }
    }
  }
  for (const { time: at, work: id, type, actor, target, kind } of events) {
    if (!work.has(id) || !alphabet.includes(type) || type === "ci" && kind !== "pr") continue;
    const item = work.get(id), links = [];
    const fields = { actor: actor ?? null, actorType: actor ? actor === "bot" ? "bot" : "person" : null };
    if (actor) links.push({ kind: "actor", id: actor });
    if (type === "work") {
      fields.priority = item.priority;
      if (item.maintenance) add(at, "maintain", item, { ...fields, inventory: 1, age: at, cost: 1 }, links);
    }
    if (type === "approve") {
      links.push({ kind: "review", id: `${id}:${actor}` }, { kind: "pull", id });
      fields.latency = finished.has(id) ? at - finished.get(id) : null;
      fields.workload = (activity.get(actor) ?? []).filter(t => at - t <= 4).length;
      fields.owned = Number(actor.startsWith(`${item.repo}-`));
    }
    if (actor) {
      if (!activity.has(actor)) activity.set(actor, []);
      activity.get(actor).push(at);
    }
    if (type === "notify" && work.has(target)) {
      links.push({ kind: "issue", id: target });
      fields.crossTeam = Number(item.repo !== work.get(target).repo);
    }
    add(at, type, item, fields, links);
    if (type === "complete" && item.incident) {
      const staff = config.actors.filter(a => a.calendar?.[at % a.calendar.length]).length;
      add(at, "recover", item, { duration: at + 1 - item.at, staff, onShift: Number(staff > 0) });
    }
  }
  const availability = config.actors.flatMap(a => a.calendar ? Array.from({ length: time }, (_, from) =>
    ({ resource: a.id, from, to: from + 1, capacity: Number(a.calendar[from % a.calendar.length]) })) : []);
  return { version: 1, start: 0, end: time, source: "portfolio", coverage: [...alphabet, "maintain"],
    availability, events: rows.filter(e => e.at < time).sort((a, b) => a.at - b.at) };
}

export function simulate(point, seed, end, intake = undefined) {
  const run = enterprise(seed, point, intake, end);
  for (let i = 0; i < end; i++) run.step();
  return project(run.world.snapshot());
}

export function simulator(spec, training) {
  const { boundary } = spec;
  const start = boundary.mode === "conditional" ? boundary.origin : training.start;
  if (training.start !== 0 || !Number.isSafeInteger(training.end) || !Number.isSafeInteger(start) ||
      start < 0 || training.end - start < WEEK)
    throw new Error(`Portfolio calibration requires a log from hour zero and at least ${WEEK} consecutive hours after initialization`);
  if (boundary.exogenous.length !== 1 || boundary.exogenous[0] !== "arrive" ||
      !["work", "ci", "approve", "complete"].every(t => boundary.endogenous.includes(t)))
    throw new Error("Unexpected portfolio boundary");
  if (boundary.mode === "generative") demand(null, boundary, () => true);
  else if (boundary.mode !== "conditional" || boundary.origin % spec.lens.resolution)
    throw new Error("Invalid simulation boundary");
  let intake, injected;
  if (boundary.mode === "conditional") {
    if (!training.events || !training.coverage.includes("arrive") || Object.hasOwn(spec.observables, "arrivals") ||
        boundary.origin > 0 && !training.coverage.includes("complete"))
      throw new Error("Conditional demand requires arrival events and cannot fit arrivals");
    const { initial, incoming } = demand(training, boundary, null);
    injected = incoming;
    const events = training.events;
    intake = [...initial.map(o => {
      const e = events.find(e => e.at < boundary.origin && e.objects.some(r => r.kind === "issue" && r.id === o.id));
      return { id: o.id, repo: e.repo, at: boundary.origin };
    }), ...incoming.map(e => ({ id: e.objects.find(o => o.kind === "issue").id, repo: e.repo, at: e.at }))];
  }
  return (point, seed) => {
    const log = simulate(point, seed, training.end, intake);
    log.start = intake ? boundary.origin : training.start;
    if (intake) log.events = log.events.filter(e => e.type !== "arrive");
    if (spec.excludeTeam) {
      log.events = log.events.filter(e => e.team !== spec.excludeTeam);
      log.availability = log.availability.filter(r => !r.resource.startsWith(`${spec.excludeTeam.slice(5)}-`));
    }
    const projected = observe(log, spec.lens, seed);
    if (!("events" in projected)) throw new Error("Expected portfolio event stream");
    // Injected records have already passed through the lens once.
    if (injected) projected.events = [...injected, ...projected.events].sort((a, b) => a.at - b.at);
    return projected;
  };
}
