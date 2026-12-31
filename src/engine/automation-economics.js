import { createPortfolio } from "./portfolio.js";
import { automationAsset, operational as active } from "./automation-lifecycle.js";
import { cashPosition, investmentReturn, portfolioService, serviceCost, transaction, transactionId } from "./economic-accounting.js";
import { delivery } from "./gameplay-delivery.js";
import { defineWorkflow } from "./workflow.js";
import { defineDebt, quoteDebt } from "./debt.js";
import { newer } from "./ecosystem/policy.js";
import { revise } from "./ecosystem/security.js";
import { fields, whole } from "./playbooks/manifest.js";
import { developerAutomation, maintainerAutomation } from "./playbooks/automation.js";
import { sum } from "./experiment-statistics.js";
import { fail, oneOf, random } from "./util.js";

const defaults = { policy: "manual", frequency: 85, evolution: 12, churn: 16, complexity: 2,
  capacity: 2, capability: 85, price: 2, supervision: 1, retirement: 1, delegation: 1 };
const policies = ["manual", "local", "agentic", "shared", "managed", "hybrid", "player"];
const kinds = ["actions", "action", "script", "bot", "tool", "agentic", "shared"];
const duties = [
  { id: "triage", title: "Label incoming issues", kind: "bot", group: "issues", hours: 6, probability: 100 },
  { id: "notes", title: "Prepare release notes", kind: "actions", group: "release", hours: 5, probability: 95 },
  { id: "digest", title: "Publish release digest", kind: "action", group: "release", hours: 4, probability: 75 },
  { id: "links", title: "Check documentation links", kind: "script", group: "docs", hours: 5, probability: 65 },
  { id: "archive", title: "Rebuild archive index", kind: "tool", group: "archive", hours: 3, probability: 12 },
];
const people = ["mona", "ducky"];
export const wage = 60;
export const vendorWage = 120;
const rate = (n, d) => d ? n / d : -1;
const weekHours = 40;
const dependencies = ["action", "runtime", "tool", "api", "model", "prompt", "service"];
const changes = ["restructure", "permissions", "requirements", "instructions", "handoff", "documentation", "performance"];

export function automationSettings(input = {}) {
  fields(input, Object.keys(defaults), "automation");
  const p = { ...defaults, ...input };
  oneOf(p.policy, policies, "automation policy");
  for (const k of ["frequency", "evolution", "churn", "capability"]) whole(p[k], 0, 100, k);
  whole(p.complexity, 1, 5, "complexity");
  whole(p.capacity, 0, 8, "capacity");
  whole(p.price, 0, 100, "price");
  whole(p.supervision, 1, 12, "supervision");
  whole(p.retirement, 0, 1, "retirement");
  whole(p.delegation, 0, 1, "delegation");
  return p;
}

export function customerDemand(scenario, elapsed) {
  const { customers, growth, market } = scenario;
  if (!market) return customers + growth * elapsed;
  const shift = elapsed - market.turn;
  const change = market.demand === "seasonal" ? Math.round(growth * Math.sin(2 * Math.PI * elapsed / market.turn)) :
    market.demand === "declining" ? -growth * elapsed :
    market.demand === "viral" ? growth * Math.max(0, shift + 1) : growth * elapsed;
  return Math.max(0, customers + change - market.competition * elapsed);
}

function productIntake(week, draw, workshop, fixHours) {
  const { slots, arrivalPercent, perHundredCustomers, minHours, maxHours } = workshop.features;
  const customers = customerDemand(workshop, week - 1);
  const chance = Math.min(100, arrivalPercent + Math.floor(customers / 100) * perHundredCustomers);
  const author = id => workshop.roster[Math.floor(draw(week, `${id}:owner`) * workshop.roster.length)];
  const intake = [];
  for (let slot = 1; slot <= slots; slot++) {
    const id = `feature-${week}-${slot}`;
    if (draw(week, `${id}:arrival`) * 100 >= chance) continue;
    const effort = minHours + Math.floor(draw(week, `${id}:hours`) * (maxHours - minHours + 1));
    intake.push({ id, author: author(id), effort, feature: true });
  }
  intake.push({ id: `fix-${week}`, author: author("fix"), effort: fixHours, feature: false });
  return intake;
}

// One immutable calendar per seed. Adding a run, a repair or a policy decision
// cannot consume a draw from a subsequent week's demand or dependency releases.
export function automationCalendar(seed, p, workshop = null) {
  const draw = (week, name) => random(`automation:${seed}:${week}:${name}`)();
  return Array.from({ length: 52 }, (_, i) => {
    const week = i + 1;
    const demand = duties.filter(({ id, probability }) =>
      draw(week, id) * 10000 < p.frequency * probability * (id === "digest" && week > 26 ? .05 : 1));
    const events = [];
    if (draw(week, "upgrade") * 100 < p.churn) {
      const name = dependencies[Math.floor(draw(week, "dependency") * dependencies.length)];
      events.push({ name, version: `${week + 1}.0.0`, security: draw(week, "advisory") < .25,
        deprecation: ["action", "api", "model", "runtime"].includes(name) });
    }
    if (draw(week, "evolution") * 100 < p.evolution) {
      const name = changes[Math.floor(draw(week, "change") * changes.length)];
      events.push({ name, security: name === "permissions" });
    }
    if (week === 27) events.push({ name: "obsolete", target: "digest", security: false });
    const fixHours = 30 + Math.floor(draw(week, "fix") * 8);
    return { week, demand: demand.map(t => t.id), events,
      ...workshop?.quality ? { intake: productIntake(week, draw, workshop, fixHours) } :
        { product: [28 + Math.floor(draw(week, "feature") * 9), fixHours] } };
  });
}

