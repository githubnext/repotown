import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, linkSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { engineFiles, engineRoot } from "../../src/engine-files.mjs";
import { freeze } from "../../src/engine/playbooks/manifest.js";
import { validateModel } from "../../src/engine/playbooks/inference.js";
import { schema } from "../../src/engine/playbooks/decision.js";
import { canonical, digest } from "./data.mjs";
import { challengeDesign, phases, validateDesign } from "./design.mjs";
import { currentCatalogDigest } from "./catalog.mjs";
import { compatible, context, currentChallenge, deployment, sameSource, withdrawal } from "./governance.mjs";
import { poolFits, selectionScore } from "./selection.mjs";
import { attainment } from "./evolution.mjs";
import { optimize } from "./campaign.mjs";
import { configuration } from "./train.mjs";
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
      "../tune-playbooks.mjs", "../check-approvals.mjs", "../copilot-inference.mjs", "../../src/runtime/browser.mjs"].map(file => new URL(file, script))];
  for (const file of files.sort((a, b) => a.href.localeCompare(b.href)))
    hash.update(file.pathname.split("/").slice(-2).join("/")).update("\0").update(readFileSync(file)).update("\0");
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: script, encoding: "utf8" }).trim();
  return { engine: hash.digest("hex"), schema: digest(schema), commit, node: process.version };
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
const terminal = ["Quarantined", "Rejected", "Retired", "Requalify"];
const repeatable = ["activate", "drift", "challenge", "audit", "synthesize"];
export function transition(state, operation, passed, kind) {
  if (operation === "retire") return "Retired";
  if (terminal.includes(state) || operation === "retrain" || operation === "synthesize") return state;
  if (operation === "audit") return passed === false ? "Requalify" : state;
  if (operation === "deprecate") {
    if (!["Qualified", "Shadow", "Active"].includes(state)) throw new Error("No qualified revision to deprecate");
    return "Deprecated";
  }
  if (operation === "quarantine" || operation === "incident" || passed === false && ["drift", "activate", "shadow"].includes(operation))
    return "Quarantined";
  if (state === "Deprecated") return state;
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
    if (design.training.evolution || design.training.search === "spsa") {
      const reference = (design.training.evolution ? value.evolution : value.campaign)?.reference;
      const cells = design.workloads.flatMap(f => design.populations.flatMap(p => seeds.evolution.map(s => [f, p, s])));
      require(reference && digest(reference.map(r => [r.family, r.population, r.seed])) === digest(cells));
      if (design.training.evolution) {
        const final = value.evolution.generations?.at(-1);
        require(final?.leader === value.winner.i && digest(final.fitness) === digest(value.winner.fitness) &&
          value.attempts.filter(a => a.i === value.winner.i).every(a =>
            digest(a.checkpoint.model.preferences) === digest(value.winner.config.preferences)));
      } else {
        // Replay the optimizer from sealed measurements, without running any towns or opening holdouts.
        let offset = 0;
        const replay = optimize(design, (config, i, step) => {
          const rows = value.attempts.slice(offset, offset + seeds.training.length);
          offset += seeds.training.length;
          require(digest(rows.map(a => a.seed)) === digest(seeds.training) &&
            rows.every(a => a.i === i && a.round === step && digest(a.params) === digest(configuration(config))));
          if (rows.some(a => a.error)) return null;
          require(rows.every(a => a.fitness && digest(a.fitness) === digest(attainment(design, reference, a.runs)) &&
            a.score === selectionScore(a.metrics, design.training.objective)));
          return poolFits(design, reference, { i, config, parent: null, mutation: null }, rows);
        });
        require(offset === value.attempts.length && digest(replay.history) === digest(value.campaign.history) &&
          digest(replay.winner) === digest(value.winner));
      }
      const trials = value.attempts.filter(a => a.i === value.winner.i);
      require(digest(trials.map(a => a.seed)) === digest(seeds.training) && trials.some(a => digest(a) === digest(best)) &&
        trials.every(a => !a.error && a.fitness &&
          digest(a.fitness) === digest(attainment(design, reference, a.runs))));
      const pooled = attainment(design, trials.flatMap(() => reference), trials.flatMap(a => a.runs));
      require(pooled && !pooled.missed && !best.fitness.missed && digest(pooled) === digest(value.winner.fitness));
    }
  } else if (op === "evaluate") {
    require(model && value.model === model && value.selection === last("tune")?.artifact &&
      value.unseen?.share === 1 && value.unseen.total > 0 && value.score >= t.testScore &&
      value.score === selectionScore(value.metrics, design.training.objective) &&
      digest(value.independent) === digest(load("split").test));
  } else if (["simulate", "activate", "challenge"].includes(op)) {
    const plan = op === "challenge" ? challengeDesign(design, value.round) : design;
    const runs = plan.workloads.flatMap(f => plan.populations.flatMap(p => plan.seeds.simulation.map(s => [f, p, s])));
    require([...plan.baselines, "candidate"].every(name => value.arms?.[name]?.length === runs.length &&
      value.arms[name].every(({ family, population, seed }, i) => family === runs[i][0] && population === runs[i][1] && seed === runs[i][2])));
    const scores = scoreTrajectories(value.arms, plan);
    require(scores.passed && digest(scores.comparisons) === digest(value.comparisons) && !value.failures?.length && !value.violations?.length);
    const count = value.reference?.selected?.length;
    require(count && count === value.reference.settlement?.length && count === value.reference.completionHours?.length &&
      value.arms.candidate.every(row => row.exposure && row.applied.length === row.exposure.total) &&
      value.arms.candidate.reduce((n, r) => n + r.exposure.decisions, 0) === count);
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
  const history = dir => readdirSync(dir).filter(f => /^\d{4}\.json$/.test(f)).sort().map(file => read(join(dir, file)));
  const lock = join(root, "registration.lock");
  let writing = false;
  function exclusive(id, action) {
    if (writing) return action(); // Superseding a champion also appends to its history under this lock.
    writeFileSync(lock, id, { flag: "wx" });
    writing = true;
    try { return action(); } finally { writing = false; unlinkSync(lock); }
  }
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
  // Successful activations form a single chain across experiments, without a mutable "current" pointer.
  function routing() {
    const promotions = list().flatMap(id => history(path(id)).filter(e => e.operation === "activate" && e.state === "Active"));
    if (promotions.some(e => !Number.isSafeInteger(e.promotion?.index))) throw new Error("Invalid promotion evidence");
    promotions.sort((a, b) => a.promotion.index - b.promotion.index);
    for (const [i, entry] of promotions.entries()) {
      if (entry.promotion.index !== i || entry.promotion.previous !== (i ? digest(promotions[i - 1]) : null))
        throw new Error("Broken activation chain");
    }
    const latest = promotions.at(-1);
    if (!latest) return { latest: null, serving: null, fallback: null, stale: false };
    const champion = open(latest.experiment), source = revision();
    let fallback = latest.promotion.fallback;
    if (fallback) {
      const prior = open(fallback.experiment);
      if (prior.state !== "Deprecated" || !compatible(prior, source) || digest(deployment(prior)) !== digest(fallback)) fallback = null;
    }
    if (champion.state === "Active") {
      const stale = !compatible(champion, source);
      return { latest, serving: stale ? null : deployment(champion), fallback, stale };
    }
    const fault = champion.last("incident") && champion.load("incident");
    if (champion.state === "Quarantined" && !fault) return { latest, serving: null, fallback, stale: false };
    const restored = fallback && fault?.resulting && digest(fault.resulting) === digest(fallback);
    return { latest, serving: restored ? fallback : null, fallback: null, stale: false };
  }
  function authorize(study, entry, value) {
    const { operation } = entry;
    if (!["shadow", "activate", "challenge", "incident", "retire", "drift"].includes(operation)) return;
    const route = routing(), { latest, serving, fallback, stale } = route;
    if (operation === "retire" && serving?.experiment === study.id) throw new Error("Cannot retire a serving revision");
    if (operation === "shadow" && digest(value.incumbent) !== digest(serving)) throw new Error("Shadow incumbent changed");
    if (operation === "drift" && (serving?.experiment !== study.id || digest(value.fallback) !== digest(fallback)))
      throw new Error("Deployment changed during monitoring");
    if (operation === "incident") {
      if (!["Active", "Deprecated", "Quarantined"].includes(study.state) ||
          study.state !== "Quarantined" && serving?.experiment !== study.id)
        throw new Error("Incident requires a serving revision");
      if (value.resulting && (latest?.experiment !== study.id || !fallback || digest(value.resulting) !== digest(fallback)))
        throw new Error("Unqualified incident fallback");
    }
    if (operation === "challenge" && (!currentChallenge(value, route) || serving.experiment === study.id ||
        digest(serving.cohort) !== digest(study.design.cohort)))
      throw new Error("Challenge requires the current serving revision and matching cohort");
    if (operation !== "activate") return;
    const previous = latest && digest(latest);
    if (value.incumbentHead !== previous || digest(value.incumbent) !== digest(serving))
      throw new Error("Serving revision changed during activation");
    if (!value.passed) return;
    if (stale || !compatible(study, revision())) throw new Error("Audit stale deployment evidence before activation");
    const replacing = serving && serving.experiment !== study.id;
    if (study.state === "Active" && serving?.experiment !== study.id) throw new Error("Not the current champion");
    if (replacing) {
      const win = study.last("challenge") && study.load("challenge");
      if (!win?.passed || !currentChallenge(win, route) || win.authority !== value.authority)
        throw new Error("Repeat the challenge against the current serving revision");
    }
    entry.promotion = { index: latest ? latest.promotion.index + 1 : 0, previous,
      challenge: replacing ? study.last("challenge").artifact : null, fallback: replacing ? serving : study.state === "Active" ? fallback : null };
    return replacing ? open(serving.experiment) : null;
  }
  function open(id) {
    const dir = path(id), entries = [], cache = new Map();
    const first = read(join(dir, "0000.json")), origin = get(first.artifact);
    const engine = origin.revision, historical = !sameSource(engine, revision());
    // Old schema and scoring code can no longer validate a checkpoint. Keep the linked history auditable, not executable.
    const design = historical ? origin.design : validateDesign(origin.design);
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
      if (phases.includes(operation) && !repeatable.includes(operation) && last(operation))
        throw new Error(`Immutable phase already recorded: ${operation}`);
      const nextModel = operation === "tune" && value.winner ? digest(value.winner.best.checkpoint.model) : model;
      if (entry.model !== nextModel) throw new Error("Model revision changed; qualification invalid");
      const timing = entry.timing ? get(entry.timing) : null;
      if (historical && write && !["audit", "deprecate", "retire", "quarantine", "synthesize"].includes(operation))
        throw new Error("Expired evidence; register a fresh experiment");
      if (!historical && value.passed === true) checkPass(operation, value, design, nextModel, last, load, timing);
      if (operation === "qualify" && value.passed && (!model || value.model !== model || design.kind !== "confirmatory" ||
          phases.slice(0, 12).some(op => !value.evidence?.[op] || value.evidence[op] !== last(op)?.artifact ||
            (op in status || op === "baselines") && load(op).passed !== true)))
        throw new Error("Missing mandatory qualification evidence");
      if (operation === "activate" && (!["Shadow", "Active"].includes(state) || typeof value.passed !== "boolean" || value.model !== model ||
          !last("shadow") || value.shadow !== last("shadow").artifact || !load("shadow").passed ||
          !Number.isFinite(value.authority) || value.authority !== design.authority[1 + entries.filter(e => e.operation === "activate").length]))
        throw new Error("Missing deployment evidence or unauthorized authority level");
      if (["challenge", "incident", "quarantine", "retire", "deprecate", "audit", "synthesize"].includes(operation)) {
        const expected = context({ id, design, model, engine });
        if (value.experiment !== id || value.model !== model || value.environment !== expected.environment ||
            digest(value.cohort) !== digest(design.cohort)) throw new Error(`Mismatched ${operation} context`);
      }
      if (operation === "challenge" && (!["Qualified", "Shadow"].includes(state) || typeof value.passed !== "boolean" ||
          value.qualification !== last("qualify")?.artifact || value.authority !== design.authority[1] ||
          value.round !== entries.filter(e => e.operation === "challenge").length || !design.challengeSeeds[value.round]))
        throw new Error("Missing challenger qualification or unregistered comparison");
      if (operation === "incident" && (!value.trigger || !value.deployment ||
          value.deployment !== entries.findLast(e => e.operation === "activate" && e.state === "Active")?.artifact ||
          value.resultingAuthority !== (value.resulting?.authority ?? 0) ||
          value.resulting && (value.replay?.passed === false || value.violations.some(v => v.fallback) || digest(value.resulting) !== digest(value.fallback)) ||
          value.rehearsal && !value.replay?.passed || value.replay?.passed && value.replay.actual !== value.replay.state))
        throw new Error("Invalid incident evidence");
      if (["deprecate", "retire"].includes(operation) &&
          digest(value) !== digest(withdrawal({ id, model, design, engine, last, load }, operation, value.reason)))
        throw new Error("Invalid withdrawal evidence");
      for (const card of entry.cards) get(card);
      const passed = value.error && !value.passed ? false : value.passed;
      const next = transition(state, entry.operation, passed, design.kind);
      if (entry.state !== next) throw new Error("Qualification evidence mismatch");
      function checkPromotion() {
        if (operation !== "activate" || !value.passed) return;
        const p = entry.promotion;
        if (!Number.isSafeInteger(p?.index) || p.index < 0 || p.previous !== value.incumbentHead ||
            p.fallback && (p.fallback.experiment === id || digest(p.fallback.cohort) !== digest(design.cohort)))
          throw new Error("Invalid promotion evidence");
        if (state === "Shadow" && value.incumbent) {
          const win = last("challenge") && load("challenge");
          if (!win?.passed || p.challenge !== last("challenge").artifact || win.incumbentHead !== p.previous ||
              win.authority !== value.authority || digest(value.incumbent) !== digest(p.fallback) || digest(win.incumbent) !== digest(p.fallback))
            throw new Error("Invalid promotion evidence");
        } else if (p.challenge !== null || state === "Shadow" && p.fallback) throw new Error("Unexpected promotion challenge");
      }
      if (write) exclusive(id, () => {
        if (history(dir).length !== entries.length) throw new Error("Stale experiment history");
        const prior = authorize(study, entry, value);
        checkPromotion();
        if (prior?.state === "Active") prior.record("deprecate", withdrawal(prior, "deprecate", `Superseded by ${study.id}`));
        publish(join(dir, `${String(entries.length).padStart(4, "0")}.json`), entry);
      });
      else checkPromotion();
      state = next;
      model = nextModel;
      entries.push(freeze(entry));
    }
    for (const entry of history(dir)) accept(entry);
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
    const study = { id, design, engine, get entries() { return entries.slice(); }, last, load, record, get state() { return state; }, get model() { return model; } };
    return study;
  }
  function phaseOf(operation) {
    const index = phases.indexOf(operation === "quarantine" ? "incident" : operation === "deprecate" ? "retire" : operation);
    return index >= 0 ? `V${index}` : operation;
  }
  function create(input, extension = null) {
    const design = validateDesign(input, extension);
    const value = { version: 1, design, revision: revision() }, id = digest(value);
    if (list().includes(id)) return open(id);
    if (design.catalog.digest !== currentCatalogDigest(design)) throw new Error("Stale policy contributions; register a fresh design");
    if (design.kind === "confirmatory") {
      const prior = open(design.prior);
      if (prior.design.kind !== "exploratory" || prior.design.hypothesis !== design.hypothesis)
        throw new Error("Confirmation requires a previously registered exploratory hypothesis");
    }
    if (design.production) {
      const production = open(design.production);
      if (!["Qualified", "Shadow", "Active"].includes(production.state) || !compatible(production, value.revision))
        throw new Error("Production baseline is not qualified");
    }
    exclusive(id, () => {
      const seeds = d => [...Object.values(d.seeds).flat(), ...d.challengeSeeds.flat(), ...(d.mining ?? []).map(p => p.seed)];
      const requested = new Set(seeds(design));
      for (const name of list()) {
        if (name === id) continue;
        const prior = get(read(join(path(name), "0000.json")).artifact);
        if (seeds(prior.design).some(seed => requested.has(seed))) throw new Error(`Reserved seed from ${name}; retire exposed holdouts and register fresh seeds`);
      }
      mkdirSync(path(id), { recursive: true });
      publish(join(path(id), "0000.json"), { version: 1, sequence: 0, experiment: id, operation: "design", phase: "V0",
        previous: null, artifact: put(value), timing: null, cards: [], state: "Draft", model: null });
    });
    return open(id);
  }
  return { create, open, list, get, routing };
}
