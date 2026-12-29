import { counts, group, mean, quantile, ratio, sum } from "../policy/statistics.mjs";
import { joint, temporal } from "./discrepancies.mjs";
import { scores } from "./forecast.mjs";
import { conformance, fingerprint, mine, responses } from "./telemetry.mjs";
import { wasserstein } from "./validation.mjs";
import { eventUniform } from "../../public/forecast/sampling.js";
import { fleet } from "../../public/cracktro/studies/continuation-model.js";

const infrastructure = i => ["workflow", "job", "check"].includes(i.kind);
const inScope = (question, i) => question === "actions" ? i.kind === "workflow" :
  question === "review" ? i.kind === "pull" : !infrastructure(i);
const values = (xs, k) => xs.map(x => x[k]).filter(Number.isFinite);
const unique = xs => [...new Set(xs)];
const review = e => ["approve", "changes"].includes(e.type);
const alphabet = ["arrive", "open", "work", "submit", "start", "finish", "approve", "complete", "automate"];

// Apply the same measurement code to simulation output and revealed receipts.
export function measure(initial, events, horizon, question, coverage, schedule = []) {
  const { origin } = initial, actions = question === "actions";
  const work = initial.items.filter(i => inScope(question, i));
  const active = new Set(work.map(i => i.id));
  const created = new Map(initial.items.map(i => [i.id, i.created]));
  const started = new Map(initial.items.filter(i => i.started != null).map(i => [i.id, i.started]));
  const parents = new Set(initial.items.filter(i => i.kind === "job").flatMap(i => i.links ?? []));
  for (const e of events) if (e.at < origin + horizon && e.objects[0].kind === "job")
    for (const link of e.objects.slice(1)) if (link.kind === "workflow") parents.add(link.id);
  const members = new Map(initial.actors.map(a => [a.id, new Set(a.teams)]));
  const membership = schedule.filter(e => ["join", "leave"].includes(e.type)).sort((a, b) => a.at - b.at);
  let nextChange = 0;
  const authors = new Map(work.map(i => [i.id, i.author ?? i.assigned]));
  const path = [], rows = [], reviewers = new Map(), arrivals = [];
  const available = t => coverage.includes(t);
  const completion = actions ? "finish" : "complete";
  const support = available(completion);
  const stock = support && available(actions ? "submit" : question === "review" ? "open" : "arrive");
  const { changes } = fleet(initial, schedule);
  let index = 0, busy = 0, capacity = 0, slots = initial.capacity;
  for (let from = 0; from < horizon; from += 24) {
    const stop = Math.min(horizon, from + 24);
    let delivered = 0, intake = 0, approvals = 0;
    for (let h = from; h < stop; h++) {
      if (changes.has(h)) slots = changes.get(h).runners;
      if (slots != null) capacity += slots;
      while (index < events.length && events[index].at < origin + h + 1) {
        const e = events[index++];
        const { at, type, actor } = e, o = e.objects[0], id = o.id;
        if (at < origin) throw Error("Pre-origin observation in forecast");
        if (!available(type)) continue;
        const row = { at, type, actor, repo: e.repo, result: e.result, cost: e.cost,
          objects: e.objects.filter(o => !["actor", "review", "commit"].includes(o.kind)) };
        if (!row.objects.length) continue;
        if (["open", "arrive", "submit"].includes(type)) {
          created.set(id, at);
          authors.set(id, actor);
          if (inScope(question, o)) { active.add(id); intake++; arrivals.push(at); }
        }
        if (type === "start") {
          if (created.get(id) != null) row.queue = at - created.get(id);
          started.set(id, at);
        }
        if (["finish", "cancel"].includes(type) && started.has(id)) {
          row.duration = at - started.get(id);
          if (!parents.has(id)) busy += at - Math.max(started.get(id), origin);
          started.delete(id);
        }
        if (type === completion && inScope(question, o)) delivered++;
        if (type === "reopen" && inScope(question, o)) active.add(id);
        if ([completion, "abandon", "cancel", "recover"].includes(type)) active.delete(id);
        if (review(e)) {
          while (nextChange < membership.length && membership[nextChange].at <= at) {
            const change = membership[nextChange++];
            const member = initial.actorMap?.[change.actor] ?? change.actor;
            const teams = members.get(member) ?? new Set();
            if (change.type === "join") teams.add(change.team);
            else teams.delete(change.team);
            members.set(member, teams);
          }
          approvals++;
          if (created.get(id) != null) row.latency = at - created.get(id);
          if (actor) {
            const history = reviewers.get(actor) ?? [];
            row.workload = history.filter(t => at - t <= 4).length;
            reviewers.set(actor, [...history, at]);
          }
          const a = members.get(actor), b = members.get(authors.get(id));
          if (a?.size && b?.size) row.crossTeam = Number(![...a].some(t => b.has(t)));
        }
        if (!["join", "leave", "policy", "capacity", "calendar", "responsible", "install", "remove"].includes(type)) rows.push(row);
      }
    }
    path.push({ hour: stop, delivered: support ? delivered : null, backlog: stock ? active.size : null,
      intake, reviews: available("approve") ? approvals : null });
  }
  for (const [id, at] of started) if (!parents.has(id)) busy += origin + horizon - Math.max(at, origin);
  const log = { start: origin, end: origin + horizon, events: rows, coverage, lens: { resolution: 1 }, availability: [] };
  const runs = rows.filter(e => e.type === "finish" && ["success", "failure", "timed_out"].includes(e.result));
  const byType = type => rows.filter(e => e.type === type);
  const deliveries = rows.filter(e => e.type === completion && inScope(question, e.objects[0]));
  const costs = values(byType("work"), "cost");
  return { path, arrivals, observations: {
    throughput: support ? sum(values(path, "delivered")) : null, backlog: path.at(-1).backlog,
    reviews: available("approve") ? rows.filter(review).length : null, latency: mean(values(rows, "latency")),
    abandonment: available("abandon") ? byType("abandon").filter(e => inScope(question, e.objects[0])).length : null,
    queue: mean(values(rows, "queue")), utilization: available("capacity") && available("start") && available("finish") ? ratio(busy, capacity) : null,
    failure: ratio(runs.filter(e => e.result !== "success").length, runs.length),
    automation: available("automate") ? byType("automate").length : null,
    maintenance: available("maintain") ? byType("maintain").length : null, cost: costs.length ? sum(costs) : null,
    crossTeam: mean(values(rows.filter(review), "crossTeam")), repositories: support ? unique(deliveries.map(e => e.repo)).length : null,
  }, series: values(path, "delivered"), byRepo: counts(deliveries.map(e => e.repo)),
  response: responses(log).reviewByWorkload, process: mine(log),
  calibration: { execution: fingerprint(log, ["execution"]).execution, dailyThroughput: values(path, "delivered") } };
}

