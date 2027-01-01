import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { runRepotownCli } from "../src/cli/repotown.mjs";
import { EXIT_CODES } from "../src/cli/registry.mjs";
import {
  boundPayloadSize,
  buildMcpToolDefinitions,
  createStudiesMcpServer,
  MAX_MCP_RESPONSE_BYTES,
  MCP_PROTOCOL_VERSION,
} from "../src/mcp/server.mjs";
import {
  buildStudyCardPayload,
  createStudiesBackend,
  executeStudyTool,
} from "../src/server/studies-http.mjs";
import {
  createStudiesService,
  recomputeResultsFromRecord,
  RUN_LIFECYCLE_STATES,
  STUDY_EVENT_TYPES,
} from "../src/studies/api.mjs";
import { executeTrialInWorker, isProcessAlive } from "../src/studies/store.mjs";
import { extractParametersMetadata, introspectWorkerModel, validateAndResolveStudy } from "../src/studies/definitions.mjs";
import { buildProvenanceManifest, studyDefinitionFingerprint } from "../src/studies/provenance.mjs";
import { buildMetricsMetadata } from "../src/studies/semantics.mjs";
import { FIDELITY_SELECTION_SCHEMA } from "../src/studies/planner.mjs";

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));

/**
 * Wait for a background daemon PID to exit completely before temp-dir cleanup.
 * @param {number | null | undefined} pid
 * @param {number} [timeoutMs]
 */
async function waitForPidExit(pid, timeoutMs = 10000) {
  if (typeof pid !== "number" || pid <= 0) return;
  const deadline = Date.now() + timeoutMs;
  while (isProcessAlive(pid) && Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 25));
  }
}

/**
 * Helper to invoke `runRepotownCli` in-process and capture stdout/stderr strings + exitCode.
 * @param {string[]} argv
 * @param {{ cwd: string, repoRoot?: string }} opts
 */
async function invokeCli(argv, opts) {
  let out = "";
  let err = "";
  const exitCode = await runRepotownCli(argv, {
    cwd: opts.cwd,
    repoRoot: opts.repoRoot ?? REPO_ROOT,
    stdout: { write: chunk => { out += chunk; return true; } },
    stderr: { write: chunk => { err += chunk; return true; } },
  });
  return { exitCode, stdout: out, stderr: err };
}

/**
 * @param {object} row
 * @returns {Record<string, any>}
 */
function detailedDefinition(row) {
  assert.ok("definition" in row && row.definition && typeof row.definition === "object");
  return /** @type {Record<string, any>} */ (row.definition);
}

const fidelityRequest = {
  question: "How does testing affect defects?",
  requiredOutcomes: ["defects"],
  population: "synthetic repositories",
  intervention: "testing strategy",
  observationHorizon: "16 weeks",
  resolution: "recommended",
  accuracy: "within 5 defects",
  candidates: ["testing-automation-roi"],
};

test("fidelity selection abstains without validated applicability and accuracy", async () => {
  const cwd = join(REPO_ROOT, ".fidelity-selection-no-runs");
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT });
  const options = { budget: { maxTrials: 64 }, fidelitySelection: fidelityRequest };
  const ordinary = await service.plan("testing-strategy-comparison", { budget: options.budget });
  const plan = await service.plan("testing-strategy-comparison", options);
  const { fidelitySelection, ...unchanged } = plan;
  assert.deepEqual(unchanged, ordinary);
  assert.equal(fidelitySelection.status, "abstain");
  assert.equal(fidelitySelection.selected, null);
  assert.deepEqual(fidelitySelection.request, fidelityRequest);
  assert.equal(fidelitySelection.costRanking.status, "not-performed");
  assert.deepEqual(fidelitySelection.rejected.map(item => item.studyId),
    ["testing-strategy-comparison", "testing-automation-roi"]);
  for (const candidate of fidelitySelection.rejected) {
    assert.deepEqual(candidate.reasons.map(reason => reason.code),
      ["applicability-unknown", "validated-range-unknown", "resolution-unknown", "accuracy-unknown"]);
  }
  assert.deepEqual((await service.estimate("testing-strategy-comparison", options)).fidelitySelection, fidelitySelection);
  const explicit = await service.plan("campaign-portfolio", {
    fidelitySelection: { ...fidelityRequest, resolution: "fine", candidates: [] },
  });
  assert.equal(explicit.fidelitySelection.selected, null);
  assert.equal(explicit.fidelitySelection.rejected[0].profileBasis, "spec/empirical/campaign-portfolio.md");
  const profiledCandidate = await service.plan("security-campaigns", { fidelitySelection: fidelityRequest });
  assert.equal(profiledCandidate.fidelitySelection.status, "abstain");
  assert.equal(profiledCandidate.fidelitySelection.selected, null);
  assert.equal(profiledCandidate.fidelitySelection.rejected[0].profileBasis, "spec/empirical/security-campaigns.md");
  await assert.rejects(() => service.plan("campaign-portfolio", {
    fidelitySelection: { ...fidelityRequest, accuracy: "" },
  }), /accuracy/);
  await assert.rejects(() => service.plan("campaign-portfolio", {
    fidelitySelection: { ...fidelityRequest, candidates: ["not-a-real-study"] },
  }));
  await assert.rejects(() => service.plan("campaign-portfolio", {
    fidelitySelection: { ...fidelityRequest, candidates: ["../secret"] },
  }), /candidates/);
  await assert.rejects(() => service.plan("campaign-portfolio", {
    fidelitySelection: { ...fidelityRequest, candidates: null },
  }), /candidates/);
  const candidateSchema = FIDELITY_SELECTION_SCHEMA.properties.candidates;
  assert.equal(candidateSchema.type, "array");
  assert.ok(new RegExp(candidateSchema.items.pattern).test("testing-automation-roi"));
  assert.ok(!new RegExp(candidateSchema.items.pattern).test("../secret"));
  assert.ok(!new RegExp(FIDELITY_SELECTION_SCHEMA.properties.question.pattern).test("   "));

  for (const command of ["plan", "estimate"]) {
    const cli = await invokeCli(["studies", command, "testing-strategy-comparison", "--max-trials", "64",
      "--fidelity-selection", JSON.stringify(fidelityRequest), "--json"], { cwd });
    assert.equal(cli.exitCode, EXIT_CODES.OK, cli.stderr);
    assert.deepEqual(JSON.parse(cli.stdout).fidelitySelection, fidelitySelection);
  }
  const text = await invokeCli(["studies", "plan", "testing-strategy-comparison",
    "--fidelity-selection", JSON.stringify(fidelityRequest)], { cwd });
  assert.match(text.stdout, /Fidelity selection:\s+abstain; no model selected/);
});

test("fidelity profiles and synthetic panels do not establish validated selection ranges", async () => {
  const service = createStudiesService({ cwd: join(REPO_ROOT, ".fidelity-selection-no-runs"), repoRoot: REPO_ROOT });
  const request = {
    question: "How do capacity partitions affect surge queues and recovery?",
    requiredOutcomes: ["queue", "recovery"],
    population: "synthetic four-team, twenty-repository towns",
    intervention: "pooled versus partitioned capacity",
    observationHorizon: "42 days",
    resolution: "hourly",
    accuracy: "within one simulated day",
    candidates: ["actions-capacity"],
  };
  for (const target of [
    "enterprise-campaign-surge",
    { id: "surge-one-day", template: "enterprise-campaign-surge", seeds: [7], steps: 1, arms: ["000000"] },
  ]) {
    const plan = await service.plan(target, { fidelitySelection: request, budget: { budgetSeconds: 1 } });
    assert.equal(plan.fidelitySelection.status, "abstain");
    assert.equal(plan.fidelitySelection.selected, null);
    assert.equal(plan.fidelitySelection.costRanking.status, "not-performed");
    assert.deepEqual(plan.fidelitySelection.rejected.map(candidate => candidate.templateId),
      ["enterprise-campaign-surge", "actions-capacity"]);
    for (const candidate of plan.fidelitySelection.rejected) {
      assert.ok(candidate.reasons.some(reason => reason.code === "validated-range-unknown"));
      assert.ok(candidate.reasons.some(reason => reason.code === "accuracy-unknown"));
    }
    if (typeof target !== "string") assert.equal(plan.horizon.steps, 1);
  }
});

test("fidelity profile is catalog-backed discovery metadata across Studies transports", async () => {
  const cwd = join(REPO_ROOT, ".fidelity-profile-no-runs");
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT });
  const catalog = JSON.parse(await readFile(join(REPO_ROOT, "public/studies.json"), "utf8"));
  const profileFields = ["executionPath", "granularity", "time", "workload", "resources", "interventions", "limitations", "basis"];
  assert.ok(catalog.every(entry => entry.fidelityProfile), "every Study has an explicit fidelity profile");
  for (const entry of catalog) {
    const profile = entry.fidelityProfile;
    assert.deepEqual(Object.keys(profile).sort(), [...profileFields].sort(), `${entry.id} has the complete profile shape`);
    for (const [field, value] of Object.entries(profile))
      assert.ok(typeof value === "string" && value.trim(), `${entry.id}.${field} is descriptive text`);
    await stat(join(REPO_ROOT, profile.basis.split("#")[0]));
  }
  const definition = await service.describe("enterprise-campaign-surge");
  const profile = definition.fidelityProfile;
  assert.match(profile.executionPath, /campaignSurgeTrial.*enterprise-twin/);
  assert.match(profile.granularity, /shared host/);
  assert.match(profile.time, /24 hourly ticks.*42 days/);
  assert.match(profile.workload, /synthetic.*twenty repositories/i);
  assert.equal(profile.basis, "spec/empirical/enterprise-campaign-surge.md");
  const listing = await service.search({ query: "enterprise-campaign-surge", details: true });
  const row = listing.studies.find(row => row.id === "enterprise-campaign-surge");
  assert.ok(row);
  assert.deepEqual(detailedDefinition(row).fidelityProfile, profile);
  const variant = { id: "surge-short-profile", template: "enterprise-campaign-surge", seeds: [7], steps: 1, arms: ["000000"] };
  assert.deepEqual((await service.describe(variant)).fidelityProfile, profile);
  assert.equal((await service.plan(variant)).horizon.steps, 1);
  assert.deepEqual((await service.schema(variant))["x-repotown-study"].scientificContext.fidelityProfile, profile);
  assert.deepEqual((await service.estimate(variant)).fidelityProfile, profile);
  const securityProfile = (await service.describe("security-campaigns")).fidelityProfile;
  assert.ok(securityProfile);
  assert.deepEqual((await service.plan("security-campaigns")).fidelityProfile, securityProfile);
  assert.deepEqual((await service.schema("security-campaigns"))["x-repotown-study"].scientificContext.fidelityProfile, securityProfile);
  for (const id of ["organizational-leverage", "playbook-holdout", "silent-dependency", "phishing-overload", "dummy"]) {
    const profile = (await service.describe(id)).fidelityProfile;
    assert.ok(profile, `${id} exposes its question-specific profile`);
    assert.deepEqual((await service.schema(id))["x-repotown-study"].scientificContext.fidelityProfile, profile);
    assert.deepEqual((await service.plan(id)).fidelityProfile, profile);
    assert.deepEqual((await service.estimate(id)).fidelityProfile, profile);
  }
  const actionsProfile = (await service.describe("actions-capacity")).fidelityProfile;
  assert.match(actionsProfile.time, /horizonSeconds.*drains/);
  assert.match(actionsProfile.workload, /fixed-duration attempts/);
  assert.deepEqual((await service.plan("actions-capacity")).fidelityProfile, actionsProfile);
  assert.deepEqual((await service.schema("actions-capacity"))["x-repotown-study"].scientificContext.fidelityProfile, actionsProfile);

  const fidelityStudies = [
    {
      id: "calibrated-enterprise",
      executionPath: /portfolio adapter.*not a fitted posterior or private enterprise replay/,
      granularity: /Four synthetic repository teams, twelve people/,
      time: /portfolio hour.*192 hours.*hour 168.*no queue drain/,
      workload: /Four matched seeds.*three synthetic configurations/,
      limitations: /not calibrated enterprise data.*validated workplace operating range.*unknown/i,
      basis: "spec/empirical/calibrated-enterprise.md",
    },
    {
      id: "enterprise-temporal-resolution",
      executionPath: /campaignSurgeTrial.*enterprise-measurement/,
      granularity: /observation.*not the underlying simulation resolution/,
      time: /42-day horizon.*hourly internal simulation/,
      workload: /Four synthetic teams.*twenty repositories.*Sixteen matched seeds/,
      limitations: /no empirical telemetry calibration.*validated operating range.*unknown/i,
      basis: "spec/empirical/enterprise-temporal-resolution.md",
    },
    {
      id: "centralization-dividend",
      executionPath: /centralization-dividend\.js.*centralization/,
      granularity: /each seed is an enterprise.*not an independent repository/i,
      time: /fiscal month.*twelve months.*not drained/,
      workload: /greenfield.*100 synthetic repositories.*eight seeds/,
      limitations: /no production calibration.*validated workplace operating range.*unknown/i,
      basis: "spec/empirical/centralization-dividend.md",
    },
    {
      id: "automation-economics",
      executionPath: /automation-economics\.js.*portfolio scheduler/,
      granularity: /workflow assets.*modeled costs and avoided labor/,
      time: /40-working-hour week.*52 weeks.*cutoff/,
      workload: /Two synthetic developers and two runner slots/,
      limitations: /not empirically calibrated.*validated workplace operating range.*unknown/i,
      basis: "spec/empirical/automation-economics.md",
    },
    {
      id: "coordination-tax",
      executionPath: /coordination-tax\.js.*portfolio scheduler/,
      granularity: /four repositories.*item-slots, not labor/,
      time: /scheduler slot.*24 slots.*without warm-up or queue drain/,
      workload: /four teams and twelve people.*workload is fixed before treatments/i,
      limitations: /rather than repository-calibrated.*validated workplace operating range.*unknown/i,
      basis: "spec/empirical/coordination-tax.md",
    },
    {
      id: "price-of-success",
      executionPath: /native town.*adoption model.*Clear and storm/,
      granularity: /user cohorts.*not GitHub accounts.*not individual user histories/,
      time: /28 days without draining queues.*quarter-hour/,
      workload: /Eight paired seeds.*10,000-user market/,
      limitations: /not calibrated user behavior.*validated workplace operating range.*unknown/i,
      basis: "spec/empirical/price-of-success.md",
    },
    {
      id: "fragile-ecosystem",
      executionPath: /fragile-town.*ecosystem network, resolver and simulation/,
      granularity: /producers and consumers.*one seed is an ecosystem/i,
      time: /1,440-minute day.*14 days without queue drain/,
      workload: /100 repositories.*seeded preferential network/,
      limitations: /not calibrated to a package registry.*validated operating range.*unknown/i,
      basis: "spec/empirical/fragile-ecosystem.md",
    },
    {
      id: "enterprise-digital-twin",
      executionPath: /illustrative priors.*not replay a private enterprise history/,
      granularity: /Aggregate dispatch.*not individual developer trajectories/,
      time: /30-day synthetic forecasts.*daily dispatch caps/,
      workload: /synthetic futures.*caps of two and six.*not establish a validated workplace/,
      basis: "spec/empirical/enterprise-digital-twin.md",
    },
    {
      id: "campaign-portfolio",
      executionPath: /portfolio allocation and ownership hosts/,
      granularity: /Synthetic enterprises.*weekly resource allocation/,
      time: /Six synthetic months.*weekly activity.*cutoff/,
      workload: /ten repositories.*eight paired enterprise seeds.*synthetic/,
      basis: "spec/empirical/campaign-portfolio.md",
    },
    {
      id: "going-viral",
      executionPath: /automation-economics@2.*not a human participant study/,
      granularity: /game objectives.*do not establish human enjoyment/,
      time: /week-16 checkpoint.*week-52 cutoff.*not drained/,
      workload: /One, two or four developers.*synthetic/,
      basis: "spec/empirical/going-viral.md",
    },
    {
      id: "ai-trust",
      executionPath: /ai-trust\.js.*native RepoTown town.*developerModel/,
      granularity: /Four synthetic authors.*two teams.*reviewer/,
      time: /four daily cutoffs.*ten-day, 37-arm panel/,
      workload: /one seeded issue per author.*hour 24/,
      basis: "spec/empirical/ai-trust-odd.md",
    },
    {
      id: "developer-assistance-productivity",
      executionPath: /developer-assistance-productivity\.js.*developerTrial.*native RepoTown towns/,
      granularity: /four synthetic authors and two reviewers.*voluntary access/,
      time: /four daily steps.*364.*day seven/,
      workload: /Eight declared seeds.*one issue per author/,
      basis: "spec/empirical/augmented-developer.md#study-h-assistance-productivity",
    },
    {
      id: "developer-skill-formation",
      executionPath: /developer-skill-formation\.js.*assessment enabled.*native RepoTown/,
      granularity: /Four synthetic authors and one reviewer.*six matched/,
      time: /six steps.*three training days.*28-day no-practice interval/,
      workload: /one synthetic issue per author.*Separate synthetic/,
      basis: "spec/empirical/augmented-developer.md#study-i-skill-formation-and-unassisted-performance",
    },
    {
      id: "developer-supervision-saturation",
      executionPath: /developer-supervision-saturation\.js.*native RepoTown towns/,
      granularity: /Four synthetic author-supervisors.*four configured agent-session slots/,
      time: /four daily steps.*364.*day seven/,
      workload: /Eight declared seeds.*three issues per author/,
      basis: "spec/empirical/augmented-developer.md#study-j-supervision-saturation",
    },
  ];
  for (const expected of fidelityStudies) {
    const definition = await service.describe(expected.id);
    const profile = definition.fidelityProfile;
    assert.ok(profile, `${expected.id} has catalog-backed fidelity metadata`);
    assert.match(profile.executionPath, expected.executionPath);
    assert.match(profile.granularity, expected.granularity);
    assert.match(profile.time, expected.time);
    assert.match(profile.workload, expected.workload);
    if (expected.limitations) assert.match(profile.limitations, expected.limitations);
    assert.equal(profile.basis, expected.basis);

    const listing = await service.search({ query: expected.id, details: true });
    const row = listing.studies.find(row => row.id === expected.id);
    assert.ok(row);
    assert.deepEqual(detailedDefinition(row).fidelityProfile, profile);
    assert.deepEqual((await service.schema(expected.id))["x-repotown-study"].scientificContext.fidelityProfile, profile);
    assert.deepEqual((await service.plan(expected.id)).fidelityProfile, profile);
    assert.deepEqual((await service.estimate(expected.id)).fidelityProfile, profile);

    const resolved = (await validateAndResolveStudy(expected.id, { cwd, repoRoot: REPO_ROOT })).resolved;
    assert.ok(resolved);
    const { fidelityProfile, ...legacyDefinition } = resolved.definition;
    assert.ok(fidelityProfile);
    const manifestArgs = {
      runId: `profile-${expected.id}`, studyDef: resolved.definition, spec: { template: expected.id },
      design: resolved.design, trialsPlan: resolved.trialsPlan,
      workerFilePath: join(REPO_ROOT, `public/cracktro/studies/${expected.id}.js`),
      recipeFilePath: join(REPO_ROOT, `public/cracktro/studies/${expected.id}.json`),
      repoRoot: REPO_ROOT,
    };
    const manifest = buildProvenanceManifest(manifestArgs);
    const legacyManifest = buildProvenanceManifest({ ...manifestArgs, studyDef: legacyDefinition });
    assert.equal(manifest.fingerprints.definitionSha256, legacyManifest.fingerprints.definitionSha256);
    assert.equal((await service.plan(expected.id)).definitionSha256, legacyManifest.fingerprints.definitionSha256);
    assert.equal(Object.hasOwn(manifest, "fidelityProfile"), false);
    assert.equal(Object.hasOwn(manifest.studyMetadata ?? {}, "fidelityProfile"), false);
  }

  const temporalVariant = { id: "temporal-short-profile", template: "enterprise-temporal-resolution",
    seeds: [7], steps: 1, arms: ["persistent-event"] };
  const temporalPlan = await service.plan(temporalVariant, { fidelitySelection: fidelityRequest });
  assert.equal(temporalPlan.horizon.steps, 1);
  assert.deepEqual(temporalPlan.fidelityProfile, (await service.describe("enterprise-temporal-resolution")).fidelityProfile);
  assert.equal(temporalPlan.fidelitySelection.status, "abstain");
  assert.equal(temporalPlan.fidelitySelection.selected, null);

  const resolved = (await validateAndResolveStudy(variant, { cwd, repoRoot: REPO_ROOT })).resolved;
  assert.ok(resolved);
  const manifestArgs = {
    runId: "profile-test", studyDef: resolved.definition, spec: variant,
    design: resolved.design, trialsPlan: resolved.trialsPlan,
    workerFilePath: join(REPO_ROOT, "public/cracktro/studies/enterprise-campaign-surge.js"),
    recipeFilePath: join(REPO_ROOT, "public/cracktro/studies/enterprise-campaign-surge.json"),
    repoRoot: REPO_ROOT,
  };
  const manifest = buildProvenanceManifest(manifestArgs);
  const { fidelityProfile, ...oldDefinition } = resolved.definition;
  const oldManifest = buildProvenanceManifest({ ...manifestArgs, studyDef: oldDefinition });
  assert.equal(manifest.fingerprints.definitionSha256, oldManifest.fingerprints.definitionSha256);
  assert.equal((await service.plan(variant)).definitionSha256, oldManifest.fingerprints.definitionSha256);
  assert.equal(Object.hasOwn(manifest, "fidelityProfile"), false);
  assert.equal(Object.hasOwn(manifest.studyMetadata ?? {}, "fidelityProfile"), false);

  const input = new PassThrough();
  const output = new PassThrough();
  const server = createStudiesMcpServer({ cwd, repoRoot: REPO_ROOT });
  const serving = server.serveStdio({ input, output });
  let buffer = "";
  let id = 0;
  const pending = new Map();
  output.setEncoding("utf8");
  output.on("data", chunk => {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const message = JSON.parse(line);
      pending.get(message.id)?.(message);
      pending.delete(message.id);
    }
  });
  const rpc = (method, params) => new Promise(resolve => {
    const requestId = ++id;
    pending.set(requestId, resolve);
    input.write(`${JSON.stringify({ jsonrpc: "2.0", id: requestId, method, params })}\n`);
  });
  try {
    await rpc("initialize", {});
    for (const study of ["enterprise-campaign-surge", "actions-capacity", ...fidelityStudies.map(({ id }) => id)]) {
      for (const method of ["describe", "schema", "plan", "estimate"]) {
        const expected = await service[method](study);
        const cli = await invokeCli(["studies", method, study, "--json"], { cwd, repoRoot: REPO_ROOT });
        assert.equal(cli.exitCode, EXIT_CODES.OK);
        assert.deepEqual(JSON.parse(cli.stdout), expected);
        const reply = await rpc("tools/call", { name: `study_${method}`, arguments: { study } });
        assert.deepEqual(reply.result.structuredContent, expected);
      }
    }
  } finally {
    input.end();
    await serving;
  }
});

