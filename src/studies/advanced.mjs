// Lazy-loaded programmatic and CLI wrappers around RepoTown's advanced research engines:
// forecast, optimize, calibrate, reconstruct, predictive, adequacy, intervene, pilot, research, twin.
// NOTE: Zero top-level imports of scripts/optimize.mjs or public/engine/* so unbuilt checkouts work!
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { executeTrialInWorker } from "./store.mjs";
import { validationStudyError } from "./definitions.mjs";

const STUDY_SCRIPT_PATH = fileURLToPath(new URL("../../scripts/study.mjs", import.meta.url));

export const ADVANCED_OPERATIONS = Object.freeze([
  {
    name: "forecast",
    summary: "Run probabilistic trajectory forecasts, sensitivity blocks, and risk quantile projections",
    module: "scripts/forecast.mjs",
    supportsSyntheticBenchmark: true,
    examples: ["repotown studies forecast review --jobs 2"],
  },
  {
    name: "optimize",
    summary: "Search, evaluate, and replay matched policy optimization proposals with held-out gates",
    module: "scripts/optimize.mjs",
    supportsSyntheticBenchmark: true,
    examples: ["repotown studies optimize director --jobs 2", "repotown studies optimize --replay proposal.json"],
  },
  {
    name: "calibrate",
    summary: "Fit history-matching and ABC-SMC posterior ensembles on synthetic or enterprise logs",
    module: "scripts/empirical/enterprise.mjs",
    supportsSyntheticBenchmark: true,
    examples: ["repotown studies calibrate benchmark", "repotown studies calibrate calibrated-enterprise --aggregate"],
  },
  {
    name: "reconstruct",
    summary: "Reconstruct work-in-progress state from event prefixes and evaluate continuation forecasts",
    module: "scripts/empirical/continuation.mjs",
    supportsSyntheticBenchmark: true,
    examples: ["repotown studies reconstruct development --out /tmp/reconstruct-dev.json"],
  },
  {
    name: "predictive",
    summary: "Evaluate out-of-sample predictive maintenance and hazard cohorts",
    module: "scripts/empirical/predictive.mjs",
    supportsSyntheticBenchmark: true,
    examples: ["repotown studies predictive development --out /tmp/predictive-lock.json"],
  },
  {
    name: "adequacy",
    summary: "Assess multi-horizon empirical and synthetic model adequacy panels",
    module: "scripts/empirical/adequacy.mjs",
    supportsSyntheticBenchmark: true,
    examples: ["repotown studies adequacy demo --out /tmp/adequacy-demo.json"],
  },
  {
    name: "intervene",
    summary: "Freeze and score prospective policy rollout interventions on calibrated portfolios",
    module: "scripts/empirical/policy-rollout.mjs",
    supportsSyntheticBenchmark: true,
    examples: ["repotown studies intervene reviews --out /tmp/reviews-frozen.json"],
  },
  {
    name: "pilot",
    summary: "Design, validate, register, simulate, and reveal cluster/switchback/paired causal pilots",
    module: "scripts/empirical/pilot.mjs",
    supportsSyntheticBenchmark: true,
    examples: ["repotown studies pilot audit --out /tmp/pilot-audit.json", "repotown studies pilot validate --out /tmp/pilot-val.json"],
  },
  {
    name: "research",
    summary: "Run sequential value-of-information research campaigns and independent synthetic confirmation",
    module: "scripts/empirical/research.mjs",
    supportsSyntheticBenchmark: true,
    examples: ["repotown studies research example", "repotown studies research run --jobs 2"],
  },
  {
    name: "twin",
    summary: "Build, benchmark, and audit offline Enterprise Digital Twin snapshots outside the checkout",
    module: "scripts/empirical/twin-cli.mjs",
    supportsSyntheticBenchmark: true,
    examples: ["repotown studies twin demo --out /tmp/twin-demo.json", "repotown studies twin benchmark --out /tmp/twin-bench.json"],
  },
]);

const VALID_ADVANCED = new Set(ADVANCED_OPERATIONS.map(op => op.name));

/**
 * Execute any of the 10 advanced research CLI subcommands inside an isolated Node child process
 * (`node scripts/study.mjs <operation> ...rawArgs`), streaming stdout chunks directly to `io.stdout`
 * without mutating global `console.log`.
 * @param {string} operation
 * @param {string[]} rawArgs
 * @param {{ stdout?: { write: (chunk: string) => unknown }, cwd?: string, env?: Record<string, string | undefined> }} [io]
 */
export async function invokeAdvancedCli(operation, rawArgs, io = {}) {
  if (!VALID_ADVANCED.has(operation)) {
    throw validationStudyError(`Unknown advanced study operation: "${operation}".`);
  }

  const hasOutFlag = rawArgs.some(arg => arg === "--out" || arg.startsWith("--out="));
  if (!hasOutFlag && operation === "twin" && (rawArgs[0] === "demo" || rawArgs[0] === "benchmark") && rawArgs.length === 1) {
    const result = await runAdvancedProgrammatic("twin", { action: rawArgs[0] });
    const text = JSON.stringify(result);
    io.stdout?.write(`${text}\n`);
    return { returnValue: result, lines: [text] };
  }
  if (!hasOutFlag && operation === "pilot" && ["audit", "catalog", "example", "validate"].includes(rawArgs[0] ?? "")) {
    const result = await runAdvancedProgrammatic("pilot", {
      action: rawArgs[0],
      ...(rawArgs[1] ? { design: rawArgs[1] } : {}),
    });
    const text = JSON.stringify(result);
    io.stdout?.write(`${text}\n`);
    return { returnValue: result, lines: [text] };
  }

  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(process.execPath, [STUDY_SCRIPT_PATH, operation, ...rawArgs], {
      cwd: io.cwd ?? process.cwd(),
      env: io.env ? { ...process.env, ...io.env } : process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdoutText = "";
    let stderrText = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    child.stdout.on("data", chunk => {
      stdoutText += chunk;
      io.stdout?.write(chunk);
    });
    child.stderr.on("data", chunk => {
      stderrText += chunk;
    });
    child.once("error", err => {
      rejectRun(err);
    });
    child.once("close", code => {
      if (code !== 0) {
        const msg = stderrText.trim() || stdoutText.trim() || `Advanced study operation "${operation}" exited with code ${code}`;
        rejectRun(new Error(msg));
        return;
      }
      const lines = stdoutText
        .split(/\r?\n/)
        .map(line => line.trimEnd())
        .filter(line => line.length > 0);
      resolveRun({ returnValue: undefined, lines });
    });
  });
}

