import { SESSION_PROMPT_LIMIT } from "./workflow.js";
import { keyLabel } from "./dom.js";
import { withImages } from "./ui/images.js";
import { backBar, phoneLayout, slideClose, touchScreen } from "./ui/dialog.js";

function matchingSessionPrompts(prompts, item, intent = null) {
  const scoped = [], generic = [];
  for (const prompt of prompts) {
    if (prompt.kind !== item.kind || (prompt.state !== undefined && prompt.state !== item.state)) continue;
    if (!prompt.forAction) generic.push(prompt);
    else if (intent && prompt.extension === intent.extension && prompt.forAction === intent.id) scoped.push(prompt);
  }
  return scoped.concat(generic);
}

function conversation(h, octicon, cloud, resolveFacts) {
  const close = h("button", { type: "button", "aria-label": cloud ? "Close conversation" : "Close session" }, octicon("x", "currentColor"));
  const status = h("span", { role: "status" });
  const heading = h("h2");
  const context = h("div", { class: "ccity-task-context", hidden: true });
  // Keep source attribution local to this viewer, never in a prompt or cloud request.
  const sources = new Map();
  let rows, current, prompts = [];
  function prefill(item, intent, live = null) {
    const [match] = matchingSessionPrompts(prompts, item, intent);
    if (!match) return initialPrompt(item, live);
    return match.template.replace(/\{(label|repo|number|state)\}/g, (_, field) =>
      String(field === "number" && !item.number ? "" : item[field] ?? "").slice(0, 512))
      .slice(0, SESSION_PROMPT_LIMIT);
  }
  function showContext(source, review = false) {
    current = source && { source, review };
    context.replaceChildren();
    context.classList.toggle("ccity-task-review", review);
    const { facts, url, intent } = source || {};
    if (intent) context.append(h("div", { class: "ccity-task-goal" },
      h("strong", {}, "Goal: "), intent.title, h("small", {}, ` · From ${intent.extension}`),
      review ? null : h("div", {}, "Only your message goes to the agent. Include the goal and any limits you want it to follow.")));
    for (const { type, label, value, title } of facts ? rows(facts, review, intent) : []) {
      if (value === "") continue;
      const text = h("div", { title: title ?? "" });
      if (label != null) text.append(h("strong", {}, label), type === "field" ? ": " : "\n");
      text.append(String(value));
      context.append(text);
    }
    if (!review && url) context.append(h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, "View Dependabot alert \u2197"));
    context.hidden = !context.childElementCount;
    if (review && !context.hidden) context.prepend(h("strong", {}, `Review ${facts.itemRef || facts.itemLabel}`));
  }
  function showReview(id, ready) {
    const source = ready && sources.get(id);
    if (!source) {
      if (current) showContext(null);
      return;
    }
    const { facts, intent } = source;
    const latest = resolveFacts(facts.itemId);
    const sameItem = latest && latest.itemKind === facts.itemKind && latest.itemRepo === facts.itemRepo && latest.itemNumber === facts.itemNumber;
    showContext({ facts: { ...(sameItem ? latest : facts), initialState: facts.itemState }, intent }, true);
  }
  function setContext(resolve) {
    rows = resolve;
    if (current) showContext(current.source, current.review);
  }
  const log = h("div", { class: "ccity-chat-log", role: "log", tabIndex: 0, "aria-label": cloud ? "Cloud conversation" : "Simulated conversation" });
  const top = h("button", { type: "button", hidden: true, title: "Jump to the first message" }, octicon("arrow-right", "currentColor"), "Top");
  log.addEventListener("scroll", () => { top.hidden = log.scrollTop <= 0; });
  top.addEventListener("click", () => {
    log.scrollTop = 0;
    log.focus({ preventScroll: true });
  });
  const prompt = h("textarea", { rows: "2", maxlength: String(SESSION_PROMPT_LIMIT), required: true, "aria-label": "Message Copilot" });
  const error = h("div", { role: "alert", class: "ccity-is-status" });
  const label = h("span");
  const send = h("button", { type: "submit" }, label, octicon("arrow-right", "currentColor"));
  const hint = h("span", { class: "ccity-chat-hint" });
  const form = h("form", { class: "ccity-is-form" }, error,
    h("div", { class: "ccity-chat-composer" }, prompt, h("div", { class: "ccity-chat-controls" }, hint, send)),
    h("small", {}, cloud ? "Messages run in GitHub Copilot cloud and may use credits. No local agent runs."
      : "This session is simulated. No real agent runs and nothing is sent to GitHub."));
  const back = backBar(h, octicon, () => slideClose(el, () => el.close()), close.getAttribute("aria-label"));
  const el = h("dialog", { class: "ccity-details ccity-chat", "aria-label": cloud ? "Copilot cloud task" : "Simulated Copilot session" },
    back.el, h("div", { class: "ccity-details-bar" }, octicon("copilot", "currentColor"), cloud ? "Copilot / Cloud" : "Copilot / Simulation", status, close),
    h("div", { class: "ccity-chat-title" }, heading, top), context, log, form);
  el.addEventListener("close", () => { if (!el.open) showContext(null); });
  function mode(existing, waiting = false) {
    log.hidden = !existing;
    top.hidden = !existing || log.scrollTop <= 0;
    hint.textContent = waiting ? "Waiting for a branch ready for follow-ups" : `Enter to send, ${keyLabel("Shift+Enter", prompt.ownerDocument.defaultView)} for a new line`;
    prompt.placeholder = existing ? (cloud ? "Follow up on the same branch\u2026" : "Message Copilot\u2026") : "What should Copilot work on?";
    label.textContent = existing ? (cloud ? "Send follow-up" : "Send") : (cloud ? "Start cloud task" : "Start session");
  }
  // Keep unchanged turns in place when a cloud log grows or the simulation ticks.
  const messageText = new WeakMap();
  function message(index, you, text = "") {
    let row = log.children[index];
    if (!row) {
      row = h("div", { class: you ? "ccity-chat-you" : "ccity-chat-copilot" },
        h("strong", {}, you ? "You" : [octicon("copilot", "currentColor"), "Copilot"]), h("div"));
      log.append(row);
    }
    if (messageText.get(row) !== text) {
      row.lastChild.replaceChildren(...withImages(h, text));
      messageText.set(row, text);
    }
    return row;
  }
  function activity(row, kind, label, text) {
    let section = row.querySelector(`.ccity-chat-${kind}`);
    if (!text) { section?.remove(); return; }
    if (!section) {
      section = h("details", { class: `ccity-chat-${kind}` }, h("summary"), h(kind === "tools" ? "pre" : "div"));
      row.insertBefore(section, kind === "reasoning" ? row.children[1] : row.lastChild);
    }
    if (section.firstChild.textContent !== label) section.firstChild.textContent = label;
    if (section.lastChild.textContent !== text) section.lastChild.textContent = text;
  }
  function show(messages) {
    const overflow = log.scrollHeight - log.clientHeight;
    const bottom = overflow <= 0 || (log.scrollTop > 0 && overflow - log.scrollTop <= 20);
    let index = 0;
    for (const { prompt, output, reasoning, toolCalls } of messages) {
      message(index++, true, prompt);
      const row = message(index++, false, output);
      activity(row, "reasoning", "Reasoning", reasoning);
      activity(row, "tools", `Tool calls (${toolCalls?.length || 0})`, toolCalls?.join("\n\n"));
    }
    while (log.children.length > index) log.lastChild.remove();
    if (bottom) log.scrollTop = log.scrollHeight;
  }
  prompt.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    if (!event.repeat && !send.disabled) form.requestSubmit();
  });
  close.addEventListener("click", () => el.close());
  // On touch screens, wait for the player to tap the message before raising the keyboard.
  function focusPrompt() {
    if (!touchScreen(el)) prompt.focus();
    else (phoneLayout(el) ? back.button : close).focus({ preventScroll: true });
  }
  return { el, focusPrompt, status, heading, log, prompt, error, send, form, mode, show, setContext, showContext, showReview, sources,
    prefill, setPrompts: next => { prompts = next; } };
}

