// Cracktro exposes padding and separation. Tune the remaining MSAGL settings on
// the fresh routing graph, without changing the vendored module or other layouts.
const bundled = msagl => ({
  ...msagl,
  routeEdges(graph, edges, token) {
    const routing = graph.layoutSettings.commonSettings.edgeRoutingSettings;
    routing.PolylinePadding = 2;
    routing.RouteMultiEdgesAsBundles = true;
    Object.assign(routing.bundlingSettings, {
      InkImportance: 0.1, MaxHubRadius: 18, MinHubRadius: 2,
      UseCubicBezierSegmentsInsideOfHubs: true, HighestQuality: edges.length < 400,
    });
    msagl.routeEdges(graph, edges, token);
  },
});

// MSAGL's full layout repacks even disconnected components. Start its incremental
// solver at the displayed centers instead, with zero mobility for settled nodes.
function extend(G, msagl, graph, settings, fixed, fits = null, axis = null) {
  const placed = [], added = [];
  for (const n of graph.nodes) {
    const point = fixed.get(n.id);
    if (point) placed.push(Object.assign(n, point));
    else added.push(n);
  }
  if (!added.length) return placed;
  const box = G.bounds(placed, []), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const seeds = new Map(placed.map(n => [n.id, n]));
  for (const [i, n] of added.entries()) {
    // Continue the selected layer direction from a known endpoint.
    const link = axis && graph.edges.find(e => e.source === n.id && seeds.has(e.target) || e.target === n.id && seeds.has(e.source));
    if (link) {
      const forward = link.target === n.id, base = seeds.get(forward ? link.source : link.target);
      const step = forward ? 1 : -1;
      seeds.set(n.id, { x: base.x + step * axis.x, y: base.y + step * axis.y });
      continue;
    }
    const angle = (placed.length + i) * Math.PI * (3 - Math.sqrt(5));
    seeds.set(n.id, { x: cx + Math.cos(angle) * (n.w + settings.nodeSep),
      y: cy + Math.sin(angle) * (n.h + settings.nodeSep) });
  }
  const incremental = {
    ...msagl,
    layoutGeomGraph(g, token) {
      for (const n of g.shallowNodes) {
        const { x, y } = seeds.get(n.id);
        n.center = new msagl.Point(x, -y);
      }
      g.pumpTheBoxToTheGraphWithMargins();
      const s = g.layoutSettings;
      Object.assign(s, { InitialStepSize: axis ? 0.025 : 0.2, Friction: 0.2, GravityConstant: 0, MaxIterations: 12, MinorIterations: 1 });
      s.InitializeLayout(g, s.MaxConstraintLevel);
      for (const n of s.algorithm.nodes) if (fixed.has(n.geomNode.id)) n.stayWeight = Infinity;
      do { s.IncrementalRun(token, g); } while (!s.IsDone);
    },
  };
  const result = G.layoutSync(incremental, graph, { ...settings, algorithm: "force" });
  for (const n of result.nodes) if (!fixed.has(n.id)) {
    placed.push(freeLot(n, placed, fits));
  }
  return placed;
}

const overlaps = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 16 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + 16;
const distance = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

// MSAGL's final overlap removal would move pinned nodes too. Try the spring
// target, then adjacent lots in distance order, preferring room inside the repo.
function freeLot(n, occupied, fits = null) {
  const clear = p => !occupied.some(b => overlaps(p, b));
  const closest = clear(n) ? n : null;
  if (closest && (!fits || fits(n, occupied))) return n;
  const sites = [];
  for (const b of occupied) for (const sign of [-1, 1]) {
    const x = b.x + sign * ((b.w + n.w) / 2 + 20), y = b.y + sign * ((b.h + n.h) / 2 + 20);
    sites.push({ ...n, x }, { ...n, y }, { ...n, x, y: b.y }, { ...n, x: b.x, y });
  }
  sites.sort((a, b) => distance(a, n) - distance(b, n));
  let fallback = closest;
  for (const site of sites) if (clear(site)) {
    fallback ??= site;
    if (!fits || fits(site, occupied)) return site;
  }
  // A completely surrounded repo may itself have to shift to make room.
  return fallback;
}

function repoBox(G, nodes) {
  const { x, y, w, h } = G.bounds(nodes, []);
  // The title strip takes 44 units above the tiles, with 24 below.
  return { x: x + w / 2, y: y + h / 2 - 10, w: Math.max(w + 48, 200), h: h + 68 };
}

// If a landlocked repo has to grow into a neighbor, compare moving either
// box by the total displacement of its tiles.
function separateRepos(anchors, repos) {
  const move = box => freeLot(box, [...anchors.values()].filter(b => b !== box));
  for (const [id, box] of anchors) {
    const conflicts = [...anchors].filter(([key, b]) => key !== id && overlaps(box, b));
    if (!conflicts.length) continue;
    const moved = move(box);
    if (conflicts.length === 1) {
      const [[key, other]] = conflicts;
      const aside = move(other);
      if (distance(aside, other) * repos.get(key).nodes.length < distance(moved, box) * repos.get(id).nodes.length) {
        anchors.set(key, aside);
        continue;
      }
    }
    anchors.set(id, moved);
  }
}

