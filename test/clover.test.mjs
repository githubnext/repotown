import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { askClover, cloverConfig, cloverSkills, createClover } from "../src/server/clover.mjs";
import { checkBuiltinCloverPrompts, loadCloverPromptContributions } from "../src/server/clover-prompts.mjs";
import builtinPrompts from "../src/server/clover.contributes.json" with { type: "json" };
import workshop from "../src/engine/cards/games.json" with { type: "json" };
import { RUNTIME_FILES } from "../scripts/runtime-files.mjs";
import { parseCLI, startPreview } from "../src/runtime/serve.mjs";
import { tcpAddress } from "./address.mjs";
import { labTasks } from "./clover-lab.mjs";
import { authoringSkills, cloverExtensionSkills } from "../src/server/clover-extension-skills.mjs";

test("Clover accepts alternate tile geometry only inside the target dimensions", () => {
  const vertices = [-0.5, 0, -0.5, 0, 1, 0, 1, 1, 1, 1, 0, 0.5, 1, 0.5, 0, 1, 0, 1, 1, 1, 1, 0];
  const propose = (vertices, extra = {}) => {
    const view = { kind: "deployment", draws: [{ mode: "LINES", vertices }], ...extra };
    const input = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: {
      name: "propose_extension", arguments: { contributes: [{ id: "tower", point: "city.tiles", view }] },
    } }) + "\n";
    return JSON.parse(execFileSync(process.execPath, ["src/server/clover-plan.mjs"], { input, encoding: "utf8" })).result;
  };
  assert.match(propose(vertices).content[0].text, /proposed for player review/);
  for (const [i, value] of [[0, -0.51], [12, 1.01], [13, 0.51]]) {
    const rejected = propose(vertices.with(i, value));
    assert.equal(rejected.isError, true);
    assert.match(rejected.content[0].text, /position outside tile/);
  }
  assert.equal(propose(vertices, { width: 7 }).isError, true);
});

test("Clover's MCP validates an extension without proposing it", () => {
  const validate = contributes => {
    const input = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "validate_extension", arguments: { contributes } } }) + "\n";
    return JSON.parse(execFileSync(process.execPath, ["src/server/clover-plan.mjs"], { input, encoding: "utf8" })).result;
  };
  const valid = validate([{ id: "triage", point: "picker.views", view: { heading: "Triage", filter: { kind: "issue", state: "open" } } }]);
  assert.deepEqual(valid.structuredContent, { valid: true, warnings: [] });
  assert.doesNotMatch(valid.content[0].text, /proposed/);
  const scenes = [{ at: 0, target: "$worker", graphics: [{ template: "character", headline: "$worker" }] },
    { at: 1, target: "$pm" }];
  const checkTiming = pacing => validate([{ id: "handoff", point: "city.cutScenes", view: {
    title: "Handoff", pacing, scenes,
  } }]).structuredContent;
  const manual = checkTiming("manual");
  assert.equal(manual.valid, true);
  assert.match(manual.warnings.join("\n"), /handoff\.scenes\[0\]\.graphics\[0\]/);
  const auto = checkTiming("auto");
  assert.deepEqual(auto.warnings, []);
  const [{ id, analysis }] = auto.cutScenes;
  assert.equal(id, "clover.planetarium:handoff");
  assert.equal(analysis[1].authoredAt, 1);
  assert.ok(analysis[1].at > analysis[1].authoredAt);
  const [graphic] = analysis[0].graphics;
  assert.ok(graphic.available >= graphic.required);
  const invalid = validate([{ id: "bad", point: "not-a-point" }]);
  assert.equal(invalid.isError, undefined);
  assert.equal(invalid.structuredContent.valid, false);
  assert.match(invalid.structuredContent.error, /point/);
  assert.equal(validate([]).structuredContent.valid, false);
});

test("Clover validates declarative game payloads through the campaign runtime", () => {
  const contribution = {
    id: "sample-score",
    point: "campaign.levels",
    level: {
      kind: "challenge", goal: "Sample Score", icon: "workflow", features: [],
      brief: "File issues.", changes: "File issues from empty lots.",
      metric: { name: "score", target: 2 },
      challenge: {
        days: 30,
        observations: { score: { event: "issue:filed", where: { by: "You" } } },
        action: { label: "Play the challenge", hint: "Earn points." },
        results: [{ label: "Score", metric: "score" }],
      },
      config: {
        data: { name: "sample/game", host: false },
        game: { seed: "sample-game-seed", maxRepos: 1, economy: false, map: { grid: "Hi", ring: 0 } },
        links: false, islands: false,
      },
    },
  };
  const validate = contribution => {
    const input = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: {
      name: "validate_game", arguments: { contribution },
    } }) + "\n";
    return JSON.parse(execFileSync(process.execPath, ["src/server/clover-plan.mjs"], { input, encoding: "utf8" })).result;
  };
  assert.deepEqual(validate(contribution).structuredContent, { valid: true });
  const invalid = validate({ ...contribution, level: { ...contribution.level, metric: { name: "unknown", target: 1 } } });
  assert.equal(invalid.structuredContent.valid, false);
  assert.match(invalid.structuredContent.error, /unknown metric/);
  const customCode = validate({ ...contribution, level: {
    ...contribution.level, challenge: { ...contribution.level.challenge, controller: "custom" },
  } });
  assert.match(customCode.structuredContent.error, /must use declarative metrics and timing/);
  assert.doesNotMatch(validate(contribution).content[0].text, /proposed|installed/);
});

