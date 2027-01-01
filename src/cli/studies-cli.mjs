// Full agent-first `repotown studies` CLI hierarchy backed by `createStudiesService`.
// Reserves stdout strictly for machine-readable JSON/JSONL when `--json` or `--jsonl` is supplied.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { ADVANCED_OPERATIONS } from "../studies/advanced.mjs";
import { formatStudyDiagnostics } from "../engine/study-diagnostics.js";
import {
  createStudiesService,
  projectFields,
  RUN_LIFECYCLE_STATES,
  StudyError,
} from "../studies/api.mjs";
import {
  CliError,
  emitOutput,
  EXIT_CODES,
  usageError,
} from "./registry.mjs";

/**
 * Wrap a Study API operation so `StudyError` maps directly to `CliError` with exact exit code.
 * @template T
 * @param {() => Promise<T> | T} fn
 * @returns {Promise<T>}
 */
async function withCliErrors(fn) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof CliError) throw err;
    if (err instanceof StudyError) {
      throw new CliError(err.message, {
        code: err.code,
        exitCode: err.exitCode,
        hint: err.hint,
        details: err.details,
      });
    }
    throw err;
  }
}

/**
 * Parse comma-separated integers (`--seeds 7,19,42`).
 * @param {string | undefined} raw
 * @param {string} flagName
 */
function parseSeedList(raw, flagName = "--seeds") {
  if (raw === undefined) return undefined;
  const parts = String(raw).split(",").map(s => s.trim()).filter(Boolean);
  if (parts.length === 0) throw usageError(`${flagName} requires at least one integer seed.`);
  return parts.map(token => {
    if (!/^-?\d+$/.test(token)) throw usageError(`Invalid integer seed "${token}" in ${flagName}.`);
    return Number(token);
  });
}

/**
 * Parse comma-separated strings (`--arms A,B`).
 * @param {string | undefined} raw
 */
function parseCsvList(raw) {
  if (raw === undefined) return undefined;
  const items = String(raw).split(",").map(s => s.trim()).filter(Boolean);
  return items.length > 0 ? items : [];
}

/** @param {string | undefined} raw */
function parseFidelitySelection(raw) {
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    throw usageError("Invalid --fidelity-selection JSON.");
  }
}

/**
 * Parse repeatable `--param key=value` flags into a typed parameter map.
 * @param {string[] | string | undefined} rawParams
 */
function parseKeyValueParams(rawParams) {
  if (!rawParams) return undefined;
  const list = Array.isArray(rawParams) ? rawParams : [rawParams];
  if (list.length === 0) return undefined;
  /** @type {Record<string, any>} */
  const out = {};
  for (const entry of list) {
    const eq = entry.indexOf("=");
    if (eq <= 0) {
      throw usageError(`Invalid --param "${entry}". Expected key=value.`);
    }
    const key = entry.slice(0, eq).trim();
    const rawVal = entry.slice(eq + 1).trim();
    if (rawVal === "true") out[key] = true;
    else if (rawVal === "false") out[key] = false;
    else if (/^-?\d+$/.test(rawVal) && Number.isSafeInteger(Number(rawVal))) out[key] = Number(rawVal);
    else if (/^-?\d+\.\d+$/.test(rawVal) && Number.isFinite(Number(rawVal))) out[key] = Number(rawVal);
    else if ((rawVal.startsWith("{") && rawVal.endsWith("}")) || (rawVal.startsWith("[") && rawVal.endsWith("]"))) {
      try { out[key] = JSON.parse(rawVal); } catch { out[key] = rawVal; }
    } else {
      out[key] = rawVal;
    }
  }
  return out;
}

/**
 * Parse positive/non-negative number flag.
 * @param {string | undefined} raw
 * @param {string} flag
 * @param {{ integer?: boolean, min?: number }} [opts]
 */
function parseNumberFlag(raw, flag, opts = {}) {
  if (raw === undefined) return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num) || (opts.integer && !Number.isInteger(num)) || (opts.min !== undefined && num < opts.min)) {
    throw usageError(`Invalid ${flag} "${raw}". Expected ${opts.integer ? "integer" : "number"}${opts.min !== undefined ? ` >= ${opts.min}` : ""}.`);
  }
  return num;
}

const BUDGET_CLI_OPTIONS = {
  "budget-seconds": { type: /** @type {"string"} */ ("string"), valueName: "SECONDS", description: "Maximum host wall-clock runtime in seconds" },
  "max-trials": { type: /** @type {"string"} */ ("string"), valueName: "N", description: "Maximum simulator trial executions" },
  "max-workers": { type: /** @type {"string"} */ ("string"), valueName: "N", description: "Maximum parallel worker threads" },
  "max-iterations": { type: /** @type {"string"} */ ("string"), valueName: "N", description: "Maximum cumulative simulation steps" },
  "max-inference-calls": { type: /** @type {"string"} */ ("string"), valueName: "N", description: "Maximum external model inference calls" },
  "max-credits": { type: /** @type {"string"} */ ("string"), valueName: "N", description: "Maximum simulated town AI credits" },
};

/**
 * Extract structured budget spec from parsed CLI values.
 * @param {Record<string, any>} values
 */
function extractBudgetOptions(values) {
  /** @type {Record<string, number>} */
  const budget = {};
  const map = [
    ["budget-seconds", "budgetSeconds", false, 0],
    ["max-trials", "maxTrials", true, 1],
    ["max-workers", "maxWorkers", true, 1],
    ["max-iterations", "maxIterations", true, 1],
    ["max-inference-calls", "maxInferenceCalls", true, 0],
    ["max-credits", "maxAiCredits", false, 0],
  ];
  for (const [flag, key, isInt, min] of map) {
    const parsed = parseNumberFlag(values[/** @type {string} */ (flag)], `--${flag}`, {
      integer: Boolean(isInt),
      min: /** @type {number} */ (min),
    });
    if (parsed !== undefined) budget[/** @type {string} */ (key)] = parsed;
  }
  return Object.keys(budget).length > 0 ? budget : undefined;
}

/**
 * Build passthrough subcommand specs for the 10 advanced research operations.
 * @returns {import("./registry.mjs").CommandSpec[]}
 */
function buildAdvancedSubcommands() {
  return ADVANCED_OPERATIONS.map(op => ({
    name: op.name,
    category: "Advanced Research",
    summary: op.summary,
    passthrough: true,
    examples: op.examples,
    async run({ rawArgs, cwd, repoRoot, stdout }) {
      const service = createStudiesService({ cwd, repoRoot });
      await withCliErrors(() => service.advancedCli(op.name, rawArgs, { stdout }));
    },
  }));
}

