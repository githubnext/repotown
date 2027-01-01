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
export const EVENT_IDENTITY_PROTOCOL = "source-event-id-v1";
const isFingerprint = value => typeof value === "string" && /^[a-f\d]{64}$/.test(value);
const record = (keys, f) => Object.fromEntries(keys.map(k => [k, f(k)]));
const splitFields = { team: "team", repository: "repo", enterprise: "enterprise", regime: "regime" };
const count = (log, from, to, type = "complete") => log.events.filter(e => e.type === type && e.at >= from && e.at < to).length;

function provenanceIds(source, rows) {
  if (typeof source?.provenanceNamespace !== "string" || !source.provenanceNamespace.trim() ||
      source.provenanceNamespace !== source.provenanceNamespace.trim())
    throw new Error("Event identity requires a nonempty, trimmed provenanceNamespace on every partition");
  if (!Array.isArray(rows) || !rows.length || rows.some(row =>
    typeof row?.id !== "string" || !row.id || row.id !== row.id.trim()))
    throw new Error("Event identity requires nonempty rows with stable record IDs");
  const ids = rows.map(row => row.id);
  if (new Set(ids).size !== ids.length) throw new Error("Event identity requires unique record IDs per partition");
  return new Set(ids.map(id => digest([source.provenanceNamespace, id])));
}

function partitionKey(source, rows, log, identity) {
  return identity ? digest([...provenanceIds(source, rows)].sort()) : partitionId(log);
}

const overlap = (left, right) => [...left].filter(id => right.has(id));

function lineageIntegrity(identity, fingerprints, partitionFingerprints) {
  return { version: 1, records: fingerprints.length, partitions: partitionFingerprints.length,
    fingerprint: digest({ identity, fingerprints: [...fingerprints].sort(),
      partitionFingerprints: [...partitionFingerprints].sort() }) };
}

function validateLineageHistory(history) {
  if (history?.identity !== EVENT_IDENTITY_PROTOCOL ||
      [history.fingerprints, history.partitionFingerprints].some(values =>
        !Array.isArray(values) || !values.length || values.some(value => !isFingerprint(value)) ||
        new Set(values).size !== values.length))
    throw new Error("The --used artifact lacks complete event identity provenance or whole-partition fingerprints");
  const expected = lineageIntegrity(history.identity, history.fingerprints, history.partitionFingerprints);
  if (!history.integrity || digest(history.integrity) !== digest(expected))
    throw new Error("The --used artifact has missing or inconsistent lineage integrity; regenerate the full artifact");
}

function lineageHistory(plan) {
  const history = { identity: plan.eventIdentity, fingerprints: plan.provenanceFingerprints,
    partitionFingerprints: plan.partitionFingerprints, integrity: plan.lineageIntegrity };
  validateLineageHistory(history);
  return history;
}

