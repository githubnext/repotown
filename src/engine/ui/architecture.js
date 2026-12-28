import { svgElements } from "../dom.js";

// One neighbourhood, shared by the street plan and the matrix. Never lay out
// the full graph or allocate its square, even when every building is connected.
const PAGE = 6;
const LAYERS = {
  structural: "Structural dependencies", behavioral: "Runtime interactions", evolution: "Historical co-change",
  principal: "Technical debt", knowledge: "Ownership and knowledge", boundaries: "Architectural boundaries",
  cycles: "Cyclic dependencies", coverage: "Test coverage", touches: "Change hotspots",
};
const IMPACT = {
  intended: "Intended", predicted: "Predicted", discovered: "New dependencies", required: "Required downstream adaptations",
  adapted: "Adapted", tests: "Tests", reviewers: "Reviewers", missed: "Missed adaptations", escaped: "Escaped at merge",
};
const percent = n => n == null ? "Unknown" : `${Math.round(n * 100)}%`;
const district = c => c.district || c.region || c.domain || "Unassigned";
const list = ids => ids?.length ? ids.join(", ") : "Unknown";
const short = (ids, max = 2, format = id => id) => ids.slice(0, max).map(format).join(", ") + (ids.length > max ? ` +${ids.length - max}` : "");
const numberOf = (count, name) => `${count} ${name}${count === 1 ? "" : "s"}`;

function neighbourhood(view, layer, districts) {
  const sites = new Map(), byId = new Map(), cycles = new Map();
  view.cycles.forEach((group, i) => group.forEach(id => cycles.set(id, i)));
  for (const c of view.components) {
    const name = districts ? district(c) : c.id;
    if (!sites.has(name)) sites.set(name, { name, members: [], customers: new Set(), routes: [], out: new Map(), tags: new Set() });
    const site = sites.get(name);
    site.members.push(c);
    byId.set(c.id, site);
  }
  for (const key of Object.keys(IMPACT)) {
    if (key !== "reviewers") for (const id of view.impact?.[key] ?? []) byId.get(id)?.tags.add(key);
  }
  for (const edge of view.structural) {
    const provider = byId.get(edge.to);
    if (!provider || !byId.has(edge.from)) continue;
    provider.customers.add(edge.from);
    if (edge.shared) provider.utility = true;
  }
  const history = layer === "evolution", runtime = layer === "behavioral", pairs = new Set();
  const edges = history ? view.evolution.toSorted((a, b) => b.count - a.count) : runtime ? view.behavioral : view.structural;
  for (const e of edges) {
    const a = byId.get(e.from), b = byId.get(e.to);
    if (!a || !b) continue;
    if (history) {
      // Use the larger count when a one-way import gains a reciprocal index.
      const pair = JSON.stringify([e.from, e.to].sort());
      if (pairs.has(pair)) continue;
      pairs.add(pair);
    }
    const bridge = e.kind === "interface";
    if (layer === "boundaries" && !bridge && !e.private && district(a.members[0]) === district(b.members[0])) continue;
    if (layer === "cycles" && (!cycles.has(e.from) || cycles.get(e.from) !== cycles.get(e.to))) continue;
    const kind = history ? numberOf(e.count, "co-change") : runtime ? `${e.kind} · ${percent(e.probability)}` :
      [bridge ? "Interface bridge" : e.kind, e.shared && "shared", e.private && "private"].filter(Boolean).join(" · ");
    const description = `${e.from} ${history ? "↔" : "→"} ${e.to} · ${kind}`;
    a.routes.push(description);
    if (a !== b) b.routes.push(description);
    function connect(from, to) {
      const road = from.out.get(to) ?? { count: 0, bridge: false, routes: [] };
      road.count += history ? e.count : 1;
      road.bridge ||= bridge;
      road.routes.push(description);
      from.out.set(to, road);
    }
    connect(a, b);
    if (history && a !== b) connect(b, a);
  }
  const ordered = [...sites.values()].sort((a, b) => Number(b.tags.has("intended")) - Number(a.tags.has("intended")) ||
    Number(!!b.tags.size) - Number(!!a.tags.size));
  return { ordered, cycles };
}

