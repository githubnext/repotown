import { buildLayer, layerPaths } from "../render/layers.js";
import { hex } from "../render/style.js";
import { traceProvenance } from "../provenance.js";

const EPISODES = "repotown.hud:layers.episodes";
const FEEDS = "repotown.otel:feeds";

export function incidentControls(h, graph, message, evidenceOnly = false) {
  const text = key => message(`layers.${key}`);
  const option = (value, text) => h("option", { value }, text);
  const select = (label, ...options) => h("select", { "aria-label": text(label) }, options.map(key => option(key, text(key))));
  const audience = select("source", "investigator", "telemetry", "public", "npc");
  const actor = h("input", { type: "text", placeholder: text("participant"), "aria-label": text("participant"), hidden: true });
  const time = h("input", { type: "range", min: 0, step: 1, "aria-label": text("minute") });
  const minute = h("output");
  const event = select("event");
  const direction = select("direction", "backward", "forward");
  const relation = select("links", "parents", "materials");
  const status = h("div", { role: "status" }), list = h("ol");
  const latest = h("button", { type: "button", onclick: () => refresh(true) }, text("latest"));
  const el = h("section", { class: "ccity-provenance", "aria-label": text("incident") },
    h("strong", {}, text("incident")), audience, actor, time, minute, latest, event, direction, relation, status, list);
  if (evidenceOnly) {
    for (const control of [audience, actor, time, minute, latest, relation]) control.hidden = true;
  }
  const label = e => [`+${e.at}m`, e.type, e.subject, e.actor].filter(Boolean).join(" · ");
  function details(e) {
    const d = e.decision;
    const percent = n => `${Math.round(n * 100)}%`;
    if (e.type === "security-decision") return [
      text(d.verify ? "inspect" : "skipInspection"), d.verifier,
      text("decisionContext").replace("{trust}", percent(d.trust)).replace("{fatigue}", percent(d.fatigue))
        .replace("{load}", percent(d.load)), d.pressure && text("pressure"),
    ];
    if (e.type === "trust") return [e.context, text("trustChange")
      .replace("{reputation}", percent(e.after.reputation)).replace("{familiarity}", percent(e.after.familiarity))
      .replace("{competence}", percent(e.after.competence)).replace("{assurance}", percent(e.after.assurance))];
    if (e.type === "inspected") return [e.mismatch && text("mismatch"), e.anomaly && text("anomaly")];
    return [e.channel, e.kind, e.right, e.minutes && `${e.minutes}m`, e.stage, e.temporal?.category,
      e.temporal && `${e.temporal.end - e.temporal.start}m`];
  }
  let rows = [];
  function trace() {
    const id = Number(event.value);
    const path = evidenceOnly ? graph.trace(id, direction.value) : traceProvenance(rows, id, direction.value, relation.value);
    status.textContent = text("linked").replace("{count}", String(path.length)).replace("{total}", String(rows.length)) +
      (rows.length > 512 ? ` · ${text("eventLimit")}` : "") + (path.length > 100 ? ` · ${text("traceLimit")}` : "");
    const page = direction.value === "backward" ? path.slice(-100) : path.slice(0, 100);
    list.replaceChildren(...page.map(e => h("li", { value: e.id }, h(e.id === id ? "strong" : "span", {}, label(e)),
      h("div", {}, [e.repo !== e.subject && e.repo, ...details(e), e.reason, e.control, e.range, e.users && text("customers").replace("{count}", e.users),
        e.uncertain && text("uncertain")].filter(Boolean).join(" · ")))));
    list.scrollTop = 0;
  }
  function refresh(reset = false) {
    const selected = Number(event.value);
    time.max = String(graph.now);
    if (reset) time.value = time.max;
    minute.textContent = text("cutoff").replace("{minute}", time.value);
    actor.hidden = audience.value !== "npc";
    rows = !actor.hidden && !actor.value.trim() ? [] :
      graph.investigation.observe(audience.value, Number(time.value), actor.value.trim());
    const page = rows.slice(-512);
    event.replaceChildren(...page.map(e => option(String(e.id), `${e.id}: ${label(e)}`)));
    const anchor = page.find(e => e.id === selected) ?? page.find(e => e.id === graph.investigation.anchor) ??
      page.find(e => e.type === "detected") ?? page.at(-1);
    if (anchor) event.value = String(anchor.id);
    trace();
  }
  time.oninput = actor.oninput = audience.onchange = () => refresh();
  direction.onchange = relation.onchange = event.onchange = trace;
  return { el, refresh };
}

