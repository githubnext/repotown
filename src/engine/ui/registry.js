import { isInspectorField, MAX_BRANDS, MAX_LAYERS, points, validate } from "./manifest.js";
import { dependencies, evaluate } from "./bindings.js";
import { renderer } from "./render.js";
import { canonicalLocale, messages, translate } from "./locales.js";
import { rows as queryRows } from "../query.js";
import { matchingSessionPrompts } from "../task-dialog.js";
import { ANALYTICS_PROTOCOL } from "./analytics-protocol.js";
import { policyDashboards } from "./policy.js";
import hud from "./hud.json" with { type: "json" };
import workflowDashboards from "./workflow-dashboards.json" with { type: "json" };
import studyDashboard from "./study-dashboard.json" with { type: "json" };
import french from "./fr.json" with { type: "json" };
import brandPack from "./brands.json" with { type: "json" };
import tilePack from "./tiles.json" with { type: "json" };
import npcCards from "../cards/npcs.json" with { type: "json" };
import tileCards from "../cards/tiles.json" with { type: "json" };
import broadcast from "./broadcast.json" with { type: "json" };
import sourcePack from "./source.json" with { type: "json" };
import codeScanningPack from "./code-scanning.json" with { type: "json" };
import advisoriesPack from "./advisories.json" with { type: "json" };

// Immutable geometry is shared across viewers; placement and theme are resolved at draw time.
const builtinTiles = validate(tilePack, new Set());

// Only built-in inspector rows double as tooltip fields.
const tooltipRows = [];
const counterNames = new Set();
const sessionButton = hud.contributes.find(c => c.widget?.command === "session.create").widget;
function scopedRows(view) {
  return view.rows.map(row => ({ ...row, target: view.target }));
}
for (const { id, point, widget, view } of [...hud.contributes, ...codeScanningPack.contributes, ...advisoriesPack.contributes]) {
  if (point === "hud.widgets" && widget.type === "counter") counterNames.add(id.replace(/^counter\./, ""));
  if (point === "dialog.views") {
    tooltipRows.push(...scopedRows(view).filter(row => row.type === "field"));
  } else if (point === "inspector.sections" && widget.type === "field") tooltipRows.push(widget);
}
function itemRows(widgets, facts) {
  const read = spec => typeof spec === "object" ? evaluate(spec, facts, null) : spec;
  const rows = [];
  for (const { type, label, value, visible, title, target, extension, id } of widgets) {
    if (target && target !== facts.itemKind) continue;
    if (visible && !evaluate({ ...visible, predicate: true }, facts)) continue;
    const text = read(value);
    if (text != null) rows.push({ type, label: read(label), value: text, title: read(title), extension, id });
  }
  return rows;
}
export function tooltipAdditions(facts, widgets) {
  const fields = [];
  const compact = (text, limit) => {
    const line = String(text ?? "").trim().replace(/\s+/g, " ");
    return line.length > limit ? `${line.slice(0, limit - 1)}…` : line;
  };
  for (const { label, value, extension, id } of itemRows(widgets, facts)) {
    const key = compact(label, 16), text = compact(value, 48);
    if (!key || !text) continue;
    fields.push({ extension, id, label: key, value: text });
    if (fields.length === 3) break;
  }
  return fields;
}
export function tooltipFields(facts, widgets = []) {
  return [...itemRows(tooltipRows, facts), ...tooltipAdditions(facts, widgets)].map(({ label, value }) => [label, value]);
}

let worker, next = 0;
const viewers = new Map();
export function connect(receive, fail) {
  if (!worker) {
    worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module", name: "RepoTown UI" });
    worker.onmessage = ({ data }) => viewers.get(data.id)?.receive(data);
    worker.onerror = event => {
      for (const viewer of viewers.values()) viewer.fail(event.message || "UI worker unavailable");
      worker.terminate();
      worker = null;
      viewers.clear();
    };
  }
  const id = ++next;
  let serial = 0, active = null;
  const pending = new Map();
  const queue = [];
  function sendNext() {
    if (active !== null || !queue.length) return;
    const item = queue.shift();
    active = item.request;
    try { worker.postMessage({ ...item.data, protocol: ANALYTICS_PROTOCOL, id, request: item.request }); }
    catch (error) {
      active = null;
      const request = pending.get(item.request);
      if (request) { pending.delete(item.request); request.finish(); request.reject(error); }
      sendNext();
    }
  }
  function rejectPending(message) {
    for (const request of pending.values()) { request.finish(); request.reject(new Error(message)); }
    pending.clear();
    queue.length = 0;
    active = null;
  }
  viewers.set(id, {
    receive(data) {
      if (data.protocol !== ANALYTICS_PROTOCOL) { receive(data); return; }
      if (data.request === active) active = null;
      const request = pending.get(data.request);
      if (request) {
        pending.delete(data.request);
        request.finish();
        if (data.error) request.reject(new Error(data.error));
        else request.resolve(data.result);
      }
      sendNext();
    },
    fail(message) { rejectPending(message); fail(message); },
  });
  return {
    send: data => { if (viewers.has(id)) worker.postMessage({ id, ...data }); },
    request(data, signal) {
      if (!viewers.has(id)) return Promise.reject(new Error("analytics worker closed"));
      // One reserved slot for the serialized extension lifecycle, even during inspection bursts.
      const lifecycle = data.op === "replaceExtension" || data.op === "finishExtension";
      if (pending.size >= (lifecycle ? 65 : 64)) return Promise.reject(new Error("too many pending analytics requests"));
      if (signal?.aborted) return Promise.reject(new Error("analytics request cancelled"));
      const request = ++serial;
      return new Promise((resolve, reject) => {
        const cancel = () => {
          pending.delete(request);
          const index = queue.findIndex(item => item.request === request);
          if (index >= 0) queue.splice(index, 1);
          signal?.removeEventListener("abort", cancel);
          reject(new Error("analytics request cancelled"));
        };
        const finish = () => signal?.removeEventListener("abort", cancel);
        pending.set(request, { resolve, reject, finish });
        signal?.addEventListener("abort", cancel, { once: true });
        try {
          queue.push({ data: active === null ? data : structuredClone(data), request });
          sendNext();
        } catch (error) { pending.delete(request); finish(); reject(error); }
      });
    },
    close() {
      if (!viewers.delete(id)) return;
      rejectPending("analytics worker closed");
      if (viewers.size) worker.postMessage({ id });
      else { worker.terminate(); worker = null; }
    },
  };
}

