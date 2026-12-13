import { PLAYBOOK_ICONS } from "../catalog.js";
import { createEditor } from "../editor.js";
import { dialogField, dialogForm, stateBadge } from "../ui/dialog.js";
import { createTimeline } from "../ui/timeline.js";
import { createUserPicker } from "../ui/users.js";
import { ACTIONS, ACTION_TARGETS, compare, definePlaybook, DOMAINS, expected, MAX_BYTES, minutes, STARTERS } from "./manifest.js";
import { buildBand } from "./attention.js";
import { DAY, HOUR } from "./settings.js";
import { firstRule, label } from "./tiles.js";

const ref = (world, id) => world.model.byId.get(id)?.ref || id;
const defaults = new Map(STARTERS.map(firstRule).map(rule => [rule.action.id, JSON.stringify(rule.model)]));
function failingRatio(rows, metric) {
  if (!metric) return false;
  const [n, d] = metric.ratioOfCounts.map(id => rows.find(row => row.id === id));
  return n.query.from === d.id && n.query.checks === "failure" && Object.keys(n.query).length === 2 &&
    d.query.kind === "pull" && d.query.state === "open" && Object.keys(d.query).length === 2;
}
function clock(now) {
  const day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][Math.floor(now / DAY) % 7];
  return `${day} ${Math.floor(now % DAY / HOUR)}:${String(Math.floor(now % HOUR / 60)).padStart(2, "0")}`;
}
const bytes = text => new TextEncoder().encode(text).length;
const format = book => {
  const text = JSON.stringify(book, null, 2);
  return bytes(text) > MAX_BYTES ? JSON.stringify(book) : text;
};
const nameOf = person => {
  const name = person.avatar === "ducky" ? "Ducky" : "Mona";
  return person.id === person.avatar ? name : `${name} (${person.id})`;
};
function choiceText(world, { id, pick, reason }) {
  if (pick) return `${pick.action} ${ref(world, pick.target)} \u00b7 ${pick.pay} coins \u00b7 score ${+pick.score.toFixed(2)}`;
  const doing = world.playbooks.status(id)?.doing;
  return doing ? `${doing.phase}: ${doing.action} ${ref(world, doing.target)}` : reason;
}
let tables = 0;

