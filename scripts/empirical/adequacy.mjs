import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { continuation } from "../../public/cracktro/studies/continuation-model.js";
import recipe from "../../public/cracktro/studies/reconstructed-enterprise.json" with { type: "json" };
import { seedFor, eventUniform } from "../../public/forecast/sampling.js";
import { freeze } from "../../src/engine/playbooks/manifest.js";
import { group, mean, sum } from "../policy/statistics.mjs";
import { asOf } from "./receipts.mjs";
import { ensemble, partitions, reconstruct } from "./reconstruction.mjs";
import { publicPanel, referencePanel } from "./reconstruction-study.mjs";
import { generated, implementation, local, supports } from "./continuation.mjs";
import { baselines, components } from "./continuation-metrics.mjs";
import { abc, globalSensitivity, historyMatch, posterior, screen } from "./inference.mjs";
import { digest, draws } from "./enterprise-validation.mjs";
import { writePrivate } from "./enterprise.mjs";
import { demonstration, enterprises, evolvingSchedule, horizons, portfolioDraw, syntheticPanel } from "./adequacy-panel.mjs";
import { performance, targets, trace, trajectory } from "./adequacy-metrics.mjs";

const seed = 31709;
const read = file => JSON.parse(readFileSync(file, "utf8"));
const record = (keys, f) => Object.fromEntries(keys.map(k => [k, f(k)]));
const modes = ["conditional", "generated"];
const baselineNames = ["persistence", "seasonal", "queueing", "bootstrap"];
const models = {
  phase2: {}, app: { app: true }, installation: { installation: true }, availability: { evolving: true },
  staffing: { installation: true, evolving: true },
  maintenance: { installation: true, maintenance: true },
  staffedMaintenance: { installation: true, maintenance: true, evolving: true },
  lifecycle: { installation: true, maintenance: true, feedback: true },
  combined: { installation: true, maintenance: true, feedback: true, evolving: true },
};
const scales = { dailyThroughput: 3, weeklyThroughput: 10, monthlyThroughput: 25, upkeepArrivals: 1,
  upkeepPairs: 2, upkeepStock: 3, upkeepDone: 1, repairHours: 48, workflowFaults: 1,
  productEffort: 6, upkeepEffort: 4, activeAssets: 1, jointStockFlow: 50, runnerLoad: .2, reviewStock: 3 };
const code = () => digest([implementation(), ...["adequacy", "adequacy-panel", "adequacy-metrics"].map(name =>
  readFileSync(new URL(`./${name}.mjs`, import.meta.url), "utf8"))]);

function initialize(prefix, key, population) {
  const state = reconstruct(prefix, [], Number.MAX_SAFE_INTEGER);
  return ensemble(state, 2, key, population === "synthetic").draws.map(draw => portfolioDraw(state, draw));
}

function simulate(draw, demand, schedule, config, stream, hours, coverage, question) {
  const run = continuation(draw, demand, { ...config, schedule }, stream);
  for (let i = 0; i < hours; i++) run.step();
  return trace(draw, run.evidence(), hours, coverage, question);
}

function fit(panel, origin, training, key) {
  const { store, plan, start } = panel;
  const width = Math.min(672, 24 * Math.floor((origin - start - 24) / 24));
  if (width < 24 || plan.question === "review") return { status: "unsupported training history" };
  const split = origin - width;
  const coverage = supports(training, split);
  if (!["complete", "arrive"].every(t => coverage.includes(t))) return { status: "unsupported training coverage" };
  // The training split cannot see a late intake receipt from the test period.
  const { prefix, incoming, schedule, fingerprints } = partitions(store, split, origin, plan);
  const states = initialize(prefix, key, panel.population);
  const observed = training.events.filter(e => e.at >= split);
  const target = targets(trace(states[0], observed, width, coverage, plan.question));
  const supported = Object.keys(scales).filter(k => target[k].length);
  const observables = record(supported, k => ({ observation: scales[k] ** 2 / 4,
    structural: scales[k] ** 2, scale: scales[k] }));
  const { service, effort } = recipe.calibration.parameters;
  const spec = { ...recipe.calibration, study: "adequacy", seed: key, parameters: { service, effort }, observables,
    waves: [6], trajectories: 3, particles: 4, budget: 24 };
  const evaluate = (point, stream) => {
    const draw = states[stream % states.length];
    const changes = evolvingSchedule(prefix, draw, schedule, width, stream);
    return targets(simulate(draw, incoming, changes, { ...models.combined, ...point }, stream, width, coverage, plan.question));
  };
  const sensitivity = screen(spec, evaluate);
  const history = historyMatch(spec, target, evaluate);
  const result = abc(spec, target, history, evaluate);
  return { status: result.status, split, spec, target, fingerprints, sensitivity, history,
    ranks: globalSensitivity(spec, history), unsupported: Object.keys(scales).filter(k => !supported.includes(k)),
    posterior: result.status === "complete" && "particles" in result ? posterior(result.particles, spec.parameters) : null };
}

