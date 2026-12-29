// Illustrative hourly continuation. Only the local study adapter constructs a
// checkpoint; the portfolio and Actions schedulers still decide who gets served.
import { createPortfolio } from "../../engine/modules/portfolio.js";
import { createActionRuntime } from "../../engine/modules/action-runtime.js";
import { eventUniform, seedFor } from "../../forecast/sampling.js";
import { automationEconomics } from "../../engine/modules/automation-economics.js";
import { defineActions } from "../../engine/modules/actions.js";

const check = i => ["job", "check", "workflow"].includes(i.kind);
const org = "portfolio", manager = "study-owner";
const distinct = xs => [...new Set(xs)];
const calendar = (hours, origin) => hours.map((_, i) => hours[((Math.floor(origin) + i) % hours.length + hours.length) % hours.length]);

// A dated runner observation changes one pool. A policy experiment may
// instead specify a single shared capacity, replacing the whole fleet.
export function fleet(initial, schedule) {
  const lanes = new Map((initial.resources ?? []).map(r => [r.id, { ...r }]));
  let capacity = initial.capacity;
  function limits(t) {
    if (!lanes.size) return { runners: capacity };
    const runnerPools = [...lanes.values()].map(r => ({ id: r.id,
      labels: ["ubuntu-latest", r.id, ...r.labels], capacity: Math.max(0, r.capacity - (t < r.release ? r.unattributed : 0)) }));
    return { runners: runnerPools.reduce((n, r) => n + r.capacity, 0), runnerPools };
  }
  const changes = new Map();
  const rows = [...schedule.filter(e => e.type === "capacity"), ...[...lanes.values()].filter(r => r.release)
    .map(r => ({ at: initial.origin + r.release }))].sort((a, b) => a.at - b.at);
  const start = limits(0);
  for (const row of rows) {
    const t = Math.floor(row.at - initial.origin);
    if (row.type) {
      const id = row.objects?.[0].id;
      if (id) lanes.set(id, { id, labels: row.labels ?? lanes.get(id)?.labels ?? [], capacity: row.capacity });
      else { lanes.clear(); capacity = row.capacity; }
    }
    changes.set(t, limits(t));
  }
  return { start, changes };
}

export function illustration() {
  const repo = "rides";
  return { version: 1, origin: 0, repos: [repo], actors: [], capacity: 1, policies: {}, automation: [],
    items: ["running", "queued", "review"].map((phase, i) => ({ id: `change-${i}`, kind: "pull", repo,
      phase, assigned: "default-0", approvals: i === 2 ? ["default-1"] : [], remaining: i === 0 ? 2 : 3 })) };
}

