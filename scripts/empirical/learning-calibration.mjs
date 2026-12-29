import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { centralization } from "../../src/engine/centralization.js";
import { group, mean, ratio, sum } from "../../src/engine/experiment-statistics.js";
import { calibrate } from "./calibration.mjs";
import { ownershipTargets } from "./ownership.mjs";
import { asOf } from "./receipts.mjs";
import { reconstruct, residual } from "./reconstruction.mjs";

const average = rows => mean(rows.map(r => r.elapsed));
const repeat = r => r.repeat;
const first = r => !r.repeat;
const contrast = rows => {
  const a = average(rows.filter(first)), b = average(rows.filter(repeat));
  return a == null || b == null ? null : b - a;
};

// Compare within the same repository, intake severity and family. Unmatched
// strata are evidence about selection, not zero-hour improvements.
function balance(rows, byMaintainer = false) {
  const measured = rows.filter(r => r.diagnosis && r.family);
  const strata = group(measured.filter(r => r.priority != null && (!byMaintainer || r.diagnosis.maintainer)),
    r => JSON.stringify([r.repo, r.priority, r.family, byMaintainer && r.diagnosis.maintainer]),
    cases => ({ n: cases.length, delta: contrast(cases) }));
  const common = Object.values(strata).filter(s => s.delta != null);
  const matched = sum(common.map(s => s.n));
  return { naiveHours: contrast(measured), matchedHours: ratio(sum(common.map(s => s.delta * s.n)), matched),
    matched, unmatched: measured.length - matched };
}

// Restrict comparisons to adjudicated changes. No raw patch text, actor IDs
// or symptom strings are included in the published diagnostics.
function historyChecks(rows, known, items) {
  const transfers = [], similarities = [], previous = new Map(), counters = new Map();
  const encounters = [], deployment = new Set(), labor = new Map();
  for (const row of rows) {
    const d = row.diagnosis;
    if (d.maintainer) labor.set(d.maintainer, (labor.get(d.maintainer) ?? 0) + 1);
    if (d.workerRelease) deployment.add(d.workerRelease);
    if (d.source && items[d.source].repo !== row.repo) transfers.push(d.at - known.get(d.source).at);
    if (!row.family) continue;
    const n = counters.get(row.family) ?? 0;
    counters.set(row.family, n + 1);
    const group = encounters[n] ??= { n: 0, elapsed: 0, hours: 0 };
    group.n++;
    group.elapsed += row.elapsed;
    group.hours += d.hours;
    const prior = previous.get(row.family);
    if (prior?.edits && d.edits && prior.at < items[d.id].created) {
      const union = new Set([...prior.edits, ...d.edits]);
      similarities.push((prior.edits.length + d.edits.length - union.size) / union.size);
    }
    previous.set(row.family, d);
  }
  const complete = key => rows.length && rows.every(r => Object.hasOwn(r.diagnosis, key));
  return { encounters: encounters.map(({ n, elapsed, hours }) => ({ n, elapsed: elapsed / n, hours: hours / n })),
    sameMaintainer: balance(rows, true), transferHours: mean(transfers), observedTransfers: transfers.length,
    editSimilarity: mean(similarities), comparedChanges: similarities.length,
    concentration: complete("maintainer") ? sum([...labor.values()].map(n => (n / rows.length) ** 2)) : null,
    workerVersions: complete("workerRelease") ? deployment.size : null };
}

