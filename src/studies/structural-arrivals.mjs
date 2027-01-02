import { isDeepStrictEqual as same } from "node:util";
import { wasserstein } from "../../scripts/empirical/validation.mjs";
import { mean, nearestRank, pearson, quantile, ratio, sum, variance } from "../../scripts/policy/statistics.mjs";
import { random } from "../engine/util.js";
import { DAY, HOUR } from "../engine/playbooks/calendar.js";
import { calibrationPanels, development } from "./adoption-calibration.mjs";
import { adoptionCongestion } from "./adoption-congestion.mjs";
import { sha256Hex } from "./provenance.mjs";

// UTC opening counts by hour, base 36, Monday first. See structural-arrivals.md.
const history = {
  "cli/cli": [
    "000000000100102000000000 000000000100002110010000 000000000010001002000000 000000000000000001000000 000000000100000101110000 000000000000000000100000 000000000000000000000000",
    "000000000100001000001000 000000000001010001000000 002001000000000000110000 000100000000010000000000 000000010010001010000000 000000000000000000000000 000000000000000000000000",
    "000010000000003010000000 100000000000000001000800 000000000000000000000000 000000000000000000000070 001100000000002000021000 100000000000000000000000 000000000000000000000000",
  ],
  "expressjs/express": [
    "000000000000000000000000 000000000000000000010000 001000100000002001001100 000000000000000110200100 000000000003400000000000 000000100000010001000000 000000002000000000000000",
    "000000000100000001010000 000001000100000000000010 000100000000000000020000 000000000000000000000000 000000000000000000000000 000000001000000100000000 000000000110020000000001",
    "000000000000500000000000 000000000000000000000000 000000000000000000000000 000000000001000000000000 000000000000000000000000 000000000000000000000000 000000000100000000000000",
  ],
  "nodejs/node": [
    "010110010000012123011000 110110000200212101100000 000010021301131011102020 140100120022220001020010 110000020341121122110110 100001220000011110200000 700000200102100001000110",
    "000011000101001f01301000 210012001101270110112200 001020001100020012310010 200100002102100141011161 000101112000111200101000 002000010100011010000101 600010200001200001302000",
    "000000010010001100102000 002000110410000010000132 001100001242251021010002 200001100120110110100000 001101013220100100100200 000000000220100111001010 600001012210010102000000",
  ],
};
const decode = text => [...text.replaceAll(" ", "")].map(c => parseInt(c, 36));
const preference = ["replay", "renewal", "nhpp", "selfExciting"];

export function openingMetrics(hours) {
  if (!hours.length || hours.length % 24 || ![...hours].every(n => Number.isSafeInteger(n) && n >= 0))
    throw new Error("Expected complete days of nonnegative integer opening counts");
  const daily = Array.from({ length: hours.length / 24 }, (_, day) => sum(hours.slice(day * 24, day * 24 + 24)));
  const clock = Array(24).fill(0);
  hours.forEach((n, i) => { clock[i % 24] += n; });
  const times = hours.flatMap((n, i) => Array(n).fill(i));
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  const sd = Math.sqrt(variance(gaps)), avg = mean(gaps);
  const lag = n => pearson(hours.slice(n), hours.slice(0, -n));
  return { daily, clock, gapHours: gaps, volume: sum(daily), peakHour: Math.max(...hours), zeroDays: daily.filter(n => !n).length,
    lag1: lag(1), lag24: lag(24), medianGapHours: quantile(gaps, .5), p90GapHours: quantile(gaps, .9),
    tiedGapShare: ratio(gaps.filter(g => !g).length, gaps.length),
    weekendShare: daily.length === 7 ? ratio(sum(daily.slice(5)), sum(daily)) : null,
    burstiness: gaps.length < 2 ? null : ratio(sd - avg, sd + avg) };
}