export function maintenanceRisk(failures, runs, faults, coverage) {
  const historical = (failures + 1) / (runs + 2);
  return Math.min(1, historical + faults * (1 - coverage / 125) * .25);
}

export function agenticDuty(task) {
  return defineWorkflow({ on: "issues", engine: "copilot", permissions: ["contents"],
    prompt: `Propose ${task.title} or a requested workflow repair`, outputs: ["create-pull-request"], maxAic: 100 });
}

function design(kind, p) {
  const agentic = kind === "agentic", shared = kind === "shared";
  const configuration = shared ? 1 : p.complexity;
  const implementation = shared ? 1 : agentic ? p.complexity : 2 * p.complexity;
  const pins = shared ? ["template"] : ["runtime", "tool", ...["actions", "action", "agentic"].includes(kind) ? ["action"] : [],
    ...agentic ? ["api", "model", "prompt", "service"] : kind === "bot" ? ["api", "service"] : []];
  return { configuration, implementation, pins };
}

const buildHours = a => 2 * (a.configuration + a.implementation);
const assistedHours = hours => Math.ceil(hours * .75);

export function marketDemand(scenario, elapsed) {
  const customers = customerDemand(scenario, elapsed);
  return { customers, revenue: customers * (scenario.market?.price ?? 10) };
}

export function workshopEconomics(m) {
  // The Workshop buys service by the slot; unserved demand is not a payable.
  return { currency: "USD", expenditure: m.spend ?? 0, revenue: m.receipts ?? 0, cash: m.cash,
    profit: m.profit, committed: 0, realizedSavings: null, ...investmentReturn(m.gross, m.hours, wage, m.cost) };
}

// Clean-install estimates use the same design, review, runner and labor units
// as schedule(). No future calendar, fault tickets or scheduler state here.
export function investmentOptions(task, scenario, remaining, hasTemplate) {
  const p = automationSettings(scenario.automation);
  const tests = task.id === "tests", solo = scenario.roster.length === 1;
  const review = solo ? vendorWage : wage;
  const rate = task.requests / Math.max(1, task.week);
  const lifetime = task.id === "digest" ? Math.min(remaining, Math.max(0, 26 - task.week)) : remaining;
  const manualHours = task.hours + Number(!tests);
  const manualCost = task.hours * wage + (tests ? 0 : review);
  const install = a => (buildHours(a) + a.configuration) * wage + 2 * review + 3 * p.price;
  const plans = task.choices.filter(action => ["actions", "agentic", "shared", "prTests", "assist", "simplify", "vendor"].includes(action)).map(action => {
    const kind = action === "prTests" ? "actions" : action;
    if (!["actions", "shared", "agentic"].includes(kind)) {
      const hours = action === "assist" ? assistedHours(task.hours) : action === "simplify" ? Math.ceil(task.hours / 2) : task.hours;
      const credits = action === "assist" ? 50 : 0;
      return { action, investment: action === "simplify" ? task.hours * wage + review : 0,
        marginal: serviceCost({ payroll: hours * (action === "vendor" ? vendorWage : wage) + review, credits }, p.price),
        credits, released: action === "vendor" ? task.hours : task.hours - hours };
    }
    const a = design(kind, p);
    const shared = kind === "shared" && !hasTemplate;
    const investment = install(a) + (shared ? install(design("actions", p)) : 0);
    const credits = kind === "agentic" ? agenticDuty(task).maxAic : 0;
    const supervision = tests ? 0 : 1 + (credits ? p.supervision : 0);
    const verification = tests ? 0 : 2 * review;
    const marginal = serviceCost({ payroll: supervision * wage + verification, runnerHours: 1, credits }, p.price);
    const upkeep = (p.evolution / 100 + p.churn / 100 * a.pins.length / dependencies.length) *
      ((3 + a.configuration) * wage + 2 * review + 3 * p.price);
    const weekly = rate * (manualCost - marginal) - upkeep;
    return { action, investment, marginal, supervision, verification, credits, upkeep, pins: a.pins,
      released: manualHours - supervision - 2 * Number(!tests), payback: weekly > 0 ? 1 + investment / weekly : null,
      net: weekly * Math.max(0, lifetime - 1) - investment, delay: Math.max(0, Math.min(weekly, weekly * (lifetime - 1) - investment)) };
  });
  return { rate, lifetime, manualHours, manualCost, plans };
}

function definition(kind, task, p, versions, week) {
  const { configuration, implementation, pins } = design(kind, p);
  const aw = kind === "agentic" && agenticDuty(task);
  return { id: `${task.id}-${week}`, repo: "parcel", kind, task: task.id, owner: task.owner,
    actions: { on: ["issues"], jobs: ["test"] },
    configuration, implementation, dependencies: Object.fromEntries(pins.map(name => [name, versions[name]])),
    ...(aw && { aw }), created: week, deployed: null, stage: "design", disabled: false, expertise: 70,
    coverage: 0, documentation: false, backlog: [], history: [], debt: 0, confidence: 1,
    requests: 0, runs: 0, failures: 0, rejected: 0, accepted: 0, value: 0, lastUsed: null,
    hours: task.hours, maintenanceHours: 0, humanHours: 0, grossHours: 0, cost: 0, costs: {},
    attention: {}, runnerHours: 0, credits: 0, pending: null, covers: [task.id] };
}

