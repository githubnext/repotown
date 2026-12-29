import { elements, svgElements } from "../engine/modules/dom.js";
import { plot, table } from "../optimization-dashboard.js";
import { runTrial } from "../studies.js";
import { research, syntheticGrader } from "./campaign.js";
import { plan, priorities, protocol, screens } from "./design.js";
import { fidelities, questions } from "./enterprise.js";
import { expectation } from "./information.js";
import evidence from "./evidence.json" with { type: "json" };

const h = elements(document);
const svg = svgElements(document);
const model = screens(evidence.body);
const fmt = n => n == null ? "—" : n.toLocaleString("en", { maximumFractionDigits: 4 });
const pct = p => `${(100 * p).toFixed(1)}%`;
const heading = title => h("div", { class: "heading" }, h("h2", {}, title));
const select = (label, options) => h("select", { "aria-label": label },
  options.map(([value, text]) => h("option", { value }, text)));
const section = (title, columns, rows) => h("details", {}, h("summary", {}, title), table(title, columns, rows));

function graph(rows, state) {
  const used = rows.filter(r => r.stats.n);
  const height = 32 * Math.max(used.length, state.posterior.length);
  const chart = svg("svg", { class: "plot", viewBox: `0 0 460 ${height}`, role: "img",
    "aria-label": "Observed designs linked to the hypotheses they support; stronger lines mean higher likelihood" });
  function label(x, y, value) {
    const node = svg("text", { x, y: y + 5, fill: "currentColor" });
    node.textContent = value;
    chart.append(node);
  }
  for (const [i, row] of used.entries()) {
    const y = i * 32 + 16;
    label(0, y, `${row.id} ×${row.stats.n}`);
    for (const [j, p] of row.score.likelihood.entries()) {
      const rate = row.stats.signal.estimate;
      chart.append(svg("line", { x1: 110, x2: 244, y1: y, y2: j * 32 + 16,
        stroke: "currentColor", "stroke-width": 1 + 4 * (p ** rate * (1 - p) ** (1 - rate)) }));
    }
  }
  state.posterior.forEach((p, i) => label(250, i * 32 + 16, `${p.family} ×${p.config.reviewFactor} · ${pct(p.weight)}`));
  return chart;
}

