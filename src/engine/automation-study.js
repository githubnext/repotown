// The Cost of Automation: enterprise replications, not independent team trials.
import { createWorld } from "./world.js";
import { toState } from "./workflow.js";
import { DAY } from "./economy.js";
import { intake, roster } from "./enterprise-workload.js";
import { binaryDesign, mean, shuffled, sum } from "./experiment-statistics.js";
import { campaignEffects, sampleCoalitions } from "./campaign-analysis.js";
import { draw, STARTERS, whole } from "./playbooks/manifest.js";
import { createCAO } from "./cao.js";
import { repoAssist, repoSignals } from "./repo-assist.js";
import { campaignAdapters, maintenanceSignals } from "./campaign-adapters.js";
import { fail, oneOf } from "./util.js";

const intakeHours = [0, 8, 32, 56, 80, 104, 176, 200, 224, 248];
const population = { developersPerTeam: 5, exclusiveReposPerTeam: 8 };
const elapsed = seconds => seconds / 3600 - 9;
const openPull = p => p.kind === "pull" && p.state === "open";
const waiting = world => world.model.entities.filter(p => openPull(p) && p.review !== "approved").length;

function board(index, names, seed, options) {
  const { reviewers, runners, backlog, trust, heterogeneity, maintenance, populationSeed } = options;
  const design = { population, seeds: { roster: `staff/${populationSeed}` }, schedule: { intakeHours } };
  const group = roster(index, names, design);
  const { work, batches, pulls } = intake(group, `${seed}/${index}`, design);
  const components = [], debt = [], repositories = new Map(), lastReview = new Map();
  const profiles = group.repos.map(({ domain, name, teams }) => {
    const vary = key => .5 + (draw(101, populationSeed, name, key) - 50) * heterogeneity / 10000;
    const surface = { maturity: vary("age"), complexity: vary("complexity"), coverage: vary("coverage"), debt: 0 };
    const owner = group.teams.find(t => t.id === teams[0]).staff[0];
    const id = name.split("/")[1];
    components.push({ id, region: `${id}-0`, repo: name, domain, size: 300, complexity: 10 * surface.complexity,
      coverage: surface.coverage, documentation: surface.maturity, team: teams[0], owners: [owner] });
    surface.debt = 30 + Math.round(60 * surface.complexity);
    debt.push({ kind: "mixed", components: [id], principal: surface.debt });
    const row = { name, owner, surface, id };
    repositories.set(name, row);
    return row;
  });
  const tasks = new Map(), arrived = new Map(), first = new Map(), landed = new Map(), defects = new Map();
  const downstream = [], incidents = [], timeline = [];
  for (const row of work) {
    const { item } = row, repo = repositories.get(item.repo);
    const { id } = repo;
    if (!row.opening) {
      const rank = draw(100, seed, item.id, "mix");
      item.work.priority = rank < 10 ? "security" : rank < maintenance + 10 ? "maintenance" : "ux";
      const debtWork = item.work.priority === "maintenance";
      item.labels = draw(100, seed, item.id, "classified") < 45 ? [] : [debtWork ? "maintenance" : "bug"];
      item.body = draw(100, seed, item.id, "context") < 65 ? `Reproduce in ${id}; check the component tests.` : "";
      item.title = `${debtWork ? "Retire maintenance debt in" : "Repair behaviour in"} ${id}`;
      item.work.operations = [{ type: debtWork ? "repay" : "implementation", component: id }];
    }
    tasks.set(row.id, row);
  }
  for (const batch of batches.slice(1, 1 + backlog)) {
    for (const issue of batch.issues) tasks.get(issue.id).at = 0;
    batches[0].issues.push(...batch.issues);
    batch.issues = [];
  }
  for (const row of work) if (!row.at) arrived.set(row.id, row);
  const data = { name: `synthetic/group-${index}`, host: false, branch: { name: "main", requireCI: true },
    people: group.people, pulls, issues: batches[0].issues, runs: [{ id: "ci", status: "success" }] };
  const game = { seed: `${seed}/${index}`, step: DAY / 96, closedIssueRetentionDays: 0,
    simulation: { developers: group.developers, weeklyCoins: 200, reviewCoins: 1, requiredReviewers: 1,
      runnerSlots: Math.max(1, runners), buildMinutes: 12, flakePercent: 5, meetings: [{ start: 540, minutes: 20 }],
      architecture: { version: 1, components, debt },
      aiTrust: { disposition: { initialTrust: trust / 100 }, halfLifeDays: 2 } } };
  let bridge, revision = -1, lostEffort = 0;
  const fatigue = new Map();
  function reviewEffort(owner, time, seconds) {
    const prior = fatigue.get(owner) ?? { load: 0, time };
    const rest = Math.max(0, time - seconds - prior.time);
    const load = prior.load * 2 ** (-rest / 14400);
    const lost = .3 * load * seconds;
    fatigue.set(owner, { load: Math.min(1, load + seconds / 14400), time });
    lostEffort += lost;
    return seconds - lost;
  }
  const world = createWorld(data, game, { campaign: { reviewEffort, connect(api) { bridge = api; } } });
  const owners = group.people.map(p => p.id);
  for (const id of ["review", "code", "repair", "triage"]) {
    const staff = id === "review" ? group.teams.flatMap(t => t.staff.slice(0, reviewers)) : owners;
    if (staff.length) world.playbooks.enable(STARTERS.find(book => book.id === `town.${id}`), staff);
  }
  if (!runners) world.actions.resize("town", 0);
  const pending = new Map(), opened = new Map(pulls.map(p => [p.id, 0]));
  world.on("pull:built", e => opened.set(e.id, elapsed(world.actions.now)));
  function event(e, stage) {
    const pull = world.model.byId.get(e.target);
    const issue = pull?.closes || e.target;
    const item = arrived.get(issue);
    if (!item) return;
    const hour = elapsed(e.time), repo = item.item.repo;
    if (stage === "review") {
      if (!first.has(e.target)) first.set(e.target, hour);
      lastReview.set(repo, hour);
    }
    if (stage === "merged") {
      if (landed.has(issue) || pull.review !== "approved" || pull.checks !== "success")
        fail("Duplicate delivery or missing review/CI");
      landed.set(issue, { hour, pull: e.target, human: pull.author !== "copilot" });
      pending.set(e.target, { hour, issue, repo });
    }
    timeline.push({ hour, stage, repo, target: issue, pull: e.target, head: e.head, by: e.owner ?? e.by,
      result: e.result ?? e.checks ?? e.reason });
  }
  world.on("playbook:completed", e => { if (e.action === "review") event(e, "review"); });
  for (const stage of ["closed", "merged", "checks", "rerequested"]) world.on(`playbook:${stage}`, e => event(e, stage));
  function outcomes() {
    if (!pending.size) return;
    for (const row of world.playbooks.repairs()) {
      const origin = pending.get(row.id);
      if (!origin || row.state !== "merged") continue;
      pending.delete(row.id);
      defects.set(origin.issue, row.escaped);
      if (row.escaped && !arrived.get(origin.issue).incident && draw(100, seed, origin.issue, "exposure") < 40) {
        downstream.push({ ...origin, pull: row.id, due: origin.hour + 12 + draw(61, seed, origin.issue, "lag") });
      }
    }
  }
  function advance(hour) {
    outcomes();
    const issues = batches.find(b => b.at === hour && hour > 0)?.issues.slice() ?? [];
    for (const issue of issues) arrived.set(issue.id, tasks.get(issue.id));
    for (const hit of downstream) if (hit.due <= hour && !hit.seen) {
      hit.seen = true;
      const source = arrived.get(hit.issue), id = `incident-${hit.issue}`;
      const { domain, regions } = source.item.work;
      const item = { id, repo: hit.repo, labels: ["bug"], title: `Investigate regression from ${hit.pull}`,
        work: { domain, regions, requireCI: true, priority: "security",
          operations: [{ type: "implementation", component: repositories.get(hit.repo).id }] } };
      arrived.set(id, { id, at: hour, item, team: source.team, incident: true });
      issues.push(item);
      incidents.push({ hour, stage: "incident", repo: hit.repo, pull: hit.pull, target: hit.issue, repair: id });
    }
    if (issues.length) {
      const state = toState(world.model);
      state.issues.push(...issues);
      world.update(state);
    }
    world.step();
    bridge.flush();
    if (world.errors.length) fail(world.errors[0].message);
  }
  function context(name, hour) {
    const repo = repositories.get(name);
    if (revision !== world.playbooks.architectureStatus.revision) {
      const graph = world.playbooks.architecture();
      revision = graph.revision;
      const current = new Map(graph.components.map(c => [c.id, c]));
      for (const { id, surface } of profiles) {
        const component = current.get(id);
        surface.debt = component.principal;
        surface.coverage = component.coverage;
      }
    }
    const queue = waiting(world);
    return { ...repo, world, bridge, recent: Number(hour - (lastReview.get(name) ?? -Infinity) <= 24),
      pressure: queue / Math.max(1, 2 * reviewers),
      get competing() { return world.model.entities.filter(p => openPull(p) && p.agentWorkflow).length; },
      get trust() { return world.playbooks.aiTrust().timeline.at(-1).trust; } };
  }
  function observe(hour) {
    outcomes();
    const { stats, repairs, ledger, architecture, runners, error, now, flow } = world.playbooks.snapshot();
    if (error || elapsed(now) !== hour) fail(error ?? "Missed study deadline");
    if (pending.size || landed.size !== stats.merges) fail("Missing linked merge outcome");
    const teams = Object.fromEntries(group.teams.map(t => [t.id, 0]));
    let humanMerges = 0, hours = 0, completion = 0;
    for (const row of arrived.values()) {
      const result = landed.get(row.id);
      hours += (result?.hour ?? hour) - row.at;
      if (!result) continue;
      completion += result.hour - row.at;
      humanMerges += Number(result.human);
      if (!row.incident && !defects.get(row.id)) teams[row.team]++;
    }
    for (const hit of incidents) teams[arrived.get(hit.target).team]--;
    const tally = key => sum(Object.values(ledger).map(r => r[key]));
    const proposals = world.model.entities.filter(p => p.kind === "pull" && p.agentWorkflow);
    return { teams, metrics: {
      merges: landed.size, humanMerges, unfinished: arrived.size - landed.size, demand: arrived.size,
      proposals: proposals.length, rejectedPRs: proposals.filter(p => p.state === "closed").length,
      openPRs: proposals.filter(openPull).length, reviews: stats.reviews, reviewQueue: waiting(world),
      reviewHours: stats.reviewSeconds / 3600, repairHours: sum(repairs.map(r => r.humanMinutes)) / 60,
      reviewExposure: opened.size, firstReview: sum([...opened].map(([id, at]) => (first.get(id) ?? hour) - at)),
      unreviewed: [...opened.keys()].filter(id => !first.has(id)).length, fatigueHours: lostEffort / 3600,
      changesRequested: timeline.filter(e => e.stage === "review" && e.result === "Changes requested").length,
      openHours: hours, completionHours: completion, collisions: stats.collisions,
      interruptions: sum(flow.map(r => r.interruptions)), contextHours: sum(flow.map(r => r.recoverySeconds)) / 3600,
      runnerHours: world.actions.service / 3600, ciSeconds: sum(Object.values(runners).map(r => r.seconds)),
      wastedSeconds: sum(Object.values(runners).map(r => r.wasted)),
      ciWait: sum(Object.values(runners).map(r => r.wait ?? 0)) / 3600,
      escaped: tally("escaped"), regressions: tally("regressions"), defectiveMerges: stats.defectiveMerges,
      incidents: incidents.length, censoredExposure: [...landed.values()].filter(e => e.hour + 72 > hour).length,
      principal: architecture.principal + world.model.debt.principal, repaid: sum(debt.map(d => d.principal)) - architecture.principal,
      trust: world.playbooks.aiTrust().timeline.at(-1).trust, value: sum(Object.values(teams)),
    } };
  }
  const activity = [];
  function publish(name, task, trace) {
    const id = `${task.worker}-${repositories.get(name).id}-${task.target}`;
    if (arrived.has(id)) return { status: "duplicate", issue: id };
    const component = components.find(c => c.repo === name);
    const item = { id, repo: name, title: task.title, labels: ["help wanted"], body: task.target,
      work: { domain: component.domain, regions: [component.region], requireCI: true, priority: "maintenance",
        operations: [{ type: "implementation", component: component.id }] } };
    arrived.set(id, { id, item, team: component.team, at: elapsed(world.actions.now), origin: trace.dispatch });
    const state = toState(world.model);
    state.issues.push(item);
    world.update(state);
    return { status: "planned", issue: id };
  }
  return { world, profiles, advance, context, observe, timeline, incidents, defects, arrived, activity, publish };
}