export function freezeAdequacy(panel, origin, enterprise) {
  if (!["enterprise", "automation", "review"].includes(panel.plan.question) ||
      !Number.isFinite(origin) || origin <= panel.start || origin >= panel.end)
    throw Error("Expected an enterprise, automation or review origin within the study");
  const supported = horizons.filter(h => origin + h <= panel.end);
  const hours = supported.at(-1);
  const base = { enterprise, origin, supported, unsupported: horizons.filter(h => !supported.includes(h)) };
  if (!hours) return { ...base, status: "insufficient follow-up" };
  const { prefix, incoming, schedule, fingerprints } = partitions(panel.store, origin, origin + hours, panel.plan);
  if (panel.plan.injected.length !== 1 || panel.plan.injected[0] !== (panel.plan.question === "review" ? "open" : "arrive"))
    throw Error("Only external intake may be conditioned on");
  const coverage = supports(prefix, panel.start), question = panel.plan.question;
  if (origin - panel.start < 24 || !["complete", ...panel.plan.injected].every(t => coverage.includes(t)))
    return { ...base, status: "unsupported history", fingerprints };
  const key = seedFor(seed, enterprise, origin);
  const initial = initialize(prefix, seedFor(key, "states"), panel.population);
  const fitted = fit(panel, origin, prefix, seedFor(key, "training"));
  const parameters = fitted.posterior ? draws(fitted.posterior.mixture, 2, seedFor(key, "posterior")) : [];
  const days = Math.floor((origin - panel.start) / 24);
  const history = { series: Array(days).fill(0) };
  for (const e of prefix.events) if (e.type === "complete" && e.at >= origin - days * 24 &&
      (question !== "review" || e.objects[0].kind === "pull"))
    history.series[Math.floor((e.at - origin) / 24) + days]++;
  const forecasts = [], baseline = [];
  for (const mode of modes) {
    for (let random = 0; random < 2; random++) {
      const stream = seedFor(key, "simulation", random);
      const demand = mode === "conditional" ? incoming : generated(prefix.events, panel.plan, panel.start, origin, hours, stream);
      if (demand.some(i => ["maintenance", "remediation"].includes(i.kind))) throw Error("Injected maintenance");
      for (const [index, draw] of initial.entries()) {
        const changes = evolvingSchedule(prefix, draw, schedule, hours, stream);
        const run = (arm, config, parameter = 0) => {
          const { path } = simulate(draw, demand, config.evolving ? changes : schedule, config, stream, hours, coverage, question);
          forecasts.push({ mode, arm, initial: index, random, parameter, path });
        };
        for (const [name, model] of Object.entries(models)) run(name, model);
        for (const [j, p] of parameters.entries()) run("calibrated", { ...models.combined, ...p.config }, j);
      }
    }
    for (let i = 0; i < 32; i++) {
      const stream = seedFor(key, "baseline", i);
      const demand = mode === "conditional" ? incoming : generated(prefix.events, panel.plan, panel.start, origin, hours, stream);
      for (const h of supported) baseline.push({ mode, h, ...baselines(history, initial[0], demand, h, stream, question),
        bootstrap: sum(Array.from({ length: h / 24 }, (_, j) => history.series[Math.floor(eventUniform(stream, "day", j) * days)])) });
    }
  }
  return freeze({ ...base, status: fitted.status, fingerprints, initial, coverage, fitted, parameters, forecasts, baseline,
    schedules: initial.map((draw, j) => evolvingSchedule(prefix, draw, schedule, hours, seedFor(key, "prospective", j))),
    schedule, incoming, key, question });
}