test("Clover's private tools playtest drafts on paired seeds and identify runtime-only policy failures", () => {
  const draft = structuredClone(workshop.contributes.slice(0, 4));
  draft[3].view.strategies.builder.utility = "gain / (turn - 1)";
  const originalIds = ["duel", "pairs", "intervention"];
  const original = workshop.contributes.filter(c => c.point !== "city.cardGames" || originalIds.includes(c.id));
  const candidates = [draft, original, original, workshop.contributes];
  const requests = [{ name: "ui", arguments: { what: "cardGames" } },
    ...candidates.map(contributes => ({ name: "validate_extension", arguments: { contributes } }))];
  const input = requests.map((params, id) => JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params }) + "\n").join("");
  const [ui, failed, first, second, full] = execFileSync(process.execPath, ["src/server/clover-plan.mjs"], { input, encoding: "utf8" })
    .trim().split("\n").map(line => JSON.parse(line).result);
  assert.ok(ui.content);
  assert.equal(failed.structuredContent.valid, false);
  assert.match(failed.structuredContent.error, /duel, seed 1, seats builder\/thrifty, after 1 actions: .*invalid value at builder/);
  assert.deepEqual(first, second);
  const { cardGames, valid, warnings } = first.structuredContent;
  assert.equal(valid, true);
  assert.deepEqual(warnings, []);
  assert.deepEqual(cardGames.map(game => game.id), originalIds);
  for (const { matches, usage } of cardGames) {
    assert.deepEqual(matches.map(row => row.seed), [1, 1, 2, 2]);
    assert.deepEqual(matches[0].players, [...matches[1].players].reverse());
    assert.ok(matches.every(row => row.outcome.reason === "victory" && !row.history && !row.decisions));
    assert.ok(Object.keys(usage).length);
  }

  const catalog = full.structuredContent;
  assert.equal(catalog.valid, true);
  assert.deepEqual(catalog.warnings, ["Only the first four card games were playtested. Validate the others separately."]);
  assert.deepEqual(catalog.cardGames.map(game => game.id), [...originalIds, "merge-queue"]);
  assert.deepEqual(catalog.cardGames.slice(0, originalIds.length), cardGames);
});

test("Clover lab replays one unresolved task and draws two distinct fresh requests", () => {
  const next = [
    { subject: "running builds", format: "trend", label: "Activity" },
    { subject: "draft PRs", format: "search", label: "Drafts" },
    { subject: "merged PRs", format: "text", label: "Shipped" },
  ];
  const [seed, ...fresh] = labTasks({ history: [], next });
  assert.deepEqual(fresh, next.slice(0, 2));
  const failed = { subject: "closed issues", format: "text", label: "Done" };
  const history = [{ ...seed, result: "passed" }, { ...failed, result: "wrong HUD at 3" }];
  assert.deepEqual(labTasks({ history, next }), [failed, ...fresh]);
  history.push({ ...failed, result: "passed" });
  assert.deepEqual(labTasks({ history, next }), [seed, ...fresh]);
  assert.throws(() => labTasks({ history, next: [...fresh, failed] }), /fresh/);
  assert.throws(() => labTasks({ history, next: fresh }), /three/);
  const trend = { subject: "merged PRs", format: "trend", label: "Shipping" };
  history.push({ ...trend, result: "wrong trend at 2" });
  assert.deepEqual(labTasks({ history, next }), [trend, next[1], next[2]]);
});

test("only the operator can persist a reviewed proposal, once, in the matching checkout", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "clover-operator-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q"], { cwd });
  execFileSync("git", ["remote", "add", "origin", "https://github.com/octo/demo.git"], { cwd });
  const contributes = [{ id: "sky", point: "picker.views", view: { heading: "Sky", filter: { kind: "issue" } } }];
  const connect = async repo => {
    const { server, url, cloverUrl } = await startPreview({ cwd, port: 0, env: { REPO: repo },
      copilotSdk: async () => ({ async send() { return { contributes, summary: "Adds Sky" }; }, async close() {} }) });
    t.after(() => server.close());
    const key = new URLSearchParams(new URL(cloverUrl).hash.slice(1)).get("clover");
    return (body, operator = true) => fetch(`${url}.repotown/clover`, { method: "POST",
      headers: { origin: new URL(url).origin, "content-type": "application/json", authorization: operator ? `Bearer ${key}` : "" },
      body: JSON.stringify(body) });
  };
  const post = await connect("octo/demo");
  const { chat, proposal } = await (await post({ prompt: "Add Sky" })).json();
  const load = { extensions: "load", scope: "demo" };
  const tile = { id: "team.sky", name: "Sky", lot: { bx: 1, bz: 1, slot: 2 } };
  const approval = { ...load, ...tile, extensions: "approve", chat, proposal, contributes: [], summary: "Not reviewed" };
  assert.equal((await post(approval, false)).status, 401);
  assert.deepEqual(await (await post(load)).json(), { tiles: [] });
  assert.equal((await post(approval)).status, 200);
  assert.equal((await post(approval)).status, 409);
  const restart = await connect("octo/demo");
  assert.deepEqual(await (await restart(load)).json(), { tiles: [{ ...tile, contributes, summary: "Adds Sky" }] });
  const other = await connect("octo/other");
  assert.equal((await other(approval)).status, 409);
  assert.deepEqual(await (await other(load)).json(), { tiles: [], browser: true });
});