export function createAutomation(seed, input, campaigns = undefined) {
  const options = { teams: 4, reviewers: 3, runners: 2, trust: 60, backlog: 3, heterogeneity: 80,
    maintenance: 45, populationSeed: seed, start: 12, stop: 72, ...input };
  const { teams, policy, start, stop } = options;
  if (whole(teams, 2, 1000, "teams") % 2) fail("Teams must form complete pairs");
  for (const [key, max] of Object.entries({ reviewers: 5, runners: 100, backlog: 9, heterogeneity: 100, maintenance: 90, trust: 100 }))
    whole(options[key], 0, max, key);
  oneOf(policy, ["human", "local", "random", "round-robin", "evidence", "capacity", "optimized"], "policy");
  const groups = teams / 2, budget = options.budget ?? 60 * groups;
  const concurrency = options.concurrency ?? groups * 3;
  const names = shuffled(Array.from({ length: groups * 100 }, (_, i) =>
    `synthetic/r${String(i + 1).padStart(5, "0")}`), `inventory/${options.populationSeed}`);
  const boards = Array.from({ length: groups }, (_, i) => board(i, names.slice(i * 18, i * 18 + 18), seed, options));
  const index = new Map(boards.flatMap(b => b.profiles.map(r => [r.name, b])));
  const inventory = names.map((name, i) => ({ name, id: i + 1, enrolled: index.has(name) }));
  const strategy = ["evidence", "capacity", "optimized"].includes(policy) ? "rank" : policy;
  const spec = () => repoAssist({ ...options, mode: options.mode ?? "live", strategy, start, stop,
    budget: options.allocation ?? budget, concurrency,
    dispatches: options.dispatches ?? groups * 4, repositories: options.repositories ?? groups * 2,
    inventory: { "max-scan-repositories": names.length, "batch-size": index.size },
    weights: { pressure: options.pressure ?? (policy === "capacity" ? 8 : 0), fix: options.fix ?? 5,
      maintenance: options.debtWeight ?? 3, triage: options.triage ?? 4 } });
  const definitions = campaigns ?? (policy === "human" ? [] : [spec()]);
  let hour = 0, atStop = null, peak = 0;
  const series = [];
  const cao = definitions.length ? createCAO({ seed, inventory, campaigns: definitions, budget, concurrency }, {
    runtime: (name, run) => (name ? index.get(name) : boards[run % groups]).world.actions,
    observe(name, spec) {
      const b = index.get(name), context = b.context(name, hour);
      return spec.model === "repo-assist" ? repoSignals(context) : maintenanceSignals(context, b.activity, seed);
    },
    context: name => ({ ...index.get(name).context(name, hour),
      publish: (task, trace) => index.get(name).publish(name, task, trace) }),
    pressure: () => sum(boards.map(b => waiting(b.world))),
    emit(type, e) {
      const b = index.get(e.repo) ?? boards[0];
      if (type === "cao:decision" && e.stage === "executed" && e.repo) b.activity.push(e);
      b.world.emit(type, e);
    },
  }, { ...campaignAdapters, ...options.adapters }) : null;
  cao?.tick(0);
  function step() {
    for (let tick = 0; tick < 24; tick++) {
      for (const b of boards) b.advance(hour);
      hour += .25;
      cao?.tick(hour);
      if (hour === stop) atStop = sum(boards.map(b => waiting(b.world)));
    }
    const queue = sum(boards.map(b => waiting(b.world)));
    peak = Math.max(peak, queue);
    series.push({ hour, queue, merges: sum(boards.map(b => b.timeline.filter(e => e.stage === "merged").length)) });
  }
  function read() {
    const rows = boards.map(b => b.observe(hour));
    const totals = Object.fromEntries(Object.keys(rows[0].metrics).map(key => [key, sum(rows.map(r => r.metrics[key]))]));
    const { history = [], spent = 0, pending = 0, reserved = 0, activeSeconds = 0 } = cao?.snapshot() ?? {};
    const campaignSeconds = activeSeconds + sum(history.filter(e => e.stage === "executed").map(e => e.seconds));
    if (Math.abs(totals.runnerHours * 3600 - totals.ciSeconds - campaignSeconds) > .01)
      fail("Actions service does not reconcile with CI and campaign jobs");
    const count = (stage, outcome = undefined) => history.filter(e => e.stage === stage && (!outcome || outcome === e.outcome)).length;
    const selected = count("selected"), covered = new Set(history.filter(e => e.stage === "selected").map(e => e.repo)).size;
    const teamValues = rows.flatMap(r => Object.values(r.teams));
    const tail = teamValues.slice().sort((a, b) => a - b).slice(0, Math.ceil(teams / 10));
    return { ...totals, hour, teams, budget, credits: spent, reserved, pending, covered, selected, campaignSeconds,
      coverage: covered / index.size, repeat: selected - covered, discovered: count("candidate"),
      eligible: history.filter(e => e.eligible).length, admitted: count("admitted"), dispatched: count("dispatched"),
      deferred: count("deferred"), refused: count("rejected"), executed: count("executed"),
      failed: count("executed", "failure"), partial: count("executed", "partial"), duplicates: count("duplicate"),
      noop: count("executed", "noop") + count("noop"), revised: count("revised"), triaged: count("triaged"), bundles: count("review"),
      accepted: totals.merges - totals.humanMerges, peak, recovery: atStop == null ? 0 : atStop - totals.reviewQueue,
      firstReview: totals.firstReview / totals.reviewExposure, trust: totals.trust / groups, worstDecile: mean(tail),
      cappedHours: totals.openHours / totals.demand, completionHours: totals.merges ? totals.completionHours / totals.merges : -1,
      teamValues, trajectory: JSON.stringify(series) };
  }
  // Link only actual contributions. Multiple touches share one delivery,
  // while campaign jobs without a write keep their own cost and disposition.
  function trace() {
    const { history = [], campaigns = [] } = cao?.snapshot() ?? {};
    const downstream = boards.flatMap(b => [...b.timeline, ...b.incidents]).sort((a, b) => a.hour - b.hour);
    const contributions = history.filter(e => ["proposed", "triaged", "revised", "planned"].includes(e.stage));
    const deliveries = downstream.filter(e => e.stage === "merged").map(e => {
      const b = index.get(e.repo), escaped = b.defects.get(e.target);
      const incident = b.incidents.find(i => i.pull === e.pull);
      const links = contributions.filter(a => a.repo === e.repo &&
        (a.pull === e.pull || a.issue === e.target || a.stage === "triaged" && a.target === e.target));
      const value = Number(!escaped && !b.arrived.get(e.target).incident) - Number(!!incident);
      return { ...e, escaped, value, contributors: links.map(a => a.dispatch) };
    });
    const totals = campaigns.map(c => {
      const events = history.filter(e => e.campaign === c.id);
      const ids = new Set(events.map(e => e.dispatch));
      const share = row => row.contributors.filter(id => ids.has(id)).length / (row.contributors.length || 1);
      return { ...c, dispatched: events.filter(e => e.stage === "dispatched").length,
        seconds: sum(events.filter(e => e.stage === "executed").map(e => e.seconds)),
        delivered: sum(deliveries.map(share)), value: sum(deliveries.map(row => row.value * share(row))) };
    });
    return { history, downstream, truth: { deliveries, campaigns: totals } };
  }
  return { step, read, trace, cao, boards, definitions, inventory };
}

export function campaignFactorial(seed, options, campaigns, steps, metric = "value") {
  const names = campaigns.map(c => c.id);
  if (new Set(names).size !== names.length || !names.length) fail("Expected distinct campaigns");
  const evaluate = enabled => {
    const sim = createAutomation(seed, options, campaigns.filter(c => enabled[c.id]));
    for (let i = 0; i < steps; i++) sim.step();
    const value = sim.read()[metric];
    if (!Number.isFinite(value)) fail("Expected a numeric enterprise metric");
    return { enabled, value };
  };
  if (names.length > 6 || options.samples) return sampleCoalitions(names, evaluate, seed, options.samples ?? 16);
  const cells = binaryDesign(names).map(evaluate);
  const effects = campaignEffects(names, cells.map(c => c.value));
  return { cells, interaction: effects[0]?.interaction ?? 0, effects };
}
