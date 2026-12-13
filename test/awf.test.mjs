import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { parseCLI, startPreview } from "../src/runtime/serve.mjs";

const cli = resolve(import.meta.dirname, "../src/runtime/serve.mjs");
const policy = resolve(import.meta.dirname, "../.repotown/awf.json");

test("--awf requires an isolated desktop policy and never falls back to serving locally", { skip: process.platform !== "linux" }, async t => {
  for (const flag of ["--hosted", "--room", "--multiplayer"])
    assert.throws(() => parseCLI(["--awf", flag]), /loopback/);
  const options = parseCLI(["--awf"]);
  assert.ok(!("help" in options));
  await assert.rejects(startPreview(options), /server CLI/);
  const cwd = await mkdtemp(join(tmpdir(), "awf-check-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const file = join(cwd, ".repotown", "awf.json");
  await mkdir(join(cwd, ".repotown"));
  const run = () => spawnSync(process.execPath, [cli, "--awf", "--port", "0"], {
    cwd, env: { PATH: cwd }, encoding: "utf8", timeout: 5000,
  });
  assert.match(run().stderr, /ENOENT.*\.repotown/);
  await symlink(policy, file);
  assert.match(run().stderr, /not a link/);
  await rm(file);
  await writeFile(file, "{invalid JSON}");
  assert.match(run().stderr, /spawn awf ENOENT/);
  await writeFile(join(cwd, "awf"), "#!/bin/sh\necho 'AWF rejected the policy' >&2\nexit 23\n", { mode: 0o755 });
  const failure = run();
  assert.equal(failure.status, 23);
  assert.match(failure.stderr, /AWF rejected the policy/);
  assert.equal(failure.stdout, "");
});

test("--awf delegates arbitrary policy to AWF and serves concurrent loopback requests", { skip: process.platform !== "linux", timeout: 30000 }, async t => {
  const cwd = await mkdtemp(join(tmpdir(), "awf-preview-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const dir = join(cwd, ".repotown");
  await mkdir(dir);
  const config = '{ "container": { "containerRuntime": "sbx" }, "futureOption": true }';
  await writeFile(join(dir, "awf.json"), config);
  // Stand in for the AWF CLI, then execute the actual guest entry point.
  await writeFile(join(cwd, "awf"), `#!/usr/bin/env node
const assert = require("node:assert/strict"), fs = require("node:fs");
const args = process.argv.slice(2), flag = name => args[args.indexOf(name) + 1];
assert.equal(flag("--config"), ${JSON.stringify(join(dir, "awf.json"))});
assert.equal(fs.readFileSync(flag("--config"), "utf8"), ${JSON.stringify(config)});
assert.equal(flag("--private-host-socket-dir"), ${JSON.stringify(dir)});
assert.equal(flag("--home"), process.env.HOME);
assert.equal(process.env.GITHUB_WORKSPACE, process.cwd());
assert.equal(process.env.AWF_CONFIG, undefined);
assert.equal(process.env.UNRELATED, undefined);
assert.ok(!args.includes("--mount"));
assert.ok(!fs.existsSync(".repotown/awf.json") && !fs.existsSync(".git"));
const [node, entry, ...rest] = args.slice(args.indexOf("--") + 1);
assert.equal(node, "node");
assert.ok(!rest.includes("--awf"));
console.log("workspace: " + process.cwd());
process.argv = [process.execPath, entry, ...rest];
import(entry);
`, { mode: 0o755 });
  const child = spawn(process.execPath, [cli, "--awf", "--port", "0", "--copilot-sdk"], {
    cwd, env: { PATH: `${cwd}:${process.env.PATH}`, REPO: "octo/demo", AWF_CONFIG: "ignored", UNRELATED: "private" },
  });
  const closed = once(child, "close");
  t.after(async () => { child.kill(); await closed; });
  let stderr = "", workspace, link;
  child.stderr.on("data", data => { stderr += data; });
  for await (const line of createInterface({ input: child.stdout })) {
    if (line.startsWith("workspace: ")) workspace = line.slice(11);
    if (line.startsWith("clover: ")) { link = new URL(line.slice(8)); break; }
  }
  assert.ok(link && workspace, stderr);
  assert.equal(link.hostname, "127.0.0.1");
  const idle = connect(Number(link.port), link.hostname);
  t.after(() => idle.destroy());
  await once(idle, "connect");
  const pages = await Promise.all(["/", "/engine/city.js", "/.repotown/awf.json"].map(path => fetch(new URL(path, link))));
  assert.deepEqual(pages.map(page => page.status), [200, 200, 404]);
  assert.match(await pages[0].text(), /repotown-clover/);
  const authorization = `Bearer ${new URLSearchParams(link.hash.slice(1)).get("clover")}`;
  const endpoint = new URL("/.repotown/clover", link);
  assert.equal((await fetch(endpoint, { headers: { authorization } })).status, 200);
  assert.equal((await fetch(endpoint, { headers: { authorization, forwarded: "for=127.0.0.1" } })).status, 403);
  const unavailable = await fetch(endpoint, { method: "POST", headers: { authorization, origin: link.origin, "content-type": "application/json" },
    body: JSON.stringify({ prompt: "Hello" }) });
  assert.equal(unavailable.status, 503);
  assert.match((await unavailable.json()).error, /AWF requires the Copilot gateway/);
  child.kill();
  await closed;
  assert.equal(existsSync(workspace), false);
});
