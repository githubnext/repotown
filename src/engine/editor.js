// The agent factory editor, a Minecraft crafting table in the GitHub / RepoTown style: a centered dialog whose tabs
// are stations. Each grid station takes Octicon blocks from its inventory, one per slot, and crafts a part of the gh-aw
// workflow: the Craft grid shapes the on: trigger, tools:, the markdown body prompt and safe-outputs:, the Engine slots
// choose the engine and model, and the Network and Permissions grids fill network: allowed: and permissions:. The Settings anvil names
// the rest of the frontmatter, the Recipe book fills every station at once, Search finds any block and gh-aw shows the
// exported markdown. Blocks follow the Minecraft hand: click picks a block up onto the cursor, click a slot to place or
// swap it, click the inventory to put it back; shift-click quick-moves; drag and drop works too.
// The table itself is generic: a profile names its stations, blocks, recipes, settings and export, so Actions runs get
// their own table (see actions-table.js), and playbooks use the same stations, controls and keyboard navigation.
import { TRIGGERS, TOOLS, OUTPUTS, NETWORK, PERMISSIONS, REACTIONS, ENGINES, ENGINE_NAMES, DECLARATIVE_ENGINES, MODEL_ROUTERS } from "./catalog.js";
import { DEFAULT_SCHEDULE, SCHEDULES, toMarkdown, validModel } from "./workflow.js";
import { craftItem, craftSlot, craftTooltip } from "./ui/craft.js";

const GRID = 9;
// Ingredients that shape the agent's body rather than its tools; richer ones (RAG, skills...) join here later.
const INGREDIENTS = { prompt: ["Prompt", "book", "done"] };
const scheduleBlock = id => id === DEFAULT_SCHEDULE ? "schedule" : `schedule-${id}`;
const SCHEDULE_BLOCKS = Object.fromEntries(Object.entries(SCHEDULES).map(([id, { label }]) => [scheduleBlock(id), [`Every ${label}`, "clock", "run"]]));
const INTERVALS = Object.fromEntries(Object.keys(SCHEDULES).map(id => [scheduleBlock(id), id]));
const CUSTOM_SCHEDULE = "custom-schedule";
function triggerSpec(id) {
  const schedule = INTERVALS[id] ?? null;
  return { on: schedule || id === CUSTOM_SCHEDULE ? "schedule" : id, schedule };
}
function triggerText(wf) {
  if (wf.on === "ready_for_review") return "on: { pull_request: { types: [ready_for_review] } }";
  if (wf.on === "schedule") return `on: schedule: ${SCHEDULES[wf.schedule]?.yaml ?? "custom"}`;
  return `on: ${wf.on}`;
}
const ENGINE_TONES = { copilot: "agent", claude: "warn", codex: "ok", pi: "info", agy: "open" };
const ENGINE_BLOCKS = Object.fromEntries(ENGINES.map(e => [e, [ENGINE_NAMES[e], e, ENGINE_TONES[e] || "info",
  Object.hasOwn(DECLARATIVE_ENGINES, e) ? "Declarative engine" : "Built-in engine"]]));
const MODEL_BLOCKS = Object.fromEntries(Object.entries(MODEL_ROUTERS).map(([id, name], i) =>
  [id, [`${name} router${id === "router" ? " (recommended)" : ""}`, ["workflow", "hourglass", "tools", "shield"][i], "ok"]]));
const MODEL_FAMILY_VENDORS = {
  gpt: "OpenAI", codex: "OpenAI", o1: "OpenAI", o3: "OpenAI", o4: "OpenAI",
  claude: "Anthropic", haiku: "Anthropic", haku: "Anthropic", sonnet: "Anthropic", opus: "Anthropic", opusplan: "Anthropic", fable: "Anthropic",
  gemini: "Google", gemma: "Google", lyria: "Google", "nano-banana": "Google", veo: "Google",
  grok: "xAI", kimi: "Moonshot AI", "mai-code": "Microsoft",
};
const MODEL_VENDOR_ICONS = { OpenAI: "codex", Anthropic: "claude", Google: "agy" };
// The provider prefix can name a host, not the maker of the model.
const modelName = id => id.split("?", 1)[0].split("/").at(-1).toLowerCase();
const isAutoModel = id => modelName(id) === "auto";
function modelBlock(id) {
  const name = modelName(id);
  const vendor = Object.entries(MODEL_FAMILY_VENDORS).find(([family]) =>
    name === family || [".", "-", "_", ":"].some(sep => name.startsWith(family + sep)))?.[1];
  return [vendor ? `${id} (${vendor})` : id, MODEL_VENDOR_ICONS[vendor] || "cpu", "agent"];
}
// Each block prefix is [gh-aw section, description, blocks, octicon]: the section is the frontmatter key (the prompt is
// the markdown body below the frontmatter) and block ids are the keys or values inside it.
const GROUPS = {
  on: ["on", "trigger", { ...TRIGGERS, ...SCHEDULE_BLOCKS, [CUSTOM_SCHEDULE]: ["Custom schedule", "clock", "run"] }, "zap"],
  in: ["body", "markdown body", INGREDIENTS, "stack"],
  do: ["tools", "agent tools", TOOLS, "tools"],
  out: ["safe-outputs", "write actions", OUTPUTS, "check-circle"],
  engine: ["engine", "AI engine", ENGINE_BLOCKS, "cpu"],
  model: ["model", "model routers (recommended) and detected models", MODEL_BLOCKS, "workflow"],
  net: ["network", "allowed ecosystems", NETWORK, "globe"],
  perm: ["permissions", "read scopes", PERMISSIONS, "lock"],
};
const keys = (prefix, ids) => ids.map(id => `${prefix}:${id}`);
const ids = (prefix, list) => list.filter(k => k.startsWith(`${prefix}:`)).map(k => k.slice(prefix.length + 1));
// Grid stations read their blocks from the workflow and write them back, in the grid's reading order.
const STATIONS = [
  { id: "craft", size: GRID, cols: 3, groups: ["on", "in", "do", "out"], one: ["on", "in"], need: ["on", "in"],
    available: (key, wf) => key !== `on:${CUSTOM_SCHEDULE}` || (wf.on === "schedule" && wf.schedule == null),
    read: wf => [`on:${wf.on === "schedule" ? (wf.schedule ? scheduleBlock(wf.schedule) : CUSTOM_SCHEDULE) : wf.on}`, "in:prompt", ...keys("do", wf.tools), ...keys("out", wf.outputs)],
    write: list => ({ ...triggerSpec(ids("on", list)[0]), tools: ids("do", list), outputs: ids("out", list) }) },
  { id: "engine", size: 2, cols: 2, groups: ["engine", "model"], slots: ["engine", "model"], one: ["engine", "model"],
    read: wf => [...(wf.engine ? [`engine:${wf.engine}`] : []), ...(wf.model ? [`model:${wf.model}`] : [])],
    write: list => ({ engine: ids("engine", list)[0] || null, model: ids("model", list)[0] || "" }) },
  { id: "network", size: 12, cols: 4, groups: ["net"], one: [],
    read: wf => keys("net", wf.network), write: list => ({ network: ids("net", list) }) },
  { id: "permissions", size: GRID, cols: 3, groups: ["perm"], one: [],
    read: wf => keys("perm", wf.permissions), write: list => ({ permissions: ids("perm", list) }) },
  { id: "settings" },
  { id: "recipes" },
  { id: "search" },
  { id: "md", export: true },
];
const DRAG = "application/x-repotown-block";
let editors = 0;

