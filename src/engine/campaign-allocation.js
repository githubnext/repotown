import { campaignModels, campaignSpec, portfolioModels } from "./campaign-adapters.js";
import { securityContract } from "./security-campaigns.js";
import { draw, fields, whole } from "./playbooks/manifest.js";
import { fail, oneOf } from "./util.js";
import { sum } from "./experiment-statistics.js";

export const policies = ["local", "independent", "equal", "priority", "round-robin", "demand", "guaranteed",
  "review", "marginal", "risk", "adaptive", "coordinated-local"];
export const stresses = {
  "The Monday Morning Flood": { offset: 120, every: 12, review: 2, budget: 320 },
  "The Dependency Avalanche": { avalanche: 3, frequency: 70 },
  "The Optimization Paradox": { rebound: 4, review: 3, budget: 240 },
  "The Silent Backlog": { telemetry: 25, lag: 2, recurrence: 95 },
  "The Common Failure": { outage: 3, concentration: 100 },
  "The Last 10,000 Credits": { budget: 10000, replenish: 52, repositories: 1000, concurrency: 160 },
  "The Empty Victory": { capability: 100, review: 1, validation: 4, budget: 300 },
};
const defaults = { repositories: 10, budget: 90, concurrency: 12, hosted: 3, selfHosted: 1, staff: 1,
  review: 8, specialists: 4, windows: 10, attention: 20, perRepo: 6, capability: 85, heterogeneity: 60,
  recurrence: 60, telemetry: 85, lag: 1, noise: 5, concentration: 80, frequency: 25, overlap: 75,
  every: 48, offset: 0, outstanding: 3, validation: 1, rebound: 1, replenish: 1, reservedReview: 0,
  outage: 0, avalanche: 0, stop: 0, diverse: 0, detailed: 0, trace: 0, oracle: 0 };
const limits = { repositories: [1, 10000], budget: [0, 1e9], concurrency: [0, 10000], hosted: [0, 10000],
  selfHosted: [0, 10000], staff: [0, 4000], every: [1, 8760], offset: [0, 167], replenish: [1, 260],
  stop: [0, 260], outage: [0, 260], avalanche: [0, 260], diverse: [0, 1], detailed: [0, 1], trace: [0, 1], oracle: [0, 1] };

