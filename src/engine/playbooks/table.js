import { CAFETERIA, residentName as nameOf, PLAYBOOK_ICONS } from "../catalog.js";
import { createEditor } from "../editor.js";
import { stateBadge } from "../ui/dialog.js";
import { createTimeline } from "../ui/timeline.js";
import { ACTIONS, definePlaybook, MAX_BYTES, meetingDays, STARTERS } from "./manifest.js";
import { DAY, HOUR } from "./settings.js";
import { reviewRequirements, routeMinimum } from "./review-requirements.js";
import { firstRule, label } from "./tiles.js";
import { renderGallery } from "./render.js";
import { declaration, projectPlaybook, specs } from "./language.js";
import { craftItem } from "../ui/craft.js";
import { authorTiles } from "./author.js";

export const DEV_STATE = {
  available: { label: "Available", icon: "clock" },
  concentrating: { label: "Concentrating", icon: "hourglass" },
  inFlow: { label: "In flow", icon: "zap" },
  interrupted: { label: "Interrupted", icon: "clock" },
  recovering: { label: "Recovering context", icon: "sync" },
  ask: { label: "Waiting for an answer", icon: "comment-discussion" },
  answering: { label: "Answering Copilot", icon: "comment-discussion" },
  think: { label: "Thinking", icon: "comment-discussion" },
  edit: { label: "Editing", icon: "pencil" },
  writeTests: { label: "Writing tests", icon: "file-code" },
  build: { label: "Building", icon: "tools" },
  test: { label: "Running automated tests", icon: "check-circle" },
  use: { label: "Testing manually", icon: "browser" },
  debug: { label: "Debugging", icon: "search" },
  commitPush: { label: "Commit & push", icon: "repo-push" },
};
const phaseLabel = phase => DEV_STATE[phase]?.label ?? phase;
const ref = (world, id) => world.model.byId.get(id)?.ref || id;
function clock(now) {
  const day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][Math.floor(now / DAY) % 7];
  return `${day} ${Math.floor(now % DAY / HOUR)}:${String(Math.floor(now % HOUR / 60)).padStart(2, "0")}`;
}
const bytes = text => new TextEncoder().encode(text).length;
const format = book => {
  const text = JSON.stringify(book, null, 2);
  return bytes(text) > MAX_BYTES ? JSON.stringify(book) : text;
};
function choiceText(world, { id, pick, reason }) {
  if (pick) {
    const { reviewRoute, arbitration: a } = pick;
    const route = reviewRoute ? ` · review route: ${reviewRoute}` : "";
    const ranking = a?.score != null ? ` · ${a.policy} ${a.score} (expertise ${a.E}, load ${a.L}, coverage ${a.B})` +
      (a.runnerUp ? ` · runner-up: ${a.runnerUp.owner} (${a.runnerUp.score})` : "") : "";
    const policy = pick.policy ? ` \u00b7 ${specs.get(pick.policy).label}${pick.preempt ? ", pause current task" :
      pick.abandon ? ", replace PR" : pick.escalate ? ", transfer" : ""} \u00b7 ${pick.estimateMinutes} min estimated` : "";
    return `${pick.action} ${ref(world, pick.target)} · ${pick.rule} · ${pick.pay} coins · score ${+pick.score.toFixed(2)}${route}${ranking}${policy}`;
  }
  const doing = world.playbooks.status(id)?.doing;
  return doing ? `${phaseLabel(doing.phase)}: ${doing.action} ${ref(world, doing.target)}` : reason;
}
/** Each table edits one shared definition. The empty table always starts a separate design. */
export function playbookProfile(env, show, close) {
  const { world, h, octicon, onChange, catalog, selectTile } = env;
  const board = world.playbooks;
  const button = (name, text, attrs = {}) => h("button", { type: "button", "data-control": `playbooks.${name}`, ...attrs }, text);
  const about = h("span");
  const status = h("p", { class: "ccity-is-status", role: "status" });
  const name = h("input", { type: "text", "aria-label": "Playbook ID", required: true,
    placeholder: "team.triage", spellcheck: false, autocomplete: "off" });
  const templates = h("div", { class: "ccity-wf-recipes", role: "group", "aria-label": "Playbook templates" });
  const gallery = h("details", { class: "ccity-tile-gallery" }, h("summary", {}, "Tile catalog and examples"));
  gallery.addEventListener("toggle", () => {
    if (gallery.open && gallery.childElementCount === 1) gallery.append(renderGallery(h, fromTemplate));
  });
  const back = button("templates", "Templates", { onclick: showTemplates });
  const sections = [["queries", "Query", "Queries", "git-branch"], ["metrics", "Metric", "Metrics", "workflow"], ["rules", "Rule", "Rules", "book"]];
  const panels = sections.map(() => h("div"));
  const undo = button("undo", "Undo");
  const preview = h("div", { class: "ccity-wf-table ccity-pb-preview", "data-preview": "playbook" });
  const timeline = createTimeline(h);
  const diagnostics = h("details", { class: "ccity-wf-table", hidden: true });
  const validation = h("p", { class: "ccity-is-status", role: "alert" });
  const editorTools = h("div", { class: "ccity-wf-foot" }, name, undo, back);
  const context = h("div", { class: "ccity-wf-panel" }, validation, preview, timeline.el);
  const save = button("save", "", { class: "ccity-wf-save", type: "submit" });
  const disable = button("disable", "Disable playbook");
  let draft, tile, key;

  function fromTemplate(book) {
    const base = book ? book.id.replace(/^town\./, "my.") : "my.playbook";
    let next = base;
    for (let i = 2; catalog.entries.has(next); i++) next = `${base}-${i}`;
    const data = book ? { ...book, id: next } : { version: 1, id: next, contributes: [
      { id: "open", point: "simulation.queries", query: { kind: "issue", state: "open" } },
      { id: "work", point: "simulation.rules", rule: { action: { id: "code", targets: "open" }, priority: 0, cooldownMinutes: 0 } },
    ] };
    prepare(format(data));
    show(tile.id, "queries");
  }
  function showTemplates() {
    prepare(null);
    show(tile.id, "templates");
  }
  for (const book of [null, ...STARTERS]) {
    const icon = book ? specs.get(firstRule(book).action.id).icon : "plus";
    const card = button("template", [
      craftItem(h, octicon(icon, "currentColor"), "var(--_cc-accent)"),
      h("strong", {}, book ? label(book) : "Start from scratch"),
      h("small", {}, book ? book.id : "Start with open issues"),
    ], { class: "ccity-wf-card", "data-template": book?.id ?? "blank" });
    card.addEventListener("click", () => fromTemplate(book));
    templates.append(card);
  }
  templates.append(gallery);
  function edit(text) {
    if (draft.text === text) return;
    if (draft.book) {
      draft.undo.push(draft.text);
      if (draft.undo.length > 100) draft.undo.shift();
    }
    draft.text = text;
    changed();
  }
  function restore() {
    if (!draft.undo.length) return;
    draft.text = draft.undo.pop();
    changed();
    tiles();
  }
  undo.onclick = restore;
  name.addEventListener("input", () => { draft.graph.id = name.value; updateTiles(); });
  function updateTiles(focus = "") {
    edit(format(declaration(draft.graph)));
    if (focus && draft.book) tiles(focus);
    for (const control of panels.flatMap(panel => [...panel.querySelectorAll("[data-structure]")])) {
      if (!draft.book && !control.disabled) {
        control.dataset.paused = "";
        control.disabled = true;
      } else if (draft.book && control.hasAttribute("data-paused")) {
        delete control.dataset.paused;
        control.disabled = false;
      }
    }
  }
  function tiles(focus = "") {
    const expanded = new Set(panels.flatMap(panel => [...panel.querySelectorAll("details[open]")].map(d => d.dataset.model)));
    draft.graph = projectPlaybook(JSON.parse(draft.text));
    name.value = draft.book.id;
    const groups = authorTiles(h, draft.graph, updateTiles, message => { status.textContent = message; });
    sections.forEach(([, type], i) => panels[i].replaceChildren(groups[type]));
    for (const panel of panels) for (const section of panel.querySelectorAll("details")) section.open = expanded.has(section.dataset.model);
    if (focus) (panels.map(panel => panel.querySelector(`[aria-label="${focus}"]`)).find(Boolean) ?? name).focus();
  }
  function activity(trace) {
    const who = id => {
      const person = world.model.byId.get(id);
      return person?.kind === "person" ? nameOf(person) : id;
    };
    const events = trace.filter(e => e?.id === key || typeof e?.rule === "string" && e.rule.startsWith(`${key}/`));
    timeline.render(events.slice(-3).map(e => {
      const text = e.type === "enabled" ? `Enabled for ${e.developers.map(who).join(", ")}` :
        e.type === "disabled" ? "Disabled" : `${who(e.owner)} ${e.type} ${ref(world, e.target)}: ${e.result ?? e.action}`;
      return { text, time: clock(e.time), icon: "workflow" };
    }));
  }
  function controls(creating, installed, error) {
    const same = installed && JSON.stringify(draft.book) === JSON.stringify(installed.manifest);
    const entry = catalog.entries.get(key);
    if (entry) {
      const state = !installed ? "Draft" : installed.enabled ? "Enabled" : installed.developers.length ? "Disabled" : "Unassigned";
      const source = creating ? "New copy" : installed && !same ? "Unsaved" : entry.source;
      about.replaceChildren(stateBadge(h, octicon, state, installed?.enabled ? "check-circle" : "book", installed?.enabled ? "open" : "idle"),
        `${source} \u00b7 Local simulation only`);
    } else about.textContent = draft.book ? `${label(draft.book)} \u00b7 Local simulation only` : "Local simulation only";

    disable.hidden = env.locked || !draft.book || !installed?.enabled;
    disable.disabled = !same;
    disable.title = disable.disabled ? "Save or close your edits before disabling" : "Stop new claims. Accepted work will finish.";
    save.hidden = !!env.locked;
    save.disabled = !!error || !!same;
    const caption = creating ? "Create playbook" : "Save playbook";
    if (save.textContent !== caption) save.replaceChildren(octicon(creating ? "plus" : "pencil", "currentColor"), caption);
    if (validation.textContent !== error) validation.textContent = error;
  }
  function refresh() {
    if (!tile) return;
    const issues = catalog.warnings;
    if (issues.length && diagnostics.hidden) {
      diagnostics.hidden = false;
      diagnostics.append(h("summary", {}, `Checkout: ${issues.length} playbook warnings`), ...issues.map(s => h("div", {}, s)));
    }
    if (!draft) return;
    const creating = !key || !!draft.book && key !== draft.book.id;
    const duplicate = creating && catalog.entries.has(draft.book?.id);
    const entry = catalog.entries.get(key);
    const installed = !creating && entry?.enabled != null ? entry : null;
    const bindings = installed?.enabled ? installed.developers : [];
    const snapshot = installed ? board.snapshot() : null;
    timeline.el.hidden = !installed;
    if (installed) activity(snapshot?.trace ?? []);
    let result, error = duplicate ? `${draft.book.id} already has a tile. Choose another ID or edit that tile.` : draft.error;
    if (!error) {
      try { result = board.preview(draft.book, bindings); }
      catch (err) { error = err.message; }
    }
    controls(creating, installed, error);
    name.setAttribute("aria-invalid", String(duplicate || draft.error.includes("playbook.id")));
    const active = name.ownerDocument.activeElement;
    const card = error && panels.some(panel => panel.contains(active)) && active.closest(".ccity-tile-card");
    if (card && validation.parentNode !== card) card.append(validation);
    else if (!card && validation.parentNode !== context) context.prepend(validation);
    preview.hidden = !result;
    if (!result) return;
    preview.replaceChildren(h("h3", {}, "Preview"));
    const assigned = new Set(bindings.map(d => d.id));
    const rows = new Map(draft.book.contributes.map(row => [row.id, row]));
    for (const { id, count, counts, reason } of result.rules) {
      const ratio = counts && counts[1] ? `${counts.join("/")} (${Math.round(1000 * counts[0] / counts[1]) / 10}%) \u00b7 ` : "";
      const { action } = rows.get(id.slice(draft.book.id.length + 1)).rule;
      const filters = [];
      for (let query = rows.get(action.targets).query; query; query = rows.get(query.from)?.query)
        if (query.authorKind) filters.push(`author: ${query.authorKind}`);
      if (action.reviewRoute) filters.push(`review route: ${action.reviewRoute}`);
      preview.append(h("div", {}, `${id}: `, reason || `${ratio}${count} matching target${count === 1 ? "" : "s"}`,
        filters.length ? ` · ${filters.join(" · ")}` : ""));
    }
    if (draft.book.contributes.some(c => c.rule?.repair))
      preview.append(h("div", { class: "ccity-wf-hint" }, "Target counts are before repair conditions. Each resident checks those when choosing work."));
    for (const choice of result.choices) {
      const person = world.model.byId.get(choice.id);
      if (!person || !assigned.has(choice.id)) continue;
      preview.append(h("div", {}, h("strong", {}, `${nameOf(person)}: `), choiceText(world, choice)));
    }
    if (!bindings.length) {
      const hint = creating ? key ? "A new ID creates an unassigned copy. The original playbook stays on its tile." : "Create the tile first, then assign a developer." :
        !board.roster().length ? "No eligible residents in this town." : "Assign this playbook in a resident's crafting grid.";
      preview.append(h("div", { class: "ccity-wf-hint" }, hint));
    }
  }
  function changed() {
    status.textContent = "";
    status.classList.remove("ccity-is-pending");
    draft.error = "";
    try {
      if (bytes(draft.text) > MAX_BYTES) throw new Error("Playbook exceeds 32 KiB");
      const data = JSON.parse(draft.text);
      draft.book = definePlaybook(data);
    } catch (error) {
      draft.book = null;
      draft.error = error.message;
    }
    undo.disabled = !draft.undo.length;
    refresh();
  }
  function prepare(text) {
    draft = text == null ? null : { text, undo: [] };
    context.prepend(validation);
    validation.textContent = status.textContent = "";
    for (const panel of panels) panel.replaceChildren();
    editorTools.hidden = context.hidden = !draft;
    back.hidden = !!key;
    if (!draft) {
      for (const action of [save, disable]) action.hidden = action.disabled = true;
      about.textContent = "Start from scratch or choose a template. Each playbook gets its own tile.";
      refresh();
      return;
    }
    changed();
    tiles();
  }
  function focusDraft() {
    name.focus({ preventScroll: true });
    name.select();
  }
  function commit(action) {
    if (env.locked) return;
    const book = draft.book;
    try {
      if (action === "disable") board.disable(key);
      else {
        const existing = book.id === key && catalog.entries.get(key);
        if (existing?.enabled) board.enable(book, existing.developers);
        else board.pin(book);
      }
    } catch (error) { status.classList.remove("ccity-is-pending"); status.textContent = error.message; return; }
    close();
    onChange();
    selectTile(catalog.tiles.get(book.id).id);
  }
  disable.addEventListener("click", () => commit("disable"));
  return {
    kind: "playbook", home: "templates", groups: {},
    stations: [{ id: "templates", title: "Templates", icon: "book", visible: spec => !spec.editing },
      ...sections.map(([id, , title, icon]) => ({ id, title, icon, visible: spec => spec.editing }))],
    spec: () => ({ editing: !!draft }), counts: () => ({}), status: () => null, statusText: () => "",
    title: e => key ? label(catalog.entries.get(key).manifest) : e.label,
    meta: () => [about],
    panels({ n }) {
      validation.id = `ccity-wf-playbook-error-${n}`;
      name.setAttribute("aria-errormessage", validation.id);
      return {
        stations: { templates: [templates], ...Object.fromEntries(sections.map(([id], i) => [id, [panels[i]]])) },
        settings: [], toolbar: editorTools, summary: [context, diagnostics, status],
        action: [disable, save],
        fill() {
          if (validation.closest("[hidden]") && !context.hidden) context.prepend(validation);
        },
        submit() { if (!save.disabled) commit("save"); },
      };
    },
    load(next) {
      tile = next; key = tile.playbookId;
      prepare(key ? format(catalog.entries.get(key).manifest) : null);
    },
    focus() {
      if (draft) focusDraft();
      else templates.firstElementChild.focus({ preventScroll: true });
    },
    reset() { tile = draft = null; },
    refresh,
  };
}

