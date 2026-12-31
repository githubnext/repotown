// One optional coordinator per enterprise. Hosts own Actions clocks and writes;
// a policy receives only copied observations, never a host, a tape or a verdict.
import { createEconomy, defineEconomy } from "./economy.js";
import { transaction, transactionId } from "./economic-accounting.js";
import { compare, draw, fields, freeze, whole } from "./playbooks/manifest.js";
import { canonical, fail, oneOf, random } from "./util.js";

const modes = ["review", "live"];
const count = (n, name) => whole(n, 0, 1e9, name);
const flag = (value, name) => {
  if (value !== undefined && typeof value !== "boolean") fail(`Invalid ${name}`);
  return value !== false;
};
const nameOf = name => {
  if (typeof name !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(name)) fail("Expected owner/repository");
  return name.toLowerCase();
};

export function inventoryBatch(inventory, settings = {}) {
  fields(settings, ["max-scan-repositories", "cell-count", "cell-index", "batch-size", "batch-index"], "CAO inventory");
  const scan = whole(settings["max-scan-repositories"] ?? 1000, 1, 100000, "scan");
  const cells = whole(settings["cell-count"] ?? 1, 1, 100000, "cells");
  const cell = whole(settings["cell-index"] ?? 0, 0, cells - 1, "cell");
  const size = whole(settings["batch-size"] ?? scan, 1, 100000, "batch size");
  const batch = count(settings["batch-index"] ?? 0, "batch");
  const rows = inventory.slice().sort((a, b) => a.id - b.id).slice(0, scan).filter(r => r.id % cells === cell);
  if (rows.length && batch * size >= rows.length) fail("CAO batch outside selected cell");
  return rows.slice(batch * size, (batch + 1) * size);
}

function compile(input, inventory, adapters) {
  const spec = structuredClone(input);
  const { id, version, policy, resources, workers, schedule, model } = spec;
  if (version !== 1 || typeof id !== "string" || !/^[a-z][\w-]*$/.test(id) || !Object.hasOwn(adapters, model)) fail("Invalid CAO campaign");
  const adapter = adapters[model];
  fields(policy, ["mode", "enabled", "targets", "workers", "max-repositories", "rollout-percent"], "campaign");
  const mode = oneOf(policy.mode ?? "review", modes, "campaign mode");
  const targets = new Map();
  for (const [key, override] of Object.entries(policy.targets ?? {})) {
    const name = nameOf(key);
    fields(override, ["mode"], "target");
    if (!inventory.has(name) || targets.has(name)) fail(`Duplicate or out-of-scope target: ${key}`);
    targets.set(name, oneOf(override.mode, modes, "target mode"));
  }
  const enabled = flag(policy.enabled, "campaign switch");
  const active = new Map();
  for (const [key, worker] of Object.entries(policy.workers)) {
    fields(worker, ["workflow", "max-mode", "enabled"], "worker");
    if (!Object.hasOwn(workers, key) || !worker.workflow || worker.workflow !== workers[key].workflow)
      fail(`Unknown worker workflow: ${key}`);
    const ceiling = oneOf(worker["max-mode"] ?? "live", modes, "worker max-mode");
    if (flag(worker.enabled, "worker switch")) active.set(key, ceiling);
  }
  const resolve = (name, key) => active.get(key) === "review" ? "review" : targets.get(name) ?? mode;
  const maximum = whole(policy["max-repositories"] ?? 1, 1, 100000, "repository cap");
  const rollout = whole(policy["rollout-percent"] ?? 100, 1, 100, "rollout");
  for (const job of [resources.orchestrator, ...Object.values(workers)]) {
    whole(job.minutes, 1, 1440, "runner minutes");
    whole(job.credits, 1, 1e9, "job credits");
  }
  for (const key of ["budget", "concurrency", "dispatches"]) count(resources[key], key);
  whole(schedule.every, 1, 8760, "cadence");
  count(schedule.start, "start");
  if (schedule.stop != null && count(schedule.stop, "stop") <= schedule.start) fail("Invalid campaign window");
  const strategy = oneOf(spec.strategy, ["local", "random", "round-robin", "rank"], "strategy");
  count(spec.cooldown, "cooldown");
  whole(spec.perTarget, 1, 1000, "per-target limit");
  const included = spec.include && new Set(spec.include), excluded = new Set(spec.exclude);
  const rows = inventoryBatch([...inventory.values()], spec.inventory).filter(row =>
    (!included || included.has(row.id)) && !excluded.has(row.id));
  const width = Math.min(active.size, resources.dispatches);
  const cap = Math.min(maximum, Math.ceil(rows.length * rollout / 100), width ? Math.floor(resources.dispatches / width) : 0);
  adapter.validate(spec);
  return { id, spec: freeze(spec), adapter, rows, enabled, active, resolve, strategy, cap, cursor: 0,
    suspended: false, paused: false, running: 0, reserved: 0, spent: 0, last: new Map() };
}