function siteType(site) {
  const c = site.members[0];
  return c.retired != null ? "Abandoned" : c.migrating ? "Construction" :
    site.utility ? "Utility" : "Building";
}

function reading(site, layer, cycles, actor) {
  const c = site.members[0];
  switch (layer) {
    case "principal": return c.principal == null ? "Unknown" : `${c.principal} min debt`;
    case "coverage": return percent(c.coverage);
    case "knowledge": return [actor && percent(c.knowledge), c.owners?.[0] ?? "Unassigned"].filter(Boolean).join(" · ");
    case "touches": return c.touches == null ? "Unknown" : numberOf(c.touches, "change");
    case "cycles": return cycles.has(c.id) ? `Cycle ${cycles.get(c.id) + 1}` : "No visible cycle";
    case "boundaries": return district(c);
    case "behavioral": return numberOf(site.routes.length, "interaction");
    case "evolution": return numberOf(site.routes.length, "pair");
    default: return site.tags.size ? IMPACT[site.tags.values().next().value] : district(c);
  }
}

function building(svg, site, districts) {
  const art = svg("svg", { viewBox: "0 0 48 44", "aria-hidden": true, fill: "none", stroke: "currentColor", "stroke-width": 1.6 });
  const type = siteType(site);
  const tower = (x, y, floors) => {
    const g = svg("g", { transform: `translate(${x} ${y})` });
    const top = -8 - 4 * floors;
    g.append(svg("path", { d: `M-12 0v${top}l12 -6 12 6V0L0 6Z`, fill: "var(--_cc-bg)" }),
      svg("path", { d: `M-12 ${top}l12 6 12 -6V0L0 6v${top}`, fill: "currentColor", "fill-opacity": .35 }));
    for (let i = 1; i <= floors; i++) g.append(svg("path", { d: `M-9 ${-4 * i}l6 3` }));
    art.append(g);
  };
  if (districts) { tower(14, 26, 2); tower(32, 31, 3); tower(20, 36, 1); }
  else {
    tower(24, 34, Math.min(4, site.members[0].capabilities?.length || 1));
    const sign = { Utility: "M28 1l-9 11h7l-4 9 10-12h-7Z", Construction: "M5 34V4h35v9M5 14L18 4", Abandoned: "M10 14l28 26M38 14L10 40" };
    if (sign[type]) art.append(svg("path", { d: sign[type], "stroke-width": 2.5 }));
  }
  return art;
}

function streets(svg, sites, points, layer) {
  const plan = svg("svg", { viewBox: "0 0 500 300", preserveAspectRatio: "none", "aria-hidden": true, fill: "none", stroke: "currentColor" });
  const paving = Array.from({ length: 12 }, (_, i) => `M0 ${i * 50 - 250}l500 250M500 ${i * 50 - 250}l-500 250`);
  plan.append(svg("path", { d: paving.join(""), "stroke-opacity": .12 }));
  sites.forEach((a, i) => sites.forEach((b, j) => {
    if (i >= j) return;
    const forward = a.out.get(b), back = b.out.get(a);
    if (!forward && !back) return;
    const [x, y] = points[i], [u, v] = points[j], dx = u - x, dy = v - y, r = Math.hypot(dx, dy) / 2;
    const bridge = forward?.bridge || back?.bridge;
    const g = svg("g", { transform: `translate(${x + dx / 2} ${y + dy / 2}) rotate(${Math.atan2(dy, dx) * 180 / Math.PI})`,
      "stroke-width": 2, class: bridge ? "bridge" : "road" });
    g.append(svg("path", { d: `M${-r} 0H${r}`, "stroke-dasharray": layer === "behavioral" ? "6 3" : layer === "evolution" ? "2 3" : "none" }));
    if (bridge) g.append(svg("path", { d: "M-12 5V0Q0 -19 12 0V5" }));
    if (layer !== "evolution") {
      if (forward) g.append(svg("path", { d: "M14 -4l6 4 -6 4" }));
      if (back) g.append(svg("path", { d: "M-14 -4l-6 4 6 4" }));
    }
    plan.append(g);
  }));
  return plan;
}

