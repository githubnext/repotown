import manifest from "./delivery.json" with { type: "json" };
import { STOCK_FIELDS } from "../minimap.js";

export const DELIVERY = `${manifest.id}:flow`;
const lists = ["items", "runs", "groups", "rows"];
const text = value => value == null || value === "" ? "—" : String(value);
const seconds = value => value == null ? "—" : `${value} s`;

export function deliveryManifest(message) {
  const data = structuredClone(manifest), t = key => message(`delivery.${key}`);
  for (const { layer, view, point } of data.contributes) {
    if (layer) Object.assign(layer, { name: t("blocked"), hint: t("mapHint"), empty: t("mapEmpty") });
    if (point !== "dashboards") continue;
    view.title = t("title");
    for (const panel of view.panels) {
      panel.title = t(panel.id);
      for (const column of panel.options?.columns ?? []) column.label = t(column.name);
    }
  }
  return data;
}

// Bound viewer history to one opening gauge set and two observed maxima.
// On a seek backwards none of the later observations belong to the cut.
export function observeDelivery(previous, sample) {
  if (!sample) return null;
  const { serial, at, stock, items, runs, rows } = sample;
  if (!previous || at < previous.at || serial < previous.serial) {
    const first = rows[0]?.seq === 1 ? rows[0].before : null;
    previous = { opening: first ?? stock, partial: !first && serial > 1, items: null, runs: null };
  }
  const next = { ...previous, serial, at };
  function wait(list, id, value) {
    if (next[list] == null || next[list].value < value) next[list] = { id, value };
  }
  for (const item of items) if (item.opened != null && item.waits?.length) wait("items", item.id, at - item.opened);
  for (const run of runs) wait("runs", run.target, (run.start ?? at) - run.queuedAt);
  return next;
}

const css = `
.ccity-dashboard.ccity-delivery{background:var(--_cc-bg);overflow-wrap:anywhere}
.ccity-dashboard.ccity-delivery:not([data-collapsed]){width:min(410px,calc(100% - 20px))}
.ccity-delivery .ccity-dashboard-toggle{font:700 16px var(--display,var(--sans,system-ui));color:inherit;letter-spacing:normal;text-transform:none}
.ccity-delivery select{min-width:0;font:12px var(--sans,system-ui);background:var(--_cc-bg);color:inherit;border:1px solid var(--_cc-line);border-radius:6px;min-height:28px}
.ccity-delivery .ccity-dashboard-filters label{min-width:0;flex:1 1 96px;color:inherit;letter-spacing:normal;text-transform:none}
.ccity-delivery .ccity-dashboard-filters label:has(select){flex-basis:42%}
.ccity-delivery .ccity-dashboard-filters[hidden],.ccity-delivery .ccity-dashboard-filters label[hidden]{display:none}
.ccity-delivery p{margin:0 0 6px}
.ccity-delivery .ccity-dashboard-table :is(th,td){white-space:normal;vertical-align:top}
.ccity-delivery-list{display:grid;gap:5px;max-height:42vh;overflow:auto;overscroll-behavior:contain;padding:4px}
.ccity-delivery-list :is(button,article){min-width:0;white-space:normal;overflow-wrap:anywhere;text-align:start;font:inherit;line-height:1.5}
.ccity-delivery-list article{border:1px dashed var(--_cc-line);padding:5px 10px;border-radius:8px}
.ccity-delivery-list button[aria-pressed=true]{border-inline-start:4px solid var(--_cc-accent)}
.ccity-delivery-list :is(strong,span){display:block}
.ccity-delivery-list strong{font:700 13px/1.5 var(--sans,system-ui)}
.ccity-delivery-list .ccity-delivery-head{font:11px/1.5 var(--mono,monospace);color:var(--_cc-muted)}
.ccity-delivery-list :is(td,th){white-space:normal;padding:3px}
.ccity-delivery-list tbody th{position:static}
.ccity-delivery-list h3{margin-top:6px}
@media(forced-colors:active){.ccity-dashboard.ccity-delivery{background:Canvas}.ccity-delivery-list button[aria-pressed=true]{border-color:Highlight}}
`;