export function portfolioContract(input) {
  fields(input, ["version", "campaigns", "policy", "learning", "stress", "ownership", "security", ...Object.keys(defaults)], "portfolio");
  if (input.version !== 1 || !Array.isArray(input.campaigns)) fail("Expected version 1 portfolio and campaign list");
  if (input.stress) oneOf(input.stress, Object.keys(stresses), "stress");
  const p = { ...defaults, policy: "independent", learning: "enterprise", ...stresses[input.stress], ...input };
  oneOf(p.policy, policies, "allocation");
  p.ownership ??= ["local", "coordinated-local"].includes(p.policy) ? "Local" : "CAO";
  oneOf(p.ownership, ["Local", "CAO", "Hybrid"], "ownership");
  for (const key of Object.keys(defaults)) {
    const [min, max] = limits[key] ?? [0, 100];
    whole(p[key], min, max, key);
  }
  whole(p.reservedReview, 0, p.review, "reserved review");
  whole(p.campaigns.length, 0, 16, "campaign count");
  const ids = new Set(), slots = new Set();
  const models = p.campaigns.some(c => !campaignModels.includes(typeof c === "string" ? c : c.model)) ?
    portfolioModels : campaignModels;
  if (models === portfolioModels || p.security !== undefined) p.security = securityContract(p.security);
  let extra = models.length;
  p.campaigns = p.campaigns.map(entry => {
    const c = typeof entry === "string" ? { model: entry } : structuredClone(entry);
    fields(c, ["model", "id", "policy", "include", "exclude", "requires", "excludes", "priority", "weight", "minimum",
      "reserve", "suspend", "resume", "stack", "runner", "schedule", "concurrency", "dispatches", "outstanding",
      "validation", "pauseAt", "resumeAt", "threshold", "workerPriority", "cooldown"], "campaign instance");
    c.id ??= c.model;
    if (typeof c.id !== "string" || ids.has(c.id) || !/^[a-z][\w-]*$/.test(c.id)) fail("Invalid or duplicate campaign instance");
    ids.add(c.id);
    oneOf(c.model, models, "model");
    for (const k of ["include", "exclude", "requires", "excludes"]) if (c[k] !== undefined) {
      if (!Array.isArray(c[k]) || new Set(c[k]).size !== c[k].length) fail(`Invalid ${k} list`);
      if (k === "include" || k === "exclude") for (const id of c[k]) whole(id, 1, p.repositories, k);
    }
    fields(c.schedule ?? {}, ["every", "offset"], "schedule");
    c.every = whole(c.schedule?.every ?? p.every, 1, 8760, "every");
    c.offset = whole(c.schedule?.offset ?? p.offset, 0, 167, "offset");
    c.stack ??= p.diverse ? c.model : "shared";
    if (typeof c.stack !== "string" || !c.stack) fail("Invalid technology stack");
    c.runner ??= "hosted";
    oneOf(c.runner, ["hosted", "self-hosted"], "runner");
    for (const [k, v] of Object.entries({ weight: 1, priority: 0, reserve: 0, minimum: 0, suspend: 0, resume: 0,
      outstanding: p.outstanding, validation: p.validation, concurrency: p.concurrency, dispatches: p.concurrency,
      cooldown: 0, threshold: 55 }))
      c[k] = whole(c[k] ?? v, k === "weight" ? 1 : 0, k === "reserve" ? p.budget : 10000, k);
    if (c.resume && (!c.suspend || c.resume <= c.suspend)) fail("Invalid suspension interval");
    if (c.pauseAt != null) whole(c.resumeAt ?? 0, 0, whole(c.pauseAt, 1, 100000, "pause") - 1, "resume");
    fields(c.workerPriority ?? {}, Object.keys(campaignSpec(c.model).workers), "priority");
    for (const n of Object.values(c.workerPriority ?? {})) whole(n, 0, 100, "worker priority");
    const index = slots.has(c.model) ? extra++ : models.indexOf(c.model);
    slots.add(c.model);
    return { ...c, index, enabled: c.policy?.enabled !== false };
  });
  const active = p.campaigns.filter(c => c.enabled);
  for (const c of active) {
    if (c.requires?.some(id => !active.some(a => a.id === id) || id === c.id) ||
      c.excludes?.some(id => !ids.has(id) || active.some(a => a.id === id))) fail("Unsatisfied campaign enrollment constraint");
  }
  if (sum(active.map(c => c.reserve)) > p.budget || sum(active.map(c => c.minimum)) > p.concurrency)
    fail("Infeasible portfolio reservations");
  return p;
}

export const inScope = (repo, c, p, seed) => c.enabled && (!c.include || c.include.includes(repo.id)) &&
  !c.exclude?.includes(repo.id) && (c.include || draw(100, seed, repo.id, c.model, "scope") < p.overlap ||
    repo.id % campaignModels.length === campaignModels.indexOf(c.model));

// Only the last published observations and delayed receipts cross this boundary.
export function allocatePortfolio(p, week, observations, budget) {
  const n = observations.length;
  const rows = observations.map((o, i) => {
    const { c, demand, value, cost, risk, decisions, successes } = o;
    const marginal = value / Math.max(1, cost);
    const score = {
      independent: 0, local: 0, equal: 1, priority: c.priority, "round-robin": n - (i + n - week % n) % n,
      demand, guaranteed: c.minimum, review: value, marginal, risk: marginal * (1 - risk),
      adaptive: marginal * (1 + successes) / (2 + decisions), "coordinated-local": demand,
    }[p.policy];
    return { ...o, score, weight: c.weight * (["equal", "demand", "coordinated-local"].includes(p.policy) ? score : 0) };
  }).sort((a, b) => b.score - a.score);
  const total = sum(rows.map(r => r.weight));
  const surplus = Math.max(0, budget - sum(rows.map(r => r.c.reserve)));
  for (const r of rows) {
    r.limit = total ? Math.min(budget, r.c.reserve + Math.floor(surplus * r.weight / total)) : budget;
    if (p.policy === "risk" && r.risk > .6) r.limit = 0;
  }
  return rows;
}
