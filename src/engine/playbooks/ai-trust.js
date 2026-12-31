import { clamp, fail, oneOf } from "../util.js";
import { ENGINES, MAX_PEOPLE } from "../catalog.js";
import { DOMAINS, draw, fields, whole } from "./manifest.js";

export const REVIEW_EFFORT = Object.freeze({
  default: "verification", choices: Object.freeze(["verification", "baseline", "legacy", "fixed", "matched", "risk-based"]),
});
export const VERIFICATION_MINUTES = Object.freeze({ default: 60, minimum: 1, maximum: 1440 });

// Scenario priors, not personality diagnoses or estimates from survey marginals.
const presets = {
  enthusiastic: [.8, .25, .8, .25, .9],
  cautious: [.5, .55, .45, .7, .6],
  skeptical: [.35, .8, .3, .8, .3],
  professional: [.7, .65, .5, .95, .5],
  resistant: [.15, .85, .1, .3, .1],
  inexperienced: [.9, .1, .95, .05, .8],
};
const traits = ["initialTrust", "initialDistrust", "autonomy", "verification", "experimentation"];
const profileKeys = [...traits, "successSensitivity", "failureSensitivity", "social", "usefulness", "familiarityAI"];
const rates = { alphaSuccess: .24, alphaFailure: .45, betaFailure: .5, betaRecovery: .09 };
const weights = {
  productivity: 10, trust: 8, control: 4, risk: 5, distrust: 9, reviewCost: 4, supervision: 2,
  independentConfidence: 4,
};
const unit = x => clamp(x, 0, 1);
const bounded = (v, at, min = 0, max = 1) => {
  if (!Number.isFinite(v) || v < min || v > max) fail(`${at} must be from ${min} to ${max}`);
};

export function validateDisposition(input, at) {
  fields(input, ["preset", ...profileKeys, "experience"], at);
  if ("preset" in input) oneOf(input.preset, Object.keys(presets), at);
  for (const key of profileKeys) if (key in input) bounded(input[key], `${at}.${key}`);
  if ("experience" in input) {
    fields(input.experience, ENGINES, `${at}.experience`);
    for (const agent of Object.values(input.experience)) {
      fields(agent, ["general", ...DOMAINS], at);
      for (const prior of Object.values(agent)) {
        fields(prior, ["trust", "distrust", "usefulness"], at);
        for (const v of Object.values(prior)) bounded(v, at);
      }
    }
  }
}

export function trustSettings(input) {
  const at = "game.simulation.aiTrust";
  const defaults = { model: "M3", disposition: {}, spread: .1, correlation: 0, transfer: 0, halfLifeDays: 0,
    control: .5, visibility: 1, sharing: .5, verificationMinutes: VERIFICATION_MINUTES.default, draftOnly: false, domains: DOMAINS,
    mandatoryDays: 0, additionalReview: true, observations: [], rates, weights };
  fields(input, [...Object.keys(defaults), "reviewEffort"], at);
  const config = { ...defaults, ...input };
  if ("reviewEffort" in config) oneOf(config.reviewEffort, REVIEW_EFFORT.choices, `${at}.reviewEffort`);
  validateDisposition(config.disposition, `${at}.disposition`);
  oneOf(config.model, ["M0", "M1", "M2", "M3", "M4"], `${at}.model`);
  for (const key of ["spread", "transfer", "control", "visibility", "sharing"]) bounded(config[key], `${at}.${key}`);
  bounded(config.correlation, "correlation", -1);
  for (const k of ["halfLifeDays", "mandatoryDays"]) whole(config[k], 0, 3650, k);
  whole(config.verificationMinutes, VERIFICATION_MINUTES.minimum, VERIFICATION_MINUTES.maximum, "verificationMinutes");
  for (const k of ["draftOnly", "additionalReview"]) if (typeof config[k] !== "boolean") fail(`${k} must be boolean`);
  if (!Array.isArray(config.domains) || config.domains.length > DOMAINS.length) fail("Invalid agent permissions");
  for (const task of config.domains) oneOf(task, DOMAINS, at);
  for (const [key, base] of Object.entries({ rates, weights })) {
    fields(config[key], Object.keys(base), `${at}.${key}`);
    for (const v of Object.values(config[key])) bounded(v, key, 0, key === "rates" ? 1 : 100);
    config[key] = { ...base, ...config[key] };
  }
  if (!Array.isArray(config.observations) || config.observations.length > 128) fail("Invalid AI observations");
  let last = 0;
  for (const e of config.observations) {
    fields(e, ["hour", "observers", "agent", "task", "work", "revision", "outcome", "severity", "attribution", "credibility"], at);
    last = whole(e.hour, last, 87600, "observation hour");
    if (!Array.isArray(e.observers) || !e.observers.length || e.observers.length > MAX_PEOPLE ||
      [...e.observers, e.work].some(id => typeof id !== "string" || !id || id.length > 120)) fail("Invalid AI evidence identity");
    oneOf(e.agent, ENGINES, at);
    oneOf(e.task, DOMAINS, at);
    oneOf(e.outcome, ["benchmarkPass", "benchmarkFail", "incident", "remediation", "recommendation", "scopeViolation"], at);
    whole(e.revision, 0, 100000, "revision");
    for (const key of ["severity", "attribution", "credibility"]) bounded(e[key], key);
  }
  return config;
}

