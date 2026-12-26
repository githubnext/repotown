import { elements } from "./engine/modules/dom.js";
import town from "./engine/city.js";
import { runTrial } from "./studies.js";
import { benchmarkGrader, benchmarks } from "./optimization-benchmarks.js";
import { design, optimize } from "./optimization.js";

const h = elements(document);
const format = new Intl.NumberFormat("en", { maximumSignificantDigits: 4 }).format;
const panelNames = { development: "Development", validation: "Validation", heldOut: "Held out" };
const interval = ci => ci ? ci.map(format).join(" to ") : "Not estimable";

function table(label, headers, rows) {
  return h("div", { class: "scroll" }, h("table", { "aria-label": label },
    h("thead", {}, h("tr", {}, headers.map(text => h("th", { scope: "col" }, text)))),
    h("tbody", {}, rows.map(row => h("tr", {}, row.map(text => h("td", {}, text)))))));
}

function plot(label, data, trajectory = false) {
  const svg = (tag, attributes, ...children) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, value] of Object.entries(attributes)) node.setAttribute(k, value);
    node.append(...children);
    return node;
  };
  const scale = (values, start, end) => {
    const lo = Math.min(...values), hi = Math.max(...values);
    return { lo, hi, at: n => lo === hi ? (start + end) / 2 : start + (end - start) * (n - lo) / (hi - lo) };
  };
  const x = scale(data.map(d => d.x), 75, 396), y = scale(data.map(d => d.y), 150, 18);
  const text = (x, y, n, anchor = "end") => svg("text", { x, y, fill: "currentColor", "text-anchor": anchor }, format(n));
  const chart = svg("svg", { viewBox: "0 0 440 190", class: "plot", role: "img", "aria-label": label },
    svg("path", { class: "axis", d: "M67 10V158H404" }),
    text(60, 24, y.hi), text(60, 154, y.lo), text(75, 179, x.lo, "middle"), text(396, 179, x.hi, "middle"));
  if (trajectory) {
    let best = -Infinity;
    chart.append(svg("polyline", { class: "axis", points: data.map(d => `${x.at(d.x)},${y.at(d.y)}`).join(" ") }),
      svg("polyline", { class: "best", points: data.map(d => {
        best = Math.max(best, d.y);
        return `${x.at(d.x)},${y.at(best)}`;
      }).join(" ") }));
  }
  for (const d of data) {
    const cx = x.at(d.x), cy = y.at(d.y);
    const title = svg("title", {}, `Candidate ${d.id}: ${format(d.x)}, ${format(d.y)}`);
    chart.append(d.highlight ? svg("rect", { x: cx - 5, y: cy - 5, width: 10, height: 10, class: "highlight" }, title) :
      svg("circle", { cx, cy, r: 4, class: "point" }, title));
  }
  return chart;
}

function review(result, download) {
  const { proposal, history, spec, sensitivity, pareto, trials } = result;
  const metrics = spec.objectives.map(o => o.metric);
  const { comparisons } = proposal;
  const axis = (label, initial) => h("select", { "aria-label": label, onchange: redraw },
    metrics.map((metric, i) => h("option", { selected: i === initial }, metric)));
  const x = axis("Horizontal objective", 0), y = axis("Vertical objective", 1);
  const scatter = h("div");
  function redraw() {
    scatter.replaceChildren(plot(`${y.value} by ${x.value}. Squares are nondominated across all objectives.`,
      history.map(r => ({ id: r.id, x: r.means[x.value], y: r.means[y.value], highlight: pareto.includes(r.id) }))));
  }
  redraw();
  const panel = h("select", { "aria-label": "Comparison panel", onchange: compare },
    Object.entries(panelNames).map(([value, label]) => h("option", { value, selected: value === "heldOut" }, label)));
  const contrast = h("div");
  function compare() {
    const { metrics, failures, cohorts } = comparisons[panel.value];
    contrast.replaceChildren(table("Paired contrasts", ["Objective", "Default", `Candidate ${proposal.id}`, "Change", "95% interval"],
      Object.entries(metrics).map(([name, m]) => [name, format(m.baseline), format(m.candidate), format(m.delta), interval(m.ci95)])),
      h("details", {}, h("summary", {}, `Cohort regressions and ${failures.length} pairs with losses`),
        cohorts.map(c => h("p", {}, `${c.population} / ${c.scenario}: ${c.regressions.join(", ") || "No regressions"}`)),
        failures.map(f => h("p", {}, `${f.population} / ${f.scenario} · Population seed ${f.populationSeed} · Environment seed ${f.environmentSeed} · ${f.regressions.join(", ")}`))));
  }
  compare();
  const peak = Math.max(...sensitivity.map(row => Math.abs(row.delta)));
  return h("section", {},
    h("div", { class: "heading" }, h("h2", {}, `Candidate ${proposal.id} vs. defaults`),
      download("Download proposal", `${spec.grader}-proposal.json`, result)),
    h("p", {}, `${spec.grader} · ${trials.length} trials · ${spec.search.algorithm} · Stop: ${result.stops.join(", ")}. Review only.`),
    proposal.diff.map(d => h("code", {}, `${d.parameter}: ${JSON.stringify(d.before)} → ${JSON.stringify(d.after)} `)),
    h("p", {}, h("strong", {}, `Held-out score change: ${format(comparisons.heldOut.metrics.score.delta)}. `),
      `95% paired interval: ${interval(comparisons.heldOut.metrics.score.ci95)}.`),
    proposal.warnings.length ? h("details", { open: true }, h("summary", {}, "Review flags"),
      h("ul", {}, proposal.warnings.map(w => h("li", {}, w)))) : null,
    h("div", { class: "heading" }, h("h2", {}, "Matched comparisons"), panel),
    h("p", { class: "hint" }, "Changes are candidate minus default. Higher score is better. Minimize: ",
      spec.objectives.filter(o => o.direction === "min").map(o => o.metric).join(", ") || "none", "."),
    contrast,
    h("div", { class: "heading" }, h("h2", {}, "Development search")),
    h("div", { class: "grid" },
      h("article", {}, h("h3", {}, "Score change by candidate"),
        plot("Development trajectory and running best", history.map(r =>
          ({ id: r.id, x: r.id, y: r.score, highlight: r.id === proposal.id })), true),
        h("small", {}, "Thick line: best so far. Square: frozen challenger.")),
      h("article", {}, h("h3", {}, "Pareto frontier"), h("div", { class: "actions" }, y, "by", x), scatter,
        h("small", {}, `Squares: nondominated on all objectives (${pareto.join(", ")}).`))),
    h("div", { class: "heading" }, h("h3", {}, "Sensitivity · one change from defaults")),
    sensitivity.length ? sensitivity.map(row => [
      h("div", { class: "measure" }, `${row.parameter} → ${JSON.stringify(row.after)}`, h("b", {}, format(row.delta))),
      h("div", { class: "track", "aria-hidden": "true" }, h("span", { style: { width: `${peak ? 100 * Math.abs(row.delta) / peak : 0}%` } })),
    ]) : h("p", {}, "No single-parameter contrasts sampled."),
    table("Development candidates", ["Candidate", "Move", "Score change", ...metrics], history.map(r => [
      h("details", {}, h("summary", {}, `${r.id}${pareto.includes(r.id) ? " · Pareto" : ""}`), h("pre", {}, JSON.stringify(r.parameters, null, 2))),
      r.move, format(r.score), ...metrics.map(k => format(r.means[k])),
    ])));
}

