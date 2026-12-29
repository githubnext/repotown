#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isMain } from "../is-main.mjs";
import { CliError, commandSchema, emitOutput, executeCli, EXIT_CODES, renderHelp } from "./registry.mjs";

const DEFAULT_ROOT = fileURLToPath(new URL("../../", import.meta.url));

function parseSemver(raw) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(raw).trim());
  return match ? match.slice(1).map(Number) : null;
}

function compareSemver(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

export function satisfiesNodeRange(version, range = ">=26.15.1") {
  const ver = parseSemver(version);
  if (!ver) return false;
  const minMatch = />=\s*(\d+\.\d+\.\d+)/.exec(range);
  if (minMatch && compareSemver(ver, parseSemver(minMatch[1])) < 0) return false;
  const maxMatch = /<\s*(\d+(?:\.\d+\.\d+)?)/.exec(range);
  if (maxMatch) {
    const rawMax = maxMatch[1].includes(".") ? maxMatch[1] : `${maxMatch[1]}.0.0`;
    if (compareSemver(ver, parseSemver(rawMax)) >= 0) return false;
  }
  return true;
}

export function readVersionInfo(repoRoot = DEFAULT_ROOT) {
  const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
  let commit = null;
  if (existsSync(join(repoRoot, ".git"))) {
    const git = spawnSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8" });
    if (git.status === 0 && /^[0-9a-f]{40}$/.test(git.stdout.trim())) commit = git.stdout.trim();
  }
  let release = null;
  const cityPath = join(repoRoot, "public/engine/city.js");
  if (existsSync(cityPath)) {
    const match = /const RELEASE = (\{[^n]*?\}); \/\/ repotown-release/.exec(readFileSync(cityPath, "utf8"));
    if (match) {
      try { release = JSON.parse(match[1]); } catch {}
    }
  }
  return {
    name: pkg.name ?? "repotown",
    version: release?.tag?.replace(/^v/, "") ?? pkg.version ?? "0.6.0",
    release: release?.tag ?? null,
    commit,
    node: process.version,
    requiredNode: pkg.engines?.node ?? ">=26.15.1",
    platform: process.platform,
    arch: process.arch,
  };
}

export function inspectEnvironment(repoRoot = DEFAULT_ROOT, cwd = process.cwd()) {
  const info = readVersionInfo(repoRoot);
  const nodeOk = satisfiesNodeRange(process.version, info.requiredNode);
  const engineBuilt = existsSync(join(repoRoot, "public/engine/city.js")) &&
    existsSync(join(repoRoot, "public/engine/modules/index.js"));
  const studiesCatalogPresent = existsSync(join(repoRoot, "public/studies.json"));
  const localStudiesDir = resolve(cwd, ".repotown/studies");
  const localRunsDir = resolve(cwd, ".repotown/runs");
  let ghAvailable = false;
  try {
    const gh = spawnSync("gh", ["--version"], { encoding: "utf8", timeout: 3000 });
    ghAvailable = gh.status === 0;
  } catch {}
  const checks = [
    {
      id: "node",
      ok: nodeOk,
      required: true,
      summary: `Node.js ${process.version} (requires ${info.requiredNode})`,
    },
    {
      id: "studies-catalog",
      ok: studiesCatalogPresent,
      required: true,
      summary: studiesCatalogPresent ? "Studies catalog found (public/studies.json)" : "Missing public/studies.json",
    },
    {
      id: "engine-build",
      ok: engineBuilt,
      required: false,
      summary: engineBuilt
        ? "Engine modules built (public/engine/city.js)"
        : "Engine modules not built yet (run 'npm run build' before running engine-backed studies)",
    },
    {
      id: "parallelism",
      ok: availableParallelism() >= 1,
      required: true,
      summary: `${availableParallelism()} worker thread(s) available`,
    },
    {
      id: "gh-cli",
      ok: ghAvailable,
      required: false,
      summary: ghAvailable ? "GitHub CLI available (optional)" : "GitHub CLI not found (optional for offline studies)",
    },
  ];
  const ok = checks.every(check => !check.required || check.ok);
  return {
    ok,
    ...info,
    repoRoot,
    cwd,
    paths: {
      studiesRegistry: localStudiesDir,
      runsStore: localRunsDir,
    },
    checks,
  };
}

export async function buildRootCommand() {
  const { studiesCommand } = await import("./studies-cli.mjs");
  const { mcpCommand } = await import("./mcp-cli.mjs");

  /** @type {import("./registry.mjs").CommandSpec} */
  const root = {
    name: "repotown",
    summary: "Unified command-line interface for RepoTown research, simulation, and operations",
    examples: [
      "repotown --help",
      "repotown version",
      "repotown doctor",
      "repotown studies list",
      "repotown studies describe campaign-portfolio",
      "repotown studies run campaign-portfolio --jobs 4",
      "repotown mcp",
    ],
    options: {
      version: { type: "boolean", short: "V", description: "Print RepoTown version information" },
    },
    async run({ values, repoRoot, stdout }) {
      if (values.version) {
        const info = readVersionInfo(repoRoot);
        await emitOutput(info, {
          values,
          stdout,
          formatText: v => `repotown ${v.version}${v.commit ? ` (${v.commit.slice(0, 7)})` : ""} · node ${v.node}`,
        });
        return;
      }
      if (values.json) {
        stdout.write(`${JSON.stringify(commandSchema(root), null, 2)}\n`);
        return;
      }
      stdout.write(renderHelp([root], root));
    },
    subcommands: [
      {
        name: "version",
        category: "Core",
        summary: "Show RepoTown, simulator commit, and Node.js runtime versions",
        examples: ["repotown version", "repotown version --json"],
        async run({ values, repoRoot, stdout }) {
          const info = readVersionInfo(repoRoot);
          await emitOutput(info, {
            values,
            stdout,
            formatText: v => `repotown ${v.version}${v.commit ? ` (${v.commit.slice(0, 7)})` : ""} · node ${v.node}`,
          });
        },
      },
      {
        name: "doctor",
        category: "Core",
        summary: "Verify runtime requirements, study catalog, build artifacts, and workspace paths",
        examples: ["repotown doctor", "repotown doctor --json"],
        async run({ values, cwd, repoRoot, stdout }) {
          const report = inspectEnvironment(repoRoot, cwd);
          await emitOutput(report, {
            values,
            stdout,
            formatText: r => [
              `RepoTown doctor: ${r.ok ? "OK" : "ISSUES FOUND"}`,
              `  Repository root: ${r.repoRoot}`,
              `  Working dir:     ${r.cwd}`,
              ...r.checks.map(c => `  [${c.ok ? "ok" : c.required ? "FAIL" : "warn"}] ${c.summary}`),
            ].join("\n"),
          });
          if (!report.ok) {
            throw new CliError("Environment check failed", {
              code: "ERR_DOCTOR",
              exitCode: EXIT_CODES.CONFIG,
              details: report.checks.filter(c => c.required && !c.ok),
            });
          }
        },
      },
      studiesCommand,
      mcpCommand,
      {
        name: "serve",
        category: "Operations",
        summary: "Start the local RepoTown preview server",
        passthrough: true,
        examples: ["repotown serve --port 0", "repotown serve --copilot-sdk"],
        async run({ rawArgs, repoRoot }) {
          const res = spawnSync(process.execPath, [join(repoRoot, "src/runtime/serve.mjs"), ...rawArgs], { stdio: "inherit" });
          if (res.status !== 0) process.exitCode = res.status ?? 1;
        },
      },
      {
        name: "diagnose",
        category: "Operations",
        summary: "Inspect, playtest, or record a running RepoTown instance",
        passthrough: true,
        examples: ["repotown diagnose --help"],
        async run({ rawArgs, repoRoot }) {
          const res = spawnSync(process.execPath, [join(repoRoot, "src/runtime/diagnose.mjs"), ...rawArgs], { stdio: "inherit" });
          if (res.status !== 0) process.exitCode = res.status ?? 1;
        },
      },
      {
        name: "build",
        category: "Operations",
        summary: "Build public/engine modules from src/engine sources",
        options: {
          check: { type: "boolean", description: "Verify public/engine is up to date without writing files" },
        },
        examples: ["repotown build", "repotown build --check"],
        async run({ values, repoRoot }) {
          const args = [join(repoRoot, "scripts/build.mjs"), ...(values.check ? ["--check"] : [])];
          const res = spawnSync(process.execPath, args, { stdio: "inherit" });
          if (res.status !== 0) throw new CliError("Build failed", { code: "ERR_BUILD", exitCode: res.status ?? 1 });
        },
      },
    ],
  };
  return root;
}

export async function runRepotownCli(argv = process.argv.slice(2), env = {}) {
  const root = await buildRootCommand();
  return executeCli(root, argv, env);
}

if (isMain(import.meta.url)) {
  const code = await runRepotownCli(process.argv.slice(2));
  if (code !== 0) process.exitCode = code;
}