test("workload importer transport: real fixture creator, CLI defines local-file import, MCP exposes inline import", async () => {
  const workloadRecord = {
    schema: "gh-cao-offline-workload",
    schema_version: 1,
    generator: "github-history-simulator",
    generator_version: "2",
    scenario: "fixture",
    scenario_seed: 7,
    as_of: "2026-01-01T00:00:00Z",
    repository: "example/repo",
    run_id: 1,
    attempt: 1,
    attempt_id: 1,
    created_at: "2026-01-01T00:00:00Z",
    run_started_at: "2026-01-01T00:00:01Z",
    run_completed_at: "2026-01-01T00:10:00Z",
    status: "completed",
    conclusion: "success",
    agent_start_status: "started",
    failure_stage: null,
    request_count: 2,
    inference_time_ms: 100,
    ai_credits: 1,
    usage: { present: true, github_api_calls: 3 },
    jobs: [
      { id: 1, name: "safe_outputs", dependencies: [], dependency_ids: [], created_at: "2026-01-01T00:00:02Z", started_at: "2026-01-01T00:00:03Z", completed_at: "2026-01-01T00:01:03Z", queue_ms: 100, pickup_ms: 100, duration_ms: 60000 },
      { id: 2, name: "agent", dependencies: ["safe_outputs"], dependency_ids: [1], created_at: "2026-01-01T00:01:03Z", started_at: "2026-01-01T00:01:04Z", completed_at: "2026-01-01T00:09:04Z", queue_ms: 100, pickup_ms: 100, duration_ms: 480000 },
      { id: 3, name: "conclusion", dependencies: ["safe_outputs", "agent"], dependency_ids: [1, 2], created_at: "2026-01-01T00:09:04Z", started_at: "2026-01-01T00:09:05Z", completed_at: "2026-01-01T00:10:00Z", queue_ms: 100, pickup_ms: 100, duration_ms: 55000 },
    ],
  };
  const { createWorkloadStudy } = await import("../src/studies/workload.mjs");
  const spec = createWorkloadStudy({
    id: "workload-import-test",
    sources: [{
      jsonl: `${JSON.stringify(workloadRecord)}\n`,
      sourceRevision: "4a2f3c1d0b2e4f5a6b7c8d9e0f1a2b3c4d5e6f70",
    }],
    capacities: [1, 2],
  });
  assert.equal(spec.id, "workload-import-test");
  assert.equal(spec.template, "actions-capacity");
  assert.deepEqual(spec.seeds, [7]);

  const { studiesCommand } = await import("../src/cli/studies-cli.mjs");
  const cliImport = studiesCommand.subcommands.find((sub) => sub.name === "import-workload");
  assert.ok(cliImport);
  assert.equal(cliImport.positionals[0].variadic, true);
  assert.ok(cliImport.options.id);
  assert.ok(cliImport.options["source-revision"]);

  const tool = buildMcpToolDefinitions().find((entry) => entry.name === "study_import_workload");
  assert.ok(tool);
  assert.deepEqual(tool.inputSchema.required, ["id", "sources"]);
  assert.equal(tool.inputSchema.properties.sources.items.required.includes("sourceRevision"), true);
  assert.equal(tool.annotations.readOnlyHint, false);
  assert.equal(tool.annotations.idempotentHint, false);
});

test("MCP study_import_workload dispatches inline input to the mock service", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  /** @type {any} */ let received = null;
  /** @type {any} */ let registered = null;
  /** @type {any} */
  const mockService = {
    importWorkload(payload) {
      received = payload;
      return { spec: { id: payload.id, template: "actions-capacity", seeds: [7, 19] } };
    },
    register(spec) {
      registered = spec;
      return {
        id: spec.id,
        template: spec.template,
        relativePath: `.repotown/studies/${spec.id}.json`,
        spec,
      };
    },
  };
  const mcp = createStudiesMcpServer({ cwd: process.cwd(), repoRoot: REPO_ROOT, service: mockService });
  const servePromise = mcp.serveStdio({ input, output });
  output.setEncoding("utf8");
  let buffer = "";
  let nextId = 1;
  const waiters = new Map();
  output.on("data", chunk => {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const message = JSON.parse(line);
      if (message.id !== undefined && waiters.has(message.id)) {
        waiters.get(message.id)(message);
        waiters.delete(message.id);
      }
    }
  });
  const send = (method, params) => {
    const id = nextId++;
    const pending = new Promise(resolve => waiters.set(id, resolve));
    input.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    return pending;
  };
  await send("initialize", {});
  const response = await send("tools/call", {
    name: "study_import_workload",
    arguments: {
      id: "gha-workload",
      sources: [{ jsonl: "{\"run_id\":\"1\"}\n", sourceRevision: "4a2f3c1d0b2e4f5a6b7c8d9e0f1a2b3c4d5e6f70" }],
      capacities: [1, 4],
      includeBaseline: true,
    },
  });
  assert.equal(response.result.isError, false);
  assert.equal(received.id, "gha-workload");
  assert.equal(received.sources[0].sourceRevision, "4a2f3c1d0b2e4f5a6b7c8d9e0f1a2b3c4d5e6f70");
  assert.deepEqual(received.capacities, [1, 4]);
  assert.equal(registered.id, "gha-workload");
  assert.deepEqual(response.result.structuredContent, {
    id: "gha-workload",
    template: "actions-capacity",
    relativePath: ".repotown/studies/gha-workload.json",
    seedCount: 2,
  });
  input.end();
  await servePromise;
});

