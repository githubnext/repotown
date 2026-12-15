import { buildLayer, layerPaths } from "../render/layers.js";
import { hex } from "../render/style.js";

const EPISODES = "repotown.hud:layers.episodes";

function episodeControls(h, read, changed) {
  const filter = h("select", { hidden: true });
  const status = h("div", { role: "status" });
  const el = h("div", { class: "ccity-episodes" }, filter, status);
  let report, message, connections = [];
  const edgeKey = e => e.source == null ? JSON.stringify([e.from, e.to, e.trait, e.label]) : `${e.source}:${e.target}`;
  function select() {
    const selected = filter.selectedIndex - 1;
    connections = !report ? [] : selected < 0 ? report.traits : report.episodes[selected];
  }
  function refresh() {
    filter.hidden = !report || report.episodes.length < 2;
    status.textContent = "";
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
    translate(fn) { message = fn; refresh(); },
    sync() {
      const next = read();
      if (next === report) return false;
      report = next;
      refresh();
      return true;
    },
    get connections() { return connections; },
  };
}

export function createCityLayers(h, host, changed, readEpisodes) {
  const title = h("strong");
  const list = h("div");
  const done = h("button", { type: "submit" });
  const panel = h("dialog", { class: "ccity-layers", closedby: "any" },
    h("form", { method: "dialog" }, title, done), list);
  host.append(panel);
  let entries = new Map();
  const episodes = readEpisodes && episodeControls(h, readEpisodes, changed);
  return {
    panel,
    syncEpisodes() { return (panel.open || entries.get(EPISODES)?.input.checked) && episodes?.sync(); },
    open() { panel.showModal(); changed(); },
    get active() { return [...entries.values()].some(entry => entry.input.checked); },
    replace(definitions, message) {
      const focused = host.ownerDocument.activeElement?.dataset.layer;
      title.textContent = message("layers.title");
      panel.setAttribute("aria-label", title.textContent);
      done.textContent = message("settings.done");
      episodes?.translate(message);
      const next = new Map();
      for (const { key, layer } of definitions) {
        const input = h("input", { type: "checkbox", "data-layer": key, checked: entries.get(key)?.input.checked ?? layer.enabled ?? false });
        input.onchange = changed;
        const count = h("span");
        const row = h("label", {}, input, h("span", {}, layer.name), count);
        const controls = key === EPISODES ? episodes : null;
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
        if (key === EPISODES) {
          entry.row.hidden = !entry.controls && !paths.length;
          if (entry.controls) entry.controls.el.hidden = !entry.input.checked;
        }
        entry.count.textContent = `${paths.length}${limited ? "+" : ""}`;
        const tone = entry.layer.tone ?? "accent";
        entry.row.style.setProperty("--wire", hex(ctx.T[tone]));
        if (entry.input.checked) buildLayer(ctx, paths, tone, selected, signals);
      }
    },
  };
}
