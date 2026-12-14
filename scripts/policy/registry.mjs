import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, linkSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { engineFiles, engineRoot } from "../../src/engine-files.mjs";
import { freeze } from "../../src/engine/playbooks/manifest.js";
import { validateModel } from "../../src/engine/playbooks/inference.js";
import { canonical, digest } from "./data.mjs";
import { phases, validateDesign } from "./design.mjs";
import { selectionScore } from "./selection.mjs";
import { stressors } from "./simulator.mjs";
import { scoreTrajectories } from "./studies.mjs";

const read = file => JSON.parse(readFileSync(file, "utf8"));
function checkId(id) {
  if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id)) throw new Error("Expected a SHA-256 identifier");
  return id;
}

export function revision() {
  const script = new URL("./", import.meta.url), hash = createHash("sha256");
  const files = [...engineFiles.map(file => new URL(file, engineRoot)),
    ...[...readdirSync(script).filter(name => name.endsWith(".mjs")), "../policy.mjs", "../playbook-study.mjs",
      "../tune-playbooks.mjs", "../check-approvals.mjs", "../../src/runtime/browser.mjs"].map(file => new URL(file, script))];
  for (const file of files.sort((a, b) => a.href.localeCompare(b.href)))
    hash.update(file.pathname.split("/").slice(-2).join("/")).update("\0").update(readFileSync(file)).update("\0");
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: script, encoding: "utf8" }).trim();
  return { engine: hash.digest("hex"), commit, node: process.version };
}

// Publish complete files atomically. A race may reuse identical content, never replace a prior decision.
function publish(file, value) {
  const contents = canonical(value) + "\n";
  const tmp = `${file}.${randomUUID()}.tmp`;
  writeFileSync(tmp, contents, { flag: "wx", mode: 0o600 });
  try {
    linkSync(tmp, file);
  } catch (error) {
    if (error.code !== "EEXIST" || readFileSync(file, "utf8") !== contents) throw error;
  } finally {
    unlinkSync(tmp);
  }
}

const status = {
  validate: ["Draft", "Data validated"], train: ["Data validated", "Trained"], tune: ["Trained", "Validation passed"],
  evaluate: ["Validation passed", "Independent test passed"], simulate: ["Independent test passed", "Simulation passed"],
  "stress-test": ["Simulation passed", "Robustness passed"], benchmark: ["Robustness passed", "Numerical qualification passed"],
  qualify: ["Numerical qualification passed", "Qualified"], shadow: ["Qualified", "Shadow"], activate: ["Shadow", "Active"],
};
const terminal = ["Quarantined", "Rejected", "Retired"];
export function transition(state, operation, passed, kind) {
  if (operation === "retire") return "Retired";
  if (terminal.includes(state) || operation === "retrain") return state;
  if (operation === "deprecate") {
    if (!["Qualified", "Shadow", "Active"].includes(state)) throw new Error("No qualified revision to deprecate");
    return "Deprecated";
  }
  if (state === "Deprecated") return state;
  if (operation === "quarantine" || passed === false && ["drift", "activate", "shadow"].includes(operation)) return "Quarantined";
  if (passed === false) return "Rejected";
  if (!Object.hasOwn(status, operation)) return state;
  if (passed !== true || operation === "qualify" && kind !== "confirmatory") return "Rejected";
  const [from, to] = status[operation];
  if (operation === "activate" && state === "Active") return state;
  if (state !== from) throw new Error(`Cannot ${operation} from ${state}`);
  return to;
}

