import { bootstrapMeanCi95 } from "../../public/study-metrics.js";
import { mean, sum } from "./experiment-statistics.js";
import { draws, pairedDifference } from "./paired-difference.js";

const arms = [..."ABCDEFGH"];
const primary = ["B-A", "D-C", "C-A", "D-B", "F-B", "E-A"];
const additional = ["H-G", "F-E", "H-F", "G-E"];
const review = "(D-C)-(B-A)";
const staffing = "(F-E)-(B-A)";
const threeWay = "((H-G)-(F-E))-((D-C)-(B-A))";
const margin = 1;
const phase2gFamily = [...primary, review, staffing, threeWay];
const perContrastAlpha = 0.05 / phase2gFamily.length;
const byKey = (keys, read) => Object.fromEntries(keys.map(k => [k, read(k)]));
const difference = (x, y) => x.map((v, i) => v === null || y[i] === null ? null : v - y[i]);

function panel(rows, seeds) {
  if (!Array.isArray(seeds) || !seeds.length || new Set(seeds).size !== seeds.length ||
      seeds.some(seed => seed !== (seed >>> 0))) throw new Error("Invalid adoption seeds");
  const cells = new Map(seeds.map(seed => [seed, new Map()]));
  const keys = Object.keys(rows[0]?.values ?? {}).sort();
  if (!keys.includes("cleanMerges")) throw new Error("Missing adoption cleanMerges");
  for (const { arm, seed, values } of rows) {
    const block = cells.get(seed);
    if (!block || !arms.includes(arm)) throw new Error(`Unexpected adoption cell: ${arm}/${seed}`);
    if (block.has(arm)) throw new Error(`Duplicate adoption cell: ${arm}/${seed}`);
    if (!values || typeof values !== "object" || Array.isArray(values) || Object.keys(values).length !== keys.length)
      throw new Error(`Invalid adoption metrics: ${arm}/${seed}`);
    for (const k of keys) {
      if (!Object.hasOwn(values, k) || (values[k] !== null && !Number.isFinite(values[k])))
        throw new Error(`Invalid adoption ${k}: ${arm}/${seed}`);
    }
    block.set(arm, values);
  }
  const ordered = seeds.toSorted((a, b) => a - b);
  const columns = byKey(arms, arm => ordered.map(seed => {
    const values = cells.get(seed).get(arm);
    if (!values) throw new Error(`Missing adoption cell: ${arm}/${seed}`);
    return values;
  }));
  return { seeds: ordered, keys, columns };
}

// Compose interactions within each seed before dropping unavailable pairs or resampling.
function contrastSeries(columns, metric, onContrast = undefined) {
  const series = byKey(arms, arm => columns[arm].map(row => row[metric]));
  function contrast(name, left, right) {
    series[name] = difference(left, right);
    onContrast?.(name, left, right);
  }
  for (const name of [...primary, ...additional]) {
    const [a, b] = name.split("-");
    contrast(name, series[a], series[b]);
  }
  contrast(review, series["D-C"], series["B-A"]);
  contrast(staffing, series["F-E"], series["B-A"]);
  contrast(threeWay, difference(series["H-G"], series["F-E"]), series[review]);
  return series;
}

/** Audited complete A–H blocks, ordered by ascending seed. Missing measurements remain null. */
export function adoptionSeries(rows, expectedSeeds) {
  const { keys, columns } = panel(rows, expectedSeeds);
  return byKey(keys, metric => contrastSeries(columns, metric));
}

function familyDecision(ci) {
  return ci[0] > -margin && ci[1] < margin ? "practically-equivalent" :
    ci[0] > margin ? "increase" : ci[1] < -margin ? "decrease" : "inconclusive";
}

function primaryInterval(values, name) {
  return bootstrapMeanCi95(values, `adoption-phase-2g:cleanMerges:${name}`, draws, perContrastAlpha);
}

/** Supplemental Monte Carlo check only. As for adoptionFactorial, independently audit the treatments first. */
export function phase2gTailStability(rows, expectedSeeds) {
  const { seeds, columns } = panel(rows, expectedSeeds);
  if (seeds.length !== 80 || seeds.some((seed, i) => seed !== 810001 + i) ||
      arms.some(arm => columns[arm].some(row => row.cleanMerges === null)))
    throw new Error("Tail stability requires complete Phase 2G clean merges");
  const series = contrastSeries(columns, "cleanMerges");
  const supplementalDraws = 20000, repetitions = 10;
  const family = byKey(phase2gFamily, name => {
    const values = series[name];
    const simultaneousCi = primaryInterval(values, name);
    const decision = familyDecision(simultaneousCi);
    const runs = Array.from({ length: repetitions }, (_, index) => {
      const key = `posthoc-phase2g-tail-stability:${name}:${index}`;
      const ci = bootstrapMeanCi95(values, key, supplementalDraws, perContrastAlpha);
      return { key, ci, decision: familyDecision(ci) };
    });
    const range = i => {
      const xs = runs.map(run => run.ci[i]);
      return [Math.min(...xs), Math.max(...xs)];
    };
    return { nPairs: values.length, delta: mean(values), primary: { simultaneousCi, decision },
      constant: values.every(x => x === values[0]), lowerRange: range(0), upperRange: range(1),
      agreements: runs.filter(run => run.decision === decision).length, runs };
  });
  // The shared implementation short-circuits constant samples.
  const bootstrapMeans = Object.values(family).filter(item => !item.constant).length * repetitions * supplementalDraws;
  return { analysis: "posthoc-phase2g-tail-stability", metric: "cleanMerges",
    familySize: phase2gFamily.length, familyAlpha: 0.05, perContrastAlpha, practicalMargin: margin,
    primaryDraws: draws, primaryExpectedPerTail: draws * perContrastAlpha / 2,
    draws: supplementalDraws, expectedPerTail: supplementalDraws * perContrastAlpha / 2, repetitions,
    supplementalCost: { bootstrapMeans, sampledSeedDifferences: bootstrapMeans * seeds.length }, family };
}

