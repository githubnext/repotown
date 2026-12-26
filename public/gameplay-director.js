import { fields, freeze, whole } from "./engine/modules/playbooks/manifest.js";
import { domainOf, regionsOf } from "./engine/modules/playbooks/settings.js";
import { random } from "./engine/modules/util.js";
import { challenges } from "./difficulty.js";
import { shadowAdvice } from "./organization.js";

const clamp = n => Math.max(0, Math.min(1, n));
const stalled = q => "stalled" in q ? q.stalled : q.stalledDays;
const preferences = { relaxed: 0.15, balanced: 0.4, challenging: 0.65, expert: 0.9 };
const weights = { alignment: 3, learning: 2, readiness: 2, preference: 2, novelty: 2, pacing: 3, impact: 3, recovery: 1 };
const pressureWeights = { backlog: .36, reviews: .18, infrastructure: .2, scarcity: .1, debt: .08, unavailable: .08 };
const defaults = { low: 0.32, high: 0.55, peak: 0.72, dwell: 1, recoveryDays: 2, cooldown: 2,
  rate: 0.12, budget: 4, paced: true, linear: false, weights, pressureWeights };

export function directorConfig(options = {}) {
  fields(options, Object.keys(defaults), "director");
  const config = { ...defaults, ...options };
  fields(config.weights, Object.keys(weights), "weights");
  config.weights = { ...weights, ...config.weights };
  fields(config.pressureWeights, Object.keys(pressureWeights), "pressureWeights");
  config.pressureWeights = { ...pressureWeights, ...config.pressureWeights };
  if (!Object.values(config.pressureWeights).every(n => Number.isFinite(n) && n >= 0 && n <= 1) ||
      !Object.values(config.pressureWeights).some(Boolean)) throw new Error("Invalid pressure weights");
  for (const key of ["dwell", "recoveryDays", "cooldown", "budget"]) whole(config[key], 1, 30, key);
  if (![config.low, config.high, config.peak, config.rate].every(n => Number.isFinite(n) && n === clamp(n)) ||
      !(config.low < config.high && config.high < config.peak && config.rate > 0) ||
      ![config.linear, config.paced].every(x => typeof x === "boolean") ||
      !Object.values(config.weights).every(n => Number.isFinite(n) && n >= 0 && n <= 100) ||
      !Object.values(config.weights).some(Boolean)) throw new Error("Invalid pacing thresholds, rate or weights");
  return freeze(config);
}

export function preference(name, custom = 0, focus = "") {
  if (name !== "custom" && !Object.hasOwn(preferences, name) ||
      focus && !challenges.some(c => c.skill === focus)) throw new Error("Unknown preference or skill");
  return { name, focus, target: name === "custom" ? whole(custom, 0, 100, "target") / 100 : preferences[name] };
}

// Project public observations only. Never pass the world, the workload tape or a persistent profile to a policy.
export function observeDirector(world, org, estimates) {
  const skills = Object.fromEntries(Object.entries(estimates).map(([id, skill]) => {
    const dims = Object.entries(skill.dimensions).filter(([key, d]) =>
      !["transfer", "recovery"].includes(key) && d.observations).map(([, d]) => d);
    const sum = key => dims.reduce((n, d) => n + d[key], 0);
    const independent = sum("independentSuccesses"), assisted = sum("assistedSuccesses");
    const strength = Math.max(0, ...dims.filter(d => d.independentSuccesses).map(d => d.estimate * d.confidence));
    return [id, { independent, assisted, strength, confidence: Math.max(0, ...dims.map(d => d.confidence)) }];
  }));
  const roster = world.playbooks.roster(), board = world.playbooks.snapshot();
  const available = board && (!board.onDuty || board.meeting) ? 0 : roster.filter(id => !world.playbooks.currentWork(id)).length;
  const { completed, qualified, delegated, automated, arrived, obligations, roles, bottleneck, bottlenecks,
    wallet, spent, operationsPerCompletion, remaining, runFailures, failures, recovered } = org;
  const { budget } = world.economy();
  const { suggestion } = shadowAdvice(org, estimates);
  const maintenance = world.model.entities.find(e => e.kind === "pull" && e.state === "merged" && e.debtMetrics?.principal > 0);
  return { skills, completed, qualified, delegated, automated, arrived, obligations, roles, bottleneck, bottlenecks,
    wallet, spent, budget, operationsPerCompletion, remaining, runFailures, failures, recovered, suggestion, open: org.open,
    maintenance: maintenance ? { domain: domainOf(maintenance), regions: regionsOf(world.game.seed, maintenance, world.model.name) } : null,
    roster: roster.length, available, debt: world.model.debt?.principal ?? 0,
    capabilities: Object.keys(world.game.features).filter(k => world.game.features[k]) };
}

