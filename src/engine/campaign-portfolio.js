import { createActionRuntime } from "./action-runtime.js";
import { createCAO } from "./cao.js";
import { serviceCost } from "./economic-accounting.js";
import { operational } from "./automation-lifecycle.js";
import { centralization } from "./centralization.js";
import { maintenanceRisk } from "./automation-economics.js";
import { allocatePortfolio, inScope, portfolioContract } from "./campaign-allocation.js";
import { campaignAdapters, campaignModels, campaignSpec, dependencyEvidence, measuredUsage, portfolioModels,
  securityModels } from "./campaign-adapters.js";
import { securityOperations } from "./security-campaigns.js";
import { commonCause, concentration, overlap } from "./technology.js";
import { estimateObservedCount } from "./latent-estimation.js";
import { draw, whole } from "./playbooks/manifest.js";
import { mean, sum } from "./experiment-statistics.js";
import { fail } from "./util.js";
import { journalCheckpoint, openJournal, verifyReplay } from "./checkpoint.js";

const ratio = (a, b) => b ? a / b : 0;

export function campaignReviewPool() {
  const balances = new Map();
  const available = team => balances.get(team) ?? 0;
  const allocate = (team, hours) => balances.set(team, hours);
  return {
    allocate,
    allocateTeams(repositories, hours) {
      for (const team of new Set(repositories.map(repo => repo.team))) allocate(team, hours);
    },
    available,
    consume(team, hours) {
      if (!(hours >= 0 && hours <= available(team))) fail("Review allocation exceeded");
      balances.set(team, available(team) - hours);
    },
  };
}
const technology = (c, learning) => ({ family: c.stack, version: c.stack, engine: c.stack, instructions: c.stack,
  library: c.stack, pool: c.runner, store: c.runner, knowledge: learning, dataset: c.stack, rubric: c.stack });

/** @param {{ mask?: number, [key: string]: unknown }} [options] */
export function portfolioTrial(seed, options = {}) {
  const { mask = 7, ...input } = options;
  whole(mask, 0, 7, "coalition");
  return campaignPortfolio(seed, { version: 1, campaigns: campaignModels.filter((_, i) => mask & 2 ** i), ...input });
}

/** @param {number} seed @param {Partial<ReturnType<typeof import("./security-campaigns.js").securityContract>> &
 * {reserve?: number, budget?: number, policy?: string, ownership?: string, hosted?: number, overlap?: number,
 * telemetry?: number, lag?: number, repositories?: number, trace?: number}} input */
export function securityTrial(seed, input = {}) {
  const { reserve = 0, budget = 180, policy = "equal", ownership = "CAO", hosted = 4,
    overlap = 100, telemetry = 90, lag = 1, repositories = 10, trace = 0, ...security } = input;
  const campaigns = [...campaignModels, "assessment", { model: "assurance", reserve, requires: ["assessment"] },
    { model: "remediation", requires: ["assurance"] }];
  return campaignPortfolio(seed, { version: 1, campaigns, security, budget, policy, ownership, hosted, overlap,
    telemetry, lag, repositories, trace, every: 168, concurrency: 24, specialists: 6 });
}