export function createTrust(config, id, seed, profile = {}) {
  const input = { ...config.disposition, ...profile };
  const preset = presets[input.preset ?? "cautious"];
  const score = key => draw(10001, seed, "ai-population-v1", id, key) / 5000 - 1;
  const rho = config.correlation;
  const disposition = { successSensitivity: .8, failureSensitivity: .9, social: .6, usefulness: .6, familiarityAI: .5,
    ...Object.fromEntries(traits.map((k, i) => [k, preset[i]])), ...input };
  for (const k of profileKeys) {
    const z = k === "initialDistrust" ? rho * score("initialTrust") + Math.sqrt(1 - rho ** 2) * score(k) : score(k);
    disposition[k] = unit(disposition[k] + config.spread * z);
  }
  return { id, disposition, beliefs: [], seen: new Set(), events: [], decisions: [], choices: [],
    history: { delegations: 0, verified: 0, successes: 0, failures: 0, lastFailure: null } };
}

const scope = (config, task) => ["M0", "M1", "M2"].includes(config.model) ? "general" : task;
export function belief(person, config, agent, category, now) {
  const task = scope(config, category), d = person.disposition;
  const prior = { trust: d.initialTrust, distrust: d.initialDistrust, usefulness: d.usefulness, verification: d.verification,
    ...d.experience?.[agent]?.general, ...d.experience?.[agent]?.[task] };
  const old = person.beliefs.find(b => b.task === task && b.agent === agent);
  if (!old) return { agent, task, ...prior, verificationMinutes: config.verificationMinutes, count: 0,
    passed: 0, failed: 0, reliability: .5, lastInteraction: null };
  const next = { ...old };
  if (config.halfLifeDays) {
    const retained = 2 ** (-Math.max(0, now - old.lastInteraction) / (86400 * config.halfLifeDays));
    for (const k of ["trust", "distrust", "usefulness", "verification"]) next[k] = prior[k] + (old[k] - prior[k]) * retained;
  }
  return next;
}

// Pure replaceable update. A verdict is weak evidence, not a binary correctness label.
export function boundedUpdate(b, d, { positive, negative }, rates) {
  const p = positive * d.successSensitivity, n = negative * d.failureSensitivity;
  return {
    trust: unit(b.trust + rates.alphaSuccess * p * (1 - b.trust) - rates.alphaFailure * n * b.trust),
    distrust: unit(b.distrust + rates.betaFailure * n * (1 - b.distrust) - rates.betaRecovery * p * b.distrust),
    usefulness: unit(b.usefulness + rates.alphaSuccess * p * (1 - b.usefulness) - rates.alphaFailure * n * b.usefulness),
    verification: unit(b.verification + rates.betaFailure * n * (1 - b.verification) - rates.betaRecovery * p * b.verification),
  };
}

