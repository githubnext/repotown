// Illustrative continuation host for the CAO coordinator. Decisions use
// pre-dispatch signals; only the execution host sees the sampled outcomes.
import { createCAO } from "./cao.js";
import { transaction, transactionId } from "./economic-accounting.js";
import { boundedService } from "./centralization.js";
import { createLifecycleRecorder, projectTemporalResolution, reduceEnterpriseFlow } from "./enterprise-measurement.js";
import { sum } from "./experiment-statistics.js";
import { fail, random } from "./util.js";
import { journalCheckpoint, openJournal, verifyReplay } from "./checkpoint.js";

export const flows = ["executions", "credits", "tokens", "runnerHours", "proposals", "accepted", "clean",
  "incidents", "attention", "maintenance", "recurrent", "rejected", "reviewed"];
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

// Fluid service: parallel reviewers can jointly advance one request. The
// ordinary twin settles a daily budget; replay supplies a clipped shift.
export function* twinReviewService(items, start, end, poolSize) {
  const capacity = (end - start) * poolSize;
  let available = capacity;
  for (const item of items) {
    if (item.ready >= end || !available) continue;
    const consumedBefore = capacity - available;
    const used = boundedService(item.hours, available);
    available -= used;
    item.hours -= used;
    const wallStart = Math.min(end, Math.max(item.ready, start + consumedBefore / poolSize));
    const wallEnd = Math.min(end, wallStart + used / poolSize);
    yield { item, used, wallStart, wallEnd, available };
  }
}

