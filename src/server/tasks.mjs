// Presenter-only Copilot cloud work. The browser names a lot or an existing lab;
// repository, session IDs and branch names always come from the server or GitHub.

import { layout, lotAt, PITCH } from "../engine/layout.js";
import { lotsOf } from "../engine/world.js";
const fail = (status, message) => Object.assign(new Error(message), { status });
const validId = id => typeof id === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(id);
const states = new Map([
  ["queued", "idle"], ["in_progress", "running"], ["idle", "idle"], ["waiting_for_user", "idle"],
  ["completed", "success"], ["failed", "failure"], ["timed_out", "failure"], ["cancelled", "failure"],
]);

// `gh agent-task view --log` separates rendered blocks with empty lines.
// Keep the final reply visible and group the preceding published activity.
function conversationTurn(prompt, log) {
  const blocks = log.replaceAll("\r\n", "\n").trim().split(/\n{2,}/);
  const reasoning = [], tools = [], prose = [];
  const tool = /^(?:Bash: |Run Bash command$|View \S+$|Edit: |Create: |Progress update: |Call to |Run CodeQL analysis$|(?:Read logs from|Send input to|Stop) Bash session$|.*long-running Bash session$)/;
  const io = /^(Input|Output):$/;
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i], title = block.split("\n", 1)[0];
    if (title === "Thought" || title === "Reasoning") {
      reasoning.push(...prose.splice(0), block.slice(title.length).trim() || blocks[++i] || "");
      continue;
    }
    if (title.startsWith("Start '") && title.endsWith("' MCP server")) {
      tools.push(...block.split("\n"));
    } else if (tool.test(title) || io.test(blocks[i + 1])) {
      let call = block;
      // Markdown content is printed in a separate block, unlike code or shell output.
      const markdown = /^(View |Create: ).*\.md$/.test(title) || title.startsWith("Progress update: ");
      if (markdown && block === title && blocks[i + 1] && !tool.test(blocks[i + 1].split("\n", 1)[0]))
        call += `\n${blocks[++i]}`;
      while (io.test(blocks[i + 1]) && blocks[i + 2]) {
        call += `\n${blocks[i + 1]}\n${blocks[i + 2]}`;
        i += 2;
      }
      tools.push(call);
    } else {
      prose.push(block);
      continue;
    }
    reasoning.push(...prose.splice(0));
  }
  if (!tools.length && !reasoning.length) return { prompt, output: log };
  return { prompt, output: prose.join("\n\n"), reasoning: reasoning.join("\n\n"), toolCalls: tools };
}

