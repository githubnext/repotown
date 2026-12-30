import { HALL, KIND_NAMES } from "../catalog.js";
import { minimumJerk } from "../cinematography.js";
import { layerLinks } from "../render/layers.js";
import { graphRenderer } from "../render/episode-graph.js";
import { hex } from "../render/style.js";
import { clamp } from "../util.js";

const TILE = 86;
const GRID_READY = 0.27, TILES_READY = 0.73;
const mix = (a, b, t) => a + (b - a) * t;

// A town-local id (including "branch") can occur on every island. An imported
// issue's owning repository can also differ from the island displaying it.
function graphData(towns, enabled, structure) {
  const items = new Map(), edges = [], halls = new Map();
  for (const town of towns) halls.set(town.model.name.toLowerCase(), `${town.slot}:${HALL}`);
  function repository(repo, origin) {
    const name = repo.toLowerCase();
    if (halls.has(name)) return halls.get(name);
    // An upstream may not be an installed island. Only its identity is known.
    const id = `repo:${name}`;
    if (!items.has(id)) items.set(id, { town: origin.town, e: { kind: "hall" }, origin, repo, label: repo, title: repo });
    return id;
  }
  for (const layer of structure) layer.count = 0;
  for (const town of towns) {
    const { model, plan, slot } = town;
    function node(id) {
      const key = `${slot}:${id}`;
      if (!items.has(key)) {
        const e = model.byId.get(id), repo = e.repo || model.name;
        const name = e.ref && e.ref !== e.label ? `${e.ref} ${e.label}` : e.label;
        const label = structure.length && id === HALL ? repo : name;
        items.set(key, { town, e, repo, label, title: `${repo} · ${KIND_NAMES[e.kind]} · ${name} · ${e.state}` });
      }
      return key;
    }
    if (structure.length) {
      for (const e of model.entities) {
        if (!plan.lots.has(e.id)) continue;
        const id = node(e.id), item = items.get(id);
        if (e.id === HALL) continue;
        for (const layer of structure) {
          const membership = layer.key === "membership";
          const repo = membership ? item.repo : e.upstream;
          if (!repo) continue;
          layer.count++;
          if (!layer.input.checked) continue;
          const hub = repository(repo, item);
          edges.push({ source: membership ? hub : id, target: membership ? id : hub,
            group: layer.key, tone: layer.tone, label: layer.label });
        }
      }
    }
    for (const { key, layer, connections, episodes, filtered } of enabled) {
      // A selected episode and collector trace belong only to the active town.
      if (!town.local && (filtered || (connections && !episodes))) continue;
      const links = !town.local && episodes ? town.readEpisodes?.()?.traits : connections;
      const { paths } = layerLinks(links ? { connections: links } : layer, model, plan);
      const labels = new Map();
      if (episodes && links) for (const { from, to, trait, label, count } of links) {
        const pair = JSON.stringify([from, to]);
        if (!labels.has(pair)) labels.set(pair, new Set());
        labels.get(pair).add(`${label || trait}${count > 1 ? ` ×${count}` : ""}`);
      }
      for (const { from, to } of paths) {
        const details = labels.get(JSON.stringify([from, to]));
        edges.push({ source: node(from), target: node(to), group: key, tone: layer.tone ?? "accent",
          label: details ? `${layer.name} · ${[...details].join(", ")}` : layer.name });
      }
    }
  }
  return { items, edges };
}

