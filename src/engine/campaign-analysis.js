import { binaryContrast, bootstrap, frontier, mean, ratio, shuffled, sum } from "./experiment-statistics.js";
import { whole } from "./playbooks/manifest.js";
import { fail } from "./util.js";

export function estimate(values) {
  if (!values.length || !values.every(Number.isFinite)) fail("Incomplete enterprise observations");
  return { mean: mean(values), ci95: bootstrap(values, "campaign-portfolio/enterprise") };
}

// Cell order is binaryDesign order. Keep the background coalition instead
// of reporting only the average over potentially opposite interactions.
export function campaignEffects(names, values) {
  if (values.length !== 2 ** names.length || !values.every(Number.isFinite)) fail("Incomplete campaign factorial");
  return names.flatMap((a, i) => names.slice(i + 1).map((b, k) => {
    const x = 2 ** i, y = 2 ** (i + k + 1);
    const conditional = values.flatMap((v, mask) => mask & (x | y) ? [] : [{
      given: names.filter((_, j) => mask & 2 ** j),
      effect: values[mask + x + y] - values[mask + x] - values[mask + y] + v,
    }]);
    return { a, b, interaction: binaryContrast(values, names, a, b, v => v), conditional };
  }));
}

export function contributions(names, values) {
  if (values.length !== 2 ** names.length || !values.every(Number.isFinite)) fail("Incomplete campaign factorial");
  const factorial = [1];
  for (let i = 1; i <= names.length; i++) factorial.push(factorial[i - 1] * i);
  return names.map((name, i) => {
    const bit = 2 ** i;
    const shapley = sum(values.map((v, mask) => {
      if (mask & bit) return 0;
      const n = names.filter((_, j) => mask & 2 ** j).length;
      return (values[mask + bit] - v) * factorial[n] * factorial[names.length - n - 1] / factorial[names.length];
    }));
    const marginal = values.at(-1) - values[values.length - 1 - bit];
    return { name, shapley, marginal, removal: -marginal, cannibalization: values[bit] - values[0] - marginal };
  });
}

export function sampleCoalitions(names, evaluate, seed, samples) {
  whole(samples, 1, 10000, "permutations");
  const cache = new Map(), effects = new Map(names.map(n => [n, []]));
  function cell(set) {
    const key = JSON.stringify(names.filter(n => set.has(n)));
    if (!cache.has(key)) cache.set(key, evaluate(Object.fromEntries(names.map(n => [n, set.has(n)]))));
    return cache.get(key).value;
  }
  for (let i = 0; i < samples; i++) {
    const set = new Set();
    let prev = cell(set);
    for (const n of shuffled(names, `${seed}/permutation/${i}`)) {
      const value = cell(set.add(n));
      effects.get(n).push(value - prev);
      prev = value;
    }
  }
  return { cells: [...cache.values()], permutations: samples,
    contributions: names.map(name => ({ name, ...estimate(effects.get(name)) })) };
}

export function violates(row, reference) {
  return row.alerts > reference.alerts || row.incidents > reference.incidents || row.worstDecile < reference.worstDecile;
}

export function portfolioFrontier(rows) {
  return frontier(rows, r => [-r.value, -r.clean, r.credits, r.alerts, r.incidents, -r.worstDecile]);
}

export function campaignReport(runs, reference, tail) {
  const arms = Object.keys(runs), baseline = runs[reference];
  if (!baseline?.length || new Set(baseline.map(r => r.seed)).size !== baseline.length ||
    arms.some(arm => runs[arm].length !== baseline.length ||
      runs[arm].some((r, i) => r.seed !== baseline[i].seed || r.metrics.month !== baseline[i].metrics.month)))
    fail("Unmatched enterprises");
  const feasible = baseline.map((r, i) => Math.max(...arms.filter(a => !a.startsWith("Oracle"))
    .map(a => runs[a][i].metrics).filter(x => !violates(x, r.metrics)).map(x => x.value)));
  return Object.fromEntries(arms.map(arm => {
    const rows = runs[arm].map(r => r.metrics);
    const change = key => rows.map((r, i) => r[key] - baseline[i].metrics[key]);
    const value = change("value");
    const physical = ["clean", "manualDeliveries", "debt", "alerts", "incidents", "review", "credits", "runnerHours",
      "worstDecile", "platformHours", "adoptions", "duplicates", "superseded", "escaped", "freshness"];
    return [arm, { value: estimate(value), ...Object.fromEntries(physical.map(k => [k, mean(change(k))])),
      perCredit: ratio(sum(value), sum(change("credits"))), violation: mean(rows.map((r, i) => Number(violates(r, baseline[i].metrics)))),
      feasibleRegret: mean(rows.flatMap((r, i) => violates(r, baseline[i].metrics) || arm.startsWith("Oracle") ? [] : [feasible[i] - r.value])),
      downside: tail(value.toSorted((a, b) => a - b), .9, "max") }];
  }));
}