export function prediction(xs, actual) {
  if (!Number.isFinite(actual) || !xs.length || !xs.every(Number.isFinite)) return null;
  return { ...scores(xs, actual, 3), mean: mean(xs), interval: [quantile(xs, .05), quantile(xs, .95)] };
}

export function discrepancies(actual, predicted) {
  const process = conformance(actual.process, predicted.process, alphabet);
  const vectors = m => m.path.map(x => [x.delivered, x.backlog]).filter(row => row.every(Number.isFinite));
  const repos = unique([...Object.keys(actual.byRepo), ...Object.keys(predicted.byRepo)]);
  const buckets = Object.keys(actual.response).filter(k => predicted.response[k]);
  return { joint: joint(vectors(actual), vectors(predicted))?.energy ?? null,
    weekly: temporal(actual.series, predicted.series, 7).seasonal,
    reviewCurve: mean(buckets.map(k => Math.abs(actual.response[k].mean - predicted.response[k].mean))),
    repositoryMAE: mean(repos.map(k => Math.abs((actual.byRepo[k] ?? 0) - (predicted.byRepo[k] ?? 0)))),
    transitions: process.transitions.js, paths: process.variants.js, waitW1: process.waiting,
    structural: process.variants.evidence.filter(e => e.status === "impossible").length,
    throughputW1: wasserstein(actual.series, predicted.series) };
}

export function baselines(history, initial, demand, horizon, seed, question) {
  const { series } = history;
  const n = Math.ceil(horizon / 24);
  if (!series.length) return {};
  const end = initial.origin;
  const seasonal = series.length < 7 ? null : sum(Array.from({ length: n }, (_, d) => {
    const weeks = Math.floor(series.length / 7);
    const week = Math.floor(eventUniform(seed, "season", Math.floor(d / 7)) * weeks);
    return series[series.length - 7 * (week + 1) + d % 7];
  }));
  let stock = initial.items.filter(i => inScope(question, i)).length, served = 0;
  for (let d = 0; d < n; d++) {
    stock += demand.filter(e => Math.floor((e.at - end) / 24) === d).length;
    const capacity = series[Math.floor(eventUniform(seed, "queue", d) * series.length)];
    const done = Math.min(stock, capacity);
    stock -= done;
    served += done;
  }
  return { persistence: series.at(-1) * n, seasonal, queueing: served };
}

// Circular moving blocks on *paired origin contrasts*, never independent
// simulation draws or days. Preserve at least one entire overlap span.
export function paired(rows, horizon, seed) {
  const sample = rows.filter(r => Number.isFinite(r.value)).sort((a, b) => a.origin - b.origin);
  const n = sample.length;
  const width = Math.max(2, ...sample.map(r => sample.filter(s => s.origin >= r.origin && s.origin < r.origin + horizon).length));
  const estimate = mean(values(sample, "value"));
  if (n < 2 * width) return { estimate, n, width, interval: null };
  const draws = Array.from({ length: 500 }, (_, b) => {
    const block = [];
    for (let j = 0; j < n; j += width) {
      const start = Math.floor(eventUniform(seed, "block", b, j) * n);
      for (let i = 0; i < width; i++) block.push(sample[(start + i) % n].value);
    }
    return mean(block.slice(0, n));
  });
  return { estimate, n, width, interval: [quantile(draws, .025), quantile(draws, .975)] };
}

export function components(panel) {
  const average = xs => mean(xs.map(x => x.throughput));
  const spread = xs => {
    const m = mean(xs);
    return mean(xs.map(v => (v - m) ** 2));
  };
  const between = key => spread(Object.values(group(panel, r => r[key], average)));
  const initialization = between("initial"), parameter = between("parameter"), simulation = between("random");
  return { initialization, parameter, simulation,
    interactions: Math.max(0, spread(panel.map(r => r.throughput)) - initialization - parameter - simulation) };
}
