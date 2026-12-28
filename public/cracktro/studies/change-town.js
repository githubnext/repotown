import { DOMAINS, STARTERS, draw } from "../../engine/modules/playbooks/manifest.js";

const staff = ["ada", "bea", "cam"];
const requests = ["feature", "repair", "schema", "shock"];
const regimes = { feature: [60, 80, 95], churn: [20, 35, 90], shocks: [25, 45, 65], repair: [15, 80, 95] };
const frames = 30 * 80;
const choices = {
  approach: ["direct", "adapter", "encapsulate", "unresolved"], topology: ["modular", "coupled", "core", "plugin"],
  boundary: ["stable", "leaky"], deployment: ["monolith", "distributed"], refactor: ["frequent", "deferred"],
  repayment: ["planned", "opportunistic"], reuse: ["shared", "duplicate"], governance: ["strong", "weak"],
  expertise: ["expert", "generalist"], alignment: ["aligned", "misaligned"], author: ["human", "agent"],
  ai: ["generation", "verification"], review: ["architectural", "unrestricted"], migration: ["incremental", "rewrite"],
  analysis: ["automated", "manual"], growth: ["simplify", "expand"], layout: ["mono", "multi"], regime: Object.keys(regimes),
};

function graph(config) {
  const components = [
    ["web", "module", "ui", "display", 380, 4],
    ["cli", "module", "ui", "export", 180, 2],
    ["api", "api", "api", "lookup", 300, 4],
    ["auth", "module", "api", "authorize", 220, 3],
    ["users", "service", "api", "profile", 520, 6],
    ["db", "schema", "db", "persist", 220, 4],
    ["serializer", "library", "api", "identity", 280, 6],
    ["suite", "test", "test", "roundtrip", 290, 3],
  ].map(([id, kind, domain, capability, size, complexity], i) => {
    const district = i < 2 ? "clients" : i < 5 ? "services" : "platform";
    const team = config.alignment === "misaligned" ? ["clients", "platform", "services"][i % 3] : district;
    const owner = staff[["platform", "clients", "services"].indexOf(team)];
    return { id, kind, domain, size, complexity, district, team, responsibilities: [capability],
      owners: [owner], reviewers: [owner], capabilities: [capability], coverage: id === "cli" ? .1 : .65,
      documentation: .25, contract: { version: "1.0.0", output: "numeric-id" },
      unit: config.deployment === "distributed" ? id : "app", repo: config.layout === "multi" ? district : "demo/identity" };
  });
  const uses = (from, to, propagate = false) => ({ from, to, kind: "interface", range: "^1.0.0", propagate });
  const leaky = config.boundary !== "stable";
  const structural = [
    uses("web", "api"), uses("cli", "api"), uses("api", "auth"), uses("api", "users", leaky),
    uses("users", "db"), uses("users", "serializer", leaky), uses("auth", "serializer"),
    { from: "db", to: "serializer", kind: "schema", output: "numeric-id" },
    { from: "suite", to: "api", kind: "test" }, { from: "suite", to: "users", kind: "test" },
    ...leaky ? [{ from: "cli", to: "serializer", kind: "import", private: true }] : [],
    ...config.topology === "coupled" ? [uses("web", "users"), uses("db", "users"), uses("web", "serializer"),
      uses("auth", "db"), { from: "users", to: "auth", kind: "data", shared: true }] : [],
  ];
  if (config.topology === "core") structural.push(uses("web", "serializer"), uses("cli", "serializer"),
    uses("api", "serializer"));
  if (config.topology === "plugin") structural.push(uses("users", "api"), uses("auth", "api"), uses("suite", "serializer"));
  const behavioral = [
    ["web", "api", .9], ["cli", "api", .5], ["api", "users", .65], ["api", "auth", .8],
    ["users", "db", .8], ["users", "serializer", .75], ["auth", "serializer", .4],
  ].map(([from, to, probability]) => ({ from, to, kind: "request", probability }));
  const ai = config.ai === "verification" ? { speed: 1.5, context: .9, reuse: .9, consistency: .9,
    testGeneration: .7, verification: 1.5, reviewers: 2 } :
    { speed: 3, context: .45, reuse: .4, consistency: .6, dependencies: .25, testGeneration: .15, verification: .7 };
  if (config.generationSpeed != null) ai.speed = config.generationSpeed;
  const awareness = config.awareness ?? .4;
  const common = { awareness, ...(config.review === "architectural" && { reviewers: 2 }) };
  return { version: 1, components, structural, behavioral, communication: [["clients", "services"], ["services", "platform"]],
    profiles: { human: common, agent: { ...common, ...ai } },
    debt: [{ kind: "mixed", components: ["serializer"], principal: 60 }],
    routes: [{ component: "web", cohort: "all", share: .7 }, { component: "cli", cohort: "all", share: .3 }],
    rules: [{ id: "boundary", kind: "public", mode: config.governance === "strong" ? "required" : "advisory", workflow: "ci" }] };
}