function initialPrompt(item, live = null) {
  const { kind, label, repo, number, state } = item;
  if (kind === "agent" && !item.lab) {
    const source = live?.data.agents?.find(a => a.id === item.id)?.source;
    return `/agentic-workflows edit the ${JSON.stringify(label)} agentic workflow in ${repo}${source ? ` at ${source}` : ""}.`;
  }
  if (kind === "dependency") {
    const request = state === "alert" ? "Fix the Dependabot security alert"
      : state === "outdated" ? "Update the outdated dependency" : "Review the dependency";
    return [
      `${request} for ${label} in ${repo}.`,
      item.url ? `Dependabot details: ${item.url}` : number ? `Dependabot alert: #${number}` : "",
      item.upstream ? `Upstream: ${item.upstream}` : "",
      item.ecosystem ? `Package ecosystem: ${item.ecosystem}` : "",
      item.version ? `Current version: ${item.version}` : "",
      item.latest && item.latest !== item.version ? `Latest reported version: ${item.latest}` : "",
      item.severity ? `Severity: ${item.severity}` : "",
    ].filter(Boolean).join("\n");
  }
  if (kind === "scan") {
    const request = state === "open" ? "Fix the code scanning alert" : `Review the ${state} code scanning alert`;
    return [
      `${request} ${JSON.stringify(label)} in ${repo}.`,
      item.url ? `Code scanning details: ${item.url}` : number ? `Code scanning alert: #${number}` : "",
      item.rule ? `Rule: ${item.rule}${item.tool ? ` (${item.tool})` : ""}` : "",
      item.severity ? `Severity: ${item.severity}` : "",
      item.path ? `Location: ${item.path}${item.line ? `:${item.line}` : ""}` : "",
      item.message ? `Message: ${item.message}` : "",
    ].filter(Boolean).join("\n");
  }
  if (kind === "advisory") {
    const request = state === "draft" ? "Fix the vulnerability in the security advisory's temporary private fork for"
      : state === "triage" ? "Assess the reported vulnerability" : `Review the ${state} security advisory`;
    return [
      `${request} ${JSON.stringify(label)} in ${repo}. Keep it private until the advisory is published.`,
      item.url ? `Advisory: ${item.url}` : item.ghsa ? `Advisory: ${item.ghsa}` : "",
      item.cve ? `CVE: ${item.cve}` : "",
      item.severity ? `Severity: ${item.severity}` : "",
      item.package ? `Affected package: ${item.package}${item.ecosystem ? ` (${item.ecosystem})` : ""}` : "",
      item.description ? `Description: ${item.description}` : "",
    ].filter(Boolean).join("\n");
  }
  if (kind === "issue" || kind === "pull") {
    const ref = number ? `${repo}#${number}` : `${JSON.stringify(label)} in ${repo}`;
    return `Work on ${kind === "issue" ? "issue" : "pull request"} ${ref}.`;
  }
  if (kind === "bank") {
    const names = list => list?.length ? list.map(x => x.name).join(", ") : "none";
    return [
      `Review the GitHub Actions secrets and variables in ${repo}. Find workflows that reference missing names and names no workflow uses.`,
      `Secrets: ${names(item.secrets)}`,
      `Variables: ${names(item.variables)}`,
    ].join("\n");
  }
  const subject = {
    hall: "CI on the default branch", run: "Actions run", deployment: "deployment to", feature: "feature",
    release: "release", queue: "work queue", memory: "repo memory branch", person: "work assigned to", agent: "agent session", playbook: "local playbook",
    meeting: "shared room",
  }[kind];
  const ref = kind === "run" && number ? ` #${number}` : item.tag && item.tag !== label ? ` (${item.tag})` : "";
  return `Investigate ${subject} ${JSON.stringify(label)}${ref} in ${repo}${state ? ` (state: ${state})` : ""}.`;
}