function planReplication(series) {
  const variances = byKey([...primary, review, staffing, threeWay], name => {
    const xs = series[name];
    if (xs.includes(null)) throw new Error("Incomplete pilot cleanMerges");
    const center = mean(xs);
    return sum(xs.map(x => (x - center) ** 2)) / (xs.length - 1);
  });
  const maxVariance = Math.max(...Object.values(variances));
  const uncapped = Math.ceil(maxVariance * (2.78 / margin) ** 2);
  const planned = Math.min(16, Math.max(8, uncapped));
  return { variances, maxVariance, uncapped, planned, capped: uncapped > planned,
    replicationSeeds: Array.from({ length: planned }, (_, i) => 3701 + i) };
}

/**
 * Opt in with { analysis: "phase-2g" } for the preregistered matched cohort.
 * The caller must independently audit the matched, guarded design and inputs;
 * these rows alone cannot establish that the treatments or inputs match.
 * Expected seeds must be a nonempty subset of 810001–810080. A partial cohort
 * is exploratory; no stopping or confirmatory decision is inferred from it.
 *
 * Each contrast is composed within seed, then the shared percentile bootstrap
 * resamples those seed-level differences 1,000 times, with alpha 0.05/9.
 * Its deterministic key is `adoption-phase-2g:cleanMerges:${contrast}`;
 * the shared helper sorts differences, uses FNV-1a/Mulberry32 and linearly
 * interpolates the 0.05/18 and 1-0.05/18 quantiles of bootstrap means.
 * These Bonferroni-adjusted bootstrap intervals have approximate, not exact,
 * simultaneous coverage. All eight outcomes must exist in each supplied block.
 * @param {{analysis?: string}} [options]
 */
export function adoptionFactorial(rows, expectedSeeds, options = {}) {
  if (options.analysis !== undefined && options.analysis !== "phase-2g")
    throw new Error("Unknown adoption analysis");
  const { seeds, keys, columns } = panel(rows, expectedSeeds);
  if (options.analysis === "phase-2g" && seeds.some(seed => seed < 810001 || seed > 810080))
    throw new Error("Invalid phase 2G seed");
  let pilotBudget = null;
  let phase2g = null;
  const metrics = byKey(keys, metric => {
    const key = `adoption-factorial:${metric}`;
    const tolerance = metric === "cleanMerges" ? margin : 0;
    const effects = {};
    const series = contrastSeries(columns, metric, (name, left, right) => {
      effects[name] = pairedDifference(left, right, tolerance, `${key}:${name}`);
    });
    const levels = byKey(arms, arm => {
      const values = series[arm].filter(Number.isFinite);
      const n = values.length, missing = seeds.length - n;
      return { mean: mean(values), missing, n,
        ci95: !missing && n >= 4 ? bootstrapMeanCi95(values, `${key}:${arm}`, 1000) : null };
    });

    if (metric === "cleanMerges" && options.analysis === "phase-2g") {
      const incompleteBlocks = seeds.filter((_, i) => arms.some(arm => series[arm][i] === null)).length;
      const fixedTargetComplete = seeds.length === 80 && incompleteBlocks === 0;
      const family = byKey(phase2gFamily, name => {
        const values = series[name].filter(Number.isFinite);
        const ci = !incompleteBlocks && values.length >= 4 ? primaryInterval(values, name) : null;
        const decision = !fixedTargetComplete || !ci ? "inconclusive" : familyDecision(ci);
        return { nPairs: values.length, missing: seeds.length - values.length, delta: mean(values),
          simultaneousCi: ci, halfWidth: ci ? (ci[1] - ci[0]) / 2 : null, decision };
      });
      phase2g = { metric, familyAlpha: 0.05, perContrastAlpha,
        confidenceLevel: 1 - perContrastAlpha, method: "paired-seed percentile bootstrap",
        draws, practicalMargin: margin,
        targetSeeds: 80, observedSeeds: seeds.length, incompleteBlocks, fixedTargetComplete, family };
    }
    if (metric === "cleanMerges" && seeds.length === 4 && seeds.every((seed, i) => seed === 2701 + i))
      pilotBudget = planReplication(series);
    return { tolerance, arms: levels, effects };
  });
  const result = { seeds, metrics, pilotBudget };
  return options.analysis === "phase-2g" ? { ...result, phase2g } : result;
}
