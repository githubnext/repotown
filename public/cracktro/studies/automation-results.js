import { elements, svgElements } from "../../engine/modules/dom.js";
import { mean } from "../../engine/modules/experiment-statistics.js";
import { automationReport, pairedTeams } from "../../engine/modules/automation-analysis.js";
import { runTrial } from "../../studies.js";

const h = elements(document), createSVG = svgElements(document);
function svg(tag, attributes, ...children) {
  const node = createSVG(tag, attributes);
  node.append(...children);
  return node;
}
const fmt = new Intl.NumberFormat("en", { maximumFractionDigits: 2, signDisplay: "negative" }).format;
const heading = text => h("div", { class: "heading" }, h("h2", {}, text));
const table = (name, columns, rows) => h("div", { class: "scroll" }, h("table", { "aria-label": name },
  h("thead", {}, h("tr", {}, columns.map(c => h("th", { scope: "col" }, c)))),
  h("tbody", {}, rows.map(row => h("tr", {}, row.map(v => h("td", {}, v)))))));

function curve(title, points, unit, stop = null) {
  const ys = points.map(p => p.y), lo = Math.min(0, ...ys), hi = Math.max(0, ...ys);
  const x = n => 44 + 344 * (n - points[0].x) / (points.at(-1).x - points[0].x || 1);
  const y = n => 120 - 92 * (n - lo) / (hi - lo || 1);
  const plot = svg("svg", { class: "plot", role: "img", "aria-label": title, viewBox: "0 0 430 162", fill: "currentColor" },
    svg("path", { class: "axis", d: `M44,22 V120 M44,${y(0)} H388` }),
    svg("text", { x: 4, y: 30 }, fmt(hi)), svg("text", { x: 4, y: 124 }, fmt(lo)),
    svg("text", { x: 36, y: 145 }, String(points[0].x)),
    svg("text", { x: 205, y: 145, "text-anchor": "middle" }, unit),
    svg("text", { x: 388, y: 145, "text-anchor": "middle" }, String(points.at(-1).x)),
    svg("polyline", { class: "best", points: points.map(p => `${x(p.x)},${y(p.y)}`).join(" ") }));
  if (stop && stop <= points.at(-1).x) plot.append(svg("path", { class: "axis", "stroke-dasharray": "4 3",
    d: `M${x(stop)},20 V120` }), svg("text", { x: x(stop), y: 15, "text-anchor": "middle" }, "Stop"));
  for (const p of points) plot.append(svg("circle", { class: "point", cx: x(p.x), cy: y(p.y), r: 3 },
    svg("title", {}, `${p.x}: ${fmt(p.y)}`)));
  return h("article", {}, h("h3", {}, title), plot,
    h("details", {}, h("summary", {}, "Readings"), points.map(p => h("div", {}, `${p.x}: ${fmt(p.y)} ${p.note ?? ""}`))));
}

