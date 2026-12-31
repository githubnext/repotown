import { governance } from "./portfolio-governance.js";
import { portfolioService } from "./economic-accounting.js";
import { levelAt } from "./playbooks/flow.js";
import { runnerPool } from "./playbooks/runners.js";
import { HOUR, nextAvailabilityChange, onDuty } from "./playbooks/calendar.js";
import { random, fail } from "./util.js";
import { DEFAULTS, sampleRun } from "./economy.js";
import { defineWorkflow } from "./workflow.js";
import { defineActions, TEST_STEPS, toYaml } from "./actions.js";
import { matchEvent } from "./action-language.js";
import { portfolioActions, portfolioWorkflow } from "./portfolio-actions.js";
import { actionConfig } from "./action-resources.js";
import { freeze } from "./playbooks/manifest.js";
import { decideTarget, offerTrigger } from "./playbooks/townbyte.js";
import { portfolioCommunity } from "./portfolio-community.js";
import { portfolioTown } from "./portfolio-town.js";
import { portfolioDecision } from "./playbooks/skills.js";
import { calendarTown, emergencyAvailable, portfolioCalendars, releaseAvailable, rosterAvailable, slotAvailable } from "./portfolio-calendars.js";
import { enterpriseSimulation, validateEnterprise } from "./enterprise.js";
import { portfolioObserver } from "./portfolio-provenance.js";
import { architectureSettings, createArchitecture, indexOfGraph, validateOperations } from "./software/graph.js";
import { planChange, total } from "./software/planning.js";
import { capacityBlocker, checkChange, landChange } from "./software/evolution.js";
import { restoreArchitecture, validatePlan } from "./playbooks/architecture.js";

const collections = { organization: "organizations", team: "teams", repository: "repositories",
  actor: "actors", work: "work", objective: "objectives", workflow: "workflows", channel: "channels" };
const strategies = ["priority", "dedicated", "fixed", "round-robin", "deadline", "expertise", "demand", "rotation", "reputation"];
const byId = rows => new Map(rows.map(row => [row.id, row]));
const compare = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const count = (n, min = 0) => Number.isSafeInteger(n) && n >= min;
const workflowPath = id => `.github/workflows/${id}.yml`;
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
  if (config.architecture) {
    config.architecture = architectureSettings(config.architecture);
    for (const c of config.architecture.components)
      if (requireId(repos, c.repo).town) fail("A native town owns its own architecture");
  }
  if (!count(config.switchCost ?? 1) || !count(config.handoffCost ?? 0) || !count(config.day ?? 8, 1) || !count(config.framesPerSlot ?? 75, 1))
    fail("Invalid portfolio clock or switch cost");
  for (const r of repos.values()) {
    if (r.org != null) requireId(orgs, r.org);
    if (!["detailed", "operational", "aggregate"].includes(r.fidelity ?? "operational")) fail("Unknown portfolio fidelity");
    if ("emergencyRelease" in r && typeof r.emergencyRelease !== "boolean") fail("Invalid emergency release policy");
    if ("releaseRiskThreshold" in r && !(Number.isFinite(r.releaseRiskThreshold) &&
        r.releaseRiskThreshold >= 0 && r.releaseRiskThreshold <= 1)) fail("Invalid release risk threshold");
    if ("deploymentOperators" in r) {
      if (!Array.isArray(r.deploymentOperators) || !r.deploymentOperators.length ||
          new Set(r.deploymentOperators).size !== r.deploymentOperators.length)
        fail("Invalid deployment operators");
      for (const id of r.deploymentOperators) if (["app", "agent"].includes(requireId(actors, id).kind))
        fail("Deployment operators must be human");
    }
    if (!count(r.reserved ?? 0)) fail("Invalid runner reservation");
    if (r.town) {
      const residents = r.town.residents;
      const nativeActions = r.town.simulation?.actions;
      if (nativeActions) {
        const { pools } = actionConfig({ capacity: 1, ...nativeActions });
        if (pools.length !== 1 || pools[0].max !== 1) fail("A native town has only one reserved runner");
      }
      if (r.fidelity !== "detailed" || r.reserved !== 1 || (orgs.get(r.org) ?? r).quota != null ||
          !Array.isArray(residents) || !residents.length || new Set(residents).size !== residents.length)
        fail("A native town requires detailed fidelity, residents and one reserved runner without a lifetime quota");
      for (const id of residents) if (["app", "agent"].includes(requireId(actors, id).kind))
        fail("Native residents must be human contributors");
    }
    const pool = r.org ?? r.id;
    reservations.set(pool, (reservations.get(pool) ?? 0) + (r.reserved ?? 0));
  }
  for (const p of [...orgs.values(), ...config.repositories.filter(r => !r.org)]) {
    if (!count(p.runners ?? 1) || !count(p.emergency ?? 0) ||
      (reservations.get(p.id) ?? 0) + (p.emergency ?? 0) > (p.runners ?? 1)) fail("Invalid runner capacity");
    if (p.runnerPools && (!Array.isArray(p.runnerPools) || !p.runnerPools.length ||
        p.runnerPools.some(lane => !lane.id || !count(lane.capacity)) ||
        p.runnerPools.reduce((n, lane) => n + lane.capacity, 0) !== p.runners - (reservations.get(p.id) ?? 0) - (p.emergency ?? 0)))
      fail("Named pools must partition shared runner capacity");
    for (const field of ["credits", "payroll", "agents", "deployments", "burst", "quota"])
      if (p[field] != null && !count(p[field])) fail(`Invalid ${field} budget`);
  }
  const playbooks = new Map();
  for (const a of actors.values()) {
    if (a.playbook != null) playbooks.set(a.id, offerTrigger(a.playbook, a.id));
    if (a.motivation != null && !(Number.isFinite(a.motivation) && a.motivation >= 0 && a.motivation <= 1))
      fail("Invalid motivation");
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
  const channels = byId(config.channels), teams = byId(config.teams);
  for (const r of repos.values()) if (r.primaryTeam && requireId(teams, r.primaryTeam).org !== r.org)
    fail("Primary team outside organization");
  for (const c of channels.values()) {
    requireId(orgs, c.org);
    if (!Array.isArray(c.repositories)) fail("Invalid channel");
    for (const repo of c.repositories) if (requireId(repos, repo).org !== c.org) fail("Channel outside organization");
    for (const actor of [...c.members ?? [], ...c.agents ?? []]) requireId(actors, actor);
    for (const team of c.teams ?? []) if (requireId(teams, team).org !== c.org) fail("Channel outside organization");
  }
  for (const f of workflows.values()) {
    requireId(orgs, f.org);
    requireId(actors, f.actor);
    if (!count(f.effort ?? 1, 1) || !count(f.at ?? 0)) fail("Invalid workflow rollout");
    for (const id of f.repositories ?? []) if (requireId(repos, id).org !== f.org) fail("Workflow outside organization");
    if (f.asset) {
      const { kind, owner, aw } = f.asset;
      if (!["actions", "action", "script", "bot", "tool", "shared", "agentic"].includes(kind) ||
          !/^[a-zA-Z0-9_-]+$/.test(f.id) || !["app", "agent"].includes(actors.get(f.actor).kind) || f.repositories?.length !== 1 ||
          ["agent", "app"].includes(requireId(actors, owner).kind)) fail("Invalid automation asset");
      if (kind === "agentic") {
        const spec = defineWorkflow(aw);
        if (spec.on !== "issues" || !spec.outputs.includes("create-pull-request"))
          fail("Maintenance requires an Issues workflow with a pull request safe output");
      } else if (aw) fail("Only an agentic asset can declare safe outputs");
      if (f.asset.actions) defineActions(f.asset.actions);
    }
  }
  for (const w of items.values()) {
    const repo = requireId(repos, w.repo);
    if ("releaseRisk" in w && !(Number.isFinite(w.releaseRisk) && w.releaseRisk >= 0 && w.releaseRisk <= 1))
      fail("Invalid release risk");
    if (w.operations) {
      validateOperations(w.operations);
      if (!(repo.town ? repo.town.simulation?.architecture : config.architecture)) fail("Missing portfolio architecture");
    }
    if (w.placements) {
      if (!Array.isArray(w.placements) || !w.component || !repo.org || repo.town || w.workflow || w.read || w.publish ||
          !count(w.moveCost, 1)) fail("Invalid component placements");
      for (const id of w.placements) {
        const target = requireId(repos, id);
        if (target.org !== repo.org || target.town) fail("Invalid placement scope");
      }
    }
    if (repo.town && (w.workflow || w.actions || w.ci || w.credits || w.candidates?.length || w.team || w.reviewTeam ||
        w.onCall || w.speculative || w.transferFrom || [w.actor, ...w.reviewers ?? []].some(id => !repo.town.residents.includes(id))))
      fail("Native work uses resident authors, reviewers and the town CI workflow");
    if (w.secondaryOnCall != null && (!w.incident || !w.onCall || !w.secondaryOnCall)) fail("A secondary rotation requires a primary incident rotation");
    for (const team of [w.team, w.reviewTeam, w.onCall, w.secondaryOnCall].filter(Boolean))
      if (requireId(teams, team).org !== repo.org) fail("Invalid work responsibility");
    if (w.publish && !requireId(channels, w.publish).repositories.includes(w.repo)) fail("Invalid publishing scope");
    if (w.read && (!requireId(channels, w.read.channel).repositories.includes(w.repo) ||
      !channels.get(w.read.channel).repositories.includes(w.read.repo))) fail("Invalid reading scope");
    if (w.transferFrom) requireId(repos, w.transferFrom);
    if (["admission", "checkOnly", "passedChecks", "failed", "failure", "suite", "jobs", "ciRun", "lease", "previousRun", "writer", "revision",
      "handoff", "doneAt", "movedFrom", "software", "execution", "pushRun"].some(k => Object.hasOwn(w, k)))
      fail("Runtime evidence must come from simulation");
    if (w.actions) defineActions(w.actions);
    if ("mainTest" in w && (typeof w.mainTest !== "boolean" || !w.product || repo.fidelity !== "detailed" ||
        repo.town || w.workflow || w.activity || w.branch && w.branch !== (repo.defaultBranch ?? "main")))
      fail("Main integration tests require detailed product work on the default branch");
    if ("repairsMain" in w && (!("mainTest" in w) || w.repairsMain === w.id ||
        items.get(w.repairsMain)?.repo !== w.repo || items.get(w.repairsMain).mainTest !== false))
      fail("A main repair must be a new product PR for the failed change");
    if (w.manualTestHours != null && (!count(w.manualTestHours, 1) || repo.fidelity !== "detailed" ||
        repo.town || w.workflow || w.activity || !Array.isArray(w.files)))
      fail("Manual tests require detailed, human-authored work with files");
    for (const id of [w.actor, ...w.candidates ?? [], ...w.reviewers ?? []]) requireId(actors, id);
    if (w.workflow && requireId(workflows, w.workflow).org !== repo.org) fail("Invalid workflow scope");
    if (w.automationId && (!workflows.get(w.automationId)?.asset ||
        !workflows.get(w.automationId).repositories.includes(w.repo))) fail("Invalid automation attribution");
    for (const risk of [w.runRisk, w.rejectionRisk]) if (risk != null &&
      (!workflows.get(w.workflow)?.asset || !Number.isFinite(risk) || risk < 0 || risk > 1)) fail("Invalid automation risk");
    if (w.workflowChange) {
      const { id, operation, destination, pins } = w.workflowChange;
      const target = requireId(workflows, id);
      if (pins) defineActions({ on: ["issues"], env: pins });
      if (!w.workflow && [w.actor, ...w.candidates ?? []].some(actor => ["agent", "app"].includes(actors.get(actor).kind)))
        fail("Automated workflow changes require a maintenance workflow");
      if (!target.asset || !target.repositories.includes(w.repo) || !["publish", "remove"].includes(operation) ||
          w.path !== workflowPath(id) || !w.ci || w.workflow && (workflows.get(w.workflow)?.asset?.kind !== "agentic" ||
            !workflows.get(w.workflow).repositories.includes(w.repo)) ||
          destination && (destination === id || operation !== "remove" || !workflows.get(destination)?.asset ||
            !workflows.get(destination).repositories.includes(w.repo)))
        fail("Invalid workflow file change");
    }
    if (!count(w.effort, 1) || !count(w.ci ?? 0) || !count(w.at ?? 0) || !count(w.credits ?? 0) ||
      w.deadline != null && !count(w.deadline) || w.checks != null && !Array.isArray(w.checks) ||
      !count(w.deploy ?? 0) || !Number.isFinite(w.priority ?? 0)) fail(`Invalid work estimate: ${w.id}`);
  }
  for (const item of [...config.work, ...config.objectives]) {
    for (const id of item.needs ?? []) requireId(items, id);
  }
  for (const o of config.objectives) if (!o.needs?.length || !Number.isFinite(o.value)) fail("Invalid portfolio objective");
  const index = { orgs, repos, actors, items, workflows, channels, reservations, playbooks, access: governance(config),
    calendar: portfolioCalendars(config) };
  validateEnterprise(config, index);
  return index;
}

