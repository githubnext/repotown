import { createInterface } from "node:readline";
import { defineSessionPrompt, SESSION_PROMPT_LIMIT } from "../engine/workflow.js";
import { DASHBOARD_LANGUAGE, DASHBOARD_API_VERSION, DASHBOARD_VISUALIZATIONS } from "../engine/ui/dashboard.js";
import {
  contributesSchema, validateCampaignGameResult, validateCampaignGameTool,
  validateExtensionResult, validateExtensionTool, validateProposal,
} from "./clover-proposal.mjs";
import {
  createStudiesBackend, executeStudyTool, STUDY_MCP_TOOLS, validateStudyToolArgs,
} from "./studies-http.mjs";

let standaloneStudies = null;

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
  description: "Read the player's current WebMCP diagnostics. Use levels for campaign progress, level with ref for a lesson's design, TownByte sources and current attempt (omit ref for active lesson). UI includes supported points, approved manifest and pending game draft, if any. Use cardGames for current legal moves, rejection reasons and the last study. For dashboardSnapshot pass nextOffset as offset until null; compare simulationStateRevision across pages. For imported policyReport, omit ref to list cards and qualification evidence, then pass one ref.",
  inputSchema: { type: "object", additionalProperties: false, properties: {
    what: { type: "string", enum: ["ui", "cardGames", "levels", "level", "dashboards", "dashboard", "dashboardPanel", "dashboardSnapshot", "dashboardMetrics", "dashboardHistory", "dashboardPerformance", "policyReport"] },
    ref: { type: "string" }, panel: { type: "string" },
    match: { type: "string", description: "Substring of extension, contribution ID, point, lesson ID or goal." },
    customOnly: { type: "boolean" }, offset: { type: "integer", minimum: 0 },
    limit: { type: "integer", minimum: 1, maximum: 500 },
  } },
  annotations: { readOnlyHint: true, openWorldHint: false },
};
const extension = {
  name: "propose_extension", title: "Propose a RepoTown extension",
  description: `Propose the complete contributes array for the selected Planetarium. Preserve unaffected entries on reload. Each entry needs id, point and its payload, e.g. {"id":"triage","point":"picker.views","view":{"heading":"Triage","filter":{"kind":"issue","state":"open"}}}. For ${DASHBOARD_LANGUAGE} (point: dashboards), view needs apiVersion "${DASHBOARD_API_VERSION}", title and ordered panels with id, title, type (${DASHBOARD_VISUALIZATIONS.join(", ")}), optional options and targets [{refId, rawSql}]. Select x and value for line, logline (positive values) or scatter; label and value for bar; numeric value samples for histogram or boxplot (optional seriesField to group boxes, meanInterval only for independent samples). Use RepoTown SQL, not Grafana macros or grid positions.`,
  inputSchema: contributesSchema,
  annotations: { readOnlyHint: true, openWorldHint: false },
};
const check = validateExtensionTool("validate_extension");
const checkGame = validateCampaignGameTool("validate_game");

async function respond({ method, params, id }) {
  if (id == null) return;
  const reply = { jsonrpc: "2.0", id };
  if (method === "initialize") return { ...reply, result: {
    protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "repotown", version: "1.0.0" },
  } };
  if (method === "ping") return { ...reply, result: {} };
  if (method === "tools/list") return { ...reply, result: { tools: [plan, ui, extension, check, checkGame, ...STUDY_MCP_TOOLS] } };
  if (method !== "tools/call") return { ...reply, error: { code: -32601, message: "Unknown method" } };
  const text = value => ({ ...reply, result: { content: [{ type: "text", text: value }] } });
  if (STUDY_MCP_TOOLS.some(tool => tool.name === params?.name)) {
    const argError = validateStudyToolArgs(params.name, params.arguments);
    if (argError) return { ...reply, error: { code: -32602, message: argError } };
    if (process.env.REPOTOWN_CLOVER_DELEGATE_STUDIES === "1") return text("Study tool delegated.");
    try {
      standaloneStudies ??= createStudiesBackend();
      const { summaryForLlm } = await executeStudyTool(standaloneStudies, params.name, params.arguments ?? {});
      return {
        ...reply,
        result: {
          content: [{ type: "text", text: JSON.stringify(summaryForLlm) }],
          structuredContent: summaryForLlm,
        },
      };
    } catch (error) {
      return { ...reply, result: { isError: true, content: [{ type: "text", text: error.message }] } };
    }
  }
  // The SDK post-tool hook supplies the result from the current chat's viewer.
  if (params?.name === ui.name) {
    const { what = "ui", ref, panel, match, customOnly, offset = 0, limit = 50 } = params.arguments ?? {};
    if (!ui.inputSchema.properties.what.enum.includes(what) || ref !== undefined && typeof ref !== "string" ||
      panel !== undefined && typeof panel !== "string" || match !== undefined && typeof match !== "string" || customOnly !== undefined && typeof customOnly !== "boolean" ||
      !Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 500)
      return { ...reply, error: { code: -32602, message: "Invalid UI query filters" } };
    return text("UI unavailable.");
  }
  if (params?.name === check.name) return { ...reply, result: await validateExtensionResult(params.arguments) };
  if (params?.name === checkGame.name) return { ...reply, result: validateCampaignGameResult(params.arguments) };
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
