import { groupRows, otlp, summarizeMetrics } from "../otel.js";
import { selectChoices } from "./community.js";
import manifest from "./observability.json" with { type: "json" };

export const OBSERVABILITY = `${manifest.id}:overview`;
const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const number = (n, unit = "") => Number.isFinite(n) ? format.format(n) + unit : "—";
const percent = n => n == null ? "—" : number(100 * n, "%");
const hour = n => number(n, " h");
const ms = n => number(n, " ms");
const distinct = values => [...new Set(values.filter(v => v != null))];
const tabs = ["Overview", "Services", "Metrics", "Traces", "Logs", "Incidents", "Collector"];
const dimensions = ["service", "version", "cohort"];
const signals = ["metrics", "logs", "traces"];

// A call edge needs observed context, not just two resources in the same town.
function calls(spans, links) {
  const bySpan = new Map(spans.map(s => [s.spanId, s]));
  const upstream = new Map(links.filter(l => !["deployment", "needs", "retry"].includes(l.reason))
    .map(l => [l.spanId, bySpan.get(l.linkedSpanId)]));
  const edges = new Map();
  for (const s of spans) {
    const parent = bySpan.get(s.parentSpanId);
    const from = parent?.traceId === s.traceId ? parent.service : upstream.get(s.spanId)?.service ?? s.peer;
    const to = s.service;
    if (!from || from === to || s.broken) continue;
    const key = JSON.stringify([from, to]);
    if (!edges.has(key)) edges.set(key, { from, to, spans: [] });
    edges.get(key).spans.push(s);
  }
  return [...edges.values()];
}

// One route per source, backed by the newest retained record. On a tie
// prefer a waterfall, then a log. A log's trace ID alone is not a span.
export function collectorFeeds(o, center, traceId) {
  if (!o || !center) return [];
  const lots = new Map(o.resources.map(r => [r.service, r.entity]));
  const feeds = new Map();
  for (const [signal, rows] of [["Metrics", o.metrics], ["Logs", o.logs], ["Traces", o.spans]]) {
    for (const r of rows) {
      if (traceId && (signal !== "Traces" || traceId !== r.traceId)) continue;
      const from = r.entity ?? lots.get(r.service) ?? r.service;
      if (from === center || feeds.get(from)?.at > r.at) continue;
      feeds.set(from, { from, to: center, service: r.service, at: r.at, signal,
        trace: signal === "Traces" ? r.traceId : null });
    }
  }
  return [...feeds.values()];
}

export function observedLinks(o, traceId, center) {
  if (!o) return [];
  const lots = new Map(o.resources.map(r => [r.service, r.entity ?? r.service]));
  const spans = traceId ? o.spans.filter(s => s.traceId === traceId) : o.spans;
  const links = calls(spans, o.links).map(({ from, to, spans }) => [lots.get(from), lots.get(to), spans.at(-1).traceId]);
  for (const feed of collectorFeeds(o, center, traceId))
    links.push([feed.from, feed.to, feed.trace, feed]);
  return links.filter(([a, b]) => a && b && a !== b);
}

export function feedControls(h, sample, inspect) {
  const source = h("select", { "aria-label": "OTel source" });
  const status = h("div"), health = h("div");
  const open = h("button", { type: "button", onclick: () => inspect(feeds.get(source.value)) }, "Inspect evidence");
  const collector = h("button", { type: "button", onclick: () => inspect({ signal: "Collector" }) }, "Collector");
  const el = h("div", { class: "ccity-layer-controls" }, status, health, source, open, collector);
  let previous, layout, feeds = new Map();
  return {
    el,
    get connections() { return feeds.values(); },
    get: id => feeds.get(id),
    choose(ids) {
      if (!ids.includes(source.value)) source.value = ids[0];
      source.focus();
    },
    sync(model, plan) {
      const p = sample();
      if (previous === p && layout === plan) return false;
      previous = p;
      layout = plan;
      const o = p?.otel, center = model.entities.find(e => e.kind === "observatory")?.id;
      const next = new Map();
      for (const feed of collectorFeeds(o, center)) {
        if (!plan.lots.has(feed.from) || !plan.lots.has(center)) continue;
        const interval = feed.signal === "Metrics" ? o.policy.resolution : 1;
        const current = !o.collector.offline && p.at - feed.at < (p.config.delay + interval) / 4;
        next.set(feed.from, { ...feed, current });
      }
      // Changes to timestamps or evidence alone must not rebuild the street mesh.
      const changed = feeds.size !== next.size || [...next].some(([id, f]) =>
        feeds.get(id)?.to !== f.to || feeds.get(id)?.current !== f.current);
      feeds = next;
      status.textContent = !o ? "Build the Observability Center from the production airport." :
        o.collector.offline ? "Collector offline. Only retained evidence is available." :
        feeds.size ? "Retained signals → Observability Center" : "No retained signals from other buildings.";
      health.hidden = !o;
      if (o) health.textContent = `${number(o.collector.queued)} queued · ${number(o.collector.dropped)} dropped`;
      source.hidden = open.hidden = !feeds.size;
      selectChoices(h, source, [...feeds.values()].map(f =>
        [f.from, `${f.service} · ${f.signal} · ${hour(f.at)}${f.current ? " · Recent" : ""}`]));
      return changed;
    },
  };
}

