import { elements, svgElements } from "../engine/modules/dom.js";
import town from "../engine/city.js";
import { resolveStudy, runTrial, simulator } from "../studies.js";
import examples from "./examples.json" with { type: "json" };
import { forecast } from "./engine.js";
import { studyEvaluator } from "./study.js";
import { measure } from "./statistics.js";

const h = elements(document), svg = svgElements(document);
const format = new Intl.NumberFormat("en", { maximumSignificantDigits: 4 }).format;
const num = x => x == null ? "—" : format(x);
const names = { review: "Review capacity", ai: "AI adoption", production: "Production reliability", friday: "The Friday Release",
  observability: "Incident observability", ecosystem: "Software ecosystem", maintainer: "The Trusted Maintainer",
  epidemic: "The Phishing Epidemic", market: "The Security Marketplace", automation: "The Cost of Automation",
  centralization: "The Centralization Dividend", monoculture: "The Monoculture" };
const heading = text => h("div", { class: "heading" }, h("h2", {}, text));
const table = (label, headers, rows) => h("div", { class: "scroll" }, h("table", { "aria-label": label },
  h("thead", {}, h("tr", {}, headers.map(t => h("th", { scope: "col" }, t)))),
  h("tbody", {}, rows.map(row => h("tr", {}, row.map(v => h("td", {}, v)))))));

function fan(series) {
  const chart = svg("svg", { class: "plot", role: "img", "aria-label": "Prediction band and median by step", viewBox: "0 0 440 170" });
  const values = series.flatMap(s => s.band);
  const low = Math.min(...values), high = Math.max(...values);
  const x = s => 64 + 350 * (s.horizon - series[0].horizon) / (series.at(-1).horizon - series[0].horizon || 1);
  const y = v => 138 - 115 * (v - low) / (high - low || 1);
  const points = (data, get) => data.map(s => `${x(s)},${y(get(s))}`).join(" ");
  chart.append(svg("polygon", { class: "highlight", opacity: .28,
    points: `${points(series, s => s.band[0])} ${points(series.toReversed(), s => s.band[1])}` }),
    ...[0, 1].map(i => svg("polyline", { class: "axis", "stroke-dasharray": "4 3", points: points(series, s => s.band[i]) })),
    svg("polyline", { class: "best", points: points(series, s => s.median) }));
  function text(x, y, n) {
    const el = svg("text", { x, y, "text-anchor": "middle", fill: "currentColor" });
    el.textContent = num(n);
    chart.append(el);
  }
  text(27, 142, low);
  if (high !== low) text(27, 27, high);
  for (const s of series) {
    chart.append(svg("circle", { class: "point", cx: x(s), cy: y(s.median), r: 4 }));
    text(x(s), 162, s.horizon);
  }
  return chart;
}

function matrix(label, rows) {
  if (!rows.length) return [];
  const keys = [...new Set(rows.flatMap(g => [g.x, g.y]))];
  return [heading(label), table(label, ["Factor", ...keys], keys.map(x => [x, ...keys.map(y => {
    const pair = rows.find(g => g.x === x && g.y === y || g.x === y && g.y === x);
    return pair ? h("span", { class: `heat ${pair.estimate < 0 ? "loss" : "gain"}` },
      `${num(pair.estimate)} · ${pair.outcome}`) : "—";
  })]))];
}