/** Each table edits one shared definition. The empty table always starts a separate design. */
export function createPlaybookTable(env) {
  const { world, h, octicon, onOpen, onClose, onChange, catalog, entity, selectTile } = env;
  const board = world.playbooks, prefix = `ccity-playbooks-${++tables}`;
  const { el, header, about, form, status, footer, cancel, submit: save } =
    dialogForm(env, `${prefix}-title`, "playbooks", () => api.close(), () => commit("save"));
  el.classList.add("ccity-pb");
  el.dataset.table = "playbooks";
  save.dataset.control = "playbooks.save";
  const button = (name, text, attrs = {}) => h("button", { type: "button", "data-control": `playbooks.${name}`, ...attrs }, text);
  const file = h("input", { type: "file", accept: ".json,application/json", hidden: true });
  const load = button("import", "Import"), download = button("export", "Export");
  const name = h("input", { id: `${prefix}-name`, type: "text", "aria-label": "Playbook ID", required: true,
    placeholder: "team.triage", spellcheck: false, autocomplete: "off" });
  const templates = h("div", { class: "ccity-wf-recipes", role: "group", "aria-label": "Playbook templates" });
  const back = button("templates", "Templates");
  const assignees = createUserPicker(h, "Assignees", id => {
    if (!id) draft.bindings = [];
    else if (draft.bindings.some(d => d.id === id)) draft.bindings = draft.bindings.filter(d => d.id !== id);
    else {
      const saved = catalog.entries.get(key).developers?.find(d => d.id === id);
      draft.bindings = [...draft.bindings, saved ?? { id }];
    }
    changed();
  });
  const assignments = h("div", { class: "ccity-is-fields" }, assignees.nodes);
  const when = h("div", { class: "ccity-is-fields" });
  const breakdown = h("div");
  const more = h("details");
  const code = h("textarea", { id: `${prefix}-code`, class: "ccity-wf-prompt", "aria-label": "Playbook JSON", rows: 10, spellcheck: false });
  const tabs = h("div", { class: "ccity-wf-tabs", role: "tablist", "aria-label": "Playbook editor" });
  const panels = [h("div", { class: "ccity-is-fields" }, dialogField(h, name, "Playbook ID"), when, more),
    h("div", { class: "ccity-is-fields" }, dialogField(h, code, "Playbook JSON"))];
  const preview = h("div", { class: "ccity-pb-preview", "data-preview": "playbook" });
  const timeline = createTimeline(h);
  const diagnostics = h("details", { hidden: true });
  const validation = h("p", { class: "ccity-is-status", role: "alert", id: `${prefix}-error` });
  name.setAttribute("aria-errormessage", validation.id);
  code.setAttribute("aria-errormessage", validation.id);
  const fields = h("div", { class: "ccity-is-fields ccity-pb-form" },
    h("div", { class: "ccity-pb-tabs" }, tabs, back), ...panels, timeline.el, preview, assignments);
  const enable = button("enable", [octicon("check-circle", "currentColor"), "Enable playbook"], { class: "ccity-is-file" });
  const disable = button("disable", "Disable playbook", { class: "ccity-is-state" });
  form.prepend(diagnostics, templates, fields, validation);
  footer.prepend(h("div", { class: "ccity-pb-files" }, file, load, download));
  cancel.after(disable);
  footer.append(enable);
  let draft, returnFocus, key, reading, id = null, roster = "", tab = 0;

  function fromTemplate(book) {
    const base = book ? book.id.replace(/^town\./, "my.") : "my.playbook";
    let next = base;
    for (let i = 2; catalog.entries.has(next); i++) next = `${base}-${i}`;
    const data = book ? { ...book, id: next } : { version: 1, id: next, contributes: [
      { id: "open", point: "simulation.queries", query: { kind: "issue", state: "open" } },
      { id: "work", point: "simulation.rules", rule: { action: { id: "code", targets: "open" }, priority: 0, cooldownMinutes: 0 } },
    ] };
    showDraft({ text: format(data), bindings: [] });
  }
  function showTemplates() {
    reading = draft = null;
    fields.hidden = download.hidden = true;
    for (const action of [save, enable, disable]) action.hidden = action.disabled = true;
    templates.hidden = false;
    el.classList.remove("ccity-work");
    header.render(null, "New playbook");
    about.textContent = "Start from scratch or choose a template. Each playbook gets its own tile.";
    status.textContent = validation.textContent = "";
    el.scrollTop = 0;
    templates.firstElementChild.focus({ preventScroll: true });
  }
  for (const book of [null, ...STARTERS]) {
    const icon = book ? PLAYBOOK_ICONS[firstRule(book).action.id] : "plus";
    const card = button("template", [
      h("span", { class: "ccity-wf-item" }, octicon(icon, "currentColor")),
      h("strong", {}, book ? label(book) : "Start from scratch"),
      h("small", {}, book ? book.id : "Choose the action and domain"),
    ], { class: "ccity-wf-card", "data-template": book?.id ?? "blank" });
    card.addEventListener("click", () => fromTemplate(book));
    templates.append(card);
  }
  back.addEventListener("click", showTemplates);

  function openBook(entry, imported) {
    let bindings = entry.developers ?? [];
    if (!imported && entry.source === "Starter") {
      const ids = board.roster();
      bindings = ["ducky", "mona"].map(avatar => ids.find(id => entity(id).avatar === avatar)).filter(Boolean).map(id => ({ id }));
    }
    showDraft({ text: imported ?? format(entry.manifest), bindings });
  }

  function developers() {
    const choices = board.roster().map(id => [id, nameOf(entity(id))]);
    const selected = draft.bindings.map(d => d.id);
    const next = JSON.stringify([choices, selected]);
    if (roster === next) return;
    roster = next;
    assignees.render([["", "Nobody"], ...choices], selected.length ? selected : [""]);
  }
  function numeric(row, field, title, min, max) {
    const input = h("input", { type: "number", min, max, step: 1, value: row[field], "aria-label": title });
    input.addEventListener("input", () => {
      row[field] = input.valueAsNumber;
      editBlocks();
    });
    return input;
  }
  function editBlocks() {
    draft.text = code.value = format(draft.data);
    changed();
  }
  name.addEventListener("input", () => { draft.data.id = name.value; editBlocks(); });
  function choice(title, entries, value, update) {
    const select = h("select", { "aria-label": title }, ...entries.map(([id, text]) => h("option", { value: id }, text)));
    select.value = value;
    select.addEventListener("change", () => {
      update(select.value);
      editBlocks();
      if (draft.book) { blocks(); when.querySelector(`[aria-label="${title}"]`).focus(); }
    });
    return h("label", { class: "ccity-is-fields" }, title, select);
  }
  function blocks() {
    const { data, book } = draft;
    const rules = data.contributes.filter(c => c.rule), config = board.settings;
    name.value = data.id;
    when.replaceChildren();
    more.replaceChildren(h("summary", {}, "More"));
    for (const { rule, id } of rules) {
      const action = rule.action.id, model = book.contributes.find(c => c.id === id).rule.model;
      const target = data.contributes.find(c => c.id === rule.action.targets).query;
      const metric = data.contributes.find(c => c.id === rule.when?.metric)?.metric;
      if (rules.length > 1) when.append(h("strong", {}, `${id}: ${ACTIONS[action]}`));
      if (data.contributes.length === 2 && target.kind) {
        // Switch simple actions with their defaults. Custom distributions and filters stay in Code.
        if ((!rule.model || JSON.stringify(rule.model) === defaults.get(action)) &&
            (!target.checks || action === "investigate" && target.checks === "failure")) {
          when.append(choice("Action", Object.entries(ACTIONS), action, next => {
            rule.action.id = next;
            if (ACTION_TARGETS[next] !== "issue") delete rule.action.strategy;
            delete rule.model;
            target.kind = ACTION_TARGETS[next];
            if (next === "investigate") target.checks = "failure"; else delete target.checks;
          }));
        }
        when.append(choice("Domain", [["", "Any domain"], ...DOMAINS.map(d => [d, d])], target.domain ?? "", value => {
          if (value) target.domain = value; else delete target.domain;
        }));
      }
      if (world.model.debt && ACTION_TARGETS[action] === "issue") {
        when.append(choice("Implementation", [["", "Issue or town default"], ["standard", "Standard"],
          ["rapid", "Rapid delivery — borrow"], ["refactor", "Refactor — repay"]], rule.action.strategy ?? "", value => {
          if (value) rule.action.strategy = value; else delete rule.action.strategy;
        }));
      }
      if (metric) when.append(h("label", { class: "ccity-is-fields" }, "When",
        h("span", {}, "More than ", numeric(rule.when, "abovePercent", `${id} threshold (%)`, 0, 100),
          failingRatio(data.contributes, metric) ? " % of open PRs fail checks" : ` % for ${rule.when.metric} (${metric.ratioOfCounts.join(" / ")})`)));
      else when.append(h("div", {}, target.state === "open" && target.checks === "failure" ? "An open PR has failing checks." :
        target.kind && target.state === "open" && !target.checks ?
          `An open ${target.kind === "pull" ? "PR" : "issue"} matches the work requirements.` : `Work matches query: ${rule.action.targets}`));
      const coins = action === "review" ? `${config.reviewCoins} coins (+${config.bonusCoins} after ${config.bonusAfterHours} h)` :
        `${config[`${action}Coins`] ?? 0} coins`;
      const time = key => Math.round(expected(minutes(model, key)) / 100);
      more.append(h("h4", {}, `${id} \u00b7 ${coins}`),
        h("div", { class: "ccity-wf-fields" },
          h("label", {}, "Priority ", numeric(rule, "priority", `${id} priority`, -100, 100)),
          h("label", {}, "Cooldown (min) ", numeric(rule, "cooldownMinutes", `${id} cooldown (min)`, 0, 10080))),
        h("p", {}, `Mean delay: ${time("startDelay")} min. Mean base work: ${time("work")} min. `,
          (model.outcome ?? model.preferenceOffset).map(([value, weight]) =>
            `${weight}% ${model.outcome ? value : `preference ${value}`}`).join(" \u00b7 ")));
    }
    if (rules.some(c => ["repair", "review"].includes(c.rule.action.id))) {
      more.append(h("h4", {}, `CI: ${config.buildMinutes} min (${buildBand(config.buildMinutes)}), ${config.flakePercent}% flaky`),
        h("p", {}, "Test coverage (reach / assertion): ", Object.entries(board.coverage())
          .map(([type, suite]) => `${type} ${suite.reach}% / ${suite.assertion}%`).join(" \u00b7 ")));
    }
    more.append(breakdown);
  }
  function explain(choices, snapshot) {
    const { weeklyCoins } = board.settings;
    const pay = snapshot?.payroll;
    breakdown.replaceChildren(h("h4", {}, `${draft.book.id} \u00b7 Mon-Fri 9:00-17:00 \u00b7 ${weeklyCoins} coins/week`));
    if (pay) breakdown.append(h("p", {}, `${clock(snapshot.now)}: ${pay.available} available, ${pay.reserved} reserved, ${pay.paid} paid to date.`));
    for (const { id, pick, reasons } of choices) {
      if (!draft.bindings.some(d => d.id === id)) continue;
      if (pick) {
        const terms = Object.entries(pick.parts).filter(([, n]) => n).map(([key, n]) => `${key === "rewardRate" ? "pay rate" : key} ${+n.toFixed(2)}`);
        breakdown.append(h("p", {}, `${id}: ${pick.rule} \u00b7 ${terms.join(", ")} \u00b7 ${pick.pay} coins for an expected ${pick.expectedMinutes} min.`));
      }
      const target = pick?.target ?? reasons.find(r => r.target)?.target;
      const work = target && board.inspect(target);
      if (work?.managed) breakdown.append(h("p", {}, `${ref(world, target)}: ${work.votes.length}/${work.required} approvals. `,
        work.findings.length ? `Fix required: ${work.findings.map(f => `${f.type} (${f.source})`).join(", ")}.` : work.reason));
    }
  }
  function activity(trace) {
    const who = id => entity(id)?.kind === "person" ? nameOf(entity(id)) : id;
    const events = trace.filter(e => e?.id === key || typeof e?.rule === "string" && e.rule.startsWith(`${key}/`));
    timeline.render(events.slice(-3).map(e => {
      const text = e.type === "enabled" ? `Enabled for ${e.developers.map(who).join(", ")}` :
        e.type === "disabled" ? "Disabled" : `${who(e.owner)} ${e.type} ${ref(world, e.target)}: ${e.result ?? e.action}`;
      return { text, time: clock(e.time) };
    }));
  }
  function controls(creating, installed, bindings, error) {
    const same = installed && JSON.stringify(draft.book) === JSON.stringify(installed.manifest);
    const matches = same &&
      JSON.stringify([...bindings].sort((a, b) => compare(a.id, b.id))) === JSON.stringify(installed.developers);
    const entry = catalog.entries.get(key);
    if (entry) {
      const state = !installed ? "Draft" : installed.enabled ? "Enabled" : installed.developers.length ? "Disabled" : "Unassigned";
      const source = creating ? "New copy" : installed && !matches ? "Unsaved" : entry.source;
      about.replaceChildren(stateBadge(h, octicon, state, installed?.enabled ? "check-circle" : "book", installed?.enabled ? "open" : "idle"),
        `${source} \u00b7 Local simulation only`);
    } else about.textContent = draft.book ? `${label(draft.book)} \u00b7 Local simulation only` : "Local simulation only";

    // Enabling work requires its own button, never an implicit Enter in a text field.
    enable.hidden = !!installed?.enabled || !bindings.length;
    enable.disabled = enable.hidden || !!error;
    disable.hidden = !draft.book || !installed?.enabled;
    disable.disabled = !same || !!bindings.length && !matches;
    disable.title = disable.disabled ? "Save or cancel your edits before disabling" : "Stop new claims. Accepted work will finish.";
    save.hidden = !enable.hidden;
    save.disabled = save.hidden || !!error || (installed?.enabled ? !bindings.length || matches : !!same);
    const caption = creating ? "Create playbook" : "Save playbook";
    if (save.textContent !== caption) save.replaceChildren(octicon(creating ? "plus" : "pencil", "currentColor"), caption);
    download.disabled = !draft.book;
    if (validation.textContent !== error) validation.textContent = error;
  }
  more.addEventListener("toggle", () => { if (more.open) refresh(); });
  function refresh() {
    if (!id) return;
    if (entity(id)?.kind !== "playbook") { api.close(); return; }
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
    const bindings = creating ? [] : draft.bindings;
    assignments.hidden = creating;
    if (!creating) developers();
    const snapshot = installed || more.open ? board.snapshot() : null;
    timeline.el.hidden = !installed;
    if (installed) activity(snapshot?.trace ?? []);
    let result, error = duplicate ? `${draft.book.id} already has a tile. Choose another ID or edit that tile.` : draft.error;
    if (!error) {
      try { result = board.preview(draft.book, bindings); }
      catch (err) { error = err.message; }
    }
    controls(creating, installed, bindings, error);
    name.setAttribute("aria-invalid", String(duplicate || draft.error.includes("playbook.id")));
    code.setAttribute("aria-invalid", String(duplicate || !draft.book));
    breakdown.replaceChildren();
    preview.hidden = !result;
    if (!result) return;
    preview.replaceChildren(h("h3", {}, "Preview"));
    if (more.open) explain(result.choices, snapshot);
    for (const { id, count, counts, reason } of result.rules) {
      const ratio = counts && counts[1] ? `${counts.join("/")} (${Math.round(1000 * counts[0] / counts[1]) / 10}%) \u00b7 ` : "";
      preview.append(h("div", {}, result.rules.length > 1 ? `${id}: ` : "", reason || `${ratio}${count} matching target${count === 1 ? "" : "s"}`));
    }
    for (const choice of result.choices) {
      const person = world.model.byId.get(choice.id);
      if (!person || !bindings.some(d => d.id === choice.id)) continue;
      preview.append(h("div", {}, h("strong", {}, `${nameOf(person)}: `), choiceText(world, choice)));
    }
    if (!bindings.length) {
      const hint = creating ? key ? "A new ID creates an unassigned copy. The original playbook stays on its tile." : "Create the tile first, then assign a developer." :
        !board.roster().length ? "No eligible residents in this town." :
          installed?.enabled ? "Select an assignee to keep this playbook enabled." : "Select an assignee to enable this playbook.";
      preview.append(h("div", { class: "ccity-wf-hint" }, hint));
    }
  }
  function changed() {
    reading = null;
    status.textContent = "";
    status.classList.remove("ccity-is-pending");
    draft.error = "";
    try {
      if (bytes(draft.text) > MAX_BYTES) throw new Error("Playbook exceeds 32 KiB");
      const data = JSON.parse(draft.text);
      draft.book = definePlaybook(data);
      // The existing controls still reference the original objects while typing in Blocks.
      if (tab === 1 || !draft.data) draft.data = data;
    } catch (error) {
      draft.book = null;
      draft.error = error.message;
    }
    refresh();
  }
  function select(index, focus) {
    if (!index && !draft.book) { code.focus(); return; }
    tab = index;
    panels.forEach((panel, i) => {
      panel.hidden = i !== tab;
      tabs.children[i].setAttribute("aria-selected", String(!panel.hidden));
      tabs.children[i].tabIndex = panel.hidden ? -1 : 0;
    });
    if (!tab) blocks();
    if (focus) tabs.children[tab].focus();
  }
  ["Blocks", "Code"].forEach((text, i) => {
    const panel = panels[i];
    panel.id = `${prefix}-panel-${i}`;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", `${prefix}-tab-${i}`);
    const control = button(text.toLowerCase(), text, { id: `${prefix}-tab-${i}`, role: "tab", "aria-controls": panel.id });
    control.addEventListener("click", () => select(i, true));
    control.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      select(event.key === "Home" ? 0 : event.key === "End" ? 1 : 1 - i, true);
    });
    tabs.append(control);
  });
  function showDraft(next) {
    draft = next;
    templates.hidden = true;
    fields.hidden = download.hidden = false;
    back.hidden = !!key;
    el.classList.toggle("ccity-work", !!key);
    if (key) header.render(entity(id), label(catalog.entries.get(key).manifest));
    else header.render(null, "New playbook");
    roster = ""; code.value = draft.text; more.open = false;
    changed();
    select(draft.book ? 0 : 1, false);
    el.scrollTop = 0;
    const field = tab ? code : name;
    field.focus({ preventScroll: true });
    field.select();
  }
  code.addEventListener("input", () => { draft.text = code.value; changed(); });
  function commit(action) {
    const book = draft.book;
    try {
      if (action === "disable") board.disable(key);
      else if (action === "enable" || book.id === key && catalog.entries.get(key).enabled) board.enable(book, draft.bindings);
      else board.pin(book);
    } catch (error) { status.classList.remove("ccity-is-pending"); status.textContent = error.message; return; }
    api.close();
    onChange();
    selectTile(catalog.tiles.get(book.id).id);
  }
  enable.addEventListener("click", () => commit("enable"));
  disable.addEventListener("click", () => commit("disable"));
  load.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const source = file.files[0];
    if (!source || !id) return;
    file.value = "";
    reading = source;
    status.classList.remove("ccity-is-pending");
    if (source.size > MAX_BYTES) { status.textContent = "Playbook exceeds 32 KiB"; return; }
    let book, text;
    try {
      text = await source.text();
      if (reading !== source) return;
      book = definePlaybook(JSON.parse(text));
      catalog.add(book);
    } catch (error) {
      if (reading === source) status.textContent = `Import failed: ${error.message}`;
      return;
    }
    const tile = catalog.tiles.get(book.id);
    if (tile.id !== id) selectTile(tile.id);
    api.open(tile.id, text);
    status.classList.add("ccity-is-pending");
    status.textContent = `Imported ${book.id} as a draft.`;
  });
  download.addEventListener("click", () => {
    const href = URL.createObjectURL(new Blob([draft.text], { type: "application/json" }));
    h("a", { href, download: `${draft.book.id}.json` }).click();
    URL.revokeObjectURL(href);
  });
  const api = {
    el, kind: "playbook", get id() { return id; }, refresh, cancel: () => false,
    open(next, imported = null) {
      const tile = entity(next);
      if (tile?.kind !== "playbook") return false;
      if (!id) returnFocus = el.ownerDocument.activeElement;
      if (next !== id) onOpen(tile);
      id = next; key = tile.playbookId;
      el.hidden = false;
      if (key) openBook(catalog.entries.get(key), imported);
      else { showTemplates(); refresh(); }
      el.scrollTop = 0;
      return true;
    },
    close() {
      if (!id) return;
      id = reading = draft = null; el.hidden = true;
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      returnFocus = null; onClose();
    },
  };
  return api;
}

