import { elements, svgElements } from "../../engine/modules/dom.js";
import { independence, technologyAt, verificationPanel } from "../../engine/modules/technology.js";
import { runTrial } from "../../studies.js";

const h = elements(document), svg = svgElements(document);
const fmt = n => n < 0 ? "n/a" : n.toLocaleString("en", { maximumFractionDigits: 2 });
const select = (name, choices, initial) => h("select", { "aria-label": name },
  choices.map(value => h("option", { selected: value === initial }, value)));
const layers = {
  "Repository ownership": ["campaign"],
  "Models and providers": ["model", "provider", "version", "training", "inference"],
  "Workflows and harnesses": ["workflow", "implementation", "engine", "harness", "instructions", "skills"],
  "Infrastructure": ["infrastructure", "pool", "environment", "artifact"],
  "Knowledge and evidence": ["evidence", "context", "knowledge", "policy", "rubric", "grader", "mcp", "connector"],
  "Verification independence": ["model", "evidence"],
  "Correlated failure domains": ["provider", "version", "pool", "evidence", "knowledge"],
};
function byRepo(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.repo)) groups.set(row.repo, []);
    groups.get(row.repo).push(row);
  }
  return groups;
}

function footprint(canvas, source, groups, labels) {
  const nodes = [source, ...groups.keys()].map((id, i) => ({ id,
    w: Math.max(138, (i ? labels[i - 1] : id).length * 8 + 18), h: 26 }));
  const edges = [...groups.keys()].map(target => ({ source, target }));
  const worker = new Worker(new URL("../../engine/modules/render/episode-worker.js", import.meta.url), { type: "module" });
  worker.onerror = () => { worker.terminate(); canvas.textContent = "Unable to load the graph worker."; };
  worker.onmessage = ({ data }) => {
    worker.terminate();
    if (data.error) { canvas.textContent = data.error; return; }
    const { x, y, w, h: height } = data.bbox;
    const chart = svg("svg", { viewBox: `${x - 4} ${y - 4} ${w + 8} ${height + 8}`, role: "img",
      "aria-label": `${source} supports ${labels.join(", ")}`, class: "plot", style: "max-height:390px" });
    for (const edge of data.edges) chart.append(svg("path", { d: edge.d, fill: "none", stroke: "currentColor" }));
    for (const node of data.nodes) {
      const active = node.id === source;
      chart.append(svg("rect", { x: node.x - node.w / 2, y: node.y - node.h / 2, width: node.w,
        height: node.h, rx: 5, fill: "var(--ui-inset)", stroke: active ? "var(--ui-accent)" : "var(--ui-line)" }));
      const label = svg("text", { x: node.x, y: node.y + 4, "text-anchor": "middle", fill: "var(--ui-fg)" });
      label.textContent = active ? source : labels[[...groups.keys()].indexOf(node.id)];
      chart.append(label);
    }
    canvas.replaceChildren(chart);
  };
  worker.postMessage({ technology: { directed: true, nodes, edges } });
  return () => worker.terminate();
}