function mapAndMatrix({ h, svg, sites, layer, districts, cycles, zoom, detail, actor, selected, onSelect }) {
  if (!sites.length) { detail.replaceChildren(); return []; }
  const points = sites.map((_, i) => {
    const angle = 2 * Math.PI * i / sites.length - (sites.length === 2 ? 0 : Math.PI / 2);
    return [250 + (sites.length === 1 ? 0 : 172 * Math.cos(angle)), 132 + (sites.length === 1 ? 0 : 92 * Math.sin(angle))];
  });
  const map = h("div", { class: "ccity-arch-map" }, streets(svg, sites, points, layer));
  const header = h("tr", {}, h("th", { scope: "col" }, layer === "evolution" ? "Pair" : "From → To"));
  const rows = h("tbody");
  const buttons = [];
  const select = site => {
    onSelect(site.name);
    for (const [s, button] of buttons) button.setAttribute("aria-pressed", String(s === site));
    const c = site.members[0];
    const notes = districts ? list(site.members.map(m => m.id)) : [
      `${district(c)} district`, c.kind, c.region && `Region: ${c.region}`, siteType(site), c.size != null && `Size: ${c.size}`,
      c.migrating && "Migration", c.retired != null && `Retired at r${c.retired}`,
      site.customers.size >= 3 && `Busy intersection · ${site.customers.size} consumers`,
      c.capabilities?.length && `Floors: ${list(c.capabilities)}`, c.team && `Team: ${c.team}`,
      `Owners: ${list(c.owners)}`, c.reviewers?.length && `Reviewers: ${list(c.reviewers)}`,
      actor && `Knowledge (${actor}): ${percent(c.knowledge)}`, `Test coverage: ${percent(c.coverage)}`, `Docs: ${percent(c.documentation)}`,
      c.principal != null && `Debt: ${c.principal} min`, c.touches != null && numberOf(c.touches, "change"),
      c.modified != null && `Last modified: r${c.modified}`,
    ].filter(Boolean).join(" · ");
    detail.replaceChildren(h("strong", {}, site.name), " · ", notes,
      h("div", {}, site.routes.length ? site.routes.join("\n") : "No visible routes on this layer."));
  };
  sites.forEach((site, i) => {
    const label = `${i + 1} · ${site.name}`, [x, y] = points[i];
    const metric = districts ? numberOf(site.members.length, "building") : reading(site, layer, cycles, actor);
    const onclick = () => districts ? zoom(site.name) : select(site);
    const title = [label, districts ? "Zoom to buildings" : siteType(site), metric,
      site.customers.size >= 3 && "Busy intersection"].filter(Boolean).join(" · ");
    const attrs = { type: "button", onclick, title, "aria-label": title };
    const lot = h("button", { ...attrs, class: "ccity-arch-lot", style: { left: `${x / 5}%`, top: `${y / 3}%`, "--delay": `${i * 90}ms` } },
      building(svg, site, districts), h("span", {}, label), h("small", {}, metric));
    if (site.tags.has("predicted")) lot.dataset.predicted = "";
    if (site.tags.has("intended")) lot.dataset.intended = "";
    if (site.customers.size >= 3) lot.dataset.busy = "";
    const row = h("button", attrs, label);
    buttons.push([site, lot], [site, row]);
    map.append(lot);
    header.append(h("th", { scope: "col", title: site.name, "aria-label": label }, i + 1));
    rows.append(h("tr", {}, h("th", { scope: "row" }, row), sites.map(other => {
      const road = site.out.get(other);
      if (!road) return h("td", {}, site === other ? "—" : "");
      const title = short(road.routes);
      return h("td", { title, "aria-label": `${road.count} · ${title}`, class: "linked" }, road.count);
    })));
  });
  select(sites.find(s => s.name === selected) ?? sites[0]);
  return [h("section", {}, h("h4", {}, districts ? "Districts" : "Buildings"), map),
    h("section", {}, h("h4", {}, "Design Structure Matrix"),
      h("div", { class: "ccity-arch-grid" }, h("table", { "aria-label": "Design Structure Matrix" }, h("thead", {}, header), rows)),
      h("small", {}, layer === "evolution" ? "Shared changes per pair." : layer === "behavioral" ? "Rows interact with columns." :
        "Rows depend on columns. Arches mark interfaces. Double borders mark busy intersections."))];
}