export function createPlaybookTable(env) {
  const profile = playbookProfile(env, show, () => table.close());
  const table = createEditor({ ...env, readOnly: !!env.locked, onClose() { profile.reset(); env.onClose(); } }, profile);
  table.el.classList.add("ccity-pb");
  function show(id, tab) {
    if (!table.open(id, tab)) return false;
    table.el.scrollTop = 0;
    profile.focus();
    return true;
  }
  function open(id) {
    const tile = env.entity(id);
    if (tile?.kind !== table.kind) return false;
    profile.load(tile);
    return show(id, tile.playbookId ? "queries" : "templates");
  }
  return {
    el: table.el, kind: table.kind, get id() { return table.id; }, open, close: table.close, cancel: table.cancel,
    refresh() { table.refresh(); profile.refresh(); },
    refreshPreview: profile.refresh,
  };
}

const bookId = key => key.slice("playbook:".length);

export function residentProfile({ world, h, face, catalog, readOnly }) {
  const board = world.playbooks;
  const priorities = h("div", { class: "ccity-wf-fields" });
  const prediction = h("span"), error = h("span", { role: "alert" });
  const summary = h("div", { class: "ccity-wf-table", "data-preview": "resident" }, h("strong", {}, "Preview: "), prediction, error);
  const action = h("button", { type: "button", class: "ccity-wf-save", "data-act": "run", "data-control": "playbooks.apply" }, "Apply changes");
  let draft, saved, shown;

  function remember() {
    saved = new Map(draft.books.map(id => [id, draft.priorities.get(id)]));
  }
  function assignments() {
    return draft.books.map(id => ({ manifest: catalog.entries.get(id).manifest,
      ...(draft.priorities.has(id) && { priority: draft.priorities.get(id) }) }));
  }
  function preview(id) {
    const dirty = saved.size !== draft.books.length || draft.books.some(key => !saved.has(key) || saved.get(key) !== draft.priorities.get(key));
    let line = "", problem = "";
    try {
      const choice = board.previewAssignments(id, assignments());
      line = choice ? choiceText(world, choice) : dirty ? "No new playbook work. Accepted jobs will finish." : "No playbooks assigned.";
    } catch (err) { problem = err.message; }
    if (prediction.textContent !== line) prediction.textContent = line;
    if (error.textContent !== problem) error.textContent = problem;
    action.disabled = !dirty || !!problem;
    return { dirty, disabled: action.disabled, problem };
  }
  return {
    kind: "person", home: "craft",
    title: person => nameOf(person),
    groups: { playbook: ["playbooks", "Personal playbooks", {}, "book"] },
    stations: [
      { id: "craft", size: 6, cols: 3, grow: true, labels: true, groups: ["playbook"], one: [],
        read: spec => spec.books.map(key => `playbook:${key}`), write: list => ({ books: list.map(bookId) }),
        available: key => catalog.entries.has(bookId(key)) },
      { id: "settings" },
    ],
    load(id) {
      draft = { books: [], priorities: new Map() };
      for (const { manifest, developers, enabled } of catalog.entries.values()) {
        const binding = enabled && developers.find(d => d.id === id);
        if (!binding) continue;
        draft.books.push(manifest.id);
        if (binding.priority != null) draft.priorities.set(manifest.id, binding.priority);
      }
      remember();
    },
    inventory() {
      return Object.fromEntries([...catalog.entries].map(([key, { manifest: book }]) => {
        const title = STARTERS.some(s => s.id === key) ? label(book) : key;
        const about = book.contributes.filter(c => c.rule).map(({ rule }) => `${ACTIONS[rule.action.id]} (priority ${rule.priority})`);
        return [key, [title, PLAYBOOK_ICONS[firstRule(book).action.id], "ok", about.join(" \u00b7 ")]];
      }));
    },
    spec: () => draft,
    set: (_world, _id, spec) => { draft = spec; },
    yaml: bookId,
    lore: (_key, about) => about,
    meta: person => [`Playbooks for ${nameOf(person)} \u00b7 Local simulation only`],
    counts: spec => ({ craft: spec.books.length }),
    sentence: (_station, spec, _person, keyed) => spec.books.length ? [keyed(spec.books.join(" \u00b7 "))] :
      ["Pick a playbook from the inventory, then choose a slot."],
    preview,
    status: (_world, id) => preview(id),
    statusText: (person, s) => s.dirty ? `Only ${nameOf(person)} will change.` : "Select a playbook tile to edit its shared rules.",
    result(person, s) {
      const title = `Apply playbooks to ${nameOf(person)}`;
      return { content: face(person.avatar), title: s.disabled ? `${title}: ${s.problem || "no changes to apply"}` : title, aria: title, disabled: s.disabled };
    },
    dispatch(_world, person) {
      try { board.setAssignments(person.id, assignments()); }
      catch (err) { return { ok: false, note: err.message }; }
      for (const id of draft.priorities.keys()) if (!draft.books.includes(id)) draft.priorities.delete(id);
      remember();
      return { ok: true, note: `Updated ${nameOf(person)}. Accepted work keeps its terms.` };
    },
    panels({ settle }) {
      const settings = [h("div", { class: "ccity-wf-table" }, h("h3", {}, "Personal priorities"), priorities)];
      return { settings, summary, action,
        fill(spec, _status, tab) {
          if (tab !== "settings" || shown === spec.books) return;
          shown = spec.books;
          priorities.replaceChildren(...spec.books.map(id => {
            const book = catalog.entries.get(id).manifest, rules = book.contributes.filter(c => c.rule);
            const input = h("input", { type: "number", min: -100, max: 100, step: 1, value: spec.priorities.get(id) ?? "",
              placeholder: rules.length === 1 ? String(firstRule(book).priority) : "Default",
              "aria-label": `Personal priority for ${id}`, "data-key": `priority:${id}`, readOnly: !!readOnly });
            input.addEventListener("input", () => {
              const values = new Map(draft.priorities);
              if (!input.value && !input.validity.badInput) values.delete(id);
              else values.set(id, input.valueAsNumber);
              settle({ priorities: values });
            });
            return h("label", { class: "ccity-wf-field" }, label(book), h("small", { class: "ccity-wf-key" }, id), input);
          }));
          if (!spec.books.length) priorities.append("Add a playbook to the grid first.");
        },
      };
    },
  };
}

