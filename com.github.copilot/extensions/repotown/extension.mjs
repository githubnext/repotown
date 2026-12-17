import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { createCanvas, joinSession } from "@microsoft/copilot-sdk/extension";
import { startPreview } from "../../../src/runtime/serve.mjs";
import { githubOrigin } from "../../../src/server/repo.mjs";
import { createCanvasBridge } from "./bridge.mjs";
import { appClover } from "./clover.mjs";
import manifest from "./extension.json" with { type: "json" };

// The manifest activates this module on the first canvas open. Keep the listener
// for the provider's lifetime so the mounted MCP URL survives closing the canvas.
const startedAt = performance.now();
const diagnosticViews = new Set();
function log(message) {
    console.error(`[RepoTown canvas +${Math.round(performance.now() - startedAt)}ms] ${message}`);
}
// Source checkouts build live. The packaged plugin ships the stamped, read-only game.
if (existsSync(new URL("../../../scripts/build.mjs", import.meta.url))) {
    log("building preview");
    const { build } = await import("../../../scripts/build.mjs");
    build();
}
log("starting loopback preview");
const bridge = createCanvasBridge({ log: (message, view) => {
    if (diagnosticViews.has(view)) log(message);
} });
let canvasSession;
const copilotCanvas = { ...bridge, openClover: async ({ promptContributions }) => appClover(canvasSession, promptContributions) };
const views = new Map();
const { server, url, cloverUrl } = await startPreview({
    cwd: fileURLToPath(new URL("../../../", import.meta.url)),
    port: 0, copilotCanvas,
});
log(`preview listening on ${url}`);
const pagePaths = new Set(["/", "/index.html", "/_repotown/test.html"]);
const loadPaths = new Set([...pagePaths, "/landing.js", "/play.js", "/engine/city.js", "/engine/modules/copilot-canvas.js"]);
function traceRequest(req, res) {
    if (!diagnosticViews.size) return;
    const origin = `http://127.0.0.1:${req.socket.localPort}`;
    const target = URL.parse(req.url ?? "", origin);
    if (target?.origin !== origin || !loadPaths.has(target.pathname)) return;
    const page = pagePaths.has(target.pathname) ? target : URL.parse(req.headers.referer ?? "");
    const view = page?.origin === origin && page.searchParams.get("canvas-view");
    if (!view || !diagnosticViews.has(view)) return;
    const request = `HTTP [${view}] ${req.method} ${target.pathname}`;
    const requestedAt = performance.now();
    log(`${request}: requested`);
    res.once("close", () => {
        const ms = Math.round(performance.now() - requestedAt);
        log(`${request}: ${res.writableFinished ? res.statusCode : "aborted"} (${ms}ms)`);
    });
}
server.on("request", traceRequest);

function closeView(instanceId) {
    views.get(instanceId)?.server.close();
    views.delete(instanceId);
    bridge.closeView(instanceId);
    diagnosticViews.delete(instanceId);
}

function startFit(root, repo) {
    try {
        const worker = new Worker(new URL("./fit.mjs", import.meta.url), {
            workerData: { root, repo }, execArgv: [],
        });
        worker.on("message", log);
        worker.on("error", error => log(`NPC fitting failed: ${error.message}`));
    } catch (error) {
        log(`Could not start NPC fitting: ${error.message}`);
    }
}

// Resolve at open, not at plugin startup: the session can be in a different checkout.
async function gameUrl(instanceId, cwd) {
    const repo = cwd && githubOrigin(cwd);
    if (!repo) {
        log(`open ${instanceId}; no GitHub checkout, using simulation`);
        return cloverUrl;
    }
    const preview = await startPreview({ cwd, port: 0, city: { mode: "write", repo }, copilotCanvas });
    preview.server.on("request", traceRequest);
    views.set(instanceId, preview);
    if (preview.checkout) startFit(preview.checkout, repo);
    return preview.cityUrl;
}
const [declaration] = manifest.canvases;

try {
    log("registering canvas and MCP");
    canvasSession = await joinSession({
        mcp: { servers: { repotown: {
            type: "http",
            url: new URL(bridge.mcpPath, url).href,
            headers: { Authorization: `Bearer ${bridge.mcpKey}` },
        } } },
        canvases: { definitions: [createCanvas({
            ...declaration,
            actions: [{
                ...declaration.actions[0],
                async handler({ instanceId }) {
                    await canvasSession.rpc.canvas.close({ instanceId });
                    return { closed: true };
                },
            }],
            open: async ({ session, input, instanceId }) => {
                closeView(instanceId);
                const testPage = input?.testPage && !input.iframe;
                const launch = testPage ? new URL("/_repotown/test.html", url) :
                    bridge.launchUrl(await gameUrl(instanceId, session?.workingDirectory), instanceId);
                if (testPage) launch.searchParams.set("canvas-view", instanceId);
                if (input?.iframe) launch.pathname = "/_repotown/test.html";
                if (input?.diagnostics !== false) {
                    diagnosticViews.add(instanceId);
                    launch.searchParams.set("canvas-diagnostics", "1");
                } else diagnosticViews.delete(instanceId);
                log(`open ${instanceId}; handing URL to host (diagnostics ${diagnosticViews.has(instanceId) ? "on" : "off"})`);
                return { title: testPage ? "RepoTown HTML test" : declaration.displayName, url: launch.href };
            },
            onClose: ({ instanceId }) => {
                log(`close ${instanceId}`);
                closeView(instanceId);
            },
        })] },
    });
    log("provider registered");
} catch (error) {
    server.close();
    throw error;
}