// "safe-outputs: create-issue"; the prompt is the markdown body rather than a frontmatter key.
function yaml(key) {
  const [prefix, id] = key.split(/:(.*)/s);
  if (prefix === "on") return triggerText(triggerSpec(id));
  return prefix === "in" ? "markdown body" : prefix === "net" ? `network: allowed: ${id}` : prefix === "perm" ? `permissions: ${id}: read` : `${GROUPS[prefix][0]}: ${id}`;
}
const cleanError = err => String(err?.message || err).replace(/^.*?\bworkflow\.?\s*/, "").trim();

// The agent factory profile: the gh-aw crafting table.
const AGENT = {
  kind: "agent", groups: GROUPS, stations: STATIONS, home: "craft", yaml,
  spec: e => e.workflow,
  set: (world, id, spec) => world.setWorkflow(id, spec),
  status: (world, id) => world.workflowStatus(id),
  lore: (key, about, st) => (key.startsWith("in:") ? "the prompt below the frontmatter" : `${about} \u00B7 ${st.title} tab`),
  needNote: (_key, prefix) => (prefix === "in" ? "Every workflow has a prompt: move it to another slot, or edit it in the Prompt field"
    : `Every workflow needs an ${GROUPS[prefix][0]}: block: pick another one from the inventory to swap it`),
  meta: (a, keyed) => [a.farm ? "Farm \u00B7 " : "Agent factory \u00B7 ", keyed(`engine: ${a.engine}`), ` \u00B7 ${a.state}`],
  metaTitle: a => ENGINE_NAMES[a.engine],
  counts: wf => ({ craft: wf.tools.length + wf.outputs.length + 2, engine: Number(!!wf.engine) + Number(!!wf.model), network: wf.network.length, permissions: wf.permissions.length,
    settings: [wf.reaction, wf.stopAfter, wf.timeoutMinutes, wf.maxAic, wf.maxDailyAic].filter(v => v != null && v !== "").length + wf.imports.length }),
  sentence(st, wf, a, keyed) {
    if (st.id === "engine") return [keyed(`engine: ${wf.engine || a.engine}`), wf.engine ? "" : " \u00B7 the agent's default", ...(wf.model ? [" \u00B7 ", keyed(`model: ${wf.model}`)] : [])];
    if (st.id === "network") return [keyed(`network: allowed: ${wf.network.join(", ") || "none"}`), wf.network.length ? "" : " \u00B7 the firewall blocks egress"];
    if (st.id === "permissions") return [keyed(`permissions: ${wf.permissions.map(p => `${p}: read`).join(", ") || "none"}`)];
    const parts = [triggerText(wf)];
    if (wf.tools.length) parts.push(`tools: ${wf.tools.join(", ")}`);
    parts.push(`safe-outputs: ${wf.outputs.join(", ") || "none"}`);
    if (wf.prompt) parts.push("markdown body");
    return parts.flatMap((part, i) => (i ? [" \u00B7 ", keyed(part)] : [keyed(part)]));
  },
  result: (a, s, line) => ({ oct: "agent", tint: "agent", count: s.queued, running: s.running, title: s.running ? "Running" : "Click to run the crafted workflow",
    aria: `Crafted ${a.farm ? "farm" : "agent factory"}: ${line} ${[s.running && "Running.", s.queued && `${s.queued === 1 ? "1 run" : `${s.queued} runs`} queued.`, !s.running && "Run it now."].filter(Boolean).join(" ")}` }),
  dispatch(world, a) {
    const ok = world.dispatch(a.id);
    return { ok, note: ok ? "" : world.workflowStatus(a.id).broken ? "Broken until next month: the AI Credits budget ran out" : "The run queue is full" };
  },
  statusText(a, s) {
    const spend = s.maxDailyAic == null ? "" : ` \u00B7 ${s.today}/${s.maxDailyAic} AIC today`;
    return (s.broken ? "Broken: the monthly AI Credits budget ran out" : s.stalled ? "Stalled: max-daily-ai-credits reached, resumes tomorrow"
      : s.running ? "Running" : s.queued ? `${s.queued} queued` : a.state === "success" ? "Last run succeeded" : a.state === "failure" ? "Last run failed" : "Idle") + spend;
  },
  recipe: {
    patch: (spec, wf) => ({ ...spec, maxAic: wf.maxAic, maxDailyAic: wf.maxDailyAic }),
    tag: triggerText,
    ingredients: spec => [...keys("do", spec.tools), ...keys("out", spec.outputs)],
    aria: (name, spec) => `${name} recipe: ${triggerText(spec)}, tools: ${spec.tools.join(", ") || "none"}, safe-outputs: ${spec.outputs.join(", ") || "none"}`,
    review: spec => [
      ["Permissions", spec.permissions.map(p => `${p}: read`).join(", ") || "none specified"],
      ["Tools", spec.tools.join(", ") || "none"], ["Network", spec.network.join(", ") || "none specified"],
      ["Schedule", SCHEDULES[spec.schedule]?.label], ["Engine", spec.engine], ["Model", spec.model], ["Reaction", spec.reaction], ["Stop after", spec.stopAfter],
      ["Safe outputs", spec.outputs.join(", ") || "none"], ["Prompt", spec.prompt || "none"],
    ],
  },
  exporter: { text: (a, branch) => toMarkdown(a, branch), copy: "Copy gh-aw", title: "Copy the gh-aw workflow markdown", what: "gh-aw markdown" },
  // The Craft prompt book and the Settings anvil: the frontmatter keys that are values rather than blocks.
  panels({ h, octicon, field, settle, edit, fail, n, models, addModels, readOnly }) {
    const inventory = h("p", { class: "ccity-wf-hint", role: "status" });
    let discoveryStarted = false, previousTab;
    async function discoverModels() {
      discoveryStarted = true;
      inventory.textContent = "Loading available models...";
      try {
        const available = (await models()).filter(id => !isAutoModel(id));
        addModels(available);
        inventory.textContent = available.length ? `${available.length} model and alias blocks detected. Availability depends on your provider and engine.` : "No local models found. Router blocks still work.";
      } catch (error) {
        inventory.textContent = error?.message || String(error);
        discoveryStarted = false;
      }
    }
    const prompt = h("textarea", { class: "ccity-wf-prompt", id: `ccity-wf-prompt-${n}`, rows: 3, placeholder: "Write the agent's instructions (the workflow markdown body)" });
    const book = h("div", { class: "ccity-wf-book" }, h("label", { for: prompt.id }, octicon("book", "currentColor"), "Prompt \u00B7 markdown body"), prompt);
    const reaction = h("select", { "data-key": "set:reaction", "aria-label": "on: reaction: the emoji added to the triggering item" },
      h("option", { value: "" }, "none"), ...Object.entries(REACTIONS).map(([r, emoji]) => h("option", { value: r }, `${emoji} ${r}`)));
    const stopAfter = h("input", { type: "text", "data-key": "set:stopAfter", placeholder: "+30d", spellcheck: false, "aria-label": "on: stop-after: stop triggering after this delta" });
    const number = (key, max) => h("input", { type: "number", min: "1", ...(max ? { max: String(max) } : {}), step: "1", inputmode: "numeric", "data-key": `set:${key}` });
    const timeout = number("timeoutMinutes", 360);
    timeout.setAttribute("aria-label", "timeout-minutes: minutes before the agent job is cancelled");
    const maxAic = number("maxAic"), maxDailyAic = number("maxDailyAic");
    maxAic.setAttribute("aria-label", "max-ai-credits: AI Credits one run may spend before it fails");
    maxDailyAic.setAttribute("aria-label", "max-daily-ai-credits: AI Credits a game day of runs may spend before the factory stalls");
    const imports = h("textarea", { rows: 3, "data-key": "set:imports", spellcheck: false, placeholder: "shared/mcp/tavily.md\ngithubnext/agentics/shared/reporting.md@v1", "aria-label": "imports: one workflow path per line" });
    const caps = h("div", { class: "ccity-wf-fields" },
      field("max-ai-credits", maxAic, "AI Credits one run may spend"),
      field("max-daily-ai-credits", maxDailyAic, "AI Credits a game day may spend"));
    const settings = [
      h("div", { class: "ccity-wf-table" }, h("h3", {}, octicon("zap", "currentColor"), "on:"),
        h("div", { class: "ccity-wf-fields" }, field("reaction", reaction, "emoji on the triggering item"), field("stop-after", stopAfter, "stop triggering after, such as +30d"))),
      h("div", { class: "ccity-wf-table" }, h("h3", {}, octicon("hourglass", "currentColor"), "Limits"),
        h("div", { class: "ccity-wf-fields" }, field("timeout-minutes", timeout, "minutes before the job is cancelled, 1 to 360")), caps),
      h("div", { class: "ccity-wf-table" }, h("h3", {}, octicon("file-code", "currentColor"), "imports:"), imports),
    ];
    prompt.addEventListener("change", () => edit({ prompt: prompt.value }));
    reaction.addEventListener("change", () => settle({ reaction: reaction.value || null }));
    stopAfter.addEventListener("change", () => settle({ stopAfter: stopAfter.value.trim() }));
    imports.addEventListener("change", () => settle({ imports: imports.value.split("\n").map(x => x.trim()).filter(Boolean) }));
    for (const [input, key, name] of [[timeout, "timeoutMinutes", "timeout-minutes"], [maxAic, "maxAic", "max-ai-credits"], [maxDailyAic, "maxDailyAic", "max-daily-ai-credits"]]) input.addEventListener("change", () => {
      const value = input.value.trim() === "" ? null : Number(input.value);
      if (value != null && !(Number.isFinite(value) && value > 0)) return fail(`${name} must be a positive number`);
      settle({ [key]: value });
    });
    return {
      settings, extras: { craft: [book], engine: !readOnly && models ? [inventory] : [] },
      fill(wf, s, tab, doc) {
        if (tab === "engine" && previousTab !== tab && !discoveryStarted && models && !readOnly) discoverModels();
        previousTab = tab;
        if (doc.activeElement !== prompt) prompt.value = wf.prompt;
        if (tab !== "settings") return;
        for (const [input, value] of [[reaction, wf.reaction ?? ""], [stopAfter, wf.stopAfter], [timeout, wf.timeoutMinutes ?? ""], [maxAic, wf.maxAic ?? ""], [maxDailyAic, wf.maxDailyAic ?? ""], [imports, wf.imports.join("\n")]])
          if (doc.activeElement !== input) input.value = String(value);
        maxAic.placeholder = String(s.maxAic ?? ""); maxDailyAic.placeholder = String(s.maxDailyAic ?? "");
        caps.hidden = s.maxDailyAic == null;
      },
      // Closing while typing keeps the prompt.
      flush: (wf, doc) => doc.activeElement === prompt && prompt.value !== wf.prompt ? { prompt: prompt.value } : null,
    };
  },
};

