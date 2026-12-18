import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fields, whole } from "../../src/engine/playbooks/manifest.js";
import { isolatedReply, openIsolatedCopilot } from "../copilot-inference.mjs";
import { digest } from "./data.mjs";
import { publish } from "./files.mjs";
import { revision } from "./registry.mjs";
import { normalizeHistory, personaInputs, profileRoster, splitPersona } from "./repository-history.mjs";
import { pairedGaps, panel, runTown, scorePanel } from "./repository-panel.mjs";
import { optimizeBooks, priorFor, proposalInput, replaceBundle, rosterCandidates, starters } from "./repository-books.mjs";

const defaults = { seedPrefix: "repository", population: 10, rounds: 8, proposals: 2, budget: 16, rosterBudget: 8, steps: 3,
  developmentSeeds: 8, holdoutSeeds: 24, minimum: 1, disclosure: 5, model: null, simulation: {}, ci: false,
  tolerances: { response: 5, participation: 10, staffing: 1, flow: 4, queue: 4 } };

function design(options) {
  fields(options, Object.keys(defaults), "repository fit");
  const c = { ...defaults, ...options };
  fields(c.tolerances, Object.keys(defaults.tolerances), "tolerances");
  c.tolerances = { ...defaults.tolerances, ...c.tolerances };
  fields(c.simulation, ["requiredReviewers", "weeklyCoins", "buildMinutes", "flakePercent", "meetings"], "simulation");
  for (const [name, limit] of Object.entries({ population: 64, rounds: 100, proposals: 8, budget: 4096, rosterBudget: 144,
    steps: 100, developmentSeeds: 256, holdoutSeeds: 256, minimum: 100000, disclosure: 100000 }))
    whole(c[name], name === "steps" ? 0 : name.endsWith("Seeds") || name === "disclosure" ? 2 : 1, limit, name);
  if (typeof c.ci !== "boolean" || !Object.values(c.tolerances).every(n => Number.isFinite(n) && n > 0) ||
      typeof c.seedPrefix !== "string" || !c.seedPrefix.trim() ||
      c.model !== null && (typeof c.model !== "string" || !/^[a-zA-Z0-9_./:-]{1,120}$/.test(c.model)))
    throw new Error("Expected positive tolerances, a seed prefix and an optional Copilot model ID");
  return c;
}

function loss({ score, structure }) {
  return [...Object.values(score.families).sort((a, b) => b - a), score.average,
    structure.playbooks.filter(book => book.id.startsWith("fit.")).length];
}

function better(a, b) {
  if (!b) return true;
  const left = loss(a), right = loss(b);
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return left[i] < right[i];
  return false;
}

function dominates(a, b) {
  const keys = Object.keys(a);
  return keys.every(k => a[k] <= b[k]) && keys.some(k => a[k] < b[k]);
}

const read = path => JSON.parse(readFileSync(path, "utf8"));
const summary = ({ score, id, arm }) => ({ id, global: score.global, worst: score.worst, families: score.families, slots: arm.slots });

export function repositoryInputFailed(root) {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  publish(join(root, "repository-fit.json"), { phase: "Failed", updated: Date.now(),
    error: "Could not prepare repository activity or settings. See the fitter terminal for details." });
}