test("offline/unbuilt invariant: API, CLI, and MCP load and inspect catalog/schemas without importing public/engine/*", () => {
  const probeScript = `
    import Module from "node:module";
    import studies from "./public/studies.json" with { type: "json" };
    const assets = studies.find(row => row.id === "ai-trust").assets;
    Module.registerHooks({
      resolve(specifier, context, nextResolve) {
        if (context.parentURL?.endsWith("/cracktro/studies/ai-trust.js") && !assets.includes(specifier.slice(2)))
          throw new Error("UNDECLARED_AI_TRUST_ASSET:" + specifier);
        if (specifier.includes("public/engine/") || specifier.includes("/engine/city.js") || specifier.includes("/engine/modules/")) {
          throw new Error("FORBIDDEN_ENGINE_IMPORT:" + specifier);
        }
        return nextResolve(specifier, context);
      }
    });
    const { createStudiesService } = await import("./src/studies/api.mjs");
    const { createStudiesMcpServer } = await import("./src/mcp/server.mjs");
    const { studiesCommand } = await import("./src/cli/studies-cli.mjs");
    const svc = createStudiesService({ repoRoot: process.cwd(), cwd: process.cwd() });
    const list = await svc.list({ limit: 5 });
    await svc.schema("ai-trust");
    await svc.schema("developer-assistance-productivity");
    const desc = await svc.describe("campaign-portfolio");
    const schema = await svc.schema("campaign-portfolio");
    const valid = await svc.validate({ id: "my-camp", template: "campaign-portfolio", seeds: [7, 19, 41, 73] });
    const caps = svc.capabilities();
    const mcp = createStudiesMcpServer({ repoRoot: process.cwd(), cwd: process.cwd() });
    console.log(JSON.stringify({
      listed: list.studies.length,
      total: list.total,
      paramsCount: desc.parameters.items.length,
      schemaDraft: schema.$schema,
      valid: valid.valid,
      coreOps: caps.coreOperations.length,
      mcpTools: mcp.tools.length,
      cohortTool: mcp.tools.some(tool => tool.name === "study_adoption_cohort"),
      calibrationTool: mcp.tools.some(tool => tool.name === "study_adoption_calibration"),
      calibrationPoints: (await svc.adoptionCalibration({})).points,
      cliSubs: studiesCommand.subcommands.length,
    }));
  `;
  const raw = execFileSync(process.execPath, ["--input-type=module", "-e", probeScript], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  const parsed = JSON.parse(raw.trim());
  assert.equal(parsed.listed, 5);
  assert.ok(parsed.total >= 69);
  assert.ok(parsed.paramsCount >= 10);
  assert.equal(parsed.schemaDraft, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(parsed.valid, true);
  assert.ok(parsed.coreOps >= 25);
  assert.equal(parsed.mcpTools, 24);
  assert.equal(parsed.cohortTool, true);
  assert.equal(parsed.calibrationTool, true);
  assert.ok(parsed.calibrationPoints.includes("grid-100-15"));
  assert.ok(parsed.cliSubs >= 30);
});

test("scripts/study.mjs worker succeeds when invoked via node --input-type=module -e", () => {
  const out = execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { study } from "./scripts/study.mjs";
       const rows = await study("dummy", 2);
       console.log(JSON.stringify({ count: rows.length, firstArm: rows[0].arm, lastStep: rows.at(-1).position.step }));`,
    ],
    { cwd: REPO_ROOT, encoding: "utf8" },
  );
  const res = JSON.parse(out.trim());
  assert.equal(res.count, 6);
  assert.equal(res.firstArm, "One review per day");
  assert.equal(res.lastStep, 10);
});

test("unified definitions, ODD protocol extraction, and Draft 2020-12 JSON Schema discovery", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "studies-def-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT });

  const def = await service.describe("campaign-portfolio");
  assert.equal(def.id, "campaign-portfolio");
  assert.equal(def.template, "campaign-portfolio");
  assert.equal(def.arms.referenceArm, "Human");
  assert.ok(def.arms.names.includes("Independent"));
  assert.equal(def.odd.path, "spec/empirical/campaign-portfolio.md");
  assert.equal(def.odd.exists, true);
  assert.ok(def.odd.summary && def.odd.summary.length > 20);
  assert.ok(def.hypotheses.length >= 1);
  assert.equal(def.resources.externalInferenceRequired, false);
  assert.equal(def.visualization.slide, "com-campaign-portfolio");

  const maskParam = def.parameters.items.find((/** @type {any} */ p) => p.name === "mask");
  assert.ok(maskParam);
  assert.equal(maskParam.protoType, "uint32");
  assert.equal(maskParam.jsonType, "integer");
  assert.equal(maskParam.required, true);

  const valueMetric = def.metrics.items.find((/** @type {any} */ m) => m.name === "value");
  assert.ok(valueMetric);

  const surge = await service.describe("enterprise-campaign-surge");
  assert.equal(surge.factorial.factors.length, 6);
  assert.ok(surge.metrics.items.some((/** @type {any} */ item) => item.name === "maintenance"));
  assert.ok(surge.metrics.items.some((/** @type {any} */ item) => item.name === "runnerHours"));
  assert.ok(surge.limitations.some((/** @type {any} */ item) => item.classification === "unidentifiable"));
  assert.ok(surge.limitations.some((/** @type {any} */ item) => item.classification === "inferred"));
  assert.ok(surge.odd.sections.decisionsAndEmergence);
  assert.equal(surge.metrics.items.find((/** @type {any} */ item) => item.name === "recoveryDays").censoredWhenSentinel, true);
  const surgeEstimate = await service.estimate("enterprise-campaign-surge");
  assert.equal(surgeEstimate.totalTrials, 1024);
  assert.equal(surgeEstimate.sequentialAllocationHint.applicable, false);
  assert.deepEqual(surgeEstimate.limitations, surge.limitations);
  const adoptionEstimate = await service.estimate("agent-adoption-verification");
  assert.equal(adoptionEstimate.sequentialAllocationHint.applicable, false);
  assert.equal(adoptionEstimate.sequentialAllocationHint.strategy, "preserve-complete-factorial");
  assert.equal(Object.hasOwn(adoptionEstimate.sequentialAllocationHint, "stage2Confirmation"), false);
  const adoptionSingle = await service.estimate({
    id: "adoption-single", template: "agent-adoption-verification", seeds: [3701], arms: { A: { mask: 0 } },
  });
  assert.equal(adoptionSingle.sequentialAllocationHint.strategy, "diagnostic-single-arm");
  assert.equal(adoptionSingle.sequentialAllocationHint.applicable, false);
  const adoption = await service.describe("agent-adoption-verification");
  assert.ok(adoption.fidelityProfile.basis.endsWith("agent-adoption-verification.md"));
  const quote = adoption.metrics.items.find((/** @type {any} */ item) => item.name === "requestedInspectionHours");
  const supervision = adoption.metrics.items.find((/** @type {any} */ item) => item.name === "supervisionHours");
  const cost = adoption.metrics.items.find((/** @type {any} */ item) => item.name === "costPerCleanMergeUsd");
  assert.ok(quote.limitations.some((/** @type {any} */ item) => item.id === "adoption-assigned-quotes-only"));
  assert.ok(!supervision.limitations?.some((/** @type {any} */ item) => item.id === "adoption-assigned-quotes-only"));
  assert.deepEqual(cost.limitations.find((/** @type {any} */ item) => item.id === "adoption-cutoff-quality").propagatedFrom,
    ["cleanMerges"]);
  assert.ok(adoption.limitations.some((/** @type {any} */ item) => item.id === "adoption-empirical-validation-gap"));
  assert.equal(valueMetric.direction, "higher-is-better");
  assert.equal(valueMetric.role, "primary");

  const schema = await service.schema("review-gates");
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(schema.properties.steps.maximum, 4);
  assert.deepEqual(schema.$defs.TemplateArmName.enum, ["One approval", "Two approvals"]);
  assert.ok(schema.$defs.ParameterConfig.properties.requiredReviewers);
  assert.equal(schema.$defs.ParameterConfig.properties.requiredReviewers.type, "integer");

  const portfolioSchema = await service.schema("campaign-portfolio");
  assert.equal(portfolioSchema["x-repotown-study"].scientificContext.modelFidelity, def.model.fidelity);
  assert.equal(portfolioSchema["x-repotown-study"].scientificContext.interpretation, def.interpretation);
  assert.equal(portfolioSchema["x-repotown-study"].scientificContext.limitations[0].id, "synthetic-portfolio");

  const surgeSchema = await service.schema("enterprise-campaign-surge");
  assert.equal(surgeSchema["x-repotown-study"].scientificContext.modelFidelity, surge.model.fidelity);
  assert.equal(surgeSchema["x-repotown-study"].scientificContext.interpretation, surge.interpretation);
  assert.deepEqual(surgeSchema["x-repotown-study"].scientificContext.limitations, surge.limitations);
});

test("measurement limitation references must match canonical study metric IDs", () => {
  assert.throws(
    () => buildMetricsMetadata({
      id: "reference-check",
      metrics: ["knownMetric"],
      limitations: [{ id: "bad-reference", measurements: ["misspelledMetric"] }],
    }),
    /references unknown metric\(s\): misspelledMetric/,
  );
});

test("persisted pre-annotation manifests verify without acquiring newly scoped limitations", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "studies-old-limitation-manifest-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT });
  const run = await service.run("enterprise-campaign-surge", {
    seeds: [7],
    steps: 1,
    arms: ["100000", "100001"],
    jobs: 1,
  });
  const runDir = join(cwd, ".repotown/runs", run.runId);
  const manifestPath = join(runDir, "manifest.json");
  const statePath = join(runDir, "state.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const currentDefinitionFingerprint = manifest.fingerprints.definitionSha256;
  const scopedRecovery = manifest.studyMetadata.metricsMeta
    .find((/** @type {any} */ metric) => metric.name === "recoveryDays")
    .limitations.find((/** @type {any} */ limitation) => limitation.id === "recovery-validity");
  assert.ok(scopedRecovery);
  const currentResults = JSON.parse(await readFile(join(runDir, "results.json"), "utf8"));
  assert.deepEqual(
    currentResults.comparisons[0].metrics.recoveryDays.limitations.map((/** @type {any} */ limitation) => limitation.id),
    ["recovery-validity"],
  );
  const currentComparison = await service.compare(run.runId);
  assert.deepEqual(
    currentComparison.comparisons[0].metrics.recoveryDays.limitationsByRun[run.runId],
    [scopedRecovery],
  );
  const explanation = await service.explain(run.runId);
  assert.ok(explanation.caveats.some((/** @type {string} */ caveat) =>
    caveat.includes("[measurements: recoveryDays, postSurgeRecoveryHours]")));

  // Recreate the persisted metadata shape from before metric-scoped annotations existed.
  delete manifest.studyMetadata.metricDependencyGraphVersion;
  delete manifest.studyMetadata.limitationDeclarationsKnown;
  manifest.studyMetadata.metricsMeta = manifest.studyMetadata.metricsMeta.map(
    (/** @type {any} */ metric) => {
      const { limitations, ...legacyMetric } = metric;
      return legacyMetric;
    },
  );
  manifest.studyMetadata.limitations = manifest.studyMetadata.limitations.map(
    (/** @type {any} */ limitation) => {
      const { measurements, ...legacyLimitation } = limitation;
      return legacyLimitation;
    },
  );
  const legacyDefinitionFingerprint = studyDefinitionFingerprint({
    templateId: manifest.templateId,
    studyId: manifest.studyId,
    measurementVersion: manifest.protocol.measurementVersion,
    model: manifest.design.model,
    steps: manifest.design.steps,
    batchSteps: manifest.design.batchSteps,
    seeds: manifest.design.seeds,
    arms: manifest.design.arms,
    question: manifest.protocol.question,
    interpretation: manifest.studyMetadata.interpretation ?? null,
    metrics: manifest.studyMetadata.metricsMeta,
    factorial: manifest.studyMetadata.factorial ?? null,
    limitations: manifest.studyMetadata.limitations,
  });
  assert.notEqual(legacyDefinitionFingerprint, currentDefinitionFingerprint);
  manifest.fingerprints.definitionSha256 = legacyDefinitionFingerprint;
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  const state = JSON.parse(await readFile(statePath, "utf8"));
  state.definitionSha256 = legacyDefinitionFingerprint;
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`);

  const legacySummary = recomputeResultsFromRecord(await service.inspectRun(run.runId));
  assert.equal(legacySummary.metrics.find((/** @type {any} */ metric) => metric.name === "recoveryDays").limitations, undefined);
  assert.equal(legacySummary.comparisons[0].metrics.recoveryDays.limitations, undefined);
  await writeFile(join(runDir, "results.json"), `${JSON.stringify(legacySummary, null, 2)}\n`);
  const legacyApiResults = await service.results(run.runId);
  assert.equal(legacyApiResults.metrics.find((/** @type {any} */ metric) => metric.name === "recoveryDays").limitations, undefined);
  const legacyComparison = await service.compare(run.runId);
  assert.equal(Object.hasOwn(legacyComparison.comparisons[0].metrics.recoveryDays, "limitationsByRun"), false);

  const verification = await service.verify(run.runId, { jobs: 1 });
  assert.equal(verification.verified, true);
  assert.equal(verification.checks.find((/** @type {any} */ check) => check.id === "definition-fingerprint").ok, true);
  assert.equal(verification.checks.find((/** @type {any} */ check) => check.id === "results-reduction-integrity").ok, true);
  assert.equal(verification.checks.find((/** @type {any} */ check) => check.id === "deterministic-replay").ok, true);
});

test("developer Studies expose the native review policy without rewriting implicit treatments", async () => {
  const service = createStudiesService({ cwd: REPO_ROOT, repoRoot: REPO_ROOT });
  const template = "developer-assistance-productivity";
  const spec = { id: "review-policy", template };
  const policy = (await service.schema(template)).$defs.ParameterConfig.properties.reviewEffort;
  assert.deepEqual(policy.enum, ["verification", "baseline", "legacy", "fixed", "matched", "risk-based"]);
  assert.equal(policy.default, "verification");
  assert.match(policy.description, /simulation\.aiTrust\.reviewEffort/);
  const result = await service.search({ query: "simulation.aiTrust.reviewEffort", parameters: true });
  assert.deepEqual(result.studies.map(row => row.id).sort(), [
    "agent-adoption-verification",
    template,
    "developer-skill-formation",
    "developer-supervision-saturation",
    "verification-k1",
    "verification-k2",
    "verification-k3",
    "verification-k4",
    "verification-k5",
    "verification-k6",
    "verification-k7",
    "verification-k8",
  ]);
  const check = await validateAndResolveStudy(spec, { repoRoot: REPO_ROOT, cwd: REPO_ROOT });
  assert.ok(check.resolved);
  assert.equal(Object.hasOwn(check.resolved.recipe.arms.delegated, "reviewEffort"), false);
  for (const reviewEffort of policy.enum)
    assert.ok((await service.validate({ ...spec, parameters: { reviewEffort } })).valid);
  assert.equal((await service.validate({ ...spec, parameters: { reviewEffort: "invalid" } })).valid, false);
  const minutes = (await service.schema(template)).$defs.ParameterConfig.properties.minutes;
  assert.equal(minutes.default, 15);
  assert.match(minutes["x-unit"], /per size unit/);
  assert.ok((await service.validate({ ...spec, parameters: { minutes: 0 } })).valid);
  assert.equal((await service.validate({ ...spec, parameters: { minutes: 1441 } })).valid, false);
  assert.equal((await service.schema("ai-trust")).$defs.ParameterConfig.properties.reviewEffort, undefined);
});

test("parameter discovery reuses canonical worker metadata across API, CLI, and MCP", async () => {
  const cwd = join(REPO_ROOT, ".parameter-discovery-no-runs");
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT });
  const query = "REQUIRED REVIEWERS";
  const result = await service.search({ query, parameters: true, details: true });
  const gate = result.studies.find(row => row.id === "review-gates");
  assert.ok(gate);
  assert.ok("parameterMatches" in gate);
  const matches = /** @type {any} */ (gate.parameterMatches);
  const definition = await service.describe(gate.id);
  assert.deepEqual(matches.model, definition.model);
  assert.deepEqual(matches.items, definition.parameters.items.filter(p => p.name === "requiredReviewers"));
  assert.deepEqual(detailedDefinition(gate), definition);
  assert.equal((await service.search({ query })).total, 0);
  const page = await service.search({ query, parameters: true, limit: 1, offset: 1, fields: ["id", "parameterMatches"] });
  assert.equal(page.total, result.total);
  assert.deepEqual(page.studies, result.studies.slice(1, 2).map(row => ({
    id: row.id, parameterMatches: /** @type {any} */ (row).parameterMatches,
  })));
  const reviews = await service.search({ query: "review", parameters: true });
  assert.ok(reviews.total > 1);
  const second = await service.search({ query: "review", parameters: true, limit: 1, offset: 1 });
  assert.equal(second.total, reviews.total);
  assert.deepEqual(second.studies, reviews.studies.slice(1, 2));
  const combined = await service.list({ query: "review-gates", parameterQuery: query, fields: ["id"] });
  assert.deepEqual(combined.studies, [{ id: "review-gates" }]);
  const cli = await invokeCli(["studies", "search", query, "--parameters", "--details", "--json"], { cwd });
  assert.equal(cli.exitCode, EXIT_CODES.OK, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout), result);
  const text = await invokeCli(["studies", "search", query, "--parameters"], { cwd });
  assert.equal(text.exitCode, EXIT_CODES.OK, text.stderr);
  assert.match(text.stdout, /review-gates\.js: requiredReviewers/);
  const unknown = await invokeCli(["studies", "search", "which model determines review duration?", "--parameters"], { cwd });
  assert.equal(unknown.exitCode, EXIT_CODES.OK, unknown.stderr);
  assert.match(unknown.stdout, /Mechanism ownership remains unknown/);

  const mcp = createStudiesMcpServer({ cwd, repoRoot: REPO_ROOT, service });
  /** @type {Record<string, any> | undefined} */
  let response;
  await mcp.handleMessage({
    jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "study_list", arguments: { parameterQuery: query, details: true } },
  }, message => { response = message; });
  assert.ok(response);
  assert.equal(response.result.isError, false);
  const { query: _query, ...listing } = result;
  assert.deepEqual(response.result.structuredContent, listing);
  assert.deepEqual((await service.search({ query: "which model determines review duration?", parameters: true })).studies, []);
  await assert.rejects(service.list({ parameterQuery: "  " }), /non-empty/);
});

