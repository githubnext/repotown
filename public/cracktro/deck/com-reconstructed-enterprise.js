// The worker rerun, live town and recorded synthetic portfolios have separate clocks.
import recipe from "../studies/reconstructed-enterprise.json" with { type: "json" };
import { trials } from "../studies/study.js";

const pair = trials(recipe, new URL("../studies/reconstructed-enterprise.json", import.meta.url))
  .filter(run => run.seed === 7);
const cutoff = 4;
const fields = [
  ["completed", "Changes finished"], ["unfinished", "Still open"], ["reviews", "New approvals"],
  ["runnerHours", "Runner hours used"], ["wait", "Queue wait (hours)"],
];
const portfolios = [["lean", "1 automation"], ["busy", "5 automations"], ["forecast", "Forecast"]];
const lastWeek = 12;

function forecastReplay({ h, table }) {
  const week = h("b");
  const slider = window.CracktroDeck.rangeInput("Week", { min: 0, max: lastWeek, value: 1 }, draw);
  const prompt = h("p");
  const controls = h("div", { class: "forecast-controls rt-controls" },
    h("label", {}, "Compare week 1 with week 12", week, slider),
    prompt,
    h("p", {}, h("b", {}, "Reconstruction accuracy"), h("br"),
      "Did we capture the starting state, including work in progress?"),
    h("p", {}, h("b", {}, "Predictive validity"), h("br"),
      "Does the forecast match later deliveries it never saw?"),
    h("p", {}, h("b", {}, "Causal validity"), h("br"),
      "Would removing an automation change delivery for a real team? This replay can’t tell us."));
  const bars = portfolios.map(([key, label]) => {
    const fill = h("span");
    const points = h("b");
    return { fill, points, el: h("div", { class: `value-row value-${key}` }, label,
      h("div", { class: "value-track", "aria-hidden": "true" }, fill), points) };
  });
  const metrics = [
    ["Product tasks finished this week", (run, prior) => run.product - prior.product],
    ["Product tasks finished in total", run => run.product],
    ["Upkeep tickets received", run => run.maintenance],
    ["Upkeep still owed (hours)", run => run.debt],
  ];
  const results = table(["Recorded runs", ...portfolios.map(([, label]) => label)],
    metrics.map(([label]) => [label, "—", "—", "—"]));
  const gap = h("p", { role: "status" });
  const content = h("div", { class: "forecast-results" },
    h("b", {}, "Delivered value · 10 points per finished product task"),
    bars.map(bar => bar.el), results, gap);
  const message = h("p", { role: "status" });
  const stage = h("div", { class: "forecast" }, message, content);
  let rows, scale, loading, diagnose;
  function draw() {
    const index = slider.valueAsNumber;
    week.textContent = `Week ${index}`;
    if (!rows) return;
    const row = rows[index];
    const previous = rows[Math.max(0, index - 1)];
    portfolios.forEach(([key], i) => {
      const run = row[key];
      bars[i].fill.style.width = `${100 * run.value / scale}%`;
      bars[i].points.textContent = run.value;
      metrics.forEach(([, read], j) => {
        const tr = results.tBodies[0].rows[j];
        tr.hidden = j >= 2 && !diagnose;
        tr.cells[i + 1].textContent = read(run, previous[key]);
      });
    });
    const difference = (sample, key) => sample.forecast.value - sample[key].value;
    const change = key => index > 1 ? `${difference(rows[1], key)} → ${difference(row, key)}` : difference(row, key);
    const period = index > 1 ? `Week 1 → week ${index}` : `Week ${index}`;
    gap.replaceChildren(h("b", {}, `${period} · Forecast minus delivered value (points)`),
      h("br"), `1 automation: ${change("lean")} · 5 automations: ${change("busy")}`);
  }
  async function show(reveal) {
    diagnose = reveal;
    slider.value = String(reveal ? lastWeek : 1);
    prompt.textContent = reveal
      ? "The forecast skips upkeep. Each automation can add repair tickets that compete with product work for the same team."
      : "Can one forecast fit both repositories? Move the slider. What work might the forecast be missing? Choose Diagnose to check.";
    draw();
    if (rows || loading) return;
    loading = true;
    slider.disabled = content.hidden = true;
    message.textContent = "Loading recorded synthetic runs…";
    try {
      const response = await fetch("../adequacy-demo.json");
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (data.rows?.length !== lastWeek + 1 || !data.rows.every((row, i) =>
        row.week === i && portfolios.every(([key]) =>
          ["product", "value", "maintenance", "debt"].every(field => Number.isFinite(row[key]?.[field]))))) {
        throw new Error();
      }
      rows = data.rows;
      scale = Math.max(1, ...rows.flatMap(row => portfolios.map(([key]) => row[key].value)));
      message.hidden = true;
      slider.disabled = content.hidden = false;
      draw();
    } catch {
      message.textContent = "Recorded runs unavailable. Select Forecast to retry.";
    } finally {
      loading = false;
    }
  }
  return { controls, stage, show, loading: () => loading };
}