export function createResidentTable(env) {
  const profile = residentProfile(env);
  const table = createEditor({ ...env, onChange: () => table.refresh(), onDispatch: ok => {
    if (!ok) return;
    env.onChange();
    table.el.querySelector('[role=tab][aria-selected=true]').focus({ preventScroll: true });
  } }, profile);
  const result = table.el.querySelector(".ccity-wf-result");
  const canEdit = id => env.world.playbooks.roster().includes(id);
  table.setTabs(new Map([
    ["person.craft", { title: "Playbooks", icon: "book", hint: "Drag blocks between the grid and inventory, or Shift-click to add or remove one." }],
    ["person.settings", { title: "Priorities", icon: "gear", hint: "Use -100 to 100. Higher priorities make work more attractive. Leave blank to use each rule's priority." }],
  ]));
  return {
    el: table.el, kind: table.kind, get id() { return table.id; }, canEdit, close: table.close, cancel: table.cancel,
    open(id) {
      if (!canEdit(id)) return false;
      if (id !== table.id) {
        table.close();
        profile.load(id);
        table.setBlocks("playbook", profile.inventory());
      }
      return table.open(id);
    },
    refresh() {
      if (!table.id) return;
      if (!canEdit(table.id)) table.close();
      else table.setBlocks("playbook", profile.inventory());
    },
    refreshPreview() {
      if (!table.id) return;
      if (!canEdit(table.id)) table.close();
      else result.disabled = profile.preview(table.id).disabled;
    },
  };
}

