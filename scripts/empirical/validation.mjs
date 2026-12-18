import { bootstrap, describe, distance, pearson, sum } from "../policy/statistics.mjs";

const daily = ["issues", "pulls", "merges", "backlog"];
const metrics = [...daily, "latency", "contributions", "collaboration"];
const thresholds = Object.freeze({
  wassersteinFraction: .25, ks: .2, correlation: .3, lag1: .3, burstiness: .2, hhi: .1,
});

function continuous(a, b) {
  const result = distance(a, b);
  if (!("wasserstein" in result)) throw Error("Expected numeric distributions");
  return result;
}

export function wasserstein(a, b) {
  return continuous(a, b).wasserstein;
}

function columns(sample) {
  return Object.fromEntries(metrics.map(key => {
    const values = daily.includes(key) ? sample.daily.map(day => day[key]) : sample[key];
    for (const value of values) {
      if (!Number.isFinite(value) || value < 0) throw new TypeError(`Invalid ${key} observation`);
    }
    return [key, values];
  }));
}

function meanInterval(xs, blockSize) {
  if (blockSize === 1) return bootstrap(xs, 42);
  // Keep adjacent days together; weight the final partial block by its actual length.
  const blocks = [];
  for (let i = 0; i < xs.length; i += blockSize) {
    const block = xs.slice(i, i + blockSize);
    blocks.push({ total: sum(block), n: block.length });
  }
  return bootstrap(blocks, 42, 1000, .05, sample => {
    let total = 0, n = 0;
    for (const block of sample) {
      total += block.total;
      n += block.n;
    }
    return total / n;
  });
}

function summary(xs, isDaily) {
  const { count, mean, sd, q1, median, q3, p95 } = describe(xs);
  const blockSize = isDaily ? Math.max(1, Math.min(7, Math.floor(Math.sqrt(count)))) : 1;
  return { count, mean, mean95: meanInterval(xs, blockSize), blockSize, sd, q1, median, q3, p95 };
}

function matrix(series) {
  return daily.map(x => daily.map(y => pearson(series[x], series[y])));
}

function temporal(xs, { mean, sd }) {
  return {
    lag1: pearson(xs.slice(1), xs.slice(0, -1)),
    burstiness: sd !== null && sd + mean > 0 ? (sd - mean) / (sd + mean) : null,
  };
}

function hhi(counts) {
  const total = sum(counts);
  return total ? sum(counts.map(n => (n / total) ** 2)) : null;
}

export function validate(observed, simulated) {
  const a = columns(observed), b = columns(simulated);
  const failures = [], unavailable = [];
  function check(name, value, limit) {
    if (value === null) unavailable.push(name);
    else if (value - limit > Number.EPSILON * Math.max(1, limit)) {
      failures.push(`${name}: ${value} exceeds ${limit}`);
    }
  }
  function compare(name, x, y, limit) {
    check(name, x === null || y === null ? null : Math.abs(x - y), limit);
  }

  const distributions = {}, time = {};
  for (const key of metrics) {
    const isDaily = daily.includes(key);
    const x = summary(a[key], isDaily), y = summary(b[key], isDaily);
    const { reference, current, ks, wasserstein } = continuous(a[key], b[key]);
    // One count (or one hour) floors the scale for sparse observed samples.
    const limit = x.count ? thresholds.wassersteinFraction * Math.max(1, x.mean) : null;
    distributions[key] = { observed: x, simulated: y, ks, wasserstein, wassersteinLimit: limit,
      histogram: { edges: reference.edges, observed: reference.counts, simulated: current.counts } };
    check(`${key}.wasserstein`, wasserstein, limit);
    check(`${key}.ks`, ks, thresholds.ks);
    if (!x.mean95 || !y.mean95) unavailable.push(`${key}.mean95`);
    if (isDaily) {
      const left = temporal(a[key], x), right = temporal(b[key], y);
      time[key] = { observed: left, simulated: right };
      for (const stat of ["lag1", "burstiness"]) {
        compare(`${key}.${stat}`, left[stat], right[stat], thresholds[stat]);
      }
    }
  }
  const correlation = { keys: [...daily], observed: matrix(a), simulated: matrix(b) };
  for (let i = 0; i < daily.length; i++) {
    for (let j = 0; j < i; j++) {
      compare(`correlation.${daily[i]}.${daily[j]}`, correlation.observed[i][j],
        correlation.simulated[i][j], thresholds.correlation);
    }
  }
  const concentration = { observed: hhi(a.contributions), simulated: hhi(b.contributions) };
  compare("contributions.hhi", concentration.observed, concentration.simulated, thresholds.hhi);
  return {
    failures, unavailable, thresholds,
    diagnostics: { distributions, correlation, temporal: time, concentration },
    interpretation: "Practical discrepancy limits, not hypothesis tests or proof of validity. " +
      "Missing or undefined comparisons are unavailable. Mean intervals are descriptive 95% bootstrap " +
      "percentiles (1000 draws, non-overlapping blocks for days, independent units otherwise).",
  };
}
