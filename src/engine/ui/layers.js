import { buildLayer, layerPaths } from "../render/layers.js";
import { hex } from "../render/style.js";

export function createCityLayers(h, host, changed) {
  const title = h("strong");
  const list = h("div");
  const done = h("button", { type: "submit" });
  const panel = h("dialog", { class: "ccity-layers", closedby: "any" },
    h("form", { method: "dialog" }, title, done), list);
  host.append(panel);
  let entries = new Map();
  return {
    panel,
    open() { panel.showModal(); changed(); },
    get active() { return [...entries.values()].some(entry => entry.input.checked); },
    replace(definitions, message) {
      const focused = host.ownerDocument.activeElement?.dataset.layer;
      title.textContent = message("layers.title");
      panel.setAttribute("aria-label", title.textContent);
      done.textContent = message("settings.done");
      const next = new Map();
      for (const { key, layer } of definitions) {
        const input = h("input", { type: "checkbox", "data-layer": key, checked: entries.get(key)?.input.checked ?? layer.enabled ?? false });
        input.onchange = changed;
        const count = h("span");
        const row = h("label", {}, input, h("span", {}, layer.name), count);
        const connections = h("ul");
        const details = h("details", {}, h("summary", {}, message("layers.connections").replace("{name}", () => layer.name)), connections);
        next.set(key, { layer, input, count, row, details, connections });
      }
      entries = next;
      list.replaceChildren(...[...entries.values()].flatMap(entry => [entry.row, entry.details]));
      if (panel.open && focused) (entries.get(focused)?.input ?? done).focus();
      changed();
    },
    status(key) {
      const entry = entries.get(key);
      return { mounted: !!entry, visible: panel.open, open: panel.open, enabled: !!entry?.input.checked };
    },
    build(ctx, model, plan, selected, signals) {
      for (const entry of entries.values()) {
        if (!entry.input.checked && !panel.open) continue;
        const { paths, limited } = layerPaths(entry.layer, model, plan);
        entry.count.textContent = `${paths.length}${limited ? "+" : ""}`;
        entry.details.hidden = !paths.length;
        if (panel.open) entry.connections.replaceChildren(...paths.map(({ from, to }) =>
          h("li", {}, `${model.byId.get(from).label} → ${model.byId.get(to).label}`)));
        const tone = entry.layer.tone ?? "accent";
        entry.row.style.setProperty("--wire", hex(ctx.T[tone]));
        if (entry.input.checked) buildLayer(ctx, paths, tone, selected, signals);
      }
    },
  };
}
