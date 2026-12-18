#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { registry } from "./policy/registry.mjs";
import { policyCatalog } from "./policy/catalog.mjs";
import { phases, samplePlan, template } from "./policy/design.mjs";
import { compare, deploy, reproduce, run } from "./policy/lifecycle.mjs";
import { analyze, coverage, digest, partition, splitDataset, validateDataset } from "./policy/data.mjs";
import { publish } from "./policy/files.mjs";

const help = `Usage: node scripts/policy.mjs COMMAND [EXPERIMENT] [--registry DIR] [--json]
  experiment template [PREFIX] [--evolve|--campaign] | catalog [--catalog FILE] | create MANIFEST.json [--catalog FILE] | list | reproduce ID
  --evolve adds discrete NPC preferences and separate goal-selection towns to the template.
  --campaign adds bounded SPSA + Adam optimization on separate development towns.
  campaign ID|MANIFEST.json             Optimize, freeze and run through qualification; watch with serve ID
  climb PANEL_ID TRIAL_ID ... [--reason TEXT]  Tune and rank campaigns; serve PANEL_ID for the trajectory
  repository-fit --file HISTORY.json|REPLAY.sqlite [--options CONFIG.json] [--replay] [--registry DIR]
  serve repository-fit [--registry DIR] [--port PORT]   Watch repository fitting on loopback
  fit PLAYBOOK ... --file HISTORY.json [--options CONFIG.json] [--frontier FILE] [--apply DIR]
  fit --town creative|TOWN.json [--file HISTORY.json]   List NPCs or fit all their enabled playbooks
  --per-npc                           Compare Per NPC, Town + NPC and Town + NPC + Shared
  fit --file FIT.json --apply DIR       Write fitted playbooks without running a new search
  --frontier FILE retains development trade-offs across fits (default with --apply: DIR/.fit/<books>.json)
  npm run fit -- HISTORY.json PLAYBOOK ...    Fit and apply to the local checkout in one step
  npm run fit -- [HISTORY.json] --town creative|TOWN.json    List NPCs or fit and apply their playbooks
  dataset acquire|validate|analyze|coverage|split ID
  baselines | train | cross-validate [--nested] | tune | learning-curve | evaluate
  counterfactual | simulate | ablate | stress-test | benchmark | qualify | shadow
  activate ID --authority 0.1 | deploy | drift | mine | retrain
  serving | challenge ID | incident ID | deprecate|quarantine|retire ID [--reason TEXT]
  audit ID [--catalog FILE] [--replacement ID] | synthesize ID
  dataset-card | model-card | diagnostics | dashboard | compare ID ID
  serve ID|FIT.json [--port PORT]        View a live study or a saved fit report on loopback
  dataset validate|analyze|coverage|split --file DATASET.json [--options CONFIG.json]
  Use --full for report payloads, --human for cards. Acquisition exports training runs only until retirement.
  No deployment operation is implicit. Training and research checkpoints are not deployable.`;

const read = path => JSON.parse(readFileSync(path, "utf8"));
const summarize = study => ({ experiment: study.id, state: study.state, model: study.model, hypothesis: study.design.hypothesis });

