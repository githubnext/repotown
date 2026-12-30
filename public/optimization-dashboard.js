import { elements } from "./engine/modules/dom.js";
import town from "./engine/city.js";
import { runTrial } from "./studies.js";
import { benchmarkGrader, benchmarks, replayCase } from "./optimization-benchmarks.js";
import { design, optimize } from "./optimization.js";

const h = elements(document);
const format = new Intl.NumberFormat("en", { maximumSignificantDigits: 4 }).format;
const panelNames = { development: "Development", validation: "Validation", heldOut: "Held out" };
const interval = ci => ci ? ci.map(format).join(" to ") : "Not estimable";

export function table(label, headers, rows) {
  return h("div", { class: "scroll" }, h("table", { "aria-label": label },
    h("thead", {}, h("tr", {}, headers.map(text => h("th", { scope: "col" }, text)))),
    h("tbody", {}, rows.map(row => h("tr", {}, row.map(text => h("td", {}, text)))))));
}

export function plot(label, data, trajectory = false, runningBest = true) {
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
      ...runningBest ? [svg("polyline", { class: "best", points: data.map(d => {
        best = Math.max(best, d.y);
        return `${x.at(d.x)},${y.at(best)}`;
      }).join(" ") })] : []);
  }
  for (const d of data) {
    const cx = x.at(d.x), cy = y.at(d.y);
    const title = svg("title", {}, `Candidate ${d.id}: ${format(d.x)}, ${format(d.y)}`);
    chart.append(d.highlight ? svg("rect", { x: cx - 5, y: cy - 5, width: 10, height: 10, class: "highlight" }, title) :
      svg("circle", { cx, cy, r: 4, class: "point" }, title));
  }
  return chart;
}

const labels = { reference: "Reference", expected: "Mean only", global: "Global", cohort: "Cohort", conditional: "Conditional" };

