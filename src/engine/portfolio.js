import { governance } from "./portfolio-governance.js";
import { levelAt } from "./playbooks/flow.js";
import { runnerPool } from "./playbooks/runners.js";
import { random, fail } from "./util.js";
import { sampleRun } from "./economy.js";
import { defineActions, failedStep, workflowCI } from "./actions.js";
import { freeze } from "./playbooks/manifest.js";

const collections = { organization: "organizations", team: "teams", repository: "repositories",
  actor: "actors", work: "work", objective: "objectives", workflow: "workflows" };
const strategies = ["priority", "dedicated", "fixed", "round-robin", "deadline", "expertise", "demand", "rotation"];
const byId = rows => new Map(rows.map(row => [row.id, row]));
const compare = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const count = (n, min = 0) => Number.isSafeInteger(n) && n >= min;
const requireId = (index, id) => index.get(id) ?? fail(`Unknown portfolio reference: ${id}`);
function append(index, key, value) {
  if (!index.has(key)) index.set(key, []);
  index.get(key).push(value);
}

function compile(config) {
  const ids = new Set();
  for (const key of Object.values(collections)) {
    config[key] ??= [];
    if (!Array.isArray(config[key])) fail(`portfolio.${key} must be an array`);
    for (const { id } of config[key]) {
      if (typeof id !== "string" || !id || ids.has(id)) fail(`Invalid or duplicate portfolio id: ${id}`);
      ids.add(id);
    }
  }
  const orgs = byId(config.organizations), repos = byId(config.repositories), actors = byId(config.actors);
  const items = byId(config.work), workflows = byId(config.workflows), reservations = new Map();
  if (!count(config.switchCost ?? 1) || !count(config.handoffCost ?? 0) || !count(config.day ?? 8, 1) || !count(config.framesPerSlot ?? 75, 1))
    fail("Invalid portfolio clock or switch cost");
  for (const r of repos.values()) {
    if (r.org != null) requireId(orgs, r.org);
    if (!["detailed", "operational", "aggregate"].includes(r.fidelity ?? "operational")) fail("Unknown portfolio fidelity");
    if (!count(r.reserved ?? 0)) fail("Invalid runner reservation");
    const pool = r.org ?? r.id;
    reservations.set(pool, (reservations.get(pool) ?? 0) + (r.reserved ?? 0));
  }
  for (const p of [...orgs.values(), ...config.repositories.filter(r => !r.org)]) {
    if (!count(p.runners ?? 1) || !count(p.emergency ?? 0) ||
      (reservations.get(p.id) ?? 0) + (p.emergency ?? 0) > (p.runners ?? 1)) fail("Invalid runner capacity");
    for (const field of ["credits", "payroll", "agents", "deployments", "burst", "quota"])
      if (p[field] != null && !count(p[field])) fail(`Invalid ${field} budget`);
  }
  for (const a of actors.values()) {
    if (!strategies.includes(a.strategy ?? "priority") || !count(a.focus ?? 0) || !count(a.wage ?? 1) ||
      a.calendar && (!Array.isArray(a.calendar) || !a.calendar.length || a.calendar.some(v => typeof v !== "boolean")))
      fail(`Invalid scheduling policy for ${a.id}`);
    for (const [repo, share] of Object.entries(a.allocation ?? {})) {
      requireId(repos, repo);
      if (!(Number.isFinite(share) && share >= 0)) fail("Invalid staffing allocation");
    }
  }
  for (const org of orgs.values()) {
    for (const id of [...org.members ?? [], ...org.owners ?? []]) requireId(actors, id);
  }
  for (const team of config.teams) for (const id of team.members ?? []) requireId(actors, id);
  for (const f of workflows.values()) {
    requireId(orgs, f.org);
    requireId(actors, f.actor);
    if (!count(f.effort ?? 1, 1) || !count(f.at ?? 0)) fail("Invalid workflow rollout");
    for (const id of f.repositories ?? []) if (requireId(repos, id).org !== f.org) fail("Workflow outside organization");
  }
  for (const w of items.values()) {
    const repo = requireId(repos, w.repo);
    if (w.transferFrom) requireId(repos, w.transferFrom);
    if (["passedChecks", "failed", "failure", "suite", "writer", "revision", "handoff", "doneAt"].some(k => Object.hasOwn(w, k)))
      fail("Runtime evidence must come from simulation");
    if (w.actions) defineActions(w.actions);
    for (const id of [w.actor, ...w.candidates ?? [], ...w.reviewers ?? []]) requireId(actors, id);
    if (w.workflow && requireId(workflows, w.workflow).org !== repo.org) fail("Invalid workflow scope");
    if (!count(w.effort, 1) || !count(w.ci ?? 0) || !count(w.at ?? 0) || !count(w.credits ?? 0) ||
      w.deadline != null && !count(w.deadline) || w.checks != null && !Array.isArray(w.checks) ||
      !count(w.deploy ?? 0) || !Number.isFinite(w.priority ?? 0)) fail(`Invalid work estimate: ${w.id}`);
  }
  for (const item of [...config.work, ...config.objectives]) {
    for (const id of item.needs ?? []) requireId(items, id);
  }
  for (const o of config.objectives) if (!o.needs?.length || !Number.isFinite(o.value)) fail("Invalid portfolio objective");
  return { orgs, repos, actors, items, workflows, reservations, access: governance(config) };
}