/**
 * env: { h, octicon(name, color), tone(name) => css colour, world, branch() => name, onChange(entity), onOpen(entity), onDispatch(ok),
 *   onClose(), onEditWithAgent(entity), readOnly, lockNote, tableHeader }. profile: the table's stations and blocks.
 *   A readOnly table shows the workflow without changing or running it: no inventory, recipes or search,
 *   locked settings and an inert result slot. A profile that edits a real file (see live-table.js) also has
 *   exporter.kept(entity), the parts of the file kept as
 *   written, and save: { label, title, dirty(entity), run(entity) => promise of a status line } for the Propose button.
 * Returns { el, kind, open(id), close(), cancel() => whether a held block was dropped, refresh(), get id() }.
 * @param {typeof AGENT | typeof import("./actions-table.js").ACTIONS | ReturnType<typeof import("./playbooks/table.js").playbookProfile> | ReturnType<typeof import("./playbooks/table.js").residentProfile> | ReturnType<typeof import("./ui/team.js").teamProfile> | ReturnType<typeof import("./townbyte/editor.js").gameProfile>} [profile]
 */
function createEditor(env, profile = AGENT) {
  const { h, octicon, tone, world } = env;
  const STATIONS = profile.stations.map(st => ({ ...st }));
  let recipes = [], reviewing = null;
  const GROUPS = Object.fromEntries(Object.entries(profile.groups).map(([prefix, [section, about, blocks, oct]]) =>
    [prefix, [section, about, Object.assign(Object.create(null), blocks), oct]]));
  const addModels = values => {
    if (!GROUPS.model) return;
    for (const id of values) if (id && validModel(id) && !Object.hasOwn(GROUPS.model[2], id))
      GROUPS.model[2][id] = modelBlock(id);
  };
  const STATION_OF = Object.fromEntries(STATIONS.flatMap(st => (st.groups || []).map(prefix => [prefix, st])));
  const n = ++editors, readOnly = !!env.readOnly;
  // Read only: only the stations that show the workflow, never those that change it.
  const SHOWN = readOnly ? STATIONS.filter(st => st.id !== "recipes" && st.id !== "search") : STATIONS;
  let orderedTabs = SHOWN, visibleTabs = SHOWN;
  let id = null, returnFocus = null, note = "", tab = profile.home, held = null, query = "", job = null;
  // Where each block sits in each station's grid, per building (and per job), so blocks stay where they were placed.
  const layouts = new Map();
  const blockOf = key => { const [prefix, id] = key.split(/:(.*)/s); return { prefix, id, block: GROUPS[prefix]?.[2][id] }; };
  const label = key => { const { block } = blockOf(key); return block ? `${profile.yaml(key)} \u00B7 ${block[0]}` : key; };
  const keyed = text => h("span", { class: "ccity-wf-key" }, text);
  const item = (oct, tint) => craftItem(h, octicon(oct, "currentColor"), tone(tint));
  const icon = key => { const { block } = blockOf(key); return env.embedded?.icon(key) ?? item(block[1], block[2]); };

  const meta = h("p", { class: "ccity-wf-meta" });
  const closeButton = h("button", { type: "button", class: "ccity-wf-x", "data-act": "close", title: "Close (Escape)", "aria-label": "Close the crafting table (Escape)" }, octicon("x", "currentColor"));
  const tabs = h("div", { class: "ccity-wf-tabs", role: "tablist", "aria-label": "Crafting stations" });
  const status = h("span", { class: "ccity-wf-status", role: "status", "aria-live": "polite" });
  const cursor = h("div", { class: "ccity-wf-cursor", "aria-hidden": "true", hidden: true });
  const lock = readOnly ? h("p", { class: "ccity-wf-lock" }, octicon("lock", "currentColor"), h("span", {}, env.lockNote ?? "Read only: the city's view of this workflow, which changes on GitHub")) : null;
  const agentButton = profile.kind === "agent" && env.onEditWithAgent
    ? h("button", { type: "button", class: "ccity-wf-agent", "data-act": "edit-agent", "aria-haspopup": "dialog" }, octicon("copilot", "currentColor"), "Edit with an Agent")
    : null;
  const header = env.tableHeader(`ccity-wf-title-${n}`, [agentButton, closeButton], meta, lock);

  const field = (key, input, about) => {
    const attrs = { class: "ccity-wf-field", title: about };
    const hint = h("small", {}, about);
    if (input.type !== "text") return h("label", attrs, keyed(`${key}:`), input, hint);
    input.id = `ccity-wf-${key}-${n}`;
    return h("div", attrs, h("label", { class: "ccity-wf-key", for: input.id }, `${key}:`), input, hint);
  };
  const settle = patch => { note = ""; if (edit(patch)) render(); };
  const custom = profile.panels({ h, octicon, field, settle, edit: patch => edit(patch), fail: text => { note = text; render(); }, n,
    models: env.models, addModels: values => { addModels(values); render(); }, readOnly });
  if (readOnly) for (const panel of [...custom.settings, ...Object.values(custom.extras || {}).flat()]) for (const input of panel.querySelectorAll("input,select,textarea")) {
    if (input.matches("select,[type=checkbox],[type=radio]")) input.disabled = true; else input.readOnly = true;
  }

  // Grid stations pair their grid with a result slot, followed by their inventory. Per-job stations pick a job first.
  const grids = {}, invs = {}, lines = {}, results = {}, pickers = {}, hints = {};
  function gridPanel(st) {
    grids[st.id] = h("div", { class: "ccity-wf-grid", role: "group", style: `--_wf-cols:${st.cols}`, "data-station": st.id });
    results[st.id] = h("button", { type: "button", class: "ccity-wf-slot ccity-wf-result", "data-act": "run", "data-key": `result:${st.id}`, ...(readOnly ? { "aria-disabled": "true" } : {}) });
    lines[st.id] = h("p", { class: "ccity-wf-recipe" });
    invs[st.id] = h("div", { class: "ccity-wf-chest", role: "group", "data-zone": "inv", "aria-label": "Inventory: pick up a block, or put the held block back" });
    if (st.perJob) pickers[st.id] = h("div", { class: "ccity-wf-jobs", role: "group" });
    return [
      ...(st.perJob ? [pickers[st.id]] : []),
      h("div", { class: "ccity-wf-table" },
        h("div", { class: "ccity-wf-craft" }, grids[st.id], h("span", { class: "ccity-wf-arrow", "aria-hidden": "true" }, octicon("arrow-right", "currentColor")), results[st.id]),
        lines[st.id]),
      ...(st.id === "engine" ? [] : custom.extras?.[st.id] || []),
      ...(readOnly ? [] : [h("div", { class: "ccity-wf-table ccity-wf-inv", "data-zone": "inv" },
        ...(st.id === "engine" ? [] : [h("h3", {}, octicon("package", "currentColor"), "Inventory")]), invs[st.id])]),
      hints[st.id],
      ...(st.id === "engine" ? custom.extras?.[st.id] || [] : []),
    ];
  }

  const recipeList = h("div", { class: "ccity-wf-recipes", role: "group", "aria-label": "Recipes" });
  const reviewPanel = h("div", { class: "ccity-wf-review ccity-wf-table", hidden: true });
  const search = h("input", { type: "search", class: "ccity-wf-search", "data-key": "search", "aria-label": "Search every block" });
  const found = h("div", { class: "ccity-wf-row", role: "group", "aria-label": "Search results: click to add or remove, drag into a grid" });
  const markdown = h("pre", { class: "ccity-wf-md" });
  const copy = profile.exporter && h("button", { type: "button", "data-act": "copy", title: profile.exporter.title, "aria-label": profile.exporter.title }, octicon("copy", "currentColor"), profile.exporter.copy);
  const kept = h("p", { class: "ccity-wf-hint ccity-wf-kept", hidden: true });
  const saveButton = profile.save ? h("button", { type: "button", class: "ccity-wf-save", "data-act": "save", "data-key": "save", title: profile.save.title }, octicon("git-pull-request", "currentColor"), profile.save.label) : null;
  let saving = false;

  for (const st of SHOWN) hints[st.id] = h("p", { class: "ccity-wf-hint", hidden: true });
  const panels = Object.fromEntries(SHOWN.map(st => [st.id, h("div", { class: "ccity-wf-panel", role: "tabpanel", id: `ccity-wf-panel-${n}-${st.id}`, "aria-labelledby": `ccity-wf-tab-${n}-${st.id}`, hidden: true },
    ...(!st.groups && st.id !== "search" ? [hints[st.id]] : []),
    ...(custom.stations?.[st.id] ?? (st.groups ? gridPanel(st)
      : st.id === "settings" ? custom.settings
      : st.id === "recipes" ? [recipeList, reviewPanel]
      : st.id === "search" ? [search, h("div", { class: "ccity-wf-table ccity-wf-inv" }, found)]
      : [h("div", { class: "ccity-wf-foot" }, copy), kept, markdown])))]));
  if (profile.kind === "agent" && !readOnly) panels.craft.classList.add("ccity-wf-workbench");
  if (profile.kind === "run" && !readOnly) {
    for (const st of SHOWN) if (st.groups) panels[st.id].classList.add("ccity-wf-actions");
  }
  const el = h(custom.submit ? "form" : "div", { class: `ccity-wf${readOnly ? " ccity-wf-readonly" : ""}`, "data-table": profile.kind,
    ...(!env.embedded && { role: "dialog", "aria-modal": "true", "aria-labelledby": header.id }),
    ...(custom.submit && { noValidate: true }),
    ...(readOnly ? { "data-readonly": "true" } : {}), hidden: true },
    ...(!env.embedded ? [header.el, tabs] : []), custom.toolbar, ...Object.values(panels), custom.summary,
    h("div", { class: "ccity-wf-foot" }, status, custom.action, saveButton), cursor);
  if (custom.submit) el.addEventListener("submit", event => { event.preventDefault(); if (!readOnly) custom.submit(); });
  if (env.embedded) {
    panels[profile.home].removeAttribute("role");
    panels[profile.home].removeAttribute("aria-labelledby");
  }

  const findEntity = env.entity ?? (id => world.model.byId.get(id));
  function entity() {
    const e = id && findEntity(id);
    return e?.kind === profile.kind ? e : null;
  }
  const station = sid => SHOWN.find(st => st.id === sid);
  // The job a per-job station crafts: the chosen one while it is still in the workflow, else the first.
  const jobOf = spec => { const all = profile.jobs?.(spec) || []; if (!all.includes(job)) job = all[0] ?? null; return job; };
  const slotKey = st => `${id}|${st.id}${st.perJob ? `|${job}` : ""}`;
  const fits = (st, key, spec) => !(world.live && key === "out:enqueue") && (!st.available || st.available(key, spec, jobOf(spec)));
  const offered = (st, key, spec) => {
    const { prefix, id } = blockOf(key);
    return (prefix !== "model" || !isAutoModel(id)) && fits(st, key, spec) && (!env.embedded || env.embedded.inInventory(key));
  };
  function layout(st, spec) {
    const list = st.read(spec, jobOf(spec));
    if (st.slots) return st.slots.map(prefix => list.find(k => blockOf(k).prefix === prefix) || null);
    const size = Math.max(st.size, Math.ceil((list.length + (st.grow ? 1 : 0)) / st.cols) * st.cols);
    const pos = (layouts.get(slotKey(st)) || []).slice(0, size).map(k => (list.includes(k) ? k : null));
    while (pos.length < size) pos.push(null);
    for (const k of list) if (!pos.includes(k)) pos[pos.indexOf(null)] = k;
    layouts.set(slotKey(st), pos);
    return pos;
  }
  function edit(patch) {
    const e = entity();
    if (!e || readOnly) return false;
    try { profile.set(world, e.id, { ...profile.spec(e), ...patch }); }
    catch (err) { note = cleanError(err); render(); return false; }
    env.onChange?.(entity());
    return true;
  }
  // Writes a station's new slot positions back to the workflow; the positions stay even if the spec order is the same.
  function commit(st, pos) {
    const e = entity();
    if (!e) return;
    const list = pos.filter(Boolean), spec = profile.spec(e);
    layouts.set(slotKey(st), pos);
    const patch = st.write(list, spec, jobOf(spec));
    if (Object.entries(patch).every(([k, v]) => JSON.stringify(v) === JSON.stringify(spec[k]))) { render(); return; }
    edit(patch);
  }
  // A workflow always has its required blocks (a trigger, a prompt, a job...): the last one can move but never leave the grid.
  const gone = (st, pos, key) => { const { prefix } = blockOf(key); return !!st.need?.includes(prefix) && pos.filter(k => k && blockOf(k).prefix === prefix).length === 1; };
  const needNote = key => profile.needNote(key, blockOf(key).prefix);

  // Minecraft hand: held = { key, from } where from is the grid slot the block was lifted from, or null from the inventory.
  function hold(key, from) {
    if (readOnly) return;
    held = { key, from };
    note = env.embedded ? "" : `Holding ${label(key)}: choose a slot, or click the inventory or press Escape to put it back`;
  }
  function placeAt(st, i) {
    const e = entity();
    if (!e || !held) return;
    const spec = profile.spec(e), pos = layout(st, spec).slice(), occupant = pos[i], { key } = held, prefix = blockOf(key).prefix;
    if (STATION_OF[prefix] !== st) { note = `${label(key)} belongs on the ${STATION_OF[prefix].title} tab`; render(); return; }
    if (st.slots && st.slots[i] !== prefix) { note = `${label(key)} belongs in the ${prefix} slot`; render(); return; }
    if (!fits(st, key, spec)) { held = null; note = `${label(key)} does not fit here`; render(); return; }
    note = "";
    const at = pos.indexOf(key);
    if (held.from != null || at >= 0) {
      // Already crafted: move it, swapping with whatever sits in the target slot.
      const from = held.from ?? at;
      pos[from] = occupant; pos[i] = key; held = null;
    } else {
      if (st.one.includes(prefix)) { const j = pos.findIndex(k => k && blockOf(k).prefix === prefix); if (j >= 0 && j !== i) pos[j] = null; }
      if (occupant && blockOf(occupant).prefix !== prefix && gone(st, pos, occupant)) { note = needNote(occupant); render(); return; }
      pos[i] = key;
      held = occupant && !(st.one.includes(prefix) && blockOf(occupant).prefix === prefix) ? { key: occupant, from: null } : null;
      if (held && !env.embedded) note = `Swapped: now holding ${label(held.key)}`;
    }
    commit(st, pos);
  }
  function putBack(st) {
    const e = entity();
    if (!e || !held) return;
    const pos = layout(st, profile.spec(e)).slice(), { key, from } = held;
    held = null; note = "";
    if (from == null) { render(); return; }
    if (gone(st, pos, key)) { note = needNote(key); render(); return; }
    pos[from] = null;
    commit(st, pos);
  }
  // Shift-click: an inventory block goes to the first free slot (or comes out if it is crafted already); a grid block goes back.
  function quickMove(key) {
    const e = entity(), st = STATION_OF[blockOf(key).prefix];
    if (!e || !st || readOnly) return;
    const spec = profile.spec(e), pos = layout(st, spec).slice(), at = pos.indexOf(key), prefix = blockOf(key).prefix;
    held = null; note = "";
    if (at >= 0) {
      if (gone(st, pos, key)) { note = needNote(key); render(); return; }
      pos[at] = null;
    } else {
      if (!fits(st, key, spec)) { note = `${label(key)} does not fit here`; render(); return; }
      const j = st.one.includes(prefix) ? pos.findIndex(k => k && blockOf(k).prefix === prefix) : -1;
      const free = st.slots ? st.slots.indexOf(prefix) : j >= 0 ? j : pos.indexOf(null);
      if (free < 0) { note = `The ${st.title} grid is full: take a block out first`; render(); return; }
      pos[free] = key;
      if (!env.embedded) note = `Added ${label(key)}`;
    }
    commit(st, pos);
  }
  function renderRecipes() {
    recipeList.replaceChildren(...recipes.map(({ title, icon: oct, tone, spec, extension }, i) =>
      h("button", { type: "button", class: "ccity-wf-card", "data-recipe": String(i), "data-key": `recipe:${i}`,
        "aria-pressed": String(recipes[i] === reviewing), "aria-label": `Review ${profile.recipe.aria(title, spec)} from ${extension}` },
      item(oct, tone), h("span", { class: "ccity-wf-card-text" }, h("strong", {}, title), keyed(profile.recipe.tag(spec))),
      h("span", { class: "ccity-wf-card-ings", "aria-hidden": "true" }, ...profile.recipe.ingredients(spec).map(icon)))));
    reviewPanel.hidden = !reviewing;
    if (!reviewing) return reviewPanel.replaceChildren();
    const { title, extension, spec, icon: oct, tone } = reviewing;
    const rows = [["Trigger", [spec.on].flat().join(", ")], ["Timeout", spec.timeoutMinutes && `${spec.timeoutMinutes} minutes`],
      ...profile.recipe.review(spec)];
    reviewPanel.replaceChildren(
      h("div", { class: "ccity-wf-foot" }, item(oct, tone), h("h3", { tabindex: "-1" }, title),
        h("span", { class: "ccity-wf-hint" }, `From ${extension}`)),
      h("div", { class: "ccity-wf-facts" }, ...rows.filter(([, value]) => value).map(([label, value]) =>
        h("div", {}, h("strong", {}, `${label}: `), value))),
      h("div", { class: "ccity-wf-foot" },
        h("button", { type: "button", "data-act": "back-recipes" }, "Cancel"),
        h("button", { type: "button", class: "ccity-wf-save", "data-act": "apply-recipe" }, "Apply recipe")));
  }
  function applyRecipe() {
    const e = entity();
    if (!e || readOnly || tab !== "recipes" || !reviewing) return;
    const { title, spec } = reviewing;
    for (const k of [...layouts.keys()]) if (k.startsWith(`${e.id}|`)) layouts.delete(k);
    held = null;
    if (edit(profile.recipe.patch(spec, profile.spec(e)))) { note = `Crafted the ${title} recipe`; select(profile.home, true); }
  }
  function run() {
    const e = entity();
    if (!e || readOnly) return;
    const { ok, note: why } = profile.dispatch(world, e, held?.key);
    if (ok && env.embedded) held = null;
    note = why;
    render(); env.onDispatch?.(ok);
  }
  // Propose: sends the changed file to GitHub (the profile asks first and opens a pull request).
  function save() {
    const e = entity();
    if (!e || saving || !profile.save) return;
    const patch = custom.flush?.(profile.spec(e), el.ownerDocument);
    if (patch && !edit(patch)) return;
    if (!profile.save.dirty(e)) return;
    saving = true; note = "Proposing your changes on GitHub\u2026"; render();
    Promise.resolve().then(() => profile.save.run(e))
      .then(line => { note = line || ""; }, err => { note = `GitHub said no: ${err?.message || err}`; })
      .finally(() => { saving = false; render(); });
  }
  function select(next, focus) {
    if (!visibleTabs.some(st => st.id === next)) return;
    reviewing = null;
    if (next === "recipes") renderRecipes();
    if (held && held.from != null) held = null;
    tab = next; render();
    if (focus) tabs.querySelector(`[data-tab="${next}"]`)?.focus();
  }

  const hideTip = craftTooltip(h, el, "[data-block]", target => {
    const key = target.dataset.block;
    const { prefix, block } = blockOf(key);
    if (!block) return null;
    const about = block[3] || GROUPS[prefix][1], st = STATION_OF[prefix];
    return [h("strong", {}, block[0]), keyed(profile.yaml(key)), h("span", {}, profile.lore(key, about, st)),
      ...(readOnly ? [] : [h("em", {}, held ? "Click a slot to place" : `Click to pick up \u00B7 shift-click to ${tab === st?.id || tab === "search" ? "quick-move" : "add"}`)])];
  });
  function moveCursor(x, y) {
    cursor.hidden = !held;
    if (!held) return;
    const box = el.getBoundingClientRect();
    cursor.style.left = `${x - box.left + el.scrollLeft}px`; cursor.style.top = `${y - box.top + el.scrollTop}px`;
  }

  function slotButton(key, attrs, name = "") {
    const locked = env.embedded?.locked(key);
    return craftSlot(h, icon(key), { draggable: !readOnly && !locked, ...(locked && { disabled: true }), ...attrs }, name);
  }
  function renderGrid(st, spec) {
    const pos = layout(st, spec);
    grids[st.id].replaceChildren(...pos.map((key, i) => {
      const lifted = held && held.from === i && tab === st.id;
      if (!key) {
        const prefix = held && blockOf(held.key).prefix;
        const canPlace = held && STATION_OF[prefix] === st && (!st.slots || st.slots[i] === prefix) && fits(st, held.key, spec);
        return h("button", { type: "button", class: "ccity-wf-slot ccity-wf-empty", "data-slot": String(i), "data-key": `grid:${st.id}:${i}`,
          "aria-label": `Empty ${st.slots?.[i] || st.title.toLowerCase()} slot ${i + 1}${canPlace ? `: place ${label(held.key)}` : ""}`, ...(readOnly ? { "aria-disabled": "true" } : {}) },
      ...(st.slots ? [h("span", { class: "ccity-wf-hint" }, st.slots[i] === "engine" ? "Engine" : "Model")] : []));
      }
      return slotButton(key, { "data-slot": String(i), "data-block": key, "data-key": `grid:${st.id}:${i}`, "data-kind": blockOf(key).prefix,
        class: `ccity-wf-slot${lifted ? " ccity-wf-lifted" : ""}`, "aria-label": `${label(key)}, slot ${i + 1}${readOnly ? "" : held ? (lifted ? ": held" : `: swap with ${label(held.key)}`) : ": pick up"}` });
    }));
    const crafted = pos.filter(Boolean);
    if (!readOnly) invs[st.id].replaceChildren(...st.groups.flatMap(prefix => {
      const [section, about, blocks, oct] = GROUPS[prefix];
      const choices = Object.keys(blocks).map(b => `${prefix}:${b}`).filter(key => offered(st, key, spec));
      const row = (items, routers = false, named = st.labels) => h("div", { class: `ccity-wf-row${routers ? " ccity-wf-router-row" : named ? " ccity-wf-named" : ""}` }, ...items.map(key =>
        slotButton(key, { "data-inv": key, "data-block": key, "data-key": `inv:${key}`, "aria-pressed": String(crafted.includes(key)), "aria-label": label(key) },
          routers ? MODEL_ROUTERS[blockOf(key).id] : named ? blockOf(key).block[0] : "")));
      if (st.labels || env.embedded) return [row(choices)];
      if (prefix === "model") {
        const routers = [], pinned = [];
        for (const key of choices) (Object.hasOwn(MODEL_ROUTERS, blockOf(key).id) ? routers : pinned).push(key);
        return [
          h("h4", { class: "ccity-wf-router-heading" }, octicon(oct, "currentColor"), "Model routers ", h("span", { class: "ccity-wf-badge" }, "Recommended")),
          row(routers, true),
          ...(pinned.length ? [h("h4", {}, octicon("cpu", "currentColor"), "Pinned models"), row(pinned)] : []),
        ];
      }
      if (prefix === "on" && profile.kind === "agent") {
        const scheduled = key => Object.hasOwn(INTERVALS, blockOf(key).id) || key === `on:${CUSTOM_SCHEDULE}`;
        return [
          h("h4", {}, octicon(oct, "currentColor"), keyed(`${section}:`), ` \u00B7 ${about}`),
          row(choices.filter(key => !scheduled(key))),
          h("h4", {}, octicon("clock", "currentColor"), "Schedule"),
          row(choices.filter(scheduled), false, true),
        ];
      }
      return [
        h("h4", {}, octicon(oct, "currentColor"), ...(prefix === "in" ? [about] : prefix === "engine" ? ["Engine"] : [keyed(`${section}:`), ` \u00B7 ${about}`])),
        choices.length ? row(choices) : h("p", { class: "ccity-wf-hint" }, st.empty),
      ];
    }));
    if (st.perJob) pickers[st.id].replaceChildren(h("span", { class: "ccity-wf-key" }, "jobs:"), ...profile.jobs(spec).map(j =>
      h("button", { type: "button", class: "ccity-wf-chip", "data-job": j, "data-key": `job:${st.id}:${j}`, "aria-pressed": String(j === job), title: `Craft the ${j} job` }, icon(`job:${j}`), j)));
  }

  function render() {
    const e = entity();
    if (!e) return;
    const spec = profile.spec(e), doc = el.ownerDocument, focusKey = el.contains(doc.activeElement) ? doc.activeElement.dataset?.key : null;
    addModels([spec.model]);
    jobOf(spec);
    header.render(e, profile.title?.(e));
    meta.replaceChildren(...profile.meta(e, keyed));
    meta.title = profile.metaTitle?.(e) || "";
    const s = profile.status(world, e.id, held?.key), counts = profile.counts(spec, s, job);
    visibleTabs = orderedTabs.filter(st => !st.visible || st.visible(spec));
    if (!visibleTabs.some(st => st.id === tab)) tab = visibleTabs[0].id;
    tabs.replaceChildren(...visibleTabs.map(st => h("button", { type: "button", role: "tab", id: `ccity-wf-tab-${n}-${st.id}`, "data-tab": st.id, "data-key": `tab:${st.id}`,
      "aria-selected": String(tab === st.id), "aria-controls": panels[st.id].id, tabindex: tab === st.id ? "0" : "-1", title: st.title },
    octicon(st.icon, "currentColor"), h("span", {}, st.tab || st.title), ...(counts[st.id] ? [h("span", { class: "ccity-wf-badge" }, String(counts[st.id]))] : []))));
    for (const st of SHOWN) panels[st.id].hidden = st.id !== tab;
    const st = station(tab);
    if (st.groups) {
      renderGrid(st, spec);
      lines[st.id].replaceChildren(...profile.sentence(st, spec, e, keyed, job));
      const result = results[st.id], r = profile.result(e, s, lines[st.id].textContent);
      result.replaceChildren(r.content ?? item(r.oct, r.tint), ...(r.count ? [h("span", { class: "ccity-wf-count" }, String(r.count))] : []));
      result.disabled = !!r.disabled;
      result.classList.toggle("ccity-wf-running", !!r.running);
      result.title = readOnly ? "Read only" : r.title;
      result.setAttribute("aria-label", readOnly && !env.embedded ? `${profile.kind === "run" ? "Actions workflow" : e.farm ? "Farm" : "Agent factory"}, read only: ${lines[st.id].textContent}` : r.aria);
    }
    custom.fill(spec, s, tab, doc);
    if (tab === "search") {
      const q = query.trim().toLowerCase(), crafted = new Set(STATIONS.filter(x => x.groups).flatMap(x => x.read(spec, job)));
      const hits = Object.entries(GROUPS).flatMap(([prefix, [, , blocks]]) => Object.keys(blocks).map(b => `${prefix}:${b}`))
        .filter(key => {
          const { prefix, block } = blockOf(key);
          return offered(STATION_OF[prefix], key, spec) && (!q || `${label(key)} ${GROUPS[prefix][1]} ${block[3] || ""}`.toLowerCase().includes(q));
        });
      found.replaceChildren(...(hits.length ? hits.map(key => slotButton(key, { "data-inv": key, "data-block": key, "data-key": `find:${key}`, "aria-pressed": String(crafted.has(key)),
        "aria-label": `${label(key)}: ${crafted.has(key) ? "remove" : "add"}` })) : [h("p", { class: "ccity-wf-hint" }, st.empty)]));
    }
    if (st.export) {
      markdown.textContent = profile.exporter.text(e, env.branch?.() || "main");
      const parts = profile.exporter.kept?.(e) || [];
      kept.hidden = !parts.length;
      kept.textContent = parts.length ? `Kept as written, not as blocks: ${parts.join(" \u00B7 ")}` : "";
    }
    if (saveButton) saveButton.disabled = saving || !profile.save.dirty(e);
    status.textContent = note || profile.statusText(e, s, readOnly);
    cursor.hidden = !held;
    cursor.replaceChildren(...(held ? [icon(held.key)] : []));
    el.classList.toggle("ccity-wf-holding", !!held);
    if (focusKey && doc.activeElement?.dataset?.key !== focusKey) el.querySelector(`[data-key="${focusKey}"]`)?.focus({ preventScroll: true });
  }

  // One delegated handler for every slot, tab and card.
  el.addEventListener("click", e => {
    const t = e.target.closest?.("button,[data-zone]");
    if (!t || !el.contains(t)) return;
    const st = station(tab), keyboard = e.detail === 0;
    hideTip();
    if (t.dataset.act === "close") return api.close();
    if (t.dataset.act === "edit-agent") return env.onEditWithAgent(entity());
    if (t.dataset.act === "run") return run();
    if (t.dataset.act === "copy") return copyMarkdown();
    if (t.dataset.act === "save") return save();
    if (t.dataset.tab) return select(t.dataset.tab);
    if (t.dataset.recipe) {
      reviewing = recipes[Number(t.dataset.recipe)];
      renderRecipes();
      reviewPanel.querySelector("h3").focus({ preventScroll: true });
      reviewPanel.scrollIntoView({ block: "nearest" });
      return;
    }
    if (t.dataset.act === "apply-recipe") return applyRecipe();
    if (t.dataset.act === "back-recipes") {
      const index = recipes.indexOf(reviewing);
      reviewing = null;
      renderRecipes();
      recipeList.querySelector(`[data-recipe="${index}"]`)?.focus();
      return;
    }
    if (t.dataset.job) { job = t.dataset.job; if (held && held.from != null) held = null; note = ""; return render(); }
    if (t.dataset.slot != null && st?.groups) {
      const i = Number(t.dataset.slot), key = t.dataset.block;
      if (e.shiftKey && key) return quickMove(key);
      if (held) return placeAt(st, i);
      if (key) { hold(key, i); render(); moveCursor(e.clientX, e.clientY); if (keyboard) t.focus(); }
      return;
    }
    if (t.dataset.inv) {
      const key = t.dataset.inv;
      if (e.shiftKey || tab === "search") return quickMove(key);
      if (held) return putBack(st);
      hold(key, null); render(); moveCursor(e.clientX, e.clientY);
      // Keyboard: jump to the slot it would fill, as Minecraft controllers do.
      if (keyboard) {
        const pos = layout(st, profile.spec(entity())), prefix = blockOf(key).prefix, j = st.slots ? st.slots.indexOf(prefix) : pos.indexOf(key) >= 0 ? pos.indexOf(key)
          : st.one.includes(prefix) ? pos.findIndex(k => k && blockOf(k).prefix === prefix) : pos.indexOf(null);
        grids[st.id].children[Math.max(0, j)]?.focus();
      }
      return;
    }
    if (t.dataset.zone === "inv" && held && st?.groups) putBack(st);
  });
  el.addEventListener("keydown", e => {
    const t = e.target;
    if (tabs.contains(t) && t.getAttribute?.("role") === "tab" && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      const i = visibleTabs.findIndex(st => st.id === tab), last = visibleTabs.length - 1;
      return select(visibleTabs[e.key === "Home" ? 0 : e.key === "End" ? last : (i + (e.key === "ArrowRight" ? 1 : last)) % visibleTabs.length].id, true);
    }
    if (e.key === "Enter" && e.shiftKey && t.dataset?.block) { e.preventDefault(); return quickMove(t.dataset.block); }
    const box = t.closest?.(".ccity-wf-grid,.ccity-wf-row");
    if (!box || !t.matches?.("button") || !e.key.startsWith("Arrow")) return;
    const all = [...box.querySelectorAll("button")], i = all.indexOf(t);
    const cols = Math.max(1, el.ownerDocument.defaultView.getComputedStyle(box).gridTemplateColumns.split(" ").filter(Boolean).length);
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
    const next = all[i + step];
    if (next) { e.preventDefault(); next.focus(); }
  });
  el.addEventListener("pointermove", e => moveCursor(e.clientX, e.clientY));
  el.addEventListener("pointerleave", () => { cursor.hidden = true; });
  el.addEventListener("focusin", e => {
    const t = e.target.closest?.("[data-block]");
    if (t) { const r = t.getBoundingClientRect(); moveCursor(r.left + r.width / 2, r.top + r.height / 2); }
  });
  // HTML5 drag and drop: drag a block into a slot, between slots, or back to the inventory.
  el.addEventListener("dragstart", e => {
    const t = e.target.closest?.("[data-block]");
    if (!t) return;
    if (readOnly) { e.preventDefault(); return; }
    hideTip();
    e.dataTransfer.setData(DRAG, `${t.dataset.slot ?? ""}|${t.dataset.block}`);
    e.dataTransfer.effectAllowed = "move";
  });
  const dropTarget = e => e.target.closest?.("[data-slot],[data-zone=inv]");
  el.addEventListener("dragover", e => {
    if (readOnly || !e.dataTransfer?.types?.includes(DRAG)) return;
    const t = dropTarget(e);
    for (const o of el.querySelectorAll(".ccity-wf-over")) if (o !== t) o.classList.remove("ccity-wf-over");
    if (t) { e.preventDefault(); t.classList.add("ccity-wf-over"); }
  });
  el.addEventListener("drop", e => {
    for (const o of el.querySelectorAll(".ccity-wf-over")) o.classList.remove("ccity-wf-over");
    const t = dropTarget(e), [from, key] = (e.dataTransfer?.getData(DRAG) || "").split(/\|(.*)/s), st = STATION_OF[blockOf(key || "").prefix];
    if (!t || !key || !st || readOnly || !blockOf(key).block || env.embedded?.locked(key)) return;
    e.preventDefault();
    if (st.id !== tab) { quickMove(key); return; }
    held = { key, from: from === "" ? null : Number(from) };
    if (t.dataset.slot != null) placeAt(st, Number(t.dataset.slot)); else putBack(st);
  });

  search.addEventListener("input", () => { query = search.value; render(); });
  function copyMarkdown() {
    const text = markdown.textContent, nav = el.ownerDocument.defaultView?.navigator, what = profile.exporter.what;
    const done = ok => { note = ok ? `Copied the ${what}` : `Copy failed: select the ${what} below`; render(); note = ""; };
    if (nav?.clipboard?.writeText) nav.clipboard.writeText(text).then(() => done(true), () => done(false));
    else done(false);
  }

  const api = {
    el,
    kind: profile.kind,
    readOnly,
    get id() { return el.hidden ? null : id; },
    setBlocks(prefix, blocks) {
      GROUPS[prefix][2] = Object.assign(Object.create(null), blocks);
      if (held && !blockOf(held.key).block) { held = null; note = ""; }
      api.refresh();
    },
    setRecipes(all) {
      if (!station("recipes")) return;
      recipes = all.filter(recipe => recipe.kind === profile.kind);
      if (recipes.includes(reviewing)) return;
      reviewing = null;
      if (!el.hidden && tab === "recipes") renderRecipes();
    },
    open(next, initialTab = null) {
      const e = findEntity(String(next));
      if (e?.kind !== profile.kind) return false;
      const opening = el.hidden, changing = id !== e.id;
      if (opening) returnFocus = el.ownerDocument.activeElement;
      if (changing || initialTab) { tab = initialTab ?? profile.home; job = null; }
      id = e.id; note = ""; held = null; reviewing = null; el.hidden = false; render();
      if (tab === "recipes") renderRecipes();
      if (opening || changing) env.onOpen?.(e);
      if (!env.embedded) (tabs.querySelector("[aria-selected=true]") || closeButton).focus({ preventScroll: true });
      return true;
    },
    // Escape first drops the held block back where it came from, like closing a Minecraft inventory with an item in hand.
    cancel() {
      if (el.hidden || !held) return false;
      held = null; note = ""; hideTip(); render();
      return true;
    },
    close() {
      if (el.hidden) return;
      const e = entity(), patch = e && !readOnly && custom.flush?.(profile.spec(e), el.ownerDocument);
      if (patch && !edit(patch)) return;
      el.hidden = true; id = null; held = null; hideTip();
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      returnFocus = null; env.onClose?.();
    },
    setTabs(views) {
      for (const st of SHOWN) {
        const view = views.get(`${profile.kind}.${st.id}`);
        if (!view) continue;
        const { title, tab, icon, hint, empty, order } = view;
        Object.assign(st, { title, tab, icon, empty, order });
        if (st.id === "search") search.placeholder = hint;
        hints[st.id].textContent = hint ?? "";
        hints[st.id].hidden = !hint;
        grids[st.id]?.setAttribute("aria-label", readOnly ? `${title} grid, read only` : `${title} grid: pick a block up, then choose a slot`);
        pickers[st.id]?.setAttribute("aria-label", `Job whose ${title.toLowerCase()} you craft`);
      }
      orderedTabs = [...SHOWN].sort((a, b) => a.order - b.order);
      api.refresh();
    },
    refresh() { if (el.hidden) return; if (!entity()) api.close(); else render(); },
  };
  return api;
}

export { createEditor, AGENT, INGREDIENTS, cleanError };