test("parameter discovery retains exact local source identity and surfaces invalid definitions", async t => {
  const cwd = join(REPO_ROOT, `.parameter-discovery-${randomUUID()}`);
  const dir = join(cwd, ".repotown", "studies");
  await mkdir(dir, { recursive: true });
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const path = join(dir, "different-file-name.json");
  await writeFile(path, JSON.stringify({
    id: "local-review", template: "review-gates", parameters: { requiredReviewers: 2 },
  }));
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT, allowExternalFiles: false });
  const result = await service.list({ source: "local", parameterQuery: "requiredReviewers", details: true });
  assert.equal(result.studies.length, 1);
  assert.equal(detailedDefinition(result.studies[0]).source, "local");
  assert.equal(detailedDefinition(result.studies[0]).parameters.overrides.requiredReviewers, 2);
  assert.equal(result.studies[0].id, "local-review");
  await writeFile(path, JSON.stringify({ id: "local-review", template: "not-a-template" }));
  await assert.rejects(service.list({ source: "local", parameterQuery: "review", fields: ["id"] }), /not-a-template/);
});

test("detailed study listing reuses canonical definitions across API, CLI, and MCP", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "studies-details-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT });
  const { studiesCommand } = await import("../src/cli/studies-cli.mjs");
  const options = {
    source: /** @type {const} */ ("builtin"),
    limit: 1,
    details: true,
    fields: ["id", "definition"],
  };
  const expected = await service.list(options);
  assert.equal(expected.studies.length, 1);
  const firstDetailed = detailedDefinition(expected.studies[0]);
  assert.ok(firstDetailed.model.workerPath);
  assert.ok(Array.isArray(firstDetailed.parameters.items));
  assert.equal(studiesCommand.subcommands.find(command => command.name === "list").options.details.type, "boolean");
  assert.equal(
    buildMcpToolDefinitions().find(tool => tool.name === "study_list").inputSchema.properties.details.type,
    "boolean",
  );

  const ordinaryList = await service.list({ source: "builtin", limit: 1 });
  assert.equal(Object.hasOwn(ordinaryList.studies[0], "definition"), false);

  const mcp = createStudiesMcpServer({ cwd, repoRoot: REPO_ROOT, service });
  /** @type {Record<string, any> | undefined} */
  let mcpResponse;
  await mcp.handleMessage({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: {
      name: "study_list",
      arguments: { ...options, fields: ["id", "definition"] },
    },
  }, message => { mcpResponse = message; });
  assert.ok(mcpResponse);
  assert.equal(mcpResponse.result.isError, false);
  assert.deepEqual(mcpResponse.result.structuredContent, expected);

  const cliResponse = await invokeCli([
    "studies", "list", "--source", "builtin", "--limit", "1",
    "--details", "--fields", "id,definition", "--json",
  ], { cwd, repoRoot: REPO_ROOT });
  assert.equal(cliResponse.exitCode, EXIT_CODES.OK, cliResponse.stderr);
  assert.deepEqual(JSON.parse(cliResponse.stdout), expected);

  const searchOptions = {
    query: "campaign-portfolio",
    details: true,
    limit: 50,
    fields: ["id", "definition"],
  };
  const expectedSearch = await service.search(searchOptions);
  const cliSearch = await invokeCli([
    "studies", "search", searchOptions.query, "--details",
    "--fields", "id,definition", "--json",
  ], { cwd, repoRoot: REPO_ROOT });
  assert.equal(cliSearch.exitCode, EXIT_CODES.OK, cliSearch.stderr);
  assert.deepEqual(JSON.parse(cliSearch.stdout), expectedSearch);

  /** @type {Record<string, any> | undefined} */
  let mcpSearchResponse;
  await mcp.handleMessage({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: {
      name: "study_list",
      arguments: searchOptions,
    },
  }, message => { mcpSearchResponse = message; });
  assert.ok(mcpSearchResponse);
  assert.equal(mcpSearchResponse.result.isError, false);
  assert.deepEqual(mcpSearchResponse.result.structuredContent, await service.list(searchOptions));

  const undeclared = await service.list({
    query: "enterprise-digital-twin",
    details: true,
    fields: ["id", "definition"],
  });
  assert.equal(Object.hasOwn(detailedDefinition(undeclared.studies[0]), "limitations"), false);
  const declared = await service.list({
    query: "enterprise-campaign-surge",
    details: true,
    fields: ["id", "definition"],
  });
  assert.ok(Array.isArray(detailedDefinition(declared.studies[0]).limitations));
});

test("detailed catalog preserves local file identity and skips unrequested definitions", async t => {
  const cwd = join(REPO_ROOT, `.study-discovery-${randomUUID()}`);
  const dir = join(cwd, ".repotown", "studies");
  await mkdir(dir, { recursive: true });
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const localSpec = { id: "local-variant", template: "dummy", seeds: [7, 19], steps: 2 };
  const localPath = join(dir, "different-name.json");
  await writeFile(localPath, JSON.stringify(localSpec));
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT, allowExternalFiles: false });
  const options = { source: /** @type {const} */ ("local"), details: true, fields: ["id", "definition"] };
  const result = await service.list(options);
  assert.equal(result.studies.length, 1);
  const row = result.studies[0];
  assert.equal(row.id, localSpec.id);
  const definition = detailedDefinition(row);
  assert.equal(definition.source, "local");
  assert.equal(definition.id, localSpec.id);
  assert.deepEqual(definition.design.seeds, localSpec.seeds);
  const fileDefinition = await service.describe(localPath);
  assert.equal(fileDefinition.source, "file");
  const { source: _fileSource, ...fileFields } = fileDefinition;
  const { source: _localSource, ...localFields } = definition;
  assert.deepEqual(localFields, fileFields);

  const cli = await invokeCli(["studies", "list", "--source", "local", "--details", "--fields", "id,definition", "--json"], { cwd });
  assert.equal(cli.exitCode, EXIT_CODES.OK, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout), result);
  const mcp = createStudiesMcpServer({ cwd, repoRoot: REPO_ROOT, service });
  /** @param {Record<string, any>} args */
  async function mcpList(args) {
    /** @type {Record<string, any> | undefined} */
    let response;
    await mcp.handleMessage({
      jsonrpc: "2.0", id: 1, method: "tools/call",
      params: { name: "study_list", arguments: args },
    }, message => { response = message; });
    assert.ok(response);
    return response.result;
  }
  assert.deepEqual((await mcpList(options)).structuredContent, { ...result, limit: 50 });

  await writeFile(join(dir, "filename-only.json"), JSON.stringify({ template: "dummy", seeds: [7] }));
  const filenameOnly = await service.list({ ...options, query: "filename-only" });
  assert.equal(filenameOnly.studies[0].id, "filename-only");
  assert.equal(detailedDefinition(filenameOnly.studies[0]).id, "filename-only");
  assert.equal(detailedDefinition(filenameOnly.studies[0]).source, "local");
  assert.equal((await mcpList({ ...options, query: "filename-only" })).isError, false);

  await writeFile(join(dir, "collision.json"), JSON.stringify({ id: "dummy", template: "dummy", title: "collision-marker" }));
  await assert.rejects(service.list({ ...options, query: "collision-marker" }), /conflicts with a built-in study/);
  const collisionMcp = await mcpList({ ...options, query: "collision-marker" });
  assert.equal(collisionMcp.isError, true);
  assert.match(collisionMcp.structuredContent.error.message, /conflicts with a built-in study/);
  const collisionCli = await invokeCli(["studies", "search", "collision-marker", "--details", "--json"], { cwd });
  assert.notEqual(collisionCli.exitCode, EXIT_CODES.OK);
  assert.match(collisionCli.stderr, /conflicts with a built-in study/);

  await writeFile(join(dir, "invalid.json"), JSON.stringify({ id: "invalid-local", template: "not-a-template" }));
  const projected = { source: /** @type {const} */ ("local"), query: "invalid-local", details: true, fields: ["id"] };
  assert.deepEqual((await service.list(projected)).studies, [{ id: "invalid-local" }]);
  assert.deepEqual((await mcpList(projected)).structuredContent.studies, [{ id: "invalid-local" }]);
  const projectedCli = await invokeCli(["studies", "search", "invalid-local", "--details", "--fields", "id", "--json"], { cwd });
  assert.equal(projectedCli.exitCode, EXIT_CODES.OK, projectedCli.stderr);
  assert.deepEqual(JSON.parse(projectedCli.stdout).studies, [{ id: "invalid-local" }]);
  await assert.rejects(service.list({ ...projected, fields: ["id", "definition"] }), /Unknown study template/);
});

test("study metadata exposes existing synthesized defaults and observed parameter bounds", async () => {
  const worker = await introspectWorkerModel(new URL("../public/cracktro/studies/dummy.js", import.meta.url).href);
  assert.equal(worker.dt, undefined);
  const definition = await createStudiesService({ cwd: REPO_ROOT, repoRoot: REPO_ROOT }).describe("dummy");
  assert.equal(definition.model.dt, 1);

  const params = extractParametersMetadata(
    { types: { Config: { retryDays: [1, "uint32"], optionalRate: [2, "double", "optional"] } } },
    { arms: { Reference: {}, Other: { retryDays: 4 } }, reference: "Reference" },
  );
  const retry = params.find(p => p.name === "retryDays");
  assert.equal(retry.default, 0);
  assert.equal(retry.unit, "days");
  assert.equal(retry.required, false);
  assert.equal(retry.range.minimum, 0);
  assert.equal(retry.range.observedMin, 4);
  const optional = params.find(p => p.name === "optionalRate");
  assert.equal(optional.default, null);
  assert.equal(optional.range.observedMin, null);
});

test("create, validate, register, conflict detection, and pre-execution planning (#576)", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "studies-author-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT });

  const outFile = join(cwd, "my-dummy.json");
  const created = await service.create({
    id: "my-dummy",
    from: "dummy",
    seeds: [7, 19, 42, 101],
    steps: 6,
    arms: ["One review per day", "Two reviews per day"],
    out: outFile,
  });
  assert.equal(created.spec.id, "my-dummy");
  assert.equal(created.spec.template, "dummy");
  assert.equal(created.warnings.length, 0);

  // Invalid specs caught cleanly before worker execution
  const badParam = await service.validate({
    id: "bad-param",
    template: "dummy",
    parameters: { nonExistentKnob: 123 },
  });
  assert.equal(badParam.valid, false);
  assert.match(badParam.errors[0].message, /Unknown parameter/);

  const badType = await service.validate({
    id: "bad-type",
    template: "dummy",
    parameters: { capacity: "fast" },
  });
  assert.equal(badType.valid, false);
  assert.match(badType.errors[0].message, /Expected integer/);

  const badHorizon = await service.validate({
    id: "bad-steps",
    template: "dummy",
    steps: 99,
  });
  assert.equal(badHorizon.valid, false);
  assert.match(badHorizon.errors[0].message, /Steps must be an integer between 1 and 10/);

  const badModelUrl = await service.validate({
    id: "evil-worker",
    template: "dummy",
    model: "https://example.com/evil.js",
  });
  assert.equal(badModelUrl.valid, false);

  // Registering works once with wx, fails on duplicate or built-in shadow
  const reg = await service.register(outFile);
  assert.equal(reg.id, "my-dummy");
  await assert.rejects(() => service.register(outFile), { code: "ERR_CONFLICT" });
  await assert.rejects(() => service.create({ id: "dummy", from: "dummy" }), { code: "ERR_CONFLICT" });

  // Uncalibrated estimate reports "unknown" before any local run of `dummy`
  const planBefore = await service.plan("my-dummy", {
    jobs: 2,
    budget: { maxTrials: 4, maxAiCredits: 500 },
  });
  assert.equal(planBefore.estimates.duration.estimatedMs, "unknown");
  assert.equal(planBefore.estimates.duration.calibrated, false);
  assert.equal(planBefore.externalInference.required, false);
  assert.equal(planBefore.budgetCheck.withinBudget, false);
  assert.ok(planBefore.sequentialAllocationHint);
  assert.equal(planBefore.sequentialAllocationHint.reference, "#576");
  assert.equal(planBefore.costSeparation.computationalBudget.maxTrials, 4);
  assert.equal(planBefore.costSeparation.simulatedEnterpriseCost.maxSimulatedAiCredits, 500);

  // Execute `my-dummy`, then verify `plan` calibrates duration and detects cached measurements
  const completed = await service.run("my-dummy", { jobs: 2 });
  assert.equal(completed.status, "completed");

  const planAfter = await service.plan("my-dummy", { jobs: 2 });
  assert.equal(planAfter.estimates.duration.calibrated, true);
  assert.equal(typeof planAfter.estimates.duration.estimatedMs, "number");
  assert.equal(planAfter.trials.cachedMeasurements, 8);
  assert.equal(planAfter.trials.cachedRunId, completed.runId);
});

test("Going Viral shares the pinned default but not an authored game, and rejects malformed traces", async () => {
  const service = createStudiesService();
  assert.deepEqual((await service.share("going-viral")).spec, { id: "going-viral" });
  assert.match((await service.open("going-viral", { printOnly: true })).url, /#going-viral$/);
  const { arms } = await service.describe("going-viral");
  const variant = JSON.parse(arms.definitions.Manual.definition);
  variant.game.title = "Custom game";
  const spec = { id: "custom-game", template: "going-viral", arms: { Manual: { definition: JSON.stringify(variant) } } };
  assert.ok((await service.validate(spec)).valid);
  await assert.rejects(service.share(spec), /custom parameter overrides/);
  for (const json of ["false", "[]", "42", '""', "null"]) {
    await assert.rejects(service.workshop(JSON.parse(json)), { code: "ERR_VALIDATION" });
  }
});

test("participant evidence joins matching gameplay checkpoints without changing the synthetic estimate", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "studies-workshop-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT });
  const { runId } = await service.run("going-viral", { arms: ["Manual", "Early discovery"], steps: 2, seeds: [7] });
  const { spec } = await service.share(runId);
  assert.deepEqual(spec, { id: "going-viral-run", template: "going-viral", arms: ["Manual", "Early discovery"], steps: 2, seeds: [7] });
  const before = await service.results(runId);
  assert.ok(before.limitations.some(limitation => limitation.id === "going-viral-synthetic-gameplay"));
  const projected = await service.compare(runId, "Early discovery", { metrics: ["score"] });
  assert.deepEqual(Object.keys(projected.comparisons[0].metrics), ["score"]);
  assert.equal(projected.scientificOutcome.primaryMetric, null);
  assert.deepEqual(projected.scientificOutcome.endpoints.map(e => e.primaryMetric), ["uptime", "featureVelocity"]);
  const explanation = await service.explain(runId, { audience: "player" });
  assert.equal(explanation.primaryMetric, null);
  assert.ok(explanation.caveats.some(caveat => caveat.includes("human enjoyment")));
  assert.match(explanation.takeaways.join(" "), /uptime: .*percentage points.*velocity: .*features\/week/);
  const joined = await service.workshop({ runId, policy: "human", evidence: { cohort: "pilot" } });
  assert.ok("comparison" in joined);
  assert.deepEqual(joined.comparison.synthetic.map(t => t.arm), ["Manual"]);
  const alternate = await service.workshop({ runId, settings: { repetition: 1 } });
  assert.ok("comparison" in alternate);
  assert.deepEqual(alternate.comparison.synthetic.map(t => t.arm), ["Early discovery"]);
  assert.equal(joined.participant.cohort, "pilot");
  assert.deepEqual(await service.results(runId), before);
  await assert.rejects(service.workshop({ runId, seed: 19 }), /No synthetic rows/);
});

