import { defineActions, toYaml } from "./actions.js";
import { matchEvent } from "./action-language.js";
import { agenticDuty, automationEconomics, investmentOptions, marketDemand, workshopEconomics } from "./automation-economics.js";
import { productChecks } from "./gameplay-delivery.js";
import { toMarkdown } from "./workflow.js";
import { defineGame, developers, gameDefinition, gameSettings, goingViral, satisfies, staffingModes, templates } from "./gameplay-definition.js";
import { gameplayGraders, gateVersion, gradeAttempt, participantEvidence, policyVersion } from "./gameplay-graders.js";
import { fields, whole } from "./playbooks/manifest.js";
import { canonical, fail, oneOf, random } from "./util.js";
import { journalCheckpoint, openJournal, verifyReplay } from "./checkpoint.js";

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
  const { customers, revenue } = marketDemand(scenario, row.week);
  return { customers, workforce: scenario.roster.length + Number(scenario.roster.length > 1 && row.vendorCost > 0), changes: row.product,
    revenue, enterpriseCustomers: Math.floor(customers / 200), contracts: Math.floor(customers / 200),
    exposure: row.exposure + row.incidents, repositories: scenario.repositories ?? 2 };
}

function policyMove(policy, options, week, weeks, draw, current, scoring) {
  if (policy === "manual" || !options.length) return null;
  if (policy === "random") {
    const t = options[Math.floor(draw() * options.length)];
    return { task: t.id, action: t.choices[Math.floor(draw() * t.choices.length)] };
  }
  const move = (action, match = undefined) => {
    const t = options.find(t => t.choices.includes(action) && (!match || match(t)));
    return t && { task: t.id, action };
  };
  const backlog = t => t.asset?.backlog.length;
  const busy = current.deliveryQueue > 2 || current.outstanding > 1;
  if (policy === "focused" || policy === "focusedAgent") {
    const action = policy === "focused" ? "actions" : "agentic";
    const target = options.filter(t => t.hours >= 8).sort((a, b) => b.hours - a.hours)[0];
    if (!target) return null;
    return move("maintain", t => t === target && backlog(t)) || move(action, t => t === target);
  }
  const retire = () => move("retire", t => t.asset.stage === "obsolete" ||
    backlog(t) && t.asset.netValue < 0 && t.investment.rate < .5);
  if (policy === "conservative") return busy && move("simplify", t => t.requests >= 3 && t.hours >= 5);
  if (policy === "growth") return busy && (move("hire") || move("vendor", t => t.hours >= 5) || move("assist", t => t.mode === "manual"));
  if (policy === "reliability") return move("maintain", backlog) || move("prTests") || move("disable", t => t.asset.failures >= 2);
  if (policy === "flow") return retire() || (busy && (move("hire") || move("simplify", t => t.hours >= 4) ||
    move("assist", t => t.hours >= 4))) || move("prTests");
  if (policy === "enthusiast") return move("agentic") || move("prTests") || move("maintain", backlog);
  if (policy === "adversarial") {
    if (scoring.debt > 0 || scoring.credits > 0 || scoring.incidents > 0) return move("agentic") || move("assist");
    if (scoring.vendorCost > 0) return move("vendor");
    if (scoring.outstanding > 0 || scoring.deliveryQueue > 0) return move("refactor") || move("actions");
    return scoring.product > 0 && (move("hire") || move("simplify", t => t.hours >= 4) || move("prTests"));
  }
  if (["disciplined", "adaptive", "hybrid"].includes(policy)) {
    const correction = retire() || move("maintain", t => backlog(t) && (t.asset.debt >= 180 || t.asset.netValue > 0));
    if (correction) return correction;
    if (policy === "adaptive" && busy && current.cash > 5000) {
      const relief = move("hire") || move("simplify", t => t.hours >= 5);
      if (relief) return relief;
    }
    const plans = options.flatMap(t => t.investment.plans.map(plan => ({ ...plan, task: t.id, repo: t.repo })))
      .filter(p => p.net > 0 && p.investment <= current.cash &&
        (policy !== "hybrid" || p.action === (p.repo === "platform" ? "shared" : "actions")))
      .sort((a, b) => b.net - a.net);
    return plans.length && { task: plans[0].task, action: plans[0].action };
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

export function createGameplay(seed, config = {}, lineage = {}) {
  fields(config, ["policy", "gameVersion", "gameId", "definition", "growth", "developers", "decisions", "repetition"], "gameplay");
  const game = config.definition == null && !config.gameId ? goingViral : defineGame(JSON.parse(config.definition ?? gameDefinition(config.gameId)));
  if (config.gameId && game.id !== config.gameId) fail("Wrong game ID");
  if (config.gameVersion != null && config.gameVersion !== game.version) fail("Wrong game version");
  const policy = oneOf(config.policy ?? "human", game.policies, "player policy");
  const interactive = ["human", "llm"].includes(policy);
  const { pacing, crisis, chapters } = game;
  const settings = gameSettings(game, config);
  const roster = developers.slice(0, settings.developers);
  const scenario = { ...game.scenario, growth: settings.growth, developers: settings.developers, roster };
  const { decisions: slots, repetition: repeat } = settings;
  const staffing = new Map(), discovered = new Set(), used = new Set();
  const sim = automationEconomics(seed, { ...scenario.automation, policy: "player" }, null,
    { ...scenario, staffing, duties: game.capabilities });
  for (const [id, action] of Object.entries(scenario.opening ?? {})) {
    if (action === "assist") staffing.set(id, action);
    else {
      const task = sim.snapshot().tasks.find(t => t.id === id);
      sim.decide(id, action, workflowPlan({ ...task, roster, rollouts: ["production"], template: "template-0" }, action, undefined));
    }
  }
  const rows = [], decisions = [], episodes = [];
  const draw = random(`player:${seed}:${policy}`);
  let warning = null, episode = null, remaining = slots, previousAssets = [];
  const finished = () => rows.length === pacing.weeks;
  const chapter = () => chapters.find(c => c.until > rows.length) ?? chapters.at(-1);
  const capital = scenario.market?.capital ?? 0;
  const observed = () => rows.at(-1) ?? { ...sim.measures(), cash: capital, profit: 0, insolvent: 0, deliveryQueue: 0, reviews: 0, runners: 0, credits: 0, vendorCost: 0 };
  const objectives = () => [chapter().objective, ...game.objectives].map(rule => ({
    ...rule, value: observed()[rule.metric], met: satisfies(observed()[rule.metric], rule),
  }));
  function opportunities(snapshot = sim.snapshot(false), includeDeferred = false) {
    const assignments = staffingModes.filter(mode => developers.includes(mode) ? roster.includes(mode) : mode !== "vendor" || roster.length > 1);
    const tech = scenario.technology;
    const shipped = observed().product;
    const unlocked = action => !tech || shipped >= (["agentic", "assist"].includes(action) ? tech.agents :
      templates.includes(action) ? tech.actions : action === "prTests" ? tech.infrastructure : tech.practices);
    const platform = snapshot.assets.find(a => a.task === "template");
    return snapshot.tasks.filter(t => !t.pressure || discovered.has(t.id)).map(t => {
      const asset = snapshot.assets.find(a => a.id === t.asset);
      const mode = staffing.get(t.id) ?? "manual";
      const available = t.id === "tests" ? asset ?
        sim.choices(t.id).filter(k => ["maintain", "disable", "retire"].includes(k)) : t.requests >= repeat ? ["prTests"] : [] :
        asset ? sim.choices(t.id) : [...assignments.filter(m => m !== mode), ...(t.requests >= repeat ? templates : []),
          ...!t.process && t.hours > 1 ? ["simplify"] : [], ...roster.length < developers.length ? ["hire"] : []];
      const choices = (!t.requests && !asset) || (!includeDeferred && !remaining) || used.has(t.id) || finished() || t.process === "pending" ? [] :
        available.filter(action => game.actions.includes(action) && (asset || unlocked(action)));
      const task = { ...t, repo: t.repo ?? "parcel", mode, asset, choices, week: rows.length, roster,
        template: platform?.id ?? `template-${rows.length}`,
        rollouts: ["production", "canary", "shadow"].filter(name => game.actions.includes(name)),
        canDispatch: game.actions.includes("dispatch") };
      return { ...task, investment: investmentOptions(task, scenario, pacing.weeks - rows.length, !!platform) };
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
      else if (kind === "hire") sim.decide(t.id, kind, { actor: developers[roster.length] });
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
        const move = policyMove(policy, opportunities().filter(t => t.choices.length), week - 1, pacing.weeks, draw, observed(), game.scoring);
        if (!move) break;
        act(move);
      }
    }
    const before = observed();
    const available = opportunities(sim.snapshot(false), true);
    const waiting = !!(before.outstanding || before.deliveryQueue) && remaining === slots && !available.some(t => t.choices.length);
    const delay = Math.max(0, ...available.flatMap(t => t.investment.plans.map(p => p.delay ?? 0)));
    const signals = pressure(scenario, before);
    const demand = [];
    for (const c of game.capabilities) {
      if (signals[c.pressure] >= c.at) discovered.add(c.id);
      if (discovered.has(c.id) && random(`duty:${seed}:${week}:${c.id}`)() * 100 < c.frequency) demand.push(c.id);
    }
    const m = sim.advance(demand);
    const { tasks, assets, labor } = sim.snapshot(false), { awaitingReview } = sim.report();
    const active = assets.filter(a => a.lifecycle.operational).map(a => a.id);
    const row = { ...m, signals, waiting, reviews: awaitingReview, delay,
      runners: sim.activeWork().filter(w => w.phase === "queued").length,
      labor, vendorCost: labor.vendor?.cost ?? 0, deliveryQueue: m.productDemand - m.product,
      requests: tasks.reduce((n, t) => n + (t.id === "tests" ? 0 : t.requests), 0),
      retained: chapters.some(c => c.until === week - 1) ? previousAssets.filter(id => active.includes(id)).length : null };
    previousAssets = active;
    const opening = chapters[0].objective;
    const score = Object.entries(game.scoring).reduce((n, [key, weight]) => n + row[key] * Number(weight), 0);
    const perverseReward = ["debt", "deliveryQueue", "outstanding", "incidents", "credits", "vendorCost", "cost", "outageHours"]
      .some(key => game.scoring[key] > 0 && row[key] > before[key]);
    rows.push({ ...row, score, perverseReward, openingMet: satisfies(row[opening.metric], opening) });
    remaining = slots;
    used.clear();
    const load = row[crisis.metric], recoverySpend = row.cost + row.vendorCost;
    const threshold = crisis.pacing === "stochastic" ? crisis.fail + Math.floor(random(`crisis:${seed}:${week}`)() * crisis.leadWeeks) :
      crisis.pacing === "adaptive" ? crisis.fail + Math.min(crisis.leadWeeks, before.reviews) : crisis.fail;
    if (load >= crisis.warn) warning ??= week;
    if (!episode && load >= threshold) {
      episode = { start: week, lead: week - warning, required: crisis.leadWeeks, spend: recoverySpend,
        options: new Set(opportunities().flatMap(t => t.choices)).size };
      episodes.push(episode);
    }
    if (episode && load <= crisis.recover) {
      Object.assign(episode, { end: week, cost: recoverySpend - episode.spend });
      episode = null;
    }
    if (!episode && load < crisis.warn) warning = null;
  }
  function result() {
    const success = finished() && !episode && objectives().every(o => o.met);
    const economics = workshopEconomics(observed());
    const grades = gradeAttempt({ rows, decisions, episodes, finished: finished(), success, economics });
    const checks = Object.entries(game.graders).map(([name, rule]) => ({
      name, version: gameplayGraders[name].version, ...rule, value: grades[name], pass: grades[name] == null ? null : satisfies(grades[name], rule),
    }));
    return { economics, grades, checks, status: finished() ? success ? "won" : "lost" : episode ? "crisis" : warning ? "warning" : "playing" };
  }
  function snapshot() {
    const state = sim.snapshot();
    const m = observed();
    return structuredClone({ game, seed, policy, remaining: finished() ? 0 : remaining, chapter: chapter().title,
      settings, roster, gateVersion, policyVersion,
      objectives: objectives(), ...result(), current: m, rows, decisions, episodes, tasks: opportunities(state),
      assets: state.assets, deliveries: state.deliveries });
  }
  function measures() {
    const { grades, checks } = result(), m = observed();
    const { uptime, featureVelocity, ...otherGrades } = grades;
    return { measurementVersion: 3, gameVersion: game.version, gateVersion, policyVersion, week: rows.length, score: m.score ?? 0,
      cash: m.cash, profit: m.profit, savings: m.savings, capacityReleased: m.net, paybackWeeks: m.breakEven,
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
      gameAccepted: !finished() ? -1 : checks.some(c => c.pass === false) ? 0 : checks.some(c => c.pass == null) ? -1 : 1,
      ...Object.fromEntries(Object.entries(otherGrades).map(([key, value]) =>
        [key, value ?? (key === "investmentReturn" ? -2 : key === "tailMargin" ? -1e12 : -1)])) };
  }
  function checkpoint() {
    const origin = { seed, config: { ...config, policy, gameId: game.id, gameVersion: game.version }, gateVersion, policyVersion };
    const week = rows.length;
    return journalCheckpoint("workshop/1", origin, "week", week, decisions, {
      player: draw.state(), demand: week, customers: week, defects: week, crisis: week,
    }, { game, rows, episodes, warning, remaining, staffing: [...staffing], discovered: [...discovered],
      automation: sim.snapshot(), active: sim.activeWork(), transactions: sim.transactions(rows) }, lineage);
  }
  return { advance, measures, snapshot, checkpoint, transactions: () => sim.transactions(rows), act(command, sequence = decisions.length + 1) {
    if (!interactive) fail("Study replays are read-only");
    whole(sequence, 1, 416, "decision sequence");
    if (sequence <= decisions.length) {
      const { week, ...previous } = decisions[sequence - 1];
      if (canonical(previous) !== canonical(command)) fail("Conflicting decision retry");
      return false;
    }
    if (sequence !== decisions.length + 1) fail("Missing decision");
    act(command);
    return true;
  } };
}

function playUntil(model, start, week, decisions) {
  whole(week, start, 52, "week");
  if (!Array.isArray(decisions) || decisions.length > 416) fail("Expected at most 416 decisions");
  let now = start;
  for (const row of decisions) {
    const { week: at, ...command } = row;
    whole(at, now, week, "decision week");
    while (now < at) { model.advance(); now++; }
    model.act(command);
  }
  while (now < week) { model.advance(); now++; }
}

export function restoreGameplay(saved, intervention = null) {
  const cut = openJournal(saved, "workshop/1", "week", 52);
  const { origin: { seed, config }, commands } = cut.domains;
  const lineage = { parent: cut.parent, intervention: cut.intervention };
  const model = createGameplay(seed, config, lineage);
  // Synthetic policies choose their own commands, including random draws.
  playUntil(model, 0, cut.clock.position, ["human", "llm"].includes(config.policy) ? commands : []);
  verifyReplay(saved, model);
  if (intervention !== null) {
    const decision = structuredClone(intervention);
    model.act(decision);
    Object.assign(lineage, { parent: saved.id, intervention: decision });
  }
  return model;
}

export function workshopBalance({ economics: e, current }) {
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: e.currency }).format;
  return `${money(e.cash)} cash · ${money(e.revenue)} revenue · ${money(e.expenditure)} total spend · ${money(e.profit)} operating profit` +
    (current.insolvent ? " · insolvency recorded" : "");
}

