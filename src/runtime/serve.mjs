#!/usr/bin/env node
import { isMain } from "../is-main.mjs";
import { PUBLIC_FILES } from "../engine-files.mjs";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { access, readFile, realpath } from "node:fs/promises";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { publicLookup } from "../room/github.mjs";
import { ANONYMOUS, PRESENTER_PREFIX, startRoom } from "../room/server.mjs";
import { CITY_PREFIX, createRealCity, ghAwCompiler } from "../server/real.mjs";
import { startMultiplayer } from "../server/multiplayer.mjs";
import { parseRemote, repoFromEnv } from "../server/repo.mjs";
import { parseRepo } from "../engine/github.js";
import { createClover, CLOVER_PATH } from "../server/clover.mjs";
import { modelInventory, MODELS_PATH } from "../server/models.mjs";
import { discoverPlaybooks, PLAYBOOKS_PATH } from "../server/playbooks.mjs";
import { createStudiesHttp, STUDIES_PATH } from "../server/studies-http.mjs";
import { directLoopback, localAccessError } from "../server/local-access.mjs";
import createDebug from "../debug.mjs";
import { createHostedAuth } from "../hosted.mjs";
import { PAGES_PREVIEW_CSP, PAGES_PREVIEW_FEATURES } from "../pages-preview.js";
import { createTelemetry } from "../server/hosted-otel.mjs";
import { createOtelForwarder, OTEL_PREFIX } from "../server/forward-otel.mjs";

const log = createDebug("repotown:serve");

export const HELP = `Usage: node src/runtime/serve.mjs [options]

  --port <number>      Port 0-65535 (default: 4329; 0 chooses an available port)
  --help               Show help without starting a server
  --city               Play the local simulation (default; optional ?config= JSON; see skills/repotown/references/city.md)
  --forward-otel       Print a private local simulation link for forwarding simulated OTLP/HTTP JSON
                       Requires OTEL_EXPORTER_OTLP_ENDPOINT or a signal-specific endpoint (off by default)
  --copilot-sdk        Enable Clover via a private loopback link (T to chat, / for skills). Uses Copilot Fusion and read-only GitHub.com search.
  --copilot-sdk-research  Enable the SDK's built-in /research command (requires --copilot-sdk; off by default)

Hosted simulation (GitHub App sign-in; cannot use shared multiplayer, room or live city modes):
  --hosted             Require GitHub authentication; bind to 0.0.0.0
  --hosted-url <origin> Public HTTPS origin (HTTP loopback allowed for development)
  --hosted-host <addr>  Listener address (default: 0.0.0.0; use 127.0.0.1 behind a local proxy)
  --hosted-auth <flow> web (default, requires GITHUB_CLIENT_SECRET) or device (enable device flow)
                       Set GITHUB_CLIENT_ID in the server environment
                       Set REPOTOWN_ALLOWED_USER_IDS to a comma-separated numeric GitHub user ID allowlist
                       Optional OTEL_EXPORTER_OTLP_ENDPOINT for OTLP/gRPC traces and server health metrics

Live room: phones join from the LAN or a tunnel; the game stays on loopback.
  --room               Start the participant listener and the presenter room API
  --room-host <addr>   Participant listener address (default: 0.0.0.0)
  --room-port <number> Participant listener port 0-65535 (default: 4330)
  --room-url <origin>  Public https origin phones open, e.g. a tunnel (default: LAN address)
  --room-cert <file>   TLS certificate (PEM) for the participant listener
  --room-key <file>    TLS private key (PEM) for the participant listener
  --room-max <number>  Participant cap (default: 500)
  --city-tasks         With --room, let only the presenter start Copilot cloud tasks and open draft PRs

Shared multiplayer (no room): this process hosts one simulation; every browser with the join link plays it.
  --multiplayer               Host a shared city on a second listener; prints the join link
  --multiplayer-host <addr>   Listener address (default: 0.0.0.0)
  --multiplayer-port <number> Listener port 0-65535 (default: 4331)
  --multiplayer-url <origin>  Public origin players open, e.g. an https tunnel (default: LAN address)
  --multiplayer-max <number>  Player cap 1-256 (default: 16)
  --multiplayer-data <file>   Repository data JSON to start from (default: a small synthetic town)
  --multiplayer-game <id>     Built-in game id (default: town)

For real mode (single player, not with --room): poll GitHub with gh.
  --city-read          Follow the repository read only; detects GH_HOST or GITHUB_SERVER_URL
  --city-write         Also star or unstar the repo, file and edit issues, run workflows, merge PRs and propose workflow edits for real
                       (the first write in a browser tab asks "It's for real!" first)
  --city-repo <owner/name>  Repository to follow (default: the current checkout's GitHub repository)
  --city-interval <seconds> Seconds between gh polls, at least 5 (default: 30)
`;

