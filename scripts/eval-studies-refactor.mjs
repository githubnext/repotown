#!/usr/bin/env node
// Automated refactoring quality evaluator and optional Copilot SDK architectural judge
// for the RepoTown Studies consolidation.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { isMain } from "../src/is-main.mjs";

const REPO_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

const REQUIRED_MCP_TOOLS = [
  "study_list",
  "study_describe",
  "study_schema",
  "study_validate",
  "study_plan",
  "study_estimate",
  "study_run",
  "study_runs",
  "study_status",
  "study_events",
  "study_cancel",
  "study_resume",
  "study_results",
  "study_compare",
  "study_diagnose",
  "study_replay",
  "study_verify",
  "study_artifacts",
];

const REQUIRED_CLI_STUDIES_SUBCOMMANDS = [
  "list", "search", "describe", "schema", "capabilities",
  "create", "validate", "register", "plan", "estimate",
  "run", "runs", "status", "watch", "events", "logs", "cancel", "resume", "retry",
  "results", "metrics", "compare", "explain", "diagnose", "artifacts", "replay", "verify", "export",
  "forecast", "optimize", "calibrate", "reconstruct", "predictive", "pilot", "research", "twin",
  "open",
];

const REQUIRED_API_METHODS = [
  "list", "describe", "schema", "validate", "plan", "estimate",
  "run", "runs", "status", "events", "cancel", "resume",
  "results", "compare", "replay", "verify", "explain",
];

function walkCodeFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter(e => e.isFile() && /\.(mjs|js)$/.test(e.name))
    .map(e => join(e.parentPath, e.name));
}

function check(id, passed, detail) {
  return { id, passed: Boolean(passed), detail };
}

const RETIRED_WORKER = `public/cracktro/studies/${["experiment", "js"].join(".")}`;
const RETIRED_CLI = `scripts/${["experiments", "mjs"].join(".")}`;
const RETIRED_INPUTS = `${["experiment-inputs", "json"].join(".")}`;
const RETIRED_IMPORT_RE = new RegExp(
  `${["experiments", "\\.mjs"].join("")}|${["experiment-inputs", "\\.json"].join("")}|\\/${["experiment", "\\.js"].join("")}`,
);