function robustness(result, download) {
  const { spec, proposal: { panels, frozen }, pilot, analysis, trials, race, folds, vectors } = result;
  const names = Object.keys(frozen);
  const filename = `${spec.grader}-robust.json`;
  const panel = h("select", { "aria-label": "Comparison panel", onchange: draw },
    Object.entries(panelNames).map(([value, label]) => h("option", { value, selected: value === "heldOut" }, label)));
  const choice = h("select", { "aria-label": "Policy", onchange: draw },
    names.map(value => h("option", { value, selected: value === "conditional" }, labels[value])));
  const detail = h("div");
  function heat(delta) {
    const tone = delta < 0 ? "loss" : delta > 0 ? "gain" : "";
    return h("span", { class: `heat ${tone}` }, `${delta > 0 ? "+" : ""}${format(delta)}`);
  }
  function draw() {
    const split = panel.value, rows = panels[split], current = rows[choice.value];
    const { metrics, cohorts, distribution, deltas, ids } = current;
    const policy = frozen[choice.value], rule = policy.rule;
    const mass = spec.robust.mass[split];
    const bins = [0, 0, 0, 0];
    deltas.forEach((delta, i) => { bins[delta < -spec.robust.tolerance ? 0 : delta < 0 ? 1 : delta === 0 ? 2 : 3] += mass[i % mass.length]; });
    const total = bins.reduce((a, b) => a + b);
    const failures = deltas.flatMap((delta, i) => {
      if (delta >= 0) return [];
      const { population, scenario } = cohorts[i % mass.length], replicate = Math.floor(i / mass.length);
      const index = trials.findIndex(t => t.id === ids[i] && t.split === split && t.replicate === replicate &&
        t.population === population && t.scenario === scenario);
      const { populationSeed, environmentSeed } = trials[index];
      return [h("p", {}, `${population} / ${scenario} · ${format(delta)} · Player/build ${populationSeed} · Environment ${environmentSeed}`,
        h("pre", {}, `node scripts/study.mjs optimize --replay ${filename} --case ${index}`))];
    });
    detail.replaceChildren(
      h("p", {}, rule ? `If ${rule.feature} < ${rule.threshold}, use vector ${policy.below}; otherwise use ${policy.otherwise}.` :
        `Use vector ${policy.otherwise} for every town.`, " Vector 0 keeps defaults."),
      h("details", {}, h("summary", {}, "Parameter vectors"), vectors.map(v => h("pre", {}, `${v.id}: ${JSON.stringify(v.parameters)}`))),
      h("h3", { class: "heading" }, "Cohort heatmap · score change"),
      table("Score change by cohort", ["Player or build / scenario", ...names.map(n => labels[n])],
        cohorts.map((c, i) => [`${c.population} / ${c.scenario}`, ...names.map(n => heat(rows[n].cohorts[i].metrics.score.delta))])),
      h("div", { class: "heading" }, h("h3", {}, `${labels[choice.value]} · downside distribution`)),
      h("div", { class: "grid" },
        h("article", {}, [`Below −${spec.robust.tolerance}`, "Other loss", "Unchanged", "Gain"].map((label, i) => [
          h("div", { class: "measure" }, label, h("b", {}, `${format(100 * bins[i] / total)}%`)),
          h("div", { class: "track", "aria-hidden": "true" }, h("span", { style: { width: `${100 * bins[i] / total}%` } })),
        ])),
        h("article", {}, Object.entries(distribution).map(([key, value]) =>
          h("div", { class: "measure" }, key, h("b", {}, format(value)))))),
      h("details", {}, h("summary", {}, `Replay ${failures.length} losing pairs from the download`), failures),
      h("details", {}, h("summary", {}, "Paired objectives · candidate minus default"),
        table("Paired objectives", ["Metric", "Default", "Policy", "Change", "95% interval"], Object.entries(metrics)
          .map(([k, m]) => [k, format(m.baseline), format(m.candidate), format(m.delta), interval(m.ci95)]))));
  }
  draw();
  return h("section", {},
    h("div", { class: "heading" }, h("h2", {}, "Does the gain hold up?"), download("Download proposal", filename, result)),
    h("p", {}, `${trials.length} trials · ${race.at(-1).n} development blocks · ${result.stop === "budget" ?
      "Budget reached, no certified winners" : "Families separated"}. Review only.`),
    table("Generalization gaps", ["Policy vs. default", "Pilot", "Validation", "Held out", "Held-out 95% interval", "Pilot − held out"],
      names.map(n => [labels[n], ...Object.values(panels).map(p => heat(p[n].distribution.expected)),
        interval(panels.heldOut[n].metrics.score.ci95), format(panels.heldOut[n].gap)])),
    h("p", { class: "hint" }, "Higher paired score changes are better. Positive gaps mean the gain shrank. Intervals resample whole blocks."),
    h("div", { class: "heading" }, h("h2", {}, "Inspect the risks"), h("div", { class: "actions" }, panel, choice)), detail,
    h("div", { class: "heading" }, h("h2", {}, "Development · robustness frontier")),
    h("div", { class: "grid" },
      h("article", {}, plot("Lower-tail gain by mean gain", pilot.map(({ policy, raw }) =>
        ({ id: policy.id, x: raw.expected, y: raw.cvar, highlight: analysis.pareto.includes(policy.id) }))),
      h("small", {}, `Horizontal: mean. Vertical: worst ${format(100 * spec.robust.tail)}% mean (CVaR). Squares are nondominated.`)),
      h("article", {}, h("h3", {}, "Pilot trade-offs"),
        table("Pilot frontier", ["Policy ID", "Mean", "CVaR", "Worst cohort"], analysis.pareto.map(id => {
          const { raw } = pilot[id];
          return [String(id), format(raw.expected), format(raw.cvar), format(raw.worst)];
        })))),
    h("details", {}, h("summary", {}, "Cross-validation and leave-one-cohort-out · test gains"),
      table("Held folds", ["Repeat or stratum", "Fold", "Global", "Cohort", "Conditional"],
        folds.map(f => [f.repeat != null ? `Repeat ${f.repeat + 1}` : `Omit stratum ${f.stratum + 1}`, String(f.fold + 1),
          ...Object.values(f.results).map(p => heat(p.test))]))),
    h("details", {}, h("summary", {}, "Replication budget and confidence bounds"),
      h("p", {}, "Bounds cover clipped utility across all declared looks. Only separated policies are eliminated."),
      table("Race by development look", ["Blocks", "Utility half-width", "Eliminated", "Remaining"],
        race.map(r => [String(r.n), format(r.halfWidth), String(r.eliminated.length), String(r.remaining)]))),
    h("details", {}, h("summary", {}, "Parameter interactions, objective winners and distribution shifts"),
      analysis.interactions.map(p => h("p", {}, `${p.names.join(" × ")}: ${format(p.effect)}`)),
      h("p", {}, "Best pilot policy ID per clipped objective: ", Object.entries(analysis.tradeoffs).map(([k, v]) => `${k}: ${v}`).join(" · ")),
      analysis.shifts.map((s, i) => h("p", {}, `Shift ${i + 1} · `, Object.entries(s.winners)
        .map(([k, v]) => `${labels[k]}: ${analysis.winners[k]} → ${v.policy.id}`).join(" · "))),
      table("Pilot policies", ["ID", "Family", "Rule", "Utility"], pilot.map(({ policy: p, score }) => [
        String(p.id), labels[p.family], p.rule ? `${p.rule.feature} < ${p.rule.threshold} ? ${p.below} : ${p.otherwise}` : String(p.otherwise), format(score)]))));
}