export function enterpriseTrial(seed, input, lineage = {}) {
  const { inventory, policy, initial, parameters = {}, family = "feedback", arrivals, sample,
    reviewMode = "pooled", reviewerCalendar = false, backlogMode = "persistent",
    infrastructureMode = "shared", agentMode = "fixed" } = input;
  const { campaigns, budget, concurrency } = policy;
  let reviewers = policy.reviewers, staffed = 0, shifts = 0;
  const decisions = [];
  const targets = new Map(inventory.map(r => [r.name, r]));
  const teamOf = repo => targets.get(repo)?.team ?? targets.get(repo)?.organization ?? repo;
  const teams = [...new Set(inventory.map(r => teamOf(r.name)))];
  const inFlight = [], tasks = new Map(), touched = new Set(), visits = new Map();
  const teamClean = new Map(), agentHistory = new Map();
  const recorder = createLifecycleRecorder();
  const queue = Array.from({ length: initial.reviewQueue }, (_, idx) => {
    const itemId = `initial-review-${idx + 1}`;
    /** @type {Record<string, any>} */
    const causal = {
      itemId,
      repositoryId: null,
      teamId: teams[0] ?? null,
      organizationId: teams[0] ?? null,
      workerId: null,
    };
    recorder.record({
      ...causal,
      at: 0, type: "queue_entered", stage: "review", reason: "initial_backlog",
    });
    return { itemId, causal, ready: 0, hours: 1, repo: null, team: teams[0] ?? null,
      accepted: false, sustained: false, incident: false, recurrent: false, maintenance: 0 };
  });
  let day = 0, hour = 0, debt = initial.debt, pending = initial.hidden, next, trace, daily, cancellations = 0;
  let peak = queue.length, overhead = 0, reviewSaturationHours = 0, budgetExhaustionDay = -1, rejectSeq = 0;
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
      const team = teamOf(repo);
      const teamQueue = queue.filter(item => item.repo && teamOf(item.repo) === team).length;
      const context = { ...row, campaign: spec.id, version: spec.revision, worker,
        load: teamQueue > reviewers ? "busy" : "normal" };
      const candidate = sample?.("candidate", context, u);
      const demand = arrivals?.[day]?.[repo] ?? Number(u("arrival") < .65);
      const extra = family === "feedback" ? Math.min(.35, (debt + pending) / (inventory.length * 10)) : 0;
      let eligible = candidate ? Number(candidate.eligible) : .5 + .25 * Number(demand > 0);
      const history = agentHistory.get(`${team}/${worker}`) ?? { decisions: 0, accepted: 0 };
      if (agentMode === "adaptive") {
        const observedSuccess = history.decisions ? history.accepted / history.decisions : .5;
        const pressure = Math.min(1, teamQueue / Math.max(1, reviewers * 6));
        eligible = Math.max(.05, Math.min(.95, eligible + (observedSuccess - .5) * .3 - pressure * .2));
      }
      if (u("gate") >= eligible * (parameters.exposure ?? 1) + extra) continue;
      const activation = sample?.("activation", context, u);
      const result = sample?.("result", context, u);
      const complexity = 1 + Math.floor(4 * u("complexity"));
      const outputRate = agentMode === "adaptive"
        ? Math.max(.1, Math.min(.95, .72 + (history.decisions ? (history.accepted / history.decisions - .5) * .2 : 0)))
        : .72;
      const proposed = result?.proposed ?? (u("output") < outputRate);
      const task = { worker, target: key(hour, spec.id, worker, repo), repo, team,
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
    observe, retainHistory: false, creditScale: 1000, context: () => ({}),
    price(link, profile) {
      next = tasks.get(link.target);
      return next ? Math.max(1, Math.round(next.credits * 1000)) : profile.credits;
    },
    allocate(id, _link, cost, balances) {
      if (next && !next.active) return "activation";
      if (initial.busy.filter(t => t > hour).length + inFlight.length >= concurrency) return "prior leases";
      if (infrastructureMode === "isolated" && next &&
          inFlight.filter(job => job.task?.team === next.team).length >= Math.max(1, Math.floor(concurrency / teams.length)))
        return "team capacity";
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
        if (e.stage === "executed" && e.transaction.stage === "settled") {
          overhead += e.transaction.quantities.credits;
          input.receipt?.(e.transaction);
        }
        return;
      }
      const row = targets.get(e.repo);
      const repo = row.repo;
      const team = teamOf(repo);
      const organization = row.organization ?? team;
      trace.push({ repo, campaign: e.campaign, stage: e.stage, hour, worker: e.worker ?? null,
        reason: e.reason ?? null, mode: e.mode ?? null, runtime: tasks.get(e.target)?.runtime ?? null });
      if (e.stage === "rejected") {
        add(repo, "rejected");
        const itemId = e.target ?? `rejected-${day}-${hour}-${++rejectSeq}`;
        const causal = {
          itemId, campaignId: e.campaign, repositoryId: repo, teamId: team, organizationId: organization,
          workerId: e.worker ?? null, workflowId: e.workflow ?? "maintenance",
          dispatchId: e.orchestration != null ? `orch-${e.orchestration}` : null,
        };
        recorder.record({ ...causal, at: hour, type: "arrived", stage: "admission" });
        recorder.record({ ...causal, at: hour, type: "rejected", stage: "admission", reason: e.reason ?? "rejected" });
        if (budgetExhaustionDay < 0 && (e.reason === "enterprise budget" || e.reason === "campaign budget")) {
          budgetExhaustionDay = day;
        }
        return;
      }
      if (e.stage === "admitted") {
        const task = tasks.get(e.target);
        const resourceId = infrastructureMode === "isolated" ? `${team}/runners` : "fleet/runners";
        const causal = {
          itemId: e.target, campaignId: e.campaign, repositoryId: repo, teamId: team, organizationId: organization,
          workerId: e.worker ?? null, workflowId: e.workflow ?? "maintenance",
          runId: e.run ?? e.target, dispatchId: e.dispatch != null ? `dispatch-${e.dispatch}` : null,
        };
        if (task) {
          task.admittedAt = hour;
          task.causal = causal;
          task.runnerResourceId = resourceId;
        }
        recorder.record({ ...causal, at: hour, type: "arrived", stage: "admission" });
        recorder.record({ ...causal, at: hour, type: "admitted", stage: "admission" });
        recorder.record({ ...causal, at: hour, type: "queue_entered", stage: "runner" });
        recorder.record({ ...causal, at: hour, type: "resource_acquired", stage: "runner",
          resourceType: "runner", resourceId, units: 1 });
        return;
      }
      if (e.stage !== "executed") return;
      const task = tasks.get(e.target);
      tasks.delete(e.target);
      // The wallet gates rounded millicredits. Sampled usage is the physical
      // observation; never add the coordinator's rounded quote to it.
      const usage = { credits: task.credits, runnerHours: task.runtime, tokens: task.tokens };
      input.receipt?.(transaction({ ...e.transaction, id: transactionId("twin", e.target), source: "enterprise-twin",
        repository: repo, organization, quantities: usage, allocation: e.transaction.id }));
      const causal = task.causal ?? {
        itemId: e.target, campaignId: e.campaign, repositoryId: repo, teamId: team, organizationId: organization,
        workerId: e.worker ?? null, workflowId: e.workflow ?? "maintenance",
        runId: e.run ?? e.target, dispatchId: e.dispatch != null ? `dispatch-${e.dispatch}` : null,
      };
      const admittedAt = task.admittedAt ?? hour;
      const waitEnd = Math.min(hour, admittedAt + task.wait);
      const resourceId = task.runnerResourceId ?? (infrastructureMode === "isolated" ? `${team}/runners` : "fleet/runners");
      recorder.record({ ...causal, at: waitEnd, type: "queue_exited", stage: "runner", durationHours: task.wait });
      recorder.record({ ...causal, at: waitEnd, type: "service_started", stage: "runner" });
      recorder.record({ ...causal, at: hour, type: "service_completed", stage: "runner",
        durationHours: task.runtime, outcome: task.success ? (task.proposed ? "proposal" : "noop") : "failure" });
      recorder.record({ ...causal, at: hour, type: "resource_released", stage: "runner",
        resourceType: "runner", resourceId, units: 1 });
      touched.add(repo);
      visits.set(repo, (visits.get(repo) ?? 0) + 1);
      add(repo, "executions");
      for (const [key, value] of Object.entries(usage)) add(repo, key, value);
      if (!task.success || !task.proposed) return;
      add(repo, "proposals");
      const ready = hour + task.delay;
      const reviewHours = task.hours + Number(e.mode === "review");
      queue.push({ ...task, itemId: causal.itemId, causal, ready, hours: reviewHours });
      recorder.record({ ...causal, at: ready, type: "queue_entered", stage: "review" });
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
    const processReviews = (items, capacity, poolSize, poolId) => {
      let available = capacity;
      for (const slice of twinReviewService(items, hour - 6, hour, poolSize)) {
        const { item, used, wallStart, wallEnd } = slice;
        available = slice.available;
        const wallDur = Math.max(0, wallEnd - wallStart);
        const causal = item.causal ?? {
          itemId: item.itemId ?? `review-${day}-${hour}`,
          repositoryId: item.repo ?? null,
          teamId: item.repo ? teamOf(item.repo) : (item.team ?? teams[0] ?? null),
          organizationId: item.repo ? (targets.get(item.repo)?.organization ?? teamOf(item.repo)) : (teams[0] ?? null),
          workerId: item.worker ?? null,
        };
        recorder.record({ ...causal, at: wallStart, type: "queue_exited", stage: "review" });
        recorder.record({ ...causal, at: wallStart, type: "service_started", stage: "review" });
        recorder.record({ ...causal, at: wallStart, type: "resource_acquired", stage: "review",
          resourceType: "reviewer", resourceId: poolId, units: 1 });
        if (item.repo) add(item.repo, "attention", used);
        if (item.repo) input.receipt?.(transaction({ id: transactionId("twin", item.itemId, "review", wallStart),
          source: "enterprise-twin", clock: "hour", time: wallEnd, category: "verification",
          repository: item.repo, organization: causal.organizationId, automation: causal.workflowId,
          work: item.itemId, actor: poolId, quantities: { humanHours: used } }));
        if (item.hours > 0) {
          recorder.record({ ...causal, at: wallEnd, type: "service_interrupted", stage: "review",
            durationHours: wallDur, effortHours: used, reason: "shift_end" });
          recorder.record({ ...causal, at: wallEnd, type: "resource_released", stage: "review",
            resourceType: "reviewer", resourceId: poolId, units: 1 });
          recorder.record({ ...causal, at: wallEnd, type: "queue_entered", stage: "review", reason: "shift_resume" });
          continue;
        }
        queue.splice(queue.indexOf(item), 1);
        add(item.repo, "reviewed");
        const accepted = item.accepted && item.sustained && !item.incident;
        recorder.record({ ...causal, at: wallEnd, type: "service_completed", stage: "review",
          durationHours: wallDur, effortHours: used,
          outcome: accepted ? "clean" : (item.accepted ? "accepted_with_issue" : "rejected_in_review") });
        recorder.record({ ...causal, at: wallEnd, type: "resource_released", stage: "review",
          resourceType: "reviewer", resourceId: poolId, units: 1 });
        if (item.accepted) add(item.repo, "accepted");
        if (accepted) {
          add(item.repo, "clean");
          const team = teamOf(item.repo);
          teamClean.set(team, (teamClean.get(team) ?? 0) + 1);
        }
        const team = item.repo ? teamOf(item.repo) : teams[0];
        const worker = item.worker ?? "fix";
        const history = agentHistory.get(`${team}/${worker}`) ?? { decisions: 0, accepted: 0 };
        history.decisions++;
        history.accepted += Number(accepted);
        agentHistory.set(`${team}/${worker}`, history);
        if (!item.accepted) continue;
        if (item.incident) add(item.repo, "incidents");
        if (item.recurrent) add(item.repo, "recurrent");
        add(item.repo, "maintenance", item.maintenance);
        if (item.maintenance > 0 || item.recurrent) {
          recorder.record({ ...causal, parentId: causal.itemId, itemId: `${causal.itemId}:rework`,
            at: wallEnd, type: "rework_scheduled", stage: "rework", effortHours: item.maintenance,
            reason: item.recurrent ? "recurrent_defect" : "maintenance_followup" });
        }
        debt += item.maintenance;
        pending = Math.max(0, pending - 1);
      }
      if (available <= 1e-9 && capacity > 0) {
        reviewSaturationHours += 6 * (poolSize / Math.max(1, reviewers));
      }
    };
    if (!reviewerCalendar || day % 7 < 5) {
      staffed += reviewers;
      shifts++;
      if (reviewMode === "calendar") {
        const perTeam = reviewers / teams.length;
        for (const team of teams) {
          processReviews(queue.filter(item => !item.repo || teamOf(item.repo) === team), perTeam * 6, perTeam, `${team}/reviewers`);
        }
      } else {
        processReviews(queue.slice(), reviewers * 6, reviewers, "fleet/reviewers");
      }
    }
    if (backlogMode === "weekly-cancel" && day % 7 === 6) {
      for (const item of queue) {
        const causal = item.causal ?? {
          itemId: item.itemId ?? `canceled-${day}-${hour}`,
          repositoryId: item.repo ?? null,
          teamId: item.repo ? teamOf(item.repo) : (item.team ?? teams[0] ?? null),
        };
        recorder.record({ ...causal, at: hour, type: "canceled", stage: "review",
          reason: "weekly-cancel", outcome: "canceled" });
      }
      cancellations += queue.length;
      queue.splice(0, queue.length);
    }
    // Keep outstanding tasks only; unselected candidates are not reservations.
    const running = new Set(inFlight.map(j => j.id));
    for (const id of tasks.keys()) if (!running.has(id)) tasks.delete(id);
    day++;
    return { daily, trace };
  }
  function read() {
    const wallet = cao.snapshot();
    if (wallet.spent + wallet.reserved > budget || queue.length + totals.reviewed + cancellations !== initial.reviewQueue + totals.proposals)
      throw new Error("Enterprise campaign-surge resource or review ledger is not conserved.");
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
    const teamInequality = gini(teams.map(team => teamClean.get(team) ?? 0));
    return { day, ...totals, overhead, reviewQueue: queue.length, peak, hidden: pending, debt,
      coverage: touched.size / inventory.length, inequality: gini(workload), organizationInequality,
      teamInequality, cancellations,
      saturation: totals.rejected / Math.max(1, totals.executions + totals.rejected) };
  }
  function inspect(inspectOptions = {}) {
    const horizonHours = Math.max(hour, 0);
    const events = recorder.snapshotEvents(horizonHours);
    const flow = reduceEnterpriseFlow(events, {
      horizonHours,
      teams,
      runnerCapacity: concurrency,
      reviewerCapacity: shifts ? staffed / shifts : reviewers,
      reviewerShiftHoursPerDay: 6,
      reviewerCalendar,
      reviewSaturationHours,
      initialReviewQueue: initial.reviewQueue,
      surgeWindowHours: inspectOptions.surgeWindowHours ?? [14 * 24, 21 * 24],
      debt,
      budgetExhaustionDay,
      stationaryWindow: inspectOptions.stationaryWindow ?? null,
    });
    const temporal = inspectOptions.includeTemporal === false
      ? null
      : projectTemporalResolution(events, { horizonHours });
    return { events, flow, temporal };
  }
  function staff(count) {
    if (!Number.isSafeInteger(count) || count < 0 || count > 10000 || decisions.at(-1)?.day === day)
      fail("Expected one reviewer capacity decision per day");
    decisions.push({ day, reviewers: count });
    reviewers = count;
  }
  function checkpoint() {
    if (sample || input.receipt || day > 366) fail("Twin checkpoints require a bounded, self-contained trial");
    return journalCheckpoint("twin/1", { seed, input }, "day", day, decisions,
      { demand: hour, enterprise: hour, workflow: hour },
      { state: read(), queue, inFlight, wallet: cao.save(), events: recorder.events() }, lineage);
  }
  return { step, read, inspect, staff, checkpoint };
}

