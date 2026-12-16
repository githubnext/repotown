import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createCanvas, joinSession } from "@microsoft/copilot-sdk/extension";
import { startPreview } from "../../../src/runtime/serve.mjs";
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
    if (view ? diagnosticViews.has(view) : diagnosticViews.size) log(message);
} });
let canvasSession;
const { server, url, cloverUrl } = await startPreview({
    cwd: fileURLToPath(new URL("../../../", import.meta.url)),
    port: 0,
    copilotCanvas: { ...bridge, openClover: async ({ promptContributions }) => appClover(canvasSession, promptContributions) },
});
log(`preview listening on ${url}`);
const origin = new URL(url).origin;
const loadPaths = new Set(["/", "/index.html", "/landing.js", "/play.js", "/engine/city.js", "/engine/modules/copilot-canvas.js"]);
server.on("request", (req, res) => {
    if (req.url?.split("?")[0] === "/_repotown/test.html") {
        res.once("close", () => log(`HTML test page: ${res.writableFinished ? res.statusCode : "aborted"}`));
        return;
    }
    if (!diagnosticViews.size) return;
    const target = URL.parse(req.url ?? "", url);
    if (target?.origin !== origin || !loadPaths.has(target.pathname)) return;
    const page = target.pathname === "/" || target.pathname === "/index.html" ? target : URL.parse(req.headers.referer ?? "");
    const view = page?.origin === origin && page.searchParams.get("canvas-view");
    if (!view || !diagnosticViews.has(view)) return;
    const request = `HTTP [${view}] ${req.method} ${target.pathname}`;
    const requestedAt = performance.now();
    log(`${request}: requested`);
    res.once("close", () => {
        const ms = Math.round(performance.now() - requestedAt);
        log(`${request}: ${res.writableFinished ? res.statusCode : "aborted"} (${ms}ms)`);
    });
});
const [declaration] = manifest.canvases;

try {
    log("registering canvas and MCP");
    await joinSession({
        mcp: { servers: { repotown: {
            type: "http",
            url: new URL(bridge.mcpPath, url).href,
            headers: { Authorization: `Bearer ${bridge.mcpKey}` },
        } } },
        canvases: { definitions: [createCanvas({
            ...declaration,
            actions: [{
                ...declaration.actions[0],
                async handler({ session, instanceId }) {
                    await session.rpc.canvas.close({ instanceId });
                    return { closed: true };
                },
            }],
            open: ({ session, input, instanceId }) => {
                canvasSession = session;
                if (input?.testPage && !input.iframe) {
                    log(`open ${instanceId}; handing static test page to host`);
                    return { title: "RepoTown HTML test", url: new URL("/_repotown/test.html", url).href };
                }
                const launch = bridge.launchUrl(cloverUrl, instanceId);
                if (input?.iframe) launch.pathname = "/_repotown/test.html";
                if (input?.diagnostics !== false) {
                    diagnosticViews.add(instanceId);
                    launch.searchParams.set("canvas-diagnostics", "1");
                } else diagnosticViews.delete(instanceId);
                log(`open ${instanceId}; handing URL to host (diagnostics ${diagnosticViews.has(instanceId) ? "on" : "off"})`);
                return { title: declaration.displayName, url: launch.href };
            },
            onClose: ({ instanceId }) => {
                log(`close ${instanceId}`);
                bridge.closeView(instanceId);
                diagnosticViews.delete(instanceId);
            },
        })] },
    });
    log("provider registered");
} catch (error) {
    server.close();
    throw error;
}
