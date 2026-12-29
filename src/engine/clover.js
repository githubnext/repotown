import { appleKeyboard, elements, keyLabel } from "./dom.js";
import { AVATARS, AVATAR_FILES, residentName } from "./catalog.js";
import { weatherTypes } from "./playbooks/on-call.js";
import { imageParts, imagePreview } from "./ui/images.js";
import { query, trackClover } from "./debug.js";
import { OCTICONS, octiconSvg } from "./octicons.js";
import { parseRef, resolveRef, urlOf } from "./refs.js";
import { stackBlockerReason } from "./model.js";
import { parseLabDraft, readLabReply } from "./lab.js";
import { SESSION_PROMPT_LIMIT } from "./workflow.js";
import { matchesSearch } from "./ui/action-browser.js";
import { controls, shortcuts, shortcutHint } from "./ui/shortcuts.js";
import { scope as soc2Scope, soc2Findings, soc2Sources } from "./ui/soc2.js";
import { OTEL_TABLES, otelRows } from "./minimap.js";
import { compile, rows, table } from "./query.js";
import {
  createCloverStudiesController, createStudyConversationContext, renderStudyCard, studyCompletions,
} from "./clover-studies.js";

function consumeWindowStudiesToken(win) {
  if (!win?.location) return null;
  try {
    if (new URLSearchParams(win.location.search).has("practice")) return null;
  } catch { /* ignore */ }
  const raw = win.location.hash.slice(1);
  let fresh = null;
  if (raw && !raw.startsWith("{") && !raw.startsWith("%7B") && !raw.startsWith("run:") && raw.includes("=")) {
    const params = new URLSearchParams(raw);
    fresh = params.get("studies");
    if (fresh !== null) {
      params.delete("studies");
      const nextHash = params.toString();
      win.history?.replaceState?.(win.history.state, "", win.location.pathname + win.location.search + (nextHash ? `#${nextHash}` : ""));
    }
  }
  if (!win.document?.querySelector?.('meta[name="repotown-studies"]')) return null;
  try {
    if (fresh) win.sessionStorage?.setItem("repotown-studies", fresh);
    return fresh || win.sessionStorage?.getItem("repotown-studies") || null;
  } catch {
    return fresh;
  }
}

if (typeof window !== "undefined") consumeWindowStudiesToken(window);