export function definePortfolio(input) {
  const config = structuredClone(input);
  compile(config);
  return freeze(config);
}

const person = id => ({ id, repo: null, task: null, spent: 0, switches: 0, lost: 0, recovery: 0,
  focusUntil: 0, fatigue: 0, experience: 0, local: [], interruptions: 0 });
const poolState = id => ({ id, busy: 0, spent: 0, payroll: 0, wait: 0, service: 0, capacity: 0,
  runs: runnerPool(), last: null });
function ticket(w, repository) {
  const fidelity = repository.fidelity ?? "operational";
  // Aggregate service estimates replace individual durations, not identities or grants.
  const effort = fidelity === "aggregate" ? repository.meanEffort ?? w.effort : w.effort;
  let ci = fidelity === "aggregate" && w.ci ? repository.meanCI ?? w.ci : w.ci ?? 0;
  let suite;
  if (fidelity === "detailed" && w.actions) {
    const workflow = defineActions(w.actions);
    suite = workflowCI({ entities: [{ kind: "run", id: w.id, workflow }] }, "pull_request", w.branch ?? "main");
    ci = suite ? workflow.jobs.reduce((n, job) => n + job.steps.length, 0) : 0;
  }
  if (!count(effort, 1) || !count(ci)) fail("Invalid aggregate estimates");
  return { ...w, ...(suite && { suite }), fidelity, ci, phase: "scheduled", remaining: effort, approvals: [], blocked: 0,
    waiting: 0, reviewWait: 0, queue: 0, paid: false };
}