async function evalLegacyMigration(repoRoot, baselinePath) {
  const checks = [];
  const studiesJson = JSON.parse(readFileSync(join(repoRoot, "public/studies.json"), "utf8"));
  const archiveCount = studiesJson.filter(e => Object.hasOwn(e, "archive")).length;
  checks.push(check("no-archive-entries", archiveCount === 0, `${archiveCount} studies.json entries still use 'archive'`));

  const expWorker = existsSync(join(repoRoot, RETIRED_WORKER));
  checks.push(check("retired-experiment-worker", !expWorker, expWorker ? "retired worker still present" : "retired worker removed"));

  const expCli = existsSync(join(repoRoot, RETIRED_CLI));
  checks.push(check("retired-experiments-cli", !expCli, expCli ? "retired CLI still present" : "retired CLI removed"));

  const buildSrc = readFileSync(join(repoRoot, "scripts/build.mjs"), "utf8");
  const emitsExpInputs = buildSrc.includes(RETIRED_INPUTS);
  checks.push(check("retired-experiment-inputs-build", !emitsExpInputs, emitsExpInputs ? "build.mjs still emits retired inputs" : "retired inputs removed from build.mjs"));

  const selfPath = resolve(repoRoot, "scripts/eval-studies-refactor.mjs");
  const codeFiles = ["src", "scripts", "public"]
    .flatMap(d => walkCodeFiles(join(repoRoot, d)))
    .filter(f => f !== selfPath && !f.includes("/public/engine/") && !f.includes("/public/cracktro/"));
  const importers = codeFiles.filter(f => {
    const text = readFileSync(f, "utf8");
    return RETIRED_IMPORT_RE.test(text);
  }).map(f => relative(repoRoot, f));
  checks.push(check("no-legacy-imports", importers.length === 0, importers.length ? `Legacy refs in: ${importers.slice(0, 6).join(", ")}` : "0 legacy experiment imports in src/scripts/public"));

  const expDir = join(repoRoot, "spec/experiments");
  const recordFiles = existsSync(expDir) ? readdirSync(expDir).filter(f => f.endsWith(".json")).sort() : [];
  let legacyReaderOk = false;
  let legacyDetail = `${recordFiles.length} spec/experiments/*.json records present`;
  const readerPath = join(repoRoot, "src/studies/legacy-archive.mjs");
  if (existsSync(readerPath) && recordFiles.length >= 64) {
    try {
      const mod = await import(pathToFileURL(readerPath).href);
      const loaded = [...mod.archive()];
      legacyReaderOk = loaded.length === recordFiles.length;
      legacyDetail = `${loaded.length}/${recordFiles.length} historical v1 records unpacked cleanly`;
    } catch (err) {
      legacyDetail = `legacy-archive.mjs error: ${err.message}`;
    }
  } else {
    legacyDetail += " (src/studies/legacy-archive.mjs pending)";
  }
  checks.push(check("historical-records-compatible", legacyReaderOk, legacyDetail));

  // Verify workerRevision() integrity for Phase 6 sequential research
  let workerRevOk = false;
  try {
    const { workerRevision } = await import(pathToFileURL(join(repoRoot, "scripts/empirical/research-evidence.mjs")).href);
    const evidence = JSON.parse(readFileSync(join(repoRoot, "public/research/evidence.json"), "utf8"));
    workerRevOk = evidence.body?.implementation === workerRevision();
  } catch {}
  checks.push(check("research-worker-revision-preserved", workerRevOk, workerRevOk ? "workerRevision() matches public/research/evidence.json" : "workerRevision() mismatch"));

  if (baselinePath && existsSync(baselinePath)) {
    let parityOk = false;
    let parityDetail = "";
    try {
      const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
      const { resolveStudy } = await import(pathToFileURL(join(repoRoot, "public/studies.js")).href);
      const { runTrials } = await import(pathToFileURL(join(repoRoot, "scripts/study.mjs")).href);
      const sampleIds = ["developer-flow", "repair", "production", "silent-dependency", "phishing-overload", "dummy"]
        .filter(id => baseline[id]);
      let matched = 0;
      for (const id of sampleIds) {
        const expected = baseline[id];
        const sample = await resolveStudy({
          id: "base-check",
          template: id,
          seeds: [expected[0].seed],
          arms: [...new Set(expected.map(r => r.arm))],
        });
        const actual = await runTrials(sample.design, sample.url, 1);
        const sameStates = actual.length === expected.length && actual.every((row, idx) =>
          row.arm === expected[idx].arm &&
          row.seed === expected[idx].seed &&
          isDeepStrictEqual(row.state, expected[idx].state));
        if (!sameStates) throw new Error(`State mismatch on ${id}`);
        matched++;
      }
      parityOk = matched === sampleIds.length;
      parityDetail = `${matched}/${sampleIds.length} sampled studies bit-identical to pre-refactor baseline`;
    } catch (err) {
      parityDetail = err.message;
    }
    checks.push(check("differential-baseline-parity", parityOk, parityDetail));
  }

  return checks;
}