export { PUBLIC_FILES };
const PUBLIC = new Set(PUBLIC_FILES.map(file => `/${file}`));
const TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".jpg": "image/jpeg", ".png": "image/png", ".ico": "image/vnd.microsoft.icon", ".svg": "image/svg+xml", ".3mf": "model/3mf",
};
const inside = (root, path) => {
  const rel = relative(root, path);
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`);
};
const failure = (status, message) => Object.assign(new Error(message), { status });
const TUTORIAL_PATH = "/.repotown/tutorial";
const REPLAY_PATH = "/.repotown/replay";

export function parseCLI(args) {
  const { values } = parseArgs({
    args,
    options: {
      port: { type: "string" }, help: { type: "boolean" }, "copilot-sdk": { type: "boolean" }, "copilot-sdk-research": { type: "boolean" },
      "forward-otel": { type: "boolean" },
      hosted: { type: "boolean" }, "hosted-url": { type: "string" }, "hosted-host": { type: "string" }, "hosted-auth": { type: "string" },
      room: { type: "boolean" }, "room-host": { type: "string" }, "room-port": { type: "string" }, "room-url": { type: "string" },
      "room-cert": { type: "string" }, "room-key": { type: "string" }, "room-max": { type: "string" },
      multiplayer: { type: "boolean" }, "multiplayer-host": { type: "string" }, "multiplayer-port": { type: "string" }, "multiplayer-url": { type: "string" },
      "multiplayer-max": { type: "string" }, "multiplayer-data": { type: "string" }, "multiplayer-game": { type: "string" },
      city: { type: "boolean" }, "city-tasks": { type: "boolean" }, "city-read": { type: "boolean" }, "city-write": { type: "boolean" }, "city-repo": { type: "string" }, "city-interval": { type: "string" },
    },
  });
  if (values.help) return { help: true };
  const options = { port: values.port === undefined ? 4329 : Number(values.port) };
  if (values["forward-otel"]) options.forwardOtel = true;
  if (values["copilot-sdk"]) {
    if (values.hosted) throw new Error("--copilot-sdk is only available on loopback, not with --hosted");
    options.copilotSdk = true;
  }
  if (values["copilot-sdk-research"]) {
    if (!values["copilot-sdk"]) throw new Error("--copilot-sdk-research requires --copilot-sdk");
    options.copilotSdkResearch = true;
  }
  const hostedFlags = Object.keys(values).filter(k => k.startsWith("hosted-"));
  if (hostedFlags.length && !values.hosted) throw new Error(`--${hostedFlags[0]} requires --hosted`);
  if (values.hosted && !values["hosted-url"]) throw new Error("--hosted requires --hosted-url");
  const auth = values["hosted-auth"];
  if (auth !== undefined && auth !== "web" && auth !== "device") throw new Error("--hosted-auth must be web or device");
  if (values.hosted && Object.keys(values).some(k => k === "room" || k === "multiplayer" ||
    k.startsWith("room-") || k.startsWith("multiplayer-") || k.startsWith("city-")))
    throw new Error("--hosted cannot be combined with shared multiplayer, room or live city flags");
  const sharedFlags = Object.keys(values).filter(k => k.startsWith("multiplayer-"));
  if (sharedFlags.length && !values.multiplayer) throw new Error(`--${sharedFlags[0]} requires --multiplayer`);
  if (values.multiplayer) {
    const other = Object.keys(values).find(k => k === "room" || k === "city" || k.startsWith("room-") || k.startsWith("city-"));
    if (other) throw new Error(`--multiplayer cannot be combined with --${other}`);
    const multiplayer = {
      host: values["multiplayer-host"] ?? "0.0.0.0",
      port: values["multiplayer-port"] === undefined ? 4331 : Number(values["multiplayer-port"]),
      url: values["multiplayer-url"],
      max: values["multiplayer-max"] === undefined ? 16 : Number(values["multiplayer-max"]),
      data: values["multiplayer-data"], game: values["multiplayer-game"] ?? "town",
    };
    return { ...options, multiplayer };
  }
  const roomFlags = Object.keys(values).filter(k => k.startsWith("room-"));
  if (roomFlags.length && !values.room) throw new Error(`--${roomFlags[0]} requires --room`);
  if ((values["room-cert"] === undefined) !== (values["room-key"] === undefined)) throw new Error("--room-cert and --room-key must be used together");
  const room = values.room ? {
    host: values["room-host"] ?? "0.0.0.0",
    port: values["room-port"] === undefined ? 4330 : Number(values["room-port"]),
    url: values["room-url"], cert: values["room-cert"], key: values["room-key"],
    max: values["room-max"] === undefined ? 500 : Number(values["room-max"]),
  } : undefined;
  const cityFlags = Object.keys(values).filter(k => k.startsWith("city-"));
  if (values.city && cityFlags.length) throw new Error("--city cannot be combined with live city flags");
  const tasks = values["city-tasks"];
  if (tasks && !room) throw new Error("--city-tasks requires --room");
  const cityMode = values["city-write"] ? "write" : values["city-read"] || tasks ? "read" : null;
  if (cityFlags.length && !cityMode) throw new Error(`--${cityFlags[0]} requires --city-read or --city-write`);
  if (room && (values["city-read"] || values["city-write"])) throw new Error(`--city-${cityMode} is single player only; drop --room`);
  const interval = values["city-interval"] === undefined ? 30 : Number(values["city-interval"]);
  if (cityMode && !(Number.isFinite(interval) && interval >= 5 && interval <= 3600)) throw new Error("--city-interval must be a number of seconds from 5 to 3600");
  const city = cityMode ? { mode: cityMode, repo: values["city-repo"], interval: interval * 1000 } : undefined;
  if (values.hosted) return { ...options, hosted: { url: values["hosted-url"], host: values["hosted-host"] ?? "0.0.0.0", ...(auth && { auth }) } };
  return tasks ? { ...options, room, city: { ...city, tasks: true } } : room ? { ...options, room } : city ? { ...options, city } : options;
}

// With `room` (options for src/room/server.mjs startRoom, with `cert`/`key` as PEM file paths that are read here once),
// also starts the participant listener and serves the presenter
// room API under /.repotown/room/api/ on this loopback server; the result then includes `room` and `presenter`.
// With `city` ({ mode: "read" | "write", repo, interval, run }, see src/server/real.mjs createRealCity), polls the repository
// (default: the one checked out in cwd) with gh and serves the for-real city API under /.repotown/city/api/; the result
// then includes `city` and `cityUrl`, the preview URL carrying the city token. Only the separate presenter task mode
// combines a read-only repository view with `room`, using the presenter URL instead.
// With `multiplayer` (options for src/server/multiplayer.mjs startMultiplayer, with `data` as a JSON file path read here once),
// also hosts one shared simulation on a second listener; the result then includes `multiplayer` and `play`, the loopback
// URL carrying the join token. It cannot be combined with `room` or `city`.
/**
 * @param {{cwd?: string, port?: number, env?: NodeJS.ProcessEnv, forwardOtel?: boolean,
 *   copilotSdk?: boolean | Parameters<typeof createClover>[0]["open"], copilotSdkResearch?: boolean,
 *   room?: Parameters<typeof startRoom>[0] & {cert?: string, key?: string},
 *   city?: Parameters<typeof createRealCity>[0], hosted?: Parameters<typeof createHostedAuth>[0],
 *   resolveReplayItem?: (repo: string, item: object) => Promise<{title: string, body: string}>,
 *   copilotCanvas?: { handle: (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => Promise<boolean>,
 *     openClover?: Parameters<typeof createClover>[0]["open"] },
 *   multiplayer?: Omit<Parameters<typeof startMultiplayer>[0], "files" | "data"> & {data?: string}}} [options]
 */
export async function startPreview({ cwd = process.cwd(), port = 4329, room: roomOptions, city: cityOptions, multiplayer: sharedOptions, resolveReplayItem, hosted: hostedOptions, copilotSdk, copilotSdkResearch, copilotCanvas, forwardOtel, env: environment = process.env } = {}) {
  const root = await realpath(fileURLToPath(new URL("../../public/", import.meta.url)));
  try {
    await access(resolve(root, "engine/city.js"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    throw new Error("Missing public/engine/city.js. Run npm run build from the source checkout or unpack a runtime release.", { cause: error });
  }
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("--port must be an integer from 0 to 65535");
  if (forwardOtel && (hostedOptions || cityOptions || roomOptions || sharedOptions || copilotCanvas))
    throw new Error("--forward-otel requires a local single-player simulation");
  if (copilotSdkResearch && !copilotSdk) throw new Error("--copilot-sdk-research requires --copilot-sdk");
  if (hostedOptions && copilotSdk) throw new Error("--copilot-sdk is only available on loopback, not with --hosted");
  if (copilotCanvas && (hostedOptions || roomOptions || sharedOptions)) throw new Error("The Copilot canvas requires a single-player loopback preview");
  if (hostedOptions && (roomOptions || cityOptions || sharedOptions)) throw new Error("--hosted cannot be combined with shared multiplayer, room or live city flags");
  if (sharedOptions && (roomOptions || cityOptions)) throw new Error("--multiplayer cannot be combined with --room or live city flags");
  if (cityOptions?.tasks && (!roomOptions || cityOptions.mode !== "read")) throw new Error("--city-tasks requires a room and no other city writes");
  if (cityOptions && roomOptions && !cityOptions.tasks) throw new Error(`--city-${cityOptions.mode === "write" ? "write" : "read"} is single player only; drop --room`);
  let live = null;
  const env = { ...environment };
  const forwarder = forwardOtel ? createOtelForwarder(env) : null;
  const models = !hostedOptions && !roomOptions && !sharedOptions ? modelInventory({ cwd, env }) : null;
  const modelsKey = models && randomUUID();
  const studies = !hostedOptions && !roomOptions && !sharedOptions ? createStudiesHttp({ cwd, env }) : null;
  const replayKey = sharedOptions?.replay && resolveReplayItem && randomUUID();
  const serverUrl = env.GH_HOST ? `https://${env.GH_HOST}` : env.GITHUB_SERVER_URL;
  let cityHost;
  if (serverUrl) {
    const url = new URL(serverUrl);
    if (!/^https?:$/.test(url.protocol) || !/^[a-z0-9._:[\]-]+$/i.test(url.host) || url.username || url.password || url.pathname !== "/" || url.search || url.hash)
      throw new Error("Expected GH_HOST to be a hostname or GITHUB_SERVER_URL to be an HTTP(S) origin");
    env.GH_HOST = url.host;
    cityHost = url.origin;
  }
  const telemetry = hostedOptions && env.OTEL_EXPORTER_OTLP_ENDPOINT && env.OTEL_SDK_DISABLED?.toLowerCase() !== "true" ?
    createTelemetry(env, hostedOptions.auth ?? "web") : null;
  const hosted = hostedOptions ? createHostedAuth(hostedOptions, env, cityHost, (req, event) => telemetry?.event(req, event)) : null;
  // Resolve the checkout offline: no gh query before a private client connects.
  const git = (...args) => { try { return execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };
  const here = cityOptions || copilotSdk ? parseRemote(git("remote", "get-url", "origin")) : "";
  const library = !hostedOptions && !roomOptions && !sharedOptions && !cityOptions ?
    await discoverPlaybooks(git("rev-parse", "--show-toplevel")) : null;
  const libraryKey = library && (library.manifests.length || library.diagnostics.length) ? randomUUID() : null;
  const repo = cityOptions?.repo ?? (repoFromEnv(env) || here);
  if (cityOptions && !repo) throw new Error("Cannot resolve the repository; set --city-repo owner/name or run inside a GitHub checkout");
  if (copilotSdk && cityHost && cityHost !== "https://github.com") throw new Error("--copilot-sdk requires GitHub.com");
  // Local extension files and edited agentic workflows belong only in the target repository's checkout.
  const checkout = here && typeof repo === "string" && here.toLowerCase() === repo.toLowerCase() ? git("rev-parse", "--show-toplevel") || null : null;
  const clover = (copilotSdk || copilotCanvas?.openClover) && await createClover({
    cwd, env, checkout: copilotCanvas?.openClover ? null : checkout,
    multiplayer: Boolean(sharedOptions || roomOptions),
    repo: parseRepo(repo || "githubnext/repotown"),
    research: copilotSdkResearch,
    open: copilotCanvas?.openClover ?? (typeof copilotSdk === "function" ? copilotSdk : undefined),
    chatOnly: !!copilotCanvas?.openClover,
    studies: studies?.backend ?? null,
  });
  // Only connect a room's task API after startRoom has issued the presenter credential.
  const connectCity = () => createRealCity({ env, host: cityHost, compile: ghAwCompiler({ root: checkout, env }), ...cityOptions, room: () => Boolean(live), repo,
    ...(live ? { token: live.room.hostToken } : {}) });
  let real = cityOptions && !roomOptions ? connectCity() : null;

  function previewSettings(req, user) {
    const local = directLoopback(req);
    const meta = {};
    if (cityHost) meta["repotown-city-host"] = cityHost;
    if (copilotCanvas) meta["repotown-copilot-canvas"] = "";
    if (local && replayKey) meta["repotown-replay"] = REPLAY_PATH;
    if (local && tutorials) meta["repotown-tutorial"] = TUTORIAL_PATH;
    if (local && libraryKey) meta["repotown-playbooks"] = PLAYBOOKS_PATH;
    if (hosted) meta["repotown-hosted"] = "true";
    if (!hosted && !existsSync(resolve(root, "engine/pages/workshop.js"))) meta["repotown-no-workshop"] = "true";
    if (local && clover) meta["repotown-clover"] = "";
    if (local && models) meta["repotown-models"] = MODELS_PATH;
    if (local && studies) meta["repotown-studies"] = STUDIES_PATH;
    if (local && forwarder) meta["repotown-otel"] = forwarder.signals.join(",");
    if (real) meta["repotown-live"] = "true";
    if (cityOptions?.tasks) meta["repotown-city-tasks"] = "presenter";
    if (sharedOptions) meta["repotown-multiplayer"] = "true";
    return { meta, login: user?.login ?? null, room: Boolean(live) };
  }

  async function files(req, res, settings) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("Allow", "GET, HEAD");
      throw failure(405, "Only GET and HEAD are supported");
    }
    // Parse the raw target before URL normalization can erase traversal segments.
    const target = req.url || "";
    let pathname;
    try {
      pathname = decodeURIComponent(target.split("?")[0]);
    } catch {
      throw failure(400, "Malformed URL encoding");
    }
    if (!pathname.startsWith("/") || pathname.startsWith("//") || /[\\:\x00-\x1f\x7f#]/.test(pathname)) {
      throw failure(400, "Invalid request path");
    }
    if (pathname.split("/").includes("..")) throw failure(403, "Path is outside preview root");
    if (pathname === "/") pathname = "/index.html";
    if (!PUBLIC.has(pathname)) throw failure(404, "Not found");
    if (pathname === "/preview.json") {
      const data = JSON.stringify(settings());
      res.writeHead(200, { "Content-Type": TYPES[".json"], "Content-Length": Buffer.byteLength(data) });
      return res.end(req.method === "HEAD" ? undefined : data);
    }
    const path = await realpath(resolve(root, `.${pathname}`));
    if (!inside(root, path)) throw failure(403, "Symlink escapes server root");
    const body = await readFile(path);
    log("%s %s -> %s (%d bytes)", req.method, pathname, path, body.length);
    if (pathname === "/pages-preview.html") {
      // Replace hosted page headers: the workshop must frame this document and run its inline bootstrap.
      res.removeHeader("X-Frame-Options");
      res.setHeader("Content-Security-Policy", `${PAGES_PREVIEW_CSP}${hosted ? "; frame-ancestors 'self'" : ""}`);
      res.setHeader("Permissions-Policy", PAGES_PREVIEW_FEATURES.map(feature => `${feature}=()`).join(", "));
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    }
    res.writeHead(200, {
      "Content-Type": TYPES[extname(path).toLowerCase()] || "application/octet-stream",
      "Content-Length": body.length,
    });
    res.end(req.method === "HEAD" ? undefined : body);
  }
  function failed(req, res, error) {
    const status = error.status || ({ ENOENT: 404, ENOTDIR: 404, EACCES: 403, EPERM: 403, ELOOP: 403 }[error.code]) || 500;
    hosted?.auditFailure(req, status);
    const target = hosted ? "[hosted]" : copilotCanvas ? (req.url || "").split("?")[0] : req.url;
    log("%s %s: %d %s%s", req.method, target, status, error.code ? `${error.code}: ` : "", error.message);
    if (status === 500) console.error(`serve: ${req.method} ${target}: ${error.message}`);
    if (!res.headersSent) {
      res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`${status}: ${status === 500 ? "Could not read preview file; see server output" : error.status ? error.message : status === 404 ? "Preview file not found" : "Preview file is not accessible"}\n`);
    } else if (!res.writableEnded) res.destroy(error);
  }

  // Only the source preview offers reload, not packaged runtimes or shared games.
  const tutorials = !hostedOptions && !roomOptions && !sharedOptions && !cityOptions &&
    existsSync(new URL("../../scripts/build.mjs", import.meta.url)) ? new Set() : null;
  let hosts = new Set(), shared = null;
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    hosted?.securityHeaders(res);
    telemetry?.start(req, res);
    try {
      // DNS rebinding defense: a page on another hostname resolved to 127.0.0.1 still sends its own Host.
      if (!hosts.has((req.headers.host || "").toLowerCase())) throw failure(403, hosted ? "Host must match --hosted-url" : "Host must be a loopback address");
      if (copilotCanvas && await copilotCanvas.handle(req, res)) return;
      let user;
      if (hosted) {
        if (await hosted.handle(req, res)) return;
        user = hosted.requireUser(req, res);
        if (!user) return;
      }
      if (live && (req.url || "").startsWith(PRESENTER_PREFIX)) return await live.room.presenter(req, res);
      if (real && (req.url || "").startsWith(CITY_PREFIX)) return await real.handle(req, res);
      if (clover && req.url === CLOVER_PATH) return await clover.handle(req, res);
      if (studies && (req.url === STUDIES_PATH || req.url?.startsWith(`${STUDIES_PATH}/`) || req.url?.startsWith(`${STUDIES_PATH}?`)))
        return await studies.handle(req, res);
      if (forwarder && req.url?.startsWith(OTEL_PREFIX)) return await forwarder.handle(req, res);
      if (replayKey && req.url?.startsWith(`${REPLAY_PATH}?`)) {
        if (req.method !== "GET") throw failure(405, "Only GET is supported");
        const denied = localAccessError(req, replayKey);
        res.setHeader("Content-Type", "application/json");
        if (denied) return res.writeHead(denied.status).end(JSON.stringify({ error: denied.error }));
        const id = new URL(req.url, "http://localhost").searchParams.get("id");
        const model = shared.city.model, item = model.byId.get(id);
        if (!item || item.repo || !["issue", "pull", "release", "feature"].includes(item.kind))
          return res.writeHead(404).end(JSON.stringify({ error: "Not a recorded item in this town" }));
        try {
          const result = await resolveReplayItem(model.name, item);
          return res.end(JSON.stringify(result));
        } catch (error) {
          return res.writeHead(error.status ?? 502).end(JSON.stringify({ error: error.message }));
        }
      }
      if (tutorials && req.url === TUTORIAL_PATH) {
        const { origin, host, "sec-fetch-site": site } = req.headers;
        if (!directLoopback(req) || origin && origin !== `http://${host}` || site && site !== "same-origin")
          throw failure(403, "A direct, same-origin loopback connection is required");
        if (req.method === "GET") {
          res.writeHead(200, { "Content-Type": "text/event-stream" });
          res.write(": connected\n\n");
          tutorials.add(res);
          res.on("close", () => tutorials.delete(res));
          return;
        }
        if (req.method !== "POST") throw failure(405, "Only GET and POST are supported");
        const mode = req.headers["x-repotown-reload"];
        if (mode !== "copy" && mode !== "page") throw failure(400, "Set X-RepoTown-Reload to copy or page");
        if (!tutorials.size) throw failure(409, "No local tutorial tabs connected");
        for (const tab of tutorials) tab.write(`data: ${mode}\n\n`);
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ notified: tutorials.size }));
      }
      if (libraryKey && req.url === PLAYBOOKS_PATH) {
        if (req.method !== "GET") throw failure(405, "Only GET is supported");
        const denied = localAccessError(req, libraryKey);
        res.writeHead(denied?.status ?? 200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify(denied ? { error: denied.error } : library));
      }
      if (models && req.url === MODELS_PATH) {
        if (req.method !== "GET") throw failure(405, "Only GET is supported");
        const denied = localAccessError(req, modelsKey);
        if (denied) return res.writeHead(denied.status, { "Content-Type": "application/json" }).end(JSON.stringify({ error: denied.error }));
        try {
          const inventory = await models();
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify(inventory));
        } catch (error) {
          log("model discovery failed: %s", error.message);
          res.writeHead(503, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ error: "Model discovery unavailable. Install gh-aw or use a router block." }));
        }
      }
      await files(req, res, () => previewSettings(req, user));
    } catch (error) {
      failed(req, res, error);
    }
  });
  if (clover) server.on("close", clover.close);
  if (studies) server.on("close", studies.close);
  if (hosted) {
    server.requestTimeout = 15000;
    server.headersTimeout = 10000;
    server.keepAliveTimeout = 5000;
    server.maxHeadersCount = 100;
    server.maxRequestsPerSocket = 100;
    server.on("close", () => hosted.close());
  }
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, hosted?.host ?? "127.0.0.1", () => {
      server.removeListener("error", reject);
      telemetry?.listen(hosted.origin);
      resolve();
    });
  }).catch(async error => {
    hosted?.close();
    await telemetry?.close();
    throw error;
  });
  const bound = /** @type {import("node:net").AddressInfo} */ (server.address()).port;
  hosts = new Set(hosted ? [hosted.authority.toLowerCase()] : ["127.0.0.1", "localhost"].map(host => `${host}:${bound}`));
  const url = hosted ? `${hosted.origin}/` : `http://127.0.0.1:${bound}/`;
  // Only private launch links carry local capabilities, never shared invitations.
  function localLink(...parts) {
    if (clover) parts.push(`clover=${clover.token}`);
    if (modelsKey) parts.push(`models=${modelsKey}`);
    if (studies) parts.push(`studies=${studies.token}`);
    if (replayKey) parts.push(`replay=${replayKey}`);
    if (libraryKey) parts.push(`playbooks=${libraryKey}`);
    return `${url}#${parts.join("&")}`;
  }
  log("listening on %s:%d (requested %d), allowed hosts %s", hosted?.host ?? "127.0.0.1", bound, port, [...hosts].join(" "));
  if (hosted || tutorials) {
    const close = server.close.bind(server);
    server.close = callback => {
      server.closeAllConnections();
      if (!telemetry) return close(callback);
      return close(error => { void telemetry.close().then(() => callback?.(error)); });
    };
  }
  if (hosted) return { server, url, root };
  if (real) {
    const close = server.close.bind(server);
    server.close = callback => { server.closeAllConnections(); return close(callback); };
    log("city: %s %s every %d ms", real.mode, real.repo, real.interval);
    // Like the presenter token, the city token rides in the fragment; src/engine/real.js removes it on load.
    return { server, url, root, checkout, city: real, cityUrl: localLink(`city=${real.token}`) };
  }
  if (sharedOptions) {
    try {
      const { data: file, ...rest } = sharedOptions;
      let data;
      if (file !== undefined) {
        try { data = JSON.parse(await readFile(resolve(cwd, file), "utf8")); } catch (error) { throw new Error(`--multiplayer-data: ${error.message}`); }
      }
      shared = await startMultiplayer({ ...rest, ...(data === undefined ? {} : { data }), files: (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        files(req, res, () => ({ meta: { "repotown-multiplayer": "true" }, login: null, room: false }))
          .catch(error => failed(req, res, error));
      } });
    } catch (error) {
      server.close();
      throw error;
    }
    server.on("upgrade", (req, socket, head) => {
      if (!hosts.has((req.headers.host || "").toLowerCase())) return socket.destroy();
      shared.upgrade(req, socket, head);
    });
    const close = server.close.bind(server);
    server.close = callback => { shared.close(); server.closeAllConnections(); return close(callback); };
    log("multiplayer: %d-player city on %s", sharedOptions.max ?? 16, shared.hosts.join(" "));
    // The join token rides in the fragment; play.js moves it to session storage.
    return { server, url, root, multiplayer: shared, play: localLink(`join=${shared.token}`) };
  }
  if (!roomOptions) return { server, url, root, cloverUrl: clover ? localLink() : undefined, modelsUrl: clover ? undefined : localLink(),
    otelUrl: forwarder ? `${url}?demo&production&observability#otel=${forwarder.key}` : undefined };
  try {
    const { cert, key, ...rest } = roomOptions;
    if (Boolean(cert) !== Boolean(key)) throw new Error("--room-cert and --room-key must be used together");
    // The room server never touches the file system, so the TLS key pair and the anonymous mascots are loaded here.
    const tls = cert ? { cert: await readFile(resolve(cwd, cert)), key: await readFile(resolve(cwd, key)) } : null;
    const mascots = Object.fromEntries(await Promise.all(ANONYMOUS.map(async name =>
      [name, await readFile(resolve(root, `engine/assets/avatars/${name}.jpg`))])));
    live = await startRoom({ lookup: publicLookup, mascots, ...rest, tls });
    if (cityOptions?.tasks) real = connectCity();
  } catch (error) {
    live?.server.close();
    server.close();
    throw error;
  }
  server.on("upgrade", (req, socket, head) => {
    if (!hosts.has((req.headers.host || "").toLowerCase())) return socket.destroy();
    live.room.upgrade(req, socket, head, true, [`http://${req.headers.host}`]);
  });
  const close = server.close.bind(server);
  server.close = callback => {
    live.server.close();
    server.closeAllConnections();
    return close(callback);
  };
  log("room: participants on %s, allowed hosts %s", live.join, live.hosts.join(" "));
  // The presenter token rides in the fragment: it never reaches logs, and engine/room.js removes it on load.
  return { server, url, root, room: live, presenter: localLink(`room=${live.room.hostToken}`) };
}