export function createCAO({ seed, inventory, campaigns, budget, concurrency, control = "synthetic/control" }, host, adapters, saved = null) {
  count(budget, "enterprise budget");
  count(concurrency, "enterprise concurrency");
  const scope = new Map(), ids = new Set(), states = new Map();
  for (const row of inventory) {
    const name = nameOf(row.name);
    if (ids.has(row.id) || scope.has(name) || nameOf(control) === name) fail(`Duplicate CAO identity: ${name}`);
    ids.add(count(row.id, "repository ID"));
    scope.set(name, { name, id: row.id, enrolled: flag(row.enrolled, "enrollment") });
  }
  for (const spec of campaigns) {
    const campaign = compile(spec, scope, adapters);
    if (states.has(campaign.id)) fail("Duplicate campaign");
    const previous = host.continuation?.(campaign.id);
    if (previous) {
      campaign.last = previous.last;
      campaign.paused = previous.paused;
    }
    states.set(campaign.id, campaign);
  }
  let time = -1, serial = 0;
  const jobs = new Map(), history = [], bundles = [];
  const reserved = () => {
    let total = 0;
    for (const c of states.values()) total += c.reserved;
    return total;
  };
  const emit = (type, data) => host.emit?.(type, data);
  const bank = createEconomy({ emit, get time() { return time; } }, defineEconomy({ budget: budget || 1 }), random(seed));
  function claim(c, trace, credits, stage) {
    return transaction({ id: transactionId("cao", host.window ?? 0, c.id, trace.dispatch),
      source: "cao", category: trace.repo ? "execution" : "orchestration", clock: "hour", time, stage,
      organization: control.split("/")[0], repository: trace.repo ?? control, actor: c.id,
      automation: trace.workflow, attempt: trace.run, work: trace.target ?? null, quantities: { credits: credits / (host.creditScale ?? 1) } });
  }
  function record(c, stage, data) {
    const event = freeze({ hour: time, campaign: c.id, stage, ...data });
    if (host.retainHistory !== false) history.push(event);
    emit("cao:decision", event);
  }
  function suspend(id, value = true) {
    const c = states.get(id);
    if (!c || typeof value !== "boolean") fail("Invalid campaign suspension");
    c.suspended = value;
    record(c, value ? "suspended" : "resumed", {});
  }
  function admit(c, link, task = null) {
    const { resources, workers } = c.spec;
    const profile = task ? workers[link.worker] : resources.orchestrator;
    const minutes = profile.minutes;
    const credits = host.price ? whole(host.price(link, profile), 1, 1e9, "execution quote") : profile.credits;
    const allocation = host.allocate?.(c.id, link, credits, () => [...states.values()].map(s =>
      ({ id: s.id, committed: s.spent + s.reserved, running: s.running })));
    const reason = !budget || !resources.budget ? "zero budget" :
      c.running >= resources.concurrency || jobs.size >= concurrency ? "concurrency" :
      c.spent + c.reserved + credits > resources.budget ? "campaign budget" :
      bank.spent + reserved() + credits > budget ? "enterprise budget" : allocation;
    if (reason) {
      record(c, "rejected", { ...link, reason });
      return;
    }
    const dispatch = ++serial;
    const runtime = host.runtime(link.repo, link.orchestration);
    const workflow = profile.workflow ?? c.id;
    const run = runtime.submit({ type: "workflow_dispatch", repository: link.repo ?? control,
      actor: c.id, kind: "agent", correlation: dispatch, ...task && { target: link.target } }, workflow,
    { runsOn: profile.runsOn ?? "ubuntu-latest", jobs: [{ id: "agent", steps: ["agent"], needs: [] }] },
    { durations: { agent: minutes * 60 } });
    c.running++;
    c.reserved += credits;
    const trace = { ...link, dispatch, run: run.id, workflow };
    const reservation = claim(c, trace, credits, "reserved");
    jobs.set(dispatch, { c, trace, task, run, credits, started: false, reservation });
    record(c, "admitted", { ...trace, credits, transaction: reservation });
    record(c, task ? "dispatched" : "orchestrating", trace);
  }
  function select(c, orchestration) {
    const { spec, rows, adapter } = c;
    const sorted = [];
    for (const [index, row] of rows.entries()) {
      const repo = row.name, link = { orchestration, repo };
      const signals = row.enrolled ? host.observe(repo, spec) : null;
      const plan = signals && adapter.plan(freeze(structuredClone(signals)), spec);
      const tasks = plan?.tasks.filter(t => c.active.has(t.worker)) ?? [];
      if (spec.priority) tasks.sort((a, b) => (spec.priority[b.worker] ?? 0) - (spec.priority[a.worker] ?? 0));
      const eligible = tasks.length > 0;
      const reason = !row.enrolled ? "not enrolled" : !signals ? "unavailable" : !eligible ? "no enabled work" : plan.reason;
      const score = plan?.score ?? 0;
      record(c, "candidate", { ...link, eligible, score, reason });
      if (!eligible) continue;
      const priority = c.strategy === "rank" ? -score : c.strategy === "round-robin" ?
        (index - c.cursor + rows.length) % rows.length :
        draw(1e9, seed, c.strategy, repo, c.strategy === "local" ? "registration" : time);
      for (const task of tasks) if (task.blocked)
        record(c, "deferred", { ...link, worker: task.worker, target: task.target, reason: task.blocked });
      if (tasks.some(t => !t.blocked))
        sorted.push({ link, tasks: tasks.filter(t => !t.blocked), index, priority, blocked: plan.blocked });
    }
    sorted.sort((a, b) => a.priority - b.priority || compare(a.link.repo, b.link.repo));
    let selected = 0, attempts = 0;
    for (const { link, tasks, index, blocked } of sorted) {
      const { repo } = link;
      const cooldown = time - (c.last.get(repo) ?? -Infinity) < spec.cooldown;
      // Local subscriptions fire independently. Only the shared enterprise
      // admission limits arbitrate simultaneous requests, not a fleet rank.
      const reason = blocked || (cooldown ? "cooldown" : selected >= c.cap && c.strategy !== "local" ? "repository cap" : "");
      if (reason) {
        record(c, "deferred", { ...link, reason });
        continue;
      }
      selected++;
      c.cursor = (index + 1) % rows.length;
      record(c, "selected", { ...link, rank: selected, strategy: c.strategy });
      const seen = new Set();
      for (const task of tasks) {
        const { worker, target } = task, mode = c.resolve(repo, worker);
        const detail = { ...link, worker, target, mode };
        if (seen.has(worker) || seen.size >= spec.perTarget || attempts >= spec.resources.dispatches) {
          record(c, "deferred", { ...detail, reason: seen.has(worker) ? "duplicate tuple" : "dispatch cap" });
          continue;
        }
        seen.add(worker);
        attempts++;
        const before = jobs.size;
        admit(c, detail, task);
        if (jobs.size > before) c.last.set(repo, time);
      }
    }
  }
  function settle(job) {
    const { c, run, trace, task, credits } = job;
    const { repo, worker, dispatch, mode, workflow } = trace;
    const seconds = run.jobs[0].usage;
    const cost = seconds ? credits : 0;
    jobs.delete(dispatch);
    c.running--;
    c.reserved -= credits;
    c.spent += cost;
    const success = run.conclusion === "success";
    const result = success && task ? c.adapter.outcome(host.context(repo, c.spec), task, c.spec, seed, job.start) : null;
    const outcome = success ? result?.outcome ?? "success" : "failure";
    const receipt = { ...job.reservation, time, stage: seconds ? "settled" : "released" };
    if (seconds) bank.charge({ id: workflow }, { aic: cost, failed: outcome === "failure" }, receipt);
    record(c, "executed", { ...trace, seconds, credits: cost, outcome, transaction: receipt });
    if (!task) {
      if (success && !c.suspended && !c.paused && time < (c.spec.schedule.stop ?? Infinity)) select(c, trace.orchestration);
      else record(c, "deferred", { ...trace, reason: success ? "suspended or expired" : "orchestration failed" });
      return;
    }
    if (!result?.effect) return;
    if (mode === "review" || c.resolve(repo, worker) === "review") {
      const bundle = freeze({ ...trace, destination: control, evidence: result.evidence });
      if (host.retainHistory !== false) bundles.push(bundle);
      record(c, "review", bundle);
    } else {
      const applied = c.adapter.apply(host.context(repo, c.spec), task, result, trace);
      record(c, applied.status, { ...trace, ...applied });
    }
  }
  function tick(hour) {
    if (!Number.isFinite(hour) || hour < 0 || hour <= time) fail("CAO clock must advance");
    time = hour;
    for (const job of [...jobs.values()]) {
      if (!job.started && job.run.jobs[0].usage) {
        job.started = true;
        job.start = time - (job.run.jobs[0].usage / 3600);
        record(job.c, "started", { ...job.trace, transaction: { ...job.reservation, stage: "committed", time } });
      }
      if (job.run.conclusion) settle(job);
    }
    for (const c of states.values()) {
      const { start, every, stop = Infinity } = c.spec.schedule;
      if (!c.enabled || c.suspended || !c.active.size || hour < start || hour >= stop || (hour - start) % every) continue;
      const { pauseAt, resumeAt } = c.spec;
      if (pauseAt != null) {
        const queue = host.pressure();
        const paused = c.paused ? queue > resumeAt : queue >= pauseAt;
        if (paused !== c.paused) record(c, paused ? "paused" : "recovered", { queue });
        c.paused = paused;
      }
      if (c.paused) continue;
      const orchestration = ++serial;
      if (c.strategy === "local") select(c, orchestration);
      else if ([...jobs.values()].some(j => j.c === c && !j.task))
        record(c, "deferred", { orchestration, reason: "orchestrator busy" });
      else admit(c, { orchestration });
    }
  }
  function snapshot() {
    const spent = bank.spent, held = reserved();
    if (spent !== [...states.values()].reduce((n, c) => n + c.spent, 0) || spent + held > budget)
      fail("Unbalanced CAO wallet");
    const activeSeconds = [...jobs.values()].reduce((total, job) => total + job.run.jobs[0].usage, 0);
    return { spent, reserved: held, activeSeconds, pending: jobs.size, history: history.slice(), bundles: bundles.slice(),
      campaigns: [...states.values()].map(({ id, running, spent, reserved, paused, suspended }) =>
        ({ id, running, spent, reserved, paused, suspended })) };
  }
  // Actions owns the run. Persist its key, never a second copy of its clock.
  function save() {
    return structuredClone({ version: 1, time, serial, history, bundles, bank: bank.save(),
      campaigns: [...states.values()].map(({ id, spent, paused, suspended, cursor, last }) =>
        ({ id, spent, paused, suspended, cursor, last: [...last] })),
      jobs: [...jobs.values()].map(({ c, run, ...job }) => ({ ...job, campaign: c.id, run: run.id })) });
  }
  if (saved) {
    const state = structuredClone(saved);
    if (state.version !== 1 || !Number.isSafeInteger(state.serial) || state.serial < 0 ||
        !Number.isFinite(state.time) || state.time < -1 || state.jobs.length > concurrency ||
        state.campaigns.length !== states.size || new Set(state.campaigns.map(c => c.id)).size !== states.size)
      fail("Invalid CAO checkpoint");
    ({ time, serial } = state);
    if (!state.bank || state.bank.wallet + state.bank.spent !== bank.settings.budget) fail("Unbalanced CAO wallet");
    bank.restoreAdoptions([], state.bank);
    for (const event of state.history) history.push(freeze(event));
    for (const bundle of state.bundles) bundles.push(freeze(bundle));
    for (const { id, spent, paused, suspended, cursor, last } of state.campaigns) {
      const c = states.get(id);
      if (!c || !Number.isSafeInteger(spent) || spent < 0 || spent > c.spec.resources.budget) fail("Invalid CAO balance");
      Object.assign(c, { spent, paused, suspended, cursor, last: new Map(last) });
    }
    for (const { campaign, run: id, ...job } of state.jobs) {
      const { trace, credits, reservation } = job, c = states.get(campaign);
      if (!c || !reservation || !!trace.repo !== !!job.task || job.task &&
          (!c.rows.some(row => row.name === trace.repo && row.enrolled) || !c.active.has(trace.worker) ||
            c.spec.workers[trace.worker].workflow !== trace.workflow || c.resolve(trace.repo, trace.worker) !== trace.mode))
        fail("Invalid CAO reservation");
      const run = host.runtime(trace.repo, trace.orchestration).get(id);
      if (!run || run.event.correlation !== trace.dispatch || run.workflow !== trace.workflow ||
          run.event.actor !== campaign || run.event.repository !== (trace.repo ?? control) ||
          run.event.target !== trace.target || job.task?.target !== trace.target || job.task?.worker !== trace.worker ||
          id !== trace.run || jobs.has(trace.dispatch) || trace.dispatch > serial || !Number.isSafeInteger(credits) ||
          credits < 1 || c.spent + c.reserved + credits > c.spec.resources.budget || c.running >= c.spec.resources.concurrency ||
          !Number.isSafeInteger(trace.dispatch) || trace.dispatch < 1 ||
          !Number.isFinite(reservation.time) || reservation.time < 0 || reservation.time > time ||
          canonical(reservation) !== canonical({ ...claim(c, trace, credits, "reserved"), time: reservation.time }))
        fail("Invalid CAO reservation");
      c.running++;
      c.reserved += credits;
      jobs.set(trace.dispatch, { ...job, c, run });
    }
    snapshot();
  }
  return { tick, suspend, snapshot, save };
}
