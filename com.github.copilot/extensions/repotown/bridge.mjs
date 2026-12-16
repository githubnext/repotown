import { randomUUID } from "node:crypto";
import { diagnosticTools } from "../../../src/engine/debug.js";
import { validateExtensionResult, validateExtensionTool } from "../../../src/server/clover-proposal.mjs";
import { directLoopback, localAccessError } from "../../../src/server/local-access.mjs";
import { readBody } from "../../../src/server/real.mjs";

const canvasPath = "/_repotown/canvas";
const mcpPath = "/_repotown/mcp";
const loadEvents = new Set(["bootstrap", "script-started", "mount-started", "viewer-mounted", "first-frame", "page-loaded", "pagehide",
    "visible", "hidden", "startup-error", "script-load-error", "script-error", "unhandled-rejection", "bridge-error",
    "popstate", "hashchange"]);
const historyEvents = new Set(["history.replaceState", "history.pushState", "history.back", "history.forward", "history.go"]);
const fragmentFields = new Set(["clover", "models", "playbooks", "replay", "copilot-canvas", "join", "level", "other"]);
const validFields = fields => Array.isArray(fields) && fields.length <= fragmentFields.size && fields.every(name => fragmentFields.has(name));
const viewId = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
// Validation runs here, so it works without an open canvas tab.
const validator = validateExtensionTool("repotown_validate_extension");
const tools = [...diagnosticTools().map(({ execute: _execute, ...tool }) => tool), validator];
const text = value => ({ type: "text", text: value });
// Keep the canvas dependency-free with the stateless MCP subset the app uses:
// JSON responses over Streamable HTTP for tools only.
const protocolVersions = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const json = (res, status, value) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value));

async function readText(req, limit = 1024 * 1024) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        if (size > limit) throw new Error("Request too large");
        chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString("utf8");
}