test("scientific abstention vs support, audience explanations, compare, replay, verify, and historical archive", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "studies-sci-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT });

  // 1-2 seeds -> insufficient-evidence even when executionStatus === "completed"
  const underpowered = await service.run("dummy", { seeds: [7, 19], jobs: 2 });
  assert.equal(underpowered.status, "completed");
  assert.equal(underpowered.results.scientificOutcome.decision, "insufficient-evidence");
  const diagUnder = await service.diagnose(underpowered.runId);
  assert.ok(diagUnder.findings.some((/** @type {any} */ f) => f.code === "UNDERPOWERED_SAMPLE"));

  // Single arm -> abstain
  const singleArm = await service.run("dummy", { arms: ["One review per day"], seeds: [7, 19, 42, 101] });
  assert.equal(singleArm.status, "completed");
  assert.equal(singleArm.results.scientificOutcome.decision, "abstain");

  // >= 4 matched seeds on `dummy` where capacity=2 strictly improves `reviewed` over capacity=1 -> supported
  // Note: dummy metrics are ["arrived", "reviewed", "waiting"]; `arrived` is neutral/diagnostic so `reviewed` (higher-is-better) is primary!
  const powered = await service.run("dummy", {
    seeds: [7, 19, 42, 101, 137, 163],
    jobs: 2,
    trajectory: true,
  });
  assert.equal(powered.status, "completed");
  assert.equal(powered.results.scientificOutcome.decision, "supported");
  assert.equal(powered.results.scientificOutcome.bestCandidateArm, "Two reviews per day");

  // Audience-tailored explanations
  for (const audience of /** @type {const} */ (["player", "developer", "researcher"])) {
    const exp = await service.explain(powered.runId, { audience });
    assert.equal(exp.audience, audience);
    assert.equal(exp.scientificDecision, "supported");
    assert.ok(exp.takeaways.length >= 2);
  }

  // Intra-run and cross-run comparison
  const intra = await service.compare(powered.runId);
  assert.equal(intra.mode, "intra-run");
  assert.equal(intra.scientificOutcome.decision, "supported");

  const variantHighCap = await service.run("dummy", {
    seeds: [7, 19, 42, 101, 137, 163],
    parameters: { capacity: 4 },
    jobs: 2,
  });
  const cross = await service.compare(powered.runId, variantHighCap.runId, {
    armA: "One review per day",
    armB: "One review per day",
  });
  assert.equal(cross.mode, "cross-run");
  assert.ok(cross.comparisons[0].metrics.reviewed.delta > 0);

  // Replay single trial and verify full run determinism & fingerprints
  const singleReplay = await service.replay(powered.runId, { trialIndex: 3 });
  assert.equal(singleReplay.replayedCount, 1);
  assert.equal(singleReplay.matchesOriginal, true);
  assert.ok(singleReplay.trials[0].states.length > 1);
  assert.deepEqual(singleReplay.trials[0].states, powered.trials[3].states);

  const verified = await service.verify(powered.runId, { jobs: 2 });
  assert.equal(verified.verified, true);
  assert.ok(verified.checks.every((/** @type {any} */ c) => c.ok));

  // Historical `spec/experiments/<id>.json` fallback lookup
  const historical = await service.results("2026-12-16-flow-policies");
  assert.equal(historical.historical, true);
  assert.equal(historical.referenceArm, "protected");
  assert.ok(historical.armNames.includes("quiet"));
  assert.ok(historical.arms.protected.merges.count === 16);
});

test("cursor-paginated events, OTel export separation, idempotency under concurrency, and budgets", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "studies-events-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));

  /** @type {any[]} */
  const otelBatches = [];
  const collector = createServer((req, res) => {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", () => {
      otelBatches.push(JSON.parse(body));
      res.writeHead(200, { "content-type": "application/json" }).end("{}");
    });
  });
  await new Promise(resolveListen => collector.listen(0, "127.0.0.1", () => resolveListen(undefined)));
  t.after(() => new Promise(resolveClose => {
    collector.closeAllConnections?.();
    collector.close(() => resolveClose(undefined));
  }));
  const port = /** @type {import("node:net").AddressInfo} */ (collector.address()).port;

  const service = createStudiesService({
    cwd,
    repoRoot: REPO_ROOT,
    env: {
      ...process.env,
      REPOTOWN_STUDY_OTEL_ENDPOINT: `http://127.0.0.1:${port}/v1/logs`,
      REPOTOWN_STUDY_OTEL_SERVICE_NAME: "repotown-test-runner",
    },
  });

  // Concurrent submissions sharing an idempotencyKey execute once and return the same runId
  const [run1, run2] = await Promise.all([
    service.run("dummy", { seeds: [7, 19], jobs: 2, idempotencyKey: "shared-key-1" }),
    service.run("dummy", { seeds: [7, 19], jobs: 2, idempotencyKey: "shared-key-1" }),
  ]);
  assert.equal(run1.runId, run2.runId);
  assert.equal(run1.status, "completed");
  assert.equal(run2.status, "completed");
  assert.equal(service.runs().total, 1);

  // Conflicting spec with the same idempotencyKey fails with ERR_CONFLICT
  await assert.rejects(
    () => service.run("dummy", { seeds: [7, 42], idempotencyKey: "shared-key-1" }),
    { code: "ERR_CONFLICT" },
  );

  // Cursor pagination over structured events
  let cursor = 0;
  /** @type {any[]} */
  const collected = [];
  while (true) {
    const page = service.events(run1.runId, { cursor, limit: 4 });
    collected.push(...page.events);
    cursor = page.nextCursor;
    if (!page.hasMore) break;
  }
  assert.ok(collected.length >= 10);
  for (let i = 0; i < collected.length; i++) {
    assert.equal(collected[i].seq, i + 1);
    assert.ok(STUDY_EVENT_TYPES.includes(collected[i].type));
  }
  assert.equal(collected[0].type, "study.planned");
  assert.equal(collected.at(-1).type, "study.completed");

  // Verify OTel export payloads carry host-study-execution plane and simulated_city_telemetry: false
  assert.ok(otelBatches.length >= 1);
  const resourceAttrs = otelBatches[0].resourceLogs[0].resource.attributes;
  const planeAttr = resourceAttrs.find((/** @type {any} */ a) => a.key === "repotown.telemetry.plane");
  const cityAttr = resourceAttrs.find((/** @type {any} */ a) => a.key === "repotown.simulated_city_telemetry");
  assert.equal(planeAttr.value.stringValue, "host-study-execution");
  assert.equal(cityAttr.value.boolValue, false);

  // Budget enforcement: maxTrials pauses at checkpoint boundary, then resume with raised budget finishes identically
  let pausedRunId = "";
  await assert.rejects(
    async () => {
      await service.run("dummy", {
        seeds: [7, 19, 42],
        jobs: 1,
        budget: { maxTrials: 2 },
      });
    },
    (/** @type {any} */ err) => {
      assert.equal(err.code, "ERR_BUDGET");
      pausedRunId = err.details.runId;
      assert.equal(err.details.completedTrials, 2);
      return true;
    },
  );
  const pausedStatus = service.status(pausedRunId);
  assert.equal(pausedStatus.status, "paused");
  assert.ok(RUN_LIFECYCLE_STATES.includes(pausedStatus.status));
  assert.equal(pausedStatus.progress.completedTrials, 2);

  const resumed = await service.resume(pausedRunId, {
    jobs: 2,
    budget: { maxTrials: 10 },
  });
  assert.equal(resumed.status, "completed");
  assert.equal(resumed.trials.length, 6);

  const baselineUninterrupted = await service.run("dummy", { seeds: [7, 19, 42], jobs: 2 });
  assert.deepEqual(resumed.trials, baselineUninterrupted.trials);

  // Simulated town AI credit cap (`maxAiCredits`) is tracked separately from host compute and enforced cleanly
  await assert.rejects(
    () => service.run("campaign-portfolio", {
      arms: ["Independent", "Equal"],
      seeds: [7, 19],
      jobs: 1,
      budget: { maxAiCredits: 10 },
    }),
    (/** @type {any} */ err) => {
      assert.equal(err.code, "ERR_BUDGET");
      assert.equal(err.details.budget.exhausted.limitName, "maxAiCredits");
      assert.equal(err.details.budget.consumed.inferenceCalls, 0);
      assert.ok(err.details.budget.simulatedTown.totalAiCredits > 10);
      return true;
    },
  );
});

test("background daemon execution, cross-process cancellation, stale PID recovery, and failed-trial retry", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "studies-daemon-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT });

  // 1. Background daemon run to completion + CLI watch
  const bg = await service.run("dummy", {
    seeds: [7, 19],
    jobs: 2,
    background: true,
  });
  assert.equal(bg.background, true);
  assert.ok(typeof bg.pid === "number" && bg.pid > 0);

  const watched = await invokeCli(["studies", "watch", bg.runId, "--json"], { cwd });
  assert.equal(watched.exitCode, EXIT_CODES.OK);
  const settledStatus = JSON.parse(watched.stdout);
  assert.equal(settledStatus.status, "completed");
  assert.equal(settledStatus.progress.completedTrials, 4);
  await waitForPidExit(bg.pid);

  // 2. Background run cancelled mid-flight preserves checkpoints, then resumes cleanly
  const bgSlow = await service.run("review-gates", {
    seeds: [7, 19, 42, 101, 137, 163],
    jobs: 1,
    background: true,
  });
  const cancelled = await service.cancel(bgSlow.runId, { reason: "test-stop" });
  assert.equal(cancelled.status, "cancelled");
  await waitForPidExit(bgSlow.pid);

  const resumedFromCancel = await service.resume(bgSlow.runId, { jobs: 2 });
  assert.equal(resumedFromCancel.status, "completed");
  assert.equal(resumedFromCancel.trials.length, 12);

  // 3. Stale dead PID automatically reconciled to `interrupted` and recovered via `resume`
  const crashSim = await service.run("dummy", { seeds: [7, 19], jobs: 1, budget: { maxTrials: 1 } }).catch((/** @type {any} */ e) => e.details);
  const statePath = join(cwd, ".repotown/runs", crashSim.runId, "state.json");
  const rawState = JSON.parse(await (await import("node:fs/promises")).readFile(statePath, "utf8"));
  rawState.status = "running";
  rawState.pid = 999_999_991; // Non-existent dead PID
  await writeFile(statePath, JSON.stringify(rawState, null, 2));

  const reconciled = service.status(crashSim.runId);
  assert.equal(reconciled.status, "interrupted");
  assert.equal(reconciled.pid, null);

  const recovered = await service.resume(crashSim.runId, {
    jobs: 2,
    budget: { maxTrials: 10 },
  });
  assert.equal(recovered.status, "completed");
  assert.equal(recovered.trials.length, 4);

  // 4. Failed-trial retry (`failedOnly: true`) re-executes only the failed seed while reusing completed checkpoints
  let failOnce = true;
  /** @type {string[]} */
  const executedTrialIds = [];
  const flakyService = createStudiesService({
    cwd,
    repoRoot: REPO_ROOT,
    async trialRunner(trial, opts) {
      executedTrialIds.push(`${trial.arm}:${trial.seed}`);
      if (failOnce && trial.seed === 19 && trial.arm === "One review per day") {
        failOnce = false;
        throw new Error("Simulated transient worker fault");
      }
      return executeTrialInWorker(trial, opts);
    },
  });

  let failedRunId = "";
  await assert.rejects(
    async () => {
      await flakyService.run("dummy", { seeds: [7, 19, 42], jobs: 2 });
    },
    (/** @type {any} */ err) => {
      failedRunId = err.details.runId;
      return true;
    },
  );
  assert.equal(flakyService.status(failedRunId).status, "failed");
  assert.equal(flakyService.status(failedRunId).progress.completedTrials, 5);

  executedTrialIds.length = 0;
  const retried = await flakyService.retry(failedRunId, { failedOnly: true, jobs: 2 });
  assert.equal(retried.status, "completed");
  assert.deepEqual(executedTrialIds, ["One review per day:19"]);
  assert.equal(retried.trials.length, 6);
});

test("sanitized reproduction export vs private 0600 outside-checkout isolation", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "studies-export-"));
  const externalDir = await mkdtemp(join(tmpdir(), "studies-private-out-"));
  t.after(async () => {
    await rm(cwd, { recursive: true, force: true });
    await rm(externalDir, { recursive: true, force: true });
  });

  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT });
  const runOut = await service.run("dummy", { seeds: [7, 19, 42, 101], jobs: 2 });

  // Sanitized bundle contains zero local filesystem paths or PIDs
  const sanitizedFile = join(cwd, "repro-bundle.json");
  const san = await service.export(runOut.runId, { sanitized: true, out: sanitizedFile });
  assert.equal(san.sanitized, true);
  const serializedSan = JSON.stringify(san.bundle);
  assert.ok(!serializedSan.includes(REPO_ROOT));
  assert.ok(!serializedSan.includes(cwd));
  assert.ok(!serializedSan.includes("file:///"));
  assert.equal(san.bundle.results.scientificOutcome.decision, "supported");
  assert.equal(san.bundle.trials.length, 8);

  // Unsanitized export inside repo checkout is strictly refused
  const insideRepoTarget = join(REPO_ROOT, ".repotown-forbidden-private-export.json");
  await assert.rejects(
    () => service.export(runOut.runId, { sanitized: false, out: insideRepoTarget }),
    /inside the repository checkout/,
  );

  // Unsanitized export outside repo checkout succeeds with mode 0600
  const outsideTarget = join(externalDir, "private-archive.json");
  const priv = await service.export(runOut.runId, { sanitized: false, out: outsideTarget });
  assert.equal(priv.sanitized, false);
  const fileStat = await stat(outsideTarget);
  assert.equal(fileStat.mode & 0o777, 0o600);
});

