import { continuation } from "../../public/cracktro/studies/continuation-model.js";
import { createAutomation } from "../../src/engine/automation-study.js";
import { seedFor } from "../../public/forecast/sampling.js";
import { mean, sum } from "../policy/statistics.mjs";
import { run } from "../playbook-study.mjs";
import { extensionDesign } from "../extension-design.mjs";
import { digest, draws } from "./enterprise-validation.mjs";
import { asOf, classes, ingest } from "./receipts.mjs";
import { boundary } from "./reconstruction.mjs";
import { generated, supports } from "./continuation.mjs";
import { empirical, freezeWindow } from "./predictive.mjs";
import { maintenance, projection, record } from "./predictive-metrics.mjs";
import { referenceCohort } from "./predictive-reference.mjs";
import { arms, byBlock, controlsAt, eligiblePeriod, metrics, series } from "./pilot-design.mjs";

export function exampleHistories(s) {
  const historyWeeks = s.origin / 168;
  return referenceCohort({ confirmation: { firstSeed: 115001, historyWeeks, generator: "weekly" },
    scenarios: ["aging", "dependencies"], horizons: [0] }, "confirmation", false).map((r, i) => ({
    stratum: i ? "busy" : "steady", source: "synthetic", enterprise: `sample-${i}`, start: 0, end: s.origin,
    plan: boundary(), scope: "enterprise", archetype: "multi-repository",
    store: ingest([{ source: "enterprise", events: r.events, observedAt: 0,
      coverage: r.repositories.map(repo => ({ repo, start: 0, end: s.origin, status: "complete",
        types: Object.values(classes).flat() })) }], `synthetic-pilot-${i}`),
  }));
}

export function histories(s, data) {
  if (s.evidence === "simulated") return exampleHistories(s);
  if (!data?.cohorts?.length || data.cohorts.some(c => c.origins.length !== 1 || c.measured !== true ||
      c.classified !== true || !c.stratum)) throw Error("Expected classified and measured calibration histories");
  return empirical(data).map((panel, i) => {
    if (panel.origins[0] !== s.origin || panel.end !== s.origin) throw Error("Expected a prefix ending at intervention");
    return { ...panel, stratum: data.cohorts[i].stratum };
  });
}

function calibrate(s, panel) {
  const { start, store, enterprise, stratum, archetype, scope } = panel;
  const { origin } = s;
  if (store.events.some(e => e.at >= origin || e.observedAt >= origin) ||
      store.coverage.some(c => c.end > origin || c.observedAt >= origin)) throw Error("Future information in calibration");
  const prefix = asOf(store, origin);
  const daily = projection({ origin: start, items: [], assets: [] },
    prefix.events.filter(e => e.at >= start), origin - start).daily;
  const means = record(["product", "effort", "resolved", "arrivals"], k => mean(daily.map(d => d[k])));
  // Request only the shortest window to obtain the original ABC-SMC training
  // and reconstruction. Never use its conditional paths or future intake.
  const w = freezeWindow({ ...panel, end: origin + 24 }, origin, { peers: [], means });
  if ("reason" in w) throw Error(`Unsupported calibration: ${w.reason}`);
  if (!("mixture" in w.fit) || w.fit.status !== "complete") throw Error(`Unsupported calibration: ${w.fit.status}`);
  const { initial, shared, fit, regime, schedule } = w;
  const demand = series(2, j => generated(prefix.events, panel.plan, start, origin, s.period * s.post,
    seedFor(s.seed, enterprise, "demand", j)));
  return { stratum, archetype, scope, enterprise, coverage: "complete", regime, prefix: digest(prefix),
    initial, shared, fit: { ...fit, mixture: w.fit.mixture }, schedule, demand };
}