window.CracktroDeck.slide({
  id: "com-reconstructed-enterprise",
  scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-green: light-dark(#1a7f37, #3fb950);
      background: light-dark(#fff, transparent); }
    .cr-head .kicker { color: light-dark(#424a53, #9198a1); }
    .cr-head .cr-lede { color: var(--rt-muted); max-width: 1700px; font-size: 30px; }
    .rt-body { grid-template-columns: 710px 1fr; gap: 32px; }
    .rt-side { gap: 10px; padding: 16px; background: var(--rt-panel-2); border-radius: 18px; font-size: 24px; }
    .reconstruction, .forecast-controls, .forecast-results { display: grid; gap: 12px; }
    .forecast-controls { gap: 24px; }
    .forecast-controls label { font-size: 24px; }
    .forecast { padding: 28px; border: 2px solid var(--rt-line); border-radius: 18px;
      background: var(--rt-panel-2); color: var(--rt-fg); font: 500 26px/1.35 var(--sans); }
    .forecast-results { gap: 20px; }
    .forecast-results > b { font-size: 32px; }
    .forecast-results p { margin: 0; }
    .forecast-results .rt-table { margin: 12px 0; }
    .value-row { display: grid; grid-template-columns: 208px 1fr 108px; align-items: center; gap: 12px; }
    .value-row b { text-align: right; font: 700 28px var(--mono); }
    .value-track { height: 26px; background: var(--rt-panel); }
    .value-track span { display: block; height: 100%; background: var(--rt-muted); }
    .value-lean .value-track span { background: light-dark(#0969da, #79c0ff); }
    .value-busy .value-track span { background: light-dark(#bc4c00, #ffa657); }
    .rt-side > [hidden], .rt-stage > [hidden], .forecast-results[hidden] { display: none; }
    .rt-side .rt-note { font-size: 21px; }
    .rt-side a { color: var(--rt-fg); text-underline-offset: 4px; }
    .rt-tags { align-items: center; gap: 12px; }
    .rt-tags b { margin-left: auto; }
    .rt-side button:disabled { color: var(--rt-muted); border-color: var(--rt-line); cursor: default; }
    .rt-side button[aria-pressed="true"] { background: var(--rt-panel); color: var(--rt-fg); border-color: var(--rt-green); }
    .rt-side button[aria-pressed="true"]::before { content: "✓"; }
    .rt-table tr > * { padding: 7px 12px; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table th { font: 600 22px/1.3 var(--sans); text-transform: none; letter-spacing: normal; color: var(--rt-fg); }
    .rt-table td { font: 600 23px/1.3 var(--mono); }
    .rt-table tbody tr:first-child { background: var(--rt-panel); }
    .rt-table tbody tr:first-child > * { font-size: 30px; }
    .rt-frame .cr-live { width: max-content; height: auto; }
    .change { display: none; }
    :scope[data-cr-reframe] .change { display: block; position: absolute; width: 240px; height: 240px; color: var(--rt-green); }
  `,
  build({ h, slide, runnerTown, table, button }) {
    const { t, resetTown } = runnerTown({
      name: "demo/rides", seed: "rides", pull: "coaster", title: "Add a roller coaster",
      workflow: "Ride checks", jobs: ["build", "test"], slots: 1,
      hint: "Separate clock. Dispatch two jobs and see which one waits.",
    });
    t.resetButton.remove();

    const predictions = ["Resume", "Tie", "Restart"].map(label => button(label, null, {
      "aria-pressed": "false", onclick() {
        for (const choice of predictions) choice.setAttribute("aria-pressed", String(choice === this));
      },
    }));
    const results = table(["Worker rerun", ...pair.map(run => run.arm)],
      fields.map(([, label]) => [label, "—", "—"]));
    const time = h("b");
    const status = h("p", { role: "status", "aria-live": "polite" });
    const step = button("Step 1 hour", null, { class: "rt-btn rt-primary", onclick: () => {
      step.disabled = true;
      for (const choice of predictions) choice.disabled = true;
      const clock = out.sims.clock;
      clock.step().catch(error => { if (clock === out.sims.clock) failed(error); });
    } });
    const reset = button("Reset", "reset", {
      onclick: () => window.CracktroDeck.deck().go("com-reconstructed-enterprise", { restart: true }),
    });
    let loading;
    function failed(error) {
      loading = false;
      step.disabled = true;
      time.textContent = "Worker error";
      status.textContent = `${error.message} Reset to retry.`;
    }
    function show(batch, { step: hour }) {
      loading = false;
      time.textContent = `Seed ${pair[0].seed} · Hour ${hour} / ${cutoff}`;
      step.disabled = hour === cutoff;
      pair.forEach(({ arm }, i) => fields.forEach(([key], j) => {
        results.tBodies[0].rows[j].cells[i + 1].textContent = batch[arm].state[key];
      }));
      const resume = batch.Reconstructed.state.completed;
      const restart = batch.Simplified.state.completed;
      if (!hour) {
        status.textContent = "Both start with three open changes. No new work arrives.";
      } else if (hour < cutoff) {
        const question = [
          "Which change could finish without a new vote?",
          "Does less time in the queue mean more work got done?",
          "Does a new approval count as a finish yet?",
        ][hour - 1];
        status.textContent = `Hour ${hour}: ${resume} finished after resuming, ${restart} after restarting. ${question}`;
      } else {
        const winner = resume === restart ? "Tie" : resume > restart ? "Resume" : "Restart";
        const guess = predictions.find(choice => choice.getAttribute("aria-pressed") === "true");
        const verdict = !guess ? "" : guess.textContent === winner ? "You called it! " : "Not quite. ";
        status.textContent = `${verdict}By hour ${hour}, ${resume} finished after resuming and ${restart} after restarting. The earlier approval counts only when we resume.`;
      }
    }
    const reconstruction = h("div", { class: "reconstruction" },
      h("p", {}, h("b", {}, "Reconstructed: "), "resume where we left off.", h("br"),
        h("b", {}, "Simplified: "), "restart all three from scratch."),
      h("p", {}, "Predict: which finishes more changes by hour 4?"),
      h("div", { class: "rt-tags", role: "group", "aria-label": "Your prediction" }, predictions),
      h("div", { class: "rt-tags" }, step, reset, time),
      results, status);
    const replay = forecastReplay({ h, table });
    const lede = h("span");
    const tabs = ["Reconstruct", "Forecast", "Diagnose"].map((label, i) =>
      button(label, null, { onclick: () => select(i) }));
    function select(index) {
      tabs.forEach((tab, i) => tab.setAttribute("aria-pressed", String(index === i)));
      reconstruction.hidden = t.el.hidden = index !== 0;
      replay.controls.hidden = replay.stage.hidden = index === 0;
      lede.textContent = index === 0
        ? "One check has two hours left on the only runner. A second waits. The third change already has approval."
        : "Same team, same incoming requests, same starting pace. One repository has one automation. The other has five.";
      if (index !== 0) replay.show(index === 2);
    }
    const out = slide({
      group: "communities", kicker: "The Reconstructed Enterprise · Synthetic study",
      title: "A forecast can start right and still go wrong",
      lede, towns: [t], stateTabs: tabs,
      stage: h("div", { class: "rt-stage" }, t.el, replay.stage),
      side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": "Study view" }, tabs),
        reconstruction, replay.controls,
        h("p", { class: "rt-note" }, "Synthetic examples. ",
          h("a", { href: "../studies.html#calibration-reconstruction", target: "_blank", rel: "noopener" }, "Reconstruction dashboard ↗")),
      ],
      enter() {
        select(0);
        resetTown();
        loading = step.disabled = true;
        time.textContent = "Starting workers…";
        status.textContent = "";
        for (const choice of predictions) {
          choice.disabled = false;
          choice.setAttribute("aria-pressed", "false");
        }
        for (const cell of results.querySelectorAll("td")) cell.textContent = "—";
      },
      extra: { remaining: () => t.el.hidden ? Number(replay.loading())
        : loading || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0 },
      notes: `What: Resume or restart three synthetic changes on one runner. Then compare separate recorded synthetic repositories with one or five automations and a forecast without upkeep.
Why: Recovering work in progress tests reconstruction accuracy. Matching unseen deliveries tests predictive validity. Causal validity requires evidence about what changing automation would do, not just a forecast gap.
When: Step through four hours or dispatch jobs on the town’s separate clock. Choose Forecast to compare week one with week twelve. Diagnose reveals new upkeep tickets and remaining debt.`,
    });
    out.el.append(window.CracktroDeck.preview(h("div", { class: "change", role: "img", "aria-label": "Pull request" },
      window.CracktroDeck.aw.iconSvg("pr", "currentColor")), "visual"));
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(pair.map(({ arm, model, config, seed }) => [arm, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(_sims, _slide, clock) { clock.onFrame(show); },
    });
  },
});
