import { OCTICONS, octiconSvg } from "../octicons.js";
import { STARTERS } from "./manifest.js";
import { EXAMPLES } from "./examples.js";
import { distributionId, modelOf, projectPlaybook, specs, TILES } from "./language.js";

export function renderTile(h, id, ...contents) {
  return tileFace(h, id, h("span", {}, specs.get(id).label), ...contents);
}

export function tileFace(h, id, ...contents) {
  const spec = specs.get(id);
  const el = h("span", { class: "ccity-tile", "data-tile": id, title: spec.help });
  el.append(octiconSvg(el.ownerDocument, OCTICONS[spec.icon], "currentColor"), ...contents);
  return el;
}

export const lane = (h, ...tiles) => h("div", { class: "ccity-tile-lane" }, ...tiles);

function weights(h, rule, expanded) {
  const rows = Object.entries(modelOf(rule)).filter(([key]) => key !== "version");
  return h("details", { open: expanded }, h("summary", {}, "Statistical model"), rows.map(([key, choices]) => {
    const unit = key.endsWith("Minutes") ? " min" : key.endsWith("Hours") ? " h" : "";
    return lane(h, renderTile(h, distributionId(key)),
      choices.map(([value, weight]) => h("code", {}, `${value}${unit}: ${weight}%`)));
  }));
}

/** Read-only DOM: no game, editor, clock or simulation required. */
export function renderPlaybook(h, input, expanded = false) {
  const { nodes, byId } = projectPlaybook(input);
  const tile = (id, value = null) => renderTile(h, id, ...(value === null ? [] : [h("code", {}, value)]));
  const ref = id => tile("from", `@${id}`);
  const queryTiles = query => [
    query.from ? ref(query.from) : tile(query.kind),
    ...Object.keys(query).filter(key => key !== "from" && key !== "kind").map(key =>
      key === "state" ? tile(key) : tile(key, `${query[key]} ${specs.get(key).parameters.unit ?? ""}`.trim())),
  ];
  const inline = new Set();
  if (!expanded) for (const { row: { rule } } of nodes) {
    if (rule && byId.get(rule.action.targets).uses === 1) inline.add(rule.action.targets);
  }
  const el = h("div", { class: "ccity-program", role: "group", "aria-label": input.id });
  for (const { row: { id, query, metric, rule }, type } of nodes) {
    if (inline.has(id)) continue;
    const card = h("div", { class: "ccity-tile-card", "data-row": id }, h("strong", {}, `${type} `, h("code", {}, id)));
    if (query) card.append(lane(h, queryTiles(query)));
    if (metric) {
      const [a, b] = metric.ratioOfCounts;
      card.append(lane(h, tile("ratioOfCounts"), ref(a), "/", ref(b)));
    }
    if (rule) {
      const { when, action, priority, cooldownMinutes } = rule;
      if (when) card.append(lane(h, "When", tile("metric", `@${when.metric}`), tile("abovePercent", `${when.abovePercent}%`)));
      card.append(lane(h, tile(action.id), "on", inline.has(action.targets) ? queryTiles(byId.get(action.targets).row.query) : ref(action.targets)),
        lane(h, tile("score", priority), tile("cooldownMinutes", `${cooldownMinutes} min`), action.strategy ? tile(action.strategy) : null),
        weights(h, rule, expanded));
    }
    el.append(card);
  }
  return el;
}

export function renderGallery(h, choose) {
  const catalog = h("section", { class: "ccity-program", "data-gallery": "catalog" }, h("h3", {}, "Tile catalog"),
    TILES.map(t => h("div", { class: "ccity-tile-card" }, lane(h, renderTile(h, t.id),
      h("code", {}, [...t.inputs, t.output].join(" \u2192 "))), t.help)));
  const entries = [...STARTERS.map(manifest => ({ title: manifest.id, manifest })), ...EXAMPLES];
  const pages = [catalog, ...entries.map(({ title, manifest }) =>
    h("section", { class: "ccity-program", "data-gallery": manifest.id, hidden: true },
      lane(h, h("h3", {}, title), h("button", { type: "button", onclick: () => choose(manifest),
        "aria-label": `Use ${title}` }, "Use template")), renderPlaybook(h, manifest, true)))];
  const select = h("select", { "aria-label": "Gallery page" }, h("option", { value: "catalog" }, "Tile catalog"),
    entries.map(({ title, manifest }) => h("option", { value: manifest.id }, title)));
  select.onchange = () => { for (const page of pages) page.hidden = page.dataset.gallery !== select.value; };
  return h("div", { class: "ccity-program" }, select, pages);
}