const GUIDE = "/clover", GUIDE_DESCRIPTION = "Choose a saved search or use + to browse all saved searches and actions.";
const PLAYER = 0, WORLD_COMMAND = 2, LOCAL_OP = 4;
const guideRequest = text => text === GUIDE ? "" : text.startsWith(`${GUIDE} `) ? text.slice(GUIDE.length).trim() : null;
let menus = 0;
const levelCommand = /^\/(levels|level)(?:\s+(.+))?$/;
const pagesRequest = /^(?:open |show me |start |learn |where is |how do i open )?(?:the )?(?:pages workshop|web dev(?:elopment)?(?: workshop| experience)?)[.!?]?$/i;
const blockerQuestion = /^(?:why is (?:this(?: pr)?|it|(?:pr )?(#\d+)) blocked|what(?: is|['’]s) blocking (?:this(?: pr)?|it|(?:pr )?(#\d+)))\??$/i;

const otelHelp = "Query simulated OpenTelemetry locally with /otel SELECT … FROM otelMetrics. Try /otel for examples.";
const soc2Help = "/soc2 checks the town locally. /soc2 on sets the SOC 2 goal and adds a monitoring tile. /soc2 off removes it.";
function otelReply(viewer, sql) {
  if (!sql || /^help$/i.test(sql)) return [
    "Read retained observations with one RepoTown SQL SELECT. /otel tables lists the available tables.",
    "/otel SELECT service, status, failed FROM otelServices",
    "/otel SELECT at, requests, failed FROM otelMetrics WHERE service = 'airport' AND complete ORDER BY at DESC LIMIT 5",
    "/otel SELECT service, gen_ai_request_model, traceId FROM otelLogs WHERE gen_ai_agent_name IS NOT NULL",
    "Times are production hours. Missing values are unknown, not zero. Spans are sampled.",
  ].join("\n");
  if (/^tables$/i.test(sql)) return `Simulated OTel tables: ${OTEL_TABLES.join(", ")}`;
  const p = viewer.world.production;
  if (!p?.otel) return p ? "Build the Observability Center from the production airport to collect signals." :
    "OTel queries require a town with simulated production and an Observability Center.";
  const compiled = compile(sql, { tables: OTEL_TABLES });
  if (compiled.selects.length !== 1) throw new Error("Run one OTel SELECT at a time.");
  const [select] = compiled.selects;
  const data = otelRows(p, viewer.model)[select.table];
  const limit = 10;
  let matched = false;
  const result = rows(compiled, { [select.table]: args => {
    const input = table(data, select.aggregate || select.projection ? args :
      { ...args, limit: Math.min(args.limit ?? Infinity, limit + 1) });
    matched = input.length > 0;
    return input;
  } });
  const title = `${select.table} · ${p.at} h${p.otel.collector.offline ? " · Collector offline" : ""}`;
  if (!matched || !result.length) return `${title}\nNo matching rows. Missing evidence does not mean zero failures.`;
  const lines = [title];
  for (const row of result.slice(0, limit)) {
    const line = Object.entries(row).map(([k, v]) => `${k}: ${v == null ? "unknown" : JSON.stringify(v)}`).join(" · ");
    lines.push(line.length > 360 ? `${line.slice(0, 359)}…` : line);
  }
  if (result.length > limit) lines.push(`Showing the first ${limit} rows. Narrow the query with WHERE.`);
  return lines.join("\n");
}

function mergeEvidence(model, pull) {
  const { stack, state, checks, review } = pull;
  const reasons = [];
  if (state !== "open") reasons.push(state);
  if (stack.conflict || pull.sourceMerge?.problem) reasons.push(stackBlockerReason(model, pull));
  if (stack.ciBlocked) reasons.push(`required checks: ${checks || "missing"}`);
  if (state === "open" && review !== "approved") reasons.push("approval required");
  const status = stack.ready ? "ready to merge" : `${state === "open" ? "blocked — " : ""}${reasons.join("; ")}`;
  const evidence = [status, !stack.ciBlocked && `checks: ${checks || "none"}`, `review: ${review || "none"}`];
  return `PR ${pull.ref || pull.id}: ${evidence.filter(Boolean).join(" · ")}.`;
}

function describeLesson(city, command, argument) {
  if (command === "levels") {
    const result = query(city, { what: "levels", match: argument });
    if (!("items" in result) || !result.items.length) return { text: "No matching levels. Try /levels." };
    return { text: result.items.map(row => {
      const status = row.progress?.blockedBy ? ` · needs ${row.progress.blockedBy}` : row.progress?.complete ? " · complete" : "";
      return `${row.number}. ${row.goal} (${row.id}${status})`;
    }).join("\n") };
  }
  const result = query(city, { what: "level", ref: argument });
  if (!("level" in result)) throw new Error("Level details unavailable.");
  const { level, attempt } = result;
  return { text: [level.goal, level.brief, attempt && `Now: ${attempt.action ?? "Complete"}`,
    level.townbyte && `TownByte: ${level.townbyte.base} → ${level.townbyte.head}`,
    ...(level.reviewCriteria ?? []).map(text => `- ${text}`)].filter(Boolean).join("\n"),
  practice: `?practice&level=${result.id}` };
}

const githubUrl = /https:\/\/(?:github\.com|[\w-]+\.github\.io)\/[^\s<>()]*/gi;
const shorthand = /(?<=^|[\s([{,:<])(?:(?:[a-z0-9-]{1,39}\/(?!\.{1,2}#)[a-z0-9_.-]{1,100})?#|GH-)[1-9]\d{0,14}\b/i;
const plainToken = new RegExp(`${githubUrl.source}|\`[^\`]*\`|(?<ref>${shorthand.source})`, "gi");
const bold = String.raw`\*\*(?<bold>[^\s*](?:[^*]|\*(?!\*))*?(?<=[^\s*]))\*\*`;
const cloverToken = new RegExp(String.raw`\[([^[\]]+)\]\((${githubUrl.source})\)|:(?<icon>[a-z][a-z0-9-]*):|${bold}|${plainToken.source}`, "gi");

function reference(label, href) {
  const number = /^https:\/\/github\.com\//i.test(href) ? parseRef(href).number : 0;
  const id = Number.isSafeInteger(number) && number > 0 ? `#${number}` : "";
  const title = id ? label.replace(new RegExp(`\\(${id}\\)|${id}\\b`, "g"), "").trim() : label;
  return { href, label, title, id };
}

function inline(text, format) {
  const parts = [];
  let offset = 0;
  for (const match of text.matchAll(format ? cloverToken : plainToken)) {
    const [source, label, href] = match;
    const { icon: code, ref, bold: strong } = match.groups;
    if (source.startsWith("`")) continue;
    if (offset < match.index) parts.push(text.slice(offset, match.index));
    offset = match.index + source.length;
    if (strong) parts.push({ bold: inline(strong, true) });
    else if (href) parts.push(label.trim() ? reference(label.trim(), href) : { href });
    else if (code) {
      const icon = code === "smile" ? "smiley" : code;
      parts.push(Object.hasOwn(OCTICONS, icon) ? { icon, label: code.replaceAll("-", " ") } : source);
    } else if (ref) parts.push({ ref });
    else {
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
    const parts = format ? imageParts(item ? item[2] : line, value => inline(value, true)) : inline(line, false);
    if (!item) return { parts };
    return { list: item[1] ? "ol" : "ul", start: item[1] ? Number(item[1]) : undefined, parts };
  });
}

// Without a Copilot connection, Clover still offers local commands and saved searches.
export async function cloverConsole(viewer, key, footer, {
  lab = null, mentor = null, director = false, pagesUrl = null, workshop = null,
  studiesServerApi = undefined, runStudyOverride = undefined,
} = {}) {
  if (workshop && key) throw new Error("Pages workshop chat is local only.");
  const headers = { Authorization: `Bearer ${key}` };
  let catalog = { repo: viewer.model.repo || viewer.model.name, skills: [], commands: [], chatOnly: false };
  if (key) {
    const response = await fetch("/.repotown/clover", { headers, mode: "same-origin", redirect: "error" });
    catalog = await response.json();
    if (!response.ok) throw new Error(catalog.error);
  }
  const host = viewer.el;
  const h = elements(host.ownerDocument);
  const win = host.ownerDocument.defaultView;
  const studiesToken = consumeWindowStudiesToken(win);
  const studiesMeta = host.ownerDocument.querySelector?.('meta[name="repotown-studies"]');
  const resolvedStudiesApi = studiesServerApi !== undefined
    ? studiesServerApi
    : (studiesToken && studiesMeta ? { endpoint: studiesMeta.getAttribute("content") || "/.repotown/studies", token: studiesToken } : null);
  let studyContext = createStudyConversationContext();
  let studiesController = createCloverStudiesController({
    viewer,
    serverApi: resolvedStudiesApi,
    context: studyContext,
    runStudyOverride,
  });
  let studyCatalogItems = [];
  let studyCatalogLoading = false;
  function ensureStudyCatalog() {
    if (studyCatalogLoading || studyCatalogItems.length) return;
    studyCatalogLoading = true;
    studiesController.catalogChoices().then(items => {
      studyCatalogItems = items;
      if (/^\/studies\s/i.test(input.value) && !menuDismissed) suggest();
    }).catch(() => {}).finally(() => { studyCatalogLoading = false; });
  }
  const enter = keyLabel(shortcuts.send.key, win);
  const chatHelp = `Press T to chat or / for commands. Use Tab to complete a command and ${enter} to send.`;
  const canvas = () => host.querySelector(".ccity-gl");
  const skills = catalog.skills.map(name => `/${name}`);
  const sdk = catalog.commands.map(name => `/${name}`);
  const extraSkills = skills.filter(name => !sdk.includes(name));
  const pagesGuide = "/pages for the local Pages workshop: learn HTML, CSS and JavaScript.";
  const guideHelp = `${GUIDE}: ${GUIDE_DESCRIPTION} Type “${GUIDE} open” and choose a suggestion.\nSelect a PR and ask “Why is this blocked?” for a local explanation.\n/levels [search] lists lessons. /level [id] shows the brief and review criteria.${pagesUrl ? `\n${pagesGuide}` : ""}`;
  const commandHelp = "/tiles [filter] explores the tile catalog · /soc2 for SOC 2 checks · /otel for telemetry queries · /cursor for position · /cursor tile to inspect · /cursor move right 3 to move · /lab for studies, swarms and scenarios · /clear clears the chat · /controls for shortcuts · /skills for commands and skills";
  const workshopHelp = "Ask /pages for a hint about this challenge. Ask again for a stronger hint. Try /pages checks or /pages publish for status. Chat stays in this browser.";
  const builtins = new Map(workshop ? [["/help", workshopHelp], ["/skills", workshopHelp]] : [
    ["/help", key
      ? `${catalog.chatOnly ? "Ask me about this town. Try “Which PRs need review?” or “Build a UI extension for open issues.”" : `Ask me about this town or ${catalog.repo} on GitHub. Try “Which PRs need review?” or “Build a UI extension for open issues.”`}\n${chatHelp}\n${guideHelp}\n${[...sdk, GUIDE].join(" · ")} · ${commandHelp}`
      : `${guideHelp}\nChat about GitHub needs the local preview with the Copilot SDK.\n${chatHelp}\n${GUIDE} · ${commandHelp}`],
    ["/controls", controls(win)],
    ["/skills", [
      `Local searches: ${GUIDE} ${GUIDE_DESCRIPTION}`,
      "Local campaign commands: /levels [search] · /level [id]",
      pagesUrl && pagesGuide,
      mentor && "Campaign: /mastery · /mastery profile [skill] · /mastery evidence [skill]",
      director && "The Growing Organization: /director · /difficulty · /contracts",
      "Local studies: /studies list · /studies create ID TEMPLATE · /studies run ID · /studies share ID",
      otelHelp,
      soc2Help,
      "Local Lab: /lab opens the control center · /lab draft JSON reviews a swarm or scenario",
      "Keyboard cursor: /cursor · /cursor tile · /cursor move <direction> [steps]",
      "Tile catalog: /tiles [filter]",
      "Chat maintenance: /clear",
      sdk.length && `Built-in Copilot SDK commands: ${sdk.join(" ")}`,
      extraSkills.length && `Additional local skills: ${extraSkills.join(" ")}`,
      key && !catalog.chatOnly && !skills.length && "No local skills yet. Add .repotown/skills/<name>/SKILL.md and restart the server.",
      `Type a command or skill followed by your request, then press ${enter}.`,
    ].filter(Boolean).join("\n")],
  ]);
  const weatherUsage = `/weather <${weatherTypes.join("|")}|auto>`;
  /** @type {Map<string, {level: number, run: (args: string) => string}>} */
  const localCommands = new Map([...builtins].map(([name, text]) => [name, { level: PLAYER, run: () => text }]));
  if (mentor) localCommands.set("/mastery", { level: LOCAL_OP, run: mentor });
  if (mentor && director) for (const name of ["director", "difficulty", "contracts"])
    localCommands.set(`/${name}`, { level: LOCAL_OP, run: args => mentor(`${name} ${args}`.trim()) });
  localCommands.set("/list", { level: PLAYER, run: () => {
    const names = viewer.model.people.filter(p => AVATARS.includes(p.avatar)).map(residentName);
    return `Residents (${names.length}): ${names.join(", ") || "none"}`;
  } });
  localCommands.set("/tiles", { level: LOCAL_OP, run: value => {
    hide();
    viewer.exploreTiles(value);
    return "";
  } });
  localCommands.set("/cursor", { level: LOCAL_OP, run: value => {
    const move = /^(?:move )?(left|right|up|down)(?: ([1-9]\d{0,2}))?$/i.exec(value);
    if (!move && value && value !== "info" && value !== "tile")
      return "Usage: /cursor [info|tile|move <left|right|up|down> [1-999]]";
    const steps = Number(move?.[2] ?? 1);
    const direction = move?.[1].toLowerCase();
    const info = move ? viewer.moveCursor(direction === "left" ? -steps : direction === "right" ? steps : 0,
      direction === "up" ? -steps : direction === "down" ? steps : 0) : viewer.cursorInfo();
    if (!info.enabled) return "Keyboard cursor is off. Turn it on in Settings → Preferences → Keyboard cursor.";
    if (!info.available) return "The keyboard cursor is unavailable in this view. Return to the town map.";
    const { tile } = info;
    if (value === "tile") return `Tile at x ${tile.x.toFixed(2)}, z ${tile.z.toFixed(2)}: ${tile.kind}${tile.id ? ` (${tile.id})` : ""}. ${tile.description}${tile.actions.length ? ` · Build: ${tile.actions.join(", ")}` : ""}`;
    return `Cursor: ${Math.round(info.x)}, ${Math.round(info.y)} px on a ${info.width} × ${info.height} map. ${tile.description}`;
  } });
  const clearChat = () => {
    hideTip();
    chatId = undefined;
    gameDraft = undefined;
    studyContext = createStudyConversationContext();
    studiesController = createCloverStudiesController({
      viewer,
      serverApi: resolvedStudiesApi,
      context: studyContext,
      runStudyOverride,
    });
    history.length = 0;
    log.replaceChildren();
    proposal.hidden = true;
    proposal.replaceChildren();
  };
  localCommands.set("/clear", { level: PLAYER, run: value => {
    if (value) return "Usage: /clear";
    clearChat();
    return "";
  } });
  localCommands.set("/weather", { level: WORLD_COMMAND, run: value => {
    if (!weatherTypes.includes(value) && value !== "auto") return `Usage: ${weatherUsage}`;
    if (!viewer.world.setWeather || (viewer.world.weather == null && !viewer.world.production))
      return "Weather requires a local simulated town with weather turned on.";
    (viewer.setWeather ?? viewer.world.setWeather)(value === "auto" ? null : value);
    return value === "auto" ? "Weather: auto. The simulation controls the sky again." : `Weather: ${value}.`;
  } });
  const commands = workshop ? [...builtins.keys(), "/clear", "/pages"] :
    [...new Set([...localCommands.keys(), ...sdk, GUIDE, ...extraSkills, "/levels", "/level", "/studies", "/otel", "/soc2", "/lab", ...(pagesUrl ? ["/pages"] : [])])];
  const commandDescriptions = {
    "/help": "Show chat help and examples.",
    "/controls": "Show keyboard shortcuts.",
    "/skills": "List enabled commands and skills.",
    "/list": "Show the residents in town.",
    "/tiles": "Explore available tiles, optionally filtered by name.",
    "/cursor": "Read the keyboard cursor, inspect its tile, or move it. Try /cursor move right 3.",
    "/clear": "Clear the conversation.",
    "/weather": `Override the town weather (operator): ${[...weatherTypes, "auto"].join(", ")}.`,
    [GUIDE]: GUIDE_DESCRIPTION,
    "/levels": "List campaign lessons, optionally matching a search.",
    "/level": "Show a lesson’s brief and review criteria.",
    "/mastery": "Inspect progress, ask for a hint or observe pacing in shadow mode.",
    "/director": "Inspect pacing, explain a choice, export history or change mode.",
    "/difficulty": "Choose relaxed, balanced, challenging, expert or custom.",
    "/contracts": "Inspect, accept, decline, postpone or request an offer.",
    "/studies": "List, create, run and share studies or open a dashboard.",
    "/otel": otelHelp,
    "/soc2": soc2Help,
    "/lab": "Open the Lab or review a synthetic swarm or scenario draft.",
    "/pages": workshop ? "Get the next challenge hint, checks or publishing status." : "Learn HTML, CSS and JavaScript in the local Pages workshop.",
  };
  const entries = commands.map(word => ({ word, kind: sdk.includes(word) || !skills.includes(word) ? "Command" : "Skill",
    description: commandDescriptions[word] ?? catalog.descriptions?.[word.slice(1)] ?? "" }))
    .sort((a, b) => a.word.localeCompare(b.word));
  const toggle = h("button", { class: "clover-toggle", "aria-label": "Chat with Clover", title: `${shortcutHint("chat", "Chat with Clover")} or ${shortcutHint("commands", "use a skill")}`, "aria-keyshortcuts": `${shortcuts.chat.key} ${shortcuts.commands.key}` },
    h("img", { alt: "", src: "engine/assets/avatars/clover.jpg" }), workshop ? "Chat with Clover" : h("kbd", {}, "/"));
  const log = h("div", { class: "clover-log", role: "log", "aria-label": "Clover conversation" });
  const proposal = h("section", { class: "clover-plan", hidden: true, "aria-label": "Create Agent Session", "aria-live": "polite" });
  const placeholder = workshop ? "Ask for a hint or type /…" : key ? "Ask Clover or type / for skills…" : "Find a saved search or type / for commands…";
  const menuId = `clover-commands-${++menus}`;
  const menu = h("div", { class: "clover-commands", id: menuId, role: "listbox", "aria-label": "Commands and skills", hidden: true });
  const input = h("input", { type: "text", maxLength: SESSION_PROMPT_LIMIT, autocomplete: "off", "aria-label": "Message Clover", placeholder,
    role: "combobox", "aria-autocomplete": "list", "aria-controls": menuId, "aria-expanded": "false" });
  const icon = name => octiconSvg(host.ownerDocument, OCTICONS[name], "currentColor");
  const send = h("button", { type: "submit", "aria-label": "Send", title: `Send (${enter})` }, icon("arrow-right"));
  const close = h("button", { type: "button", "aria-label": "Close chat", title: "Close chat (Esc)", "aria-keyshortcuts": "Escape" }, icon("x"));
  const suggestions = h("div", { class: "clover-suggestions" });
  const browse = workshop ? null : h("button", { type: "button", "aria-label": "Browse actions and saved searches", title: shortcutHint("browse", "", win), "aria-keyshortcuts": shortcuts.browse.key,
    onclick() { viewer.browseActions(hide); } }, icon("plus"));
  const form = h("form", { hidden: true }, suggestions, menu,
    h("div", { class: "clover-line" }, browse, input, close, send));
  const chat = h("section", { class: "clover-console", "aria-label": "Clover chat" }, log, proposal, form);
  host.append(chat);
  const history = [];
  let chatId, cursor, draft, matches = [], completion = -1, busy = false;
  let menuItems = [], active = 0, menuDismissed = false;
  let selectedSearch, tipTarget;
  const messages = new WeakMap();
  const hideTip = () => { if (tipTarget) viewer.hideTooltip(tipTarget); tipTarget = null; };
  // In-town references reuse the building tooltip; the item's label stays the accessible description.
  function tip(el, ref, hint) {
    const show = () => { if (viewer.showTooltip(ref, el, hint)) tipTarget = el; };
    for (const type of ["mouseenter", "focus"]) el.addEventListener(type, show);
    for (const type of ["mouseleave", "blur"]) el.addEventListener(type, () => { if (tipTarget === el) hideTip(); });
    return el;
  }

  function renderPart(part) {
    if (typeof part === "string") return part;
    if (part.bold) return h("strong", { class: "clover-bold" }, part.bold.map(renderPart));
    if (part.ref) {
      const ref = part.ref.replace(/^GH-(?=\d+$)/i, "#");
      const item = resolveRef(viewer.model, ref);
      if (item?.kind === "issue" || item?.kind === "pull") {
        return tip(h("button", { type: "button", class: "clover-ref", "aria-description": item.label,
          onclick: () => { collapse(); viewer.guide(`entity:${item.id}`); } }, part.ref), item.id, "Click to show in town");
      }
      const { repo, number } = parseRef(ref);
      const target = repo || (viewer.model.host === "https://github.com" && viewer.model.repo);
      if (!target) return part.ref;
      const href = urlOf({ kind: "issue", number }, "https://github.com", target);
      return h("a", { href, target: "_blank", rel: "noopener noreferrer" }, part.ref);
    }
    if (part.src) return imagePreview(h, part);
    if (part.icon) return octiconSvg(host.ownerDocument, OCTICONS[part.icon], "currentColor", part.label);
    const { href, label, title, id } = part;
    const attrs = { href, target: "_blank", rel: "noopener noreferrer" };
    const item = /^https:\/\/github\.com\//i.test(href) ? resolveRef(viewer.model, href) : null;
    const link = !label ? h("a", attrs, href) : h("a", { ...attrs, class: "clover-ref", ...item ? { "aria-description": label } : { title: label } },
      title && h("span", {}, title), id && h("strong", {}, title ? ` ${id}` : id));
    return item ? tip(link, item.id, "Click to open on GitHub \u2197") : link;
  }
  function bubble(who, avatar) {
    const file = who === "Clover" ? "assets/avatars/clover.jpg" : AVATAR_FILES[avatar];
    const face = file ? h("img", { alt: "", src: `engine/${file}` }) : icon(who === "You" ? "person" : "agent");
    return h("span", { class: "clover-who", role: "img", "aria-label": who, title: who }, face);
  }
  function renderText(container, text, format) {
    if (workshop) {
      container.append(text);
      return container;
    }
    let list;
    for (const [i, line] of parseCloverMessage(text, format).entries()) {
      const { list: tag, start, parts } = line;
      if (tag) {
        if (list?.localName !== tag) {
          list = h(tag, tag === "ol" ? { start } : {});
          container.append(list);
        }
        list.append(h("li", {}, parts.map(renderPart)));
      } else {
        if (i && !list) container.append("\n");
        list = null;
        container.append(...parts.map(renderPart));
      }
    }
    return container;
  }
  function append(row, entry, before = null) {
    messages.set(row, entry);
    log.insertBefore(row, before);
    if (log.childElementCount > 100) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
    return row;
  }
  function message(who, text, transient = true, { avatar = null, literal = false } = {}) {
    const body = h("div", {}, bubble(who, avatar));
    if (literal) body.append(h("code", {}, text));
    else renderText(body, text, who === "Clover");
    const row = append(body, { who, text });
    if (transient) setTimeout(() => row.classList.add("past"), 10000);
    return row;
  }
  // Like the Copilot app, a reasoning block stays collapsed under its summary heading.
  function reasoning(text, before) {
    const [, title, rest] = /^\*\*([^*\n]+)\*\*[ \t]*\r?\n?([\s\S]*)$/.exec(text) ?? [null, "", text];
    const body = renderText(h("div", {}), rest.trim() || title, true);
    return append(h("div", { class: "clover-reasoning" }, h("details", {},
      h("summary", {}, h("span", {}, "Reasoning"), title ? h("span", {}, title) : null), body)), { who: "Clover", kind: "reasoning", text }, before);
  }
  function explainPull(text, ref) {
    message("You", text);
    const pull = resolveRef(viewer.model, ref ?? query(viewer.debugId, "navigation").selected);
    if (pull?.kind !== "pull") {
      message("Clover", ref ? `No pull request matches ${ref} in this town.` : "Select a pull request or ask “What is blocking #2?”");
      return;
    }
    const row = message("Clover", mergeEvidence(viewer.model, pull));
    const pullId = pull.id;
    function action(id, label, relatedIssue = false) {
      return h("button", { type: "button", class: "clover-ref", "data-control": id, onclick() {
        hide();
        if (!viewer.inspectPull(pullId, relatedIssue)) {
          message("Clover", "That item is no longer available in this town.");
          open();
        }
      } }, label);
    }
    row.append("\n", action("inspectPull", "Inspect PR"));
    if (viewer.model.byId.get(pull.closes)?.kind === "issue") row.append(" · ", action("relatedIssue", "Show related issue", true));
  }
  function checkSoc2(text) {
    message("You", text, true, { literal: true });
    const arg = text.slice(5).trim().toLowerCase();
    if (arg && arg !== "on" && arg !== "off") return message("Clover", soc2Help);
    const report = viewer.soc2(arg ? arg === "on" : undefined);
    if (!report) return message("Clover", "SOC 2 monitoring is off for this town.");
    const row = message("Clover", `SOC 2 · ${report.summary}\n${soc2Scope(report)}`, true, { literal: true });
    function link(id, label) {
      return h("button", { type: "button", class: "clover-ref", "data-id": id, onclick() {
        if (!viewer.model.byId.has(id)) {
          message("Clover", "That item is no longer available. Run /soc2 again.");
          return;
        }
        hide();
        viewer.select(id);
        viewer.focus(id);
        viewer.inspect(id);
      } }, h("span", {}, label));
    }
    row.append(soc2Sources(h), ...soc2Findings(h, report, viewer.world.model.byId, link, true));
    if (report.tileId) row.append(link(report.tileId, "Open SOC 2 tile"), " · Checks every 6 town hours · /soc2 off to stop");
    else row.append("Use /soc2 on to add the monitoring tile and see all findings.");
    log.scrollTop = log.scrollHeight;
  }
  // The input path supplies the permission level, never a resident ID, job or message field.
  function runLocal(text, level) {
    const [name, ...args] = text.split(/\s+/);
    const command = localCommands.get(name);
    if (!command || (args.length && builtins.has(name))) return false;
    if (level < command.level) message("Clover", `${name} requires an operator.`);
    else if (args.length && name === "/list") message("Clover", `Usage: ${name}`);
    else {
      try {
        const reply = command.run(args.join(" "));
        if (reply) message("Clover", name === "/help" ? `${reply}\n/list for residents · ${weatherUsage} (operator only)` : reply);
      } catch (error) {
        message("Clover", error.message);
      }
    }
    return true;
  }
  viewer.world.on("playbook:completed", ({ action, owner, result }) => {
    if (action !== "chat") return;
    const person = viewer.model.byId.get(owner);
    message(`NPC: ${person?.kind === "person" ? residentName(person) : owner}`, result, true, { avatar: person?.avatar });
    if (result.startsWith("/") && !runLocal(result, PLAYER)) message("Clover", "That command is unavailable to NPCs.");
  });
  function replaceDraft(value) {
    input.value = value;
    // Notify the field controls without restarting the current Tab completion cycle.
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function closeMenu() {
    menuItems = [];
    menu.hidden = true;
    menu.replaceChildren();
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function highlight(index) {
    active = index;
    for (const [i, row] of [...menu.children].entries()) row.setAttribute("aria-selected", String(i === index));
    menu.children[index].scrollIntoView?.({ block: "nearest" });
    input.setAttribute("aria-activedescendant", `${menuId}-${index}`);
  }
  function renderMenuItems(items) {
    menuItems = items;
    if (!menuItems.length) return closeMenu();
    menu.replaceChildren(...menuItems.map((entry, i) => h("div", { role: "option", id: `${menuId}-${i}`, title: entry.description,
      onpointerdown: event => event.preventDefault(), onpointermove: () => i === active || highlight(i),
      onclick: () => choose({ word: entry.word, value: entry.value ?? entry.word, search: null }) },
    h("strong", {}, entry.word), h("span", {}, entry.description), h("small", {}, entry.kind))));
    menu.hidden = false;
    input.setAttribute("aria-expanded", "true");
    highlight(0);
  }
  // Like the Copilot app, list matching commands and skills while the player types the leading slash token.
  function showMenu(prefix) {
    const name = prefix.slice(1);
    const starts = entries.filter(entry => entry.word.toLowerCase().startsWith(prefix));
    const contains = name ? entries.filter(entry => !starts.includes(entry) && entry.word.slice(1).toLowerCase().includes(name)) : [];
    renderMenuItems([...starts, ...contains]);
  }
  function choose({ word, value, search }, cycling = false) {
    closeMenu();
    replaceDraft(`${value} `);
    selectedSearch = search && { search, draft: input.value };
    updateSend();
    input.focus();
    if (!search && (word === GUIDE || word === "/studies" || /^\/studies\s+[a-z]+$/i.test(word)) && (!cycling || matches.length === 1)) suggest();
    else suggestions.replaceChildren();
  }
  function updateSend() {
    const trimmed = input.value.trim();
    send.disabled = busy && !builtins.has(trimmed) && !/^\/studies(?:\s|$)/i.test(trimmed);
  }
  function suggest() {
    selectedSearch = null;
    updateSend();
    completion = -1;
    const explicit = input.value.startsWith(`${GUIDE} `);
    const slash = !explicit && input.value.startsWith("/");
    const prefix = (explicit ? input.value.slice(GUIDE.length + 1).trimStart() : input.value).toLowerCase();
    if (slash && !/\s/.test(input.value) && !menuDismissed) showMenu(prefix);
    else if (!workshop && /^\/studies\s/i.test(input.value) && !menuDismissed) {
      ensureStudyCatalog();
      renderMenuItems(studyCompletions(input.value, studyContext, studyCatalogItems) ?? []);
    } else closeMenu();
    if (workshop || slash || !/\p{L}/u.test(prefix)) {
      matches = [];
      suggestions.replaceChildren();
      return;
    }
    const searches = !slash && (explicit || !key) ? viewer.ui.searches : [];
    const choices = [];
    for (const search of searches) {
      const heading = search.heading.toLowerCase();
      const duplicate = searches.some(s => s !== search && s.heading.toLowerCase() === heading);
      choices.push({ word: duplicate ? `${search.heading} (${search.id})` : search.heading, search });
    }
    matches = choices.filter(({ word, search }) => word.toLowerCase().startsWith(prefix) ||
      (search && prefix.length >= 2 && matchesSearch(search, prefix))).map(({ word, search }) =>
      ({ word, search, value: search ? `${GUIDE} ${word}` : word }));
    suggestions.replaceChildren(...matches.map(match => h("button", { type: "button", onclick: () => choose(match) }, match.word)));
  }
  function open(prefix = "") {
    form.hidden = false;
    log.inert = false;
    cursor = history.length;
    input.value = prefix;
    menuDismissed = false;
    if (!log.childElementCount) message("Clover", workshop ? workshopHelp : key ? `Hi! Ask me about this town, UI extensions or ${catalog.repo} on GitHub. GitHub is read-only · Copilot uses credits.`
      : "Hi!");
    suggest();
    log.scrollTop = log.scrollHeight;
    input.focus();
  }
  function collapse() {
    hideTip();
    form.hidden = true;
    log.inert = true;
    closeMenu();
    canvas()?.focus({ preventScroll: true });
    log.scrollTop = log.scrollHeight;
  }
  function hide() {
    input.value = "";
    collapse();
  }
  const { planetariums } = viewer;
  let tileId = "clover.planetarium", gameDraft;
  try { if (!workshop) await planetariums.ready; }
  catch (error) { message("Clover", `Could not restore the Planetarium: ${error.message}`, false); }
  if (key) planetariums.edit = id => {
    if (busy) { message("Clover", "Wait for Clover to finish."); return; }
    tileId = id;
    open(`Update the Planetarium extension ${id}: `);
  };
  footer.prepend(toggle);
  trackClover(viewer, () => ({
    open: !form.hidden, busy, proposal: proposal.hidden ? null : proposal.getAttribute("aria-label"),
    items: Array.from(log.children, row => ({ ...messages.get(row) })),
  }));
  function tileComparison(tiles) {
    const preview = h("div", { class: "clover-tiles" });
    const select = h("select", { "aria-label": "Tile to compare" },
      tiles.map(({ id, view }, i) => h("option", { value: i }, `${id} (${view.kind})`)));
    const images = h("div", { class: "clover-tile-pair" }), size = h("div");
    function render() {
      const { view } = tiles[select.selectedIndex];
      const { kind, state } = view;
      const ref = view.ref ?? viewer.model.entities.find(e => e.kind === kind && (!state || e.state === state))?.id;
      try {
        const { dimensions, dataUrl, currentDataUrl } = query(viewer.debugId, { what: "tile", tile: view, ref, compare: true });
        const figure = (label, src) => h("figure", {}, h("img", { src, alt: `${label} ${kind} tile` }), h("figcaption", {}, label));
        images.replaceChildren(figure("Current", currentDataUrl), figure("Proposed", dataUrl));
        const { width, depth, height } = dimensions;
        size.textContent = `${ref ?? kind} · ${width} × ${depth} footprint · ${Number(height.toFixed(3))} high`;
      } catch (error) {
        images.replaceChildren();
        size.textContent = `Cannot preview ${kind}: ${error.message}`;
      }
    }
    select.onchange = render;
    preview.append(...(tiles.length > 1 ? [select] : []), size, images);
    render();
    return preview;
  }
  // Preview proposed faces as the hand renders them, with copy counts from proposed decks.
  function cardComparison(contributes) {
    const faces = contributes.filter(entry => entry.point === "city.cards");
    if (!faces.length || !viewer.cards?.preview) return null;
    const copies = new Map();
    for (const { view } of contributes.filter(entry => entry.point === "city.decks"))
      for (const id of view.cards) {
        const decks = copies.get(id) ?? new Map();
        copies.set(id, decks.set(view.title, (decks.get(view.title) ?? 0) + 1));
      }
    const rules = Object.assign({}, ...contributes.filter(entry => entry.point === "city.cardGames").map(entry => entry.view.cards ?? {}));
    try {
      return h("section", { class: "clover-cards", "aria-label": "Proposed cards" }, viewer.cards.preview(faces.map(({ id, view }) => {
        const rule = rules[id], decks = Array.from(copies.get(id) ?? [], ([title, count]) => `${count} in ${title}`);
        const subtitle = view.subtitle || (rule ? [rule.type, ...(rule.tags ?? [])].filter(Boolean).join(" · ") : "");
        return { ...view, id, subtitle, caption: [id, ...decks].join(" · ") };
      })));
    } catch (error) {
      return h("div", { role: "alert" }, `Cannot preview cards: ${error.message.replace(/^RepoTown: /, "")}`);
    }
  }
  function showProposal({ plan, contributes, summary, proposal: proposalId }) {
    const approval = { chat: chatId, proposal: proposalId };
    const manifest = contributes && { version: 1, id: tileId, contributes };
    const approved = planetariums.manifest(tileId);
    gameDraft = contributes?.some(entry => entry.point === "city.cardGames") ? { manifest, approved } : undefined;
    const action = approved ? "Reload" : "Install";
    const error = h("div", { role: "alert" });
    const create = h("button", { type: "button", disabled: !manifest && !viewer.createSession }, manifest ? `${action} extension` : "Create session");
    const dismiss = h("button", { type: "button" }, "Dismiss");
    const hint = manifest ? planetariums.browser ? "Saves in this browser for this town. No files are written."
      : `Writes ${manifest.id}.json under .repotown/extensions/ in the local ${catalog.repo} checkout. No commit or push.`
      : !viewer.createSession ? "Agent sessions aren’t available in this town."
      : viewer.live ? "Review before starting a cloud task. Uses credits." : "Simulated R&D lab · No GitHub changes";
    function clear() {
      gameDraft = undefined;
      proposal.hidden = true;
      proposal.replaceChildren();
      (form.hidden ? canvas() : input)?.focus({ preventScroll: true });
    }
    dismiss.onclick = clear;
    create.onclick = async () => {
      try {
        if (manifest) {
          if (busy) throw new Error("Wait for Clover to finish.");
          if (gameDraft && approved !== planetariums.manifest(manifest.id))
            throw new Error("The Planetarium changed. Ask Clover to revise the current version.");
          busy = create.disabled = dismiss.disabled = true;
          updateSend();
          try {
            await planetariums.save(manifest, summary, approval);
            viewer.guide(`entity:${manifest.id}`);
            message("Clover", `${action}ed the extension. Open the Planetarium to edit it with me.`);
          } finally {
            busy = create.disabled = dismiss.disabled = false;
            updateSend();
          }
        } else viewer.createSession(plan);
      }
      catch (e) { error.textContent = e.message.replace(/^RepoTown: /, ""); return; }
      clear();
      hide();
    };
    const title = manifest ? "Clover’s UI extension" : "Clover’s plan";
    proposal.setAttribute("aria-label", manifest ? title : "Create Agent Session");
    const steps = h("div", { class: "clover-steps", tabIndex: 0 });
    if (manifest) {
      steps.append(h("div", { class: "clover-summary" }, summary));
      const tiles = contributes.filter(entry => entry.point === "city.tiles");
      if (tiles.length) steps.append(tileComparison(tiles));
      const cards = cardComparison(contributes);
      if (cards) steps.append(cards);
      steps.append(h("details", {}, h("summary", {}, "Review JSON"), h("code", {}, JSON.stringify(manifest, null, 2))));
    } else steps.textContent = plan;
    proposal.replaceChildren(h("strong", {}, title), steps,
      h("small", {}, hint), error, h("div", { class: "clover-actions" }, create, dismiss));
    proposal.hidden = false;
    log.scrollTop = log.scrollHeight;
  }
  async function ask(body, onReasoning) {
    for (;;) {
      let payload = JSON.stringify(body);
      if (body.queryId && new TextEncoder().encode(payload).length > 2 * 1024 * 1024) {
        payload = JSON.stringify({ chat: body.chat, queryId: body.queryId,
          result: { error: "Inspection exceeds Clover's 2 MiB limit. Request fewer rows or inspect an individual panel." } });
      }
      const response = await fetch("/.repotown/clover", {
        method: "POST", mode: "same-origin", redirect: "error", headers: { ...headers, "Content-Type": "application/json" },
        body: payload,
      });
      const result = await response.json();
      if (response.ok && Array.isArray(result.reasoning))
        for (const text of result.reasoning) if (typeof text === "string" && text.trim()) onReasoning(text);
      if (!response.ok || !result.queryId) return { response, result };
      const { chat, queryId, ui: { what = "ui", ref, panel, match, customOnly, limit, offset } } = result;
      try {
        const inspection = await query(viewer.debugId, what === "ui" ? { what, match, customOnly, limit, offset } :
          { what, ref, panel, limit, match, ...(["levels", "dashboardSnapshot"].includes(what) && { offset: offset ?? 0 }) });
        const approved = planetariums.manifest(tileId);
        body = { chat, queryId, result: what === "ui" ?
          { ...inspection, points: viewer.ui.points, approved,
            ...(gameDraft?.manifest.id === tileId && gameDraft.approved === approved && { draft: gameDraft.manifest }),
            projection: viewer.ui.cloverProjection } : inspection };
      } catch (error) {
        body = { chat, queryId, result: { error: error.message } };
      }
    }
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
  input.oninput = () => {
    menuDismissed = false;
    suggest();
  };
  chat.onkeydown = event => {
    event.stopPropagation();
    if (event.isComposing) return;
    if (proposal.contains(event.target) && event.key !== "Escape") return;
    // Option can produce a symbol or a dead key rather than the letter K.
    const optionK = event.code === "KeyK" && !event.ctrlKey && !event.metaKey && !event.shiftKey && appleKeyboard(win);
    const picking = !menu.hidden && event.target === input;
    if (browse && event.altKey && (event.key.toLowerCase() === "k" || optionK)) browse.click();
    else if (picking && event.key === "Escape") {
      menuDismissed = true;
      closeMenu();
    } else if (event.key === "Escape") hide();
    else if (picking && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      highlight((active + (event.key === "ArrowUp" ? -1 : 1) + menuItems.length) % menuItems.length);
    } else if (picking && (event.key === "Tab" || (event.key === "Enter" && input.value.trim() !== menuItems[active].word))) {
      choose({ word: menuItems[active].word, value: menuItems[active].word, search: null });
    }
    else if (event.key === "Tab" && matches.length && event.target === input) {
      if (event.shiftKey && completion < 0) completion = 0;
      completion = (completion + (event.shiftKey ? -1 : 1) + matches.length) % matches.length;
      choose(matches[completion], true);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      if (cursor === history.length) draft = input.value;
      cursor = Math.max(0, Math.min(history.length, cursor + (event.key === "ArrowUp" ? -1 : 1)));
      replaceDraft(history[cursor] ?? draft);
      menuDismissed = true;
      suggest();
    } else if (event.key === "PageUp" || event.key === "PageDown") {
      log.scrollTop += (event.key === "PageUp" ? -1 : 1) * log.clientHeight;
    } else return;
    event.preventDefault();
  };
  function attachStudyCardToRow(row, initialText, initialCard) {
    const textSpan = h("span", {});
    renderText(textSpan, initialText, true);
    row.replaceChildren(bubble("Clover", null), textSpan);
    let cardEl = null;
    const updateInPlace = ({ statusText, card }) => {
      if (typeof statusText === "string") {
        textSpan.replaceChildren();
        renderText(textSpan, statusText, true);
      }
      if (card) {
        if (cardEl) cardEl.updateCard(card);
        else {
          cardEl = createCardElement(card);
          row.append(cardEl);
        }
      }
      messages.set(row, { who: "Clover", text: statusText ?? initialText, ...(card && { studyCard: card }) });
      log.scrollTop = log.scrollHeight;
    };
    const createCardElement = card => renderStudyCard(host.ownerDocument, card, {
      async onAction(action, currentCard) {
        try {
          if (action === "stop") {
            const stopped = await studiesController.handleCommand(`/studies cancel ${currentCard.runId || ""}`);
            updateInPlace({ statusText: stopped.text, card: stopped.card });
          } else if (action === "resume") {
            const resumed = await studiesController.handleCommand(`/studies resume ${currentCard.runId || ""}`, {
              onUpdate: updateInPlace,
            });
            updateInPlace({ statusText: resumed.text, card: resumed.card });
          } else if (action === "run") {
            const started = await studiesController.handleCommand(`/studies run ${currentCard.studyId}`, {
              onUpdate: updateInPlace,
            });
            updateInPlace({ statusText: started.text, card: started.card });
          } else if (action === "compare") {
            const compared = await studiesController.handleCommand(`/studies compare ${currentCard.runId || currentCard.studyId}`);
            updateInPlace({ statusText: compared.text, card: compared.card });
          } else if (action === "explain") {
            const explained = await studiesController.handleCommand(`/studies explain ${currentCard.runId || currentCard.studyId}`);
            updateInPlace({ statusText: explained.text, card: explained.card });
          }
        } catch (error) {
          message("Clover", error.message);
        }
      },
    });
    if (initialCard) {
      cardEl = createCardElement(initialCard);
      row.append(cardEl);
    }
    messages.set(row, { who: "Clover", text: initialText, ...(initialCard && { studyCard: initialCard }) });
    log.scrollTop = log.scrollHeight;
    return updateInPlace;
  }

  form.onsubmit = async event => {
    event.preventDefault();
    const text = input.value.trim();
    const local = builtins.get(text);
    const isStudiesCmd = !workshop && /^\/studies(?:\s|$)/i.test(text);
    if (!text || text === "/" || (busy && !local && !isStudiesCmd)) return;
    const search = selectedSearch?.draft === input.value && selectedSearch.search;
    if (history.at(-1) !== text) history.push(text);
    if (history.length > 100) history.shift();
    cursor = history.length;
    replaceDraft("");
    suggest();
    input.focus({ preventScroll: true });
    if (workshop) {
      if (text === "/clear") return clearChat();
      message("You", text);
      const question = text.replace(/^\/pages(?:\s+|$)/i, "");
      message("Clover", local ?? (question.startsWith("/") ? workshopHelp : workshop(question)));
      return;
    }
    if (/^\/pages(?:\s|$)/i.test(text) || (pagesUrl && pagesRequest.test(text))) {
      message("You", text);
      if (!pagesUrl) message("Clover", "The Pages workshop is unavailable in this preview.");
      else {
        const row = message("Clover", "Build a visitor counter with HTML, CSS and JavaScript. Git and Pages stay local.");
        row.append("\n", h("a", { href: pagesUrl(), target: "_blank", rel: "noopener noreferrer" }, "Open Pages workshop"));
        log.scrollTop = log.scrollHeight;
      }
      return;
    }
    if (/^\/soc2(?:\s|$)/i.test(text)) {
      checkSoc2(text);
      return;
    }
    if (/^\/otel(?:\s|$)/i.test(text)) {
      // SQL literals and retained values are data, not Clover links, images or references.
      message("You", text, true, { literal: true });
      let reply;
      try { reply = otelReply(viewer, text.slice(5).trim()); }
      catch (error) { reply = `OTel query failed: ${error.message} Try /otel for examples.`; }
      message("Clover", reply, true, { literal: true });
      return;
    }
    if (text.startsWith("/") && runLocal(text, LOCAL_OP)) return;
    if (/^\/lab(?:\s|$)/.test(text)) {
      message("You", text);
      try {
        const draft = /^\/lab\s+draft\s+([\s\S]+)$/.exec(text);
        if (text !== "/lab" && !draft) throw new Error("Usage: /lab or /lab draft JSON");
        lab.open(draft ? parseLabDraft(draft[1]) : null);
      } catch (error) { message("Clover", `Could not open the Lab: ${error.message}`); }
      return;
    }
    if (/^\/studies(?:\s|$)/i.test(text)) {
      message("You", text);
      const row = message("Clover", "Loading studies…", false);
      let updateRow = null;
      let latestBuffered = null;
      try {
        const result = await studiesController.handleCommand(text, {
          onUpdate(update) {
            if (updateRow) updateRow(update);
            else latestBuffered = update;
          },
        });
        if (result.card) {
          updateRow = attachStudyCardToRow(row, result.text, result.card);
          if (latestBuffered) updateRow(latestBuffered);
        } else {
          row.replaceChildren(bubble("Clover", null));
          renderText(row, result.text, true);
          if (result.href && result.label) {
            row.append("\n", h("a", { href: result.href, target: "_blank", rel: "noopener noreferrer" }, result.label));
          }
          messages.set(row, { who: "Clover", text: result.text });
          log.scrollTop = log.scrollHeight;
        }
      } catch (error) {
        row.replaceChildren(bubble("Clover", null));
        renderText(row, error.message, true);
        messages.set(row, { who: "Clover", text: error.message });
        log.scrollTop = log.scrollHeight;
      }
      return;
    }
    const lesson = levelCommand.exec(text);
    if (lesson) {
      message("You", text);
      try {
        const { text: brief, practice } = describeLesson(viewer.debugId, lesson[1], lesson[2]);
        const row = message("Clover", brief);
        // A bare query string cannot be followed from chat; open the lesson beside this town like /studies does.
        if (practice) row.append("\n", h("a", { href: practice, target: "_blank", rel: "noopener noreferrer" }, "Practice this lesson"));
      }
      catch (error) { message("Clover", `${error.message}. Try /levels.`); }
      return;
    }
    const request = guideRequest(text);
    if (search) {
      message("You", text);
      if (viewer.ui.searches.includes(search)) {
        hide();
        const action = viewer.guide(`list:${search.id}`);
        if (action) {
          message("Clover", action.label);
          return;
        }
        open();
      }
      message("Clover", "That saved search is no longer available or has no matches.");
      return;
    }
    const question = blockerQuestion.exec(request ?? text);
    if (question) return explainPull(text, question[1] ?? question[2]);
    if (request !== null) {
      message("You", text);
      message("Clover", guideHelp);
      return;
    }
    if (!key) {
      message("You", text);
      const command = text.startsWith("/") && /^\/\S*/.exec(text)[0];
      message("Clover", command ? `${command} is not a command. Press / to list the commands. ${guideHelp}` : `Chat about GitHub needs the local preview with the Copilot SDK. ${guideHelp}`);
      return;
    }
    message("You", text);
    const waiting = message("Clover", "Thinking…", false);
    busy = true;
    updateSend();
    try {
      const { name, entities, people } = viewer.model;
      const items = [...entities, ...people].filter(e => e.kind !== "soc2")
        .map(({ id, kind, ref, label, state }) => ({ id, kind, ref, label, state }));
      const { response, result } = await ask({ chat: chatId, prompt: text, town: { name, live: !!viewer.world.live, items } },
        thought => reasoning(thought, waiting));
      if (response.status === 410 || response.status === 503) chatId = undefined;
      if (!response.ok) message("Clover", result.error);
      else {
        chatId = result.chat;
        let labReply = false;
        if (result.answer) {
          try {
            const draft = readLabReply(result.answer);
            if (draft) {
              labReply = true;
              const row = message("Clover", draft.text || `Drafted ${draft.design.title} for the Lab.`, false);
              row.append(" ", h("button", { type: "button", onclick: () => lab.open(draft.design) }, "Review Lab draft"));
              log.scrollTop = log.scrollHeight;
            } else if (result.studyCard) {
              const card = result.studyCard;
              studyContext.currentStudy = card.studyId ?? studyContext.currentStudy;
              if (card.referenceArm) studyContext.referenceArm = card.referenceArm;
              if (Array.isArray(card.selectedMetrics) && card.selectedMetrics.length) {
                studyContext.selectedMetrics = [...card.selectedMetrics];
              }
              if (card.runId) {
                const idx = studyContext.previousRuns.findIndex(r => r.runId === card.runId);
                if (idx >= 0) studyContext.previousRuns.splice(idx, 1);
                studyContext.previousRuns.unshift({
                  runId: card.runId,
                  studyId: card.studyId,
                  template: card.template ?? card.studyId,
                  status: card.status ?? "completed",
                  completedTrials: card.completedTrials ?? 0,
                  totalTrials: card.totalTrials ?? 0,
                  spec: { id: card.studyId },
                });
              }
              const row = message("Clover", result.answer, false);
              attachStudyCardToRow(row, result.answer, card);
            } else message("Clover", result.answer);
          } catch (error) {
            labReply = true;
            message("Clover", `I could not produce a valid Lab draft: ${error.message}`);
          }
        } else if (result.studyCard) {
          const row = message("Clover", result.studyCard.decision?.rationale || result.studyCard.title, false);
          attachStudyCardToRow(row, result.studyCard.decision?.rationale || result.studyCard.title, result.studyCard);
        }
        if (!labReply && (result.plan || result.contributes)) showProposal(result);
      }
    } catch {
      message("Clover", "Could not reach the local server. Press Up in chat to try again.");
    } finally {
      waiting.remove();
      busy = false;
      updateSend();
    }
  };
}
