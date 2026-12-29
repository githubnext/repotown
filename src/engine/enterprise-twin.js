// Illustrative continuation host for the CAO coordinator. Decisions use
// pre-dispatch signals; only the execution host sees the sampled outcomes.
import { createCAO } from "./cao.js";
import { sum } from "./experiment-statistics.js";
import { random } from "./util.js";

export const flows = ["executions", "credits", "tokens", "runnerHours", "proposals", "accepted", "clean",
  "incidents", "attention", "maintenance", "recurrent", "rejected"];
export const emptyFlows = () => Object.fromEntries(flows.map(k => [k, 0]));
const pick = (xs, u) => xs[Math.floor(u * xs.length)];
const key = (...parts) => JSON.stringify(parts);

function gini(counts) {
  const ordered = counts.toSorted((a, b) => a - b);
  const total = sum(ordered);
  return total ? sum(ordered.map((n, i) => (2 * i + 1 - ordered.length) * n)) / (ordered.length * total) : 0;
}

// A mixture of empirical joint laws. Four parent observations per level
// shrink sparse cells without inventing independent cost and quality draws.
export function behavior(rows) {
  const cells = new Map();
  const dimensions = r => [r.campaign, r.version, r.worker, r.organization, r.size, r.load, r.repo];
  function add(name, row) {
    const path = [name];
    for (const value of dimensions(row)) {
      path.push(value);
      const id = key(...path);
      if (!cells.has(id)) cells.set(id, []);
      cells.get(id).push(row);
    }
  }
  for (const row of rows) {
    if (row.eligible != null) add("candidate", row);
    if (row.selected && row.executed != null) add("activation", row);
    if (row.executed && row.credits != null && row.runtime != null) add("result", row);
  }
  return (name, context, u) => {
    const path = [name];
    let sample = null;
    for (const [i, value] of dimensions(context).entries()) {
      path.push(value);
      const pool = cells.get(key(...path));
      if (!pool) return i < 3 ? null : sample;
      if (i <= 2 || u(name, i, "pool") < pool.length / (pool.length + 4))
        sample = pick(pool, u(name, i, "row"));
    }
    return sample;
  };
}