function render(result, download, replay) {
  const { identity: { spec }, forecasts, greeks, blocks, history } = result;
  const rows = blocks.flatMap(b => b.rows.map(row => ({ ...row, block: b.index })));
  const output = h("section");
  const select = h("select", { "aria-label": "Outcome", onchange: update },
    Object.keys(forecasts).map(k => h("option", { value: k }, k)));
  function update() {
    const key = select.value, series = forecasts[key], last = series.at(-1);
    const value = a => measure(a.path[key], spec.outcomes[key], last.horizon);
    const counts = new Map();
    for (const r of rows) {
      const x = value(r.arms[0]);
      counts.set(x, (counts.get(x) ?? 0) + 1);
    }
    const bar = (n, max, label) => h("div", { class: "track", title: label },
      h("span", { style: { width: `${100 * n / (max || 1)}%` } }));
    const effects = greeks.filter(g => g.outcome === key);
    const max = Math.max(0, ...effects.map(g => Math.abs(g.estimate)));
    const examples = Object.entries(last.examples);
    const entries = rows.map((r, i) => [i, r, value(r.arms[0])]).sort((a, b) => a[2] - b[2]);
    output.replaceChildren(h("div", { class: "grid" },
      h("article", {}, h("h3", {}, `Median and ${num(spec.risk.level * 100)}% prediction band`), fan(series)),
      h("article", {}, h("h3", {}, `Step ${last.horizon} · ${key}`),
        [["Mean", last.mean], ["Monte Carlo SE", last.se], ["Variance", last.variance], ["Adverse VaR", last.var],
          ["Expected shortfall", last.shortfall], ["Unacceptable probability", last.probability],
          ["Improvement probability", last.improvement], ["Matched downside", last.downside], ["By deadline", last.byDeadline]]
          .filter(([, v]) => v != null).map(([name, v]) => h("div", { class: "measure" }, name, h("b", {}, num(v)))))),
      h("details", {}, h("summary", {}, "Distribution and prediction intervals"),
        table("Prediction intervals", ["Step", "Lower", "Median", "Upper"], series.map(s => [s.horizon, ...[s.band[0], s.median, s.band[1]].map(num)])),
        table("Outcome frequencies", ["Value", "Count", "Share"], [...counts].sort(([a], [b]) => a - b)
          .map(([x, n]) => [num(x), n, bar(n, rows.length, num(n / rows.length))]))),
      h("details", {}, h("summary", {}, "Factor associations · not causal effects"),
        table("Factor associations", ["Factor", "Outcome correlation", "Matched benefit correlation"],
          last.associations.map(a => [a.key, num(a.outcome), num(a.benefit)]))),
      heading("Local sensitivities"),
      h("p", { class: "hint" }, "Signed changes in outcome units. Compare like statistics and input scales only."),
      table("Sensitivity tornado", ["Factor", "Greek", "Step", "Effect", "Estimate", "SE", "95% interval", "Diagnostics"],
        effects.map(g => [g.kind === "contrast" ? `${g.x} → ${g.to}` : g.y ? `${g.x} × ${g.y}` : g.x ?? "Horizon",
          `${g.kind} · ${g.functional}`, num(g.h),
          h("div", { style: { minWidth: "9rem", display: "grid", gridTemplateColumns: "1fr 1fr" } },
            h("div", { style: { transform: "scaleX(-1)" } }, bar(Math.max(0, -g.estimate), max, "Negative")),
            bar(Math.max(0, g.estimate), max, "Positive")),
          num(g.estimate), num(g.se), g.ci95?.map(num).join(" to ") ?? "—", g.flags.join(", ")])),
      ...matrix("Parameter interactions", result.interactions), ...matrix("Latent correlation sensitivities", result.correlations),
      heading("Matched scenarios"),
      h("p", { class: "hint" }, "Inspect a case to compare matched paths. ", spec.study === "cost-of-automation" ?
        "Replay opens the enterprise decision history." : spec.study === "observability" ?
        "Replay shows the worker snapshot at the forecast horizon." : "Replay opens the synthetic town at the forecast horizon."),
      table("Matched scenarios", ["Case", "Block", "Outcome", "Reference", "Inspect"], entries.map(([i, row, x]) => [
        `${i} ${examples.filter(([, index]) => index === i).map(([label]) => label).join(" · ")}`, row.block, num(x),
        result.reference == null ? "—" : num(value(row.arms[result.reference])),
        h("details", {}, h("summary", {}, "Inspect paths"), row.arms.map((a, j) => h("div", {},
          h("button", { onclick: () => replay(row, j) }, `Replay ${j === 0 ? "base" : j === result.reference ? "reference" : `arm ${j}`}`),
          h("pre", {}, JSON.stringify(a.config, null, 2), "\n", a.path[key].map(num).join(" → "))))),
      ])));
  }
  update();
  return h("section", {}, h("div", { class: "heading" }, h("h2", {}, `Forecast · ${spec.kind}`), select,
    download("Download forecast", "forecast.json", result)),
  h("p", {}, `${spec.origin} · ${blocks.length} independent blocks · ${result.trials} of ${spec.sampling.maxTrials} trials · ${result.stop} stop`),
  output, heading("Convergence"), table("Convergence", ["Outcome", "Blocks", "Trials", "Mean", "Monte Carlo SE"],
    history.map(r => [r.outcome, r.n, r.trials, num(r.estimate), num(r.se)])));
}