// External intent is keyed independently of choices, order and random draws
// within the scheduler. Intervention work is not counted as new demand.
function demand(seed, regime, month) {
  if (month === 1) return [{ id: "identity", kind: "schema", component: "serializer", title: "Accept string user IDs" }];
  const thresholds = regimes[regime || "churn"];
  return [0, 1].map(i => {
    const id = `request-${month}-${i}`, roll = draw(100, seed, id, "kind");
    const kind = requests[thresholds.filter(x => x <= roll).length];
    const component = kind === "schema" ? "serializer" : kind === "shock" ? "api" :
      ["web", "cli", "users", "serializer"][draw(4, seed, id, "target")];
    return { id, kind, component, title: `${kind} · ${component} · ${month}.${i + 1}` };
  });
}

function jobs(seed, config, month) {
  const tape = demand(seed, config.regime, month);
  const changes = tape.map(({ id, kind, component }) => {
    const operations = [];
    if (kind === "schema") operations.push({ type: "schema", component, output: id === "identity" ? "string-id" : `id-${id}`,
      added: 8, removed: 4 });
    if (kind === "feature") {
      if (component !== "serializer") operations.push({ type: "addCapability", component, capability: "identity", other: "serializer" });
      operations.push({ type: "addCapability", component, capability: id, added: 34 });
    }
    if (kind === "repair") operations.push({ type: "implementation", component, added: 6, removed: 4,
      ...(component !== "serializer" && { other: "serializer" }) });
    if (kind === "shock") operations.push({ type: "interface", component, output: `api-${id}` },
      { type: "dependency", component, edge: { from: component, to: "db", kind: "data", private: true } });
    const approach = id === "identity" ? config.approach || "direct" :
      kind === "feature" ? config.reuse === "duplicate" ? "local" : "reuse" : "direct";
    return { target: id, approach, operations };
  });
  const sponsor = (id, ...operations) => changes.push({ target: `internal-${id}-${month}`, approach: "direct", operations });
  if (month > 1) {
    if (month % (config.refactor === "frequent" ? 3 : 12) === 0)
      sponsor("refactor", { type: "simplify", component: "serializer" }, { type: "tests", component: "serializer" });
    if (config.repayment === "planned" ? month % 6 === 2 : tape.some(r => r.kind === "repair" && r.component === "serializer"))
      sponsor("debt", { type: "repay", component: "serializer" });
    if (month % 4 === 0) sponsor("growth", config.growth === "simplify" ?
      { type: "simplify", component: "web" } : { type: "addCapability", component: "web", capability: `extra-${month}`, added: 45 });
    if (month === 7) sponsor("authentication", { type: "replace", component: "auth", compatible: config.migration !== "rewrite",
      node: { id: "auth-v2", kind: "module", domain: "api", size: 220, coverage: .5, team: "services", owners: ["cam"] } },
    { type: "dependency", component: "auth-v2", edge: { from: "auth-v2", to: "serializer", kind: "interface" } });
    if (month === 8 && config.migration !== "rewrite") sponsor("migration", { type: "migrate", component: "api", other: "auth-v2" });
    if (month === 9 && config.migration !== "rewrite" && config.topology === "coupled")
      sponsor("migration", { type: "migrate", component: "users", other: "auth-v2" });
    if (month === 10) sponsor("retire", { type: "retire", component: "auth" });
  }
  const issues = changes.map(({ target: id, operations }) => {
    const request = tape.find(row => row.id === id);
    return { id, title: request?.title ?? id, labels: request?.kind === "repair" ? ["bug"] : [],
      work: { domain: "api", regions: [operations[0].component], operations, assigneeId: "ada" } };
  });
  return { issues, changes, tape };
}