export function optimizationDashboard(main, status, download) {
  document.title = "Optimize gameplay · RepoTown studies";
  const output = h("div"), description = h("p"), recipe = h("div");
  const progress = h("progress", { hidden: true, "aria-label": "Completed trials" });
  const select = h("select", { "aria-label": "Benchmark", onchange: setup },
    h("option", { value: "director" }, "Adaptive director"), h("option", { value: "rollout" }, "Progressive deployment"));
  let controller;
  const start = h("button", { class: "primary", onclick: () => run(false) }, "Run search");
  const resume = h("button", { onclick: () => run(true) }, "Resume");
  const stop = h("button", { hidden: true, onclick: () => controller.abort() }, "Cancel");
  const key = (id = select.value) => `repotown.optimization.v1.${id}`;
  const unfinished = [...benchmarks.keys()].find(id => localStorage.getItem(key(id)));
  if (unfinished) select.value = unfinished;
  const load = h("input", { type: "file", accept: ".json", async onchange() {
    if (!load.files.length) return;
    try {
      const result = JSON.parse(await load.files[0].text());
      design(result.spec);
      const benchmark = [...benchmarks].find(([, entry]) => entry.grader === result.spec.grader);
      if (benchmark) {
        select.value = benchmark[0];
        setup();
      }
      output.replaceChildren(review(result, download));
      status.textContent = "Imported proposal. No simulation was run.";
    } catch (error) { status.textContent = `Cannot read proposal: ${error.message}`; }
  } });
  function setup() {
    output.replaceChildren();
    status.textContent = "";
    const spec = benchmarks.get(select.value);
    description.textContent = `${spec.search.algorithm} search · up to ${design(spec).trials} matched trials. Only the frozen challenger and defaults see validation and held-out data.`;
    recipe.replaceChildren(download("Download specification", `optimize-${select.value}.json`, spec),
      h("pre", {}, JSON.stringify(spec, null, 2)));
    resume.hidden = !localStorage.getItem(key());
  }
  async function run(continueRun) {
    controller = new AbortController();
    const spec = benchmarks.get(select.value);
    start.disabled = select.disabled = resume.disabled = load.disabled = true;
    stop.hidden = progress.hidden = false;
    progress.max = design(spec).trials;
    progress.value = 0;
    output.replaceChildren();
    status.textContent = "Starting workers…";
    try {
      const result = await optimize(spec, benchmarkGrader(runTrial), {
        source: `RepoTown ${town.commit} · ${navigator.userAgent}`, jobs: 2, signal: controller.signal,
        resume: continueRun ? JSON.parse(localStorage.getItem(key())) : undefined,
        checkpoint: state => localStorage.setItem(key(), JSON.stringify(state)),
        progress({ split, id, completed }) {
          progress.value = completed;
          status.textContent = `${panelNames[split]} · Candidate ${id} · ${completed} trials complete`;
        },
      });
      output.replaceChildren(review(result, download));
      localStorage.removeItem(key());
      status.textContent = "Search complete. No settings changed.";
    } catch (error) {
      status.textContent = error.name === "AbortError" ? "Cancelled after the current worker batch." : error.message;
    } finally {
      stop.hidden = progress.hidden = true;
      start.disabled = select.disabled = resume.disabled = load.disabled = false;
      resume.hidden = !localStorage.getItem(key());
    }
  }
  main.append(h("h1", {}, "Optimize gameplay policies"),
    h("p", {}, "Compare policies on the same synthetic towns. Simulated learning is not human enjoyment."),
    h("div", { class: "setup" }, description, h("div", { class: "actions" }, select, start, resume, stop), status, progress),
    h("details", {}, h("summary", {}, "Search specification and local proposals"), recipe,
      h("label", {}, "Open a proposal ", load)), output);
  setup();
}