export function definePortfolio(input) {
  const config = structuredClone(input);
  compile(config);
  return freeze(config);
}

const person = ({ id, motivation = .7 }) => ({ id, motivation, repo: null, task: null, spent: 0, switches: 0, lost: 0, recovery: 0,
  focusUntil: 0, fatigue: 0, experience: 0, local: [], interruptions: 0 });
function poolState(id) {
  const runs = runnerPool();
  runs.counts.deploy = { ...runs.counts.pr };
  return { id, busy: 0, spent: 0, payroll: 0, wait: 0, service: 0, capacity: 0, runs };
}
function ticket(w, repository) {
  const fidelity = repository.fidelity ?? "operational";
  // Aggregate service estimates replace individual durations, not identities or grants.
  const effort = fidelity === "aggregate" ? repository.meanEffort ?? w.effort : w.effort + (w.manualTestHours ?? 0);
  let ci = fidelity === "aggregate" && w.ci ? repository.meanCI ?? w.ci : w.ci ?? 0;
  let suite;
  if (fidelity === "detailed" && w.actions) {
    suite = portfolioWorkflow(w);
    ci = suite ? suite.jobs.reduce((n, job) => n + job.steps.length, 0) : 0;
  }
  if (!count(effort, 1) || !count(ci)) fail("Invalid aggregate estimates");
  const jobs = suite?.jobs.map(job => ({ ...job, phase: "queued", cursor: 0 }));
  return { ...w, ...(w.workflowChange || w.mainTest != null) && { branch: w.branch ?? repository.defaultBranch ?? "main" },
    ...(suite && { suite, jobs }), fidelity, ci, phase: "scheduled", remaining: effort, approvals: [], blocked: 0,
    waiting: 0, reviewWait: 0, queue: 0, paid: false };
}