export function forecastDashboard(main, status, download) {
  const output = h("div"), inputs = h("div");
  const select = h("select", { "aria-label": "Forecast study", onchange: update },
    Object.entries(names).map(([key, name]) => h("option", { value: key }, name)));
  const preset = new URLSearchParams(location.search).get("preset");
  if (preset && Object.hasOwn(names, preset)) select.value = preset;
  function update() {
    const spec = examples[select.value];
    output.replaceChildren();
    status.textContent = "";
    inputs.replaceChildren(h("details", {}, h("summary", {}, "Inputs and assumptions"),
      download("Download specification", `${select.value}.json`, spec), h("pre", {}, JSON.stringify(spec, null, 2))));
  }
  let controller;
  const cancel = h("button", { hidden: true, onclick: () => controller.abort() }, "Cancel");
  const run = h("button", { class: "primary", async onclick() {
    const spec = examples[select.value];
    controller = new AbortController();
    run.disabled = select.disabled = true;
    cancel.hidden = false;
    status.textContent = "Starting forecast…";
    try {
      await simulator();
      const evaluate = await studyEvaluator(spec, runTrial);
      const result = await forecast(spec, evaluate, { jobs: 2, signal: controller.signal, source: `RepoTown ${town.commit} · browser`,
        progress(n, total) { status.textContent = `${n} of ${total} matched blocks`; } });
      output.replaceChildren(render(result, download, async (row, j) => {
        try {
          const { runs, entry } = await resolveStudy(spec.study);
          const trial = runs.find(r => r.arm === spec.arm);
          const { explore } = await import("../study-town.js");
          const config = { ...trial.config, ...row.arms[j].config };
          document.querySelector("nav").append(h("button", { onclick: () => location.reload() }, "Back to forecasts"),
            `Block ${row.block} · Arm ${j} · Seed ${row.seeds.exogenous}`);
          status.remove();
          main.replaceChildren();
          const replay = { ...trial, config, steps: spec.horizons.at(-1), seed: row.seeds.exogenous };
          if (entry.id === "monoculture") {
            const { technologyAtlas } = await import("../cracktro/studies/technology-atlas.js");
            main.append(await technologyAtlas(replay, download));
          } else if (entry.id === "centralization-dividend") {
            const { ownershipLab } = await import("../cracktro/studies/ownership-lab.js");
            main.append(await ownershipLab(replay, download, true));
          } else if (entry.id === "cost-of-automation") {
            const { inspectAutomation } = await import("../cracktro/studies/automation-results.js");
            await inspectAutomation(main, replay, download);
          } else {
            document.body.className = "town";
            await explore(main, entry.id, replay);
          }
        } catch (error) { main.replaceChildren(h("p", { role: "alert" }, error.message)); }
      }));
      status.textContent = "Forecast complete.";
    } catch (error) { status.textContent = error.message; }
    finally { run.disabled = select.disabled = false; cancel.hidden = true; }
  } }, "Run forecast");
  update();
  main.append(h("h1", {}, "Forecast study outcomes"),
    h("p", {}, "Synthetic conditional projections, not calibrated predictions. Each comparison uses the same scenario and seed."),
    h("div", { class: "setup" }, h("div", { class: "actions" }, select, run, cancel), status, inputs), output);
}