function keyOf(binding) {
  return JSON.stringify(binding, (_, value) => typeof value === "object" ?
    Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value);
}

const eventFields = new Set(["eventText", "eventTime"]);

export function createUI(host) {
  const { stats, head, bar, foot, minimap, brands, commands, fields, sections, actions } = host;
  if (host.counters !== undefined && (!Array.isArray(host.counters) || host.counters.some(name => !counterNames.has(name)))) {
    throw new Error(`counters: expected an array of built-in names (${[...counterNames].join(", ")})`);
  }
  if (host.navigationButtons !== undefined && typeof host.navigationButtons !== "boolean") throw new Error("navigationButtons: expected a boolean");
  const legendItems = host.h("ul");
  const picks = new Set([...commands.keys()].filter(id => id.startsWith("pick.")));
  let locale = host.locale;
  let settings = [];
  let message = key => messages[key];
  host.localeChanged(message, "en");
  const { mount, dismissCounterTooltip } = renderer({ ...host, legendItems, message: key => message(key) });
  const extensions = new Map(), pendingExtensions = new Set(), pendingAnalytics = new Set(), errors = [], state = Object.create(null);
  const eventState = Object.create(null);
  let bindings = [], dirty = false, sending = false, closed = false, channel, analyticsWaiters = 0;
  let inspected = null, local = [], eventBindings = [], branchSource = null;
  let counts = Object.create(null);
  let memberships = Object.create(null);
  let interactions, prompts = [];
  let patch = Object.create(null), ready = Promise.resolve(), resolve;
  let elapsed = 0, renderTime = 0;
  const report = (id, message, reason = "runtime", contribution = null) => {
    errors.push({ id, message, reason, contribution });
    if (errors.length > 32) errors.shift();
  };
  function notifyAnalytics() {
    const active = [...extensions.values()];
    host.analyticsChanged?.(active.some(ext => ext.metrics.length || ext.dashboards.some(d => !d.definition.context)),
      active.some(ext => ext.metrics.length));
  }
  let activation = Promise.resolve();
  function trackAnalytics(operation, notify = false) {
    let tracked;
    tracked = activation.then(async () => {
      const result = await operation();
      pendingAnalytics.delete(tracked);
      if (notify && !closed) notifyAnalytics();
      return result;
    }).finally(() => pendingAnalytics.delete(tracked));
    activation = tracked.catch(() => {});
    pendingAnalytics.add(tracked);
    return tracked;
  }
  function settle() {
    resolve?.();
    resolve = null;
  }
  function fail(message) {
    closed = true;
    for (const id of extensions.keys()) report(id, message);
    console.error("RepoTown UI:", message);
    settle();
  }
  function drawChanges(inputs, changes) {
    const changed = new Set();
    for (const [i, value] of changes) {
      const binding = inputs[i];
      binding.value = value;
      for (const node of binding.nodes) changed.add(node);
    }
    for (const node of changed) node.render();
  }
  // Keep repository text on the host. Render the inspected item synchronously,
  // even when another selection or a worker update is in flight.
  function inspect(facts) {
    inspected = facts;
    // Keep navigation across CI updates. This host-only input never enters the worker or manifest fields.
    if (facts?.itemKind === "hall") {
      const { label, files } = host.defaultBranch();
      if (branchSource?.repo !== facts.itemRepo || branchSource.label !== label ||
          branchSource.files !== files && JSON.stringify(branchSource.files) !== JSON.stringify(files)) {
        branchSource = { repo: facts.itemRepo, label, files };
      }
    } else branchSource = null;
    if (!facts) {
      for (const binding of local) binding.value = undefined;
      return;
    }
    for (const field of Object.keys(memberships)) memberships[field] = host.inPicker(field.slice(7), facts.itemId);
    drawInspector();
  }
  function drawInspector() {
    drawLocal(local, { ...state, ...counts, ...eventState, ...inspected, ...memberships, branchSource });
  }
  function drawLocal(inputs, context) {
    const changes = [];
    inputs.forEach(({ spec, value }, i) => {
      const next = evaluate(spec, context, null);
      if (value !== next) changes.push([i, next]);
    });
    drawChanges(inputs, changes);
  }
  function receive(result) {
    sending = false;
    if (!dirty) {
      elapsed = result.elapsed;
      const start = performance.now();
      drawChanges(bindings, result.changes);
      renderTime = performance.now() - start;
    }
    flush();
  }
  // At most one message outstanding per viewer. Coalesce bursts and never
  // apply a result from a superseded subscription plan after hot reload.
  function flush() {
    if (sending || closed) return;
    if (inspected) drawInspector();
    drawLocal(eventBindings, { ...state, ...counts, ...eventState });
    if (!dirty && !Object.keys(patch).length) { settle(); return; }
    try {
      channel ??= connect(receive, fail);
      channel.send({ bindings: dirty ? bindings.map(b => b.spec) : undefined, patch: dirty ? { ...state, ...counts } : patch });
      patch = Object.create(null);
      dirty = false;
      sending = true;
    } catch (err) { fail(err.message); }
  }
  function schedule() {
    if (resolve || closed) return;
    ready = new Promise(done => { resolve = done; });
    queueMicrotask(flush);
  }
  /** @param {import("./state.js").Patch} values */
  function update(values) {
    let changed = false;
    for (const [field, raw] of Object.entries(values)) {
      const value = typeof raw === "string" ? raw.slice(0, 512) : raw;
      const target = eventFields.has(field) ? eventState : state;
      if (Object.hasOwn(target, field) && target[field] === value) continue;
      target[field] = value;
      if (target === state) patch[field] = value;
      changed = true;
      schedule();
    }
    if (changed) drawLocal(eventBindings, { ...state, ...counts, ...eventState });
  }
  function rows() {
    barCache = null;
    if (!bindings.some(b => b.spec.aggregate)) { delete state.entities; return; }
    const entities = host.rows();
    if (!entities && state.entities !== null) {
      for (const ext of extensions.values()) if (ext.nodes.some(n => n.inputs.some(b => b.aggregate))) report(ext.manifest.id, "aggregate exceeds 4096 entities");
    }
    update({ entities });
  }
  let barViews = [], barCache, barAttention, watchPeople;
  function cityBars(model) {
    const now = Date.now();
    if (barCache?.model === model && (!watchPeople || now - barCache.at < 300)) return barCache.items;
    const items = new Map(), db = host.database(barAttention);
    for (const view of barViews) {
      const { compiled, max, bands, extension, id } = view;
      try {
        const found = queryRows(compiled, db);
        for (const { value } of found) {
          if (value != null && typeof value !== "boolean" && !Number.isFinite(value)) throw new TypeError("expected a numeric or boolean value");
        }
        for (const { id, value = max } of found) {
          if (value == null || !model.byId.has(id)) continue;
          if (!bands.length) { items.delete(id); continue; }
          const percent = typeof value === "boolean" ? Number(value) * 100 : Math.min(100, Math.max(0, value * 100 / max));
          items.set(id, { percent, tone: bands.findLast(b => percent >= b.min).tone });
        }
        view.error = null;
      } catch (error) {
        if (view.error !== error.message) report(extension, `city.bars.${id}: ${error.message}`, "runtime", id);
        view.error = error.message;
      }
    }
    barCache = { model, at: now, items };
    return items;
  }
  function rebuild(lotsChanged, previous, next, changeLocale = previous?.locales.size || next?.locales.size) {
    if (changeLocale) {
      const localized = translate(extensions.get(hud.id).manifest, [...extensions.values()], locale);
      message = localized.message;
      host.localeChanged(message, localized.language);
    }
    const context = [], review = [], crates = [], filters = [], tooltips = [];
    const tabs = new Map(), preferences = new Map();
    barViews = [];
    let attention, subtitle;
    const groups = new Map(), lotActions = new Map(), templates = [];
    prompts = [];
    const controls = new Map();
    const lots = new Map();
    interactions = {};
    for (const ext of extensions.values()) {
      const { manifest, dialogs, interactions: overrides, lots: styles, tabs: stations, attention: rules } = ext;
      for (const [kind, group] of ext.groups) groups.set(kind, { ...groups.get(kind), ...group });
      for (const [kind, action] of ext.lotActions) lotActions.set(kind, { ...lotActions.get(kind), ...action });
      templates.unshift(...ext.templates);
      prompts.unshift(...ext.prompts);
      if (rules) attention = rules;
      if (ext.queueCards) subtitle = ext.queueCards.subtitle;
      for (const view of ext.bars) barViews.push({ ...view, extension: manifest.id });
      for (const [key, tab] of stations) tabs.set(key, { ...tabs.get(key), ...tab });
      for (const [key, control] of ext.settings) preferences.set(key, { ...preferences.get(key), ...control });
      if (lotsChanged) for (const [district, style] of styles) lots.set(district, { ...lots.get(district), ...style });
      for (const [key, control] of dialogs) controls.set(key, control);
      Object.assign(interactions, overrides);
      for (const { point, widget, view, id } of manifest.contributes) {
        if (point === "notifications.filters") filters.push(view);
        if (point === "queue.review") crates.push(widget);
        if (point === "tooltip.fields") tooltips.push({ ...widget, extension: manifest.id, id });
        if (point === "session.context" || point === "session.review") {
          (point === "session.review" ? review : context).push({ ...widget, extension: manifest.id });
        }
      }
    }
    if (lotsChanged) host.lotsChanged(lots);
    if (previous?.tiles.length || next?.tiles.length) host.tilesChanged([...extensions.values()].flatMap(ext => ext.tiles));
    if (previous?.cutScenes.length || next?.cutScenes.length) host.cutScenesChanged([...extensions.values()].flatMap(ext => ext.cutScenes));
    if (previous?.cards.size || next?.cards.size) host.cardsChanged((next ?? previous).manifest.id, next?.cards, next?.decks);
    if (previous?.cardGames.size || next?.cardGames.size) host.gamesChanged((next ?? previous).manifest.id, next?.cardGames);
    if (changeLocale || previous?.cityLayers.length || next?.cityLayers.length) {
      host.cityLayers.replace([...extensions.values()].flatMap(ext => ext.cityLayers), message);
    }
    if (tooltips.length || previous?.manifest.contributes.some(c => c.point === "tooltip.fields")) host.tooltipsChanged(tooltips);
    if (previous?.bars.length || next?.bars.length || barAttention !== attention) {
      barAttention = attention;
      watchPeople = barViews.some(v => v.compiled.selects.some(s => s.table === "people"));
      barCache = null;
      host.barsChanged();
    }
    const ordered = entries => [...entries.values()].sort((a, b) => a.order - b.order);
    if (changeLocale || previous?.settings.size || next?.settings.size) {
      settings = ordered(preferences);
      commands.get("settings")?.refresh?.();
    }
    if (changeLocale || previous?.groups.size || next?.groups.size) host.navigationChanged(ordered(groups));
    if (previous?.lotActions.size || next?.lotActions.size) host.lotActionsChanged(ordered(lotActions));
    if (previous?.templates.length || next?.templates.length) host.templatesChanged(templates);
    if (previous?.projects.length || next?.projects.length) host.projectsChanged([...extensions.values()].flatMap(ext => ext.projects));
    if (attention) minimap?.setAttention(attention);
    host.notifications?.setRecipes(filters);
    host.agentTable?.setTabs(tabs);
    host.actionsTable?.setTabs(tabs);
    host.queueTable?.setViews(facts => itemRows(crates, facts),
      facts => typeof subtitle === "string" ? subtitle : evaluate(subtitle, facts));
    for (const [target, dialog] of Object.entries(host.dialogs)) {
      dialog?.arrange([...controls.values()].filter(c => c.target === target).sort((a, b) => a.order - b.order));
    }
    host.session?.setContext((facts, reviewing, intent) => itemRows((reviewing ? review : context).filter(row =>
      !row.forAction || (intent?.extension === row.extension && intent.id === row.forAction)), facts));
    host.session?.setPrompts(prompts);
    const unique = new Map();
    for (const ext of extensions.values()) for (const node of ext.nodes) {
      node.bindings = node.inputs.map(spec => {
        const key = keyOf(spec);
        if (!unique.has(key)) unique.set(key, { spec, nodes: new Set() });
        const binding = unique.get(key);
        binding.nodes.add(node);
        return binding;
      });
      if (!node.inputs.length) node.render();
    }
    bindings = []; local = []; eventBindings = [];
    counts = Object.create(null);
    memberships = Object.create(null);
    for (const binding of unique.values()) {
      const fields = dependencies(binding.spec);
      for (const field of fields) {
        if (field.startsWith("pick.")) counts[field] = commands.get(field).count;
        if (field.startsWith("member.")) memberships[field] = false;
      }
      (fields.some(field => field === "branchSource" || isInspectorField(field) || Object.hasOwn(memberships, field)) ? local :
        fields.some(field => eventFields.has(field)) ? eventBindings : bindings).push(binding);
    }
    inspect(inspected);
    // Repository event text stays on the host, including during manifest reloads.
    drawLocal(eventBindings, { ...state, ...counts, ...eventState });
    host.replaceActions([...extensions.values()].flatMap(ext => ext.actions));
    host.replaceRecipes([...extensions.values()].flatMap(ext => ext.recipes));
    dirty = true;
    rows();
    schedule();
  }
  function attach(ext, id, w, parent, alert = false, nested = false) {
    const source = w;
    if (parent === legendItems) w = { type: "legend-item", ...w };
    if (w.command === "session.create") w = { ...sessionButton, ...w };
    if (w.picker) w = { ...w, command: `pick.${w.picker}` };
    const view = mount(parent, w, alert, nested, ext.ends.get(parent) ?? null);
    if (id) ext.snapshots.set(id, view.diagnostics);
    const inputs = [];
    const read = (spec, missing = "\u2014") => {
      if (typeof spec !== "object") return () => spec;
      const i = inputs.push(spec) - 1;
      return () => node.bindings[i].value ?? missing;
    };
    const numeric = spec => read(spec?.format ? { ...spec, format: undefined } : spec);
    const optional = w.type === "field" || w.type === "section" || w.type === "sourceBrowser";
    const caption = (key, missing = "\u2014") => typeof source[key] === "string" ? () => source[key] : read(w[key], missing);
    const value = w.type === "sourceBrowser" ? read({ field: "branchSource" }, null) :
      w.picker && w.type === "counter" ? () => commands.get(w.command).count :
      w.type === "progress" || w.type === "activity" ? numeric(w.value) : caption("value", optional ? null : "\u2014");
    const title = caption("title"), label = caption("label", w.type === "ticker" ? "" : "\u2014"), max = numeric(w.max);
    const visible = read(w.visible && { ...w.visible, predicate: true });
    // The work header supplies these built-in rows, but tooltips still need them.
    const inHeader = ext.manifest.id === hud.id && ["itemCondition", "itemAuthor"].includes(w.value?.field);
    const kind = inHeader && read({ field: "itemKind" });
    const matches = read(w.target && { field: "itemKind", equals: w.target, predicate: true });
    const highlight = read(w.highlight && { ...w.highlight.when, predicate: true });
    const series = w.series?.map(numeric);
    const bucket = w.activity ? read(w.activity.bucket, null) : () => undefined;
    const node = {
      inputs, bindings: [], command: w.command, remove: view.remove,
      render() {
        if (node.bindings.some(b => b.value === undefined)) return;
        const show = matches() === false || (optional && value() == null) || (kind && ["issue", "pull"].includes(kind())) ? false : visible();
        view.draw({ value: value(), title: title(), label: label(), max: max(), visible: show, highlight: highlight(), series: series?.map(get => get()), bucket: bucket() });
      },
    };
    ext.nodes.push(node);
    for (const child of w.children ?? []) attach(ext, null, child, view.container, false, true);
  }
  function install(input, builtin = false, persist = null) {
    let current, pending = null, disposed = false, removal;
    let completion = Promise.resolve();
    function checkResources(checked) {
      for (const key of checked.brands.keys()) {
        if (brands.has(key) && !current?.brands.has(key)) throw new TypeError(`duplicate brand ${key}`);
      }
      if (brands.size - (current?.brands.size ?? 0) + checked.brands.size > MAX_BRANDS) throw new RangeError(`UI exceeds ${MAX_BRANDS} brands`);
      let { count, subscriptions } = checked;
      let layers = checked.layers.size;
      let cityLayers = checked.cityLayers.length;
      let barCount = checked.bars.length;
      let projectCount = checked.projects.length;
      let views = checked.views.size;
      let actionCount = checked.actions.length;
      for (const ext of extensions.values()) if (ext !== current) {
        actionCount += ext.actions.length;
        for (const key of checked.views.keys()) if (ext.views.has(key)) {
          const index = checked.manifest.contributes.findIndex(c => c.id === key);
          throw new TypeError(`extension.contributes[${index}].id: duplicate picker ${key}`);
        }
        views += ext.views.size;
        if (checked.minimap && ext.minimap) throw new TypeError("duplicate minimap widget");
        if (checked.legend && ext.legend) throw new TypeError("duplicate legend widget");
        if (ext.manifest.id !== hud.id) for (const key of checked.dialogs.keys()) {
          if (ext.dialogs.has(key)) throw new TypeError(`duplicate dialog control ${key}`);
        }
        count += ext.count;
        layers += ext.layers.size;
        cityLayers += ext.cityLayers.length;
        barCount += ext.bars.length;
        projectCount += ext.projects.length;
        subscriptions += ext.subscriptions;
      }
      if (layers > MAX_LAYERS) throw new RangeError(`UI exceeds ${MAX_LAYERS} minimap layers`);
      if (cityLayers > MAX_LAYERS) throw new RangeError(`UI exceeds ${MAX_LAYERS} city layers`);
      if (barCount > 32) throw new RangeError("UI exceeds 32 city bars");
      if (projectCount > 16) throw new RangeError("UI exceeds 16 projects");
      if (views > 45) throw new RangeError("UI exceeds 45 picker views");
      if (actionCount > 16) throw new RangeError("UI exceeds 16 contextual actions");
      if (count > 2048 || subscriptions > 4096 || (!current && extensions.size >= 66)) throw new RangeError("UI capacity exceeded");
    }
    function load(data, save = null) {
      let checked;
      try {
        if (closed) throw new Error("UI is closed");
        if (disposed) throw new Error("extension is disposed");
        if (pending) throw new Error("extension reload is already in progress");
        checked = builtin && data === tilePack ? builtinTiles : validate(data, picks);
        const id = checked.manifest.id;
        if (current && (current.manifest.id !== id || extensions.get(id) !== current)) throw new Error("reload requires the same installed extension");
        if (!current && (extensions.has(id) || pendingExtensions.has(id))) throw new TypeError(`duplicate extension ${id}`);
        checkResources(checked);
      } catch (err) {
        const index = /^extension\.contributes\[(\d+)\]/.exec(err.message)?.[1];
        const contribution = index && data?.contributes?.[index]?.id;
        report(current?.manifest.id ?? (typeof data?.id === "string" ? data.id.slice(0, 64) : "?"), err.message,
          err instanceof RangeError ? "capacity" : /^(?:extension\.contributes\[\d+\]\.id: )?duplicate /.test(err.message) ? "duplicate" : "invalid",
          typeof contribution === "string" && /^[a-z][a-zA-Z0-9.-]{0,63}$/.test(contribution) ? contribution : null);
        throw err;
      }
      if (checked.dashboards.length || checked.metrics.length || current?.dashboards.length || current?.metrics.length) {
        const id = checked.manifest.id;
        if (pendingExtensions.size >= 66) throw new RangeError("UI capacity exceeded");
        pendingExtensions.add(id);
        channel ??= connect(receive, fail);
        pending = trackAnalytics(async () => {
          if (disposed || closed) throw new Error("extension was disposed during reload");
          await channel.request({ op: "replaceExtension", stage: true, extension: id, dashboards: checked.dashboards, metrics: checked.metrics });
          const previous = current;
          try {
            if (disposed || closed) throw new Error("extension was disposed during reload");
            checkResources(checked);
            activate(checked);
            if (save) await save();
          } catch (error) {
            if (!closed) await channel.request({ op: "finishExtension", extension: id, commit: false });
            if (!closed && current !== previous) {
              if (previous) activate(previous);
              else detach();
            }
            throw error;
          }
          if (closed) return;
          await channel.request({ op: "finishExtension", extension: id, commit: true });
        }, true)
          .catch(error => {
            report(id, error.message, "invalid");
            throw error;
          })
          .finally(() => { pendingExtensions.delete(id); pending = null; });
        completion = pending;
        return pending;
      }
      try { activate(checked); }
      catch (err) {
        report(checked.manifest.id, err.message, err instanceof RangeError ? "capacity" : "invalid");
        throw err;
      }
    }
    function activate(checked) {
      const { manifest } = checked;
      if (current?.layers.size || checked.layers.size) minimap?.contribute(manifest.id, checked.layers);
      host.replaceViews(current?.views, checked.views);
      const ends = current?.ends ?? new Map([stats, head, bar, foot, fields, sections, actions, legendItems].map(parent => [parent, parent.appendChild(host.doc.createComment(manifest.id))]));
      const brandsChanged = current?.brands.size || checked.brands.size;
      const lotsChanged = current?.lots.size || checked.lots.size;
      for (const key of current?.brands.keys() ?? []) brands.delete(key);
      for (const [key, brand] of checked.brands) brands.set(key, brand);
      current?.nodes.forEach(n => n.remove());
      // A reload replaces the completion even if it reuses the same id and heading.
      const searches = Array.from(checked.views, ([id, view]) => {
        const { heading } = commands.get(`pick.${id}`);
        return Object.freeze({
          id, get heading() { return heading().trim(); },
          ...(view.aliases && { aliases: Object.freeze(view.aliases) }),
        });
      });
      const previous = current;
      current = { ...checked, searches, nodes: [], ends, snapshots: new Map() };
      extensions.set(manifest.id, current);
      for (const { id, widget, point, item, dialog, view } of manifest.contributes) {
        if (point === "hud.widgets" && (manifest.id === hud.id || manifest.id === codeScanningPack.id || manifest.id === advisoriesPack.id)) {
          const omitCounter = widget.type === "counter" && host.counters && !host.counters.includes(id.replace(/^counter\./, ""));
          const omitCamera = widget.type === "button" && host.navigationButtons === false && widget.command.startsWith("camera.");
          if (omitCounter || omitCamera) {
            current.snapshots.set(id, () => ({ mounted: false, visible: false, open: null, enabled: false }));
            continue;
          }
        }
        if (point === "dialog.views") {
          for (const row of scopedRows(view)) attach(current, null, row, row.type === "field" ? fields : sections, false, true);
          current.snapshots.set(id, () => {
            const open = inspected?.itemKind === view.target;
            return { mounted: true, visible: open, open, enabled: null };
          });
          continue;
        }
        if (dialog) {
          current.snapshots.set(id, () => host.dialogs[dialog.target]?.status(dialog) ??
            { mounted: false, visible: false, open: null, enabled: null });
          continue;
        }
        if (point === "projects") {
          current.snapshots.set(id, () => host.projectStatus(`${manifest.id}:${id}`));
          continue;
        }
        if (point === "city.layers") {
          current.snapshots.set(id, () => host.cityLayers.status(`${manifest.id}:${id}`));
          continue;
        }
        if (point === "minimap.layers" || point === "queue.review" || point === "tooltip.fields" || point === "brands" || view || point.startsWith("session.") || point === "actions" || point === "interactions" || point === "lots" || point === "craft.recipes") continue;
        if (point === "legend.items") {
          attach(current, id, item, legendItems);
          continue;
        }
        if (widget.type === "minimap") {
          if (minimap) attach(current, id, widget, foot);
          else current.snapshots.set(id, () => ({ mounted: false, visible: false, open: null, enabled: false }));
          continue;
        }
        if (widget.type === "legend" || widget.type === "ticker") {
          attach(current, id, widget, foot);
          continue;
        }
        if (point === "inspector.sections") {
          attach(current, id, widget, widget.type === "field" ? fields : widget.type === "button" ? actions : sections, false, true);
          continue;
        }
        const alert = point === "alerts";
        attach(current, id, widget, alert || widget.type === "goal" ? head : widget.type === "button" ? bar : stats, alert);
      }
      rebuild(lotsChanged, previous, current);
      if (brandsChanged && !builtin) host.brandsChanged();
    }
    const handle = Object.freeze({
      reload: load,
      get ready() { return completion; },
      dispose() {
        if (disposed) return removal;
        disposed = true;
        removal = pending ? pending.then(remove, remove) : remove();
        return removal;
      },
    });
    function remove() {
      if (closed || !current || extensions.get(current.manifest.id) !== current) return;
      if (!current.dashboards.length && !current.metrics.length) return detach();
      return trackAnalytics(async () => {
        if (closed) return;
        await channel.request({ op: "replaceExtension", extension: current.manifest.id, dashboards: [] });
        detach();
      }, true);
    }
    function detach() {
      extensions.delete(current.manifest.id);
      host.replaceViews(current.views, new Map());
      if (current.layers.size) minimap?.contribute(current.manifest.id, null);
      for (const key of current.brands.keys()) brands.delete(key);
      current.nodes.forEach(n => n.remove());
      current.ends.forEach(end => end.remove());
      rebuild(current.lots.size, current, null);
      if (current.brands.size) host.brandsChanged();
      current = null;
    }
    const result = load(input, persist);
    if (result) result.catch(() => {});
    return handle;
  }
  let policy, study;
  const ui = Object.freeze({
    install: (input, persist) => install(input, false, persist), points,
    async showStudy(report) {
      await analytics({ op: "loadStudy", report });
      if (!study) {
        study = install(studyDashboard);
        try { await study.ready; }
        catch (error) { study = null; throw error; }
      }
      const dashboard = "repotown.studies:results";
      await analytics({ op: "updateVariables", dashboard, variables: { metric: report.metrics[0] } });
      await host.showDashboard(dashboard);
    },
    async loadPolicyReport(report) {
      const result = await analytics({ op: "loadPolicyReport", report });
      if (policy) notifyAnalytics();
      else {
        policy = install(policyDashboards());
        try { await policy.ready; }
        catch (error) { policy = null; throw error; }
      }
      return result;
    },
    get cloverProjection() { return [...extensions.values()].findLast(ext => ext.projection)?.projection; },
    messages,
    get locales() { return [...new Set(["en", ...[...extensions.values()].flatMap(ext => [...ext.locales.keys()])])]; },
    message: key => message(key),
    settings(facts) {
      return settings.map(({ control, label, hint }) => ({ control, label,
        hint: typeof hint === "object" ? evaluate(hint, facts) : hint }));
    },
    get locale() { return locale; },
    setLocale(tag) {
      if (closed) throw new Error("UI is closed");
      const next = canonicalLocale(tag);
      if (next === locale) return;
      locale = next;
      rebuild(false, null, null, true);
    },
    get savedSearches() {
      return [...extensions.values()].flatMap(ext => ext.searches.map(search => ({
        search, count: commands.get(`pick.${search.id}`).count,
      })));
    },
    get searches() {
      return [...extensions.values()].flatMap(ext => ext.searches).filter(search => commands.get(`pick.${search.id}`).count);
    },
    get searchHeadings() {
      return [...new Set(ui.searches.map(search => search.heading))];
    },
    /** @returns {import("./state.js").WorldState} */
    get state() {
      const { entities: _rows, ...facts } = state;
      return Object.freeze({ ...facts, ...eventState });
    },
    get ready() { return ready; },
    get diagnostics() { return errors.map(({ id, message }) => ({ id, message })); },
    get metrics() { return { subscriptions: bindings.length + local.length + eventBindings.length, evaluationMs: elapsed, renderMs: renderTime }; },
  });
  install(brandPack, true);
  install(hud);
  install(sourcePack);
  install(codeScanningPack);
  install(advisoriesPack);
  install(french, true);
  install(tilePack, true);
  install(npcCards, true);
  install(tileCards, true);
  install(broadcast, true);
  install(workflowDashboards, true);
  for (const key of extensions.get(hud.id).views.keys()) picks.add(`pick.${key}`);
  function minimapDiagnostics() {
    return minimap ? { open: minimap.open, layer: minimap.layer, picker: minimap.picker ?? null,
      listCount: minimap.picker ? commands.get(`pick.${minimap.picker}`)?.count ?? null : minimap.listCount } : null;
  }
  function analytics(message, signal) {
    if (closed) return Promise.reject(new Error("UI is closed"));
    if (signal?.aborted) return Promise.reject(new Error("analytics request cancelled"));
    if (pendingAnalytics.size) {
      if (analyticsWaiters >= 64) return Promise.reject(new Error("too many pending analytics requests"));
      const captured = structuredClone(message);
      analyticsWaiters++;
      return new Promise((resolve, reject) => {
        let waiting = true;
        const finish = () => {
          if (!waiting) return false;
          waiting = false;
          analyticsWaiters--;
          signal?.removeEventListener("abort", cancel);
          return true;
        };
        const cancel = () => { if (finish()) reject(new Error("analytics request cancelled")); };
        signal?.addEventListener("abort", cancel, { once: true });
        Promise.allSettled([...pendingAnalytics]).then(() => {
          if (finish()) resolve(analytics(captured, signal));
        });
      });
    }
    channel ??= connect(receive, fail);
    return channel.request(message, signal);
  }
  async function settleAnalytics() {
    while (pendingAnalytics.size) await Promise.allSettled([...pendingAnalytics]);
  }
  return {
    dismissCounterTooltip,
    ui, update, rows, inspect, cityBars, minimapDiagnostics, analytics, settleAnalytics,
    get attentionRules() { return barAttention; },
    promptMatches(item, intent) {
      return matchingSessionPrompts(prompts, item, intent).map(({ extension, id }) => ({ extension, id }));
    },
    get interactions() { return interactions; },
    diagnostics() {
      const contributions = [], pickers = [], owners = new Map();
      for (const { manifest, snapshots, cutScenes } of extensions.values()) {
        for (const { id, point, action, view } of manifest.contributes) {
          if (point === "city.cardGames") {
            contributions.push({ extension: manifest.id, id, point, title: view.title, rules: structuredClone(view), mounted: true });
            continue;
          }
          if (point === "city.cards" || point === "city.decks") {
            contributions.push({ extension: manifest.id, id, point, title: view.title, ...(view.cards && { cards: [...view.cards] }), mounted: true });
            continue;
          }
          if (point === "city.cutScenes") {
            const { title, parameters } = cutScenes.find(scene => scene.id === `${manifest.id}:${id}`);
            contributions.push({ extension: manifest.id, id, point, title, parameters: [...parameters], mounted: true });
            continue;
          }
          if (action) {
            const { command, placements } = action;
            contributions.push({ extension: manifest.id, id, point, command, placements: [...placements],
              ...host.actionStatus(`${manifest.id}:${id}`) });
            continue;
          }
          const status = snapshots.get(id)?.() ?? { mounted: null, visible: null, open: null, enabled: null };
          contributions.push({ extension: manifest.id, id, point, ...status });
          if (point === "picker.views") owners.set(id, manifest.id);
        }
      }
      for (const [name, action] of commands) {
        if (!name.startsWith("pick.") || !Number.isSafeInteger(action.count)) continue;
        const id = name.slice(5);
        pickers.push({ id, extension: owners.get(id) ?? null, count: action.count });
      }
      // Validation and worker messages can contain arbitrary input. Only expose structural paths.
      const diagnostics = errors.map(({ id, message, reason, contribution }) => ({
        id: /^[a-z][a-z0-9.-]{0,63}$/.test(id) ? id : null, contribution, reason,
        path: /^extension(?:\.[a-zA-Z]+|\[\d+\])*(?=:)/.exec(message)?.[0].split(".tones.")[0].slice(0, 200) ?? null,
      })).reverse();
      return { builtins: [brandPack.id, hud.id, sourcePack.id, codeScanningPack.id, advisoriesPack.id, french.id, tilePack.id, npcCards.id, tileCards.id, broadcast.id, workflowDashboards.id], extensions: [...extensions.keys()], contributions, pickers, diagnostics,
        minimap: minimapDiagnostics() };
    },
    command(name, action) {
      if (action) commands.set(name, action); else commands.delete(name);
      if (name === "sound") commands.get("settings")?.refresh?.();
      if (Object.hasOwn(counts, name) && counts[name] !== action?.count) {
        counts[name] = patch[name] = action?.count;
        schedule();
      }
      for (const ext of extensions.values()) for (const node of ext.nodes) if (node.command === name) node.render();
    },
    refresh() {
      for (const ext of extensions.values()) for (const node of ext.nodes) node.render();
    },
    destroy() {
      closed = true;
      channel?.close();
      extensions.clear();
      commands.clear();
      settle();
    },
  };
}