function learningReview(result, download) {
  const { trials, spec, proposal: { panels, generalization, online } } = result;
  const filename = `${spec.grader}-online.json`;
  const value = n => n == null ? "—" : format(n);
  const panel = h("select", { "aria-label": "Comparison panel", onchange: draw },
    ["heldOut", "validation"].map(key => h("option", { value: key }, panelNames[key])));
  const cases = h("select", { "aria-label": "Decision timeline", onchange: timeline });
  const summary = h("div"), detail = h("div");
  function timeline() {
    const row = trials[Number(cases.value)], trace = row.metrics.policyTrace;
    const replayStatus = h("span", { role: "status" });
    const replay = h("button", { async onclick() {
      replay.disabled = true;
      replayStatus.textContent = "Replaying both trials…";
      try {
        const [base, actual] = await replayCase(result, Number(cases.value), benchmarkGrader(runTrial));
        replayStatus.textContent = `Traces and objectives match. Default ${format(base.metrics.score)} · Selected ${format(actual.metrics.score)}`;
      } catch (error) { replayStatus.textContent = error.message; }
      finally { replay.disabled = false; }
    } }, "Replay pair");
    let total = 0, count = 0;
    const curve = trace.flatMap(d => {
      if (!d.update) return [];
      total += d.reward;
      return [{ id: d.id, x: d.update.at, y: total / ++count, highlight: d.explored }];
    });
    detail.replaceChildren(
      h("p", {}, `Population ${row.populationSeed} · Environment ${row.environmentSeed} · Score ${format(row.metrics.score)}`),
      h("div", { class: "actions" }, replay, replayStatus),
      h("pre", {}, `node scripts/study.mjs optimize --replay ${filename} --case ${cases.value}`),
      h("div", { class: "grid" },
        h("article", {}, h("h3", {}, "Mean reward by feedback time"),
          curve.length ? plot("Running mean of observed proxy rewards", curve, true) : "No delivered rewards",
          h("small", {}, "Squares mark exploration. The upper line tracks the best running mean. Time in ",
            spec.grader === "adaptive-director" ? "days." : "quarter-hours.")),
        table("Decision timeline", ["At", "Choice", "P", "Reward", "Update"], trace.map(d => [
          d.at, `${d.action}${d.explored ? " · explore" : d.abstained ? " · fixed" : ""}`,
          format(d.probabilities[d.eligible.indexOf(d.action)]), value(d.reward),
          d.update ? `${d.update.at} · ${d.update.learned ? "fit" : "observe"}` : "Censored"]))),
      h("details", {}, h("summary", {}, "Context, eligible actions and uncertainty"), h("pre", {}, JSON.stringify(trace, null, 2))));
  }
  function draw() {
    const entries = panels[panel.value], rows = trials.filter(t => t.split === panel.value);
    const controls = rows.filter(t => t.id === 0);
    summary.replaceChildren(
      table("Policy comparison", ["Policy", "Score", "Δ default", "Online minus policy (95% CI)", "Worst 25% Δ", "Transfer gap"],
        entries.map(({ name, comparison, vsOnline, downside }, i) => [name, format(comparison.metrics.score.candidate),
          format(comparison.metrics.score.delta), `${format(vsOnline.delta)} (${interval(vsOnline.ci95)})`,
          format(downside.cvar), format(generalization[i].gap)])),
      h("p", {}, `Paired over ${controls.length} towns. Transfer gap: held-out minus validation gain over default. No policy installed.`),
      table("Learning diagnostics", ["Policy", "Regret", "First four", "Stable", "Explorations", "Adapt (n)", "Recover (n)"],
        entries.map(({ name, grades: g }) => [name, value(g.regret), value(g.efficiency), value(g.stability),
          value(g.explorations), `${value(g.adaptation)} (${g.adapted})`, `${value(g.recovery)} (${g.recovered})`])),
      h("small", {}, "Proxy rewards only. Adaptation and recovery are mean decision counts among observed events. — means not observed."));
    const options = rows.filter(t => t.id).map(t => {
      const base = controls.find(c => c.replicate === t.replicate && c.population === t.population && c.scenario === t.scenario);
      const delta = t.metrics.score - base.metrics.score;
      return { t, delta };
    }).sort((a, b) => Number(b.t.id === online) - Number(a.t.id === online) || a.delta - b.delta);
    cases.replaceChildren(...options.map(({ t, delta }) => h("option", { value: trials.indexOf(t) },
      `${result.vectors[t.id].name} · ${t.population}/${t.scenario} #${t.replicate} · ${delta < 0 ? "Loss" : "Δ"} ${format(delta)}`)));
    timeline();
  }
  draw();
  return h("section", {}, h("div", { class: "heading" }, h("h2", {}, "Online adaptation"), panel,
    download("Download proposal", filename, result)), summary,
  h("div", { class: "heading" }, h("h2", {}, "Decision timeline"), cases), detail,
  h("details", {}, h("summary", {}, "Run provenance"), h("pre", {}, result.source)));
}

