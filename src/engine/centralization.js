import { automationCalendar } from "./automation-economics.js";
import { automationAsset, operational } from "./automation-lifecycle.js";
import { investmentReturn, serviceCost, transaction, transactionId } from "./economic-accounting.js";
import { automationLearning } from "./automation-learning.js";
import { campaignWave } from "./ownership-campaign.js";
import { portfolioCalendars } from "./portfolio-calendars.js";
import { availableSeconds, HOUR, WEEK } from "./playbooks/calendar.js";
import { maintainerAutomation } from "./playbooks/automation.js";
import { draw, fields, whole } from "./playbooks/manifest.js";
import { fail, oneOf } from "./util.js";

const presets = {
  Local:     ["local", "local", "local", "local", "local"],
  Templates: ["platform", "copy", "local", "local", "local"],
  Reusable:  ["platform", "shared", "local", "local", "local"],
  CAO:       ["platform", "shared", "platform", "platform", "platform"],
  Hybrid:    ["platform", "shared", "local", "platform", "local"],
};
const boundaries = ["owner", "implementation", "configuration", "execution", "authorization"];
const defaults = {
  strategy: "Local", estimand: "equivalent", start: "greenfield", from: "Local", repositories: 100, density: 2,
  frequency: 6, divergence: 1, heterogeneity: 40, expertise: 70, complexity: 2, utilization: 80,
  staff: 1, latency: 1, pins: 20, sharedFailure: 8, localFailure: 8, independentFailure: 1, capability: 85,
  growth: 0, churn: 0, shock: 0, migrate: 1, sequence: 1, cadence: 1, canary: 10,
  versions: 2, exceptions: 100, customization: 8, retirement: 0, delegation: 0, abandon: 0,
  eligibility: "all", defer: 0, wage: 60, runner: 2, impact: 1, discount: 5, detailed: 0,
};
const limits = { repositories: [1, 10001], density: [1, 5], complexity: [1, 5], staff: [0, 4000],
  growth: [0, 5], churn: [0, 5], migrate: [1, 36], sequence: [1, 36], shock: [0, 36],
  latency: [0, 52], cadence: [1, 52], versions: [1, 52], canary: [1, 100], detailed: [0, 1],
  retirement: [0, 1], delegation: [0, 1], wage: [0, 10000], runner: [0, 10000], impact: [0, 10000] };
const dependencies = ["action", "runtime", "tool", "api", "model", "prompt", "service"];
const localEvents = ["permissions", "restructure", "configuration", "policy", "integration",
  "instructions", "conventions", "handoff"];
const rate = (n, d) => d ? n / d : -1;
const newTeam = id => ({ id, hours: 0, cost: 0, gross: 0, loss: 0, pending: 0, product: 0, manual: 0,
  queues: [[], [], [], [], [], []], experience: new Map() });

// Round the submitted job once, never a partial charge or a carried balance.
export function serviceQuote(hours, quantum = .25) {
  if (!Number.isFinite(hours) || hours < 0 || quantum !== 0 && quantum !== .25) fail("Invalid service quote");
  return quantum ? Math.ceil(hours / quantum) * quantum : hours;
}

export function boundedService(remaining, capacity, allowance = Infinity) {
  const hours = Math.min(remaining, capacity, allowance);
  if (!Number.isFinite(hours) || hours < 0) fail("Invalid service charge");
  return hours;
}

function validateBoundaries(input) {
  for (const key of boundaries) if (key in input)
    oneOf(input[key], key === "implementation" ? ["local", "copy", "shared"] : ["local", "platform"], key);
}

function options(seed, input) {
  whole(seed, 0, 0xffffffff, "seed");
  fields(input, [...Object.keys(defaults), ...boundaries, "populationSeed", "portfolio", "calendar", "learning", "targeting"], "ownership");
  const p = { ...defaults, populationSeed: seed, portfolio: [], ...input };
  whole(p.populationSeed, 0, 0xffffffff, "populationSeed");
  oneOf(p.strategy, Object.keys(presets), "strategy");
  oneOf(p.from, Object.keys(presets), "previous strategy");
  oneOf(p.estimand, ["equivalent", "native"], "estimand");
  if ("targeting" in input) oneOf(input.targeting, ["platform", "local"], "targeting");
  oneOf(p.start, ["greenfield", "migration"], "starting portfolio");
  oneOf(p.eligibility, ["all", "frequent", "standard", "mixed"], "enrollment");
  for (const [key, value] of Object.entries(defaults)) if (typeof value === "number") {
    const [min, max] = limits[key] ?? [0, 100];
    whole(p[key], min, p.learning && key === "shock" ? 60 : max, key);
  }
  validateBoundaries(input);
  if (!Array.isArray(p.portfolio)) fail("Expected installation rules");
  for (const rule of p.portfolio) {
    fields(rule, ["repository", "workflow", "strategy", ...boundaries], "installation");
    validateBoundaries(rule);
    if (rule.repository != null) whole(rule.repository, 1, 100000, "repository");
    if (rule.workflow != null) whole(rule.workflow, 1, p.density, "workflow");
    oneOf(rule.strategy, Object.keys(presets), "installation strategy");
  }
  return p;
}

