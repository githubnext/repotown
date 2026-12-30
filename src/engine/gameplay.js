import { defineActions, toYaml } from "./actions.js";
import { matchEvent } from "./action-language.js";
import { agenticDuty, automationEconomics } from "./automation-economics.js";
import { productChecks } from "./gameplay-delivery.js";
import { toMarkdown } from "./workflow.js";
import { defineGame, developers, gameSettings, goingViral, satisfies, staffingModes, templates } from "./gameplay-definition.js";
import { gameplayGraders, gradeAttempt, participantEvidence } from "./gameplay-graders.js";
import { fields, whole } from "./playbooks/manifest.js";
import { fail, oneOf, random } from "./util.js";

function workflowPlan(task, kind, draft) {
  if (kind === "prTests") {
    if (task.id !== "tests" || draft !== undefined) fail("Product PR tests use a fixed workflow");
    return { owner: task.owner, trigger: "pull_request", approval: "review", rollout: "production", actions: productChecks };
  }
  oneOf(kind, templates, "workflow template");
  if (draft === undefined) draft = {};
  fields(draft, ["owner", "trigger", "jobs", "permissions", "approval", "rollout"], "workflow");
  const { owner = task.owner, trigger = "issues", jobs = ["test"], permissions = ["contents:read"],
    approval = "review", rollout = task.rollouts[0] } = draft;
  oneOf(owner, task.roster, "owner");
  oneOf(trigger, kind === "agentic" ? ["issues"] : ["issues", "workflow_dispatch"], "trigger");
  oneOf(rollout, task.rollouts, "rollout");
  if (trigger === "workflow_dispatch" && !task.canDispatch) fail("Dispatch not available");
  oneOf(approval, ["review", "supervised"], "approval");
  if (!Array.isArray(jobs) || jobs.length > 3 || !jobs.includes("test") ||
      jobs.some(j => !["test", "lint", "docs"].includes(j)) || kind === "shared" && jobs.length !== 1)
    fail("Include a test job; shared templates own their checks");
  if (!Array.isArray(permissions) || !permissions.includes("contents:read") ||
      permissions.some(p => p !== "contents:read" && (kind === "agentic" || p !== "issues:write")))
    fail("Only contents:read and optional deterministic issues:write are permitted");
  const actions = defineActions({ on: [trigger], jobs: kind === "shared" ?
    [{ id: "reuse", uses: `studio/platform/.github/workflows/${task.template}.yml@main` }] : jobs, permissions });
  return { owner, trigger, approval, rollout, actions };
}

export function previewWorkflow(task, kind, draft = undefined) {
  const plan = workflowPlan(task, kind, draft);
  const events = kind === "prTests" ? ["pull_request", "issues", "push"] : ["issues", "workflow_dispatch", "push"];
  const samples = events.map(type => ({
    type, ...matchEvent(plan.actions, { type, activity: "opened", onDefaultBranch: true }),
  }));
  return { plan, samples,
    ...kind === "agentic" && { markdown: toMarkdown({ name: task.title, workflow: agenticDuty(task) }) },
    yaml: toYaml({ name: `${task.id}-${task.week}`, workflow: plan.actions }) };
}

function pressure(scenario, row) {
  const customers = scenario.customers + scenario.growth * row.week;
  return { customers, workforce: scenario.roster.length + Number(scenario.roster.length > 1 && row.vendorCost > 0), changes: row.product,
    revenue: customers * 10, enterpriseCustomers: Math.floor(customers / 200), contracts: Math.floor(customers / 200),
    exposure: row.exposure + row.incidents, repositories: 2 };
}