function review(result, download) {
  if (result.spec.learning) return learningReview(result, download);
  if (result.spec.robust) return robustness(result, download);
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
    h("p", {}, `${spec.grader} · ${trials.length} trials · ${spec.search.algorithm} · Stop: ${result.stops.join(", ")}. `,
      proposal.status === "rejected" ? "Rejected by validation or held-out constraints." : "Review only."),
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
    h("option", { value: "director" }, "Adaptive director"), h("option", { value: "rollout" }, "Progressive deployment"),
    h("option", { value: "change" }, "The Cost of Change"),
    h("option", { value: "automation" }, "The Cost of Automation"),
    h("option", { value: "going-viral" }, "Going Viral · discovery and pacing"),
    h("option", { value: "centralization" }, "The Centralization Dividend"),
    h("option", { value: "deliberation" }, "The Endless Pull Request"),
    h("option", { value: "observability" }, "Incident observability"),
    h("option", { value: "robust-director" }, "Robust · adaptive director"),
    h("option", { value: "robust-rollout" }, "Robust · deployment and rollback"),
    h("option", { value: "online-director" }, "Online · adaptive director"),
    h("option", { value: "online-rollout" }, "Online · deployment and rollback"));
  let controller;
  const start = h("button", { class: "primary", onclick: () => run(false) }, "Run search");
  const resume = h("button", { onclick: () => run(true) }, "Resume");
  const stop = h("button", { hidden: true, onclick: () => controller.abort() }, "Cancel");
  const key = (id = select.value) => `repotown.optimization.v1.${id}`;
  const unfinished = [...benchmarks.keys()].find(id => localStorage.getItem(key(id)));
  const preset = new URLSearchParams(location.search).get("preset");
  if (benchmarks.has(preset)) select.value = preset;
  else if (unfinished) select.value = unfinished;
  const load = h("input", { type: "file", accept: ".json", async onchange() {
    if (!load.files.length) return;
    try {
      const result = JSON.parse(await load.files[0].text());
      design(result.spec);
      const benchmark = [...benchmarks].find(([, entry]) => entry.grader === result.spec.grader &&
        !!entry.robust === !!result.spec.robust && !!entry.learning === !!result.spec.learning);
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
    description.textContent = spec.learning ?
      `${design(spec).trials} matched trials. Will continued learning beat the same frozen model on unfamiliar towns?` : spec.robust ?
      `Up to ${design(spec).trials} matched trials. Predict which policy will travel best, then compare frozen decisions on unseen towns.` :
      `${spec.search.algorithm} search · up to ${design(spec).trials} matched trials. Only the frozen challenger and defaults see validation and held-out data.`;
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
    h("p", {}, "Compare policies on the same synthetic towns. Simulated learning is not human enjoyment. ",
      h("a", { href: "#research-laboratory" }, "Design the next experiment")),
    h("div", { class: "setup" }, description, h("div", { class: "actions" }, select, start, resume, stop), status, progress),
    h("details", {}, h("summary", {}, "Search specification and local proposals"), recipe,
      h("label", {}, "Open a proposal ", load)), output);
  setup();
}
