import { eventUniform, seedFor } from "../../public/forecast/sampling.js";
import { counts, group, mean, ratio, sum } from "../policy/statistics.mjs";
import { asOf, classes } from "./receipts.mjs";
import { digest } from "./enterprise-validation.mjs";

const unique = xs => [...new Set(xs)];
const without = (xs, x) => xs.filter(v => v !== x);
const append = (xs, x) => { if (x && !xs.includes(x)) xs.push(x); };
const jobs = ["workflow", "job", "check"];
const work = ["external", "issue", "pull", "maintenance", "incident", "remediation"];
const all = Object.values(classes).flat();
export const latent = ["attention", "availability", "remaining", "coordination", "missingLinks", "unrecordedWork"];

export function boundary(question = "enterprise") {
  const injected = { review: ["open"], actions: ["submit"], automation: ["arrive"], enterprise: ["arrive"] }[question];
  if (!Array.isArray(injected)) throw Error("Unknown study question");
  return { question, initialization: all, injected, fixed: classes.environment,
    simulated: [...classes.demand, ...classes.decisions].filter(t => !injected.includes(t)),
    protected: classes.decisions, latent, affectedBy: question === "review" ? ["authoring", "staffing"] :
      question === "actions" ? ["workflows", "retries"] : ["intake"] };
}

export function partitions(store, origin, end, plan, intervention = []) {
  const { initialization, injected, fixed, simulated, protected: outcomes } = plan;
  const roles = [...injected, ...fixed, ...simulated];
  if (!(end > origin) || !injected.length || !outcomes.length || unique(roles).length !== roles.length || roles.length !== all.length ||
      !injected.every(k => classes.demand.includes(k)) || !fixed.every(k => classes.environment.includes(k)) ||
      !outcomes.every(k => simulated.includes(k)) || !outcomes.includes(plan.question === "actions" ? "finish" : "complete") ||
      ![...roles, ...initialization].every(k => all.includes(k)) ||
      !plan.latent.every(k => latent.includes(k))) throw Error("Ambiguous or unsafe simulation boundary");
  const prefix = asOf(store, origin);
  prefix.events = prefix.events.filter(e => initialization.includes(e.type));
  // A future environment revision is admissible only if announced before T.
  const schedule = asOf(store, end, origin).events.filter(e => e.at >= origin && fixed.includes(e.type));
  const seen = new Set(prefix.events.map(e => e.objects[0].id));
  const incoming = [];
  // Never join a submission to its later jobs, reviewer, final metadata or conclusion.
  const demand = asOf({ ...store, events: store.events.filter(e => injected.includes(e.type)) }, end);
  for (const e of demand.events) {
    const { id, kind } = e.objects[0];
    if (e.at < origin || !injected.includes(e.type) || e.type === "submit" && kind !== "workflow" ||
        ["maintenance", "remediation"].includes(kind)) continue;
    if (seen.has(id)) throw Error("Repeated or pre-existing demand");
    seen.add(id);
    incoming.push({ id, repo: e.repo, at: e.at, kind, type: e.type, ...(e.type === "submit" && e.labels && { labels: e.labels }) });
  }
  const feedback = intervention.filter(k => plan.affectedBy.includes(k));
  return { prefix, incoming, schedule, feedback, fingerprints: { history: digest(prefix.events),
    observation: digest([prefix.conflicts, prefix.coverage]), demand: digest(incoming), environment: digest(schedule),
    boundary: digest(plan) } };
}

function empty() {
  return { items: {}, people: {}, resources: {}, policies: {}, inventory: {}, repositories: [],
    collaboration: [], ownership: [], dependencies: [], executions: [], anomalies: [] };
}