function policyMove(policy, options, week, weeks, draw) {
  if (policy === "manual" || !options.length) return null;
  if (policy === "random") {
    const t = options[Math.floor(draw() * options.length)];
    return { task: t.id, action: t.choices[Math.floor(draw() * t.choices.length)] };
  }
  if (policy === "tests" || policy === "selectiveTests") {
    const t = options.find(t => t.id === "tests");
    if (week >= 2 && t?.choices.includes("prTests")) return { task: t.id, action: "prTests" };
    if (t?.asset?.backlog.length && t.choices.includes("maintain")) return { task: t.id, action: "maintain" };
    if (policy === "tests") return null;
  }
  const repair = options.find(t => t.asset?.backlog.length && t.choices.includes("maintain"));
  if (repair) return { task: repair.id, action: "maintain" };
  const action = ["shared", "agentic"].includes(policy) ? policy : "actions";
  const candidates = options.filter(t => t.choices.includes(action));
  if (policy === "optimize" || policy === "selectiveTests") {
    // Maximize estimated remaining labor saved per slot using observed demand only.
    const gain = t => (weeks - week) * t.requests / week * (t.hours - 1) - t.build;
    candidates.sort((a, b) => gain(b) - gain(a));
    if (candidates.length && gain(candidates[0]) <= 0) return null;
  }
  return candidates.length ? { task: candidates[0].id, action } : null;
}