// Project continuously: a later completion or recovery consumes earlier stock.
function measures(initial, events, period, n, requested) {
  const { path } = projection(initial, events, period * n);
  const counts = series(n, () => ({ reviews: 0, workload: 0, automated: 0, runnerHours: 0 }));
  for (const e of events) {
    const row = counts[Math.floor((e.at - initial.origin) / period)];
    if (e.type === "approve") row.reviews++;
    if (e.type === "work" && e.actorType === "person") row.workload++;
    if (e.type === "automate") row.automated++;
    if (e.type === "finish" && e.objects[0].kind === "job" && requested.includes("runnerHours")) {
      if (!Number.isFinite(e.duration)) throw Error("Missing simulated job duration");
      row.runnerHours += e.duration;
    }
  }
  return counts.map((row, t) => {
    const day = (t + 1) * period / 24 - 1;
    const prior = path[day - period / 24];
    const totals = path[day];
    return record(requested, k => Object.hasOwn(row, k) ? row[k] :
      ["debtMinutes", "maintenanceStock", "productStock"].includes(k) ? totals[k] : totals[k] - (prior?.[k] ?? 0));
  });
}

function trajectory(s, state, demand, schedule, seed, sequence, burden) {
  const policies = arms(s);
  const arm = policies[sequence[0]];
  const policy = sequence.flatMap((index, t) => sequence[t - 1] === index ? [] :
    state.repos.map(repo => ({ type: "policy", repo, approvals: policies[index].approvals, at: s.origin + t * s.period })));
  const initial = structuredClone(state);
  if (sequence.some(index => policies[index].policy !== arm.policy))
    throw Error("Lifecycle policies require parallel groups, not mid-run switches");
  // The existing trigger draws per arrival. Use dated install/remove eligibility
  // only for binary routing changes, never to invent an installed workflow.
  const routing = new Set(sequence.map(index => policies[index].routing));
  if (routing.size > 1) {
    if ([...routing].some(p => p !== 0 && p !== 1)) throw Error("Changing fractional routing is not supported");
    for (const [t, index] of sequence.entries()) if (index !== sequence[t - 1])
      for (const repo of new Set(state.automation)) policy.push({ repo, at: s.origin + t * s.period,
        type: policies[index].routing ? "install" : "remove" });
  }
  initial.automationShare = record(initial.repos, () => routing.size > 1 ? 1 : arm.routing);
  const sim = continuation(initial, demand, { installation: true, feedback: true, maintenance: true,
    policy: arm.policy === "local" ? "adopt" : arm.policy, automate: true,
    schedule: [...schedule, ...policy], environmentRates: burden === "high" ? { churn: 40, evolution: 32 } : {} }, seed);
  for (let h = 0; h < s.period * s.post; h++) sim.step();
  return measures(state, sim.evidence(), s.period, s.post, metrics(s));
}

export function native(s, arm, seed, burden) {
  if (s.model === "cao") {
    const { policy, concurrency, dispatches, reviewers, every, outstanding } = arm;
    const sim = createAutomation(seed, { policy, concurrency, dispatches, reviewers, every, outstanding,
      teams: 2, start: 0, stop: s.period * s.post, maintenance: burden === "high" ? 70 : 45 });
    let last = {};
    return series(s.post, () => {
      for (let i = 0; i < s.period; i += 6) sim.step();
      const next = sim.read();
      const row = record(metrics(s), k => ["value", "merges", "reviewHours", "repairHours", "runnerHours", "credits",
        "interruptions", "incidents", "failed", "fatigueHours", "changesRequested", "accepted"].includes(k) ?
        next[k] - (last[k] ?? 0) : ["reviewQueue", "principal", "cappedHours", "unfinished"].includes(k) ? next[k] : null);
      last = next;
      return row;
    });
  }
  const options = extensionDesign(s.model).policies[arm.policy];
  const hours = arm.policy.startsWith("deadline-") ? 72 : 120;
  if (s.post !== 1 || s.period !== hours) throw Error("Extension pilots require a single native deadline");
  return [run(String(seed), options).metrics];
}