const contrasts = {
  "App installation": ["app", "phase2"], "Trigger scope": ["installation", "app"],
  "Calendar revisions": ["availability", "phase2"],
  "Endogenous work": ["maintenance", "installation"], "Lifecycle feedback": ["lifecycle", "maintenance"],
  "Calendar × routing": ["staffing", "installation", "availability", "phase2"],
  "Calendar × upkeep": ["staffedMaintenance", "staffing", "maintenance", "installation"],
  "Calendar × feedback": ["combined", "staffedMaintenance", "lifecycle", "maintenance"],
  "Calibration": ["calibrated", "combined"],
};

export function scoreAdequacy(frozen, panel) {
  const { enterprise, origin, supported, fingerprints, fitted, forecasts, initial, question } = frozen;
  const rows = [], unsupported = [...frozen.unsupported];
  if (supported.length) {
    const inputs = partitions(panel.store, origin, origin + supported.at(-1), panel.plan);
    if (digest(inputs.fingerprints) !== digest(fingerprints)) throw Error("Changed frozen partition");
  }
  if (!forecasts) return { enterprise, origin, status: frozen.status, unsupported: horizons, rows };
  for (const h of supported) {
    const revealed = asOf(panel.store, origin + h, panel.end);
    const coverage = supports(revealed, origin).filter(k => frozen.coverage.includes(k));
    if (!["complete", ...panel.plan.injected].every(k => coverage.includes(k))) { unsupported.push(h); continue; }
    const events = revealed.events.filter(e => e.at >= origin);
    const { path } = trace(initial[0], events, h, coverage, question);
    const actual = path.at(-1), end = h / 24 - 1;
    for (const mode of modes) {
      const trials = forecasts.filter(x => x.mode === mode);
      const scores = group(trials, x => x.arm, xs => performance(xs.map(x => x.path[end]), actual));
      for (const name of baselineNames) scores[name] = performance(frozen.baseline.filter(b => b.mode === mode && b.h === h)
        .map(b => ({ throughput: b[name] })), actual);
      const effects = record(Object.keys(contrasts), name => {
        const arms = contrasts[name];
        return arms.every(a => scores[a]) ? sum(arms.map((a, i) => scores[a].crps * [1, -1, -1, 1][i])) : null;
      });
      const calibrated = trials.filter(x => x.arm === "calibrated");
      const variance = calibrated.length ? components(calibrated.map(x => ({ ...x, throughput: x.path[end].throughput }))) : null;
      const comparison = trajectory(path, trials.filter(x => x.arm === "combined").map(x => x.path));
      const arrivals = k => comparison.every(d => d[k].upkeepArrivals != null) ?
        sum(comparison.map(d => d[k].upkeepArrivals)) : null;
      rows.push({ h, mode, scores, effects, variance, observed: arrivals("actual"), predicted: arrivals("predicted"),
        conflicts: revealed.conflicts.length, trajectory: comparison });
    }
  }
  return { enterprise, origin, status: frozen.status, unsupported, rows,
    fit: fitted.spec ? { unsupported: fitted.unsupported, retained: fitted.history.nroy.length,
      ranks: fitted.ranks, sensitivity: fitted.sensitivity, marginals: fitted.posterior?.marginals ?? null,
      correlations: fitted.posterior?.correlations ?? null } : null };
}

// Aggregate paired origins inside each enterprise before averaging enterprises.
export function summarize(origins) {
  const summaries = [];
  for (const mode of modes) for (const h of horizons) {
    const rows = origins.flatMap(o => o.rows.filter(x => x.mode === mode && x.h === h).map(x => ({ ...x, id: o.enterprise })));
    if (!rows.length) continue;
    const avg = f => rows.every(x => Number.isFinite(f(x))) ?
      mean(Object.values(group(rows, x => x.id, xs => mean(xs.map(f))))) : null;
    const scores = record([...Object.keys(models), "calibrated", ...baselineNames], model =>
      record(["crps", "error", "energy", "coverage", "sharpness"], name => avg(x => x.scores[model]?.[name])));
    const effects = record(Object.keys(contrasts), name => avg(x => x.effects[name]));
    const transfer = Object.values(group(rows, x => x.id, xs =>
      mean(xs.map(x => x.scores.combined.crps - x.scores.phase2.crps))));
    summaries.push({ mode, h, n: rows.length, enterprises: transfer.length, transfer, scores, effects,
      calibratedOrigins: rows.filter(r => r.scores.calibrated).length,
      observed: avg(x => x.observed), predicted: avg(x => x.predicted),
      variance: record(["initialization", "parameter", "simulation", "interactions"], name => avg(x => x.variance?.[name])) });
  }
  return summaries;
}