export async function fitRepository(input, options, root, { propose = null, replay = false } = {}) {
  let config, history;
  try {
    config = design(options);
    history = normalizeHistory(input);
  } catch (error) {
    repositoryInputFailed(root);
    throw error;
  }
  let roster = profileRoster(history, config.population);
  const source = revision(), contract = { version: 1, source, config, input: digest(input) };
  const id = digest(contract), dir = join(root, "repository-fit", id);
  const file = name => join(dir, `${name}.json`);
  const status = join(root, "repository-fit.json");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const progress = { id, rounds: config.rounds, model: config.model, trajectory: [], recent: [], proposals: [], trials: 0, towns: 0, reused: 0 };
  const update = (phase, data = {}) => publish(status, { ...progress, ...data, phase, updated: Date.now() });
  const proposals = [];
  /** @type {Awaited<ReturnType<typeof openIsolatedCopilot>> | undefined} */
  let copilot;
  async function proposal(cacheRoot, request) {
    const cache = join(cacheRoot, `proposal-${digest(request)}.json`);
    if (existsSync(cache)) return read(cache);
    if (replay) throw new Error("Missing cached Copilot proposal");
    let text;
    if (propose) text = await propose(request);
    else {
      copilot ??= await openIsolatedCopilot();
      const { instruction, ...data } = request.input;
      text = await isolatedReply(copilot.client, request.model, instruction, { ...data, proposal: request.proposal });
    }
    if (typeof text !== "string" || !text.trim() || text.length > 32768)
      throw new Error("Expected a nonempty Copilot response of at most 32768 characters");
    publish(cache, text);
    return text;
  }
  async function attempt(cacheRoot, round, parent, request, apply) {
    const text = await proposal(cacheRoot, request);
    let status;
    try {
      status = apply(JSON.parse(text));
    } catch (error) {
      status = `Rejected: ${error instanceof SyntaxError ? "Invalid JSON" : error.message}`;
    }
    proposals.push({ round, parent, request, text, status });
    progress.proposals.push({ round, kind: request.kind, number: request.proposal, status, text });
    update("Reviewing proposals");
  }
  update("Preparing");
  try {
    if (replay && !existsSync(file("report"))) throw new Error("No completed repository fit with this source, history and configuration");
    // Freeze actor labels before looking at development gaps or running any candidate.
    if (config.model) {
      const prompts = personaInputs(roster, history.actions, config.disclosure);
      if (prompts.length) {
        const profileId = digest({ source, config, start: history.start, end: history.development,
          events: input.events.filter(e => Date.parse(e.at) < history.development) });
        const cache = join(root, "repository-fit", "personas", profileId);
        mkdirSync(cache, { recursive: true, mode: 0o700 });
        for (const [i, input] of prompts.entries()) {
          update("Designing personas");
          const request = { provider: "copilot", model: config.model, version: 2, kind: "personas", input, proposal: i + 1 };
          await attempt(cache, 0, null, request, change => {
            roster = splitPersona(roster, input, change, config.population);
            return "Created personas";
          });
        }
      }
    }
    const profile = { groups: roster.groups, slots: roster.slots, pooled: roster.pooled, uncovered: roster.uncovered, rules: roster.rules,
      supported: [...roster.profiles.values()].filter(p => p.features).length, minimumGroup: Math.max(4, config.disclosure) };
    Object.assign(progress, { profile });
    const development = panel(history, history.development, history.split, roster, config);
    const { actions, target, coverage } = development;
    const developmentId = digest({ source, config, actions, profile, target, start: development.start, end: development.end,
      events: input.events.filter(e => Date.parse(e.at) < history.split) });
    // Appending later windows must not ask a model for a different development path.
    const cacheRoot = join(root, "repository-fit", "development", developmentId);
    mkdirSync(cacheRoot, { recursive: true, mode: 0o700 });
    if (!replay) {
      const slots = new Map([...roster.actors].map(([slot, actor]) => [actor, `slot-${slot}`]));
      publish(file("profiles"), [...history.actors].flatMap(([alias, { id }]) =>
        roster.profiles.has(id) ? [{ alias, slot: slots.get(id) ?? null, ...roster.profiles.get(id) }] : []));
    }
    Object.assign(progress, { target, coverage });
    const stock = starters(actions, roster), priors = new Map(), results = new Map();
    const trials = [], trajectory = progress.trajectory;
    let round = 0, frontier = [], stale = 0, stop = "budget";
    /** @type {ReturnType<typeof candidate> | null} */
    let incumbent = null;

    let lastUpdate = 0;
    function assess(arm, phase, data, count) {
      const samples = Array.from({ length: count }, (_, i) => {
        const sample = runTown(phase, i, data, roster, arm, config);
        progress.towns++;
        if (Date.now() - lastUpdate > 750) {
          update(phase === "development" ? "Simulating" : "Evaluating frozen town", {
            round: phase === "development" ? round : trajectory.at(-1).round, seed: i + 1, count });
          lastUpdate = Date.now();
        }
        return sample;
      });
      return { samples, score: scorePanel(data.target, samples, config.tolerances) };
    }
    function candidate(id, structure, arm) {
      const path = join(cacheRoot, `trial-${id}.json`);
      if (!replay && existsSync(path)) {
        const { evidence, artifact } = read(path);
        if (evidence !== digest(artifact) || artifact.contract !== developmentId || digest(artifact.arm) !== id)
          throw new Error("Incompatible repository trial cache");
        progress.reused++;
        return { id, structure, arm, support: target.support, samples: artifact.samples, score: artifact.score, evidence };
      }
      return { id, structure, arm, support: target.support, ...assess(arm, "development", development, config.developmentSeeds) };
    }
    function trial(structure, arm, settings, method) {
      const hash = digest(arm);
      if (results.has(hash)) return results.get(hash).score;
      const parent = incumbent?.id ?? null;
      const result = candidate(hash, structure, arm);
      const accepted = better(result, incumbent);
      if (accepted) incumbent = result;
      const row = { ...summary(result), parent, round, settings, method, accepted, best: incumbent.score.global };
      const artifact = { ...row, contract: developmentId, arm, samples: result.samples, score: result.score, support: target.support };
      const evidence = digest(artifact);
      if (result.evidence && result.evidence !== evidence) throw new Error("Cached trial decision diverged");
      if (!replay && !result.evidence) publish(join(cacheRoot, `trial-${hash}.json`), { evidence, artifact });
      trials.push({ ...row, evidence });
      if (!frontier.some(t => dominates(t.families, row.families))) {
        frontier = frontier.filter(t => !dominates(row.families, t.families));
        frontier.push(row);
      }
      results.set(hash, { score: result.score });
      progress.trials++;
      progress.recent.push({ trial: progress.trials, round, method, global: row.global, best: row.best, accepted });
      if (progress.recent.length > 200) progress.recent.shift();
      Object.assign(progress, { round, current: row, best: { ...summary(incumbent), score: incumbent.score,
        bindings: incumbent.arm.bindings, timings: incumbent.arm.timings, examples: incumbent.arm.models?.examples ?? 0 } });
      update({ stock: "Baseline", grid: "Tuning playbooks", spsa: "Tuning selectors", roster: "Fitting roster" }[method]);
      return result.score;
    }

    function search(structure) {
      const key = digest(structure);
      if (!priors.has(key)) {
        update("Training selectors");
        const prior = priorFor(structure, development, roster, config);
        if (Object.values(structure.bindings).some(books => books.length > 1)) progress.towns += 3;
        priors.set(key, prior);
      }
      optimizeBooks(structure, priors.get(key), config, `${config.seedPrefix}-${round}`,
        (arm, settings, method) => trial(structure, arm, settings, method));
    }

    trial(stock, stock, {}, "stock");
    search(stock);
    if (!incumbent) throw new Error("No valid repository candidate");
    const numerical = incumbent;
    let marker = incumbent.score.global;
    trajectory.push({ round, trials: progress.trials, ...summary(incumbent) });
    try {
      for (round = 1; round <= config.rounds; round++) {
        if (incumbent.score.converged) { stop = "converged"; break; }
        progress.round = round;
        const base = incumbent, structures = new Map([[digest(base.structure), base.structure]]);
        const prompt = config.model && proposalInput(base, roster, config, round);
        if (config.model && !prompt) progress.proposals.push({ round, status: "Insufficient aggregate support" });
        for (let i = 0; prompt && i < config.proposals; i++) {
          const request = { provider: "copilot", model: config.model, version: 2, kind: "playbooks", input: prompt, proposal: i + 1 };
          update("Selecting playbooks", { round });
          await attempt(cacheRoot, round, base.id, request, change => {
            const structure = replaceBundle(base.structure, change, prompt);
            structures.set(digest(structure), structure);
            return change.generate ? "Generated" : "Selected";
          });
        }
        for (const structure of structures.values()) search(structure);
        const beforeRoster = incumbent;
        for (const next of rosterCandidates(beforeRoster, roster, config))
          trial(next.structure, next.arm, next.settings, "roster");
        if (incumbent !== beforeRoster) search(incumbent.structure);
        trajectory.push({ round, trials: progress.trials, ...summary(incumbent) });
        if (incumbent.score.converged) { stop = "converged"; break; }
        if (marker - incumbent.score.global >= .02) { marker = incumbent.score.global; stale = 0; }
        else if (++stale >= 3) { stop = "plateau"; break; }
      }
    } finally {
      const active = copilot;
      copilot = undefined;
      await active?.close();
    }
    // No test target, seed or score is available to the search above.
    const finalist = incumbent.arm;
    Object.assign(progress, { stop, round: trajectory.at(-1).round });
    update("Evaluating frozen town");
    const holdout = panel(history, history.split, history.ends[0], roster, config);
    const arms = { stock, numerical: numerical.arm, utility: { ...finalist, models: null }, finalist };
    const evaluation = {};
    for (const [name, arm] of Object.entries(arms)) {
      const result = assess(arm, "test", holdout, config.holdoutSeeds);
      evaluation[name] = { ...result, ...(name !== "stock" && { paired: pairedGaps(evaluation.stock.samples, result.samples) }) };
      update("Evaluating frozen town", { comparison: name });
    }
    const drift = history.ends.slice(1).map((end, i) => {
      const later = panel(history, history.ends[i], end, roster, config);
      const { score } = assess(finalist, `monitor-${i}`, later, config.holdoutSeeds);
      return { start: later.start, end: later.end, coverage: later.coverage, target: later.target, score };
    });
    const report = { id, contract, exploratory: true, profile, duplicates: history.duplicates, actions,
      development: { id: developmentId, target, coverage, trials, proposals, trajectory, frontier: frontier.map(t => t.id), stop, best: summary(incumbent) },
      holdout: { target: holdout.target, coverage: holdout.coverage, evaluation }, drift,
      playbooks: finalist.playbooks, timings: finalist.timings ?? {}, assignments: finalist.slots.map((persona, i) => ({
        id: `slot-${i}`, persona, playbooks: finalist.bindings[persona] })), models: finalist.models ?? null };
    if (replay) {
      if (digest(report) !== digest(read(file("report")))) throw new Error("Repository fit replay diverged");
    } else publish(file("report"), report);
    update("Complete", { evaluation: Object.fromEntries(Object.entries(evaluation).map(([name, result]) => [name, result.score.global])),
      agreement: evaluation.finalist.score.converged,
      drift: drift.map(d => ({ end: d.end, global: d.score.global })) });
    return report;
  } catch (error) {
    update("Failed", { error: error.message });
    throw error;
  } finally {
    await copilot?.close();
  }
}
