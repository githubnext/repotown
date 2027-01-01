// Lightweight zero-dependency stdio Model Context Protocol (MCP) server for RepoTown Studies.
// Protocol version: 2025-06-18. Never imported by browser code; never imports public/engine/* at load time.
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, normalize, relative, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { developerCounts, games } from "../engine/gameplay-definition.js";
import { ADVANCED_OPERATIONS } from "../studies/advanced.mjs";
import {
  createStudiesService,
  projectFields,
  RUN_LIFECYCLE_STATES,
  STUDY_EVENT_TYPES,
  StudyError,
  validationStudyError,
} from "../studies/api.mjs";
import { createSanitizedBundle } from "../studies/provenance.mjs";
import { FIDELITY_SELECTION_SCHEMA } from "../studies/planner.mjs";

export const MCP_PROTOCOL_VERSION = "2025-06-18";
export const MAX_MCP_PAGE_LIMIT = 100;
export const MAX_MCP_RESPONSE_BYTES = 200_000;

const DEFAULT_REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SAFE_STUDY_ID = /^[a-z][a-z0-9-]{0,47}$/;
const SAFE_RUN_ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,95}$/;

/**
 * Clamp MCP pagination `limit` to `1..MAX_MCP_PAGE_LIMIT`.
 * @param {unknown} raw
 * @param {number} [fallback]
 */
function clampLimit(raw, fallback = 50) {
  const n = raw === undefined || raw === null ? fallback : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(MAX_MCP_PAGE_LIMIT, Math.floor(n)));
}

/**
 * Clamp non-negative integer offset/cursor.
 * @param {unknown} raw
 */
function clampOffset(raw) {
  const n = raw === undefined || raw === null ? 0 : Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

/**
 * Enforce strict MCP study identifier / inline spec security (no filesystem paths or custom worker URLs).
 * @param {unknown} studyArg
 */
function sanitizeStudyTarget(studyArg) {
  if (typeof studyArg === "string") {
    const trimmed = studyArg.trim();
    if (!trimmed || trimmed.includes("/") || trimmed.includes("\\") || trimmed.includes("..") || trimmed.endsWith(".json") || trimmed.endsWith(".js")) {
      // Allow historical archive IDs (`2026-12-...`) as alphanumeric+hyphen strings, reject any path/extension
      throw validationStudyError(
        `Invalid study identifier "${studyArg}". File paths and worker URLs are prohibited over MCP; pass a catalog/local study ID.`,
      );
    }
    if (!/^[a-z0-9][a-z0-9-]{0,95}$/i.test(trimmed)) {
      throw validationStudyError(`Invalid study identifier "${trimmed}".`);
    }
    return trimmed;
  }
  if (studyArg && typeof studyArg === "object" && !Array.isArray(studyArg)) {
    if ("model" in studyArg || "worker" in studyArg) {
      throw validationStudyError("Custom model or worker URLs are prohibited in MCP study specifications.");
    }
    return studyArg;
  }
  throw validationStudyError("Expected a study ID string or study specification object.");
}

/**
 * Enforce byte ceiling on serialized MCP tool payloads so large runs never overflow agent context.
 * @param {any} payload
 * @param {number} [maxBytes]
 */
export function boundPayloadSize(payload, maxBytes = MAX_MCP_RESPONSE_BYTES) {
  const initialText = JSON.stringify(payload);
  if (Buffer.byteLength(initialText, "utf8") <= maxBytes) {
    return { payload, text: initialText };
  }

  // Progressively trim known array collections while preserving summaries and metadata
  const copy = structuredClone(payload);
  // Foreground run, resume and retry wrap the same report under results.
  const summary = copy.results?.convergence || copy.results?.adoption ? copy.results : copy;
  if (summary.adoption) {
    const { exposure, patterns, metrics, ...report } = summary.adoption;
    // Keep the full factorial's primary contrast set, or all explicitly selected endpoints.
    const selected = patterns ? { cleanMerges: metrics.cleanMerges } : metrics;
    summary.adoption = { ...report,
      ...(selected && { metrics: Object.fromEntries(Object.entries(selected).map(([name, metric]) => [name, {
        tolerance: metric.tolerance,
        effects: Object.fromEntries(Object.entries(metric.effects).map(([key, { delta, ci95, decision, nPairs, missing }]) =>
          [key, { delta, ci95, decision, nPairs, missing }])),
      }])) }),
      truncated: true,
      hint: "Use study_results with metric for one endpoint, fields ['trials'] and includeTrials for receipts, or CLI results --fields adoption --json for all contrasts." };
    const compact = JSON.stringify(copy);
    if (Buffer.byteLength(compact, "utf8") <= maxBytes) return { payload: copy, text: compact };
  }
  if (summary.convergence?.status === "measured") {
    const { status, headline, reversals, alignment, diagnostics, unsupported, fixed, inputs } = summary.convergence;
    summary.convergence = { status, headline, reversals, alignment, diagnostics, unsupported,
      inputs: { equivalent: inputs.equivalent, source: inputs.source, fixedTrials: inputs.fixedTrials },
      classifications: Object.fromEntries(Object.entries(fixed.metrics).map(([metric, detail]) =>
        [metric, detail.comparisons.map(({ reference, candidate, classification }) => ({ reference, candidate, classification }))])),
      truncated: true, hint: "Use study_results fields ['trials'] with includeTrials and limit 1 for receipts, or CLI results --fields convergence --json for full contrasts." };
    const compact = JSON.stringify(copy);
    if (Buffer.byteLength(compact, "utf8") <= maxBytes) return { payload: copy, text: compact };
  }
  for (const key of ["trials", "events", "logs", "studies", "runs", "artifacts"]) {
    const page = Array.isArray(summary[key]) ? summary : copy;
    if (!Array.isArray(page[key])) continue;
    const originalCount = page[key].length;
    while (page[key].length > 1) {
      const returned = Math.floor(page[key].length / 2);
      page[key] = page[key].slice(0, returned);
      if (key === "trials" && page.trialsPagination) {
        page.trialsPagination.limit = returned;
        page.trialsPagination.hasMore = true;
      }
      page.truncated = true;
      page.truncation = { field: key, returned, totalInPage: originalCount, maxBytes,
        hint: "Advance the offset by the returned count, or request fewer fields." };
      const text = JSON.stringify(copy);
      if (Buffer.byteLength(text, "utf8") <= maxBytes) return { payload: copy, text };
    }
  }
  throw validationStudyError("Report exceeds the MCP response limit. Request fewer fields or use CLI export for large receipts.");
}

const BUDGET_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    budgetSeconds: { type: "number", minimum: 0, description: "Maximum host wall-clock seconds." },
    maxTrials: { type: "integer", minimum: 1, maximum: 128, description: "Maximum trial executions." },
    maxWorkers: { type: "integer", minimum: 1, description: "Maximum parallel worker threads." },
    maxIterations: { type: "integer", minimum: 1, description: "Maximum total simulation steps." },
    researchBudget: { type: "number", minimum: 0, description: "Research campaign budget units." },
    maxInferenceCalls: { type: "integer", minimum: 0, description: "External inference call ceiling (0 for standard studies)." },
    maxAiCredits: { type: "number", minimum: 0, description: "Simulated in-town AI credit ceiling." },
  },
};

