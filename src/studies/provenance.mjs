// Unified provenance manifests, implementation/definition/seed fingerprints,
// privacy boundary checks, private 0o600 writes outside checkout, and sanitized bundles.
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, unlinkSync, writeSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { validationStudyError } from "./definitions.mjs";
import { METRIC_DEPENDENCY_GRAPH_VERSION } from "../../public/study-metrics.js";

/** @type {Map<string, string | null>} */
const gitCommitCache = new Map();

export { METRIC_DEPENDENCY_GRAPH_VERSION };

/**
 * Deterministic canonical JSON string with lexicographically sorted object keys.
 * @param {unknown} value
 * @returns {string}
 */
export function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(v => canonicalJson(v === undefined ? null : v)).join(",")}]`;
  }
  const entries = Object.entries(/** @type {Record<string, unknown>} */ (value))
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

/**
 * Compute hex SHA-256 of string, Buffer, or structured JSON value.
 * @param {string | Buffer | unknown} input
 */
export function sha256Hex(input) {
  const hash = createHash("sha256");
  if (typeof input === "string" || Buffer.isBuffer(input)) {
    hash.update(input);
  } else {
    hash.update(canonicalJson(input));
  }
  return hash.digest("hex");
}

/**
 * Read git HEAD SHA for `repoRoot` (cached).
 * @param {string} repoRoot
 */
export function readGitCommit(repoRoot) {
  if (gitCommitCache.has(repoRoot)) return gitCommitCache.get(repoRoot) ?? null;
  let commit = null;
  try {
    if (existsSync(join(repoRoot, ".git"))) {
      const res = spawnSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8", timeout: 3000 });
      if (res.status === 0 && /^[0-9a-f]{40}$/.test(res.stdout.trim())) {
        commit = res.stdout.trim();
      }
    }
  } catch {}
  gitCommitCache.set(repoRoot, commit);
  return commit;
}

/**
 * Compute SHA-256 of a file if it exists, or null.
 * @param {string | null | undefined} filePath
 */
export function sha256File(filePath) {
  if (!filePath || !existsSync(filePath)) return null;
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

/**
 * Fingerprint a study protocol and its result-interpretation metadata.
 * @param {Record<string, any>} definition
 */
export function studyDefinitionFingerprint(definition) {
  return sha256Hex({
    templateId: definition.templateId,
    studyId: definition.studyId,
    measurementVersion: definition.measurementVersion,
    ...(definition.workTransitions && { workTransitions: definition.workTransitions }),
    ...definition.gameplay && { gameplay: definition.gameplay },
    model: definition.model,
    steps: definition.steps,
    batchSteps: definition.batchSteps,
    seeds: definition.seeds,
    arms: definition.arms,
    question: definition.question,
    interpretation: definition.interpretation,
    metrics: definition.metrics,
    ...(definition.metricDependencyGraphVersion !== undefined && {
      metricDependencyGraphVersion: definition.metricDependencyGraphVersion,
    }),
    ...(definition.limitationDeclarationsKnown !== undefined && {
      limitationDeclarationsKnown: definition.limitationDeclarationsKnown,
    }),
    factorial: definition.factorial,
    limitations: definition.limitations,
  });
}

/** Reconstruct the original fingerprint strictly from recorded evidence, not today's catalog. */
export function recordedStudyFingerprints({ templateId, studyId, protocol, design, studyMetadata, trialsPlan }) {
  const definitionSha256 = studyDefinitionFingerprint({
    templateId, studyId, question: protocol.question, measurementVersion: protocol.measurementVersion,
    workTransitions: protocol.workTransitions, gameplay: protocol.gameplay,
    model: design.model, steps: design.steps, batchSteps: design.batchSteps, seeds: design.seeds, arms: design.arms,
    interpretation: studyMetadata?.interpretation ?? null,
    metrics: studyMetadata?.metricsMeta ?? [],
    metricDependencyGraphVersion: studyMetadata?.metricDependencyGraphVersion,
    limitationDeclarationsKnown: studyMetadata?.limitationDeclarationsKnown,
    factorial: studyMetadata?.factorial ?? null,
    limitations: studyMetadata?.limitations ?? [],
  });
  return { definitionSha256, seedManifestSha256: seedPlanFingerprint(trialsPlan) };
}

function seedPlanFingerprint(trialsPlan) {
  return sha256Hex(trialsPlan.map(({ trialIndex, trialId, arm, seed, steps, config }) =>
    ({ trialIndex, trialId, arm, seed, steps, configSha256: sha256Hex(config) })));
}

export function studyImplementationFingerprint(workerFilePath, recipeFilePath, repoRoot, design = undefined) {
  const workerSha256 = sha256File(workerFilePath) ?? (design && sha256Hex(design.model));
  const recipeSha256 = sha256File(recipeFilePath) ?? (design && sha256Hex(design));
  const simRuntimeSha256 = sha256File(join(repoRoot, "public/cracktro/sim.js"));
  const implementationDigest = sha256Hex({ workerSha256, recipeSha256, simRuntimeSha256 });
  return { workerSha256, recipeSha256, simRuntimeSha256, implementationDigest };
}

/**
 * Classify whether a study spec/run contains private local enterprise evidence vs public synthetic data.
 * @param {{ spec?: Record<string, any>, options?: Record<string, any> }} params
 */
export function classifyStudyPrivacy({ spec = {}, options = {} } = {}) {
  const isPrivate = Boolean(
    options.privateEnterprise ||
    spec.privacy === "private-enterprise" ||
    spec.privateEnterprise === true ||
    spec.batches ||
    spec.cohorts ||
    spec.receipts,
  );
  return {
    classification: isPrivate ? /** @type {"private-enterprise"} */ ("private-enterprise") : /** @type {"public-synthetic"} */ ("public-synthetic"),
    containsPrivateEvidence: isPrivate,
  };
}

/**
 * Build unified provenance manifest for a study run.
 * Never embeds raw environment variables, API keys, or secrets.
 * @param {{
 *   runId: string,
 *   studyDef: Record<string, any>,
 *   spec: Record<string, any>,
 *   design: { model: string, steps: number, batchSteps?: number, seeds: number[], arms: Record<string, any> },
 *   trialsPlan: Array<{ trialIndex: number, trialId: string, arm: string, seed: number, steps: number, batchSteps: number, config: Record<string, any> }>,
 *   workerFilePath: string,
 *   recipeFilePath: string,
 *   oddFilePath?: string | null,
 *   repoRoot: string,
 *   options?: Record<string, any>
 * }} params
 */
export function buildProvenanceManifest({
  runId,
  studyDef,
  spec,
  design,
  trialsPlan,
  workerFilePath,
  recipeFilePath,
  oddFilePath = null,
  repoRoot,
  options = {},
}) {
  const commit = readGitCommit(repoRoot);
  const implementation = studyImplementationFingerprint(workerFilePath, recipeFilePath, repoRoot, design);
  const oddSha256 = sha256File(oddFilePath);

  const definitionSha256 = studyDefinitionFingerprint({
    templateId: studyDef.template,
    studyId: studyDef.id,
    measurementVersion: studyDef.version ?? 1,
    ...(studyDef.workTransitions && { workTransitions: studyDef.workTransitions }),
    ...studyDef.gameplay && { gameplay: studyDef.gameplay },
    model: design.model,
    steps: design.steps,
    batchSteps: design.batchSteps ?? design.steps,
    seeds: design.seeds,
    arms: design.arms,
    question: studyDef.question,
    interpretation: studyDef.interpretation ?? null,
    metrics: studyDef.metrics?.items ?? [],
    metricDependencyGraphVersion: METRIC_DEPENDENCY_GRAPH_VERSION,
    limitationDeclarationsKnown: Array.isArray(studyDef.limitations),
    factorial: studyDef.factorial ?? null,
    limitations: studyDef.limitations ?? [],
  });

  const seedManifestSha256 = seedPlanFingerprint(trialsPlan);

  const implementationRevision = `RepoTown ${commit ?? "uncommitted"} · ${process.version} · sha256:${implementation.implementationDigest}`;
  const privacy = classifyStudyPrivacy({ spec, options });

  return {
    schemaVersion: "repotown.study.manifest.v1",
    runId,
    studyId: studyDef.id,
    templateId: studyDef.template,
    title: studyDef.title,
    createdAt: new Date().toISOString(),
    correlationId: options.correlationId ?? randomUUID(),
    idempotencyKey: options.idempotencyKey ?? null,
    protocol: {
      question: studyDef.question,
      hypothesis: spec.hypothesis ?? studyDef.hypotheses?.[0]?.statement ?? null,
      oddPath: studyDef.odd?.path ?? null,
      oddSha256,
      measurementVersion: studyDef.version ?? 1,
      ...(studyDef.workTransitions && { workTransitions: studyDef.workTransitions }),
      ...studyDef.gameplay && { gameplay: studyDef.gameplay },
      referenceArm: studyDef.arms?.referenceArm ?? Object.keys(design.arms)[0] ?? null,
    },
    design: {
      model: design.model,
      steps: design.steps,
      batchSteps: design.batchSteps ?? design.steps,
      seeds: [...design.seeds],
      arms: structuredClone(design.arms),
      totalTrials: trialsPlan.length,
    },
    trialsPlan: trialsPlan.map(t => ({
      trialIndex: t.trialIndex,
      trialId: t.trialId,
      arm: t.arm,
      seed: t.seed,
      steps: t.steps,
      batchSteps: t.batchSteps,
      config: structuredClone(t.config),
    })),
    fingerprints: {
      definitionSha256,
      seedManifestSha256,
      ...implementation,
      oddSha256,
      implementationRevision,
      gitCommit: commit,
    },
    environment: {
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      requestedJobs: options.jobs ?? null,
      background: Boolean(options.background),
    },
    privacy,
  };
}

/**
 * Enforce that unsanitized private enterprise artifacts are never written inside `repoRoot`.
 * Mirrors the isolation boundary of `scripts/empirical/twin-cli.mjs`.
 * @param {string} targetPath
 * @param {string} repoRoot
 */
export function assertDestinationOutsideRepo(targetPath, repoRoot) {
  if (!targetPath) {
    throw validationStudyError("Expected an explicit output path outside the repository checkout.");
  }
  const absTarget = resolve(targetPath);
  const parentDir = dirname(absTarget);
  mkdirSync(parentDir, { recursive: true, mode: 0o700 });
  const realParent = realpathSync(parentDir);
  const realRoot = realpathSync(repoRoot);
  const rel = relative(realRoot, realParent);
  if (rel === "" || (!rel.startsWith(`..${sep}`) && rel !== "..")) {
    throw validationStudyError(
      "Refusing to write unsanitized private enterprise study artifacts inside the repository checkout.",
    );
  }
  return join(realParent, absTarget.split(sep).at(-1) ?? "export.json");
}

/**
 * Atomically write a private file with 0o600 permissions outside the repository checkout.
 * @param {string} targetPath
 * @param {string} content
 * @param {string} repoRoot
 */
export function writePrivateOutsideRepo(targetPath, content, repoRoot) {
  const safePath = assertDestinationOutsideRepo(targetPath, repoRoot);
  const tempPath = `${safePath}.${randomUUID()}.tmp`;
  const fd = openSync(tempPath, "wx", 0o600);
  try {
    const bytes = Buffer.from(content, "utf8");
    for (let offset = 0; offset < bytes.length;) {
      offset += writeSync(fd, bytes, offset);
    }
  } finally {
    closeSync(fd);
  }
  try {
    renameSync(tempPath, safePath);
  } catch (err) {
    try { unlinkSync(tempPath); } catch {}
    throw err;
  }
  return safePath;
}

/**
 * Recursively scrub filesystem paths, file:// URLs, and potential private keys from strings.
 * @param {unknown} value
 * @returns {unknown}
 */
function redactStringPaths(value) {
  if (typeof value === "string") {
    return value
      .replace(/file:\/\/\/[^\s"']+/g, "<redacted-file-url>")
      .replace(/(?:\/workspaces|\/Users|\/home|\/root|\/tmp|\/var\/folders)\/[^\s"']+/g, "<redacted-path>");
  }
  if (Array.isArray(value)) return value.map(redactStringPaths);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => !["cwd", "repoRoot", "runDir", "pid", "rawReceipts", "batches", "secret", "key", "traceGzip", "evidence"].includes(k))
        .map(([k, v]) => [k, redactStringPaths(v)]),
    );
  }
  return value;
}

/**
 * Construct a portable, sanitized reproduction bundle safe to share or commit.
 * Strips local filesystem paths, PIDs, raw receipts, and non-metric trace payloads while
 * preserving protocol, seed manifest, parameter configs, fingerprints, and aggregated results.
 * @param {{
 *   manifest: Record<string, any>,
 *   state: Record<string, any>,
 *   resultsSummary: Record<string, any>,
 *   trials: Array<Record<string, any>>,
 *   artifacts?: Array<Record<string, any>>
 * }} input
 */
export function createSanitizedBundle({ manifest, state, resultsSummary, trials, artifacts = [] }) {
  const allowedMetrics = new Set((resultsSummary?.metrics ?? []).map((/** @type {any} */ m) => m.name));
  const sanitizedTrials = trials.map(row => ({
    arm: row.arm,
    seed: row.seed,
    position: row.position ? { step: row.position.step, time: row.position.time } : undefined,
    metrics: Object.fromEntries(
      Object.entries(row.state ?? {}).filter(([k, v]) => allowedMetrics.has(k) && typeof v === "number" && Number.isFinite(v)),
    ),
  }));

  const bundleBody = {
    schemaVersion: "repotown.study.bundle.v1",
    sanitized: true,
    exportedAt: new Date().toISOString(),
    runId: manifest.runId,
    studyId: manifest.studyId,
    templateId: manifest.templateId,
    title: manifest.title,
    executionStatus: state.status,
    protocol: redactStringPaths(manifest.protocol),
    design: redactStringPaths({
      model: manifest.design.model,
      steps: manifest.design.steps,
      batchSteps: manifest.design.batchSteps,
      seeds: manifest.design.seeds,
      arms: manifest.design.arms,
      totalTrials: manifest.design.totalTrials,
    }),
    fingerprints: {
      definitionSha256: manifest.fingerprints.definitionSha256,
      seedManifestSha256: manifest.fingerprints.seedManifestSha256,
      workerSha256: manifest.fingerprints.workerSha256,
      recipeSha256: manifest.fingerprints.recipeSha256,
      oddSha256: manifest.fingerprints.oddSha256,
      simRuntimeSha256: manifest.fingerprints.simRuntimeSha256,
      implementationDigest: manifest.fingerprints.implementationDigest,
      implementationRevision: manifest.fingerprints.implementationRevision,
      gitCommit: manifest.fingerprints.gitCommit,
    },
    metricDependencyGraphVersion: manifest.studyMetadata?.metricDependencyGraphVersion,
    limitationDeclarationsKnown: manifest.studyMetadata?.limitationDeclarationsKnown,
    limitations: redactStringPaths(manifest.studyMetadata?.limitations),
    ...(manifest.executionContract && { executionContract: redactStringPaths(manifest.executionContract) }),
    environment: {
      nodeVersion: manifest.environment?.nodeVersion ?? process.version,
      platform: manifest.environment?.platform ?? process.platform,
      arch: manifest.environment?.arch ?? process.arch,
    },
    privacy: {
      classification: "sanitized-reproduction-bundle",
      containsPrivateEvidence: false,
      redactionsApplied: [
        "local-filesystem-paths",
        "process-identifiers",
        "raw-enterprise-receipts",
        "worker-trace-blobs",
      ],
    },
    results: redactStringPaths(resultsSummary),
    trials: sanitizedTrials,
    artifactDigests: artifacts.map(a => ({
      name: a.name,
      kind: a.kind,
      bytes: a.bytes,
      sha256: a.sha256,
    })),
    reproduction: {
      cli: manifest.executionContract?.amendment === "adoption-morris-v2"
        ? `./repotown studies adoption-morris --point ${manifest.executionContract.index} --json`
        : `repotown studies run ${manifest.templateId} --seeds ${manifest.design.seeds.join(",")} --steps ${manifest.design.steps} --json`,
    },
  };

  return {
    ...bundleBody,
    bundleSha256: sha256Hex(bundleBody),
  };
}