// A critical predecessor ends last among blocking children or explicit job
// prerequisites. Parallel siblings and nonblocking links are not added to it.
export function criticalPath(spans, links) {
  const byId = new Map(spans.map(s => [s.spanId, s]));
  const children = groupRows(spans, s => s.parentSpanId);
  const needs = groupRows(links.filter(l => l.reason === "needs"), l => l.spanId);
  const path = new Set();
  const last = rows => rows.reduce((end, s) =>
    !end || s.startMs + s.durationMs > end.startMs + end.durationMs ? s : end, null);
  function mark(span) {
    if (!span || path.has(span.spanId)) return;
    path.add(span.spanId);
    mark(last(children.get(span.spanId) ?? []));
    mark(last((needs.get(span.spanId) ?? []).map(l => byId.get(l.linkedSpanId)).filter(Boolean)));
  }
  mark(last(spans.filter(s => !byId.has(s.parentSpanId))));
  return path;
}

const css = `
.ccity-dashboard.ccity-otel{background:var(--_cc-bg);overflow-wrap:anywhere}
.ccity-dashboard.ccity-otel:not([data-collapsed],[data-full-size]){width:min(476px,calc(100% - 20px))}
.ccity-otel .ccity-dashboard-toggle{font:700 16px var(--display,var(--sans,system-ui));color:inherit;letter-spacing:normal;text-transform:none}
.ccity-otel-view:not([data-view=Collector])~.ccity-dashboard-grid,.ccity-otel-view [hidden]{display:none}
.ccity-otel-view p{margin:6px 0}
.ccity-otel-view h3{font:700 14px/1.5 var(--sans,system-ui);margin:10px 0 4px}
.ccity-otel-view :is(nav,.ccity-otel-actions,form):not([hidden]){display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:5px 0}
.ccity-otel-view button{min-height:28px;padding:4px 8px;border-radius:6px;font:600 12px var(--sans,system-ui);white-space:normal;max-width:100%}
.ccity-otel-view button[aria-pressed=true]{background:color-mix(in srgb,var(--_cc-accent) 14%,var(--_cc-bg));text-decoration:underline;text-underline-offset:3px}
.ccity-otel-view nav button{flex:1 0 22%;padding-inline:5px}
.ccity-otel-view label{min-width:0;font:600 12px var(--sans,system-ui)}
.ccity-otel-view :is(select,input:not([type=checkbox])){width:100%;min-width:0;max-width:100%;min-height:28px;padding:3px 6px;color:inherit;background:var(--_cc-bg);border:1px solid var(--_cc-line);border-radius:6px;font:12px var(--sans,system-ui)}
.ccity-otel-view input[type=checkbox]{vertical-align:middle;accent-color:var(--_cc-accent)}
.ccity-otel-fields,.ccity-otel-view dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(112px,100%),1fr));gap:6px;margin:6px 0}
.ccity-otel-view dl div,.ccity-otel-view article{padding:6px 8px;border:1px solid var(--_cc-line);border-radius:6px}
.ccity-otel-view dd{margin:0;font:700 15px/1.5 var(--mono,monospace)}
.ccity-otel-view article{margin:6px 0}
.ccity-otel-view [data-error=true]{border-left:4px solid var(--_cc-warn)}
.ccity-otel-view summary{cursor:pointer;padding:5px 0;font-weight:600}
.ccity-otel-view pre{font:12px/1.4 var(--mono,monospace);white-space:pre-wrap;max-height:20em;overflow:auto}
.ccity-otel-view .ccity-otel-table{overflow:auto;max-height:320px;scrollbar-width:thin}
.ccity-otel-view table{width:100%}
.ccity-otel-view :is(th,td){text-align:start;white-space:nowrap;padding:4px 6px}
.ccity-otel-view th{position:sticky;top:0;background:var(--_cc-bg)}
.ccity-otel-bars{display:flex;height:70px;gap:2px}
.ccity-otel-bars button{flex:1;min-width:0;padding:0;position:relative;border-radius:3px;overflow:hidden}
.ccity-otel-bars i,.ccity-otel-lane i{position:absolute;bottom:0;left:0;width:100%;background:var(--_cc-info)}
.ccity-otel-bars [data-error=true] i,.ccity-otel-view [data-error=true] .ccity-otel-lane i{background:var(--_cc-warn)}
.ccity-otel-lane{height:9px;position:relative;background:color-mix(in srgb,var(--_cc-fg) 7%,var(--_cc-bg));margin:4px 0}
.ccity-otel-lane i{height:100%;min-width:2px}
@media(forced-colors:active){.ccity-otel-bars i,.ccity-otel-lane i{border:2px solid Highlight}}
`;