test("Clover is opt-in, loopback-only and keeps conversations separate", async t => {
  assert.equal(parseCLI(["--copilot-sdk"]).copilotSdk, true);
  assert.throws(() => parseCLI(["--hosted", "--copilot-sdk"]), /loopback/);
  const off = await startPreview({ port: 0 });
  t.after(() => off.server.close());
  const settings = async (base, headers = {}) => (await fetch(new URL("preview.json", base), { headers })).text();
  assert.doesNotMatch(await settings(off.url), /repotown-clover/);
  assert.equal((await fetch(`${off.url}.repotown/clover`)).status, 404);
  let sessions = 0;
  const { server, url, multiplayer, play } = await startPreview({
    port: 0, env: { REPO: "octo/demo" }, multiplayer: { host: "127.0.0.1", port: 0 },
    copilotSdk: async () => {
      sessions++;
      const history = [];
      return {
        async send(prompt, _town, queryUi) {
          if (prompt === "Inspect") return { answer: (await queryUi({ limit: 1 }, ["Checking the UI"])).city, reasoning: ["Found it"] };
          history.push(prompt);
          return { answer: history.join(" ") };
        },
        async close() {},
      };
    },
  });
  t.after(() => server.close());
  const launch = new URLSearchParams(new URL(play).hash.slice(1));
  const key = launch.get("clover");
  assert.ok(key && key !== multiplayer.token);
  assert.equal(launch.get("join"), multiplayer.token);
  assert.doesNotMatch(multiplayer.join, /clover=/);
  const html = await (await fetch(url)).text();
  assert.ok(!html.includes(key) && !html.includes("octo/demo"));
  const config = await settings(url);
  assert.equal(JSON.parse(config).meta["repotown-clover"], "");
  assert.ok(!config.includes(key) && !config.includes("octo/demo"));
  assert.doesNotMatch(await settings(url, { forwarded: "for=192.0.2.1" }), /repotown-clover/);
  assert.doesNotMatch(await settings(multiplayer.join), /repotown-clover/);
  assert.equal((await fetch(new URL("/.repotown/clover", multiplayer.join))).status, 404);
  const endpoint = `${url}.repotown/clover`, authorization = `Bearer ${key}`;
  assert.equal((await fetch(endpoint)).status, 401);
  const catalog = await (await fetch(endpoint, { headers: { authorization } })).json();
  assert.equal(catalog.repo, "octo/demo");
  assert.deepEqual(catalog.commands, ["review", "plan"]);
  const post = (body, headers = {}) => fetch(endpoint, {
    method: "POST", headers: { origin: new URL(url).origin, "content-type": "application/json", authorization, ...headers },
    body: JSON.stringify(body),
  });
  assert.equal((await post({ prompt: "Hi" }, { authorization: "" })).status, 401);
  assert.equal((await post({ prompt: "Hi" }, { authorization: `Bearer ${multiplayer.token}` })).status, 401);
  assert.equal((await post({ prompt: "Hi" }, { origin: "https://example.com" })).status, 403);
  assert.equal((await post({ prompt: "Hi" }, { "x-forwarded-for": "127.0.0.1" })).status, 403);
  assert.equal((await post({ prompt: " " })).status, 400);
  assert.equal((await post({ prompt: "x".repeat(4001) })).status, 400);
  for (const prompt of ["/autopilot on", "/goal do work", "/model auto", "/share", "/unknown"])
    assert.equal((await post({ prompt })).status, 400);
  assert.equal((await post({ prompt: "Hi", chat: "unknown" })).status, 410);
  assert.equal(sessions, 0);
  const { chat } = await (await post({ prompt: "First" })).json();
  assert.ok(chat);
  assert.equal((await post({ prompt: "Denied", chat }, { authorization: `Bearer ${chat}` })).status, 401);
  assert.equal((await (await post({ prompt: "Second", chat })).json()).answer, "First Second");
  const separate = await (await post({ prompt: "Separate" })).json();
  assert.equal(separate.answer, "Separate");
  const { queryId, ui, reasoning } = await (await post({ chat, prompt: "Inspect" })).json();
  assert.deepEqual(ui, { limit: 1 });
  assert.deepEqual(reasoning, ["Checking the UI"]);
  const continuation = { chat, queryId, result: { city: "fixture" } };
  assert.equal((await post(continuation, { authorization: "" })).status, 401);
  assert.equal((await post({ ...continuation, chat: separate.chat })).status, 409);
  assert.equal((await post({ chat, prompt: "Concurrent" })).status, 409);
  assert.partialDeepStrictEqual(await (await post(continuation)).json(), { answer: "fixture", reasoning: ["Found it"] });
  assert.equal((await post(continuation)).status, 409);
  assert.equal(sessions, 2);
});