function reduce(state, e) {
  const { at, type, actor, target, repo, objects } = e;
  const { id, kind } = objects[0];
  append(state.repositories, repo);
  const person = key => state.people[key] ??= { id: key, teams: [], responsibilities: [], active: null,
    activity: [], reviews: [], calendar: null, kind: "unknown" };
  if (actor) {
    const p = person(actor);
    if (e.actorType) p.kind = e.actorType;
    if (["join", "leave"].includes(type)) {
      if (type === "join") append(p.teams, e.team);
      else p.teams = without(p.teams, e.team);
      p.active = type === "join" || p.teams.length > 0;
      p[type] = at;
    } else if (type === "calendar") p.calendar = e.calendar;
    else if (type === "responsible") {
      append(p.responsibilities, repo);
      state.ownership.push({ at, actor, repo });
    } else if (["open", "arrive", "work", "comment", "commit", "approve", "changes", "automate", "maintain"].includes(type))
      p.activity.push({ at, type, repo, id, confidence: e.confidence });
  }
  if (target) person(target);
  if (type === "capacity") state.resources[id] = { id, at, capacity: e.capacity,
    labels: e.labels ?? state.resources[id]?.labels ?? [], busy: e.busy ?? null };
  if (type === "policy") state.policies[repo] = { at, approvals: e.approvals };
  const assetId = objects.find(o => o.kind === "automation")?.id;
  if (assetId) {
    const asset = state.inventory[assetId] ??= { id: assetId, repo, runs: [], maintenance: [], installed: null };
    asset.history ??= [];
    if (kind === "automation") {
      if (type === "install") asset.created ??= at;
      for (const k of ["owner", "pins", "assetKind", "debt", "documentation", "maintenanceHours", "configuration", "implementation"])
        if (e[k] != null) asset[k] = e[k];
      if (e.runs != null) asset.usage = e.runs;
      if (e.failures != null) asset.failures = e.failures;
      asset.history.push({ at, type, debt: e.debt ?? null, pins: e.pins ?? null });
    }
    if (type === "finish" && kind === "workflow" || type === "automate" && kind === "automation") {
      if (type === "finish") asset.runs.push(at);
      asset.usage = (asset.usage ?? 0) + 1;
      if (["failure", "timed_out"].includes(e.result)) asset.failures = (asset.failures ?? 0) + 1;
      if (kind === "workflow") asset.history.push({ at, type, result: e.result ?? null });
    }
    if (e.cost != null) asset.cost = (asset.cost ?? 0) + e.cost;
  }
  if (["install", "remove", "automate", "maintain"].includes(type)) {
    const key = assetId ?? id;
    const asset = state.inventory[key] ??= { id: key, repo, runs: [], maintenance: [], installed: null };
    if (type === "automate") asset.runs.push(at);
    else if (type === "maintain") asset.maintenance.push({ at, cost: e.cost ?? null });
    else asset.installed = type === "install";
  }
  if (["session", "shutdown"].includes(type)) {
    state.executions.push({ id, at, type, workflow: objects.find(o => o.kind === "workflow")?.id ?? null });
  }
  if (![...work, ...jobs].includes(kind)) return;
  const item = state.items[id] ??= { id, kind, repo, first: at, created: null, started: null, ended: null,
    phase: "unknown", approvals: [], changes: [], requested: [], assignees: [], needs: [], links: [],
    missing: [], priority: null, author: null, result: null, service: 0 };
  for (const link of objects.slice(1)) if (link.kind !== "actor") append(item.links, link.id);
  item.missing = unique([...item.missing, ...e.missing ?? []]);
  if (item.ended !== null && !["reopen", "complete", "priority"].includes(type)) {
    state.anomalies.push(e.id);
    return;
  }
  if (classes.demand.includes(type)) {
    if (item.created !== null) { state.anomalies.push(e.id); return; }
    item.created = at - (e.elapsed ?? 0);
    item.author = actor;
    item.priority = e.priority ?? null;
    item.labels = e.labels ?? [];
    item.phase = type === "submit" ? "queued" : type === "open" ? "review" : "ready";
  }
  if (type === "reopen") { item.ended = null; item.result = null; item.phase = kind === "pull" ? "review" : "ready"; }
  if (type === "priority") item.priority = e.priority;
  if (type === "assign") append(item.assignees, target);
  if (type === "unassign") item.assignees = without(item.assignees, target);
  if (type === "request") append(item.requested, target);
  if (type === "withdraw") item.requested = without(item.requested, target);
  if (["approve", "changes", "dismiss"].includes(type)) {
    const review = objects.find(o => o.kind === "review")?.id;
    const votes = item.votes ??= {};
    const reviewer = type === "dismiss" ? target ?? votes[review] : actor;
    if (review && type !== "dismiss" && reviewer) {
      for (const [key, prior] of Object.entries(votes)) if (prior === reviewer) delete votes[key];
      votes[review] = reviewer;
    }
    item.approvals = without(item.approvals, reviewer);
    item.changes = without(item.changes, reviewer);
    if (reviewer && reviewer !== item.author && type !== "dismiss") {
      append(type === "approve" ? item.approvals : item.changes, reviewer);
      item.requested = without(item.requested, reviewer);
      const p = person(reviewer);
      if (item.created != null) p.reviews.push(at - item.created);
      if (item.author) state.collaboration.push({ at, repo, actor: reviewer, author: item.author,
        teams: [p.teams.slice(), person(item.author).teams.slice()] });
    }
    item.phase = item.changes.length ? "changes" : "review";
  }
  if (type === "invalidate") { item.approvals = []; item.phase = "ready"; }
  if (type === "commit") item.commit = objects.find(o => o.kind === "commit")?.id ?? null;
  if (type === "automate") item.automated = true;
  if (type === "work") { item.phase = "ready"; item.service++; append(item.assignees, actor); }
  if (["depend", "unlink"].includes(type)) for (const link of objects.slice(1).filter(o => o.kind !== "actor")) {
    if (type === "depend") append(item.needs, link.id);
    else item.needs = without(item.needs, link.id);
    state.dependencies.push({ at, type, from: id, to: link.id });
  }
  if (type === "block") item.phase = "blocked";
  if (type === "unblock") item.phase = jobs.includes(kind) ? "queued" : kind === "pull" ? "review" : "ready";
  if (type === "start") {
    if (item.started != null) { state.anomalies.push(e.id); return; }
    item.phase = "running";
    item.started = at - (e.elapsed ?? 0);
    item.entry = e.elapsed ?? 0;
    item.runner = e.runner ?? null;
    if (e.labels) item.labels = e.labels;
  }
  if (["finish", "cancel", "abandon", "complete", "recover"].includes(type)) {
    item.ended = at;
    item.phase = type;
    item.result = e.result ?? (type === "cancel" ? "cancelled" : null);
    if (jobs.includes(kind)) state.executions.push({ id, at, result: item.result, started: item.started });
    if (jobs.includes(kind)) for (const link of item.links) {
      const peer = state.items[link];
      if (!peer || !work.includes(peer.kind) || peer.ended != null) continue;
      if (item.result === "success") peer.phase = "review";
      else if (["failure", "timed_out", "cancelled"].includes(item.result)) peer.failedCheck = true;
    }
  }
}

