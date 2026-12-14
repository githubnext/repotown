// Paired, synthetic runs of the game engine. A seed, not a tick or incident,
// is one independent observation.
import assert from "node:assert/strict";
import { createProduction } from "../src/engine/production.js";

const sum = values => values.reduce((a, b) => a + b, 0);
const mean = values => values.length ? sum(values) / values.length : null;
const quantile = (sorted, p) => sorted[Math.ceil(sorted.length * p) - 1];

export function summarize(values) {
  const sorted = values.filter(v => v != null).sort((a, b) => a - b);
  assert(sorted.every(Number.isFinite));
  const n = sorted.length;
  if (!n) return { n };
  const average = mean(sorted);
  const sd = n > 1 ? Math.sqrt(sum(sorted.map(v => (v - average) ** 2)) / (n - 1)) : null;
  const margin = sd == null ? null : 1.96 * sd / Math.sqrt(n);
  return { n, mean: average, sd, median: quantile(sorted, .5), p95: quantile(sorted, .95),
    ci95: margin == null ? null : [average - margin, average + margin] };
}

export function compare(reference, treatment) {
  assert.deepEqual(reference.map(r => r.seed), treatment.map(r => r.seed));
  return Object.fromEntries(Object.keys(reference[0].metrics).map(key => {
    const before = reference.map(r => r.metrics[key]);
    const after = treatment.map(r => r.metrics[key]);
    const delta = after.map((v, i) => v == null || before[i] == null ? null : v - before[i]);
    return [key, { reference: summarize(before), treatment: summarize(after), delta: summarize(delta) }];
  }));
}

const roster = ["ada", "bea", "cam", "dev"];
const steps = 7 * 24 * 4;

export function run(seed, { debt = .4, quality = .8, size = 120, every = 24, config = {} } = {}) {
  const release = id => ({ id, debt, quality, size });
  const sim = createProduction({ seed, roster, config, initial: release("initial") });
  let degraded = 0, unavailable = 0, peakBacklog = 0, fatigue = 0, peakFatigue = 0;
  let tired = 0, previous = "", oscillations = 0, maxAge = 0, maxSize = 0;
  const latency = {};
  for (let i = 0; i < steps; i++) {
    if (every && i % every === 0) sim.request(release(`r${i}`));
    sim.step();
    const { telemetry, health, engineers, pending } = sim.snapshot(false);
    maxAge = Math.max(maxAge, pending.age);
    maxSize = Math.max(maxSize, pending.size);
    if (engineers[0].fatigue >= .7) tired++;
    if (previous && previous !== health) oscillations++;
    previous = health;
    for (const [ms, n] of Object.entries(telemetry.durationMs)) latency[ms] = (latency[ms] ?? 0) + n;
    peakBacklog = Math.max(peakBacklog, telemetry.backlog);
    if (health === "unavailable") unavailable += .25;
    if (health === "degraded") degraded += .25;
    for (const e of engineers) {
      fatigue += e.fatigue;
      peakFatigue = Math.max(peakFatigue, e.fatigue);
    }
  }
  const { engineers, history, incidents, pending, metrics: counters, budget, config: settings } = sim.snapshot(false);
  const { requests, failed, frozenHours, freezes, resumeHours, postFreezeRisk, changeFailures, maxPending } = counters;
  let rank = Math.ceil(requests * .95);
  const p95Latency = requests ? Number(Object.keys(latency).find(ms => (rank -= latency[ms]) <= 0)) : null;
  const { faults } = sim.truth();
  assert(history.length < 128 && incidents.length < 128 && faults.length < 128, "study exceeds journal bound");
  const normal = history.filter(d => d.kind === "normal");
  const emergency = history.filter(d => d.kind !== "normal");
  const released = normal.filter(d => d.status === "success");
  const regressions = new Set(faults.filter(f => f.cause === "regression").map(f => f.version));
  const affected = released.filter(d => regressions.has(d.version)).length;
  const resolved = incidents.filter(i => i.resolved != null);
  const severity = incidents.map(i => i.severities.some(s => s.severity === "critical") ? "critical" :
    i.severities.some(s => s.severity === "major") ? "major" : "minor");
  // Match a fault to the alarm for its first observed sample. One continuing
  // incident can cover multiple faults; do not count these as new detections.
  const detection = faults.map(f => incidents.find(i => i.detected === f.at + settings.delay / 4));
  const total = key => sum(engineers.map(e => e[key]));
  const metrics = {
    requests, failed, availability: requests ? 1 - failed / requests : null,
    throughput: (requests - failed) / (steps * 900), p95Latency, peakBacklog, degraded, unavailable, budget,
    faults: faults.length, incidents: incidents.length, unresolved: incidents.length - resolved.length,
    oscillations, tiredHours: tired / 4, maxAge, maxSize,
    restoreHours: mean(faults.filter(f => f.resolved != null).map(f => f.resolved - f.at)),
    minor: severity.filter(s => s === "minor").length, major: severity.filter(s => s === "major").length,
    critical: severity.filter(s => s === "critical").length,
    detectionHours: mean(detection.map((i, j) => i && i.detected - faults[j].at).filter(v => v != null)),
    acknowledgeHours: mean(incidents.filter(i => i.acknowledged != null).map(i => i.acknowledged - i.detected)),
    mitigationHours: mean(incidents.filter(i => i.mitigating != null).map(i => i.mitigating - i.detected)),
    resolutionHours: mean(resolved.map(i => i.resolved - i.detected)),
    incidentHours: sum(incidents.map(i => (i.resolved ?? steps / 4) - i.detected)),
    engineeringHours: sum(incidents.map(i => i.engineeringHours)),
    freezes, frozenHours, maxPending, resumeHours, postFreezeRisk,
    pending: pending.ordinary, deployments: released.length,
    affected, changeFailureRate: released.length ? affected / released.length : null,
    deploymentDelay: mean(normal.map(d => d.at - d.requested)),
    emergencyDelay: mean(emergency.map(d => d.at - d.requested)), changeFailures,
    failedDeployments: history.filter(d => d.status === "failure").length,
    fixes: history.filter(d => d.kind === "fix").length, rollbacks: history.filter(d => d.kind === "rollback").length,
    nightPages: total("nightPages"), sleepInterruptions: total("sleepInterruptions"),
    contextSwitches: total("contextSwitches"), operationalHours: total("operationalHours"),
    featureHours: total("featureHours"), recoveryHours: total("recoveryHours"),
    fatigue: fatigue / (steps * roster.length), peakFatigue,
  };
  return { seed, metrics };
}