// Only the live presenter client advertises cloud tasks. Keep transcripts out of the
// city model and fetch them only while the owner has the conversation open.
function taskDialog(h, octicon, live, selected, resolveFacts) {
  const { el, focusPrompt, status, heading, log, prompt, error, send, form, mode, show, setContext, showContext, showReview, sources, prefill, setPrompts } = conversation(h, octicon, true, resolveFacts);
  const pull = h("button", { type: "button" }, "Create draft PR");
  const link = h("a", { class: "ccity-is-gh", target: "_blank", rel: "noopener noreferrer" }, "Open on GitHub \u2197");
  const actions = h("div", { class: "ccity-is-actions" }, link, pull);
  heading.textContent = live.repo;
  form.append(actions);
  let id, lot, source, timer, generation = 0, busy;

  function render() {
    const lab = live.tasks.find(t => t.id === id);
    if (id) showReview(id, lab?.ready);
    status.textContent = busy ? "Sending\u2026" : lab?.label || (id ? "Converted to PR" : "New task");
    mode(!!id, lab && !lab.ready);
    prompt.disabled = busy || (!!id && !lab);
    send.disabled = busy || (!!id && !lab?.ready);
    actions.hidden = !lab;
    pull.disabled = busy || !lab?.ready;
    if (lab) link.href = lab.url;
    if (lab?.error) error.textContent = lab.error;
  }

  async function read(n) {
    if (!el.open || n !== generation || busy) return;
    render();
    if (!live.tasks.some(t => t.id === id)) return;
    try {
      const { messages, logError } = await live.task({ type: "conversation", id });
      if (n !== generation || !el.open) return;
      error.textContent = logError || "";
      show(messages.map(m => m.output || m.reasoning || m.toolCalls?.length ? m : { ...m, output: "Waiting for cloud output\u2026" }));
    } catch (e) {
      if (n === generation) error.textContent = e.message;
    }
    if (n !== generation || !el.open) return;
    render();
    if (live.tasks.some(t => t.id === id)) timer = setTimeout(() => read(n), 5000);
  }

  async function submit(type) {
    if (busy || send.disabled) return;
    if (type !== "pull" && !prompt.value.trim()) { error.textContent = "Enter a message."; return; }
    clearTimeout(timer);
    const n = ++generation;
    const origin = source;
    busy = true; error.textContent = ""; render();
    try {
      const out = await live.task({ type, lot, id, prompt: prompt.value.trim() });
      if (type === "start" && origin && out.id) sources.set(out.id, origin);
      if (n !== generation || !el.open) return;
      if (out.number) { el.close(); selected(`pull-${out.number}`); return; }
      id = out.id;
      prompt.value = "";
      log.scrollTop = log.scrollHeight;
      if (type === "start" && source) el.close();
      selected(id, type === "start" ? source?.facts.itemId : null);
    } catch (e) {
      if (n === generation) error.textContent = e.message;
    }
    if (n !== generation || !el.open) return;
    busy = false; render();
    if (!prompt.disabled) prompt.focus();
    if (id && !error.textContent) read(n);
    else if (id) timer = setTimeout(() => read(n), 5000);
  }
  form.addEventListener("submit", event => { event.preventDefault(); submit(id ? "reply" : "start"); });
  pull.addEventListener("click", () => submit("pull"));
  el.addEventListener("close", () => {
    if (el.open) return;
    generation++; clearTimeout(timer);
    log.replaceChildren(); prompt.value = "";
  });
  function refresh() {
    const active = new Set(live.tasks.map(task => task.id));
    for (const key of sources.keys()) if (!active.has(key)) sources.delete(key);
    if (el.open && id) render();
  }
  return { el, refresh, setContext, setPrompts, open(at, existing, { item = null, facts = null, draft = "", intent = null } = {}) {
    lot = at; id = existing; busy = false;
    source = facts && { facts, intent, url: (item?.kind === "dependency" || item?.kind === "scan" || item?.kind === "advisory") && item.url };
    error.textContent = "";
    showContext(source);
    prompt.value = item ? (existing ? initialPrompt(item, live) : prefill(item, intent, live)) : draft;
    log.replaceChildren(); render(); el.showModal();
    const n = ++generation;
    if (id) read(n);
    if (!prompt.disabled) focusPrompt();
    if (item) prompt.scrollTop = 0;
    return true;
  } };
}