export function reconstruct(prefix, snapshots = [], every = 256) {
  if (!Number.isSafeInteger(every) || every < 1) throw Error("Invalid checkpoint interval");
  const { events, until } = prefix;
  // An insertion, correction or retraction invalidates every affected suffix.
  const base = snapshots.findLast(s => s.count <= events.length && digest(events.slice(0, s.count)) === s.prefix &&
    digest(s.state) === s.fingerprint);
  const state = base ? structuredClone(base.state) : empty();
  for (let i = base?.count ?? 0; i < events.length; i++) {
    reduce(state, events[i]);
    if ((i + 1) % every === 0) snapshots.push({ count: i + 1, prefix: digest(events.slice(0, i + 1)),
      fingerprint: digest(state), state: structuredClone(state) });
  }
  const items = Object.values(state.items);
  const open = items.filter(i => i.ended === null);
  for (const i of open) {
    i.age = i.created == null ? null : until - i.created;
    i.outstanding = i.needs.filter(k => !["complete", "recover"].includes(state.items[k]?.phase) &&
      !(state.items[k]?.phase === "finish" && state.items[k].result === "success"));
    if (jobs.includes(i.kind)) i.eligible = Object.values(state.resources).filter(r =>
      r.capacity > 0 && (i.labels ?? []).every(l => r.labels.includes(l))).map(r => r.id);
  }
  for (const r of Object.values(state.resources)) {
    const running = open.filter(i => i.runner === r.id && i.phase === "running");
    r.occupancy = Math.max(Number(r.busy), running.length);
    r.unattributed = r.occupancy - running.length;
    r.contenders = open.filter(i => i.phase === "queued" && i.eligible.includes(r.id)).length;
  }
  return { ...state, origin: until, conflicts: prefix.conflicts, coverage: prefix.coverage, open };
}