function episodeControls(h, read, changed, graph) {
  const filter = h("select", { hidden: true });
  const status = h("div", { role: "status" });
  const el = h("div", { class: "ccity-episodes" }, filter, status);
  let report, message, incident, connections = [];
  const edgeKey = e => e.source == null ? JSON.stringify([e.from, e.to, e.trait, e.label]) : `${e.source}:${e.target}`;
  function select() {
    const selected = filter.selectedIndex - 1;
    connections = !report ? [] : selected < 0 ? report.traits : report.episodes[selected];
  }
  function refresh() {
    filter.hidden = !report || report.episodes.length < 2;
    status.textContent = "";
    status.hidden = !!incident && !report?.runs && !report?.episodes.length;
    if (!report) { select(); return; }
    const work = report.episodes.filter(([edge]) => edge.source == null).length;
    status.textContent = report.pending ? message("layers.mining") : report.error ? message("layers.mineFailed") :
      work ? message("layers.workSample").replace("{groups}", `${work}${report.limited ? "+" : ""}`).replace("{count}", String(report.runs)) :
        message("layers.sample").replace("{count}", String(report.runs));
    if (!report.episodes.length && !report.pending && !report.error) status.textContent += ` ${message("layers.noEdges")}`;
    const value = filter.value;
    filter.setAttribute("aria-label", message("layers.episodes.name"));
    let group = 0;
    filter.replaceChildren(h("option", { value: "" }, message("layers.allEpisodes")),
      ...report.episodes.map((edges, i) => {
        const structural = edges[0].source == null;
        const label = message(structural ? "layers.workGroup" : "layers.episode").replace("{number}", String(structural ? ++group : i + 1));
        // Keep a surviving anchor even if the sample reorders or extends this group.
        const anchor = value && edges.some(edge => edgeKey(edge) === value) ? value : edgeKey(edges[0]);
        return h("option", { value: anchor }, label);
      }));
    if (!filter.hidden && value) filter.value = value;
    if (filter.selectedIndex < 0) filter.selectedIndex = 0;
    select();
  }
  filter.onchange = () => { select(); changed(); };
  return {
    el,
    opened() { incident?.refresh(true); },
    translate(fn) {
      message = fn;
      if (graph?.investigation && !incident) {
        incident = incidentControls(h, graph, message);
        el.append(incident.el);
      }
      refresh();
    },
    sync() {
      const next = read();
      if (next === report) return false;
      report = next;
      refresh();
      return true;
    },
    get connections() { return connections; },
    get filtered() { return filter.selectedIndex > 0; },
  };
}

