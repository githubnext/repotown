// Only the live presenter client advertises tasks. Keep transcripts out of the
// city model and fetch them only while the owner has the conversation open.
function taskDialog(h, live, selected) {
  const close = h("button", { type: "button", "aria-label": "Close conversation" }, "\u00d7");
  const status = h("span", { role: "status" });
  const log = h("div", { class: "ccity-chat-log", role: "log", "aria-label": "Cloud conversation" });
  const prompt = h("textarea", { class: "ccity-is-name", rows: "3", maxlength: "4000", required: "", "aria-label": "Message Copilot" });
  const error = h("div", { role: "alert", class: "ccity-is-status" });
  const send = h("button", { type: "submit" });
  const pull = h("button", { type: "button" }, "Create draft PR");
  const link = h("a", { class: "ccity-is-gh", target: "_blank", rel: "noopener noreferrer" }, "Open on GitHub \u2197");
  const context = h("div", { class: "ccity-task-context", hidden: true });
  const form = h("form", { class: "ccity-is-form" }, prompt,
    h("small", {}, "Messages run in GitHub Copilot cloud and may use credits. No local agent runs."),
    error, h("div", { class: "ccity-is-actions" }, link, pull, send));
  const el = h("dialog", { class: "ccity-details ccity-chat", "aria-label": "Copilot cloud task" },
    h("div", { class: "ccity-details-bar" }, "R&D / Copilot cloud", status, close),
    h("h2", {}, live.repo), context, log, form);
  let id, lot, source, timer, generation = 0, busy, last;

  function showContext(item) {
    if (item?.kind !== "dependency") {
      context.replaceChildren();
      context.hidden = true;
      return;
    }
    const details = [
      `${item.state === "alert" ? "Dependabot alert" : "Dependency"}: ${item.label}`,
      item.number ? `Alert #${item.number}` : "",
      item.ecosystem ? `Ecosystem: ${item.ecosystem}` : "",
      item.version ? `Current version: ${item.version}` : "",
      item.latest && item.latest !== item.version ? `Latest reported version: ${item.latest}` : "",
      item.severity ? `Severity: ${item.severity}` : "",
    ].filter(Boolean);
    context.replaceChildren(
      h("p", {}, details.join("\n")),
      ...(item.url ? [h("a", { href: item.url, target: "_blank", rel: "noopener noreferrer" }, "View Dependabot alert \u2197")] : []));
    context.hidden = false;
  }

  function initialPrompt(item) {
    if (item.kind === "dependency") {
      const request = item.state === "alert" ? "Fix the Dependabot security alert"
        : item.state === "outdated" ? "Update the outdated dependency" : "Review the dependency";
      const guidance = item.state === "alert"
        ? "Use the alert's vulnerable-version range and patched-version guidance to choose a safe update, then run relevant tests."
        : item.state === "outdated" ? "Update to a suitable reported version, then run relevant tests."
          : "Check whether an update is needed; avoid changing the dependency if it is already current.";
      return [
      `${request} for ${item.label} in ${item.repo || live.repo}.`,
      item.url ? `Dependabot details: ${item.url}` : item.number ? `Dependabot alert: #${item.number}` : "",
      item.ecosystem ? `Package ecosystem: ${item.ecosystem}` : "",
      item.version ? `Current version: ${item.version}` : "",
      item.latest && item.latest !== item.version ? `Latest reported version: ${item.latest}` : "",
      item.severity ? `Severity: ${item.severity}` : "",
      guidance,
      ].filter(Boolean).join("\n");
    }
    return `Work on ${item.kind === "issue" ? "issue" : "pull request"} ${item.repo || live.repo}#${item.number}.`;
  }

  function render() {
    const lab = live.tasks.find(t => t.id === id);
    status.textContent = busy ? "Sending\u2026" : lab?.label || (id ? "Converted to PR" : "New task");
    prompt.placeholder = id ? "Follow up on the same branch\u2026" : "What should Copilot work on?";
    send.textContent = id ? "Send follow-up" : "Start cloud task";
    send.disabled = prompt.disabled = busy || (!!id && !lab?.ready);
    pull.hidden = !lab;
    pull.disabled = busy || !lab?.ready;
    link.hidden = !lab;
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
      const key = JSON.stringify(messages);
      if (key !== last) {
        const bottom = log.scrollHeight - log.scrollTop <= log.clientHeight + 20;
        log.replaceChildren(...messages.flatMap(m => [
          h("div", { class: "ccity-chat-you" }, h("strong", {}, "You"), h("div", {}, m.prompt)),
          h("div", {}, h("strong", {}, "Copilot"), h("div", {}, m.output || "Waiting for cloud output\u2026")),
        ]));
        if (bottom) log.scrollTop = log.scrollHeight;
        last = key;
      }
    } catch (e) {
      if (n === generation) error.textContent = e.message;
    }
    if (n !== generation || !el.open) return;
    render();
    if (live.tasks.some(t => t.id === id)) timer = setTimeout(() => read(n), 5000);
  }

  async function submit(type) {
    if (busy || send.disabled) return;
    clearTimeout(timer);
    const n = ++generation;
    busy = true; error.textContent = ""; render();
    try {
      const out = await live.task({ type, lot, id, prompt: prompt.value.trim() });
      if (n !== generation || !el.open) return;
      if (out.number) { el.close(); selected(`pull-${out.number}`); return; }
      id = out.id;
      prompt.value = "";
      if (type === "start" && source) el.close();
      selected(id, type === "start" ? source : null);
    } catch (e) {
      if (n === generation) error.textContent = e.message;
    }
    if (n !== generation || !el.open) return;
    busy = false; render();
    if (id && !error.textContent) read(n);
    else if (id) timer = setTimeout(() => read(n), 5000);
  }
  form.addEventListener("submit", event => { event.preventDefault(); submit(id ? "reply" : "start"); });
  pull.addEventListener("click", () => submit("pull"));
  close.addEventListener("click", () => el.close());
  el.addEventListener("close", () => {
    if (el.open) return;
    generation++; clearTimeout(timer);
    log.replaceChildren(); last = prompt.value = "";
  });
  return { el, open(at, existing, item) {
    lot = at; id = existing; busy = false;
    source = item?.id;
    error.textContent = last = "";
    showContext(item);
    prompt.value = item ? initialPrompt(item) : "";
    log.replaceChildren(); render(); el.showModal();
    const n = ++generation;
    if (id) read(n);
    else prompt.focus();
    return true;
  } };
}

export { taskDialog };