export function estimate(input, coefficients = pressureWeights) {
  const { skills, roles, bottlenecks: q, roster, available, qualified, arrived, wallet, budget } = input;
  const signals = {
    backlog: clamp(input.obligations / 8), reviews: clamp(q.reviews / Math.max(2, roster)),
    infrastructure: clamp((q.runners + q.red) / 3), scarcity: budget ? clamp(1 - wallet / budget) : 1,
    debt: clamp(input.debt / 180), unavailable: 1 - available / Math.max(1, roster),
  };
  const pressure = clamp(Object.entries(signals).reduce((sum, [key, value]) => sum + coefficients[key] * value, 0));
  const evidence = Object.values(skills);
  const competence = clamp(evidence.reduce((n, s) => n + s.strength, 0) / 2);
  const services = Object.values(roles).filter(r => r.independent >= 2).length;
  const capacity = clamp((available / Math.max(1, roster) + qualified / Math.max(1, arrived) + services / 4) / 3);
  const recovery = Math.max(pressure, stalled(q) || q.red >= 2 ? 1 : 0, input.lastOutcome === "missed" ? 0.6 : 0);
  const readiness = clamp((0.55 * competence + 0.45 * capacity) * (1 - pressure));
  return { signals, pressure, competence, capacity, recovery, readiness };
}

export function initialPace() {
  return { phase: "discovery", since: 1, target: 0.1 };
}

function advancePace(input, estimates, config) {
  const { day, pace, preference } = input;
  const { pressure, readiness, recovery } = estimates;
  let { phase, since, target } = pace;
  const age = day - since;
  if (!config.paced) phase = "construction";
  else if (age >= config.dwell) {
    if (phase === "recovery") {
      if (age >= config.recoveryDays && recovery <= config.low) phase = "reflection";
    } else if (phase === "peak" || recovery >= config.high && (pressure < config.peak || phase === "reflection")) {
      phase = "recovery";
    } else if (pressure >= config.peak) phase = "peak";
    else if (phase === "discovery") phase = "preparation";
    else if (phase === "preparation") phase = "construction";
    else if (phase === "construction") phase = pressure > config.low ? "increasing pressure" : "reflection";
    else if (phase === "increasing pressure") phase = "recovery";
    else if (phase === "reflection") phase = readiness >= config.low ? "expansion" : "preparation";
    else if (phase === "expansion") phase = "construction";
  }
  if (phase !== pace.phase) since = day;
  const goal = config.linear ? day / input.horizon : 0.6 * readiness + 0.4 * preference.target;
  const desired = config.paced && ["peak", "recovery"].includes(phase) ? 0 : goal;
  target += Math.max(-config.rate, Math.min(config.rate, desired - target));
  return { phase, since, target: clamp(target) };
}

function nextResponsibility(input) {
  const { label, review, test, reply } = input.roles;
  if (test.independent && input.bottlenecks.runners) return "ci";
  if (label.independent && !review.independent) return "review";
  if (input.automated >= 2) return "autonomous";
  if (input.qualified && (label.independent || reply.independent)) return "governance";
  if (review.independent && !test.independent) return "ci";
  if (review.manual >= 2) return "review";
  if (label.manual >= 2) return "automation";
  if (input.completed >= 2) return "influx";
  return input.completed ? "review" : "maintainer";
}

export function unsafe(input, c, config, estimates = estimate(input, config.pressureWeights)) {
  const { roles, bottlenecks, wallet, roster, obligations } = input;
  const v = c.vector;
  if (c.requires.some(k => !input.capabilities.includes(k))) return "Missing capability";
  if (roster <= v.scale) return `Needs ${1 + v.scale} residents`;
  if (Object.entries(c.after).some(([key, n]) => input[key] < n)) return `Needs ${Object.entries(c.after).map(([k,n]) => `${n} ${k}`).join(", ")}`;
  if (v.debt && (!input.maintenance || input.debt < v.debt * 2)) return "No matching debt exposure";
  if (v.automation === 3 && ![roles.label, roles.reply, roles.review, roles.test].every(r => r.installed))
    return "Needs review, tests and both intake outputs";
  if (wallet < 5 * v.scarcity) return "Protect credit reserve";
  if (v.concurrency && input.open + c.workload > roster + v.concurrency) return "Clear parallel work first";
  if (stalled(bottlenecks) || bottlenecks.red >= 2 ||
      obligations + c.workload * (input.replyRequired || c.reply ? 3 : 2) > 10 ||
      estimates.pressure >= config.high) return "Recover existing work first";
  return null;
}

