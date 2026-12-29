import { mean, quantile, sum } from "../policy/statistics.mjs";
import { joint } from "./discrepancies.mjs";
import { prediction } from "./continuation-metrics.mjs";

const upkeep = i => ["maintenance", "remediation"].includes(i.kind);
const work = (i, review) => review ? i.kind === "pull" :
  ["issue", "external", "incident", "pull"].includes(i.kind) || upkeep(i);
const known = xs => xs.every(Number.isFinite);

// The same observation operator is used for training, predictions and reveal.
// End-of-day stocks are not sums; unfinished repairs are right censored.
export function trace(initial, events, horizon, coverage, question) {
  const review = question === "review", { origin } = initial;
  const has = (...types) => types.every(t => coverage.includes(t));
  const stock = has(review ? "open" : "arrive", "complete");
  const typed = !review && stock && has("maintain");
  const inventory = typed && has("install", "remove");
  const items = initial.items.filter(i => work(i, review));
  const product = new Set(items.filter(i => !upkeep(i)).map(i => i.id));
  const maintenance = new Map(items.filter(upkeep).map(i => [i.id, i.created]));
  const reviews = new Set(items.filter(i => i.phase === "review" && !i.approvals?.length).map(i => i.id));
  const assets = new Set(initial.assets?.map(a => a.id));
  const running = new Set(initial.items.filter(i => i.phase === "running" && ["job", "check"].includes(i.kind)).map(i => i.id));
  const path = [], repairs = [];
  let index = 0, capacity = initial.capacity, delivered = 0;
  for (let day = 0; day < horizon / 24; day++) {
    let arrivals = 0, done = 0, faults = 0, effort = 0, maintenanceHours = 0, busy = 0, slots = 0, completed = 0;
    for (let h = 0; h < 24; h++) {
      const at = origin + day * 24 + h;
      while (index < events.length && events[index].at < at + 1) {
        const e = events[index++], o = e.objects[0], id = o.id;
        if (e.at < origin) throw Error("Pre-origin event in scored path");
        if (!has(e.type)) continue;
        if (e.type === "capacity") capacity = e.capacity;
        if (o.kind === "automation") {
          if (e.type === "install") assets.add(id);
          if (e.type === "remove") assets.delete(id);
          if (e.type === "automate" && e.result === "failure") faults++;
        }
        if (["job", "check"].includes(o.kind)) {
          if (e.type === "start") running.add(id);
          if (["finish", "cancel"].includes(e.type)) running.delete(id);
          if (e.type === "finish" && e.result === "success")
            for (const link of e.objects.slice(1)) if (product.has(link.id) || maintenance.has(link.id)) reviews.add(link.id);
        }
        if (o.kind === "workflow" && e.type === "finish" && ["failure", "timed_out"].includes(e.result)) faults++;
        if (!work(o, review)) continue;
        if (["arrive", "open", "reopen"].includes(e.type)) {
          if (upkeep(o)) { maintenance.set(id, e.at); arrivals++; }
          else product.add(id);
        }
        if (["request", "open"].includes(e.type)) reviews.add(id);
        if (["approve", "changes"].includes(e.type)) reviews.delete(id);
        if (["work", "approve"].includes(e.type)) {
          if (upkeep(o)) maintenanceHours++;
          else effort++;
        }
        if (e.type === "complete") {
          completed++;
          if (upkeep(o)) {
            done++;
            if (maintenance.get(id) != null) repairs.push(e.at - maintenance.get(id));
          }
        }
        if (["complete", "recover", "abandon"].includes(e.type)) {
          product.delete(id);
          maintenance.delete(id);
          reviews.delete(id);
        }
      }
      busy += running.size;
      slots += capacity ?? 0;
    }
    delivered += completed;
    path.push({ day: day + 1, throughput: delivered, dailyThroughput: completed,
      backlog: stock ? product.size + maintenance.size : null, product: stock ? product.size : null,
      upkeepStock: typed ? maintenance.size : null, upkeepArrivals: typed ? arrivals : null,
      upkeepDone: typed ? done : null, activeAssets: inventory && !initial.uncertainInventory ? assets.size : null,
      workflowFaults: inventory && has("automate", "finish") ? faults : null,
      upkeepEffort: typed && has("work", "approve") ? maintenanceHours : null,
      productEffort: typed && has("work", "approve") ? effort : null,
      runnerLoad: slots && has("capacity", "start", "finish") ? busy / slots : null,
      reviewStock: stock && has("approve", "request", "finish") ? reviews.size : null });
  }
  return { path, repairs: typed ? repairs : [] };
}

export function targets({ path, repairs }) {
  const values = k => path.map(d => d[k]);
  const arrivals = values("upkeepArrivals");
  const blocks = n => Array.from({ length: Math.floor(path.length / n) }, (_, i) =>
    sum(values("dailyThroughput").slice(i * n, (i + 1) * n)));
  const output = { upkeepPairs: known(arrivals) ? arrivals.map(n => n * (n - 1) / 2) : [],
    repairHours: repairs, weeklyThroughput: blocks(7), monthlyThroughput: blocks(28),
    jointStockFlow: known(values("backlog")) ? path.map(d => d.dailyThroughput * d.backlog) : [] };
  for (const name of ["dailyThroughput", "upkeepArrivals", "upkeepStock", "upkeepDone", "workflowFaults",
    "upkeepEffort", "productEffort", "activeAssets", "runnerLoad", "reviewStock"]) {
    const xs = values(name);
    output[name] = known(xs) ? xs : [];
  }
  return output;
}

export function performance(sample, actual) {
  const result = prediction(sample.map(x => x.throughput), actual.throughput);
  if (!result) return null;
  const vector = x => [x.throughput, x.backlog];
  const energy = [actual, ...sample].every(x => known(vector(x))) ?
    joint(sample.map(vector), [vector(actual)]).energy / 2 : null;
  return { crps: result.crps, error: result.error, coverage: result.coverage,
    sharpness: result.interval[1] - result.interval[0], energy };
}

export function trajectory(actual, samples) {
  return actual.map((day, i) => {
    const predicted = {};
    for (const k of Object.keys(day)) {
      const xs = samples.map(p => p[i][k]);
      predicted[k] = day[k] != null && known(xs) ? mean(xs) : null;
    }
    const xs = samples.map(p => p[i].throughput);
    return { actual: day, predicted, interval: [quantile(xs, .05), quantile(xs, .95)] };
  });
}