function topology(p, repo, workflow) {
  let strategy = p.strategy;
  if (p.eligibility === "frequent" && workflow > 1 || p.eligibility === "standard" && repo.variant) strategy = "Local";
  if (p.eligibility === "mixed" && repo.variant) strategy = "Hybrid";
  const rule = p.portfolio.findLast(r => (!r.repository || r.repository === repo.id) && (!r.workflow || r.workflow === workflow));
  return rule ?? { strategy };
}

// Receipts are streamed for full attribution. Neither the engine nor the
// worker needs to keep a repository x version x week ledger in memory.
export function centralization(seed, input = {}, receipt = undefined, campaignHost = undefined) {
  const p = options(seed, input), platform = newTeam("platform");
  const clock = portfolioCalendars({ startSecond: 0, repositories: [],
    actors: [{ id: platform.id, ...(p.calendar && { workCalendar: p.calendar }) }] });
  const teams = [], repositories = [], definitions = new Map(), due = new Map();
  const outages = new Set(), history = [], timeline = [], costs = {}, causes = {};
  const calendar = (p.learning ? [0, 1, 2, 3, 4] : [0, 1, 2]).flatMap(year => automationCalendar(`${seed}/${year}`,
    { frequency: 0, evolution: 0, churn: p.frequency }));
  let month = 0, week = 0, live = 0, shared = 0, serial = 0, previous = 0, benefit = 0, posting = 0;
  let first = -1, sustained = -1, platformCapacity = 0, gross = 0, product = 0;
  let localHours = 0, maintenance = 0, review = 0, builds = 0, repairs = 0, adopted = 0, retired = 0;
  let credits = 0, runnerHours = 0, demand = 0, attempts = 0, useful = 0, failed = 0, duplicated = 0;
  let incidents = 0, repoHours = 0, loss = 0, peak = 0, recovered = 0, detection = 0, detected = 0, recovery = 0;
  let added = 0, removed = 0, submitted = 0, pending = 0, ageHours = 0, onboarding = 0, installations = 0;
  let deferred = 0, firstInstallations = 0, faultBlast = 0, recoveryPeak = 0, restoredThisWeek = 0;
  let replacement = 0, manualHours = 0, workforce = 0, replaced = 0, modifications = 0;
  let jobFailures = 0, adoptionRequests = 0, manualWait = 0;
  let support = 0, wait = 0, potential = 0, costOfLoss = 0, planned = 0, migrated = 0;
  let repairHours = 0, repairJobs = 0, openIncidents = 0, reviewHours = 0;
  const later = (weeks, fn) => {
    const at = week + weeks;
    if (!due.has(at)) due.set(at, []);
    due.get(at).push(fn);
  };
  const available = a => !a.retired && (a.repo ? a.repo.active : a.consumers.size > 0);
  const teamFor = (a, role) => role === "platform" ? platform : a.repo.team;
  const control = { id: "control", strategy: "platform", workflow: 0, version: 0 };
  const learning = "learning" in p ? automationLearning(seed, p.learning,
    { platform, control, enqueue, later, damage, restore, wage: p.wage }) : undefined;
  const maintain = learning?.solve ?? enqueue;
  function charge(a, team, kind, hours, minutes = 0, aic = 0, version = a.version, allocation = null) {
    learning?.charge(kind, hours);
    const cost = serviceCost({ payroll: hours * p.wage, runnerHours: minutes / 60, credits: aic }, p.runner);
    costs[kind] = (costs[kind] ?? 0) + cost;
    team.cost += cost;
    credits += aic;
    runnerHours += minutes / 60;
    if (kind !== "reserve") {
      team.hours += hours;
      if (team !== platform) localHours += hours;
    }
    if (kind === "review") review += hours;
    if (kind === "replacement") replacement += hours;
    if (["upgrade", "incident", "adoption", "support", "rollback", "repair", "compatibility", "rollout"].includes(kind))
      maintenance += hours;
    if (["installation", "migration", "authorization", "validation"].includes(kind)) onboarding += hours;
    if (receipt) {
      const repository = a.repo?.id ?? (a.implementation === "local" ? a.origin.id : null);
      const implementation = a.definition?.id ?? a.id;
      receipt({ week, repository, team: team.id, campaign: a.workflow,
        implementation, version, strategy: a.strategy, kind, hours, minutes, credits: aic, cost,
        transaction: transaction({ id: transactionId("centralization", ++posting), source: "centralization",
          category: kind, time: week, clock: "week", repository, organization: team.id, automation: implementation,
          version, allocation: allocation?.id, attempt: allocation?.attempt, work: allocation?.work,
          quantities: { [kind === "reserve" ? "capacityHours" : "humanHours"]: hours,
            runnerHours: minutes / 60, ...!allocation && { credits: aic } }, currency: "USD", amounts: { expenditure: cost } }) });
    }
  }
  function enqueue(a, team, kind, hours, done = undefined, version = a.version) {
    const priority = ["incident", "rollback", "knowledge:correction", "knowledge:search"].includes(kind) ? 0 :
      ["review", "authorization", "support", "replacement", "knowledge:consultation"].includes(kind) ? 1 :
      ["upgrade", "repair", "adoption", "exception", "operations", "policy"].includes(kind) ? 2 :
        kind === "specialist" ? 4 : kind === "deploy" ? 5 : 3;
    const work = serviceQuote(hours, kind === "review" ? campaignHost?.reviewQuantum : undefined);
    if (kind === "support") support++;
    const job = { a, kind, work, remaining: work, done, version, since: week };
    team.queues[priority].push(job);
    team.pending += work;
    pending += work;
    submitted += work;
    return job;
  }
  function serve(team, capacity) {
    let remaining = capacity;
    for (const queue of team.queues) {
      let i = 0;
      while (i < queue.length && remaining > 0) {
        const job = queue[i], { a, kind, done, version } = job;
        const persistent = ["retirement", "review", "replacement"].includes(kind);
        if (a !== control && !persistent && !available(a)) {
          team.pending -= job.remaining;
          pending -= job.remaining;
          submitted -= job.remaining;
          i++;
          continue;
        }
        if (week - job.since >= 4 && !job.aged && ["repair", "upgrade", "incident"].includes(kind)) {
          const extra = Math.ceil(job.remaining * Math.min(1, (week - job.since) / 26));
          job.remaining += extra;
          job.work += extra;
          job.aged = true;
          team.pending += extra;
          pending += extra;
          submitted += extra;
        }
        const hours = boundedService(job.remaining, remaining, campaignHost?.available(team, kind));
        if (!hours) break;
        campaignHost?.consume(team, kind, hours);
        charge(a, team, kind, hours, 0, 0, version);
        team.pending -= hours;
        pending -= hours;
        remaining -= hours;
        job.remaining -= hours;
        if (job.remaining) break;
        i++;
        if (["upgrade", "repair", "incident"].includes(kind)) {
          repairHours += job.work;
          repairJobs++;
        }
        if (done) later(1, () => { if (persistent || a === control || available(a)) done(); });
      }
      if (i) queue.splice(0, i);
    }
    return remaining;
  }
  function damage(a, reason) {
    if (a.faults.has(reason)) return false;
    a.faults.set(reason, week);
    if (a.repo.down++ === 0) outages.add(a.repo);
    incidents++;
    openIncidents++;
    return true;
  }
  function restore(a, reason, retiring = false) {
    if (!a.faults.has(reason)) return;
    if (!retiring) {
      recovered++;
      recovery += (week - a.faults.get(reason)) * 168;
    }
    a.faults.delete(reason);
    openIncidents--;
    if (!--a.repo.down) {
      outages.delete(a.repo);
      if (!retiring) restoredThisWeek++;
    }
  }
  function retire(a) {
    if (a.retiring || a.retired) return;
    a.retiring = true;
    enqueue(a, a.repo.team, "retirement", 1, () => {
      if (a.replacement && a.repo.active) migrated++;
      deferred -= a.orphan;
      for (const reason of a.faults.keys()) restore(a, reason, true);
      a.retired = true;
      retired++;
      const d = a.definition;
      d.consumers.delete(a);
      if (a.platform) {
        d.platformConsumers--;
        if (!d.platformConsumers) {
          shared--;
          enqueue(d, platform, "retirement", p.complexity);
        }
      }
      if (!d.consumers.size) definitions.delete(d.id);
    });
  }
  function adopt(a, version, releaseWeek = week) {
    if (!available(a) || a.abandoned || version <= a.version) return;
    const d = a.definition, initial = !a.version;
    if (initial && a.installing) {
      a.installing = Math.max(version, a.installing);
      return;
    }
    const publish = () => {
      if (a.abandoned) return;
      if (initial) version = a.installing;
      if (version <= a.version) return;
      a.version = version;
      a.since = week;
      if (!initial) {
        adopted++;
        if (d.implementation !== "local" && (a.pinned || a.extension)) {
          modifications++;
          adoptionRequests++;
          manualWait += (week - releaseWeek) * 168;
        }
        wait += (week - releaseWeek) * 168;
      }
      for (const cause of a.faults.keys()) if (typeof cause === "number" && cause <= version) restore(a, cause);
      if (initial && a.previous && !a.previous.retired) {
        charge(a, a.repo.team, "duplicate", 0, 60, 10);
        duplicated++;
        retire(a.previous);
      }
    };
    const configTeam = teamFor(a, a.configuration);
    const validate = () => enqueue(a, configTeam, "validation", .5 + a.repo.tests / 2, publish, version);
    if (initial) {
      a.installing = version;
      firstInstallations++;
      enqueue(a, configTeam, a.previous ? "migration" : "installation",
        1 + Number(!!a.previous) + a.repo.conventions + (a.extension ? p.complexity : 0),
        () => enqueue(a, teamFor(a, a.authorization), "authorization",
          .5 + a.repo.regulated + Number(a.authorization === "platform" && a.repo.autonomous), validate, version), version);
    } else if (d.implementation === "local") publish();
    else {
      const manual = d.implementation === "copy" || a.pinned || a.extension;
      const effort = (d.implementation === "copy" ? p.complexity : .5) + a.repo.conventions + a.repo.tests / 2;
      if (manual) enqueue(a, configTeam, "adoption", effort, publish, version);
      else publish();
    }
  }
  function rollout(d, version, bad) {
    const consumers = [...d.consumers].filter(a => available(a) && !a.abandoned);
    if (!consumers.length || version < d.version) return;
    const releaseWeek = week;
    const count = Math.ceil(consumers.length * p.canary / 100);
    const wave = (group, pilot) => {
      for (const a of group) {
        if (!available(a) || a.abandoned || version <= a.version) continue;
        if (bad) {
          if (a.version) damage(a, `bad:${version}`);
          continue;
        }
        const delay = a.pinned || d.implementation === "copy" ? p.latency + a.repo.autonomous : 0;
        if (delay) later(delay, () => adopt(a, version, releaseWeek));
        else adopt(a, version, releaseWeek);
      }
      if (!pilot) return;
      if (bad) {
        const hit = group.filter(a => a.faults.has(`bad:${version}`));
        faultBlast = Math.max(faultBlast, hit.length);
        later(1, () => {
          detection += hit.length * 168;
          detected += hit.length;
          if (available(d)) enqueue(d, d.team, "rollback", 2 + p.complexity, () => {
            for (const a of hit) restore(a, `bad:${version}`);
            enqueue(d, d.team, "repair", 2 * p.complexity, () => rollout(d, version, false), version);
          }, version);
        });
      } else if (count < consumers.length)
        later(1, () => wave(consumers.slice(count), false));
    };
    if (!bad) d.version = version;
    wave(consumers.slice(0, count), true);
  }
  function upgrade(d, cause, outage) {
    if (!d.version) {
      d.notices.push({ cause, outage });
      return;
    }
    const version = ++d.target, team = d.team;
    const affected = [...d.consumers].filter(a => a.version && available(a));
    const delay = outage ? 1 : (p.cadence - week % p.cadence) % p.cadence;
    if (outage) for (const a of affected) damage(a, version);
    const start = () => {
      if (!available(d)) return;
      if (outage) {
        detected += affected.length;
        detection += delay * 168 * affected.length;
      }
      const skill = team.experience.get(cause) ?? 0;
      const context = team === platform ? 0 : d.origin.context;
      const effort = 2 * p.complexity + Math.max(0, 4 - skill - context);
      const release = (regressionTest = false) => {
        repairs++;
        modifications++;
        team.experience.set(cause, (team.experience.get(cause) ?? 0) + 1);
        const risk = d.implementation === "local" ? p.localFailure : p.sharedFailure;
        const bad = draw(100, seed, d.id, version, "regression") < risk;
        if (bad && regressionTest) {
          learning.prevented();
          enqueue(d, team, "repair", 2 * p.complexity, () => rollout(d, version, false), version);
          return;
        }
        rollout(d, version, bad);
      };
      maintain(d, team, outage ? "incident" : "upgrade", effort, regressionTest => {
        if (d.implementation === "local") return release(regressionTest);
        const variants = new Set([...d.consumers].map(a => a.extension ? "" : a.repo.variant));
        enqueue(d, team, "compatibility", variants.size + Math.log2(1 + d.consumers.size),
          () => enqueue(d, team, "rollout", 1 + (100 - p.canary) / 100, () => release(regressionTest), version), version);
      }, version, cause);
    };
    if (delay) later(delay, start);
    else start();
  }
  function install(repo, workflow, rule, existing = false, previous = undefined) {
    const { strategy } = rule;
    const roles = Object.fromEntries(boundaries.map((k, i) =>
      [k, existing ? presets[strategy][i] : rule[k] ?? p[k] ?? presets[strategy][i]]));
    const { implementation, owner } = roles;
    const local = owner === "local" ? `${repo.name}/${strategy}` : `${repo.name}/${strategy}/${owner}`;
    const id = `${implementation === "local" ? local : `platform/${implementation}/${owner}`}:${workflow}`;
    let d = definitions.get(id);
    const a = { repo, workflow, strategy, ...roles, previous, replacement: null, version: existing ? 1 : 0, since: week,
      platform: Object.values(roles).includes("platform"), extension: strategy === "Hybrid" && !!repo.variant,
      faults: new Map(), retired: false, retiring: false,
      pinned: implementation === "copy" || implementation === "shared" && repo.pin < p.pins,
      abandoned: false, requests: 0, drift: 0, last: week, orphan: 0, effort: 0, definition: null };
    if (!d) {
      d = { id, workflow, strategy, ...roles, platformConsumers: 0,
        team: owner === "platform" ? platform : repo.team, consumers: new Set(), variants: new Set(),
        dependencies, origin: repo, notices: [], version: a.version, target: 1 };
      definitions.set(id, d);
      if (!existing) {
        builds++;
        enqueue(d, d.team, "implementation", 4 + 6 * p.complexity, () =>
          enqueue(d, d.team, "testing", p.complexity, () => {
            rollout(d, 1, false);
            for (const { cause, outage } of d.notices) upgrade(d, cause, outage);
            d.notices.length = 0;
          }, 1), 1);
      }
    }
    a.definition = d;
    d.consumers.add(a);
    if (a.platform) {
      if (!d.platformConsumers) shared++;
      d.platformConsumers++;
    }
    repo.assets.push(a);
    installations++;
    if (existing) return a;
    if (a.platform) enqueue(a, platform, "inventory", .25);
    if (d.implementation !== "local" && repo.variant) {
      const effort = a.extension ? p.complexity : p.complexity * (1 + repo.tests + repo.regulated);
      if (a.extension ? effort > p.customization : d.team === platform && repo.support >= p.exceptions) {
        // An unfunded variant cannot pass enrollment or displace its predecessor.
        a.abandoned = true;
        a.orphan = effort;
        deferred += effort;
        return a;
      }
      if (!a.extension && !d.variants.has(repo.variant)) {
        d.variants.add(repo.variant);
        enqueue(d, d.team, "exception", effort);
      }
    }
    if (d.version) adopt(a, d.version);
    return a;
  }
  function add(existing) {
    const id = ++serial, i = Math.floor((id - 1) / 5);
    const team = teams[i] ??= newTeam(`team-${i + 1}`);
    const ticket = key => draw(100, p.populationSeed, id, key);
    const differs = key => Number(ticket(key) < p.heterogeneity / 2);
    const stack = differs("stack") ? ["go", "java", "rust"][ticket("language") % 3] : "js";
    const repo = { id, name: `enterprise/r${id}`, team, active: true, assets: [], down: 0,
      stack, maturity: 1 - differs("maturity"), conventions: differs("conventions"),
      regulated: differs("regulated"), autonomous: differs("autonomy"), tests: differs("tests"),
      criticality: 1 + 2 * differs("critical"), context: Math.floor(p.expertise / 25) + differs("expert"),
      pin: ticket("pin"), variant: "", support: ticket("support") };
    if (stack !== "js" || repo.conventions || repo.regulated || repo.tests)
      repo.variant = `${stack}-${repo.conventions}${repo.regulated}${repo.tests}`;
    repositories.push(repo);
    live++;
    for (let i = 0; i < (campaignHost?.workflows.length ?? p.density); i++) {
      const workflow = campaignHost ? campaignHost.workflows[i] : i + 1;
      if (campaignHost && !campaignHost.enrolled(repo, workflow)) continue;
      const rule = topology(p, repo, workflow);
      if (!existing) install(repo, workflow, rule);
      else {
        const previous = install(repo, workflow, { strategy: p.from }, true);
        if (rule.strategy !== p.from || boundaries.some(k => (rule[k] ?? p[k] ?? previous[k]) !== previous[k])) {
          planned++;
          const start = p.migrate + ticket(`wave:${workflow}`) % p.sequence;
          previous.replacement = { start, rule };
        }
      }
    }
  }
  for (let i = 0; i < p.repositories; i++) add(p.start === "migration");

  function change(a, cause, outage) {
    if (a.abandoned) return;
    const { repo } = a;
    if (cause === "handoff") {
      repo.context = 0;
      if (draw(100, seed, week, repo.id, "vacancy") < p.abandon) a.abandoned = true;
    }
    if (outage && !damage(a, cause)) return;
    a.drift++;
    const action = maintainerAutomation({ backlog: [{ security: cause === "permissions" }], disabled: false },
      { adaptive: false, delegate: p.delegation, consolidate: false, retire: false });
    const delegated = action === "delegate";
    const owner = cause === "permissions" ? a.authorization : a.configuration;
    const team = delegated ? platform : teamFor(a, owner);
    const exception = team === platform && repo.variant;
    const effort = 1 + p.complexity + repo.tests + repo.regulated + (team === platform ?
      Number(!!exception) * (2 + repo.conventions) : Math.max(0, 3 - repo.context));
    a.effort += effort;
    if (a.abandoned || exception && repo.support >= p.exceptions || a.extension && effort > p.customization) {
      a.abandoned = true;
      deferred += effort;
      a.orphan += effort;
      return;
    }
    const delay = outage ? 1 + (1 - repo.maturity) : draw(100, seed, week, repo.id, cause) < p.defer ? 4 : 0;
    const request = () => {
      if (delay) deferred -= effort;
      if (!available(a)) return;
      if (outage) {
        detection += delay * 168;
        detected++;
      }
      maintain(a, team, outage ? "incident" : exception || delegated ? "support" : "repair", effort, () => {
        a.drift--;
        modifications++;
        if (outage) restore(a, cause);
        if (team === repo.team) repo.context = Math.min(4, repo.context + 1);
      }, a.version, cause);
    };
    if (delay) {
      deferred += effort;
      later(delay, request);
    }
    else request();
  }

  function intake() {
    const ready = a => operational(a) && !a.faults.size && !a.abandoned && a.definition.version - a.version < p.versions;
    const groups = new Map();
    for (const repo of repositories) if (repo.active) {
      for (let workflow = 1; workflow <= p.density; workflow++) {
        if (draw(100, seed, month, repo.id, workflow, "use") >= p.utilization / workflow) continue;
        demand++;
        const assets = repo.assets.filter(a => a.workflow === workflow && !a.retired);
        const a = assets.findLast(x => x.version) ?? assets[0];
        const manual = 3 + repo.criticality + repo.tests + workflow;
        const row = { id: repo.id, name: repo.name, target: `${month}/${workflow}`, repo, a, manual,
          score: manual, specificity: 70 + 10 * repo.maturity, pressure: 0, recent: 0, competing: 0, trust: .6,
          surface: { maturity: repo.maturity, complexity: p.complexity / 5, coverage: 1 - repo.tests * .5, debt: 0 } };
        if (a) {
          a.last = week;
          a.requests++;
        }
        const native = p.estimand === "native";
        const central = native && a?.execution === "platform";
        const ranked = native && (p.targeting ?? a?.execution) === "platform";
        const key = `${workflow}/${central}/${ranked}`;
        if (!groups.has(key)) groups.set(key, { central, ranked, workflow, rows: [] });
        groups.get(key).rows.push(row);
      }
    }
    const intakeByWorkflow = new Map();
    for (const { central, ranked, workflow, rows } of groups.values()) {
      const eligible = rows.filter(({ a }) => p.estimand === "equivalent" || ready(a));
      const prior = intakeByWorkflow.get(workflow) ?? 0;
      intakeByWorkflow.set(workflow, prior + rows.length);
      const slots = Math.ceil((prior + rows.length) * .7) - Math.ceil(prior * .7);
      campaignWave(seed, week * 168, eligible, central, slots, p, (row, job, outcome) => {
        if (!row) return charge({ ...control, workflow }, platform, "orchestration", 0, job.minutes, job.credits);
        const { repo, a, manual } = row;
        const asset = a ?? { ...control, repo, workflow, strategy: "manual" };
        attempts++;
        if (outcome === "failure") jobFailures++;
        if (outcome === "success") potential++;
        const available = ready(a);
        const stale = available && draw(100, seed, month, repo.id, workflow, "drift") <
          10 * (a.drift + a.definition.version - a.version);
        const ok = outcome === "success" && available && !stale;
        charge(asset, repo.team, ok ? "execution" : "failed", 0, job.minutes, job.credits);
        if (!ok) failed++;
        if ((available || p.estimand === "equivalent") && ["success", "partial"].includes(outcome)) {
          row.review = true;
          const accept = () => {
            gross += manual;
            repo.team.gross += manual;
            if (ok) useful++;
            else replaced++;
          };
          // Hold service demand fixed. Reproducing an unavailable success
          // consumes its full manual hours and earns no automation credit.
          if (!ok && outcome === "success" && p.estimand === "equivalent") {
            enqueue(asset, repo.team, "review", 1 + repo.regulated);
            enqueue(asset, repo.team, "replacement", manual, accept);
          } else enqueue(asset, repo.team, "review", 1 + repo.regulated, () => {
            if (ok) accept();
            else repo.team.manual += manual;
          });
        }
      }, ranked);
      for (const row of rows) if (!row.review) row.repo.team.manual += row.manual;
    }
  }

  function openMonth() {
    if (month > 1) {
      for (const repo of repositories) if (repo.active && draw(100, seed, month, repo.id, "churn") < p.churn) {
        live--;
        removed++;
        for (const a of repo.assets) {
          if (a.replacement && !a.retired) planned--;
          retire(a);
        }
        repo.active = false;
        outages.delete(repo);
      }
      const count = Math.floor(month * p.growth * p.repositories / 100) - Math.floor((month - 1) * p.growth * p.repositories / 100);
      for (let i = 0; i < count; i++) add(false);
      added += count;
    }
    for (const repo of repositories) if (repo.active) for (const a of repo.assets) {
      if (a.retired) continue;
      if (a.replacement?.start === month) install(repo, a.workflow, a.replacement.rule, false, a);
      if (!a.version || a.retiring) continue;
      if (p.retirement && !a.replacement && maintainerAutomation({ age: week - a.since, recent: week - a.last < 12,
        backlog: [], hours: 5, requests: a.requests, confidence: 1, maintenanceHours: a.effort, debt: 60 * a.drift },
      { adaptive: false, retire: true, delegate: false, consolidate: false }) === "retire") retire(a);
      if (draw(100, seed, month, repo.id, a.workflow, "independent") < p.independentFailure)
        change(a, `failure:${month}`, true);
    }
    if (shared) {
      enqueue(control, platform, "operations", 6 + Math.log2(1 + live) + p.staff * (p.staff - 1) / 4);
      enqueue(control, platform, "evidence", 2 + live * (campaignHost?.workflows.length ?? p.density) / 400);
      enqueue(control, platform, "policy", 2 + shared / 2);
      if (month % 3 === 0) enqueue(control, platform, "optimization", 4 * p.complexity);
    }
  }
  function step() {
    const horizon = learning ? 60 : 36;
    if (month >= horizon) fail(`Ownership horizon exceeds ${horizon} months`);
    month++;
    let monthPeak = 0, downHours = 0;
    const before = { recovered, adopted, repairs, platform: platform.hours, capacity: platformCapacity };
    const weeks = month % 3 ? 4 : 5;
    for (let w = 0; w < weeks; w++, week++) {
      restoredThisWeek = 0;
      campaignHost?.start(week);
      learning?.start(week);
      for (const fn of due.get(week) ?? []) fn();
      due.delete(week);
      recoveryPeak = Math.max(recoveryPeak, restoredThisWeek);
      if (!w) openMonth();
      const forced = learning?.shock() || !w && p.shock === month;
      const events = calendar[week].events.filter(e => e.version);
      if (forced) events.push({ name: "runtime", deprecation: true, version: "shock", security: false });
      for (const event of events) {
        causes[event.name] = (causes[event.name] ?? 0) + 1;
        for (const d of definitions.values()) if (d.dependencies.includes(event.name)) upgrade(d, event.name, event.deprecation);
      }
      for (const repo of repositories) if (repo.active && p.divergence &&
          draw(100, seed, week, repo.id, "local") < p.divergence) {
        const cause = localEvents[draw(localEvents.length, seed, week, repo.id, "cause")];
        causes[cause] = (causes[cause] ?? 0) + 1;
        for (const a of repo.assets) if (a.version && !a.retired)
          change(a, cause, cause === "permissions" || cause === "integration");
      }
      if (campaignHost) campaignHost.intake({ week, month, repositories, platform, control, enqueue, maintain, charge, later });
      else if (!w) intake();
      const hours = calendar => (availableSeconds((week + 1) * WEEK, calendar) - availableSeconds(week * WEEK, calendar)) / HOUR;
      const staff = shared || platform.pending || p.delegation || learning?.reserve() ? Math.min(teams.length * 2, p.staff) : 0;
      const availableHours = hours(undefined);
      const capacity = staff * Math.min(availableHours, hours(clock.calendars.get("platform")));
      workforce += availableHours * teams.length * 2;
      platformCapacity += capacity;
      const idle = serve(platform, capacity);
      if (idle) charge(control, platform, "reserve", idle);
      for (const [i, team] of teams.entries()) {
        const share = Math.floor(capacity / teams.length);
        const extra = Math.min(1, Math.max(0, capacity - share * teams.length - (i + week) % teams.length));
        const free = availableHours * 2 - share - extra;
        const left = serve(team, free);
        const manual = Math.min(left, team.manual);
        team.manual -= manual;
        manualHours += manual;
        const spare = left - manual;
        // Product development includes independent review: seven hours to
        // implement and one to review each eight-hour change.
        reviewHours += Math.floor((team.product + spare) / 8) - Math.floor(team.product / 8);
        team.product += spare;
        product += spare;
      }
      monthPeak = Math.max(monthPeak, outages.size);
      learning?.tick();
      repoHours += outages.size * 168;
      downHours += outages.size * 168;
      for (const repo of outages) {
        const penalty = repo.criticality * p.impact * 168;
        if (receipt) receipt({ week, repository: repo.id, team: repo.team.id, kind: "exposure",
          repoHours: 168, loss: penalty, cost: 0, hours: 0, minutes: 0, credits: 0 });
        repo.team.loss += penalty;
        loss += penalty;
      }
      ageHours += pending * 168;
    }
    peak = Math.max(peak, monthPeak);
    const cost = Object.values(costs).reduce((sum, v) => sum + v, 0);
    const net = investmentReturn(gross, localHours + platformCapacity, p.wage, cost).netValue - loss;
    const factor = (1 + p.discount / 100) ** (month / 12);
    benefit += (net - previous) / factor;
    costOfLoss += (loss - (timeline.at(-1)?.loss ?? 0)) / factor;
    previous = net;
    if (benefit >= 0 && useful) {
      if (first < 0) first = month;
      if (sustained < 0) sustained = month;
    } else sustained = -1;
    let skew = 0, unsupported = 0, abandoned = 0, active = 0, uninstalled = 0;
    const versions = {};
    for (const repo of repositories) if (repo.active) for (const a of repo.assets) if (!a.retired) {
      if (a.abandoned) abandoned++;
      if (!a.version) { uninstalled++; continue; }
      active++;
      versions[a.version] = (versions[a.version] ?? 0) + 1;
      const lag = a.definition.version - a.version;
      if (lag > 0) skew++;
      if (lag >= p.versions || a.abandoned) unsupported++;
    }
    const saturation = rate(platform.hours - before.platform, platformCapacity - before.capacity);
    const manual = teams.reduce((n, t) => n + t.manual, 0);
    history.push({ month, week, cost, benefit, backlog: pending, skew, unsupported, saturation,
      adopted: adopted - before.adopted, repairs: repairs - before.repairs, downHours, blast: monthPeak, restored: recovered - before.recovered,
      platform: platform.hours, local: localHours, versions });
    timeline.push({ month, repositories: live, added, removed, installations, active, uninstalled,
      builds, repairs, adopted, retired, abandoned, unsupported, demand, attempts, useful, failed, duplicated,
      credits, runnerHours, localHours, platformHours: platform.hours, platformCapacity, maintenance, review,
      product, manual, cost, loss, benefit, backlog: pending, platformBacklog: platform.pending, skew, incidents,
      blast: peak, repoHours, detection: rate(detection, detected), recovery: rate(recovery, recovered),
      costPerRepo: rate(cost, live), perOutcome: rate(cost, useful), perInstall: rate(maintenance, installations),
      onboarding: rate(onboarding, firstInstallations), saturation: rate(platform.hours, platformCapacity),
      capacityRecovered: gross - localHours - platformCapacity, displaced: localHours + platformCapacity,
      clean: reviewHours - incidents,
      liability: (pending + deferred) * p.wage, first, sustained, ageHours, potential, faultBlast,
      recoveryPeak, support, modifications, adoptionHours: rate(wait, adopted),
      repairEffort: rate(repairHours, repairJobs), discountedLoss: costOfLoss, planned, migrated, openIncidents,
      productReview: reviewHours, replacement, replaced, workforce, manualHours, deferred, gross,
      jobFailures, upgradeLatency: rate(manualWait, adoptionRequests), ...learning?.read(platformCapacity) });
    if (Math.abs(submitted - localHours - platform.hours - pending) > 1e-5) fail("Unbalanced engineering service");
    if (Math.abs(workforce - platformCapacity - localHours - manualHours - product) > 1e-5)
      fail("Unbalanced workforce");
    return timeline.at(-1);
  }
  function inspect(includeGraph = true) {
    const graph = [];
    if (includeGraph) for (const repo of repositories) for (const a of repo.assets) if (!a.retired && repo.active) {
      const d = a.definition;
      graph.push({ repository: repo.name, team: repo.team.id, workflow: a.workflow, strategy: a.strategy,
        lifecycle: automationAsset({ id: d.id, repo: repo.name, owner: d.team.id, kind: a.strategy,
          version: a.version, dependencies: d.dependencies, backlog: [...a.faults.keys()], disabled: a.abandoned }),
        definition: d.id, implementation: a.implementation, owner: d.team.id, configuration: a.configuration, execution: a.execution,
        authorization: a.authorization, dependencies: d.dependencies, version: a.version, latest: d.version,
        consumers: d.consumers.size, pinned: a.pinned, down: !!a.faults.size, abandoned: a.abandoned });
    }
    return { graph, history, costs, causes, ...(learning && { knowledge: learning.inspect() }),
      teams: teams.map(t => ({ id: t.id, hours: t.hours, product: t.product,
        net: investmentReturn(t.gross, t.hours, p.wage, t.cost).netValue - t.loss - platform.cost / teams.length })) };
  }
  return { step, inspect, read: () => timeline.at(-1), history, ...(learning && { intervene: learning.intervene }) };
}