export function learningTargets({ store, diagnoses }, { start, end, repositories, ownership = undefined }) {
  assert(Number.isFinite(start) && end > start && repositories.length &&
    new Set(repositories).size === repositories.length, "Invalid observation window");
  const repos = new Set(repositories);
  const prefix = asOf({ ...store, events: store.events.filter(e => repos.has(e.repo)) }, end);
  const state = reconstruct(prefix);
  const known = new Map();
  for (const d of diagnoses) {
    if (state.items[d.id]?.kind !== "incident") continue;
    assert(Number.isFinite(d.observedAt), "Missing diagnosis receipt time");
    if (d.observedAt >= end) continue;
    assert(Number.isFinite(d.at) && d.at <= d.observedAt && Number.isFinite(d.hours) && d.hours >= 0 &&
      !known.has(d.id), "Invalid or duplicate diagnosis");
    if ("maintainer" in d) assert(typeof d.maintainer === "string" && d.maintainer.length, "Invalid maintainer");
    if ("workerRelease" in d) assert(d.workerRelease === null || typeof d.workerRelease === "string" &&
      d.workerRelease.length, "Invalid worker release");
    if ("edits" in d) assert(Array.isArray(d.edits) && d.edits.length && d.edits.every(e => typeof e === "string" && e) &&
      new Set(d.edits).size === d.edits.length, "Expected distinct opaque edit IDs");
    known.set(d.id, d);
  }
  const arrivals = prefix.events.filter(e => e.type === "arrive" && e.objects[0].kind === "incident");
  const seen = new Map(), rows = [], lifetimes = [];
  let carryIn = 0;
  for (const e of arrivals) {
    const item = state.items[e.objects[0].id], diagnosis = known.get(item.id);
    const family = e.labels?.length === 1 ? e.labels[0] : null;
    const prior = seen.get(family);
    if (family && prior == null) seen.set(family, item.created);
    if (diagnosis) assert(diagnosis.at > item.created && (item.ended == null || diagnosis.at <= item.ended),
      "Diagnosis outside incident lifetime");
    const exit = diagnosis?.at ?? item.ended ?? end;
    if (exit < start) continue;
    lifetimes.push({ entry: Math.max(0, start - item.created), exit: exit - item.created,
      cause: diagnosis ? "diagnosis" : item.phase === "abandon" ? "abandon" : null });
    if (item.created < start) { carryIn++; continue; }
    rows.push({ repo: item.repo, priority: e.priority, family, repeat: prior < item.created,
      elapsed: exit - item.created, diagnosis });
  }
  const complete = repositories.filter(repo => prefix.coverage.some(c => c.repo === repo && c.start <= start &&
    c.end >= end && c.status === "complete" && c.types.includes("arrive")));
  const measured = rows.filter(r => r.diagnosis);
  const tagged = measured.filter(r => r.family);
  const applications = measured.filter(r => r.diagnosis.source != null);
  let transfers = 0;
  for (const { diagnosis: d, repo } of applications) {
    const source = state.items[d.source];
    assert(source && known.get(d.source)?.at < d.at && known.get(d.source).observedAt <= d.at,
      "Missing or future source diagnosis");
    if (source.repo !== repo) transfers++;
  }
  const checks = historyChecks(measured, known, state.items);
  const targets = {};
  if (complete.length === repositories.length && !state.conflicts.length && !state.anomalies.length && rows.length) {
    for (const [key, predicate] of Object.entries({ firstDiagnosis: first, subsequentDiagnosis: repeat })) {
      const hours = average(tagged.filter(predicate));
      if (hours != null) targets[key] = hours;
    }
    if (measured.length === rows.length && !carryIn) {
      targets.investigations = measured.length;
      targets.investigationHours = sum(measured.map(r => r.diagnosis.hours));
      if (checks.concentration != null) targets.concentration = checks.concentration;
      if (checks.workerVersions != null) targets.workerVersions = checks.workerVersions;
      if (measured.every(r => Object.hasOwn(r.diagnosis, "source"))) {
        targets.applications = applications.length;
        targets.transfers = transfers;
        if (tagged.length === measured.length)
          targets.duplicateHours = sum(tagged.filter(r => r.repeat && !r.diagnosis.source).map(r => r.diagnosis.hours));
        if (applications.every(r => typeof r.diagnosis.correct === "boolean")) {
          targets.incorrect = applications.filter(r => !r.diagnosis.correct).length;
          targets.validatedApplications = applications.length - targets.incorrect;
        }
      }
    }
  }
  if (ownership) {
    assert(ownership.start === start && ownership.observedAt < end && ownership.observedAt >= start &&
      !ownership.repositories, "Expected an aligned as-of ownership summary");
    Object.assign(targets, ownershipTargets(ownership));
  }
  return { targets, selection: { repositories: repositories.length, covered: complete.length,
    arrivals: rows.length, diagnosed: measured.length, unclassified: rows.filter(r => !r.family).length,
    unknownReuse: measured.filter(r => !Object.hasOwn(r.diagnosis, "source")).length,
    repeatShare: ratio(rows.filter(r => r.family && r.repeat).length, rows.filter(r => r.family).length),
    carryIn, conflicts: state.conflicts.length, anomalies: state.anomalies.length },
    timeToDiagnosis: residual(lifetimes, 0), confounding: balance(rows), checks };
}

