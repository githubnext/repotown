import { elements } from "./dom.js";
import { OCTICONS, octiconSvg } from "./octicons.js";
import { parseRef } from "./refs.js";
import { SESSION_PROMPT_LIMIT } from "./workflow.js";

const githubUrl = /https:\/\/(?:github\.com|[\w-]+\.github\.io)\/[^\s<>()]*/gi;
const cloverToken = new RegExp(String.raw`\[([^[\]]+)\]\((${githubUrl.source})\)|${githubUrl.source}|:([a-z][a-z0-9-]*):`, "gi");

function reference(label, href) {
  const number = /^https:\/\/github\.com\//i.test(href) ? parseRef(href).number : 0;
  const id = Number.isSafeInteger(number) && number > 0 ? `#${number}` : "";
  const title = id ? label.replace(new RegExp(`\\(${id}\\)|${id}\\b`, "g"), "").trim() : label;
  return { href, label, title, id };
}

function inline(text, format) {
  const parts = [];
  let offset = 0;
  for (const match of text.matchAll(format ? cloverToken : githubUrl)) {
    const [source, label, href, code] = match;
    if (offset < match.index) parts.push(text.slice(offset, match.index));
    offset = match.index + source.length;
    if (href) parts.push(label.trim() ? reference(label.trim(), href) : { href });
    else if (code) {
      const icon = code === "smile" ? "smiley" : code;
      parts.push(Object.hasOwn(OCTICONS, icon) ? { icon, label: code.replaceAll("-", " ") } : source);
    } else {
      const url = source.replace(/[.,;!?]+$/, "");
      parts.push({ href: url });
      offset = match.index + url.length;
    }
  }
  if (offset < text.length) parts.push(text.slice(offset));
  return parts;
}

export function parseCloverMessage(text, format = true) {
  return text.split(/\r?\n/).map(line => {
    const item = format && /^ {0,3}(?:[-*+]|(\d{1,9})[.)])\s+(\S.*)$/.exec(line);
    if (!item) return { parts: inline(line, format) };
    return { list: item[1] ? "ol" : "ul", start: item[1] ? Number(item[1]) : undefined, parts: inline(item[2], true) };
  });
}