export function createCityLayers(h, host, changed, readEpisodes, graph, feeds, scene) {
  const title = h("strong");
  const list = h("div");
  const done = h("button", { type: "submit" });
  const launch = h("div", { class: "ccity-graph-launch" },
    ...["graph", "towngraph"].map(key => h("button", { type: "button", "data-graph": key, onclick: () => openGraph(key, true) })));
  const error = h("div", { role: "alert" });
  const panel = h("dialog", { class: "ccity-layers", closedby: "any" },
    h("form", { method: "dialog" }, title, done), launch, error, list);
  host.append(panel);
  let entries = new Map(), view, session, translate;
  const episodes = readEpisodes && episodeControls(h, readEpisodes, changed, graph);
  // The graph's default Episodes layer must not recolor the town beneath it.
  const visible = (key, entry) => entry.input.checked && !(key === EPISODES && session?.autoEpisodes);
  function dispose() {
    if (session?.autoEpisodes && entries.has(EPISODES)) {
      entries.get(EPISODES).input.checked = false;
      changed();
    }
    session = null;
    view?.destroy();
    view = null;
    launch.hidden = false;
    delete panel.dataset.graph;
    scene.viewChanged();
  }
  function leave(tile = null) {
    dispose();
    if (tile) scene.show(tile);
  }
  async function openGraph(kind, fromPanel = false) {
    if (session) return;
    const current = session = { kind, fromPanel, autoEpisodes: false };
    scene.viewChanged();
    error.textContent = "";
    try {
      const { episodeGraph } = await import("./episode-graph.js");
      if (session !== current || fromPanel && !panel.open) return;
      panel.dataset.graph = current.kind;
      view = episodeGraph(h, panel, scene, key => translate(key), leave);
      launch.hidden = true;
      const episodeLayer = entries.get(EPISODES);
      if (panel.dataset.graph === "graph" && episodeLayer && ![...entries.values()].some(entry => entry.input.checked)) {
        current.autoEpisodes = true;
        episodeLayer.input.checked = true;
      }
      if (fromPanel) {
        panel.close();
        view.stage.focus({ preventScroll: true });
      }
      changed();
    } catch (err) {
      if (session !== current) return;
      dispose();
      error.textContent = `${translate("layers.graphError")} ${err.message}`;
      if (!panel.open) scene.announce(error.textContent);
    }
  }
  panel.addEventListener("close", () => { if (session?.fromPanel && !view && !panel.open) dispose(); });
  return {
    panel,
    get nextView() { return !session ? "graph" : session.kind === "graph" ? "towngraph" : "iso"; },
    cycle() {
      if (!session) return openGraph("graph");
      if (session.kind === "towngraph") return view ? view.back() : dispose();
      session.kind = "towngraph";
      if (view) {
        panel.dataset.graph = session.kind;
        view.switchGraph();
        changed();
      }
      scene.viewChanged();
    },
    get graphView() { return view; },
    destroy: dispose,
    updateGraph() {
      if (!view) return;
      const enabled = [];
      for (const [key, { layer, input, controls }] of entries) {
        if (!input.checked || panel.dataset.graph === "towngraph" && (key === EPISODES || key === FEEDS)) continue;
        enabled.push({ key, layer, connections: controls && [...controls.connections],
          episodes: key === EPISODES, filtered: key === EPISODES && episodes?.filtered });
      }
      view.update(enabled);
    },
    syncEpisodes() { return (panel.open || entries.get(EPISODES)?.input.checked) && episodes?.sync(); },
    syncFeeds(model, plan) {
      const entry = entries.get(FEEDS);
      return entry && (panel.open || entry.input.checked) && feeds?.sync(model, plan);
    },
    get feedPaths() {
      const entry = entries.get(FEEDS);
      return entry && visible(FEEDS, entry) ? entry.paths : null;
    },
    open() { episodes?.opened(); panel.showModal(); changed(); },
    get active() { return [...entries].some(([key, entry]) => visible(key, entry)); },
    replace(definitions, message) {
      const focused = host.ownerDocument.activeElement?.dataset.layer;
      translate = message;
      title.textContent = message("layers.title");
      panel.setAttribute("aria-label", title.textContent);
      done.textContent = message("settings.done");
      for (const button of launch.children) button.textContent = message(`layers.${button.dataset.graph}`);
      episodes?.translate(message);
      const next = new Map();
      for (const { key, layer } of definitions) {
        const input = h("input", { type: "checkbox", "data-layer": key, checked: entries.get(key)?.input.checked ?? layer.enabled ?? false });
        input.onchange = () => {
          if (session && key === EPISODES) session.autoEpisodes = false;
          changed();
        };
        const count = h("span");
        const row = h("label", {}, input, h("span", {}, layer.name), count);
        const controls = key === EPISODES ? episodes : key === FEEDS ? feeds : null;
        if (key === EPISODES || key === FEEDS) {
          row.classList.add("ccity-graph-evidence");
          controls?.el.classList.add("ccity-graph-evidence");
        }
        next.set(key, { layer, input, count, row, controls });
      }
      entries = next;
      list.replaceChildren(...[...entries.values()].flatMap(({ row, controls }) => controls ? [row, controls.el] : [row]));
      if (panel.open && focused) (entries.get(focused)?.input ?? done).focus();
      changed();
    },
    status(key) {
      const entry = entries.get(key);
      return { mounted: !!entry, visible: panel.open, open: panel.open, enabled: !!entry?.input.checked };
    },
    build(ctx, model, plan, selected, signals) {
      for (const [key, entry] of entries) {
        if (!entry.input.checked && !panel.open) continue;
        const { paths, limited } = layerPaths(entry.controls ? { connections: entry.controls.connections } : entry.layer, model, plan);
        if (key === EPISODES) entry.row.hidden = !entry.controls && !paths.length;
        if (entry.controls) entry.controls.el.hidden = !entry.input.checked;
        entry.count.textContent = `${paths.length}${limited ? "+" : ""}`;
        const tone = entry.layer.tone ?? "accent";
        entry.row.style.setProperty("--wire", hex(ctx.T[tone]));
        if (!visible(key, entry)) continue;
        entry.paths = key === FEEDS && feeds ? paths.map(p => ({ ...p, moving: feeds.get(p.from).current })) : paths;
        buildLayer(ctx, entry.paths, tone, selected, signals, key === FEEDS);
      }
    },
  };
}
