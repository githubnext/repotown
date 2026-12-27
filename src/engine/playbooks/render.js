import { craftItem, craftSlot, craftTooltip } from "../ui/craft.js";
import { CHAT_TEMPLATES, meetingDays, STARTERS } from "./manifest.js";
import { EXAMPLES } from "./examples.js";
import { OFFER } from "./townbyte.js";
import { distributionId, modelOf, projectPlaybook, specs, TILES } from "./language.js";

const insertions = {
  filter: { icon: "plus", label: "Add filter", help: "Choose a compatible filter for this query." },
  addQuery: { icon: "git-branch", label: "Add query", help: "Start with issues, pull requests or a named query." },
  addMetric: { icon: "workflow", label: "Add metric", help: "Choose the first query for a ratio of counts." },
  addRule: { icon: "book", label: "Add rule", help: "Choose the query to offer work on." },
};
const specOf = id => insertions[id] ?? specs.get(id);

export function tileTips(h, root) {
  craftTooltip(h, root, "[data-tile]", target => {
    const { label, help } = specOf(target.dataset.tile);
    return [h("strong", {}, label), h("span", {}, help)];
  });
  return root;
}

function slot(h, id, attrs, tag) {
  const spec = specOf(id);
  return craftSlot(h, craftItem(h, spec.icon, "var(--_cc-accent)"),
    { "data-tile": id, "aria-label": spec.label, "aria-description": spec.help, ...attrs }, "", tag);
}

export const tileButton = (h, id, attrs) => slot(h, id, { "data-structure": "", ...attrs }, "button");

export function renderTile(h, id, ...values) {
  return h("span", { class: "ccity-tile" },
    slot(h, id, { role: "img", tabIndex: 0 }, "span"), ...values);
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
      tile(key, `${query[key]} ${specs.get(key).parameters.unit ?? ""}`.trim())),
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
      card.append(lane(h, ref(a), "/", ref(b), "\u2192", tile("ratioOfCounts")));
    }
    if (rule) {
      const { when, action, priority, cooldownMinutes } = rule;
      if (when) card.append(lane(h, "When", tile("metric", `@${when.metric}`), tile("abovePercent", `${when.abovePercent}%`)));
      for (const [key, value] of Object.entries(rule.repair ?? {})) {
        const { label, parameters } = specs.get(key);
        card.append(lane(h, "Require", tile(key), label, h("code", {},
          parameters.op === "is" ? value ? "Yes" : "No" : `${value} ${parameters.unit}`.trim())));
      }
      const policy = action.policy ?? "adaptive";
      card.append(...[lane(h, action.meeting ? "Schedule" : "Offer", tile(action.id), "on", inline.has(action.targets) ? queryTiles(byId.get(action.targets).row.query) : ref(action.targets)),
        action.id === "repair" ? lane(h, "Repair policy", tile(policy, specs.get(policy).label)) : null,
        action.development ? lane(h, "Development order", tile("development", action.development)) : null,
        action.artifact ? lane(h, "Repair artifact", tile("artifact", action.artifact)) : null,
        action.id === "chat" ? h("p", {}, CHAT_TEMPLATES[action.template]) : null,
        action.focus?.length ? h("details", { open: expanded }, h("summary", {}, "Focus policy"),
          action.focus.map(row => lane(h, "If", tile("focusTest", row.when), tile("focusAction", row.do)))) : null,
        action.assignment ? lane(h, "Assign by", action.assignment) : null,
        action.draft ? lane(h, "Publish as", tile("draft", "Draft PR")) : null,
        action.meeting ? null : lane(h, tile("score", priority), tile("cooldownMinutes", `${cooldownMinutes} min`), action.strategy ? tile(action.strategy) : null),
        action.meeting ? h("p", {}, `${meetingDays(action.meeting)} at minute ${action.meeting.start}, ${action.meeting.minutes} min. `,
          `${action.meeting.mandatory !== false ? "Mandatory" : "Optional"}; knowledge sharing ${action.meeting.sharingPercent ?? 80}%`,
          action.id === "standup" ? " divided by team size." : ".") : weights(h, rule, expanded)].filter(Boolean));
      if (rule.townbyte && rule.townbyte !== OFFER)
        card.append(h("details", {}, h("summary", {}, "TownByte trigger"), h("pre", {}, rule.townbyte)));
    }
    el.append(card);
  }
  return tileTips(h, el);
}

export function renderGallery(h, choose) {
  const catalog = h("section", { class: "ccity-program", "data-gallery": "catalog" }, h("h3", {}, "Tile catalog"),
    TILES.map(t => h("div", { class: "ccity-tile-card" }, lane(h, renderTile(h, t.id), h("strong", {}, t.label),
      h("code", {}, [...t.inputs, t.output].join(" \u2192 "))), t.help)));
  tileTips(h, catalog);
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