test("MCP server protocol, workshop, progress notifications, cancellation, resources, security, and API/CLI/MCP equivalence", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "studies-mcp-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));

  const input = new PassThrough();
  const output = new PassThrough();
  const mcpServer = createStudiesMcpServer({ cwd, repoRoot: REPO_ROOT });
  const servePromise = mcpServer.serveStdio({ input, output });

  /** @type {any[]} */
  const messages = [];
  /** @type {Map<number | string, (msg: any) => void>} */
  const waiters = new Map();
  let buffer = "";
  output.setEncoding("utf8");
  output.on("data", chunk => {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const parsed = JSON.parse(line);
      messages.push(parsed);
      if (parsed.id !== undefined && waiters.has(parsed.id)) {
        const resolveWait = waiters.get(parsed.id);
        waiters.delete(parsed.id);
        resolveWait?.(parsed);
      }
    }
  });

  let nextId = 1;
  /**
   * @param {string} method
   * @param {Record<string, any>} [params]
   */
  function sendRpc(method, params) {
    const id = nextId++;
    const p = new Promise(resolveMsg => waiters.set(id, resolveMsg));
    input.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    return p;
  }

  // 1. Initialize & list tools + resources
  const initRes = await sendRpc("initialize", {});
  assert.equal(initRes.result.protocolVersion, MCP_PROTOCOL_VERSION);

  const toolsRes = await sendRpc("tools/list", {});
  const toolNames = toolsRes.result.tools.map((/** @type {any} */ tool) => tool.name);
  for (const required of [
    "study_list", "study_describe", "study_schema", "study_validate",
    "study_import_workload",
    "study_plan", "study_estimate", "study_run", "study_runs",
    "study_status", "study_events", "study_cancel", "study_resume",
    "study_results", "study_compare", "study_diagnose", "study_replay",
    "study_verify", "study_artifacts", "study_capabilities", "study_advanced", "study_workshop",
  ]) {
    assert.ok(toolNames.includes(required), `Missing MCP tool ${required}`);
  }

  const templatesRes = await sendRpc("resources/templates/list", {});
  assert.equal(templatesRes.result.resourceTemplates.length, 6);

  const metadataService = createStudiesService({ cwd, repoRoot: REPO_ROOT });
  const authoritativeDefinition = await metadataService.describe("enterprise-campaign-surge");
  const cliDescription = await invokeCli(
    ["studies", "describe", "enterprise-campaign-surge", "--json"],
    { cwd, repoRoot: REPO_ROOT },
  );
  assert.equal(cliDescription.exitCode, EXIT_CODES.OK);
  assert.deepEqual(JSON.parse(cliDescription.stdout), authoritativeDefinition);
  const mcpDescription = await sendRpc("tools/call", {
    name: "study_describe",
    arguments: { study: "enterprise-campaign-surge" },
  });
  assert.deepEqual(mcpDescription.result.structuredContent, authoritativeDefinition);

  const authoritativeSchema = await metadataService.schema("enterprise-campaign-surge");
  const cliSchema = await invokeCli(
    ["studies", "schema", "enterprise-campaign-surge", "--json"],
    { cwd, repoRoot: REPO_ROOT },
  );
  assert.equal(cliSchema.exitCode, EXIT_CODES.OK);
  assert.deepEqual(JSON.parse(cliSchema.stdout), authoritativeSchema);
  const mcpSchema = await sendRpc("tools/call", {
    name: "study_schema",
    arguments: { study: "enterprise-campaign-surge" },
  });
  assert.deepEqual(mcpSchema.result.structuredContent, authoritativeSchema);

  const authoritativePlan = await metadataService.plan("enterprise-campaign-surge");
  assert.deepEqual(authoritativePlan.limitations, authoritativeDefinition.limitations);
  const cliPlan = await invokeCli(
    ["studies", "plan", "enterprise-campaign-surge", "--json"],
    { cwd, repoRoot: REPO_ROOT },
  );
  assert.equal(cliPlan.exitCode, EXIT_CODES.OK);
  assert.deepEqual(JSON.parse(cliPlan.stdout), authoritativePlan);
  const mcpPlan = await sendRpc("tools/call", {
    name: "study_plan",
    arguments: { study: "enterprise-campaign-surge" },
  });
  assert.deepEqual(mcpPlan.result.structuredContent, authoritativePlan);

  const authoritativeEstimate = await metadataService.estimate("enterprise-campaign-surge");
  assert.deepEqual(authoritativeEstimate.limitations, authoritativeDefinition.limitations);
  const cliEstimate = await invokeCli(
    ["studies", "estimate", "enterprise-campaign-surge", "--json"],
    { cwd, repoRoot: REPO_ROOT },
  );
  assert.equal(cliEstimate.exitCode, EXIT_CODES.OK);
  assert.deepEqual(JSON.parse(cliEstimate.stdout), authoritativeEstimate);
  const mcpEstimate = await sendRpc("tools/call", {
    name: "study_estimate",
    arguments: { study: "enterprise-campaign-surge" },
  });
  assert.deepEqual(mcpEstimate.result.structuredContent, authoritativeEstimate);

  for (const name of ["study_plan", "study_estimate"]) {
    const response = await sendRpc("tools/call", {
      name, arguments: { study: "enterprise-campaign-surge", fidelitySelection: fidelityRequest },
    });
    const expected = name === "study_plan"
      ? await metadataService.plan("enterprise-campaign-surge", { fidelitySelection: fidelityRequest })
      : await metadataService.estimate("enterprise-campaign-surge", { fidelitySelection: fidelityRequest });
    assert.deepEqual(response.result.structuredContent.fidelitySelection, expected.fidelitySelection);
    assert.equal(response.result.structuredContent.fidelitySelection.status, "abstain");
  }

  const noLimitationsPlan = await metadataService.plan("campaign-portfolio");
  assert.equal(noLimitationsPlan.limitations[0].id, "synthetic-portfolio");
  const noLimitationsEstimate = await metadataService.estimate("campaign-portfolio");
  assert.equal(noLimitationsEstimate.limitations[0].id, "synthetic-portfolio");

  const schema = toolsRes.result.tools.find((/** @type {any} */ tool) => tool.name === "study_workshop").inputSchema.properties;
  assert.deepEqual(schema.settings.properties.developers.enum, [1, 2, 4]);
  const workshop = await sendRpc("tools/call", {
    name: "study_workshop", arguments: { gameVersion: schema.gameVersion.default, settings: { developers: 4 },
      week: 3, decisions: [{ week: 2, task: "notes", action: "actions" }] },
  });
  assert.equal(workshop.result.isError, false);
  assert.equal(workshop.result.structuredContent.current.signals.workforce, 4);
  const asset = workshop.result.structuredContent.assets[0];
  const parent = workshop.result.structuredContent.checkpoint;
  const branch = await sendRpc("tools/call", { name: "study_workshop", arguments: {
    checkpoint: parent, branch: { task: "triage", action: "assist" }, week: 4, fields: ["checkpoint"],
  } });
  assert.equal(branch.result.structuredContent.checkpoint.parent, parent.id);
  assert.equal(asset.stage, "deployed");
  assert.ok(asset.history.some(e => e.action === "push" && e.reviewers.length));

  const annual = {
    week: 52, settings: { developers: 4, growth: 1000, decisions: 8, repetition: 1 },
    decisions: ["triage", "notes", "digest", "links", "support", "hr", "finance", "compliance"]
      .map(task => ({ week: 4, task, action: "actions" })),
  };
  const replay = await sendRpc("tools/call", { name: "study_workshop", arguments: annual });
  const summary = replay.result.structuredContent;
  assert.ok(Buffer.byteLength(replay.result.content[0].text) <= MAX_MCP_RESPONSE_BYTES);
  assert.equal(summary.current.week, 52);
  assert.equal(summary.economics.expenditure, summary.current.spend);
  assert.equal(summary.economics.revenue, summary.current.receipts);
  assert.equal(summary.economics.roi, summary.grades.investmentReturn);
  assert.equal(summary.truncated, true);
  assert.deepEqual(summary.truncation.omitted, { rows: 52, assets: 8 });
  const history = await sendRpc("tools/call", {
    name: "study_workshop", arguments: { ...annual, fields: ["rows"] },
  });
  assert.deepEqual(Object.keys(history.result.structuredContent), ["rows"]);
  assert.equal(history.result.structuredContent.rows.length, 52);
  assert.deepEqual(history.result.structuredContent.rows.at(-1), summary.current);

  const oddResource = await sendRpc("resources/read", { uri: "repotown://studies/campaign-portfolio/odd" });
  assert.equal(oddResource.result.contents[0].mimeType, "text/markdown");
  assert.match(oddResource.result.contents[0].text, /# The Campaign Portfolio/);

  // 2. Security: reject path traversal and custom worker URLs over MCP
  const traversalRes = await sendRpc("tools/call", {
    name: "study_describe",
    arguments: { study: "../package.json" },
  });
  assert.equal(traversalRes.result.isError, true);

  const customWorkerRes = await sendRpc("tools/call", {
    name: "study_validate",
    arguments: { spec: { id: "bad", template: "dummy", model: "./evil.js" } },
  });
  assert.equal(customWorkerRes.result.isError, true);

  // 3. Synchronous `study_run` (<= 8 trials) with `progressToken` emits `notifications/progress`
  const syncRunRes = await sendRpc("tools/call", {
    name: "study_run",
    arguments: {
      study: "dummy",
      seeds: [7, 19, 42, 101],
      jobs: 2,
    },
    _meta: { progressToken: "prog-42" },
  });
  assert.equal(syncRunRes.result.isError, false);
  const mcpRunData = syncRunRes.result.structuredContent;
  assert.equal(mcpRunData.status, "completed");

  const progressNotes = messages.filter(m => m.method === "notifications/progress" && m.params?.progressToken === "prog-42");
  assert.ok(progressNotes.length >= 2);
  assert.equal(progressNotes.at(-1).params.progress, 8);
  assert.equal(progressNotes.at(-1).params.total, 8);

  // 4. Auto-backgrounding when `totalTrials > 8` and `background` omitted
  const autoBgRes = await sendRpc("tools/call", {
    name: "study_run",
    arguments: {
      study: "dummy",
      seeds: [1, 2, 3, 4, 5], // 2 arms × 5 seeds = 10 trials (> 8)
      jobs: 2,
    },
  });
  assert.equal(autoBgRes.result.isError, false);
  assert.equal(autoBgRes.result.structuredContent.background, true);
  assert.equal(autoBgRes.result.structuredContent.autoBackgrounded, true);
  // Cancel and await daemon exit so temp directory cleans up with zero orphan processes
  await sendRpc("tools/call", {
    name: "study_cancel",
    arguments: { runId: autoBgRes.result.structuredContent.runId },
  });
  await waitForPidExit(autoBgRes.result.structuredContent.pid);

  // 5. `notifications/cancelled` aborts an in-flight synchronous request
  const cancelReqId = nextId++;
  input.write(`${JSON.stringify({
    jsonrpc: "2.0",
    id: cancelReqId,
    method: "tools/call",
    params: {
      name: "study_run",
      arguments: { study: "review-gates", seeds: [7, 19, 42, 101], background: false, jobs: 1 },
    },
  })}\n`);
  input.write(`${JSON.stringify({
    jsonrpc: "2.0",
    method: "notifications/cancelled",
    params: { requestId: cancelReqId, reason: "agent-timeout" },
  })}\n`);

  // 6. Equivalence check: Direct API vs CLI (`--json`) vs MCP (`study_results`) on `mcpRunData.runId`
  const apiService = createStudiesService({ cwd, repoRoot: REPO_ROOT });
  const apiResults = await apiService.results(mcpRunData.runId);

  const cliResultsCall = await invokeCli(["studies", "results", mcpRunData.runId, "--json"], { cwd });
  assert.equal(cliResultsCall.exitCode, EXIT_CODES.OK);
  const cliResults = JSON.parse(cliResultsCall.stdout);

  const mcpResultsCall = await sendRpc("tools/call", {
    name: "study_results",
    arguments: { runId: mcpRunData.runId },
  });
  const mcpResults = mcpResultsCall.result.structuredContent;

  assert.deepEqual(cliResults, apiResults);
  assert.deepEqual(mcpResults, apiResults);

  const noLimitationsCompare = await apiService.compare(mcpRunData.runId);
  assert.equal(noLimitationsCompare.studyLimitations[mcpRunData.runId][0].id, "toy-review-workload");
  const cliNoLimitationsCompare = await invokeCli(["studies", "compare", mcpRunData.runId, "--json"], { cwd });
  assert.equal(cliNoLimitationsCompare.exitCode, EXIT_CODES.OK);
  assert.deepEqual(JSON.parse(cliNoLimitationsCompare.stdout), noLimitationsCompare);
  const mcpNoLimitationsCompare = await sendRpc("tools/call", {
    name: "study_compare",
    arguments: { runA: mcpRunData.runId },
  });
  assert.deepEqual(mcpNoLimitationsCompare.result.structuredContent, noLimitationsCompare);

  const limitedRun = await apiService.run("enterprise-campaign-surge", {
    seeds: [7],
    steps: 1,
    arms: ["100000", "100001"],
    jobs: 2,
  });
  const reportedLimitations = (await apiService.results(limitedRun.runId)).limitations;
  assert.ok(Array.isArray(reportedLimitations) && reportedLimitations.length > 0);
  const limitationCompare = await apiService.compare(limitedRun.runId);
  assert.deepEqual(limitationCompare.studyLimitations, { [limitedRun.runId]: reportedLimitations });
  const cliLimitationCompare = await invokeCli(["studies", "compare", limitedRun.runId, "--json"], { cwd });
  assert.equal(cliLimitationCompare.exitCode, EXIT_CODES.OK);
  assert.deepEqual(JSON.parse(cliLimitationCompare.stdout), limitationCompare);
  const mcpLimitationCompare = await sendRpc("tools/call", {
    name: "study_compare",
    arguments: { runA: limitedRun.runId },
  });
  assert.deepEqual(mcpLimitationCompare.result.structuredContent, limitationCompare);

  const secondLimitedRun = await apiService.run("enterprise-campaign-surge", {
    seeds: [7],
    steps: 1,
    arms: ["100000", "100001"],
    jobs: 2,
  });
  const crossRunLimitations = await apiService.compare(limitedRun.runId, secondLimitedRun.runId);
  assert.equal(crossRunLimitations.comparability.comparable, false);
  assert.match(crossRunLimitations.scientificOutcome.reason, /dependency graph/);
  assert.deepEqual(crossRunLimitations.studyLimitations, {
    [limitedRun.runId]: reportedLimitations,
    [secondLimitedRun.runId]: reportedLimitations,
  });
  const cliCrossRunLimitations = await invokeCli(
    ["studies", "compare", limitedRun.runId, secondLimitedRun.runId, "--json"],
    { cwd },
  );
  assert.equal(cliCrossRunLimitations.exitCode, EXIT_CODES.OK);
  assert.deepEqual(JSON.parse(cliCrossRunLimitations.stdout), crossRunLimitations);
  const mcpCrossRunLimitations = await sendRpc("tools/call", {
    name: "study_compare",
    arguments: { runA: limitedRun.runId, runB: secondLimitedRun.runId },
  });
  assert.deepEqual(mcpCrossRunLimitations.result.structuredContent, crossRunLimitations);

  // 7. Read run resources (`summary`, `metrics`, `manifest`) via MCP `resources/read`
  for (const suffix of ["summary", "metrics", "manifest"]) {
    const r = await sendRpc("resources/read", { uri: `repotown://runs/${mcpRunData.runId}/${suffix}` });
    assert.ok(!r.error, `Unexpected error reading run ${suffix}: ${JSON.stringify(r.error)}`);
    const parsedContent = JSON.parse(r.result.contents[0].text);
    assert.ok(parsedContent);
  }

  // 8. Response byte bounding helper trims oversized arrays safely
  const huge = {
    runId: "r1",
    trials: Array.from({ length: 500 }, (_, i) => ({ idx: i, pad: "x".repeat(600) })),
  };
  const bounded = boundPayloadSize(huge, 16_384);
  assert.ok(Buffer.byteLength(bounded.text, "utf8") <= 16_384);
  assert.equal(bounded.payload.truncated, true);

  // 9. CLI `open --print-only` and `study_advanced` synthetic demo
  const openRes = await invokeCli(["studies", "open", mcpRunData.runId, "--print-only", "--json"], { cwd });
  assert.equal(openRes.exitCode, EXIT_CODES.OK);
  assert.match(JSON.parse(openRes.stdout).url, /studies\.html\?run=/);
  assert.doesNotMatch(JSON.parse(openRes.stdout).url, /studies=/);

  const advPilot = await sendRpc("tools/call", {
    name: "study_advanced",
    arguments: { operation: "pilot", params: { action: "audit" } },
  });
  assert.equal(advPilot.result.isError, false);
  assert.ok(advPilot.result.structuredContent.fingerprint);

  input.end();
  await servePromise;
});

