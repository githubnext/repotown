import { randomUUID } from "node:crypto";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { diagnosticTools } from "../../../src/engine/debug.js";
import { directLoopback, localAccessError } from "../../../src/server/local-access.mjs";
import { readBody } from "../../../src/server/real.mjs";

const canvasPath = "/_repotown/canvas";
const mcpPath = "/_repotown/mcp";
const loadEvents = new Set(["script-started", "viewer-mounted", "first-frame", "visible", "hidden",
    "startup-error", "script-error", "unhandled-rejection", "bridge-error"]);
const tools = diagnosticTools().map(({ execute: _execute, ...tool }) => tool);
const text = value => ({ type: "text", text: value });

/** @param {{log?: (message: string) => void}} [options] */
export function createCanvasBridge({ log = () => {} } = {}) {
    const canvasKey = randomUUID(), mcpKey = randomUUID();
    const tabs = new Set(), pending = new Map();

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

    async function handle(req, res) {
        if (req.url === mcpPath) {
            if (!directLoopback(req) || req.headers.origin !== undefined || req.headers.authorization !== `Bearer ${mcpKey}`) {
                res.writeHead(403).end();
                return true;
            }
            const mcp = new Server({ name: "repotown", version: "1.0.0" }, { capabilities: { tools: {} } });
            mcp.setRequestHandler(ListToolsRequestSchema, () => ({ tools }));
            mcp.setRequestHandler(CallToolRequestSchema, async ({ params }, { signal }) => {
                try {
                    if (!tools.some(tool => tool.name === params.name)) throw new Error(`Unknown diagnostic: ${params.name}`);
                    const value = await call(params.name, params.arguments, signal);
                    return Array.isArray(value?.content) ? value : { content: [text(JSON.stringify(value))], structuredContent: value };
                } catch (error) {
                    return { isError: true, content: [text(error.message)] };
                }
            });
            const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
            res.once("close", () => { void mcp.close(); });
            await mcp.connect(transport);
            await transport.handleRequest(req, res);
            return true;
        }
        const eventRequest = req.url === `${canvasPath}/log`;
        if (req.url !== canvasPath && !eventRequest) return false;
        const denied = localAccessError(req, canvasKey);
        if (denied) res.writeHead(denied.status).end(denied.error);
        else if (eventRequest) {
            if (req.method !== "POST") res.writeHead(405, { Allow: "POST" }).end();
            else {
                const { event } = await readBody(req, 256) ?? {};
                if (!loadEvents.has(event)) res.writeHead(400).end("Unknown canvas load event.");
                else {
                    log(`browser: ${event}`);
                    res.writeHead(204).end();
                }
            }
        } else if (req.method === "GET") {
            res.writeHead(200, { "Content-Type": "application/x-ndjson" });
            res.write("\n");
            tabs.add(res);
            log("browser: diagnostics bridge connected");
            res.once("close", () => {
                tabs.delete(res);
                log("browser: diagnostics bridge disconnected");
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

    return { handle, mcpPath, mcpKey, canvasKey };
}
