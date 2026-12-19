import { createInterface } from "node:readline";
import { defineSessionPrompt, SESSION_PROMPT_LIMIT } from "../engine/workflow.js";
import { DASHBOARD_LANGUAGE, DASHBOARD_API_VERSION } from "../engine/ui/dashboard.js";
import { contributesSchema, validateExtensionResult, validateExtensionTool, validateProposal } from "./clover-proposal.mjs";

// Private stdio MCP server. Only the player can accept a proposal.
const plan = {
  name: "create_agent_session", title: "Create Agent Session",
  description: "Show the player a proposed agent session. Write the exact prompt as a short title followed by actionable plan steps. Only the player can start it.",
  inputSchema: { type: "object", required: ["prompt"], additionalProperties: false,
    properties: { prompt: { type: "string", minLength: 1, maxLength: SESSION_PROMPT_LIMIT } } },
  annotations: { readOnlyHint: true, openWorldHint: false },
};
const ui = {
  name: "ui", title: "Inspect RepoTown UI",
  description: "Read the player's current WebMCP diagnostics. Use cardGames to list contributed games, cardGame to inspect a definition and projected match, cardGameExplain to validate a move, and cardGameDecision to inspect the viewer's active policy. Use levels for campaign progress and level for lesson design. UI includes supported contribution points and the approved Clover manifest, if any.",
  inputSchema: { type: "object", additionalProperties: false, properties: {
    what: { type: "string", enum: ["ui", "levels", "level", "dashboards", "dashboard", "dashboardPanel", "dashboardSnapshot", "dashboardMetrics", "dashboardHistory", "dashboardPerformance", "policyReport", "cardGames", "cardGame", "cardGameExplain", "cardGameDecision"] },
    ref: { type: "string" }, panel: { type: "string" },
    action: { type: "string", minLength: 1, maxLength: 128 },
    cards: { type: "array", maxItems: 4, items: { type: "string", minLength: 1, maxLength: 128 } },
    target: { type: "string", minLength: 1, maxLength: 128 },
    match: { type: "string", description: "Substring of extension, contribution ID, point, lesson ID or goal." },
    customOnly: { type: "boolean" }, offset: { type: "integer", minimum: 0 },
    limit: { type: "integer", minimum: 1, maximum: 500 },
  } },
  annotations: { readOnlyHint: true, openWorldHint: false },
};
const extension = {
  name: "propose_extension", title: "Propose a RepoTown extension",
  description: `Propose the complete contributes array for the selected Planetarium. Preserve unaffected entries on reload. Each entry needs id, point and its payload, e.g. {"id":"triage","point":"picker.views","view":{"heading":"Triage","filter":{"kind":"issue","state":"open"}}}. For ${DASHBOARD_LANGUAGE} (point: dashboards), view needs apiVersion "${DASHBOARD_API_VERSION}", title and ordered panels with id, title, type (stat, timeseries or table), optional options and targets [{refId, rawSql}]. Use RepoTown SQL, not Grafana macros or grid positions.`,
  inputSchema: contributesSchema,
  annotations: { readOnlyHint: true, openWorldHint: false },
};
const check = validateExtensionTool("validate_extension");

async function respond({ method, params, id }) {
  if (id == null) return;
  const reply = { jsonrpc: "2.0", id };
  if (method === "initialize") return { ...reply, result: {
    protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "repotown", version: "1.0.0" },
  } };
  if (method === "ping") return { ...reply, result: {} };
  if (method === "tools/list") return { ...reply, result: { tools: [plan, ui, extension, check] } };
  if (method !== "tools/call") return { ...reply, error: { code: -32601, message: "Unknown method" } };
  const text = value => ({ ...reply, result: { content: [{ type: "text", text: value }] } });
  // The SDK post-tool hook supplies the result from the current chat's viewer.
  if (params?.name === ui.name) {
    const { what = "ui", ref, panel, match, customOnly, action, cards, offset = 0, limit = 50 } = params.arguments ?? {};
    if (!ui.inputSchema.properties.what.enum.includes(what) || ref !== undefined && typeof ref !== "string" ||
      panel !== undefined && typeof panel !== "string" || match !== undefined && typeof match !== "string" || customOnly !== undefined && typeof customOnly !== "boolean" ||
      action !== undefined && (typeof action !== "string" || !action || action.length > 128) ||
      cards !== undefined && (!Array.isArray(cards) || cards.length > 4 || cards.some(card => typeof card !== "string" || !card || card.length > 128)) ||
      !Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 500)
      return { ...reply, error: { code: -32602, message: "Invalid UI query filters" } };
    return text("UI unavailable.");
  }
  if (params?.name === check.name) return { ...reply, result: await validateExtensionResult(params.arguments) };
  try {
    if (params?.name === extension.name) {
      const { warnings } = await validateProposal(params.arguments?.contributes);
      return text(["Extension proposed for player review. Nothing has been installed.",
        ...warnings.map(warning => `Warning: ${warning}`)].join("\n"));
    }
    if (params?.name !== plan.name) return { ...reply, error: { code: -32602, message: "Unknown tool" } };
    defineSessionPrompt(params.arguments?.prompt);
    return text("Plan proposed for player review. No session has started.");
  } catch (error) {
    return { ...reply, result: { isError: true, content: [{ type: "text", text: error.message }] } };
  }
}

for await (const line of createInterface({ input: process.stdin })) {
  let reply;
  try { reply = await respond(JSON.parse(line)); } catch { reply = { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid JSON" } }; }
  if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
}