// The ownership model owns all people, service, calendars, maintenance and
// costs. This intake replaces its generic service request, not its clock.
export function campaignPortfolio(seed, input, receipt = undefined) {
  const p = portfolioContract(input);
  const campaigns = p.campaigns.filter(c => c.enabled);
  const security = p.security && securityOperations(seed, p, campaigns, report);
  const byId = new Map(campaigns.map(c => [c.id, c]));
  const miss = commonCause(seed, p.concentration, 30);
  const events = [], path = [], covered = new Set(), outcomes = [], feedback = new Map();
  const records = new Map(), receipts = new Map(), active = new Map(), review = campaignReviewPool();
  const impaired = new Set(), services = new Map();
  const continuation = new Map();
  const materials = campaigns.map(c => technology(c, p.learning));
  const exposure = mean(materials.flatMap((a, i) => materials.slice(i + 1).map(b => overlap(a, b)))) ?? 0;
  const m = { proposals: 0, duplicates: 0, superseded: 0, failed: 0, adoptions: 0, escaped: 0, repaired: 0,
    manualDeliveries: 0, planned: 0, audits: 0, optimizations: 0, grouped: 0, discoveries: 0, unselected: 0,
    runnerQueue: 0, peakReview: 0, runnerWait: 0, observed: 0, hidden: 0, suspended: 0, blast: 0, recovery: 0,
    reviewQueue: 0, available: 0, delayed: 0, conflicts: 0, securityHours: 0, deploymentHours: 0, savings: 0,
    repairHours: 0, campaignRuns: 0, successfulRuns: 0 };
  let week, host, latest = 3, state, remaining, specialists, windows, atStop, competitorRuns = 0;
  for (const c of campaigns) {
    continuation.set(c.id, { last: new Map(), paused: false, reserve: 0 });
    receipts.set(c.id, { id: c.id, credits: 0, runs: 0, selected: 0, delivered: 0, failures: 0, unused: 0 });
    feedback.set(c.id, { decisions: 0, successes: 0 });
  }
  function log(stage, detail) {
    if (p.trace) events.push({ week, stage, ...detail });
  }
  function report(row, success) {
    for (const id of new Set(row.parents.map(a => a.campaign))) {
      if (draw(100, seed, row.id, id, "feedback") >= p.telemetry && !p.oracle) continue;
      host.later(Math.max(1, p.lag), () => {
        const f = feedback.get(id);
        f.decisions++;
        f.successes += Number(success !== (!p.oracle && draw(100, seed, row.id, id, "noise") < p.noise));
      });
    }
  }
  function close(repo, row, status) {
    if (row.pending) m.reviewQueue--;
    row.pending = false;
    if (row.source) active.set(row.source, active.get(row.source) - 1);
    row.source = null;
    log(status, { repo: repo.name, target: row.id, parents: row.parents });
    report(row, status === "adopted");
    if (status === "rejected") {
      repo.trust = Math.max(10, repo.trust - 15);
      row.failed = true;
      m.failed++;
      return;
    }
    repo.work.delete(row.id);
    if (status === "superseded") { m.superseded++; return; }
    if (row.kind === "dependency") repo.installed = row.version;
    if (row.kind === "optimization") {
      repo.optimized.add(row.workflow);
      repo.degraded = row.defective;
      m.optimizations++;
    }
    if (row.kind === "maintenance") repo.lastMaintenance = week;
    if (row.defective) {
      m.escaped++;
      add(repo, "repair", `repair-${row.id}`);
    }
    if (!row.parents.length) m.manualDeliveries++;
    else {
      m.adoptions++;
      repo.trust = Math.min(100, repo.trust + 4);
      if (p.stop && week >= p.stop) m.delayed++;
      for (const a of row.parents) receipts.get(a.campaign).delivered += 1 / row.parents.length;
    }
    const delay = week - row.at;
    if (p.trace) outcomes.push({ id: row.id, week, delay, parents: row.parents, clean: !row.defective });
  }
  function add(repo, kind, key, extra = {}) {
    const id = `${repo.id}/${key}`;
    if (!repo.work.has(id)) repo.work.set(id, { id, at: week, kind, parents: [], ...extra });
    return repo.work.get(id);
  }
  function prepare(repo) {
    const ticket = key => draw(100, seed, repo.id, key);
    if (!records.has(repo.name)) {
      Object.assign(repo, { installed: 0, work: new Map(), optimized: new Set(), trust: 80, lastMaintenance: -10,
        evidence: [], visible: !!p.oracle || ticket("telemetry") < p.telemetry, usage: [], ci: [], degraded: false,
        manualAsset: { ...host.control, repo, faults: new Map() } });
      records.set(repo.name, repo);
    }
    const age = week - repo.lastMaintenance;
    const risk = maintenanceRisk(repo.failures ?? 0, repo.checks ?? 0, repo.down, repo.tests ? 80 : 40);
    if (!week || ticket(`maintenance/${week}`) < p.recurrence * (age < 4 ? .15 : .5) * (1 + risk))
      add(repo, "maintenance", `maintenance-${week}`, { labelled: ticket(`label/${week}`) < 65 });
    if (ticket(`bug/${week}`) < 30) add(repo, "bug", `bug-${week}`, { labelled: true });
    if (repo.installed < latest && ![...repo.work.values()].some(r => r.kind === "dependency" && r.version === latest))
      add(repo, "dependency", `sdk-${latest}`, { version: latest });
    const work = [...repo.work.values()];
    const dep = work.findLast(r => r.kind === "dependency");
    const dependency = dep && !dep.pending && (!dep.planned || dep.failed) &&
      dependencyEvidence(seed, repo.name, repo.installed, dep.version, !!dep.failed);
    const issues = work.filter(r => !r.pending && (r.kind !== "dependency" || r.planned)).map(r => ({
      id: r.id, assigned: false, labels: r.labelled || r.planned ? ["help wanted"] : [], specificity: 85,
      bounded: true, maintenance: r.kind === "maintenance",
    }));
    const blockers = work.filter(r => r.failed && r.parents.length && !r.pending).map(r => ({ id: r.id, head: r.parents.length }));
    const usage = measuredUsage(repo.usage).map(r => ({ ...r, optimized: repo.optimized.has(r.workflow) }));
    repo.usage = [];
    repo.evidence.push({ issues, blockers, usage, dependency, recent: Number(age < 2), pressure: repo.team.pending / 40,
      outstanding: work.filter(r => r.pending).length, coverage: 1 - repo.tests / 2 });
    if (repo.evidence.length > (p.oracle ? 1 : p.lag + 1)) repo.evidence.shift();
    repo.signals = repo.visible && repo.evidence.length > (p.oracle ? 0 : p.lag) ? repo.evidence[0] : null;
    if (security && repo.signals) repo.signals.security = security.observe(repo);
    repo.attention = 0;
    repo.team.attention = 0;
    if (!services.has(repo.team)) services.set(repo.team, 0);
  }
  function admit(repo, row, c, quality, implemented = false) {
    if (row.pending || !repo.work.has(row.id)) return false;
    row.pending = true;
    row.source = c?.id;
    if (c) active.set(c.id, (active.get(c.id) ?? 0) + 1);
    m.reviewQueue++;
    m.peakReview = Math.max(m.peakReview, m.reviewQueue);
    const { team, regulated } = repo;
    const asset = repo.assets.find(a => a.workflow === c?.index + 1) ?? repo.manualAsset;
    const dependency = row.kind === "dependency";
    const check = () => repo.ci.push({ row, asset, quality, c });
    const build = () => {
      if (implemented) check();
      else host.maintain(asset, team, "repair", row.planned ? 3 + row.extra : 6, check, row.version ?? 1,
        dependency ? "action" : row.kind === "optimization" ? "prompt" : "integration");
    };
    if (regulated || dependency && row.version % 3 === 0) host.enqueue(asset, team, "specialist", 1, build);
    else build();
    return true;
  }
  function validate(repo, { row, asset, quality, c, run }) {
    host.charge(asset, repo.team, "ci", 0, run.jobs[0].usage / 60);
    const ticket = key => draw(100, seed, row.id, row.parents.length, week, key);
    const defect = ticket("quality") >= quality;
    const validation = c?.validation ?? 1;
    const passed = run.conclusion === "success" && !(defect && ticket("test") < 60 + 8 * validation);
    repo.checks = (repo.checks ?? 0) + 1;
    repo.failures = (repo.failures ?? 0) + Number(!passed);
    if (!passed) return close(repo, row, "rejected");
    host.enqueue(asset, repo.team, "review", 1 + validation + repo.regulated, () => {
      if (c && (ticket("accept") >= repo.trust || defect && ticket("review") < 25 * validation))
        return close(repo, row, "rejected");
      row.defective = defect;
      host.enqueue(asset, repo.team, "deploy", .25, () => {
        const stale = row.kind === "dependency" && repo.installed >= row.version ||
          row.kind === "optimization" && repo.optimized.has(row.workflow);
        close(repo, row, stale ? "superseded" : "adopted");
      });
    });
  }
  function apply(repo, c, task, result, trace) {
    if (securityModels.includes(c.model)) return campaignAdapters[c.model].apply({ repo, security }, task, result, trace);
    const { worker, target } = task;
    const parent = { campaign: c.id, dispatch: `${week}/${trace.dispatch}`, worker };
    if (worker === "token-auditor") { m.audits++; return { status: "audited", usage: task.usage }; }
    const recommendation = worker === "token-optimizer" && !repo.optimized.has(target);
    let row = repo.work.get(recommendation ? `${repo.id}/optimize-${target}` : target);
    if (worker === "update-planner") {
      row = repo.work.get(`${repo.id}/sdk-${Number(task.dependency.to.split(".")[1])}`);
      if (row && !row.planned && !row.pending) {
        row.planned = true;
        row.plannedAt = week;
        row.parents.push(parent);
        m.planned++;
        if (task.dependency.group.length > 1) m.grouped++;
        row.extra = Number(task.dependency.incompatible) + Number(!task.dependency.access) +
          Number(task.dependency.configuration) + Number(task.dependency.drift);
        return { status: "planned", issue: row.id, evidence: task.dependency };
      }
    }
    if (!row && !recommendation || row?.pending || worker === "update-planner" || worker === "issue-triage" && row.labelled) {
      m.duplicates++;
      if (row?.pending) m.conflicts++;
      return { status: "duplicate", reason: "already claimed or superseded" };
    }
    if (worker === "issue-triage") {
      row.labelled = true;
      row.parents.push(parent);
      return { status: "triaged" };
    }
    if ((active.get(c.id) ?? 0) >= c.outstanding) return { status: "deferred", reason: "proposal limit" };
    if (!row) row = add(repo, "optimization", `optimize-${target}`, { workflow: target });
    row.parents.push(parent);
    if (worker === "pr-upkeep") m.repaired++;
    m.proposals++;
    admit(repo, row, c, result.quality, worker !== "token-optimizer");
    return { status: "proposed", issue: row.id, parents: row.parents.slice() };
  }
  function runWeek(repositories) {
    const ci = [], demand = [], observed = [];
    let hidden = 0;
    const runtime = createActionRuntime({ seed, queueTimeout: 12 * 3600, pools: [
      { id: "hosted", labels: ["ubuntu-latest"], capacity: p.hosted },
      { id: "private", kind: "persistent", labels: ["linux"], capacity: p.selfHosted },
    ] });
    review.allocateTeams(repositories, p.review);
    for (const repo of repositories) {
      prepare(repo);
      for (const item of repo.ci.splice(0)) {
        const run = runtime.submit({ type: "workflow_dispatch", repository: repo.name, actor: "engineer" }, "ci",
          { runsOn: "ubuntu-latest", jobs: [{ id: "test", steps: ["test"], needs: [] }] }, { durations: { test: 1800 } });
        ci.push({ repo, ...item, run });
      }
      const visible = new Set(repo.signals?.issues.map(i => i.id));
      if (repo.signals?.dependency) visible.add(`${repo.id}/sdk-${repo.signals.dependency.to.split(".")[1]}`);
      for (const key of visible) observed.push({ key, source: "activity" });
      for (const key of repo.work.keys()) if (!visible.has(key)) hidden++;
    }
    m.observed = estimateObservedCount(observed, ["activity", "review"]).estimate;
    m.hidden = hidden;
    const start = week * 168, end = start + 168;
    const specs = new Map();
    for (const c of campaigns) {
      const stopped = p.stop && week >= p.stop || c.suspend && week >= c.suspend && (!c.resume || week < c.resume);
      const outage = p.outage && week + 1 === p.outage && c.stack === campaigns[0].stack;
      if (outage) {
        impaired.add(c.id);
        host.enqueue(host.control, host.platform, "rollback", 4, () => {
          impaired.delete(c.id);
          log("recovered", { campaign: c.id, stack: c.stack });
        });
      }
      if (stopped || impaired.has(c.id)) {
        m.suspended++;
        log("suspended", { campaign: c.id, stack: c.stack, reason: impaired.has(c.id) ? "common failure" : "schedule" });
        continue;
      }
      const accelerated = p.rebound > 1 && repositories.some(r => r.signals?.usage.some(u =>
        u.optimized && u.workflow.startsWith(`${c.model}-`)));
      const every = accelerated ? Math.max(1, Math.floor(c.every / p.rebound)) : c.every;
      const at = c.offset + Math.max(0, Math.ceil((start - c.offset) / every)) * every;
      if (at >= end) continue;
      const spec = { ...campaignSpec(c.model, { ...c, every, mode: "live", strategy: p.policy === "local" ? "local" : "rank",
        repositories: p.repositories, start: at, stop: end, budget: remaining, capability: p.capability,
        inventory: { "max-scan-repositories": p.repositories } }), priority: c.workerPriority, include: [] };
      Object.assign(spec.policy, c.policy);
      if (c.model === "assessment" && p.security.provider !== "human") {
        const panel = Math.max(1, p.security.agents);
        spec.workers.assess.credits *= panel;
        spec.workers.assess.minutes += 10 * (panel - 1);
      }
      if (c.runner === "self-hosted") for (const job of Object.values(spec.workers)) job.runsOn = ["self-hosted", "linux"];
      let count = 0, value = 0, cost = 0;
      for (const repo of repositories) {
        const a = repo.assets.find(a => a.workflow === c.index + 1);
        if (!operational(a) || a.faults.size || a.abandoned || !repo.signals) continue;
        const plan = campaignAdapters[c.model].plan(repo.signals, spec);
        spec.include.push(repo.id);
        for (const t of plan.tasks) if (spec.policy.workers[t.worker] && spec.policy.workers[t.worker].enabled !== false && !t.blocked) {
          count++;
          value += plan.score;
          cost += spec.workers[t.worker].credits;
        }
      }
      specs.set(c.id, spec);
      const f = feedback.get(c.id);
      demand.push({ c: { ...c, reserve: continuation.get(c.id).reserve }, demand: count, value, cost, ...f,
        risk: (1 + f.decisions - f.successes) / (2 + f.decisions) });
    }
    const held = sum(campaigns.filter(c => !specs.has(c.id)).map(c => continuation.get(c.id).reserve));
    const allocation = allocatePortfolio(p, week, demand, remaining - held);
    const definitions = allocation.map(({ c, limit, score, demand }) => {
      log("allocated", { campaign: c.id, score, demand, limit, stack: c.stack });
      const spec = specs.get(c.id);
      spec.resources.budget = limit;
      return spec;
    });
    const agents = Object.fromEntries(portfolioModels.map(model => [model, { ...campaignAdapters[model],
      outcome(repo, task, spec, key, time) {
        const c = byId.get(spec.id), bill = technology(c, p.learning);
        const execution = `${repo.id}/${task.worker}/${time}`;
        const common = miss(bill, p.ownership, week + 1, execution);
        if (common && draw(100, seed, execution, "degrade") < 50) {
          log("degraded", { campaign: c.id, repo: repo.name, stack: c.stack, target: task.target, bill });
          return { outcome: "failure" };
        }
        const context = { name: repo.name, surface: { maturity: repo.maturity, complexity: .5, coverage: .7,
          debt: repo.work.size }, pressure: repo.team.pending / 40, competing: repo.attention, trust: repo.trust / 100, recent: 0 };
        return { ...campaignAdapters[model].outcome(context, task, { ...spec,
          capability: Math.max(0, spec.capability - (repo.degraded ? 30 : 0)) }, key, time), campaign: c.id };
      },
      apply: (repo, task, result, trace) => apply(repo, byId.get(result.campaign), task, result, trace),
    }]));
    const selected = new Set(), jobs = new Map(), failures = new Set();
    const cao = createCAO({ seed, inventory: repositories.map(({ id, name }) => ({ id, name })),
      campaigns: definitions, budget: remaining, concurrency: p.concurrency }, {
      window: start, continuation: id => continuation.get(id),
      runtime: () => runtime, observe: name => records.get(name).signals, context: name => records.get(name),
      pressure: () => m.reviewQueue,
      price: ({ repo }, job) => records.get(repo)?.optimized.has(job.workflow) ? Math.ceil(job.credits / 2) : job.credits,
      allocate(id, link, credits, balances) {
        const ledger = balances();
        const others = ledger.filter(r => r.id !== id);
        if (credits + sum(ledger.map(r => r.committed)) +
          sum(others.map(r => Math.max(0, continuation.get(r.id).reserve - r.committed))) > remaining - held)
          return "reserved credits";
        if (sum(ledger.map(r => r.running)) + sum(others.map(r =>
          Math.max(0, byId.get(r.id).minimum - r.running))) >= p.concurrency) return "reserved service";
        if (!link.repo) return;
        const repo = records.get(link.repo);
        if (repo.attention >= p.perRepo || repo.team.attention >= p.attention) return "attention";
        if (p.policy === "review" && repo.signals.pressure * 40 + repo.team.attention * 2 >= p.review - p.reservedReview)
          return "review capacity";
      },
      emit(type, e) {
        if (type !== "cao:decision") return;
        if (e.transaction) receipt?.(e.transaction);
        const c = byId.get(e.campaign), r = receipts.get(c.id), repo = records.get(e.repo);
        if (security && securityModels.includes(c.model) && (e.stage === "rejected" || e.stage === "deferred"))
          security.blocked();
        if (e.stage !== "candidate" || e.eligible) log(e.stage, e);
        if (e.stage === "candidate" && e.eligible) m.discoveries++;
        if (e.stage === "selected") { r.selected++; covered.add(repo.name); selected.add(`${e.orchestration}/${e.repo}`); }
        if (e.stage === "admitted") {
          jobs.set(e.dispatch, e);
          if (repo) { repo.attention++; repo.team.attention++; }
        }
        if (e.stage !== "executed") return;
        const job = jobs.get(e.dispatch);
        jobs.delete(e.dispatch);
        m.runnerWait += Math.max(0, e.hour - job.hour - e.seconds / 3600);
        if (e.outcome === "failure") { failures.add(c.id); r.failures++; }
        const credits = e.transaction.stage === "settled" ? e.transaction.quantities.credits : 0;
        r.credits += credits;
        r.runs++;
        if (repo && e.seconds) {
          if (campaignModels.includes(c.model)) competitorRuns++;
          services.set(repo.team, services.get(repo.team) + 1);
          m.campaignRuns++;
          if (e.outcome === "success") m.successfulRuns++;
          repo.usage.push(e);
          m.savings += specs.get(c.id).workers[e.worker].credits - credits;
        }
        host.charge(repo?.assets.find(a => a.workflow === c.index + 1) ?? host.control,
          repo?.team ?? host.platform, repo ? "execution" : "orchestration", 0, e.seconds / 60, credits, undefined, e.transaction);
      },
    }, agents);
    // Jump over empty quarter-hours only. CAO and Actions still execute every
    // admission, completion, timeout and reservation in both fidelities.
    let t = start;
    while (t < end) {
      runtime.advance((t - start) * 3600);
      cao.tick(t);
      runtime.advance(runtime.now);
      m.runnerQueue = Math.max(m.runnerQueue, runtime.waiting);
      let next = end;
      for (const { schedule } of definitions) {
        const { start: at, every } = schedule;
        next = Math.min(next, t < at ? at : at + (Math.floor((t - at) / every) + 1) * every);
      }
      t = p.detailed || runtime.pending ? t + .25 : next;
    }
    runtime.advance(168 * 3600);
    for (const job of jobs.values()) if (!runtime.get(job.run).conclusion) runtime.cancel(job.run);
    cao.tick(end);
    for (const item of ci) validate(item.repo, item);
    const snapshot = cao.snapshot();
    if (snapshot.pending || snapshot.reserved) fail("Unsettled campaign window");
    remaining -= snapshot.spent;
    for (const c of snapshot.campaigns) {
      const window = continuation.get(c.id);
      window.paused = c.paused;
      const used = Math.min(window.reserve, c.spent);
      window.reserve -= used;
      receipts.get(c.id).unused -= used;
    }
    m.blast = Math.max(m.blast, failures.size);
    m.unselected += snapshot.history.filter(e => e.stage === "candidate" && e.eligible &&
      !selected.has(`${e.orchestration}/${e.repo}`)).length;
    for (const repo of repositories) {
      for (const row of repo.work.values()) {
        if (row.pending || week - (row.plannedAt ?? row.at) < (row.planned ? 2 : 3)) continue;
        if (row.kind === "dependency" && row.version < latest) { close(repo, row, "superseded"); continue; }
        if (row.kind === "optimization" && row.failed) { close(repo, row, "superseded"); continue; }
        admit(repo, row, null, 95);
      }
    }
  }
  const extension = {
    workflows: campaigns.map(c => c.index + 1),
    start(now) { week = now; security?.clock(now); },
    enrolled: (repo, i) => inScope(repo, campaigns.find(c => c.index === i - 1), p, seed),
    available: (team, kind) => kind === "review" ? review.available(team) :
      kind === "specialist" ? specialists : kind === "deploy" ? windows : Infinity,
    consume(team, kind, hours) {
      if (security && ["review", "specialist", "authorization"].includes(kind)) security.oversee(hours);
      if (kind === "repair") m.repairHours += hours;
      if (kind === "review") review.consume(team, hours);
      if (kind === "specialist") { specialists -= hours; m.securityHours += hours; }
      if (kind === "deploy") { windows -= hours; m.deploymentHours += hours; }
    },
    intake(h) {
      host = h;
      week = h.week;
      if (!(week % p.replenish)) {
        remaining = p.budget;
        m.available += remaining;
        for (const c of campaigns) {
          continuation.get(c.id).reserve = c.reserve;
          receipts.get(c.id).unused += c.reserve;
        }
      }
      if (week && (week + 1 === p.avalanche || draw(100, seed, week, "release") < p.frequency)) latest++;
      if (p.stop && week === p.stop) atStop = m.reviewQueue;
      specialists = p.specialists;
      windows = p.windows;
      if (!(week % 4)) for (const stack of new Set(campaigns.map(c => c.stack)))
        if (stack !== campaigns[0].stack) h.enqueue(h.control, h.platform, "operations", 2);
      security?.start(h);
      runWeek(h.repositories);
    },
  };
  const observe = receipt && (row => { if (row.transaction) receipt(row.transaction); });
  const model = centralization(seed, { strategy: p.ownership, from: p.ownership, start: "migration",
    repositories: p.repositories, staff: p.staff,
    heterogeneity: p.heterogeneity, learning: { policy: p.learning, recurrence: p.recurrence } }, observe, extension);
  function step() {
    const row = model.step(), repos = [...records.values()], campaigns = [...receipts.values()];
    const { teams, costs } = model.inspect(false);
    const teamValues = teams.map(t => Math.floor(t.product / 8)).sort((a, b) => a - b);
    const debt = sum(repos.map(r => r.work.size));
    const alerts = repos.filter(r => r.installed < latest - latest % 3).length;
    const spent = sum(campaigns.map(r => r.credits));
    if (spent !== row.credits || spent > m.available || Math.abs(sum(campaigns.map(r => r.delivered)) - m.adoptions) > 1e-6)
      fail("Unbalanced portfolio receipts");
    const clean = row.clean - m.escaped;
    const value = row.product * 60 - serviceCost(row, 2) - row.loss - row.liability - 180 * debt - 480 * m.escaped;
    const teamService = [...services.values()];
    state = { ...row, ...m, clean, value, debt, alerts, coverage: covered.size / repos.length, exposure,
      serviceGap: Math.max(...teamService) - Math.min(...teamService),
      unused: m.available - spent, saturation: ratio(spent, m.available),
      recovery: atStop == null ? 0 : atStop - m.reviewQueue,
      worstDecile: mean(teamValues.slice(0, Math.ceil(teamValues.length / 10))),
      concentration: concentration(campaigns.map(r => r.credits)).hhi ?? 0,
      freshness: mean(repos.map(r => Number(r.installed === latest))) };
    if (security) {
      Object.assign(state, security.read(row, costs), {
        competitorRuns,
        maintenanceBacklog: sum(repos.map(r => [...r.work.values()].filter(item => item.kind === "maintenance").length)),
      });
      state.value -= state.damage;
    }
    path.push({ ...state });
    return state;
  }
  function inspect() {
    const { teams, costs, graph } = model.inspect();
    return { events, path, outcomes, campaigns: [...receipts.values()], teams, costs,
      assets: graph.map(a => a.lifecycle), ...(security && { security: security.inspect() }) };
  }
  function checkpoint() {
    if (receipt || path.length > 12) fail("Portfolio checkpoints require a self-contained trial of at most 12 months");
    const week = path.length * 4;
    return journalCheckpoint("campaign/1", { seed, input }, "month", path.length, [],
      { enterprise: week, workflow: week, demand: week }, inspect());
  }
  return { step, read: () => state, inspect, checkpoint };
}

export function restoreCampaign(saved) {
  const cut = openJournal(saved, "campaign/1", "month", 12);
  const { seed, input } = cut.domains.origin;
  const trial = campaignPortfolio(seed, input);
  for (let i = 0; i < cut.clock.position; i++) trial.step();
  return verifyReplay(saved, trial);
}
