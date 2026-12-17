#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { registry } from "./policy/registry.mjs";
import { policyCatalog } from "./policy/catalog.mjs";
import { phases, samplePlan, template } from "./policy/design.mjs";
import { compare, deploy, reproduce, run } from "./policy/lifecycle.mjs";
import { analyze, coverage, partition, splitDataset, validateDataset } from "./policy/data.mjs";

const help = `Usage: node scripts/policy.mjs COMMAND [EXPERIMENT] [--registry DIR] [--json]
  experiment template [PREFIX] [--evolve|--campaign] | catalog [--catalog FILE] | create MANIFEST.json [--catalog FILE] | list | reproduce ID
  --evolve adds discrete NPC preferences and separate goal-selection towns to the template.
  --campaign adds bounded SPSA + Adam optimization on separate development towns.
  campaign ID|MANIFEST.json             Optimize, freeze and run through qualification; watch with serve ID
  climb PANEL_ID TRIAL_ID ... [--reason TEXT]  Tune and rank campaigns; serve PANEL_ID for the trajectory
  fit PLAYBOOK_ID|PLAYBOOK.json [RULE_ID] --file HISTORY.json   Fit one rule to offline repository history
  fit-reviews --file HISTORY.json      Shorthand for fit town.review
  dataset acquire|validate|analyze|coverage|split ID
  baselines | train | cross-validate [--nested] | tune | learning-curve | evaluate
  counterfactual | simulate | ablate | stress-test | benchmark | qualify | shadow
  activate ID --authority 0.1 | deploy | drift | mine | retrain
  serving | challenge ID | incident ID | deprecate|quarantine|retire ID [--reason TEXT]
  audit ID [--catalog FILE] [--replacement ID] | synthesize ID
  dataset-card | model-card | diagnostics | dashboard | compare ID ID
  serve ID [--port PORT]                 Read-only live study dashboard on loopback
  dataset validate|analyze|coverage|split --file DATASET.json [--options CONFIG.json]
  Use --full for report payloads, --human for cards. Acquisition exports training runs only until retirement.
  No deployment operation is implicit. Training and research checkpoints are not deployable.`;

const read = path => JSON.parse(readFileSync(path, "utf8"));
const summarize = study => ({ experiment: study.id, state: study.state, model: study.model, hypothesis: study.design.hypothesis });

export async function cli(args) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    registry: { type: "string", default: ".policy" }, json: { type: "boolean" }, human: { type: "boolean" },
    full: { type: "boolean" }, nested: { type: "boolean" }, help: { type: "boolean" }, evolve: { type: "boolean" },
    campaign: { type: "boolean" },
    authority: { type: "string" }, file: { type: "string" }, options: { type: "string" }, catalog: { type: "string" },
    reason: { type: "string" }, replacement: { type: "string" }, port: { type: "string" },
  } });
  const words = [...positionals], command = words.shift();
  if (!command || values.help || command === "help") return help;
  if (values.port !== undefined && command !== "serve") throw new Error("--port is for the study dashboard only");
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
  if (command === "fit" || command === "fit-reviews") {
    if (command === "fit-reviews") {
      if (words.length) throw new Error("Expected fit-reviews --file HISTORY.json");
      words.push("town.review");
    }
    if (!values.file || !words.length || words.length > 2) throw new Error("Expected fit PLAYBOOK [RULE_ID] --file HISTORY.json");
    const { fitPlaybook } = await import("./policy/fit.mjs");
    const { default: RepoTown } = await import("../src/engine/index.js");
    const book = words[0].endsWith(".json") ? read(words[0]) : RepoTown.playbooks.find(b => b.id === words[0]);
    if (!book) throw new Error(`Unknown playbook ${words[0]}`);
    return fitPlaybook(read(values.file), book, words[1]);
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
  if (operation === "serve") {
    const port = values.port === undefined ? 0 : Number(values.port);
    if (!Number.isInteger(port) || port < 0 || port > 65535 || values.port === "") throw new Error("Invalid study port");
    const { serveStudy } = await import("./policy/live-study.mjs");
    const { url } = await serveStudy(store, study.id, resolve(values.registry), port);
    return url;
  }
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