export async function cloverConsole(viewer, key, footer) {
  const headers = { Authorization: `Bearer ${key}` };
  const response = await fetch("/.repotown/clover", { headers, mode: "same-origin", redirect: "error" });
  const catalog = await response.json();
  if (!response.ok) throw new Error(catalog.error);
  const host = viewer.el;
  const h = elements(host.ownerDocument);
  const canvas = host.querySelector(".ccity-gl");
  const skills = catalog.skills.map(name => `/${name}`);
  const sdk = catalog.commands.map(name => `/${name}`);
  const extraSkills = skills.filter(name => !sdk.includes(name));
  const builtins = new Map([
    ["/help", `Ask me about this town or ${catalog.repo} on GitHub. Try “Which PRs need review?” or “Suggest a task.”\nPress T to chat or / for commands. Use Tab to complete a command and Enter to send.\n${sdk.join(" · ")} · /controls for shortcuts · /skills for commands and skills`],
    ["/controls", "T: chat · /: commands · Tab/Shift+Tab: complete · Enter: send · Esc: close\n↑/↓: history · Page Up/Down: scroll · B: build on a free lot · R: rotate"],
    ["/skills", [
      `Built-in Copilot SDK commands: ${sdk.join(" ")}`,
      extraSkills.length && `Additional local skills: ${extraSkills.join(" ")}`,
      !skills.length && "No local skills yet. Add .repotown/skills/<name>/SKILL.md and restart the server.",
      "Type a command or skill followed by your request, then press Enter.",
    ].filter(Boolean).join("\n")],
  ]);
  const commands = [...new Set([...builtins.keys(), ...sdk, ...extraSkills])];
  const toggle = h("button", { class: "clover-toggle", "aria-label": "Chat with Clover", title: "Chat with Clover (T) or use a skill (/)", "aria-keyshortcuts": "T /" },
    h("img", { alt: "", src: "engine/assets/avatars/clover.jpg" }), h("kbd", {}, "/"));
  footer.prepend(toggle);
  const log = h("div", { class: "clover-log", role: "log", "aria-label": "Clover conversation" });
  const proposal = h("section", { class: "clover-plan", hidden: true, "aria-label": "Create Agent Session", "aria-live": "polite" });
  const input = h("input", { type: "text", maxLength: SESSION_PROMPT_LIMIT, autocomplete: "off", "aria-label": "Message Clover",
    placeholder: "Ask Clover about GitHub or type / for skills" });
  const send = h("button", { type: "submit" }, "Send");
  const close = h("button", { type: "button", "aria-label": "Close chat" }, "Esc");
  const suggestions = h("div", { class: "clover-suggestions" });
  const form = h("form", { hidden: true }, suggestions,
    h("div", { class: "clover-line" }, h("span", { "aria-hidden": "true" }, ">"), input, send, close));
  const chat = h("section", { class: "clover-console", "aria-label": "Clover chat" }, log, proposal, form);
  host.append(chat);
  const history = [];
  let chatId, cursor, draft, matches = [], completion = -1, busy = false;

  function renderPart(part) {
    if (typeof part === "string") return part;
    if (part.icon) return octiconSvg(host.ownerDocument, OCTICONS[part.icon], "currentColor", part.label);
    const { href, label, title, id } = part;
    const attrs = { href, target: "_blank", rel: "noopener noreferrer" };
    if (!label) return h("a", attrs, href);
    return h("a", { ...attrs, class: "clover-ref", title: label },
      title && h("span", {}, title), id && h("strong", {}, title ? ` ${id}` : id));
  }
  function message(who, text, transient = true) {
    const row = h("div", {}, h("strong", {}, `<${who}> `));
    let list;
    for (const [i, line] of parseCloverMessage(text, who === "Clover").entries()) {
      const { list: tag, start, parts } = line;
      if (tag) {
        if (list?.localName !== tag) {
          list = h(tag, tag === "ol" ? { start } : {});
          row.append(list);
        }
        list.append(h("li", {}, parts.map(renderPart)));
      } else {
        if (i && !list) row.append("\n");
        list = null;
        row.append(...parts.map(renderPart));
      }
    }
    log.append(row);
    if (log.childElementCount > 100) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
    if (transient) setTimeout(() => row.classList.add("past"), 10000);
    return row;
  }
  function choose(command) {
    input.value = `${command} `;
    updateSend();
    input.focus();
    suggestions.replaceChildren();
  }
  function updateSend() {
    send.disabled = busy && !builtins.has(input.value.trim());
  }
  function suggest() {
    updateSend();
    completion = -1;
    matches = input.value.startsWith("/") ? commands.filter(name => name.startsWith(input.value)) : [];
    suggestions.replaceChildren(...matches.map(name => h("button", { type: "button", onclick: () => choose(name) }, name)));
  }
  function open(prefix = "") {
    form.hidden = false;
    log.inert = false;
    cursor = history.length;
    input.value = prefix;
    if (!log.childElementCount) message("Clover", `Hi! Ask me about this town or ${catalog.repo} on GitHub. Read-only · Copilot Fusion uses credits.`);
    suggest();
    log.scrollTop = log.scrollHeight;
    input.focus();
  }
  function hide() {
    form.hidden = true;
    log.inert = true;
    input.value = "";
    canvas.focus({ preventScroll: true });
    log.scrollTop = log.scrollHeight;
  }
  function showPlan(prompt) {
    const error = h("div", { role: "alert" });
    const create = h("button", { type: "button", disabled: !viewer.createSession }, "Create session");
    const dismiss = h("button", { type: "button" }, "Dismiss");
    const hint = !viewer.createSession ? "Agent sessions aren’t available in this town."
      : viewer.live ? "Review before starting a cloud task. Uses credits." : "Simulated R&D lab · No GitHub changes";
    function clear() {
      proposal.hidden = true;
      proposal.replaceChildren();
      (form.hidden ? canvas : input).focus({ preventScroll: true });
    }
    dismiss.onclick = clear;
    create.onclick = () => {
      try { viewer.createSession(prompt); }
      catch (e) { error.textContent = e.message.replace(/^RepoTown: /, ""); return; }
      clear();
      hide();
    };
    proposal.replaceChildren(h("strong", {}, "Clover’s plan"), h("div", { class: "clover-steps", tabIndex: 0 }, prompt),
      h("small", {}, hint), error, h("div", { class: "clover-actions" }, create, dismiss));
    proposal.hidden = false;
    log.scrollTop = log.scrollHeight;
  }
  toggle.onclick = () => form.hidden ? open() : hide();
  close.onclick = hide;
  host.addEventListener("keydown", event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!form.hidden || event.target.closest("input,textarea,select,[contenteditable],dialog,[role=dialog]:not(.ccity-fs),[role=alertdialog]")) return;
    if (event.key !== "/" && event.key.toLowerCase() !== "t") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) open(event.key === "/" ? "/" : "");
  }, true);
  input.oninput = suggest;
  chat.onkeydown = event => {
    event.stopPropagation();
    if (event.isComposing) return;
    if (proposal.contains(event.target) && event.key !== "Escape") return;
    if (event.key === "Escape") hide();
    else if (event.key === "Tab" && matches.length && event.target === input) {
      if (event.shiftKey && completion < 0) completion = 0;
      completion = (completion + (event.shiftKey ? -1 : 1) + matches.length) % matches.length;
      choose(matches[completion]);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      if (cursor === history.length) draft = input.value;
      cursor = Math.max(0, Math.min(history.length, cursor + (event.key === "ArrowUp" ? -1 : 1)));
      input.value = history[cursor] ?? draft;
      suggest();
    } else if (event.key === "PageUp" || event.key === "PageDown") {
      log.scrollTop += (event.key === "PageUp" ? -1 : 1) * log.clientHeight;
    } else return;
    event.preventDefault();
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const text = input.value.trim();
    const local = builtins.get(text);
    if (busy && !local) return;
    hide();
    if (!text || text === "/") return;
    if (history.at(-1) !== text) history.push(text);
    if (history.length > 100) history.shift();
    if (local) {
      message("Clover", local);
      return;
    }
    message("You", text);
    const waiting = message("Clover", "Thinking…", false);
    busy = send.disabled = true;
    try {
      const { name, entities, people } = viewer.model;
      const items = [...entities, ...people].map(({ id, kind, ref, label, state }) => ({ id, kind, ref, label, state }));
      const response = await fetch("/.repotown/clover", {
        method: "POST", mode: "same-origin", redirect: "error", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ chat: chatId, prompt: text, town: { name, live: !!viewer.world.live, items } }),
      });
      const result = await response.json();
      if (response.status === 410 || response.status === 503) chatId = undefined;
      if (!response.ok) message("Clover", result.error);
      else {
        chatId = result.chat;
        if (result.answer) message("Clover", result.answer);
        if (result.plan) showPlan(result.plan);
      }
    } catch {
      message("Clover", "Could not reach the local server. Press T, then Up to try again.");
    } finally {
      waiting.remove();
      busy = send.disabled = false;
    }
  };
}
