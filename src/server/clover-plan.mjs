import { createInterface } from "node:readline";
import { defineSessionPrompt, SESSION_PROMPT_LIMIT } from "../engine/workflow.js";
import { points, validate } from "../engine/ui/manifest.js";
import { DASHBOARD_LANGUAGE, DASHBOARD_API_VERSION } from "../engine/ui/dashboard.js";
import hud from "../engine/ui/hud.json" with { type: "json" };
import { validateDashboards } from "./dashboard-validation.mjs";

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
  description: "Read the player's current WebMCP diagnostics. Use levels for campaign progress, level with ref for a lesson's design, TownByte sources and current attempt (omit ref for active lesson). UI includes supported contribution points and the approved Clover manifest, if any. For dashboardSnapshot pass nextOffset as offset until null; compare simulationStateRevision across pages. For imported policyReport, omit ref to list cards and qualification evidence, then pass one ref.",
  inputSchema: { type: "object", additionalProperties: false, properties: {
    what: { type: "string", enum: ["ui", "levels", "level", "dashboards", "dashboard", "dashboardPanel", "dashboardSnapshot", "dashboardMetrics", "dashboardHistory", "dashboardPerformance", "policyReport"] },
    ref: { type: "string" }, panel: { type: "string" },
    match: { type: "string", description: "Substring of extension, contribution ID, point, lesson ID or goal." },
    customOnly: { type: "boolean" }, offset: { type: "integer", minimum: 0 },
    limit: { type: "integer", minimum: 1, maximum: 500 },
  } },
  annotations: { readOnlyHint: true, openWorldHint: false },
};
const extension = {
  name: "propose_extension", title: "Propose a RepoTown extension",
  description: `Propose the complete contributes array for the selected Planetarium. Preserve unaffected entries on reload. Each entry needs id, point and its payload, e.g. {"id":"triage","point":"picker.views","view":{"heading":"Triage","filter":{"kind":"issue","state":"open"}}}. For ${DASHBOARD_LANGUAGE} (point: dashboards), view needs apiVersion "${DASHBOARD_API_VERSION}", title and ordered panels with id, title, type (stat, timeseries or table), optional options and targets [{refId, rawSql}]. Use RepoTown SQL, not Grafana macros or grid positions.`,
  inputSchema: { type: "object", required: ["contributes"], additionalProperties: false, properties: {
    contributes: { type: "array", minItems: 1, items: { type: "object", required: ["id", "point"],
      properties: { id: { type: "string" }, point: { type: "string", enum: points } } } },
  } },
  annotations: { readOnlyHint: true, openWorldHint: false },
};

const pickers = hud.contributes.filter(c => c.point === "picker.views");
const picks = new Set(pickers.map(c => `pick.${c.id}`));

async function validateProposal(contributes) {
  const { manifest, dashboards, metrics } = validate({ version: 1, id: "clover.planetarium", contributes }, picks);
  await validateDashboards(manifest.id, dashboards, metrics);
  const warnings = [];
  const names = new Map();
  function register(id, view, path = "") {
    for (const label of [view.heading, ...view.aliases ?? []]) {
      const name = label.trim().toLowerCase();
      const previous = names.get(name);
      if (path && previous && previous !== id)
        warnings.push(`${path}: "${label}" also names picker ${previous}. Use a distinct heading or alias.`);
      names.set(name, id);
    }
  }
  for (const { id, view } of pickers) register(id, view);
  for (const [index, entry] of manifest.contributes.entries()) {
    if (entry.point === "picker.views") register(entry.id, entry.view, `extension.contributes[${index}].view`);
  }
  return warnings;
}

async function respond({ method, params, id }) {
  if (id == null) return;
  const reply = { jsonrpc: "2.0", id };
  if (method === "initialize") return { ...reply, result: {
    protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "repotown", version: "1.0.0" },
  } };
  if (method === "ping") return { ...reply, result: {} };
  if (method === "tools/list") return { ...reply, result: { tools: [plan, ui, extension] } };
  if (method !== "tools/call") return { ...reply, error: { code: -32601, message: "Unknown method" } };
  const text = value => ({ ...reply, result: { content: [{ type: "text", text: value }] } });
  // The SDK post-tool hook supplies the result from the current chat's viewer.
  if (params?.name === ui.name) {
    const { what = "ui", ref, panel, match, customOnly, offset = 0, limit = 50 } = params.arguments ?? {};
    if (!ui.inputSchema.properties.what.enum.includes(what) || ref !== undefined && typeof ref !== "string" ||
      panel !== undefined && typeof panel !== "string" || match !== undefined && typeof match !== "string" || customOnly !== undefined && typeof customOnly !== "boolean" ||
      !Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 500)
      return { ...reply, error: { code: -32602, message: "Invalid UI query filters" } };
    return text("UI unavailable.");
  }
  try {
    if (params?.name === extension.name) {
      const warnings = await validateProposal(params.arguments?.contributes);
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