test("runtime budget pause, cross-run horizon/multi-arm compare, tamper detection, and Format v1 historical archive parity", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "studies-slice-b3-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT });

  // 1. Runtime `budget` (`maxTrials: 1` and `maxIterations: 10`) is NOT rejected upfront — pauses after 1 trial!
  async function expectBudgetPause(fn) {
    try {
      const out = await fn();
      assert.equal(out.status, "paused");
      return out.runId;
    } catch (err) {
      assert.equal(/** @type {any} */ (err).code, "ERR_BUDGET");
      assert.equal(/** @type {any} */ (err).details.status, "paused");
      assert.equal(/** @type {any} */ (err).details.completedTrials, 1);
      return /** @type {any} */ (err).details.runId;
    }
  }

  const pausedTrialCapId = await expectBudgetPause(() =>
    service.run("dummy", { seeds: [7], jobs: 2, budget: { maxTrials: 1 } }),
  );
  assert.equal(service.status(pausedTrialCapId).status, "paused");
  assert.equal(service.status(pausedTrialCapId).progress.completedTrials, 1);

  const pausedIterCapId = await expectBudgetPause(() =>
    service.run("dummy", { seeds: [7], steps: 10, jobs: 2, budget: { maxIterations: 10 } }),
  );
  assert.equal(service.status(pausedIterCapId).status, "paused");
  assert.equal(service.status(pausedIterCapId).progress.completedTrials, 1);

  // 2. Cross-run `compare(runA, runB)` abstains when step horizons differ (`steps: 1` vs `steps: 10`)
  const shortHorizon = await service.run("dummy", { seeds: [7, 19, 42, 101], steps: 1, jobs: 2 });
  const longHorizon = await service.run("dummy", { seeds: [7, 19, 42, 101], steps: 10, jobs: 2 });
  const mismatchedHorizonCmp = await service.compare(shortHorizon.runId, longHorizon.runId);
  assert.equal(mismatchedHorizonCmp.mode, "cross-run");
  assert.equal(mismatchedHorizonCmp.comparability.comparable, false);
  assert.ok(mismatchedHorizonCmp.comparability.reasons.some((/** @type {string} */ r) => /steps=1 vs steps=10/.test(r)));
  assert.ok(mismatchedHorizonCmp.comparisons.length >= 2);
  assert.equal(mismatchedHorizonCmp.scientificOutcome.decision, "abstain");
  assert.equal(mismatchedHorizonCmp.scientificOutcome.bestCandidateArm, null);
  const comparisonManifestPath = join(cwd, ".repotown/runs", longHorizon.runId, "manifest.json");
  const comparisonManifestText = await readFile(comparisonManifestPath, "utf8");
  const comparisonManifest = JSON.parse(comparisonManifestText);
  comparisonManifest.studyMetadata.metricsMeta[0].unit = "incompatible-person-hours";
  await writeFile(comparisonManifestPath, JSON.stringify(comparisonManifest));
  await assert.rejects(() => service.compare(shortHorizon.runId, longHorizon.runId), /Cannot compare incompatible metric semantics/);
  await writeFile(comparisonManifestPath, comparisonManifestText);

  // Comparable multi-arm cross-run comparison where the 2nd arm (`Two reviews per day`) wins names its own `${runA}:${armA}` reference!
  const multiBase = await service.run({
    id: "multi-base",
    template: "dummy",
    seeds: [7, 19, 42, 101, 137, 163],
    arms: {
      "One review per day": { capacity: 1 },
      "Two reviews per day": { capacity: 1 },
    },
  }, { jobs: 2 });
  const multiImprovedSecond = await service.run({
    id: "multi-improved",
    template: "dummy",
    seeds: [7, 19, 42, 101, 137, 163],
    arms: {
      "One review per day": { capacity: 1 },
      "Two reviews per day": { capacity: 3 },
    },
  }, { jobs: 2 });
  const multiCross = await service.compare(multiBase.runId, multiImprovedSecond.runId);
  assert.equal(multiCross.comparability.comparable, true);
  assert.ok("warnings" in multiCross.comparability);
  assert.ok(multiCross.comparability.warnings.some((/** @type {string} */ warning) =>
    /metric dependency graph is not known complete/.test(warning)));
  assert.equal(multiCross.scientificOutcome.decision, "supported");
  assert.equal(multiCross.scientificOutcome.bestCandidateArm, `${multiImprovedSecond.runId}:Two reviews per day`);
  assert.equal(multiCross.scientificOutcome.referenceArm, `${multiBase.runId}:Two reviews per day`);
  assert.match(multiCross.scientificOutcome.reason, new RegExp(`${multiBase.runId}:Two reviews per day`));

  const baseManifestPath = join(cwd, ".repotown/runs", multiBase.runId, "manifest.json");
  const improvedManifestPath = join(cwd, ".repotown/runs", multiImprovedSecond.runId, "manifest.json");
  const baseManifestText = await readFile(baseManifestPath, "utf8");
  const improvedManifestText = await readFile(improvedManifestPath, "utf8");
  const baseManifest = JSON.parse(baseManifestText), improvedManifest = JSON.parse(improvedManifestText);
  delete improvedManifest.studyMetadata.limitations;
  await writeFile(improvedManifestPath, JSON.stringify(improvedManifest));
  const missingDeclarations = await service.compare(multiBase.runId, multiImprovedSecond.runId);
  assert.equal(missingDeclarations.comparability.comparable, false);
  assert.equal(missingDeclarations.scientificOutcome.decision, "abstain");
  assert.match(missingDeclarations.comparability.reasons.join(), /limitation declarations are unavailable/);

  improvedManifest.studyMetadata.limitations = [];
  for (const manifest of [baseManifest, improvedManifest]) {
    for (const metric of manifest.studyMetadata.metricsMeta) {
      metric.dependencyGraphStatus = "complete";
      metric.dependsOn = [];
    }
  }
  improvedManifest.studyMetadata.metricsMeta[0].dependsOn = [improvedManifest.studyMetadata.metricsMeta[1].name];
  await writeFile(baseManifestPath, JSON.stringify(baseManifest));
  await writeFile(improvedManifestPath, JSON.stringify(improvedManifest));
  await assert.rejects(() => service.compare(multiBase.runId, multiImprovedSecond.runId),
    /metric dependency graph edges differ/);
  await writeFile(baseManifestPath, baseManifestText);
  await writeFile(improvedManifestPath, improvedManifestText);

  // 3. Tamper detection: mutating `results.json` on disk never fools `results(runId)` and fails `verify(runId)`!
  const twoSeedRun = await service.run("dummy", { seeds: [7, 19], jobs: 2 });
  assert.equal(twoSeedRun.results.scientificOutcome.decision, "insufficient-evidence");
  const resultsJsonPath = join(cwd, ".repotown/runs", twoSeedRun.runId, "results.json");
  const originalResultsText = await readFile(resultsJsonPath, "utf8");
  const tamperedResults = JSON.parse(originalResultsText);
  tamperedResults.scientificOutcome.decision = "supported";
  tamperedResults.scientificOutcome.reason = "Tampered on disk";
  await writeFile(resultsJsonPath, `${JSON.stringify(tamperedResults, null, 2)}\n`, "utf8");

  const reReduced = await service.results(twoSeedRun.runId);
  assert.equal(reReduced.scientificOutcome.decision, "insufficient-evidence", "results() recomputes from verified checkpoints");

  const verifyTamperedResults = await service.verify(twoSeedRun.runId, { jobs: 2 });
  assert.equal(verifyTamperedResults.verified, false);
  const redCheck = verifyTamperedResults.checks.find((/** @type {any} */ c) => c.id === "results-reduction-integrity");
  assert.ok(redCheck);
  assert.equal(redCheck.ok, false);

  // Restore `results.json` and tamper `trials.jsonl` -> `trials-log-integrity` fails `verify(runId)`
  await writeFile(resultsJsonPath, originalResultsText, "utf8");
  const trialsJsonlPath = join(cwd, ".repotown/runs", twoSeedRun.runId, "trials.jsonl");
  await writeFile(trialsJsonlPath, "{\"arm\":\"tampered\",\"seed\":999,\"state\":{}}\n", "utf8");
  const verifyTamperedLog = await service.verify(twoSeedRun.runId, { jobs: 2 });
  assert.equal(verifyTamperedLog.verified, false);
  const logCheck = verifyTamperedLog.checks.find((/** @type {any} */ c) => c.id === "trials-log-integrity");
  assert.ok(logCheck);
  assert.equal(logCheck.ok, false);

  // Semantic metadata is part of the definition fingerprint, not just the executable recipe.
  const manifestJsonPath = join(cwd, ".repotown/runs", twoSeedRun.runId, "manifest.json");
  const originalManifestText = await readFile(manifestJsonPath, "utf8");
  const tamperedManifest = JSON.parse(originalManifestText);
  tamperedManifest.studyMetadata.interpretation = "Tampered study interpretation";
  await writeFile(manifestJsonPath, `${JSON.stringify(tamperedManifest, null, 2)}\n`, "utf8");
  const verifyTamperedMetadata = await service.verify(twoSeedRun.runId, { jobs: 2 });
  assert.equal(verifyTamperedMetadata.verified, false);
  const definitionCheck = verifyTamperedMetadata.checks.find((/** @type {any} */ c) => c.id === "definition-fingerprint");
  assert.ok(definitionCheck);
  assert.equal(definitionCheck.ok, false);
  const graphTamperedManifest = JSON.parse(originalManifestText);
  delete graphTamperedManifest.studyMetadata.metricDependencyGraphVersion;
  await writeFile(manifestJsonPath, `${JSON.stringify(graphTamperedManifest, null, 2)}\n`, "utf8");
  const verifyTamperedGraph = await service.verify(twoSeedRun.runId, { jobs: 2 });
  assert.equal(verifyTamperedGraph.checks.find((/** @type {any} */ c) => c.id === "definition-fingerprint").ok, false);
  await writeFile(manifestJsonPath, originalManifestText, "utf8");

  // 4. Historical Format v1 (`2026-12-26-rollout-policy` multi-baseline `references` + `2026-12-14-flow` verify & drift replay)
  const rolloutHist = await service.results("2026-12-26-rollout-policy");
  assert.equal(rolloutHist.historical, true);
  assert.equal(rolloutHist.scientificOutcome.decision, "abstain");
  assert.ok(rolloutHist.references && rolloutHist.references["rush-narrow"] === "rush-immediate");
  const rushNarrowCmp = rolloutHist.comparisons.find((/** @type {any} */ c) => c.candidateArm === "rush-narrow");
  assert.ok(rushNarrowCmp, "Expected comparison entry for rush-narrow");
  assert.equal(rushNarrowCmp.referenceArm, "rush-immediate");
  assert.ok(
    !rolloutHist.comparisons.some((/** @type {any} */ c) => c.candidateArm === "rush-immediate"),
    "Baseline rush-immediate must not be compared against checkout-immediate",
  );

  const flowVerify = await service.verify("2026-12-14-flow");
  assert.equal(flowVerify.verified, true);
  assert.equal(flowVerify.historical, true);
  assert.equal(flowVerify.verificationScope, "archive-format-integrity");
  assert.equal(flowVerify.engineParity, "historical-engine-not-reexecuted");
  assert.equal(flowVerify.recordedCommit, "18ab58626333e12d19a94371898a28a252317eca");

  const flowReplay = await service.replay("2026-12-14-flow", { trialIndex: 0 });
  assert.equal(flowReplay.historical, true);
  assert.equal(flowReplay.status, "historical-engine-drift");
  assert.equal(flowReplay.matchesOriginal, false);
  assert.equal(flowReplay.reproducedOnCurrentEngine, false);
  assert.ok(flowReplay.mismatches.length >= 1);

  const unmappedReplay = await service.replay("2026-12-23-enterprise-aw");
  assert.equal(unmappedReplay.historical, true);
  assert.equal(unmappedReplay.status, "historical-replay-unavailable");
  assert.equal(unmappedReplay.matchesOriginal, null);
});

test("bidirectional equivalence across CLI, MCP, studies-http backend, and service.open(runId) HTTP 200", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "studies-bidir-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));

  // 1. CLI -> fresh `createStudiesBackend({ cwd })` + `executeStudyTool` + `service.open(runId)` HTTP 200
  const cliRun = await invokeCli(
    ["studies", "run", "dummy", "--seeds", "7,19", "--jobs", "2", "--json"],
    { cwd },
  );
  assert.equal(cliRun.exitCode, EXIT_CODES.OK);
  const cliRunObj = JSON.parse(cliRun.stdout);
  const cliRunId = cliRunObj.runId;

  const backendA = createStudiesBackend({ cwd, repoRoot: REPO_ROOT });
  t.after(() => backendA.close());

  const listedRuns = await backendA.listRuns();
  assert.ok(listedRuns.some((/** @type {any} */ r) => r.runId === cliRunId));

  const statusFromHttp = await backendA.getStatus(cliRunId);
  assert.equal(statusFromHttp.run.status, "completed");
  assert.equal(statusFromHttp.run.completedTrials, 4);
  assert.equal(statusFromHttp.studyCard.completedTrials, 4);
  assert.equal(statusFromHttp.studyCard.totalTrials, 4);
  assert.equal(statusFromHttp.studyCard.decision.status, "insufficient-evidence");
  assert.doesNotMatch(statusFromHttp.studyCard.decision.rationale, /Planned design/i);

  // Also verify buildStudyCardPayload when handed canonical results alone without trial rows
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT });
  const canonicalOnlyResults = await service.results(cliRunId);
  const { resolveStudy } = await import("../public/studies.js");
  const dummyStudy = await resolveStudy({ id: "dummy-card", template: "dummy", seeds: [7, 19] });
  const cardFromResultsOnly = buildStudyCardPayload(dummyStudy, { results: canonicalOnlyResults });
  assert.equal(cardFromResultsOnly.completedTrials, 4);
  assert.equal(cardFromResultsOnly.totalTrials, 4);
  assert.equal(cardFromResultsOnly.decision.status, "insufficient-evidence");
  assert.doesNotMatch(cardFromResultsOnly.decision.rationale, /Planned design/i);

  const toolResults = await executeStudyTool(backendA, "study_results", { runId: cliRunId });
  assert.equal(toolResults.summaryForLlm.ok, true);
  assert.equal(toolResults.studyCard.completedTrials, 4);

  const rawRun = await backendA.getRawRun(cliRunId);
  assert.equal(rawRun.run.runId, cliRunId);
  assert.equal(rawRun.rows.length, 4);
  const full = await service.run("dummy");
  const rawFull = await backendA.getRawRun(full.runId);
  assert.equal((await resolveStudy(rawFull.spec)).runs.length, rawFull.rows.length);

  // Survives instantiating a brand-new `createStudiesBackend({ cwd })`
  const backendB = createStudiesBackend({ cwd, repoRoot: REPO_ROOT });
  t.after(() => backendB.close());
  assert.equal((await backendB.getRawRun(cliRunId)).rows.length, 4);

  // `service.open(cliRunId)` mounts `/preview.json` + `/.repotown/studies` with token in URL hash
  const opened = await service.open(cliRunId, { port: 0 });
  t.after(() => opened.close());
  const openUrl = new URL(opened.url);
  assert.equal(openUrl.searchParams.get("run"), cliRunId);
  const hashToken = /(?:^|&)studies=([a-z0-9-]+)/i.exec(openUrl.hash.slice(1))?.[1];
  assert.ok(hashToken, `Expected token in open() hash: ${opened.url}`);

  const previewResp = await fetch(`http://127.0.0.1:${opened.port}/preview.json`);
  assert.equal(previewResp.status, 200);
  const previewData = await previewResp.json();
  assert.equal(previewData.mode, "local");
  assert.equal(previewData.meta["repotown-studies"], "/.repotown/studies");

  const openRunResp = await fetch(
    `http://127.0.0.1:${opened.port}${previewData.meta["repotown-studies"]}/runs/${encodeURIComponent(cliRunId)}`,
    { headers: { Authorization: `Bearer ${hashToken}` } },
  );
  assert.equal(openRunResp.status, 200);
  const openRunBody = await openRunResp.json();
  assert.equal(openRunBody.run.runId, cliRunId);
  assert.equal(openRunBody.rows.length, 4);

  // 2. `createStudiesBackend({ cwd }).startRun` (`wait: true` and `wait: false`) -> CLI & MCP `verify`!
  const syncBackendStart = await backendB.startRun({
    id: "dummy",
    seeds: [7, 19, 42, 101],
    jobs: 2,
    wait: true,
  });
  assert.equal(syncBackendStart.run.status, "completed");
  assert.equal(syncBackendStart.studyCard.decision.status, "supported");

  const asyncBackendStart = await backendB.startRun({
    id: "dummy",
    seeds: [11, 23, 37, 53],
    jobs: 2,
    wait: false,
  });
  for (let i = 0; i < 200; i++) {
    const st = await backendB.getStatus(asyncBackendStart.run.runId);
    if (st.run.status === "completed") break;
    await new Promise(r => setTimeout(r, 25));
  }
  assert.equal((await backendB.getStatus(asyncBackendStart.run.runId)).run.status, "completed");

  const cliVerifySync = await invokeCli(["studies", "verify", syncBackendStart.run.runId, "--json"], { cwd });
  assert.equal(cliVerifySync.exitCode, EXIT_CODES.OK);
  assert.equal(JSON.parse(cliVerifySync.stdout).verified, true);

  const mcp = createStudiesMcpServer({ cwd, repoRoot: REPO_ROOT });
  /** @type {any[]} */
  const mcpReplies = [];
  await mcp.handleMessage(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "study_verify", arguments: { runId: asyncBackendStart.run.runId, jobs: 2 } },
    },
    msg => mcpReplies.push(msg),
  );
  assert.equal(mcpReplies[0].result.isError, false);
  assert.equal(mcpReplies[0].result.structuredContent.verified, true);
});