// Read a new projection on inspection, explicit refresh or perspective change.
// Paging and zoom never ask the simulation for another graph.
export function architectureInspector(h, octicon, board, item, signals = null) {
  let view = board?.architecture?.(item.id);
  if (!view) return null;
  const launch = h("button", { type: "button", "data-control": "architecture.open", "aria-haspopup": "dialog" });
  const entry = h("div", { class: "ccity-arch" }, launch);
  const svg = svgElements(entry.ownerDocument);
  const select = (name, values) => h("select", { "aria-label": name },
    Object.entries(values).map(([value, label]) => h("option", { value }, label)));
  const actor = select("Architecture perspective", { "": signals ? "On-call perspective" : "Actual architecture" });
  const layer = select("Architecture layer", LAYERS);
  const zoom = select("Architecture zoom", { buildings: "All buildings", districts: "Districts" });
  const status = h("span", { role: "status" });
  const impact = h("section", { class: "ccity-arch-impact", "aria-label": "Change impact" });
  const panels = h("div", { class: "ccity-arch-panels" });
  const detail = h("section", { class: "ccity-arch-detail", "aria-label": "Inspection", "aria-live": "polite" });
  let page = 0, selected = signals?.selected;
  const button = (text, onclick) => h("button", { type: "button", onclick }, text);
  const prev = button("Previous", () => { page--; render(); });
  const next = button("Next", () => { page++; render(); });
  const close = button("Close", () => dialog.close());
  const title = item.kind === "deployment" ? "Production" : `${item.kind === "issue" ? "Issue" : "PR"} ${item.ref || item.id}`;
  const dialog = h("dialog", { class: "ccity-arch-dialog", "aria-label": `Architecture · ${title}`, closedby: "any",
    onkeydown(e) {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); dialog.close(); }
    } },
    h("div", { class: "ccity-arch-tools" }, h("h3", {}, "Architecture"), h("span", {}, `${title} · ${item.label}`), close),
    h("div", { class: "ccity-arch-tools" }, actor, layer, zoom, button("Refresh", read)),
    impact, panels, h("div", { class: "ccity-arch-tools" }, status, prev, next), detail);
  function summarize() {
    const change = view.impact;
    launch.replaceChildren(octicon("stack", "currentColor"), h("strong", {}, actor.value ? `Architecture · Known to ${actor.value}` : "Architecture"),
      h("span", {}, change?.intended.length ? `Intended: ${short(change.intended)}` : numberOf(view.components.length, "component")),
      ...(change?.predicted.length ? [h("span", { "data-predicted": "" }, `Predicted: ${short(change.predicted)}`)] : []),
      ...(change?.missed.length ? [`Missed: ${short(change.missed)}`] : []), octicon("arrow-right", "currentColor"));
  }
  function render(drill = false) {
    const focused = entry.ownerDocument.activeElement;
    const refocus = drill || panels.contains(focused);
    const districts = zoom.value === "districts";
    const { ordered, cycles } = neighbourhood(view, layer.value, districts);
    const visible = zoom.value.startsWith("district:") ? ordered.filter(s => district(s.members[0]) === zoom.value.slice(9)) : ordered;
    if (signals?.selected) {
      page = Math.max(0, Math.floor(visible.findIndex(s => s.name === signals.selected) / PAGE));
      signals.selected = null;
    }
    const start = page * PAGE, sites = visible.slice(start, start + PAGE);
    prev.disabled = !page;
    next.disabled = start + PAGE >= visible.length;
    prev.hidden = next.hidden = visible.length <= PAGE;
    const count = sites.length ? `${start + 1}–${start + sites.length} of ${numberOf(visible.length, districts ? "district" : "building")}` : "No visible components";
    status.textContent = `Revision ${view.revision} · ${count}${view.truncated ? " · Partial view" : ""}`;
    panels.replaceChildren(...mapAndMatrix({ h, svg, sites, layer: layer.value, districts, cycles, detail, actor: actor.value,
      selected, onSelect(name) { selected = name; }, zoom(name) {
        zoom.value = `district:${name}`;
        page = 0;
        render(true);
      } }));
    if (signals && !districts && sites.length) panels.append(button("Inspect service signals", () => {
      dialog.close();
      entry.closest("dialog")?.close();
      signals.open(selected);
    }));
    if (refocus) (panels.querySelector('.ccity-arch-lot[aria-pressed="true"]') ?? actor).focus({ preventScroll: true });
    if (focused === next && next.disabled) prev.focus();
    if (focused === prev && prev.disabled) next.focus();
  }
  function read() {
    const id = actor.value;
    // A developer can leave while the player is reading. Never fall back to
    // the unredacted projection for a missing observer.
    view = id && board.roster && !board.roster().includes(id) ? null : board.architecture(item.id, id || undefined);
    const previous = zoom.value;
    zoom.length = 2;
    layer.disabled = zoom.disabled = !view;
    if (!view) {
      launch.textContent = "Architecture unavailable";
      status.textContent = "This perspective is unavailable. Choose another or refresh.";
      prev.hidden = next.hidden = true;
      impact.replaceChildren();
      panels.replaceChildren();
      detail.replaceChildren();
      return;
    }
    actor.length = 1;
    for (const person of view.actors) actor.append(h("option", { value: person }, `Known to ${person}`));
    actor.value = id;
    summarize();
    for (const name of new Set(view.components.map(district))) zoom.append(h("option", { value: `district:${name}` }, `${name} district`));
    if ([...zoom.options].some(o => o.value === previous)) zoom.value = previous;
    const change = view.impact;
    impact.replaceChildren(...Object.entries(IMPACT).filter(([key]) => change?.[key]?.length).map(([key, label]) =>
      h("span", { "data-impact": key }, h("strong", {},
        key === "tests" ? octicon("beaker", "currentColor") : key === "reviewers" ? octicon("person", "currentColor") : null, label),
      " ", short(change[key], 8))));
    if (change?.causes.length) impact.append(h("span", {}, h("strong", {}, "Impact paths"), " ",
      short(change.causes, 4, e => `${e.from} → ${e.to} (${e.kind})`)));
    for (const [label, sources] of [["Found in checks or review", ["test", "review"]], ["Missed after deployment", ["production"]]]) {
      const findings = change?.detections?.filter(d => sources.includes(d.source));
      if (findings?.length) impact.append(h("span", {}, h("strong", {}, label), " ", short(findings, 8, d => d.component)));
    }
    if (change?.cost && Object.values(change.cost).some(Boolean)) impact.append(h("span", {}, h("strong", {}, "Effort (min)"), " ",
      Object.entries(change.cost).map(([kind, minutes]) => `${kind} ${Math.round(Number(minutes))}`).join(", ")));
    page = 0;
    render();
  }
  summarize();
  actor.onchange = read;
  layer.onchange = () => render();
  zoom.onchange = () => { page = 0; render(); };
  launch.onclick = () => {
    entry.append(dialog);
    read();
    dialog.showModal();
  };
  dialog.onclose = () => {
    if (dialog.open) return;
    dialog.remove();
    launch.focus({ preventScroll: true });
  };
  return entry;
}