async function fit(words, { file, options, apply, frontier, human, town, "per-npc": perNpc }) {
  if (apply && file === undefined && words[0]?.endsWith(".json")) file = words.shift();
  if (town !== undefined && (!town || words.length)) throw new Error("Use --town instead of explicit playbook IDs");
  let selected;
  if (town) {
    const { fitTown } = await import("./policy/fit-town.mjs");
    selected = await fitTown(town === "creative" ? town : read(town));
    if (file === undefined && !frontier && !options && !perNpc) {
      const { name, npcs, events } = selected.listing;
      return human ? [
        `${name} · ${npcs.length} NPCs`,
        ...npcs.map(npc => `${npc.id}: ${npc.playbooks.map(b => b.id).join(", ") || "unassigned"}`),
        `History: ${events.join(", ") || "no enabled playbooks"}`,
      ].join("\n") : selected.listing;
    }
    if (!file) throw new Error("Expected --file HISTORY.json to fit the town's NPCs");
    if (!selected.books.length) throw new Error("This town has no enabled NPC playbook assignments to fit");
  }
  const saved = !selected && !words.length;
  if (!file || (saved && (!apply || options || perNpc)) || apply === "" || frontier === "")
    throw new Error("Expected fit PLAYBOOK ... --file HISTORY.json or fit --file FIT.json --apply DIR");
  const { fitPlaybooks } = await import("./policy/fit.mjs");
  const { fitSnapshot } = await import("./policy/live-study.mjs");
  const { default: RepoTown } = await import("../src/engine/index.js");
  function load(id) {
    const book = id.endsWith(".json") ? read(id) : RepoTown.playbooks.find(b => b.id === id);
    if (!book) throw new Error(`Unknown playbook ${id}`);
    return book;
  }
  const input = read(file);
  if (saved) {
    fitSnapshot(input);
    if (!Array.isArray(input.playbooks) || !input.playbooks.length) throw new Error("Fit has no playbooks to apply");
  }
  const books = selected?.books ?? (saved ? input.playbooks : words.map(load)).map(RepoTown.definePlaybook);
  const name = books.map(book => book.id).sort().join("+");
  const config = options ? read(options) : {};
  if (perNpc) config.perNpc = true;
  const suffix = (saved ? input.design.perNpc : config.perNpc) ? ".per-npc" : "";
  const archive = frontier ? resolve(frontier) : apply && resolve(apply, ".fit", `${name.length > 200 ? digest(name) : name}${suffix}.json`);
  const existing = archive && existsSync(archive);
  const previous = existing ? read(archive) : null;
  if (existing) fitSnapshot(previous);
  if (saved && existing && digest(previous) !== digest(input))
    throw new Error("Cannot replace a different frontier with a saved fit; rerun with the original playbooks and history");
  const report = saved ? input : fitPlaybooks(input, books, config, previous, selected?.town);
  if (!archive) return report;
  // Starter IDs already have tiles. Install fitted copies alongside them, never as assignments.
  function installed(book) {
    const id = RepoTown.playbooks.some(b => b.id === book.id) ? `fit.${book.id}` : book.id;
    return RepoTown.definePlaybook({ ...book, id });
  }
  const outputs = new Map();
  if (apply) {
    const prior = new Map(previous?.playbooks.map(installed).map(book => [book.id, book]));
    const names = new Set();
    for (const book of report.playbooks.map(installed)) {
      const path = resolve(apply, `${book.id}.json`);
      if (path === archive || names.has(book.id.toLowerCase())) throw new Error(`Conflicting fit output: ${path}`);
      names.add(book.id.toLowerCase());
      if (existsSync(path)) {
        const current = digest(read(path));
        if (current !== digest(book) && current !== digest(prior.get(book.id) ?? null))
          throw new Error(`Refusing to overwrite a modified playbook: ${path}`);
      }
      outputs.set(path, book);
    }
  }
  mkdirSync(dirname(archive), { recursive: true });
  if (apply) mkdirSync(apply, { recursive: true });
  for (const [path, book] of outputs) publish(path, book);
  publish(archive, report);
  if (human) return [
    ...Array.from(outputs.keys(), path => `Applied: ${path}`),
    ...(report.npcSelectors ? [`NPC selectors: ${report.npcSelectors.filter(s => s.model).length} / ${report.npcSelectors.length} trained` +
      (report.townSelector?.model ? `; town selector: ${report.townSelector.examples} pooled choices` : "")] : []),
    ...Object.entries(report.development).map(([model, search]) =>
      `${model}: ${search.frontier.length} nondominated / ${search.trials.length} trials, worst development error ${(100 * search.trials[0].loss[0]).toFixed(1)} pp`),
    `Frontier: ${archive}`, `View: npm run policy -- serve ${JSON.stringify(archive)}`,
  ].join("\n");
  return report;
}