const FIELDS_PROP = {
  type: "array",
  items: { type: "string" },
  description: "Optional list of top-level fields to return.",
};

/**
 * Build the declarative list of MCP tools backed by the shared Study API.
 */
export function buildMcpToolDefinitions() {
  return [
    {
      name: "study_adoption_calibration",
      description: "List Phase 2G.3 points, get one exact variant for study_run, or read one reduced section with all calibration run IDs. No trials executed.",
      inputSchema: {
        type: "object", additionalProperties: false,
        properties: {
          point: { type: "string" },
          runIds: { type: "array", items: { type: "string" }, uniqueItems: true },
          section: { type: "string", enum: ["scorecard", "runs", "empirical", "synthetic", "falsification", "decisions", "breakpoints", "effort", "congestion", "investment"] },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_workshop",
      description: "Inspect an enterprise game, investment quotes and quality gates. Resume a returned checkpoint at an absolute week or branch with one legal decision. Read tasks[].choices; append {week, task, action, draft?} decisions. Compare a matching Studies run using runId. No live writes.",
      inputSchema: {
        type: "object", additionalProperties: false,
        properties: {
          seed: { type: "integer", minimum: 0, maximum: 4294967295, default: 7 },
          week: { type: "integer", minimum: 0, maximum: 52, description: "Cutoff week. Defaults to 0 in From Zero, 2 otherwise." },
          checkpoint: { type: "object", description: "Returned Workshop checkpoint instead of seed, policy and settings." },
          branch: { type: "object", required: ["action"], description: "Counterfactual decision at the checkpoint." },
          gameId: { type: "string", enum: games.map(g => g.id) },
          gameVersion: { type: "integer", minimum: 1, maximum: 65535 },
          definition: { type: "string", description: "JSON-encoded campaign.games contribution." },
          settings: { type: "object", additionalProperties: false, properties: {
            developers: { type: "integer", enum: [...developerCounts] },
            growth: { type: "integer", minimum: 0, maximum: 1000 },
            decisions: { type: "integer", minimum: 1, maximum: 8 },
            repetition: { type: "integer", minimum: 1, maximum: 52 },
          } },
          runId: { type: "string", description: "Show matching synthetic study rows separately from participant evidence." },
          policy: { type: "string", enum: ["human", "llm"], default: "llm" },
          decisions: { type: "array", maxItems: 416, items: { type: "object", required: ["week", "action"] } },
          preview: { type: "object", required: ["task", "action"], description: "Test a proposed workflow without installing it." },
          elapsedSeconds: { type: "integer", minimum: 0 },
          evidence: { type: "object", description: "Human only: cohort code, scored probes and published instrument dimensions, no raw answers." },
          fields: FIELDS_PROP,
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_list",
      description: "List built-in and locally registered RepoTown simulation studies with pagination, search, and field projection. Set details=true to include each study's canonical definition (worker model metadata, worker parameters, and any declared study-level limitations).",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          source: { type: "string", enum: ["all", "builtin", "local"], description: "Catalog source filter." },
          includeLocal: { type: "boolean", description: "Include `.repotown/studies` entries (default true)." },
          query: { type: "string", description: "Optional keyword filter across ID, title, question, ODD, and metrics." },
          parameterQuery: { type: "string", minLength: 1, description: "Optional literal, case-insensitive search of canonical worker parameter names, labels, and descriptions. Returns parameterMatches with worker model metadata; not a mechanism-to-model mapping. Combined with query when both are supplied." },
          details: { type: "boolean", description: "Include the canonical study definition for each result; limitations are omitted when not declared." },
          limit: { type: "integer", minimum: 1, maximum: MAX_MCP_PAGE_LIMIT, default: 50 },
          offset: { type: "integer", minimum: 0, default: 0 },
          fields: FIELDS_PROP,
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_describe",
      description: "Return the full unified definition of a study: question, hypotheses, ODD protocol summary, model fidelity, parameters, arms, seeds, and declarative metric metadata.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["study"],
        properties: {
          study: { type: "string", description: "Built-in or locally registered study ID." },
          fields: FIELDS_PROP,
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_schema",
      description: "Return the machine-readable JSON Schema (Draft 2020-12) for configuring or creating a variant of a study (valid parameter names, types, bounds, units, defaults, and arms).",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["study"],
        properties: {
          study: { type: "string", description: "Built-in or locally registered study ID." },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_validate",
      description: "Validate a study specification object or study ID against template constraints and worker parameter schemas without running trials.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["spec"],
        properties: {
          spec: {
            oneOf: [{ type: "string" }, { type: "object" }],
            description: "Study ID or candidate study variant specification object.",
          },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_import_workload",
      description: "Import inline JSONL workload sources, validate the opt-in actions-capacity variant, and register it locally. No local file paths or arbitrary models.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id", "sources"],
        properties: {
          id: { type: "string", description: "New lowercase study ID." },
          sources: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["jsonl", "sourceRevision"],
              properties: {
                jsonl: { type: "string", description: "Raw inline JSONL workload records." },
                sourceRevision: { type: "string", description: "Revision or commit SHA for this source." },
                scenario: { type: "object", description: "Optional source scenario metadata." },
              },
            },
          },
          filters: {
            type: "object",
            additionalProperties: false,
            properties: {
              from: { type: "string", format: "date-time", description: "Inclusive RFC3339 start time." },
              until: { type: "string", format: "date-time", description: "Exclusive RFC3339 end time." },
              multiJobOnly: { type: "boolean", description: "Keep only multi-job workload records." },
            },
          },
          capacities: { type: "array", items: { type: "integer", minimum: 1 }, minItems: 1 },
          horizonSeconds: { type: "integer", minimum: 1 },
          includeBaseline: { type: "boolean" },
        },
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "study_plan",
      description: "Inspect a pre-execution study plan: arm parameter combinations, seed replications, trial ordering, cache hits, external inference check, and sequential allocation hints (#576).",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["study"],
        properties: {
          study: { oneOf: [{ type: "string" }, { type: "object" }], description: "Study ID or inline variant spec." },
          jobs: { type: "integer", minimum: 1, maximum: 64 },
          seeds: { type: "array", items: { type: "integer", minimum: 0 }, maxItems: 64 },
          steps: { type: "integer", minimum: 1 },
          arms: { oneOf: [{ type: "array", items: { type: "string" } }, { type: "object" }] },
          parameters: { type: "object" },
          budget: BUDGET_SCHEMA,
          fidelitySelection: FIDELITY_SELECTION_SCHEMA,
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_estimate",
      description: "Estimate execution duration (calibrated or unknown), worker memory, artifact size, and host compute vs simulated town AI credit budgets.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["study"],
        properties: {
          study: { oneOf: [{ type: "string" }, { type: "object" }], description: "Study ID or inline variant spec." },
          jobs: { type: "integer", minimum: 1, maximum: 64 },
          seeds: { type: "array", items: { type: "integer", minimum: 0 }, maxItems: 64 },
          steps: { type: "integer", minimum: 1 },
          arms: { oneOf: [{ type: "array", items: { type: "string" } }, { type: "object" }] },
          parameters: { type: "object" },
          budget: BUDGET_SCHEMA,
          fidelitySelection: FIDELITY_SELECTION_SCHEMA,
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_run",
      description: "Execute a RepoTown study and persist its lifecycle in `.repotown/runs/<runId>/`. Automatically runs in background when trial count > 8 unless `background: false` is set.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["study"],
        properties: {
          study: { oneOf: [{ type: "string" }, { type: "object" }], description: "Study ID or inline variant spec." },
          jobs: { type: "integer", minimum: 1, maximum: 64, description: "Parallel worker count." },
          background: { type: "boolean", description: "Spawn detached daemon and return run handle immediately (defaults to true when totalTrials > 8)." },
          seeds: { type: "array", items: { type: "integer", minimum: 0 }, maxItems: 64 },
          steps: { type: "integer", minimum: 1 },
          arms: { oneOf: [{ type: "array", items: { type: "string" } }, { type: "object" }] },
          parameters: { type: "object" },
          budget: BUDGET_SCHEMA,
          idempotencyKey: { type: "string", maxLength: 128, description: "Deduplication key across retries." },
        },
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "study_runs",
      description: "List persisted study runs in `.repotown/runs/` with automatic stale-PID recovery.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          status: { type: "string", enum: [...RUN_LIFECYCLE_STATES] },
          studyId: { type: "string" },
          limit: { type: "integer", minimum: 1, maximum: MAX_MCP_PAGE_LIMIT, default: 50 },
          offset: { type: "integer", minimum: 0, default: 0 },
          fields: FIELDS_PROP,
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_status",
      description: "Read authoritative progress, lifecycle status, throughput, ETA, and budget consumption for a run.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["runId"],
        properties: {
          runId: { type: "string" },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_events",
      description: "Read incremental structured lifecycle events for a run after `cursor`.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["runId"],
        properties: {
          runId: { type: "string" },
          cursor: { type: "integer", minimum: 0, default: 0 },
          limit: { type: "integer", minimum: 1, maximum: MAX_MCP_PAGE_LIMIT, default: 50 },
          types: { type: "array", items: { type: "string", enum: [...STUDY_EVENT_TYPES] } },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_cancel",
      description: "Cancel an active or queued study run cleanly while preserving completed trial checkpoints.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["runId"],
        properties: {
          runId: { type: "string" },
          reason: { type: "string" },
        },
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_resume",
      description: "Resume an interrupted, paused, checkpointed, or cancelled run from saved trial checkpoints.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["runId"],
        properties: {
          runId: { type: "string" },
          jobs: { type: "integer", minimum: 1, maximum: 64 },
          background: { type: "boolean" },
          budget: BUDGET_SCHEMA,
        },
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "study_adoption_cohort",
      description: "Audit the complete Phase 2G adoption cohort across persisted runs and report its adjusted family.",
      inputSchema: {
        type: "object", additionalProperties: false, required: ["runIds"],
        properties: { runIds: { type: "array", minItems: 1, maxItems: 80,
          items: { type: "string" }, uniqueItems: true },
          requalify: { type: "boolean", description: "Replay all 640 compatible cells and assess current qualification" },
          jobs: { type: "integer", minimum: 1, maximum: 64 } },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_results",
      description: "Retrieve aggregated arm summaries, declarative metric metadata, missingness/censoring counts, 95% CIs, and scientific outcome decision.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["runId"],
        properties: {
          runId: { type: "string", description: "Persisted run ID or historical experiment archive ID." },
          arm: { type: "string" },
          metric: { type: "string" },
          includeTrials: { type: "boolean", default: false },
          limit: { type: "integer", minimum: 1, maximum: MAX_MCP_PAGE_LIMIT, default: 50 },
          offset: { type: "integer", minimum: 0, default: 0 },
          fields: FIELDS_PROP,
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_compare",
      description: "Compute paired seed-matched and arm-level comparisons between two runs or between arms within a run.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["runA"],
        properties: {
          runA: { type: "string", description: "Baseline run ID." },
          runB: { type: "string", description: "Candidate run ID (or candidate arm name within runA)." },
          armA: { type: "string" },
          armB: { type: "string" },
          referenceArm: { type: "string" },
          metrics: { type: "array", items: { type: "string" } },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_diagnose",
      description: "Inspect run health, graph coverage, qualification, evidence gaps, remaining work and costs without executing trials. Supply audience for an explanation.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["runId"],
        properties: {
          runId: { type: "string" },
          audience: { type: "string", enum: ["player", "developer", "researcher"] },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_replay",
      description: "Re-execute all trials (or a specific `trialIndex`) from a run's provenance manifest and verify deterministic agreement.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["runId"],
        properties: {
          runId: { type: "string" },
          jobs: { type: "integer", minimum: 1, maximum: 64 },
          trialIndex: { type: "integer", minimum: 0 },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_verify",
      description: "Verify manifest fingerprints, checkpoint SHA-256 digests, implementation revision, and bit-for-bit deterministic reproduction of a run.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["runId"],
        properties: {
          runId: { type: "string" },
          jobs: { type: "integer", minimum: 1, maximum: 64 },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_artifacts",
      description: "List persisted run manifest, event logs, trial observations, and checkpoint files with byte sizes and SHA-256 digests.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["runId"],
        properties: {
          runId: { type: "string" },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_capabilities",
      description: "Discover supported RepoTown study operations, advanced research engines, lifecycle states, event types, and runtime limits.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "study_advanced",
      description: "Run synthetic benchmarks and examples for advanced RepoTown research engines (forecast, optimize, calibrate, reconstruct, predictive, adequacy, intervene, pilot, research, twin).",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["operation"],
        properties: {
          operation: {
            type: "string",
            enum: ADVANCED_OPERATIONS.map(op => op.name),
            description: "Advanced research engine name.",
          },
          params: {
            type: "object",
            description: "Operation-specific synthetic benchmark parameters (e.g., { action: 'demo' } or { target: 'review', jobs: 2 }).",
          },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
  ];
}

const RESOURCE_TEMPLATES = Object.freeze([
  {
    uriTemplate: "repotown://studies/{studyId}/definition",
    name: "Study Unified Definition",
    description: "Complete unified definition, ODD summary, parameters, arms, seeds, and metric metadata for a study.",
    mimeType: "application/json",
  },
  {
    uriTemplate: "repotown://studies/{studyId}/schema",
    name: "Study JSON Schema (Draft 2020-12)",
    description: "Machine-readable JSON Schema for configuring or creating a variant of `{studyId}`.",
    mimeType: "application/json",
  },
  {
    uriTemplate: "repotown://studies/{studyId}/odd",
    name: "Study ODD Protocol Markdown",
    description: "Overview, Design concepts, and Details (ODD) empirical protocol Markdown document for `{studyId}`.",
    mimeType: "text/markdown",
  },
  {
    uriTemplate: "repotown://runs/{runId}/summary",
    name: "Run Summary & Scientific Outcome",
    description: "Execution status, aggregated arm summaries, 95% CIs, and scientific outcome decision for `{runId}`.",
    mimeType: "application/json",
  },
  {
    uriTemplate: "repotown://runs/{runId}/metrics",
    name: "Run Declarative Metrics",
    description: "Declarative metric definitions, missingness/censoring counts, and per-arm bootstrap CIs for `{runId}`.",
    mimeType: "application/json",
  },
  {
    uriTemplate: "repotown://runs/{runId}/manifest",
    name: "Sanitized Provenance Manifest",
    description: "Sanitized reproduction and provenance manifest with fingerprints for `{runId}`.",
    mimeType: "application/json",
  },
]);

/**
 * Create an MCP server instance backed by `createStudiesService`.
 * @param {{
 *   cwd?: string,
 *   repoRoot?: string,
 *   env?: Record<string, string | undefined>,
 *   service?: ReturnType<typeof createStudiesService>,
 *   serverVersion?: string
 * }} [options]
 */
export function createStudiesMcpServer(options = {}) {
  const cwd = resolve(options.cwd ?? process.cwd());
  const repoRoot = resolve(options.repoRoot ?? options.env?.REPOTOWN_ROOT ?? process.env.REPOTOWN_ROOT ?? DEFAULT_REPO_ROOT);
  const env = options.env ?? process.env;
  const serverVersion = options.serverVersion ?? "0.6.0";

  const service = options.service ?? createStudiesService({
    cwd,
    repoRoot,
    env,
    allowExternalFiles: false,
  });

  const tools = buildMcpToolDefinitions();
  const toolSet = new Set(tools.map(t => t.name));

  /** @type {Map<string, { controller: AbortController, cancelled: boolean }>} */
  const inFlight = new Map();

  /**
   * Read an MCP resource by `repotown://...` URI with strict path-traversal guards.
   * @param {string} uri
   */
  async function readResource(uri) {
    if (typeof uri !== "string" || !uri.startsWith("repotown://")) {
      throw validationStudyError(`Unsupported resource URI: "${uri}".`);
    }

    if (uri === "repotown://studies/catalog") {
      const cat = await service.list({ limit: MAX_MCP_PAGE_LIMIT, offset: 0 });
      return {
        contents: [{ uri, mimeType: "application/json", text: JSON.stringify(cat) }],
      };
    }

    if (uri === "repotown://studies/capabilities") {
      return {
        contents: [{ uri, mimeType: "application/json", text: JSON.stringify(service.capabilities()) }],
      };
    }

    const studyMatch = /^repotown:\/\/studies\/([a-z][a-z0-9-]{0,47})\/(definition|schema|odd)$/.exec(uri);
    if (studyMatch) {
      const [, studyId, kind] = studyMatch;
      if (!SAFE_STUDY_ID.test(studyId)) throw validationStudyError(`Invalid study ID in resource URI: ${studyId}`);
      if (kind === "definition") {
        const def = await service.describe(studyId);
        return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(def) }] };
      }
      if (kind === "schema") {
        const sc = await service.schema(studyId);
        return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(sc) }] };
      }
      if (kind === "odd") {
        const def = await service.describe(studyId);
        const oddRel = def.odd?.path;
        if (!oddRel) throw validationStudyError(`Study ${studyId} has no ODD document path.`);
        const oddRoot = resolve(repoRoot, "spec/empirical");
        const oddFile = normalize(resolve(repoRoot, oddRel));
        const rel = relative(oddRoot, oddFile);
        if (isAbsolute(rel) || rel === ".." || rel.startsWith(`..${sep}`) || !existsSync(oddFile)) {
          throw validationStudyError(`ODD Markdown file unavailable for ${studyId}.`);
        }
        const markdown = readFileSync(oddFile, "utf8");
        return { contents: [{ uri, mimeType: "text/markdown", text: markdown }] };
      }
    }

    const runMatch = /^repotown:\/\/runs\/([a-zA-Z0-9][a-zA-Z0-9._-]{1,95})\/(summary|metrics|manifest)$/.exec(uri);
    if (runMatch) {
      const [, runId, kind] = runMatch;
      if (!SAFE_RUN_ID.test(runId)) throw validationStudyError(`Invalid run ID in resource URI: ${runId}`);
      if (kind === "summary") {
        const st = service.status(runId);
        const res = st.status === "completed" ? await service.results(runId) : null;
        return {
          contents: [{ uri, mimeType: "application/json", text: JSON.stringify({ status: st, results: res }) }],
        };
      }
      if (kind === "metrics") {
        const met = await service.metrics(runId);
        return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(met) }] };
      }
      if (kind === "manifest") {
        const exported = await service.export(runId, { sanitized: true });
        const { results: _omitResults, trials: _omitTrials, ...manifestView } = exported.bundle;
        void createSanitizedBundle;
        return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(manifestView) }] };
      }
    }

    throw validationStudyError(`Unknown resource URI: "${uri}".`);
  }

  /**
   * Dispatch a single `tools/call` invocation.
   * @param {string} name
   * @param {Record<string, any>} args
   * @param {{
   *   signal: AbortSignal,
   *   progressToken?: string | number,
   *   notify: (notification: Record<string, any>) => void
   * }} callCtx
   */
  async function callTool(name, args, callCtx) {
    switch (name) {
      case "study_adoption_calibration":
        return service.adoptionCalibration(args);
      case "study_workshop": {
        const { fields, ...trace } = args;
        const report = await service.workshop(trace);
        const result = projectFields(report, fields);
        if (Buffer.byteLength(JSON.stringify(result)) <= MAX_MCP_RESPONSE_BYTES) return result;

        // Annual traces can include the same asset histories in both tasks and assets.
        // Preserve the current state and legal choices rather than cutting a week short.
        if (!fields?.length) {
          const { rows, assets, ...summary } = report;
          const compact = { ...summary, truncated: true, truncation: {
            omitted: { rows: rows.length, assets: assets.length },
            hint: 'Replay the same input with fields: ["rows"] or fields: ["assets"] to inspect the omitted collections.',
          } };
          if (Buffer.byteLength(JSON.stringify(compact)) <= MAX_MCP_RESPONSE_BYTES) return compact;
        }
        throw validationStudyError("Workshop report exceeds the MCP response limit. Request fewer fields or an earlier week.");
      }
      case "study_list":
        return service.list({
          source: args.source,
          includeLocal: args.includeLocal,
          query: args.query,
          parameterQuery: args.parameterQuery,
          details: Boolean(args.details),
          limit: clampLimit(args.limit, 50),
          offset: clampOffset(args.offset),
          fields: args.fields,
        });

      case "study_describe": {
        const def = await service.describe(sanitizeStudyTarget(args.study));
        return projectFields(def, args.fields);
      }

      case "study_schema":
        return service.schema(sanitizeStudyTarget(args.study));

      case "study_validate":
        return service.validate(sanitizeStudyTarget(args.spec));

      case "study_import_workload":
        {
          const imported = await service.importWorkload({
            id: args.id,
            sources: args.sources,
            filters: args.filters,
            capacities: args.capacities,
            horizonSeconds: args.horizonSeconds,
            includeBaseline: args.includeBaseline,
          });
          const registered = await service.register(imported.spec);
          return {
            id: registered.id,
            template: registered.template,
            relativePath: registered.relativePath,
            seedCount: Array.isArray(registered.spec?.seeds) ? registered.spec.seeds.length : 0,
          };
        }

      case "study_plan":
        return service.plan(sanitizeStudyTarget(args.study), {
          jobs: args.jobs,
          seeds: args.seeds,
          steps: args.steps,
          arms: args.arms,
          parameters: args.parameters,
          budget: args.budget,
          fidelitySelection: args.fidelitySelection,
        });

      case "study_estimate":
        return service.estimate(sanitizeStudyTarget(args.study), {
          jobs: args.jobs,
          seeds: args.seeds,
          steps: args.steps,
          arms: args.arms,
          parameters: args.parameters,
          budget: args.budget,
          fidelitySelection: args.fidelitySelection,
        });

      case "study_run": {
        const target = sanitizeStudyTarget(args.study);
        const planned = await service.plan(target, {
          jobs: args.jobs,
          seeds: args.seeds,
          steps: args.steps,
          arms: args.arms,
          parameters: args.parameters,
          budget: args.budget,
        });
        const totalTrials = planned.trials.totalTrials;
        const autoBackground = args.background === undefined && totalTrials > 8;
        const effectiveBackground = args.background !== undefined ? Boolean(args.background) : autoBackground;

        const runOut = await service.run(target, {
          jobs: args.jobs,
          background: effectiveBackground,
          seeds: args.seeds,
          steps: args.steps,
          arms: args.arms,
          parameters: args.parameters,
          budget: args.budget,
          idempotencyKey: args.idempotencyKey,
          signal: callCtx.signal,
          onEvent: !effectiveBackground && callCtx.progressToken !== undefined
            ? ev => {
              if (ev.type === "study.started" || ev.type === "trial.completed") {
                callCtx.notify({
                  jsonrpc: "2.0",
                  method: "notifications/progress",
                  params: {
                    progressToken: callCtx.progressToken,
                    progress: ev.progress?.completedTrials ?? 0,
                    total: ev.progress?.totalTrials ?? totalTrials,
                    message: `${ev.type}: ${ev.progress?.completedTrials ?? 0}/${ev.progress?.totalTrials ?? totalTrials} trials`,
                  },
                });
              }
            }
            : undefined,
        });

        if (effectiveBackground) {
          return {
            ...runOut,
            autoBackgrounded: autoBackground,
            nextSteps: {
              pollStatusTool: "study_status",
              streamEventsTool: "study_events",
              fetchResultsTool: "study_results",
            },
          };
        }
        // Omit bulky raw `trials` by default from MCP `study_run` summary (`study_results` with `includeTrials: true` paginates them)
        const { trials: _rawTrials, manifest: _rawManifest, ...conciseRun } = /** @type {any} */ (runOut);
        return {
          ...conciseRun,
          trialCount: Array.isArray(_rawTrials) ? _rawTrials.length : totalTrials,
        };
      }

      case "study_runs":
        return service.runs({
          status: args.status,
          studyId: args.studyId,
          limit: clampLimit(args.limit, 50),
          offset: clampOffset(args.offset),
          fields: args.fields,
        });

      case "study_status":
        return service.status(String(args.runId ?? ""));

      case "study_events":
        return service.events(String(args.runId ?? ""), {
          cursor: clampOffset(args.cursor),
          limit: clampLimit(args.limit, 50),
          types: args.types,
        });

      case "study_cancel":
        return service.cancel(String(args.runId ?? ""), { reason: args.reason });

      case "study_resume": {
        const st = service.status(String(args.runId ?? ""));
        const remaining = Math.max(0, (st.progress?.totalTrials ?? 0) - (st.progress?.completedTrials ?? 0));
        const effectiveBg = args.background !== undefined ? Boolean(args.background) : remaining > 8;
        const resumed = await service.resume(String(args.runId ?? ""), {
          jobs: args.jobs,
          background: effectiveBg,
          budget: args.budget,
          signal: callCtx.signal,
        });
        const { trials: _omitT, manifest: _omitM, ...concise } = /** @type {any} */ (resumed);
        return concise;
      }

      case "study_adoption_cohort":
        return service.adoptionCohort(args.runIds, { requalify: args.requalify === true, jobs: args.jobs, signal: callCtx.signal });

      case "study_results":
        return service.results(String(args.runId ?? ""), {
          arm: args.arm,
          metric: args.metric,
          includeTrials: Boolean(args.includeTrials),
          limit: clampLimit(args.limit, 50),
          offset: clampOffset(args.offset),
          fields: args.fields,
        });

      case "study_compare":
        return service.compare(String(args.runA ?? ""), args.runB ? String(args.runB) : undefined, {
          armA: args.armA,
          armB: args.armB,
          referenceArm: args.referenceArm,
          metrics: args.metrics,
        });

      case "study_diagnose": {
        const diag = await service.diagnose(String(args.runId ?? ""));
        if (!args.audience) return diag;
        const explanation = diag.progress?.completedTrials === 0 ? null :
          await service.explain(String(args.runId ?? ""), { audience: args.audience });
        return { ...diag, explanation };
      }

      case "study_replay": {
        const rep = await service.replay(String(args.runId ?? ""), {
          jobs: args.jobs,
          trialIndex: args.trialIndex,
          signal: callCtx.signal,
        });
        const { trials: _omitReplayTrials, ...conciseReplay } = rep;
        return conciseReplay;
      }

      case "study_verify":
        return service.verify(String(args.runId ?? ""), {
          jobs: args.jobs,
          signal: callCtx.signal,
        });

      case "study_artifacts":
        return service.artifacts(String(args.runId ?? ""));

      case "study_capabilities":
        return service.capabilities();

      case "study_advanced":
        return service.advanced(String(args.operation ?? ""), args.params ?? {});

      default:
        throw validationStudyError(`Unknown tool: ${name}`);
    }
  }

  /**
   * Process one parsed JSON-RPC 2.0 message, emitting responses/notifications via `send`.
   * @param {any} msg
   * @param {(outMsg: Record<string, any>) => void} send
   */
  async function handleMessage(msg, send) {
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") {
      send({
        jsonrpc: "2.0",
        id: msg?.id ?? null,
        error: { code: -32600, message: "Invalid JSON-RPC 2.0 request." },
      });
      return;
    }

    // Notifications have no `id`
    if (msg.id === undefined || msg.id === null) {
      if (msg.method === "notifications/cancelled") {
        const reqKey = String(msg.params?.requestId ?? "");
        const active = inFlight.get(reqKey);
        if (active) {
          active.cancelled = true;
          active.controller.abort();
        }
      }
      return;
    }

    const reqId = msg.id;
    const reqKey = String(reqId);
    const base = { jsonrpc: "2.0", id: reqId };

    if (msg.method === "initialize") {
      send({
        ...base,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
          serverInfo: {
            name: "repotown",
            version: serverVersion,
          },
        },
      });
      return;
    }

    if (msg.method === "ping") {
      send({ ...base, result: {} });
      return;
    }

    if (msg.method === "tools/list") {
      send({ ...base, result: { tools } });
      return;
    }

    if (msg.method === "resources/list") {
      const recentRuns = service.runs({ limit: 20 }).runs;
      const resources = [
        {
          uri: "repotown://studies/catalog",
          name: "RepoTown Studies Catalog",
          description: "All built-in and locally registered RepoTown simulation studies.",
          mimeType: "application/json",
        },
        {
          uri: "repotown://studies/capabilities",
          name: "RepoTown Study Capabilities",
          description: "Supported operations, advanced research engines, lifecycle states, and event types.",
          mimeType: "application/json",
        },
        ...recentRuns.map(r => ({
          uri: `repotown://runs/${r.runId}/summary`,
          name: `Run ${r.runId} (${r.studyId})`,
          description: `Status: ${r.status} (${r.progress?.completedTrials ?? 0}/${r.progress?.totalTrials ?? 0} trials)`,
          mimeType: "application/json",
        })),
      ];
      send({ ...base, result: { resources } });
      return;
    }

    if (msg.method === "resources/templates/list") {
      send({ ...base, result: { resourceTemplates: [...RESOURCE_TEMPLATES] } });
      return;
    }

    if (msg.method === "resources/read") {
      try {
        const resPayload = await readResource(String(msg.params?.uri ?? ""));
        send({ ...base, result: resPayload });
      } catch (err) {
        send({
          ...base,
          error: {
            code: err instanceof StudyError && err.code === "ERR_NOT_FOUND" ? -32002 : -32602,
            message: /** @type {any} */ (err).message || String(err),
          },
        });
      }
      return;
    }

    if (msg.method === "tools/call") {
      const toolName = msg.params?.name;
      if (typeof toolName !== "string" || !toolSet.has(toolName)) {
        send({
          ...base,
          error: { code: -32602, message: `Unknown tool: "${String(toolName ?? "")}"` },
        });
        return;
      }

      const rawArguments = msg.params?.arguments ?? {};
      if (!rawArguments || typeof rawArguments !== "object" || Array.isArray(rawArguments)) {
        send({
          ...base,
          error: { code: -32602, message: "Tool arguments must be a JSON object." },
        });
        return;
      }

      const controller = new AbortController();
      const flight = { controller, cancelled: false };
      inFlight.set(reqKey, flight);
      const progressToken = msg.params?._meta?.progressToken;

      try {
        const resultData = await callTool(toolName, rawArguments, {
          signal: controller.signal,
          progressToken,
          notify: send,
        });
        if (flight.cancelled) return;
        const { payload: bounded, text } = boundPayloadSize(resultData);
        send({
          ...base,
          result: {
            content: [{ type: "text", text }],
            structuredContent: bounded,
            isError: false,
          },
        });
      } catch (err) {
        if (flight.cancelled) return;
        const errorObj = {
          ok: false,
          error: {
            code: /** @type {any} */ (err)?.code ?? "ERR_TOOL",
            message: /** @type {any} */ (err)?.message || String(err),
            ...(/** @type {any} */ (err)?.hint ? { hint: /** @type {any} */ (err).hint } : {}),
            ...(/** @type {any} */ (err)?.details !== undefined ? { details: /** @type {any} */ (err).details } : {}),
          },
        };
        send({
          ...base,
          result: {
            content: [{ type: "text", text: JSON.stringify(errorObj) }],
            structuredContent: errorObj,
            isError: true,
          },
        });
      } finally {
        inFlight.delete(reqKey);
      }
      return;
    }

    send({
      ...base,
      error: { code: -32601, message: `Method not found: ${String(msg.method)}` },
    });
  }

  /**
   * Serve newline-delimited JSON-RPC 2.0 messages over `{ input, output }` streams.
   * Concurrently processes requests so `notifications/cancelled` or `study_status` can run while `study_run` is active!
   * @param {{
   *   input?: NodeJS.ReadableStream,
   *   output?: { write: (chunk: string) => unknown }
   * }} [streams]
   */
  async function serveStdio(streams = {}) {
    const input = streams.input ?? process.stdin;
    const output = streams.output ?? process.stdout;
    const send = (/** @type {Record<string, any>} */ payload) => {
      output.write(`${JSON.stringify(payload)}\n`);
    };

    /** @type {Set<Promise<void>>} */
    const activeTasks = new Set();
    const rl = createInterface({ input, crlfDelay: Infinity });

    for await (const line of rl) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let parsed;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        send({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error: invalid JSON" },
        });
        continue;
      }
      const p = handleMessage(parsed, send).finally(() => {
        activeTasks.delete(p);
      });
      activeTasks.add(p);
    }

    if (activeTasks.size > 0) {
      await Promise.allSettled([...activeTasks]);
    }
  }

  return {
    service,
    tools,
    handleMessage,
    serveStdio,
  };
}