/**
 * Safe programmatic entrypoints for synthetic/read-only advanced operations (used by API & MCP `study_advanced`).
 * Never writes files inside the repository checkout unless explicitly directed via validated CLI `--out`.
 * @param {string} operation
 * @param {Record<string, any>} [params]
 */
export async function runAdvancedProgrammatic(operation, params = {}) {
  if (!VALID_ADVANCED.has(operation)) {
    throw validationStudyError(
      `Unknown advanced operation "${operation}". Supported: ${ADVANCED_OPERATIONS.map(o => o.name).join(", ")}.`,
    );
  }

  switch (operation) {
    case "forecast": {
      const target = String(params.target || params.id || "review");
      const jobs = Math.max(1, Math.min(8, Number(params.jobs ?? 2) || 2));
      const args = [target, "--jobs", String(jobs), ...(params.optimize ? ["--optimize"] : [])];
      const { lines } = await invokeAdvancedCli("forecast", args);
      return lines.length ? JSON.parse(lines.at(-1) ?? "{}") : {};
    }
    case "optimize": {
      if (params.listBenchmarks) {
        const { benchmarks } = await import("../../public/optimization-benchmarks.js");
        return { benchmarks: [...benchmarks.keys()] };
      }
      const target = String(params.target || params.id || "director");
      const jobs = Math.max(1, Math.min(8, Number(params.jobs ?? 2) || 2));
      const { lines } = await invokeAdvancedCli("optimize", [target, "--jobs", String(jobs)]);
      return lines.length ? JSON.parse(lines.at(-1) ?? "{}") : {};
    }
    case "calibrate": {
      const mode = String(params.mode || params.target || "benchmark");
      if (!["benchmark", "calibrated-enterprise"].includes(mode)) {
        throw validationStudyError("Programmatic calibrate supports 'benchmark' or 'calibrated-enterprise'.");
      }
      const args = mode === "calibrated-enterprise" ? [mode, "--aggregate"] : [mode];
      const { lines } = await invokeAdvancedCli("calibrate", args);
      return JSON.parse(lines.join("\n") || "{}");
    }
    case "pilot": {
      const pilotMod = await import("../../scripts/empirical/pilot.mjs");
      const designMod = await import("../../scripts/empirical/pilot-design.mjs");
      const action = String(params.action || "example");
      if (action === "audit") return designMod.audit();
      if (action === "catalog") return designMod.catalog;
      if (action === "validate") return pilotMod.validation();
      return pilotMod.example(params.design ? String(params.design) : "cluster", params.scenario ? String(params.scenario) : "benefit");
    }
    case "research": {
      const action = String(params.action || "example");
      if (action === "example") {
        const { defaults } = await import("../../public/research/design.js");
        return defaults;
      }
      if (action === "run") {
        const jobs = Math.max(1, Math.min(8, Number(params.jobs ?? 2) || 2));
        const { lines } = await invokeAdvancedCli("research", ["run", "--jobs", String(jobs)]);
        return lines.length ? JSON.parse(lines.at(-1) ?? "{}") : {};
      }
      throw validationStudyError("Programmatic research supports action 'example' or 'run'.");
    }
    case "twin": {
      const twinMod = await import("../../scripts/empirical/twin-cli.mjs");
      const action = String(params.action || "demo");
      if (action === "benchmark") return twinMod.benchmark();
      if (action === "demo") return twinMod.demonstration();
      throw validationStudyError("Programmatic twin supports synthetic 'demo' or 'benchmark'.");
    }
    case "adequacy": {
      const panelMod = await import("../../scripts/empirical/adequacy-panel.mjs");
      return panelMod.demonstration();
    }
    case "reconstruct": {
      const reconMod = await import("../../scripts/empirical/reconstruction-study.mjs");
      const contMod = await import("../../scripts/empirical/continuation.mjs");
      const panel = reconMod.referencePanel();
      return contMod.development(panel);
    }
    case "predictive": {
      const predProto = await import("../../spec/empirical/predictive-protocol.json", { with: { type: "json" } });
      return { protocol: predProto.default, status: "ready", note: "Use CLI `repotown studies predictive development --out <outside-repo.json>` for full lock artifacts." };
    }
    case "intervene": {
      const reviewMod = await import("../../scripts/empirical/review-rollout.mjs");
      return reviewMod.freezeReviews();
    }
    default:
      throw validationStudyError(`Unsupported advanced operation: ${operation}`);
  }
}

export { executeTrialInWorker as defaultTrialRunner };
void validationStudyError;