function paired(s, { paths, exposure = paths, residualCarryover = false }, context) {
  for (const path of paths) for (const row of path) for (const k of metrics(s))
    if (!Object.hasOwn(row, k) || !Number.isFinite(row[k])) throw Error(`Unmeasured ${s.model} metric: ${k}`);
  const levels = paths.map(path => record(metrics(s), k => mean(path.map(r => r[k]))));
  return [...new Set([s.adoption, ...s.adoptionStress])].map(adoption => {
    // Expected ITT under independent all-or-none uptake, not an observed
    // adopter subgroup. Keep native full-adoption outcomes for sensitivity.
    const effects = levels.map(row => record(metrics(s), k => adoption * (row[k] - levels[0][k])));
    const outcomes = effects.map(e => record(metrics(s), k => levels[0][k] + e[k]));
    const unsafe = exposure.map(path => Number(path.some(r => s.safety.some(rule => r[rule.metric] > rule.maximum))));
    const violation = unsafe.map(v => v * adoption + unsafe[0] * (1 - adoption));
    return { ...context, adoption, nominal: adoption === s.adoption && context.burden === "usual",
      outcomes, effects, violation, levels, ...(residualCarryover && { residualCarryover }) };
  });
}

export function policyPeriods(s, plan, stratum, simulate) {
  const baseline = simulate(Array(s.post).fill(0));
  if (["cluster", "pairs"].includes(s.design)) return { paths: [baseline, ...s.alternatives.map((_, i) =>
    simulate(Array(s.post).fill(i + 1)))] };
  const units = new Map(s.units.map(u => [u.id, u]));
  const assignment = plan.assignment.filter(a => a.stratum === stratum);
  const cache = new Map(), exposure = [[], []];
  for (const { sequence } of assignment) {
    const key = sequence.join();
    if (cache.has(key)) continue;
    const rows = sequence.some(Boolean) ? simulate(sequence) : baseline;
    rows.forEach((row, t) => exposure[sequence[t]].push(row));
    cache.set(key, rows);
  }
  let residualCarryover = false;
  const cells = byBlock(assignment).map(block => block.flatMap(({ sequence }) => {
    if (!sequence.includes(1)) return [];
    return sequence.flatMap((v, t) => {
      if (!v || !eligiblePeriod(s, t)) return [];
      const controls = controlsAt(s.design, block, t, units);
      if (!controls.length) return [];
      // AB/BA controls carry their own history, including work queued before crossover.
      const outcome = a => cache.get(a.sequence.join())[t];
      const control = record(metrics(s), k => sum(controls.map(a => a.weight * outcome(a)[k])));
      if (s.design === "switchback" && controls.some(a => metrics(s).some(k => outcome(a)[k] !== baseline[t][k])))
        residualCarryover = true;
      return [[control, cache.get(sequence.join())[t]]];
    });
  }));
  if (cells.some(rows => !rows.length)) throw Error("No contemporaneous support for forecast");
  return { paths: [0, 1].map(i => cells.map(rows => record(metrics(s), k => mean(rows.map(r => r[i][k]))))),
    exposure, residualCarryover };
}

export function forecast(s, input, plan) {
  const populations = [], samples = [];
  if (s.model !== "portfolio") {
    if (!["cluster", "pairs"].includes(s.design)) throw Error("Native scenario arms require parallel designs");
    if (s.evidence !== "simulated") for (const panel of histories(s, input))
      populations.push(calibrate(s, panel));
    for (const stratum of new Set(s.units.map(u => u.stratum))) {
      if (s.evidence === "simulated")
        populations.push({ stratum, archetype: "scenario", scope: "enterprise", coverage: "synthetic", regime: "scenario" });
      for (let i = 0; i < 8; i++) for (const burden of s.model === "cao" ? ["usual", "high"] : ["usual"]) {
        const seed = seedFor(s.seed, stratum, i);
        samples.push(...paired(s, { paths: arms(s).map(a => native(s, a, seed, burden)) },
          { seed, stratum, family: s.model, burden, demand: i, parameter: 0 }));
      }
    }
  } else {
    for (const panel of histories(s, input)) {
      const population = calibrate(s, panel);
      populations.push(population);
      const { initial, fit, schedule, demand, shared, stratum, enterprise } = population;
      const points = draws(fit.mixture, 2, seedFor(s.seed, enterprise));
      for (const [i, draw] of initial.entries()) for (const [parameter, p] of points.entries())
        for (const [j, intake] of demand.entries()) for (const family of ["lifecycle", "hazard"])
          for (const burden of ["usual", "high"]) for (let stream = 0; stream < 2; stream++) {
            const seed = seedFor(s.seed, enterprise, "execution", stream);
            const lifecycle = family === "lifecycle";
            const state = { ...draw, predictive: { hazard: true, lifecycle, reliability: lifecycle,
              shared: lifecycle ? shared : null, intensity: 1, ...p.config } };
            const paths = policyPeriods(s, plan, stratum, sequence =>
              trajectory(s, state, intake, schedule[i], seed, sequence, burden));
            samples.push(...paired(s, paths, { enterprise, stratum, seed, family, initial: i, parameter,
              point: p.config, demand: j, burden }));
          }
    }
  }
  const strata = new Set(s.units.map(u => u.stratum));
  if (strata.size !== populations.length || populations.some(p => !strata.delete(p.stratum)))
    throw Error("Expected one reference population per frozen stratum");
  return { populations, draws: samples };
}

