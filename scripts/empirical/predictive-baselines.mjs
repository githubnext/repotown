import { random } from "../../src/engine/util.js";
import { mean, sum, variance } from "../policy/statistics.mjs";
import { baselines } from "./continuation-metrics.mjs";
import { record } from "./predictive-metrics.mjs";

export const competitors = ["persistence", "seasonal", "naive", "smoothing", "negativeBinomial",
  "queueing", "hierarchical", "block"];
const flows = ["product", "arrivals", "resolved", "effort"];

// Integer-size method-of-moments NB (sum of geometric counts), with the
// Poisson limit for non-overdispersed days.
function count(mu, dispersion, u) {
  if (!mu) return 0;
  let n = 0;
  if (dispersion) {
    const log = Math.log(mu / (mu + dispersion));
    for (let i = 0; i < dispersion; i++) n += Math.floor(Math.log(1 - u()) / log);
  } else {
    for (let left = mu; left > 0; left -= 32) {
      let p = 1, limit = Math.exp(-Math.min(32, left));
      while ((p *= u()) > limit) n++;
    }
  }
  return n;
}

export function baselineRegistry(daily, initial, peers) {
  const days = daily.length;
  if (days < 14) throw Error("Need two complete weeks for predictive baselines");
  const history = record(flows, key => {
    const series = daily.map(d => d[key]);
    const mu = mean(series), excess = variance(series) - mu;
    // Near the Poisson limit sample variance can exceed the mean by one
    // rounding unit, which would otherwise request quadrillions of draws.
    const size = excess > mu * .001 ? Math.max(1, Math.round(mu ** 2 / excess)) : 0;
    const level = series.reduce((a, b) => .8 * a + .2 * b);
    const pooled = (sum(series) + 14 * peers[key]) / (days + 14);
    return { series, mu, size, level, pooled };
  });
  return (demand, hours, seed) => {
    const u = random(seed), length = hours / 24;
    const results = record(competitors, () => record(flows, () => 0));
    const offered = Array(length).fill(0);
    for (const e of demand) if (e.at < initial.origin + hours && ["issue", "external"].includes(e.kind))
      offered[Math.floor((e.at - initial.origin) / 24)]++;
    let stock = initial.productStock, outstanding = initial.maintenanceStock;
    let block;
    for (let day = 0; day < length; day++) {
      if (!(day % 7)) block = Math.floor(u() * (days - 6));
      const row = daily[block + day % 7], service = daily[Math.floor(u() * days)];
      stock += offered[day];
      outstanding += service.arrivals;
      const product = Math.min(stock, service.product), resolved = Math.min(outstanding, service.resolved);
      stock -= product;
      outstanding -= resolved;
      for (const key of flows) {
        const { series, mu, size, level, pooled } = history[key];
        results.naive[key] += series[days - 7 + day % 7];
        results.smoothing[key] += count(level, 0, u);
        results.negativeBinomial[key] += count(mu, size, u);
        results.hierarchical[key] += count(pooled, size, u);
        results.block[key] += row[key];
        results.queueing[key] += key === "product" ? product : key === "resolved" ? resolved : service[key];
      }
    }
    for (const key of flows) {
      const old = baselines(history[key], { items: [], origin: initial.origin }, [], hours, seed, "enterprise");
      results.persistence[key] = old.persistence;
      results.seasonal[key] = old.seasonal;
    }
    for (const r of Object.values(results)) {
      r.productStock = Math.max(0, initial.productStock + sum(offered) - r.product);
      r.maintenanceStock = Math.max(0, initial.maintenanceStock + r.arrivals - r.resolved);
    }
    return results;
  };
}