export function continuation(initial, incoming, options, seed) {
  if (initial.version !== 1) throw Error("Unsupported continuation version");
  const { origin, actors, items, policies } = initial;
  const predictive = initial.predictive;
  const { service = 1, effort = 2, simplified = false, automate = true, attention = 100 } = options;
  const schedule = (options.schedule ?? []).map(e => initial.actorMap?.[e.actor] ? { ...e, actor: initial.actorMap[e.actor] } : e);
  const repos = distinct([...initial.repos, ...incoming.map(i => i.repo), ...schedule.map(e => e.repo).filter(Boolean)]);
  const humans = actors.filter(a => !["agent", "bot"].includes(a.kind));
  const assumed = (id, n) => ({ id, kind: "person", eligible: [], repos: {}, teams: [],
    calendar: Array.from({ length: 12 }, (_, h) => (h + n) % 12 < 8) });
  const roster = humans.length ? humans : [0, 1, 2].map(n => ({ ...assumed(`default-${n}`, n), eligible: repos }));
  const active = roster.map(p => p.id);
  // Announced hires are ineligible until their effective date.
  for (const e of schedule) if (e.type === "join" && !roster.some(a => a.id === e.actor) &&
      !actors.some(a => a.id === e.actor)) roster.push(assumed(e.actor, roster.length));
  const members = roster.map(a => a.id);
  const affiliations = new Map(roster.map(p => [p.id, new Set(p.teams)]));
  const assignments = new Map(distinct(schedule.filter(e => e.type === "responsible").map(e => e.repo))
    .map(repo => [repo, { id: `review-${repo}`, org, members: [] }]));
  const available = (id, hours) => calendar(hours, origin).map((on, h) =>
    on && (attention === 100 || eventUniform(seed, "attention", id, h) < attention / 100));
  const residents = roster.map(p => ({ id: p.id, employed: active.includes(p.id), calendar: available(p.id, p.calendar),
    skills: Object.keys(p.repos), strategy: "priority" }));
  const automated = actors.filter(p => ["agent", "bot"].includes(p.kind));
  const apps = automated.length ? automated : [{ id: "automation", kind: "bot" }];
  // Installation permissions belong to an app, not the first observed agent.
  if ((options.app || options.installation || options.maintenance) && apps[0].kind === "agent")
    apps.unshift({ id: "installed-app", kind: "bot" });
  const eligible = repo => roster.filter(p => p.eligible.includes(repo)).map(p => p.id);
  const pool = repo => roster.filter(p => Object.hasOwn(p.repos, repo)).map(p => p.id);
  const byId = new Map(items.map(i => [i.id, i]));
  const parents = new Set(items.filter(check).flatMap(i => i.links ?? []).filter(id => byId.get(id)?.kind === "workflow"));
  const carry = items.filter(i => !parents.has(i.id));
  const links = new Map();
  for (const i of carry.filter(check)) for (const id of distinct((i.links ?? []).flatMap(k =>
    parents.has(k) ? byId.get(k).links : [k]))) {
    if (!byId.has(id) || check(byId.get(id))) continue;
    if (!links.has(id)) links.set(id, []);
    links.get(id).push(i.id);
  }
  const offered = [...carry, ...incoming];
  const work = offered.map(i => {
    const { id, repo } = i;
    const existing = byId.has(id) && !simplified;
    const local = pool(repo);
    const candidates = local.length ? local : active;
    const author = existing && [...members, ...apps.map(a => a.id)].includes(i.assigned) ? i.assigned :
      candidates[Math.floor(eventUniform(seed, "population", id) * candidates.length)];
    const reviewers = distinct([...(i.requested ?? []), ...(i.changes ?? []), ...eligible(repo)]).filter(a => members.includes(a));
    const needs = existing ? [...(i.outstanding ?? []), ...links.get(id) ?? []] : [];
    const duration = existing ? i.remaining : effort + Number(eventUniform(seed, "npc", id) < .25);
    const installed = initial.automation.includes(repo);
    const matches = !options.installation || eventUniform(seed, "trigger", id) < (initial.automationShare?.[repo] ?? 1);
    const auto = !byId.has(id) && i.type === "arrive" && automate && matches && schedule.filter(e =>
      e.repo === repo && e.at <= i.at && ["install", "remove"].includes(e.type)).reduce((_, e) => e.type === "install", installed);
    return { id, repo, at: byId.has(id) ? 0 : Math.floor(i.at - origin), actor: author,
      reviewers: check(i) ? [] : reviewers, reviewTeam: !check(i) ? assignments.get(repo)?.id : undefined,
      priority: i.priority ?? 1, incident: i.kind === "incident",
      needs: needs.filter(k => byId.has(k) && !parents.has(k)), effort: duration,
      ci: existing && ["running", "queued"].includes(i.phase) ? i.remaining :
        service + (options.serviceSpread ? Math.floor(eventUniform(seed, "duration", id) * options.serviceSpread) : 0),
      ...(auto && { workflow: "routine" }) };
  });
  const { start, changes } = fleet(initial, schedule);
  const assets = options.maintenance ? initial.assets ?? [] : [];
  const config = { seed, day: 24, organizations: [{ id: org, owners: [manager], members,
    ...(options.maintenance && { agents: 1 }),
    ...start, runners: start.runners ?? 2, credits: 1000000 }],
  teams: [...assignments.values()],
  repositories: repos.map(id => ({ id, org, approvals: policies[id]?.approvals ?? 1,
    grants: Object.fromEntries(members.map(a => [a, "write"])) })),
  actors: [...residents, { id: manager }, ...apps.map(a => ({ id: a.id, kind: a.kind === "agent" ? "agent" : "app",
    installations: Object.fromEntries(repos.map(id => [id, "write"])) }))],
  workflows: [{ id: "routine", org, repositories: repos, actor: apps[0].id, effort: 1 }], work };
  const snapshot = createPortfolio(config).snapshot();
  snapshot.workflowFiles = assets.map(a => [a.id, { head: "restored", branch: "main",
    path: `.github/workflows/${a.id}.yml`, spec: defineActions({ on: ["issues"], jobs: ["test"], env: a.dependencies }) }]);
  const runtime = createActionRuntime(snapshot.actions.config, snapshot.actions);
  const tickets = new Map(snapshot.work.map(w => [w.id, w]));
  const pending = new Map();
  const demand = new Map(offered.map(i => [i.id, i]));
  const add = (at, id) => {
    if (!pending.has(at)) pending.set(at, []);
    pending.get(at).push(id);
  };
  for (const i of incoming) {
    const w = tickets.get(i.id);
    if (i.type === "open") w.admission = "review";
    if (i.type === "submit") { w.admission = "queued"; w.checkOnly = true; w.admissionLabels = i.labels ?? []; }
    add(w.at, i.id);
  }
  // Acquire occupied leases before offering the waiting queue, without
  // consuming a simulated hour or emitting new arrivals for existing work.
  const rank = i => i.phase === "running" ? 0 : 1;
  for (const i of carry.toSorted((a, b) => rank(a) - rank(b) || a.first - b.first)) {
    const w = tickets.get(i.id);
    const asset = assets.find(a => a.pending === i.id);
    if (asset) Object.assign(w, { automationId: asset.id, branch: "main", path: `.github/workflows/${asset.id}.yml`,
      workflowChange: { id: asset.id, operation: "publish", pins: asset.dependencies } });
    if (check(i)) w.checkOnly = true;
    if (simplified) { add(0, i.id); continue; }
    snapshot.active.push(i.id);
    w.approvals = (i.approvals ?? []).filter(id => members.includes(id));
    w.phase = links.has(i.id) ? "review" : i.phase;
    if (i.changes?.length || i.phase === "changes") { w.phase = "ready"; w.approvals = []; }
    if (i.phase === "unknown" || i.phase === "blocked" || i.failedCheck || i.outstanding?.some(k => !byId.has(k)))
      w.phase = "held";
    if (w.phase === "ready" && w.needs.length) w.phase = "blocked";
    if (["running", "queued"].includes(w.phase)) {
      w.build = w.ci;
      w.queued = (i.created ?? origin) - origin;
      const runsOn = i.phase === "running" && initial.resources?.some(r => r.id === i.runner) ? i.runner :
        i.labels?.length ? i.labels : "ubuntu-latest";
      const run = runtime.submit({ type: "pull_request", repository: i.repo, organization: org,
        actor: w.actor, kind: "pr", work: w.id, priority: w.priority }, w.id,
      { runsOn, jobs: [{ id: "ci", steps: ["ci"] }] },
      { durations: { ci: w.ci }, ...(["failure", "timed_out", "cancelled"].includes(i.cause) && { failStep: "ci" }) });
      w.ciRun = run.id;
      if (w.phase === "running") runtime.advance(0);
    }
  }
  snapshot.pending = [...pending];
  snapshot.actions = runtime.snapshot();
  const events = [], totals = { completed: 0, merges: 0, workflows: 0, reviews: 0, runnerHours: 0, wait: 0,
    unfinished: carry.filter(i => !check(i)).length };
  const lifecycles = [], operations = new Set(), central = {};
  const world = createPortfolio(config, snapshot, { access() {}, event(e) {
    for (const lifecycle of lifecycles) lifecycle.event(e);
    const i = demand.get(e.work);
    if (!i) return;
    if (e.type === "ci") totals.runnerHours++;
    if (operations.has(e.work)) return;
    if (check(i)) return;
    if (["failed", "reject"].includes(e.type) && i.kind === "maintenance") {
      events.push({ at: origin + e.time, type: "abandon", repo: i.repo, objects: [{ id: i.id, kind: i.kind }] });
      totals.unfinished--;
    }
    if (e.type === "complete") {
      totals.completed++; totals.unfinished--;
      if (i.kind === "pull") totals.merges++;
      if (predictive && ["issue", "external"].includes(i.kind)) totals.product++;
    }
    if (e.type === "approve") totals.reviews++;
    if (e.type === "arrive" && !byId.has(i.id)) totals.unfinished++;
    if (e.type === "arrive" && byId.has(i.id) || !["arrive", "work", "approve", "automate", "complete"].includes(e.type)) return;
    const a = roster.find(p => p.id === e.actor), b = roster.find(p => p.id === tickets.get(i.id).actor);
    events.push({ at: origin + e.time, type: e.type === "arrive" ? i.type : e.type,
      ...(predictive && { actorType: a ? "person" : "bot", category: i.category, prerequisite: i.prerequisite, recovery: i.recovery }),
      objects: [{ id: i.id, kind: i.kind }, ...i.asset ? [{ kind: "automation", id: i.asset }] : []],
      actor: e.actor ?? (e.type === "automate" ? apps[0].id : tickets.get(i.id).actor),
      repo: i.repo, cost: e.credits ?? 0,
      crossTeam: a?.teams.length && b?.teams.length ? Number(!a.teams.some(t => b.teams.includes(t))) : null });
  } });
  if (predictive) totals.product = 0;
  if (options.maintenance) for (const [index, repo] of initial.repos.entries()) {
    const policy = options.policy ?? "current";
    const local = assets.filter(a => a.repo === repo);
    if (!local.length && !options.policy) continue;
    const settings = { policy: policy === "shared" ? "shared" : "local",
      capacity: policy === "capacity" ? 4 : 2, delegation: Number(policy === "delegate"),
      retirement: Number(policy === "retire"), ...options.environmentRates };
    const lifecycle = automationEconomics(seedFor(seed, "economics", repo), settings, {
      world, repo, org, manager, central, prospective: !!options.policy,
      predictive: predictive?.shared ? { ...predictive, shared: { ...predictive.shared, seed } } : predictive,
      members: active, app: apps[0].id, reviewers: eligible(repo),
      assets: local, platform: initial.repos[0], prefix: `local-${index}-`, feedback: options.feedback, policy,
      admit(id, patch, job) {
        tickets.set(id, patch);
        if (["manual", "operation"].includes(job.category)) operations.add(id);
        demand.set(id, { id, repo: patch.repo, type: "arrive", kind: "maintenance",
          asset: patch.workflowChange?.id, ...(predictive && {
            category: maintenanceCause(job), prerequisite: ["investigation", "supervision", "design"].includes(job.category),
            recovery: job.category === "recovery" }) });
      },
      record(a, action, detail) {
        const result = ["accepted", "failed", "rejected"].includes(action);
        if (!result && !["backlog", "maintain", "build", "refactor", "delegate", "retire", "consolidate"].includes(action)) return;
        const type = result ? "automate" : action === "build" ? "install" :
          ["retire", "consolidate"].includes(action) ? "remove" : "maintain";
        events.push({ at: origin + world.time, repo: a.repo, type, objects: [{ kind: "automation", id: a.id }],
          ...(predictive && action === "refactor" && { improvement: true }),
          ...(result ? { result: action === "accepted" ? "success" : "failure" } : {
            assetKind: a.kind, owner: a.owner, pins: { ...a.dependencies }, documentation: a.documentation,
            configuration: a.configuration, implementation: a.implementation, debt: a.debt,
            maintenanceHours: a.maintenanceHours }), ...(detail.work && { work: detail.work }) });
      },
    });
    lifecycles.push(lifecycle);
  }

  function maintenanceCause(job) {
    if (job.category === "recovery") return "corrective";
    const captured = job.captured ?? [];
    if (captured.some(b => b.security)) return "security";
    if (captured.some(b => b.version)) return "dependency";
    const cause = captured[0]?.cause;
    if (["repair failed", "recurring failure", "flaky run", "incorrect behavior"].includes(cause)) return "corrective";
    if (["deferred", "carry"].includes(cause)) return "deferred";
    if (["preventive", "documentation"].includes(cause)) return "preventive";
    return cause ? "evolution" : "unknown";
  }
  function step() {
    if (changes.has(world.time)) world.command({ kind: "organization", org, id: org, by: manager,
      patch: { runnerPools: null, ...changes.get(world.time) } });
    for (const change of schedule) if (Math.floor(change.at - origin) === world.time) {
      const command = (kind, id, patch) => world.command({ kind, org, id, by: manager, patch });
      if (["capacity", "install", "remove"].includes(change.type)) continue;
      if (change.type === "policy") command("repository", change.repo, { approvals: change.approvals });
      else if (change.type === "calendar") {
        if (members.includes(change.actor)) command("actor", change.actor, { calendar: available(change.actor, change.calendar) });
      } else if (change.type === "responsible") {
        const team = assignments.get(change.repo);
        if (members.includes(change.actor) && !team.members.includes(change.actor)) {
          team.members.push(change.actor);
          command("team", team.id, { members: team.members });
        }
      } else if (["join", "leave"].includes(change.type)) {
        const teams = affiliations.get(change.actor);
        if (!teams) continue;
        if (change.type === "join") teams.add(change.team);
        else teams.delete(change.team);
        command("actor", change.actor, { employed: teams.size > 0 });
      }
      else throw Error("Unsupported scheduled intervention");
    }
    if (world.time % 168 === 0 && world.time >= (options.firstReview ?? 0))
      for (const lifecycle of lifecycles) lifecycle.tick();
    world.step();
  }
  function evidence() {
    const state = world.snapshot(), rows = events.slice();
    for (const [, run] of state.actions.runs) {
      if (run.event.kind !== "pr") continue;
      const i = demand.get(run.event.work);
      const links = check(i) ? [] : [{ id: i.id, kind: i.kind }];
      const fields = { repo: i.repo, objects: [{ kind: check(i) ? i.kind : "job", id: check(i) ? i.id : `ci:${i.id}` }, ...links] };
      for (const j of run.jobs) {
        const existing = byId.has(i.id) && !simplified && ["running", "queued"].includes(i.phase);
        const queued = existing ? i.created ?? origin : origin + (run.options.notBefore ?? run.createdAt);
        if (!existing) rows.push({ ...fields, at: queued, type: "submit" });
        if (j.startedAt != null && !(existing && i.phase === "running"))
          rows.push({ ...fields, at: origin + j.startedAt, type: "start", queue: origin + j.startedAt - queued });
        if (j.endedAt != null) rows.push({ ...fields, at: origin + j.endedAt, type: i.cause === "cancelled" ? "cancel" : "finish",
          result: i.cause ?? j.conclusion,
          duration: origin + j.endedAt - (existing && i.started != null ? i.started : origin + j.startedAt) });
      }
    }
    for (const id of parents) {
      const tasks = carry.filter(i => i.links?.includes(id));
      const settled = tasks.map(i => rows.find(e => e.objects[0].id === i.id && ["finish", "cancel"].includes(e.type)));
      if (!settled.every(Boolean)) continue;
      const workflow = byId.get(id);
      rows.push({ repo: workflow.repo, objects: [{ kind: "workflow", id }], at: Math.max(...settled.map(e => e.at)),
        type: "finish", result: settled.find(e => e.result !== "success")?.result ?? "success" });
    }
    return rows.filter(e => e.at < origin + world.time).sort((a, b) => a.at - b.at);
  }
  return { world, step, evidence, lifecycles, read() {
    if (options.question === "actions") totals.workflows = evidence().filter(e => e.objects[0].kind === "workflow" && e.type === "finish").length;
    return { ...totals, wait: world.report().pools[0].wait };
  } };
}