export function acceptance(summaries, origins, empirical) {
  const failures = [];
  if (origins.some(o => o.status !== "complete")) failures.push("Missing or incomplete calibration");
  if (origins.some(o => o.rows.some(r => r.conflicts))) failures.push("Conflicting receipts");
  if (!modes.every(mode => empirical.some(r => r.mode === mode && r.h === 672 && r.observed > 0 && r.predicted > 0 &&
      Math.abs(r.predicted / r.observed - 1) <= .25 &&
      r.transfer.every(d => d < 0)))) failures.push("No demonstrated empirical transfer at four weeks");
  for (const mode of modes) for (const h of horizons) {
    const row = summaries.find(r => r.mode === mode && r.h === h);
    const fail = reason => failures.push(`${mode} ${h}h: ${reason}`);
    if (!row || row.enterprises < 2 || row.n !== origins.length) { fail("insufficient independent evidence"); continue; }
    const { scores, observed, predicted } = row, c = scores.combined;
    if (h === 24 && c.crps > scores.phase2.crps + .5) fail("short-term regression");
    if (h > 24 && ["phase2", ...baselineNames].some(k => scores[k].crps == null || c.crps >= scores[k].crps))
      fail("not better than all references");
    if (h > 24 && (c.energy == null || scores.phase2.energy == null || c.energy >= scores.phase2.energy)) fail("joint score");
    if (h === 672 && row.transfer.some(d => d >= 0)) fail("inconsistent transfer");
    if (h >= 672 && (!(observed > 0) || !(predicted > 0) || Math.abs(predicted / observed - 1) > .25)) fail("upkeep arrivals");
    if (c.coverage < .8 || scores.seasonal.sharpness == null || c.sharpness > 2 * scores.seasonal.sharpness + 2) fail("intervals");
  }
  return failures;
}

function workerSpec(window, fingerprint) {
  if (!window.fitted?.posterior) throw Error("Worker export needs a complete posterior");
  return { version: 1, kind: "calibrated", study: "reconstructed-enterprise", arm: "Reconstructed",
    origin: `hour ${window.origin}`, calibration: fingerprint, horizons: window.supported,
    fixed: { demand: JSON.stringify(window.incoming), question: window.question,
      installation: true, maintenance: true, feedback: true }, controls: {}, factors: {},
    mixture: window.fitted.posterior.mixture.flatMap(p => window.initial.map((draw, i) => ({
      id: `${p.id}-${i}`, weight: p.weight / window.initial.length,
      config: { ...p.config, initialState: JSON.stringify(draw), environment: JSON.stringify(window.schedules[i]) } }))),
    outcomes: { completed: { op: "terminal", metric: "completed", direction: "max" } },
    sampling: { seed, blocks: 2, points: 4, method: "stratified", maxTrials: 8 },
    risk: { level: .9, quantiles: [.05, .5, .95] } };
}

const policies = ["current", "adopt", "consolidate", "capacity", "retire", "delegate", "shared"];
export function projectPolicy(draw, intake, schedule, model, config, stream, hours, policy) {
  if (!policies.includes(policy) || !models[model]?.maintenance || intake.some(i => ["maintenance", "remediation"].includes(i.kind)))
    throw Error("Invalid prospective maintenance scenario");
  const run = continuation(draw, intake, { ...models[model], ...config, schedule, policy }, stream);
  const before = run.lifecycles.map(l => l.measures());
  for (let t = 0; t < hours; t++) run.step();
  const metrics = run.lifecycles.map(l => l.measures());
  const total = k => sum(metrics.map(m => m[k]));
  const labor = run.world.humanLabor();
  const value = 10 * run.evidence().filter(e => e.type === "complete" &&
    !["maintenance", "remediation"].includes(e.objects[0].kind)).length;
  const delta = k => total(k) - sum(before.map(m => m[k]));
  return { policy, value, debt: total("debt"), maintenance: delta("maintenance"), cost: delta("cost"),
    reliability: delta("runs") ? 1 - delta("failures") / delta("runs") : null,
    humanHours: labor.spent, interruptions: labor.interruptions, afterHours: labor.afterHours };
}

