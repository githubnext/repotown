import { diagnosticTools } from "./debug.js";

const canvasPath = "/_repotown/canvas";

export async function reportLoadEvent(key, event) {
  const response = await fetch(`${canvasPath}/log`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ event }),
  });
  if (!response.ok) throw new Error(`Load event rejected (HTTP ${response.status})`);
}

export async function connect(key) {
  const headers = { Authorization: `Bearer ${key}` };
  const response = await fetch(canvasPath, { headers });
  if (!response.ok || !response.body) throw new Error(`Connection failed (HTTP ${response.status})`);
  const tools = new Map(diagnosticTools().map(tool => [tool.name, tool]));
  let buffer = "";
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  while (true) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    let newline;
    while ((newline = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      if (line) void reply(JSON.parse(line)).catch(error => console.warn("RepoTown: Copilot diagnostics reply failed", error));
    }
  }

  async function reply({ id, name, args }) {
    let result;
    try {
      const tool = tools.get(name);
      if (!tool) throw new Error(`Unknown diagnostic: ${name}`);
      result = { value: await tool.execute(args) };
    } catch (error) {
      result = { error: error.message };
    }
    const response = await fetch(canvasPath, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...result }),
    });
    if (!response.ok) throw new Error(`Reply rejected (HTTP ${response.status})`);
  }
}