export function enterpriseTrial(seed, input) {
  const { inventory, policy, initial, parameters = {}, family = "feedback", arrivals, sample } = input;
  const { campaigns, budget, concurrency, reviewers } = policy;
  const targets = new Map(inventory.map(r => [r.name, r]));
  const inFlight = [], tasks = new Map(), touched = new Set(), visits = new Map();
  const queue = Array.from({ length: initial.reviewQueue }, () => ({ ready: 0, hours: 1, repo: null,
    accepted: false, sustained: false, incident: false, recurrent: false, maintenance: 0 }));
  let day = 0, hour = 0, debt = initial.debt, pending = initial.hidden, next, trace, daily;
  let peak = queue.length, overhead = 0;
  const totals = emptyFlows();
  const add = (repo, k, n = 1) => {
    totals[k] += n;
    (daily[repo] ??= emptyFlows())[k] += n;
  };
  const adapter = {
    validate() {},
    plan({ score, candidates }) { return { score, tasks: candidates }; },
    outcome(_context, task) {
      return { outcome: task.proposed ? "proposal" : "noop", effect: task.proposed, evidence: task.target };
    },
    apply() { return { status: "published" }; },
  };
  function observe(name, spec) {
    const row = targets.get(name), repo = row.repo;
    const candidates = [];
    let score = 0;
    for (const [worker, settings] of Object.entries(spec.policy.workers)) {
      if (settings.enabled === false) continue;
      const u = (...address) => random(key(seed, hour, repo, spec.id, worker, ...address))();
      const context = { ...row, campaign: spec.id, version: spec.revision, worker,
        load: queue.length > reviewers ? "busy" : "normal" };
      const candidate = sample?.("candidate", context, u);
      const demand = arrivals?.[day]?.[repo] ?? Number(u("arrival") < .65);
      const extra = family === "feedback" ? Math.min(.35, (debt + pending) / (inventory.length * 10)) : 0;
      const eligible = candidate ? Number(candidate.eligible) : .5 + .25 * Number(demand > 0);
      if (u("gate") >= eligible * (parameters.exposure ?? 1) + extra) continue;
      const activation = sample?.("activation", context, u);
      const result = sample?.("result", context, u);
      const complexity = 1 + Math.floor(4 * u("complexity"));
      const proposed = result?.proposed ?? (u("output") < .72);
      const task = { worker, target: key(hour, spec.id, worker, repo), repo,
        active: activation ? Boolean(activation.executed) : u("activate") < .95,
        success: result?.success ?? (u("run") < .95),
        credits: (result?.credits ?? complexity) * (parameters.price ?? 1),
        tokens: result?.tokens ?? complexity * 800, runtime: result?.runtime ?? complexity / 3,
        wait: result?.queueHours ?? 0, proposed, hours: result?.reviewHours ?? complexity / 2,
        delay: result?.reviewDelay ?? 0, accepted: result?.accepted ?? (u("accept") < .75),
        sustained: result?.sustained ?? (u("sustain") < .88), incident: result?.incident ?? (u("incident") < .025),
        maintenance: result?.maintenanceHours ?? Number(u("repair") < .15),
        recurrent: result?.recurrent ?? (u("repeat") < .08) };
      tasks.set(task.target, task);
      candidates.push({ worker, target: task.target, proposed });
      score = Math.max(score, (candidate?.selected ? 1 : 0) + u("rank") + .2 * demand);
    }
    return { score: family === "random" ? random(key(seed, hour, repo, spec.id, "random-rank"))() : score, candidates };
  }
  // The coordinator reserves integer millicredits. Keep measured units in
  // the study ledger and account for control jobs separately from workers.
  const cao = createCAO({ seed, inventory, campaigns, budget, concurrency }, {
    observe, retainHistory: false, context: () => ({}),
    price(link, profile) {
      next = tasks.get(link.target);
      return next ? Math.max(1, Math.round(next.credits * 1000)) : profile.credits;
    },
    allocate(id, _link, cost, balances) {
      if (next && !next.active) return "activation";
      if (initial.busy.filter(t => t > hour).length + inFlight.length >= concurrency) return "prior leases";
      const states = balances();
      const held = sum(states.map(s => s.id === id ? 0 :
        Math.max(0, campaigns.find(c => c.id === s.id).reservation - s.committed)));
      if (held + cost + sum(states.map(s => s.committed)) > budget) return "reserved";
    },
    runtime: () => ({ submit() {
      const job = { id: next?.target ?? `control-${hour}`, jobs: [{ usage: 0 }], task: next,
        end: hour + Math.max(1, Math.ceil(next ? next.runtime + next.wait : 1)), conclusion: null };
      inFlight.push(job);
      return job;
    } }),
    emit(type, e) {
      if (type !== "cao:decision") return;
      if (!e.repo) {
        if (e.stage === "executed") overhead += e.credits / 1000;
        return;
      }
      const repo = targets.get(e.repo).repo;
      trace.push({ repo, campaign: e.campaign, stage: e.stage, hour, worker: e.worker ?? null,
        reason: e.reason ?? null, mode: e.mode ?? null, runtime: tasks.get(e.target)?.runtime ?? null });
      if (e.stage === "rejected") add(repo, "rejected");
      if (e.stage !== "executed") return;
      const task = tasks.get(e.target);
      tasks.delete(e.target);
      touched.add(repo);
      visits.set(repo, (visits.get(repo) ?? 0) + 1);
      add(repo, "executions");
      add(repo, "credits", task.credits);
      add(repo, "runnerHours", task.runtime);
      add(repo, "tokens", task.tokens);
      if (!task.success || !task.proposed) return;
      add(repo, "proposals");
      queue.push({ ...task, ready: hour + task.delay, hours: task.hours + Number(e.mode === "review") });
    },
  }, { empirical: adapter });
  function step() {
    trace = [];
    daily = {};
    for (let h = 0; h < 24; h++, hour++) {
      for (const job of inFlight.slice()) if (job.end <= hour) {
        job.jobs[0].usage = Math.max(1, Math.round((job.task?.runtime ?? 1) * 3600));
        job.conclusion = !job.task || job.task.success ? "success" : "failure";
        inFlight.splice(inFlight.indexOf(job), 1);
      }
      cao.tick(hour);
      peak = Math.max(peak, queue.length);
    }
    let available = reviewers * 6;
    for (const item of queue.slice()) {
      if (item.ready >= hour || !available) continue;
      const used = Math.min(available, item.hours);
      available -= used;
      item.hours -= used;
      if (item.repo) add(item.repo, "attention", used);
      if (item.hours > 0) continue;
      queue.splice(queue.indexOf(item), 1);
      if (!item.accepted) continue;
      add(item.repo, "accepted");
      if (item.sustained && !item.incident) add(item.repo, "clean");
      if (item.incident) add(item.repo, "incidents");
      if (item.recurrent) add(item.repo, "recurrent");
      add(item.repo, "maintenance", item.maintenance);
      debt += item.maintenance;
      pending = Math.max(0, pending - 1);
    }
    // Keep outstanding tasks only; unselected candidates are not reservations.
    const running = new Set(inFlight.map(j => j.id));
    for (const id of tasks.keys()) if (!running.has(id)) tasks.delete(id);
    day++;
    return { daily, trace };
  }
  function read() {
    const workload = inventory.map(r => visits.get(r.repo) ?? 0);
    const organizations = new Map();
    for (const [i, r] of inventory.entries()) {
      const id = r.organization ?? r.name.split("/")[0];
      const group = organizations.get(id) ?? { executions: 0, repositories: 0 };
      group.executions += workload[i];
      group.repositories++;
      organizations.set(id, group);
    }
    const organizationInequality = gini([...organizations.values()].map(g => g.executions / g.repositories));
    return { day, ...totals, overhead, reviewQueue: queue.length, peak, hidden: pending, debt,
      coverage: touched.size / inventory.length, inequality: gini(workload), organizationInequality,
      saturation: totals.rejected / Math.max(1, totals.executions + totals.rejected) };
  }
  return { step, read };
}

export function twinTrial(seed, { limit }) {
  const inventory = Array.from({ length: 12 }, (_, i) => ({ name: `synthetic/r${i}`, id: i + 1, repo: `r${i}` }));
  const worker = { workflow: "maintenance", minutes: 30, credits: 1000 };
  const campaign = { id: "maintenance", version: 1, model: "empirical", strategy: "rank",
    schedule: { start: 0, every: 24 }, policy: { mode: "review", "max-repositories": limit,
      workers: { fix: { workflow: worker.workflow } } }, workers: { fix: worker }, cooldown: 0, perTarget: 1,
    resources: { budget: 1000000, concurrency: 8, dispatches: limit, orchestrator: worker }, reservation: 0 };
  return enterpriseTrial(seed, { inventory, policy: { campaigns: [campaign], budget: 1000000, concurrency: 8, reviewers: 1 },
    initial: { reviewQueue: 2, hidden: 5, debt: 4, busy: [] } });
}