/** @param {{log?: (message: string, view?: string) => void}} [options] */
export function createCanvasBridge({ log = () => {} } = {}) {
    const canvasKey = randomUUID(), mcpKey = randomUUID();
    const tabs = new Set(), pending = new Map();
    const launches = new Map();

    // Keep reusable capabilities out of both the host's URL and HTTP request targets.
    function launchUrl(cloverUrl, view) {
        const url = new URL(cloverUrl);
        const keys = Object.fromEntries(new URLSearchParams(url.hash.slice(1)));
        const code = randomUUID();
        launches.set(view, { code, keys: { ...keys, "copilot-canvas": canvasKey } });
        url.hash = "";
        url.searchParams.set("diagnose", "");
        url.searchParams.set("canvas-view", view);
        url.searchParams.set("canvas-launch", code);
        return url;
    }

    async function call(name, args, signal) {
        signal.throwIfAborted();
        const tab = [...tabs].at(-1);
        if (!tab) throw new Error("Open the RepoTown canvas before calling its diagnostics.");
        const id = randomUUID();
        return new Promise((resolve, reject) => {
            const finish = (error, value) => {
                clearTimeout(timer);
                signal.removeEventListener("abort", abort);
                pending.delete(id);
                if (error) reject(error);
                else resolve(value);
            };
            const abort = () => finish(signal.reason);
            const timer = setTimeout(() => finish(new Error("The RepoTown canvas did not respond.")), 10_000);
            signal.addEventListener("abort", abort, { once: true });
            pending.set(id, { tab, finish });
            tab.write(JSON.stringify({ id, name, args }) + "\n");
        });
    }

    async function rpc({ id, method, params }, signal) {
        if (method === "initialize") {
            const requested = params?.protocolVersion;
            return { jsonrpc: "2.0", id, result: {
                protocolVersion: protocolVersions.includes(requested) ? requested : protocolVersions[0],
                capabilities: { tools: {} },
                serverInfo: { name: "repotown", version: "1.0.0" },
            } };
        }
        if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
        if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools } };
        if (method !== "tools/call") return rpcError(id, -32601, `Method not found: ${method}`);
        try {
            if (params?.name === validator.name) return { jsonrpc: "2.0", id, result: await validateExtensionResult(params.arguments) };
            if (!tools.some(tool => tool.name === params?.name)) throw new Error(`Unknown diagnostic: ${params?.name}`);
            const value = await call(params.name, params.arguments, signal);
            return { jsonrpc: "2.0", id, result: Array.isArray(value?.content)
                ? value
                : { content: [text(JSON.stringify(value))], structuredContent: value } };
        } catch (error) {
            return { jsonrpc: "2.0", id, result: { isError: true, content: [text(error.message)] } };
        }
    }

    async function handle(req, res) {
        if (req.url === `${canvasPath}/launch`) {
            const view = req.headers["x-repotown-view"];
            const launch = launches.get(view);
            if (launch) res.once("close", () => log(`launch [${view}]: ${res.writableFinished ? res.statusCode : "aborted"}`, view));
            const denied = localAccessError(req, launch?.code);
            if (denied) res.writeHead(denied.status).end(denied.error);
            else if (req.method !== "POST") res.writeHead(405, { Allow: "POST" }).end();
            else {
                launches.delete(view);
                json(res, 200, launch.keys);
            }
            return true;
        }
        if (req.method === "GET" && req.url?.split("?")[0] === "/_repotown/test.html") {
            const framed = new URLSearchParams(req.url.split("?")[1]).has("diagnose");
            res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
            res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>RepoTown HTML test</title></head>
<body><h1>Hello from RepoTown</h1>${framed ? `<script>
addEventListener("load", () => {
    const game = document.createElement("iframe");
    game.title = "RepoTown";
    game.allowFullscreen = true;
    game.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0";
    game.src = "/" + location.search + location.hash;
    document.body.replaceChildren(game);
}, { once: true });
</script>` : "<p>This is a plain HTML page. No game or scripts are running.</p>"}</body></html>`);
            return true;
        }
        if (req.url === mcpPath) {
            if (!directLoopback(req) || req.headers.origin !== undefined || req.headers.authorization !== `Bearer ${mcpKey}`) {
                res.writeHead(403).end();
                return true;
            }
            if (req.method !== "POST") {
                res.writeHead(405, { Allow: "POST" }).end();
                return true;
            }
            const abort = new AbortController();
            res.once("close", () => abort.abort(new Error("The MCP client disconnected.")));
            let message;
            try {
                message = JSON.parse(await readText(req));
            } catch {
                json(res, 400, rpcError(null, -32700, "Parse error"));
                return true;
            }
            if (!message || typeof message !== "object" || Array.isArray(message) || message.jsonrpc !== "2.0") {
                json(res, 400, rpcError(message?.id, -32600, "Invalid Request"));
                return true;
            }
            // Streamable HTTP acknowledges notifications (no id) and responses (no method) with 202.
            if (!Object.hasOwn(message, "id") || !Object.hasOwn(message, "method")) {
                res.writeHead(202).end();
                return true;
            }
            json(res, 200, await rpc(message, abort.signal));
            return true;
        }
        const eventRequest = req.url === `${canvasPath}/log`;
        if (req.url !== canvasPath && !eventRequest) return false;
        const denied = localAccessError(req, canvasKey);
        if (denied) res.writeHead(denied.status).end(denied.error);
        else if (eventRequest) {
            if (req.method !== "POST") res.writeHead(405, { Allow: "POST" }).end();
            else {
                const { event, view, elapsed, trace } = await readBody(req, 512) ?? {};
                if (!loadEvents.has(event) && !historyEvents.has(event)) res.writeHead(400).end("Unknown canvas load event.");
                else if (typeof view !== "string" || !viewId.test(view) || !Number.isSafeInteger(elapsed) || elapsed < 0)
                    res.writeHead(400).end("Invalid canvas load event metadata.");
                else {
                    let detail = "";
                    if (historyEvents.has(event)) {
                        const { id, before, after, completed, pathChanged, queryChanged } = trace ?? {};
                        if (!Number.isSafeInteger(id) || id < 1 || !validFields(before) || !validFields(after) ||
                            ![completed, pathChanged, queryChanged].every(flag => typeof flag === "boolean")) {
                            res.writeHead(400).end("Invalid canvas history trace.");
                            return true;
                        }
                        detail = ` #${id} ${completed ? "returned" : "threw"}; fragment [${before}] -> [${after}]` +
                            `; path ${pathChanged ? "changed" : "unchanged"}, query ${queryChanged ? "changed" : "unchanged"}`;
                    }
                    log(`browser [${view} +${elapsed}ms]: ${event}${detail}`, view);
                    res.writeHead(204).end();
                }
            }
        } else if (req.method === "GET") {
            const view = req.headers["x-repotown-view"];
            res.writeHead(200, { "Content-Type": "application/x-ndjson" });
            res.write("\n");
            tabs.add(res);
            log("browser: diagnostics bridge connected", view);
            res.once("close", () => {
                tabs.delete(res);
                log("browser: diagnostics bridge disconnected", view);
                for (const { tab, finish } of pending.values()) {
                    if (tab === res) finish(new Error("The RepoTown canvas disconnected."));
                }
            });
        } else if (req.method === "POST") {
            const chunks = [];
            let size = 0;
            for await (const chunk of req) {
                size += chunk.length;
                if (size > 16 * 1024 * 1024) {
                    res.writeHead(413).end();
                    return true;
                }
                chunks.push(chunk);
            }
            let reply;
            try {
                reply = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            } catch (error) {
                res.writeHead(400).end(error.message);
                return true;
            }
            const request = pending.get(reply?.id);
            if (!request) res.writeHead(404).end();
            else if (typeof reply.error !== "string" && !Object.hasOwn(reply, "value")) res.writeHead(400).end();
            else {
                request.finish(typeof reply.error === "string" ? new Error(reply.error) : null, reply.value);
                res.writeHead(204).end();
            }
        } else res.writeHead(405, { Allow: "GET, POST" }).end();
        return true;
    }

    return { handle, mcpPath, mcpKey, canvasKey, launchUrl, closeView: view => launches.delete(view) };
}