export function automationEconomics(seed, input = {}, host = null, workshop = null) {
  whole(seed, 0, 0xffffffff, "seed");
  const p = automationSettings(input), calendar = automationCalendar(seed, p, workshop);
  const forecast = host?.predictive;
  const staff = host?.members ?? workshop?.roster ?? people;
  // A solo author still needs independent review. The vendor cannot take coding work.
  const reviewers = () => host?.reviewers ?? (workshop ? staff.length === 1 ? ["vendor"] : staff : people);
  const tasks = [...duties, ...(workshop?.duties ?? []), ...workshop?.quality ? [{
    id: "tests", title: "Test product pull requests", group: "tests", hours: workshop.quality.manualHours,
  }] : []].map((duty, i) => ({ ...duty,
    owner: staff[i % staff.length], requests: 0, build: 4 + 6 * p.complexity, retired: false, asset: null }));
  const assets = [], jobs = new Map(), decisions = [], curve = [], fixes = [];
  const labor = {};
  const versions = Object.fromEntries([...dependencies, "template"].map(k => [k, "1.0.0"]));
  let week = 0, serial = 0, breakEven = -1, value = 0, product = 0, manual = 0, exposure = 0, template;
  let displaced = 0, outstanding = 0, incidents = 0, concentration = 0;
  let implementation = 0, supervision = 0;
  const config = { seed, day: 8, switchCost: 0,
    organizations: [{ id: "studio", owners: ["mona"], members: workshop ? [...staff, "vendor"] : people,
      baseRole: "write", runners: workshop?.runners ?? 2, agents: 1, credits: workshop?.credits ?? 100000 }],
    actors: [...staff.map(id => ({ id, wage })), ...workshop ? [{ id: "vendor", wage: vendorWage }] : [],
      { id: "factory", kind: "app", installations: { parcel: "write", ...workshop && { platform: "write" } } }],
    repositories: ["parcel", "platform"].slice(0, workshop?.repositories ?? 2).map(id => ({ id, org: "studio", defaultBranch: "main", approvals: 1,
      ...workshop?.quality && { fidelity: "detailed" },
      rulesets: [{ branch: "main", approvals: 1 }] })) };
  const portfolio = host?.world ?? createPortfolio(config, null, { access() {}, event });
  const authority = host ? { by: host.manager, org: host.org } : { by: "mona", org: "studio" };
  const taskFor = id => tasks.find(t => t.id === id);
  const current = id => assets.find(a => a.id === taskFor(id)?.asset);
  const releases = workshop?.quality && delivery(seed, workshop.quality, submit, () => {
    const tests = current("tests");
    taskFor("tests").requests++;
    if (!active(tests) || tests.backlog.some(b => ["permissions", "workflow defect"].includes(b.cause))) return null;
    tests.requests++;
    return tests;
  }, (suite, e) => {
    // The build runs in both modes. Only the additional test slot is
    // attributable to automation; a red test is a functioning detector.
    suite.runnerHours++;
    suite.runs++;
    suite.accepted++;
    credit(suite, jobs.get(e.work), workshop.quality.manualHours);
    attribute(suite, "execution", e);
  });
  function credit(asset, job, hours) {
    asset.grossHours += hours;
    job.avoidedHours = hours;
    job.creditedAt = portfolio.time;
  }
  const executors = repo => assets.filter(a => active(a) && a.aw && (!repo || a.repo === repo) &&
    (!a.plan || a.plan.rollout === "production") && !a.backlog.some(b => b.security));
  function attribute(a, category, e) {
    const { quantities, amounts } = portfolioService(e, p.price);
    // The same slot can include both a human wage and an inference charge.
    const dollars = category === "inference" ? serviceCost({ credits: quantities.credits }, p.price) :
      e.payroll != null ? e.payroll : amounts.expenditure;
    a.costs[category] = (a.costs[category] ?? 0) + dollars;
    a.cost += dollars;
  }
  function record(a, action, detail = {}) {
    a.history.push({ week, action, owner: a.owner, ...detail });
    host?.record(a, action, detail);
  }
  function flag(a, cause, security = false, version = null, deprecation = false) {
    if (a.stage === "retired" || a.backlog.some(b => b.cause === cause && b.version === version)) return;
    const minutes = 60 * (a.configuration + (security ? 2 : 0) + Number(!a.documentation));
    a.backlog.push({ cause, week, security, minutes, version, deprecation });
    a.debt += minutes;
    if (!a.pending && !a.disabled) a.stage = cause === "obsolete" ? "obsolete" : "degraded";
    record(a, "backlog", { cause, security, version, deprecation });
  }
  function submit(category, effort, options = {}, asset = null, detail = {}) {
    // The portfolio breaks priority ties lexically. Keep intake order across
    // digit boundaries even when another policy creates more auxiliary work.
    const id = `${host?.prefix ?? ""}work-${String(++serial).padStart(workshop ? 5 : 0, "0")}`;
    jobs.set(id, { id, category, asset, ...detail });
    const patch = { repo: asset?.repo ?? host?.repo ?? "parcel", actor: asset?.owner ?? staff[0],
      reviewers: reviewers(), effort, priority: 3, ...asset && { automationId: asset.id }, ...options };
    portfolio.command({ ...authority, kind: "work", id, patch });
    host?.admit(id, patch, jobs.get(id));
    return id;
  }
  function event(e) {
    const job = jobs.get(e.work);
    if (!job) return;
    const { asset: a, category, maintenance, executor } = job;
    if (workshop && e.payroll != null && ["work", "approve", "reject"].includes(e.type)) {
      const actor = labor[e.actor] ??= { hours: 0, cost: 0, reviews: 0, productHours: 0 };
      actor.hours++;
      if (e.type !== "work") actor.reviews++;
      else if (category === "product") actor.productHours++;
      actor.cost += e.payroll;
    }
    if (releases && category === "product") {
      releases.event(e, job);
      return;
    }
    if (e.type === "work" && executor && !job.started) {
      job.started = true;
      executor.runs++;
      executor.lastUsed = week;
      record(executor, "run", { target: a.id, work: e.work });
    }
    if (a && e.type === "ci") {
      a.runnerHours++;
      attribute(a, e.kind === "agent" ? "execution" : workshop && e.kind === "deploy" ? "deployment" : "validation", e);
      if (e.kind === "pr" && a.pending === e.work) a.stage = "testing";
    }
    if (a && e.type === "work" && e.credits) {
      a.credits += e.credits;
      attribute(a, "inference", e);
    }
    if (a && e.payroll != null && ["work", "approve", "reject"].includes(e.type)) {
      a.humanHours++;
      if (e.type === "work" && category === "implementation") implementation++;
      if (e.type === "work" && category === "supervision") supervision++;
      a.attention[e.actor] = (a.attention[e.actor] ?? 0) + 1;
      attribute(a, e.type === "work" ? category : "review", e);
      if (maintenance) a.maintenanceHours++;
      if (e.type === "work" && a.pending === e.work) a.stage = category;
    }
    if (e.type === "displaced" && maintenance) displaced++;
    if (e.type === "workflow-push") {
      const updated = e.workflow === a.id ? a : job.target;
      updated.head = e.operation === "remove" ? null : e.head;
      record(updated, "push", { path: e.path, branch: e.branch, head: e.head, reviewers: e.reviewers, operation: e.operation });
      if (updated !== a) return;
      finish(a, job);
      a.pending = null;
      if (job.defect) flag(a, "workflow defect");
    }
    if (e.type === "failed" || e.type === "complete" || e.type === "reject") {
      const failed = e.type === "failed";
      const rejected = e.type === "reject";
      if (executor) {
        if (failed) {
          incidents++;
          executor.failures++;
          flag(executor, executor.failures > 1 ? "recurring failure" : "flaky run");
        } else if (rejected) {
          executor.rejected++;
          flag(executor, "incorrect behavior");
        } else executor.accepted++;
        const accepted = !failed && !rejected;
        executor.confidence = revise({ assurance: executor.confidence }, { assurance: accepted ? .3 : -.5 }).assurance;
        record(executor, accepted ? "accepted" : failed ? "failed" : "rejected", { work: e.work });
      }
      if (category === "product" && e.type === "complete") { product++; value += 10; }
      if (category === "manual" && e.type === "complete") { manual++; value++; outstanding--; }
      if (workshop && e.type === "complete" && ["manual", "operation"].includes(category)) {
        const elapsed = portfolio.time + 1 - job.requested;
        const timing = job.task.timing ??= { completed: 0, hours: 0, withinShift: 0 };
        timing.completed++;
        timing.hours += elapsed;
        if (elapsed <= 8) timing.withinShift++;
      }
      if (category === "simplify" && e.type === "complete") {
        job.task.hours = Math.ceil(job.task.hours / 2);
        job.task.process = "simplified";
      }
      if (category === "operation") {
        if (failed || rejected) fixes.push({ task: job.task, asset: a, requested: job.requested });
        else {
          credit(a, job, job.task.hours + 1);
          a.value++;
          value++;
          outstanding--;
          if (active(a) && !a.pending && !a.backlog.length) a.stage = "productive";
        }
      }
      if (a?.pending === e.work && (failed || rejected)) {
        a.pending = null;
        flag(a, "repair failed");
        a.stage = "degraded";
      }
    }
  }
  function finish(a, job) {
    const { action, captured, target } = job;
    if (action === "retire" || action === "consolidate") {
      a.stage = "retired";
      for (const id of a.covers) {
        taskFor(id).asset = target?.id ?? null;
        taskFor(id).retired = !target;
        if (target) target.covers.push(id);
      }
      if (target) { target.configuration++; record(target, "absorbed", { source: a.id }); }
      a.backlog = [];
      a.debt = 0;
    } else {
      if (forecast) a.serviced = week;
      a.deployed ??= week;
      a.disabled = false;
      a.documentation = true;
      a.coverage = Math.min(100, a.coverage + (action === "build" ? 70 : 10));
      a.expertise = Math.min(100, a.expertise + 5);
      if (action === "refactor") a.implementation = Math.max(1, a.implementation - 1);
      for (const b of captured) if (b.version) a.dependencies[b.cause] = b.version;
      a.backlog = a.backlog.filter(b => !captured.includes(b));
      a.debt = sum(a.backlog.map(b => b.minutes));
      a.stage = a.backlog.length ? "degraded" : "deployed";
    }
    record(a, action, { work: job.id, cleared: captured.map(b => b.cause) });
  }
  function risk(a) {
    const faults = a.backlog.filter(b => !["documentation", "handoff", "obsolete"].includes(b.cause)).length;
    if (forecast?.reliability) {
      return maintenanceRisk(a.failures, a.runs, faults, a.coverage);
    }
    return Math.min(1, .01 * a.implementation + faults * (1 - a.coverage / 125) * .25 +
      (a.aw ? (100 - p.capability) / 200 : 0));
  }
  function compatible(a) {
    return assets.find(b => b !== a && b !== template && b.repo === a.repo && active(b) && !b.pending &&
      taskFor(b.task).group === taskFor(a.task).group);
  }
  function choices(id) {
    const t = taskFor(id), a = current(id);
    if (!t) fail("Unknown recurring task");
    if (!a) return ["manual", ...kinds];
    if (a.pending || assets.some(b => b.migratingTo === a.id && b.pending)) return ["monitor"];
    return ["monitor", "maintain", "refactor", ...executors(a.repo).length ? ["delegate"] : [],
      ...a.plan && active(a) ? ["shadow", "canary", "production"].filter(mode => mode !== a.plan.rollout) : [],
      ...a.plan?.trigger === "workflow_dispatch" && active(a) && !a.dispatch ? ["dispatch"] : [],
      ...compatible(a) ? ["consolidate"] : [], ...a.disabled ? [] : ["disable"], "retire"];
  }
  function decide(id, action, plan = null) {
    if (curve.length === calendar.length) fail("Automation study finished");
    const t = taskFor(id);
    if (workshop && action === "hire") {
      portfolio.command({ ...authority, kind: "actor", id: plan.actor, patch: { wage }, transition: 8 });
      staff.push(plan.actor);
      return;
    }
    if (workshop && action === "simplify") {
      submit("simplify", t.hours, { actor: t.owner, repo: t.repo ?? "parcel", priority: 5 }, null, { task: t });
      t.process = "pending";
      return;
    }
    oneOf(action, choices(id), "automation decision");
    let a = current(id);
    const build = !a, target = action === "consolidate" ? compatible(a) : null;
    decisions.push({ week, task: id, action, by: build ? t.owner : a.owner });
    if (action === "manual" || action === "monitor") return;
    if (["shadow", "canary", "production", "dispatch"].includes(action)) {
      if (action === "dispatch") a.dispatch = true;
      else a.plan.rollout = action;
      record(a, action);
      return;
    }
    if (action === "disable") {
      a.disabled = true;
      a.stage = "disabled";
      record(a, action);
      return;
    }
    if (build) {
      if (action === "shared" && host?.central.template) template = host.central.template;
      if (action === "shared" && !template) {
        template = definition("actions", { id: "template", owner: staff[1] ?? staff[0], hours: 0 }, p, versions, week);
        template.repo = host?.platform ?? "platform";
        if (host) template.id = host.prefix + template.id;
        template.actions.on = ["workflow_call"];
        assets.push(template);
        if (host) host.central.template = template;
        register(template);
        schedule(template, "build");
      }
      a = definition(action, t, p, versions, week);
      if (workshop && plan) {
        a.repo = t.repo ?? "parcel";
        a.plan = structuredClone(plan);
        a.owner = plan.owner;
        a.actions = a.plan.actions;
        a.configuration += plan.actions.jobs.length - 1;
      }
      if (host) { a.id = host.prefix + a.id; a.repo = host.repo; }
      if (action === "shared") a.actions.jobs = [{ id: "reuse", uses: `${authority.org}/${template.repo}/.github/workflows/${template.id}.yml@main` }];
      t.asset = a.id;
      t.retired = false;
      assets.push(a);
      register(a);
      action = "build";
    }
    schedule(a, action, target);
  }
  function register(a) {
    const { kind, owner, actions, aw, configuration, implementation, dependencies } = a;
    portfolio.command({ kind: "workflow", id: a.id, ...authority, patch: {
      actor: host?.app ?? "factory", repositories: [a.repo], asset: { kind, owner, actions, configuration, implementation, dependencies,
        ...aw && { aw } } } });
  }
  function schedule(a, action, target = null) {
    const build = action === "build";
    const captured = [...a.backlog], executor = action === "delegate" ? executors(a.repo)[0] : null;
    const migration = ["retire", "consolidate"].includes(action);
    const category = build ? "implementation" : migration ? action === "retire" ? "retirement" : "migration" :
      captured.some(b => b.security) ? "security" : "maintenance";
    const base = build ? buildHours(a) :
      migration ? 2 + a.covers.length : 1 + a.debt / 60 + Number(action === "refactor") * 2;
    const region = `ci:${a.id}`;
    const plan = quoteDebt({ config: defineDebt(), regions: new Map([[region, { principal: a.debt }]]) },
      { work: { domain: "ci" } }, [a.id], base * 60);
    const extra = Math.ceil(plan.extra / 60);
    const repair = !build && !migration && forecast?.repair ? forecast.repair / 5 : 1;
    const effort = Math.ceil((base + extra) * repair * (executor ? (115 - p.capability) / 100 : 1));
    const lead = build ? "design" : executor ? "supervision" : "investigation";
    const leadHours = build ? a.configuration : (executor ? p.supervision : 1) +
      Number(!a.documentation) + Math.ceil((100 - a.expertise) * (1 + captured.length) / 100) + extra;
    const needs = [submit(lead, leadHours, { priority: 5 }, a, { maintenance: !build, captured })];
    const check = releases && !migration && releases.workflow(`asset:${a.id}:${week}:${action}`,
      `.github/workflows/${a.id}.yml`);
    const job = { action, captured, target, executor, maintenance: !build, defect: check?.defect };
    const pins = { ...a.dependencies };
    for (const b of captured) if (b.version) pins[b.cause] = b.version;
    a.stage = lead;
    a.migratingTo = target?.id;
    a.pending = submit(category, Math.max(1, effort), { needs, priority: 5, ci: a.configuration, deploy: 1, ...check?.patch,
      branch: "main", path: `.github/workflows/${a.id}.yml`,
      workflowChange: { id: a.id, operation: migration ? "remove" : "publish", pins, ...target && { destination: target.id } },
      ...executor && { workflow: executor.id, runRisk: risk(executor), rejectionRisk: 1 - p.capability / 100 } }, a, job);
    record(a, `start ${action}`, { work: a.pending, executor: executor?.id, effort, leadHours });
  }
  function change(e) {
    if (e.version) versions[e.name] = e.version;
    const affected = assets.filter(a => a.stage !== "retired" && (!e.target || a.covers.includes(e.target)) &&
      (!e.version || a.dependencies[e.name] && newer({ versions: [e] }, a.dependencies[e.name]).length) &&
      (e.name !== "instructions" || a.aw) && (e.version || a !== template));
    for (const a of affected) {
      if (e.name === "handoff") {
        a.owner = staff.find(id => id !== a.owner) ?? a.owner;
        a.expertise = a.documentation ? 55 : 25;
      }
      if (e.name === "documentation" || e.name === "restructure") a.documentation = false;
      flag(a, e.name, e.security, e.version, e.deprecation);
    }
  }
  // One competing event per exposed asset-week. Shared releases and
  // execution failures remain separate events; flag coalesces open causes.
  function exposeAsset(a) {
    const rates = a.hazards;
    if (!rates || !forecast?.hazard) return;
    const since = week - (a.serviced ?? a.created);
    const age = week - a.created;
    const use = a.runs / (week + a.exposure);
    const risk = (1 + use) * (1 + (a.failures + 1) / (a.runs + 2)) *
      (1 + Number(!host.members.includes(a.owner)) + (100 - a.expertise) / 100);
    const pins = Object.keys(a.dependencies);
    const hazards = {
      preventive: rates.preventive * since / 3,
      dependency: pins.length && !forecast.shared ? rates.dependency * pins.length : 0,
      evolution: rates.evolution * risk,
      security: rates.security * (1 + Number(!a.documentation)),
      deferred: a.debt ? rates.deferred * (1 + a.debt / 120) : 0,
    };
    const multiplier = forecast.intensity * (forecast.lifecycle ? 1 + age / 26 + a.debt / 480 : 1);
    const draw = name => random(`exposure:${seed}:${week}:${a.id}:${name}`)();
    const total = sum(Object.values(hazards));
    if (draw("event") >= -Math.expm1(-total * multiplier)) return;
    let u = draw("cause") * total;
    const cause = Object.keys(hazards).find(k => (u -= hazards[k]) < 0);
    if (cause === "dependency") {
      const pin = pins[Math.floor(draw("pin") * pins.length)];
      flag(a, pin, false, `${Number(a.dependencies[pin].split(".")[0]) + 1}.0.0`);
    } else flag(a, cause, cause === "security");
  }
  function route(t) {
    const a = current(t.id);
    if (a) a.requests++;
    if (a?.plan) {
      const dispatched = a.dispatch;
      a.dispatch = false;
      if (a.plan.trigger === "workflow_dispatch" && !dispatched ||
          a.plan.rollout === "canary" && random(`${seed}:${week}:${t.id}:canary`)() >= .25) {
        manualWork(t);
        return;
      }
    }
    if (!a || !active(a) || a.kind === "shared" && !active(template) || a.backlog.some(b => b.cause === "permissions") ||
        random(`${seed}:${week}:${t.id}:match`)() < Math.min(.95, a.backlog.length * .1 + (1 - a.confidence) / 2)) {
      manualWork(t);
      return;
    }
    const late = a.backlog.some(b => b.cause === "performance");
    const verify = Number(a.aw ? p.supervision : 0) + Math.floor(a.debt / 240) +
      Number(a.plan?.approval === "supervised") + Number(!!a.plan && !a.plan.actions.permissions.includes("issues:write"));
    const needs = verify ? [submit("supervision", verify, {}, a)] : [];
    const outage = a.kind === "shared" && random(`${seed}:${week}:template`)() < risk(template);
    const shadow = a.plan?.rollout === "shadow";
    if (shadow) manualWork(t);
    submit(shadow ? "shadow" : "operation", (late ? 3 : 1) + (a.plan?.actions.jobs.length ?? 1) - 1,
      { needs, workflow: a.id, runRisk: outage ? 1 : risk(a),
      ...a.plan?.trigger === "workflow_dispatch" && { dispatch: true },
      rejectionRisk: Math.min(1, (a.aw ? (100 - p.capability) / 100 : .01) + .1 * a.backlog.length) },
    a, { task: t, executor: a, requested: portfolio.time });
  }
  function manualWork(t, recovery = null, requested = portfolio.time) {
    // Restoring a failed operation is incremental. The original manual duty
    // and its review would have been necessary even without automation.
    const needs = recovery ? [submit("recovery", 1, {}, recovery, { maintenance: true })] : [];
    const mode = workshop?.staffing.get(t.id);
    const options = !mode || mode === "manual" ? { actor: t.owner, candidates: staff } :
      mode === "assist" ? { actor: t.owner, credits: 50 } : { actor: mode };
    submit("manual", mode === "assist" ? assistedHours(t.hours) : t.hours,
      { ...options, needs, ...t.repo && { repo: t.repo } }, null, { task: t, requested });
  }
  function play() {
    if (template && assets.includes(template) && !template.pending && template.backlog.length) schedule(template, "maintain");
    if (p.policy === "player" || p.policy === "manual") return;
    let remaining = p.capacity;
    for (const a of assets) {
      if (a === template || !remaining || a.pending || a.deployed == null || a.stage === "retired") continue;
      const adaptive = host ? host.feedback : p.policy === "hybrid";
      const consolidate = compatible(a);
      const delegate = host ? host.policy === "delegate" : ["managed", "hybrid"].includes(p.policy);
      const action = maintainerAutomation({ ...a, recent: week - (a.lastUsed ?? a.created) < 10, age: week - a.created },
        { adaptive, consolidate: consolidate && (!host || host.policy === "consolidate" || a.backlog.length >= 2),
          delegate: p.delegation && delegate && executors().length,
          retire: adaptive && (p.retirement || host && week - (a.lastUsed ?? a.created) >= 10) });
      if (action !== "monitor" && choices(a.task).includes(action)) { decide(a.task, action); remaining--; }
    }
    if (host && !["adopt", "shared"].includes(host.policy)) return;
    for (const t of tasks) {
      if (!remaining || t.asset || week < 3) continue;
      const action = developerAutomation(t, p.policy, week - 1);
      if (action !== "manual") { decide(t.id, action); remaining--; }
    }
  }
  function measures() {
    const total = key => sum(assets.map(a => a[key]));
    const maintenance = total("maintenanceHours"), gross = total("grossHours"), cost = total("cost");
    const runs = total("runs"), failures = total("failures"), accepted = sum(assets.map(a => a.value));
    const backlog = sum(assets.map(a => a.backlog.length)), debt = total("debt") / 60;
    const hours = total("humanHours"), human = portfolio.humanLabor().spent;
    const successful = total("accepted") + total("rejected");
    const quality = releases?.measures(week, portfolio.time);
    const shipped = quality?.product ?? product;
    const pool = quality && portfolio.report().pools[0];
    const returns = investmentReturn(gross, hours, wage, cost);
    return { week, cost, gross, net: returns.capacityReleased, savings: returns.netValue, maintenance,
      perWorkflow: rate(maintenance, assets.length), share: rate(maintenance, human),
      perOutcome: rate(cost, accepted), reliability: rate(successful, successful + failures), incidents,
      frequency: rate(incidents, week), breakEven, backlog, debt, displaced, product: shipped,
      value: value + (quality?.product ?? 0) * 10, manual, accepted,
      human, hours, exposure, runs, failures, rejected: total("rejected"), outstanding, concentration,
      workflows: assets.filter(active).length, sustainability: rate(shipped, quality?.productDemand ?? 2 * week),
      implementation, supervision,
      retired: assets.filter(a => a.stage === "retired").length,
      ...quality && { ...quality,
        mainDeveloperHours: (curve.at(-1)?.mainDeveloperHours ?? 0) + (quality.mainBlockedHours - (curve.at(-1)?.mainBlockedHours ?? 0)) * staff.length,
        responseHours: rate(sum(tasks.map(t => t.timing?.hours ?? 0)), manual + accepted),
        withinShift: rate(sum(tasks.map(t => t.timing?.withinShift ?? 0)), manual + accepted + outstanding),
        testCost: sum(assets.filter(a => a.task === "tests").map(a => a.cost)),
        staffCost: pool.payroll, runnerHours: pool.service, runnerCost: pool.service * p.price } };
  }
  function advance(extraDemand = []) {
    if (week === calendar.length) fail("Automation study finished");
    const row = calendar[week++];
    if (workshop) row.demand.push(...extraDemand);
    for (const e of row.events) change(e);
    play();
    for (const { task, asset, requested } of fixes.splice(0)) manualWork(task, asset, requested);
    for (const id of row.demand) {
      outstanding++;
      const t = taskFor(id);
      t.requests++;
      route(t);
    }
    if ("intake" in row) {
      for (const change of row.intake) {
        if (staff.length !== workshop.developers) {
          const key = change.feature ? change.id : "fix";
          change.author = staff[Math.floor(random(`automation:${seed}:${week}:${key}:owner`)() * staff.length)];
        }
        releases.offer(change);
      }
      for (let hour = 0; hour < weekHours; hour++) {
        portfolio.step();
        releases.respond();
      }
    } else {
      for (const [i, effort] of row.product.entries())
        submit("product", effort, { actor: people[i], priority: 1, ci: 2, product: true });
      portfolio.run(weekHours);
    }
    exposure += sum(assets.filter(active).map(a => a.backlog.filter(b => b.security).length));
    concentration = Math.max(concentration, assets.filter(a => active(a) && a.kind === "shared").length);
    const m = measures();
    if (breakEven < 0 && investmentReturn(m.gross, m.hours, wage, m.cost).paidBack) m.breakEven = breakEven = week;
    if (releases) {
      const before = curve.at(-1);
      const revenueRate = marketDemand(workshop, week - 1).revenue;
      const receipts = (before?.receipts ?? 0) + revenueRate * (m.availableHours - (before?.availableHours ?? 0)) / weekHours;
      const credits = portfolio.report().pools[0].spent;
      const spend = serviceCost({ payroll: m.staffCost, runnerHours: m.runnerHours, credits }, p.price);
      Object.assign(m, { credits }, cashPosition(workshop.market?.capital ?? 0, receipts, spend, before?.insolvent));
    }
    if (workshop) for (const a of assets) {
      const returns = investmentReturn(a.grossHours, a.humanHours, wage, a.cost);
      a.netValue = returns.netValue;
      a.roi = returns.roi;
      if (returns.paidBack) a.paybackWeeks ??= week - a.created;
    }
    curve.push(m);
    return "intake" in row ? { ...m, intake: row.intake } : { ...m };
  }
  // A continuation owns the clock and portfolio. Restore its existing files
  // without replaying builds, and send every new job to that same coordinator.
  if (host) {
    // A prospective adoption comparison must pay for the same duties even
    // when done manually, and retiring a workflow does not erase its duty.
    const recurring = host.prospective ? tasks.map(task => ({ task, trigger: task.id })) : [];
    const major = new Map();
    for (const [i, row] of host.assets.entries()) {
      const duty = tasks[i % duties.length];
      const task = { ...duty, id: row.id, owner: row.owner, asset: row.id };
      tasks.push(task);
      recurring.push({ task, trigger: duty.id });
      const a = Object.assign(definition(row.kind, task, p, versions, row.created), structuredClone(row),
        { repo: host.repo, head: "restored", stage: "deployed", deployed: row.created });
      for (const [name, pin] of Object.entries(a.dependencies))
        major.set(name, Math.max(major.get(name) ?? 1, Number(pin.split(".")[0])));
      assets.push(a);
      register(a);
      if (a.pending) jobs.set(a.pending, { id: a.pending, category: "maintain", asset: a, action: "maintain",
        maintenance: true, captured: [...a.backlog] });
    }
    return { event, assets, measures, tick() {
      const row = calendar[week++];
      if (!row) fail("Continuation exceeds the automation calendar");
      if (forecast?.shared && random(`release:${forecast.shared.seed}:${week}`)() < forecast.shared.probability)
        change({ name: forecast.shared.pin, version: `${forecast.shared.major + week}.0.0`, security: false });
      for (const e of row.events) {
        if (!e.version) change(e);
        else {
          const next = (major.get(e.name) ?? 1) + week;
          change({ ...e, version: `${next}.0.0` });
        }
      }
      for (const a of assets) {
        if (a.stage === "retired" || a.deployed == null) continue;
        if (forecast?.renewal && week - (a.serviced ?? a.created) >= forecast.renewal) flag(a, "preventive");
        exposeAsset(a);
        if (a.pending) continue;
        if (!a.documentation && week - a.created >= 4) flag(a, "documentation");
      }
      play();
      if (!host.feedback) return;
      for (const { task, asset } of fixes.splice(0)) manualWork(task, asset);
      for (const { task, trigger } of recurring) {
        if (!row.demand.includes(trigger)) continue;
        outstanding++;
        task.requests++;
        route(task);
      }
    } };
  }
  function transactions(attempt = curve) {
    const rows = portfolio.transactions(p.price);
    for (const row of rows) {
      const job = jobs.get(row.work);
      if (!job) continue;
      if (job.task) row.task = job.task.id;
      if (job.suite && row.kind === "pr" && row.step === "test") row.automation = job.suite.id;
      if (job.change?.attempt) {
        row.category = "repair";
        row.defect = job.change.parentDefectId;
        row.repair = job.repair.repairId;
        if (job.change.incidentId) row.incident = job.change.incidentId;
      } else if (row.category === "work") row.category = job.category;
    }
    for (const job of jobs.values()) if (job.avoidedHours) {
      const asset = job.suite ?? job.asset;
      rows.push(transaction({ id: transactionId("avoided", job.id), source: "automation", category: "manual-baseline",
        organization: authority.org, repository: asset.repo, automation: asset.id, work: job.id,
        clock: "hour", time: job.creditedAt, currency: "USD", amounts: { avoidedCost: job.avoidedHours * wage } }));
    }
    if (releases) for (const [i, row] of curve.entries()) {
      const common = { organization: "studio", time: row.week, clock: "week", currency: "USD" };
      rows.push(transaction({ ...common, id: transactionId("market", row.week), source: "market", category: "sales",
        amounts: { revenue: row.receipts - (curve[i - 1]?.receipts ?? 0) } }));
      const delay = attempt[i]?.delay;
      if (delay) rows.push(transaction({ ...common, id: transactionId("delay", row.week), source: "automation",
        category: "delay", amounts: { opportunityCost: delay } }));
    }
    return rows;
  }
  function snapshot(history = true) {
    return structuredClone({ tasks, assets: assets.map(a => ({ ...a, lifecycle: automationAsset(a) })),
      ...workshop && { labor },
      ...history && { decisions, curve, ...releases && { deliveries: releases.history }, calendar: calendar.slice(0, week) } });
  }
  return { advance, measures, choices, decide, report: portfolio.report, activeWork: portfolio.activeWork, transactions,
    snapshot, ledger: () => portfolio.snapshot() };
}
