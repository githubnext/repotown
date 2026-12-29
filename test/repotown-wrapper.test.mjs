import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const WRAPPER = join(REPO_ROOT, "repotown");

test("repotown wrapper resolves relative and absolute symlinks in paths containing spaces and preserves caller cwd", {
  skip: process.platform === "win32",
}, t => {
  const workspace = mkdtempSync(join(tmpdir(), "repotown wrapper test "));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));

  const binDir = join(workspace, "nested dir with spaces", "bin");
  const hopDir = join(workspace, "hop dir");
  const callerCwd = join(workspace, "caller working dir");
  mkdirSync(binDir, { recursive: true });
  mkdirSync(hopDir, { recursive: true });
  mkdirSync(callerCwd, { recursive: true });

  // Chain: binDir/repotown (relative symlink) -> hopDir/repotown-link (absolute symlink) -> WRAPPER
  const hopLink = join(hopDir, "repotown-link");
  const cliLink = join(binDir, "repotown");
  symlinkSync(WRAPPER, hopLink);
  symlinkSync("../../hop dir/repotown-link", cliLink);

  const run = spawnSync(cliLink, ["doctor", "--json"], {
    cwd: callerCwd,
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.repoRoot, REPO_ROOT);
  assert.equal(report.cwd, callerCwd);
  assert.doesNotMatch(run.stdout, /^>\s/m, "stdout has no npm banner noise");
});

test("repotown wrapper preserves quoted arguments with spaces, special characters, stdout purity, and exit codes", {
  skip: process.platform === "win32",
}, t => {
  const workspace = mkdtempSync(join(tmpdir(), "repotown-args-"));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));

  const outFile = join(workspace, "output file with spaces.json");
  const ok = spawnSync(WRAPPER, ["studies", "search", "shared capacity", "--json", "--out", outFile], {
    cwd: workspace,
    encoding: "utf8",
  });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout, "", "with --out, stdout remains empty");

  const unknown = spawnSync(WRAPPER, ["studies", "nonexistent-subcommand", "--json"], {
    cwd: workspace,
    encoding: "utf8",
  });
  assert.equal(unknown.status, 2);
  assert.equal(unknown.stdout, "", "errors never pollute stdout in --json mode");
  const parsedErr = JSON.parse(unknown.stderr);
  assert.equal(parsedErr.ok, false);
  assert.equal(parsedErr.error.code, "ERR_USAGE");
});

test("repotown wrapper checks package.json Node version requirements and rejects incompatible REPOTOWN_NODE", {
  skip: process.platform === "win32",
}, t => {
  const workspace = mkdtempSync(join(tmpdir(), "repotown-node-check-"));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));

  const fakeOldNode = join(workspace, "fake-old-node");
  writeFileSync(fakeOldNode, "#!/usr/bin/env bash\necho v26.13.1\n");
  chmodSync(fakeOldNode, 0o755);

  const rejected = spawnSync(WRAPPER, ["version"], {
    env: { ...process.env, REPOTOWN_NODE: fakeOldNode },
    encoding: "utf8",
  });
  assert.equal(rejected.status, 78);
  assert.equal(rejected.stdout, "");
  assert.match(rejected.stderr, /does not satisfy >=26\.15\.1/);

  const missing = spawnSync(WRAPPER, ["version"], {
    env: { ...process.env, REPOTOWN_NODE: resolve(workspace, "does-not-exist") },
    encoding: "utf8",
  });
  assert.equal(missing.status, 78);
  assert.match(missing.stderr, /not a runnable Node\.js binary/);
});

test("repotown wrapper forwards stdin and termination signals cleanly through exec", {
  skip: process.platform === "win32",
}, async () => {
  // Exercise `repotown mcp` over stdio, verify JSON-RPC response, and verify SIGTERM terminates cleanly.
  const child = spawn(WRAPPER, ["mcp"], { stdio: ["pipe", "pipe", "pipe"] });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", chunk => { stderr += chunk; });
  const linePromise = new Promise((resolveLine, reject) => {
    let buffer = "";
    let settled = false;
    const onExit = (code, signal) => {
      if (!settled) {
        settled = true;
        reject(new Error(`repotown mcp exited before replying (code=${code}, signal=${signal}): ${stderr.trim()}`));
      }
    };
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", chunk => {
      buffer += chunk;
      const nl = buffer.indexOf("\n");
      if (nl >= 0 && !settled) {
        settled = true;
        child.off("exit", onExit);
        resolveLine(buffer.slice(0, nl));
      }
    });
    child.once("error", reject);
    child.once("exit", onExit);
  });

  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" })}\n`);
  const line = await linePromise;
  assert.deepEqual(JSON.parse(line), { jsonrpc: "2.0", id: 1, result: {} });

  const exited = new Promise(resolveExit => {
    child.once("exit", (code, signal) => resolveExit({ code, signal }));
  });
  child.kill("SIGTERM");
  const { signal } = await exited;
  assert.equal(signal, "SIGTERM");
});