const portfolioCounters = ["product", "arrivals", "effort", "resolved", "throughput", "security", "rework", "failed",
  "automated", "reviews", "workload"];

function receiptMeasures(events, requested, start, period, n) {
  const seen = new Set(), items = [];
  for (const e of events) {
    const o = e.objects[0];
    if (e.type === "work" && (requested.includes("workload") || requested.includes("effort") && maintenance(o)) &&
        (!e.actorType || e.missing.includes("actor"))) throw Error("Missing work actor classification");
    if (requested.includes("failed") && e.type === "finish" && o.kind === "job" &&
        (!e.result || e.missing.includes("outcome"))) throw Error("Missing job outcome");
    if (requested.includes("security") && o.kind === "maintenance" && ["complete", "recover"].includes(e.type) &&
        (!e.category || e.category === "unknown")) throw Error("Missing maintenance classification");
    if (!["arrive", "reopen", "complete", "abandon", "recover"].includes(e.type) || seen.has(o.id)) continue;
    // A terminal first transition identifies work already open at the boundary.
    if (["complete", "recover"].includes(e.type)) items.push(o);
    seen.add(o.id);
  }
  return measures({ origin: start, items, assets: [] }, events, period, n, requested.filter(k => portfolioCounters.includes(k)));
}

// Authorized, per-unit exports. Compliance is separately audited against
// eligible work; recording a run does not prove that a policy was adopted.
export function collect(s, row, before = false) {
  if (row.authorized !== true || row.classified !== true || row.measured !== true || !Array.isArray(row.batches))
    throw Error("Unverified observation contract");
  const store = ingest(row.batches, process.env.REPOTOWN_STUDY_KEY);
  const n = before ? s.baseline : row.adoption.length;
  const start = s.origin - (before ? n * s.period : 0), end = start + n * s.period;
  const view = asOf(store, end, before ? s.origin : row.known);
  const repos = new Set(view.coverage.map(c => c.repo));
  if (!repos.size || view.conflicts.length || view.events.some(e => !repos.has(e.repo)) ||
      before && store.events.some(e => e.at >= end || e.observedAt >= end) ||
      !before && !(Number.isFinite(row.known) && row.known >= end)) throw Error("Incomplete or conflicting receipts");
  const requested = metrics(s);
  const required = ["arrive", "complete", "abandon", "work", "approve", "reopen", "automate", "finish", "changes"];
  if (s.model === "portfolio" && requested.some(k => ["product", "arrivals", "resolved", "security"].includes(k)))
    required.push("recover");
  for (const repo of repos) {
    const coverage = view.coverage.filter(c => c.repo === repo && c.end > start);
    const available = supports({ ...view, coverage }, start);
    if (coverage.some(c => c.status !== "complete") || required.some(k => !available.includes(k)))
      throw Error("Incomplete pilot coverage");
  }
  const cuts = s.model === "portfolio" ?
    receiptMeasures(view.events.filter(e => e.at >= start), requested, start, s.period, n) : null;
  const values = record(requested, k => {
    if (cuts && portfolioCounters.includes(k)) return cuts.map(c => c[k]);
    const xs = row.measuredValues?.[k];
    if (!Array.isArray(xs) || xs.length !== n || !xs.every(Number.isFinite))
      throw Error(`Missing explicit measurement: ${k}`);
    return xs;
  });
  return { values, repositories: [...repos], receipts: digest(view) };
}