export function decisionDetails(world, item) {
  const snapshot = world.decisions;
  if (!snapshot) return [];
  const record = (item.kind === "person" ? snapshot.people : snapshot.entities).find(row => row.id === item.id);
  if (!record) return [];
  const rows = [];
  for (const result of record.assessments ?? []) {
    const outcome = result.pending ? "Pending" : result.status === "answered" ? result.answer :
      `${result.status}${result.reason ? ` (${result.reason})` : ""}`;
    rows.push([`Assessment: ${result.id}`, `${outcome} · ${result.fresh ? "Fresh" : "Unavailable or stale"} · ` +
      `v${result.definitionVersion} · ${result.provider ?? "No provider"}${result.model ? ` / ${result.model}` : ""} · ` +
      `Evidence fields: ${result.evidenceFields.join(", ") || "none"}`]);
  }
  for (const rule of record.rules.slice(0, 6)) {
    rows.push(["Assessment rule", `${rule.rule} · ${rule.offered ? "Offered" : "Not offered"} · priority ${rule.priority}` +
      `${rule.previewSelected ? " · Selected in preview" : ""} · ` +
      rule.inputs.map(input => `${input.input.replace(/^event_/, "")}=${input.value}`).join(", ")]);
  }
  const metrics = snapshot.metrics;
  if (metrics) {
    const coverage = snapshot.coverage ? `${snapshot.coverage.available}/${snapshot.coverage.eligible} eligible assessments available · ` : "";
    rows.push(["Decision intelligence", `${coverage}${metrics.calls} inference calls · ` +
      `${metrics.hits} cache hits · ${metrics.failures} failures · ${metrics.timeouts} timeouts · ` +
      `${metrics.statuses.unknown} unknown · ${metrics.statuses.tied} tied · ${metrics.statuses.refused} refused` +
      ` · ${metrics.calls ? Math.round(metrics.latencyMs / metrics.calls) : 0} ms mean latency`]);
    const domains = Object.entries(metrics.consumption).map(([domain, count]) => `${domain}: ${count}`).join(", ");
    if (domains) rows.push(["Assessment use", domains]);
  }
  return rows;
}

