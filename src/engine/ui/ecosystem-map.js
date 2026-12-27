import { compareVersions } from "../ecosystem/resolver.js";

// Repository graph over the public observation only. Never resolve packages, run
// the simulation or inspect an unpublished version on behalf of the player.
const PAGE = 18, MAX_LINKS = 60;
const version = item => item.name + (item.version ? `@${item.version}` : "");
const list = items => items.slice(0, 4).join(", ") + (items.length > 4 ? ` +${items.length - 4}` : "");
const eventLabel = e => [`+${e.at}m`, e.repo, e.type, e.name && version(e), e.changes && list(e.changes.map(version)), e.actor].filter(Boolean).join(" · ");
const layers = {
  installed: "Installed", deployed: "Deployed", dependencies: "Declared", lag: "Update lag", open: "Update PRs",
  blocked: "Blocked", alerts: "Alerts", liveAlerts: "Live exposure", incident: "Incidents", capacity: "Maintainers",
  users: "Users", unsupported: "Unsupported", criticality: "Criticality", reverse: "Reverse dependencies",
  shared: "Shared maintainers", history: "History",
};

function status(repo, layer) {
  if (layer === "lag") return `${repo.lag} newer · ${repo.lagMinutes} min`;
  if (layer === "capacity") return `${repo.maintainers.length} maintainers · ${repo.capacity} capacity`;
  if (layer === "users") return `${repo.users} users`;
  if (layer === "open") return `${repo.open} open PRs`;
  if (layer === "alerts") return `${repo.alerts.length} alerts`;
  if (layer === "liveAlerts") return `${repo.liveAlerts?.length ?? 0} deployed alerts`;
  return repo.incident ? "Incident" : repo.blocked ? "Blocked" : repo.alerts.length ? "Alert" : repo.open ? "Update PR" : "Clear";
}

// Follow the selected graph, not repository name similarity. Deduplicate cycles.
function reach(root, direction) {
  const seen = new Set([root]);
  for (const node of seen) {
    for (const link of node.links) {
      if (direction === "downstream" && link.from === node) seen.add(link.to);
      if (direction === "upstream" && link.to === node && link.from) seen.add(link.from);
    }
  }
  return seen;
}

function graph(snapshot, layer, kind, search, cursor, anchor, direction) {
  const packages = new Map(snapshot.packages.map(p => [p.name, p]));
  const nodes = new Map(snapshot.repositories.map(repo => [repo.name, {
    repo, links: [], label: status(repo, layer), count: 0,
    hot: repo.incident || repo.blocked || repo.alerts.length > 0 || !!repo.liveAlerts?.length,
  }]));
  const links = [];
  const add = (to, dep, event = null) => {
    const pkg = packages.get(dep.name), from = nodes.get(pkg?.repo);
    const link = { from, to, dep, pkg, event };
    links.push(link);
    to.links.push(link);
    if (from && from !== to) from.links.push(link);
  };
  if (layer === "history") {
    // A prefix of the observed log, not today's lockfile projected into the past.
    for (const node of nodes.values()) { node.hot = false; node.label = "No activity"; }
    for (let i = 0; i <= cursor; i++) {
      const event = snapshot.history[i], node = nodes.get(event.repo);
      if (!node) continue;
      node.count++;
      node.label = `${node.count} · ${event.type}`;
      node.hot = ["incident", "failed", "disclosed"].includes(event.type);
      if (event.changes) for (const change of event.changes) add(node, change, event);
      else if (event.name) add(node, event, event);
    }
  } else if (layer === "shared") {
    // Never materialize the potentially quadratic clique for a busy maintainer.
    const counts = new Map();
    for (const { repo } of nodes.values()) for (const name of new Set(repo.maintainers)) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    for (const node of nodes.values()) {
      node.shared = node.repo.maintainers.filter(name => counts.get(name) > 1);
      node.label = `Shared: ${list(node.shared.map(name => `${name} (${counts.get(name)} repos)`))}`;
    }
  } else {
    const field = ["dependencies", "criticality", "reverse"].includes(layer) ? "dependencies" :
      ["deployed", "liveAlerts"].includes(layer) ? "deployed" : "installed";
    for (const node of nodes.values()) {
      for (const dep of node.repo[field]) {
        if (kind === "direct" && dep.from || kind === "transitive" && !dep.from ||
            kind === "runtime" && !dep.runtime || kind === "development" && dep.runtime ||
            layer === "unsupported" && !["abandoned", "unsupported"].includes(packages.get(dep.name)?.status)) continue;
        add(node, dep);
      }
    }
    if (layer === "reverse") for (const node of nodes.values()) {
      const dependents = new Set(node.links.filter(l => l.from === node).map(l => l.to));
      node.count = dependents.size;
      node.label = `${node.count} direct dependent${node.count === 1 ? "" : "s"}`;
    }
    if (layer === "criticality") for (const node of nodes.values()) {
      const peak = node.links.reduce((max, l) => Math.max(max, l.dep.criticality ?? 1), 0);
      node.label = `${Math.round(100 * peak)}% peak route criticality`;
    }
  }
  const match = text => text.toLowerCase().includes(search);
  const reached = direction && nodes.has(anchor) ? reach(nodes.get(anchor), direction) : null;
  const shown = [...nodes.values()].filter(({ repo, links, count, shared }) => {
    if (reached && !reached.has(nodes.get(repo.name))) return false;
    if (layer === "history" && !count && !links.length) return false;
    if (["alerts", "liveAlerts"].includes(layer) && !repo[layer]?.length ||
        ["incident", "blocked", "open"].includes(layer) && !repo[layer]) return false;
    if (layer === "shared" && !shared.length) return false;
    if ((kind || ["unsupported", "criticality"].includes(layer)) && !links.length) return false;
    return !search || match(repo.name) || links.some(l => match(version(l.dep))) ||
      layer !== "history" && repo.maintainers.some(match);
  });
  if (layer === "reverse") shown.sort((a, b) => b.count - a.count);
  return { shown, links };
}