export function restoreTwin(saved, intervention = null) {
  const cut = openJournal(saved, "twin/1", "day", 366);
  const { origin: { seed, input }, commands } = cut.domains;
  const lineage = { parent: cut.parent, intervention: cut.intervention };
  const trial = enterpriseTrial(seed, input, lineage);
  let day = 0;
  for (const command of commands) {
    if (!Number.isInteger(command.day) || command.day < day || command.day > cut.clock.position)
      fail("Invalid staffing calendar");
    while (day < command.day) { trial.step(); day++; }
    trial.staff(command.reviewers);
  }
  while (day < cut.clock.position) { trial.step(); day++; }
  verifyReplay(saved, trial);
  if (intervention !== null) {
    if (Object.keys(intervention).length !== 1) fail("Expected a reviewer intervention");
    trial.staff(intervention.reviewers);
    Object.assign(lineage, { parent: saved.id, intervention: { reviewers: intervention.reviewers } });
  }
  return trial;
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

const surgeRandom = (seed, ...parts) => random(key(seed, ...parts))();

function surgeArrivals(seed, inventory, days, demandMode) {
  return Array.from({ length: days }, (_, day) => Object.fromEntries(inventory.map(({ repo }) => {
    const weekday = day % 7;
    const pulse = day >= 14 && day < 21;
    const probability = demandMode === "generated"
      ? (pulse ? .9 : .55)
      : (pulse ? (weekday === 0 || weekday === 1 ? .9 : .65) : weekday < 5 ? .3 : .1);
    return [repo, Number(surgeRandom(seed, demandMode, day, repo) < probability)];
  })));
}

export function campaignSurgeTrial(seed, config) {
  const { mask = 0 } = config;
  if (!Number.isSafeInteger(mask) || mask < 0 || mask > 63) throw new RangeError("Invalid campaign-surge factor mask.");
  const level = bit => Boolean(mask & (1 << bit));
  const factors = {
    queueMode: level(0) ? "sampled" : "endogenous",
    reviewMode: level(1) ? "calendar" : "pooled",
    demandMode: level(2) ? "frozen-synthetic" : "generated",
    backlogMode: level(3) ? "weekly-cancel" : "persistent",
    infrastructureMode: level(4) ? "isolated" : "shared",
    agentMode: level(5) ? "adaptive" : "fixed",
  };
  const teamCount = 4, repositoriesPerTeam = 5, days = config.days ?? 42;
  const inventory = Array.from({ length: teamCount * repositoriesPerTeam }, (_, i) => {
    const team = `team-${Math.floor(i / repositoriesPerTeam) + 1}`;
    const repo = `${team}/repo-${i % repositoriesPerTeam + 1}`;
    return { name: repo, id: i + 1, repo, team, organization: team };
  });
  const worker = { workflow: "maintenance", minutes: 30, credits: 1000 };
  const campaign = { id: "maintenance", version: 1, model: "empirical", strategy: "rank",
    schedule: { start: 0, every: 24 }, policy: { mode: "review", "max-repositories": inventory.length,
      workers: { fix: { workflow: worker.workflow } } }, workers: { fix: worker }, cooldown: 0, perTarget: 1,
    resources: { budget: 1000000, concurrency: 12, dispatches: inventory.length, orchestrator: worker }, reservation: 0 };
  const sample = factors.queueMode === "sampled" ? (name, _context, u) => name === "result"
    ? { queueHours: [0, 1, 2, 4][Math.floor(u("sampled-queue") * 4)] } : null : undefined;
  const model = enterpriseTrial(seed, {
    inventory,
    policy: { campaigns: [campaign], budget: 1000000, concurrency: 12, reviewers: 8 },
    initial: { reviewQueue: 0, hidden: 0, debt: 0, busy: [] },
    arrivals: surgeArrivals(seed, inventory, days, factors.demandMode),
    sample,
    reviewMode: factors.reviewMode,
    reviewerCalendar: true,
    backlogMode: factors.backlogMode,
    infrastructureMode: factors.infrastructureMode,
    agentMode: factors.agentMode,
  });
  let peakAfterSurge = 0, peakDay = null, recoveryDays = -1;
  let cachedInspectDay = -1, cachedInspect = null;
  function step() {
    model.step();
    const state = model.read();
    if (state.day >= 14 && state.day <= 21 && state.reviewQueue >= peakAfterSurge) {
      peakAfterSurge = state.reviewQueue;
      peakDay = state.day;
    } else if (peakDay !== null && recoveryDays < 0 && state.day > peakDay && state.reviewQueue === 0) {
      recoveryDays = state.day - peakDay;
    }
    return state;
  }
  function inspect(inspectOptions = {}) {
    const curDay = model.read().day;
    if (!inspectOptions.stationaryWindow && inspectOptions.includeTemporal !== false && cachedInspectDay === curDay && cachedInspect) {
      return cachedInspect;
    }
    const result = model.inspect(inspectOptions);
    if (!inspectOptions.stationaryWindow && inspectOptions.includeTemporal !== false) {
      cachedInspectDay = curDay;
      cachedInspect = result;
    }
    return result;
  }
  function read() {
    const base = model.read();
    const { flow } = inspect({ includeTemporal: false });
    return { ...base, ...flow.scalars, recoveryDays, peakAfterSurge, ...Object.fromEntries(
      Object.entries(factors).map(([name, value]) => [`factor${name[0].toUpperCase()}${name.slice(1)}`, value === "sampled" ||
        value === "calendar" || value === "frozen-synthetic" || value === "weekly-cancel" ||
        value === "isolated" || value === "adaptive" ? 1 : 0]),
    ) };
  }
  return { step, read, inspect };
}