function assignments(config) {
  const work = config.author === "agent" ? "delegate" : "code";
  return [work, "review", "repair"].map(action => {
    const manifest = structuredClone(STARTERS.find(book => book.id === `town.${action}`));
    const rule = manifest.contributes.find(c => c.rule).rule;
    const minutes = action === "review" ? 25 : 60;
    rule.model = { version: 1, preferenceOffset: [[0, 50], [1, 50]], startDelayMinutes: [[0, 50], [1, 50]],
      workMinutes: [[minutes, 80], [minutes * 2, 20]] };
    if (action === work) {
      const activities = config.analysis === "manual" ? ["contracts"] : ["analysis"];
      if (config.review === "architectural") activities.push("expert", "review", "tests");
      rule.action.architecture = { activities };
    }
    if (action === "repair") rule.action.policy = "batched";
    return { manifest, developers: action === "review" ? staff.slice(1) : ["ada"] };
  });
}

export function changeTown(seed, config = {}) {
  for (const [key, value] of Object.entries(config)) if (!["awareness", "generationSpeed"].includes(key) &&
      value !== "" && !choices[key]?.includes(value))
    throw new Error(`Invalid change study factor: ${key}=${value}`);
  const architecture = graph(config);
  // Only the first job has a treatment-specific strategy. Later choices
  // are bound to the same issue identifiers on each matched board.
  const roadmap = Array.from({ length: 24 }, (_, i) => jobs(seed, config, i + 1));
  if (config.approach === "unresolved") {
    roadmap[0].changes = [];
    roadmap[0].issues[0].work.unplaced = true;
  }
  const developers = Object.fromEntries(staff.map((id, i) => [id, {
    team: ["platform", "clients", "services"][i], skills: Object.fromEntries(DOMAINS.map(domain =>
      [domain, config.expertise === "expert" && domain === "api" ? 96 : 72 + i * 3])),
    proficiency: "experienced", localChecks: "test", riskAversion: 0,
  }]));
  return {
    data: { name: "demo/identity", host: false, issues: roadmap[0].issues,
      people: staff.map((id, i) => ({ id, avatar: i === 1 ? "mona" : "ducky", script: "idle" })),
      runs: [{ id: "ci", workflow: { on: ["pull_request"], jobs: ["build", "test"] } }],
      deployments: [{ id: "identity-service" }] },
    game: { game: "town", seed, step: .25, closedIssueRetentionDays: 0,
      production: { baseline: 0, traffic: 16, intervention: false, criticalFreeze: false, weather: "clear", order: staff },
      simulation: { architecture: { ...architecture, changes: roadmap.flatMap(m => m.changes) },
        developers, organization: { maintainers: staff, lifecycle: false },
        meetings: [{ start: 600, minutes: 10, sharingPercent: 100 }], runnerSlots: 1, weeklyCoins: 200,
        flakePercent: 0, conflictPercent: 0, setupMinutes: 0, manualMinutes: 0, repair: { defectDensity: 1 } } },
    playbooks: assignments(config),
  };
}

export function startChange(town, seed, config, delaySeconds = 0) {
  const { data, game, playbooks } = changeTown(seed, config);
  const world = town.createWorld(data, game);
  const enable = () => {
    for (const { manifest, developers } of playbooks) world.playbooks.enable(manifest, developers);
  };
  if (!delaySeconds) enable();
  return { town, world, seed, config, months: 0, tape: [], series: [],
    delayFrames: Math.ceil(delaySeconds * frames / (30 * 86400)), enable };
}

function open(town, world, seed, config, month) {
  const batch = jobs(seed, config, month);
  if (month > 1) {
    const state = town.toState(world.model);
    state.issues.push(...batch.issues);
    world.update(state);
  }
  return batch.tape.map(({ id, kind, component }) => [id, kind, component]);
}