export function deliveryPanel({ h, doc, host }) {
  const { world, message, selected, focus, model, history } = host;
  const t = key => message(`delivery.${key}`);
  const choose = (name, values) => h("select", { "data-filter": name }, values.map(value => h("option", { value }, t(value))));
  const filter = name => h("input", { type: "text", "data-filter": name, maxLength: 128 });
  const view = choose("view", [...lists, "debrief"]), sort = choose("sort", ["oldest", "newest", "target", "position"]);
  const stage = filter("stage"), actor = filter("actor"), pr = filter("pr");
  const controls = h("div", { class: "ccity-dashboard-filters" },
    [view, sort, stage, actor, pr].map(input => h("label", {}, t(input.dataset.filter), input)));
  const summary = h("p"), warning = h("p"), last = h("button", { type: "button", hidden: true });
  const list = h("div", { class: "ccity-delivery-list", role: "region" });
  const el = h("section", { "aria-label": t("title") }, h("style", {}, css), h("p", {}, t("hint")), summary, warning, controls, last, list);

  function table(labels, rows) {
    const cell = (tag, scope, value) => h(tag, scope ? { scope } : {}, text(value));
    return h("table", {}, h("thead", {}, h("tr", {}, labels.map(label => cell("th", "col", label)))),
      h("tbody", {}, rows.map(([label, ...values]) => h("tr", {}, cell("th", "row", label), values.map(value => cell("td", null, value))))));
  }
  function debrief(sample) {
    const { opening, partial, items, runs } = history();
    const entries = (source, prefix = "") => Object.entries(source).flatMap(([key, value]) => {
      const label = `${prefix}${key}`;
      return value && typeof value === "object" ? entries(value, `${label} · `) : [h("div", {}, `${label}: ${text(value)}`)];
    });
    const longest = (key, wait) => h("div", {}, `${t(key)}: ${wait ? `${text(wait.id)} · ${seconds(wait.value)}` : "—"}`);
    const remaining = sample.limits.fillDeadline;
    return [h("h3", {}, t("longest")), longest("items", items), longest("runs", runs),
      table([t("capacity"), t(partial ? "first" : "opening"), t("final")],
        STOCK_FIELDS.map(key => [t(key), opening[key], sample.stock[key]])),
      h("h3", {}, t("limits")), ...entries(sample.limits),
      ...(remaining == null ? [] : [h("div", {}, info("fill", seconds(Math.max(0, remaining - sample.at))))]),
      h("h3", {}, t("counter")), ...entries(sample.totals)];
  }
  const info = (key, value) => `${t(key)}: ${text(value)}`;
  const line = (...parts) => h("span", {}, parts.filter(Boolean).join(" · "));
  function decision(row, firstSeq) {
    const { gate, cause, reset, before, delta } = row;
    const counts = gate?.numerator != null ? `${gate.numerator}/${text(gate.denominator)}` : null;
    const changes = STOCK_FIELDS.flatMap(key => {
      const old = before[key], change = delta[key] ?? 0;
      if (reset ? old === reset[key] : !change) return [];
      return [`${t(key)}: ${text(old)} / ${reset ? "—" : change > 0 ? `+${change}` : change} / ${text(reset ? reset[key] : old + change)}`];
    });
    const parts = Object.entries(row.parts ?? {}).filter(([, value]) => value != null && typeof value !== "object")
      .map(([name, value]) => `${name}: ${text(value)}`);
    return [line(`#${row.seq}`, row.kind, row.outcome, info("actor", row.actor), info("rule", row.rule)),
      line(info("reason", gate?.reason ?? parts.join(", ")), gate?.metric, counts, gate?.abovePercent != null && `> ${gate.abovePercent}%`),
      cause != null ? line(info("cause", cause < firstSeq ? t("earlier") : `#${cause}`)) : null,
      changes.length ? line(`${t("before")} / ${t("change")} / ${t("after")}`, ...changes) : line(t("unchanged"))];
  }
  function renderRow({ row, target, item, time, seq, position, key }, sample) {
    const live = model().byId.get(target);
    const repo = row.repo || item?.repo || live?.repo || model().name;
    const head = row.head ?? (view.value === "rows" ? null : item?.head);
    const label = [repo, live?.ref || target, seconds(time)].filter(Boolean).join(" · ");
    const parts = [h("strong", {}, label)];
    if (head != null) parts.push(h("span", { class: "ccity-delivery-head" }, info("head", head)));
    if (view.value === "rows") parts.push(...decision(row, sample.firstSeq));
    else {
      parts.push(line(info("age", time == null ? null : seconds(sample.at - time)), position && info("position", position)));
      if (view.value === "items") {
        const waits = row.waits.filter(wait => wait !== row.stage);
        parts.push(line(info("stage", row.stage), info("route", row.route), info("actor", row.owner)),
          line(info("checks", row.checks), info("votes", `${text(row.votes)} / ${text(row.humanGoal)}`)),
          line(info("reason", row.reason), waits.length && info("waits", waits.join(", "))));
      }
      if (view.value === "runs") parts.push(line(`#${seq}`, row.kind, info("start", seconds(row.start)), info("due", seconds(row.due))));
      if (view.value === "groups") parts.push(line(`#${row.id}`, row.phase, info("due", seconds(row.expires))));
    }
    if (!live) return h("article", { "data-key": key }, parts, target ? line(t("historical")) : null);
    const button = h("button", { type: "button", "data-target": target, "data-key": key, "aria-pressed": String(target === selected()) }, parts);
    button.onclick = () => { if (model().byId.has(target)) focus(target); };
    return button;
  }
  function refresh(reveal = false) {
    const sample = world.pipeline;
    if (!sample) {
      summary.textContent = t("unavailable");
      controls.hidden = last.hidden = warning.hidden = true;
      list.replaceChildren();
      return;
    }
    controls.hidden = false;
    const { stock, limits } = sample;
    summary.textContent = [seconds(sample.at), sample.productionAt != null && `${message("airport.health")}: ${sample.productionAt} h`,
      info("open", stock.open), info("ciRunning", stock.ciRunning), info("slots", limits.slots),
      info("ciQueued", stock.ciQueued), info("humanSeats", stock.humanSeats)].filter(Boolean).join(" · ");
    const omitted = lists.filter(key => sample.omitted?.[key]).map(key => info(key, sample.omitted[key]));
    warning.textContent = [sample.limited && info("omitted", omitted.join(", ")), sample.evicted && info("evicted", sample.evicted),
      world.pipelineGap && info("gap", world.pipelineGap)].filter(Boolean).join(" · ");
    warning.hidden = !warning.textContent;
    const kind = view.value;
    list.setAttribute("aria-label", t(kind));
    for (const input of [stage, actor, pr, sort]) input.parentElement.hidden = kind === "debrief";
    const latest = selected() && sample.rows.findLast(row => row.target === selected());
    last.hidden = !latest;
    if (latest) {
      last.textContent = `${t("last")} · ${latest.target} · #${latest.seq} ${latest.outcome}`;
      last.onclick = () => {
        view.value = "rows";
        pr.value = latest.target;
        stage.value = actor.value = "";
        refresh();
        const row = list.querySelector(`[data-key="rows:${latest.seq}"]`);
        row?.focus();
      };
    }
    const byId = new Map(sample.items.map(item => [item.id, item]));
    if (kind === "debrief") {
      if (reveal && byId.has(selected())) { view.value = "items"; refresh(true); }
      else list.replaceChildren(...debrief(sample));
      return;
    }
    const rows = sample[kind].map(row => {
      const target = kind === "items" ? row.id : kind === "groups" ? row.tail : row.target;
      const item = byId.get(target);
      const seq = row.seq ?? row.serial ?? row.id;
      const time = row.opened ?? row.queuedAt ?? row.sentAt ?? row.at;
      return { row, target, item, seq, time, key: `${kind}:${seq}`, position: row.position ?? (kind !== "rows" ? item?.position : null),
        stage: row.stage ?? row.phase ?? row.outcome ?? (row.start == null ? "queued" : "running"),
        actor: kind === "rows" ? row.actor : item?.owner, ref: model().byId.get(target)?.ref };
    });
    const matches = (value, input) => String(value ?? "").toLowerCase().includes(input.value.trim().toLowerCase());
    const visible = rows.filter(entry => matches(entry.stage, stage) && matches(entry.actor, actor) &&
      (matches(entry.target, pr) || matches(entry.ref, pr)));
    if (reveal && byId.has(selected()) && !visible.some(entry => entry.target === selected())) {
      view.value = "items";
      pr.value = stage.value = actor.value = "";
      refresh(true);
      return;
    }
    visible.sort((a, b) => {
      const byTime = (a.time ?? Infinity) - (b.time ?? Infinity);
      const order = sort.value === "position" ? (a.position ?? Infinity) - (b.position ?? Infinity) :
        sort.value === "target" ? 0 : sort.value === "newest" ? -byTime : byTime;
      return order || text(a.target).localeCompare(text(b.target), "en") || a.seq - b.seq;
    });
    const focused = list.contains(doc.activeElement) && doc.activeElement.dataset.key;
    list.replaceChildren(...visible.map(entry => renderRow(entry, sample)));
    if (!visible.length) list.append(h("p", {}, message("picker.empty")));
    if (focused) ([...list.children].find(el => el.dataset.key === focused) ?? view).focus({ preventScroll: true });
    if (reveal) list.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  }
  controls.addEventListener("input", () => { list.scrollTop = 0; refresh(); });
  refresh(true);
  return { el, refresh };
}