function charts({ state, rows, selected, efficient, history }) {
  const observations = history.flatMap(b => b.completed);
  const points = state.trajectory.map(({ cost, regret }, i) => ({ id: i, x: cost, y: regret }));
  return h("section", {}, heading("Evidence and uncertainty"),
    h("div", { class: "grid" },
      h("article", {}, h("h3", {}, "Information vs. paired cost"),
        plot("Bits by cost", rows.map(r => ({ id: r.id, x: r.design.cost, y: r.score.information, highlight: selected.includes(r.id) }))),
        h("small", {}, "Horizontal: compute units · vertical: bits · square: recommended")),
      h("article", {}, h("h3", {}, "Decision regret"),
        plot("Expected regret by cumulative cost", points, true, false),
        h("small", {}, "Horizontal: spent units · vertical: expected utility lost")),
      h("article", {}, h("h3", {}, "Competing hypotheses"),
        state.posterior.map(w => h("div", {}, h("div", { class: "measure" },
          `${w.family} · review ×${w.config.reviewFactor}`, h("b", {}, pct(w.weight))),
        h("progress", { max: 1, value: w.weight, "aria-label": `${w.family}, review ${w.config.reviewFactor}` }))),
        h("small", {}, `Review SD ${fmt(state.identifiability.reviewSD)} · ${fmt(state.trajectory.at(-1).entropy)} bits remain`))),
    observations.length ? h("details", {}, h("summary", {}, "Hypothesis → evidence graph"),
      graph(rows, state), h("small", {}, "Line width: geometric mean likelihood under each current model.")) : null,
    section("Paired observations", ["Question", "Experiment → paired seed", "Net value", "Signal", "Finding"],
      observations.map(r => [questions[rows.find(x => x.id === r.id).design.question], `${r.id} → ${r.seed}`,
        fmt(r.result.delta), r.result.signal, r.finding])),
    section("Acquisition breakdown", ["Design", "Bits ± SE", "Model bits", "Predictive ΔVar", "Review ΔVar", "EVPI",
      "EVPPI review / model", "EVSI ± SE", "Net benefit", "Disposition"], rows.map(({ id, score: s, rejection }) =>
      [id, `${fmt(s.information)} ± ${fmt(s.informationSE)}`, fmt(s.discrimination), fmt(s.predictiveReduction),
        fmt(s.parameterReduction), fmt(s.evpi), `${fmt(s.parameterEVPPI)} / ${fmt(s.modelEVPPI)}`,
        `${fmt(s.evsi)} ± ${fmt(s.evsiSE)}`, fmt(s.net), rejection ?? "Recommended"])),
    section("Coverage and disagreement map", ["Offers/h", "Organizations", "Hours", "Design", "Family gap", "Sensitivity", "Paired n",
      "Forecast bias", "80% coverage", "Replication signals"], rows.toSorted((a, b) => a.design.config.demand - b.design.config.demand)
      .map(({ design: d, stats, reasons, score }) => [d.config.demand, d.config.orgs, d.steps / 2, d.id,
        h("span", { class: `heat${score.disagreement > .2 ? " loss" : ""}` }, pct(score.disagreement)),
        fmt(score.sensitivity), stats.n, fmt(stats.error), fmt(stats.coverage), reasons.join(" · ")])),
    section("Pareto-efficient portfolios", ["Designs", "Bits", "EVSI", "Compute", "Empirical", "Diversity", "Fidelities", "Replication reserved", "Risk", "Hours"],
      efficient.map(p => [p.ids.join(" + "), fmt(p.information), fmt(p.evsi), p.cost, p.empirical, fmt(p.diversity),
        p.fidelities.join(" + "), p.independence ? "Yes" : "No",
        pct(p.risk), p.time / 2])),
    section("Sequential intervals and remaining uncertainty", ["Design", "Win rate", "Simultaneous 95% range", "Rare event rate", "Screen"],
      rows.map(({ id, stats, screen }) => [id, fmt(stats.win?.estimate), stats.win ?
        `${pct(stats.win.lower)} – ${pct(stats.win.upper)}` : "Unobserved", fmt(stats.rare?.estimate),
      screen.extrapolation ? "Extrapolation" : `Regression SD ${fmt(screen.uncertainty)}`])),
    h("p", { class: "hint" }, `ABC-SMC → ${evidence.body.prior.particles.length} weighted particles → ${state.multiplicity} adaptive pairs. `,
      `Phase 4 supported cells: ${evidence.body.gate.supportedCells}. ${state.applicability}. `,
      h("a", { href: "#policy-laboratory" }, "Inspect intervention gates")));
}