// Time is integer service slots. Only arrived, unfinished items compete. Dependency
// notifications are delivered at the boundary, never during another town's turn.
export function createPortfolio(input, saved = null, observer = null, experimentalSkills = null) {
  let config = structuredClone(saved?.config ?? input), index = compile(config);
  const initial = structuredClone(saved?.initial ?? config);
  let time = saved?.time ?? 0;
  const events = structuredClone(saved?.events ?? []), commands = structuredClone(saved?.commands ?? []);
  const workflowFiles = new Map(structuredClone(saved?.workflowFiles ?? []));
  const workflowSpend = new Map(structuredClone(saved?.workflowSpend ?? []));
  const redMain = new Map(saved?.redMain);
  const delivered = new Set(saved?.delivered), active = new Set(), arrivals = new Map(), dependents = new Map();
  const work = byId(saved ? structuredClone(saved.work) : config.work.map(w => ticket(w, index.repos.get(w.repo))));
  const graph = saved ? restoreArchitecture(structuredClone(saved.architecture), config.architecture,
    events.filter(e => e.head).map(e => ({ id: e.head }))) : config.architecture && createArchitecture(config.architecture);
  if (saved && graph) for (const w of work.values()) validatePlan(w.software, graph);
  const people = byId(structuredClone(saved?.actors ?? config.actors.map(person)));
  const community = portfolioCommunity(config, structuredClone(saved?.community));
  const towns = new Map(), savedTowns = byId(structuredClone(saved?.towns ?? []));
  if (saved && (savedTowns.size !== saved.towns?.length || savedTowns.size !== config.repositories.filter(r => r.town).length ||
      config.repositories.some(r => r.town && !savedTowns.has(r.id)))) fail("Invalid native town set");
  for (const repo of config.repositories) if (repo.town)
    towns.set(repo.id, portfolioTown(calendarTown(repo, index.calendar), config.seed, savedTowns.get(repo.id), !!config.enterprise));
  const pools = byId(structuredClone(saved?.pools ?? [...config.organizations, ...config.repositories.filter(r => !r.org)].map(p => poolState(p.id))));
  const local = new Map([...people.values()].map(a => [a.id, byId(a.local)]));
  const disruptions = new Map(saved?.disruptions ?? []);
  const complete = item => (item.needs ?? []).every(id => work.get(id).phase === "done");
  const poolId = w => index.repos.get(w.repo).org ?? w.repo;
  const resource = id => index.orgs.get(id) ?? index.repos.get(id);
  observer?.access(time, index);
  const emit = (type, w, extra = {}) => {
    /** @type {Record<string, any>} */
    const event = { time, type, ...(w && { work: w.id, repo: w.repo }), ...extra };
    if (event.payroll != null || event.credits || type === "ci") {
      event.pool ??= poolId(w);
      if (w?.automationId) event.automation = w.automationId;
      if (w?.incident) event.incident = w.id;
    }
    events.push(event);
    observer?.event(event, index);
  };
  const actions = portfolioActions(config.seed ?? 1, index, saved?.actions, { pools, poolId, emit });
  const availableActor = id => rosterAvailable(index.actors.get(id), disruptions, time);
  const scheduled = id => availableActor(id) && !people.get(id).compensatoryDue && slotAvailable(index.calendar, id, time);
  const enterprise = enterpriseSimulation(config, saved?.enterprise, {
    get index() { return index; }, get time() { return time; },
    available: scheduled, work, people, pools, community, emit,
  });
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
      towns.get(w.repo)?.invalidate(id);
      actions.cancel(w, "revision invalidated");
      const revision = (w.revision ?? 1) + 1;
      const next = ticket({ ...index.items.get(id), revision }, index.repos.get(w.repo));
      if (w.ciRun) next.previousRun = w.ciRun;
      if (w.house) next.house = w.house;
      if (graph && w.movedFrom && indexOfGraph(graph).components.get(w.component)?.repo === w.movedFrom) {
        next.movedFrom = w.movedFrom;
        next.remaining += next.moveCost;
      }
      work.set(id, { ...next, phase: "scheduled", revision, waiting: w.waiting, queue: w.queue,
        reviewWait: w.reviewWait, blocked: w.blocked });
      active.delete(id);
      append(arrivals, time, id);
      emit("invalidate", w, { revision });
      for (const child of dependents.get(id) ?? []) pending.add(child);
    }
  }

  function placements(w) {
    if (!w.placements || w.movedFrom || w.writer || w.revision || !["blocked", "ready"].includes(w.phase)) return [];
    if (graph && !index.access.canWrite(w.actor, w.repo)) return [];
    return w.placements.filter(id => id !== w.repo && !index.repos.get(id).archived && index.access.canWrite(w.actor, id));
  }

  function command(change) {
    const { by, org, kind, id, patch } = change;
    if (enterprise && kind === "enterprise") {
      enterprise.management.request(by, org, id);
      commands.push({ time, change: structuredClone(change) });
      return;
    }
    if (!index.access.canManage(by, org) || index.actors.get(by)?.employed === false)
      fail("Unauthorized portfolio change");
    if (kind === "place") {
      const w = requireId(work, id);
      if (poolId(w) !== org || !placements(w).includes(change.repo)) fail("Invalid component placement");
      const from = w.repo, destination = index.repos.get(change.repo);
      const row = index.items.get(id);
      const moved = ticket({ ...row, repo: destination.id }, destination);
      if (!count(moved.remaining + row.moveCost, 1)) fail("Invalid relocation cost");
      row.repo = destination.id;
      moved.remaining += row.moveCost;
      work.set(id, { ...moved, movedFrom: from, phase: w.phase, blocked: w.blocked, waiting: w.waiting });
      commands.push({ time, change: structuredClone(change) });
      emit("place", moved, { actor: by, component: row.component, from, cost: row.moveCost });
      return;
    }
    if (kind === "enqueue") {
      const w = requireId(work, id);
      if (poolId(w) !== org || index.repos.get(w.repo).archived || !index.access.canWrite(by, w.repo) ||
          !towns.get(w.repo)?.enqueue(w, index.access, by)) fail("Cannot enqueue native work");
      commands.push({ time, change: structuredClone(change) });
      emit(kind, w, { actor: by });
      return;
    }
    if (kind === "rollback" || kind === "retry") {
      const w = requireId(work, id);
      if (kind === "retry" && w.pushRun && w.phase === "failed") fail("A failed main test requires a new repair PR");
      if (poolId(w) !== org || w.phase !== (kind === "rollback" ? "done" : "failed") ||
        !index.access.canWrite(by, w.repo)) fail("Invalid recovery action");
      commands.push({ time, change: structuredClone(change) });
      emit(kind, w, { actor: by });
      invalidate(id);
      return;
    }

    if (!Object.hasOwn(collections, kind) || kind === "objective" || !patch || !count(change.transition ?? 0) ||
      Object.keys(patch).some(k => ["id", "org", "__proto__"].includes(k))) fail("Invalid portfolio change");
    const next = structuredClone(config), rows = next[collections[kind]];
    const row = rows.find(r => r.id === id);
    if (kind === "workflow" && row && (row.asset || patch.asset) && Object.keys(patch).some(key => key !== "suspended"))
      fail("Managed workflows change through a reviewed workflow file");
    if (enterprise && kind === "actor" && (!row || Object.hasOwn(patch, "employed") && patch.employed !== false))
      fail("Use an authorized hiring proposal");
    if (kind === "repository" && Object.hasOwn(patch, "town") ||
        kind === "work" && row && towns.get(row.repo)?.active === id && Object.hasOwn(patch, "actor"))
      fail("Cannot replace a native board or an admitted author");
    if (kind === "work" && row && work.get(id).execution &&
        Object.keys(patch).some(k => !["priority", "reviewers", "reviewTeam"].includes(k)))
      fail("Cannot replace a work sponsor after execution starts");
    if (kind === "actor" && !row && (patch.installations || patch.kind === "app")) fail("Hiring cannot grant app installations");
    if (kind === "actor" && row) {
      if (!index.orgs.get(org).members?.includes(id) ||
        config.organizations.some(o => o.id !== org && o.members?.includes(id)) ||
        Object.keys(patch).some(k => !["strategy", "allocation", "focus", "employed", "calendar", "skills", "playbook"].includes(k)))
        fail("Outside staffing authority");
    } else if (kind === "work" && !row) {
      if (index.repos.get(patch.repo)?.org !== org || (patch.at ?? time) < time) fail("Invalid intake");
      if (patch.repairsMain && redMain.get(patch.repo) !== patch.repairsMain) fail("No matching failed main test");
    } else if (kind === "work") {
      if (poolId(row) !== org || !["scheduled", "blocked", "ready", "review"].includes(work.get(id).phase) ||
        work.get(id).phase === "review" && Object.keys(patch).some(k => !["priority", "reviewers", "reviewTeam"].includes(k)) ||
        Object.keys(patch).some(k => !["priority", "actor", "candidates", "reviewers", "team", "reviewTeam", "onCall"].includes(k)))
        fail("Cannot reassign this work");
    } else if (kind === "organization" ? id !== org : row ? row.org !== org : !["team", "repository", "actor", "workflow", "channel"].includes(kind))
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
    if (change.transition) {
      const affected = kind === "team" ? new Set([...index.access.members(id), ...candidate.access.members(id)]) :
        kind === "actor" ? [id] : fail("Transition costs apply to staffing changes");
      for (const actor of affected) {
        if (!index.orgs.get(org).members?.includes(actor) && actor !== id) continue;
        const until = Math.max(time, disruptions.get(actor) ?? 0) + change.transition;
        disruptions.set(actor, until);
        emit("transition", null, { actor, until, org });
      }
    }
    if (["organization", "repository"].includes(kind) &&
      ["runners", "runnerPools", "burst", "emergency", "quota", "reserved"].some(k => Object.hasOwn(patch, k))) actions.configure(candidate);
    if (kind === "repository" && patch.archived) for (const key of active) {
      const w = work.get(key);
      if (w.repo !== id) continue;
      actions.cancel(w, "repository archived");
      if (["queued", "running"].includes(w.phase)) {
        w.phase = "failed";
        emit("failed", w, { failure: "repository archived" });
      }
    }
    config = next;
    index = candidate;
    if (kind === "actor" && !row) { people.set(id, person(index.actors.get(id))); local.set(id, new Map()); }
    if (incoming) {
      work.set(id, incoming);
      append(arrivals, incoming.at, id);
      for (const predecessor of incoming.needs ?? []) append(dependents, predecessor, id);
    } else if (kind === "work") Object.assign(work.get(id), structuredClone(patch));
    enterprise?.capacity();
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
      case "reputation": return community.reputation(time, a.id, w);
      case "demand": return w.waiting + w.reviewWait;
      case "rotation": return Number(Object.keys(a.allocation ?? {})[Math.floor(time / (config.day ?? 8)) %
        Object.keys(a.allocation ?? {}).length] === w.repo);
      default: return w.priority ?? 0;
    }
  }

  // A slot grants one hour. A cross-repository impact is a coordination
  // requirement, not permission to write to another repository from this PR.
  function authorized(w, actor, plan) {
    const { components } = indexOfGraph(graph);
    const local = id => {
      const current = components.get(id)?.repo;
      return !current || current === w.repo ||
        w.component === id && w.movedFrom === current && index.access.canWrite(actor, current);
    };
    return index.access.canWrite(actor, w.repo) && plan.adapted.every(local) && plan.operations.every(op =>
      local(op.component) && (!op.node || op.node.repo === w.repo) &&
      (op.type !== "relocate" || op.repo === w.repo) && (op.type !== "merge" || local(op.other)) &&
      (op.type !== "invert" || local(op.edge.to)));
  }

  function quote(w, a, memory) {
    const declared = config.architecture.changes?.find(row => row.target === w.id);
    const operations = declared?.operations ?? w.operations ?? (w.component && [{ type: "implementation", component: w.component }]);
    if (!operations) return;
    const ops = w.movedFrom ? [{ type: "relocate", component: w.component, repo: w.repo }, ...operations] : operations;
    const team = w.team ?? config.teams.find(t => index.access.members(t.id).includes(a.id))?.id;
    const actor = { id: a.id, team, agent: ["app", "agent"].includes(a.kind),
      knowledge: c => memory.get(c.repo)?.knowledge ?? 0, canWrite: c => c?.repo === w.repo,
      connected: other => config.channels.some(channel => channel.teams?.includes(other) &&
        (channel.teams.includes(team) || channel.members?.includes(a.id))) };
    const seed = [config.seed, w.id, w.revision ?? 1];
    const plan = planChange(graph, config.architecture, { ...declared, target: w.id, operations: ops },
      actor, seed, w.remaining * 60, time * 3600);
    if (!authorized(w, a.id, plan)) fail(`Work ${w.id} cannot write outside its authorized placement`);
    w.software = plan;
    w.remaining = Math.max(1, Math.ceil(total(w.software.cost) / 60));
    emit("architecture-plan", w, { actor: a.id, predicted: w.software.predicted.slice(0, 8), slots: w.remaining });
  }

  function settleSoftware(w) {
    const plan = w.software, now = (time + 1) * 3600;
    if (!authorized(w, w.actor, plan)) {
      w.phase = "failed";
      emit("failed", w, { failure: "architecture placement changed" });
      return;
    }
    const seed = [config.seed, w.id, w.revision ?? 1];
    plan.violations = checkChange(graph, plan, config.architecture, now, seed);
    const rules = config.architecture.rules ?? [];
    const unchecked = rules.some(r => {
      if (r.mode !== "required") return false;
      const check = r.workflow ?? "ci";
      return !w.passedChecks?.includes(check) || w.jobs && !w.jobs.some(j =>
        j.phase === "success" && (check === "ci" || j.id === check) && j.steps.some(step => TEST_STEPS.includes(step)));
    });
    const blocker = capacityBlocker(graph, plan);
    if (blocker || unchecked || plan.violations.some(v => v.mode === "required" && !v.waivedUntil)) {
      w.phase = "failed";
      emit("failed", w, { failure: blocker ?? (unchecked ? "missing architecture checks" : "architecture") });
      return;
    }
    const head = `portfolio:${w.id}:${w.revision ?? 1}`;
    landChange(graph, plan, { head, pull: w.id, at: now, repair: !!w.incident, config: config.architecture, seed });
    emit("architecture-merge", w, { head, revision: graph.revision, minutes: total(plan.cost), escaped: plan.escaped.length });
    delete w.software;
  }

  // Sample before dispatch so actor ID order cannot change the staffing signal.
  const unavailableReviewers = new Set();
  function reviewCapacity(id, w) {
    if (index.calendar?.automation.get(id)?.mode !== "review-capacity") return true;
    const reviewers = [...w.reviewers ?? [], ...w.reviewTeam ? index.access.members(w.reviewTeam) : []];
    return reviewers.some(actor => index.access.canApprove(actor, w) && scheduled(actor) &&
      !unavailableReviewers.has(actor) && (!enterprise || enterprise.reviewer(w, actor)));
  }

  function leaseAgent(w, town) {
    const agent = people.get(w.agent), pool = pools.get(poolId(w));
    if (!enterprise.agentAccess(w) || !scheduled(w.agent) || !reviewCapacity(w.agent, w) || agent.lastSlot === time ||
        pool.agents >= (resource(pool.id).agents ?? Infinity)) return false;
    pool.agents++;
    agent.lastSlot = time;
    agent.spent++;
    town.leaseAgent();
    emit("agent-lease", w, { actor: w.agent });
    return true;
  }

  function book(a, state, w, recovery) {
    const p = pools.get(poolId(w)), automated = ["app", "agent"].includes(a.kind);
    const switching = state.repo && state.repo !== w.repo, memory = local.get(a.id);
    if (!memory.has(w.repo)) {
      const row = { id: w.repo, spent: 0, contributions: 0, reviews: 0, knowledge: 0 };
      memory.set(w.repo, row);
      state.local.push(row);
    }
    const row = memory.get(w.repo);
    const service = { actor: a.id, ...!automated && { payroll: a.wage ?? 1 } };
    if (automated) p.agents++;
    else p.payroll += service.payroll;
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
    return { row, service };
  }

  function serve(a, state, w, review, granted = false) {
    const id = poolId(w), p = pools.get(id), limits = resource(id);
    const automated = ["app", "agent"].includes(a.kind);
    const wage = automated ? 0 : a.wage ?? 1;
    if (p.payroll + wage > (limits.payroll ?? Infinity) || automated && p.agents >= (limits.agents ?? Infinity)) return false;
    const switching = state.repo && state.repo !== w.repo;
    const memory = local.get(a.id);
    const source = !review && w.transferFrom && memory.get(w.transferFrom);
    if (!review && w.transferFrom && (!source?.knowledge || index.access.role(a.id, w.transferFrom) === "none")) return false;
    const recovery = switching ? Math.ceil((config.switchCost ?? 1) * (1 - (memory.get(w.repo)?.knowledge ?? 0))) : state.recovery;
    const native = !review && towns.get(w.repo);
    const activity = w.activity && !review && (!native || w.actor === a.id);
    const plan = activity && !recovery && enterprise.plan(w, a.id);
    if (activity && !recovery && !plan) return false;
    const credits = !review && !w.paid && !recovery ? plan?.credits ?? w.credits ?? 0 : 0;
    if (credits && Math.round(p.spent * 100) + Math.round(credits * 100) > (limits.credits ?? 0) * 100) return false;
    const aw = credits && index.workflows.get(w.workflow)?.asset?.aw;
    const day = Math.floor(time / (config.day ?? 8));
    const usage = aw && workflowSpend.get(w.workflow);
    if (usage?.day === day && usage.spent >= (aw.maxDailyAic ?? DEFAULTS.maxDailyAic)) return false;
    if (!granted && !review && !native && !recovery && (w.failed != null || w.execution?.stage === "agent")) {
      // Hold this slot's agent and credit budget until runner assignment.
      if (automated) p.agents++;
      p.spent = Math.round((p.spent + credits) * 100) / 100;
      actions.offer(w, "agent", a.id, served => {
        if (automated) p.agents--;
        p.spent = Math.round((p.spent - credits) * 100) / 100;
        if (served) serve(a, state, w, review, true);
        else w.waiting++;
      });
      return true;
    }
    if (native && !w.paid && plan?.method === "delegate" && !leaseAgent(w, native)) return false;
    const { row, service } = book(a, state, w, recovery);
    if (recovery) {
      state.lost++;
      state.recovery--;
      emit("reconstruct", w, service);
      return true;
    }
    if (!native && !review && !w.execution && w.writer && w.writer !== a.id) {
      emit("handoff", w, { actor: a.id, previous: w.writer });
      w.handoff = config.handoffCost ?? 0;
    }
    if (!native && !review && !w.execution) w.writer = a.id;
    if (!review && w.handoff) {
      w.handoff--;
      state.lost++;
      emit("brief", w, service);
      return true;
    }
    if (activity || w.fidelity === "detailed" || config.community || w.read || w.publish || w.mentoring || a.strategy === "reputation")
      community.practice(index, time, w, a, row, emit);
    else row.knowledge = levelAt(row.knowledge, .2);
    state.experience++;
    if (native) {
      if (activity && !w.paid) {
        enterprise.start(w, plan, "native");
        w.paid = true;
        p.spent = Math.round((p.spent + credits) * 100) / 100;
        emit("native-start", w, { actor: a.id, credits, method: plan.method });
      }
      native.lease(a.id);
      emit("town-service", w, service);
      return true;
    }
    if (review) {
      row.reviews++;
      if (w.fidelity === "detailed" && w.files?.some(f => f.review === false) ||
          w.failed === false && w.rejectionRisk && random(`review:${config.seed}:${w.id}:${w.revision ?? 1}`)() < w.rejectionRisk) {
        w.phase = "failed";
        emit("reject", w, service);
        return true;
      }
      w.approvals.push(a.id);
      emit("approve", w, service);
    } else {
      if (!w.execution) w.actor = a.id;
      if (graph && !w.paid && !enterprise?.artifact(w)) quote(w, a, memory);
      w.paid = true;
      p.spent = Math.round((p.spent + credits) * 100) / 100;
      if (aw) workflowSpend.set(w.workflow, { day, spent: (usage?.day === day ? usage.spent : 0) + credits });
      const manualTest = w.manualTestHours && w.remaining <= w.manualTestHours;
      emit("work", w, { ...service, credits, ...manualTest && { manualTest: true } });
      if (activity ? enterprise.execute(w, a.id, plan, time) : !--w.remaining) {
        row.contributions++;
        if (source) {
          row.knowledge = levelAt(row.knowledge, source.knowledge);
          emit("transfer", w, { actor: a.id, from: w.transferFrom });
        }
        if (w.failed || manualTest && w.files.some(f => !f.test)) {
          w.phase = "failed";
          emit("failed", w, { failure: manualTest ? "manual test" : "workflow" });
          community.settle(index, time, w, state, false, emit);
        }
        else if (w.ci) {
          w.phase = "queued";
          w.queued = time + 1;
          w.build = w.ci;
          actions.request(w);
        } else w.phase = enterprise?.artifact(w) ? "accepted" : "review";
      }
    }
    return true;
  }

  function dispatch(offers, responders) {
    experimentalSkills?.advance(time * 3600);
    const assigned = new Set(), actors = new Set();
    for (const id of [...offers.keys()].sort()) {
      const a = index.actors.get(id), state = people.get(id);
      if (!availableActor(id) || enterprise?.occupied(id)) continue;
      const onShift = slotAvailable(index.calendar, id, time);
      const available = offers.get(id).filter(w => !assigned.has(w.id) &&
        (w.incident || !["dedicated", "fixed"].includes(a.strategy) || a.allocation?.[w.repo] > 0) &&
        reviewCapacity(id, w) && (onShift && !state.compensatoryDue || responders.get(w) === id));
      const run = index.playbooks.get(id), priorities = new Map();
      const choices = !run ? available : available.filter(w => {
        const priority = decideTarget(run, { priority: w.priority ?? 0 },
          { state: "open", size: w.effort, work: { priority: w.incident ? "security" : "routine" } },
          available.length, 0, null, null);
        if (priority == null) return false;
        priorities.set(w, priority);
        return true;
      });
      const utility = w => priorities.get(w) ?? score(a, state, w) + (enterprise?.score(w, id) ?? 0);
      const focus = w => Number(state.repo === w.repo && (state.recovery || time < state.focusUntil));
      const proposal = experimentalSkills && !a.kind && choices.length ?
        portfolioDecision(experimentalSkills, time, a, choices, utility, local.get(id), config.switchCost ?? 1) : null;
      const value = proposal ? w => utility(w) + proposal.bonus(w.id) : utility;
      choices.sort((x, y) => Number(!!y.incident) - Number(!!x.incident) || focus(y) - focus(x) ||
        value(y) - value(x) || (y.priority ?? 0) - (x.priority ?? 0) || compare(x, y));
      for (const w of choices) {
        const review = w.phase === "review";
        const remaining = w.remaining;
        if (!serve(a, state, w, review)) continue;
        if (proposal && (review && w.approvals.includes(id) || !review && w.remaining < remaining))
          proposal.served(w.id, review || !w.remaining);
        if (w.automationId && !["app", "agent"].includes(a.kind)) {
          const alternative = choices.find(other => other.product && !assigned.has(other.id));
          if (alternative) emit("displaced", w, { actor: id, alternative: alternative.id });
        }
        if (!onShift) {
          state.afterHours = (state.afterHours ?? 0) + 1;
          if (a.compensatoryHours) state.compensatoryDue = (state.compensatoryDue ?? 0) + a.compensatoryHours;
          emit("after-hours", w, { actor: id, recovery: a.compensatoryHours ?? 0 });
        }
        assigned.add(w.id);
        actors.add(id);
        break;
      }
    }
    return { assigned, actors };
  }

  function resetPools(slots) {
    for (const p of pools.values()) {
      p.busy = p.agents = p.deploying = 0;
      const limits = resource(p.id);
      p.capacity += slots * ((limits.runners ?? 1) + (limits.burst ?? 0));
    }
  }

  function deploymentOperator(w, occupiedActors) {
    const ids = index.repos.get(w.repo).deploymentOperators;
    if (!ids) return { actor: w.actor, ready: true };
    const authorized = ids.filter(id => index.access.canWrite(id, w.repo));
    if (!authorized.length) return { reason: "missing-authority" };
    const onShift = authorized.filter(id => availableActor(id) && !people.get(id).compensatoryDue &&
      slotAvailable(index.calendar, id, time));
    if (!onShift.length) return { reason: "unstaffed" };
    const pool = pools.get(poolId(w)), limits = resource(pool.id);
    const id = onShift.find(id => {
      const actor = index.actors.get(id);
      return !occupiedActors.has(id) && !enterprise?.occupied(id) && people.get(id).lastSlot !== time &&
        (w.incident || !["dedicated", "fixed"].includes(actor.strategy) || actor.allocation?.[w.repo] > 0) &&
        pool.payroll + (actor.wage ?? 1) <= (limits.payroll ?? Infinity);
    });
    if (!id) return { reason: "contention" };
    const actor = index.actors.get(id), state = people.get(id), memory = local.get(id);
    const switching = state.repo && state.repo !== w.repo;
    const recovery = switching ? Math.ceil((config.switchCost ?? 1) * (1 - (memory.get(w.repo)?.knowledge ?? 0))) : state.recovery;
    const { service } = book(actor, state, w, recovery);
    if (recovery) {
      state.lost++;
      state.recovery--;
      emit("reconstruct", w, service);
      return { reason: "handoff" };
    }
    emit("deployment-operator", w, service);
    return { actor: id, ready: true };
  }

  function step() {
    resetPools(1);
    for (const id of arrivals.get(time) ?? []) {
      const w = work.get(id), f = index.workflows.get(w.workflow);
      const file = workflowFiles.get(f?.id);
      const deployed = !f?.asset || file && file.branch === (index.repos.get(w.repo).defaultBranch ?? "main") &&
        matchEvent(file.spec, { type: w.dispatch ? "workflow_dispatch" : "issues", activity: "opened", onDefaultBranch: true }).decision === "matched";
      if (f && deployed && !f.suspended && time >= (f.at ?? 0) && (!f.repositories || f.repositories.includes(w.repo))) {
        const key = JSON.stringify(w.revision ? [config.seed, w.id, w.revision] : [config.seed, w.id]);
        const aw = f.asset?.aw;
        const quote = f.asset && f.asset.kind !== "agentic" ? { aic: 0, failed: false } :
          sampleRun({ id: f.id, engine: aw?.engine ?? f.engine, workflow: aw }, random(key), "issues");
        const cap = aw ? aw.maxAic ?? DEFAULTS.maxAic : Infinity;
        Object.assign(w, { actor: f.actor, candidates: [], team: null, onCall: null, effort: f.effort ?? w.effort,
          remaining: f.effort ?? w.effort, credits: Math.min(quote.aic, cap),
          failed: f.failure || quote.failed || quote.aic > cap || random(`risk:${key}`)() < (w.runRisk ?? 0) });
        emit("automate", w, { workflow: f.id, ...file && { head: file.head } });
      } else if (f?.asset && w.workflowChange) {
        w.phase = "failed";
        emit("failed", w, { failure: "maintenance workflow unavailable" });
        continue;
      }
      active.add(id);
      // A study checkpoint can admit an already authored change or a submitted
      // check. Neither requires another author slot or workflow trigger.
      if (w.admission === "review" || w.admission === "queued") {
        w.phase = w.admission;
        if (w.phase === "queued") {
          w.queued = time;
          w.build = w.ci;
          actions.request(w);
        }
        emit("arrive", w);
        continue;
      }
      w.phase = "blocked";
      emit("arrive", w);
    }
    arrivals.delete(time);
    enterprise?.begin(time);
    if (enterprise && index.calendar?.automation.size) {
      unavailableReviewers.clear();
      for (const p of enterprise.state.profiles) if (enterprise.occupied(p.id)) unavailableReviewers.add(p.id);
    }
    const offers = new Map(), checks = [], leases = [], ready = [], finish = [], reviews = [];
    const rosters = new Map(), responders = new Map();
    function roster(team) {
      if (!team) return [];
      if (!rosters.has(team)) rosters.set(team, index.access.members(team).sort());
      return rosters.get(team);
    }
    function responder(w) {
      for (const team of [w.onCall, w.secondaryOnCall]) {
        const members = roster(team);
        if (!members.length) continue;
        const id = members[Math.floor(time / (config.day ?? 8)) % members.length];
        if (availableActor(id) && !enterprise?.occupied(id) && index.access.canWrite(id, w.repo) &&
            emergencyAvailable(index.calendar, id, time)) return id;
      }
    }
    for (const id of active) {
      const w = work.get(id), repo = index.repos.get(w.repo);
      if (w.lease) leases.push(w);
      if (repo.archived || w.phase === "failed") continue;
      // Submitted PR checks can drain. A scheduled repair must wait for its
      // specific failed head, then deploy only after main is green again.
      if (w.product && w.phase !== "queued" && w.phase !== "running") {
        const expectedFailure = w.phase === "release" ? undefined : w.repairsMain;
        if (redMain.get(w.repo) !== expectedFailure) { w.blocked++; continue; }
      }
      if (w.phase === "blocked") {
        if (!complete(w) && !w.speculative) { w.blocked++; continue; }
        w.phase = "ready";
        emit("ready", w);
      }
      if (w.phase === "ready") {
        const town = towns.get(w.repo);
        if (town) {
          if (w.activity && (!enterprise.writers(w, [w.actor]).length || !enterprise.plan(w, w.actor))) { w.waiting++; continue; }
          if (town.admit(w, index.access.required(w))) {
            if (w.execution?.stage === "native" && w.execution.method === "delegate" && !leaseAgent(w, town)) {
              w.waiting++;
              continue;
            }
            const candidates = town.candidates(w);
            if (candidates.length) ready.push(w);
            for (const actor of candidates)
              if (index.access.canWrite(actor, w.repo) && (actor === w.actor || !enterprise || enterprise.reviewer(w, actor)))
                append(offers, actor, w);
          } else w.waiting++;
          continue;
        }
        ready.push(w);
        let writers = w.team ? roster(w.team) : [w.actor, ...w.candidates ?? []];
        if (w.incident && w.onCall) {
          const id = responder(w);
          if (!id) continue;
          responders.set(w, id);
          writers = [id];
        }
        for (const actor of new Set(w.activity ? enterprise.writers(w, writers) : writers))
          if (w.activity || index.access.canWrite(actor, w.repo)) append(offers, actor, w);
      } else if (w.phase === "push" || w.phase === "release") finish.push(w);
      else if (w.phase === "accepted") {
        if (enterprise.writers(w, [w.actor]).length) finish.push(w);
      } else if (["queued", "running"].includes(w.phase)) checks.push(w);
      else if (w.phase === "review") {
        if (index.actors.get(w.actor).employed !== false && index.access.canMerge(w.actor, w, w.approvals)) {
          if (!complete(w)) { w.blocked++; continue; }
          finish.push(w);
        } else {
          w.reviewWait++;
          if (observer && w.incident) reviews.push(w);
          for (const actor of new Set([...w.reviewers ?? [], ...roster(w.reviewTeam)])) if (!w.approvals.includes(actor) &&
            index.access.canApprove(actor, w) && (!enterprise || enterprise.reviewer(w, actor))) append(offers, actor, w);
        }
      }
    }
    const { assigned, actors: occupiedActors } = dispatch(offers, responders);
    if (observer) for (const w of [...ready, ...reviews]) {
      if (!w.incident || assigned.has(w.id) || towns.has(w.repo) || w.activity) continue;
      const review = w.phase === "review";
      const candidates = review ? [...w.reviewers ?? [], ...roster(w.reviewTeam)] :
        w.onCall ? [...roster(w.onCall), ...roster(w.secondaryOnCall)] :
          w.team ? roster(w.team) : [w.actor, ...w.candidates ?? []];
      const eligible = candidates.filter(id => review ? !w.approvals.includes(id) && index.access.canApprove(id, w) :
        index.access.canWrite(id, w.repo));
      const staffed = eligible.some(id => !review && w.onCall ? responders.get(w) === id : scheduled(id));
      observer.event({ time, type: "dispatch-wait", work: w.id, repo: w.repo,
        stage: review ? "review" : "work", reason: !eligible.length ? "missing-authority" :
          staffed ? "contention" : "unstaffed" }, index);
    }
    if (index.calendar) for (const a of people.values()) {
      if (!a.compensatoryDue || a.lastSlot === time || !availableActor(a.id) || !slotAvailable(index.calendar, a.id, time)) continue;
      a.compensatoryDue--;
      a.compensatoryTaken = (a.compensatoryTaken ?? 0) + 1;
      emit("compensatory-rest", null, { actor: a.id, remaining: a.compensatoryDue });
    }
    for (const w of ready) if (!assigned.has(w.id)) w.waiting++;
    const completed = [];
    const pushing = new Map(leases.filter(w => w.lease?.kind === "push").map(w => [w.repo, w.id]));
    for (const w of finish) {
      const pool = pools.get(poolId(w));
      const releasePolicy = index.repos.get(w.repo);
      if (w.mainTest != null && w.phase !== "release") {
        // Serialize merged heads so a later, unrelated green push cannot
        // overtake a queued integration test or clear its failure.
        if (pushing.has(w.repo) && pushing.get(w.repo) !== w.id) { w.blocked++; continue; }
        pushing.set(w.repo, w.id);
        if (w.phase !== "push") {
          w.phase = "push";
          emit("merge", w, { actor: w.actor, branch: w.branch, reviewers: [...w.approvals] });
        }
        actions.offer(w, "push", w.actor, (passed, conclusion) => {
          if (!conclusion) return;
          if (passed) {
            redMain.delete(w.repo);
            w.phase = "release";
          } else {
            redMain.set(w.repo, w.id);
            w.phase = "failed";
          }
          emit("main-checks", w, { branch: w.branch, run: w.pushRun, conclusion });
        });
        continue;
      }
      const exemption = w.incident && releasePolicy.emergencyRelease ? "emergency" :
        w.releaseRisk != null && releasePolicy.releaseRiskThreshold != null &&
          w.releaseRisk <= releasePolicy.releaseRiskThreshold ? "risk" : null;
      const open = !w.deploy || releaseAvailable(index.calendar, w.repo, time);
      if (w.deploy && !exemption && !open) {
        w.releaseWait = (w.releaseWait ?? 0) + 1;
        observer?.event({ time, type: "release-wait", work: w.id, repo: w.repo }, index);
        continue;
      }
      if (w.software) {
        settleSoftware(w);
        if (w.phase === "failed") continue;
      }
      if (!w.deploy) { completed.push(w); continue; }
      if (pool.deploying >= (resource(pool.id).deployments ?? 1)) {
        if (releasePolicy.deploymentOperators) {
          w.operatorWait = (w.operatorWait ?? 0) + 1;
          observer?.event({ time, type: "operator-wait", work: w.id, repo: w.repo, reason: "contention" }, index);
        }
        continue;
      }
      const operator = deploymentOperator(w, occupiedActors);
      if (!operator.ready) {
        w.operatorWait = (w.operatorWait ?? 0) + 1;
        observer?.event({ time, type: "operator-wait", work: w.id, repo: w.repo, reason: operator.reason }, index);
        continue;
      }
      pool.deploying++;
      actions.offer(w, "deploy", operator.actor, served => {
        if (!served) {
          pool.deploying--;
          if (releasePolicy.deploymentOperators) {
            w.operatorWait = (w.operatorWait ?? 0) + 1;
            observer?.event({ time, type: "operator-wait", work: w.id, repo: w.repo, reason: "contention" }, index);
          }
          return;
        }
        emit("deploy", w, { ...(releasePolicy.deploymentOperators && { actor: operator.actor }),
          ...(!open && exemption && { exemption }) });
        if (!--w.deploy) completed.push(w);
      });
    }
    actions.advance(time, checks, leases, w => community.settle(index, time, w, people.get(w.actor), false, emit));
    for (const w of checks) if (w.checkOnly && w.phase === "review") completed.push(w);
    if (experimentalSkills) for (const w of checks) if (w.phase === "review" || w.phase === "failed")
      experimentalSkills.event("checks", { time: (time + 1) * 3600, target: w.id,
        head: w.id, checks: w.phase === "review" ? "success" : "failure" });
    for (const [repo, town] of towns) {
      if (index.repos.get(repo).archived) continue;
      const w = work.get(town.active);
      const seconds = town.advance(w, index.access, emit);
      if (w && w.phase === "review") {
        local.get(w.actor).get(repo).contributions++;
        for (const id of w.approvals) local.get(id).get(repo).reviews++;
      }
      if (seconds) {
        const id = index.repos.get(repo).org ?? repo, pool = pools.get(id);
        pool.busy++;
        pool.service++;
        emit("ci", w, { repo, pool: id, kind: "native", lane: `reserved:${repo}`, seconds });
      }
    }
    for (const w of completed) {
      w.phase = "done";
      w.doneAt = time + 1;
      active.delete(w.id);
      if (w.workflowChange) pushWorkflow(w);
      emit("complete", w, { actor: w.actor });
      if (w.activity || w.fidelity === "detailed" || config.community || w.read || w.publish || w.mentoring || index.actors.get(w.actor).strategy === "reputation")
        community.settle(index, time, w, people.get(w.actor), true, emit);
      for (const id of dependents.get(w.id) ?? []) {
        emit("notify", w, { target: id });
        if (work.has(id) || delivered.has(id)) continue;
        const o = objectives.get(id);
        if (complete(o)) { delivered.add(id); emit("deliver", null, { objective: id, value: o.value }); }
      }
    }
    enterprise?.capacity();
    time++;
  }
  function pushWorkflow(w) {
    const { id, operation, destination, pins } = w.workflowChange;
    const branch = w.branch ?? "main";
    if (branch !== (index.repos.get(w.repo).defaultBranch ?? "main")) return;
    const head = `portfolio:${w.id}:${w.revision ?? 1}`;
    for (const workflow of destination ? [destination, id] : [id]) {
      const { asset } = index.workflows.get(workflow), path = workflowPath(workflow);
      const remove = workflow === id && operation === "remove";
      if (remove) workflowFiles.delete(workflow);
      else {
        const source = asset.actions ?? { on: ["issues"], jobs: ["test"] };
        const env = workflow === destination ? workflowFiles.get(workflow)?.spec.env : pins;
        const spec = defineActions({ ...source, env: { ...source.env, ...env } });
        const content = toYaml({ name: workflow, workflow: spec });
        workflowFiles.set(workflow, { branch, path, head, content, spec });
      }
      emit("workflow-push", w, { branch, path, head, workflow, operation: remove ? "remove" : "publish",
        reviewers: [...w.approvals] });
    }
  }

  const objectives = byId(config.objectives);
  // Only skip when every effect is linear. Native towns and enterprise
  // management have independent clocks, even with no operational offers.
  function skipIdle(end) {
    if (enterprise || towns.size || redMain.size || arrivals.has(time)) return false;
    const counters = [];
    for (const id of active) {
      const w = work.get(id);
      if (w.lease) return false;
      if (index.repos.get(w.repo).archived || w.phase === "failed") continue;
      if (w.phase === "blocked" && !w.speculative && !complete(w)) counters.push([w, "blocked"]);
      else if (w.phase === "ready" && !w.incident && index.calendar?.calendars.size === people.size)
        counters.push([w, "waiting"]);
      else if (w.phase === "review" && !index.access.canMerge(w.actor, w, w.approvals))
        counters.push([w, "reviewWait"]);
      else return false;
    }
    for (const actor of people.values()) if (actor.compensatoryDue) return false;
    if (counters.some(([, field]) => field !== "blocked")) {
      if (!index.calendar) return false;
      const now = index.calendar.start + time * HOUR;
      for (const calendar of index.calendar.calendars.values()) {
        if (onDuty(now, calendar)) return false;
        const change = nextAvailabilityChange(now, calendar);
        end = Math.min(end, time + Math.ceil((change - now) / HOUR));
      }
    }
    for (const at of arrivals.keys()) end = Math.min(end, at);
    const slots = end - time;
    if (slots < 2) return false;
    for (const p of pools.values()) {
      const limits = resource(p.id);
      if (!Number.isSafeInteger(p.capacity + slots * ((limits.runners ?? 1) + (limits.burst ?? 0)))) return false;
    }
    for (const [w, field] of counters) w[field] += slots;
    resetPools(slots);
    actions.idle(end);
    time = end;
    return true;
  }
  function run(slots, signal = undefined) {
    if (!count(slots) || slots > 100000) fail("Invalid portfolio run length");
    const end = time + slots;
    while (time < end) {
      signal?.throwIfAborted();
      if (time + 1 === end || !skipIdle(end)) step();
    }
    return time;
  }
  function snapshot() {
    return structuredClone({ version: 1, time, initial, config, commands, events, active: [...active],
      ...workflowFiles.size && { workflowFiles: [...workflowFiles] },
      ...workflowSpend.size && { workflowSpend: [...workflowSpend] },
      ...redMain.size && { redMain: [...redMain] },
      ...(enterprise && { enterprise: JSON.parse(JSON.stringify(enterprise.state)) }),
      ...(graph && { architecture: graph }),
      actions: actions.snapshot(), community: community.snapshot(), towns: [...towns.values()].map(town => town.save()),
      disruptions: [...disruptions], pending: [...arrivals], delivered: [...delivered],
      work: [...work.values()], pools: [...pools.values()], actors: [...people.values()] });
  }
  function activeWork() {
    return [...active].map(id => work.get(id)).filter(w => w.phase !== "failed")
      .map(({ id, repo, phase, deploy }) => ({ id, repo, phase, deploy }));
  }
  function humanLabor() {
    const totals = { spent: 0, afterHours: 0, interruptions: 0, compensatoryTaken: 0, compensatoryDue: 0, lost: 0, fatigue: 0 };
    for (const actor of people.values()) {
      if (["app", "agent"].includes(index.actors.get(actor.id).kind)) continue;
      for (const field of Object.keys(totals)) totals[field] += actor[field] ?? 0;
    }
    return totals;
  }
  function report() {
    let awaitingReview = 0;
    const rows = new Map(config.repositories.map(r => [r.id, { id: r.id, done: 0, blocked: 0, waiting: 0, queue: 0, reviewWait: 0 }]));
    for (const [id, town] of towns) {
      const architecture = town.architecture();
      if (architecture) rows.get(id).architecture = architecture;
      const deliberation = town.deliberation();
      if (deliberation) rows.get(id).deliberation = deliberation;
    }
    for (const w of work.values()) {
      const row = rows.get(w.repo);
      if (w.phase === "done") row.done++;
      if (w.phase === "review" && w.approvals.length < index.access.required(w)) awaitingReview++;
      for (const k of ["blocked", "waiting", "queue", "reviewWait"]) row[k] += w[k];
    }
    return { time, events: events.length, delivered: delivered.size, awaitingReview,
      ...(enterprise && { enterprise: enterprise.report() }),
      ...(graph && { architecture: { revision: graph.revision, ...graph.totals } }),
      value: [...delivered].reduce((n, id) => n + objectives.get(id).value, 0),
      repositories: [...rows.values()], pools: structuredClone([...pools.values()]) };
  }
  function management(by, org) {
    const proposals = enterprise?.management.choices(by, org);
    if (enterprise?.management.participant(by, org) && !index.access.canManage(by, org)) return { time, by, org, tasks: [], proposals };
    if (!index.access.canManage(by, org) || index.actors.get(by)?.employed === false) fail("Unauthorized portfolio observation");
    const tasks = [];
    for (const id of active) {
      const w = work.get(id);
      if (poolId(w) !== org) continue;
      const dependencies = (w.needs ?? []).map(key => work.get(key))
        .filter(parent => parent.phase !== "scheduled" && poolId(parent) === org).map(parent => parent.repo);
      const locations = [w.repo, ...placements(w)].map(repo => {
        const team = index.repos.get(repo).primaryTeam;
        return { repo, local: dependencies.filter(id => id === repo).length,
          staffed: !!team && index.access.members(team).includes(w.actor) };
      });
      tasks.push({ id, repo: w.repo, actor: w.actor, phase: w.phase, priority: w.priority ?? 0,
        locations, dependencies, blocked: w.blocked,
        waiting: w.waiting, reviewWait: w.reviewWait, reviewers: [...w.reviewers ?? []],
        eligible: (index.orgs.get(org).members ?? []).filter(actor => index.access.canApprove(actor, w) &&
          (!enterprise || enterprise.reviewer(w, actor)) &&
          index.actors.get(actor).employed !== false && !w.approvals.includes(actor)) });
    }
    return { time, by, org, tasks, ...(proposals && { proposals }), busy: pools.get(org).busy, runners: resource(org).runners ?? 1 };
  }
  return { step, run, snapshot, activeWork, humanLabor, report, command, management, get time() { return time; },
    transactions: (runnerPrice = null) => events.map(e => portfolioService(e, runnerPrice, !!enterprise))
      .filter(Boolean).concat(enterprise?.transactions() ?? []),
    get eventCount() { return events.length; } };
}

export function restorePortfolio(snapshot) {
  if (snapshot.version !== 1 || !count(snapshot.time)) fail("Invalid portfolio checkpoint");
  // Pre-kernel saves journal every external command, but not physical assignments.
  if (!snapshot.actions) return replayPortfolio(snapshot);
  return createPortfolio(snapshot.config, snapshot);
}

export function replayPortfolio({ initial, commands, time }, observer = null) {
  const sim = createPortfolio(initial, null, observer);
  for (const entry of commands) { sim.run(entry.time - sim.time); sim.command(entry.change); }
  sim.run(time - sim.time);
  return sim;
}

export function portfolioProvenance(snapshot) {
  const observer = portfolioObserver();
  replayPortfolio(snapshot, observer);
  return observer.events(snapshot.time);
}
