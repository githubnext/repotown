import { readFileSync } from "node:fs";
import cohort from "../spec/empirical/cohort.json" with { type: "json" };
import { ratio, sum } from "./policy/statistics.mjs";

// Marginal counts only. A zero denominator is unavailable, not a fast response.
const frequencies = ["reviewers", "participants", "comments", "rounds", "revisions", "reopens"];
const widths = {
  ...Object.fromEntries(frequencies.map(k => [k, 4])),
  reviewMinutes: 3, responseMinutes: 3, outcome: 3,
};

function reviews({ collaboration, latency }) {
  const reviewers = [0, 0, 0, 0], reviewMinutes = [0, 0, 0];
  for (const n of collaboration) reviewers[Math.min(3, n)]++;
  for (const hours of latency) reviewMinutes[hours * 60 < 5 ? 0 : hours < 1 ? 1 : 2]++;
  return { reviewers, reviewMinutes };
}

export function frozenWindows() {
  return cohort.windows.map(({ split, start, end, coverage, ...sample }) => {
    const { merged = 0, closed = 0, censored = 0 } = coverage.pulls.outcomes;
    return { split, start, end, counts: { ...reviews(sample), outcome: [merged, closed, censored] } };
  });
}

async function town() {
  const { simulate } = await import("./empirical/benchmark.mjs");
  const samples = ["test-a", "test-b", "test-c"].map(seed => simulate(seed, {}));
  const daily = samples.flatMap(s => s.daily);
  const merged = sum(daily.map(d => d.merges)), open = sum(samples.map(s => s.daily.at(-1).backlog));
  return {
    ...reviews({ collaboration: samples.flatMap(s => s.collaboration), latency: samples.flatMap(s => s.latency) }),
    outcome: [merged, sum(daily.map(d => d.pulls)) - merged - open, open],
  };
}

function record(value, fields) {
  if (!value || typeof value !== "object" || Array.isArray(value) || !Object.keys(value).length ||
      Object.keys(value).some(k => !fields.includes(k))) throw Error("Expected aggregate fields only");
}

function checkCounts(counts) {
  record(counts, Object.keys(widths));
  for (const [key, bins] of Object.entries(counts)) {
    if (!Array.isArray(bins) || bins.length !== widths[key] ||
        bins.some(x => !Number.isSafeInteger(x) || x < 0) || !Number.isSafeInteger(sum(bins))) {
      throw Error(`Invalid ${key} histogram`);
    }
  }
}

function checkWindow(window) {
  record(window, ["split", "start", "end", "counts"]);
  const { split, start, end, counts } = window;
  const date = s => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
  if (!["training", "validation"].includes(split) || !date(start) || !date(end) || start >= end) {
    throw Error("Expected a split and a positive UTC window");
  }
  checkCounts(counts);
}

function pool(rows, key) {
  return Array.from({ length: widths[key] }, (_, i) => sum(rows.map(r => r.counts[key]?.[i] ?? 0)));
}

function shares(bins) {
  const n = sum(bins);
  return n ? bins.map(x => x / n) : null;
}

// A minimal count model, not the NPC simulator. The 3+ bin contributes
// a successful second continuation, not a subsequent stop.
function fit(bins) {
  const [zero, one, two, more] = bins;
  const active = one + two + more;
  const start = ratio(active, zero + active);
  const repeat = ratio(two + 2 * more, active + two + more);
  const tied = ratio(active + two + 2 * more, sum(bins) + active + two + more);
  function distribution(p, q) {
    if (p === null) return null;
    if (p === 0) return [1, 0, 0, 0];
    return [1 - p, p * (1 - q), p * q * (1 - q), p * q ** 2];
  }
  return {
    start, repeat,
    hurdle: distribution(start, repeat),
    tied: distribution(tied, tied),
    noRepeat: distribution(start, 0),
  };
}

function discrepancy(actual, forecast) {
  if (!actual || !forecast) return null;
  return sum(actual.map((p, i) => Math.abs(p - forecast[i]))) / 2;
}

/** @param {unknown} [windows] Untrusted aggregate JSON, validated before use. */
export function evaluate(windows = frozenWindows(), synthetic = []) {
  if (!Array.isArray(windows)) throw Error("Expected aggregate windows");
  windows.forEach(checkWindow);
  synthetic.forEach(checkCounts);
  const train = windows.filter(w => w.split === "training");
  const test = windows.filter(w => w.split === "validation");
  const cutoff = train.map(w => w.end).sort().at(-1);
  if (!cutoff || !test.length || test.some(w => w.start < cutoff)) {
    throw Error("Require training strictly before validation");
  }
  const results = {};
  for (const key of Object.keys(widths)) {
    if (!windows.some(w => w.counts[key])) continue;
    const bins = pool(train, key);
    const baseline = shares(bins);
    const model = frequencies.includes(key) ? fit(bins) : null;
    const omit = train.map(w => bins.map((n, i) => n - (w.counts[key]?.[i] ?? 0)));
    results[key] = {
      training: bins, baseline, model,
      validation: test.map(w => {
        const counts = w.counts[key] ?? null;
        const observed = counts && shares(counts);
        const score = prediction => discrepancy(observed, prediction);
        return {
          counts, baseline: score(baseline),
          ...(model && {
            hurdle: score(model.hurdle), tied: score(model.tied), noRepeat: score(model.noRepeat),
            omitHurdle: omit.map(b => score(fit(b).hurdle)),
          }),
          omitBaseline: omit.map(b => score(shares(b))),
          synthetic: synthetic.map(arm => score(arm[key] ? shares(arm[key]) : null)),
        };
      }),
    };
  }
  return { cutoff, results };
}

if (import.meta.main) {
  const [source, ...arms] = process.argv.slice(2);
  const read = path => JSON.parse(readFileSync(path, "utf8"));
  const windows = source && source !== "--frozen" ? read(source) : frozenWindows();
  const synthetic = await Promise.all(arms.map(path => path === "--town" ? town() : read(path)));
  console.log(JSON.stringify({ ...evaluate(windows, synthetic), synthetic }, null, 2));
}