function policyStudy(windows, data) {
  const results = [];
  for (const [window, w] of windows.filter(x => enterprises.includes(x.enterprise)).entries()) {
    const { panel } = data.find(x => x.id === w.enterprise);
    const { prefix } = partitions(panel.store, w.origin, w.origin + 2016, panel.plan);
    for (const [j, p] of w.parameters.entries()) {
      const stream = seedFor(w.key, "prospective", j);
      const intake = generated(prefix.events, panel.plan, panel.start, w.origin, 2016, stream);
      for (const model of ["lifecycle", "combined"]) {
        const schedule = models[model].evolving ? w.schedules[j] : w.schedule;
        const rows = policies.map(policy => projectPolicy(w.initial[j], intake, schedule, model, p.config, stream, 2016, policy));
        rows.sort((a, b) => b.value - a.value);
        results.push({ window: window + 1, model, draw: j, rows });
      }
    }
  }
  const unique = new Set(results.map(r => r.rows.map(x => x.policy).join()));
  const stable = unique.size === 1 && results.every(r => r.rows[0].value > r.rows[1].value);
  return { status: stable ? "Exploratory only" : "Abstain", failures: stable ? [] : ["Unstable policy rankings"], results };
}

function panels(source, reveal, empirical) {
  const github = { id: "public", panel: publicPanel() };
  if (source === "synthetic") return [...enterprises.map(id => ({ id, panel: syntheticPanel(id, reveal) })), github,
    ...empirical ? [{ id: "empirical", panel: local(read(empirical), false) }] : []];
  if (source === "development") return [{ id: "development", panel: referencePanel() }];
  if (source === "public") return [github];
  return [{ id: "local", panel: local(read(source), false) }];
}

export function adequacyCLI(args) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    out: { type: "string" }, score: { type: "string" }, forecast: { type: "string" },
    empirical: { type: "string" },
  } });
  const [source] = positionals;
  if (!values.out || positionals.length !== 1 || values.empirical && source !== "synthetic" ||
      [source, values.score, values.forecast, values.empirical].some(x => x && resolve(x) === resolve(values.out)) ||
      values.score && values.forecast) throw Error("Expected adequacy synthetic|public|development|demo|study.json [--score FILE | --forecast FILE] --out FILE");
  const send = data => writePrivate(values.out, JSON.stringify(data) + "\n");
  if (source === "demo") return send(demonstration());
  const data = panels(source, !!values.score, values.empirical);
  const design = { version: 1, code: code(), seed, models, horizons, scales,
    panels: data.map(({ id, panel: p }) => {
      if (!p.origins.length || p.origins.some((t, i) => i && t - p.origins[i - 1] <
          (horizons.filter(h => p.origins[i - 1] + h <= p.end).at(-1) ?? 24)) &&
          id !== "development" && id !== "public") throw Error("Expected separated origins");
      return { id, start: p.start, end: p.end, origins: p.origins, plan: p.plan,
        population: "population" in p && p.population || "observed" };
    }) };
  if (!values.score && !values.forecast) {
    const archive = { design, windows: data.flatMap(({ id, panel }) => panel.origins.map(t => freezeAdequacy(panel, t, id))) };
    return send({ ...archive, fingerprint: digest(archive) });
  }
  const { fingerprint, ...archive } = read(values.score ?? values.forecast);
  if (digest(archive) !== fingerprint || digest(archive.design) !== digest(design)) throw Error("Changed adequacy freeze");
  if (values.forecast) return send(workerSpec(archive.windows[0], fingerprint));
  const results = archive.windows.map(w => scoreAdequacy(w, data.find(x => x.id === w.enterprise).panel));
  const measured = o => ["public", "empirical"].includes(o.enterprise);
  const origins = results.filter(o => !measured(o));
  const empirical = summarize(results.filter(o => o.enterprise === "empirical"));
  const github = summarize(results.filter(o => o.enterprise === "public"));
  const summaries = summarize(origins);
  const failures = acceptance(summaries, origins, empirical);
  if (results.some(o => o.enterprise === "empirical" && (o.status !== "complete" ||
      o.rows.some(r => r.conflicts) || o.unsupported.includes(672)))) failures.push("Incomplete empirical evidence");
  const policies = failures.length ? { status: "Abstain", failures } : policyStudy(archive.windows, data);
  send({ version: 1, kind: "adequacy-aggregate", cohort: design.panels[0].id === "local" ? "local" : source,
    summaries, empirical, github, policies, origins: results.map(o => ({ status: o.status, origin: o.origin, unsupported: o.unsupported,
      fit: o.fit, cohort: measured(o) ? o.enterprise : "study",
      paths: o.rows.filter(r => r.h === o.rows.at(-1).h).map(r => ({ mode: r.mode, trajectory: r.trajectory })) })) });
}