export function automationResults(study, rows) {
  const names = Object.keys(study.design.arms);
  const reference = names.includes("Local") ? "Local" : names[0];
  const base = rows.filter(r => r.arm === reference);
  const groups = Object.fromEntries(names.map(arm => [arm, rows.filter(r => r.arm === arm)]));
  const runs = Object.fromEntries(names.map(arm => [arm, groups[arm].map(({ seed, state }, i) =>
    ({ seed, metrics: { ...state, ...pairedTeams(state, base[i].state) } }))]));
  const { results } = automationReport(runs, reference);
  const delta = p => h("span", { class: `heat ${p.delta < 0 ? "loss" : p.delta > 0 ? "gain" : ""}` },
    fmt(p.delta), p.ci95 ? ` [${p.ci95.map(n => fmt(n)).join(", ")}]` : "");
  const select = h("select", { "aria-label": "Inspect arm", onchange: update },
    names.map(name => h("option", { selected: name === "Evidence" }, name)));
  const detail = h("div");
  function update() {
    const samples = groups[select.value], p = results[select.value].paired;
    const series = samples.map(r => JSON.parse(r.state.trajectory));
    const distribution = samples.flatMap((r, i) => r.state.teamValues.map((v, j) => v - base[i].state.teamValues[j]));
    const histogram = [...new Set(distribution)].sort((a, b) => a - b).map(d => {
      const n = distribution.filter(v => v === d).length;
      return h("div", {}, h("div", { class: "measure" }, h("span", {}, `${d > 0 ? "+" : ""}${d} value`),
        h("b", {}, `${n} ${n === 1 ? "team" : "teams"}`)),
        h("div", { class: "track" }, h("span", { style: { width: `${100 * n / distribution.length}%` } })));
    });
    detail.replaceChildren(h("p", {}, `${fmt(p.coverage.mean * 100)}% of enrolled repositories selected · `,
      `${fmt(p.repeat.mean)} repeat selections`, samples[0].state.hour >= 72 ?
        ` · ${fmt(Math.abs(p.recovery.mean))} ${p.recovery.mean < 0 ? "more" : "fewer"} waiting PRs since stop` : ""),
    table("Campaign funnel", ["Scanned", "Eligible", "Selected", "Worker runs", "Failed jobs", "No-op", "Proposed", "Merged AI"],
      [["discovered", "eligible", "selected", "dispatched", "failed", "noop", "proposals", "accepted"].map(k => fmt(p[k].mean))]),
    h("p", { class: "hint" }, "Repository visits can repeat or activate multiple workers. Jobs include orchestration."),
    h("div", { class: "grid" }, curve("Waiting for human approval", series[0].map(({ hour }, i) =>
      ({ x: hour, y: mean(series.map(s => s[i].queue)) })), "Elapsed hours", 72),
    h("article", {}, h("h3", {}, `Team effects vs ${reference}`), histogram)));
  }
  update();
  const output = h("div");
  const screen = h("button", { async onclick() {
    screen.disabled = true;
    try {
      const points = [];
      for (const budget of [0, 60, 120, 180, 240]) {
        const values = [];
        for (const trial of study.runs.filter(t => ["Evidence", "Local"].includes(t.arm))) {
          output.textContent = `Comparing ${trial.arm} at ${budget} credits, seed ${trial.seed}…`;
          const { state } = await runTrial({ ...trial, config: { ...trial.config, budget } });
          values.push(trial.arm === "Evidence" ? state.value : -state.value);
        }
        const y = mean(values) * 2;
        const note = points.length ? `(${fmt(y - points.at(-1).y)} per additional 60 credits)` : "";
        points.push({ x: budget, y, note });
      }
      output.replaceChildren(curve("Evidence minus Local · net value", points, "AI Credit ceiling"));
    } catch (error) { output.textContent = error.message; }
    finally { screen.disabled = false; }
  } }, "Run budget curve");
  return h("section", {}, heading(`Paired effects vs ${reference}`),
    h("p", { class: "hint" }, "Enterprise deltas with paired 95% intervals. Positive displacement means fewer human merges."),
    table("Paired enterprise outcomes", ["Arm", "Net value", "Displaced", "Extra reviews", "Extra credits", "Teams gaining", "Bottom 10%"],
      names.map(name => {
        const { paired: p, displacement } = results[name];
        return [name, delta(p.value), fmt(displacement), fmt(p.reviews.delta), fmt(p.credits.delta),
          `${fmt(p.beneficiaries.mean * 100)}%`, fmt(p.bottom.mean)];
      })),
    h("div", { class: "heading" }, h("h2", {}, "From discovery to delivery"), select), detail,
    h("div", { class: "heading" }, h("a", { href: "?preset=automation#forecast" }, "Forecast marginal returns"),
      names.includes("Evidence") && names.includes("Local") ? screen : null), output);
}

export async function inspectAutomation(main, trial, download) {
  const { state } = await runTrial({ ...trial, config: { ...trial.config, trace: true } });
  const { history, downstream, truth } = JSON.parse(state.evidence);
  const repos = [...new Set([...history, ...downstream].map(e => e.repo).filter(Boolean))].sort();
  const select = h("select", { "aria-label": "Repository", onchange: update },
    repos.map(name => h("option", { selected: name === history.find(e => e.stage === "proposed")?.repo }, name)));
  const detail = h("div");
  function update() {
    const repo = select.value;
    const events = [...history, ...downstream].filter(e => e.repo === repo || !e.repo).sort((a, b) => a.hour - b.hour);
    detail.replaceChildren(table("Decision history", ["Hour", "Stage", "Run / dispatch", "Worker", "Decision", "Issue / PR", "Head"],
      events.map(e => [fmt(e.hour), e.stage, e.orchestration && `${e.orchestration} / ${e.dispatch ?? "—"}`, e.worker,
        h("div", { style: { whiteSpace: "normal", minWidth: "10rem", maxWidth: "20rem", textAlign: "left" } },
          [e.mode, e.score != null ? `Score ${fmt(e.score)}` : null, e.reason, e.result, e.outcome,
            e.destination, e.label, e.assignee, e.credits && `${e.credits} credits`].filter(Boolean).join(" · ")),
        [e.target, e.pull].filter(Boolean).join(" → "), e.head])),
    h("details", {}, h("summary", {}, "Simulator truth · not used for targeting"),
      h("pre", {}, JSON.stringify({ campaigns: truth.campaigns, deliveries: truth.deliveries.filter(e => e.repo === repo) }, null, 2))));
  }
  update();
  main.append(h("h1", {}, `${trial.arm} · seed ${trial.seed}`),
    h("p", {}, `Hour ${state.hour} · ${state.value} net deliveries · ${state.credits} AI Credits · ${state.pending} pending jobs`),
    h("div", { class: "heading" }, select, download("Download joined trace", "automation-trace.json", { trial, history, downstream, truth })),
    h("p", { class: "hint" }, "Follow dispatch IDs to a proposal, then the PR and its head through CI, human review and merge. Control jobs are shown for all repositories."), detail);
}