export function cloudTasks(repo, run) {
  const labs = new Map(), endpoint = `agents/repos/${repo}/tasks`;
  let plan;
  const api = async (path, body) => JSON.parse(await run(["api", path, "-H", "X-GitHub-Api-Version: 2026-03-10",
    ...(body ? ["--method", "POST", "--input", "-"] : [])], body && JSON.stringify(body)));

  function apply(lab, task, prompt = lab.prompt) {
    if (!validId(task?.id) || !states.has(task.state)) throw fail(502, "Invalid Copilot cloud task response");
    const sessions = (task.sessions || []).filter(s => validId(s.id)).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const branch = task.artifacts?.find(a => a.type === "branch")?.data ?? sessions.at(-1);
    if (branch?.head_ref && branch.base_ref && branch.head_ref !== branch.base_ref) {
      lab.head = branch.head_ref;
      lab.base = branch.base_ref;
    }
    lab.pull = task.artifacts?.find(a => a.type === "pull")?.data;
    lab.state = task.state;
    lab.task = task.id;
    lab.prompt = prompt;
    lab.error = "";
    for (const s of sessions) if (!lab.sessions.has(s.id)) lab.sessions.set(s.id, { task: task.id, prompt: s.prompt || lab.prompt, output: "" });
  }

  async function refresh(lab) {
    const task = await api(`${endpoint}/${lab.task}`);
    if (task.id !== lab.task) throw fail(502, "Unexpected cloud task ID");
    apply(lab, task);
  }

  async function poll(pulls) {
    for (const lab of labs.values()) {
      if (!lab.number) {
        try { await refresh(lab); } catch (e) { lab.error = e.message; }
        const pull = pulls.find(p => (lab.pull?.global_id && p.id === lab.pull.global_id) ||
          (lab.pull?.id && String(p.fullDatabaseId) === String(lab.pull.id)) ||
          (lab.head && p.headRefName === lab.head && p.isCrossRepository === false && p.baseRefName === lab.base));
        if (pull) lab.number = pull.number;
      }
    }
  }

  function project(data) {
    const wanted = new Map(), agents = [...data.agents], tasks = [];
    for (const lab of labs.values()) {
      const { id, state, number, lot, error, task } = lab;
      const pull = number && data.pulls.find(p => p.number === number);
      if (pull) { wanted.set(pull.id, lot); labs.delete(id); continue; }
      const label = number ? `PR #${number}` : state === "in_progress" ? "reasoning" : state.replaceAll("_", " ");
      const url = `${data.host}/${repo}/copilot/tasks/${task}`;
      tasks.push({ id, label, url, error, ready: ready(lab) });
      agents.push({ id, name: `R&D · ${label}`, engine: "copilot", status: states.get(state), lab: true, url });
      wanted.set(id, lot);
    }
    const city = { ...data, agents };
    plan = layout(city, plan, undefined, wanted);
    return { data: city, tasks, lots: lotsOf(plan) };
  }

  function ready(lab) {
    return !lab.number && !lab.pull && !lab.error && !!lab.head && ["idle", "completed", "waiting_for_user"].includes(lab.state);
  }

  async function act(action) {
    const { type, id, prompt, lot } = action || {};
    const lab = labs.get(id);
    if (type !== "start" && (!lab || lab.number)) throw fail(404, "Unknown or converted R&D facility");
    if (type === "conversation") {
      await refresh(lab);
      const messages = [];
      let logError = "", current = false;
      for (const [session, turn] of lab.sessions) {
        if (turn.task === lab.task) current = true;
        if (!turn.output || turn.task === lab.task) {
          try {
            const output = await run(["agent-task", "view", session, `--repo=${repo}`, "--log", "--follow=false"]);
            turn.output = output.length > 64000 ? `[Earlier log output omitted]\n${output.slice(-64000)}` : output;
          } catch (e) { logError = e.message; }
        }
        messages.push(conversationTurn(turn.prompt, turn.output));
      }
      if (!current) messages.push({ prompt: lab.prompt, output: "" });
      return { id, messages, logError };
    }
    if (!["start", "reply", "pull"].includes(type)) throw fail(400, "Unknown cloud task action");
    if (type !== "pull" && (typeof prompt !== "string" || !prompt.trim() || prompt.length > 4000 || /[\x00-\x08\x0b-\x1f\x7f]/.test(prompt)))
      throw fail(400, "Enter a prompt of up to 4000 characters");
    if (type === "start") {
      const { bx, bz, slot } = lot || {};
      if (![bx, bz, slot].every(Number.isSafeInteger) || slot < 0 || slot > 3 ||
          !lotAt(plan, PITCH * bx + slot % 2 - 0.5, PITCH * bz + (slot >> 1) - 0.5))
        throw fail(409, "Choose an empty lot");
      const task = await api(endpoint, { prompt, create_pull_request: false });
      const next = { prompt, title: prompt.trim().split(/\r?\n/)[0].slice(0, 120), lot: { bx, bz, slot }, sessions: new Map() };
      apply(next, task);
      next.id = `lab-${next.task}`;
      labs.set(next.id, next);
      return { id: next.id };
    }
    await refresh(lab);
    if (!ready(lab))
      throw fail(409, "Wait for Copilot to finish work on its branch");
    if (type === "pull") {
      const pr = await api(`repos/${repo}/pulls`, { head: lab.head, base: lab.base, draft: true,
        title: lab.title, body: "Created from a Copilot cloud task in City." });
      if (!Number.isSafeInteger(pr.number) || pr.number < 1) throw fail(502, "GitHub returned no pull request number");
      lab.number = pr.number;
      return { id, number: pr.number };
    }
    const task = await api(endpoint, { prompt, head_ref: lab.head, base_ref: lab.base, create_pull_request: false });
    apply(lab, task, prompt);
    return { id };
  }
  return { project, poll, act };
}
