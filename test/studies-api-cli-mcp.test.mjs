import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { runRepotownCli } from "../src/cli/repotown.mjs";
import { EXIT_CODES } from "../src/cli/registry.mjs";
import {
  boundPayloadSize,
  createStudiesMcpServer,
  MCP_PROTOCOL_VERSION,
} from "../src/mcp/server.mjs";
import {
  createStudiesService,
  RUN_LIFECYCLE_STATES,
  STUDY_EVENT_TYPES,
} from "../src/studies/api.mjs";
import { executeTrialInWorker } from "../src/studies/store.mjs";

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));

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

test("offline/unbuilt invariant: API, CLI, and MCP load and inspect catalog/schemas without importing public/engine/*", () => {
  const probeScript = `
    import Module from "node:module";
    Module.registerHooks({
      resolve(specifier, context, nextResolve) {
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
  assert.equal(parsed.mcpTools, 20);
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
  assert.equal(valueMetric.direction, "higher-is-better");
  assert.equal(valueMetric.role, "primary");

  const schema = await service.schema("review-gates");
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(schema.properties.steps.maximum, 4);
  assert.deepEqual(schema.$defs.TemplateArmName.enum, ["One approval", "Two approvals"]);
  assert.ok(schema.$defs.ParameterConfig.properties.requiredReviewers);
  assert.equal(schema.$defs.ParameterConfig.properties.requiredReviewers.type, "integer");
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
  t.after(() => collector.close());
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

  // 2. Background run cancelled mid-flight preserves checkpoints, then resumes cleanly
  const bgSlow = await service.run("review-gates", {
    seeds: [7, 19, 42, 101, 137, 163],
    jobs: 1,
    background: true,
  });
  const cancelled = await service.cancel(bgSlow.runId, { reason: "test-stop" });
  assert.equal(cancelled.status, "cancelled");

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

test("MCP server protocol, 20 tools, progress notifications, cancellation, resources, security, and API/CLI/MCP equivalence", async t => {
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
    "study_plan", "study_estimate", "study_run", "study_runs",
    "study_status", "study_events", "study_cancel", "study_resume",
    "study_results", "study_compare", "study_diagnose", "study_replay",
    "study_verify", "study_artifacts", "study_capabilities", "study_advanced",
  ]) {
    assert.ok(toolNames.includes(required), `Missing MCP tool ${required}`);
  }

  const templatesRes = await sendRpc("resources/templates/list", {});
  assert.equal(templatesRes.result.resourceTemplates.length, 6);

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
  // Cancel or wait for auto-backgrounded run so temp directory cleans up cleanly
  await sendRpc("tools/call", {
    name: "study_cancel",
    arguments: { runId: autoBgRes.result.structuredContent.runId },
  });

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

  const advPilot = await sendRpc("tools/call", {
    name: "study_advanced",
    arguments: { operation: "pilot", params: { action: "audit" } },
  });
  assert.equal(advPilot.result.isError, false);
  assert.ok(advPilot.result.structuredContent.fingerprint);

  input.end();
  await servePromise;
});
