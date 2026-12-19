// A player-side client: only ordinary UI requests, never observer queries.
export function formatControls(controls) {
  const lines = [];
  function rows(prefix, items) {
    let group = "[]";
    for (const { role, name, groups = [], ...states } of items) {
      const next = JSON.stringify(groups);
      if (next !== group) lines.push(`${prefix}group ${next}`);
      group = next;
      const flags = Object.entries(states).map(([key, value]) => `${key}:${JSON.stringify(value)}`);
      lines.push([prefix + role, JSON.stringify(name), ...flags].join(" "));
    }
  }
  if (controls.scope) {
    rows("", [controls.scope, ...controls.rows]);
  } else {
    rows("-", controls.removed);
    rows("+", controls.added);
  }
  return lines.join("\n") || "No changes";
}

export async function play(port, ...args) {
  if (!/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535) throw new Error("Expected session port");
  const goal = args[0] === "goal" ? args.splice(0, 2)[1] : undefined;
  const [action, value, option] = args;
  const controls = "changes";
  let path, body;
  if (["snapshot", "changes"].includes(action) && args.length === 1) {
    path = "controls";
    body = { mode: action };
  } else if (["focus", "activate"].includes(action) && value && args.length <= 3) {
    path = "focus";
    body = { name: value, role: option, controls: action === "focus" ? "snapshot" : undefined };
  } else if (action === "press" && value && args.length <= 3 && (option === undefined || /^\d+$/.test(option))) {
    path = "press";
    body = { key: value, holdMs: option === undefined ? undefined : Number(option), controls };
  } else if (["type", "keys"].includes(action) && args.length === 2) {
    path = "type";
    body = { text: value, mode: action === "keys" ? "keys" : undefined, controls };
  } else if (!action && goal && !args.length) {
    path = "broadcast";
    body = { text: goal };
  } else {
    throw new Error("PORT [goal TEXT] [snapshot|changes|focus NAME [ROLE]|activate NAME [ROLE]|press KEY [MS]|type TEXT|keys TEXT]");
  }

  let progress = "";
  async function post(command, data) {
    const response = await fetch(`http://127.0.0.1:${port}/${command}`, {
      method: "POST", redirect: "error", headers: { "content-type": "application/json" }, body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(`${progress}${command}: ${result.error}`);
    const count = response.headers.get("x-trace-inputs");
    if (count !== null) progress = `Inputs: ${count}, trace: ${Math.ceil(Number(response.headers.get("x-trace-ms")) / 1000)}s\n`;
    return result;
  }
  if (goal !== undefined && path !== "broadcast") await post("broadcast", { text: goal });
  let result = await post(path, body);
  if (action === "activate") result = await post("press", { key: "Enter", controls });
  return progress + (path === "broadcast" ? "Broadcast sent" : formatControls(result.controls ?? result));
}

if (import.meta.main) {
  const [port, ...args] = process.argv.slice(2);
  try {
    console.log(await play(port, ...args));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