function evalCliWrapper(repoRoot) {
  const checks = [];
  const wrapper = join(repoRoot, "repotown");
  const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
  checks.push(check("wrapper-and-bin", existsSync(wrapper) && pkg.bin?.repotown === "./repotown", `bin.repotown=${pkg.bin?.repotown ?? "missing"}`));

  const tmp = mkdtempSync(join(tmpdir(), "eval wrapper space "));
  try {
    const linkDir = join(tmp, "sub dir");
    const callDir = join(tmp, "caller dir");
    mkdirSync(linkDir, { recursive: true });
    mkdirSync(callDir, { recursive: true });
    const link = join(linkDir, "repotown");
    symlinkSync(wrapper, link);
    const res = spawnSync(link, ["doctor", "--json"], { cwd: callDir, encoding: "utf8" });
    let doctorOk = false;
    if (res.status === 0) {
      try {
        const parsed = JSON.parse(res.stdout);
        doctorOk = parsed.ok === true && parsed.cwd === callDir && parsed.repoRoot === repoRoot && !/^>\s/m.test(res.stdout);
      } catch {}
    }
    checks.push(check("symlink-space-cwd", doctorOk, doctorOk ? "Symlink + space path + caller cwd + clean JSON verified" : `Failed: status=${res.status} stderr=${res.stderr.trim()}`));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  return checks;
}

async function evalStudyApiAndSemantics(repoRoot) {
  const apiChecks = [];
  const semChecks = [];
  const apiPath = join(repoRoot, "src/studies/api.mjs");
  if (!existsSync(apiPath)) {
    apiChecks.push(check("studies-api-module", false, "src/studies/api.mjs not landed yet"));
    semChecks.push(check("unified-definitions", false, "src/studies/api.mjs not landed yet"));
    return { apiChecks, semChecks };
  }

  try {
    const mod = await import(pathToFileURL(apiPath).href);
    const tmp = mkdtempSync(join(tmpdir(), "eval-studies-api-"));
    try {
      const studies = mod.createStudiesService({ cwd: tmp, repoRoot });
      const missing = REQUIRED_API_METHODS.filter(m => typeof studies[m] !== "function");
      apiChecks.push(check("core-operations", missing.length === 0, missing.length ? `Missing: ${missing.join(", ")}` : `All ${REQUIRED_API_METHODS.length} canonical operations exposed`));

      const caps = typeof studies.capabilities === "function" ? await studies.capabilities() : null;
      const advNames = ["forecast", "optimize", "calibrate", "reconstruct", "predictive", "pilot", "research", "twin"];
      const capText = JSON.stringify(caps ?? {});
      const hasAdv = advNames.every(n => capText.includes(n) || typeof studies[n] === "function");
      apiChecks.push(check("advanced-capabilities", hasAdv, hasAdv ? "All 8 advanced capabilities declaratively registered" : "Missing advanced capability registrations"));

      const desc = await studies.describe("campaign-portfolio");
      const hasFields = Boolean(
        desc?.question && desc?.odd && desc?.arms &&
        (desc?.seeds || desc?.design?.seeds) &&
        desc?.metrics && (desc?.hypotheses || desc?.protocol) && desc?.parameters,
      );
      semChecks.push(check("unified-study-definition", hasFields, hasFields ? "describe() exposes question, hypotheses/protocol, parameters, arms, seeds, metrics" : "Incomplete describe() metadata"));

      const sch = await studies.schema("campaign-portfolio");
      const hasSchema = Boolean(sch && typeof sch === "object" && (sch.properties || sch.$schema || sch.inputSchema));
      semChecks.push(check("machine-readable-schema", hasSchema, hasSchema ? "schema() returns machine-readable JSON Schema" : "Missing JSON Schema"));

      const runOut = await studies.run({ id: "eval-smoke", template: "dummy", seeds: [7, 19], steps: 4 }, { jobs: 1 });
      const runId = runOut.runId ?? runOut.id;
      const results = await studies.results(runId);
      const validDecisions = ["supported", "rejected", "inconclusive", "insufficient-evidence", "abstain"];
      const decision = results?.scientificOutcome?.decision ?? results?.scientificDecision ?? results?.decision?.outcome ?? results?.decision;
      const hasDecision = validDecisions.includes(decision);
      semChecks.push(check("scientific-outcome-semantics", hasDecision, `Run ${runId} decision=${JSON.stringify(decision)}`));

      // Live check: `studies.open(runId)` serves `/preview.json` and `GET /.repotown/studies/runs/<runId>` with HTTP 200
      let openOk = false;
      let openDetail = "open(runId) pending";
      const opened = await studies.open(runId, { port: 0 });
      try {
        const parsedUrl = new URL(opened.url);
        const tokenMatch = /(?:^|&)studies=([a-z0-9-]+)/i.exec(parsedUrl.hash.slice(1));
        const token = tokenMatch?.[1] ?? opened.token;
        const previewRes = await fetch(`http://127.0.0.1:${opened.port}/preview.json`);
        const previewJson = previewRes.ok ? await previewRes.json() : null;
        const endpoint = previewJson?.meta?.["repotown-studies"];
        const runHttpRes = token && endpoint
          ? await fetch(`http://127.0.0.1:${opened.port}${endpoint}/runs/${encodeURIComponent(runId)}`, {
            headers: { Authorization: `Bearer ${token}` },
          })
          : null;
        const runHttpBody = runHttpRes?.ok ? await runHttpRes.json() : null;
        openOk = Boolean(
          previewRes.status === 200 &&
          runHttpRes?.status === 200 &&
          runHttpBody?.run?.runId === runId &&
          Array.isArray(runHttpBody?.rows) &&
          runHttpBody.rows.length === 4,
        );
        openDetail = openOk
          ? `open(${runId}) HTTP 200 verified (preview.json + ${runHttpBody.rows.length} rows)`
          : `preview=${previewRes.status}, runHttp=${runHttpRes?.status ?? "none"}`;
      } finally {
        await opened?.close?.();
      }
      apiChecks.push(check("open-run-http-200", openOk, openDetail));

      // Live check: metric-direction parity between `src/studies/semantics.mjs` and `public/study-metrics.js`
      const [{ catalog }, { metricDirection }, { buildMetricsMetadata }] = await Promise.all([
        import(pathToFileURL(join(repoRoot, "public/studies.js")).href),
        import(pathToFileURL(join(repoRoot, "public/study-metrics.js")).href),
        import(pathToFileURL(join(repoRoot, "src/studies/semantics.mjs")).href),
      ]);
      const dirMismatches = [];
      for (const entry of catalog.values()) {
        for (const meta of buildMetricsMetadata(entry)) {
          const semDir = meta.direction === "higher-is-better"
            ? "higher"
            : meta.direction === "lower-is-better"
              ? "lower"
              : "neutral";
          const pubDir = metricDirection(entry, meta.name);
          if (semDir !== pubDir) {
            dirMismatches.push(`${entry.id}.${meta.name}(${semDir}!=${pubDir})`);
          }
        }
      }
      semChecks.push(check(
        "metric-direction-parity",
        dirMismatches.length === 0,
        dirMismatches.length === 0
          ? "100% metric-direction parity across semantics.mjs and study-metrics.js"
          : `${dirMismatches.length} direction mismatch(es): ${dirMismatches.slice(0, 4).join(", ")}`,
      ));
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  } catch (err) {
    apiChecks.push(check("studies-api-execution", false, err.message));
    semChecks.push(check("semantics-execution", false, err.message));
  }
  return { apiChecks, semChecks };
}

function evalCliHierarchy(repoRoot) {
  const checks = [];
  const wrapper = join(repoRoot, "repotown");
  const helpRes = spawnSync(wrapper, ["studies", "--help", "--json"], { encoding: "utf8" });
  if (helpRes.status !== 0) {
    checks.push(check("declarative-studies-help-json", false, helpRes.stderr.trim()));
    return checks;
  }
  const schema = JSON.parse(helpRes.stdout);
  const subNames = new Set((schema.subcommands ?? []).flatMap(s => [s.name, ...(s.aliases ?? [])]));
  const missing = REQUIRED_CLI_STUDIES_SUBCOMMANDS.filter(n => !subNames.has(n));
  checks.push(check(
    "studies-subcommand-hierarchy",
    missing.length === 0,
    missing.length ? `${subNames.size} present; pending: ${missing.join(", ")}` : `All ${REQUIRED_CLI_STUDIES_SUBCOMMANDS.length} required 'repotown studies' subcommands registered`,
  ));
  return checks;
}

async function evalPersistenceAndEvents(repoRoot) {
  const checks = [];
  const wrapper = join(repoRoot, "repotown");
  const tmp = mkdtempSync(join(tmpdir(), "eval-runs-"));
  try {
    const specFile = join(tmp, "eval-dummy.json");
    const createRes = spawnSync(wrapper, ["studies", "create", "eval-dummy", "--from", "dummy", "--seeds", "7,19", "--out", specFile], {
      cwd: tmp,
      encoding: "utf8",
    });
    if (createRes.status !== 0) {
      checks.push(check("persistent-run-lifecycle", false, `studies create failed: ${createRes.stderr.trim()}`));
      return checks;
    }
    const regRes = spawnSync(wrapper, ["studies", "register", specFile, "--json"], {
      cwd: tmp,
      encoding: "utf8",
    });
    if (regRes.status !== 0) {
      checks.push(check("persistent-run-lifecycle", false, `studies register failed: ${regRes.stderr.trim()}`));
      return checks;
    }
    const runRes = spawnSync(wrapper, ["studies", "run", "eval-dummy", "--jobs", "1", "--json"], {
      cwd: tmp,
      encoding: "utf8",
    });
    if (runRes.status !== 0) {
      checks.push(check("persistent-run-lifecycle", false, `studies run failed: ${runRes.stderr.trim()}`));
      return checks;
    }
    const runPayload = JSON.parse(runRes.stdout);
    const runId = runPayload.runId ?? runPayload.id;
    const statusRes = spawnSync(wrapper, ["studies", "status", String(runId), "--json"], { cwd: tmp, encoding: "utf8" });
    const eventsRes = spawnSync(wrapper, ["studies", "events", String(runId), "--jsonl"], { cwd: tmp, encoding: "utf8" });
    const verifyRes = spawnSync(wrapper, ["studies", "verify", String(runId), "--json"], { cwd: tmp, encoding: "utf8" });
    const bundlePath = join(tmp, "sanitized-bundle.json");
    const exportRes = spawnSync(wrapper, ["studies", "export", String(runId), "--sanitized", "--out", bundlePath], { cwd: tmp, encoding: "utf8" });

    const statusOk = statusRes.status === 0 && JSON.parse(statusRes.stdout).status === "completed";
    const eventLines = eventsRes.status === 0 ? eventsRes.stdout.trim().split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];
    const eventTypes = new Set(eventLines.map(e => e.type));
    const eventsOk = ["study.planned", "study.started", "trial.started", "trial.completed", "study.completed"].every(t => eventTypes.has(t));
    const verifyOk = verifyRes.status === 0;
    const exportOk = exportRes.status === 0 && existsSync(bundlePath);

    // Live check: CLI-created run is immediately visible in a fresh `createStudiesBackend({ cwd })` (`studies-http.mjs`)
    let httpBridgeOk = false;
    let httpBridgeDetail = "pending";
    try {
      const { createStudiesBackend } = await import(pathToFileURL(join(repoRoot, "src/server/studies-http.mjs")).href);
      const backend = createStudiesBackend({ cwd: tmp, repoRoot });
      try {
        const listedRuns = await backend.listRuns();
        const rawRun = await backend.getRawRun(String(runId));
        httpBridgeOk = Boolean(
          listedRuns.some((/** @type {any} */ r) => r.runId === String(runId)) &&
          rawRun?.run?.status === "completed" &&
          Array.isArray(rawRun?.rows) &&
          rawRun.rows.length === 4 &&
          rawRun?.studyCard?.completedTrials === 4 &&
          !/Planned design/i.test(rawRun?.studyCard?.decision?.rationale ?? ""),
        );
        httpBridgeDetail = httpBridgeOk
          ? `CLI run ${runId} visible in studies-http (${rawRun.rows.length} rows, decision=${rawRun.studyCard.decision.status})`
          : "CLI run missing or incomplete in studies-http";
      } finally {
        await backend.close();
      }
    } catch (err) {
      httpBridgeDetail = `studies-http error: ${/** @type {any} */ (err).message}`;
    }

    checks.push(check("persistent-run-status", statusOk, statusOk ? `Run ${runId} persisted and completed` : `status exit=${statusRes.status}`));
    checks.push(check("structured-event-stream", eventsOk, eventsOk ? `${eventLines.length} ordered events emitted` : `Events seen: ${[...eventTypes].join(", ")}`));
    checks.push(check("deterministic-verify-and-export", verifyOk && exportOk, `verify=${verifyOk}, sanitizedExport=${exportOk}`));
    checks.push(check("cli-to-studies-http-visibility", httpBridgeOk, httpBridgeDetail));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return checks;
}

async function evalMcpServer(repoRoot) {
  const checks = [];
  const wrapper = join(repoRoot, "repotown");
  const tmp = mkdtempSync(join(tmpdir(), "eval-mcp-"));
  const child = spawn(wrapper, ["mcp"], { cwd: tmp, stdio: ["pipe", "pipe", "pipe"] });
  try {
    let buffer = "";
    const pending = new Map();
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", chunk => {
      buffer += chunk;
      let nl;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        if (msg.id != null && pending.has(msg.id)) {
          pending.get(msg.id)(msg);
          pending.delete(msg.id);
        }
      }
    });
    let seq = 0;
    const rpc = (method, params = {}) => new Promise((resolveRpc, rejectRpc) => {
      const id = ++seq;
      const timer = setTimeout(() => {
        pending.delete(id);
        rejectRpc(new Error(`MCP timeout on ${method}`));
      }, 15000);
      pending.set(id, msg => {
        clearTimeout(timer);
        resolveRpc(msg);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });

    const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "eval", version: "1.0" } });
    checks.push(check("mcp-initialize", Boolean(init.result?.protocolVersion), `protocolVersion=${init.result?.protocolVersion ?? "missing"}`));

    const list = await rpc("tools/list");
    const toolNames = new Set((list.result?.tools ?? []).map(t => t.name));
    const missing = REQUIRED_MCP_TOOLS.filter(t => !toolNames.has(t));
    checks.push(check(
      "mcp-tools-coverage",
      missing.length === 0,
      missing.length ? `${toolNames.size}/${REQUIRED_MCP_TOOLS.length} tools; missing: ${missing.join(", ")}` : `All ${REQUIRED_MCP_TOOLS.length} required study_* MCP tools exposed`,
    ));

    const resList = await rpc("resources/list");
    const hasResources = Array.isArray(resList.result?.resources) && resList.result.resources.length > 0;
    checks.push(check("mcp-resources", hasResources, hasResources ? `${resList.result.resources.length} MCP resources exposed` : "resources/list not populated yet"));
  } catch (err) {
    checks.push(check("mcp-protocol", false, err.message));
  } finally {
    try { child.stdin.end(); } catch {}
    child.kill("SIGTERM");
    if (child.exitCode === null) {
      await new Promise(r => child.once("exit", r));
    }
    rmSync(tmp, { recursive: true, force: true });
  }
  return checks;
}

