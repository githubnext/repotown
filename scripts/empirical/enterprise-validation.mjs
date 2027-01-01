import { createHash } from "node:crypto";
import { scenarioGenerator, seedFor } from "../../public/forecast/sampling.js";
import { searchCandidates, searchSpace } from "../../public/optimization-search.js";
import { freeze } from "../../src/engine/playbooks/manifest.js";
import { canonical, random } from "../../src/engine/util.js";
import { bootstrap, group, mean, quantile, sum, variance } from "../policy/statistics.mjs";
import { scores } from "./forecast.mjs";
import { observe, patterns } from "./telemetry.mjs";
import { DAY, simulate, WEEK } from "./enterprise-model.mjs";
import { compareEffects } from "./interventions.mjs";

export const digest = data => createHash("sha256").update(canonical(data)).digest("hex");
export const partitionId = log => digest(log.events ? log.events.map(digest).sort() : log.fingerprint);
const record = (keys, f) => Object.fromEntries(keys.map(k => [k, f(k)]));
const splitFields = { team: "team", repository: "repo", enterprise: "enterprise", regime: "regime" };
const count = (log, from, to, type = "complete") => log.events.filter(e => e.type === type && e.at >= from && e.at < to).length;

export function partitions(data, used = []) {
  const { calibration, holdouts = [], intervention } = data;
  if (data.version !== 1 || !calibration.length) throw new Error("Missing calibration observations");
  const { start, end } = calibration[0];
  const ids = new Set(used);
  const contamination = [];
  function register(log) {
    const id = partitionId(log);
    if (ids.has(id)) throw new Error("Repeated calibration or confirmation data");
    ids.add(id);
    return id;
  }
  const training = calibration.map(log => {
    if (log.start !== start || log.end !== end) throw new Error("Unmatched training windows");
    if (log.events?.some(e => e.at < start || e.at >= end || data.design?.excludeTeam &&
        (!e.team || e.team === data.design.excludeTeam)))
      throw new Error("Training contains protected rows");
    return register(log);
  });
  const candidates = holdouts.map(row => ({ ...row, id: partitionId(row.log) }));
  const counts = group(candidates, row => row.id, rows => rows.length);
  const interventionId = intervention ? partitionId({ events: intervention.units }) : null;
  const validation = [];
  for (const { role, log, population, id } of candidates) {
    if (role !== "future" && !Object.hasOwn(splitFields, role)) throw new Error("Unknown holdout role");
    const copies = counts[id];
    if (ids.has(id) || copies > 1 || id === interventionId) {
      contamination.push({ role, id, reason: ids.has(id) ? "Previously registered calibration or confirmation data" :
        copies > 1 ? "Duplicate holdout fingerprints" : "Fingerprint also assigned to the intervention",
      copies });
      continue;
    }
    if (log.events?.some(e => e.at < log.start || e.at >= log.end)) throw new Error("Unbounded holdout");
    if (!["team", "repository"].includes(role) && population != null) throw new Error("Unmapped transfer population");
    if (role === "future") {
      if (log.start < end) throw new Error("Overlapping temporal partition");
    } else {
      if (!Object.hasOwn(splitFields, role)) throw new Error("Unknown holdout role");
      const field = splitFields[role];
      const seen = new Set(calibration.flatMap(l => l.events?.map(e => e[field]) ?? [null]));
      if (!log.events?.length || [...seen].some(v => !v) || log.events.some(e => !e[field] || seen.has(e[field])))
        throw new Error("Overlapping or unknown population");
      if (["team", "repository"].includes(role) && (!population ||
          (role === "team" ? population : `team-${population}`) !== data.design?.excludeTeam ||
          log.events.some(e => e[field] !== population)))
        throw new Error("Unmapped transfer population");
    }
    ids.add(id);
    validation.push({ role, id, start: log.start, end: log.end, population: population ?? null });
  }
  if (intervention && intervention.units.some(u => u.exposure !== null &&
      intervention.origin + intervention.period * u.exposure < end)) throw new Error("Post-treatment calibration");
  let retainedIntervention = null;
  if (intervention) {
    if (ids.has(interventionId)) contamination.push({ role: "intervention", id: interventionId,
      reason: "Previously registered calibration or confirmation data", copies: 1 });
    else {
      ids.add(interventionId);
      retainedIntervention = interventionId;
    }
  }
  return freeze({ start, end, training, validation, intervention: retainedIntervention,
    ...(contamination.length ? { contamination } : {}),
    protectedPatterns: Object.keys(patterns).filter(k => patterns[k].role === "validation") });
}

export function holdoutsForPlan(data, plan) {
  const allowed = new Set(plan.validation.map(row => row.id));
  return (data.holdouts ?? []).filter(row => allowed.has(partitionId(row.log)));
}