// Time is integer service slots. Only arrived, unfinished items compete. Dependency
// notifications are delivered at the boundary, never during another town's turn.
export function createPortfolio(input, saved = null) {
  let config = structuredClone(saved?.config ?? input), index = compile(config);
  const initial = structuredClone(saved?.initial ?? config);
  let time = saved?.time ?? 0;
  const events = structuredClone(saved?.events ?? []), commands = structuredClone(saved?.commands ?? []);
  const delivered = new Set(saved?.delivered), active = new Set(), arrivals = new Map(), dependents = new Map();
  const work = byId(saved ? structuredClone(saved.work) : config.work.map(w => ticket(w, index.repos.get(w.repo))));
  const people = byId(structuredClone(saved?.actors ?? config.actors.map(a => person(a.id))));
  const pools = byId(structuredClone(saved?.pools ?? [...config.organizations, ...config.repositories.filter(r => !r.org)].map(p => poolState(p.id))));
  const local = new Map([...people.values()].map(a => [a.id, byId(a.local)]));
  const complete = item => (item.needs ?? []).every(id => work.get(id).phase === "done");
  const poolId = w => index.repos.get(w.repo).org ?? w.repo;
  const resource = id => index.orgs.get(id) ?? index.repos.get(id);
  const emit = (type, w, extra = {}) => events.push({ time, type, ...(w && { work: w.id, repo: w.repo }), ...extra });
  if (saved) {
    for (const id of saved.active) active.add(id);
    for (const [at, ids] of saved.pending) arrivals.set(at, [...ids]);
  } else for (const w of work.values()) append(arrivals, w.at ?? 0, w.id);
  for (const item of [...work.values(), ...config.objectives])
    for (const id of item.needs ?? []) append(dependents, id, item.id);

  function invalidate(root) {
    const pending = new Set([root]);
    for (const id of pending) {
      const w = work.get(id);
      if (!w) {
        if (delivered.delete(id)) emit("withdraw", null, { objective: id });
        continue;
      }
      if (w.phase === "scheduled" || w.phase === "blocked") continue;
      if (["queued", "running"].includes(w.phase)) pools.get(poolId(w)).runs.counts.pr.cancelled++;
      const revision = (w.revision ?? 1) + 1;
      const next = ticket(index.items.get(id), index.repos.get(w.repo));
      work.set(id, { ...next, phase: "scheduled", revision, waiting: w.waiting, queue: w.queue,
        reviewWait: w.reviewWait, blocked: w.blocked });
      active.delete(id);
      append(arrivals, time, id);
      emit("invalidate", w, { revision });
      for (const child of dependents.get(id) ?? []) pending.add(child);
    }
  }

  function command(change) {
    const { by, org, kind, id, patch } = change;
    if (!index.access.canManage(by, org) || index.actors.get(by)?.employed === false)
      fail("Unauthorized portfolio change");
    if (kind === "rollback" || kind === "retry") {
      const w = requireId(work, id);
      if (poolId(w) !== org || w.phase !== (kind === "rollback" ? "done" : "failed") ||
        !index.access.canWrite(by, w.repo)) fail("Invalid recovery action");
      commands.push({ time, change: structuredClone(change) });
      emit(kind, w, { actor: by });
      invalidate(id);
      return;
    }
    if (!Object.hasOwn(collections, kind) || kind === "objective" || !patch ||
      Object.keys(patch).some(k => ["id", "org", "__proto__"].includes(k))) fail("Invalid portfolio change");
    const next = structuredClone(config), rows = next[collections[kind]];
    const row = rows.find(r => r.id === id);
    if (kind === "actor" && !row && (patch.installations || patch.kind === "app")) fail("Hiring cannot grant app installations");
    if (kind === "actor" && row) {
      if (!index.orgs.get(org).members?.includes(id) ||
        config.organizations.some(o => o.id !== org && o.members?.includes(id)) ||
        Object.keys(patch).some(k => !["strategy", "allocation", "focus", "employed", "calendar", "skills"].includes(k)))
        fail("Outside staffing authority");
    } else if (kind === "work" && !row) {
      if (index.repos.get(patch.repo)?.org !== org || (patch.at ?? time) < time) fail("Invalid intake");
    } else if (kind === "work") {
      if (poolId(row) !== org || !["scheduled", "blocked", "ready", "review"].includes(work.get(id).phase) ||
        work.get(id).phase === "review" && Object.keys(patch).some(k => !["priority", "reviewers"].includes(k)) ||
        Object.keys(patch).some(k => !["priority", "actor", "candidates", "reviewers"].includes(k)))
        fail("Cannot reassign this work");
    } else if (kind === "organization" ? id !== org : row ? row.org !== org : !["team", "repository", "actor", "workflow"].includes(kind))
      fail("Outside organization scope");
    if (row) Object.assign(row, structuredClone(patch));
    else {
      rows.push({ id, ...(kind === "work" ? { at: time } : kind === "actor" ? {} : { org }), ...structuredClone(patch) });
      if (kind === "actor") (next.organizations.find(o => o.id === org).members ??= []).push(id);
    }
    const candidate = compile(next);
    if (kind === "organization" && ((patch.credits ?? Infinity) < pools.get(org).spent ||
      (patch.payroll ?? Infinity) < pools.get(org).payroll)) fail("Budget already committed");
    const incoming = kind === "work" && !row ? ticket(candidate.items.get(id), candidate.repos.get(patch.repo)) : null;
    config = next;
    index = candidate;
    if (kind === "actor" && !row) { people.set(id, person(id)); local.set(id, new Map()); }
    if (incoming) {
      work.set(id, incoming);
      append(arrivals, incoming.at, id);
      for (const predecessor of incoming.needs ?? []) append(dependents, predecessor, id);
    } else if (kind === "work") Object.assign(work.get(id), structuredClone(patch));
    commands.push({ time, change: structuredClone(change) });
    emit("change", null, { actor: by, id, kind, org, patch: structuredClone(patch) });
  }

  function score(a, state, w) {
    const here = state.repo === w.repo, share = a.allocation?.[w.repo] ?? 0;
    const spent = local.get(a.id).get(w.repo)?.spent ?? 0;
    switch (a.strategy) {
      case "deadline": return -(w.deadline ?? Number.MAX_SAFE_INTEGER);
      case "fixed": return share / (spent + 1);
      case "round-robin": return here ? 0 : 1 / (1 + spent);
      case "expertise": return Number(a.skills?.includes(w.skill) ?? false) + levelAt(0, spent / 8);
      case "demand": return w.waiting + w.reviewWait;
      case "rotation": return Number(Object.keys(a.allocation ?? {})[Math.floor(time / (config.day ?? 8)) %
        Object.keys(a.allocation ?? {}).length] === w.repo);
      default: return w.priority ?? 0;
    }
  }

  function serve(a, state, w, review) {
    const id = poolId(w), p = pools.get(id), limits = resource(id);
    const automated = ["app", "agent"].includes(a.kind);
    const wage = automated ? 0 : a.wage ?? 1;
    if (p.payroll + wage > (limits.payroll ?? Infinity) || automated && p.agents >= (limits.agents ?? Infinity)) return false;
    const switching = state.repo && state.repo !== w.repo;
    const memory = local.get(a.id);
    const source = !review && w.transferFrom && memory.get(w.transferFrom);
    if (!review && w.transferFrom && (!source?.knowledge || index.access.role(a.id, w.transferFrom) === "none")) return false;
    const recovery = switching ? Math.ceil((config.switchCost ?? 1) * (1 - (memory.get(w.repo)?.knowledge ?? 0))) : state.recovery;
    const credits = !review && !w.paid && !recovery ? w.credits ?? 0 : 0;
    if (credits && Math.round(p.spent * 100) + Math.round(credits * 100) > (limits.credits ?? 0) * 100) return false;
    if (!memory.has(w.repo)) {
      const row = { id: w.repo, spent: 0, contributions: 0, reviews: 0, knowledge: 0 };
      memory.set(w.repo, row);
      state.local.push(row);
    }
    const row = memory.get(w.repo);
    if (automated) p.agents++;
    p.payroll += wage;
    state.spent++;
    state.fatigue = state.lastSlot === time - 1 ? state.fatigue + 1 : 1;
    state.lastSlot = time;
    row.spent++;
    if (switching) {
      state.switches++;
      if (active.has(state.task)) state.interruptions++;
      emit("switch", w, { actor: a.id, from: state.repo, recovery });
    }
    if (!state.repo || switching) state.focusUntil = time + (a.focus ?? 0);
    state.repo = w.repo;
    state.task = w.id;
    state.recovery = recovery;
    if (recovery) {
      state.lost++;
      state.recovery--;
      emit("reconstruct", w, { actor: a.id });
      return true;
    }
    if (!review && w.writer && w.writer !== a.id) {
      emit("handoff", w, { actor: a.id, previous: w.writer });
      w.handoff = config.handoffCost ?? 0;
    }
    if (!review) w.writer = a.id;
    if (!review && w.handoff) {
      w.handoff--;
      state.lost++;
      emit("brief", w, { actor: a.id });
      return true;
    }
    row.knowledge = levelAt(row.knowledge, .2);
    state.experience++;
    if (review) {
      row.reviews++;
      w.approvals.push(a.id);
      emit("approve", w, { actor: a.id });
    } else {
      w.actor = a.id;
      w.paid = true;
      p.spent = Math.round((p.spent + credits) * 100) / 100;
      emit("work", w, { actor: a.id, credits });
      if (!--w.remaining) {
        row.contributions++;
        if (source) {
          row.knowledge = levelAt(row.knowledge, source.knowledge);
          emit("transfer", w, { actor: a.id, from: w.transferFrom });
        }
        if (w.failed) w.phase = "failed";
        else if (w.ci) {
          w.phase = "queued";
          w.queued = time + 1;
          w.build = w.ci;
          p.runs.counts.pr.requested++;
        } else w.phase = "review";
      }
    }
    return true;
  }

  function dispatch(offers) {
    const assigned = new Set();
    for (const id of [...offers.keys()].sort()) {
      const a = index.actors.get(id), state = people.get(id);
      if (a.employed === false || a.calendar && !a.calendar[time % a.calendar.length]) continue;
      const choices = offers.get(id).filter(w => !assigned.has(w.id) &&
        (w.incident || !["dedicated", "fixed"].includes(a.strategy) || a.allocation?.[w.repo] > 0));
      const focus = w => Number(state.repo === w.repo && (state.recovery || time < state.focusUntil));
      choices.sort((x, y) => Number(!!y.incident) - Number(!!x.incident) || focus(y) - focus(x) ||
        score(a, state, y) - score(a, state, x) || (y.priority ?? 0) - (x.priority ?? 0) || compare(x, y));
      for (const w of choices) {
        const review = w.phase === "review";
        if (serve(a, state, w, review)) { assigned.add(w.id); break; }
      }
    }
    return assigned;
  }

  function runChecks(id, queue) {
    const pool = pools.get(id), limits = resource(id), counts = pool.runs.counts.pr;
    const used = new Map();
    let shared = (limits.runners ?? 1) + (limits.burst ?? 0) - (index.reservations.get(id) ?? 0) - (limits.emergency ?? 0);
    let emergency = limits.emergency ?? 0;
    queue.sort((a, b) => Number(b.phase === "running") - Number(a.phase === "running") ||
      Number(!!b.incident) - Number(!!a.incident) || (b.priority ?? 0) - (a.priority ?? 0) ||
      a.queued - b.queued || Number(a.repo === pool.last) - Number(b.repo === pool.last) || compare(a, b));
    for (const w of queue) {
      const reserved = index.repos.get(w.repo).reserved ?? 0, n = used.get(w.repo) ?? 0;
      if (pool.service >= (limits.quota ?? Infinity) || n >= reserved && !(w.incident && emergency) && !shared) {
        w.queue++; pool.wait++; counts.wait++;
        continue;
      }
      if (n >= reserved) {
        if (w.incident && emergency) emergency--;
        else shared--;
      }
      used.set(w.repo, n + 1);
      pool.last = w.repo;
      pool.busy++; pool.service++; counts.service++;
      w.phase = "running";
      emit("ci", w, { pool: id });
      if (!--w.build) {
        counts.completed++;
        const failure = failedStep(w.suite, w.files ?? []);
        if (failure) {
          counts.failed++;
          w.phase = "failed";
          emit("failed", w, { failure });
        } else {
          w.passedChecks = [...new Set(["ci", ...w.checks ?? []])];
          w.phase = "review";
        }
      }
    }
  }

  function step() {
    for (const p of pools.values()) {
      p.busy = p.agents = p.deploying = 0;
      const limits = resource(p.id);
      p.capacity += (limits.runners ?? 1) + (limits.burst ?? 0);
    }
    for (const id of arrivals.get(time) ?? []) {
      const w = work.get(id), f = index.workflows.get(w.workflow);
      if (f && !f.suspended && time >= (f.at ?? 0) && (!f.repositories || f.repositories.includes(w.repo))) {
        const quote = sampleRun({ id: f.id, engine: f.engine },
          random(JSON.stringify(w.revision ? [config.seed, w.id, w.revision] : [config.seed, w.id])), "issues");
        Object.assign(w, { actor: f.actor, candidates: [], effort: f.effort ?? w.effort,
          remaining: f.effort ?? w.effort, credits: quote.aic, failed: f.failure || quote.failed });
        emit("automate", w, { workflow: f.id });
      }
      active.add(id);
      w.phase = "blocked";
      emit("arrive", w);
    }
    arrivals.delete(time);
    const offers = new Map(), queues = new Map(), ready = [], finish = [];
    for (const id of active) {
      const w = work.get(id), repo = index.repos.get(w.repo);
      if (repo.archived || w.phase === "failed") continue;
      if (w.phase === "blocked") {
        if (!complete(w) && !w.speculative) { w.blocked++; continue; }
        w.phase = "ready";
        emit("ready", w);
      }
      if (w.phase === "ready") {
        ready.push(w);
        for (const actor of new Set([w.actor, ...w.candidates ?? []]))
          if (index.access.canWrite(actor, w.repo)) append(offers, actor, w);
      } else if (["queued", "running"].includes(w.phase)) append(queues, poolId(w), w);
      else if (w.phase === "review") {
        if (index.actors.get(w.actor).employed !== false && index.access.canMerge(w.actor, w, w.approvals)) {
          if (!complete(w)) { w.blocked++; continue; }
          finish.push(w);
        } else {
          w.reviewWait++;
          for (const actor of w.reviewers ?? []) if (!w.approvals.includes(actor) &&
            index.access.canApprove(actor, w)) append(offers, actor, w);
        }
      }
    }
    const assigned = dispatch(offers);
    for (const w of ready) if (!assigned.has(w.id)) w.waiting++;
    for (const [id, queue] of queues) runChecks(id, queue);
    for (const w of finish) {
      const pool = pools.get(poolId(w));
      if (w.deploy) {
        if (pool.deploying >= (resource(pool.id).deployments ?? 1)) continue;
        pool.deploying++;
        emit("deploy", w);
        if (--w.deploy) continue;
      }
      w.phase = "done";
      w.doneAt = time + 1;
      active.delete(w.id);
      emit("complete", w, { actor: w.actor });
      for (const id of dependents.get(w.id) ?? []) {
        emit("notify", w, { target: id });
        if (work.has(id) || delivered.has(id)) continue;
        const o = objectives.get(id);
        if (complete(o)) { delivered.add(id); emit("deliver", null, { objective: id, value: o.value }); }
      }
    }
    time++;
  }
  const objectives = byId(config.objectives);
  function run(slots, signal = undefined) {
    if (!count(slots) || slots > 100000) fail("Invalid portfolio run length");
    for (let i = 0; i < slots; i++) { signal?.throwIfAborted(); step(); }
    return time;
  }
  function snapshot() {
    return structuredClone({ version: 1, time, initial, config, commands, events, active: [...active],
      pending: [...arrivals].filter(([at]) => at >= time), delivered: [...delivered],
      work: [...work.values()], pools: [...pools.values()], actors: [...people.values()] });
  }
  function report() {
    const rows = new Map(config.repositories.map(r => [r.id, { id: r.id, done: 0, blocked: 0, waiting: 0, queue: 0, reviewWait: 0 }]));
    for (const w of work.values()) {
      const row = rows.get(w.repo);
      if (w.phase === "done") row.done++;
      for (const k of ["blocked", "waiting", "queue", "reviewWait"]) row[k] += w[k];
    }
    return { time, events: events.length, delivered: delivered.size,
      value: [...delivered].reduce((n, id) => n + objectives.get(id).value, 0),
      repositories: [...rows.values()], pools: structuredClone([...pools.values()]) };
  }
  function management(by, org) {
    if (!index.access.canManage(by, org) || index.actors.get(by)?.employed === false) fail("Unauthorized portfolio observation");
    const tasks = [];
    for (const id of active) {
      const w = work.get(id);
      if (poolId(w) !== org) continue;
      tasks.push({ id, repo: w.repo, actor: w.actor, phase: w.phase, priority: w.priority ?? 0,
        waiting: w.waiting, reviewWait: w.reviewWait, reviewers: [...w.reviewers ?? []],
        eligible: (index.orgs.get(org).members ?? []).filter(actor => index.access.canApprove(actor, w) &&
          index.actors.get(actor).employed !== false && !w.approvals.includes(actor)) });
    }
    return { time, by, org, tasks, busy: pools.get(org).busy, runners: resource(org).runners ?? 1 };
  }
  return { step, run, snapshot, report, command, management, get time() { return time; } };
}

export function restorePortfolio(snapshot) {
  if (snapshot.version !== 1 || !count(snapshot.time)) fail("Invalid portfolio checkpoint");
  return createPortfolio(snapshot.config, snapshot);
}

export function replayPortfolio({ initial, commands, time }) {
  const sim = createPortfolio(initial);
  for (const entry of commands) { sim.run(entry.time - sim.time); sim.command(entry.change); }
  sim.run(time - sim.time);
  return sim;
}
