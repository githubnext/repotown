import { createInterface } from "node:readline";
import { defineSessionPrompt, SESSION_PROMPT_LIMIT } from "../engine/workflow.js";

// Private stdio MCP server. It can propose a prompt, never start a session or choose a lot.
const tool = {
  name: "create_agent_session", title: "Create Agent Session",
  description: "Show the player a proposed agent session. Write the exact prompt as a short title followed by actionable plan steps. Only the player can start it.",
  inputSchema: { type: "object", required: ["prompt"], additionalProperties: false,
    properties: { prompt: { type: "string", minLength: 1, maxLength: SESSION_PROMPT_LIMIT } } },
  annotations: { readOnlyHint: true, openWorldHint: false },
};

function respond({ method, params, id }) {
  if (id == null) return;
  const reply = { jsonrpc: "2.0", id };
  if (method === "initialize") return { ...reply, result: {
    protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "repotown", version: "1.0.0" },
  } };
  if (method === "ping") return { ...reply, result: {} };
  if (method === "tools/list") return { ...reply, result: { tools: [tool] } };
  if (method !== "tools/call") return { ...reply, error: { code: -32601, message: "Unknown method" } };
  if (params?.name !== tool.name) return { ...reply, error: { code: -32602, message: "Unknown tool" } };
  try {
    defineSessionPrompt(params.arguments?.prompt);
    return { ...reply, result: { content: [{ type: "text", text: "Plan proposed for player review. No session has started." }] } };
  } catch (error) {
    return { ...reply, result: { isError: true, content: [{ type: "text", text: error.message }] } };
  }
}

for await (const line of createInterface({ input: process.stdin })) {
  let reply;
  try { reply = respond(JSON.parse(line)); } catch { reply = { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid JSON" } }; }
  if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
}