const bookId = key => key.slice("playbook:".length);

export function residentProfile({ world, h, face, catalog }) {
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
    return { dirty, disabled: action.disabled };
  }
  return {
    kind: "person", home: "craft",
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
      return { content: face(person.avatar), title, aria: title, disabled: s.disabled };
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
              "aria-label": `Personal priority for ${id}`, "data-key": `priority:${id}` });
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

export function workDetails(world, item) {
  const board = world.playbooks;
  const task = job => `${job.action} ${ref(world, job.target)}`;
  if (item.kind === "meeting") {
    const { meetings, session } = board.room(), at = m => `${String(Math.floor(m.start / 60)).padStart(2, "0")}:${String(m.start % 60).padStart(2, "0")}`;
    const people = ids => ids.map(id => world.model.byId.get(id)?.label || id).join(", ") || "Nobody";
    return [
      ["Schedule", meetings.map(m => `Weekdays ${at(m)}, ${m.minutes} min${m.teams ? ` (${m.teams.join(", ")})` : ""}`).join("; ") || "No meetings"],
      ["Now", session ? `Briefing until ${clock(session.end)}` : "Free"],
      ...(session ? [["Attending", people(session.people)], ["At the table", people(session.present)]] : []),
    ];
  }
  if (item.kind === "person") {
    const status = board.status(item.id);
    if (!status) return [];
    const { doing, paused, interrupted, awaitingCI, sessions, todo, reason, last } = status;
    return [
      ["Doing", [paused, doing && `${task(doing)} (${doing.phase}${doing.flow ? ", in flow" : ""})`].filter(Boolean).join(" - ") || "Idle"],
      ...(doing ? [["Playbook", `${doing.rule} \u00b7 ${doing.pay} coins \u00b7 score ${+doing.score.toFixed(2)}`]] : []),
      ["To do", todo.length ? todo.slice(0, 5).map(task).join(", ") : reason || "None"],
      ...(interrupted ? [["Paused work", task(interrupted)]] : []),
      ...(awaitingCI ? [["Waiting for CI", ref(world, awaitingCI)]] : []),
      ...(doing?.phase === "working" ? [["Uninterrupted", `${Math.floor(doing.uninterruptedSeconds / 60)} min`]] : []),
      ...sessions.map(job => ["Agent session", `${ref(world, job.target)}: ${job.phase}`]),
      ["Last outcome", last ? `${last.result} (${ref(world, last.target)}) \u00b7 ${last.earned} coins earned` : "None yet"],
    ];
  }
  const work = board.inspect(item.id);
  if (!work) return [];
  const rows = work.reason ? [["Playbook", work.reason]] : [];
  if (work.managed) {
    rows.push(["Human approvals", `${work.votes.length} of ${work.required}${work.votes.length ? `: ${work.votes.join(", ")}` : ""}`]);
    if (work.conflicts) rows.push(["Conflicts", `${work.conflicts} to reconcile`]);
    if (work.findings.length) rows.push(["Findings", work.findings.map(f => `${f.type} (${f.source})`).join(", ")]);
  }
  return rows;
}