/** @type {import("./registry.mjs").CommandSpec} */
export const studiesCommand = {
  name: "studies",
  category: "Research",
  aliases: ["study"],
  summary: "Discover, author, plan, run, monitor, analyze, and verify RepoTown simulation studies",
  examples: [
    "repotown studies list",
    "repotown studies search security",
    "repotown studies describe campaign-portfolio",
    "repotown studies schema review-gates --json",
    "repotown studies plan campaign-portfolio --jobs 4",
    "repotown studies run review-gates --seeds 7,19,42,101 --json",
    "repotown studies results <RUN_ID>",
    "repotown studies verify <RUN_ID>",
  ],
  subcommands: [
    {
      name: "workshop",
      category: "Research",
      summary: "Inspect investments, replay a trace or continue a Workshop checkpoint with an optional branch",
      positionals: [{ name: "trace", required: false, description: "Workshop JSON: trace or {checkpoint, week, branch?} (omit for seed 7, week 2)" }],
      examples: ["repotown studies workshop --json", "repotown studies workshop trace.json --json"],
      async run({ positionals: [trace], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const input = trace ? JSON.parse(await readFile(resolve(cwd, trace), "utf8")) : {};
        const result = await withCliErrors(() => service.workshop(input));
        await emitOutput(result, { values, stdout, formatText: r => JSON.stringify(r, null, 2) });
      },
    },
    // ---------- Discovery ----------
    {
      name: "list",
      category: "Discovery",
      summary: "List built-in and locally registered studies",
      options: {
        source: {
          type: "string",
          enum: ["all", "builtin", "local"],
          description: "Filter by study source (all, builtin, local)",
        },
        details: { type: "boolean", description: "Include each study's canonical definition (model, parameters, and any declared limitations)" },
        limit: { type: "string", valueName: "N", description: "Maximum studies to return" },
        offset: { type: "string", valueName: "N", description: "Zero-based pagination offset" },
        fields: { type: "string", valueName: "FIELDS", description: "Comma-separated summary fields, or definition for canonical metadata when --details is set" },
      },
      examples: ["repotown studies list", "repotown studies list --details --fields id,definition --json", "repotown studies list --source local --json"],
      async run({ values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const result = await withCliErrors(() => service.list({
          source: values.source,
          details: values.details,
          limit: parseNumberFlag(values.limit, "--limit", { integer: true, min: 1 }),
          offset: parseNumberFlag(values.offset, "--offset", { integer: true, min: 0 }),
          fields: parseCsvList(values.fields),
        }));
        if (values.jsonl) {
          await emitOutput(result.studies, { values, stdout });
          return;
        }
        await emitOutput(result, {
          values,
          stdout,
          formatText: r => r.studies.map((/** @type {any} */ s) => `${s.id}\t${s.title}${s.source === "local" ? " [local]" : ""}`).join("\n"),
        });
      },
    },
    {
      name: "search",
      category: "Discovery",
      summary: "Search study summaries, or canonical worker parameter metadata with --parameters",
      positionals: [{ name: "query", required: true, description: "Search keyword or phrase" }],
      options: {
        parameters: { type: "boolean", description: "Search canonical worker parameter names, labels, and descriptions, not mechanism ownership" },
        details: { type: "boolean", description: "Include each matching study's canonical definition (model, parameters, and any declared limitations)" },
        limit: { type: "string", valueName: "N", description: "Maximum results to return" },
        offset: { type: "string", valueName: "N", description: "Zero-based pagination offset" },
        fields: { type: "string", valueName: "FIELDS", description: "Comma-separated summary fields, parameterMatches, or definition (with --details)" },
      },
      examples: ["repotown studies search maintenance", "repotown studies search review --parameters --json", "repotown studies search security --details --fields id,definition --json"],
      async run({ positionals: [query], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const result = await withCliErrors(() => service.search({
          query,
          parameters: values.parameters,
          details: values.details,
          limit: parseNumberFlag(values.limit, "--limit", { integer: true, min: 1 }),
          offset: parseNumberFlag(values.offset, "--offset", { integer: true, min: 0 }),
          fields: parseCsvList(values.fields),
        }));
        if (values.jsonl) {
          await emitOutput(result.studies, { values, stdout });
          return;
        }
        await emitOutput(result, {
          values,
          stdout,
          formatText: r => r.studies.length
            ? r.studies.map((/** @type {any} */ s) => s.parameterMatches
              ? `${s.id}\t${s.parameterMatches.model.workerPath}: ${s.parameterMatches.items.map(p => p.name).join(", ")}`
              : `${s.id}\t${s.title} — ${s.question}`).join("\n")
            : values.parameters
              ? `No worker parameters matching "${query}". Mechanism ownership remains unknown.`
              : `No studies matching "${query}".`,
        });
      },
    },
    {
      name: "describe",
      category: "Discovery",
      aliases: ["show"],
      summary: "Describe a study's unified definition, hypotheses, ODD protocol, parameters, arms, and metrics",
      positionals: [{ name: "study", required: true, description: "Study ID or path to a study JSON file" }],
      options: {
        fields: { type: "string", valueName: "FIELDS", description: "Comma-separated top-level fields to return" },
      },
      examples: ["repotown studies describe campaign-portfolio", "repotown studies describe review-gates --json"],
      async run({ positionals: [id], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const detail = await withCliErrors(() => service.describe(id));
        const projected = values.fields
          ? Object.fromEntries((parseCsvList(values.fields) ?? []).filter(k => Object.hasOwn(detail, k)).map(k => [k, /** @type {any} */ (detail)[k]]))
          : detail;
        await emitOutput(projected, {
          values,
          stdout,
          formatText: d => [
            `${d.id} — ${d.title} (v${d.version ?? 1})`,
            `Template:   ${d.template} (${d.source})`,
            `Question:   ${d.question}`,
            ...(d.odd?.path ? [`ODD:        ${d.odd.path}`] : []),
            `Reference:  ${d.arms?.referenceArm ?? "n/a"}`,
            `Arms (${d.arms?.count ?? 0}):   ${(d.arms?.names ?? []).join(", ")}`,
            ...(d.treatmentAudit?.comparisons ?? []).map(c => `  ${c.arm}: ${c.interpretation} (${c.factors.join(", ") || "no change"})`),
            ...(d.treatmentAudit?.unsupported ?? []),
            `Design:     ${d.design?.totalTrials ?? 0} trial(s) (${d.arms?.count ?? 0} arm(s) × ${d.design?.seeds?.length ?? 0} seed(s), ${d.design?.steps ?? 1} step(s))`,
            ...(d.parameters?.items?.length ? [`Parameters: ${d.parameters.items.map((/** @type {any} */ p) => `${p.name}:${p.protoType}`).join(", ")}`] : []),
            `Metrics:    ${(d.metrics?.items ?? []).map((/** @type {any} */ m) => `${m.name} (${m.unit}, ${m.direction})`).join(", ")}`,
          ].join("\n"),
        });
      },
    },
    {
      name: "schema",
      category: "Discovery",
      summary: "Emit the Draft 2020-12 JSON Schema for configuring or creating a variant of a study",
      positionals: [{ name: "study", required: true, description: "Study ID or path to a study JSON file" }],
      examples: ["repotown studies schema campaign-portfolio", "repotown studies schema review-gates --json"],
      async run({ positionals: [id], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const jsonSchema = await withCliErrors(() => service.schema(id));
        await emitOutput(jsonSchema, { values: { ...values, json: !values.jsonl }, stdout });
      },
    },
    {
      name: "capabilities",
      category: "Discovery",
      summary: "Inspect supported core & advanced operations, lifecycle states, event types, and runtime limits",
      examples: ["repotown studies capabilities", "repotown studies capabilities --json"],
      async run({ values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const caps = service.capabilities();
        await emitOutput(caps, {
          values,
          stdout,
          formatText: c => [
            `RepoTown Studies API v${c.version}`,
            `  Built-in studies:    ${c.environment.builtinStudiesCount}`,
            `  Engine built:        ${c.environment.engineBuilt ? "yes" : "no"}`,
            `  Parallelism:         ${c.environment.availableParallelism} worker(s)`,
            `  OTel runner export:  ${c.environment.otelConfigured ? "enabled" : "disabled"} (separated from city telemetry)`,
            `  Core operations:     ${c.coreOperations.join(", ")}`,
            `  Advanced engines:    ${c.advancedOperations.map((/** @type {any} */ a) => a.name).join(", ")}`,
            `  Lifecycle states:    ${c.lifecycleStates.join(", ")}`,
            `  Scientific outcomes: ${c.scientificDecisions.join(", ")}`,
          ].join("\n"),
        });
      },
    },

    // ---------- Authoring & Planning ----------
    {
      name: "import-workload",
      category: "Authoring",
      summary: "Import local JSONL workload sources into a validated actions-capacity study variant",
      positionals: [{ name: "file", required: true, variadic: true, description: "Local JSONL workload source file (repeatable)" }],
      options: {
        id: { type: "string", valueName: "ID", description: "New lowercase study ID" },
        "source-revision": { type: "string", valueName: "SHA", description: "Source revision recorded for every JSONL file" },
        "from-time": { type: "string", valueName: "RFC3339", description: "Inclusive workload start time" },
        "until-time": { type: "string", valueName: "RFC3339", description: "Exclusive workload end time" },
        "horizon-seconds": { type: "string", valueName: "N", description: "Simulation horizon in seconds" },
        capacities: { type: "string", valueName: "1,2,3", description: "Comma-separated capacity variants" },
        "include-baseline": { type: "boolean", description: "Include the agent-job-only baseline arm" },
        scenario: { type: "string", valueName: "FILE", description: "Optional scenario JSON file shared by all source JSONL files" },
      },
      examples: [
        "repotown studies import-workload jobs.jsonl --id gh-cao --source-revision 4a2f3c1d0b2e4f5a6b7c8d9e0f1a2b3c4d5e6f70 --json",
        "repotown studies import-workload jobs-a.jsonl jobs-b.jsonl --id gh-cao --source-revision 4a2f3c1d0b2e4f5a6b7c8d9e0f1a2b3c4d5e6f70 --capacities 1,2,4 --out study.json",
      ],
      async run({ positionals: files, values, cwd, repoRoot, stdout }) {
        if (!values.id) throw usageError("Missing required --id <ID> option.");
        if (!values["source-revision"]) throw usageError("Missing required --source-revision <SHA> option.");
        if (!files.length) throw usageError("Provide at least one JSONL workload file.");

        const sources = [];
        const scenario = values.scenario
          ? JSON.parse(await readFile(resolve(cwd, values.scenario), "utf8"))
          : undefined;
        for (const file of files) {
          sources.push({
            jsonl: await readFile(resolve(cwd, file), "utf8"),
            sourceRevision: values["source-revision"],
            ...(scenario !== undefined ? { scenario } : {}),
          });
        }
        const capacities = values.capacities === undefined
          ? undefined
          : parseSeedList(values.capacities, "--capacities").map(Number);
        if (capacities?.some(capacity => capacity < 1)) {
          throw usageError("Invalid --capacities. Every capacity must be >= 1.");
        }

        const service = createStudiesService({ cwd, repoRoot });
        const result = await withCliErrors(() => service.importWorkload({
          id: values.id,
          sources,
          filters: (values["from-time"] || values["until-time"])
            ? {
              ...(values["from-time"] ? { from: values["from-time"] } : {}),
              ...(values["until-time"] ? { until: values["until-time"] } : {}),
            }
            : undefined,
          capacities,
          horizonSeconds: parseNumberFlag(values["horizon-seconds"], "--horizon-seconds", { integer: true, min: 1 }),
          includeBaseline: Boolean(values["include-baseline"]),
        }));
        await emitOutput(result.spec, {
          values,
          stdout,
          formatText: spec => `Imported workload study "${spec.id}" (${sources.length} source(s)).`,
        });
      },
    },
    {
      name: "create",
      category: "Authoring",
      summary: "Create and validate a new study variant definition from a template",
      positionals: [{ name: "id", required: true, description: "New lowercase study ID" }],
      options: {
        from: { type: "string", valueName: "TEMPLATE", description: "Built-in template study ID" },
        template: { type: "string", valueName: "TEMPLATE", description: "Alias for --from" },
        seeds: { type: "string", valueName: "A,B,...", description: "Comma-separated uint32 seeds" },
        steps: { type: "string", valueName: "N", description: "Observation horizon in steps" },
        arms: { type: "string", valueName: "ARM1,ARM2", description: "Comma-separated template arm names" },
        param: { type: "string", multiple: true, valueName: "KEY=VAL", description: "Parameter override (repeatable)" },
        question: { type: "string", valueName: "TEXT", description: "Custom research question" },
        hypothesis: { type: "string", valueName: "TEXT", description: "Explicit directional hypothesis" },
        register: { type: "boolean", description: "Immediately register in .repotown/studies/<id>.json" },
        ...BUDGET_CLI_OPTIONS,
      },
      examples: [
        "repotown studies create my-gates --from review-gates --seeds 7,19,42,101 --steps 2 --register",
        "repotown studies create custom-cap --from dummy --param capacity=3 --out my-study.json",
      ],
      async run({ positionals: [id], values, cwd, repoRoot, stdout }) {
        const from = values.from ?? values.template;
        if (!from) throw usageError("Missing required --from <TEMPLATE> option.");
        const service = createStudiesService({ cwd, repoRoot });
        const created = await withCliErrors(() => service.create({
          id,
          from,
          seeds: parseSeedList(values.seeds),
          steps: parseNumberFlag(values.steps, "--steps", { integer: true, min: 1 }),
          arms: parseCsvList(values.arms),
          parameters: parseKeyValueParams(values.param),
          question: values.question,
          hypothesis: values.hypothesis,
          budget: extractBudgetOptions(values),
          out: values.out,
          register: Boolean(values.register),
        }));
        // Avoid double-writing `values.out` since `service.create` writes normalized spec to `out`
        const emitVals = { ...values, out: undefined };
        await emitOutput(created.spec, {
          values: emitVals,
          stdout,
          formatText: () => [
            `Created study variant "${created.spec.id}" from template "${from}".`,
            ...(created.outPath ? [`  Saved file: ${created.outPath}`] : []),
            ...(created.registeredPath ? [`  Registered: ${created.registeredPath}`] : []),
            ...(created.warnings.map((/** @type {any} */ w) => `  Warning: ${w.message}`)),
          ].join("\n"),
        });
      },
    },
    {
      name: "validate",
      category: "Authoring",
      summary: "Validate a study JSON file or registered ID against schema, parameter, and trial bounds",
      positionals: [{ name: "target", required: true, description: "Path to study JSON file or study ID" }],
      examples: ["repotown studies validate my-study.json", "repotown studies validate review-gates --json"],
      async run({ positionals: [target], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const result = await withCliErrors(() => service.validate(target));
        await emitOutput(result, {
          values,
          stdout,
          formatText: r => r.valid
            ? `Valid study "${r.normalized.id}"${r.warnings.length ? ` (${r.warnings.length} warning(s): ${r.warnings.map((/** @type {any} */ w) => w.message).join("; ")})` : ""}.`
            : [`Invalid study specification:`, ...r.errors.map((/** @type {any} */ e) => `  - ${e.path}: ${e.message}`)].join("\n"),
        });
        if (!result.valid) {
          throw new CliError("Study specification validation failed.", {
            code: "ERR_VALIDATION",
            exitCode: EXIT_CODES.VALIDATION,
            details: result.errors,
          });
        }
      },
    },
    {
      name: "register",
      category: "Authoring",
      summary: "Register a validated study JSON file in .repotown/studies/<id>.json",
      positionals: [{ name: "file", required: true, description: "Path to study JSON file" }],
      examples: ["repotown studies register short-review.json"],
      async run({ positionals: [file], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const reg = await withCliErrors(() => service.register(file));
        await emitOutput(reg, {
          values,
          stdout,
          formatText: r => `Registered ${r.id} -> ${r.relativePath}`,
        });
      },
    },
    {
      name: "plan",
      category: "Authoring",
      summary: "Inspect arms, matched seeds, trial schedule, cache reuse, budgets, and sequential allocation hints",
      positionals: [{ name: "study", required: true, description: "Study ID or path to a study JSON file" }],
      options: {
        jobs: { type: "string", valueName: "N", description: "Requested worker parallelism" },
        seed: { type: "string", valueName: "N", description: "Single uint32 seed override" },
        seeds: { type: "string", valueName: "A,B,...", description: "Comma-separated uint32 seeds" },
        steps: { type: "string", valueName: "N", description: "Horizon steps override" },
        arms: { type: "string", valueName: "ARM1,ARM2", description: "Comma-separated arm names" },
        param: { type: "string", multiple: true, valueName: "KEY=VAL", description: "Parameter override (repeatable)" },
        "fidelity-selection": { type: "string", valueName: "JSON", description: "Opt in to evidence-aware model selection (JSON request)" },
        ...BUDGET_CLI_OPTIONS,
      },
      examples: [
        "repotown studies plan campaign-portfolio --jobs 4",
        "repotown studies plan campaign-portfolio --max-trials 16 --json",
      ],
      async run({ positionals: [study], values, cwd, repoRoot, stdout }) {
        if (values.seed !== undefined && values.seeds !== undefined) {
          throw usageError("Specify either --seed or --seeds, not both.");
        }
        const service = createStudiesService({ cwd, repoRoot });
        const planned = await withCliErrors(() => service.plan(study, {
          jobs: parseNumberFlag(values.jobs, "--jobs", { integer: true, min: 1 }),
          seed: parseNumberFlag(values.seed, "--seed", { integer: true, min: 0 }),
          seeds: parseSeedList(values.seeds),
          steps: parseNumberFlag(values.steps, "--steps", { integer: true, min: 1 }),
          arms: parseCsvList(values.arms),
          parameters: parseKeyValueParams(values.param),
          budget: extractBudgetOptions(values),
          fidelitySelection: parseFidelitySelection(values["fidelity-selection"]),
        }));
        await emitOutput(planned, {
          values,
          stdout,
          formatText: p => [
            `Plan: ${p.studyId} (${p.title})`,
            `  Arms (${p.arms.count}):           ${p.arms.names.join(", ")} (ref: ${p.arms.referenceArm})`,
            `  Seeds (${p.population.seedCount}):          ${p.population.seeds.join(", ")}`,
            `  Trials:               ${p.trials.totalTrials} (${p.trials.cachedMeasurements} cached, ordering: ${p.trials.ordering})`,
            `  Horizon:              ${p.horizon.steps}/${p.horizon.maxSteps} step(s) (total step iterations: ${p.horizon.totalStepIterations})`,
            `  Workers:              ${p.execution.effectiveJobs} thread(s)`,
            `  Estimated duration:   ${p.estimates.duration.estimatedMs === "unknown" ? "unknown (uncalibrated)" : `${p.estimates.duration.estimatedMs} ms`}`,
            `  Estimated peak RAM:   ~${p.estimates.memory.estimatedPeakMb} MB`,
            `  External inference:   required=${p.externalInference.required}`,
            `  Within budget:        ${p.budgetCheck.withinBudget ? "yes" : `NO (${p.budgetCheck.violations.join("; ")})`}`,
            ...(p.fidelitySelection ? [`  Fidelity selection:   ${p.fidelitySelection.status}; no model selected (use --json for reasons)`] : []),
            ...(p.sequentialAllocationHint ? [`  Sequential hint (${p.sequentialAllocationHint.reference}): ${p.sequentialAllocationHint.summary}`] : []),
          ].join("\n"),
        });
      },
    },
    {
      name: "estimate",
      category: "Authoring",
      summary: "Estimate runtime, memory, artifact volume, and host compute vs simulated credit cost",
      positionals: [{ name: "study", required: true, description: "Study ID or path to a study JSON file" }],
      options: {
        jobs: { type: "string", valueName: "N", description: "Requested worker parallelism" },
        seed: { type: "string", valueName: "N", description: "Single uint32 seed override" },
        seeds: { type: "string", valueName: "A,B,...", description: "Comma-separated uint32 seeds" },
        steps: { type: "string", valueName: "N", description: "Horizon steps override" },
        arms: { type: "string", valueName: "ARM1,ARM2", description: "Comma-separated arm names" },
        param: { type: "string", multiple: true, valueName: "KEY=VAL", description: "Parameter override (repeatable)" },
        "fidelity-selection": { type: "string", valueName: "JSON", description: "Opt in to evidence-aware model selection (JSON request)" },
        ...BUDGET_CLI_OPTIONS,
      },
      examples: ["repotown studies estimate campaign-portfolio --jobs 4 --json"],
      async run({ positionals: [study], values, cwd, repoRoot, stdout }) {
        if (values.seed !== undefined && values.seeds !== undefined) {
          throw usageError("Specify either --seed or --seeds, not both.");
        }
        const service = createStudiesService({ cwd, repoRoot });
        const est = await withCliErrors(() => service.estimate(study, {
          jobs: parseNumberFlag(values.jobs, "--jobs", { integer: true, min: 1 }),
          seed: parseNumberFlag(values.seed, "--seed", { integer: true, min: 0 }),
          seeds: parseSeedList(values.seeds),
          steps: parseNumberFlag(values.steps, "--steps", { integer: true, min: 1 }),
          arms: parseCsvList(values.arms),
          parameters: parseKeyValueParams(values.param),
          budget: extractBudgetOptions(values),
          fidelitySelection: parseFidelitySelection(values["fidelity-selection"]),
        }));
        await emitOutput(est, {
          values,
          stdout,
          formatText: e => [
            `Estimate: ${e.studyId} (${e.totalTrials} trial(s), ${e.horizon.steps} step(s))`,
            `  Estimated duration: ${e.estimates.duration.estimatedMs === "unknown" ? "unknown" : `${e.estimates.duration.estimatedMs} ms`} (${e.estimates.duration.basis})`,
            `  Estimated memory:   ~${e.estimates.memory.estimatedPeakMb} MB`,
            `  Artifact volume:    ~${e.estimates.artifacts.estimatedBytes} bytes`,
            `  External inference: required=${e.externalInference.required} (0 calls)`,
            `  Within budget:      ${e.budgetCheck.withinBudget ? "yes" : "no"}`,
            ...(e.fidelitySelection ? [`  Fidelity selection: ${e.fidelitySelection.status}; no model selected (use --json for reasons)`] : []),
          ].join("\n"),
        });
      },
    },

    // ---------- Execution ----------
    {
      name: "run",
      category: "Execution",
      summary: "Execute a study across matched arms and seeds with persistent .repotown/runs/<runId> state",
      positionals: [{ name: "study", required: true, description: "Study ID or path to a study JSON file" }],
      options: {
        jobs: { type: "string", valueName: "N", description: "Maximum parallel worker threads" },
        background: { type: "boolean", description: "Launch in detached background daemon and return runId immediately" },
        seed: { type: "string", valueName: "N", description: "Single uint32 seed override" },
        seeds: { type: "string", valueName: "A,B,...", description: "Comma-separated uint32 seeds" },
        steps: { type: "string", valueName: "N", description: "Observation horizon in steps" },
        arms: { type: "string", valueName: "ARM1,ARM2", description: "Comma-separated template arm names" },
        param: { type: "string", multiple: true, valueName: "KEY=VAL", description: "Parameter override (repeatable)" },
        "idempotency-key": { type: "string", valueName: "KEY", description: "Idempotency key to deduplicate submissions" },
        trajectory: { type: "boolean", description: "Record per-step states in trial results" },
        ...BUDGET_CLI_OPTIONS,
      },
      examples: [
        "repotown studies run dummy --jobs 2 --json",
        "repotown studies run review-gates --seeds 7,19,42,101 --jsonl",
        "repotown studies run campaign-portfolio --background --jobs 4 --json",
      ],
      async run({ positionals: [study], values, cwd, repoRoot, stdout, signal }) {
        if (values.seed !== undefined && values.seeds !== undefined) {
          throw usageError("Specify either --seed or --seeds, not both.");
        }
        const service = createStudiesService({ cwd, repoRoot });
        const runOutcome = await withCliErrors(() => service.run(study, {
          jobs: parseNumberFlag(values.jobs, "--jobs", { integer: true, min: 1 }),
          background: Boolean(values.background),
          seed: parseNumberFlag(values.seed, "--seed", { integer: true, min: 0 }),
          seeds: parseSeedList(values.seeds),
          steps: parseNumberFlag(values.steps, "--steps", { integer: true, min: 1 }),
          arms: parseCsvList(values.arms),
          parameters: parseKeyValueParams(values.param),
          budget: extractBudgetOptions(values),
          idempotencyKey: values["idempotency-key"],
          trajectory: Boolean(values.trajectory),
          signal,
        }));

        if (values.jsonl && !values.background && Array.isArray((/** @type {any} */ (runOutcome)).trials)) {
          await emitOutput((/** @type {any} */ (runOutcome)).trials, { values, stdout });
          return;
        }

        await emitOutput(runOutcome, {
          values,
          stdout,
          formatText: r => {
            if (r.background) {
              return [
                `Started background run: ${r.runId}`,
                `  Study:  ${r.studyId}`,
                `  Status: ${r.status} (PID: ${r.pid ?? "n/a"})`,
                `  Track:  repotown studies status ${r.runId}`,
              ].join("\n");
            }
            const sci = r.results?.scientificOutcome;
            return [
              `Run ${r.runId} (${r.studyId}) — ${r.status} in ${r.elapsedMs ?? 0} ms`,
              `  Trials:  ${r.progress.completedTrials}/${r.progress.totalTrials}`,
              ...(sci ? [`  Outcome: ${sci.decision} — ${sci.reason}`] : []),
            ].join("\n");
          },
        });
      },
    },

    // ---------- Operations ----------
    {
      name: "runs",
      category: "Operations",
      summary: "List persisted study runs in .repotown/runs/",
      options: {
        status: { type: "string", enum: [...RUN_LIFECYCLE_STATES], description: "Filter by run status" },
        study: { type: "string", valueName: "ID", description: "Filter by study or template ID" },
        limit: { type: "string", valueName: "N", description: "Maximum runs to return" },
        offset: { type: "string", valueName: "N", description: "Zero-based pagination offset" },
        fields: { type: "string", valueName: "FIELDS", description: "Comma-separated field names" },
      },
      examples: ["repotown studies runs", "repotown studies runs --status completed --json"],
      async run({ values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const listed = withCliErrors(() => service.runs({
          status: values.status,
          studyId: values.study,
          limit: parseNumberFlag(values.limit, "--limit", { integer: true, min: 1 }),
          offset: parseNumberFlag(values.offset, "--offset", { integer: true, min: 0 }),
          fields: parseCsvList(values.fields),
        }));
        const resolvedList = await listed;
        if (values.jsonl) {
          await emitOutput(resolvedList.runs, { values, stdout });
          return;
        }
        await emitOutput(resolvedList, {
          values,
          stdout,
          formatText: r => r.runs.length
            ? r.runs.map((/** @type {any} */ item) =>
              `${item.runId}\t${item.studyId}\t${item.status}\t${item.progress?.completedTrials ?? 0}/${item.progress?.totalTrials ?? 0}\t${item.createdAt}`,
            ).join("\n")
            : "No persisted study runs.",
        });
      },
    },
    {
      name: "status",
      category: "Operations",
      summary: "Show authoritative status, progress, throughput, ETA, and budget usage for a run",
      positionals: [{ name: "run_id", required: true, description: "Persisted run ID" }],
      examples: ["repotown studies status <RUN_ID>", "repotown studies status <RUN_ID> --json"],
      async run({ positionals: [runId], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const st = await withCliErrors(() => service.status(runId));
        await emitOutput(st, {
          values,
          stdout,
          formatText: s => [
            `${s.runId} (${s.studyId}) — ${s.status}`,
            `  Progress:   ${s.progress.completedTrials}/${s.progress.totalTrials} (${s.progress.percent}%)`,
            `  Elapsed:    ${s.elapsedMs} ms (throughput: ${s.progress.throughputTrialsPerSec} trials/s)`,
            ...(s.pid ? [`  Worker PID: ${s.pid}`] : []),
            ...(s.budget?.exhausted ? [`  Budget:     exhausted (${s.budget.exhausted.reason})`] : []),
          ].join("\n"),
        });
      },
    },
    {
      name: "watch",
      category: "Operations",
      summary: "Stream run events and wait until a background or active run settles",
      positionals: [{ name: "run_id", required: true, description: "Persisted run ID" }],
      options: {
        "interval-ms": { type: "string", valueName: "MS", description: "Poll interval in milliseconds (default 100)" },
        "timeout-seconds": { type: "string", valueName: "S", description: "Maximum wait time in seconds (default 300)" },
      },
      examples: ["repotown studies watch <RUN_ID>", "repotown studies watch <RUN_ID> --jsonl"],
      async run({ positionals: [runId], values, cwd, repoRoot, stdout, stderr, signal }) {
        const service = createStudiesService({ cwd, repoRoot });
        const intervalMs = parseNumberFlag(values["interval-ms"], "--interval-ms", { integer: true, min: 20 }) ?? 100;
        const timeoutSec = parseNumberFlag(values["timeout-seconds"], "--timeout-seconds", { min: 0.1 }) ?? 300;
        const deadline = Date.now() + timeoutSec * 1000;
        let cursor = 0;

        while (true) {
          if (signal?.aborted) break;
          const batch = await withCliErrors(() => service.events(runId, { cursor, limit: 100 }));
          for (const ev of batch.events) {
            if (values.jsonl) {
              stdout.write(`${JSON.stringify(ev)}\n`);
            } else if (!values.json) {
              stderr.write(`[${ev.seq}] ${ev.type} (${ev.phase})${ev.trialId ? ` ${ev.trialId}` : ""}\n`);
            }
          }
          cursor = batch.nextCursor;

          const st = await withCliErrors(() => service.status(runId));
          if (!["planned", "queued", "running"].includes(st.status)) {
            if (!values.jsonl) {
              await emitOutput(st, {
                values,
                stdout,
                formatText: s => `Run ${s.runId} settled: ${s.status} (${s.progress.completedTrials}/${s.progress.totalTrials} trials).`,
              });
            }
            return;
          }
          if (Date.now() >= deadline) {
            throw new CliError(`Timed out watching run ${runId} after ${timeoutSec}s (still ${st.status}).`, {
              code: "ERR_BUDGET",
              exitCode: EXIT_CODES.BUDGET,
            });
          }
          await new Promise(r => setTimeout(r, intervalMs));
        }
      },
    },
    {
      name: "events",
      category: "Operations",
      summary: "Read incremental structured lifecycle events for a run",
      positionals: [{ name: "run_id", required: true, description: "Persisted run ID" }],
      options: {
        cursor: { type: "string", valueName: "SEQ", description: "Return events with seq > cursor (default 0)" },
        limit: { type: "string", valueName: "N", description: "Maximum events to return (default 100)" },
        types: { type: "string", valueName: "TYPES", description: "Comma-separated event types filter" },
      },
      examples: ["repotown studies events <RUN_ID>", "repotown studies events <RUN_ID> --cursor 5 --jsonl"],
      async run({ positionals: [runId], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const page = await withCliErrors(() => service.events(runId, {
          cursor: parseNumberFlag(values.cursor, "--cursor", { integer: true, min: 0 }),
          limit: parseNumberFlag(values.limit, "--limit", { integer: true, min: 1 }),
          types: parseCsvList(values.types),
        }));
        if (values.jsonl) {
          await emitOutput(page.events, { values, stdout });
          return;
        }
        await emitOutput(page, {
          values,
          stdout,
          formatText: p => p.events.length
            ? p.events.map((/** @type {any} */ e) => `${e.seq}\t${e.timestamp}\t${e.type}\t${e.trialId ?? "-"}`).join("\n")
            : `No events after cursor ${values.cursor ?? 0}.`,
        });
      },
    },
    {
      name: "logs",
      category: "Operations",
      summary: "Read diagnostic and worker warning/error logs for a run",
      positionals: [{ name: "run_id", required: true, description: "Persisted run ID" }],
      options: {
        cursor: { type: "string", valueName: "SEQ", description: "Return log entries with seq > cursor" },
        limit: { type: "string", valueName: "N", description: "Maximum log entries to return" },
      },
      examples: ["repotown studies logs <RUN_ID>", "repotown studies logs <RUN_ID> --json"],
      async run({ positionals: [runId], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const page = await withCliErrors(() => service.logs(runId, {
          cursor: parseNumberFlag(values.cursor, "--cursor", { integer: true, min: 0 }),
          limit: parseNumberFlag(values.limit, "--limit", { integer: true, min: 1 }),
        }));
        if (values.jsonl) {
          await emitOutput(page.logs, { values, stdout });
          return;
        }
        await emitOutput(page, {
          values,
          stdout,
          formatText: p => p.logs.length
            ? p.logs.map((/** @type {any} */ l) => `${l.seq}\t[${l.level}] ${l.message}`).join("\n")
            : "No diagnostic log entries.",
        });
      },
    },
    {
      name: "cancel",
      category: "Operations",
      summary: "Cancel a running, queued, or paused study run while preserving partial checkpoints",
      positionals: [{ name: "run_id", required: true, description: "Persisted run ID" }],
      options: {
        reason: { type: "string", valueName: "TEXT", description: "Cancellation reason" },
      },
      examples: ["repotown studies cancel <RUN_ID>", "repotown studies cancel <RUN_ID> --json"],
      async run({ positionals: [runId], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const cancelled = await withCliErrors(() => service.cancel(runId, { reason: values.reason }));
        await emitOutput(cancelled, {
          values,
          stdout,
          formatText: c => `Run ${c.runId}: ${c.status} (${c.progress.completedTrials}/${c.progress.totalTrials} checkpoints preserved).`,
        });
      },
    },
    {
      name: "resume",
      category: "Operations",
      summary: "Resume an interrupted, paused, checkpointed, or cancelled run from saved checkpoints",
      positionals: [{ name: "run_id", required: true, description: "Persisted run ID" }],
      options: {
        jobs: { type: "string", valueName: "N", description: "Parallel worker threads" },
        background: { type: "boolean", description: "Resume in detached background daemon" },
        ...BUDGET_CLI_OPTIONS,
      },
      examples: [
        "repotown studies resume <RUN_ID> --jobs 4",
        "repotown studies resume <RUN_ID> --budget-seconds 120 --json",
      ],
      async run({ positionals: [runId], values, cwd, repoRoot, stdout, signal }) {
        const service = createStudiesService({ cwd, repoRoot });
        const resumed = await withCliErrors(() => service.resume(runId, {
          jobs: parseNumberFlag(values.jobs, "--jobs", { integer: true, min: 1 }),
          background: Boolean(values.background),
          budget: extractBudgetOptions(values),
          signal,
        }));
        await emitOutput(resumed, {
          values,
          stdout,
          formatText: r => r.background
            ? `Resumed ${r.runId} in background (PID: ${r.pid ?? "n/a"}).`
            : `Resumed ${r.runId} -> ${r.status} (${r.progress.completedTrials}/${r.progress.totalTrials} trials).`,
        });
      },
    },
    {
      name: "retry",
      category: "Operations",
      summary: "Retry failed (or incomplete) trials in an existing run",
      positionals: [{ name: "run_id", required: true, description: "Persisted run ID" }],
      options: {
        "failed-only": { type: "boolean", description: "Retry only trials marked failed (default true)" },
        all: { type: "boolean", description: "Retry any uncheckpointed trial, not only failed ones" },
        jobs: { type: "string", valueName: "N", description: "Parallel worker threads" },
        background: { type: "boolean", description: "Retry in detached background daemon" },
      },
      examples: ["repotown studies retry <RUN_ID> --failed-only --json"],
      async run({ positionals: [runId], values, cwd, repoRoot, stdout, signal }) {
        const service = createStudiesService({ cwd, repoRoot });
        const failedOnly = values.all ? false : (values["failed-only"] ?? true);
        const retried = await withCliErrors(() => service.retry(runId, {
          failedOnly,
          jobs: parseNumberFlag(values.jobs, "--jobs", { integer: true, min: 1 }),
          background: Boolean(values.background),
          signal,
        }));
        await emitOutput(retried, {
          values,
          stdout,
          formatText: r => `Retried ${r.runId} -> ${r.status} (${r.progress.completedTrials}/${r.progress.totalTrials} trials).`,
        });
      },
    },

    // ---------- Analysis ----------
    {
      name: "adoption-panels",
      category: "Analysis",
      summary: "Inspect adoption panels, emit a variant for studies run, or reduce completed runs",
      positionals: [],
      options: {
        calibration: { type: "boolean", description: "Use Phase 2G.3 calibration instead of the historical mechanism panels" },
        structural: { type: "boolean", description: "Use Phase 2G.3b structural checks without refitting" },
        fields: { type: "string", valueName: "FIELDS", description: "Comma-separated top-level fields" },
        point: { type: "string", valueName: "NAME", description: "Emit one declared Studies variant" },
        runs: { type: "string", valueName: "IDS", description: "Comma-separated completed run IDs" },
      },
      examples: ["repotown studies adoption-panels --json", "repotown studies adoption-panels --point native --json --out native.json"],
      async run({ values, cwd, repoRoot, stdout }) {
        if (values.point !== undefined && values.runs !== undefined) throw usageError("Use either --point or --runs.");
        const service = createStudiesService({ cwd, repoRoot });
        const report = await withCliErrors(() => service.adoptionPanels(
          values.runs === undefined ? undefined : parseCsvList(values.runs), values.point, values.calibration, values.structural));
        await emitOutput(projectFields(report, values.fields), { values, stdout, formatText: r => JSON.stringify(r, null, 2) });
      },
    },
    {
      name: "adoption-morris",
      category: "Analysis",
      summary: "Inspect the amended screen, or run/resume one serial point",
      positionals: [],
      options: {
        point: { type: "string", valueName: "INDEX", description: "Run or resume this index (0–31) in design order" },
        analysis: { type: "boolean", description: "Analyze verified point records without dispatching trials" },
      },
      examples: ["repotown studies adoption-morris --json", "repotown studies adoption-morris --point 0 --json"],
      async run({ values, cwd, repoRoot, stdout, signal }) {
        const service = createStudiesService({ cwd, repoRoot });
        if (values.point !== undefined && !/^\d+$/.test(values.point)) throw usageError("Expected a point index from 0 through 31.");
        const point = parseNumberFlag(values.point, "--point", { integer: true, min: 0 });
        if (values.analysis && point !== undefined) throw usageError("Use either --analysis or --point.");
        const report = await withCliErrors(async () => {
          if (!values.analysis) return service.adoptionMorris({ point, signal });
          const { adoptionSensitivity } = await import("../studies/adoption-sensitivity.mjs");
          return adoptionSensitivity((await service.adoptionMorris({ records: true })).panels);
        });
        await emitOutput(report, { values, stdout, formatText: r => values.analysis ? JSON.stringify(r, null, 2) :
          `${r.completedPoints}/${r.plannedPoints} points; ${r.completedCells}/${r.plannedCells} cells. ` +
          (r.nextPoint === null ? "Complete." : `Next: repotown studies adoption-morris --point ${r.nextPoint}`) });
      },
    },
    {
      name: "adoption-cohort",
      category: "Analysis",
      summary: "Audit completed Phase 2G batches and report the fixed-cohort family",
      positionals: [{ name: "run_ids", required: true, description: "Comma-separated persisted run IDs" }],
      options: {
        requalify: { type: "boolean", description: "Replay compatible batches and issue a separate current qualification and tail audit" },
        jobs: { type: "string", valueName: "N", description: "Maximum parallel replay workers" },
      },
      examples: ["repotown studies adoption-cohort <RUN_ID_1>,<RUN_ID_2> --json"],
      async run({ positionals: [runIds], values, cwd, repoRoot, stdout, signal }) {
        const service = createStudiesService({ cwd, repoRoot });
        const report = await withCliErrors(() => service.adoptionCohort(parseCsvList(runIds), {
          requalify: Boolean(values.requalify), signal,
          jobs: parseNumberFlag(values.jobs, "--jobs", { integer: true, min: 1 }),
        }));
        await emitOutput(report, { values, stdout, formatText: r =>
          `Phase 2G: ${r.phase2g.observedSeeds} paired seeds; ${r.trialCount} audited cells.\n` +
          `${r.phase2g.qualification.message}\n` +
          (r.requalification ? `Current synthetic assessment: ${r.requalification.failedChecks.join(", ") || "verified through cutoff only"}; empirical and intervention validity unqualified.\n` : "") +
          Object.entries(r.phase2g.family).map(([name, effect]) =>
            `  ${name}: ${effect.delta}, [${effect.simultaneousCi.join(", ")}], ${effect.decision}`).join("\n") });
      },
    },
    {
      name: "results",
      category: "Analysis",
      summary: "Show aggregated arm summaries, 95% CIs, missingness, and scientific outcome decision",
      positionals: [{ name: "run_id", required: true, description: "Run ID or historical experiment ID" }],
      options: {
        arm: { type: "string", valueName: "ARM", description: "Filter to a specific arm" },
        metric: { type: "string", valueName: "METRIC", description: "Filter to a specific metric" },
        "include-trials": { type: "boolean", description: "Include paginated per-trial observations" },
        limit: { type: "string", valueName: "N", description: "Maximum trial rows when --include-trials is set" },
        offset: { type: "string", valueName: "N", description: "Zero-based trial pagination offset" },
        fields: { type: "string", valueName: "FIELDS", description: "Comma-separated top-level fields" },
      },
      examples: [
        "repotown studies results <RUN_ID>",
        "repotown studies results <RUN_ID> --include-trials --json",
        "repotown studies results 2026-12-16-flow-policies --json",
      ],
      async run({ positionals: [runId], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const res = await withCliErrors(() => service.results(runId, {
          arm: values.arm,
          metric: values.metric,
          includeTrials: Boolean(values["include-trials"]),
          limit: parseNumberFlag(values.limit, "--limit", { integer: true, min: 1 }),
          offset: parseNumberFlag(values.offset, "--offset", { integer: true, min: 0 }),
          fields: parseCsvList(values.fields),
        }));
        await emitOutput(res, {
          values,
          stdout,
          formatText: r => {
            const lines = [
              `${r.title} (${r.runId}) — execution: ${r.executionStatus}, decision: ${r.scientificOutcome?.decision ?? "n/a"}`,
              ...(r.scientificOutcome?.reason ? [`  Reason: ${r.scientificOutcome.reason}`] : []),
              ...(r.convergence ? [r.convergence.headline, "  Inspect: --fields convergence --json"] : []),
            ];
            if (r.arms) {
              for (const [arm, mMap] of Object.entries(r.arms)) {
                const summary = Object.values(/** @type {Record<string, any>} */ (mMap))
                  .slice(0, 6)
                  .map((/** @type {any} */ m) => `${m.metric}=${m.mean !== null ? m.mean.toFixed(3) : "n/a"}`)
                  .join(", ");
                lines.push(`  [${arm}] ${summary}`);
              }
            }
            return lines.join("\n");
          },
        });
      },
    },
    {
      name: "metrics",
      category: "Analysis",
      summary: "Show declarative metric metadata (units, directions, roles, sentinels) and arm summaries for a run",
      positionals: [{ name: "run_id", required: true, description: "Run ID or historical experiment ID" }],
      examples: ["repotown studies metrics <RUN_ID>", "repotown studies metrics <RUN_ID> --json"],
      async run({ positionals: [runId], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const met = await withCliErrors(() => service.metrics(runId));
        await emitOutput(met, {
          values,
          stdout,
          formatText: m => m.metrics.map((/** @type {any} */ item) =>
            `${item.name}\t${item.unit}\t${item.direction}\trole=${item.role}${item.sentinel !== null ? `\tsentinel=${item.sentinel}` : ""}`,
          ).join("\n"),
        });
      },
    },
    {
      name: "compare",
      category: "Analysis",
      summary: "Compare paired seed-matched and arm-level outcomes between two runs or two arms",
      positionals: [
        { name: "run_a", required: true, description: "Baseline run ID" },
        { name: "run_b", required: false, description: "Candidate run ID (or candidate arm name within run_a)" },
      ],
      options: {
        "arm-a": { type: "string", valueName: "ARM", description: "Arm in run_a" },
        "arm-b": { type: "string", valueName: "ARM", description: "Arm in run_b" },
        "reference-arm": { type: "string", valueName: "ARM", description: "Explicit reference arm" },
        metrics: { type: "string", valueName: "M1,M2", description: "Comma-separated metrics to compare" },
      },
      examples: [
        "repotown studies compare <RUN_A> <RUN_B> --json",
        "repotown studies compare <RUN_ID> --reference-arm Human --json",
      ],
      async run({ positionals: [runA, runB], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const cmp = await withCliErrors(() => service.compare(runA, runB, {
          armA: values["arm-a"],
          armB: values["arm-b"],
          referenceArm: values["reference-arm"],
          metrics: parseCsvList(values.metrics),
        }));
        await emitOutput(cmp, {
          values,
          stdout,
          formatText: c => [
            `Comparison (${c.mode}): ${c.runA} vs ${c.runB} -> ${c.scientificOutcome.decision}`,
            `  ${c.scientificOutcome.reason}`,
            ...c.comparisons.map((/** @type {any} */ pair) => {
              const firstMetric = Object.values(pair.metrics)[0];
              const m = /** @type {any} */ (firstMetric);
              return `  ${pair.candidateArm} vs ${pair.referenceArm}: ${m?.metric ?? "n/a"} delta=${m?.delta?.toFixed(3) ?? "n/a"} CI95=${JSON.stringify(m?.ci95 ?? null)}`;
            }),
          ].join("\n"),
        });
      },
    },
    {
      name: "explain",
      category: "Analysis",
      summary: "Explain run outcomes, uncertainty, censoring, and caveats for player, developer, or researcher",
      positionals: [{ name: "run_id", required: true, description: "Run ID or historical experiment ID" }],
      options: {
        audience: {
          type: "string",
          enum: ["player", "developer", "researcher"],
          description: "Target explanation audience (default: researcher)",
        },
      },
      examples: [
        "repotown studies explain <RUN_ID> --audience player",
        "repotown studies explain <RUN_ID> --audience researcher --json",
      ],
      async run({ positionals: [runId], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const exp = await withCliErrors(() => service.explain(runId, {
          audience: values.audience ?? "researcher",
        }));
        await emitOutput(exp, {
          values,
          stdout,
          formatText: e => [
            e.headline,
            ...e.takeaways.map((/** @type {string} */ t) => `  • ${t}`),
            ...e.caveats.map((/** @type {string} */ c) => `  Note: ${c}`),
          ].join("\n"),
        });
      },
    },
    {
      name: "diagnose",
      category: "Analysis",
      summary: "Inspect run health, qualification, graph coverage, evidence gaps, and remaining work without running trials",
      positionals: [{ name: "run_id", required: true, description: "Run ID or historical experiment ID" }],
      examples: ["repotown studies diagnose <RUN_ID>", "repotown studies diagnose <RUN_ID> --json"],
      async run({ positionals: [runId], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const diag = await withCliErrors(() => service.diagnose(runId));
        await emitOutput(diag, {
          values,
          stdout,
          formatText: d => [
            `Diagnosis for ${d.runId}: ${d.health.toUpperCase()} (execution=${d.executionStatus}, decision=${d.scientificDecision})`,
            formatStudyDiagnostics(d),
            ...(d.findings.length
              ? d.findings.map((/** @type {any} */ f) => `  [${f.severity}] ${f.code}: ${f.message}`)
              : ["  No operational or statistical issues detected."]),
          ].join("\n"),
        });
      },
    },
    {
      name: "artifacts",
      category: "Analysis",
      summary: "List run manifest, event logs, trial observations, and checkpoints with SHA-256 digests",
      positionals: [{ name: "run_id", required: true, description: "Persisted run ID" }],
      examples: ["repotown studies artifacts <RUN_ID>", "repotown studies artifacts <RUN_ID> --json"],
      async run({ positionals: [runId], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const list = await withCliErrors(() => service.artifacts(runId));
        await emitOutput(list, {
          values,
          stdout,
          formatText: l => l.artifacts.map((/** @type {any} */ a) =>
            `${a.name}\t${a.bytes}B\tsha256:${a.sha256?.slice(0, 16) ?? "n/a"}`,
          ).join("\n"),
        });
      },
    },
    {
      name: "replay",
      category: "Analysis",
      summary: "Re-execute trials from a run's provenance manifest and verify deterministic agreement",
      positionals: [{ name: "run_id", required: true, description: "Persisted run ID" }],
      options: {
        jobs: { type: "string", valueName: "N", description: "Parallel worker threads" },
        "trial-index": { type: "string", valueName: "INDEX", description: "Replay a single zero-based trial index" },
      },
      examples: ["repotown studies replay <RUN_ID> --jobs 2", "repotown studies replay <RUN_ID> --trial-index 0 --json"],
      async run({ positionals: [runId], values, cwd, repoRoot, stdout, signal }) {
        const service = createStudiesService({ cwd, repoRoot });
        const rep = await withCliErrors(() => service.replay(runId, {
          jobs: parseNumberFlag(values.jobs, "--jobs", { integer: true, min: 1 }),
          trialIndex: parseNumberFlag(values["trial-index"], "--trial-index", { integer: true, min: 0 }),
          signal,
        }));
        await emitOutput(rep, {
          values,
          stdout,
          formatText: r => `Replayed ${r.replayedCount} trial(s) for ${r.runId}: ${r.matchesOriginal ? "EXACT MATCH" : `${r.mismatches.length} MISMATCH(ES)`}`,
        });
        if (!rep.matchesOriginal) {
          throw new CliError(`Replay diverged on ${rep.mismatches.length} trial(s).`, {
            code: "ERR_VALIDATION",
            exitCode: EXIT_CODES.VALIDATION,
            details: rep.mismatches,
          });
        }
      },
    },
    {
      name: "verify",
      category: "Analysis",
      summary: "Verify manifest fingerprints, implementation digests, checkpoints, and bit-for-bit reproduction",
      positionals: [{ name: "run_id", required: true, description: "Persisted run ID" }],
      options: {
        jobs: { type: "string", valueName: "N", description: "Parallel worker threads" },
      },
      examples: ["repotown studies verify <RUN_ID>", "repotown studies verify <RUN_ID> --json"],
      async run({ positionals: [runId], values, cwd, repoRoot, stdout, signal }) {
        const service = createStudiesService({ cwd, repoRoot });
        const ver = await withCliErrors(() => service.verify(runId, {
          jobs: parseNumberFlag(values.jobs, "--jobs", { integer: true, min: 1 }),
          signal,
        }));
        await emitOutput(ver, {
          values,
          stdout,
          formatText: v => [
            `Verification for ${v.runId}: ${v.verified ? "PASSED" : "FAILED"}`,
            ...v.checks.map((/** @type {any} */ c) => `  [${c.ok ? "ok" : "FAIL"}] ${c.id}`),
          ].join("\n"),
        });
        if (!ver.verified) {
          throw new CliError(`Verification failed for run ${runId}.`, {
            code: "ERR_VALIDATION",
            exitCode: EXIT_CODES.VALIDATION,
            details: ver.checks.filter((/** @type {any} */ c) => !c.ok),
          });
        }
      },
    },
    {
      name: "export",
      category: "Analysis",
      summary: "Export a sanitized reproduction bundle (or 0600 private archive outside checkout with --unsanitized)",
      positionals: [{ name: "run_id", required: true, description: "Persisted run ID" }],
      options: {
        sanitized: { type: "boolean", description: "Emit sanitized reproduction bundle (default true)" },
        unsanitized: { type: "boolean", description: "Emit raw unsanitized archive (requires --out outside checkout, mode 0600)" },
      },
      examples: [
        "repotown studies export <RUN_ID> --sanitized --out bundle.json",
        "repotown studies export <RUN_ID> --json",
      ],
      async run({ positionals: [runId], values, cwd, repoRoot, stdout }) {
        if (values.sanitized && values.unsanitized) {
          throw usageError("Specify either --sanitized or --unsanitized, not both.");
        }
        const sanitized = values.unsanitized ? false : true;
        const service = createStudiesService({ cwd, repoRoot });
        const exported = await withCliErrors(() => service.export(runId, {
          sanitized,
          out: values.out,
        }));
        // `service.export` already wrote `values.out` (with 0600 outside-repo enforcement when unsanitized!)
        const emitVals = { ...values, out: undefined };
        if (values.out && !values.json && !values.jsonl) {
          stdout.write(`Exported ${sanitized ? "sanitized" : "private"} bundle -> ${exported.outPath}\n`);
          return;
        }
        await emitOutput(exported.bundle, { values: emitVals, stdout });
      },
    },
    {
      name: "share",
      category: "Analysis",
      summary: "Generate a portable GitHub Pages share link for a study ID or persisted run",
      positionals: [{ name: "id", required: true, description: "Study ID, spec JSON path, or run ID" }],
      examples: ["repotown studies share review-gates", "repotown studies share <RUN_ID> --json"],
      async run({ positionals: [id], values, cwd, repoRoot, stdout }) {
        const service = createStudiesService({ cwd, repoRoot });
        const shared = await withCliErrors(() => service.share(id));
        await emitOutput(shared, {
          values,
          stdout,
          formatText: s => s.shareUrl,
        });
      },
    },

    // ---------- User Interface ----------
    {
      name: "open",
      category: "User Interface",
      summary: "Start local preview server (or print URL) for studies.html#<study> or studies.html?run=<RUN_ID>",
      positionals: [{ name: "target", required: false, description: "Optional study ID or run ID" }],
      options: {
        port: { type: "string", valueName: "PORT", description: "Loopback HTTP port (default 0 = ephemeral)" },
        "print-only": { type: "boolean", description: "Print preview URL and exit without starting an HTTP server" },
      },
      examples: [
        "repotown studies open campaign-portfolio --print-only",
        "repotown studies open <RUN_ID> --port 8080",
      ],
      async run({ positionals: [target], values, cwd, repoRoot, stdout, signal }) {
        const service = createStudiesService({ cwd, repoRoot });
        const port = parseNumberFlag(values.port, "--port", { integer: true, min: 0 });
        const opened = await withCliErrors(() => service.open(target, {
          port,
          printOnly: Boolean(values["print-only"]),
        }));
        const summary = {
          url: opened.url,
          relativeUrl: opened.relativeUrl,
          port: opened.port,
          serverStarted: opened.serverStarted,
        };
        await emitOutput(summary, {
          values,
          stdout,
          formatText: o => o.url,
        });
        if (opened.serverStarted && opened.close) {
          // Keep server alive until SIGINT/SIGTERM or signal abort
          await new Promise(resolveWait => {
            const stop = () => {
              opened.close().then(resolveWait);
            };
            process.once("SIGINT", stop);
            process.once("SIGTERM", stop);
            signal?.addEventListener("abort", stop, { once: true });
          });
        }
      },
    },

    // ---------- Advanced Research ----------
    ...buildAdvancedSubcommands(),
  ],
};