// A boolean is not evidence. Check the linked data and registered criteria both on append and on reopening.
function checkPass(op, value, design, model, last, load, timing) {
  const require = ok => { if (!ok) throw new Error(`Missing or inconsistent ${op} evidence`); };
  const { thresholds: t, seeds } = design;
  if (op === "validate") {
    require(value.valid && !value.errors?.length && value.decisions > 0 && value.dataset === last("acquire")?.artifact);
  } else if (op === "baselines") {
    require(design.baselines.every(name => value.policies?.[name] && value.metrics?.[name]?.n > 0));
  } else if (op === "train") {
    require(load("baselines").passed && value.model && value.history?.[value.bestEpoch - 1]?.validationLoss === value.bestLoss &&
      Number.isFinite(value.bestLoss) && seeds.training.includes(value.seed));
    validateModel(value.model);
  } else if (op === "tune") {
    const best = value.winner?.best;
    require(best && model && value.partition === last("split")?.artifact && load("split").dataset === last("acquire")?.artifact &&
      value.winner.sd <= t.seedSD && Math.min(best.score, value.winner.score) >= t.validationScore &&
      best.score === selectionScore(best.metrics, design.training.objective) && !best.checkpoint.alerts.includes("divergence") &&
      value.attempts.some(a => a.checkpoint && digest(a.checkpoint.model) === model));
    validateModel(best.checkpoint.model);
  } else if (op === "evaluate") {
    require(model && value.model === model && value.selection === last("tune")?.artifact &&
      value.unseen?.share === 1 && value.unseen.total > 0 && value.score >= t.testScore &&
      value.score === selectionScore(value.metrics, design.training.objective) &&
      digest(value.independent) === digest(load("split").test));
  } else if (op === "simulate" || op === "activate") {
    const runs = design.workloads.flatMap(f => design.populations.flatMap(p => seeds.simulation.map(s => [f, p, s])));
    require([...design.baselines, "candidate"].every(name => value.arms?.[name]?.length === runs.length &&
      value.arms[name].every(({ family, population, seed }, i) => family === runs[i][0] && population === runs[i][1] && seed === runs[i][2])));
    const scores = scoreTrajectories(value.arms, design);
    require(scores.passed && digest(scores.comparisons) === digest(value.comparisons));
    const count = value.reference?.selected?.length;
    require(count && count === value.reference.settlement?.length && count === value.reference.completionHours?.length);
    if (op === "simulate") require(value.authority === design.authority.at(-1) && value.branch?.effects?.length && !value.branch.violations.length);
    else require(digest(value.cohort) === digest(design.cohort));
  } else if (op === "stress-test") {
    require(value.suite === digest(stressors) && !value.violations.length &&
      value.cases.some(row => row.exposed > 0 && row.perturbations.change.count > 0) && Object.keys(stressors).every(family =>
      seeds.stress.every(seed => value.cases.some(row => row.seed === seed && row.family === family &&
        row.perturbations.bounded && row.perturbations.change.max <= t.sensitivity))));
  } else if (op === "benchmark") {
    const candidate = load("simulate").arms.candidate;
    require(!value.error && value.fallbackFrequency <= t.fallbackRate && value.replay?.passed && value.replay.runs.length === candidate.length &&
      value.replay.runs.every((r, i) => r.passed && r.actual === candidate[i].state && r.decisions === candidate[i].applied.length) &&
      [1, 16, 128].every(batch => value.records.some(r => r.name === "candidate" && r.precision === "f32" && r.batch === batch &&
        r.passed && r.mined > 0 && r.maxAbsolute <= t.absoluteError && (r.maxRelative === null || r.maxRelative <= t.relativeError) &&
        r.fallbackRate !== null && r.fallbackRate <= t.fallbackRate && r.raw && r.quantizationRate <= t.quantizationRate &&
        r.rankingRate <= t.rankingRate && r.arbitrationRate === 0)));
  } else if (op === "shadow") {
    require(value.authority === 0 && value.count >= t.shadowDecisions && value.saturation !== null && value.saturation <= t.saturation &&
      value.bytes <= t.bytes && timing?.timings.some(r => r.estimatedPeakBytes === value.bytes &&
        Number.isFinite(r.inferenceMs?.p95) && r.inferenceMs.p95 <= t.latencyMs) &&
      value.overheadPassed && !value.violations.length && seeds.shadow.every(seed => value.runs.some(r => r.seed === seed && r.state === r.baseline)));
  } else if (op === "drift") {
    const active = load("activate"), count = value.results?.length;
    require(active.passed && value.deployment === last("activate").artifact && value.reference === digest(active.reference) &&
      value.authority === active.authority && !value.quarantined && !value.violations.length &&
      count > 0 && count <= seeds.monitor.length && value.complete === (count === seeds.monitor.length) &&
      digest(value.seeds) === digest(seeds.monitor.slice(0, count)) && digest(value.settings) === digest(t.drift));
  }
}