// Keep exact task identities through both aggregations. A later revision is
// not another opening, and a task without a PR still contributes to intake.
export function openingTape(row) {
  const { demand, tasks, quality: { production }, labor: { window } } = row;
  const releases = new Map(demand.flatMap((batch, day) => batch.map(([id]) => [id, day])));
  const origins = new Map(tasks.assessments.map(a => [a.pull, a.target]));
  const hourly = Array.from({ length: demand.length * 24 }, () => []);
  const daily = demand.map(() => []);
  const opened = new Set();
  let sameDay = 0;
  for (const { pull, initialRequestedAt } of production.pulls.toSorted((a, b) => a.initialRequestedAt - b.initialRequestedAt)) {
    const task = origins.get(pull), released = releases.get(task);
    const elapsed = initialRequestedAt - window.sinceSeconds;
    if (released === undefined || opened.has(task) || !Number.isFinite(elapsed) ||
        elapsed < released * DAY || elapsed >= demand.length * DAY)
      throw new Error("Invalid submission origin or time");
    opened.add(task);
    const day = Math.floor(elapsed / DAY);
    if (day === released) sameDay++;
    hourly[Math.floor(elapsed / HOUR)].push([task, pull]);
    daily[day].push([task, pull]);
  }
  if (!same(hourly.flat(), daily.flat()) || origins.size !== opened.size ||
      origins.size !== tasks.assessments.length || releases.size !== demand.flat().length)
    throw new Error("Opening identity changed across resolutions");
  return { hours: hourly.map(h => h.length), workload: {
    demand: demand.map(d => d.length), submissions: daily.map(d => d.length),
    sameDay, carried: opened.size - sameDay, unsubmitted: releases.size - opened.size,
    taskDigest: sha256Hex(demand.flat()), openingDigest: sha256Hex(hourly.flat()),
    repairs: production.repairs, ciRetries: production.ciRetries,
  } };
}

function observe(rows) {
  const { arms } = calibrationPanels().specs.native;
  if (!Array.isArray(rows) || rows.length !== development.length * Object.keys(arms).length ||
      rows.some(r => !development.includes(r.seed) || !Object.hasOwn(arms, r.arm) ||
        !same(r.requested, arms[r.arm]) || r.labor?.window?.partialHistory !== false))
    throw new Error("Expected complete native development arrival panel");
  const observations = development.map(seed => {
    const block = rows.filter(r => r.seed === seed);
    if (new Set(block.map(r => r.arm)).size !== Object.keys(arms).length ||
        block.some(r => !same(r.inputs, block[0].inputs)))
      throw new Error(`Incomplete or unmatched native arrival panel ${seed}`);
    const { benchmarks } = adoptionCongestion(block);
    return { benchmarks, seed, ...openingTape(block.find(r => r.arm === "A")) };
  });
  const references = observations[0].benchmarks.filter(r => r.daily.length === 7);
  const native = observations.map(({ seed, hours, workload }) => ({ seed, workload, ...openingMetrics(hours) }));
  return { references, native };
}

function compare(sample, reference) {
  const dailyW1 = wasserstein(sample.daily, reference.daily);
  const burstinessDelta = [sample.burstiness, reference.burstiness].every(Number.isFinite)
    ? sample.burstiness - reference.burstiness : null;
  const volumePass = dailyW1 <= .25 * Math.max(1, mean(reference.daily));
  const burstinessPass = burstinessDelta === null ? null : Math.abs(burstinessDelta) <= .2;
  return { dailyW1, volumeDelta: sum(sample.daily) - sum(reference.daily), burstinessDelta,
    volumePass, burstinessPass, joint: burstinessPass === null ? null : volumePass && burstinessPass };
}

function poisson(rate, rng) {
  let n = 0;
  for (let elapsed = -Math.log(1 - rng()); elapsed < rate; elapsed -= Math.log(1 - rng())) n++;
  return n;
}

