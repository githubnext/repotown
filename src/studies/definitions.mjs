// Unified study definitions, ODD protocol extraction, CracktroSim worker Config/State
// introspection, JSON Schema (Draft 2020-12) generation, and variant authoring/validation.
// NOTE: Must never import public/engine/* at module load time so unbuilt checkouts work!
import { existsSync, readFileSync } from "node:fs";
import { glob, mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { REVIEW_EFFORT, VERIFICATION_MINUTES } from "../engine/playbooks/ai-trust.js";
import { testingTreatmentAudit } from "../engine/testing-contrasts.js";
import { gameplayGraders, gateVersion, policyVersion } from "../engine/gameplay-graders.js";
import {
  catalog, convergenceArmError, expandGameplaySpec, gameplayFamilies, isSnapshotExplore, selectStudyArms,
  shareLink, studyEntryForDesign, studyEntryForSpec, studyHistoricalDoc, studyId as STUDY_ID_PATTERN, studyLink, versionedStudy,
} from "../../public/studies.js";
import { completionEstimand } from "./convergence-report.mjs";
import { buildMetricsMetadata, humanizeMetricName } from "./semantics.mjs";

const DEFAULT_REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const builtins = new Map([...catalog, ...gameplayFamilies]);

export const DEFAULT_MAX_SEEDS = 64;
export const HARD_MAX_SEEDS = 512;
export const DEFAULT_MAX_TRIALS = 128;
export const HARD_MAX_TRIALS = 4096;

/**
 * Resolve the local studies registry directory (`<cwd>/.repotown/studies` or `REPOTOWN_STUDIES_DIR`).
 * @param {string} cwd
 * @param {Record<string, string | undefined>} [env]
 */
export function resolveStudiesDir(cwd, env = process.env) {
  return env?.REPOTOWN_STUDIES_DIR ? resolve(cwd, env.REPOTOWN_STUDIES_DIR) : resolve(cwd, ".repotown/studies");
}

export class StudyError extends Error {
  /**
   * @param {string} message
   * @param {{ code?: string, exitCode?: number, hint?: string, details?: unknown }} [opts]
   */
  constructor(message, opts = {}) {
    super(message);
    this.name = "StudyError";
    this.code = opts.code ?? "ERR_STUDY";
    this.exitCode = opts.exitCode ?? 1;
    if (opts.hint) this.hint = opts.hint;
    if (opts.details !== undefined) this.details = opts.details;
  }
}

export const notFoundStudyError = (message, hint) =>
  new StudyError(message, { code: "ERR_NOT_FOUND", exitCode: 4, hint });
export const validationStudyError = (message, details, hint) =>
  new StudyError(message, { code: "ERR_VALIDATION", exitCode: 3, details, hint });
export const conflictStudyError = (message, hint) =>
  new StudyError(message, { code: "ERR_CONFLICT", exitCode: 5, hint });
export const budgetStudyError = (message, details, hint) =>
  new StudyError(message, { code: "ERR_BUDGET", exitCode: 6, details, hint });

/** @type {WeakMap<object, {spec: any, source: "local", filePath: string}>} */
const LOCAL_CATALOG_INPUTS = new WeakMap();

/** @param {object} item */
export function localCatalogInput(item) {
  return LOCAL_CATALOG_INPUTS.get(item);
}

/** @type {Map<string, any>} */
const MODEL_DEF_CACHE = new Map();
/** @type {Promise<void>} */
let introspectMutex = Promise.resolve();

/**
 * Safely introspect a CracktroSim worker script's `simulator({ service, model, dt, capabilities, types, ... })`
 * registration without starting a simulation or importing `public/engine/*`.
 * @param {string} modelUrlHref
 */
export async function introspectWorkerModel(modelUrlHref) {
  if (MODEL_DEF_CACHE.has(modelUrlHref)) {
    return MODEL_DEF_CACHE.get(modelUrlHref);
  }
  const run = introspectMutex.then(async () => {
    if (MODEL_DEF_CACHE.has(modelUrlHref)) return;
    const prev = /** @type {any} */ (globalThis).CracktroSim;
    /** @type {any} */
    let captured = null;
    /** @type {any} */ (globalThis).CracktroSim = {
      ...(prev && typeof prev === "object" ? prev : {}),
      simulator(/** @type {any} */ def) {
        captured = def;
        return def;
      },
      statistics: {
        ...(prev?.statistics ?? {}),
        register(/** @type {string} */ engine, /** @type {any} */ def) {
          captured = { ...def, statisticalEngine: engine };
          return def;
        },
      },
    };
    try {
      await import(modelUrlHref);
    } finally {
      if (prev === undefined) {
        delete /** @type {any} */ (globalThis).CracktroSim;
      } else {
        /** @type {any} */ (globalThis).CracktroSim = prev;
      }
    }
    if (captured) {
      MODEL_DEF_CACHE.set(modelUrlHref, captured);
    }
  });
  introspectMutex = run.catch(() => {});
  await run;
  return MODEL_DEF_CACHE.get(modelUrlHref) ?? null;
}

const PROTO_SCALAR_MAP = {
  uint32: { jsonType: "integer", minimum: 0, maximum: 4294967295 },
  int32: { jsonType: "integer", minimum: -2147483648, maximum: 2147483647 },
  uint64: { jsonType: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
  int64: { jsonType: "integer", minimum: Number.MIN_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER },
  double: { jsonType: "number" },
  float: { jsonType: "number" },
  bool: { jsonType: "boolean" },
  string: { jsonType: "string" },
  bytes: { jsonType: "string", contentEncoding: "base64" },
};

/**
 * Infer parameter unit from parameter name.
 * @param {string} name
 */
function inferParameterUnit(name) {
  if (/(Hours|Hour)$/i.test(name)) return "hours";
  if (/(Minutes|Minute)$/i.test(name)) return "minutes";
  if (/(Days|Day)$/i.test(name)) return "days";
  if (/(Weeks|Week)$/i.test(name)) return "weeks";
  if (/budget|credits/i.test(name)) return "credits";
  if (/rate|probability|share/i.test(name)) return "fraction";
  if (/capacity|staff|reviewers|runners|repositories|pins|versions|slots/i.test(name)) return "count";
  return "unitless";
}

/**
 * Extract structured parameter metadata from a CracktroSim worker `Config` definition + recipe `arms`.
 * @param {any} simDef
 * @param {{ arms: Record<string, Record<string, any>>, reference?: string }} recipe
 */
export function extractParametersMetadata(simDef, recipe) {
  const configTypeName = simDef?.config || "Config";
  const messages = simDef?.types ?? {};
  const enums = simDef?.enums ?? {};
  const configFields = messages[configTypeName] ?? {};
  const armEntries = Object.entries(recipe.arms ?? {});
  const refArmName = recipe.reference && recipe.arms?.[recipe.reference]
    ? recipe.reference
    : (armEntries[0]?.[0] ?? null);
  const refArmConfig = refArmName ? (recipe.arms[refArmName] ?? {}) : {};

  /** @type {Set<string>} */
  const allNames = new Set(Object.keys(configFields));
  for (const [, cfg] of armEntries) {
    if (cfg && typeof cfg === "object") {
      for (const k of Object.keys(cfg)) allNames.add(k);
    }
  }

  const parameters = [];
  for (const name of allNames) {
    const fieldSpec = configFields[name];
    const fieldNumber = Array.isArray(fieldSpec) ? fieldSpec[0] : null;
    const protoType = Array.isArray(fieldSpec) ? String(fieldSpec[1]) : null;
    const label = Array.isArray(fieldSpec) ? fieldSpec[2] : undefined;
    const repeated = label === "repeated";
    const optional = label === "optional" || repeated || !fieldSpec;

    const observedValues = [];
    const seenJson = new Set();
    for (const [, cfg] of armEntries) {
      if (cfg && Object.hasOwn(cfg, name) && cfg[name] !== undefined) {
        const key = JSON.stringify(cfg[name]);
        if (!seenJson.has(key)) {
          seenJson.add(key);
          observedValues.push(cfg[name]);
        }
      }
    }

    let scalarInfo = protoType && Object.hasOwn(PROTO_SCALAR_MAP, protoType)
      ? PROTO_SCALAR_MAP[/** @type {keyof typeof PROTO_SCALAR_MAP} */ (protoType)]
      : null;
    if (!scalarInfo && observedValues.length > 0) {
      const sample = observedValues[0];
      if (typeof sample === "boolean") scalarInfo = { jsonType: "boolean" };
      else if (typeof sample === "number") scalarInfo = Number.isInteger(sample) ? { jsonType: "integer" } : { jsonType: "number" };
      else if (typeof sample === "string") scalarInfo = { jsonType: "string" };
      else if (Array.isArray(sample)) scalarInfo = { jsonType: "array" };
      else if (sample && typeof sample === "object") scalarInfo = { jsonType: "object" };
    }

    const enumChoices = protoType && Array.isArray(enums[protoType]) ? [...enums[protoType]] : null;
    const jsonType = repeated
      ? "array"
      : enumChoices
        ? "string"
        : protoType && messages[protoType]
          ? "object"
          : (scalarInfo?.jsonType ?? "string");

    const numericObserved = observedValues.filter((v) => typeof v === "number" && Number.isFinite(v));
    const observedRange = numericObserved.length > 0
      ? { min: Math.min(...numericObserved), max: Math.max(...numericObserved) }
      : null;

    const protoDefault = jsonType === "boolean"
      ? false
      : jsonType === "integer" || jsonType === "number"
        ? 0
        : jsonType === "string"
          ? (enumChoices ? enumChoices[0] : "")
          : jsonType === "array"
            ? []
            : null;
    const presentInAllArms = armEntries.length > 0 && armEntries.every(([, cfg]) =>
      cfg && Object.hasOwn(cfg, name) && cfg[name] !== undefined);
    const isRequired = !optional && presentInAllArms;
    const defaultValue = Object.hasOwn(refArmConfig, name) ? refArmConfig[name] : (optional ? null : protoDefault);
    const unit = inferParameterUnit(name);

    parameters.push({
      name,
      label: humanizeMetricName(name),
      fieldNumber,
      protoType: protoType ?? jsonType,
      jsonType,
      required: isRequired,
      repeated,
      unit,
      default: defaultValue,
      enum: enumChoices,
      range: {
        minimum: scalarInfo && "minimum" in scalarInfo && typeof scalarInfo.minimum === "number" ? scalarInfo.minimum : null,
        maximum: scalarInfo && "maximum" in scalarInfo && typeof scalarInfo.maximum === "number" ? scalarInfo.maximum : null,
        observedMin: observedRange?.min ?? null,
        observedMax: observedRange?.max ?? null,
      },
      observedValues,
      nestedFields: protoType && messages[protoType] ? messages[protoType] : null,
      description: `${humanizeMetricName(name)} (${protoType ?? jsonType}${isRequired ? ", required" : ", optional"}${observedValues.length ? `; template values: ${observedValues.slice(0, 6).map(v => JSON.stringify(v)).join(", ")}` : ""})`,
    });
  }

  return parameters;
}

/**
 * Parse ODD Markdown file under `spec/empirical/` to extract protocol sections and hypotheses.
 * @param {string} repoRoot
 * @param {string} oddRef
 */
export function parseOddProtocol(repoRoot, oddRef) {
  const [filePart, anchor = null] = String(oddRef || "").split("#");
  const relPath = `spec/empirical/${filePart}`;
  const fullPath = join(repoRoot, relPath);
  if (!filePart || !existsSync(fullPath)) {
    return {
      file: filePart || "",
      anchor,
      path: relPath,
      fullPath: null,
      exists: false,
      summary: null,
      sections: {},
    };
  }

  const raw = readFileSync(fullPath, "utf8");
  /** @type {Record<string, string>} */
  const sections = {};
  /** @type {Array<[string, RegExp]>} */
  const patterns = [
    ["purpose", /\*\*Purpose and patterns\.\*\*\s*([^\n]+(?:\n(?!\*\*|##)[^\n]+)*)/i],
    ["entitiesAndScales", /\*\*Entities, state and scales\.\*\*\s*([^\n]+(?:\n(?!\*\*|##)[^\n]+)*)/i],
    ["processesAndScheduling", /\*\*Processes and scheduling\.\*\*\s*([^\n]+(?:\n(?!\*\*|##)[^\n]+)*)/i],
    ["decisionsAndEmergence", /\*\*Decisions and emergence\.\*\*\s*([^\n]+(?:\n(?!\*\*|##)[^\n]+)*)/i],
    ["initialization", /\*\*Initialization\.\*\*\s*([^\n]+(?:\n(?!\*\*|##)[^\n]+)*)/i],
    ["inputs", /\*\*Inputs\.\*\*\s*([^\n]+(?:\n(?!\*\*|##)[^\n]+)*)/i],
    ["submodels", /\*\*Submodels\.\*\*\s*([^\n]+(?:\n(?!\*\*|##)[^\n]+)*)/i],
  ];
  for (const [key, rx] of patterns) {
    const m = rx.exec(raw);
    if (m) {
      sections[key] = m[1].replace(/\s+/g, " ").trim();
    }
  }

  let summary = sections.purpose ?? null;
  if (!summary) {
    const paragraphs = raw
      .split(/\n\s*\n/)
      .map(p => p.trim())
      .filter(p => p && !p.startsWith("#") && !p.startsWith("[") && !p.startsWith("|"));
    summary = paragraphs[0]?.replace(/\s+/g, " ").slice(0, 360) ?? null;
  }

  return {
    file: filePart,
    anchor,
    path: relPath,
    fullPath,
    exists: true,
    summary,
    sections,
  };
}

/**
 * Validate a single config object against extracted CracktroSim parameter descriptors.
 * @param {Record<string, any>} configObj
 * @param {ReturnType<typeof extractParametersMetadata>} paramSpecs
 * @param {string} atPath
 * @returns {Array<{ path: string, message: string }>}
 */
function validateConfigAgainstParams(configObj, paramSpecs, atPath) {
  /** @type {Array<{ path: string, message: string }>} */
  const errors = [];
  if (!configObj || typeof configObj !== "object" || Array.isArray(configObj)) {
    errors.push({ path: atPath, message: "Expected parameter configuration object." });
    return errors;
  }
  const byName = new Map(paramSpecs.map(p => [p.name, p]));
  for (const [key, val] of Object.entries(configObj)) {
    if (val === undefined) continue;
    const spec = byName.get(key);
    if (!spec) {
      errors.push({
        path: `${atPath}.${key}`,
        message: `Unknown parameter "${key}". Valid parameters: ${paramSpecs.map(p => p.name).join(", ") || "(none)"}.`,
      });
      continue;
    }
    if (spec.repeated) {
      if (!Array.isArray(val)) {
        errors.push({ path: `${atPath}.${key}`, message: `Expected array for repeated parameter "${key}".` });
      }
      continue;
    }
    if (spec.jsonType === "integer") {
      if (typeof val !== "number" || !Number.isInteger(val)) {
        errors.push({ path: `${atPath}.${key}`, message: `Expected integer for "${key}", got ${typeof val}.` });
      } else {
        if (spec.range.minimum !== null && val < spec.range.minimum) {
          errors.push({ path: `${atPath}.${key}`, message: `Value ${val} for "${key}" is below minimum ${spec.range.minimum}.` });
        }
        if (spec.range.maximum !== null && val > spec.range.maximum) {
          errors.push({ path: `${atPath}.${key}`, message: `Value ${val} for "${key}" exceeds maximum ${spec.range.maximum}.` });
        }
      }
    } else if (spec.jsonType === "number") {
      if (typeof val !== "number" || !Number.isFinite(val)) {
        errors.push({ path: `${atPath}.${key}`, message: `Expected finite number for "${key}".` });
      }
    } else if (spec.jsonType === "boolean") {
      if (typeof val !== "boolean") {
        errors.push({ path: `${atPath}.${key}`, message: `Expected boolean for "${key}".` });
      }
    } else if (spec.jsonType === "string") {
      if (typeof val !== "string") {
        errors.push({ path: `${atPath}.${key}`, message: `Expected string for "${key}".` });
      } else if (spec.enum && !spec.enum.includes(val)) {
        errors.push({ path: `${atPath}.${key}`, message: `Invalid enum value "${val}" for "${key}". Expected one of: ${spec.enum.join(", ")}.` });
      }
    } else if (spec.jsonType === "object") {
      if (!val || typeof val !== "object" || Array.isArray(val)) {
        errors.push({ path: `${atPath}.${key}`, message: `Expected object for "${key}".` });
      }
    }
  }
  for (const spec of paramSpecs) {
    if (spec.required && (configObj[spec.name] === undefined || configObj[spec.name] === null)) {
      errors.push({ path: `${atPath}.${spec.name}`, message: `Missing required parameter "${spec.name}".` });
    }
  }
  return errors;
}

/**
 * List built-in and (optionally) locally registered studies in `.repotown/studies/`.
 * @param {{ cwd?: string, repoRoot?: string, env?: Record<string, string | undefined>, source?: string, includeLocal?: boolean, query?: string }} [options]
 */
export async function listStudyCatalog(options = {}) {
  const cwd = options.cwd ?? process.cwd();
  const repoRoot = options.repoRoot ?? DEFAULT_REPO_ROOT;
  const includeLocal = options.includeLocal !== false;
  const sourceFilter = options.source ?? "all";

  const items = [];
  if (sourceFilter === "all" || sourceFilter === "builtin") {
    for (const entry of builtins.values()) {
      const historicalDoc = studyHistoricalDoc(entry);
      items.push({
        id: entry.id,
        template: entry.template ?? entry.id,
        title: entry.title,
        question: entry.question,
        odd: entry.odd,
        oddPath: `spec/empirical/${entry.odd.split("#")[0]}`,
        historicalDoc,
        exploreMode: isSnapshotExplore(entry) ? "worker-snapshot" : "live-town-replay",
        metrics: [...entry.metrics],
        measurementVersion: entry.measurementVersion ?? 1,
        source: "builtin",
      });
    }
  }

  if (includeLocal && (sourceFilter === "all" || sourceFilter === "local")) {
    const localDir = resolveStudiesDir(cwd, options.env);
    try {
      const names = [];
      for await (const file of glob("*.json", { cwd: localDir })) {
        names.push(file.slice(0, -5));
      }
      for (const name of names.sort()) {
        const filePath = join(localDir, `${name}.json`);
        const raw = JSON.parse(await readFile(filePath, "utf8"));
        const templateId = raw.template ?? raw.from ?? raw.id;
        const templateEntry = catalog.get(templateId);
        const historicalDoc = studyHistoricalDoc(templateEntry);
        const item = {
          id: raw.id ?? name,
          template: templateId,
          title: raw.title ?? (templateEntry ? `${templateEntry.title} (local)` : name),
          question: raw.question ?? templateEntry?.question ?? "",
          odd: templateEntry?.odd ?? "",
          oddPath: templateEntry?.odd ? `spec/empirical/${templateEntry.odd.split("#")[0]}` : null,
          historicalDoc,
          exploreMode: templateEntry && !isSnapshotExplore(templateEntry) ? "live-town-replay" : "worker-snapshot",
          metrics: templateEntry ? [...templateEntry.metrics] : [],
          measurementVersion: versionedStudy(templateId) && raw.measurementVersion !== undefined
            ? raw.measurementVersion : (templateEntry?.measurementVersion ?? 1),
          source: "local",
        };
        const spec = raw && typeof raw === "object" && !Array.isArray(raw) ? { ...raw, id: item.id } : raw;
        LOCAL_CATALOG_INPUTS.set(item, { spec, source: "local", filePath });
        items.push(item);
      }
    } catch (err) {
      if (/** @type {any} */ (err)?.code !== "ENOENT") throw err;
    }
  }

  const query = options.query?.trim().toLowerCase();
  const filtered = query
    ? items.filter(item =>
      [item.id, item.template, item.title, item.question, item.odd, ...item.metrics]
        .some(field => String(field ?? "").toLowerCase().includes(query)),
    )
    : items;

  void repoRoot;
  return filtered;
}

/**
 * Load raw study spec from ID, `.repotown/studies/<id>.json`, JSON file path, or object.
 * @param {string | Record<string, any>} idOrSpec
 * @param {{ cwd?: string, repoRoot?: string, env?: Record<string, string | undefined>, allowExternalFiles?: boolean }} [context]
 */
export async function loadStudySpecInput(idOrSpec, context = {}) {
  const cwd = context.cwd ?? process.cwd();
  const allowExternalFiles = context.allowExternalFiles !== false;

  if (idOrSpec && typeof idOrSpec === "object" && !Array.isArray(idOrSpec)) {
    return { spec: structuredClone(idOrSpec), source: "inline", filePath: null };
  }

  if (typeof idOrSpec !== "string" || !idOrSpec.trim()) {
    throw validationStudyError("Expected a non-empty study ID, path, or specification object.");
  }

  const trimmed = idOrSpec.trim();
  if (trimmed.endsWith(".json") || trimmed.includes("/") || trimmed.includes("\\")) {
    if (!allowExternalFiles) {
      // Under MCP strict sandboxing, only allow files inside `<cwd>/.repotown/studies/`
      const candidate = resolve(cwd, trimmed);
      const localRoot = resolveStudiesDir(cwd, context.env);
      const rel = relative(localRoot, candidate);
      if (isAbsolute(rel) || rel === ".." || rel.startsWith(`..${sep}`)) {
        throw validationStudyError("External file paths outside .repotown/studies are not permitted.");
      }
    }
    const targetPath = resolve(cwd, trimmed);
    if (!existsSync(targetPath)) {
      throw notFoundStudyError(`Study file not found: ${trimmed}`);
    }
    let parsed;
    try {
      parsed = JSON.parse(await readFile(targetPath, "utf8"));
    } catch (err) {
      throw validationStudyError(`Invalid JSON in ${trimmed}: ${/** @type {any} */ (err).message}`);
    }
    return { spec: parsed, source: "file", filePath: targetPath };
  }

  if (builtins.has(trimmed)) {
    return { spec: { id: trimmed, template: trimmed }, source: "builtin", filePath: null };
  }

  if (!STUDY_ID_PATTERN.test(trimmed)) {
    throw validationStudyError(
      `Invalid study ID "${trimmed}". Study IDs must match /^[a-z][a-z0-9-]{0,47}$/.`,
      { id: trimmed },
    );
  }

  const localPath = join(resolveStudiesDir(cwd, context.env), `${trimmed}.json`);
  if (existsSync(localPath)) {
    const parsed = JSON.parse(await readFile(localPath, "utf8"));
    return { spec: parsed, source: "local", filePath: localPath };
  }

  throw notFoundStudyError(
    `Unknown study: ${trimmed}`,
    "Run 'repotown studies list' to view available built-in and local studies.",
  );
}

const ALLOWED_SPEC_KEYS = new Set([
  "id",
  "family",
  "template",
  "from",
  "title",
  "question",
  "hypothesis",
  "seeds",
  "steps",
  "arms",
  "parameters",
  "budget",
  "privacy",
  "privateEnterprise",
  "measurementVersion",
]);

/**
 * Validate and normalize a study specification, resolving its template recipe, worker schema,
 * arm configs, parameter overrides, and ordered trial plan.
 * @param {string | Record<string, any>} specOrId
 * @param {{
 *   cwd?: string,
 *   repoRoot?: string,
 *   env?: Record<string, string | undefined>,
 *   allowExternalFiles?: boolean,
 *   catalogInput?: {spec: any, source: "local", filePath: string},
 *   overrides?: {
 *     seed?: number,
 *     seeds?: number[],
 *     steps?: number,
 *     arms?: string[] | Record<string, Record<string, any>>,
 *     parameters?: Record<string, any>,
 *     budget?: Record<string, any>
 *   }
 * }} [context]
 */
export async function validateAndResolveStudy(specOrId, context = {}) {
  const cwd = context.cwd ?? process.cwd();
  const repoRoot = context.repoRoot ?? DEFAULT_REPO_ROOT;
  /** @type {Array<{ path: string, message: string }>} */
  const errors = [];
  /** @type {Array<{ path: string, message: string }>} */
  const warnings = [];

  let loaded;
  try {
    loaded = context.catalogInput ?? await loadStudySpecInput(specOrId, context);
  } catch (err) {
    if (err instanceof StudyError && err.code === "ERR_NOT_FOUND") throw err;
    return {
      valid: false,
      errors: [{ path: "$", message: /** @type {any} */ (err).message }],
      warnings,
      normalized: null,
      resolved: null,
    };
  }

  const rawSpec = loaded.spec;
  if (!rawSpec || typeof rawSpec !== "object" || Array.isArray(rawSpec)) {
    return {
      valid: false,
      errors: [{ path: "$", message: "Study specification must be a JSON object." }],
      warnings,
      normalized: null,
      resolved: null,
    };
  }

  // Security: never allow custom worker/model URLs in user/agent specs unless it's a direct standalone recipe file
  if ("model" in rawSpec && loaded.source !== "file") {
    errors.push({ path: "$.model", message: "Custom worker model URLs are prohibited; reference a trusted built-in template." });
  }

  // Standalone recipe file support (e.g., `public/cracktro/studies/dummy.json`)
  const isStandaloneRecipeFile = loaded.source === "file" && typeof rawSpec.model === "string" && !rawSpec.template && !rawSpec.from;
  if (isStandaloneRecipeFile && loaded.filePath) {
    const realRecipe = resolve(loaded.filePath);
    const trustedStudiesDir = resolve(repoRoot, "public/cracktro/studies");
    const relToTrusted = relative(trustedStudiesDir, realRecipe);
    const modelUrl = new URL(rawSpec.model, pathToFileURL(realRecipe));
    const modelPath = fileURLToPath(modelUrl);
    const relModelToTrusted = relative(trustedStudiesDir, resolve(modelPath));
    if (isAbsolute(relModelToTrusted) || relModelToTrusted === ".." || relModelToTrusted.startsWith(`..${sep}`)) {
      errors.push({ path: "$.model", message: "Recipe model must resolve to a trusted local worker under public/cracktro/studies/." });
      return { valid: false, errors, warnings, normalized: null, resolved: null };
    }
    const inferredId = realRecipe.split(sep).at(-1)?.replace(/\.json$/, "") ?? "custom-recipe";
    const templateEntry = catalog.get(inferredId);
    if (templateEntry && !(isAbsolute(relToTrusted) || relToTrusted.startsWith(`..${sep}`))) {
      // Built-in recipe file passed by path
      loaded = { spec: { id: inferredId, template: inferredId }, source: "builtin", filePath: realRecipe };
    }
  }

  let spec = { ...loaded.spec };
  if (spec.from && !spec.template) {
    spec.template = spec.from;
  }
  if (gameplayFamilies.has(spec.family ?? spec.template ?? spec.id)) {
    const { gameDefinition } = await import("../engine/gameplay-definition.js");
    try {
      spec = expandGameplaySpec(spec, gameDefinition);
    } catch (error) {
      errors.push({ path: "$.arms", message: error.message });
      return { valid: false, errors, warnings, normalized: null, resolved: null };
    }
  }
  const templateId = spec.template ?? spec.id;
  const catalogEntry = catalog.get(templateId);
  if (!catalogEntry) {
    errors.push({
      path: "$.template",
      message: `Unknown study template "${templateId ?? ""}". Choose one of the ${catalog.size} built-in templates.`,
    });
    return { valid: false, errors, warnings, normalized: null, resolved: null };
  }
  let entry;
  try {
    entry = studyEntryForSpec(spec, catalogEntry);
  } catch (error) {
    errors.push({ path: "$.measurementVersion", message: error.message });
    return { valid: false, errors, warnings, normalized: null, resolved: null };
  }

  for (const key of Object.keys(spec)) {
    if (!ALLOWED_SPEC_KEYS.has(key)) {
      errors.push({ path: `$.${key}`, message: `Unsupported field "${key}" in study specification.` });
    }
  }

  const id = spec.id ?? templateId;
  if (typeof id !== "string" || !STUDY_ID_PATTERN.test(id)) {
    errors.push({
      path: "$.id",
      message: `Invalid study ID "${id}". Must match /^[a-z][a-z0-9-]{0,47}$/.`,
    });
  } else if (loaded.source !== "builtin" && catalog.has(id) && (loaded.source === "local" || id !== templateId)) {
    errors.push({
      path: "$.id",
      message: `Study ID "${id}" conflicts with a built-in study. Choose a distinct lowercase ID.`,
    });
  } else if (loaded.source !== "builtin" && id === templateId && Object.keys(spec).some(k => !["id", "template"].includes(k))) {
    // Allow ephemeral run overrides when source === "inline" and no explicit custom id was given,
    // otherwise flag shadowing when authoring/validating a variant with the exact built-in ID.
    if (spec.id === templateId && spec.from) {
      errors.push({
        path: "$.id",
        message: `Variant ID "${id}" cannot reuse built-in template ID "${templateId}".`,
      });
    }
  }

  const recipeFilePath = join(repoRoot, "public/cracktro/studies", `${templateId}.json`);
  const recipeUrl = pathToFileURL(recipeFilePath);
  const recipe = JSON.parse(await readFile(recipeFilePath, "utf8"));
  const expectedModel = `./${templateId}.js`;
  if (recipe.model !== expectedModel) {
    errors.push({ path: "$.model", message: `Unexpected model "${recipe.model}" in template ${templateId}.` });
  }
  const workerFilePath = fileURLToPath(new URL(recipe.model, recipeUrl));
  const simDef = await introspectWorkerModel(pathToFileURL(workerFilePath).href);
  const parameterSpecs = extractParametersMetadata(simDef, recipe);
  if (templateId === "ai-trust" || simDef?.types?.Config?.reviewEffort) {
    for (const parameter of parameterSpecs) {
      if (parameter.name === "reviewEffort") {
        if (templateId !== "agent-adoption-verification") parameter.default ??= REVIEW_EFFORT.default;
        parameter.enum = [...REVIEW_EFFORT.choices];
        parameter.description = "simulation.aiTrust.reviewEffort: verification/legacy override agent work only; baseline samples all, fixed overrides all, matched keys on task/revision and risk-based uses visible signals. Changing policy alone preserves perceived cost.";
      }
      if (parameter.name === "minutes") {
        parameter.unit = "productive minutes per size unit";
        parameter.range.maximum = VERIFICATION_MINUTES.maximum;
        parameter.description = `simulation.aiTrust.verificationMinutes: perceived delegation cost and default agent review work. Zero inherits the scenario policy; positive values override it. Native default outside Studies: ${VERIFICATION_MINUTES.default}.`;
      }
    }
  }
  const gameplay = templateId === "going-viral" ? await import("../engine/gameplay-definition.js") : null;
  if (gameplay) {
    const defaults = gameplay.gameSettings(gameplay.goingViral, {});
    for (const parameter of parameterSpecs) {
      const limits = { decisions: [1, 8], repetition: [1, 52], growth: [0, 1000], developers: [1, 4], gameVersion: [1, 65535] }[parameter.name];
      if (limits) [parameter.range.minimum, parameter.range.maximum] = limits;
      if (Object.hasOwn(defaults, parameter.name)) {
        parameter.unit = { decisions: "decisions/week", growth: "customers/week", developers: "people", repetition: "requests" }[parameter.name];
        parameter.default = defaults[parameter.name];
      }
      if (parameter.name === "definition") parameter.description = "JSON-encoded campaign.games contribution (default: Going Viral).";
      if (parameter.name === "developers") parameter.enum = gameplay.developerCounts;
      if (parameter.name === "policy") parameter.enum = gameplay.goingViral.policies.filter(p => !["human", "llm"].includes(p));
    }
  }

  const overrides = context.overrides ?? {};
  const effectiveBudget = {
    ...(recipe.budget && typeof recipe.budget === "object" ? recipe.budget : {}),
    ...(entry.budget && typeof entry.budget === "object" ? entry.budget : {}),
    ...(spec.budget && typeof spec.budget === "object" ? spec.budget : {}),
    ...(overrides.budget && typeof overrides.budget === "object" ? overrides.budget : {}),
  };
  const explicitMaxTrials = typeof effectiveBudget.maxTrials === "number" && Number.isFinite(effectiveBudget.maxTrials) && effectiveBudget.maxTrials > DEFAULT_MAX_TRIALS
    ? Math.min(HARD_MAX_TRIALS, Math.floor(effectiveBudget.maxTrials))
    : DEFAULT_MAX_TRIALS;
  const maxSeedsLimit = explicitMaxTrials > DEFAULT_MAX_TRIALS ? HARD_MAX_SEEDS : DEFAULT_MAX_SEEDS;

  const effectiveSeeds = overrides.seeds
    ?? (overrides.seed !== undefined ? [overrides.seed] : undefined)
    ?? spec.seeds
    ?? recipe.seeds;

  const isUint32 = (/** @type {any} */ n) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
  if (!Array.isArray(effectiveSeeds) || effectiveSeeds.length === 0 || effectiveSeeds.length > maxSeedsLimit) {
    errors.push({ path: "$.seeds", message: `Choose between 1 and ${maxSeedsLimit} distinct uint32 seeds.` });
  } else {
    if (!effectiveSeeds.every(isUint32)) {
      errors.push({ path: "$.seeds", message: "Every seed must be a non-negative uint32 integer (0..4294967295)." });
    }
    if (new Set(effectiveSeeds).size !== effectiveSeeds.length) {
      errors.push({ path: "$.seeds", message: "Seeds must be distinct (duplicate seeds detected)." });
    }
    if (effectiveSeeds.length < 4) {
      warnings.push({
        path: "$.seeds",
        message: `Using ${effectiveSeeds.length} seed(s) (< 4) limits statistical power; comparative decisions will report "insufficient-evidence".`,
      });
    }
  }

  const effectiveSteps = overrides.steps ?? spec.steps ?? recipe.steps;
  if (typeof effectiveSteps !== "number" || !Number.isInteger(effectiveSteps) || effectiveSteps < 1 || effectiveSteps > recipe.steps) {
    errors.push({
      path: "$.steps",
      message: `Steps must be an integer between 1 and ${recipe.steps} (got ${JSON.stringify(effectiveSteps)}).`,
    });
  }

  const family = spec.family;
  const rawArms = overrides.arms ?? spec.arms ?? Object.keys(recipe.arms);
  const pinnedArms = gameplay && spec.arms && !Array.isArray(spec.arms) ? spec.arms : null;
  const paramOverrides = {
    ...(spec.parameters && typeof spec.parameters === "object" ? spec.parameters : {}),
    ...(overrides.parameters && typeof overrides.parameters === "object" ? overrides.parameters : {}),
  };

  /** @type {Record<string, Record<string, any>>} */
  const resolvedArms = {};
  let selected = rawArms;
  if (Array.isArray(rawArms)) {
    try {
      selected = selectStudyArms(pinnedArms ?? recipe.arms, rawArms, family ?? templateId);
    } catch (error) {
      errors.push({ path: "$.arms", message: error.message });
      return { valid: false, errors, warnings, normalized: null, resolved: null };
    }
  }
  if (selected && typeof selected === "object") {
    const entries = Object.entries(selected);
    if (!entries.length) {
      errors.push({ path: "$.arms", message: "Provide at least one named arm configuration." });
    }
    for (const [armName, armCfg] of entries) {
      if (!armName.trim()) {
        errors.push({ path: "$.arms", message: "Arm names must be non-empty strings." });
        continue;
      }
      const baseCfg = Object.hasOwn(recipe.arms, armName) ? recipe.arms[armName] : {};
      if (!armCfg || typeof armCfg !== "object" || Array.isArray(armCfg)) {
        errors.push({ path: `$.arms["${armName}"]`, message: `Arm "${armName}" configuration must be an object.` });
        continue;
      }
      resolvedArms[armName] = { ...baseCfg, ...armCfg, ...paramOverrides };
    }
  } else {
    errors.push({ path: "$.arms", message: "Expected an array of template arm names or a map of arm configurations." });
  }

  // Validate each resolved arm's config against the worker's CracktroSim Config schema
  for (const [armName, armCfg] of Object.entries(resolvedArms)) {
    errors.push(...validateConfigAgainstParams(armCfg, parameterSpecs, `$.arms["${armName}"]`));
    if (templateId === "cross-model-convergence") {
      const message = convergenceArmError(recipe, armName, armCfg);
      if (message) errors.push({ path: `$.arms["${armName}"].mask`, message });
    }
    if ((templateId.startsWith("testing-") || versionedStudy(templateId)) && armCfg.measurementVersion !== undefined &&
        armCfg.measurementVersion !== (entry.measurementVersion ?? 1)) {
      errors.push({
        path: `$.arms["${armName}"].measurementVersion`,
        message: "Worker measurement version must match the Study protocol.",
      });
    }
    if (gameplay) {
      try {
        // Pin the full contribution in each persisted trial, including author overrides.
        armCfg.definition ??= gameplay.goingViralDefinition;
        const game = gameplay.defineGame(JSON.parse(armCfg.definition));
        gameplay.gameSettings(game, armCfg);
        if (game.version !== armCfg.gameVersion || effectiveSteps > game.pacing.weeks)
          throw new Error("Game version or simulation horizon does not match the definition");
        if (!game.policies.includes(armCfg.policy) || ["llm", "human"].includes(armCfg.policy))
          throw new Error("Use a supported synthetic policy. Participant evidence belongs in the workshop.");
      } catch (error) {
        errors.push({ path: `$.arms["${armName}"]`, message: error.message });
      }
    }
  }

  if (templateId === "agent-adoption-verification") {
    const { options, delegationPolicies, testingModes, validateDesign } = await import("../engine/adoption-treatment.js");
    for (const parameter of parameterSpecs) {
      if (Object.hasOwn(options, parameter.name)) parameter.enum = [...options[parameter.name]];
      if (parameter.name === "delegation") parameter.enum = [...delegationPolicies];
      if (parameter.name === "testingMode") parameter.enum = [...testingModes];
      if (parameter.name === "agentHazard") {
        parameter.range.minimum = 0.5;
        parameter.range.maximum = 2.5;
        parameter.unit = "relative initial defect intensity";
        parameter.description = "Delegated initial count intensity relative to the sponsor at equal surface. Omit for native quality.";
      }
      if (parameter.name === "specialist") parameter.description = "Restrict Eli to API work in the matched natural panel.";
      if (parameter.name === "extraSession") parameter.description = "Allow each author two concurrent agent sessions instead of one.";
      if (parameter.name === "compressedIntake") parameter.description = "Release day three tasks on day two, preserving task identity and volume.";
      if (parameter.name === "structuralDetection") parameter.description = "Trace generated checks through defect recognition and confirmation.";
      if (parameter.name === "sessionTrace") parameter.description = "Trace second-session opportunities, claims and active execution.";
      if (parameter.name === "supervisionCapacity") {
        parameter.description = "Concurrent sessions per author before supervision overload in a traced adoption trial.";
        parameter.range.minimum = 1;
        parameter.range.maximum = 32;
      }
      if (parameter.name === "mask") parameter.range.maximum = 7;
      if (parameter.name === "verificationMinutes") {
        parameter.range.minimum = VERIFICATION_MINUTES.minimum;
        parameter.range.maximum = VERIFICATION_MINUTES.maximum;
        parameter.description = "Fixed productive minutes per size unit and perceived review cost. Hold at 15 across policies.";
      }
    }
    try {
      validateDesign(resolvedArms);
      entry = studyEntryForDesign(entry, resolvedArms);
    } catch (error) {
      errors.push({ path: "$.arms", message: error.message });
    }
  }
  const armCount = Object.keys(resolvedArms).length;
  const seedCount = Array.isArray(effectiveSeeds) ? effectiveSeeds.length : 0;
  if (armCount * seedCount > explicitMaxTrials) {
    errors.push({
      path: "$",
      message: `Study design requests ${armCount * seedCount} trials (${armCount} arms × ${seedCount} seeds), exceeding the ${explicitMaxTrials}-trial safety ceiling.`,
    });
  }

  for (const [bKey, bVal] of Object.entries(effectiveBudget)) {
    if (bVal === undefined || bVal === null) continue;
    if (!["budgetSeconds", "maxTrials", "maxWorkers", "maxIterations", "researchBudget", "maxInferenceCalls", "maxAiCredits"].includes(bKey)) {
      errors.push({ path: `$.budget.${bKey}`, message: `Unknown budget field "${bKey}".` });
    } else if (typeof bVal !== "number" || !Number.isFinite(bVal) || bVal < 0) {
      errors.push({ path: `$.budget.${bKey}`, message: `Budget "${bKey}" must be a non-negative finite number.` });
    } else if (bKey === "maxTrials" && (!Number.isInteger(bVal) || bVal < 1 || bVal > HARD_MAX_TRIALS)) {
      errors.push({ path: `$.budget.${bKey}`, message: `Budget "maxTrials" must be an integer between 1 and ${HARD_MAX_TRIALS}.` });
    }
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      warnings,
      normalized: null,
      resolved: null,
    };
  }

  const batchSteps = Math.min(effectiveSteps, recipe.batchSteps ?? effectiveSteps);
  const design = {
    model: recipe.model,
    seeds: [...effectiveSeeds],
    steps: effectiveSteps,
    batchSteps,
    arms: resolvedArms,
  };

  const modelHref = new URL(recipe.model, recipeUrl).href;
  const trialsPlan = Object.entries(resolvedArms).flatMap(([arm, config], armIdx) =>
    effectiveSeeds.map((seed, seedIdx) => ({
      trialIndex: armIdx * effectiveSeeds.length + seedIdx,
      trialId: `${arm}#seed-${seed}`,
      model: modelHref,
      arm,
      seed,
      steps: effectiveSteps,
      batchSteps,
      config: versionedStudy(templateId) && entry.measurementVersion === 2
        ? { ...config, measurementVersion: 2 }
        : config,
    })),
  );

  // Build normalized portable spec when possible
  const isPortableArms = Array.isArray(rawArms) && !pinnedArms && Object.keys(paramOverrides).length === 0;
  /** @type {Record<string, any>} */
  const normalized = {
    id,
    ...(spec.family && { family: spec.family }),
    ...(versionedStudy(templateId) ? { measurementVersion: entry.measurementVersion } : {}),
    ...(id !== templateId || spec.template ? { template: templateId } : {}),
    ...(family || JSON.stringify(effectiveSeeds) !== JSON.stringify(recipe.seeds) ? { seeds: [...effectiveSeeds] } : {}),
    ...(family || effectiveSteps !== recipe.steps ? { steps: effectiveSteps } : {}),
    ...(isPortableArms && JSON.stringify(rawArms) !== JSON.stringify(Object.keys(recipe.arms))
      ? { arms: [...rawArms] }
      : !isPortableArms
        ? { arms: resolvedArms }
        : {}),
    ...(Object.keys(paramOverrides).length > 0 ? { parameters: paramOverrides } : {}),
    ...(spec.question ? { question: spec.question } : {}),
    ...(spec.hypothesis ? { hypothesis: spec.hypothesis } : {}),
    ...(Object.keys(effectiveBudget).length > 0 ? { budget: effectiveBudget } : {}),
    ...(spec.privacy ? { privacy: spec.privacy } : {}),
  };

  const stateFields = simDef?.types?.[simDef?.state || "State"] ?? {};
  const metricsMeta = buildMetricsMetadata(entry, stateFields);
  const odd = parseOddProtocol(repoRoot, entry.odd);
  const referenceArm = recipe.reference && Object.hasOwn(resolvedArms, recipe.reference)
    ? recipe.reference
    : Object.keys(resolvedArms)[0];

  const primary = metricsMeta.find(m => m.role === "primary") ?? metricsMeta[0] ?? null;
  const endpoints = gameplay ? metricsMeta.filter(m => m.role === "primary") : [primary];
  const candidateArms = Object.keys(resolvedArms).filter(a => a !== referenceArm);
  const convergence = templateId === "cross-model-convergence";
  const hypotheses = endpoints.map((primaryMetric, index) => ({
    id: `H${index + 1}`,
    statement: convergence ? `Paired review completions and factorial effects agree across resolutions within ${completionEstimand.tolerance} reviews.` : spec.hypothesis
      ?? (entry.primary === "verdicts" ? "Review effort or staffing changes completed verdicts on identical ready revisions." : undefined)
      ?? (spec.family ? `Within a scenario, at least one policy improves ${primaryMetric.name} relative to its first policy on matched seeds without violating the configured gates.` : undefined)
      ?? (candidateArms.length > 0 && primaryMetric
        ? `Across matched synthetic seeds, at least one candidate arm (${candidateArms.slice(0, 4).join(", ")}${candidateArms.length > 4 ? ", …" : ""}) improves ${primaryMetric.name} (${primaryMetric.direction}) relative to "${referenceArm}" without violating guardrail metrics.`
        : entry.question),
    nullHypothesis: convergence ? "At least one paired difference exceeds the prespecified margin." : candidateArms.length > 0 && primaryMetric
      ? `Paired mean difference in ${primaryMetric.name} between candidate arm(s) and "${referenceArm}" is zero or unfavorable across matched seeds.`
      : "No systematic difference across matched seeds.",
    falsificationCriteria: convergence ? "A supported policy reversal or material difference contradicts agreement. Uncertain intervals do not establish equivalence." :
      odd.sections.purpose ?? entry.interpretation ?? `95% paired bootstrap confidence interval on ${primaryMetric?.name ?? "primary outcome"} includes zero or shows regression, or guardrail metrics degrade.`,
    primaryMetric: primaryMetric?.name ?? null,
    direction: primaryMetric?.direction ?? "neutral",
    referenceArm,
  }));

  const historicalDoc = studyHistoricalDoc(entry);
  const exploreMode = entry.exploreMode === "aggregate" ? "aggregate" :
    isSnapshotExplore(entry) ? "worker-snapshot" : "live-town-replay";
  const hasInteractiveSlide = !historicalDoc && entry.exploreMode !== "snapshot" && entry.exploreMode !== "aggregate";
  const browserId = versionedStudy(templateId) && catalog.has(id) &&
    (normalized.seeds || normalized.steps || normalized.arms) ? `${String(id).slice(0, 43)}-run` : id;
  const browserSpec = {
    id: browserId,
    ...(spec.family && { family: spec.family }),
    ...(browserId !== templateId ? { template: templateId } : {}),
    ...(normalized.measurementVersion !== undefined ? { measurementVersion: normalized.measurementVersion } : {}),
    ...(normalized.seeds ? { seeds: normalized.seeds } : {}),
    ...(normalized.steps ? { steps: normalized.steps } : {}),
    ...(normalized.arms ? { arms: normalized.arms } : {}),
  };

  const definition = {
    id,
    template: templateId,
    source: loaded.source,
    version: entry.measurementVersion ?? 1,
    ...(convergence && entry.measurementVersion === 2 && { workTransitions: recipe.workTransitions }),
    recipeId: recipe.id ?? templateId,
    ...gameplay && { gameplay: { ...(spec.family && { family: spec.family }), gateVersion, policyVersion, graders: gameplayGraders } },
    title: spec.title ?? entry.title,
    question: spec.question ?? entry.question,
    interpretation: entry.interpretation ?? recipe.evidence ?? null,
    ...(entry.fidelityProfile ? { fidelityProfile: entry.fidelityProfile } : {}),
    ...(Array.isArray(entry.limitations) ? { limitations: entry.limitations } : {}),
    ...(entry.factorial ? { factorial: entry.factorial } : {}),
    historicalDoc,
    exploreMode,
    hypotheses,
    odd: {
      file: odd.file,
      anchor: odd.anchor,
      path: odd.path,
      exists: odd.exists,
      summary: odd.summary,
      sections: odd.sections,
    },
    model: {
      workerPath: `public/cracktro/studies/${recipe.model.replace(/^\.\//, "")}`,
      service: simDef?.service ?? `repotown.study.v1.${templateId}`,
      executionModel: simDef?.model ?? "fixed-step",
      dt: simDef?.dt ?? 1,
      fidelity: historicalDoc ? "panel-trial-worker-simulator" : "cracktro-worker-simulator",
      deterministic: Boolean(simDef?.capabilities?.deterministic ?? true),
      historicalDoc,
    },
    population: {
      unitOfReplication: "seed",
      seedCount: effectiveSeeds.length,
      seeds: [...effectiveSeeds],
      defaultSeeds: [...(family ? spec.seeds ?? recipe.seeds : recipe.seeds)],
      initialization: odd.sections.initialization ?? "Deterministic seeded initial state per arm.",
      warmUp: odd.sections.initialization?.toLowerCase().includes("no burn-in") ? 0 : null,
    },
    parameters: {
      items: parameterSpecs,
      overrides: paramOverrides,
      constraints: {
        defaultMaxSeeds: DEFAULT_MAX_SEEDS,
        maxSeeds: HARD_MAX_SEEDS,
        defaultMaxTrials: DEFAULT_MAX_TRIALS,
        maxTrials: HARD_MAX_TRIALS,
        minSteps: 1,
        maxSteps: recipe.steps,
        defaultSteps: family ? spec.steps : recipe.steps,
        batchSteps,
      },
    },
    arms: {
      referenceArm,
      names: Object.keys(resolvedArms),
      templateArms: Object.keys(family ? spec.arms : recipe.arms),
      count: Object.keys(resolvedArms).length,
      definitions: resolvedArms,
    },
    ...(templateId.startsWith("testing-") && { treatmentAudit: testingTreatmentAudit(resolvedArms, referenceArm) }),
    design: {
      steps: effectiveSteps,
      maxSteps: recipe.steps,
      batchSteps,
      seeds: [...effectiveSeeds],
      totalTrials: trialsPlan.length,
    },
    metrics: {
      items: metricsMeta,
      estimands: endpoints.filter(Boolean).map(metric => ({
        metric: metric.name,
        ...(convergence ? completionEstimand : { estimand: "paired-seed-mean-difference", referenceArm }),
        direction: metric.direction,
        intervalMethod: "percentile-bootstrap-1000",
        confidenceLevel: 0.95,
      })),
    },
    resources: {
      workerIsolation: "node:worker_threads",
      externalInferenceRequired: false,
      requiresEngineBuild: templateId !== "dummy",
      assets: entry.assets ?? [],
    },
    validationGates: [
      "deterministic-seed-replay",
      "complete-arm-seed-matrix",
      "finite-numeric-observations",
      ...(entry.measurementVersion ? [`measurement-version-v${entry.measurementVersion}`] : []),
    ],
    supportedOperations: [
      "describe", "schema", "validate", "plan", "estimate", "run",
      "results", "metrics", "compare", "explain", "diagnose",
      "replay", "verify", "export", "share", "open",
      ...(entry.forecastSteps || ["review-gates", "calibrated-enterprise", "reconstructed-enterprise"].includes(templateId) ? ["forecast"] : []),
      ...(["adaptive-director", "rollout-policy", "observability", "cost-of-change", "endless-pull-request", "cost-of-automation", "going-viral"].includes(templateId) ? ["optimize"] : []),
      ...(templateId === "going-viral" ? ["workshop"] : []),
      ...(templateId === "enterprise-digital-twin" ? ["twin"] : []),
    ],
    visualization: {
      slide: hasInteractiveSlide ? (entry.id === "dummy" ? "public/cracktro/studies/dummy.html" : `com-${entry.id}`) : null,
      exploreMode,
      historicalDoc,
      dashboardUrl: versionedStudy(templateId)
        ? `studies.html${new URL(studyLink(browserSpec)).hash}` : `studies.html#${id}`,
      shareUrl: (() => {
        if (!isPortableArms) return null;
        try {
          return shareLink(browserSpec);
        } catch {
          return null;
        }
      })(),
      localHref: isPortableArms ? studyLink(versionedStudy(templateId) ? browserSpec
        : { id, ...(id !== templateId ? { template: templateId } : {}) }) : null,
    },
  };

  void cwd;
  return {
    valid: true,
    errors,
    warnings,
    normalized,
    resolved: {
      entry,
      recipe,
      recipeFilePath,
      workerFilePath,
      oddFilePath: odd.fullPath,
      simDef,
      parameterSpecs,
      metricsMeta,
      spec: normalized,
      design,
      trialsPlan,
      definition,
      budget: effectiveBudget,
    },
  };
}

/**
 * Build a machine-readable JSON Schema (Draft 2020-12) for configuring, authoring, or running
 * a study or variant of `idOrSpec` without reading source code.
 * @param {string | Record<string, any>} idOrSpec
 * @param {{ cwd?: string, repoRoot?: string, allowExternalFiles?: boolean }} [context]
 */
export async function buildStudyJsonSchema(idOrSpec, context = {}) {
  const check = await validateAndResolveStudy(idOrSpec, context);
  if (!check.valid || !check.resolved) {
    throw validationStudyError(
      check.errors.map(e => `${e.path}: ${e.message}`).join("; "),
      check.errors,
    );
  }

  const { definition, recipe, parameterSpecs } = check.resolved;
  /** @type {Record<string, any>} */
  const paramProperties = {};
  /** @type {string[]} */
  const requiredParams = [];

  for (const param of parameterSpecs) {
    /** @type {Record<string, any>} */
    const prop = {
      description: param.description,
      "x-proto-type": param.protoType,
      "x-unit": param.unit,
    };
    if (param.repeated) {
      prop.type = "array";
      prop.items = { type: param.nestedFields ? "object" : "string" };
    } else {
      prop.type = param.jsonType;
      if (param.enum) prop.enum = [...param.enum];
      if (param.range.minimum !== null) prop.minimum = param.range.minimum;
      if (param.range.maximum !== null) prop.maximum = param.range.maximum;
    }
    if (param.default !== null && param.default !== undefined) {
      prop.default = param.default;
    }
    if (param.observedValues.length > 0) {
      prop.examples = param.observedValues.slice(0, 8);
    }
    paramProperties[param.name] = prop;
    if (param.required) requiredParams.push(param.name);
  }

  const family = definition.gameplay?.family;
  const templateArms = family ? definition.arms.definitions : recipe.arms;
  const templateArmNames = Object.keys(templateArms);

  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: `https://githubnext.github.io/repotown/schemas/studies/${family ?? definition.template}.schema.json`,
    title: `${definition.title} — Study Configuration Schema`,
    description: `${definition.question} (Template: ${definition.template}, ODD: ${definition.odd.path})`,
    type: "object",
    additionalProperties: false,
    properties: {
      ...(definition.gameplay && { family: { type: "string", enum: [...gameplayFamilies.keys()],
        ...(family && { default: family }), description: "Matched gameplay preset and primary measure." } }),
      ...(versionedStudy(definition.template) ? {
        measurementVersion: {
          type: "integer",
          enum: [1, 2],
          default: definition.version,
          description: "Pinned measurement protocol; v1 preserves historical outputs.",
        },
      } : {}),
      id: {
        type: "string",
        pattern: "^[a-z][a-z0-9-]{0,47}$",
        description: "Unique lowercase study identifier (1–48 chars).",
        default: definition.id,
      },
      template: {
        type: "string",
        const: definition.template,
        description: "Built-in RepoTown study template identifier.",
        default: definition.template,
      },
      question: {
        type: "string",
        description: "Research question addressed by this study variant.",
        default: definition.question,
      },
      hypothesis: {
        type: "string",
        description: "Explicit directional hypothesis tested against the reference arm.",
      },
      seeds: {
        type: "array",
        description: `Distinct uint32 PRNG seeds (matched replications across all arms; >= 4 recommended for inference; default cap ${DEFAULT_MAX_SEEDS}, up to ${HARD_MAX_SEEDS} when budget.maxTrials > ${DEFAULT_MAX_TRIALS}).`,
        items: {
          type: "integer",
          minimum: 0,
          maximum: 4294967295,
        },
        minItems: 1,
        maxItems: HARD_MAX_SEEDS,
        uniqueItems: true,
        default: definition.population.defaultSeeds,
      },
      steps: {
        type: "integer",
        description: `Simulation observation horizon in worker steps (dt=${definition.model.dt}).`,
        minimum: 1,
        maximum: recipe.steps,
        default: definition.parameters.constraints.defaultSteps,
      },
      arms: {
        description: `Subset of template arm names or custom named arm configuration map (default ceiling ${DEFAULT_MAX_TRIALS} trials unless budget.maxTrials is explicitly set up to ${HARD_MAX_TRIALS}).`,
        oneOf: [
          {
            type: "array",
            items: { $ref: "#/$defs/TemplateArmName" },
            minItems: 1,
            uniqueItems: true,
          },
          {
            type: "object",
            minProperties: 1,
            additionalProperties: { $ref: "#/$defs/ParameterConfig" },
          },
        ],
        default: templateArmNames,
      },
      parameters: {
        $ref: "#/$defs/ParameterOverrides",
        description: "Parameter overrides applied uniformly across selected arms.",
      },
      budget: {
        $ref: "#/$defs/BudgetSpec",
        description: "Host computational budget and simulated town credit guardrails.",
      },
    },
    required: ["id"],
    $defs: {
      TemplateArmName: {
        type: "string",
        enum: templateArmNames,
        description: `Predefined arms in template "${definition.template}" (reference arm: "${definition.arms.referenceArm}").`,
      },
      ParameterConfig: {
        type: "object",
        additionalProperties: false,
        properties: paramProperties,
        ...(requiredParams.length > 0 ? { required: requiredParams } : {}),
      },
      ParameterOverrides: {
        type: "object",
        additionalProperties: false,
        properties: paramProperties,
      },
      BudgetSpec: {
        type: "object",
        additionalProperties: false,
        properties: {
          budgetSeconds: { type: "number", minimum: 0, description: "Maximum host wall-clock duration in seconds." },
          maxTrials: {
            type: "integer",
            minimum: 1,
            maximum: HARD_MAX_TRIALS,
            default: DEFAULT_MAX_TRIALS,
            description: `Maximum simulator trial executions (default ${DEFAULT_MAX_TRIALS}; configurable up to ${HARD_MAX_TRIALS}).`,
          },
          maxWorkers: { type: "integer", minimum: 1, description: "Maximum concurrent Node worker threads." },
          maxIterations: { type: "integer", minimum: 1, description: "Maximum cumulative simulation steps across trials." },
          researchBudget: { type: "number", minimum: 0, description: "Sequential research campaign budget units." },
          maxInferenceCalls: { type: "integer", minimum: 0, default: 0, description: "External model inference call cap (0 for deterministic studies)." },
          maxAiCredits: { type: "number", minimum: 0, description: "Simulated in-town AI credit cap (never bills external accounts)." },
        },
      },
    },
    "x-repotown-study": {
      template: definition.template,
      version: definition.version,
      referenceArm: definition.arms.referenceArm,
      templateArms,
      defaultMaxSeeds: DEFAULT_MAX_SEEDS,
      maxSeeds: HARD_MAX_SEEDS,
      defaultMaxTrials: DEFAULT_MAX_TRIALS,
      maxTrials: HARD_MAX_TRIALS,
      maxSteps: recipe.steps,
      metrics: definition.metrics.items,
      scientificContext: {
        ...(definition.template === "cross-model-convergence" && { estimands: definition.metrics.estimands }),
        modelFidelity: definition.model.fidelity,
        interpretation: definition.interpretation,
        ...(definition.fidelityProfile ? { fidelityProfile: definition.fidelityProfile } : {}),
        ...(Object.hasOwn(definition, "limitations") ? { limitations: definition.limitations } : {}),
      },
    },
  };
}

/**
 * Create and validate a new study variant definition, optionally writing to `out` or registering locally.
 * @param {{
 *   id: string,
 *   from?: string,
 *   template?: string,
 *   seeds?: number[],
 *   steps?: number,
 *   arms?: string[] | Record<string, Record<string, any>>,
 *   parameters?: Record<string, any>,
 *   hypothesis?: string,
 *   question?: string,
 *   budget?: Record<string, any>,
 *   out?: string,
 *   register?: boolean
 *   measurementVersion?: number
 * }} input
 * @param {{ cwd?: string, repoRoot?: string }} [context]
 */
export async function createStudyVariant(input, context = {}) {
  const cwd = context.cwd ?? process.cwd();
  const template = input.from ?? input.template;
  if (!input.id || !template) {
    throw validationStudyError("Creating a study variant requires both `id` and `from` (template ID).");
  }
  if (builtins.has(input.id)) {
    throw conflictStudyError(
      `Study ID "${input.id}" already exists in the built-in catalog.`,
      "Choose a new lowercase ID such as 'my-study-variant'.",
    );
  }
  const rawSpec = {
    id: input.id,
    template,
    ...(input.measurementVersion !== undefined ? { measurementVersion: input.measurementVersion } : {}),
    ...(input.seeds !== undefined ? { seeds: input.seeds } : {}),
    ...(input.steps !== undefined ? { steps: input.steps } : {}),
    ...(input.arms !== undefined ? { arms: input.arms } : {}),
    ...(input.parameters !== undefined && Object.keys(input.parameters).length > 0 ? { parameters: input.parameters } : {}),
    ...(input.question !== undefined ? { question: input.question } : {}),
    ...(input.hypothesis !== undefined ? { hypothesis: input.hypothesis } : {}),
    ...(input.budget !== undefined && Object.keys(input.budget).length > 0 ? { budget: input.budget } : {}),
  };

  const check = await validateAndResolveStudy(rawSpec, context);
  if (!check.valid || !check.normalized || !check.resolved) {
    throw validationStudyError(
      check.errors.map(e => `${e.path}: ${e.message}`).join("; "),
      check.errors,
    );
  }

  let savedPath = null;
  if (input.out) {
    const outPath = resolve(cwd, input.out);
    await mkdir(resolve(outPath, ".."), { recursive: true });
    await writeFile(outPath, `${JSON.stringify(check.normalized, null, 2)}\n`, "utf8");
    savedPath = outPath;
  }

  let registeredPath = null;
  if (input.register) {
    const reg = await registerStudySpec(check.normalized, context);
    registeredPath = reg.path;
  }

  return {
    spec: check.normalized,
    definition: check.resolved.definition,
    warnings: check.warnings,
    ...(savedPath ? { outPath: savedPath } : {}),
    ...(registeredPath ? { registeredPath } : {}),
  };
}

/**
 * Register a validated study specification into `<cwd>/.repotown/studies/<id>.json` using exclusive `wx`.
 * @param {string | Record<string, any>} specOrFile
 * @param {{ cwd?: string, repoRoot?: string, env?: Record<string, string | undefined>, allowExternalFiles?: boolean }} [context]
 */
export async function registerStudySpec(specOrFile, context = {}) {
  const cwd = context.cwd ?? process.cwd();
  const check = await validateAndResolveStudy(specOrFile, context);
  if (!check.valid || !check.normalized) {
    throw validationStudyError(
      check.errors.map(e => `${e.path}: ${e.message}`).join("; "),
      check.errors,
    );
  }
  const spec = check.normalized;
  if (builtins.has(spec.id)) {
    throw conflictStudyError(
      `Duplicate study: "${spec.id}" shadows a built-in study.`,
      "Choose a unique lowercase study ID.",
    );
  }

  const registryDir = resolveStudiesDir(cwd, context.env);
  await mkdir(registryDir, { recursive: true });
  const targetFile = join(registryDir, `${spec.id}.json`);
  try {
    await writeFile(targetFile, `${JSON.stringify(spec, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
  } catch (err) {
    if (/** @type {any} */ (err)?.code === "EEXIST") {
      throw conflictStudyError(
        `Study "${spec.id}" is already registered at ${targetFile}.`,
        "Choose a new study ID or remove the existing file.",
      );
    }
    throw err;
  }

  return {
    id: spec.id,
    template: spec.template ?? spec.id,
    path: targetFile,
    relativePath: relative(cwd, targetFile),
    spec,
    warnings: check.warnings,
  };
}