export function sessionStatus(session) {
  if (session.state === "pending") return `Pending · #${session.queuePosition} in queue`;
  return session.state === "running" ? "In progress" : session.state === "success" ? "Completed" : session.state;
}

function simulatedTaskDialog({ h, octicon, world, sync, selected, resolveFacts, economyMetrics }) {
  const { el, focusPrompt, status, heading, log, prompt, error, form, mode, show, setContext, showContext, showReview, sources, prefill, setPrompts } = conversation(h, octicon, false, resolveFacts);
  const metrics = h("div", { class: "ccity-economy" });
  heading.after(metrics);
  let lot, id, source;
  const responses = { pending: "Waiting for a task agent to arrive at the lab.", running: "Working on this in the simulation\u2026", success: "Simulation complete. No repository files were changed.",
    idle: "Ready for your next message.", failure: "The simulation failed. Send a message to try again." };
  function refresh() {
    for (const key of sources.keys()) if (!world.model.byId.get(key)?.sessionPrompt) sources.delete(key);
    if (!el.open || !id) return;
    const session = world.model.byId.get(id);
    if (!session?.sessionPrompt) { el.close(); return; }
    if (heading.textContent !== session.label) heading.textContent = session.label;
    metrics.replaceChildren(...economyMetrics(session));
    const text = sessionStatus(session);
    if (status.textContent !== text) status.textContent = text;
    showReview(id, session.state === "success");
    const turns = [...session.sessionHistory, { prompt: session.sessionPrompt, status: session.state }];
    show(turns.map((turn, i) => ({
      prompt: turn.prompt,
      output: ["pending", "running"].includes(turn.status) && i < turns.length - 1 ? "Received your request." : responses[turn.status],
      reasoning: !i ? "The first request queues a simulated task on this lot."
        : turns[i - 1].status === "pending" ? "This message updates the task on the same lot without changing its queue position."
        : turns[i - 1].status === "running" ? "The task is still running, so this message updates it on the same lot."
          : "This follow-up starts another simulated run in the existing lab.",
      toolCalls: [i ? `Simulation: world.replySession(${JSON.stringify(id)}, ${JSON.stringify(turn.prompt)})`
        : `Simulation: world.startSession(${JSON.stringify(turn.prompt)}, lot)`],
    })));
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    let started;
    try {
      if (id) world.replySession(id, prompt.value);
      else started = world.startSession(prompt.value, lot);
    } catch (e) { error.textContent = e.message.replace(/^RepoTown: /, ""); return; }
    if (id) {
      prompt.value = error.textContent = "";
      sync();
      log.scrollTop = log.scrollHeight;
      prompt.focus();
      return;
    }
    if (source) sources.set(started, source);
    el.close();
    selected(started);
  });
  return { el, refresh, setContext, setPrompts, open(at, existing, { item = null, facts = null, intent = null } = {}) {
    lot = at; id = existing;
    heading.textContent = "New agent session"; status.textContent = error.textContent = "";
    metrics.replaceChildren();
    source = facts && { facts, intent };
    showContext(source);
    prompt.value = item ? (existing ? initialPrompt(item) : prefill(item, intent)) : "";
    log.replaceChildren(); mode(!!id);
    el.showModal();
    if (id) refresh();
    focusPrompt();
    if (item) prompt.scrollTop = 0;
    return true;
  } };
}

export { taskDialog, simulatedTaskDialog, matchingSessionPrompts };
