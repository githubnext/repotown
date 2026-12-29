import { elements, svgElements } from "../../engine/modules/dom.js";
import panels from "./learning-surface.json" with { type: "json" };

const h = elements(document), svg = svgElements(document);
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format;
const text = (x, y, label) => {
  const el = svg("text", { x, y, fill: "var(--ui-fg)", "text-anchor": "middle" });
  el.textContent = label;
  return el;
};

export function breakEven(select, table) {
  const panel = select("Population and execution", Object.fromEntries(panels.map((p, i) =>
    [i, `${p.start} · ${p.estimand}`])), 0, update);
  const contrast = select("Economic comparison", { 0: "Learning vs none, same ownership",
    1: "Ownership vs Local, same learning" }, 0, update);
  const owner = select("Recorded ownership", Object.fromEntries(["Local", "Templates", "Reusable", "CAO", "Hybrid"]
    .map(name => [name, name])), "CAO", update);
  const out = h("div");
  function update() {
    const { months } = panels[panel.value];
    const arms = Object.keys(months[0].changes).filter(a => a.startsWith(`${owner.value} `));
    out.replaceChildren(table("Learning break-even surface", ["Policy", ...months.map(m => `Month ${m.month}`)],
      arms.map(arm => [arm.split(" ")[1], ...months.map(m => {
        const value = m.changes[arm][contrast.value];
        return h("span", { class: `heat ${value > 0 ? "gain" : value < 0 ? "loss" : ""}` },
          `${value > 0 ? "+" : ""}${number(Math.round(value))}`);
      })])));
  }
  update();
  return h("details", {}, h("summary", {}, "Recorded break-even surface · six matched enterprises"),
    h("p", {}, "Mean difference in discounted dollars, 100 repositories. Positive means higher net value. These recorded paths do not change with replay interventions."),
    h("div", { class: "actions" }, panel, owner, contrast), out);
}

export function curve(events) {
  const counts = new Map(), groups = [];
  for (const e of events) if (e.type === "resolved") {
    const key = `${e.owner}/${e.cue}`, n = counts.get(key) ?? 0;
    counts.set(key, n + 1);
    const group = groups[Math.min(5, n)] ??= { hours: 0, n: 0 };
    group.hours += e.diagnostic;
    group.n++;
  }
  if (!groups.length) return null;
  const values = groups.map(g => g.hours / g.n), max = Math.max(...values);
  return h("article", {}, h("h3", {}, "Diagnostic hours by encounter"),
    h("p", { class: "hint" }, "Completed feedback for the same person and visible symptom. Later cases can differ in difficulty."),
    groups.map(({ n }, i) => h("div", {},
      h("div", { class: "measure" }, `Encounter ${i + 1}${i === 5 ? "+" : ""} · ${n} cases`, h("b", {}, `${number(values[i])} h`)),
      h("div", { class: "track" }, h("span", { style: { width: `${100 * values[i] / max}%` } })))));
}

// Keep the complete tabular trail, but bound graph layout even on a mass rollout.
export async function propagation(container, events, lesson) {
  if (!lesson) return;
  const entries = events.filter(e => e.lesson === lesson);
  const first = entries.find(e => e.type === "published");
  const outcomes = entries.filter(e => ["contradicted", "validated", "retired"].includes(e.type));
  if (!first || !outcomes.length) return;
  const [{ default: graph }, { default: msagl }] = await Promise.all([
    import(new URL("../../engine/vendor/cracktro/graph.js", import.meta.url).href),
    import(new URL("../../engine/vendor/cracktro/msagl.js", import.meta.url).href),
  ]);
  const shown = [first, ...outcomes.slice(-8)];
  const nodes = shown.map(e => ({ id: String(e.id), w: 174, h: 58 }));
  const edges = nodes.slice(1).map(n => [nodes[0].id, n.id]);
  const layout = graph.layoutSync(msagl, { nodes, edges }, { algorithm: "layered", direction: "LR",
    routing: "none", layerSep: 90, nodeSep: 10 });
  const positions = new Map(layout.nodes.map(n => [n.id, n]));
  const source = positions.get(nodes[0].id);
  const top = Math.min(...layout.nodes.map(n => n.y)) - 32;
  const height = Math.max(...layout.nodes.map(n => n.y)) - top + 32;
  const chart = svg("svg", { width: 460, height, viewBox: `${source.x - 91} ${top} 460 ${height}`,
    role: "img", "aria-label": `Lesson ${lesson}: publication and up to eight latest outcomes` });
  for (const e of shown) {
    const { x, y } = positions.get(String(e.id));
    if (e !== first) chart.append(svg("line", { x1: source.x + 85, y1: source.y, x2: x - 85, y2: y, stroke: "var(--ui-muted)" }));
    chart.append(svg("rect", { x: x - 85, y: y - 27, width: 170, height: 54, rx: 6,
      fill: "var(--ui-inset)", stroke: e.type === "validated" ? "var(--ui-accent)" : "var(--ui-muted)" }),
    text(x, y - 4, e.type), text(x, y + 17, `Repo ${e.repo} · W${e.week}`));
  }
  container.append(h("p", { class: "hint" }, `Lesson ${lesson} · ${outcomes.length} outcomes, showing the last ${shown.length - 1}`),
    h("div", { class: "scroll" }, chart));
}