// Delayed-entry product limit, conditional on having survived elapsed. The
// unresolved mass is not redistributed over observed failures or successes.
export function residual(samples, elapsed) {
  if (elapsed < 0 || !Number.isFinite(elapsed) || samples.some(s => !Number.isFinite(s.exit) ||
      !Number.isFinite(s.entry) || s.entry < 0 || s.exit < s.entry)) throw Error("Invalid lifetime history");
  const distribution = [];
  let tail = 1;
  const times = unique(samples.filter(s => s.cause && s.exit > elapsed).map(s => s.exit)).sort((a, b) => a - b);
  for (const t of times) {
    const risk = samples.filter(s => s.entry <= t && s.exit >= t).length;
    const exits = samples.filter(s => s.exit === t && s.cause);
    for (const [cause, n] of Object.entries(counts(exits.map(s => s.cause))))
      distribution.push({ remaining: t - elapsed, cause, mass: tail * n / risk });
    tail *= 1 - exits.length / risk;
  }
  return { elapsed, distribution, tail, provenance: distribution.length ? "inferred" : "unavailable",
    n: samples.length, censored: samples.filter(s => !s.cause).length, truncated: samples.filter(s => s.entry > 0).length };
}

export function population(state) {
  const contributors = Object.values(state.people).map(p => {
    const seen = p.activity.filter(a => a.confidence > 0);
    const repos = counts(seen.map(a => a.repo)), roles = counts(seen.map(a => a.type));
    const hours = unique(seen.map(a => (Math.floor(a.at) % 24 + 24) % 24));
    const gaps = seen.slice(1).map((a, i) => a.at - seen[i].at);
    const reviews = seen.filter(a => ["approve", "changes"].includes(a.type));
    const peers = state.collaboration.filter(e => e.actor === p.id);
    const known = peers.filter(e => e.teams.every(t => t.length));
    return { id: p.id, kind: p.kind, teams: p.teams, active: p.active, roles, repos,
      responsibilities: p.responsibilities, eligible: unique([...p.responsibilities, ...reviews.map(a => a.repo)]),
      specialization: seen.length ? sum(Object.values(repos).map(n => (n / seen.length) ** 2)) : null,
      calendar: p.calendar, hours, gaps, firstSeen: seen[0]?.at ?? null, lastSeen: seen.at(-1)?.at ?? null,
      joined: p.join ?? null, departed: p.leave ?? null, responses: p.reviews,
      crossTeam: ratio(known.filter(e => !e.teams[0].some(t => e.teams[1].includes(t))).length, known.length),
      participation: ratio(reviews.length, seen.length),
      concurrency: Object.values(group(seen, a => Math.floor(a.at / 24), xs => unique(xs.map(a => a.id)).length)),
      interruptions: seen.filter((a, i) => i && seen[i - 1].id !== a.id && gaps[i - 1] <= 1).length };
  });
  return { contributors, roles: counts(contributors.map(c => c.kind)),
    shared: contributors.filter(c => Object.keys(c.repos).length > 1).length,
    collaboration: state.collaboration, ownership: state.ownership, dependencies: state.dependencies };
}