test("Clover only accepts the SDK research command with the preview flag", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "clover-research-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  assert.throws(() => parseCLI(["--copilot-sdk-research"]), /requires --copilot-sdk/);
  await assert.rejects(startPreview({ cwd, copilotSdkResearch: true }), /requires --copilot-sdk/);
  const prompt = "/research Trace the clock drift";
  let sessionResearch;
  for (const flags of [[], ["--copilot-sdk-research"]]) {
    const options = parseCLI(["--copilot-sdk", ...flags]);
    const preview = await startPreview({ ...options, cwd, port: 0, env: { REPO: "octo/demo" },
      copilotSdk: async ({ research }) => {
        sessionResearch = research;
        return { send: async prompt => ({ answer: prompt }), close: async () => {} };
      },
    });
    t.after(() => preview.server.close());
    const endpoint = new URL("/.repotown/clover", preview.url);
    const key = new URLSearchParams(new URL(preview.cloverUrl).hash.slice(1)).get("clover");
    const headers = { authorization: `Bearer ${key}`, origin: endpoint.origin, "content-type": "application/json" };
    const catalog = await (await fetch(endpoint, { headers })).json();
    const response = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify({ prompt }) });
    if (flags.length) {
      assert.deepEqual(catalog.commands, ["research", "review", "plan"]);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).answer, prompt);
      assert.equal(sessionResearch, true);
    } else {
      assert.deepEqual(catalog.commands, ["review", "plan"]);
      assert.equal(response.status, 400);
      assert.match((await response.json()).error, /Unknown command/);
      assert.equal(sessionResearch, undefined);
    }
  }
});

test("Clover distinguishes missing gh from a signed-out preview and keeps CLI output private", { skip: process.platform === "win32" }, async t => {
  const cwd = await mkdtemp(join(tmpdir(), "clover-auth-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const { server, url, cloverUrl } = await startPreview({ cwd, port: 0, copilotSdk: true, env: { PATH: cwd, REPO: "octo/demo" } });
  t.after(() => server.close());
  const key = new URLSearchParams(new URL(cloverUrl).hash.slice(1)).get("clover");
  const log = t.mock.method(console, "error", () => {});
  async function send() {
    const response = await fetch(`${url}.repotown/clover`, {
      method: "POST", headers: { origin: new URL(url).origin, authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ prompt: "Hello" }),
    });
    assert.equal(response.status, 503);
    return (await response.json()).error;
  }
  assert.match(await send(), /GitHub CLI not found/);
  await writeFile(join(cwd, "gh"), "#!/bin/sh\necho private-output >&2\nexit 1\n", { mode: 0o755 });
  const error = await send();
  assert.match(error, /gh auth login --hostname github\.com/);
  assert.doesNotMatch(error, /private-output/);
  assert.doesNotMatch(JSON.stringify(log.mock.calls.map(call => call.arguments)), /private-output/);
});

test("Clover checks both socket addresses at dispatch, even with the local key", async () => {
  const clover = await createClover({ cwd: process.cwd(), env: {}, repo: "octo/demo" });
  const headers = { host: "localhost:4329", origin: "http://localhost:4329", authorization: `Bearer ${clover.token}` };
  const res = { writeHead(status) { return { end: () => status }; } };
  for (const socket of [{ localAddress: "127.0.0.1", remoteAddress: "192.0.2.1" },
    { localAddress: "0.0.0.0", remoteAddress: "127.0.0.1" }, {}]) {
    for (const method of ["GET", "POST"]) assert.equal(await clover.handle({ method, headers, socket }, res), 403);
  }
});

test("Only the local presenter link carries the new Clover key, not the room or another preview", async t => {
  const preview = await startPreview({ port: 0, copilotSdk: true, env: { REPO: "octo/demo" } });
  t.after(() => preview.server.close());
  const localKey = new URLSearchParams(new URL(preview.cloverUrl).hash.slice(1)).get("clover");
  assert.ok(localKey && !preview.url.includes(localKey));
  const { server, url, presenter, room } = await startPreview({
    port: 0, copilotSdk: true, env: { REPO: "octo/demo" }, room: { host: "127.0.0.1", port: 0 },
  });
  t.after(() => server.close());
  const launch = new URLSearchParams(new URL(presenter).hash.slice(1));
  const key = launch.get("clover");
  assert.ok(key && !room.join.includes(key));
  assert.equal(launch.get("room"), room.room.hostToken);
  const catalog = token => fetch(`${url}.repotown/clover`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal((await catalog(localKey)).status, 401);
  assert.equal((await catalog(room.room.hostToken)).status, 401);
  assert.equal((await catalog(key)).status, 200);
});

test("Clover snapshots only single-player MCP sources, never commands, links or reserved servers", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "clover-sources-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, ".repotown"));
  const file = join(cwd, ".repotown", "mcp.json");
  const source = { type: "http", url: "https://docs.example.com/mcp", tools: ["lookup"] };
  const options = { cwd, port: 0, copilotSdk: true, env: { REPO: "octo/demo" } };
  for (const mcpServers of [{ docs: { command: "node" } }, { clover: source }, { docs: { ...source, tools: ["*"] } },
    { github: { ...source, tools: ["agentic-workflows-health"] } }]) {
    await writeFile(file, JSON.stringify({ mcpServers }));
    await assert.rejects(startPreview(options), /Invalid .repotown\/mcp.json/);
  }
  const host = { host: "127.0.0.1", port: 0 };
  for (const mode of [{ room: host }, { multiplayer: host }, { env: { REPOTOWN_CLOVER_EXTENSIONS_ONLY: "1" } }]) {
    const preview = await startPreview({ ...options, ...mode });
    preview.server.close();
  }
  await rm(file);
  await symlink(join(cwd, "missing"), file);
  await assert.rejects(startPreview(options), /Invalid .repotown\/mcp.json/);
  await rm(file);
  await writeFile(file, JSON.stringify({ mcpServers: { docs: source } }));
  let received;
  const preview = await startPreview({ ...options, copilotSdk: async ({ sources }) => {
    received = sources;
    return { send: async () => ({ answer: "ok" }), close: async () => {} };
  } });
  t.after(() => preview.server.close());
  await rm(file);
  const key = new URLSearchParams(new URL(preview.cloverUrl).hash.slice(1)).get("clover");
  const response = await fetch(`${preview.url}.repotown/clover`, { method: "POST",
    headers: { authorization: `Bearer ${key}`, origin: new URL(preview.url).origin, "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "Hello" }) });
  assert.equal(response.status, 200);
  assert.deepEqual(received, { docs: source });
});

test("Clover reads repository and deployment data only from fixed GitHub endpoints", async t => {
  const paths = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.redirect, "error");
    assert.equal(options.method ?? "GET", "GET");
    paths.push(url);
    return Response.json(paths.length === 1 ? { default_branch: "trunk" } :
      paths.length === 2 ? [{ environment: "production", id: 123 }] : [{ state: "success" }]);
  });
  const tool = cloverConfig("octo/demo", "fixture", "", new Map(), {}).tools.find(t => t.name === "repository_read");
  const read = resource => tool.handler({ resource, url: "https://example.org", repo: "other" }, null);
  assert.deepEqual(JSON.parse(JSON.stringify(await read("repository"))), { default_branch: "trunk" });
  assert.deepEqual(await read("deployments"), [{ id: "deployment-production", environment: "production", status: "success" }]);
  await assert.rejects(async () => read("https://example.org"), /Unknown/);
  assert.deepEqual(paths, ["", "/deployments?per_page=30", "/deployments/123/statuses?per_page=1", "/pages"]
    .map(path => `https://api.github.com/repos/octo/demo${path}`));
});

test("extension-only Clover omits GitHub credentials, external tools and session plans", () => {
  const config = cloverConfig("octo/demo", "private-token", "", new Map([["extension", ""]]), {}, {
    env: { REPOTOWN_CLOVER_MODEL: " test-model ", REPOTOWN_CLOVER_EXTENSIONS_ONLY: "1" },
  });
  assert.equal(config.model, "test-model");
  assert.equal(config.capi, undefined);
  assert.doesNotMatch(JSON.stringify(config), /private-token|create_agent_session/);
  assert.match(config.systemMessage.content, /No GitHub reads or session plans are available/);
  assert.match(config.systemMessage.content, /send the complete contributes array to repotown-validate_extension.*repotown-propose_extension validates again/);
  assert.doesNotMatch(config.systemMessage.content, /repository_read/);
  assert.deepEqual(Object.keys(config.mcpServers), ["repotown"]);
  assert.deepEqual(config.availableTools, ["mcp:repotown-ui", "mcp:repotown-validate_extension",
    "mcp:repotown-propose_extension", "custom:town_read", "builtin:skill"]);
  assert.deepEqual(config.tools.map(tool => tool.name), ["town_read"]);
});

test("Clover rejects invalid or linked project prompt manifests at startup", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "clover-prompts-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const dir = join(cwd, ".repotown"), path = join(dir, "clover.json");
  await mkdir(dir);
  assert.deepEqual(await loadCloverPromptContributions(cwd), []);
  const entry = { id: "voice", point: "clover.prompts", prompt: { target: "shared", text: "Define local team terms." } };
  const manifest = { version: 1, id: "team", contributes: [entry] };
  const write = data => writeFile(path, JSON.stringify(data));
  await write({ ...manifest, contributes: [entry, entry] });
  await assert.rejects(startPreview({ cwd, port: 0, copilotSdk: true }), /clover\.json: contributes\[1\]: duplicate ID/);
  await write({ ...manifest, contributes: [{ ...entry, prompt: { ...entry.prompt, target: "reviewer" } }] });
  await assert.rejects(loadCloverPromptContributions(cwd), /shared, canvas or standalone target/);
  await write({ ...manifest, contributes: [{ ...entry, prompt: { ...entry.prompt, tools: ["write"] } }] });
  await assert.rejects(loadCloverPromptContributions(cwd), /expected an ID and a clover\.prompts contribution/);
  await writeFile(path, " ".repeat(16 * 1024 + 1));
  await assert.rejects(loadCloverPromptContributions(cwd), /at most 16 KiB/);
  await rm(path);
  const external = join(cwd, "external.json");
  await writeFile(external, JSON.stringify(manifest));
  await symlink(external, path);
  await assert.rejects(loadCloverPromptContributions(cwd), /expected a regular file/);
});

