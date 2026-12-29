import { group, mean, quantile, sum } from "../policy/statistics.mjs";
import { joint } from "./discrepancies.mjs";
import { scores } from "./forecast.mjs";

export const categories = ["preventive", "dependency", "corrective", "evolution", "security", "deferred", "unknown"];
export const maintenance = o => ["maintenance", "remediation"].includes(o.kind);
export const record = (keys, f) => Object.fromEntries(keys.map(k => [k, f(k)]));
const product = o => ["issue", "external"].includes(o.kind);
const counters = () => ({ product: 0, arrivals: 0, resolved: 0, effort: 0, improvements: 0,
  recovered: 0, security: 0, rework: 0, failed: 0, throughput: 0, intake: 0,
  ...record(categories.flatMap(k => [`arrivals:${k}`, `effort:${k}`]), () => 0) });

// Both the receipt and simulation projections count obligations, not their
// investigations. Work on a prerequisite still consumes human service slots.
export function projection(initial, events, hours) {
  const features = new Set(initial.items.filter(product).map(i => i.id));
  const obligations = new Set(initial.items.filter(maintenance).map(i => i.id));
  const debt = new Map(initial.assets.map(a => [a.id, a.debt]));
  const totals = counters(), daily = [], path = [];
  let index = 0;
  for (let day = 0; day < hours / 24; day++) {
    const row = counters();
    while (events[index]?.at < initial.origin + (day + 1) * 24) {
      const e = events[index++], o = e.objects[0], type = e.type;
      if (e.at < initial.origin) throw Error("Pre-origin predictive observation");
      if (o.kind === "automation") {
        if (e.debt != null) debt.set(o.id, e.debt);
        if (type === "remove") debt.delete(o.id);
        if (type === "install" || e.improvement) row.improvements++;
        continue;
      }
      if (type === "finish" && ["failure", "timed_out"].includes(e.result) && o.kind === "job") row.failed++;
      if (type === "changes" || type === "reopen") row.rework++;
      if (type === "recover" || o.kind === "incident" && type === "complete") row.recovered++;
      if (type === "complete" && (product(o) || maintenance(o) || ["pull", "incident"].includes(o.kind))) row.throughput++;
      const cause = e.category ?? (o.kind === "remediation" ? "security" : "unknown");
      if (maintenance(o) && type === "work" && e.actorType === "person") {
        row.effort++;
        row[`effort:${cause}`]++;
      }
      if (e.prerequisite || !product(o) && !maintenance(o)) continue;
      const stock = product(o) ? features : obligations;
      if (["arrive", "reopen"].includes(type) && !stock.has(o.id)) {
        stock.add(o.id);
        if (product(o)) row.intake++;
        else { row.arrivals++; row[`arrivals:${cause}`]++; }
      }
      if (["complete", "abandon", "recover"].includes(type) && stock.delete(o.id) && type !== "abandon") {
        if (product(o)) row.product++;
        else {
          row.resolved++;
          if (cause === "security") row.security++;
          if (e.recovery) row.recovered++;
        }
      }
    }
    for (const k of Object.keys(totals)) totals[k] += row[k];
    daily.push(row);
    path.push({ ...totals, productStock: features.size, maintenanceStock: obligations.size,
      value: 10 * totals.product, debtMinutes: sum([...debt.values()]) });
  }
  return { daily, path };
}

export function predictiveScore(xs, actual, threshold) {
  const result = scores(xs, actual, threshold);
  let loss = .5 * Math.abs(quantile(xs, .5) - actual);
  let sharpness = 0;
  const curve = {};
  for (const level of [.5, .8, .9]) {
    const alpha = 1 - level, lo = quantile(xs, alpha / 2), hi = quantile(xs, 1 - alpha / 2);
    curve[level] = Number(actual >= lo && actual <= hi);
    if (level === .9) sharpness = hi - lo;
    loss += alpha / 2 * (hi - lo) + Math.max(0, lo - actual, actual - hi);
  }
  return { ...result, sharpness, wis: loss / 3.5, coverage: curve[.9], coverage50: curve[.5], coverage80: curve[.8],
    predicted: mean(xs), observed: actual };
}

export function energy(sample, actual, targets) {
  const vector = x => targets.map(k => x[k]);
  return joint(sample.map(vector), [vector(actual)]).energy / 2;
}

// Balanced factorial panel; interaction variance is not assigned to an
// arbitrary constituent. The model axis is not a posterior probability.
export function uncertainty(rows, key) {
  const factors = ["initial", "parameter", "stream", "demand", "family"];
  const avg = xs => mean(xs.map(x => x[key]));
  const center = avg(rows);
  const result = record(factors, factor => {
    const groups = Object.values(group(rows, x => x[factor], xs => xs));
    if (groups.some(g => g.length !== groups[0].length)) throw Error("Unbalanced predictive panel");
    return mean(groups.map(g => (avg(g) - center) ** 2));
  });
  const total = mean(rows.map(x => (x[key] - center) ** 2));
  return Object.assign(result, { interactions: Math.max(0, total - sum(Object.values(result))) });
}
