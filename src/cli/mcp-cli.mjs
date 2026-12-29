// CLI entry point for `repotown mcp` stdio Model Context Protocol server.
import { createInterface } from "node:readline";
import { catalog } from "../../public/studies.js";

/** @type {import("./registry.mjs").CommandSpec} */
export const mcpCommand = {
  name: "mcp",
  category: "Integration",
  summary: "Start the lightweight stdio MCP server backed by the shared Study API",
  examples: ["repotown mcp"],
  async run({ stdout }) {
    const tools = [
      {
        name: "study_list",
        description: "List built-in and registered RepoTown simulation studies.",
        inputSchema: { type: "object", additionalProperties: false, properties: {} },
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
    ];
    for await (const line of createInterface({ input: process.stdin })) {
      if (!line.trim()) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid JSON" } })}\n`);
        continue;
      }
      if (msg.id == null) continue;
      const base = { jsonrpc: "2.0", id: msg.id };
      if (msg.method === "initialize") {
        stdout.write(`${JSON.stringify({
          ...base,
          result: {
            protocolVersion: "2025-06-18",
            capabilities: { tools: {}, resources: {} },
            serverInfo: { name: "repotown", version: "0.6.0" },
          },
        })}\n`);
      } else if (msg.method === "ping") {
        stdout.write(`${JSON.stringify({ ...base, result: {} })}\n`);
      } else if (msg.method === "tools/list") {
        stdout.write(`${JSON.stringify({ ...base, result: { tools } })}\n`);
      } else if (msg.method === "tools/call" && msg.params?.name === "study_list") {
        const items = [...catalog.values()].map(({ id, title, question, metrics }) => ({ id, title, question, metrics }));
        stdout.write(`${JSON.stringify({
          ...base,
          result: { content: [{ type: "text", text: JSON.stringify({ studies: items }) }] },
        })}\n`);
      } else {
        stdout.write(`${JSON.stringify({ ...base, error: { code: -32601, message: "Unknown method or tool" } })}\n`);
      }
    }
  },
};
