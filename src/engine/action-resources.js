import { fail, hash, isObject, oneOf } from "./util.js";
import { admits, enterpriseConfig, unitOf } from "./action-enterprise.js";

const positive = value => Number.isFinite(value) && value > 0;
const count = n => Number.isSafeInteger(n) && n >= 0 && n <= 10000;
const lower = s => String(s).toLowerCase();

export function actionConfig(input) {
  if (!isObject(input)) fail("Expected Actions configuration");
  const config = structuredClone({ version: 1, seed: 1, fidelity: "job", policy: "github", start: 0,
    queueTimeout: 86400, acknowledgementTimeout: 60, cleanup: 0, setupSeconds: 0, stepSeconds: 1,
    pricing: { version: 1, perSecond: 0 }, ...input });
  if (config.version !== 1 || !config.pricing?.version || !Number.isFinite(config.start) ||
      !positive(config.queueTimeout) || !positive(config.acknowledgementTimeout)) fail("Invalid Actions runtime configuration");
  oneOf(config.fidelity, ["aggregate", "job", "detailed"], "Actions fidelity");
  oneOf(config.policy, ["github", "fifo", "priority", "fair", "weighted", "cost", "portfolio",
    "service", "weighted-service", "dominant"], "Actions policy");
  for (const key of ["ageSeconds", "backfillSeconds", "starvationSeconds"]) {
    if (config[key] != null && !positive(config[key])) fail(`Invalid Actions ${key}`);
  }
  for (const k of ["setupSeconds", "cleanup", "jitter", "overloadDelay", "failureRate", "slo", "cacheTTL", "retention"]) {
    if (config[k] != null && (!Number.isFinite(config[k]) || config[k] < 0)) fail(`Invalid Actions ${k}`);
  }
  if (config.failureRate > 1 || !positive(config.pricing.quantum ?? 1) ||
      !Number.isFinite(config.pricing.perSecond ?? 0) || config.pricing.perSecond < 0 ||
      !count(config.hostedLimit ?? 0) || !count(config.cacheEntries ?? 0) ||
      !Object.values(config.weights ?? {}).every(positive) ||
      !Object.values(config.quotas ?? {}).every(n => Number.isSafeInteger(n) && n >= 0)) fail("Invalid Actions pricing, limits or weights");
  for (const service of [config.stepSeconds, ...Object.values(config.service?.steps ?? {}),
    ...Object.values(config.service?.jobs ?? {}), ...Object.values(config.service?.workflows ?? {}).flatMap(jobs => Object.values(jobs))])
    sampleService(service, "validate");
  const ids = new Set();
  config.pools ??= [{ id: "hosted", capacity: config.capacity ?? 4, labels: ["ubuntu-latest"] }];
  if (!Array.isArray(config.pools) || !config.pools.length) fail("Expected Actions runner pools");
  for (const p of config.pools) {
    if (!p || typeof p.id !== "string" || !p.id || ids.has(p.id)) fail("Invalid or duplicate runner pool");
    ids.add(p.id);
    p.capacity ??= p.min ?? 0;
    p.min ??= p.capacity;
    p.max ??= p.capacity + (p.burst ?? 0);
    if (![p.capacity, p.min, p.max, p.reserve ?? 0].every(count) ||
        p.capacity < p.min || p.max < p.capacity || !positive(p.speed ?? 1))
      fail(`Invalid runner capacity or speed: ${p.id}`);
    for (const k of ["provision", "prepare", "ack", "cooldown", "price", "startupFailure", "idlePrice", "coldStart", "cpu", "memory", "gpu"]) {
      if (p[k] != null && (!Number.isFinite(p[k]) || p[k] < 0)) fail(`Invalid runner ${k}`);
    }
    if (p.startupFailure > 1 || !positive(p.health ?? 1) || !positive(p.bandwidth ?? 1) || !positive(p.limit ?? 1))
      fail(`Invalid runner availability or limit: ${p.id}`);
    for (const list of [p.labels, p.repositories]) if (list !== undefined &&
        (!Array.isArray(list) || !list.every(s => typeof s === "string" && s))) fail("Invalid runner labels or repositories");
    p.labels = (p.labels ?? ["*"]).map(lower);
    p.kind ??= "hosted";
    oneOf(p.kind, ["hosted", "larger", "persistent", "ephemeral"], "Runner kind");
    for (const interval of p.outages ?? []) if (!(Number.isFinite(interval.start) && Number.isFinite(interval.end) &&
        interval.end > interval.start)) fail("Invalid runner outage");
  }
  if (config.enterprise != null) enterpriseConfig(config);
  return config;
}

// Pass access = false to ask whether only runner-group access stands in the way.
export function compatible(pool, run, job, access = true) {
  const { organization, enterprise, repository, incident } = run.event;
  if (access && pool.access && !admits(pool.access, run.event, run.workflow)) return false;
  if (pool.organization && pool.organization !== organization || pool.enterprise && pool.enterprise !== enterprise ||
      pool.reserved && pool.reserved !== repository || pool.emergency && !incident ||
      pool.repositories && !pool.repositories.includes(repository) || job.group && job.group !== pool.group) return false;
  const hardware = job.hardware ?? {};
  if (["cpu", "memory", "gpu"].some(k => (pool[k] ?? 0) < (hardware[k] ?? 0))) return false;
  const labels = [...pool.labels, lower(pool.os), lower(pool.arch)];
  if (["persistent", "ephemeral"].includes(pool.kind)) labels.push("self-hosted");
  return labels.includes("*") || job.labels.every(l => labels.includes(lower(l)));
}

