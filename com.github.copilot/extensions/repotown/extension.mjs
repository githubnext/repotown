import { fileURLToPath } from "node:url";
import { createCanvas, joinSession } from "@microsoft/copilot-sdk/extension";
import { build } from "../../../scripts/build.mjs";
import { startPreview } from "../../../src/runtime/serve.mjs";
import { createCanvasBridge } from "./bridge.mjs";
import { appClover } from "./clover.mjs";
import manifest from "./extension.json" with { type: "json" };

// The manifest activates this module on the first canvas open. Keep the listener
// for the provider's lifetime so the mounted MCP URL survives closing the canvas.
const startedAt = performance.now();
const diagnosticViews = new Set();
function log(message) {
    if (diagnosticViews.size) console.error(`[RepoTown canvas] ${message}`);
}
build();
const bridge = createCanvasBridge({ log });
let canvasSession;
const { server, url, cloverUrl } = await startPreview({
    cwd: fileURLToPath(new URL("../../../", import.meta.url)),
    port: 0,
    copilotCanvas: { ...bridge, openClover: async ({ promptContributions }) => appClover(canvasSession, promptContributions) },
});
const startupMs = Math.round(performance.now() - startedAt);
server.on("request", (req, res) => {
    const path = req.url?.split("?")[0];
    if (diagnosticViews.size && ["/", "/index.html", "/play.js", "/engine/modules/copilot-canvas.js"].includes(path)) {
        res.once("finish", () => log(`HTTP ${res.statusCode} ${path}`));
    }
});
const [declaration] = manifest.canvases;

try {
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
                const launch = new URL(cloverUrl);
                launch.search = "?diagnose";
                if (input?.diagnostics) {
                    diagnosticViews.add(instanceId);
                    launch.searchParams.set("canvas-diagnostics", "1");
                    log(`opened ${instanceId}; preview listening on ${launch.origin} (startup ${startupMs} ms)`);
                }
                launch.hash += `&copilot-canvas=${bridge.canvasKey}`;
                return { title: declaration.displayName, url: launch.href };
            },
            onClose: ({ instanceId }) => {
                if (!diagnosticViews.has(instanceId)) return;
                log(`closed ${instanceId}`);
                diagnosticViews.delete(instanceId);
            },
        })] },
    });
} catch (error) {
    server.close();
    throw error;
}