export function registry(root) {
  const objects = join(root, "objects"), experiments = join(root, "experiments");
  mkdirSync(objects, { recursive: true });
  mkdirSync(experiments, { recursive: true });
  const path = id => join(experiments, checkId(id));
  const list = () => readdirSync(experiments).filter(id => /^[a-f0-9]{64}$/.test(id) && existsSync(join(path(id), "0000.json"))).sort();
  function put(payload) {
    const key = digest(payload);
    publish(join(objects, `${key}.json`), payload);
    return key;
  }
  function get(key) {
    const value = read(join(objects, `${checkId(key)}.json`));
    if (key !== digest(value)) throw new Error(`Artifact hash mismatch: ${key}`);
    return freeze(value);
  }
  function open(id) {
    const dir = path(id), entries = [], cache = new Map();
    const first = read(join(dir, "0000.json")), origin = get(first.artifact);
    const design = validateDesign(origin.design), engine = origin.revision;
    let state = "Draft", model = null;
    cache.set(first.artifact, origin);
    function payload(entry) {
      if (!entry) throw new Error("Missing experiment evidence");
      if (!cache.has(entry.artifact)) cache.set(entry.artifact, get(entry.artifact));
      return cache.get(entry.artifact);
    }
    const last = op => entries.findLast(e => e.operation === op);
    const load = op => payload(last(op));
    function accept(entry, write = false) {
      if (entry.version !== 1 || entry.experiment !== id || entry.previous !== (entries.length ? digest(entries.at(-1)) : null) ||
          entry.sequence !== entries.length || entry.phase !== phaseOf(entry.operation)) throw new Error("Broken experiment chain");
      const value = payload(entry);
      if (value.version !== 1) throw new Error("Unversioned experiment evidence");
      if (!entries.length) {
        if (entry.operation !== "design" || digest(value) !== id) throw new Error("Experiment identity mismatch");
      }
      const { operation } = entry;
      if (phases.includes(operation) && operation !== "activate" && operation !== "drift" && entries.some(e => e.operation === operation))
        throw new Error(`Immutable phase already recorded: ${operation}`);
      const nextModel = operation === "tune" && value.winner ? digest(value.winner.best.checkpoint.model) : model;
      if (entry.model !== nextModel) throw new Error("Model revision changed; qualification invalid");
      const timing = entry.timing ? get(entry.timing) : null;
      if (value.passed === true) checkPass(operation, value, design, nextModel, last, load, timing);
      if (operation === "qualify" && value.passed && (!model || value.model !== model || design.kind !== "confirmatory" ||
          phases.slice(0, 12).some(op => !value.evidence?.[op] || value.evidence[op] !== last(op)?.artifact ||
            (op in status || op === "baselines") && load(op).passed !== true)))
        throw new Error("Missing mandatory qualification evidence");
      if (operation === "activate" && (!["Shadow", "Active"].includes(state) || value.model !== model ||
          value.shadow !== entries.find(e => e.operation === "shadow")?.artifact ||
          value.authority !== design.authority[1 + entries.filter(e => e.operation === "activate").length]))
        throw new Error("Missing deployment evidence or unauthorized authority level");
      for (const card of entry.cards) get(card);
      const passed = value.error && !value.passed ? false : value.passed;
      const next = transition(state, entry.operation, passed, design.kind);
      if (entry.state !== next) throw new Error("Qualification evidence mismatch");
      if (write) publish(join(dir, `${String(entries.length).padStart(4, "0")}.json`), entry);
      state = next;
      model = nextModel;
      entries.push(freeze(entry));
    }
    for (const file of readdirSync(dir).filter(f => /^\d{4}\.json$/.test(f)).sort()) accept(read(join(dir, file)));
    if (!entries.length || !engine) throw new Error("Missing experiment manifest");
    function record(operation, value, timings = [], cards = []) {
      const artifact = put(value);
      const hash = operation === "tune" && value.winner ? digest(value.winner.best.checkpoint.model) : model;
      const next = transition(state, operation, value.error && !value.passed ? false : value.passed, design.kind);
      const entry = { version: 1, experiment: id, sequence: entries.length, previous: digest(entries.at(-1)), phase: phaseOf(operation),
        operation, artifact, timing: timings.length ? put({ version: 1, timings }) : null, cards: cards.map(put), state: next, model: hash };
      accept(entry, true);
      return payload(entry);
    }
    return { id, design, engine, get entries() { return entries.slice(); }, last, load, record, get state() { return state; }, get model() { return model; } };
  }
  function phaseOf(operation) {
    const index = phases.indexOf(operation);
    return index >= 0 ? `V${index}` : operation;
  }
  function create(input) {
    const design = validateDesign(input);
    const value = { version: 1, design, revision: revision() }, id = digest(value);
    if (list().includes(id)) return open(id);
    if (design.kind === "confirmatory") {
      const prior = open(design.prior);
      if (prior.design.kind !== "exploratory" || prior.design.hypothesis !== design.hypothesis)
        throw new Error("Confirmation requires a previously registered exploratory hypothesis");
    }
    if (design.production && !["Qualified", "Shadow", "Active"].includes(open(design.production).state))
      throw new Error("Production baseline is not qualified");
    const lock = join(root, "registration.lock");
    writeFileSync(lock, id, { flag: "wx" });
    try {
      const seeds = d => [d.seeds.counterfactual, ...["data", "simulation", "stress", "shadow", "monitor", "mining"].flatMap(k => d.seeds[k]),
        ...(d.mining ?? []).map(p => p.seed)];
      const requested = new Set(seeds(design));
      for (const name of list()) {
        if (name === id) continue;
        const prior = get(read(join(path(name), "0000.json")).artifact);
        if (seeds(prior.design).some(seed => requested.has(seed))) throw new Error(`Reserved seed from ${name}; retire exposed holdouts and register fresh seeds`);
      }
      mkdirSync(path(id), { recursive: true });
      publish(join(path(id), "0000.json"), { version: 1, sequence: 0, experiment: id, operation: "design", phase: "V0",
        previous: null, artifact: put(value), timing: null, cards: [], state: "Draft", model: null });
    } finally {
      unlinkSync(lock);
    }
    return open(id);
  }
  return { create, open, list, get };
}