export function createGameplay(seed, config = {}) {
  fields(config, ["policy", "gameVersion", "definition", "growth", "developers", "decisions", "repetition"], "gameplay");
  const game = config.definition == null ? goingViral : defineGame(JSON.parse(config.definition));
  if (config.gameVersion != null && config.gameVersion !== game.version) fail("Wrong game version");
  const policy = oneOf(config.policy ?? "human", game.policies, "player policy");
  const interactive = ["human", "llm"].includes(policy);
  const { pacing, crisis, chapters } = game;
  const settings = gameSettings(game, config);
  const roster = developers.slice(0, settings.developers);
  const scenario = { ...game.scenario, growth: settings.growth, developers: settings.developers, roster };
  const assignments = staffingModes.filter(mode => developers.includes(mode) ? roster.includes(mode) : mode !== "vendor" || roster.length > 1);
  const { decisions: slots, repetition: repeat } = settings;
  const staffing = new Map(), discovered = new Set(), used = new Set();
  const sim = automationEconomics(seed, { ...scenario.automation, policy: "player" }, null,
    { ...scenario, staffing, duties: game.capabilities });
  const rows = [], decisions = [], episodes = [];
  const draw = random(`player:${seed}:${policy}`);
  let warning = null, episode = null, remaining = slots, previousAssets = [];
  const finished = () => rows.length === pacing.weeks;
  const chapter = () => chapters.find(c => c.until > rows.length) ?? chapters.at(-1);
  const observed = () => rows.at(-1) ?? { ...sim.measures(), deliveryQueue: 0, reviews: 0, runners: 0, credits: 0, vendorCost: 0 };
  const objectives = () => [chapter().objective, ...game.objectives].map(rule => ({
    ...rule, value: observed()[rule.metric], met: satisfies(observed()[rule.metric], rule),
  }));
  function opportunities(snapshot = sim.snapshot()) {
    return snapshot.tasks.filter(t => !t.pressure || discovered.has(t.id)).map(t => {
      const asset = snapshot.assets.find(a => a.id === t.asset);
      const mode = staffing.get(t.id) ?? "manual";
      const available = t.id === "tests" ? asset ?
        sim.choices(t.id).filter(k => ["maintain", "disable", "retire"].includes(k)) : t.requests >= repeat ? ["prTests"] : [] :
        asset ? sim.choices(t.id) : [...assignments.filter(m => m !== mode), ...(t.requests >= repeat ? templates : [])];
      const choices = !t.requests || !remaining || used.has(t.id) || finished() ? [] :
        available.filter(action => game.actions.includes(action));
      return { ...t, repo: t.repo ?? "parcel", mode, asset, choices, week: rows.length, roster,
        template: snapshot.assets.find(a => a.task === "template")?.id ?? `template-${rows.length}`,
        rollouts: ["production", "canary", "shadow"].filter(name => game.actions.includes(name)),
        canDispatch: game.actions.includes("dispatch") };
    });
  }
  function act(command) {
    fields(command, ["task", "action", "draft", "targets"], "command");
    const { task, action, draft, targets } = command;
    const options = opportunities();
    const campaign = action === "campaign";
    if (campaign && (!game.actions.includes(action) || !game.capabilities.some(c => c.pressure === "repositories" && discovered.has(c.id)) || task != null ||
        !Array.isArray(targets) || targets.length < 2 || targets.length > options.length || new Set(targets).size !== targets.length))
      fail("A central campaign needs distinct targets and central operations");
    if (!campaign && targets != null || draft != null && !campaign && !templates.includes(action)) fail("Unexpected command options");
    const kind = campaign ? "shared" : action;
    const items = (campaign ? targets : [task]).map(id => {
      const t = options.find(row => row.id === id);
      if (!t?.choices.includes(kind)) fail(`Unavailable ${kind} for ${id}`);
      return { t, plan: kind === "prTests" || templates.includes(kind) ? workflowPlan(t, kind, draft) : null };
    });
    if (campaign && new Set(items.map(({ t }) => t.repo)).size < 2) fail("Select duties in both repositories");
    for (const { t, plan } of items) {
      if (staffingModes.includes(kind)) staffing.set(t.id, kind);
      else sim.decide(t.id, kind === "prTests" ? "actions" : kind, plan);
      used.add(t.id);
    }
    remaining--;
    decisions.push({ week: rows.length, ...structuredClone(command) });
  }
  function advance() {
    if (finished()) fail("Game finished");
    const week = rows.length + 1;
    if (!interactive) {
      while (remaining) {
        const move = policyMove(policy, opportunities().filter(t => t.choices.length), week - 1, pacing.weeks, draw);
        if (!move) break;
        act(move);
      }
    }
    const before = observed();
    const waiting = !!(before.outstanding || before.deliveryQueue) && remaining === slots && !opportunities().some(t => t.choices.length);
    const signals = pressure(scenario, before);
    const demand = [];
    for (const c of game.capabilities) {
      if (signals[c.pressure] >= c.at) discovered.add(c.id);
      if (discovered.has(c.id) && random(`duty:${seed}:${week}:${c.id}`)() * 100 < c.frequency) demand.push(c.id);
    }
    const m = sim.advance(demand);
    const { tasks, assets, labor } = sim.snapshot(), { awaitingReview, pools: [pool] } = sim.report();
    const active = assets.filter(a => a.head && !a.disabled).map(a => a.id);
    const row = { ...m, signals, waiting, reviews: awaitingReview, credits: pool.spent,
      runners: sim.activeWork().filter(w => w.phase === "queued").length,
      labor, vendorCost: labor.vendor?.cost ?? 0, deliveryQueue: m.productDemand - m.product,
      requests: tasks.reduce((n, t) => n + (t.id === "tests" ? 0 : t.requests), 0),
      retained: chapters.some(c => c.until === week - 1) ? previousAssets.filter(id => active.includes(id)).length : null };
    previousAssets = active;
    const opening = chapters[0].objective;
    const score = Object.entries(game.scoring).reduce((n, [key, weight]) => n + row[key] * Number(weight), 0);
    rows.push({ ...row, score, openingMet: satisfies(row[opening.metric], opening) });
    remaining = slots;
    used.clear();
    const load = row[crisis.metric], spend = row.cost + row.vendorCost;
    if (load >= crisis.warn) warning ??= week;
    if (!episode && load >= crisis.fail) {
      episode = { start: week, lead: week - warning, required: crisis.leadWeeks, spend,
        options: new Set(opportunities().flatMap(t => t.choices)).size };
      episodes.push(episode);
    }
    if (episode && load <= crisis.recover) {
      Object.assign(episode, { end: week, cost: spend - episode.spend });
      episode = null;
    }
    if (!episode && load < crisis.warn) warning = null;
  }
  function result() {
    const success = finished() && !episode && objectives().every(o => o.met);
    const grades = gradeAttempt({ rows, decisions, episodes, finished: finished(), success });
    const checks = Object.entries(game.graders).map(([name, rule]) => ({
      name, ...rule, value: grades[name], pass: grades[name] == null ? null : satisfies(grades[name], rule),
    }));
    return { grades, checks, status: finished() ? success ? "won" : "lost" : episode ? "crisis" : warning ? "warning" : "playing" };
  }
  function snapshot() {
    const state = sim.snapshot();
    return structuredClone({ game, seed, policy, remaining: finished() ? 0 : remaining, chapter: chapter().title,
      settings,
      objectives: objectives(), ...result(), current: observed(), rows, decisions, episodes, tasks: opportunities(state),
      assets: state.assets, deliveries: state.deliveries });
  }
  function measures() {
    const { grades, checks } = result(), m = observed();
    const { uptime, featureVelocity, ...otherGrades } = grades;
    return { measurementVersion: 3, gameVersion: game.version, week: rows.length, score: m.score ?? 0,
      uptime: uptime ?? -1, featureVelocity: featureVelocity ?? -1,
      week16Uptime: rows[15]?.uptime ?? -1, week16FeatureVelocity: rows[15]?.featureVelocity ?? -1,
      featureDemand: m.featureDemand, productDemand: m.productDemand,
      deployedUptime: m.deployedUptime ?? -1, features: m.features, unfinishedFeatures: m.unfinishedFeatures,
      deployments: m.deployments, rawFeatures: m.rawFeatures, featureDeployments: m.featureDeployments,
      preDeploymentHours: m.preDeploymentHours, availableHours: m.availableHours, outageHours: m.outageHours,
      outages: m.outages, recoveries: m.recoveries, openOutages: m.openOutages,
      escapes: m.escapes, manualCaught: m.manualCaught, testsCaught: m.testsCaught, reviewCaught: m.reviewCaught,
      manualTestHours: m.manualTestHours, testRunnerHours: m.testRunnerHours, repairHours: m.repairHours,
      mainTestHours: m.mainTestHours, mainFailures: m.mainFailures, mainRepairPRs: m.mainRepairPRs,
      mainBlocked: m.mainBlocked, mainBlockedHours: m.mainBlockedHours, mainDeveloperHours: m.mainDeveloperHours,
      testCost: m.testCost, automationCost: m.cost, staffHours: m.human, runnerHours: m.runnerHours,
      staffCost: m.staffCost, runnerCost: m.runnerCost, vendorCost: m.vendorCost,
      product: m.product, outstanding: m.outstanding, credits: m.credits, incidents: m.incidents,
      gameAccepted: !finished() || checks.some(c => c.pass == null) ? -1 : Number(checks.every(c => c.pass)),
      ...Object.fromEntries(Object.entries(otherGrades).map(([key, value]) => [key, value ?? -1])) };
  }
  return { advance, measures, snapshot, act(command) {
    if (!interactive) fail("Study replays are read-only");
    act(command);
  } };
}