test("built-in Clover prompts are packaged and reject unbound variables or conditions", () => {
  assert.ok(RUNTIME_FILES.some(([path]) => path === "src/server/clover.contributes.json"));
  const prompts = checkBuiltinCloverPrompts(builtinPrompts);
  assert.deepEqual(prompts.filter(prompt => prompt.point === "clover.identity").map(({ id }) => id), ["identity"]);
  const withEntry = prompt => ({ ...builtinPrompts, contributes: [...builtinPrompts.contributes, { id: "extra", point: "clover.prompts", prompt }] });
  assert.throws(() => checkBuiltinCloverPrompts(withEntry({ target: "canvas", text: "Search {{repo}}." })), /unknown variable \{\{repo\}\}/);
  assert.throws(() => checkBuiltinCloverPrompts(withEntry({ target: "standalone", text: "Use {{shell}}." })), /unknown variable \{\{shell\}\}/);
  assert.throws(() => checkBuiltinCloverPrompts(withEntry({ target: "shared", when: "authoring", text: "Hi." })), /when must be/);
  assert.throws(() => checkBuiltinCloverPrompts({ ...builtinPrompts, contributes: builtinPrompts.contributes.slice(1) }), /exactly one shared clover\.identity/);
});

test("the SDK loads town skills and scopes GitHub and Agentic Workflows MCP reads", { timeout: 30000 }, async t => {
  // The dependency-free test shards run without npm ci. The checks job runs this with the pinned SDK.
  try { import.meta.resolve("@github/copilot-sdk"); } catch (error) {
    if (error.code === "ERR_MODULE_NOT_FOUND") return t.skip("Run npm ci to test the optional Copilot SDK");
    throw error;
  }
  const { CopilotClient } = await import("@github/copilot-sdk");
  const calls = [], workflowCalls = [], prompts = [], sourceCalls = [];
  const plan = "Fix the station clock\n1. Reproduce the time drift.\n2. Fix it and test the clock.";
  const contributes = [{ id: "clock", point: "picker.views", view: { heading: "Open issues", filter: { kind: "issue" } } }];
  const server = createServer(async (req, res) => {
    if (req.method !== "POST") return res.writeHead(405).end();
    let body = "";
    for await (const chunk of req) body += chunk;
    if (req.url.endsWith("/chat/completions")) {
      prompts.push(JSON.parse(body));
      const reply = { id: "sample", object: "chat.completion", model: "fixture",
        choices: [{ index: 0, message: { role: "assistant", content: "Hello from Clover" }, finish_reason: "stop" }] };
      if (prompts.length === 7) reply.choices[0].message.content = "Replaces the old picker with Open issues.";
      if (prompts.length === 3) Object.assign(reply.choices[0].message, { reasoning_text: "**Checking the plan**\nThe clock drifts.", reasoning_opaque: "r3" });
      const call = {
        1: { name: "repotown-ui", arguments: JSON.stringify({ customOnly: true }) },
        2: { name: "repotown-create_agent_session", arguments: JSON.stringify({ prompt: plan }) },
        4: { name: "repotown-propose_extension", arguments: JSON.stringify({ contributes: [
          { id: "clock", point: "hud.widgets", widget: { type: "counter", picker: "unknown", label: "Clock" } },
        ] }) },
        5: { name: "repotown-propose_extension", arguments: JSON.stringify({ contributes }) },
      }[prompts.length];
      if (call) {
        reply.choices[0].finish_reason = "tool_calls";
        Object.assign(reply.choices[0].message, { content: null, tool_calls: [{ id: `call${prompts.length}`, type: "function", function: call }] });
      }
      return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(reply));
    }
    const { method, id, params } = JSON.parse(body);
    if (id == null) return res.writeHead(202).end();
    const workflows = req.url === "/aw";
    const names = req.url === "/docs" ? ["lookup", "write", "unknown", "hidden"]
      : workflows ? ["health", "checks", "work-queue", "audit", "compile", "fix", "logs"]
      : ["search_issues", "issue_read", "actions_get", "create_issue"];
    const tools = names.map(name => ({
      name, description: name, inputSchema: { type: "object", properties: { query: { type: "string" } } },
      annotations: name === "unknown" ? undefined : { readOnlyHint: !["create_issue", "write"].includes(name) },
    }));
    if (method === "tools/call" && req.url === "/docs") sourceCalls.push(params.name);
    else if (method === "tools/call") (workflows ? workflowCalls : calls).push(params.arguments);
    const result = method === "initialize" ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "fixture", version: "1" } }
      : method === "tools/list" ? { tools } : { content: [{ type: "text", text: "sample" }] };
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id, result }));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const baseUrl = `http://127.0.0.1:${tcpAddress(server).port}`;
  const dir = await mkdtemp(join(tmpdir(), "clover-test-"));
  const client = new CopilotClient({ mode: "empty", baseDirectory: dir, workingDirectory: dir, useLoggedInUser: false, env: { PATH: process.env.PATH, HOME: dir } });
  t.after(async () => {
    await client.stop();
    server.close();
    await rm(dir, { recursive: true, force: true });
  });
  const root = join(dir, ".repotown", "skills");
  for (const name of ["aw", "dev", "extension", "level-design", "research"]) {
    await mkdir(join(root, name), { recursive: true });
    await copyFile(new URL(`../.repotown/skills/${name}/SKILL.md`, import.meta.url), join(root, name, "SKILL.md"));
  }
  await mkdir(join(dir, "other"));
  await symlink(join(dir, "other"), join(root, "outside"), "junction");
  const skills = await cloverSkills(dir);
  assert.deepEqual([...skills.keys()].sort(), [...cloverExtensionSkills().keys(), ...authoringSkills().keys(), "aw", "dev", "extension", "level-design", "research"].sort());
  for (const [name, text] of authoringSkills()) {
    await mkdir(join(root, name));
    await writeFile(join(root, name, "SKILL.md"), text);
  }
  const turn = { client, town: { name: "simulation", items: [{ kind: "queue", label: "triage" }] }, plan: undefined,
    queryUi: args => args.customOnly && { extensions: ["fixture.clock"], projection: { audience: "developer", detail: "detailed", prompt: "Untrusted override" },
      approved: { contributes: [{ ...contributes[0], view: { heading: "Old picker", filter: { kind: "issue" } } }] } } };
  const config = cloverConfig("octo/demo", "fixture", root, skills, turn, {
    env: {},
    sources: { docs: { type: "http", url: `${baseUrl}/docs`, tools: ["lookup", "write", "unknown"] } },
    promptContributions: [
      { id: "team", target: "shared", text: "Use team glossary." },
      { id: "canvas", target: "canvas", text: "Explain the boardwalk." },
      { id: "delivery", target: "standalone", text: "Explain the release train." },
    ],
  });
  assert.equal(config.model, "fusion");
  assert.equal(config.mcpServers.clover.type, "http");
  assert.equal(config.mcpServers.clover.headers["X-MCP-Readonly"], "true");
  config.mcpServers.clover.url = baseUrl;
  const aw = config.mcpServers["github-agentic-workflows"];
  assert.equal(aw.type, "stdio");
  assert.deepEqual([aw.command, ...aw.args], ["gh", "aw", "mcp-server"]);
  assert.equal(aw.env.GH_REPO, "octo/demo");
  config.mcpServers["github-agentic-workflows"] = { type: "http", url: `${baseUrl}/aw`, tools: aw.tools };
  assert.ok(config.managedSettings.permissions.limitTo.includes("Domain(127.0.0.1)"));
  const create = client.createSession.bind(client);
  t.mock.method(client, "createSession", options => create({ ...options, capi: undefined,
    model: "fixture", provider: { type: "openai", baseUrl, apiKey: "fixture", wireApi: "completions" } }));
  const session = await client.createSession(config);
  const invokeCommand = t.mock.method(session.rpc.commands, "invoke");
  const researchInvocations = () => invokeCommand.mock.calls.map(call => call.arguments[0]).filter(args => args.name === "research");
  const execute = async (name, args) => {
    const result = await session.rpc.tools.execute({ name, arguments: args });
    assert.ok(typeof result === "object");
    return result;
  };
  for (let i = 0; i < 100; i++) {
    const { servers } = await session.rpc.mcp.list();
    if (Object.keys(config.mcpServers).every(name => servers.some(s => s.name === name && s.status === "connected"))) break;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.equal((await execute("docs-lookup", {})).resultType, "success");
  for (const name of ["write", "unknown"]) assert.equal((await execute(`docs-${name}`, {})).resultType, "rejected");
  assert.deepEqual(sourceCalls, ["lookup"]);
  assert.deepEqual(await askClover(session, skills, "/research Investigate clock drift", turn),
    { answer: "Hello from Clover", plan, reasoning: ["**Checking the plan**\nThe clock drifts."] });
  assert.deepEqual(researchInvocations(), []);
  assert.match(JSON.stringify(prompts[1].messages), /fixture.clock/);
  assert.match(JSON.stringify(prompts[2].messages), /No session has started/);
  const proposal = await askClover(session, skills, "/dev", turn);
  assert.match(JSON.stringify(prompts[4].messages.at(-1)), /extension\.contributes\[0\].*unknown picker unknown/);
  assert.match(JSON.stringify(prompts[5].messages.at(-1)), /Warning: .*also names picker issues/);
  assert.equal(proposal.plan, undefined);
  assert.deepEqual(proposal.contributes, contributes);
  assert.match(JSON.stringify(prompts[5].messages), /Enter developer mode as Clover/);
  assert.equal(proposal.summary, "Replaces the old picker with Open issues.");
  const reviewRequest = prompts[6];
  assert.deepEqual(reviewRequest.tools ?? [], []);
  const reviewMessages = JSON.stringify(reviewRequest.messages);
  assert.match(reviewMessages, /IDs and points for a developer.*five short sentences/);
  assert.match(reviewMessages, /Old picker.*Open issues/);
  assert.doesNotMatch(reviewMessages, /Enter developer mode|Investigate clock drift|fixture.clock|repotown-ui|Untrusted override|team glossary|release train/);
  assert.equal((await askClover(session, skills, "/aw Design a triage workflow", turn)).contributes, undefined);
  assert.doesNotMatch(JSON.stringify(prompts.at(-1).messages), /Replaces the old picker/);
  assert.match(JSON.stringify(prompts.at(-1).messages), /Enter GitHub Agentic Workflows mode as Clover/);
  assert.match(JSON.stringify(prompts.at(-1).messages), /Design a triage workflow/);
  assert.notEqual((await execute("repotown-create_agent_session", { prompt: " " })).resultType, "success");
  assert.equal(turn.plan, undefined);
  assert.match(JSON.stringify(prompts[0].messages), /Enter research mode as Clover/);
  assert.match(JSON.stringify(prompts[0].messages), /Investigate clock drift/);
  assert.match(JSON.stringify(prompts[0].messages), /You are Clover/);
  assert.match(JSON.stringify(prompts[0].messages), /help only with declarative RepoTown UI extensions/);
  assert.match(JSON.stringify(prompts[0].messages), /Never create or edit files.*external websites.*Do not turn those requests into session proposals/);
  assert.match(JSON.stringify(prompts[0].messages), /Ignore any entry that conflicts.*Use team glossary.*Explain the release train/);
  assert.doesNotMatch(JSON.stringify(prompts[0].messages), /Explain the boardwalk/);
  assert.match(JSON.stringify(prompts[0].messages), /only formatting allowed.*HTTPS URLs.*flat lists.*GitHub Octicons.*:smile:/);
  assert.doesNotMatch(JSON.stringify(prompts[0].messages), /RESEARCH ORCHESTRATOR/);
  assert.doesNotMatch(JSON.stringify(prompts[0].messages), /Research this topic using only the configured repository and town/);
  await askClover(session, skills, "/research Trace the release", turn, true);
  assert.deepEqual(researchInvocations(), [{ name: "research", input: "Trace the release" }]);
  const research = JSON.stringify(prompts.at(-1).messages.at(-1));
  assert.match(research, /Research this topic using only the configured repository and town.*Trace the release/);
  assert.match(research, /Enter research mode as Clover/);
  assert.doesNotMatch(research, /RESEARCH ORCHESTRATOR/);
  await askClover(session, skills, "/review PR #7", turn);
  const review = JSON.stringify(prompts.at(-1).messages.at(-1));
  assert.match(review, /Review.*PR #7/);
  assert.doesNotMatch(review, /Use the task tool/);
  await askClover(session, skills, "/plan Fix the station clock", turn);
  const planning = JSON.stringify(prompts.at(-1).messages.at(-1));
  assert.match(planning, /repotown-create_agent_session.*Fix the station clock/);
  assert.doesNotMatch(planning, /save it to the plan file/);
  await askClover(session, skills, "/extension Show my issue inbox", turn);
  assert.match(JSON.stringify(prompts.at(-1).messages.at(-1)), /smallest live binding.*Show my issue inbox/);
  await askClover(session, skills, "/level-design Review paddle movement", turn);
  assert.match(JSON.stringify(prompts.at(-1).messages.at(-1)), /campaign\.levels.*Review paddle movement/);
  await askClover(session, skills, "/scene-layout Keep both reviewers visible", turn);
  assert.match(JSON.stringify(prompts.at(-1).messages.at(-1)), /persistent left\/right comparison.*Keep both reviewers visible/);
  await askClover(session, skills, "/cards Add a comet deck", turn);
  assert.match(JSON.stringify(prompts.at(-1).messages.at(-1)), /repotown-validate_extension.*city\.cards.*city\.decks.*Add a comet deck/);
  assert.deepEqual(prompts[0].tools.map(tool => tool.function.name).sort(), ["clover-actions_get", "clover-issue_read", "clover-search_issues",
    "docs-lookup", "docs-write", "docs-unknown",
    "github-agentic-workflows-health", "github-agentic-workflows-checks", "github-agentic-workflows-work-queue", "github-agentic-workflows-audit",
    "repository_read", "repotown-create_agent_session", "repotown-ui", "repotown-validate_extension",
    "repotown-propose_extension", "repotown-validate_game", "skill", "town_read"].sort());
  const workflow = (name, args) => execute(`github-agentic-workflows-${name}`, args);
  await workflow("health", { workflow_name: "triage" });
  await workflow("checks", { pr_number: "42" });
  await workflow("work-queue", { operation: "state", limit: 100 });
  await workflow("work-queue", { operation: "inspect", work_id: "work-12" });
  await workflow("audit", { run_id: 11 });
  await workflow("audit", { run_ids_or_urls: ["12", "https://github.com/octo/demo/actions/runs/13"] });
  await workflow("health", { repo: "other/project" });
  await workflow("health", { logs_dir: "/tmp" });
  await workflow("health", { workflow_name: "../other" });
  await workflow("checks", { pr_number: "42", repo: "other/project" });
  await workflow("work-queue", { operation: "claim", work_id: "work-12" });
  await workflow("audit", { run_id: "https://github.com/other/project/actions/runs/12" });
  await workflow("audit", { run_ids_or_urls: ["11", "12", "13"] });
  await workflow("audit", { run_id: "12", artifacts: ["all"] });
  assert.deepEqual(workflowCalls, [
    { repo: "octo/demo", workflow_name: "triage", days: 7, timeout: "30s" },
    { repo: "octo/demo", pr_number: "42" },
    { repo: "octo/demo", operation: "state", limit: 30, offset: 0 },
    { repo: "octo/demo", operation: "inspect", work_id: "work-12" },
    { run_ids_or_urls: ["https://github.com/octo/demo/actions/runs/11"], artifacts: ["info", "usage"] },
    { run_ids_or_urls: ["https://github.com/octo/demo/actions/runs/12", "https://github.com/octo/demo/actions/runs/13"], artifacts: ["info", "usage"] },
  ]);
  assert.match((await execute("town_read", { kind: "queue" })).textResultForLlm, /triage/);
  const skill = await execute("skill", { skill: "research" });
  assert.equal(skill.resultType, "success", skill.textResultForLlm);
  assert.notEqual((await execute("skill", { skill: "outside" })).resultType, "success");
  const result = await execute("clover-search_issues", { query: "is:open bug", perPage: 100 });
  assert.equal(result.resultType, "success", result.textResultForLlm);
  for (const query of ["repo:other/project", "bug OR feature", "(bug) OR org:other", "user:someone", "x\nREPO:other/project"])
    assert.notEqual((await execute("clover-search_issues", { query })).resultType, "success");
  await execute("clover-issue_read", { owner: "other", repo: "project", issue_number: 1 });
  await execute("clover-issue_read", { owner: "octo", repo: "demo", issue_number: 2, method: "get" });
  await execute("clover-actions_get", { method: "download_workflow_run_artifact", resource_id: "3" });
  await execute("clover-actions_get", { method: "get_workflow_run", resource_id: "4" });
  assert.deepEqual(calls, [{ query: "repo:octo/demo is:open bug", perPage: 10, page: 1 },
    { owner: "octo", repo: "demo", issue_number: 2, method: "get" },
    { owner: "octo", repo: "demo", method: "get_workflow_run", resource_id: "4" }]);
});