function fit(training) {
  if (!training.length || training.some(t => t.length !== 168))
    throw new Error("Expected complete training weeks");
  const weeks = training.map(openingMetrics);
  const hours = training.flat();
  const events = hours.flatMap((n, i) => n ? [i] : []);
  const gaps = events.slice(1).map((t, i) => t - events[i]);
  if (!gaps.length) throw new Error("Insufficient training opening hours");
  const batches = events.map(i => hours[i]);
  const residuals = gaps.flatMap(gap => Array.from({ length: gap }, (_, i) => i));
  const total = sum(hours);
  const clock = Array.from({ length: 24 }, (_, h) => sum(weeks.map(w => w.clock[h])) / total);
  const rates = Array.from({ length: 168 }, (_, i) =>
    mean(weeks.map(w => w.daily[Math.floor(i / 24)])) * clock[i % 24]);
  return { training, weeks, gaps, batches, residuals, rates, last: hours.at(-1) };
}

// Fixed-origin forecasts: later hours depend only on generated history.
export function forecastOpenings(training, seed) {
  return generate(fit(training), seed);
}

function generate({ training, gaps, batches, residuals, rates, last }, seed) {
  const rng = random(seed), pick = items => items[Math.floor(rng() * items.length)];
  const renewal = () => {
    const counts = Array(168).fill(0);
    for (let i = pick(residuals); i < counts.length; i += pick(gaps)) counts[i] = pick(batches);
    return counts;
  };
  const poissonPath = feedback => {
    let previous = last;
    return rates.map(rate => {
      previous = poisson((1 - feedback) * rate + feedback * previous, rng);
      return previous;
    });
  };
  const draws = fn => Array.from({ length: 256 }, fn);
  return { replay: training, renewal: draws(renewal), nhpp: draws(() => poissonPath(0)),
    selfExciting: draws(() => poissonPath(.35)) };
}

// Invert the empirical CDF: interpolation can exclude both observed replay paths.
function summary(values) {
  const defined = values.filter(v => v !== null).sort((a, b) => a - b);
  const missing = values.length - defined.length;
  return { mean: missing ? null : mean(values),
    p05: nearestRank(defined, .05), p95: nearestRank(defined, .95), missing };
}

// Check support of the observed prefix after forecasting. Never feed it into the draws.
function impossibleHours({ training, gaps, batches, rates, last }, test) {
  const first = { replay: null, renewal: null, nhpp: null, selfExciting: null };
  let matches = training, previous = null;
  const maxGap = Math.max(...gaps);
  test.forEach((count, hour) => {
    matches = matches.filter(path => path[hour] === count);
    if (!matches.length) first.replay ??= { hour, count, reason: "no matching training prefix" };
    // At the origin the residual lies in 0..maxGap-1; after an opening it is 1..maxGap.
    if (!count && hour - (previous ?? -1) >= maxGap)
      first.renewal ??= { hour, count, reason: "wait exceeds training support" };
    if (!count) return;
    if (!batches.includes(count))
      first.renewal ??= { hour, count, reason: "unseen batch size" };
    if (previous !== null && !gaps.includes(hour - previous))
      first.renewal ??= { hour, count, reason: "unseen occupied-hour gap" };
    if (!rates[hour]) {
      first.nhpp ??= { hour, count, reason: "zero calendar rate" };
      if (!(hour ? test[hour - 1] : last))
        first.selfExciting ??= { hour, count, reason: "zero calendar rate and no preceding openings" };
    }
    previous = hour;
  });
  return first;
}

function shareTV(a, b) {
  const n = sum(a), m = sum(b);
  return n && m ? sum(a.map((x, i) => Math.abs(x / n - b[i] / m))) / 2 : null;
}

const outside = (observed, { p05, p95 }) => observed === null || p05 === null ? null : observed < p05 || observed > p95;