function evalCloverIntegration(repoRoot) {
  const checks = [];
  const cloverStudiesPath = join(repoRoot, "src/engine/clover-studies.js");
  const hasCloverStudies = existsSync(cloverStudiesPath);
  checks.push(check("clover-studies-module", hasCloverStudies, hasCloverStudies ? "src/engine/clover-studies.js present" : "src/engine/clover-studies.js pending"));

  const cloverJs = readFileSync(join(repoRoot, "src/engine/clover.js"), "utf8");
  const cloverStudiesSrc = hasCloverStudies ? readFileSync(cloverStudiesPath, "utf8") : "";
  const combined = `${cloverJs}\n${cloverStudiesSrc}`;
  const hasCards = combined.includes("clover-study-card") || combined.includes("Open dashboard");
  checks.push(check("interactive-study-cards", hasCards, hasCards ? "Interactive Clover study card rendering wired" : "Interactive Clover study cards pending"));

  const serverClover = readFileSync(join(repoRoot, "src/server/clover.mjs"), "utf8") + "\n" +
    readFileSync(join(repoRoot, "src/server/clover-plan.mjs"), "utf8");
  const hasServerTools = /study_list|study_run|studies-http/.test(serverClover);
  checks.push(check("server-clover-study-tools", hasServerTools, hasServerTools ? "Server Clover study tools wired" : "Server Clover study tools pending"));

  const scenariosSrc = readFileSync(join(repoRoot, "scripts/clover-eval/scenarios.mjs"), "utf8");
  const hasEvalScenarios = /study|campaign-portfolio|abstain/i.test(scenariosSrc) &&
    readFileSync(join(repoRoot, "scripts/clover-eval/grade.mjs"), "utf8").includes("study");
  checks.push(check("clover-eval-study-scenarios", hasEvalScenarios, hasEvalScenarios ? "Clover eval study scenarios & graders present" : "Clover eval study scenarios pending"));

  return checks;
}