// The workload consumes effective hours, never the hidden fault journal. Keep
// one engine alive across handoffs and use cumulative counters, not bounded logs.
export function feedback(seed, people, repay) {
  const team = Array.from({ length: people }, (_, i) => `engineer-${i}`);
  let debt = .4, work = 0, delivered = 0, maintenance = 0, previous = 0;
  const sim = createProduction({ seed, roster: team, initial: { id: "initial", debt, quality: .8, size: 120 } });
  const weeks = [];
  for (let week = 0; week < 8; week++) {
    const start = sim.snapshot(false);
    const owner = start.owner;
    const before = start.engineers.map(e => e.featureHours);
    const failed = start.metrics.failed;
    const pages = sum(start.engineers.map(e => e.nightPages));
    for (let t = 0; t < steps; t++) {
      sim.step();
      const { engineers } = sim.snapshot(false);
      const available = sum(engineers.map(e => e.featureHours));
      const capacity = available - previous;
      previous = available;
      const repair = repay ? Math.min(capacity * .2, debt * 100) : 0;
      maintenance += repair;
      work += capacity - repair;
      debt = Math.min(1, Math.max(0, debt + ((capacity - repair) * .1 - repair) / 100));
      if (work >= 20) {
        work -= 20;
        sim.request({ id: `release-${++delivered}`, debt, quality: .8, size: 120 });
      }
    }
    const end = sim.snapshot(false);
    const hours = end.engineers.map((e, i) => e.featureHours - before[i]);
    const prior = weeks.at(-1)?.owner;
    weeks.push({ owner, debt, productionDebt: end.version.debt, delivered, maintenance,
      capacity: sum(hours), onCall: hours[team.indexOf(owner)], postCall: prior ? hours[team.indexOf(prior)] : null,
      failed: end.metrics.failed - failed, nightPages: sum(end.engineers.map(e => e.nightPages)) - pages });
  }
  const { engineers, metrics: counters, pending } = sim.snapshot(false);
  const metrics = {
    debt, delivered, maintenance, capacity: previous, output: previous - maintenance,
    productionDebt: weeks.at(-1).productionDebt, failed: counters.failed, frozenHours: counters.frozenHours,
    deployments: counters.deployments - counters.fixes - counters.rollbacks, pending: pending.ordinary,
    onCall: mean(weeks.map(w => w.onCall)), postCall: mean(weeks.slice(1).map(w => w.postCall)),
    nightPages: sum(weeks.map(w => w.nightPages)), recoveryHours: sum(engineers.map(e => e.recoveryHours)),
    operationalHours: sum(engineers.map(e => e.operationalHours)),
  };
  assert(Math.abs(work + delivered * 20 - metrics.output) < 1e-6);
  return { seed, weeks, metrics };
}

