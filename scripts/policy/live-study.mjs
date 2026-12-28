import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import RepoTown from "../../src/engine/index.js";
import { PUBLIC_FILES } from "../../src/engine-files.mjs";
import { samplePlan } from "./design.mjs";
import { publish } from "./files.mjs";

const live = (root, id) => join(root, `live-${id}.json`);
const fitting = (root, id) => join(root, `live-${id}-fit.json`);
const evolving = (root, id) => join(root, `live-${id}-evolution.json`);
const campaign = (root, id) => join(root, `live-${id}-campaign.json`);
const trajectory = (root, id) => join(root, `live-${id}-climb.json`);
const membership = (root, id) => join(root, `live-${id}-panel.json`);
const town = (root, id) => join(root, `live-${id}-town.json`);
const key = row => JSON.stringify([row.seed, row.family, row.population]);
const TOWN_INTERVAL_MS = 900;

function readOptional(file) {
  try { return JSON.parse(readFileSync(file, "utf8")); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

// The observer indexes immutable studies; it never supplies scores to the optimizer.
export function climbProgress(root, panel, reason = "") {
  const file = trajectory(root, panel.id);
  const climb = readOptional(file) ?? { panel: panel.id, seeds: panel.design.seeds.evolution?.length, history: [] };
  const rows = climb.history;
  return {
    start(trials) {
      if (rows.some((row, i) => row.experiment !== trials[i]?.id))
        throw new Error("Keep the full ordered campaign history when extending a climb");
      const added = trials.slice(rows.length);
      if (readOptional(membership(root, panel.id))) throw new Error("A campaign trial cannot also be a panel");
      for (const trial of added) {
        const owner = readOptional(membership(root, trial.id));
        if (owner && owner !== panel.id || readOptional(trajectory(root, trial.id)))
          throw new Error("Campaign belongs to another panel");
      }
      for (const { id, design } of added) {
        const { base, grid } = design.training;
        rows.push({ experiment: id, hidden: design.architectures[0], base, grid, reason: id === trials.at(-1).id ? reason : "" });
        publish(membership(root, id), panel.id);
      }
      if (added.length) publish(file, climb);
    },
    progress: trial => studyProgress(root, trial.id, trial.design.primary),
    record(result, inner) {
      const row = rows.find(r => r.experiment === result.experiment);
      if (row.result) return;
      row.result = result;
      row.inner = inner;
      publish(file, climb);
    },
  };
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

export function snapshot(store, id, root, climb = null) {
  const study = store.open(id), d = study.design, has = op => !!study.last(op);
  const simulation = has("simulate") ? study.load("simulate") : null;
  const evaluation = has("evaluate") ? study.load("evaluate") : null;
  const qualification = has("qualify") ? study.load("qualify") : null;
  const tuning = has("tune") ? study.load("tune") : null;
  const progress = readOptional(live(root, id));
  const sealed = simulation?.arms?.candidate && simulation.arms.utility;
  return {
    id, climb, hypothesis: d.hypothesis, behavior: d.behavior, state: study.state, kind: d.kind,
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

const TYPES = { ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const ASSETS = new Set(PUBLIC_FILES.filter(file => file === "favicon.svg" || file.startsWith("engine/")).map(file => `/${file}`));
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
  "worker-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'";

// Never serve the original report: it also contains model weights and playbook definitions.
export function fitSnapshot(report) {
  const invalid = () => { throw new Error("Expected a complete JSON report from policy fit"); };
  const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;
  const count = n => Number.isSafeInteger(n) && n > 0;
  const { objectives, design, development, holdout, split, asOf } = report ?? {};
  const actions = Object.keys(objectives ?? {});
  if (report?.version !== 1 || !report.exploratory || !actions.length || !count(design?.developmentSeeds) ||
      !count(design.holdoutSeeds) || !fraction(holdout?.simultaneous95Radius) ||
      ![split, asOf].every(s => typeof s === "string" && Number.isFinite(Date.parse(s))) ||
      !!development?.neural !== !!holdout.neural || !!development?.npc !== !!holdout.npc ||
      !!development?.hybrid !== !!holdout.hybrid || !!development?.ensemble !== !!holdout.ensemble ||
      (development?.ensemble && !development.hybrid)) invalid();
  const models = development?.neural ? ["books", "neural"] : ["books"];
  let selectors;
  if (report.npcSelectors || report.townSelector || development?.npc || development?.hybrid) {
    const list = report.npcSelectors;
    if (!development?.neural || !Array.isArray(list) || !list.length ||
        !list.every(s => s?.examples === 0 ? s.model === null : count(s?.examples) && !!s.model)) invalid();
    selectors = { total: list.length, trained: list.filter(s => s.model).length };
    if (!!selectors.trained !== !!development.npc) invalid();
    if (selectors.trained) models.push("npc");
    if (report.townSelector || development.hybrid) {
      const pooled = list.reduce((n, s) => n + s.examples, 0);
      if (report.townSelector?.examples !== pooled || !!report.townSelector.model !== !!pooled ||
          !!development.hybrid !== !!pooled) invalid();
      if (pooled) models.push("hybrid");
      if (development.ensemble) models.push("ensemble");
    }
  }
  const rules = actions.map(action => {
    const { key, horizons, targets, collection } = objectives[action] ?? {};
    if (typeof key !== "string" || !["pulls", "issues", "windows"].includes(collection) ||
        !Array.isArray(horizons) || !horizons.length || !horizons.every((h, i) => count(h) && (!i || h > horizons[i - 1])) ||
        !count(targets?.holdout?.count) || !Number.isSafeInteger(targets.censored) || targets.censored < 0) invalid();
    const series = [targets.holdout.rates], errors = [];
    for (const model of ["baseline", ...models]) {
      series.push(holdout[model]?.rates?.[action]);
      errors.push(holdout[model]?.errors?.[action]);
    }
    if (!series.every(s => Array.isArray(s) && s.length === horizons.length && s.every(fraction)) || !errors.every(fraction)) invalid();
    return { action, key, collection, horizons, count: targets.holdout.count, censored: targets.censored, series, errors };
  });
  const searches = models.map(model => {
    const { size, exhaustive, trials, frontier } = development?.[model] ?? {};
    if (typeof size !== "string" || !/^[1-9]\d*$/.test(size) || typeof exhaustive !== "boolean" ||
        !Array.isArray(trials) || !trials.length || !Array.isArray(frontier) || frontier[0] !== 0 ||
        !frontier.every(i => Number.isInteger(i) && i >= 0 && i < trials.length)) invalid();
    const points = trials.map(trial => actions.map(action => {
      const error = trial?.errors?.[action], choice = trial?.settings?.[action];
      if (!fraction(error) || !choice) invalid();
      if (Number.isInteger(choice.start)) return { error, start: choice.start };
      const level = model === "neural" ? choice.preference : choice.priority;
      if (typeof choice.timing !== "string" || !Number.isInteger(level)) invalid();
      return { error, timing: choice.timing, level };
    }));
    return { model, size, exhaustive, frontier, points };
  });
  return { rules, searches, selectors, split, asOf, radius: holdout.simultaneous95Radius,
    developmentSeeds: design.developmentSeeds, holdoutSeeds: design.holdoutSeeds };
}

export async function serveFit(report, port = 0) {
  const historyFit = fitSnapshot(report);
  return serveDashboard(port, path => path === "/status" ? { historyFit } : null);
}

export async function serveRepositoryFit(root, port = 0) {
  let completed;
  return serveDashboard(port, path => {
    if (path !== "/status") return null;
    const fit = readOptional(join(root, "repository-fit.json")) ?? { phase: "Waiting" };
    // A completed study may have only round and status in its progress snapshot.
    if (fit.phase === "Complete" && fit.proposals.some(p => !p.text) && /^[a-f0-9]{64}$/.test(fit.id)) {
      if (completed?.id !== fit.id) {
        const report = readOptional(join(root, "repository-fit", fit.id, "report.json"));
        completed = { id: fit.id, replies: report?.development.proposals.map(({ round, request, status, text }) =>
          ({ round, kind: request.kind, number: request.proposal, status, text })) ?? [] };
      }
      if (completed.replies.length) {
        const rounds = new Set(completed.replies.map(row => row.round));
        fit.proposals = [...completed.replies, ...fit.proposals.filter(row => !rounds.has(row.round))].sort((a, b) => a.round - b.round);
      }
    }
    return { repositoryFit: fit };
  });
}

export async function serveStudy(store, id, root, port = 0) {
  return serveDashboard(port, (path, searchParams) => {
    const panel = readOptional(membership(root, id)) ?? id;
    const climb = readOptional(trajectory(root, panel));
    const requested = searchParams.get("trial");
    if (climb) climb.follow = panel === id;
    if (requested && !climb?.history.some(row => row.experiment === requested)) return undefined;
    const active = climb?.history.find(row => !row.result) ?? climb?.history.at(-1);
    const selected = requested || (id === panel && active ? active.experiment : id);
    return path === "/status" ? snapshot(store, selected, root, climb) : readOptional(town(root, selected));
  });
}

async function serveDashboard(port, viewFor) {
  const page = readFileSync(new URL("./live-study.html", import.meta.url));
  const script = Buffer.from(`(${studyPage})();`);
  const publicRoot = new URL("../../public/", import.meta.url);
  try { readFileSync(new URL("engine/city.js", publicRoot)); }
  catch { throw new Error("Missing public/engine/city.js. Run npm run build first."); }
  let host;
  const server = createServer((request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    if (request.headers.host !== host) return response.writeHead(403).end();
    if (request.method !== "GET" && request.method !== "HEAD") return response.writeHead(405, { Allow: "GET, HEAD" }).end();
    const { pathname: path, searchParams } = new URL(request.url, `http://${host}`);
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
      if (path === "/status" || path === "/town") {
        const view = viewFor(path, searchParams);
        if (view === undefined) return response.writeHead(404).end();
        return view ? send(TYPES[".json"], Buffer.from(JSON.stringify(view))) : response.writeHead(204).end();
      }
      if (ASSETS.has(path)) return send(TYPES[extname(path)] ?? "application/octet-stream", readFileSync(new URL(`.${path}`, publicRoot)));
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

// Served as a standalone browser module. Keep Node imports outside this function.
function studyPage() {
  const $ = id => /** @type {HTMLElement} */ (document.getElementById(id));
  const epochInput = () => /** @type {HTMLInputElement} */ ($("epoch"));
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs = {}, ...kids) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) node.setAttribute(k, String(v));
    for (const kid of kids) node.append(kid);
    return node;
  };
  const html = (tag, attrs = {}, ...kids) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) node.setAttribute(k, String(v));
    node.append(...kids);
    return node;
  };
  const write = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
  const pill = (text, cls = "") => html("span", { class: `pill ${cls}`.trim() }, text);
  const FOCUSABLE = new Set(["BUTTON", "INPUT", "A", "SUMMARY", "SELECT", "TEXTAREA"]);

  /**
   * @template {HTMLElement} T
   * @param {T} node
   * @param {string} title
   * @param {string} body
   * @returns {T}
   */
  function setTip(node, title, body) {
    if (!node || !body) return node;
    node.dataset.tipTitle = title;
    node.dataset.tip = body;
    if (!FOCUSABLE.has(node.tagName) && !node.hasAttribute("tabindex")) node.tabIndex = 0;
    return node;
  }

  // Viewport-clamped accessible tooltip controller.
  const tipBox = $("tooltip");
  /** @type {HTMLElement | null} */
  let tipTarget = null;
  function placeTip(target) {
    if (!target || tipBox.hidden) return;
    const r = target.getBoundingClientRect();
    tipBox.style.left = "10px";
    tipBox.style.top = "10px";
    const w = tipBox.offsetWidth, h = tipBox.offsetHeight;
    const left = Math.min(Math.max(10, r.left + r.width / 2 - w / 2), Math.max(10, window.innerWidth - w - 10));
    const below = r.bottom + 8, above = r.top - h - 8;
    const top = below + h <= window.innerHeight - 10 || above < 10 ? below : above;
    tipBox.style.left = `${Math.round(left)}px`;
    tipBox.style.top = `${Math.round(Math.max(10, top))}px`;
  }
  function showTip(target) {
    if (!target?.dataset?.tip || target.dataset.tipDismissed === "1") return;
    if (tipTarget && tipTarget !== target) tipTarget.removeAttribute("aria-describedby");
    tipTarget = target;
    tipBox.replaceChildren(html("b", {}, target.dataset.tipTitle || "Concept"), target.dataset.tip);
    tipBox.hidden = false;
    target.setAttribute("aria-describedby", "tooltip");
    placeTip(target);
  }
  function hideTip(clearDismiss = false) {
    if (tipTarget) {
      tipTarget.removeAttribute("aria-describedby");
      if (clearDismiss) delete tipTarget.dataset.tipDismissed;
    }
    tipTarget = null;
    tipBox.hidden = true;
  }
  function findTipTarget(target) {
    const found = target instanceof Element ? target.closest("[data-tip]") : null;
    return found instanceof HTMLElement ? found : null;
  }
  document.addEventListener("pointerover", e => {
    const t = findTipTarget(e.target);
    if (t && t !== tipTarget) { delete t.dataset.tipDismissed; showTip(t); }
  });
  document.addEventListener("pointerout", e => {
    if (!tipTarget) return;
    if (e.relatedTarget instanceof Node && tipTarget.contains(e.relatedTarget)) return;
    if (document.activeElement === tipTarget) return;
    hideTip(true);
  });
  document.addEventListener("focusin", e => {
    const t = findTipTarget(e.target);
    if (t) { delete t.dataset.tipDismissed; showTip(t); }
  });
  document.addEventListener("focusout", () => hideTip(true));
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && tipTarget) { tipTarget.dataset.tipDismissed = "1"; hideTip(false); }
  });
  window.addEventListener("scroll", () => tipTarget && (tipTarget.isConnected ? placeTip(tipTarget) : hideTip(true)), { passive: true });
  window.addEventListener("resize", () => tipTarget && (tipTarget.isConnected ? placeTip(tipTarget) : hideTip(true)), { passive: true });

  async function copyCommand(button, text, idleLabel) {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else {
        const area = /** @type {HTMLTextAreaElement} */ (html("textarea", { value: text, style: "position:fixed;opacity:0" }));
        document.body.append(area); area.select(); document.execCommand("copy"); area.remove();
      }
      button.textContent = "✓ Copied";
      setTimeout(() => { if (button.isConnected) button.textContent = idleLabel; }, 1600);
    } catch { button.textContent = text; }
  }
  function copyBtn(label, command, title, tip, primary = false) {
    const b = html("button", { type: "button", class: `btn${primary ? " primary" : ""}` }, label);
    b.addEventListener("click", () => copyCommand(b, command, label));
    return setTip(b, title, `${tip} Copies: ${command}`);
  }

  const LABELS = { cappedHours: "Capped time to first review", reviewHours: "Time to first review", escapesPer100: "Escaped defects per 100 merges",
    diversity: "Action diversity", concentration: "Work concentration", merges: "Merges", unreviewed: "Unreviewed PRs" };
  const METRIC_TIPS = {
    cappedHours: "Hours from opening a pull request until its first review, capping unreviewed PRs at the simulation horizon so ignored PRs cannot hide from the average. Lower is faster.",
    reviewHours: "Hours from opening a reviewed pull request until its first review. Lower is faster.",
    escapesPer100: "Safety guardrail: production defects introduced per 100 merged pull requests. Ensures faster reviews don't come from sloppy rubber-stamping.",
    diversity: "Safety guardrail: Shannon entropy of NPC action types (0–1). Prevents a policy from collapsing into doing only one kind of task.",
    concentration: "Safety guardrail: share of work carried by the busiest NPCs. Ensures one developer isn't overloaded while teammates idle.",
    merges: "Total pull requests merged before the simulation horizon.",
    unreviewed: "Pull requests still waiting for a first review when the simulation ends.",
  };
  const ARM = { utility: "Utility", random: "Random", contextual: "Context", linear: "Linear", tiny: "Tiny NN", candidate: "Neural" };
  const ARM_TIPS = {
    utility: "Default hand-tuned RepoTown policy. Scores each eligible task from role fit, urgency, and queue age with zero learned weights.",
    candidate: "The new candidate policy combining trained neural decision adjustments (and evolved discrete preferences when enabled) on top of Utility.",
    random: "Sanity-check floor: chooses uniformly at random among eligible work offers.",
    contextual: "Non-neural lookup table that picks actions matching historical frequencies per role and queue state.",
    linear: "Simple weighted-sum model with no hidden layers. Tests whether a neural network actually beats a flat linear formula.",
    tiny: "Minimal 4-neuron baseline network. Tests whether a larger network adds real value over a tiny one.",
  };
  const WORKLOAD_TIPS = {
    standard: "Balanced everyday mix of issues, feature pull requests, AI coding agents, code reviews, and normal CI.",
    manual: "Human-only town (agents disabled) where NPCs handle every issue, pull request, and review directly.",
    lean: "Tight payroll budget (16 coins) testing how NPCs prioritize when capacity is scarce.",
    maintenance: "Technical-debt town balancing early feature delivery against ongoing remediation.",
    constrained: "Bottlenecked review capacity (2 reviewers, 40 coins) stressing review queues and handoffs.",
    slowCI: "Flaky and slow CI builds (50% flake, 20m build) testing check-failure recovery.",
    collaborative: "Frequent coordination meetings alongside AI coding agents.",
    intervention: "Player-directed review prioritization scenario.",
    mixed: "Multi-repository town with active issue triage and engineering management.",
  };
  const metricName = m => LABELS[m] ?? m;
  const hours = m => /hours$/i.test(m);
  // Time metrics are stored in hours; differences read better in minutes.
  const scale = m => hours(m) ? 60 : 1;
  const unit = m => hours(m) ? "min" : "";
  const fmt = (v, d = 1) => Number.isFinite(v) ? v.toFixed(d) : "—";
  const signed = (v, d = 1) => Number.isFinite(v) ? `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toFixed(d)}` : "—";
  const SHORT = { "Practical improvement not established": "short of target", "Statistical significance not established": "uncertainty too wide",
    "Missing paired observations": "missing pairs", "Too few independent seed blocks": "too few seeds", "Non-inferiority not established": "exceeded safety margin" };

  const PIPELINE = [
    ["design", "Register", "Freezes the hypothesis, metrics, seeds, budgets and pass criteria before any data is collected."],
    ["acquire", "Collect", "Runs synthetic towns under the logging policy and records every NPC decision with its eligible alternatives."],
    ["validate", "Validate", "Checks the schema, provenance and seeds, and reconciles recorded decisions with the engine's claims and completions."],
    ["analyze", "Analyze", "Summarizes feature distributions and correlations in the training towns only."],
    ["split", "Split", "Freezes training, validation and test groups so related towns never cross partitions, and reports coverage gaps."],
    ["baselines", "Baselines", "Scores simpler policies (utility, random, contextual, linear and a tiny network) as comparisons."],
    ["train", "Train", "Fits a neural policy to training decisions. The checkpoint with the lowest validation loss is restored."],
    ["tune", "Tune", "Compares fits on validation data. Evolution also ranks NPC preferences by goals in development towns. The winner is frozen before independent testing."],
    ["evaluate", "Hold-out", "Scores the frozen model once on unseen decisions, NPCs and repositories. This measures prediction, not town outcomes."],
    ["simulate", "Paired towns", "Runs every policy on the same seeds and schedules, then compares outcomes with the registered target and guardrails."],
    ["stress-test", "Stress", "Exercises unusual towns, such as outages, bursts and turnover, for invariant violations and input sensitivity."],
    ["benchmark", "Numerics", "Compares CPU and WebGPU inference and replays every recorded adjustment deterministically."],
    ["qualify", "Qualify", "Checks every mandatory gate. Exploratory pilots never qualify directly, and qualification never auto-activates a policy."]];
  const STEP = Object.fromEntries(PIPELINE.map(([op, name]) => [op, name]));
  const STATUS = { done: "Completed · passed", failed: "Completed · gate not met", active: "Running now", pending: "Waiting" };

  function pipeline(phases, active, extraFailed = new Map()) {
    const byOp = new Map(phases.map(p => [p.operation, p]));
    const firstOpen = PIPELINE.find(([op]) => !byOp.has(op))?.[0];
    const list = PIPELINE.map(([op, name, about], i) => {
      const entry = byOp.get(op);
      const reasons = entry?.reasons?.length ? entry.reasons : (extraFailed.get(op) ?? []);
      const isFailed = entry?.passed === false || extraFailed.has(op);
      const status = isFailed ? "failed" : entry ? "done" : active && op === firstOpen ? "active" : "pending";
      const mark = status === "done" ? "✓" : status === "failed" ? "!" : String(i + 1);
      const note = reasons.length ? `${about} Gate note: ${reasons.join("; ")}.` : about;
      const item = html("li", { class: `step ${status}` },
        html("span", { class: "mark", "aria-hidden": "true" }, mark),
        html("span", { class: "name" }, name),
        html("span", { class: "sr" }, `: ${STATUS[status]}`));
      return setTip(item, `${i + 1}. ${name} · ${STATUS[status]}`, note);
    });
    const key = list.map(li => `${li.className}:${li.dataset.tip}`).join("|");
    if ($("pipeline").dataset.key !== key) { $("pipeline").replaceChildren(...list); $("pipeline").dataset.key = key; }
    const last = phases.at(-1);
    const label = !active ? "All executed steps finished" : last ? `Latest: ${STEP[last.operation] ?? last.operation}` : "";
    write("pipeline-status", label);
    setTip($("pipeline-status"), "Pipeline status", !active ? "The study pipeline is no longer running. Orange (!) steps finished executing but missed a statistical or pilot rule." : "Steps execute left to right; pulsing indicates the step currently running.");
  }

  function stats(diffs) {
    const n = diffs.length, mean = n ? diffs.reduce((a, b) => a + b, 0) / n : NaN;
    const sd = n > 1 ? Math.sqrt(diffs.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : NaN;
    const half = n > 1 ? 1.96 * sd / Math.sqrt(n) : NaN;
    return { n, mean, lo: mean - half, hi: mean + half };
  }

  function running(objective, expected, sealed) {
    const s = scale(objective.metric), diffs = objective.pairs.map(p => (p.candidate - p.utility) * s);
    const svg = $("running"), W = 520, H = 240, L = 46, R = 16, T = 12, B = 30;
    const points = diffs.map((_, i) => stats(diffs.slice(0, i + 1)));
    const target = (objective.direction === "min" ? -1 : 1) * objective.minimum * s;
    const values = [0, target, ...points.flatMap(p => [p.mean, p.lo, p.hi]), ...(sealed?.interval ?? []).map(v => v * s)].filter(Number.isFinite);
    let lo = Math.min(...values), hi = Math.max(...values);
    const pad = (hi - lo || 1) * .12; lo -= pad; hi += pad;
    const n = Math.max(expected, diffs.length, 2);
    const x = i => L + (W - L - R) * (i / (n - 1)), y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    const kids = [];
    const step = niceStep(hi - lo);
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
      kids.push(el("line", { class: "axis", x1: L, x2: W - R, y1: y(v), y2: y(v), "stroke-opacity": .5 }),
        el("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, signed(v, step < 1 ? 1 : 0)));
    }
    kids.push(el("line", { class: "zero", x1: L, x2: W - R, y1: y(0), y2: y(0) }),
      el("line", { class: "target", x1: L, x2: W - R, y1: y(target), y2: y(target) }),
      el("text", { class: "target-label", x: W - R, y: y(target) - 6, "text-anchor": "end" }, `target ${signed(target, 0)} ${unit(objective.metric)}`));
    const band = /** @type {Array<[number, ReturnType<typeof stats>]>} */ (
      points.map((p, i) => /** @type {[number, ReturnType<typeof stats>]} */ ([i, p])).filter(([, p]) => Number.isFinite(p.lo))
    );
    if (band.length > 1) kids.push(el("path", { class: "band",
      d: `M${band.map(([i, p]) => `${x(i)},${y(p.hi)}`).join("L")}L${band.toReversed().map(([i, p]) => `${x(i)},${y(p.lo)}`).join("L")}Z` }));
    if (points.length) kids.push(el("path", { class: "line", d: `M${points.map((p, i) => `${x(i)},${y(p.mean)}`).join("L")}` }));
    if (points.length) kids.push(el("circle", { class: "mark", cx: x(points.length - 1), cy: y(points.at(-1).mean), r: 4.5 }));
    if (sealed?.interval) {
      const [a, b] = sealed.interval.map(v => v * s), xe = W - R + 2;
      kids.push(el("line", { class: sealed.pass ? "ci-pass" : "ci-fail", x1: xe, x2: xe, y1: y(a), y2: y(b) },
        el("title", {}, `Sealed 95% bootstrap interval: ${signed(a)} to ${signed(b)} ${unit(objective.metric)}`)),
        el("circle", { class: sealed.pass ? "pt-pass" : "pt-fail", cx: xe, cy: y(sealed.delta * s), r: 5 },
          el("title", {}, `Sealed mean difference: ${signed(sealed.delta * s)} ${unit(objective.metric)}`)));
    }
    kids.push(el("text", { x: L, y: H - 8 }, "0"), el("text", { x: W - R, y: H - 8, "text-anchor": "end" }, `${n} matched towns`),
      el("text", { x: (L + W - R) / 2, y: H - 8, "text-anchor": "middle" }, `${unit(objective.metric)} · candidate − utility`));
    svg.replaceChildren(...kids);
    const last = points.at(-1);
    svg.setAttribute("aria-label", last ? `After ${points.length} matched towns the mean difference is ${signed(last.mean)} ${unit(objective.metric)}` : "No matched towns yet");
    return last;
  }

  function niceStep(range) {
    const raw = range / 5, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
    return p * (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10);
  }

  function strip(objective, workloads) {
    const s = scale(objective.metric), svg = $("strip"), W = 520, H = 150, L = 16, R = 16, T = 10, B = 26;
    const diffs = objective.pairs.map(p => ({ ...p, d: (p.candidate - p.utility) * s }));
    const target = (objective.direction === "min" ? -1 : 1) * objective.minimum * s;
    const vals = [0, target, ...diffs.map(p => p.d)];
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = (hi - lo || 1) * .08; lo -= pad; hi += pad;
    const x = v => L + (W - L - R) * (v - lo) / (hi - lo);
    const kids = [el("line", { class: "axis", x1: L, x2: W - R, y1: H - B, y2: H - B })];
    const step = niceStep(hi - lo);
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step)
      kids.push(el("text", { x: x(v), y: H - 8, "text-anchor": "middle" }, signed(v, 0)));
    kids.push(el("line", { class: "zero", x1: x(0), x2: x(0), y1: T, y2: H - B }),
      el("line", { class: "target", x1: x(target), x2: x(target), y1: T, y2: H - B }));
    // Stack marks in bins so dense regions stay readable without random jitter.
    const bins = new Map(), size = 8;
    for (const p of diffs) {
      const bin = Math.round(x(p.d) / size), level = bins.get(bin) ?? 0;
      bins.set(bin, level + 1);
      const cx = x(p.d), cy = H - B - 7 - (level % 12) * 8;
      const alt = workloads.indexOf(p.family) % 2 === 1;
      kids.push(alt ? el("rect", { class: "mark alt", x: cx - 3.5, y: cy - 3.5, width: 7, height: 7, transform: `rotate(45 ${cx} ${cy})` },
        el("title", {}, `${p.family} · seed ${(p.index ?? 0) + 1} · ${signed(p.d)} ${unit(objective.metric)}`)) :
        el("circle", { class: "mark", cx, cy, r: 4 }, el("title", {}, `${p.family} · seed ${(p.index ?? 0) + 1} · ${signed(p.d)} ${unit(objective.metric)}`)));
    }
    if (diffs.length) {
      const m = diffs.reduce((a, p) => a + p.d, 0) / diffs.length;
      kids.push(el("line", { class: "line", x1: x(m), x2: x(m), y1: T, y2: H - B }));
    }
    svg.replaceChildren(...kids);
    const better = diffs.filter(p => objective.direction === "min" ? p.d < 0 : p.d > 0).length;
    svg.setAttribute("aria-label", `${diffs.length} matched towns; candidate better in ${better}`);
    const legend = workloads.map((w, i) => setTip(html("span", {}, html("i", { class: i % 2 ? "l-ring" : "l-dot" }), w), `Workload · ${w}`, WORKLOAD_TIPS[w] ?? `Simulated workload family '${w}'.`));
    const ties = diffs.filter(p => p.d === 0).length;
    legend.push(
      setTip(html("span", {}, html("i", { class: "l-line" }), "mean"), "Average paired difference", "Vertical green line marking the mean difference across all matched towns."),
      setTip(html("span", {}, `${better} better · ${ties} tied · ${diffs.length - better - ties} worse for the candidate`), "Win / tie / loss count", "How many individual matched towns improved, tied, or regressed under the candidate policy compared with default Utility."));
    $("strip-legend").replaceChildren(...legend);
  }

  function forest(comparisons, primary) {
    const rows = comparisons.filter(r => r.kind === "primary" && r.required);
    if (!rows.length) return;
    const objective = primary[0], s = scale(objective.metric), target = (objective.direction === "min" ? -1 : 1) * objective.minimum * s;
    const W = 640, rowH = 34, T = 18, B = 26, L = 110, R = 164, H = T + B + rows.length * rowH;
    const vals = [0, target, ...rows.flatMap(r => (r.interval ?? [r.delta]).map(v => v * s))].filter(Number.isFinite);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = (hi - lo || 1) * .1; lo -= pad; hi += pad;
    const x = v => L + (W - L - R) * (v - lo) / (hi - lo);
    const kids = [];
    const step = niceStep(hi - lo);
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step)
      kids.push(el("text", { x: x(v), y: H - 6, "text-anchor": "middle" }, signed(v, 0)));
    kids.push(el("line", { class: "zero", x1: x(0), x2: x(0), y1: T - 8, y2: H - B }),
      el("line", { class: "target", x1: x(target), x2: x(target), y1: T - 8, y2: H - B }),
      el("text", { class: "target-label", x: x(target), y: T - 10, "text-anchor": "middle" }, "target"));
    rows.forEach((r, i) => {
      const cy = T + i * rowH + rowH / 2, [a, b] = (r.interval ?? [r.delta, r.delta]).map(v => v * s);
      const who = ARM[r.baseline] ?? r.baseline;
      const tipText = `Candidate vs ${who}: ${signed(r.delta * s)} ${unit(objective.metric)} (95% CI ${signed(a)} to ${signed(b)} ${unit(objective.metric)}, Holm p ${fmt(r.p, 3)}). ${ARM_TIPS[r.baseline] ?? ""}`;
      kids.push(
        el("g", {}, el("title", {}, tipText),
          el("text", { class: "row-label", x: 0, y: cy + 4 }, `vs ${who}`),
          el("line", { class: r.pass ? "ci-pass" : "ci-fail", x1: x(a), x2: x(b), y1: cy, y2: cy }),
          el("circle", { class: r.pass ? "pt-pass" : "pt-fail", cx: x(r.delta * s), cy, r: 5.5 }),
          el("text", { x: W - R + 10, y: cy - 2 }, `${signed(r.delta * s)} ${unit(objective.metric)}`),
          el("text", { class: r.pass ? "ok" : "bad", x: W - R + 10, y: cy + 12 }, r.pass ? "✓ passed" : `! ${SHORT[r.reasons[0]] ?? "not passed"}`)));
    });
    kids.push(el("text", { x: (L + W - R) / 2, y: H + 10, "text-anchor": "middle" }, `${unit(objective.metric)} · candidate − comparator · 95% intervals`));
    const svg = el("svg", { class: "chart", viewBox: `0 0 ${W} ${H + 14}`, role: "img",
      "aria-label": rows.map(r => `versus ${r.baseline}: ${signed(r.delta * s)} ${unit(objective.metric)}, ${r.pass ? "passed" : "not passed"}`).join("; ") }, ...kids);
    const chips = html("div", { class: "facts", style: "margin-top:8px" }, ...rows.map(r => {
      const who = ARM[r.baseline] ?? r.baseline;
      const [a, b] = (r.interval ?? [r.delta, r.delta]).map(v => v * s);
      return setTip(pill(`vs ${who}: ${signed(r.delta * s)} ${unit(objective.metric)}`, r.pass ? "accent" : "warn"),
        `Candidate vs ${who}`,
        `${ARM_TIPS[r.baseline] ?? ""} Mean difference: ${signed(r.delta * s)} ${unit(objective.metric)}, 95% interval ${signed(a)} to ${signed(b)} ${unit(objective.metric)}, Holm-adjusted p = ${fmt(r.p, 3)}. ${r.pass ? "Entire 95% interval cleared the target." : `Missed because: ${r.reasons.join("; ")}.`}`);
    }));
    $("forest").replaceChildren(svg, chips);
  }

  const GUARDRAIL_HEADERS = [
    ["Guardrail vs utility", "Guardrail metric", "Safety metric checked against default Utility to ensure speed gains do not cause hidden harm."],
    ["Δ", "Mean difference (Δ)", "Average (Candidate − Utility) across matched towns."],
    ["95% interval", "95% bootstrap interval", "Plausible range of the difference across town seeds. The worst end of this range must stay inside the allowed safety margin."],
    ["Margin", "Allowed safety margin", "Maximum regression tolerated relative to default Utility before the guardrail fails."],
    ["Result", "Non-inferiority check", "'✓ non-inferior' means the 95% confidence interval proves the candidate is not worse than Utility beyond the allowed margin."],
  ];

  function guardrails(comparisons) {
    const rows = comparisons.filter(r => r.kind === "guardrail" && r.baseline === "utility");
    if (!rows.length) return $("guardrails").replaceChildren();
    const table = html("table", {}, html("caption", { class: "sr" }, "Guardrails versus utility"),
      html("thead", {}, html("tr", {}, ...GUARDRAIL_HEADERS.map(([label, title, body]) => html("th", { scope: "col" }, setTip(html("span", {}, label), title, body))))),
      html("tbody", {}, ...rows.map(r => {
        const name = metricName(r.metric);
        const resultNode = setTip(html("span", {}, r.pass ? "✓ non-inferior" : `! ${r.reasons.map(x => SHORT[x] ?? x).join("; ") || "limit exceeded"}`),
          `${name} · ${r.pass ? "Safe" : "Safety gate missed"}`,
          r.pass ? `The 95% interval stayed within the ${fmt(r.margin, 2)} safety margin relative to Utility.` : `Could not prove safety within the ${fmt(r.margin, 2)} margin (${r.reasons.join("; ")}).`);
        return html("tr", {},
          html("td", {}, setTip(html("span", {}, name), name, METRIC_TIPS[r.metric] ?? "Safety guardrail metric.")),
          html("td", {}, signed(r.delta, 3)),
          html("td", {}, r.interval ? `${signed(r.interval[0], 3)} to ${signed(r.interval[1], 3)}` : "—"),
          html("td", {}, fmt(r.margin, 2)),
          html("td", { class: r.pass ? "pass" : "fail" }, resultNode));
      })));
    const heading = setTip(html("div", { class: "label", style: "margin:14px 0 4px; display:inline-block" }, "Safety guardrails"),
      "Safety guardrails (non-inferiority)",
      "Even if a policy speeds up reviews, it cannot ship if it leaks more bugs, starves other tasks, or burns out one developer.");
    $("guardrails").replaceChildren(heading, table);
  }

  let fit = null, fitRenderKey = "";
  const compact = v => Number(v.toPrecision(4)).toString();
  const INFER_HEADERS = [
    ["Offer", "Eligible work offer", "A candidate action and target item that this NPC was allowed to pick at this moment."],
    ["Utility", "Baseline Utility score", "Score assigned by RepoTown's default hand-crafted rules before any neural adjustment."],
    ["Adjustment", "Learned preference + neural residual", "Bounded, quantized nudge (1/1024-point ticks, up to ±8 points scaled by model authority) added by the discrete action preference and neural network at the selected epoch."],
    ["Score", "Combined decision score", "Utility + Adjustment. In live towns, the NPC selects the offer with the highest combined score."],
  ];

  function inspectEpoch(epoch) {
    const h = fit.history[epoch - 1], sample = h.inference, slider = epochInput();
    slider.value = String(epoch);
    write("epoch-label", `Epoch ${epoch} / ${fit.history.length}`);
    write("gradient", `Mean gradient norm ${compact(h.gradient)} · ${fmt(100 * h.clipping, 1)}% clipped · ${fit.steps} total steps`);
    setTip($("gradient"), "Gradient & optimizer stability",
      `Gradient norm (${compact(h.gradient)}) measures how steeply weights moved during epoch ${epoch}. Clipping (${fmt(100 * h.clipping, 1)}%) caps oversized updates so rare spikes cannot destabilize training across ${fit.steps} total update steps.`);
    const values = fit.history.flatMap(p => [p.trainingLoss, p.validationLoss]);
    const lo = Math.min(...values), hi = Math.max(...values);
    const x = i => fit.history.length === 1 ? 280 : 62 + (i - 1) * 448 / (fit.history.length - 1);
    const y = v => hi === lo ? 62 : 110 - 96 * (v - lo) / (hi - lo);
    const kids = [];
    for (const v of new Set([lo, (lo + hi) / 2, hi])) kids.push(
      el("line", { class: "axis", x1: 62, x2: 510, y1: y(v), y2: y(v) }),
      el("text", { x: 56, y: y(v) + 4, "text-anchor": "end" }, compact(v)));
    kids.push(el("line", { class: "zero", x1: x(epoch), x2: x(epoch), y1: 6, y2: 118 }));
    for (const [key, cls] of [["trainingLoss", "line"], ["validationLoss", "target"]]) {
      kids.push(el("polyline", { class: cls, fill: "none", points: fit.history.map(p => `${x(p.epoch)},${y(p[key])}`).join(" ") }),
        el("circle", { cx: x(epoch), cy: y(h[key]), r: 4, fill: cls === "line" ? "var(--ui-accent)" : "var(--ui-info)" }));
    }
    $("loss").replaceChildren(...kids);
    const summary = `Epoch ${epoch}: training loss ${compact(h.trainingLoss)}, validation loss ${compact(h.validationLoss)}`;
    slider.setAttribute("aria-valuetext", summary);
    $("loss").setAttribute("aria-label", summary);
    write("training-loss", compact(h.trainingLoss));
    write("validation-loss", compact(h.validationLoss));
    write("decision", `Validation · epoch ${epoch}`);
    if (!sample) {
      $("offers").replaceChildren();
      return write("inference-note", "No validation decision with alternatives in this cohort.");
    }
    const rows = sample.offers.map(o => {
      const label = html("td", {}, `${o.rank}. ${o.action} ${o.target}`);
      if (o.recorded) label.append(setTip(html("small", {}, "Recorded choice"), "Logged historical choice", "The action the logging policy actually took when this validation town was recorded."));
      return html("tr", {}, label, html("td", {}, fmt(o.utility, 3)), html("td", {}, signed(o.adjustment, 3)),
        html("td", {}, fmt(o.utility + o.adjustment, 3)));
    });
    $("offers").replaceChildren(html("table", {}, html("caption", { class: "sr" }, "Validation offers ranked by the model"),
      html("thead", {}, html("tr", {}, ...INFER_HEADERS.map(([label, title, body]) => html("th", { scope: "col" }, setTip(html("span", {}, label), title, body))))),
      html("tbody", {}, ...rows)));
    write("inference-note", `First eligible ${sample.role} example · showing ${rows.length} of ${sample.total} offers. ` +
      `The model ${sample.offers[0].recorded ? "matches" : "differs from"} the recorded choice. Adjustments are bounded preferences, not probabilities.`);
  }

  function fitting(next) {
    if (!next && fit) {
      fit = null;
      fitRenderKey = "";
      $("fit-history").hidden = true;
      $("fit-status").className = "pill";
      write("fit-status", "Waiting");
      write("fit-note", "Waiting for the next fit.");
      write("fit-failures", "");
      write("decision", "Waiting");
      $("offers").replaceChildren();
      write("inference-note", "");
    }
    if (!next) return;
    const key = `${next.operation}:${next.provisional}:${next.seed}:${next.history?.length ?? 0}:${next.bestEpoch ?? 0}:${(next.failures ?? []).join("|")}`;
    if (key === fitRenderKey) return;
    const slider = epochInput();
    const wasProvisional = fit?.provisional ?? true;
    const prevMax = fit?.history?.length ?? 0;
    const userScrubbed = fit && wasProvisional && Number(slider.value) > 0 && Number(slider.value) < prevMax;
    fit = next;
    fitRenderKey = key;
    const status = next.provisional ? "Fitting live" : !next.history ? "No checkpoint" : next.operation === "tune" ? "✓ Frozen candidate" : "First fit";
    $("fit-status").className = `pill ${next.provisional ? "live" : next.history ? "accent" : "warn"}`;
    write("fit-status", status);
    setTip($("fit-status"), "Checkpoint status", next.provisional ? "Optimizer is actively updating neural weights epoch by epoch." : next.operation === "tune" ? "Winning neural checkpoint + discrete preferences selected during Tune and frozen before final testing." : "Initial neural fit completed before hyperparameter/evolution tuning.");
    write("fit-failures", next.failures?.join("; ") ?? "");
    $("fit-history").hidden = !next.history;
    if (!next.history) {
      write("fit-note", "No eligible model to inspect.");
      write("decision", "Unavailable");
      $("offers").replaceChildren();
      return write("inference-note", "Inference requires a fitted checkpoint.");
    }
    const isSarah = next.optimizer === "sarah";
    const method = isSarah ? "SARAH · recursive gradient descent" : "Mini-batch SGD";
    const profile = preferences(next.preferences);
    write("fit-note", `${method} · ${next.loss} loss · ${next.hidden.length ? `ReLU ${next.hidden.join(" × ")}` : "linear"} · rate ${next.learningRate} · ${next.seed}` +
      (profile ? ` · ${profile}` : ""));
    setTip($("fit-note"), "Training recipe",
      `${isSarah ? "SARAH (Stochastic Recursive Gradient Algorithm) computes an exact full-dataset gradient anchor each epoch and updates along low-variance recursive differences." : "Mini-batch SGD updates weights from noisy random slices of decisions."} Architecture: ${next.hidden.length ? `hidden ReLU layers (${next.hidden.join(" × ")})` : "linear weights"}, learning rate ${next.learningRate}${profile ? `, plus discrete action preferences (${profile})` : ""}.`);
    slider.max = String(next.history.length);
    slider.disabled = next.history.length === 1;
    write("best", `Best epoch ${next.bestEpoch}`);
    const targetEpoch = next.provisional ? (userScrubbed ? Math.min(Number(slider.value), next.history.length) : next.history.length) : next.bestEpoch;
    inspectEpoch(targetEpoch);
  }
  epochInput().addEventListener("input", () => fit?.history && inspectEpoch(Number(epochInput().value)));
  $("best").addEventListener("click", () => fit?.history && inspectEpoch(fit.bestEpoch));

  function preferences(profile) {
    return Object.entries(profile ?? {}).map(([k, v]) => `${k} ${v || 0}`).join(" · ");
  }

  let lastTrajectory = "";
  function campaignHistory(s) {
    if (!s.climb) return;
    const key = JSON.stringify([s.id, s.climb]);
    if (key === lastTrajectory) return;
    lastTrajectory = key;
    const { history, seeds } = s.climb, { primary, guardrails } = s.design;
    const number = id => history.findIndex(row => row.experiment === id) + 1;
    const complete = history.filter(row => row.result);
    const leader = complete.at(-1)?.result.leader;
    $("trajectory").hidden = false;
    write("trajectory-title", `Campaign history · ${complete.length} of ${history.length} scored`);
    write("trajectory-leader", leader ? `Best so far · #${number(leader)}` : "No eligible leader");
    write("trajectory-note", `${metricName(primary[0].metric)} vs Utility · Positive favors the goal. Compare only the shared panel (${seeds} seeds), not each campaign’s own tuning towns. Select a campaign to inspect every step below.`);
    if (s.climb.follow && new URLSearchParams(location.search).has("trial"))
      $("trajectory-note").append(" ", html("a", { href: "/" }, "Follow latest campaign"));
    const list = $("trajectory-list");
    const delta = (value, metric) => `${signed(value * scale(metric), hours(metric) ? 1 : 3)} ${unit(metric)}`.trim();
    const score = fitness => fitness ? delta(fitness.primary[0], primary[0].metric) : "—";
    list.replaceChildren(...history.map(({ experiment, base, hidden, grid, reason, result, inner }, i) => {
      const current = s.id === experiment, panel = result?.fitness;
      const failed = result?.failures.length, best = leader === experiment;
      const missed = guardrails.filter(({ margin }, j) => (panel ?? inner)?.guardrails[j] < -margin);
      const rejection = missed.length ? `${panel ? "Panel" : "Tuning"} miss: ${missed.map(g => metricName(g.metric)).join(", ")}` :
        result?.failures.join("; ");
      const label = !result ? i === complete.length ? "Awaiting score" : "Queued" : failed ? rejection :
        best ? "Best so far" : result.improved ? "Previous leader" : "No improvement";
      const recipe = preferences(base?.preferences) || `${base?.loss ?? "choice"} · ${hidden.length ? `${hidden.join("×")} hidden` : "linear"}`;
      const link = html("a", { href: `?trial=${experiment}`, "aria-current": current ? "page" : null },
        `#${i + 1} · ${recipe}${current ? " · Viewing" : ""}`);
      const row = html("div", { class: "row" }, link, html("span", { class: "num" }, `Tuning ${score(inner)}`),
        html("span", { class: "num" }, `Panel ${score(panel)}`), html("strong", { class: failed ? "miss" : best ? "best" : "" }, label));
      const settings = Object.entries({ ...base, ...grid }).filter(([name]) => name !== "preferences")
        .map(([name, value]) => `${name} ${Array.isArray(value) ? value.join("–") : value}`);
      const details = html("details", {}, html("summary", {}, reason || "Recipe and scores"),
        html("p", { class: "num" }, [`Hidden [${hidden}]`, ...settings].join(" · ")));
      if (list.children[i]?.querySelector("details")?.open) details.open = true;
      if (result) {
        details.append(html("p", {}, `Validation ${fmt(result.validation, 4)} · ${result.cost.fits} fits · ${result.cost.towns} tuning runs · ${result.leader ? `Leader #${number(result.leader)}` : "No leader"} · ${result.stalls} consecutive misses`));
        for (const [name, fitness] of [["Tuning", inner], ["Panel", panel]]) {
          if (!fitness) continue;
          const goals = primary.map(({ metric }, j) => `${metricName(metric)} ${delta(fitness.primary[j], metric)}`);
          const gates = guardrails.map(({ metric, margin }, j) =>
            `${metricName(metric)} ${delta(fitness.guardrails[j], metric)}${fitness.guardrails[j] < -margin ? " (miss)" : ""}`);
          details.append(html("p", {}, `${name}: ${[...goals, ...gates].join(" · ")}`));
        }
      }
      details.append(html("p", { class: "num" }, experiment));
      return html("li", {}, row, details);
    }));
  }

  function campaign(result, design) {
    const { history, iterations, current, towns, sealed } = result;
    const goal = design.primary[0];
    $("evolution").hidden = false;
    write("evolution-title", "Optimization campaign · SPSA + Adam");
    setTip($("evolution-title"), "Simultaneous perturbation", "Two opposite probes on the same development towns estimate the gradient. Adam uses past gradients to scale each update. The best eligible fit is kept, not necessarily the last.");
    setTip($("rollouts"), "Development runs", "Completed development simulations, including the shared Utility reference. Independent towns are counted separately below.");
    const stage = current ? ["testing update", "positive probe", "negative probe"][current.i % 3] : "waiting";
    const label = sealed ? (history.at(-1)?.leader?.eligible ? "Selection frozen" : "Selection failed") :
      current?.i === 0 ? "Testing midpoint" : current ? `Step ${current.step} · ${stage}` : history.length ? "Selecting" : "Waiting for training";
    write("rollouts", `${label} · ${history.at(-1)?.step ?? 0}/${iterations} steps · ${towns} development runs`);
    write("search-note", "Each step shows the best settings so far against Utility on development towns. Lower probe loss guides the next step. Only independent evidence can qualify the winner.");
    $("generations").replaceChildren(...history.map(({ step, leader, plus, minus, skipped }) => {
      const card = html("div", {}, html("b", {}, `${step ? `Step ${step}` : "Start"} · ${leader ? `Trial ${leader.i + 1}` : "No valid fit"}`));
      if (step) card.append(html("span", {}, skipped ? "Skipped: incomplete probe pair" : `Loss (+): ${fmt(plus, 3)} · (−): ${fmt(minus, 3)}`));
      if (leader) {
        const { values, fitness, eligible } = leader;
        const labels = { clip: "Clip", learningRate: "Learning rate", maximum: "Maximum", decay: "Decay" };
        card.append(html("span", {}, Object.entries(values).map(([key, value]) => `${labels[key]} ${value.toPrecision(3)}`).join(" · ")),
          html("span", {}, `${metricName(goal.metric)}: ${signed(fitness.primary[0] * scale(goal.metric))} ${unit(goal.metric)} toward goal`),
          html("span", {}, `${fitness.met}/${design.primary.length} goals met · ${fitness.missed} guardrail misses`),
          html("span", {}, eligible ? "Eligible for selection" : "Not eligible for selection"));
      }
      return card;
    }));
  }

  function evolution(result, design) {
    if (!result) return;
    $("evolution").hidden = false;
    write("rollouts", `${result.towns} development runs`);
    const goal = design.primary[0];
    $("generations").replaceChildren(...result.generations.map(({ round, leader, fitness, preferences: profile }) => {
      const card = html("div", {}, setTip(html("b", {}, `Generation ${round + 1} · ${leader === null ? "No eligible candidate" : `Genome ${leader + 1}`}`),
        `Evolution generation ${round + 1}`,
        "Each generation mutates discrete NPC action preferences (−4 to +4 per work category), pairs them with neural weights, and keeps the highest goal-attaining genome on development towns."));
      if (fitness) card.append(
        setTip(html("span", {}, preferences(profile)), "Discrete action preferences", "Integer nudges (−4 to +4, scaled by ¼ before tanh) boosting or dampening specific action types such as review, repair, or delegate."),
        setTip(html("span", {}, `${metricName(goal.metric)}: ${signed(fitness.primary[0] * scale(goal.metric))} ${unit(goal.metric)} toward goal`), "Development goal progress", "Positive minutes mean this genome beat default Utility toward the primary goal on tuning towns."),
        setTip(html("span", {}, `${fitness.met}/${design.primary.length} goals met · ${fitness.missed} guardrail misses`), "Selection fitness check", "Candidates that satisfy safety guardrails and primary goals always outrank candidates that break guardrails."));
      return card;
    }));
  }

  function prediction(p) {
    if (!p) return;
    const rows = /** @type {Array<[string, number]>} */ (
      [["candidate", p.score], ...Object.entries(p.baselines).filter(([k]) => k !== "candidate")].filter(([, v]) => Number.isFinite(v))
    );
    const W = 520, rowH = 26, L = 80, R = 56, H = rows.length * rowH;
    const kids = rows.flatMap(([name, v], i) => {
      const cy = i * rowH, who = ARM[name] ?? name;
      return [el("g", {}, el("title", {}, `${who}: ${(100 * v).toFixed(1)}% agreement on held-out decisions. ${ARM_TIPS[name] ?? ""}`),
        el("text", { class: "row-label", x: 0, y: cy + 16 }, who),
        el("rect", { class: "bar-bg", x: L, y: cy + 5, width: W - L - R, height: 14, rx: 3 }),
        el("rect", { class: `bar ${name === "candidate" ? "hero" : ""}`, x: L, y: cy + 5, width: (W - L - R) * v, height: 14, rx: 3 }),
        el("text", { x: W - R + 8, y: cy + 16 }, `${(100 * v).toFixed(1)}%`))];
    });
    const note = setTip(html("p", { class: "note" }, `${p.n ?? "—"} held-out decisions with alternatives · ${p.passed ? "✓ independent prediction check passed" : "! independent prediction check missed"}`),
      "Hold-out prediction test",
      "Evaluates the frozen model once on unseen repositories and NPCs. Even when a policy changes priorities (lowering imitation accuracy), live town outcomes decide whether those new priorities actually help.");
    $("prediction").replaceChildren(el("svg", { class: "chart", viewBox: `0 0 ${W} ${H}`, role: "img",
      "aria-label": rows.map(([n, v]) => `${n} ${(100 * v).toFixed(1)}%`).join(", ") }, ...kids), note);
  }

  function arms(live, design, simDone) {
    const totalExpected = design.seeds * design.workloads.length * design.populations.length * design.arms.length;
    if (!live?.total && !simDone) return;
    const total = live?.total ?? totalExpected;
    const names = live?.arms ? Object.keys(live.arms) : design.arms;
    const per = total / names.length;
    const order = ["utility", "candidate", ...names.filter(a => a !== "utility" && a !== "candidate")];
    $("arms").replaceChildren(...order.filter(a => names.includes(a)).map(a => {
      const n = simDone ? per : (live?.arms?.[a] ?? 0);
      const who = ARM[a] ?? a;
      return html("div", { class: `arm${a === "candidate" ? " hero" : ""}${!simDone && live?.current?.arm === a && live.completed < total ? " now" : ""}` },
        setTip(html("span", { class: "who" }, who), `${who} policy arm`, ARM_TIPS[a] ?? `Policy arm '${who}'.`),
        html("div", { class: "track", role: "progressbar", "aria-label": `${who} runs`, "aria-valuemin": 0, "aria-valuemax": per, "aria-valuenow": n },
          html("div", { class: "fill", style: `width:${100 * n / per}%` })),
        html("span", { class: "n" }, `${n}/${per}`));
    }));
    const doneCount = simDone ? total : (live?.completed ?? 0);
    write("arms-total", simDone ? `✓ All ${total} / ${total} town runs complete` : `${doneCount} / ${total} town runs`);
  }

  function renderSummary(s, { simDone, runsDone, qualifiedDone, simulating, completedRuns, totalRuns, nextStep, sealedPrimary }) {
    const d = s.design, target = d.primary[0], sc = scale(target.metric), u = unit(target.metric);
    const reqSeeds = d.plan?.[0]?.required ?? 45, powerPct = Math.round((d.plan?.[0]?.expectedPower ?? 0) * 100);
    const card = $("summary-card"), badge = $("summary-badge");
    const items = [], actions = [];

    const item = (kicker, pillText, pillTone, tipTitle, tipBody, text) => {
      const box = html("div", { class: "takeaway" },
        html("header", {}, setTip(html("span", { class: "label" }, kicker), tipTitle, tipBody), pill(pillText, pillTone)),
        html("p", {}, text));
      items.push(box);
    };

    const stopped = s.campaign && !qualifiedDone && s.phases.find(p => !p.passed && ["validate", "baselines", "train", "tune"].includes(p.operation));
    const trial = s.climb?.history.find(row => row.experiment === s.id)?.result;
    if (trial && !s.prediction && !qualifiedDone) {
      const rejected = trial.failures.length > 0;
      card.className = `card summary-card tone-${rejected ? "warn" : "info"}`;
      badge.className = `pill ${rejected ? "warn" : "info"}`;
      write("summary-badge", "Development only");
      setTip(badge, "Development decision", "A panel score is not a qualification result.");
      write("summary-title", rejected ? trial.failures.join("; ") : "Campaign scored on the development panel.");
      item("Selection", rejected ? "Rejected" : "Eligible", rejected ? "warn" : "info", "Development result",
        "Only the frozen finalist proceeds to independent evaluation.", "The independent test remains sealed. Development scores do not establish qualification.");
      write("cta-title", "Inspect the campaign trajectory");
      write("cta-body", "Select a campaign above to review its tuning steps and guardrails.");
      actions.push(copyBtn("Copy study ID", s.id, "Experiment ID", "Copies the registered experiment identifier."));
    } else if (stopped) {
      card.className = "card summary-card tone-warn";
      badge.className = "pill warn";
      write("summary-badge", "Campaign stopped");
      write("summary-title", "No eligible selection. The independent test remains sealed.");
      item("Development gate", stopped.operation, "warn", "Campaign stopped", "A failed development gate cannot be bypassed.", stopped.reasons.join("; "));
      write("cta-title", "Review the development evidence");
      write("cta-body", "Use a fresh experiment and seeds for a revised design.");
      actions.push(copyBtn("Copy study ID", s.id, "Experiment ID", "Copies the registered experiment identifier."));
    } else if (!runsDone) {
      card.className = "card summary-card tone-info";
      badge.className = "pill live";
      write("summary-badge", simulating ? `Simulating ${completedRuns}/${totalRuns}` : `Running · ${nextStep}`);
      setTip(badge, "Experiment running", "This dashboard polls every second and updates charts automatically as evidence arrives.");
      write("summary-title", simulating ?
        `Simulation in progress: running town ${Math.min(completedRuns + 1, totalRuns)} of ${totalRuns}.` :
        `Experiment in progress: currently on step "${nextStep}".`);
      const search = s.campaign;
      item("1 · Run status", "In progress", "info", "Active background run", "Wait for all 13 pipeline steps to finish before interpreting final pass/fail gates.",
        simulating ? `${completedRuns} of ${totalRuns} matched town runs have finished. The city viewer below updates live as simulated hours advance.` :
        search && !search.sealed ? `SPSA + Adam: ${search.history.at(-1)?.step ?? 0} of ${search.iterations} steps complete. ${search.towns} development runs so far. The independent test remains sealed.` :
        "Offline preparation and model fitting run before the paired town simulations start.");
      item("2 · Study type", `${s.kind}`, "", "Exploratory vs confirmatory", "Exploratory studies search cheaply on few seeds; confirmatory studies verify one frozen candidate on full-power unseen seeds.",
        s.kind === "exploratory" ? `This ${d.seeds}-seed exploratory pilot (~${powerPct}% statistical power) searches ideas fast; qualifying a model always requires a later ${reqSeeds}-seed confirmatory study.` :
        `This confirmatory study tests one frozen hypothesis across ${d.seeds} seeds.`);
      write("cta-title", "No action needed while runs complete");
      write("cta-body", "Keep this tab open to watch training, evolution, and paired town simulations finish, or resume via CLI if no runner is active.");
      const command = s.campaign ? "campaign" : "qualify";
      if (!s.climb) actions.push(copyBtn(`Copy ${command} command`, `node scripts/policy.mjs ${command} ${s.id}`, "Run remaining steps", "Executes any remaining pipeline steps up to qualification."));
    } else if (s.state === "Qualified" || s.qualification?.passed) {
      card.className = "card summary-card tone-ok";
      badge.className = "pill accent";
      write("summary-badge", "✓ Qualified");
      setTip(badge, "Model qualified", "Every statistical, safety, stress, and numerical parity gate passed on confirmatory unseen seeds.");
      write("summary-title", "Simulation complete: the candidate NPC policy passed every qualification gate.");
      item("1 · Simulation status", "✓ Complete", "accent", "All runs finished", "Every scheduled town simulation, stress scenario, and CPU/WebGPU numerical check has completed.",
        `All ${totalRuns} of ${totalRuns} simulated town runs finished cleanly. Nothing is running in the background.`);
      item("2 · Outcome & safety", "✓ Passed", "accent", "Primary & guardrail gates", "Cleared the minimum practical target against every required baseline without violating safety guardrails.",
        sealedPrimary ? `Beat default Utility by ${signed(sealedPrimary.delta * sc)} ${u} (95% CI ${signed(sealedPrimary.interval?.[0] * sc)} to ${signed(sealedPrimary.interval?.[1] * sc)} ${u}) and passed all safety guardrails.` :
        "Cleared all registered baseline comparisons and safety guardrails.");
      write("cta-title", "Next step: run a shadow check before enabling live NPCs");
      write("cta-body", "Qualification never auto-activates a model. Shadow-test it alongside default Utility first, then explicitly promote if healthy.");
      actions.push(
        copyBtn("Copy shadow command", `node scripts/policy.mjs shadow ${s.id}`, "Run shadow study", "Scores live/replay decisions in shadow mode without changing NPC actions.", true),
        copyBtn("Copy study ID", s.id, "Experiment ID", "Copies the full preregistered experiment identifier."));
    } else if (runsDone && !qualifiedDone) {
      card.className = "card summary-card tone-info";
      badge.className = "pill info";
      write("summary-badge", "✓ Runs complete");
      setTip(badge, "Ready for qualify check", "All simulations and numerical checks have finished; run the qualify command to seal the final verdict.");
      write("summary-title", `All ${totalRuns} simulated town runs finished — ready to record the qualification check.`);
      item("1 · Simulation status", "✓ Complete", "accent", "Simulations done", "Every town simulation, stress test, and WebGPU parity check has finished.",
        `All ${totalRuns} of ${totalRuns} town runs are complete. The city below shows the final simulated snapshot.`);
      item("2 · Study rule", s.kind === "exploratory" ? "Pilot study" : "Confirmatory", "info", "Qualification rule", "Exploratory pilots test ideas fast and cannot qualify models directly.",
        s.kind === "exploratory" ? `Because this is a ${d.seeds}-seed exploratory pilot, running qualify will record the summary and keep the model unpromoted until a ${reqSeeds}-seed confirmatory study runs.` :
        "Run qualify to verify every mandatory gate on this confirmatory study.");
      write("cta-title", "Next step: seal the qualification record");
      write("cta-body", "Study Mode is read-only; run the CLI command to write the final qualification entry.");
      actions.push(copyBtn("Copy qualify command", `node scripts/policy.mjs qualify ${s.id}`, "Seal qualification", "Evaluates all completed evidence gates and writes the final verdict.", true));
    } else {
      const deltaMin = sealedPrimary ? sealedPrimary.delta * sc : NaN;
      const goalDirOk = Number.isFinite(deltaMin) && (target.direction === "min" ? deltaMin <= -target.minimum * sc : deltaMin >= target.minimum * sc);
      const compFails = (s.outcome?.comparisons ?? []).filter(r => r.kind === "primary" && r.required && !r.pass);
      const guardFails = (s.outcome?.comparisons ?? []).filter(r => r.kind === "guardrail" && r.baseline === "utility" && !r.pass);
      const pilotBlocked = s.kind !== "confirmatory";

      card.className = `card summary-card ${pilotBlocked && s.outcome?.passed ? "tone-info" : "tone-warn"}`;
      badge.className = `pill ${pilotBlocked && s.outcome?.passed ? "info" : "warn"}`;
      write("summary-badge", pilotBlocked ? "✓ Pilot complete · Not qualified" : "✓ Complete · Not qualified");
      setTip(badge, "Final study verdict", `All scheduled runs finished. Registry state is '${s.state}'. Hover each card below for plain-English reasons.`);

      if (pilotBlocked && s.outcome?.passed) {
        write("summary-title", `Pilot finished: the candidate beat every speed and safety target here, and now needs a ${reqSeeds}-seed confirmatory study to qualify.`);
      } else if (goalDirOk) {
        write("summary-title", `Pilot finished: faster reviews on average (${signed(deltaMin)} ${u} vs default), but not yet consistent or safe enough to qualify.`);
      } else {
        write("summary-title", `${pilotBlocked ? "Pilot" : "Study"} finished: the candidate NPC policy did not beat the registered targets.`);
      }

      item("1 · Is the simulation done?", "✓ Yes · Done", "accent", "Simulation completion", "Every scheduled town simulation and post-simulation check has finished.",
        simDone ? `All ${totalRuns} of ${totalRuns} simulated town runs finished (${d.arms.length} policies × ${totalRuns / d.arms.length} matched towns). The city below is frozen on the final ${d.horizons.at(-1)}h snapshot.` :
        "The study stopped after an earlier validation/training gate; nothing is running in the background.");

      if (pilotBlocked) {
        item("2 · Why \"Exploratory results cannot qualify\"", "By design", "info",
          "Why pilots cannot qualify a model",
          `With only ${d.seeds} seeds, statistical power is ~${powerPct}%: true wins are hard to prove and lucky flukes are common. Separating discovery pilots from confirmatory tests prevents deploying lucky noise.`,
          `This run is a small ${d.seeds}-seed exploratory pilot (~${powerPct}% statistical power) meant for fast experimentation. RepoTown blocks pilots from qualifying models directly — promoting a model requires a fresh "confirmatory" study with ${reqSeeds} unseen town seeds (80% power).`);
      }

      const perfParts = [];
      if (sealedPrimary) {
        const [ciLo, ciHi] = (sealedPrimary.interval ?? [NaN, NaN]).map(v => v * sc);
        perfParts.push(`Changed ${metricName(target.metric).toLowerCase()} by ${signed(deltaMin)} ${u} vs Utility (goal: ${target.direction === "min" ? "≤ −" : "≥ +"}${fmt(target.minimum * sc, 0)} ${u}; 95% range ${signed(ciLo)} to ${signed(ciHi)} ${u}).`);
      }
      const otherMisses = compFails.filter(r => r.baseline !== "utility").map(r => `${ARM[r.baseline] ?? r.baseline} (${signed(r.delta * sc)} ${u})`);
      if (otherMisses.length) perfParts.push(`Did not beat simpler baseline${otherMisses.length > 1 ? "s" : ""}: ${otherMisses.join(", ")}.`);
      if (guardFails.length) {
        const gText = guardFails.map(g => {
          const worst = g.interval ? (g.direction === "max" ? g.interval[0] : g.interval[1]) : NaN;
          const detail = Number.isFinite(worst) ? `mean ${signed(g.delta, 2)}, 95% worst bound ${signed(worst, 2)} vs ${fmt(g.margin, 2)} allowed` :
            `${signed(g.delta, 2)} vs ${fmt(g.margin, 2)} allowed`;
          return `${metricName(g.metric).toLowerCase()} (${detail})`;
        }).join(", ");
        perfParts.push(`Safety limit exceeded on ${gText}.`);
      }
      if (!perfParts.length) perfParts.push((s.qualification?.failures ?? ["All town gates passed."]).join("; "));

      item(pilotBlocked ? "3 · Speed & safety results" : "2 · Why qualification did not pass",
        s.outcome?.passed ? "✓ Gates met" : "! Needs work", s.outcome?.passed ? "accent" : "warn",
        "Speed & safety breakdown",
        "To pass Paired Towns, the entire 95% confidence interval must beat Utility and simpler baselines while keeping bug escapes, task diversity, and workload balance within safety margins.",
        perfParts.join(" "));

      const templateFlag = s.campaign ? "--campaign" : "--evolve";
      if (pilotBlocked && !s.outcome?.passed) {
        const fixHint = guardFails.length ?
          `tighten safety preferences so ${metricName(guardFails[0].metric).toLowerCase()} stays within ${fmt(guardFails[0].margin, 2)}` :
          "tune action preferences or training epochs to clear the target and simpler baselines";
        write("cta-title", `Recommended next step: refine the pilot before running a ${reqSeeds}-seed confirmatory study`);
        write("cta-body", s.campaign ?
          "Review the leading settings and guardrail results. To try different search ranges or a larger step budget, register a new campaign with fresh seeds." :
          `Adjust NPC preferences or training epochs (for example, ${fixHint}) in a new exploratory pilot. Once a pilot clears speed and safety, register a "confirmatory" manifest citing prior "${s.id.slice(0, 12)}…" with ${reqSeeds} fresh seeds.`);
        actions.push(
          copyBtn("Copy new pilot command", `node scripts/policy.mjs experiment template next-pilot ${templateFlag}`, "Create next exploratory pilot", "Generates an exploratory template. Use a fresh seed prefix and review the design before registration.", true),
          copyBtn("Copy prior study ID", s.id, "Copy this pilot's ID", "Use this ID in the \"prior\" field when registering a follow-up confirmatory manifest."));
      } else if (pilotBlocked && s.outcome?.passed) {
        write("cta-title", `Recommended next step: promote this design to a ${reqSeeds}-seed confirmatory study`);
        write("cta-body", `Create a new manifest with "kind": "confirmatory", "prior": "${s.id.slice(0, 12)}…", and ${reqSeeds} fresh simulation seeds, then run and qualify it.`);
        actions.push(
          copyBtn("Copy confirmatory template command", `node scripts/policy.mjs experiment template confirm-npc ${templateFlag}`, "Create confirmatory manifest", "Set kind to confirmatory, cite the prior study and budget the required independent simulation seeds before registration.", true),
          copyBtn("Copy prior study ID", s.id, "Copy pilot ID for \"prior\"", "Confirmatory manifests cite their exploratory pilot ID in the \"prior\" field."));
      } else {
        write("cta-title", "Recommended next step: retire exposed confirmatory seeds and iterate in a fresh pilot");
        write("cta-body", "Confirmatory test seeds cannot be reused once inspected. Retire this study and explore model changes in a new exploratory pilot.");
        actions.push(
          copyBtn("Copy retire command", `node scripts/policy.mjs retire ${s.id} --reason "Did not pass qualification"`, "Retire exposed study", "Marks exposed confirmatory seeds retired so future studies use fresh seeds.", true),
          copyBtn("Copy new pilot command", `node scripts/policy.mjs experiment template next-pilot ${templateFlag}`, "Start fresh pilot", "Creates a new exploratory pilot template for iteration."));
      }
    }
    $("summary-items").replaceChildren(...items);
    $("cta-actions").replaceChildren(...actions);
  }

  let viewer = null, townTime = 0, lastTownView = null, lastTownDone = null, seedKey = null, RepoTown = null;
  function renderTownChrome(view, expected, simDone, totalRuns) {
    if (!view) return;
    const who = ARM[view.arm] ?? view.arm;
    $("caption").replaceChildren(
      setTip(pill(`Arm · ${who}`, view.arm === "candidate" ? "accent" : ""), `Displayed arm · ${who}`, ARM_TIPS[view.arm] ?? `Snapshot from policy arm '${who}'.`),
      setTip(pill(`Seed ${view.index + 1} of ${expected.seeds}`), "Random seed block", `Town seed ${view.index + 1} of ${expected.seeds}. Every policy arm runs this exact seed for a fair apple-to-apple comparison.`),
      setTip(pill(`Workload · ${view.family}`), `Workload · ${view.family}`, WORKLOAD_TIPS[view.family] ?? `Simulated repository workload '${view.family}'.`),
      setTip(pill(`${view.population} developers`), "Simulated team size", `${view.population} NPC developers working concurrently across the town's repositories.`));
    write("town-title", simDone ? "Simulated town · Final snapshot" : "Live town simulation");
    write("town-sub", simDone ? `Simulation finished · all ${totalRuns} town runs complete` : "Simulating live · read-only observer");
    const badge = $("city-badge");
    badge.hidden = false;
    badge.className = `pill city-badge ${simDone ? "accent" : "live"}`;
    badge.textContent = simDone ? "✓ Simulation finished · final snapshot" : `● Simulating · Hour ${Math.round(view.hour)}/${view.hours}`;
    setTip(badge, simDone ? "Simulation finished" : "Live simulation snapshot",
      simDone ? `All ${view.hours} simulated hours and all ${totalRuns} town runs have ended. Ambient clouds and planes continue drifting gently in the viewer, but no simulation ticks are running.` :
      "Showing the latest simulated hour from the active policy run.");
    write("clock-label", simDone ? `Done · Hour ${Math.round(view.hour)}` : `Hour ${Math.round(view.hour)}`);
    write("clock-total", simDone ? `${view.hours} h simulated (complete)` : `${view.hours} h horizon`);
    $("clock-fill").style.width = `${100 * view.hour / view.hours}%`;
  }

  async function town(expected, simDone, totalRuns) {
    if (simDone && viewer && lastTownView) {
      if (lastTownDone !== simDone) { renderTownChrome(lastTownView, expected, simDone, totalRuns); lastTownDone = simDone; }
      return;
    }
    const response = await fetch(`/town${location.search}`);
    if (response.status === 204) return;
    if (!response.ok) throw new Error(`town HTTP ${response.status}`);
    const view = await response.json();
    if (view.time === townTime && lastTownDone === simDone) return;
    townTime = view.time;
    lastTownView = view;
    lastTownDone = simDone;
    const seed = `${view.seed}|${view.family}`;
    renderTownChrome(view, expected, simDone, totalRuns);
    RepoTown ??= (await import("/engine/city.js")).default;
    if (!viewer) {
      $("city-waiting")?.remove();
      const mounted = RepoTown.mount($("city"), { id: "study", title: "Study town", data: view.data, editor: false, playbooks: false, issues: false,
        sessions: false, players: false, links: false, islands: false, sound: false, minimap: false, navigationButtons: false, lotAction: () => () => false });
      viewer = mounted.viewer;
    } else viewer.update(view.data);
    if (seed !== seedKey) { seedKey = seed; viewer?.fit(); }
  }

  function historyView({ rules, searches, selectors, split, asOf, radius, developmentSeeds, holdoutSeeds }) {
    const main = document.querySelector("main");
    main.className = "history-fit";
    main.replaceChildren(/** @type {HTMLTemplateElement} */ ($("history-fit")).content.cloneNode(true));
    document.title = "RepoTown · NPC playbook fit";
    write("kind", "Exploratory");
    write("state", "Offline fit");
    write("fit-dates", `Neural NPCs · Holdout ${split.slice(0, 10)} to ${asOf.slice(0, 10)}`);
    $("fit-facts").append(pill(`${rules.length} rule${rules.length === 1 ? "" : "s"}`, "accent"),
      pill(`${developmentSeeds} development seeds`), pill(`${holdoutSeeds} holdout seeds`));
    write("foot", "Read-only fit report · Matching repository history does not qualify or activate an NPC policy.");
    const hybrid = searches.some(s => s.model === "hybrid");
    if (selectors) $("fit-facts").append(setTip(pill(`${selectors.trained}/${selectors.total} NPC selectors`, "info"),
      "Per-NPC playbook selection", "Each resident with competing playbooks in training gets one network. Other residents keep utility ordering in Per NPC. Timing and priority are fitted jointly across the town."));
    const ensemble = searches.some(s => s.model === "ensemble");
    if (hybrid) $("fit-facts").append(setTip(pill(ensemble ? "Town + NPC + Shared" : "Town + NPC", "info"), "Combined selection",
      "Town + NPC averages playbook scores from the town and resident networks. Residents without a local network use the town score alone." +
      (ensemble ? " Town + NPC + Shared gives the shared network an equal vote on each individual target." : "")));
    const styles = [
      { name: "observed", label: "Observed", symbol: "◆", dash: "6 4", marker: () => el("path", { d: "M0 -6 6 0 0 6 -6 0Z" }) },
      { name: "baseline", label: "Baseline", symbol: "▲", dash: "2 4", marker: () => el("path", { d: "M0 -5 5 4 -5 4Z" }) },
      { name: "books", label: "Standalone", symbol: "●", marker: () => el("circle", { r: 4 }) },
      { name: "neural", label: selectors ? "Shared NN" : "Neural", symbol: "■", marker: () => el("path", { d: "M-3 -3h6v6h-6Z" }) },
      { name: "npc", label: "Per NPC", symbol: "✚", dash: "9 3 2 3",
        marker: () => el("path", { d: "M-2 -6h4v4h4v4h-4v4h-4v-4h-4v-4h4Z" }) },
      { name: "hybrid", label: "Town + NPC", symbol: "○", dash: "3 3",
        marker: () => el("circle", { r: 7, fill: "none", stroke: "currentColor", "stroke-width": 2 }) },
      { name: "ensemble", label: "Town + NPC + Shared", symbol: "×", dash: "10 5",
        marker: () => el("path", { d: "M-5 -5 5 5M-5 5 5 -5", stroke: "currentColor", "stroke-width": 2 }) },
    ];
    const labels = styles.map(s => s.label);
    const pct = n => fmt(100 * n);
    const rule = /** @type {HTMLSelectElement} */ ($("response-rule"));
    const model = /** @type {HTMLSelectElement} */ ($("search-model"));
    const rank = /** @type {HTMLInputElement} */ ($("trial-rank"));
    const errorScale = Math.max(.1, ...rules.flatMap(r => r.errors));
    write("fit-radius", `Simultaneous 95% simulation bound: ±${pct(radius)} pp. This excludes uncertainty in the observed history.`);
    const ruleButtons = rules.map(({ key, action, errors }, i) => {
      rule.add(new Option(action));
      const button = html("button", { class: "rule", type: "button" }, key);
      errors.forEach((error, j) => button.append(html("span", { class: styles[j + 1].name }, labels[j + 1],
        html("i", {}, html("span", { style: `width:${100 * error / errorScale}%` })), html("b", {}, pct(error)))));
      button.onclick = () => { rule.selectedIndex = i; selectRule(); };
      $("rule-errors").append(button);
      return button;
    });
    searches.forEach((_, i) => model.add(new Option(labels[i + 2])));
    model.disabled = searches.length === 1;
    const row = (name, values) => html("tr", {}, html("th", { scope: "row" }, name), ...values.map(v => html("td", {}, v)));
    const headers = names => html("thead", {}, html("tr", {}, ...names.map(n => html("th", { scope: "col" }, n))));
    const worst = rules[0].errors.map((_, i) => Math.max(...rules.map(r => r.errors[i])));
    $("fit-results-values").append(headers(["Rule", ...labels.slice(1, 1 + worst.length)]),
      html("tbody", {}, ...rules.map(r => row(r.action, r.errors.map(pct))), row("Worst error", worst.map(pct))));
    write("fit-results-period", `${split.slice(0, 10)} to ${asOf.slice(0, 10)} · ${holdoutSeeds} holdout seeds`);
    write("fit-results-bound", $("fit-radius").textContent);
    $("show-results").onclick = () => /** @type {HTMLDialogElement} */ ($("fit-results")).showModal();
    const text = (x, y, value, anchor = "middle") => el("text", { x, y, "text-anchor": anchor }, value);
    const grid = (svg, max, bottom, unit) => {
      svg.replaceChildren();
      for (let i = 0; i <= 4; i++) {
        const y = bottom - (bottom - 16) * i / 4;
        svg.append(el("line", { class: "axis", x1: 55, x2: 538, y1: y, y2: y }), text(47, y + 4, `${fmt(max * i / 4, 0)}${unit}`, "end"));
      }
    };
    function selectRule() {
      const { horizons, series, count, censored, collection } = rules[rule.selectedIndex];
      ruleButtons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === rule.selectedIndex)));
      const unit = { pulls: "pull request", issues: "issue", windows: "window" }[collection];
      write("response-cohort", `${count} fully observed ${unit}${count === 1 ? "" : "s"} in the holdout · ${censored} censored across both periods`);
      const svg = $("response-chart");
      grid(svg, 100, 188, "%");
      const x = i => horizons.length === 1 ? 296 : 55 + 483 * (horizons[i] - horizons[0]) / (horizons.at(-1) - horizons[0]);
      let lastLabel = -Infinity;
      horizons.forEach((h, i) => {
        if (i === horizons.length - 1 || x(i) - lastLabel >= 52 && x(i) <= 486) {
          svg.append(text(x(i), 211, `${h}h`));
          lastLabel = x(i);
        }
      });
      const body = html("tbody");
      series.forEach((rates, j) => {
        const { name, dash, marker, symbol, label } = styles[j];
        const points = rates.map((r, i) => [x(i), 188 - 172 * r]);
        const line = el("g", { class: name }, el("polyline", { points: points.join(" "), stroke: "currentColor",
          fill: "none", "stroke-width": 2, "stroke-dasharray": dash }));
        points.forEach(([x, y]) => {
          line.append(el("g", { transform: `translate(${x} ${y})`, fill: "currentColor", stroke: "var(--ui-card)" }, marker()));
        });
        svg.append(line);
        body.append(row(html("span", { class: name }, html("span", { class: "symbol", "aria-hidden": true }, symbol), label),
          rates.map(r => `${pct(r)}%`)));
      });
      $("response-values").replaceChildren(headers(["Before", ...horizons.map(h => `${h}h`)]), body);
      drawSearch();
    }
    function drawSearch() {
      const { points, frontier, size, exhaustive, model: arm } = searches[model.selectedIndex];
      const index = rule.selectedIndex, single = rules.length === 1;
      const pareto = new Set(frontier);
      $("search-facts").replaceChildren(pill(exhaustive ? "Exhaustive" : "Sampled", exhaustive ? "accent" : "info"),
        pill(`${points.length} / ${size} trials`), pill(`${frontier.length} nondominated`));
      const svg = $("trade-chart"), coords = points.map((trial, i) => single ? [i + 1, trial[0].error] :
        [trial[index].error, Math.max(...trial.filter((_, k) => k !== index).map(t => t.error))]);
      const ceiling = axis => Math.max(20, Math.ceil(Math.max(...coords.map(p => p[axis])) * 5) * 20);
      const xmax = single ? points.length : ceiling(0), ymax = ceiling(1);
      grid(svg, ymax, 165, "");
      const ticks = single ? Math.min(xmax - 1, 4) : 4;
      for (let i = 0; i <= ticks; i++) {
        const value = single ? 1 + Math.round(i * (xmax - 1) / (ticks || 1)) : i * xmax / ticks;
        const fraction = single ? (xmax === 1 ? .5 : (value - 1) / (xmax - 1)) : value / xmax;
        svg.append(text(55 + 483 * fraction, 187, String(value)));
      }
      const dots = el("g", { fill: "var(--ui-muted)" }), front = el("g", { fill: "var(--ui-ok-ink)", stroke: "var(--ui-card)" });
      const markers = coords.map(([a, b], i) => {
        const x = 55 + 483 * (single ? (xmax === 1 ? .5 : i / (xmax - 1)) : 100 * a / xmax), y = 165 - 149 * 100 * b / ymax;
        (pareto.has(i) ? front : dots).append(el("circle", { cx: x, cy: y, r: pareto.has(i) ? 4 : 2.5 }));
        return `translate(${x} ${y})`;
      });
      const marker = el("path", { d: "M0 -10 10 0 0 10 -10 0Z", stroke: "var(--ui-info-ink)", "stroke-width": 2.5, fill: "none" });
      svg.append(dots, front, marker);
      write("trade-caption", single ? "Trial rank (horizontal) vs. development error in pp (vertical)." :
        `${rules[index].action} error (horizontal) vs. worst other rule error (vertical), in pp. Lower left is closer. Pareto status uses all rules.`);
      rank.max = String(points.length);
      rank.disabled = points.length === 1;
      function inspect() {
        const i = rank.valueAsNumber - 1, trial = points[i];
        marker.setAttribute("transform", markers[i]);
        write("rank-label", `Rank ${i + 1} / ${points.length}`);
        write("trial-summary", `${i === 0 ? "Selected · " : ""}${pareto.has(i) ? "Pareto frontier" : "Dominated"} · Worst error ${pct(Math.max(...trial.map(t => t.error)))} pp`);
        const body = html("tbody");
        trial.forEach(({ error, start, timing, level }, k) => {
          const setting = start == null ? `${timing} · ${arm === "neural" ? "preference" : "priority"} ${level}` :
            `Start ${Math.floor(start / 60)}:${String(start % 60).padStart(2, "0")}`;
          body.append(row(rules[k].action, [setting, `${pct(error)} pp`]));
        });
        $("trial-values").replaceChildren(headers(["Rule", "Setting", "Error"]), body);
      }
      rank.oninput = inspect;
      $("best-trial").onclick = () => { rank.value = "1"; inspect(); };
      inspect();
    }
    rule.onchange = selectRule;
    model.onchange = () => { rank.value = "1"; drawSearch(); };
    rank.value = "1";
    selectRule();
    $("connection").remove();
  }

  function repositoryPlot(id, labels, first, second, threshold = false) {
    const svg = $(id), high = Math.max(1, ...first, ...second);
    const x = i => 42 + i * 452 / Math.max(1, labels.length - 1), y = v => 168 - 148 * v / high;
    svg.replaceChildren();
    for (const v of [0, high / 2, high]) svg.append(
      el("line", { class: "axis", x1: 42, x2: 494, y1: y(v), y2: y(v) }),
      el("text", { x: 35, y: y(v) + 4, "text-anchor": "end" }, fmt(v)));
    if (threshold) svg.append(el("line", { class: "zero", x1: 42, x2: 494, y1: y(1), y2: y(1) }));
    const stride = Math.max(1, Math.ceil(labels.length / 6));
    labels.forEach((v, i) => {
      if ((labels.length - 1 - i) % stride === 0) svg.append(el("text", { x: x(i), y: 190, "text-anchor": "middle" }, v));
    });
    for (const [i, values] of [first, second].entries()) {
      svg.append(el("polyline", { points: values.map((v, j) => `${x(j)},${y(v)}`).join(" "), fill: "none",
        class: i ? "target" : "line" }));
      const last = values.length - 1;
      svg.append(el("circle", { cx: x(last), cy: y(values[last]), r: i ? 3 : 5, class: i ? "target" : "mark" }));
    }
  }

  function repositoryProposals(s) {
    const list = $("repo-proposals");
    $("repo-proposal-card").hidden = !s.model;
    if (list.dataset.study !== s.id || list.childElementCount > s.proposals.length) {
      list.replaceChildren();
      list.dataset.study = s.id;
    }
    if (!s.model) return;
    const count = s.proposals.filter(p => p.text).length;
    write("repo-proposal-count", `${s.model} · ${count} ${count === 1 ? "proposal" : "proposals"}`);
    write("repo-proposal-note", count ? "Profile rules are fixed before fitting. Playbook proposals are candidates, not final assignments. Expand a proposal to see the reply." :
      s.phase === "Complete" || s.phase === "Failed" ? "No proposals received." : "Waiting for the first proposal.");
    // Append only: polling must not collapse an open reply or move keyboard focus.
    for (const { round, kind, number, status, text } of s.proposals.slice(list.childElementCount)) {
      if (!text) {
        list.append(html("li", {}, `Round ${round} · ${status}`));
        continue;
      }
      let reply = text, description = status;
      if (status === "Created personas") {
        const change = JSON.parse(text);
        description = `${status} · ${change.lower} and ${change.upper}`;
        reply = JSON.stringify(change, null, 2);
      } else if (status === "Selected" || status === "Generated") {
        const change = JSON.parse(text);
        description = `${status} · ${change.persona} → ${change.select.join(", ")}`;
        if (change.replace) description += ` · Replaces ${change.replace}`;
        reply = JSON.stringify(change, null, 2);
      }
      const stage = kind === "personas" ? "Profile" : `Round ${round}`;
      list.append(html("li", {}, html("details", {},
        html("summary", {}, html("strong", {}, `${stage} · Proposal ${number}`), description),
        html("pre", {}, reply))));
    }
  }

  function repositoryView(s) {
    if (!$("repo-phase")) {
      const main = document.querySelector("main");
      main.className = "history-fit";
      main.replaceChildren(/** @type {HTMLTemplateElement} */ ($("repository-fit")).content.cloneNode(true));
      document.title = "RepoTown · Repository fit";
      write("kind", "Exploratory");
      write("foot", "Read-only study · No assignments or neural policies are activated.");
    }
    const done = s.phase === "Complete", failed = s.phase === "Failed";
    $("connection").className = `pill ${failed ? "warn" : done ? "done accent" : s.phase === "Waiting" ? "" : "live"}`;
    $("connection").lastElementChild.textContent = s.seed ? `${s.phase} · ${s.seed}/${s.count}` : s.phase;
    write("state", !s.id ? "Repository fit" : s.model ? "GitHub Copilot" : "Numerical");
    write("repo-phase", s.error || (s.id ? `Study ${s.id.slice(0, 10)} · Last update ${new Date(s.updated).toLocaleTimeString()}` :
      "Waiting for repository-fit in the same registry"));
    if (!s.best) {
      $("repo-results").hidden = true;
      $("repo-facts").replaceChildren();
      $("repo-message").className = failed ? "miss" : "";
      write("repo-message", failed ? "Fit stopped" : "Waiting for the first simulated town");
      return;
    }
    $("repo-results").hidden = false;
    const { score } = s.best, worst = score.worst;
    const reason = { converged: "Within tolerance", plateau: "Plateau · outside tolerance", budget: "Budget exhausted · outside tolerance" };
    $("repo-message").className = failed || s.stop && s.stop !== "converged" ? "miss" : "";
    write("repo-message", failed ? "Fit stopped" : s.stop ? `${reason[s.stop]} · Round ${s.round} of ${s.rounds}` : `Round ${s.round} of ${s.rounds}`);
    $("repo-facts").replaceChildren(pill(`${s.trials} trials`), pill(`${s.towns} towns`),
      pill(`${s.best.slots.length} NPCs`), pill(`${s.best.examples} training choices`));
    if (s.reused) $("repo-facts").append(pill(`${s.reused} cached`));
    write("repo-best", `${fmt(score.global, 2)}×`);
    write("repo-current", `${fmt(s.current.global, 2)}×`);
    write("repo-method", { stock: "Original playbooks", grid: "Playbook settings", spsa: "Neural weights", roster: "Roster changes" }[s.current.method]);
    const [family, action, part, week] = worst.split(".");
    const what = { code: "Coding", review: "Review", merge: "Merges", issues: "Open issues", waiting: "Unreviewed PRs",
      stale: "Waiting over 48h", active: "Active contributors" }[action];
    const suffix = family === "staffing" ? (week ? `${part} contributors · week ${week}` : `week ${part}`) :
      family === "queue" ? `day ${part}` : family === "flow" ? `week ${part}` : family === "response" ? `before ${part}h` : `${part} share`;
    const unit = ["participation", "response"].includes(family) ? "%" : "";
    write("repo-worst", `${what} · ${suffix}`);
    write("repo-gap", `Observed ${fmt(s.target.cells[worst])}${unit} · ` +
      (score.simulated[worst] === null ? "no simulated cohort" : `simulated ${fmt(score.simulated[worst])}${unit}`));
    write("repo-test", s.evaluation ? `${fmt(s.evaluation.finalist, 2)}× · ${s.agreement ? "within tolerance" : "outside tolerance"}` :
      failed ? "Unavailable" : s.stop ? "Evaluating" : "Sealed");
    function table(id, headers, rows) {
      $(id).replaceChildren(html("thead", {}, html("tr", {}, ...headers.map(h => html("th", { scope: "col" }, h)))),
        html("tbody", {}, ...rows.map(row => html("tr", {}, ...row.map(v => html("td", {}, v))))));
    }
    const multiple = n => `${fmt(n, 2)}×`;
    const draw = () => {
      const rounds = /** @type {HTMLSelectElement} */ ($("repo-series")).value === "round";
      const list = rounds ? [...s.trajectory] : s.recent;
      if (rounds && list.at(-1)?.trials !== s.trials) list.push({ round: s.round, global: score.global, trials: s.trials });
      const labels = list.map(r => String(rounds ? r.round : r.trial));
      const first = list.map(r => rounds ? r.global : r.best);
      const second = list.map(r => rounds ? 1 : r.global);
      repositoryPlot("repo-curve", labels, first, second, true);
      write("repo-series-label", rounds ? "Tolerance" : "Trial");
      table("repo-trials", [rounds ? "Round" : "Trial", "Best", rounds ? "Tolerance" : "Trial error"],
        labels.map((v, i) => [v, multiple(first[i]), multiple(second[i])]).reverse());
      const metric = /** @type {HTMLSelectElement} */ ($("repo-queue")).value;
      const keys = Object.keys(score.simulated).filter(k => k.startsWith(`queue.${metric}.`));
      const days = keys.map(k => k.split(".").at(-1));
      repositoryPlot("repo-queues", days, keys.map(k => score.simulated[k]), keys.map(k => s.target.cells[k]));
      table("repo-days", ["Day", "Simulated", "Observed"], keys.map((k, i) => [days[i], fmt(score.simulated[k]), s.target.cells[k]]));
    };
    $("repo-issues").hidden = !s.target.support.code;
    const queue = /** @type {HTMLSelectElement} */ ($("repo-queue"));
    if (!s.target.support.code && queue.value === "issues") queue.value = "waiting";
    queue.onchange = $("repo-series").onchange = draw;
    draw();
    table("repo-errors", ["Family", "Current", "Best town"], Object.entries(score.families).map(([k, v]) =>
      [k, multiple(s.current.families[k]), multiple(v)]));
    const rules = s.profile.rules ?? [];
    const metrics = { firstWithin8hPct: "First responses before 8h", daysPerActiveWeek: "Days per active week", itemsPerActiveWeek: "Items per active week" };
    $("repo-personas").replaceChildren(...rules.map(({ lower, upper, metric, threshold }) => {
      const cut = `${threshold}${metric === "firstWithin8hPct" ? "%" : ""}`;
      return html("p", { class: "note" }, `${metrics[metric]}: ${lower} < ${cut} · ${upper} ≥ ${cut}`);
    }));
    if (s.model && s.profile.minimumGroup && !s.proposals.some(p => p.kind === "personas")) {
      const { supported, minimumGroup } = s.profile;
      $("repo-personas").append(html("p", { class: "note" },
        `No persona split proposed. ${supported} supported profiles overall. A split needs at least ${minimumGroup} in one group and two on each side.`));
    }
    table("repo-bindings", ["Persona", "Slots", "Book · priority"], Object.keys(s.best.bindings).map(group =>
      [group, s.best.slots.filter(g => g === group).length, s.best.bindings[group].map(b => {
        const timing = s.best.timings?.[b.id];
        const label = timing && !b.id.startsWith("persona.") ? `${b.id} (${timing})` : b.id;
        return `${label} · ${b.priority ?? "base"}`;
      }).join(", ")]));
    $("repo-numerical").hidden = !!s.model;
    repositoryProposals(s);
    $("repo-evaluation").hidden = !s.evaluation;
    if (s.evaluation) table("repo-comparison", ["Frozen comparison", "Worst gap"], [
      ...Object.entries(s.evaluation).map(([name, n]) => [name, multiple(n)]),
      ...s.drift.map(row => [`Monitoring to ${row.end.slice(0, 10)}`, multiple(row.global)])]);
  }

  let lastStatusRaw = "";
  async function poll() {
    let live = true;
    try {
      const response = await fetch(`/status${location.search}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const raw = await response.text();
      const s = JSON.parse(raw), d = s.design;
      if (s.repositoryFit) {
        if (raw !== lastStatusRaw) repositoryView(s.repositoryFit);
        lastStatusRaw = raw;
        return;
      }
      if (s.historyFit) {
        live = false;
        historyView(s.historyFit);
        return;
      }
      const phaseMap = new Map(s.phases.map(p => [p.operation, p]));
      const fatalStop = ["validate", "baselines", "train"].some(op => phaseMap.get(op)?.passed === false) ||
        ((s.kind === "confirmatory" || s.campaign) && phaseMap.get("tune")?.passed === false);
      const simDone = Boolean(s.outcome);
      const qualifiedDone = Boolean(s.qualification) || ["Qualified", "Retired", "Quarantined"].includes(s.state);
      const scored = !s.prediction && s.climb?.history.some(row => row.experiment === s.id && row.result);
      const runsDone = qualifiedDone || phaseMap.has("benchmark") || fatalStop || scored;
      const totalRuns = s.live?.total ?? (d.seeds * d.workloads.length * d.populations.length * d.arms.length);
      const completedRuns = simDone ? totalRuns : (s.live?.completed ?? 0);
      const simulating = Boolean(s.live) && !simDone && completedRuns < totalRuns;
      const comparing = s.climb && s.campaign?.sealed && !s.prediction && !scored;
      const nextStep = comparing ? "Panel comparison" : PIPELINE.find(([op]) => !phaseMap.has(op))?.[1] ?? "Qualify";

      if (raw !== lastStatusRaw) {
        lastStatusRaw = raw;
        const objective = s.live?.objectives?.[0] ?? { ...d.primary[0], pairs: [] };
        const sealedPrimary = s.outcome?.comparisons.find(r => r.kind === "primary" && r.baseline === "utility");

        $("connection").className = `pill ${scored ? "info" : fatalStop ? "warn" : runsDone ? "done accent" : "live"}`;
        $("connection").lastElementChild.textContent = scored ? "Development scored" : fatalStop ? "Stopped" : qualifiedDone ? "✓ Simulation complete" : runsDone ? "✓ Runs complete" :
          simulating ? `Simulating · ${completedRuns}/${totalRuns}` : `Running · ${nextStep}`;
        setTip($("connection"), scored ? "Development only" : fatalStop ? "Stopped" : runsDone ? "All runs finished" : "Active study runner",
          scored ? "The campaign has a development decision. Its independent test is still sealed." : fatalStop ? "An earlier gate blocked the independent evaluation." : runsDone ? `Every scheduled simulation and check has finished (${completedRuns}/${totalRuns} town runs). Nothing is running in the background.` :
          `Study is actively running (${simulating ? `${completedRuns} of ${totalRuns} town runs finished` : `step: ${nextStep}`}). Page refreshes every second.`);

        $("kind").className = `pill ${s.kind === "confirmatory" ? "info" : ""}`;
        write("kind", `${s.kind} study`);
        setTip($("kind"), s.kind === "exploratory" ? "Exploratory pilot study" : "Confirmatory qualification study",
          s.kind === "exploratory" ? `Small, fast discovery run (${d.seeds} seeds, ~${Math.round((d.plan?.[0]?.expectedPower ?? 0) * 100)}% statistical power). Used to iterate on neural architectures and NPC preferences; by rule, exploratory pilots cannot qualify a model directly.` :
          `Full-power verification run (${d.seeds} fresh unseen seeds) testing a frozen hypothesis eligible for model qualification.`);

        const stateLabel = s.state === "Rejected" && s.kind === "exploratory" ? "Not qualified (pilot)" :
          s.state === "Rejected" ? "Not qualified" : s.state === "Qualified" ? "✓ Qualified" : s.state;
        $("state").className = `pill ${s.state === "Rejected" ? "warn" : s.state === "Qualified" ? "accent" : ""}`;
        write("state", stateLabel);
        setTip($("state"), `Registry state · ${s.state}`,
          s.qualification ? (s.qualification.passed ? "Passed every qualification gate. Ready for human-triggered shadow testing." :
          `Qualification gates not met: ${s.qualification.failures.join("; ")}.`) : `Current ledger state: ${s.state}.`);

        write("experiment", `Preregistered hypothesis · experiment ${s.id.slice(0, 12)}`);
        write("hypothesis", s.hypothesis);
        const expected = d.seeds * d.workloads.length * d.populations.length;
        const target = d.primary[0];
        if (!$("facts").childElementCount) $("facts").replaceChildren(
          setTip(pill(`${d.arms.length} arms`), "Policy arms compared", `${d.arms.map(a => ARM[a] ?? a).join(", ")}. Every arm runs on the exact same towns.`),
          setTip(pill(`${d.seeds} seeds × ${d.workloads.length} workload${d.workloads.length === 1 ? "" : "s"}`), "Matched town matrix", `${d.seeds} random seeds × ${d.workloads.length} workload types (${d.workloads.join(", ")}) = ${expected} matched towns per policy (${totalRuns} total runs).`),
          setTip(pill(`${d.horizons.at(-1)} h horizon`), "Simulated duration", `Each town simulates ${d.horizons.at(-1)} work hours (${d.horizons.join("h & ")}h checkpoints).`),
          setTip(pill(`alpha ${d.alpha} · power ${fmt(d.plan[0]?.expectedPower, 2)}`), "False-positive risk (alpha) & statistical power",
            `Alpha (${d.alpha}) caps false-positive chance at ${Math.round(d.alpha * 100)}%. Power (${fmt(d.plan[0]?.expectedPower, 2)}, or ~${Math.round((d.plan[0]?.expectedPower ?? 0) * 100)}%) is the chance ${d.seeds} seeds can statistically prove a real improvement — full 80% power needs ${d.plan[0]?.required ?? 45} confirmatory seeds.`),
          setTip(pill(`target ≥ ${fmt(target.minimum * scale(target.metric), 0)} ${unit(target.metric)} ${target.direction === "min" ? "faster" : "higher"}`, "accent"),
            "Minimum practical improvement", `Average improvement isn't enough: the entire 95% confidence interval must clear ${fmt(target.minimum * scale(target.metric), 0)} ${unit(target.metric)} ${target.direction === "min" ? "faster" : "higher"} on ${metricName(target.metric).toLowerCase()}.`));

        const extraFailed = new Map();
        if (s.prediction?.passed === false) extraFailed.set("evaluate", ["Independent hold-out prediction check missed"]);
        if (s.outcome?.passed === false) extraFailed.set("simulate", s.outcome.failures?.length ? s.outcome.failures : ["One or more baseline or safety gates missed"]);
        if (s.qualification?.passed === false) extraFailed.set("qualify", s.qualification.failures);
        pipeline(s.phases, !runsDone && !comparing, extraFailed);
        campaignHistory(s);
        renderSummary(s, { simDone, runsDone, qualifiedDone, simulating, completedRuns, totalRuns, nextStep, sealedPrimary });
        arms(s.live, d, simDone);
        fitting(s.fit);
        if (s.campaign) campaign(s.campaign, d);
        else evolution(s.evolution, d);

        write("metric-name", `${metricName(objective.metric)} · candidate − utility`);
        setTip($("metric-name"), metricName(objective.metric), METRIC_TIPS[objective.metric] ?? "Primary preregistered outcome metric.");
        const last = running(objective, expected, sealedPrimary);
        strip(objective, d.workloads);
        const sc = scale(objective.metric), mean = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : NaN;
        write("mean-utility", `${fmt(mean(objective.pairs.map(p => p.utility)), 2)} h`);
        write("mean-candidate", `${fmt(mean(objective.pairs.map(p => p.candidate)), 2)} h`);
        write("pairs", `${objective.pairs.length} / ${expected}`);
        if (sealedPrimary) {
          $("delta").replaceChildren(signed(sealedPrimary.delta * sc), html("small", {}, unit(objective.metric)));
          setTip($("delta"), "Headline average difference",
            `Across ${objective.pairs.length} matched towns, the candidate policy changed ${metricName(objective.metric).toLowerCase()} by ${signed(sealedPrimary.delta * sc)} ${unit(objective.metric)} on average compared with default Utility (${objective.direction === "min" ? "negative = faster" : "positive = higher"}).`);
          write("delta-ci", `95% CI ${signed(sealedPrimary.interval?.[0] * sc)} to ${signed(sealedPrimary.interval?.[1] * sc)} ${unit(objective.metric)} · ${sealedPrimary.n} seed blocks · Holm p ${fmt(sealedPrimary.p, 3)}`);
          setTip($("delta-ci"), "95% confidence interval · Seed blocks · Holm p-value",
            `95% CI (${signed(sealedPrimary.interval?.[0] * sc)} to ${signed(sealedPrimary.interval?.[1] * sc)} ${unit(objective.metric)}) is the plausible range from bootstrap resampling across ${sealedPrimary.n} independent town seeds. Holm p (${fmt(sealedPrimary.p, 3)}) is the multiple-testing-adjusted probability of seeing this result by chance (must be ≤ ${d.alpha}, with the entire 95% CI past ${signed((objective.direction === "min" ? -1 : 1) * objective.minimum * sc, 0)} ${unit(objective.metric)}).`);
          $("verdict").className = `pill ${sealedPrimary.pass ? "accent" : "warn"}`;
          write("verdict", sealedPrimary.pass ? "✓ Target met" : "! Not proven yet");
          setTip($("verdict"), sealedPrimary.pass ? "Primary Utility gate passed" : "Primary Utility gate not yet proven",
            sealedPrimary.pass ? "The entire 95% confidence interval cleared the registered improvement target." :
            `Missed because: ${sealedPrimary.reasons.join("; ")}. With ${sealedPrimary.n} pilot seeds, even large average gains often have wide uncertainty bands.`);
          write("running-kind", "✓ Sealed · bracket = bootstrap 95%");
          setTip($("running-kind"), "Sealed final estimate", "All paired towns have finished. The vertical bracket at the right edge of the chart shows the official seed-block bootstrap 95% interval.");
        } else if (last) {
          $("delta").replaceChildren(signed(last.mean), html("small", {}, unit(objective.metric)));
          setTip($("delta"), "Provisional running average", "Live difference across matched towns completed so far; subject to change until all seeds finish.");
          write("delta-ci", Number.isFinite(last.lo) ? `provisional ${signed(last.lo)} to ${signed(last.hi)} ${unit(objective.metric)} · not a gate` : "provisional");
          setTip($("delta-ci"), "Provisional uncertainty range", "Normal-approximation 95% band while runs are still in flight. Final qualification uses the sealed seed-block bootstrap interval.");
          $("verdict").className = "pill";
          write("verdict", "Provisional");
          setTip($("verdict"), "Collecting paired towns", "Final pass/fail gates are evaluated only after every scheduled town run finishes.");
          setTip($("running-kind"), "Provisional live curve", "Updates as each matched seed completes across policies.");
        }
        if (s.outcome) { forest(s.outcome.comparisons, d.primary); guardrails(s.outcome.comparisons); }
        prediction(s.prediction);
        if (s.qualification) write("foot", `Simulation complete · Qualification ${s.qualification.passed ? "passed" : `not passed (${s.qualification.failures.join("; ")})`}. Study Mode is read-only; no policy is activated from this page.`);
      }
      if (s.live || simDone) await town(d, simDone, totalRuns);
    } catch (error) {
      lastStatusRaw = "";
      $("connection").className = "pill warn";
      $("connection").lastElementChild.textContent = "Reconnecting";
      console.error(error);
    } finally { if (live) setTimeout(poll, 1000); }
  }
  poll();
}