/** Pure, single-step replay boundary. A replacement scorer sees only eligible candidates.
 * @param {(terms: Record<string, number>, coefficients: typeof weights, candidate: typeof challenges[number], observation: object) => number} [score]
 */
export function decide(input, config = directorConfig(), catalog = challenges, score = weightedScore) {
  const { day, seed, history, contracts, preference, mode } = input;
  const estimates = estimate(input, config.pressureWeights);
  const pace = input.retry ? input.pace : advancePace(input, estimates, config);
  const stream = JSON.stringify(["gameplay-director", 1, seed, day, history.length]);
  const rng = random(stream);
  const quiet = ["peak", "recovery", "reflection", "discovery"].includes(pace.phase);
  const last = contracts.at(-1);
  const focus = nextResponsibility(input);
  const previous = catalog.find(c => c.id === last?.id);
  const candidates = catalog.map((c, index) => {
    const prior = history.filter(row => row.id === c.id);
    const rejection = unsafe(input, c, config, estimates) ||
      (quiet && "Quiet phase") || (input.postponed && "Postponed") || (last?.status === "active" && "Finish the current contract") ||
      (contracts.length >= config.budget && "Intervention budget spent") ||
      (last && day - last.day < config.cooldown && "Intervention cooldown") ||
      (day + 2 > input.horizon && "Too near cutoff") ||
      (prior.length && day - prior.at(-1).day < c.cooldown && "Recently offered") ||
      (!config.linear && c.load > pace.target + 0.23 && "Above current challenge band");
    const identity = { id: c.id, version: c.version };
    if (rejection) return { ...identity, rejection };
    const s = input.skills[c.skill];
    const legacy = !("stalled" in input.bottlenecks);
    const skill = legacy ? s.strength : clamp(s.strength + (1 - s.confidence) * c.mastery);
    const readiness = legacy ? estimates.capacity :
      clamp((0.55 * skill + 0.45 * estimates.capacity) * (1 - estimates.pressure));
    const terms = {
      alignment: 1 - Math.abs(c.mastery - skill),
      learning: (1 - s.confidence) * (s.assisted > s.independent ? 1 : 0.8),
      readiness: clamp(1 - Math.abs(c.load - readiness) -
        (c.vector.coordination + c.vector.concurrency) * estimates.signals.unavailable / 6),
      preference: preference.focus ? Number(preference.focus === c.skill) : 1 - Math.abs(preference.target - c.load),
      novelty: 1 / (1 + prior.length * (1 + c.vector.novelty)),
      pacing: 1 - Math.abs(c.load - pace.target),
      impact: c.id === focus ? 1 : previous?.next.includes(c.id) ? 0.6 : 0,
      recovery: clamp((c.days - c.workload) / 4 - c.vector.reliability * estimates.signals.infrastructure / 3 -
        c.vector.diagnosis * estimates.signals.backlog / 6),
    };
    const value = config.linear ? catalog.length - index : score(terms, config.weights, c, input);
    if (!Number.isFinite(value)) throw new Error("Invalid director score");
    return { ...identity, terms, score: value, tie: rng(), rejection: null };
  });
  const ranked = candidates.filter(c => !c.rejection).sort((a,b) => b.score - a.score || b.tie - a.tie);
  const selected = ranked[0]?.id ?? null;
  for (const row of ranked.slice(1)) row.rejection = "Lower rank";
  const terms = ranked[0]?.terms;
  return structuredClone({ version: 1, tick: input.tick, stream, input, config, pace, candidates, selected, focus,
    estimates: { ...estimates, suitability: terms?.alignment ?? null, learning: terms?.learning ?? null, novelty: terms?.novelty ?? null },
    outcome: selected ? mode === "adaptive" ? "offered" : mode : "hold" });
}

function weightedScore(terms, weights) {
  return Object.entries(terms).reduce((total, [key, value]) => total + weights[key] * value, 0);
}