export async function laboratory(main, status, download) {
  const key = `repotown.research.v1.${evidence.fingerprint}`;
  const initial = () => ({ choices: [], tools: [], priority: "policy", checkpoint: null, decision: null });
  let game = JSON.parse(localStorage.getItem(key) ?? "null") ?? initial();
  const save = () => localStorage.setItem(key, JSON.stringify(game));
  const priority = select("Research priority", priorities.map(p => [p, p]));
  priority.value = game.priority;
  const spec = () => protocol({ priority: game.priority, compute: 96 });
  const output = h("div"), cancel = h("button", { hidden: true }, "Cancel after pair");
  const restart = h("button", { onclick() {
    game = initial();
    priority.value = game.priority;
    save();
    status.textContent = "";
    draw();
  } }, "Restart exercise");
  priority.onchange = () => { game.priority = priority.value; save(); draw(); };
  main.append(h("h1", {}, "The Research Laboratory"),
    h("p", {}, "Should four organizations expand automation from 25% to 80% at 60 offers/hour? ",
      "High adoption and high delivery coincide on quiet shifts. Is that still true during a rush?"),
    h("div", { class: "actions" }, h("label", {}, "Research priority ", priority), restart, cancel), status, output);
  async function run(choice, automatic) {
    const controller = new AbortController();
    cancel.onclick = () => controller.abort();
    cancel.hidden = false;
    restart.disabled = priority.disabled = true;
    output.querySelectorAll("button,select").forEach(el => el.setAttribute("disabled", ""));
    const n = game.checkpoint?.history.length ?? 0;
    if (!game.checkpoint?.pending) game.choices[n] = choice;
    status.textContent = "Freezing the batch and running paired synthetic enterprises…";
    try {
      const input = spec();
      const grade = await syntheticGrader(evidence, input.seed, runTrial);
      const result = await research(evidence, input, grade, { source: "laboratory-v1", choices: game.choices,
        until: automatic ? undefined : n + 1, signal: controller.signal, resume: game.checkpoint,
        checkpoint(snapshot) {
          game.checkpoint = structuredClone(snapshot);
          save();
        } });
      status.textContent = result.stop ?? "Pair recorded. The recommendation now uses the new evidence.";
    } catch (error) {
      status.textContent = error.name === "AbortError" ? "Cancelled. Resume the frozen batch." : error.message;
    } finally {
      cancel.hidden = true;
      restart.disabled = false;
      draw();
    }
  }
  function draw() {
    const history = game.checkpoint?.history ?? [], pending = game.checkpoint?.pending;
    const input = spec(), next = plan(evidence, input, history, model), { state, rows, selected } = next;
    const first = rows.find(r => r.id === selected[0]);
    const remaining = 6 - game.tools.reduce((n, id) => n + fidelities[id].cost, 0);
    priority.disabled = !!game.checkpoint || !!game.decision;
    const choices = select("Experiment", rows.filter(r => !r.rejection || r.rejection === "lower priority or batch cost")
      .map(r => [r.id, `${r.id} · ${r.design.fidelity} · ${r.design.cost + next.overhead} units`]));
    const tool = (id, label) => h("button", { disabled: !!game.decision || game.tools.includes(id) || remaining < fidelities[id].cost,
      onclick() { game.tools.push(id); save(); draw(); } }, `${label} · ${fidelities[id].cost}`);
    const policy = select("Final policy", [["current", "Keep 25%"], ["expand", "Expand to 80%"]]);
    const evidenceChoice = select("Evidence to cite", [["correlation", "Quiet-shift correlation"], ["paired", "Paired simulation"],
      ["pilot", "Pilot with selected teams"]]);
    const decide = h("button", { onclick() {
      game.decision = { policy: policy.value, citation: evidenceChoice.value };
      save();
      draw();
    } }, "Commit decision");
    const grounded = game.decision?.citation === "paired" && history.some(b => b.completed.some(r =>
      rows.find(x => x.id === r.id).design.fidelity === "full"));
    const loss = game.decision?.policy === state.recommendation ? 0 : Math.abs(state.estimate - input.threshold);
    const latest = history.at(-1)?.completed;
    const estimates = rows.find(r => r.id === "target").screen.predictions;
    output.replaceChildren(h("section", {}, h("div", { class: "setup" },
      h("div", { class: "measure" }, h("h2", {}, game.decision ? "Decision recorded" : next.stop ?? `Next: ${selected.join(" + ")}`),
        h("b", {}, `${state.remaining.compute} / ${input.compute} compute left`)),
      h("progress", { "aria-label": "Compute spent", value: input.compute - state.remaining.compute, max: input.compute }),
      first && !game.decision ? h("p", {}, questions[first.design.question], ` ${fmt(first.score.information)} expected bits · `,
        `EVSI ${fmt(first.score.evsi)} · ${first.reasons.join(", ") || "highest estimated utility"}.`) : null,
      h("p", { class: "hint" }, `Expansion win probability ${pct(state.estimate)} · require 70%. Each missed critical deadline costs six delivery points. `,
        `Spent: ${state.costs.simulation} simulation + ${state.costs.acquisition} acquisition. Empirical budget: 0.`),
      latest ? h("p", {}, latest.map(r => `${r.id}: ${r.result.delta > 0 ? "+" : ""}${fmt(r.result.delta)} points, ${r.result.rare ? "multiple critical misses" : "no multiple misses"}`).join(" · ")) : null,
      game.decision ? h("p", {}, `Score ${Math.round(70 * (1 - loss) + (grounded ? 30 : 0))}/100 · ${game.decision.policy}. `,
        `Expected decision loss ${fmt(loss)}. `, grounded ? "Reproducible full-scale comparison cited." :
          "A correlation, small population or selected pilot cannot establish the enterprise effect.") :
        pending ? h("div", { class: "actions" }, h("button", { onclick: () => run(null, false) }, "Resume frozen batch")) :
          first ? h("div", { class: "actions" }, choices, h("button", { class: "primary", onclick: () => run(choices.value, false) }, "Run experiment"),
            h("button", { onclick: () => run(null, false) }, "Run recommended batch"),
            h("button", { onclick: () => run(null, true) }, "Delegate remaining budget")) : null),
    heading("Screen before spending"),
    h("div", { class: "actions" }, tool("queue", "Queue estimate"), tool("surrogate", "Regression"), tool("reference", "Simulated controlled pilot"),
      h("small", {}, `${remaining} screening credits left`)),
    game.tools.includes("queue") ? h("p", {}, `At 80% adoption, about ${fmt(expectation(state.weights, model.queue.estimates))} changes await or receive review. `,
      `Development bias ${fmt(model.queue.bias)} changes (SE ${fmt(model.queue.se)}). `,
      "Equal-load queues miss synchronized bursts and uneven staffing.") : null,
    game.tools.includes("surrogate") ? h("p", {}, `Target win estimate ${pct(expectation(state.weights, estimates.map(p => p.estimate)))} `,
      `across the weighted models. Held-out configuration RMSE ${fmt(model.surrogate.rmse)}. `,
      model.surrogate.stress.extrapolation ? "100 offers/h: extrapolation; do not rely on this screen. " : null,
      "Predictions are not observations.") : null,
    game.tools.includes("reference") ? h("div", {},
      h("p", {}, "Synthetic paired pilots · the same routing policy can help or hurt when the constraint moves. ",
        "No real pilot has been authorized. ", h("a", { href: "#policy-laboratory" }, "Design a controlled comparison")),
      table("Independent synthetic pilots", ["Mechanism", "Product effect", "Assessment"],
        evidence.body.exercise.map(r => [r.scenario, fmt(r.effect), r.reasons.join(", ") || r.status]))) : null,
    !game.decision && !pending ? heading("Choose a policy") : null,
    !game.decision && !pending ? h("div", { class: "actions" }, policy, evidenceChoice, decide) : null,
    charts({ ...next, history }), download("Download research record", "laboratory.json", { ...game, ...next, protocol: input })));
  }
  draw();
  const archived = h("div");
  const input = h("input", { type: "file", accept: ".json", async onchange() {
    archived.replaceChildren();
    if (!input.files[0]) return;
    try {
      const { report } = JSON.parse(await input.files[0].text());
      if (report?.kind !== "research-campaign" || report.version !== 1 || report.evidence !== evidence.fingerprint)
        throw Error("Expected a matching v1 discovery report");
      archived.replaceChildren(heading(`Archived campaign · ${report.stop}`),
        h("p", {}, `${report.state.remaining.compute} compute and ${report.state.remaining.empirical} empirical units left. `,
          "Local, unverified display only. Replay with the study CLI."), charts(report));
    } catch (error) {
      status.textContent = `Cannot display campaign: ${error.message}`;
    }
  } });
  main.append(h("div", { class: "setup" }, h("label", {}, "Inspect a local discovery report ", input), archived));
}