async function runOptionalJudge(scorecard) {
  try {
    const { openIsolatedCopilot, isolatedReply } = await import("./copilot-inference.mjs");
    const ctx = await openIsolatedCopilot();
    try {
      const raw = await isolatedReply(
        ctx.client,
        process.env.REPOTOWN_CLOVER_MODEL || "fusion",
        "You are an independent software architecture judge reviewing the RepoTown Studies consolidation refactoring. Return JSON {\"score\":0-10,\"verdict\":\"pass\"|\"needs-work\",\"strengths\":[string],\"risks\":[string]} based strictly on the deterministic scorecard.",
        scorecard,
      );
      return JSON.parse(raw ?? "{}");
    } finally {
      await ctx.close();
    }
  } catch (err) {
    return { status: "skipped", reason: err.message };
  }
}

export async function evaluateRefactoring({ repoRoot = REPO_ROOT, baselinePath = null, judge = false } = {}) {
  const d1 = await evalLegacyMigration(repoRoot, baselinePath);
  const d2 = evalCliWrapper(repoRoot);
  const { apiChecks: d3, semChecks: d4 } = await evalStudyApiAndSemantics(repoRoot);
  const d5 = evalCliHierarchy(repoRoot);
  const d6 = await evalPersistenceAndEvents(repoRoot);
  const d7 = await evalMcpServer(repoRoot);
  const d8 = evalCloverIntegration(repoRoot);

  const dimensions = [
    { id: "legacy-migration", title: "1. Legacy Experiments Migration & Parity", checks: d1 },
    { id: "cli-wrapper", title: "2. repotown Bash Wrapper & Portability", checks: d2 },
    { id: "study-api", title: "3. Canonical Study API & Advanced Capabilities", checks: d3 },
    { id: "definitions-semantics", title: "4. Unified Study Definitions & Scientific Semantics", checks: d4 },
    { id: "cli-hierarchy", title: "5. Agent-First CLI Hierarchy", checks: d5 },
    { id: "persistence-observability", title: "6. Persistent Runs, Budgets, Events & Provenance", checks: d6 },
    { id: "mcp-server", title: "7. repotown mcp Server & Equivalence", checks: d7 },
    { id: "clover-integration", title: "8. First-Class Clover Chat & Eval", checks: d8 },
  ].map(dim => {
    const passed = dim.checks.filter(c => c.passed).length;
    return { ...dim, passed, total: dim.checks.length, complete: passed === dim.checks.length };
  });

  const allChecks = dimensions.flatMap(d => d.checks);
  const passedCount = allChecks.filter(c => c.passed).length;
  const totalCount = allChecks.length;
  const scorePercent = Math.round((passedCount / totalCount) * 1000) / 10;

  const scorecard = {
    timestamp: new Date().toISOString(),
    passed: passedCount,
    total: totalCount,
    scorePercent,
    allPassed: passedCount === totalCount,
    dimensions,
  };
  if (judge) {
    scorecard.llmJudge = await runOptionalJudge(scorecard);
  }
  return scorecard;
}

export function formatScorecard(report) {
  const lines = [
    `RepoTown Studies Refactoring Evaluation: ${report.passed}/${report.total} checks (${report.scorePercent}%)`,
  ];
  for (const dim of report.dimensions) {
    lines.push(`\n[${dim.passed}/${dim.total}] ${dim.title}`);
    for (const c of dim.checks) {
      lines.push(`  ${c.passed ? "PASS" : "PEND"} ${c.id}: ${c.detail}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

if (isMain(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      json: { type: "boolean" },
      strict: { type: "boolean" },
      judge: { type: "boolean" },
      baseline: { type: "string" },
    },
  });
  const report = await evaluateRefactoring({
    baselinePath: values.baseline ?? null,
    judge: Boolean(values.judge),
  });
  if (values.json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else process.stdout.write(formatScorecard(report));
  if (values.strict && !report.allPassed) process.exitCode = 1;
}