export function usedPartitionIds(plan) {
  return [...new Set([...plan.training, ...plan.validation.map(row => row.id), plan.intervention,
    ...(plan.contamination ?? []).map(row => row.id)].filter(Boolean))];
}

export function draws(mixture, n, seed) {
  const generator = scenarioGenerator({ sampling: { seed, method: "stratified", points: n }, factors: {}, mixture });
  return generator.block(0).map(({ model, seeds }) => ({ ...model, seed: seeds.workload }));
}

function predictive(sample, actual) {
  return { ...scores(sample, actual, 3), sharpness: quantile(sample, .95) - quantile(sample, .05),
    interval: [.05, .95].map(q => quantile(sample, q)), mean: mean(sample) };
}

// Block at the enterprise level; windows from a single enterprise stay together.
export function scorecard(rows, seed) {
  if (!rows.length) return { status: "unsupported", rows };
  const metrics = ["crps", "brier", "coverage", "sharpness"];
  const paired = Object.keys(rows[0].predictions).filter(name => rows.every(r => r.predictions[name]));
  const summary = record(paired, name => {
    const blocks = Object.values(group(rows, r => r.cluster, xs =>
      mean(xs.map(r => r.predictions[name].crps - r.predictions.posterior.crps))));
    return { ...record(metrics, k => mean(rows.map(r => r.predictions[name][k]))),
      clusters: blocks.length, difference95: bootstrap(blocks, seed) };
  });
  return { status: summary.posterior.clusters < 2 ? "inconclusive" : "scored", summary, rows };
}

export function forecasts(training, holdouts, panel, spec) {
  const rows = [], unsupported = [];
  for (const [cluster, { role, log, population, groupId }] of holdouts.entries()) {
    const width = role === "future" ? 6 : Math.min(DAY, log.end - log.start);
    if (log.start < 0 || width % spec.lens.resolution || (log.end - log.start) % width ||
        ![log, ...training].every(l => l.events && l.coverage.includes("complete")) ||
        panel.some(p => p.simulated.end < log.end || p.baseline.end < log.end)) {
      unsupported.push({ role, cluster, reason: "Insufficient delivery coverage, resolution or simulation horizon" });
      continue;
    }
    const selected = run => population ? { ...run, events: run.events.filter(e => e[splitFields[role]] === population) } : run;
    for (let origin = log.start; origin < log.end; origin += width) {
      const stop = origin + width;
      const history = [...training, ...(role === "future" ? [{ ...log, end: origin }] : [])];
      const blocks = history.flatMap(l => Array.from({ length: Math.floor((l.end - l.start) / width) }, (_, i) => {
        const at = l.start + i * width;
        const scale = spec.excludeTeam && training.includes(l) ? population ? 1 / 3 : 4 / 3 : 1;
        return { at, completed: scale * count(l, at, at + width), arrivals: scale * count(l, at, at + width, "arrive") };
      }));
      const seasonal = blocks.filter(b => b.at % DAY === origin % DAY);
      if (!seasonal.length) {
        unsupported.push({ role, cluster, origin, reason: "No matched pre-origin baseline window" });
        continue;
      }
      const rng = random(seedFor(spec.seed, "bootstrap", cluster, origin));
      const actual = count(log, origin, stop);
      const sample = {
        posterior: panel.map(p => count(selected(p.simulated), origin, stop)),
        default: panel.map(p => count(selected(p.baseline), origin, stop)),
        persistence: [blocks.at(-1).completed],
        seasonal: panel.map(() => seasonal[Math.floor(rng() * seasonal.length)].completed),
        constant: [mean(blocks.map(b => b.completed))],
        ...history.every(l => l.coverage.includes("arrive")) && {
          queue: [Math.min(Math.max(0, sum(blocks.map(b => b.arrivals - b.completed)) / training.length) +
            mean(seasonal.map(b => b.arrivals)), Math.max(...blocks.map(b => b.completed)))],
        },
      };
      rows.push({ role, cluster: groupId ?? cluster, origin, stop, actual, posteriorSample: sample.posterior,
        predictions: record(Object.keys(sample), k => predictive(sample[k], actual)) });
    }
  }
  return { ...scorecard(rows, seedFor(spec.seed, "scorecard")), unsupported,
    byRole: group(rows, r => r.role, xs => scorecard(xs, seedFor(spec.seed, "role")).summary) };
}

export function predictionPanel(mixture, spec, end) {
  return draws(mixture, 24, seedFor(spec.seed, "prediction")).map(({ config, seed }) => {
    const model = point => observe(simulate(point, seed, end), spec.lens, seed);
    return { seed, config, simulated: model(config), baseline: model({}) };
  });
}