function evaluate(paths, target, impossible) {
  const samples = paths.map(h => openingMetrics(h.slice(0, target.daily.length * 24)));
  const scores = samples.map(sample => compare(sample, target));
  const daily = target.daily.map((_, i) => summary(samples.map(s => s.daily[i])));
  const metric = k => summary(samples.map(s => s[k]));
  const summaries = { volume: metric("volume"), burstiness: metric("burstiness"), zeroDays: metric("zeroDays"),
    peakHour: metric("peakHour"), lag1: metric("lag1"), lag24: metric("lag24"), medianGapHours: metric("medianGapHours"),
    p90GapHours: metric("p90GapHours"), tiedGapShare: metric("tiedGapShare"), weekendShare: metric("weekendShare") };
  const outsideBand = Object.fromEntries(Object.entries(summaries).map(([k, band]) => [k, outside(target[k], band)]));
  return { paths: paths.length, daily, ...summaries, falsifiers: { impossible, outsideBand },
    coveredDays: daily.filter((d, i) => outside(target.daily[i], d) === false).length,
    dailyMAE: mean(daily.map((d, i) => Math.abs(d.mean - target.daily[i]))),
    gapW1Hours: summary(samples.map(s => wasserstein(s.gapHours, target.gapHours))),
    clockTV: summary(samples.map(s => shareTV(s.clock, target.clock))),
    weekdayTV: summary(samples.map(s => shareTV(s.daily, target.daily))),
    dailyW1: summary(scores.map(s => s.dailyW1)), burstinessDelta: summary(scores.map(s => s.burstinessDelta)),
    volumePass: scores.filter(s => s.volumePass).length, burstinessPass: scores.filter(s => s.burstinessPass).length,
    joint: scores.filter(s => s.joint).length, missing: scores.filter(s => s.joint === null).length };
}

export function arrivals(rows) {
  const { native, references } = observe(rows);
  const aligned = [];
  const folds = references.map(({ repo, daily }) => {
    const fitted = fit(history[repo].slice(0, 2).map(decode));
    const paths = generate(fitted, repo);
    const test = decode(history[repo][2]);
    aligned.push({ repo, paths, test });
    if (!same(openingMetrics(test).daily, daily)) throw new Error("Unmatched public forecast window");
    const windows = [4, 7].map(days => {
      const prefix = test.slice(0, days * 24);
      const target = openingMetrics(prefix);
      const impossible = impossibleHours(fitted, prefix);
      return { days, target, native: days === 4 ? native.map(s => ({ seed: s.seed, ...compare(s, target) })) : null,
        models: Object.fromEntries(Object.entries(paths).map(([name, samples]) => [name, evaluate(samples, target, impossible[name])])) };
    });
    return { repo, training: fitted.weeks, windows };
  });
  const correlations = aligned.flatMap((a, i) => aligned.slice(i + 1).map(b => {
    const observed = pearson(a.test, b.test);
    const predicted = Object.fromEntries(preference.map(k => {
      const band = summary(a.paths[k].map((p, j) => pearson(p, b.paths[k][j])));
      return [k, { ...band, outsideBand: outside(observed, band) }];
    }));
    return { repositories: [a.repo, b.repo], observed, predicted };
  }));
  const failedWeeks = Object.fromEntries(preference.map(k => [k, folds.filter(f => {
    const m = f.windows.find(w => w.days === 7).models[k];
    return m.joint <= m.paths / 2;
  }).map(f => f.repo)]));
  const survivors = preference.filter(k => !failedWeeks[k].length);
  const developmentCandidate = survivors[0] ?? null;
  return { protocol: "structural-arrivals/v1", status: "abstain", split: "spent time pseudo-holdout",
    correlations, survivors, developmentCandidate,
    decision: { rule: "Strict majority of all paths jointly pass in every spent repository-week",
      preference: [...preference], failedWeeks, simplestSurvivor: developmentCandidate },
    source: "spec/empirical/structural-arrivals.md", training: "[2026-10-19,2026-11-02) UTC",
    forecast: "[2026-11-02,2026-11-09) UTC", resolution: "hour", selfExcitationAssumption: .35,
    nativeArm: "A", native, folds,
    limitations: "Within-hour ordering and causal excitation unidentified. Native horizon four days only. No downstream queue or policy estimate." };
}