function arrange(G, msagl, { nodes, edges, mode, townGraph, rotation, fixed }) {
  const iso = mode === "iso";
  const settings = { algorithm: mode === "force" || iso && townGraph ? "force" : "layered", direction: mode === "TB" ? "TB" : "LR",
    routing: "none", nodeSep: iso ? 72 : 36, layerSep: 76 };
  function project(x, y) {
    for (let i = 0; i < rotation; i++) [x, y] = [-y, x];
    return iso ? { x: (x - y) * Math.SQRT1_2, y: (x + y) * Math.SQRT1_2 / 2 } : { x, y };
  }
  const step = 112 + settings.layerSep;
  const axis = settings.algorithm === "force" ? null : mode === "TB" ? project(0, step) : project(step, 0);
  const repos = new Map(), owner = new Map(), between = new Map();
  for (const { id, repo } of nodes) {
    const key = repo.toLowerCase();
    if (!repos.has(key)) repos.set(key, { id: key, label: repo, nodes: [], edges: [] });
    const subgraph = repos.get(key);
    subgraph.nodes.push({ id, w: 112, h: 112 });
    owner.set(id, subgraph);
  }
  for (const edge of edges) {
    const a = owner.get(edge.source), b = owner.get(edge.target);
    if (a === b) a.edges.push(edge);
    else between.set(JSON.stringify([a.id, b.id]), [a.id, b.id]);
  }
  // Place each repository independently, then lay out its enclosing rectangle.
  // This reserves the title strip even for singleton and disconnected islands.
  const boxes = [], anchors = new Map();
  for (const repo of repos.values()) {
    const kept = repo.nodes.filter(n => fixed.has(n.id)).map(n => ({ ...n, ...fixed.get(n.id) }));
    if (kept.length) anchors.set(repo.id, repoBox(G, kept));
  }
  for (const repo of repos.values()) {
    if (anchors.has(repo.id)) {
      const others = [...anchors.values()].filter(box => box !== anchors.get(repo.id));
      const fits = (n, placed) => {
        const box = repoBox(G, [...placed, n]);
        return !others.some(b => overlaps(box, b));
      };
      repo.nodes = extend(G, msagl, repo, settings, fixed, others.length ? fits : null, axis);
      repo.box = repoBox(G, repo.nodes);
      anchors.set(repo.id, repo.box);
    } else {
      repo.nodes = G.layoutSync(msagl, repo, settings).nodes;
      // Rotate in town space before projecting and routing around the buildings.
      for (const n of repo.nodes) Object.assign(n, project(n.x, n.y));
      repo.box = repoBox(G, repo.nodes);
    }
    boxes.push({ id: repo.id, label: repo.label, w: repo.box.w, h: repo.box.h });
  }
  separateRepos(anchors, repos);
  const outer = { nodes: boxes, edges: [...between.values()] };
  const groups = anchors.size ? extend(G, msagl, outer, settings, anchors) : G.layoutSync(msagl, outer, settings).nodes;
  const placed = [], clusters = [];
  for (const { id, label, x, y, w, h } of groups) {
    const { nodes, box } = repos.get(id);
    clusters.push({ id, label, x: x - w / 2, y: y - h / 2, w, h });
    const dx = x - box.x, dy = y - box.y;
    for (const n of nodes) placed.push({ id: n.id, w: 104, h: 64, shape: "diamond",
      x: n.x + dx - 52, y: n.y + dy - 32 });
  }
  // Route across repository boundaries in one pass, including parallel enabled layers.
  const graph = { nodes: placed, edges, directed: true };
  const options = { fixedShapes: true, edgePadding: 6, edgeSeparation: 4, arrowLength: 13, simplify: 0.25 };
  let layout, warning;
  try {
    layout = G.routeFixedSync(bundled(msagl), graph, { ...options, routing: "bundled" });
  } catch (err) {
    // The constrained triangulation can fail on collinear obstacles. Keep every arrow.
    warning = String(err);
    layout = G.routeFixedSync(msagl, graph, { ...options, routing: "spline" });
  }
  // Route to the paving, but frame the whole building and its label on tours.
  for (const n of layout.nodes) n.w = n.h = 112;
  const bbox = G.bounds(layout.nodes, layout.edges, clusters);
  const stops = edges.length ? G.tourSync(msagl, { ...layout, format: G.FORMAT, version: G.FORMAT_VERSION, bbox },
    edges.map(({ source, target }) => ({ nodes: [source, target], select: [target] }))).stops : [];
  return { nodes: layout.nodes, clusters, bbox, stops, geometry: G.edgeGeometry(layout), warning };
}

self.onmessage = async ({ data }) => {
  try {
    // Install the message handler before awaiting imports: the first request can arrive during module evaluation.
    const [{ default: G }, { default: msagl }] = await Promise.all([
      import(new URL("../../vendor/cracktro/graph.js", import.meta.url).href),
      import(new URL("../../vendor/cracktro/msagl.js", import.meta.url).href),
    ]);
    if (data.technology) {
      const { nodes, edges, bbox } = G.layoutSync(msagl, data.technology,
        { algorithm: "layered", direction: "LR", routing: "spline", layerSep: 70, nodeSep: 8 });
      self.postMessage({ nodes, edges, bbox });
      return;
    }
    const result = arrange(G, msagl, data);
    self.postMessage(result, { transfer: Object.values(result.geometry).map(array => array.buffer) });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