export function predictIntervention(mixture, spec, study, cutoff) {
  const capacity = study.kind === "runners";
  const level = capacity ? study.increaseTo : study.requireReviews;
  const end = cutoff + DAY;
  if (!["runners", "review", "merge"].includes(study.kind) || study.outcome !== "deliveries" || study.period !== DAY ||
      study.origin !== 0 || cutoff < WEEK || cutoff % DAY ||
      study.units.some(u => u.values.length !== end / DAY || u.exposure != null && u.exposure !== cutoff / DAY) ||
      !Number.isSafeInteger(level) || level < 1 || level > (capacity ? 100 : 12) ||
      spec.lens.omit?.includes("complete") || spec.lens.sample === 0 || DAY % spec.lens.resolution)
    throw new Error("Unsupported portfolio intervention design or outcome");
  const predictions = draws(mixture, 32, seedFor(spec.seed, "intervention")).map(({ config, seed }) => {
    const model = point => observe(simulate(point, seed, end), spec.lens, seed);
    const a = model(config), b = model({ ...config, changeAt: cutoff,
      ...capacity ? { increaseTo: level } : { requireReviews: level } });
    return { without: count(a, cutoff, end), with: count(b, cutoff, end),
      extraRunnerHours: a.coverage.includes("ci") ? count(b, cutoff, end, "ci") - count(a, cutoff, end, "ci") : null };
  });
  return { ...compareEffects(study, predictions, cutoff, spec.seed), predictions,
    extraRunnerHours: mean(predictions.map(p => p.extraRunnerHours).filter(Number.isFinite)) };
}

export async function policySearch(mixture, spec) {
  const panel = draws(mixture, 12, seedFor(spec.seed, "policy"));
  const search = { algorithm: "hill", evaluations: 4, restarts: 1, patience: 3 };
  const space = searchSpace({ parameters: { increaseTo: { distribution: "choice", initial: 3, values: [2, 3, 4, 5, 6] } },
    constraints: [], search });
  const evaluate = (parameters, { id }) => {
    const values = panel.map(({ config, seed }) => {
      const log = simulate({ ...config, ...parameters }, seed, WEEK + DAY);
      return count(log, WEEK, WEEK + DAY) - .5 * (parameters.increaseTo + config.borrowed);
    });
    return { parameters, id, score: mean(values), values };
  };
  return searchCandidates({ search, seeds: { search: spec.seed } }, space, evaluate(space.baseline, { id: 0 }), evaluate);
}

// A matched experiment, not a comparison of unpaired posterior means.
export function equivalence(mixture, seed) {
  const alternatives = [...new Map(mixture.map(m => [canonical(m.config), m.config])).values()];
  const witnesses = [];
  const panel = Array.from({ length: 100 }, (_, i) => seedFor(seed, "equivalence", i));
  const outcomes = alternatives.map(config => panel.map(scenario => {
    const run = simulate({ ...config, increaseTo: 5 }, scenario, WEEK + DAY);
    return { before: digest(run.events.filter(e => e.at < WEEK)), deliveries: count(run, WEEK, WEEK + DAY),
      runnerHoursAvailable: DAY * (5 + config.borrowed) };
  }));
  for (const [i, a] of alternatives.entries()) for (const b of alternatives.slice(i + 1)) {
    if (a.service !== b.service || a.base + a.borrowed !== b.base + b.borrowed) continue;
    const left = outcomes[i], right = outcomes[alternatives.indexOf(b)];
    if (left.every((x, j) => x.before === right[j].before)) witnesses.push({ a, b, panel,
      deliveryDifferences: left.map((x, j) => x.deliveries - right[j].deliveries),
      availableHourDifference: left[0].runnerHoursAvailable - right[0].runnerHoursAvailable });
  }
  return witnesses;
}

// Cross configurations with independent demand scenarios and repeat the
// observation process inside each cell. Report the interaction, not just a sum.
export function uncertainty(mixture, spec) {
  const scenarios = Array.from({ length: 4 }, (_, i) => seedFor(spec.seed, "scenario", i));
  const rows = draws(mixture, 8, seedFor(spec.seed, "uncertainty")).map(({ config }) =>
    scenarios.map(seed => {
      const log = simulate(config, seed, WEEK + DAY);
      const values = [0, 1].map(j => count(observe(log, spec.lens, seedFor(seed, "measurement", j)), WEEK, WEEK + DAY));
      return { value: mean(values), observation: variance(values) };
    }));
  const means = rows.map(row => mean(row.map(x => x.value)));
  const scenarioMeans = scenarios.map((_, j) => mean(rows.map(row => row[j].value)));
  return { scenarios, parameter: variance(means), demandAndSimulation: variance(scenarioMeans),
    observation: mean(rows.flat().map(x => x.observation)),
    interaction: mean(rows.flatMap((row, i) => row.map((x, j) => (x.value - means[i] - scenarioMeans[j] + mean(means)) ** 2))) };
}