const positiveWeights = { verified: .45, remediation: .6, recommendation: .3, benchmarkPass: 1 };
const related = { api: "db", db: "api", test: "ci", ci: "test", ui: "a11y", a11y: "ui", release: "ops", ops: "release" };
export function learn(person, config, e, now, update = boundedUpdate) {
  if (config.model === "M0" || e.observer !== person.id || e.at > now || !e.credibility || !e.attribution) return false;
  const key = JSON.stringify([e.agent, e.task, e.work, e.revision, e.finding ?? e.outcome]);
  if (person.seen.has(key)) return false;
  const weight = positiveWeights[e.outcome] ?? 0;
  const evidence = e.attribution * e.credibility;
  const task = scope(config, e.task);
  const b = belief(person, config, e.agent, task, e.at);
  if (b.lastInteraction > e.at) return false;
  person.seen.add(key);
  function apply(row, amount) {
    const change = update(row, person.disposition, {
      positive: weight * amount, negative: weight ? 0 : e.severity * amount,
    }, config.rates);
    if (config.model === "M1") Object.assign(change, { distrust: row.distrust, verification: row.verification });
    Object.assign(row, change, { lastInteraction: e.at, count: row.count + 1 });
    const i = person.beliefs.findIndex(old => old.agent === row.agent && old.task === row.task);
    if (i < 0) person.beliefs.push(row);
    else person.beliefs[i] = row;
  }
  apply(b, evidence);
  if (e.direct && evidence === 1 && ["benchmarkPass", "benchmarkFail"].includes(e.outcome)) {
    if (weight) b.passed++;
    else b.failed++;
    b.reliability = (1 + b.passed) / (2 + b.passed + b.failed);
  }
  if (config.transfer && related[task]) apply(belief(person, config, e.agent, related[task], e.at), evidence * config.transfer);
  person.events.push({ ...e, trust: b.trust, distrust: b.distrust });
  if (person.events.length > 32) person.events.shift();
  const h = person.history;
  if (weight) h.successes++;
  else { h.failures++; h.lastFailure = e.at; }
  return true;
}

// All terms are integer board points. The existing reward rate already prices
// the sponsor's time. Price only the *independent* reviewer's expected burden.
export function aiTerms(person, config, task, now, riskAversion, reviews, draft, critical, personalConfidence, supervisionLoad) {
  if (config.model === "M0") return {};
  const b = belief(person, config, "copilot", task, now), d = person.disposition, w = config.weights;
  const distrust = config.model === "M1" ? 0 : b.distrust;
  const protection = reviews ? reviews === 1 ? .65 : .85 : 0;
  return {
    usefulness: Math.round(w.productivity * (b.usefulness - .5)),
    trust: Math.round(w.trust * (b.trust - .5)),
    control: Math.round(w.control * (config.control + (draft ? .25 : 0) + b.verification * protection)),
    experiment: b.count ? 0 : Math.round(2 * d.experimentation),
    failureRisk: -Math.round(w.risk * (1 - b.reliability) * (1 + riskAversion / 5 + Number(critical)) * (1 - protection)),
    distrust: -Math.round(w.distrust * distrust * (1 - protection)),
    verification: -Math.round(w.reviewCost * reviews * b.verificationMinutes / 60),
    supervision: -Math.round(w.supervision * (1 - d.autonomy) * (1 - d.familiarityAI) *
      (1 + (Number.isFinite(supervisionLoad) ? Math.max(0, supervisionLoad) : 0))),
    ...(Number.isFinite(personalConfidence) && {
      independentConfidence: Math.round(w.independentConfidence * (0.5 - personalConfidence)),
    }),
  };
}