export function episodeGraph(h, panel, scene, message, leave) {
  const win = panel.ownerDocument.defaultView;
  const text = key => message(`layers.${key}`);
  const heading = h("strong");
  const button = (label, onclick, content = label) => h("button", { type: "button", title: label, "aria-label": label, onclick }, content);
  const grid = h("div", { class: "ccity-graph-grid", "aria-hidden": "true" });
  const canvas = h("canvas", { "aria-hidden": "true" });
  const renderer = graphRenderer(canvas);
  const overlay = h("div", { class: "ccity-graph-overlay" });
  const notice = h("div", { class: "ccity-graph-notice", role: "status" });
  const stage = h("div", { class: "ccity-graph-stage", tabIndex: 0, role: "group" }, grid, canvas, overlay, notice);
  const mode = h("select", { "aria-label": text("layout") },
    ...["iso", "LR", "TB", "force"].map(value => h("option", { value }, text(value))));
  const structure = ["membership", "upstream"].map(key => {
    const input = h("input", { type: "checkbox", "data-layer": key, checked: true });
    const countEl = h("span"), label = text(key);
    const row = h("label", {}, input, h("span", {}, label), countEl);
    input.onchange = update;
    return { key, input, row, countEl, label, tone: key === "membership" ? "idle" : "info", count: 0 };
  });
  const exit = button(text("town"), () => back());
  const caption = h("div", { class: "ccity-graph-caption", role: "status" });
  const previous = button(text("previous"), () => focus(step - 1), "←");
  const next = button(text("next"), () => focus(step + 1), "→");
  const show = button(text("showTile"), () => back(items.get(selected)));
  const tour = h("span");
  const options = h("div", { class: "ccity-graph-options" },
    h("div", {}, heading, exit), h("label", {}, text("layout"), mode),
    h("div", {}, previous, tour, next, show), caption);
  function switchGraph() {
    heading.textContent = text(panel.dataset.graph);
    stage.setAttribute("aria-label", `${heading.textContent}. ${text("graphHelp")}`);
    if (panel.dataset.graph === "towngraph") options.append(...structure.map(layer => layer.row));
  }
  function reframe() {
    if (!layout || closing) return;
    if (morphing) camera = fittedCamera();
    else fit(false);
  }
  const observer = new win.ResizeObserver(reframe);
  let layout, worker, busy = false, queued = false, key, pending, items = new Map(), edges = [], step = -1, selected;
  let camera, picture, frame, gesture, morphing = false, closing = false;
  const pointers = new Map();

  function describe() {
    const edge = edges[step], item = items.get(selected);
    previous.disabled = step < 0;
    next.disabled = step + 1 >= edges.length;
    show.hidden = !item || !!item.origin;
    tour.textContent = edge ? `${step + 1} / ${edges.length}` : text("tour");
    const description = edge ? `${items.get(edge.source).label} → ${items.get(edge.target).label} · ${edge.label}` :
      item?.title ?? text("graphSize").replace("{nodes}", items.size).replace("{edges}", edges.length);
    if (caption.textContent !== description) {
      caption.textContent = description;
      if (layout) scene.announce(`${heading.textContent} · ${description}`);
    }
    for (const [id, { el }] of items) {
      el.setAttribute("aria-pressed", String(id === selected));
      el.classList.toggle("source", edge?.source === id);
    }
  }

  function fittedCamera() {
    const box = layout.stops[step]?.frame ?? layout.bbox;
    const { available: w, center, top, bottom } = scene.space();
    const h = stage.clientHeight - top - bottom;
    const margin = step < 0 && layout.clusters.length > 1 ? Math.min(56, w * 0.06) : 20;
    const k = Math.max(0.01, Math.min((w - 2 * margin) / box.w, (h - 40) / box.h, step < 0 ? 1.5 : 2));
    return { k, x: center - (box.x + box.w / 2) * k, y: top + h / 2 - (box.y + box.h / 2) * k };
  }
  function fit(animate = true) {
    const start = camera, target = fittedCamera();
    move(animate ? 480 : 0, time => {
      camera = blend(start, target, minimumJerk(time));
      paint();
    });
  }
  function focus(index = -1, id = null) {
    if (!layout || closing) return;
    step = index;
    selected = id ?? layout.stops[step]?.select[0] ?? selected;
    const item = items.get(selected);
    if (item?.town.local && !item.origin) scene.select(item.e.id);
    describe();
    if (morphing) {
      if (!id) camera = fittedCamera();
      return;
    }
    if (id) paint();
    else fit();
  }
  function zoom(factor, x = stage.clientWidth / 2, y = stage.clientHeight / 2) {
    if (!layout || closing) return;
    if (!morphing) win.cancelAnimationFrame(frame);
    const k = clamp(camera.k * factor, 0.01, 4);
    camera = { k, x: x + (camera.x - x) * k / camera.k, y: y + (camera.y - y) * k / camera.k };
    if (!morphing) paint();
  }
  function blend(a, b, t) {
    return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), k: mix(a.k, b.k, t) };
  }
  function move(duration, draw) {
    win.cancelAnimationFrame(frame);
    if (!duration || scene.reducedMotion()) { draw(1); return; }
    const start = win.performance.now();
    function tick(now) {
      const t = clamp((now - start) / duration, 0, 1);
      if (t < 1) frame = win.requestAnimationFrame(tick);
      draw(t);
    }
    tick(start);
  }

  // Pick the equivalent grid origin nearest the center. Otherwise a distant
  // camera pan can send dozens of rows rushing past during a layout change.
  function gridCamera(x, y, k) {
    const size = Math.max(16, TILE * k);
    return { x: x + Math.round((stage.clientWidth / 2 - x) / size) * size,
      y: y + Math.round((stage.clientHeight - 2 * y) / size) * size / 2, k: size / TILE };
  }
  function graphPose() {
    const { x, y, k } = camera;
    const positions = new Map(), titles = new Map();
    for (const n of layout.nodes) {
      positions.set(n.id, { x: x + n.x * k, y: y + (n.y + 4) * k, size: TILE * k });
    }
    for (const c of layout.clusters) {
      titles.set(c.id, { x: x + (c.x + c.w / 2) * k, y: y + c.y * k, width: Math.max(Math.min(138, k * 400), c.w * k) });
    }
    return { positions, titles, grid: gridCamera(x, y, k), ground: 1, spread: layout.mode === "iso" ? 1 : 0, labels: 1,
      routes: { camera, geometry: layout.geometry, edges, focus: step, progress: 1 } };
  }
  function townPose() {
    const project = scene.projectLots();
    const positions = new Map();
    for (const [id, item] of items) {
      const p = project(item.origin ?? item);
      positions.set(id, { ...p, size: item.origin ? 0 : p.size });
    }
    const town = items.values().next().value.town;
    const hall = project({ town, e: town.model.byId.get(HALL) });
    return { positions, titles: new Map(), grid: gridCamera(hall.x, hall.y, hall.size / TILE),
      ground: 0, spread: 0, labels: 0, routes: { camera, progress: 0 } };
  }
  function paint(pose = graphPose()) {
    picture = pose;
    const { positions, titles, ground, spread, labels, routes, grid: { x, y, k } } = pose;
    const w = stage.clientWidth, h = stage.clientHeight;
    stage.style.setProperty("--graph-opacity", String(ground));
    canvas.style.opacity = String(Math.min(1, 2 * ground));
    const size = TILE * k;
    grid.style.backgroundSize = `${size}px ${size / 2}px`;
    grid.style.backgroundPosition = `${x}px ${y}px`;
    // A 2:1 diamond reaches the farthest corners at this radius.
    const r = (w / 2 + h) * spread;
    grid.style.clipPath = spread === 1 ? "none" :
      `polygon(50% ${h / 2 - r / 2}px,${w / 2 + r}px 50%,50% ${h / 2 + r / 2}px,${w / 2 - r}px 50%)`;
    grid.style.opacity = String((0.48 - 0.24 * labels) * Math.min(1, 4 * spread));
    overlay.classList.toggle("compact", k < 0.5);
    overlay.style.opacity = String(labels);
    overlay.inert = labels === 0;
    for (const n of layout.nodes) {
      const p = positions.get(n.id), scale = p.size / TILE;
      const style = items.get(n.id).el.style;
      style.transform = `translate(${p.x}px,${p.y - 4 * scale}px) translate(-50%,-50%)`;
      style.width = `${n.w * scale}px`; style.height = `${n.h * scale}px`;
      style.fontSize = `${clamp(14 * scale, 10, 18)}px`;
    }
    for (const c of layout.clusters) {
      const title = titles.get(c.id);
      c.el.hidden = !title;
      if (!title) continue;
      c.el.style.transform = `translate(${title.x}px,${title.y}px) translateX(-50%)`;
      c.el.style.width = `${title.width}px`;
    }
    renderer.draw(w, h, positions, routes);
  }
  function morph(returning, tile = null) {
    const start = picture, from = returning || !start ? townPose() : start;
    // Reverse from the displayed frame, skipping phases that haven't begun.
    let end = 1;
    if (returning && !start.routes.progress) end = start.ground < 1 ? GRID_READY : TILES_READY;
    const duration = returning ? 900 * end : start ? 960 : 1400;
    morphing = true;
    move(duration, time => {
      if (time === 1) {
        morphing = false;
        if (returning) leave(tile);
        else paint();
        return;
      }
      // Unfold the paving, move the houses, then trace the bundled routes.
      const t = returning ? (1 - time) * end : time;
      const extend = minimumJerk(t / GRID_READY);
      const travel = minimumJerk((t - GRID_READY) / (TILES_READY - GRID_READY));
      const trace = clamp((t - TILES_READY) / (1 - TILES_READY), 0, 1);
      const to = returning ? start : graphPose();
      const positions = new Map();
      for (const [id, b] of to.positions) {
        const a = from.positions.get(id) ?? { ...b, size: 0 };
        positions.set(id, { x: mix(a.x, b.x, travel), y: mix(a.y, b.y, travel), size: mix(a.size, b.size, travel) });
      }
      const spread = mix(mix(from.spread, to.ground, extend), to.spread, trace);
      const routes = extend < 1 ? { ...from.routes, progress: from.routes.progress * (1 - extend) } :
        { ...to.routes, progress: to.routes.progress * trace };
      paint({ positions, routes, spread, grid: blend(from.grid, to.grid, travel), titles: travel < 0.5 ? from.titles : to.titles,
        ground: mix(from.ground, to.ground, extend),
        labels: from.labels * (1 - extend) + to.labels * minimumJerk((t - 0.6) / 0.22) });
    });
  }
  function back(tile = null) {
    if (closing) return;
    closing = true;
    panel.close();
    worker?.terminate();
    if (layout) morph(true, tile);
    else leave(tile);
  }
  function clear() {
    win.cancelAnimationFrame(frame);
    layout = picture = null; items.clear(); edges = []; morphing = false;
    selected = null; step = -1;
    canvas.hidden = true;
    grid.style.opacity = "0";
    overlay.replaceChildren();
    stage.style.setProperty("--graph-opacity", "1");
    describe();
  }
  function failed(error) {
    worker?.terminate();
    worker = null;
    busy = queued = false;
    clear();
    notice.textContent = `${text("graphError")} ${error}`;
  }

  function refresh(data) {
    const old = items;
    items = data.items; edges = data.edges;
    for (const [id, item] of old) if (!items.has(id)) item.el.remove();
    for (const [id, item] of items) {
      item.el = old.get(id)?.el ?? h("button", { type: "button", "data-tile": id, onclick: event => {
        const tile = items.get(id);
        if (!tile.origin && tile.town.local) scene.activate(tile.e.id, event);
        else focus(-1, id);
      } }, h("span"));
      item.el.title = item.title;
      item.el.setAttribute("aria-label", item.title);
      // Like Buildings and picker rows: Enter keeps its edit action, Alt+Enter inspects without opening the editor.
      const local = !item.origin && item.town.local;
      if (local) item.el.setAttribute("aria-keyshortcuts", "Alt+Enter");
      else item.el.removeAttribute("aria-keyshortcuts");
      item.el.onkeydown = local ? event => {
        if (event.key !== "Enter" || !event.altKey || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        scene.inspect(item.e.id);
      } : null;
      item.el.firstChild.textContent = item.label;
      if (!item.el.parentNode) overlay.append(item.el);
    }
    renderer.sync(items, items.values().next().value.town.T);
    describe();
  }
  function ready(result, { mode, rotation, townGraph }, incremental) {
    const edge = edges[step];
    if (!layout) selected = localTile(pending.items, scene.selected());
    step = edge ? pending.edges.findIndex(e => e.source === edge.source && e.target === edge.target && e.group === edge.group) : -1;
    if ((edge && step < 0) || !pending.items.has(selected)) selected = null;
    if (layout) for (const c of layout.clusters) c.el.remove();
    layout = { ...result, mode, rotation, townGraph };
    refresh(pending);
    for (const c of layout.clusters) c.el = h("div", { class: "ccity-graph-repo" }, h("strong", {}, c.label));
    overlay.prepend(...layout.clusters.map(c => c.el));
    canvas.hidden = false;
    notice.textContent = result.warning ? text("unbundled") : "";
    if (result.warning) console.warn("RepoTown graph bundling:", result.warning);
    if (incremental) {
      if (!morphing) paint();
    } else {
      camera = fittedCamera();
      morph(false);
    }
  }
  function update() {
    if (closing) return;
    // Coalesce ticks while routing, rather than starving a busy worker by
    // terminating it every time the simulation changes.
    if (busy) { queued = true; return; }
    try {
      const towns = scene.towns();
      const townGraph = panel.dataset.graph === "towngraph", structural = townGraph ? structure : [];
      pending = graphData(towns, enabled, structural);
      for (const layer of structural) {
        layer.countEl.textContent = String(layer.count);
        layer.row.style.setProperty("--wire", hex(towns[0].T[layer.tone]));
      }
      const nodes = [...pending.items].map(([id, { repo }]) => ({ id, repo }));
      const links = pending.edges.map(({ source, target, group }) => ({ source, target, group }));
      const input = { nodes, edges: links, mode: mode.value, townGraph, rotation: towns[0].rotation };
      const signature = JSON.stringify(input);
      if (signature === key) {
        if (layout) { refresh(pending); if (!morphing) paint(); }
        return;
      }
      key = signature;
      if (!nodes.length) { clear(); notice.textContent = text("graphEmpty"); return; }
      const fixed = new Map();
      if (layout?.townGraph === townGraph && layout.mode === input.mode && layout.rotation === input.rotation) {
        for (const { id, x, y } of layout.nodes) {
          if (items.get(id).repo === pending.items.get(id)?.repo) fixed.set(id, { x, y });
        }
      }
      if (!fixed.size) notice.textContent = text("layoutBusy");
      const current = worker ??= new win.Worker(new URL("../render/episode-worker.js", import.meta.url), { type: "module" });
      busy = true;
      current.onerror = event => {
        event.preventDefault();
        if (worker === current && !closing) failed(event.message);
      };
      current.onmessage = ({ data }) => {
        if (worker !== current || closing) return;
        busy = false;
        if (townGraph !== (panel.dataset.graph === "towngraph")) {
          if (queued) { queued = false; update(); }
          return;
        }
        if (data.error) { failed(data.error); return; }
        try {
          ready(data, input, fixed.size > 0);
          if (queued) { queued = false; update(); }
        } catch (err) { failed(err); }
      };
      current.postMessage({ ...input, fixed });
    } catch (err) { failed(err); }
  }

  function localTile(entries, id) {
    if (id) for (const [key, item] of entries) if (item.town.local && item.e.id === id) return key;
    return null;
  }
  stage.onwheel = event => {
    event.preventDefault();
    const rect = stage.getBoundingClientRect();
    zoom(Math.exp(-event.deltaY * 0.002), event.clientX - rect.left, event.clientY - rect.top);
  };
  stage.onpointerdown = event => {
    if (!layout || closing || event.button || (event.pointerType !== "touch" && event.target.closest("button"))) return;
    if (!morphing) win.cancelAnimationFrame(frame);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size > 1) {
      for (const id of pointers.keys()) if (!stage.hasPointerCapture(id)) stage.setPointerCapture(id);
    } else if (!event.target.closest("button")) stage.setPointerCapture(event.pointerId);
    rebaseGesture();
  };
  function rebaseGesture() {
    const points = [...pointers.values()];
    if (!points.length) { gesture = null; return; }
    const [a, b] = points;
    gesture = { center: b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a,
      distance: b ? Math.hypot(b.x - a.x, b.y - a.y) : 0 };
  }
  stage.onpointermove = event => {
    if (!pointers.has(event.pointerId) || !layout || closing) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const [a, b] = pointers.values();
    const center = b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a;
    const distance = b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
    if (!b && !stage.hasPointerCapture(event.pointerId) &&
      Math.hypot(center.x - gesture.center.x, center.y - gesture.center.y) < 4) return;
    for (const id of pointers.keys()) if (!stage.hasPointerCapture(id)) stage.setPointerCapture(id);
    if (b && gesture.distance > 0) {
      const rect = stage.getBoundingClientRect();
      zoom(distance / gesture.distance, gesture.center.x - rect.left, gesture.center.y - rect.top);
    }
    camera = { ...camera, x: camera.x + center.x - gesture.center.x, y: camera.y + center.y - gesture.center.y };
    gesture = { center, distance };
    if (!morphing) paint();
  };
  function endPointer(event) {
    if (pointers.delete(event.pointerId)) rebaseGesture();
  }
  stage.onpointerup = endPointer;
  stage.onpointercancel = endPointer;
  stage.onlostpointercapture = event => { if (event.target === stage) endPointer(event); };
  stage.onkeydown = event => {
    if (event.key === "ArrowRight" && !next.disabled) next.click();
    else if (event.key === "ArrowLeft" && !previous.disabled) previous.click();
    else if (event.key === "Home") focus();
    else return;
    event.stopPropagation();
    event.preventDefault();
  };
  canvas.addEventListener("webglcontextlost", () => { if (!closing) failed("WebGL context lost"); });
  panel.querySelector("form").after(options);
  const unmount = scene.mount(stage);
  observer.observe(stage);
  switchGraph();
  describe();
  let enabled = [];
  mode.onchange = update;
  return {
    stage, back, zoom, reframe, switchGraph, fit: () => focus(),
    position(id) {
      const p = picture?.positions.get(localTile(items, id));
      return p && { x: p.x, y: p.y - 4 * p.size / TILE };
    },
    locate(id) {
      const key = localTile(items, id);
      if (!key || !layout || closing) return false;
      focus(-1, key);
      const node = layout.nodes.find(n => n.id === key);
      const start = camera, k = Math.max(1, camera.k);
      const spot = scene.clearSpot();
      const target = { k, x: spot.x - node.x * k, y: spot.y - node.y * k };
      if (morphing) camera = target;
      else move(480, t => { camera = blend(start, target, minimumJerk(t)); paint(); });
      return true;
    },
    update(layers) { enabled = layers; update(); },
    destroy() {
      closing = true;
      worker?.terminate();
      observer.disconnect();
      win.cancelAnimationFrame(frame);
      renderer.destroy();
      options.remove();
      unmount();
    },
  };
}