// A trace is a sequence of player inputs, not a trusted checkpoint or a set of
// claimed outcomes. Recompute observations against the same portfolio.
export function replayWorkshop(input = {}) {
  fields(input, ["seed", "week", "policy", "gameVersion", "definition", "settings", "decisions", "preview", "elapsedSeconds", "evidence"], "workshop");
  const { seed = 7, week = 2, policy = "llm", gameVersion = goingViral.version, settings = {}, decisions = [], definition, preview, elapsedSeconds, evidence } = input;
  fields(settings, ["growth", "developers", "decisions", "repetition"], "game settings");
  oneOf(policy, ["human", "llm"], "participant type");
  whole(week, 0, 52, "week");
  if (!Array.isArray(decisions) || decisions.length > 416) fail("Expected at most 416 decisions");
  const model = createGameplay(seed, { policy, gameVersion, definition, ...settings });
  let now = 0;
  for (const row of decisions) {
    const { week: at, ...command } = row;
    whole(at, now, week, "decision week");
    while (now < at) { model.advance(); now++; }
    model.act(command);
  }
  while (now < week) { model.advance(); now++; }
  const state = model.snapshot();
  if (elapsedSeconds != null) whole(elapsedSeconds, 0, 86400, "playtime");
  if (evidence != null && policy !== "human") fail("Questionnaires require a human participant");
  if (evidence != null) fields(evidence, ["cohort", "questionnaires", "probes"], "participant evidence");
  let sample;
  if (preview) {
    fields(preview, ["task", "action", "draft"], "preview");
    const task = state.tasks.find(t => t.id === preview.task);
    if (!task?.choices.includes(preview.action)) fail("Unavailable preview target or action");
    sample = previewWorkflow(task, preview.action, preview.draft);
  }
  const budgetSeconds = state.game.pacing.minutes * 60;
  return { model, report: { ...state, graderCatalog: gameplayGraders, sample,
    playtime: { budgetSeconds, elapsedSeconds, withinBudget: elapsedSeconds == null ? null : elapsedSeconds <= budgetSeconds },
    ...(evidence != null && { participant: participantEvidence(evidence) }) } };
}