if (isMain(import.meta.url)) {
  try {
    const options = parseCLI(process.argv.slice(2));
    if ("help" in options) console.log(HELP);
    else {
      const { server, url, root, room, presenter, city, cityUrl, multiplayer, play, cloverUrl, modelsUrl, otelUrl } = await startPreview(options);
      if (options.hosted) {
        process.once("SIGTERM", () => server.close());
        process.once("SIGINT", () => server.close());
      }
      console.log(`preview: ${url}\nserve: ${root} (${options.hosted ? "hosted; GitHub App sign-in required" : "loopback only"}; Cache-Control: no-store)`);
      if (otelUrl) console.log(`otel: ${otelUrl}\n  This private link forwards simulated telemetry to the configured collector. Do not share it.`);
      else if (options.forwardOtel) console.warn("serve: simulated OTLP forwarding disabled by OTEL_SDK_DISABLED");
      if (options.copilotSdk) console.log("Clover: the next link uses your Copilot account. Keep it private.");
      if (cloverUrl) console.log(`clover: ${cloverUrl}`);
      else if (modelsUrl) console.log(`models: ${modelsUrl}\n  Open this private link for local model and playbook discovery. Do not share it.`);
      if (multiplayer) {
        console.log(`play: ${play}\n  Open this URL to play the shared city yourself.`);
        console.log(`join: ${multiplayer.join}\n  Share this link with other players (up to ${options.multiplayer.max}); it carries the join token.`);
        if (multiplayer.plaintext) console.warn("multiplayer: warning: player traffic is unencrypted on the network; use an https --multiplayer-url tunnel");
        multiplayer.server.on("error", error => {
          console.error(`multiplayer: ${error.message}`);
          process.exitCode = 1;
          server.close();
        });
      }
      if (city) {
        console.log(`city: ${cityUrl}\n  Open this URL for the for-real city of ${city.repo} (${city.mode === "write" ? "read and write" : "read only"}); it carries the city token, so do not share it.`);
        if (city.mode === "write") console.warn("city: warning: write mode stars and unstars the repo, files and edits issues, runs workflows and merges pull requests on GitHub for real, as your gh account");
      }
      if (room) {
        if (options.city?.tasks) console.warn("city: the presenter can start billable Copilot cloud tasks and open draft pull requests as your gh account");
        console.log(`presenter: ${presenter}\n  Open this URL to run the room; it carries the presenter token, so do not share it.`);
        console.log(`room: ${room.join} (click the joined count to show the join QR code and the 6-character code)`);
        if (room.plaintext) console.warn("room: warning: participant traffic is unencrypted on the network; use --room-cert/--room-key or an https --room-url tunnel");
        room.server.on("error", error => {
          console.error(`room: ${error.message}`);
          process.exitCode = 1;
          server.close();
        });
      }
      server.on("error", error => {
        console.error(`serve: ${error.message}`);
        process.exitCode = 1;
        server.close();
      });
    }
  } catch (error) {
    console.error(`serve: ${error.message}`);
    process.exitCode = 1;
  }
}