function predict(settings, parameters, { seeds, months, repositories }, metrics) {
  const samples = seeds.map(seed => {
    const sim = centralization(seed, { ...settings, repositories: repositories.length,
      learning: { ...settings.learning, ...parameters } });
    for (let i = 0; i < months; i++) sim.step();
    const versions = sim.inspect().graph.filter(a => a.version);
    return { ...sim.read(), skewRate: mean(versions.map(a => Number(a.version < a.latest))),
      multiVersionLag: mean(versions.map(a => Number(a.latest - a.version >= 2))) };
  });
  return Object.fromEntries(metrics.map(key => {
    const values = samples.map(s => s[key]);
    return [key, values.every(n => Number.isFinite(n) && n >= 0) ? mean(values) : null];
  }));
}

const loss = (targets, prediction) => Object.fromEntries(Object.entries(targets).map(([key, actual]) => {
  const value = prediction[key];
  return [key, value == null ? 1 : Math.abs(actual - value) / Math.max(1, actual, value)];
}));

export function fitLearning(panel) {
  const { training, holdouts, settings, bounds, trials } = panel;
  assert(holdouts.length, "Missing holdout");
  assert(Object.keys(bounds).every(k => ["recurrence", "transfer", "quality", "turnover", "misleading",
    "evolution", "halfLife"].includes(k)), "Calibrate uncertain mechanisms, not policy choices");
  const windows = [], used = new Set();
  for (const w of [training, ...holdouts]) {
    assert(Number.isInteger(w.months) && w.months >= 1 && w.months <= 36 &&
      w.end - w.start === Math.floor(w.months * 13 / 3) * 168, "Expected whole 4-4-5 fiscal months");
    assert(w.seeds.length && w.seeds.every(seed => Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff));
    for (const seed of w.seeds) {
      assert(!used.has(seed), "Repeated simulation seed");
      used.add(seed);
    }
    for (const prior of windows) assert(w.start >= prior.end || w.end <= prior.start ||
      w.repositories.every(r => !prior.repositories.includes(r)), "Overlapping observation panels");
    if (w !== training) assert(w.end >= training.end && w.months === training.months &&
      w.repositories.length === training.repositories.length, "Unmatched training and holdout windows");
    windows.push(w);
  }
  const historical = learningTargets(panel, training);
  const keys = Object.keys(historical.targets);
  assert(keys.some(k => ["firstDiagnosis", "subsequentDiagnosis", "investigations"].includes(k)),
    "No usable learning targets; check coverage and attribution");
  const fit = calibrate({ seed: "learning", bounds, trials, evaluate: p =>
    loss(historical.targets, predict(settings, p, training, keys)) });
  // Commit predictions for every panel before opening any evaluation receipts.
  const forecasts = holdouts.map(w => predict(settings, fit.parameters, w, keys));
  const evaluation = holdouts.map((w, i) => {
    const observed = learningTargets(panel, w);
    const common = Object.fromEntries(keys.filter(k => k in observed.targets).map(k => [k, observed.targets[k]]));
    return { observed, prediction: forecasts[i], error: loss(common, forecasts[i]),
      persistenceError: loss(common, historical.targets), missing: keys.filter(k => !(k in common)) };
  });
  return { historical, fit, evaluation };
}

if (import.meta.main) {
  const file = process.argv[2];
  const input = JSON.parse(readFileSync(file === "-" ? 0 : file, "utf8"));
  console.log(JSON.stringify(fitLearning(input), null, 2));
}