export async function technologyAtlas(trial, download) {
  const layer = select("Atlas layer", Object.keys(layers), "Knowledge and evidence");
  const source = select("Technology", [], ""), month = h("input", { type: "range", min: 1,
    max: trial.steps, value: trial.steps, "aria-label": "Month" });
  const title = h("h2"), details = h("article"), chart = h("article"), comparison = h("div");
  const status = h("p", { role: "status" }), evidence = h("span");
  const width = select("Portfolio width", [1, 2, 3, 5, 10], trial.config.width ?? 10);
  const checks = ["Models", "Harnesses", "Evidence", "Infrastructure", "Memory"].map((name, i) =>
    h("input", { type: "checkbox", "aria-label": name, checked: !!(trial.config.split & (1 << i)) }));
  const govern = h("input", { type: "checkbox", "aria-label": "Security Governor" });
  const replay = h("button", { class: "primary", onclick: () => run(false) }, "Replay portfolio");
  const budget = trial.config.budget ?? 320;
  let history, observations, selected, cancel, baseline;
  function draw() {
    const time = month.valueAsNumber;
    const rows = history[time - 1], id = source.value;
    const groups = byRepo(rows.filter(r => r.ancestors.includes(id)));
    const installs = [...groups.values()].flat(), reviews = installs.filter(r => r.role.startsWith("review-"));
    const all = rows.filter(r => r.role.startsWith("review-"));
    const producers = new Map(rows.filter(r => r.role === "development").map(r => [r.repo, r]));
    const independent = reviews.map(r => independence(r, producers.get(r.repo)));
    const adoption = history.slice(0, time).map(snapshot => byRepo(snapshot.filter(r => r.ancestors.includes(id))).size);
    const changes = adoption.flatMap((n, i) => n === adoption[i - 1] ? [] : [`Month ${i + 1}: ${n}`]);
    const labels = [...groups].map(([repo, bindings]) => {
      const cases = observations.filter(r => r.month <= time && r.repo === repo);
      const panel = verificationPanel(trial.config.reviewers ?? 10);
      for (const row of cases) panel.add(row.probe);
      const value = layer.value === "Verification independence" ? fmt(panel.read().effective) :
        layer.value === "Correlated failure domains" ? cases.filter(r => r.probe.every(Boolean)).length :
          bindings.filter(r => r.role.startsWith("review-")).length;
      return `${repo} · ${value}`;
    });
    const label = layer.value === "Verification independence" ? "effective reviews to date" :
      layer.value === "Correlated failure domains" ? "unanimous misses to date (not causal attribution)" : "review seats";
    const canvas = h("div", {}, "Laying out dependencies…");
    chart.replaceChildren(h("h3", {}, `Repository · ${label}`), canvas);
    cancel?.();
    cancel = footprint(canvas, id, groups, labels);
    const criticality = [...groups.values()].reduce((s, rs) => s + rs[0].criticality, 0);
    const state = selected.states[time - 1], ref = baseline.states[time - 1];
    title.textContent = `Technology atlas · month ${time}`;
    details.replaceChildren(h("h3", {}, `${id} · transitive footprint`),
      h("h2", {}, `${reviews.length} of ${all.length} review seats`),
      h("p", {}, `${groups.size} repositories in ${new Set(installs.map(r => r.org)).size} organizations · ${criticality} business weight`),
      h("p", {}, `${installs.length} deployments across all stages · ${fmt(installs.reduce((s, r) => s + r.cost, 0))} credits to replace`),
      h("small", {}, "Review seats independent of their producer"),
      h("p", {}, ["deployment", "implementation", "evidence", "operational"]
        .map(k => `${k}: ${independent.filter(r => r[k]).length}`).join(" · ")),
      h("small", {}, "Adoption · changes in repository count"), h("p", {}, changes.join(" → ")),
      h("details", {}, h("summary", {}, "Affected repositories and stages"),
        [...groups].map(([k, rs]) => h("p", {}, k, " · ", rs.map(r => r.role).join(", ")))));
    comparison.replaceChildren(h("div", { class: "grid" }, [[trial.arm, ref], ...(selected === baseline ? [] : [[selected.arm, state]])].map(([name, row]) =>
      h("article", {}, h("h3", {}, `${name} · ${fmt(row.effective)} effective reviews`),
        `${row.delivered} delivered · ${row.displaced} deferred · ${row.loss} loss · ${fmt(row.cost)} credits`))));
  }
  function refresh() {
    const rows = history[month.valueAsNumber - 1];
    const values = new Set(rows.flatMap(row => row.ancestors));
    const current = source.value;
    source.replaceChildren(...layers[layer.value].flatMap(k => [...values].filter(v => v.startsWith(`${k}:`))
      .map(v => h("option", { selected: current === v }, v))));
    draw();
  }
  layer.onchange = month.oninput = refresh;
  source.onchange = draw;
  const controls = [width, ...checks, govern, replay];
  async function run(initial) {
    controls.forEach(c => { c.disabled = true; });
    status.textContent = "Replaying the same workload…";
    try {
      const split = checks.reduce((n, c, i) => n + Number(c.checked) * (1 << i), 0);
      const config = initial ? trial.config : { ...trial.config, policy: govern.checked ? "risk" : "standard",
        split, width: Number(width.value), reserve: Number(govern.checked) };
      selected = await runTrial({ ...trial, arm: initial ? trial.arm : govern.checked ? "Governor" : "Edited",
        config: { ...config, budget, inspectAt: trial.steps }, trajectory: true });
      if (initial) baseline = selected;
      const data = JSON.parse(selected.state.evidence);
      observations = data.observations;
      history = selected.states.map(row => technologyAt(data.events, row.month));
      status.textContent = `Showing ${selected.arm} · seed ${trial.seed} · monthly operating budget ${budget} credits.`;
      evidence.replaceChildren(download("Download timeline", `technology-${trial.seed}.json`, { config: selected.config, seed: trial.seed, ...data }));
      refresh();
    } catch (error) {
      if (initial) throw error;
      status.textContent = `Replay failed. Previous results retained. ${error.message}`;
    } finally { controls.forEach(c => { c.disabled = false; }); }
  }
  await run(true);
  return h("section", {}, h("div", { class: "heading" }, title, month, layer, source),
    h("div", { class: "grid" }, chart, details),
    h("div", { class: "heading" }, h("h2", {}, "Edit the verification portfolio"),
      h("a", { href: "?cityTime&preset=monoculture#forecast" }, "Forecast risk"), evidence),
    h("p", {}, "Choose the layers to diversify, or delegate separation and reserve capacity to the Security Governor."),
    h("div", { class: "actions" }, h("label", {}, "Width ", width),
      checks.map(input => h("label", {}, input, ` ${input.getAttribute("aria-label")}`)),
      h("label", {}, govern, " Security Governor"), replay), status, comparison);
}
