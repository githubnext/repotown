import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import RepoTown from "../../src/engine/index.js";
import { PUBLIC_FILES } from "../../src/engine-files.mjs";
import { samplePlan } from "./design.mjs";

const live = (root, id) => join(root, `live-${id}.json`);
const fitting = (root, id) => join(root, `live-${id}-fit.json`);
const evolving = (root, id) => join(root, `live-${id}-evolution.json`);
const campaign = (root, id) => join(root, `live-${id}-campaign.json`);
const town = (root, id) => join(root, `live-${id}-town.json`);
const key = row => JSON.stringify([row.seed, row.family, row.population]);
const TOWN_INTERVAL_MS = 900;

function publish(file, value) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  writeFileSync(temporary, JSON.stringify(value), { flag: "wx" });
  renameSync(temporary, file);
}

function readOptional(file) {
  try { return JSON.parse(readFileSync(file, "utf8")); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

function fitSummary({ config, seed, bestEpoch, steps, history }) {
  const { optimizer, loss, hidden, learningRate, epochs, preferences } = config;
  return { optimizer, loss, hidden, learningRate, epochs, preferences, seed, bestEpoch, steps,
    history: history.map(({ epoch, trainingLoss, validationLoss, gradients, clipping, inference }) =>
      ({ epoch, trainingLoss, validationLoss, gradient: gradients.mean, clipping, inference })) };
}

// Writes only observer files beside the registry, never sealed evidence.
export function studyProgress(root, id, objectives, now = () => performance.now()) {
  const state = { completed: 0, total: 0, arms: {}, current: null, objectives: objectives.map(o => ({ ...o, pairs: [] })) };
  const pending = new Map();
  let lastTown = -Infinity, lastFit = -Infinity;
  return step => {
    if (step.type === "campaign") {
      publish(campaign(root, id), { history: step.history, towns: step.towns, current: step.current });
      return;
    }
    if (step.type === "generation") {
      publish(evolving(root, id), { generations: step.generations, towns: step.towns });
      return;
    }
    if (step.type === "fit") {
      const at = now();
      if (at - lastFit < 250) return;
      lastFit = at;
      publish(fitting(root, id), { operation: step.operation, provisional: true, ...fitSummary(step) });
      return;
    }
    if (step.type === "town") {
      const at = now();
      if (step.hour < step.hours && at - lastTown < TOWN_INTERVAL_MS) return;
      lastTown = at;
      const { world, type: _type, ...cell } = step;
      const data = RepoTown.toState(world.model);
      data.events = [];
      publish(town(root, id), { ...cell, time: Date.now(), data });
      return;
    }
    if (step.type === "start") {
      Object.assign(state, { completed: 0, total: step.total, current: null,
        arms: Object.fromEntries(step.arms.map(name => [name, 0])) });
      for (const objective of state.objectives) objective.pairs = [];
      pending.clear();
    } else if (step.type === "run") {
      const { arm, seed, index, family, population, metrics } = step;
      state.completed = step.completed;
      state.arms[arm] = (state.arms[arm] ?? 0) + 1;
      state.current = { arm, seed, index, family, population };
      if (arm === "utility" || arm === "candidate") {
        const cell = pending.get(key(step)) ?? {};
        cell[arm] = metrics;
        pending.set(key(step), cell);
        if (cell.utility && cell.candidate) {
          pending.delete(key(step));
          for (const objective of state.objectives) {
            if (objective.family && objective.family !== family) continue;
            const a = cell.candidate[objective.metric], b = cell.utility[objective.metric];
            if (Number.isFinite(a) && Number.isFinite(b)) objective.pairs.push({ seed, index, family, candidate: a, utility: b });
          }
        }
      }
    } else return;
    publish(live(root, id), state);
  };
}

function studyFit(study, root) {
  if (!study.last("tune")) {
    const pending = readOptional(fitting(root, study.id));
    if (pending && !study.last(pending.operation)) return pending;
  }
  const operation = study.last("tune") ? "tune" : "train";
  if (!study.last(operation)) return null;
  const result = study.load(operation);
  const checkpoint = operation === "tune" ? result.winner?.best.checkpoint : result;
  const failures = result.failures ?? [result.failure].filter(Boolean);
  return { operation, provisional: false, failures, ...(checkpoint?.model && fitSummary(checkpoint)) };
}

const summary = r => r && ({ metric: r.metric, family: r.family ?? null, kind: r.kind, baseline: r.baselinePolicy, direction: r.direction,
  minimum: r.minimum ?? null, margin: r.margin ?? null, delta: r.delta, interval: r.interval, alpha: r.alpha, n: r.n, missing: r.missing,
  p: r.adjustedP ?? r.p ?? null, required: r.required, pass: r.pass, reasons: r.reasons ?? [] });

function sealedPairs(simulation, objectives) {
  const utility = new Map(simulation.arms.utility.map(row => [key(row), row]));
  return objectives.map(objective => ({ ...objective, pairs: simulation.arms.candidate.flatMap(row => {
    const base = utility.get(key(row));
    if (objective.family && objective.family !== row.family) return [];
    const a = row.metrics[objective.metric], b = base?.metrics[objective.metric];
    return Number.isFinite(a) && Number.isFinite(b) ? [{ seed: row.seed, family: row.family, candidate: a, utility: b }] : [];
  }) }));
}

export function snapshot(store, id, root) {
  const study = store.open(id), d = study.design, has = op => !!study.last(op);
  const simulation = has("simulate") ? study.load("simulate") : null;
  const evaluation = has("evaluate") ? study.load("evaluate") : null;
  const qualification = has("qualify") ? study.load("qualify") : null;
  const tuning = has("tune") ? study.load("tune") : null;
  const progress = readOptional(live(root, id));
  const sealed = simulation?.arms?.candidate && simulation.arms.utility;
  return {
    id, hypothesis: d.hypothesis, behavior: d.behavior, state: study.state, kind: d.kind,
    design: { workloads: d.workloads, populations: d.populations, seeds: d.seeds.simulation.length, horizons: d.simulation.horizons,
      arms: [...d.baselines, "candidate"], comparisons: d.comparisons, primary: d.primary, guardrails: d.guardrails,
      alpha: d.thresholds.alpha, power: d.thresholds.power, plan: samplePlan(d) },
    live: progress && { ...progress, objectives: sealed ? sealedPairs(simulation, d.primary) : progress.objectives },
    fit: studyFit(study, root),
    campaign: d.training.search !== "spsa" ? null : {
      iterations: (d.training.configurations - 1) / 3, sealed: !!tuning,
      ...(tuning ? { history: tuning.campaign?.history ?? [], towns: tuning.cost?.towns ?? 0, current: null } :
        readOptional(campaign(root, id)) ?? { history: [], towns: 0, current: null }),
    },
    evolution: !d.training.evolution ? null : tuning ? { generations: tuning.evolution?.generations ?? [], towns: tuning.cost?.towns ?? 0 } :
      readOptional(evolving(root, id)) ?? { generations: [], towns: 0 },
    prediction: evaluation && { passed: evaluation.passed, score: evaluation.metrics?.alternatives?.top1 ?? null, n: evaluation.metrics?.alternatives?.n ?? null,
      baselines: Object.fromEntries(Object.entries(evaluation.baselines ?? {}).map(([name, m]) => [name, m.alternatives?.top1 ?? null])) },
    outcome: simulation && { passed: simulation.passed, failures: simulation.failures ?? [simulation.failure].filter(Boolean),
      comparisons: (simulation.comparisons ?? []).filter(r => r.required || r.baselinePolicy === "utility").map(summary),
      pairs: sealed ? sealedPairs(simulation, d.primary) : null },
    qualification: qualification && { passed: qualification.passed, failures: qualification.failures, details: qualification.details ?? {} },
    phases: study.entries.filter(e => !["model-card", "dataset-card"].includes(e.operation)).map(e => {
      const value = e.artifact ? study.load(e.operation) : null;
      const reasons = value?.passed === false ? (value.failures ?? value.errors?.map(err => err.code ?? String(err)) ??
        value.violations?.map(v => v.family ?? String(v)) ?? [value.failure].filter(Boolean)) : [];
      return { phase: e.phase, operation: e.operation, state: e.state, passed: value?.passed !== false, reasons };
    }),
  };
}

const TYPES = { ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".jpg": "image/jpeg" };
const ENGINE = new Set(PUBLIC_FILES.filter(file => file.startsWith("engine/")).map(file => `/${file}`));
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
  "worker-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'";

export async function serveStudy(store, id, root, port = 0) {
  const page = readFileSync(new URL("./live-study.html", import.meta.url));
  const script = readFileSync(new URL("./live-study.js", import.meta.url));
  const publicRoot = new URL("../../public/", import.meta.url);
  try { readFileSync(new URL("engine/city.js", publicRoot)); }
  catch { throw new Error("Missing public/engine/city.js. Run npm run build first."); }
  let host;
  const server = createServer((request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    if (request.headers.host !== host) return response.writeHead(403).end();
    if (request.method !== "GET" && request.method !== "HEAD") return response.writeHead(405, { Allow: "GET, HEAD" }).end();
    const path = new URL(request.url, `http://${host}`).pathname;
    const send = (type, body) => {
      response.writeHead(200, { "Content-Type": type, "Content-Length": body.length });
      response.end(request.method === "HEAD" ? undefined : body);
    };
    try {
      if (path === "/") {
        response.setHeader("Content-Security-Policy", CSP);
        return send("text/html; charset=utf-8", page);
      }
      if (path === "/live-study.js") return send(TYPES[".js"], script);
      if (path === "/status") return send(TYPES[".json"], Buffer.from(JSON.stringify(snapshot(store, id, root))));
      if (path === "/town") {
        const view = readOptional(town(root, id));
        return view ? send(TYPES[".json"], Buffer.from(JSON.stringify(view))) : response.writeHead(204).end();
      }
      if (ENGINE.has(path)) return send(TYPES[extname(path)] ?? "application/octet-stream", readFileSync(new URL(`.${path}`, publicRoot)));
      return response.writeHead(404).end();
    } catch (error) {
      console.error(`Study dashboard: ${error.message}`);
      if (!response.headersSent) response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }).end("Could not read study evidence.");
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => { server.off("error", reject); resolve(); });
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("Study dashboard did not bind to a TCP port");
  }
  host = `127.0.0.1:${address.port}`;
  return { server, url: `http://${host}/` };
}