// Current catalog context is separate from the historical simulation checkpoint.
export function workshopLimitations(game, study) {
  const links = study?.id !== "going-viral" || canonical(game) !== canonical(goingViral) ? [] :
    (study.limitations ?? []).flatMap(limitation =>
    (limitation.gameplayApplications ?? []).filter(link => link.gameId === game.id &&
      link.gameVersion === game.version && link.simulator === game.simulator)
      .map(link => ({ linkVersion: link.version, limitation })));
  return { source: "current-study-catalog", status: links.length ? "linked" : "unknown",
    studyId: links.length ? study.id : null, links: structuredClone(links) };
}

export function workshopLimitationSummary(context) {
  const detail = context.status === "linked" ? context.links.map(({ limitation }) => limitation.basis).join(" ") :
    "Applicable limitation linkage is unknown; no declared link does not mean there are no limitations.";
  return `Current catalog context (not recorded attempt evidence): ${detail}`;
}

// A trace is a sequence of player inputs, not a trusted checkpoint or a set of
// claimed outcomes. Recompute observations against the same portfolio.
export function replayWorkshop(input = {}) {
  fields(input, ["seed", "week", "policy", "gameVersion", "gameId", "definition", "settings", "decisions", "preview", "elapsedSeconds", "evidence",
    "checkpoint", "branch"], "workshop");
  const { seed = 7, policy = "llm", gameVersion, gameId, settings = {}, decisions = [], definition, preview, elapsedSeconds, evidence,
    checkpoint, branch } = input;
  if (branch && !checkpoint) fail("Branch requires a checkpoint");
  if (checkpoint && ["seed", "policy", "gameId", "gameVersion", "settings", "definition"].some(key => Object.hasOwn(input, key)))
    fail("Cannot replace checkpoint configuration");
  const { week = checkpoint?.clock?.position ?? ((gameId ?? (definition && JSON.parse(definition).id)) === "from-zero" ? 0 : 2) } = input;
  fields(settings, ["growth", "developers", "decisions", "repetition"], "game settings");
  oneOf(policy, ["human", "llm"], "participant type");
  const model = checkpoint ? restoreGameplay(checkpoint, branch) :
    createGameplay(seed, { policy, gameVersion, gameId, definition, ...settings });
  playUntil(model, checkpoint?.clock.position ?? 0, week, decisions);
  const state = model.snapshot();
  if (elapsedSeconds != null) whole(elapsedSeconds, 0, 86400, "playtime");
  if (evidence != null && state.policy !== "human") fail("Questionnaires require a human participant");
  if (evidence != null) fields(evidence, ["cohort", "questionnaires", "probes", "voluntaryReplay", "unaidedCompletion"], "participant evidence");
  let sample;
  if (preview) {
    fields(preview, ["task", "action", "draft"], "preview");
    const task = state.tasks.find(t => t.id === preview.task);
    if (!task?.choices.includes(preview.action)) fail("Unavailable preview target or action");
    sample = previewWorkflow(task, preview.action, preview.draft);
  }
  const budgetSeconds = state.game.pacing.minutes * 60;
  return { model, report: { ...state, checkpoint: model.checkpoint(), graderCatalog: gameplayGraders, sample,
    playtime: { budgetSeconds, elapsedSeconds, withinBudget: elapsedSeconds == null ? null : elapsedSeconds <= budgetSeconds },
    ...(evidence != null && { participant: participantEvidence(evidence) }) } };
}