export function ensemble(state, size, seed, synthetic = false) {
  if (!Number.isSafeInteger(size) || size < 1) throw Error("Invalid ensemble size");
  const profiles = population(state);
  const samples = Object.values(state.items).filter(i => i.started != null && jobs.includes(i.kind));
  const effort = Object.values(state.items).filter(i => i.service > 0 && work.includes(i.kind));
  const lifetime = new Map();
  for (const i of state.open) {
    if (jobs.includes(i.kind) && ["queued", "running"].includes(i.phase)) {
      const law = residual(samples.filter(j => j.kind === i.kind).map(j => ({
        entry: j.entry, exit: (j.ended ?? state.origin) - j.started,
        cause: j.ended == null ? null : j.result ?? "unknown" })), i.started == null ? 0 : state.origin - i.started);
      lifetime.set(i.id, { ...law, unit: "elapsed hours" });
    } else if (i.phase === "ready") {
      // Use only explicit service slots, not commits, comments or time between events.
      const law = residual(effort.filter(j => j.kind === i.kind).map(j => ({
        entry: 0, exit: j.service, cause: j.ended != null || j.phase === "review" ? j.phase : null })), i.service);
      lifetime.set(i.id, { ...law, unit: "observed service slots" });
    }
  }
  const resources = Object.values(state.resources);
  const capacity = resources.length ? sum(resources.map(r => r.capacity)) : null;
  const draws = Array.from({ length: size }, (_, index) => {
    const u = (...address) => eventUniform(seed, "initial", index, ...address);
    const people = profiles.contributors.filter(p => p.active !== false);
    // Resample complete profiles within role/team strata, never independent marginals.
    const actors = people.map((p, i) => {
      const pool = people.filter(q => q.kind === p.kind && q.teams.join() === p.teams.join());
      const q = synthetic ? pool[Math.floor(u("profile", i) * pool.length)] : p;
      const calendar = q.calendar ?? Array.from({ length: 24 }, (_, h) =>
        u("available", p.id, h) < (q.hours.includes(h) ? .85 : .35));
      return { ...q, id: p.id, calendar, calendarSource: q.calendar ? "observed" : q.hours.length ? "inferred" : "assumed" };
    });
    const items = state.open.map(i => {
      const law = lifetime.get(i.id);
      let x = u("service", i.id);
      const draw = law?.distribution.find(d => (x -= d.mass) < 0);
      const assigned = i.kind === "pull" ? i.author ?? i.assignees[0] : i.assignees[0];
      const pool = actors.filter(p => Object.hasOwn(p.repos, i.repo) && p.kind === "person");
      const pending = i.outstanding.slice();
      if (i.missing.includes("dependency") && u("dependency", i.id) < .5) pending.push("unobserved");
      return { ...i, outstanding: pending, assigned: assigned ?? pool[Math.floor(u("assign", i.id) * pool.length)]?.id ?? null,
        assignmentSource: assigned ? "observed" : pool.length ? "assumed" : "unavailable",
        remaining: draw ? Math.ceil(draw.remaining) : 1 + Math.floor(u("tail", i.id) * 4),
        remainingSource: draw ? "inferred" : "assumed", cause: jobs.includes(i.kind) ? draw?.cause ?? null : null };
    });
    const ids = new Map(actors.map((a, i) => [a.id, `resident-${i}`]));
    const replace = id => synthetic ? ids.get(id) ?? null : id;
    return { version: 1, seed: seedFor(seed, index), origin: state.origin, repos: state.repositories, capacity,
      ...(synthetic && { actorMap: Object.fromEntries(ids) }),
      resources: resources.map(r => ({ ...r, release: r.unattributed ? 1 + Math.floor(u("busy", r.id) * 4) : 0 })),
      policies: state.policies, automation: Object.values(state.inventory).filter(a => a.installed === true).map(a => a.repo),
      actors: actors.map(a => ({ ...a, id: replace(a.id) })), items: items.map(i => ({ ...i, assigned: replace(i.assigned),
        author: replace(i.author), assignees: i.assignees.map(replace).filter(Boolean),
        votes: Object.fromEntries(Object.entries(i.votes ?? {}).map(([id, actor]) => [id, replace(actor)])),
        approvals: i.approvals.map(replace).filter(Boolean), changes: i.changes.map(replace).filter(Boolean),
        requested: i.requested.map(replace).filter(Boolean) })) };
  });
  return { profiles, draws, lifetime: Object.fromEntries(lifetime), provenance: {
    observed: "Timestamped facts and calendars only", inferred: "Delayed-entry competing risks; public activity windows",
    assumed: "Residual tail and unmatched busy lease uniform 1–4 slots; missing dependency Bernoulli(.5); available hour Bernoulli(.85 seen, .35 unseen); uniform local assignment",
    unavailable: ["private coordination", "unrecorded work", "individual attention", "unobserved inactivity"] },
  meanRemaining: mean(draws.map(d => sum(d.items.map(i => i.remaining)))) };
}