export function createEcosystemMap(h, host) {
  const select = (label, values = {}) => h("select", { "aria-label": label },
    Object.entries(values).map(([value, text]) => h("option", { value }, text)));
  const button = (name, text, onclick) => h("button", { type: "button", "aria-label": name, title: name, onclick }, text);
  const search = h("input", { type: "search", placeholder: "Repo, package@version or maintainer", "aria-label": "Filter ecosystem" });
  const layer = select("Ecosystem layer", layers);
  const kind = select("Dependency filter", { "": "All dependencies", direct: "Direct", transitive: "Transitive", runtime: "Runtime", development: "Non-runtime" });
  const direction = select("Trace from repository", { "": "All routes", upstream: "Upstream", downstream: "Downstream" });
  const filters = h("div", { class: "ccity-ecosystem", hidden: true }, search, h("div", {}, layer, kind));
  const node = select("Repository"), edge = select("Package route");
  const previous = button("Previous repositories", "‹", () => { page--; update(); });
  const next = button("Next repositories", "›", () => { page++; update(); });
  const visit = button("Visit repository", "Visit", () => host.visit(node.value));
  const count = h("small", { role: "status" }), detail = h("p"), event = h("p");
  const slider = h("input", { type: "range", min: 0, step: 1, "aria-label": "Ecosystem event" });
  const live = button("Return to live ecosystem", "Live", () => { frozen = null; layer.value = lastLayer; update(); });
  const parent = button("Trace cause", "Cause", () => seek(cause));
  const panel = h("section", { class: "ccity-ecosystem", "aria-label": "Package inspection", hidden: true },
    count, h("div", {}, previous, node, next, visit), h("div", {}, direction, edge), detail,
    h("div", {}, slider, parent, live), event);
  for (const el of [panel, filters]) el.addEventListener("keydown", e => e.stopPropagation());
  let page = 0, pageSize = PAGE, lastLayer = "installed", frozen = null, cause = -1, lastRead = -Infinity, model, snapshot;
  let rows = [], routes = [], lines = [], focus, points = [], anchor, follow = false;
  const replaceOptions = (el, choices) => {
    if (choices.length === el.length && choices.every(([value, label], i) =>
      el.options[i].value === value && el.options[i].text === label)) return;
    const old = el.value;
    el.replaceChildren(...choices.map(([value, label]) => h("option", { value }, label)));
    if (choices.some(([value]) => value === old)) el.value = old;
  };
  function seek(index) {
    frozen ??= snapshot;
    layer.value = "history";
    slider.value = index;
    page = 0;
    follow = true;
    update();
  }
  function update() {
    if (!snapshot) return;
    const data = frozen ?? snapshot, history = layer.value === "history";
    const end = data.history.length - 1;
    slider.disabled = end < 0;
    slider.max = String(Math.max(0, end));
    if (!frozen) slider.value = String(end);
    const cursor = Math.min(end, slider.valueAsNumber), at = data.history[cursor];
    cause = at?.parent != null ? data.history.findIndex(e => e.id === at.parent) : -1;
    parent.disabled = cause < 0;
    live.disabled = !history;
    event.textContent = at ? `${frozen ? "Replay" : "Latest"} · ${eventLabel(at)}` : "No ecosystem events yet";
    slider.setAttribute("aria-valuetext", event.textContent);
    const shared = layer.value === "shared";
    direction.hidden = shared;
    kind.disabled = history || shared || ["dependencies", "reverse", "criticality"].includes(layer.value);
    const { shown, links } = graph(data, layer.value, kind.disabled ? "" : kind.value, search.value.trim().toLowerCase(), cursor, anchor, shared ? "" : direction.value);
    if (follow) page = Math.floor(shown.findIndex(row => row.repo.name === at?.repo) / pageSize);
    page = Math.max(0, Math.min(page, Math.ceil(shown.length / pageSize) - 1));
    const start = page * pageSize;
    rows = shown.slice(start, start + pageSize);
    previous.disabled = !start;
    next.disabled = start + pageSize >= shown.length;
    const scope = shared ? "shared maintainer" : direction.value ? `${direction.value} from ${anchor}` : "publisher → consumer";
    const summary = rows.length ? `${start + 1}–${start + rows.length} of ${shown.length} repos · ${scope}` : "No matching repositories";
    if (count.textContent !== summary) count.textContent = summary;
    replaceOptions(node, rows.map(({ repo, label }, i) => [repo.name, `${i + 1} ${repo.name} · ${label}`]));
    if (follow && rows.some(row => row.repo.name === at?.repo)) node.value = at.repo;
    follow = false;
    focus = rows.find(row => row.repo.name === node.value);
    const visible = new Set(rows);
    lines = links.filter(l => visible.has(l.from) && visible.has(l.to) && l.from !== l.to).slice(0, MAX_LINKS);
    if (shared) for (const [i, from] of rows.entries()) for (const to of rows.slice(i + 1)) {
      if (lines.length < MAX_LINKS && from.shared.some(name => to.shared.includes(name))) lines.push({ from, to });
    }
    visit.hidden = !focus || !host.mounted(node.value);
    node.disabled = !focus;
    routes = focus?.links ?? [];
    if (layer.value === "reverse") routes = routes.filter(l => l.from === focus);
    if (search.value) {
      const text = search.value.trim().toLowerCase();
      const matches = routes.filter(l => version(l.dep).toLowerCase().includes(text));
      if (matches.length) routes = matches;
    }
    edge.hidden = !routes.length;
    replaceOptions(edge, routes.slice(0, MAX_LINKS).map(({ dep, to, from }, i) =>
      [String(i), `${version(dep)} · ${from?.repo.name ?? "Registry"} → ${to.repo.name}`]));
    inspect();
  }
  function inspect() {
    if (!focus) { detail.textContent = ""; host.redraw(); return; }
    const route = routes[edge.selectedIndex], repo = focus.repo;
    const text = [`${repo.name} · ${focus.label}`];
    if (layer.value !== "history") {
      text.push(`${repo.open} PRs · ${repo.lag} lag · ${repo.users} users`);
      if (repo.alerts.length) text.push(`Alerts: ${list(repo.alerts)}`);
      if (repo.liveAlerts?.length) text.push(`Deployed alerts: ${list(repo.liveAlerts)}`);
      if (repo.conflicts?.length) text.push(`Blocked: ${list(repo.conflicts)}`);
      if (layer.value === "capacity") text.push(list(repo.maintainers));
    }
    if (route?.event) text.push(eventLabel(route.event));
    else if (route) {
      const { dep, to, pkg } = route;
      const versions = key => list(to.repo[key].filter(d => d.name === dep.name).map(d => d.version)) || "—";
      const range = to.repo.dependencies.find(d => d.name === dep.name)?.range;
      const latest = pkg?.versions.filter(v => !v.withdrawn && !v.version.includes("-")).sort((a, b) => compareVersions(b.version, a.version))[0];
      text.push(`${dep.name} ${range ?? ""} · ${dep.kind ?? "runtime"}${dep.from ? ` via ${dep.from}` : " direct"}`,
        `Installed ${versions("installed")} · deployed ${versions("deployed")} · latest ${latest?.version ?? "—"}`);
      if (layer.value === "criticality") text.push(`Criticality: ${Math.round(100 * (dep.criticality ?? 1))}%`);
      if (pkg?.status || latest?.deprecated) text.push([pkg?.status, latest?.deprecated && "Deprecated"].filter(Boolean).join(" · "));
      if (dep.requires?.length) text.push(`Uses ${list(dep.requires)}`);
      const prs = to.repo.prs.filter(pr => pr.packages.includes(dep.name));
      if (prs.length) text.push(list(prs.map(pr => `${pr.pull || `PR ${pr.id}`} ${pr.state}`)));
    }
    if (routes.length > MAX_LINKS) text.push(`${MAX_LINKS} of ${routes.length} routes · filter by package`);
    detail.textContent = text.join("\n");
    host.redraw();
  }
  function refresh() {
    if (!frozen && (model !== host.model() || performance.now() - lastRead >= 300)) {
      snapshot = host.ecosystem.view();
      model = host.model();
      lastRead = performance.now();
      update();
    }
  }
  function reset() { page = 0; update(); }
  search.addEventListener("input", reset);
  kind.addEventListener("change", reset);
  direction.addEventListener("change", () => { anchor = node.value; reset(); });
  layer.addEventListener("change", () => {
    frozen = null;
    if (layer.value !== "history") lastLayer = layer.value;
    reset();
  });
  node.addEventListener("change", update);
  edge.addEventListener("change", inspect);
  slider.addEventListener("input", () => seek(slider.valueAsNumber));
  return {
    filters, panel,
    zoom(inward) {
      const index = page * pageSize + Math.max(0, node.selectedIndex);
      pageSize = inward ? Math.max(4, Math.floor(pageSize / 2)) : Math.min(PAGE, Math.ceil(pageSize * 2));
      page = Math.floor(index / pageSize);
      update();
    },
    get route() { return !panel.hidden && layer.value !== "history" ? routes[edge.selectedIndex] : null; },
    show(visible) { filters.hidden = panel.hidden = !visible; },
    trace(name) { search.value = name; layer.value = lastLayer = "installed"; direction.value = kind.value = ""; frozen = null; page = 0; lastRead = -Infinity; search.focus(); },
    pick(x, y) {
      const i = points.findIndex(p => Math.hypot(p.x - x, p.y - y) <= 13);
      if (i >= 0) { node.value = rows[i].repo.name; update(); }
    },
    read() { node.focus(); },
    draw(ctx, w, height, color, network) {
      refresh();
      const active = routes[edge.selectedIndex];
      const radius = rows.length > 10 ? 9 : 11;
      const columns = Math.max(1, Math.ceil(Math.sqrt(rows.length * 1.7)));
      points = rows.map((_, i) => {
        if (rows.length > 1 && rows.length <= 10) {
          const a = Math.PI * (2 * i / rows.length - (rows.length === 2 ? 1 : 0.5));
          return { x: w / 2 + (w / 2 - 32) * Math.cos(a), y: height / 2 + (height / 2 - 21) * Math.sin(a) };
        }
        return { x: (i % columns + 0.5) * w / columns, y: (Math.floor(i / columns) + 0.5) * height / Math.ceil(rows.length / columns) };
      });
      const positions = new Map(rows.map((row, i) => [row, points[i]]));
      const line = (links, tone) => network(ctx, links.map(l => [l.from, l.to]), row => positions.get(row), () => color(tone), radius, layer.value !== "shared");
      line(lines, "idle");
      line(lines.filter(l => l.from === focus || l.to === focus), "info");
      if (active) line([active], "accent");
      const font = getComputedStyle(panel).getPropertyValue("--mono") || "monospace";
      ctx.font = `600 ${radius + 1}px ${font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const [i, row] of rows.entries()) {
        const { x, y } = points[i];
        ctx.beginPath();
        if (row.hot) ctx.rect(x - radius, y - radius, 2 * radius, 2 * radius);
        else ctx.arc(x, y, radius, 0, 2 * Math.PI);
        ctx.fillStyle = color(row.hot ? "warn" : "info");
        ctx.fill();
        ctx.fillStyle = color("ink");
        ctx.fillText(String(i + 1), x, y);
        if (rows.length <= 4) {
          const name = row.repo.name.split("/").at(-1);
          ctx.fillStyle = color("white");
          ctx.fillText(name.length > 9 ? name.slice(0, 8) + "…" : name, x, y + (y > height / 2 ? -24 : 24));
        }
        if (row === focus || row === active?.to || row === active?.from) {
          ctx.beginPath(); ctx.arc(x, y, radius + 4, 0, 2 * Math.PI);
          ctx.strokeStyle = color(row === focus ? "white" : "accent");
          ctx.lineWidth = 2; ctx.stroke();
        }
      }
      return `${count.textContent}. Squares: alerts, blocks or incidents. ${detail.textContent}`;
    },
  };
}