export function workDetails(world, item) {
  const board = world.playbooks;
  const task = job => `${job.action} ${ref(world, job.target)}`;
  if (item.kind === "meeting") {
    const { meetings, session: current } = board.room(), at = m => `${String(Math.floor(m.start / 60)).padStart(2, "0")}:${String(m.start % 60).padStart(2, "0")}`;
    const people = ids => ids.map(id => world.model.byId.get(id)?.label || id).join(", ") || "Nobody";
    const dinner = current?.action === "dinner";
    if (item.id === CAFETERIA) return [
      ["Dinner", "Daily 18:00–19:00"],
      ["At the table", people(dinner ? current.present : [])],
      ["Morale", "Share an hour of dinner and PR knowledge with another resident: +5. Miss dinner or eat alone: −5."],
    ];
    const session = dinner ? null : current;
    return [
      ["Schedule", meetings.map(m => `${m.action === "standup" ? "Standup: " : ""}${meetingDays(m)} ${at(m)}, ${m.minutes} min, ` +
        `${m.mandatory !== false ? "mandatory" : "optional"}, knowledge ${m.sharingPercent ?? board.settings.sharingPercent}%` +
        `${m.action === "standup" ? " / team size" : ""}${m.teams ? ` (${m.teams.join(", ")})` : ""}`).join("; ") || "No meetings"],
      ["Now", session ? `${session.action === "standup" ? "Standup" : "Meeting"} until ${clock(session.end)}` : "Free"],
      ...(session ? [["Attending", people(session.people)], ["At the table", people(session.present)],
        ["Knowledge-sharing chances", session.knowledge.map(r => `${r.sharingPercent}%`).join(", ") || "No reports"]] : []),
    ];
  }
  if (item.kind === "person") {
    const status = board.status(item.id);
    if (!status) {
      const focus = world.npc(item.id)?.memory?.focus;
      return focus ? [["Focus", `${phaseLabel(focus.state)} · ${Math.floor(focus.level * 100)}% on ${ref(world, focus.target)}`]] : [];
    }
    const { doing, paused, interrupted, awaitingCI, sessions, todo, reason, last, cognition: mind } = status;
    const use = status.decision;
    const skill = status.skill?.last, rejected = skill?.rejected ?? skill?.choices?.[skill.selected]?.rejected;
    return [
      ["Doing", [paused, doing && `${task(doing)} (${phaseLabel(doing.phase)}${doing.flow ? ", in flow" : ""})`].filter(Boolean).join(" - ") || "Idle"],
      ...(skill ? [["Experimental skill", skill.summary]] : []),
      ...(skill?.values && !Array.isArray(skill.values) ? [["Prior inputs",
        Object.entries(skill.values).map(([k, v]) => `${k}: ${+Number(v).toFixed(2)}`).join(", ")],
      ["Assumption", skill.assumption]] : []),
      ...(rejected?.length ? [["Unavailable variants", rejected.slice(0, 3).map(r =>
        `${r.name}: ${r.reason}`).join("; ")]] : []),
      ...(status.skill?.active.length ? [["Commitments", status.skill.active.map(c =>
        `${c.goal} · ${ref(world, c.target)} · ${c.phase} (${c.steps} action${c.steps === 1 ? "" : "s"})`).join("; ")]] : []),
      ...(use ? [["Last decision", `${use.decisionId} v${use.definitionVersion}: ${use.answer} · ${use.provider} / ${use.model} · ` +
        `${use.policy} on ${ref(world, use.entityId)} · available ${clock(use.availableAt)} · evidence ${use.evidenceFingerprint.slice(0, 12)}` +
        (use.previous ? ` · preferred over ${use.previousAction} ${ref(world, use.previous)}` : use.changed ? " · instead of idle" : "")]] : []),
      ["Morale", `${status.morale}/100`],
      ...(mind ? [["Focus", `${phaseLabel(mind.cognitiveState)} · ${Math.floor(mind.flowLevel * 100)}%` +
        (mind.cognitiveTask ? ` on ${ref(world, mind.cognitiveTask)} · needs ${Math.round(mind.flowThreshold * 100)}%` : "")],
      ...(mind.cognitiveState === "recovering" ? [["Context recovery", `${Math.floor(mind.recoveryProgress * 100)}%`]] : []),
      ...(mind.pending.length ? [["Waiting requests", mind.pending.map(r => `${r.activity} ${r.target} (${r.status ?? "pending"})`).join(", ")]] : []),
      ...(mind.history.length ? [["Focus history", mind.history.slice(-5).map(r =>
        `${clock(r.time)} ${r.source ? `${r.source} ${r.status}` : phaseLabel(r.state)}: ${r.target}`).join("; ")]] : [])] : []),
      ...(doing?.failure ? [["Local failure", `${doing.failure.check}: ${doing.failure.path}`]] : []),
      ...(doing ? [["Playbook", `${doing.rule} \u00b7 ${doing.pay} coins \u00b7 score ${+doing.score.toFixed(2)}`]] : []),
      ["To do", todo.length ? todo.slice(0, 5).map(task).join(", ") : reason || "None"],
      ...(interrupted ? [["Paused work", task(interrupted)]] : []),
      ...(awaitingCI ? [["Waiting for CI", ref(world, awaitingCI)]] : []),
      ...(["working", "edit"].includes(doing?.phase) ? [["Uninterrupted", `${Math.floor(doing.uninterruptedSeconds / 60)} min`]] : []),
      ...sessions.map(job => ["Agent session", `${ref(world, job.target)}: ${phaseLabel(job.phase)}`]),
      ["Last outcome", last ? `${last.result} (${ref(world, last.target)}) \u00b7 ${last.earned} coins earned` : "None yet"],
    ];
  }
  const work = board.inspect(item.id);
  if (!work) return [];
  const rows = work.reason ? [["Playbook", work.reason]] : [];
  const specification = work.workingSpecification ?? work.specification;
  if (specification) {
    rows.push(["Working tree", specification.dirty ? "Local edits — commit & push to trigger Actions" : "No unpushed artifact edits"]);
    rows.push(["Specification revisions", `Spec ${specification.specRevision} · Tests ${specification.testRevision} · Code ${specification.codeRevision}`]);
    const testing = specification.testing;
    rows.push(["Behavior coverage", `${+testing.behaviorCoverage.toFixed(1)}% (${testing.coveredBehaviors}/${specification.behaviors.length} product behaviors)`]);
    rows.push(["Test stability", testing.stability == null ? "No linked tests" :
      `${+testing.stability.toFixed(1)}% chance of no random failures per suite pass`]);
    rows.push(["Test stability debt", testing.stabilityDebt == null ? "No linked tests" :
      `${+testing.stabilityDebt.toFixed(1)}% risk of a random failure per suite pass`]);
    for (const b of specification.behaviors) {
      rows.push([b.title, `Spec: ${b.specified ?? "Unspecified"} · Code: ${b.implementation ?? "Not implemented"}${b.question ? " · Open question" : ""}`]);
      rows.push([`Tests: ${b.id}`, b.tests.length ? b.tests.map(t =>
        `${t.id}: expect ${t.expected} · ${t.stability}% stable${t.reaches ? "" : " (does not exercise behavior)"}`).join("; ") : "No linked tests"]);
    }
    const last = specification.evidence.at(-1);
    if (last) {
      const flakes = last.results.filter(r => r.flaky).length;
      rows.push(["Behavior evidence", `${last.source} · ${last.head || "local branch"} · ${last.current ? "Current" : "Stale"} · ` +
        `${last.results.filter(r => r.pass).length}/${last.results.length} passing${flakes ? ` · ${flakes} flaky failure${flakes === 1 ? "" : "s"}` : ""}`]);
    }
    if (last?.actions) {
      const a = last.actions;
      rows.push(["Actions test execution", `${a.event}${a.activity ? ` (${a.activity})` : ""} · ${a.workflow}/${a.job}/${a.step} · ` +
        `${a.imported ? "Imported result" : `Run ${a.run}, attempt ${a.attempt + 1}`}`]);
    }
    for (const f of specification.findings.filter(f => !f.resolved && !f.withdrawn))
      rows.push([`Observed ${f.artifact} finding: ${f.behavior}`, `${f.source}: expected ${f.expected}, observed ${f.actual ?? "Missing"}`]);
    rows.push(["Specification boundary", "Passing assertions show agreement with tests, not proof of the user's intent."]);
  }
  if (work.git) rows.push(["Git branch", `${work.git.branch} · ${work.git.head} · ${work.git.checks ?? "No push workflow"}`]);
  if (work.files) rows.push(["Branch files", work.files.map(f => f.path).join(", ")]);
  for (const { region, recent, prior } of work.history ?? []) {
    if (recent >= 2) rows.push([`Merges at opening: ${region}`, `${recent} in the last day, ${prior} in the previous 6 days`]);
  }
  if (item.kind === "pull" && !item.requiredChecks && item.requireCI != null) rows.push(["CI rule", item.requireCI ? "Required" : "Advisory"]);
  if (work.failedCheck) rows.push(["Failed CI step", work.failedCheck]);
  if (work.managed) {
    const { required: goal, approvals } = reviewRequirements(work);
    if (work.route) {
      rows.push(["Review route", work.route]);
      if (work.botState !== "off") rows.push(["Bot comment", work.botState]);
      const added = goal - routeMinimum(work.route);
      if (added > 0) rows.push(["Repository protection", `${added} additional human approval${added === 1 ? "" : "s"} required`]);
    }
    rows.push(["Human approvals", goal ? `${approvals} of ${goal}${approvals ? `: ${work.votes.join(", ")}` : ""}` : "Not required"]);
    if (work.conflicts) rows.push(["Conflicts", `${work.conflicts} to reconcile`]);
  }
  const repair = work.repair;
  if (repair) {
    const minutes = n => `${n > 0 && n < 0.1 ? "<0.1" : +n.toFixed(1)} min`;
    const owner = world.model.byId.get(repair.owner)?.label || repair.owner;
    const activity = [owner, phaseLabel(repair.phase), repair.paused ? `Paused: ${repair.paused}` : repair.flow && "In flow"];
    const blocking = work.findings.filter(f => f.blocking).length;
    rows.push(
      ["Observed quality", `${Math.round(repair.initialObservedQuality)}% at opening → ${Math.round(repair.observedQuality)}% now`],
      ["Findings", `${work.findings.length} known · ${blocking} blocking`],
      ["Known repair work", `${minutes(repair.remainingMinutes)} remaining · ${minutes(repair.completedMinutes)} completed`],
      ["Active repair time", minutes(repair.activeMinutes)],
      ...(owner || repair.remainingMinutes ? [["Repair assignment", owner ? activity.filter(Boolean).join(" · ") : "Unassigned"]] : []),
      ["Review history", `Reviews: ${repair.reviews} · Revisions: ${repair.revisions}`],
      ["Waiting time", `${minutes(repair.repairWaitMinutes)} for repair · ${minutes(repair.reviewWaitMinutes)} for review`],
    );
    for (const f of work.findings) {
      const kind = f.category === f.kind ? f.category : `${f.category} · ${f.kind}`;
      rows.push([`${f.type} (${f.source})`,
        `${kind} · Severity ${f.severity} · ${f.blocking ? "Blocking" : "Non-blocking"} · ${minutes(f.remainingMinutes)} remaining`]);
    }
  }
  return rows;
}
