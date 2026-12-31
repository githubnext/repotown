import { bootstrapMeanCi95 } from "../../public/study-metrics.js";
import { mean, sum } from "../engine/experiment-statistics.js";
import { pairedDifference } from "./convergence.mjs";

const arms = [..."ABCDEFGH"];
const primary = ["B-A", "D-C", "C-A", "D-B", "F-B", "E-A"];
const additional = ["H-G", "F-E", "H-F", "G-E"];
const review = "(D-C)-(B-A)";
const staffing = "(F-E)-(B-A)";
const threeWay = "((H-G)-(F-E))-((D-C)-(B-A))";
const margin = 1;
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

export function adoptionFactorial(rows, expectedSeeds) {
  const { seeds, keys, columns } = panel(rows, expectedSeeds);
  let pilotBudget = null;
  const metrics = byKey(keys, metric => {
    const key = `adoption-factorial:${metric}`;
    const tolerance = metric === "cleanMerges" ? margin : 0;
    const series = byKey(arms, arm => columns[arm].map(row => row[metric]));
    const levels = byKey(arms, arm => {
      const values = series[arm].filter(Number.isFinite);
      const n = values.length, missing = seeds.length - n;
      return { mean: mean(values), missing, n,
        ci95: !missing && n >= 4 ? bootstrapMeanCi95(values, `${key}:${arm}`, 1000) : null };
    });

    // Compose interactions within each seed before dropping unavailable pairs or resampling.
    const effects = {};
    function contrast(name, left, right) {
      series[name] = difference(left, right);
      effects[name] = pairedDifference(left, right, tolerance, `${key}:${name}`);
    }
    for (const name of [...primary, ...additional]) {
      const [a, b] = name.split("-");
      contrast(name, series[a], series[b]);
    }
    contrast(review, series["D-C"], series["B-A"]);
    contrast(staffing, series["F-E"], series["B-A"]);
    contrast(threeWay, difference(series["H-G"], series["F-E"]), series[review]);
    if (metric === "cleanMerges" && seeds.length === 4 && seeds.every((seed, i) => seed === 2701 + i))
      pilotBudget = planReplication(series);
    return { tolerance, arms: levels, effects };
  });
  return { seeds, metrics, pilotBudget };
}