export function partitions(data, used = [], usedProvenance = null) {
  const { calibration, holdouts = [], intervention } = data;
  if (data.version !== 1 || !calibration.length) throw new Error("Missing calibration observations");
  const { start, end } = calibration[0];
  const ids = new Set(used);
  const identity = data.design?.eventIdentity ?? null;
  if (identity !== null && identity !== EVENT_IDENTITY_PROTOCOL) throw new Error("Unsupported event identity protocol");
  if (identity && (used.length || usedProvenance !== null)) validateLineageHistory(usedProvenance);
  const previousProvenance = new Set(usedProvenance?.fingerprints ?? []);
  const calibrationProvenance = new Set();
  const allProvenance = new Set(previousProvenance);
  const allPartitionFingerprints = new Set(usedProvenance?.partitionFingerprints ?? []);
  const contamination = [];
  function register(log) {
    const id = partitionKey(log, log.events, log, identity);
    if (ids.has(id)) throw new Error("Repeated calibration or confirmation data");
    ids.add(id);
    return id;
  }
  const training = calibration.map(log => {
    if (log.start !== start || log.end !== end) throw new Error("Unmatched training windows");
    if (identity && !Array.isArray(log.events)) throw new Error("Event identity requires raw event logs");
    if (log.events?.some(e => e.at < start || e.at >= end || data.design?.excludeTeam &&
        (!e.team || e.team === data.design.excludeTeam)))
      throw new Error("Training contains protected rows");
    const id = register(log);
    if (identity) {
      const current = provenanceIds(log, log.events);
      if (overlap(current, allProvenance).length)
        throw new Error("Overlapping calibration or previously registered provenance IDs");
      for (const fingerprint of current) {
        allProvenance.add(fingerprint);
        calibrationProvenance.add(fingerprint);
      }
    }
    return id;
  });
  const candidates = holdouts.map(row => ({ ...row, id: partitionKey(row.log, row.log.events, row.log, identity),
    provenance: identity ? provenanceIds(row.log, row.log.events) : new Set() }));
  const counts = group(candidates, row => row.id, rows => rows.length);
  const interventionId = intervention ? partitionKey(intervention, intervention.units,
    { events: intervention.units }, identity) : null;
  const interventionProvenance = identity && intervention ? provenanceIds(intervention, intervention.units) : new Set();
  const sharedHoldoutProvenance = candidates.map(() => new Set());
  const holdoutOwners = new Map();
  for (const [index, candidate] of candidates.entries()) for (const fingerprint of candidate.provenance) {
    const owners = holdoutOwners.get(fingerprint) ?? [];
    owners.push(index);
    holdoutOwners.set(fingerprint, owners);
  }
  for (const [fingerprint, owners] of holdoutOwners)
    if (owners.length > 1) for (const index of owners) sharedHoldoutProvenance[index].add(fingerprint);
  const validation = [];
  const validHoldoutProvenance = new Set();
  for (const [index, { role, log, population, id, provenance }] of candidates.entries()) {
    if (role !== "future" && !Object.hasOwn(splitFields, role)) throw new Error("Unknown holdout role");
    const copies = counts[id];
    const shared = new Set([...overlap(provenance, previousProvenance), ...overlap(provenance, calibrationProvenance),
      ...overlap(provenance, interventionProvenance), ...sharedHoldoutProvenance[index]]);
    if (ids.has(id) || copies > 1 || id === interventionId || shared.size) {
      const reason = ids.has(id) ? "Previously registered calibration or confirmation data" :
        copies > 1 ? "Duplicate holdout fingerprints" : id === interventionId ?
          "Fingerprint also assigned to the intervention" :
          overlap(provenance, previousProvenance).length ? "Shared provenance IDs with previously registered data" :
            overlap(provenance, calibrationProvenance).length ? "Shared provenance IDs with calibration data" :
              sharedHoldoutProvenance[index].size ? "Shared provenance IDs with another holdout" :
                "Shared provenance IDs with the intervention";
      contamination.push({ role, id, reason, copies, ...(shared.size ? { sharedRecords: shared.size } : {}) });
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
    for (const fingerprint of provenance) validHoldoutProvenance.add(fingerprint);
  }
  if (intervention && intervention.units.some(u => u.exposure !== null &&
      intervention.origin + intervention.period * u.exposure < end)) throw new Error("Post-treatment calibration");
  let retainedIntervention = null;
  if (intervention) {
    const shared = new Set([...overlap(interventionProvenance, previousProvenance),
      ...overlap(interventionProvenance, calibrationProvenance), ...overlap(interventionProvenance, validHoldoutProvenance)]);
    if (ids.has(interventionId) || shared.size) {
      const reason = ids.has(interventionId) ? "Previously registered calibration or confirmation data" :
        overlap(interventionProvenance, previousProvenance).length ? "Shared provenance IDs with previously registered data" :
          overlap(interventionProvenance, calibrationProvenance).length ? "Shared provenance IDs with calibration data" :
            "Shared provenance IDs with a holdout";
      contamination.push({ role: "intervention", id: interventionId, reason, copies: 1,
        ...(shared.size ? { sharedRecords: shared.size } : {}) });
    }
    else {
      ids.add(interventionId);
      retainedIntervention = interventionId;
    }
  }
  for (const candidate of candidates) for (const fingerprint of candidate.provenance) allProvenance.add(fingerprint);
  for (const fingerprint of interventionProvenance) allProvenance.add(fingerprint);
  if (identity) {
    for (const log of calibration) allPartitionFingerprints.add(partitionId(log));
    for (const row of holdouts) allPartitionFingerprints.add(partitionId(row.log));
    if (intervention) allPartitionFingerprints.add(partitionId({ events: intervention.units }));
  }
  return freeze({ start, end, training, validation, intervention: retainedIntervention,
    ...(identity && { eventIdentity: identity, provenanceFingerprints: [...allProvenance].sort(),
      partitionFingerprints: [...allPartitionFingerprints].sort(),
      lineageIntegrity: lineageIntegrity(identity, [...allProvenance], [...allPartitionFingerprints]) }),
    ...(contamination.length ? { contamination } : {}),
    protectedPatterns: Object.keys(patterns).filter(k => patterns[k].role === "validation") });
}

export function holdoutsForPlan(data, plan) {
  const allowed = new Set(plan.validation.map(row => row.id));
  return (data.holdouts ?? []).filter(row => allowed.has(partitionKey(row.log, row.log.events, row.log, plan.eventIdentity)));
}

export function usedPartitionIds(plan, identity = null) {
  if (plan.eventIdentity && identity === null) return usedWholePartitionFingerprints(plan);
  if (identity && plan.eventIdentity !== identity)
    throw new Error("The --used artifact lacks compatible event identity provenance");
  if (plan.eventIdentity) lineageHistory(plan);
  return [...new Set([...plan.training, ...plan.validation.map(row => row.id), plan.intervention,
    ...(plan.contamination ?? []).map(row => row.id)].filter(Boolean))];
}

export function usedWholePartitionFingerprints(plan) {
  if (plan.eventIdentity) {
    return [...lineageHistory(plan).partitionFingerprints];
  }
  return usedPartitionIds(plan);
}

export function usedProvenanceFingerprints(plan, identity) {
  if (plan.eventIdentity !== identity)
    throw new Error("The --used artifact lacks compatible event identity provenance");
  return [...lineageHistory(plan).fingerprints];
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