export async function cli(args) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    registry: { type: "string", default: ".policy" }, json: { type: "boolean" }, human: { type: "boolean" },
    full: { type: "boolean" }, nested: { type: "boolean" }, help: { type: "boolean" }, evolve: { type: "boolean" },
    campaign: { type: "boolean" }, apply: { type: "string" }, frontier: { type: "string" }, town: { type: "string" },
    "per-npc": { type: "boolean" }, replay: { type: "boolean" },
    authority: { type: "string" }, file: { type: "string" }, options: { type: "string" }, catalog: { type: "string" },
    reason: { type: "string" }, replacement: { type: "string" }, port: { type: "string" },
  } });
  const words = [...positionals], command = words.shift();
  if (!command || values.help || command === "help") return help;
  if (values.port !== undefined && command !== "serve") throw new Error("--port is for the study dashboard only");
  if (values.replay && command !== "repository-fit") throw new Error("--replay is for repository-fit only");
  const operation = ["dataset", "experiment"].includes(command) ? words.shift() : command;
  if (values.evolve && !(command === "experiment" && operation === "template")) throw new Error("--evolve is for experiment templates only");
  if (values.campaign && (command !== "experiment" || operation !== "template" || values.evolve))
    throw new Error("--campaign is for experiment templates only and cannot be combined with --evolve");
  if (values.catalog && command !== "audit" && !(command === "experiment" && ["create", "catalog"].includes(operation)))
    throw new Error("--catalog is for catalog inspection, registration or audit only");
  if (values.replacement && command !== "audit") throw new Error("--replacement is for revalidation audits only");
  if (values.reason !== undefined && !["retire", "deprecate", "quarantine", "climb"].includes(command))
    throw new Error("--reason is for retirement, deprecation, quarantine or a campaign proposal only");
  const extension = values.catalog ? read(values.catalog) : null;
  if (values.catalog && !extension) throw new Error("Expected a version 1 policy catalog");
  if (command === "experiment" && operation === "catalog") return policyCatalog(extension);
  if (command === "experiment" && operation === "template") return template(words[0], values.evolve, values.campaign);
  if (command === "fit") return fit(words, values);
  if (values.apply !== undefined || values.frontier !== undefined || values.town !== undefined || values["per-npc"])
    throw new Error("--apply, --frontier, --town and --per-npc are for fit only");
  if (command === "repository-fit") {
    if (words.length || !values.file) throw new Error("Expected repository-fit --file HISTORY.json|REPLAY.sqlite");
    const { fitRepository, repositoryInputFailed } = await import("./policy/repository-fit.mjs");
    const { replayHistory } = await import("./policy/repository-history.mjs");
    const root = resolve(values.registry);
    let config, input;
    try {
      config = values.options ? read(values.options) : {};
      if (values.file.endsWith(".sqlite")) {
        input = await replayHistory(values.file, config.replay);
        delete config.replay;
      } else input = read(values.file);
    } catch (error) {
      repositoryInputFailed(root);
      throw error;
    }
    const report = await fitRepository(input, config, root, { replay: values.replay });
    if (!values.human) return report;
    const { development, holdout } = report;
    const personas = new Map();
    for (const { persona } of report.assignments) personas.set(persona, (personas.get(persona) ?? 0) + 1);
    return [`Development: ${development.stop} after ${development.trials.length} trials`,
      `Worst gap: ${development.best.worst} (${development.best.global.toFixed(2)} times tolerance)`,
      `Fitted roster: ${report.assignments.length} NPCs (${[...personas].map(([persona, count]) => `${count} ${persona}`).join(", ")})`,
      ...development.proposals.map(({ round, request, status, text }) => {
        const reply = status.startsWith("Rejected:") ? JSON.stringify(text) : JSON.stringify(JSON.parse(text));
        const stage = request.kind === "personas" ? "Profile" : `Round ${round}`;
        return `${stage} · Proposal ${request.proposal} · ${JSON.stringify(status)}: ${reply}`;
      }),
      `Frozen test: ${holdout.evaluation.finalist.score.global.toFixed(2)} times tolerance`,
      `Report: ${resolve(root, "repository-fit", report.id, "report.json")}`,
      `View: npm run policy -- serve repository-fit --registry ${JSON.stringify(root)}`].join("\n");
  }
  if (values.file) {
    if (command !== "dataset" || !["validate", "analyze", "coverage", "split"].includes(operation))
      throw new Error("--file is for offline dataset inspection only");
    const data = read(values.file), quality = validateDataset(data), options = values.options ? read(values.options) : {};
    if (operation === "validate" || !quality.valid) return quality;
    if (operation === "analyze") return analyze(data.runs);
    if (operation === "coverage") return coverage(data.runs, options.targets, options.minimum);
    return splitDataset(data, options);
  }
  if (command === "serve") {
    if (words.length !== 1) throw new Error("Expected serve ID|FIT.json");
    const port = values.port === undefined ? 0 : Number(values.port);
    if (!Number.isInteger(port) || port < 0 || port > 65535 || values.port === "") throw new Error("Invalid study port");
    const { serveStudy, serveFit, serveRepositoryFit } = await import("./policy/live-study.mjs");
    if (words[0] === "repository-fit") return (await serveRepositoryFit(resolve(values.registry), port)).url;
    if (words[0].endsWith(".json")) return (await serveFit(read(words[0]), port)).url;
    const root = resolve(values.registry), store = registry(root);
    return (await serveStudy(store, store.open(words[0]).id, root, port)).url;
  }
  const store = registry(resolve(values.registry));
  if (command === "serving") {
    const { serving, fallback, stale } = store.routing();
    return { version: 1, policy: serving ? "residual" : "utility", authority: serving?.authority ?? 0, serving, fallback, stale };
  }
  if (command === "experiment") {
    if (operation === "list") return store.list().map(id => summarize(store.open(id)));
    if (operation === "create") {
      const study = store.create(read(words[0]), extension);
      return { version: 1, ...summarize(study), design: study.last("design"), catalog: study.design.catalog.digest, samplePlan: samplePlan(study.design) };
    }
    if (operation === "reproduce") return reproduce(store, store.open(words[0]));
    throw new Error("Unknown experiment command");
  }
  if (command === "dataset" && !["acquire", "validate", "analyze", "coverage", "split"].includes(operation))
    throw new Error("Unknown dataset command");
  if (operation === "deploy") return deploy(store, words[0]);
  const manifest = operation === "campaign" && words[0]?.endsWith(".json") ? read(words[0]) : null;
  if (manifest && manifest.training?.search !== "spsa") throw new Error("Expected an SPSA campaign manifest");
  const study = manifest ? store.create(manifest) : store.open(words[0]);
  if (operation === "compare") return compare(study, store.open(words[1]));
  if (operation === "diagnostics") return { version: 1, ...summarize(study), phases, entries: study.entries,
    ...(values.full && { telemetry: study.entries.filter(e => e.timing).map(e => ({
      phase: e.phase, sequence: e.sequence, ...store.get(e.timing) })) }) };
  if (operation === "dashboard") {
    const { dashboardReport } = await import("./policy/dashboard.mjs");
    return dashboardReport(store, study);
  }
  const op = operation === "cross-validate" && values.nested ? "nested" : operation;
  const { studyProgress, climbProgress } = await import("./policy/live-study.mjs");
  if (op === "climb") {
    const { climb } = await import("./policy/climb.mjs");
    return climb(store, study, words.slice(1).map(id => store.open(id)),
      climbProgress(resolve(values.registry), study, values.reason));
  }
  const progress = studyProgress(resolve(values.registry), study.id, study.design.primary);
  if (op === "campaign") {
    if (study.design.training.search !== "spsa") throw new Error("Expected a registered SPSA campaign");
    const tuning = await run(store, study, "tune", { progress });
    const qualification = tuning.passed ? await run(store, study, "qualify", { progress }) : null;
    return { version: 1, ...summarize(study), operation: op, passed: qualification?.passed ?? false,
      failures: qualification?.failures ?? tuning.failures, cost: tuning.cost, history: tuning.campaign.history,
      selection: study.last("tune").artifact, qualification, automaticActivation: false,
      ...(values.full && { tuning }) };
  }
  const value = await run(store, study, op, { authority: values.authority == null ? null : Number(values.authority),
    reason: values.reason, catalog: extension, replacement: values.replacement,
    progress });
  if (op === "acquire" && values.full && study.state !== "Retired") {
    const quality = await run(store, study, "validate");
    if (!quality.valid) return quality;
    const split = splitDataset(value, { ...study.design.split, seed: study.design.seeds.split });
    return { ...value, partition: "training", runs: partition(value, split).training };
  }
  if (values.human && value.markdown) return value.markdown;
  if (values.full || value.markdown || ["incident", "audit", "retire", "synthesize"].includes(op)) return value;
  return { version: 1, ...summarize(study), operation: op, evidence: study.last(op), passed: value.passed ?? null,
    failures: value.failures ?? value.errors ?? value.violations ?? [], ...(value.error && { error: value.error }),
    ...(op === "retrain" && { child: value.experiment, candidate: value.candidate }),
    ...(op === "mine" && { winner: value.winner }),
    ...(op === "challenge" && { incumbent: value.incumbent, automaticActivation: false }) };
}

if (import.meta.main) {
  try {
    const result = await cli(process.argv.slice(2));
    console.log(typeof result === "string" ? result : JSON.stringify(result));
    if (result?.passed === false || result?.valid === false) process.exitCode = 1;
  } catch (error) {
    console.error(JSON.stringify({ version: 1, error: error.message }));
    process.exitCode = 1;
  }
}