function check(world, month) {
  if (world.errors.length) throw new Error(world.errors[0].message);
  if (world.playbooks.room().now !== 32400 + month * 30 * 86400 || world.production?.at !== month * 30 * 24)
    throw new Error(`Missed month ${month} cutoff`);
}

export function advanceChange(run, month) {
  if (month !== run.months + 1 || month > 24) throw new Error("Expected the next cost-of-change month, up to 24");
  run.tape.push(...open(run.town, run.world, run.seed, run.config, month));
  const waiting = Math.min(frames, run.delayFrames);
  for (let i = 0; i < waiting; i++) run.world.step();
  run.delayFrames -= waiting;
  if (waiting && !run.delayFrames) run.enable();
  for (let i = waiting; i < frames; i++) run.world.step();
  check(run.world, month);
  run.months = month;
  const a = run.report = run.world.playbooks.architectureReport();
  run.series.push({ month, cost: a.cost, merged: a.revision, missed: a.missed, principal: a.principal,
    added: a.added, removed: a.removed, maintenance: a.maintenance, verification: a.verification,
    delivered: delivered(run), dependencies: a.structural.edges, cyclicCore: a.structural.cyclicCore,
    generation: a.generation, localEscapes: a.localEscapes, interest: a.interest, coordination: a.coordination,
    amplification: a.amplification, failed: run.world.productionTruth().metrics.failed });
}

export async function advanceChangeTown(town, world, seed, config, month) {
  open(town, world, seed, config, month);
  town.advanceTime("town", { game: 600 });
  for (let i = 0; i < 3000 && !world.errors.length && world.production?.at !== month * 720; i++)
    await new Promise(resolve => setTimeout(resolve, 10));
  check(world, month);
}

const delivered = run => run.tape.filter(([id]) => run.world.model.byId.get(id)?.state === "closed").length;

export function costMeasures(run) {
  const { world, tape, months, series } = run;
  const { stats, error } = world.playbooks.snapshot();
  if (error) throw new Error(error);
  const a = run.report ?? world.playbooks.architectureReport(), first = a.history.find(h => h.target === "identity");
  const done = delivered(run);
  const { metrics } = world.productionTruth();
  return { months, demand: tape.length, delivered: done, open: tape.length - done, merges: stats.merges,
    cost: a.cost, principal: a.principal, interest: a.interest, verification: a.verification, coordination: a.coordination,
    comprehension: a.comprehension, maintenance: a.maintenance, added: a.added, removed: a.removed, missed: a.required - a.correct,
    escaped: a.missed + a.localEscapes, localEscapes: a.localEscapes,
    failed: metrics.failed, requests: metrics.requests,
    reviews: stats.reviews, reviewMinutes: stats.reviewSeconds / 60, amplification: a.amplification ?? 0,
    propagationCost: a.structural.propagationCost, tokenCost: stats.tokenCost, firstCost: first?.effort ?? 0,
    firstRequired: first?.required.length ?? 0, firstAdapted: first?.adapted.length ?? 0,
    firstVerification: first?.cost.verification ?? 0, firstReview: first?.reviewMinutes ?? 0, subsequentCost: a.cost - (first?.effort ?? 0),
    implementation: a.implementation, generatedMaintenance: a.generatedMaintenance, lifetimeGeneratedCost: a.lifetimeGeneratedCost,
    dependencyGrowth: a.dependencyGrowth, cyclicCore: a.structural.cyclicCore, violations: a.violations,
    unnecessary: a.unnecessary, crossTeam: a.crossTeam, duplicated: a.duplicated,
    generated: a.generation, remediation: a.remediation, precision: a.precision ?? -1, recall: a.recall ?? -1,
    congruence: a.congruence ?? -1, visibility: JSON.stringify(first ? { intended: first.intended, predicted: first.predicted,
      required: first.required, adapted: first.adapted, escaped: first.escaped, tests: first.tests, reviewers: first.reviewers,
      causes: first.causes, detections: first.detections } : null),
    tape: JSON.stringify(tape), history: JSON.stringify(series) };
}