export const resources = ["cpu", "memory", "gpu"];

// Whole runners, not fractions of the hardware requested by a job, are unavailable to others.
export function consume(row, pool, dt) {
  row.occupied += dt;
  for (const key of resources) row[key] += dt * (pool[key] ?? 0);
}

export const usageRow = () => ({ occupied: 0, cpu: 0, memory: 0, gpu: 0 });

// The stable tie break is a simulation convention, not a GitHub fairness guarantee.
export function rankJobs(config, allocation, last, a, b, now, service, supply) {
  const { policy } = config, x = a.run.event, y = b.run.event;
  const age = a.job.eligibleAt - b.job.eligibleAt;
  if (config.ageSeconds && now - Math.min(a.job.eligibleAt, b.job.eligibleAt) >= config.ageSeconds) return age;
  if (policy === "github") return a.run.createdAt - b.run.createdAt;
  const unit = e => unitOf(config, e);
  const weight = e => Object.hasOwn(config.weights ?? {}, unit(e)) ? config.weights[unit(e)] : 1;
  const share = e => (allocation.get(unit(e)) ?? 0) /
    (policy === "weighted" ? weight(e) : 1);
  if (["service", "weighted-service", "dominant"].includes(policy)) {
    const used = e => {
      const row = service.get(unit(e));
      if (!row) return 0;
      if (policy === "dominant") {
        const shares = resources.filter(k => supply[k]).map(k => row[k] / supply[k]);
        if (shares.length) return Math.max(...shares) / weight(e);
      }
      return row.occupied / (policy === "service" ? 1 : weight(e));
    };
    return used(x) - used(y) || share(x) - share(y) || age;
  }
  if (policy === "weighted" || policy === "fair") return share(x) - share(y) || age;
  if (policy === "priority" || policy === "portfolio") return Number(!!y.incident) - Number(!!x.incident) ||
    (y.priority ?? 0) - (x.priority ?? 0) || age || Number(x.repository === last) - Number(y.repository === last);
  return age;
}

export function sampleService(model, ticket, aggregate = false) {
  if (positive(model)) return model;
  const u = hash(ticket);
  if (Array.isArray(model?.samples) && model.samples.length && model.samples.every(positive)) return aggregate ?
    model.samples.reduce((a, b) => a + b) / model.samples.length : model.samples[Math.floor(u * model.samples.length)];
  if (positive(model?.mean)) {
    if (aggregate && ["lognormal", "exponential"].includes(model.distribution)) return model.mean;
    if (model.distribution === "exponential") return -model.mean * Math.log(1 - u);
    if (model.distribution === "lognormal") {
      const sigma = model.sigma ?? 1;
      if (!Number.isFinite(sigma) || sigma < 0 || sigma > 10) fail("Invalid Actions lognormal spread");
      const z = Math.sqrt(-2 * Math.log(1 - u)) * Math.cos(2 * Math.PI * hash(`${ticket}:angle`));
      return model.mean * Math.exp(sigma * z - sigma * sigma / 2);
    }
  }
  return fail("Invalid Actions service distribution");
}

export function serviceModel(config, run, job, step, options, service) {
  return options.seconds ?? service.workflows?.[run.workflow]?.[job.id] ??
    service.jobs?.[job.id] ?? service.steps?.[step] ?? config.stepSeconds;
}

export function stepDemand(config, run, job, pool, step, options, ticket) {
  const { service = {}, fidelity } = config;
  const model = serviceModel(config, run, job, step, options, service);
  const sample = sampleService(model, ticket, fidelity === "aggregate");
  const demand = run.event.demand ?? {};
  const extra = ["size", "complexity", "dependencies", "tests"].reduce((n, k) =>
    n + (demand[k] ?? 0) * (service[k] ?? 0), (run.event.changedFiles?.length ?? 0) * (service.changedFile ?? 0));
  const transfer = fidelity === "detailed" && /artifact|pages/.test(step) ?
    (options.bytes ?? demand.artifactBytes ?? 0) / (pool.bandwidth ?? Infinity) : 0;
  const cold = job.cursor === 0 && !job.warm ? pool.coldStart ?? 0 : 0;
  const seconds = ((sample + extra) * (job.cacheHit ? service.hitFactor ?? 0.5 : 1) + cold) /
    ((pool.speed ?? 1) * (pool.health ?? 1)) + transfer;
  if (!positive(seconds)) fail("Invalid Actions step demand");
  return seconds;
}

export function calibration(histories) {
  const service = [], queue = [];
  let censored = 0, missing = 0;
  const time = x => typeof x === "number" ? x : x ? Date.parse(x) / 1000 : NaN;
  for (const row of histories) {
    const created = time(row.created_at), start = time(row.started_at ?? row.run_started_at), end = time(row.completed_at);
    if (Number.isFinite(created) && start >= created) queue.push(start - created);
    if (row.status !== "completed" || row.conclusion === "cancelled" || row.conclusion === "timed_out") censored++;
    else if (!Number.isFinite(start) || !(end > start)) missing++;
    else service.push(end - start);
  }
  return { samples: service, queue, censored, missing };
}