export function observabilityPanel(h, host) {
  const context = host.context;
  const state = context.view ??= { tab: "Overview", service: "airport", version: "", cohort: "", hours: "6",
    search: "", evidence: [], action: "inspect", hypothesis: "unknown", severity: "", group: "version", limit: 24 };
  if (context.focusService) {
    Object.assign(state, { service: context.focusService, tab: context.focusTrace ? "Traces" : "Overview",
      trace: context.focusTrace, logTrace: null });
    delete context.focusService;
    delete context.focusTrace;
  }
  if (context.focusFeed) {
    const { service, signal, trace, at } = context.focusFeed;
    state.tab = signal;
    if (service) Object.assign(state, { service, trace, span: null, logTrace: null });
    if (at != null && !trace) {
      const end = state.end ?? host.sample()?.at;
      if (at > end || at <= end - Number(state.hours)) state.end = at;
      Object.assign(state, { version: "", cohort: "", search: "", severity: "" });
    }
    delete context.focusFeed;
  }
  if (context.focusVersion) {
    Object.assign(state, { version: context.focusVersion, service: "airport", tab: "Metrics" });
    delete context.focusVersion;
  }
  const el = h("section", { class: "ccity-otel-view", "aria-label": "Observability Center" });
  const doc = el.ownerDocument;
  const status = h("p", { role: "status" }), body = h("div"), banner = h("div");
  const heading = text => h("h3", {}, text);
  const note = (...children) => h("p", {}, ...children);
  const button = (label, onclick, key = label, attrs = {}) => h("button",
    { type: "button", "data-key": key, onclick, ...attrs }, label);
  const fields = (...children) => h("div", { class: "ccity-otel-fields" }, ...children);
  const actions = (...children) => h("div", { class: "ccity-otel-actions" }, ...children);
  const label = (name, input) => h("label", {}, name, input);
  const detail = (name, value) => h("details", { "data-key": name }, h("summary", {}, name),
    h("pre", { tabIndex: 0 }, JSON.stringify(value, null, 2)));
  const stats = pairs => h("dl", {}, pairs.map(([name, value]) => h("div", {}, h("dt", {}, name), h("dd", {}, value))));
  const table = (name, cols, rows) => rows.length ?
    h("div", { class: "ccity-otel-table", role: "region", "aria-label": name, tabIndex: 0 },
      h("table", {}, h("thead", {}, h("tr", {}, cols.map(col => h("th", { scope: "col" }, col)))),
        h("tbody", {}, rows.map(row => h("tr", {}, row.map(value => h("td", {}, value))))))) :
    note("No observations in this window.");
  const select = (name, key, choices = []) => h("select", { "aria-label": name, "data-key": key,
    onchange() { update({ [key]: this.value }); } },
  choices.map(([value, title]) => h("option", { value, selected: value === state[key] }, title)));
  const controls = Object.fromEntries(dimensions.map(key => [key, select(key[0].toUpperCase() + key.slice(1), key)]));
  const range = select("Time range", "hours", [["1", "1 hour"], ["6", "6 hours"], ["24", "24 hours"], ["168", "7 days"]]);
  const search = h("input", { type: "search", "aria-label": "Search signals", placeholder: "Text, ID or attribute", maxLength: 256,
    value: state.search, oninput() { update({ search: this.value }); } });
  const nav = h("nav", { "aria-label": "Observability views" },
    tabs.map(tab => button(tab, () => update({ tab }))));
  const hold = button("", () => update({ end: state.end == null ? host.sample().at : null }), "hold");
  const filters = fields(label("Service", controls.service), label("Version", controls.version), label("Cohort", controls.cohort),
    label("Time range", range), label("Search signals", search));
  const reset = button("Clear filters", () => {
    search.value = "";
    update({ service: "", version: "", cohort: "", incident: "", search: "", severity: "", logTrace: null, trace: null, end: null });
  });
  const drill = button("Incident drill", () => host.drill());
  const map = button("Show in town", () => { host.dock(); host.map(state.trace); });
  const toolbar = actions(hold, reset, host.map ? map : null, drill);
  el.append(h("style", {}, css), banner, nav, filters, toolbar, status, body);
  let previous, editable, start, end, p, o;
  function update(changes) {
    if (!Object.hasOwn(changes, "limit")) state.limit = 24;
    Object.assign(state, changes);
    status.textContent = "";
    refresh(true);
    if (changes.tab || Object.hasOwn(changes, "trace")) el.closest("dialog")?.scrollTo(0, 0);
  }
  function act(input) {
    try {
      const result = host.observe(input);
      status.textContent = result === false ? "Command not accepted. Check the evidence and retry after the next step." :
        `${input.action} requested · awaiting simulation`;
      if (result && input.action === "install") context.installing = true;
      refresh(true);
    } catch (error) { status.textContent = error.message; }
  }
  function inspect(id) {
    const item = host.model().byId.get(id);
    if (item) return button(`Inspect ${item.label}`, () => { host.dock(); host.inspect(id); }, `inspect:${id}`);
    if (id && host.components().includes(id)) return button(`Inspect component ${id}`, () => {
      host.dock();
      if (!host.architecture(id)) status.textContent = "No architecture inspection available for this change.";
    }, `component:${id}`);
    return null;
  }
  const trace = (id, name = "Open trace", span = null) => button(name, () =>
    update({ tab: "Traces", trace: id, span, logTrace: null }), `${name}:${id}:${span}`);
  function pin(id) {
    const pinned = state.evidence.includes(id);
    return button(pinned ? "Unpin" : "Pin evidence", () => update({
      evidence: pinned ? state.evidence.filter(e => e !== id) : [...state.evidence, id],
    }), `pin:${id}`, { "aria-pressed": String(pinned), disabled: !pinned && state.evidence.length >= 16 });
  }
  function page(rows, render) {
    return [rows.slice(0, state.limit).map(render), rows.length > state.limit ?
      button(`Show more · ${rows.length - state.limit} remaining`, () => update({ limit: state.limit + 24 }), "more") : null];
  }
  const within = r => r.at > start && r.at <= end;
  const matches = r => dimensions.every(key => !state[key] || state[key] === r[key]) &&
    (!state.search || JSON.stringify(r).toLowerCase().includes(state.search.toLowerCase()));
  const filtered = rows => rows.filter(r => within(r) && matches(r));
  const tags = r => `${hour(r.at)} · ${r.service} · ${r.version} · ${r.cohort}`;
  const deployments = () => p.history.filter(r => within(r) && (!state.version || r.version === state.version)).reverse();
  function changes() {
    return [heading("Deployment markers"), deployments().length ? deployments().map(r =>
      note(`${hour(r.at)} · ${r.kind} · ${r.status} `, button(r.version, () => update({ version: r.version, tab: "Metrics" })),
        " ", pin(`deployment:${r.version}`), (r.pulls ?? []).map(inspect))) : note("No matching deployment.")];
  }
  function readings(s) {
    const burn = s.rate == null ? null : s.rate / (1 - p.config.slo);
    const workflow = o.metrics.some(m => m.service === state.service && m.cohort === "workflow");
    return [stats([[workflow ? "Workflow runs" : "Requests", number(s.requests)], ["Throughput", number(s.throughput, "/s")],
      ["Failures", number(s.failed)], ["Error rate", percent(s.rate)], ["p50", ms(s.p50)], ["p95", ms(s.p95)], ["p99", ms(s.p99)],
      ["Utilization", percent(s.utilization)], ["Peak backlog", number(s.saturation)], ["Budget burn", number(burn, "×")]]),
    note(`SLO ${percent(p.config.slo)} · ${s.complete ? "Complete intervals" : "Incomplete window — gaps are not zeros"}`,
      !state.service ? " · Service calls, not unique requests" : "")];
  }
  function timeline(rows) {
    const interval = o.policy.resolution / 4;
    const width = interval * Math.max(1, Math.ceil((end - start) / (24 * interval)));
    const bins = [];
    const anchor = rows.findLast(r => r.at <= end)?.at ?? end;
    for (let edge = anchor + Math.ceil((end - anchor) / width) * width; edge > start; edge -= width) {
      const at = Math.min(end, edge), from = Math.max(start, edge - width);
      const s = summarizeMetrics(rows, from, at);
      const markers = deployments().filter(d => d.at > from && d.at <= at).map(d => d.version);
      const title = `${hour(from)}–${hour(at)} · ${number(s.requests)} calls · ${percent(s.rate)} errors · p95 ${ms(s.p95)}` +
        (s.complete ? "" : " · gap") + (markers.length ? ` · deployed ${markers.join(", ")}` : "");
      bins.unshift({ title, at, markers, s });
    }
    const max = Math.max(1, ...bins.map(({ s }) => s.requests ?? 0));
    const baseline = summarizeMetrics(rows, start - (end - start), start);
    return [heading("Traffic over time"),
      note(`Previous equal window · ${number(baseline.requests)} calls · ${percent(baseline.rate)} errors · ` +
        `p95 ${ms(baseline.p95)}${baseline.complete ? "" : " · incomplete"}`),
      h("div", { class: "ccity-otel-bars" }, bins.map(({ title, at, markers, s }) =>
        button(s.requests == null ? "?" : [markers.length ? "◆" : "", s.failed ? "!" : "",
          h("i", { style: { height: `${s.requests / max * 78}%` } })], () => {
          range.value = "1";
          update({ end: at, hours: "1", tab: "Metrics" });
        }, `bucket:${at}`, { "aria-label": title, title, "data-error": String(!!s.failed) }))),
      note(`${hour(start)} → ${hour(end)} · ◆ deployment · ! errors · ? missing · select to inspect the preceding hour`),
      h("details", { "data-key": "timeline" }, h("summary", {}, "View data"), bins.map(({ title }) => note(title)))];
  }
  function metrics(overview) {
    const rows = o.metrics.filter(matches);
    const summary = summarizeMetrics(rows, start, end);
    const groups = [...groupRows(rows, row => row[state.group])].map(([key, values]) =>
      [key, summarizeMetrics(values, start, end)]).filter(([, s]) => s.requests != null);
    const current = rows.filter(within).reverse();
    const result = [heading("Golden signals"), readings(summary), timeline(rows),
      label("Compare by", select("Compare by", "group", dimensions.map(d => [d, d]))),
      table("Breakdown", ["Group", "Calls", "Errors", "p50", "p95", "p99", "Coverage"], groups.map(([key, s]) =>
        [button(key, () => update({ [state.group]: key })), number(s.requests), percent(s.rate),
          ms(s.p50), ms(s.p95), ms(s.p99), s.complete ? "Full" : "Partial"]))];
    if (overview) return [result, changes(), heading("On call"),
      note(p.incident ? `Incident #${p.incident.id} · ${p.incident.stage}` : "No open incident reported.", " ", inspect(p.owner)),
      button("View alerts and evidence", () => update({ tab: "Incidents" }))];
    const exemplars = groupRows(o.exemplars, e => e.metricId);
    return [result, heading("Duration distribution"),
      table("Histogram", ["Duration", "Count"], Object.entries(summary.durationMs).map(([k, n]) => [ms(+k), number(n)])),
      heading("Intervals & exemplars"), page(current, r => h("article", { "data-error": String(!!r.failed) },
        h("strong", {}, tags(r)), note(`${r.temporality} · ${r.failed} failed / ${r.requests} · ${r.complete ? "complete" : "partial"}`),
        actions(pin(r.id), (exemplars.get(r.id) ?? []).map(e => trace(e.traceId, `Exemplar · ${ms(e.value)}`, e.spanId))),
        detail(r.id, r)))];
  }
  function services() {
    const spans = o.spans.filter(s => within(s) && (!state.version || state.version === s.version) &&
      (!state.cohort || state.cohort === s.cohort));
    const edges = calls(spans, o.links).filter(e => !state.service || e.from === state.service || e.to === state.service);
    const focus = id => button(id, () => update({ service: id, version: "", cohort: "", tab: "Overview" }));
    return [heading("Service map"), note("Observed caller → peer · sampled spans only. Missing context can hide edges."),
      edges.length ? page([...groupRows(edges, e => e.from)], ([from, peers]) =>
        h("article", {}, focus(from), peers.map(e => actions("↳", focus(e.to),
          `${e.spans.length} spans · ${e.spans.filter(s => s.error).length} errors`,
          trace(e.spans.at(-1).traceId, "Waterfall"))))) : note("No observed edges in this window."),
      heading("Collector flows"), note("Select a signal to inspect the evidence behind a town connection."),
      page([...groupRows(spans, s => s.service)], ([name, rows]) =>
        note(`${name} → Center · ${rows.length} spans · ${rows.filter(s => s.broken).length} broken `,
          trace(rows.at(-1).traceId, "Flow evidence"))),
      heading("Resource inventory"), page(o.resources.filter(r => (!state.service || state.service === r.service) &&
        (!state.version || state.version === r.version)), r => h("article", {},
        focus(r.service), " ", inspect(r.entity ?? r.service), detail(`${r.version} · ${r.scope}`, r.attributes))),
      heading("No retained resource"), inventory().filter(id => !o.resources.some(r => r.service === id)).map(focus)];
  }
  function inventory() {
    return distinct(["airport", ...Object.keys(o.policy.services), ...host.components(),
      ...host.model().entities.filter(e => ["agent", "run"].includes(e.kind)).slice(0, 128).map(e => e.id)]);
  }
  function waterfall() {
    const spans = o.spans.filter(s => s.traceId === state.trace).sort((a, b) => a.startMs - b.startMs);
    const ids = new Map(spans.map(s => [s.spanId, s]));
    const offset = spans[0]?.startMs ?? 0;
    const total = Math.max(1, ...spans.map(s => s.startMs + s.durationMs - offset));
    const links = o.links.filter(l => l.traceId === state.trace || l.linkedTraceId === state.trace);
    const path = criticalPath(spans, links);
    const incomplete = spans.some(s => s.broken || s.parentSpanId && !ids.has(s.parentSpanId));
    return [button("Back to traces", () => update({ trace: null })), heading("Trace waterfall"),
      note(state.trace, " · Entire retained trace across services, independent of filters."),
      note(`${incomplete ? "Incomplete trace · " : ""}Estimated critical path follows the latest blocking predecessor.`),
      button("Related logs", () => update({ tab: "Logs", logTrace: state.trace })),
      !spans.length ? note("No retained spans. This trace may be unsampled, dropped, delayed or expired.") :
      spans.map(s => {
        const delta = s.startMs - offset, parent = ids.get(s.parentSpanId);
        return h("article", { "data-error": String(s.error), "data-span": s.spanId },
          h("strong", {}, state.span === s.spanId ? "Selected · " : "", s.name, s.error ? " · Error" : "",
            path.has(s.spanId) ? " · Critical" : ""),
          note(`${tags(s)} · ${s.kind} · +${ms(delta)} · ${ms(s.durationMs)}`),
          h("div", { class: "ccity-otel-lane" }, h("i", { style: { left: `${100 * delta / total}%`, width: `${100 * s.durationMs / total}%` } })),
          note(s.broken ? "Broken propagation" : s.parentSpanId ? parent ? `↳ ${parent.name} · ${parent.spanId}` : "Missing parent" : "Root"),
          actions(pin(s.id), inspect(s.entity ?? s.service), inspect(s.pull)),
          detail(s.spanId, { attributes: s.attributes, events: s.events, parentSpanId: s.parentSpanId }));
      }), heading("Span links"), links.length ? links.map(l => {
        const outgoing = l.traceId === state.trace;
        return note(`${l.spanId} → ${l.linkedSpanId} `,
          trace(outgoing ? l.linkedTraceId : l.traceId, l.reason, outgoing ? l.linkedSpanId : l.spanId));
      }) : note("No retained links.")];
  }
  function traces() {
    if (state.trace) return waterfall();
    const groups = [...groupRows(filtered(o.spans), s => s.traceId)].reverse();
    return [heading(`Sampled traces · ${groups.length}`), note("Matching spans only. Sampling is not a request count."),
      page(groups, ([id, spans]) => h("article", { "data-error": String(spans.some(s => s.error)) },
        h("strong", {}, spans[0].name, ` · ${spans.length} spans · ${spans.filter(s => s.error).length} errors`),
        note(tags(spans[0])), trace(id, `Waterfall · ${id}`)))];
  }
  function logs() {
    const rows = (state.logTrace ? o.logs.filter(r => r.traceId === state.logTrace) : filtered(o.logs)
      .filter(r => !state.severity || r.severityText === state.severity)).reverse();
    return [heading(`Structured logs · ${rows.length}`),
      state.logTrace ? [note(`All retained logs for ${state.logTrace} · independent of filters`),
        button("Back to logs", () => update({ logTrace: null })), trace(state.logTrace)] :
        label("Severity", select("Severity", "severity", [["", "All"], ...distinct(o.logs.map(r => r.severityText)).map(v => [v, v])])),
      !rows.length ? note("No matching records. Check log levels, sampling, retention and collector health.") :
        page(rows, r => h("article", { "data-error": String(r.severityText === "ERROR") },
          h("strong", {}, `${r.severityText} × ${number(r.count)} · ${r.body}`), note(tags(r)),
          actions(pin(r.id), r.traceId ? trace(r.traceId, "Open trace", r.spanId) : "No trace context"),
          detail(r.id, r)))];
  }
  function evidence(keys) {
    return keys.map(id => {
      const deployment = p.history.find(d => `deployment:${d.version}` === id);
      if (deployment) return button(id, () => update({ tab: "Metrics", version: deployment.version, end: deployment.at }));
      const span = o.spans.find(s => s.id === id);
      if (span) return trace(span.traceId, `Span · ${id}`, span.spanId);
      const metric = o.metrics.find(m => m.id === id), log = o.logs.find(l => l.id === id);
      const row = metric ?? log;
      return row ? button(`${metric ? "Metric" : "Log"} · ${id}`, () => {
        search.value = id;
        update({ tab: metric ? "Metrics" : "Logs", end: row.at, search: id, service: row.service,
          version: row.version, cohort: row.cohort, severity: "", logTrace: null });
      }) : note(`Not retained · ${id}`);
    });
  }
  function incidents() {
    const incident = p.incident;
    const work = ["inspect", "diagnose", "escalate", "instrument", "sample", "mitigate", "rollback", "verify", "declare"];
    const choices = keys => keys.map(key => [key, key[0].toUpperCase() + key.slice(1)]);
    const alerts = p.alerts.filter(r => (r.start ?? r.detected) <= end && (!r.resolved || r.resolved > start)).reverse();
    const selected = p.incidents.find(i => String(i.id) === state.incident);
    return [heading(incident ? `Incident #${incident.id} · ${incident.stage}` : "No open incident reported"),
      label("Incident", select("Incident", "incident", [["", "All"], ...p.incidents.map(i =>
        [String(i.id), `#${i.id} · ${i.version} · ${hour(i.detected)}`])])),
      selected ? button("Inspect incident window", () => {
        const hours = ["1", "6", "24", "168"].find(n => Number(n) >= (selected.resolved ?? p.at) - selected.detected + 1) ?? "168";
        range.value = hours;
        update({ tab: "Metrics", version: selected.version, hours, end: selected.resolved ?? p.at });
      }) : null,
      note(`On call · ${p.owner} · ${o.policy.automation ? "Automatic" : "Manual"} response`),
      heading("Investigation"), note(`Pinned evidence · ${state.evidence.length}/16 · Target ${state.service || "airport"}`),
      state.evidence.map(id => actions(evidence([id]), pin(id))),
      editable ? [fields(label("Hypothesis", select("Hypothesis", "hypothesis", choices(["unknown", "regression", "dependency", "overload"]))),
        label("Work", select("Work", "action", choices(work).map(([key, name]) =>
          [key, key === "declare" ? "Close without verification" : name])))),
      button("Request work", () => act({ action: state.action, hypothesis: state.hypothesis,
        evidence: state.evidence, service: state.service || "airport" })),
      note("Work uses responder time. Verify recovery from fresh observations, not the act of rolling back.")] : note("Read only"),
      heading("Alert evidence"), !alerts.length ? note("No alerts reported in this window.") :
        alerts.map(a => h("article", { "data-error": String(!a.resolved) },
          h("strong", {}, `${a.name} · ${a.severity} · ${a.state}`),
          note(`Detected ${hour(a.detected)} · signal window ${hour(a.start)}–${hour(a.end)}`),
          actions(evidence(a.evidence ?? [])),
          a.evidence?.length ? button("Pin alert evidence", () =>
            update({ evidence: distinct([...state.evidence, ...a.evidence]).slice(0, 16) }), `alert:${a.name}:${a.detected}`) : null)),
      heading("Response timeline"), o.knowledge.filter(k => within(k) && (!selected || k.incident === selected.id)).reverse().map(k => h("article", {},
        h("strong", {}, `${hour(k.at)} · ${k.actor} · ${k.action}`),
        note(`Incident ${k.incident ?? "—"} · ${k.hypothesis} · confidence ${percent(k.confidence)}`, k.outcome ? ` · ${k.outcome}` : ""),
        actions(evidence(k.evidence)))), changes()];
  }
  const policyFields = {
    metrics: "Metrics", traces: "Traces", logs: "Logs", errorsOnly: "Errors only", alerting: "Alerting",
    automation: "Automate response", agent: "Agent", offline: "Take offline",
    propagation: "Propagation (0–1)", head: "Head rate (0–1)", tail: "Tail slots (0–16)", capacity: "Capacity",
    queue: "Queue limit (1–50k)", replicas: "Replicas (1–4)", cardinality: "Series limit", dimensions: "Dimensions (1–10k)",
    resolution: "Resolution", alertWindow: "Alert window", metricTTL: "Metrics TTL", logTTL: "Logs TTL",
    traceTTL: "Traces TTL", agentBudget: "Agent budget", failureChance: "Failure risk (0–1)",
  };
  let editor, editingService, original;
  function policy() {
    if (!editable) return detail("Collection policy", o.policy);
    if (editor && editingService === state.service && original === JSON.stringify(o.policy)) return editor;
    editingService = state.service;
    original = JSON.stringify(o.policy);
    function setting(key, title, value) {
      const check = typeof value === "boolean";
      const input = h("input", { name: key, "aria-label": title, type: check ? "checkbox" : "number",
        ...(check ? { checked: value } : { required: true, min: 0, step: "any", value }) });
      return check ? h("label", {}, input, " ", title) : label(title, input);
    }
    const overrides = o.policy.services[state.service] ?? {};
    const service = signals.map(key => setting(`service:${key}`, `${state.service} ${key}`, overrides[key] ?? o.policy[key]));
    editor = h("form", { onsubmit(event) {
      event.preventDefault();
      const diff = {}, switches = { ...overrides };
      for (const field of this.elements) {
        if (!field.name) continue;
        const value = field.type === "checkbox" ? field.checked : field.valueAsNumber;
        if (field.name.startsWith("service:")) {
          const key = field.name.slice(8);
          if (value !== (overrides[key] ?? o.policy[key])) switches[key] = value;
        } else if (o.policy[field.name] !== value) diff[field.name] = value;
      }
      if (Object.keys(switches).length) diff.services = { ...o.policy.services, [state.service]: switches };
      act({ action: "configure", policy: diff });
    } },
    fields(Object.entries(policyFields).filter(([key]) => Object.hasOwn(o.policy, key))
      .map(([key, name]) => setting(key, name, o.policy[key]))),
    state.service ? [heading("Service instrumentation"), fields(service)] : null,
    h("button", { type: "submit" }, "Apply policy"),
    button("Discard edits", () => { editor = null; refresh(true); }));
    return editor;
  }
  function collector() {
    const c = o.collector;
    return [heading("Collector health · since installation"),
      stats([["Queued", number(c.queued)], ["Dropped", number(c.dropped)], ["Ingested", number(c.ingested)],
        ["Offered", number(c.offered)], ["Sampled", number(c.sampled)], ["Series", number(c.series)],
        ["Rejected series", number(c.rejectedSeries)], ["Expired", number(c.expired)], ["Last data", hour(c.lastAt)],
        ["Live replicas", `${number(o.healthHistory.at(-1)?.replicas)} / ${o.policy.replicas}`]]),
      heading("Cost ledger · simulated USD"), stats(Object.entries(o.cost).map(([key, value]) => [key, number(value)])),
      heading("Collection policy"), note("Resolution, alert window and retention (TTL) use 15-minute steps. Capacity is records per step. Service overrides take precedence. Each new replica costs the town build price. Agent budget is in AIC."),
      policy(), heading("Export retained signals"),
      note("Local OTLP JSON · entire retained store, not filtered. No network export."),
      actions(signals.map(signal => button(`Save ${signal}`, () => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(otlp(o, signal))], { type: "application/json" }));
        h("a", { href: url, download: `repotown-${signal}.json` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      })))];
  }
  function refresh(force = false) {
    const next = host.sample(), canEdit = host.canEdit();
    if (!force && previous === next && editable === canEdit) return;
    previous = p = next;
    editable = canEdit;
    o = p?.otel;
    nav.hidden = filters.hidden = toolbar.hidden = !o;
    drill.hidden = !editable;
    if (!o) {
      banner.textContent = context.installing ? "Building Observability Center · awaiting simulation" :
        p ? "Build the Observability Center to begin observing traffic." : "Waiting for the production airport.";
      body.replaceChildren(...(p && editable && !context.installing ?
        [button("Build Observability Center", () => act({ action: "install" }))] : []));
      return;
    }
    context.installing = false;
    if (state.end > p.at) state.end = null;
    end = state.end ?? p.at;
    start = Math.max(0, end - Number(state.hours));
    hold.textContent = state.end == null ? "Hold window" : "Resume live";
    for (const key of dimensions) {
      const values = distinct([...(key === "service" ? inventory() : []), ...o.resources.map(r => r[key]),
        ...o.metrics.map(r => r[key]), ...o.spans.map(r => r[key]), ...o.logs.map(r => r[key]), state[key]]).filter(Boolean);
      selectChoices(h, controls[key], [["", "All"], ...values.map(v => [v, v])]);
      controls[key].value = state[key];
    }
    const c = o.collector;
    banner.textContent = `Simulated · ${hour(start)}–${hour(end)} · ${c.offline ? "Offline" : c.stale ? "Stale" : "Collecting"} · ${c.dropped} dropped`;
    for (const b of nav.children) b.setAttribute("aria-pressed", String(state.tab === b.textContent));
    el.dataset.view = state.tab;
    nav.lastElementChild.title = `${o.cost.total} total cost`;
    // Keep the editor mounted during ticks. Replacing a live number input loses the draft and selection.
    const focused = doc.activeElement;
    const key = body.contains(focused) && focused.dataset.key;
    const open = new Set([...body.querySelectorAll("details[open]")].map(d => d.dataset.key));
    const scroll = [...body.querySelectorAll(".ccity-otel-table")].map(t => [t.scrollLeft, t.scrollTop]);
    const views = { Overview: () => metrics(true), Metrics: () => metrics(false), Services: services,
      Traces: traces, Logs: logs, Incidents: incidents, Collector: collector };
    const content = views[state.tab]().flat(Infinity).filter(node => node != null);
    if (editor && body.contains(editor) && content.includes(editor)) {
      const index = content.indexOf(editor);
      while (editor.previousSibling) editor.previousSibling.remove();
      while (editor.nextSibling) editor.nextSibling.remove();
      editor.before(...content.slice(0, index));
      editor.after(...content.slice(index + 1));
    } else body.replaceChildren(...content);
    for (const d of body.querySelectorAll("details")) d.open = open.has(d.dataset.key);
    body.querySelectorAll(".ccity-otel-table").forEach((t, i) => { if (scroll[i]) t.scroll(...scroll[i]); });
    if (key && !focused.isConnected) {
      const nextFocus = [...body.querySelectorAll("[data-key]")].find(el => el.dataset.key === key);
      (nextFocus ?? nav.querySelector('[aria-pressed="true"]')).focus({ preventScroll: true });
    }
  }
  refresh(true);
  return { el, refresh };
}