function longitudinal(seeds) {
  return Object.fromEntries([1, 2, 4, 8].map(people => {
    const accumulate = seeds.map(seed => feedback(seed, people, false));
    const repay = seeds.map(seed => feedback(seed, people, true));
    return [people, { accumulate, repay, comparison: compare(accumulate, repay) }];
  }));
}

// Warning thresholds, not assertions that extreme outcomes are impossible.
function pathologies(rows) {
  const count = test => rows.filter(row => test(row.metrics)).length;
  return {
    weeks: rows.length,
    noFault: count(m => m.faults === 0),
    dayUnavailable: count(m => m.unavailable >= 24),
    weekMostlyFrozen: count(m => m.frozenHours >= 84),
    heldAtCutoff: count(m => m.pending > 0),
    noDelivery: count(m => !m.deployments),
    restThreshold: count(m => m.peakFatigue >= .7),
    chronicFatigue: count(m => m.tiredHours >= 24),
    rapidTransitions: count(m => m.oscillations >= 84),
    overloaded: count(m => m.engineeringHours > 40),
    noRest: count(m => m.tiredHours > 0 && !m.recoveryHours),
    featureStarvation: count(m => m.featureHours < roster.length * 4),
    oldQueue: count(m => m.maxAge >= 24),
    unresolved: count(m => m.unresolved > 0),
    invalid: count(m => m.minor + m.major + m.critical !== m.incidents ||
      m.failed < 0 || m.failed > m.requests || m.affected > m.deployments ||
      m.peakFatigue > 1 || m.frozenHours > 168 || m.degraded + m.unavailable > 168),
  };
}

const scenarios = {
  baseline: {},
  lowDebt: { debt: .1 }, highDebt: { debt: .8 },
  lowQuality: { quality: .4 }, highQuality: { quality: .95 },
  clear: { config: { weather: "clear" } }, storm: { config: { weather: "storm" } },
  clearLow: { debt: .1, config: { weather: "clear" } }, clearHigh: { debt: .8, config: { weather: "clear" } },
  stormLow: { debt: .1, config: { weather: "storm" } }, stormHigh: { debt: .8, config: { weather: "storm" } },
  frequent: { size: 40, every: 8 }, batched: { size: 480, every: 96 },
  noResponse: { config: { intervention: false } }, noFreeze: { config: { criticalFreeze: false } },
  budgetFreeze: { config: { budgetFreeze: true } }, delayed: { config: { delay: 8 } },
  noRollback: { config: { rollback: false } }, fifo: { config: { emergencyFirst: false } },
  noNight: { config: { nightPaging: false } }, doubleFatigue: { config: { fatigueCost: .08 } },
  slowRest: { config: { restRate: .04 } },
};
for (const [key, value] of Object.entries({
  baseline: .006, betaDebt: 1.4, betaQuality: 1.4, betaStress: 1, betaInteraction: 1.5, betaChange: 1.5,
})) {
  scenarios[`${key}Low`] = { config: { [key]: value / 2 } };
  scenarios[`${key}High`] = { config: { [key]: value * 1.5 } };
}

export function study(count = 128) {
  const seeds = Array.from({ length: count }, (_, i) => `production-${i}`);
  const runs = Object.fromEntries(Object.entries(scenarios).map(([name, options]) =>
    [name, seeds.map(seed => run(seed, options))]));
  const pairs = Object.keys(scenarios).slice(1).map(name => ["baseline", name]);
  pairs.push(["lowDebt", "highDebt"], ["lowQuality", "highQuality"], ["clear", "storm"],
    ["clearLow", "clearHigh"], ["stormLow", "stormHigh"], ["frequent", "batched"]);
  const comparisons = Object.fromEntries(pairs.map(([a, b]) => [`${b}-${a}`, compare(runs[a], runs[b])]));
  const interaction = Object.fromEntries(Object.keys(runs.baseline[0].metrics).map(key => [key,
    summarize(seeds.map((_, i) => {
      const [a, b, c, d] = ["stormHigh", "stormLow", "clearHigh", "clearLow"].map(name => runs[name][i].metrics[key]);
      return [a, b, c, d].includes(null) ? null : (a - b) - (c - d);
    })),
  ]));
  const checks = Object.fromEntries(Object.entries(runs).map(([name, rows]) => [name, pathologies(rows)]));
  return { scenarios, runs, comparisons, interaction, checks, longitudinal: longitudinal(seeds) };
}

if (import.meta.main) console.log(JSON.stringify(study()));
