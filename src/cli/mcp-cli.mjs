// CLI entry point for `repotown mcp` stdio Model Context Protocol server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createStudiesMcpServer } from "../mcp/server.mjs";
import { emitOutput } from "./registry.mjs";

/** @type {import("./registry.mjs").CommandSpec} */
export const mcpCommand = {
  name: "mcp",
  category: "Integration",
  summary: "Start the lightweight stdio MCP server backed by the shared Study API",
  options: {
    "list-tools": {
      type: "boolean",
      description: "Inspect registered MCP tool definitions and exit without reading stdin",
    },
  },
  examples: [
    "repotown mcp",
    "repotown mcp --list-tools --json",
  ],
  async run({ values, cwd, repoRoot, stdout }) {
    let version = "0.6.0";
    try {
      const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
      if (pkg.version) version = pkg.version;
    } catch {}

    const server = createStudiesMcpServer({
      cwd,
      repoRoot,
      serverVersion: version,
    });

    if (values["list-tools"]) {
      await emitOutput({ tools: server.tools }, {
        values,
        stdout,
        formatText: d => d.tools.map((/** @type {any} */ t) => `${t.name}\t${t.description}`).join("\n"),
      });
      return;
    }

    await server.serveStdio({
      input: process.stdin,
      output: stdout,
    });
  },
};