test("Polish Wave B: paused 10/12 Study Card abstains, compare() CIs are deterministic across random runIds, and custom parameters preserve arm configs while refusing lossy hash share", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "studies-polish-b-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT });
  const backend = createStudiesBackend({ cwd, repoRoot: REPO_ROOT });
  t.after(() => backend.close());
  const { resolveStudy, shareLink } = await import("../public/studies.js");

  // PB1: Paused 10/12 run (`maxTrials: 10`) -> `getStatus`, `compareRun`, and `explainRun` MUST abstain (never `"supported"`)!
  let paused10RunId = "";
  try {
    const out = await service.run("dummy", {
      seeds: [7, 19, 42, 101, 53, 63],
      jobs: 2,
      budget: { maxTrials: 10 },
    });
    paused10RunId = out.runId;
  } catch (err) {
    assert.equal(/** @type {any} */ (err).code, "ERR_BUDGET");
    paused10RunId = /** @type {any} */ (err).details.runId;
  }
  const pausedApiRes = await service.results(paused10RunId);
  assert.equal(pausedApiRes.executionStatus, "paused");
  assert.equal(pausedApiRes.scientificOutcome.decision, "abstain");

  const pausedHttpStatus = await backend.getStatus(paused10RunId);
  assert.equal(pausedHttpStatus.run.status, "paused");
  assert.equal(pausedHttpStatus.studyCard.completedTrials, 10);
  assert.equal(pausedHttpStatus.studyCard.totalTrials, 12);
  assert.equal(pausedHttpStatus.studyCard.decision.status, "abstain");
  assert.match(pausedHttpStatus.studyCard.decision.rationale, /10 of 12 trials complete \(status: paused\)/);
  assert.ok(pausedHttpStatus.studyCard.comparisons.every((/** @type {any} */ c) => c.decision.status === "abstain"));
  assert.ok(
    pausedHttpStatus.studyCard.comparisons.every((/** @type {any} */ c) =>
      c.metrics.every((/** @type {any} */ m) => m.decisionStatus === "abstain"),
    ),
  );

  const pausedHttpCompare = await backend.compareRun({ runId: paused10RunId });
  assert.equal(pausedHttpCompare.comparison.decision.status, "abstain");
  assert.equal(pausedHttpCompare.studyCard.decision.status, "abstain");

  const pausedHttpExplain = await backend.explainRun({ runId: paused10RunId });
  assert.equal(pausedHttpExplain.decision.status, "abstain");
  assert.match(pausedHttpExplain.explanation, /Abstain: 10 of 12 trials complete \(status: paused\)/);
  assert.doesNotMatch(pausedHttpExplain.explanation, /\bsupported\b/i);

  // PB2: Five repeated runs of `dummy` (`steps: 1, seeds: [1,2,3,7,8,9,12,14]`) produce identical `results()` and `compare()` decisions & CIs across random `runId`s!
  /** @type {Array<{ runId: string, resultsDecision: string, compareDecision: string, resultsCi: [number, number] | null, compareCi: [number, number] | null }>} */
  const fiveRuns = [];
  for (let i = 0; i < 5; i++) {
    const r = await service.run("dummy", {
      steps: 1,
      jobs: 2,
      seeds: [1, 2, 3, 7, 8, 9, 12, 14],
    });
    const res = await service.results(r.runId);
    const cmp = await service.compare(r.runId);
    fiveRuns.push({
      runId: r.runId,
      resultsDecision: res.scientificOutcome.decision,
      compareDecision: cmp.scientificOutcome.decision,
      resultsCi: res.comparisons[0].metrics.reviewed.ci95,
      compareCi: cmp.comparisons[0].metrics.reviewed.ci95,
    });
  }
  assert.equal(new Set(fiveRuns.map(x => x.runId)).size, 5, "Each run receives a distinct random runId");
  for (const item of fiveRuns) {
    assert.equal(item.resultsDecision, "supported");
    assert.equal(item.compareDecision, "supported");
    assert.deepEqual(item.compareCi, item.resultsCi);
    assert.deepEqual(item.compareCi, fiveRuns[0].compareCi);
  }

  // Also check custom-reference intra-run and cross-run `compare()` determinism across distinct `runId`s
  const revCmp0 = await service.compare(fiveRuns[0].runId, undefined, { referenceArm: "Two reviews per day" });
  const revCmp1 = await service.compare(fiveRuns[1].runId, undefined, { referenceArm: "Two reviews per day" });
  assert.deepEqual(revCmp0.comparisons[0].metrics.reviewed.ci95, revCmp1.comparisons[0].metrics.reviewed.ci95);

  const cross01 = await service.compare(fiveRuns[0].runId, fiveRuns[1].runId);
  const cross23 = await service.compare(fiveRuns[2].runId, fiveRuns[3].runId);
  assert.deepEqual(cross01.comparisons[0].metrics.reviewed.ci95, cross23.comparisons[0].metrics.reviewed.ci95);

  // PB3: Custom `parameters: { capacity: 3 }` refuses lossy hash `share(runId)` with ERR_VALIDATION,
  // preserves `{ capacity: 3 }` through `resolveStudy((await backend.getRawRun(runId)).spec)`, and serves HTTP 200 on `open(runId)`!
  const customParamRun = await service.run("dummy", {
    seeds: [7],
    parameters: { capacity: 3 },
  });
  await assert.rejects(
    () => service.share(customParamRun.runId),
    (/** @type {any} */ err) => {
      assert.equal(err.code, "ERR_VALIDATION");
      assert.match(err.message, /export.*--sanitized/i);
      return true;
    },
  );

  const rawCustom = await backend.getRawRun(customParamRun.runId);
  assert.deepEqual(rawCustom.design.arms, {
    "One review per day": { capacity: 3 },
    "Two reviews per day": { capacity: 3 },
  });
  assert.throws(() => shareLink(rawCustom.spec), /Custom arm parameter configurations/);
  const roundTripped = await resolveStudy(rawCustom.spec);
  assert.deepEqual(roundTripped.design.arms, {
    "One review per day": { capacity: 3 },
    "Two reviews per day": { capacity: 3 },
  });

  const openedCustom = await service.open(customParamRun.runId, { port: 0 });
  t.after(() => openedCustom.close());
  const customUrl = new URL(openedCustom.url);
  const customToken = /(?:^|&)studies=([a-z0-9-]+)/i.exec(customUrl.hash.slice(1))?.[1];
  assert.ok(customToken);
  const customHttpRes = await fetch(
    `http://127.0.0.1:${openedCustom.port}/.repotown/studies/runs/${encodeURIComponent(customParamRun.runId)}`,
    { headers: { Authorization: `Bearer ${customToken}` } },
  );
  assert.equal(customHttpRes.status, 200);
  const customHttpBody = await customHttpRes.json();
  const browserResolved = await resolveStudy(customHttpBody.spec);
  assert.deepEqual(browserResolved.design.arms, {
    "One review per day": { capacity: 3 },
    "Two reviews per day": { capacity: 3 },
  });
});

test("Polish Wave C: guardrail projection invariance, non-contradictory study_explain, lifetime retry accounting, and 65-seed host portability", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "studies-polish-c-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const { resolveStudy, shareLink, registerStudy } = await import("../public/studies.js");
  const { executeStudyTool } = await import("../src/server/studies-http.mjs");

  // 1. Guardrail policy holds under metric projection (`metrics: ["value"]`, Study Card 6-metric slice, and `study_explain` LLM tool)
  const { catalog } = await import("../public/studies.js");
  const campaignEntry = catalog.get("campaign-portfolio");
  const baseControl = Object.fromEntries(campaignEntry.metrics.map((/** @type {string} */ m) => [m, 1]));
  for (const [alertsVal, expectedDecision] of /** @type {const} */ ([[null, "abstain"], [10, "inconclusive"], [1, "supported"]])) {
    const customSvc = createStudiesService({
      cwd,
      repoRoot: REPO_ROOT,
      trialRunner: async (/** @type {any} */ item) => ({
        arm: item.arm,
        seed: item.seed,
        config: item.config,
        position: { step: item.steps, time: item.steps },
        state: item.arm === "Human"
          ? { ...baseControl }
          : { ...baseControl, value: 10, alerts: alertsVal },
      }),
    });
    const customBackend = createStudiesBackend({ cwd, repoRoot: REPO_ROOT, service: customSvc });
    t.after(() => customBackend.close());

    const runRes = await customSvc.run("campaign-portfolio", {
      arms: ["Human", "Repo Assist"],
      seeds: [1, 2, 3, 4, 5, 6],
      jobs: 2,
    });
    const projectedCompare = await customSvc.compare(runRes.runId, undefined, { metrics: ["value"] });
    assert.equal(projectedCompare.scientificOutcome.decision, expectedDecision);
    assert.deepEqual(Object.keys(projectedCompare.comparisons[0].metrics), ["value"]);

    const statusCard = (await customBackend.getStatus(runRes.runId)).studyCard;
    assert.equal(statusCard.decision.status, expectedDecision);

    const explainTool = await executeStudyTool(customBackend, "study_explain", { runId: runRes.runId });
    assert.equal(explainTool.summaryForLlm.decision.status, expectedDecision);
    assert.equal(explainTool.studyCard?.decision.status, expectedDecision);
    if (expectedDecision !== "supported") {
      assert.doesNotMatch(explainTool.summaryForLlm.explanation, /· Supported:/);
    }
  }

  // 2. Lifetime attempt accounting across `retry --failed-only` (`maxTrials: 1` and `researchBudget: 1` never refund failed attempts)
  const svc = createStudiesService({ cwd, repoRoot: REPO_ROOT });
  for (const budgetSpec of [{ maxTrials: 1 }, { researchBudget: 1 }]) {
    /** @type {any} */
    let failErr = null;
    try {
      await svc.run("dummy", { seeds: [7, 19], jobs: 1, parameters: { capacity: 0 }, budget: budgetSpec });
    } catch (err) {
      failErr = err;
    }
    assert.equal(failErr?.code, "ERR_TRIAL_FAILED");
    const failedRunId = failErr.details.runId;
    assert.equal(svc.status(failedRunId).budget.consumed.trialsExecuted, 1);
    assert.equal(svc.status(failedRunId).budget.consumed.trialsFailed, 1);

    // Retry without raising cap must fail with ERR_BUDGET and launch 0 additional attempts
    await assert.rejects(
      () => svc.retry(failedRunId, { failedOnly: true, jobs: 2 }),
      (/** @type {any} */ err) => {
        assert.equal(err.code, "ERR_BUDGET");
        return true;
      },
    );
    assert.equal(svc.status(failedRunId).budget.consumed.trialsExecuted, 1);
    assert.equal(svc.status(failedRunId).budget.consumed.trialsFailed, 1);
    assert.equal(svc.events(failedRunId, { limit: 100 }).events.filter((/** @type {any} */ e) => e.type === "trial.started").length, 1);

    // Raising budget cap to 2 allows exactly 1 retry attempt (which fails again -> trialsExecuted: 2, trialsFailed: 2)
    const raisedBudget = "maxTrials" in budgetSpec ? { maxTrials: 2 } : { researchBudget: 2 };
    await assert.rejects(
      () => svc.retry(failedRunId, { failedOnly: true, jobs: 2, budget: raisedBudget }),
      (/** @type {any} */ err) => {
        assert.equal(err.code, "ERR_TRIAL_FAILED");
        return true;
      },
    );
    assert.equal(svc.status(failedRunId).budget.consumed.trialsExecuted, 2);
    assert.equal(svc.status(failedRunId).budget.consumed.trialsFailed, 2);
  }

  // 3. 65-seed host panel fails closed on `share()` / `shareLink()` / `registerStudy()`, while `getRawRun()` + `resolveStudy()` inspect cleanly
  const seeds65 = Array.from({ length: 65 }, (_, i) => i);
  const hostSpec = {
    id: "host-panel",
    template: "dummy",
    seeds: seeds65,
    arms: ["One review per day"],
    budget: { maxTrials: 129, researchBudget: 1 },
  };
  /** @type {string} */
  let hostRunId = "";
  try {
    const out = await svc.run(hostSpec, { jobs: 1 });
    hostRunId = out.runId;
  } catch (err) {
    assert.equal(/** @type {any} */ (err).code, "ERR_BUDGET");
    hostRunId = /** @type {any} */ (err).details.runId;
  }
  await assert.rejects(() => svc.share(hostRunId), { code: "ERR_VALIDATION" });
  await assert.rejects(() => svc.share(hostSpec), { code: "ERR_VALIDATION" });

  const backend = createStudiesBackend({ cwd, repoRoot: REPO_ROOT, service: svc });
  t.after(() => backend.close());
  const raw65 = await backend.getRawRun(hostRunId);
  assert.throws(() => shareLink(raw65.spec), /up to 64 seeds/);
  await assert.rejects(() => registerStudy(raw65.spec), /Choose up to 64 distinct seeds/);
  const hydrated65 = await resolveStudy(raw65.spec);
  assert.equal(hydrated65.design.seeds.length, 65);
  assert.equal(hydrated65.browserRunnable, false);
});

test("undeclared limitation inventories remain unknown in new run results", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "studies-unknown-limitations-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = createStudiesService({ cwd, repoRoot: REPO_ROOT, trialRunner: async item => ({
    arm: item.arm, seed: item.seed, config: item.config,
    position: { step: item.steps, time: item.steps }, state: {},
  }) });
  const run = await service.run("security-campaigns", {
    arms: ["Continuous", "The Annual Pen Test"], seeds: [1, 2, 3, 4], jobs: 1,
  });
  const manifest = JSON.parse(await readFile(join(cwd, ".repotown/runs", run.runId, "manifest.json"), "utf8"));
  assert.equal(manifest.studyMetadata.limitationDeclarationsKnown, false);
  assert.equal(run.results.scientificOutcome.decision, "abstain");
  assert.match(run.results.scientificOutcome.reason, /did not declare its limitations/);
  const intraRun = await service.compare(run.runId);
  assert.equal(intraRun.scientificOutcome.decision, "abstain");
  assert.match(intraRun.scientificOutcome.reason, /did not declare its limitations/);
  const second = await service.run("security-campaigns", {
    arms: ["Continuous", "The Annual Pen Test"], seeds: [1, 2, 3, 4], jobs: 1,
  });
  const comparison = await service.compare(run.runId, second.runId);
  assert.equal(comparison.comparability.comparable, false);
  assert.match(comparison.comparability.reasons.join(), /limitation declarations are unavailable/);
  const manifestPath = join(cwd, ".repotown/runs", run.runId, "manifest.json");
  manifest.studyMetadata.limitationDeclarationsKnown = true;
  await writeFile(manifestPath, JSON.stringify(manifest));
  const verification = await service.verify(run.runId, { jobs: 1 });
  assert.equal(verification.checks.find(check => check.id === "definition-fingerprint").ok, false);
});
