// Illustrative: the checkout puzzle is separate from the paired synthetic study.
import recipe from "../studies/monoculture.json" with { type: "json" };
import { trials } from "../studies/study.js";

const seed = 7;
const arms = [recipe.reference, "Independent"];
const pair = trials(recipe, new URL("../studies/monoculture.json", import.meta.url))
  .filter(run => run.seed === seed && arms.includes(run.arm));

window.CracktroDeck.slide({
  id: "com-monoculture",
  scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#116329, #7ee787);
      --rt-blue: light-dark(#0969da, #79c0ff); background: light-dark(#fff, transparent); }
    .rt-body { grid-template-columns: 930px 1fr; gap: 32px; }
    .rt-side { padding: 10px 20px; gap: 8px; font-size: 24px; background: var(--rt-panel-2); border-radius: 18px; }
    .rt-tags { align-items: center; gap: 10px; }
    .rt-tags b { margin-right: auto; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); }
    .rt-btn:disabled { cursor: default; }
    .rt-btn:disabled:not([aria-pressed=true]) { background: var(--rt-panel); color: var(--rt-muted); }
    .rt-side .rt-note, .clock { font-size: 21px; line-height: 1.3; }
    .clock { margin-left: auto; font-variant-numeric: tabular-nums; }
    .rt-table { table-layout: fixed; }
    .rt-table th, .rt-table td { padding: 5px 10px; vertical-align: middle; }
    .rt-table th { color: var(--rt-fg); font: 600 22px/1.25 var(--sans); text-transform: none; letter-spacing: normal; }
    .rt-table thead { background: var(--rt-panel); }
    .rt-table thead th:nth-child(2) { border-top: 5px solid var(--rt-blue); }
    .rt-table thead th:last-child { border-top: 5px solid var(--rt-accent); }
    .metric { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 8px; font: 600 22px/1.25 var(--mono); }
    .metric i { width: 112px; height: 14px; transform-origin: left; transform: scaleX(0); background: var(--rt-blue); }
    td:last-child .metric i { background: var(--rt-accent); }
    @media (prefers-reduced-motion: no-preference) { .metric i { transition: transform .12s; } }
    @media (forced-colors: active) { .metric i { background: CanvasText !important; } }
    .rt-side a { align-self: start; }
    .check { display: none; }
    :scope[data-cr-reframe] .check { display: block; position: absolute; width: 240px; height: 240px; color: var(--rt-accent); }
  `,
  build({ h, town, slide, button, table }) {
    const data = {
      name: "demo/checkout", host: false,
      issues: [{ id: "rule", number: 1, title: "Take 20% off a 100-credit ticket", state: "open",
        body: "The sale saves the buyer 20 credits. The final price should be 80." }],
      pulls: [{ id: "review", number: 2, title: "Set the sale price to 90 credits", state: "open",
        body: "Web, mobile and kiosk reviewers all got 90. Each checked the same row in prices.csv. Compare it with the sale rule in issue #1.",
        review: "approved", checks: "success", closes: "rule" }],
    };
    const t = town({
      title: "Live town · separate puzzle", delay: 0,
      hint: "Play to inspect the approved price. Switch to Rule to check the math. Shift+Esc returns here.",
      variants: ["Review", "Rule"].map(label => ({ label, config: {
        data, game: { game: "town", seed: "checkout" }, view: { select: label.toLowerCase() },
      } })),
    });
    t.resetButton.remove();
    const metrics = [
      ["peakLoss", "Worst weekly loss"], ["loss", "Total loss"], ["affected", "Most repos hit at once"],
      ["effective", "Effective checks / 3"], ["evidenceHHI", "Source concentration"],
      ["delivered", "Delivered"], ["spent", "Credits spent"],
    ].map(([key, label]) => ({
      key, label, cells: arms.map(() => {
        const bar = h("i", { class: "cr-motion", "data-cr-chart-mark": "", "aria-hidden": "true" });
        const value = h("span");
        return { bar, value, el: h("div", { class: "metric" }, bar, value) };
      }),
    }));
    const results = table(["Same workload", ...arms], metrics.map(row => [row.label, ...row.cells.map(c => c.el)]));
    results.setAttribute("aria-label", "Worker rerun. Compare the two sources within each row.");
    results.setAttribute("data-cr-chart", "monoculture");
    const clockLabel = h("p", { class: "clock" });
    const status = h("p", { role: "status", "aria-atomic": "true" });
    const recorded = h("p", { class: "rt-note" }, "Recorded study · 8 synthetic pairs: separate sources cut worst-week loss by 13.5 value units on average (95% interval: 7.38–19.63).");
    const question = "Will separate sources cut the worst weekly loss?";
    let prediction, loading, running;
    const choices = ["Yes", "No"].map(label => button(label, null, {
      onclick: () => {
        prediction = label;
        choices.forEach(b => b.setAttribute("aria-pressed", String(b.textContent === label)));
        step.disabled = run.disabled = loading;
      },
    }));
    const step = button("Step", null, { title: "Advance both teams one week", onclick: () => advance(false) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick: () => {
      if (running) stop("Stopped. Rerun repeats your prediction on the same workload.");
      else if (out.sims.clock) advance(true);
      else restart(true);
    } });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });

    function clear(replay = false) {
      recorded.hidden = true;
      running = replay;
      if (!replay) prediction = null;
      loading = step.disabled = run.disabled = true;
      run.textContent = "Run";
      clockLabel.textContent = "Starting two workers…";
      status.textContent = replay ? "Replaying the same workload." : "Predict Yes or No, then Step one week or Run both teams.";
      for (const b of choices) {
        b.disabled = replay;
        b.setAttribute("aria-pressed", String(b.textContent === prediction));
      }
      for (const { cells } of metrics) for (const { bar, value } of cells) {
        value.textContent = "—";
        bar.style.transform = "scaleX(0)";
      }
    }
    function restart(replay) {
      clear(replay);
      t.variants[0].click();
      out.sims.open().catch(() => {}); // Startup errors reach onError.
    }
    function stop(message) {
      running = false;
      out.sims.close();
      step.disabled = true;
      run.disabled = false;
      run.textContent = "Rerun";
      status.textContent = message;
    }
    function failed(error) {
      stop(`${error.message}. Reset to retry.`);
      loading = false;
      run.disabled = true;
      choices.forEach(b => b.disabled = true);
      clockLabel.textContent = "Worker error";
    }
    function advance(continuous) {
      running = continuous;
      step.disabled = true;
      run.disabled = !running;
      run.textContent = running ? "Stop" : "Run";
      choices.forEach(b => b.disabled = true);
      if (running) status.textContent = "Watch for several repositories taking a hit in the same week.";
      next();
    }
    function next() {
      const clock = out.sims.clock;
      clock.step().catch(error => {
        if (clock === out.sims.clock) failed(error);
      });
    }
    function show(batch) {
      loading = false;
      const states = arms.map(arm => batch[arm]?.state);
      const [shared, independent] = states;
      if (!shared || !independent || !Number.isInteger(shared.week) || shared.week !== independent.week) {
        return failed(new Error("Missing matched week"));
      }
      const { week } = shared;
      clockLabel.textContent = `Worker rerun · seed ${seed} · week ${week}/${recipe.steps}`;
      step.disabled = running || !prediction;
      run.disabled = !prediction;
      if (!week) {
        if (running) advance(true);
        return;
      }
      for (const { key, cells } of metrics) {
        if (!states.every(state => Number.isFinite(state[key]))) return failed(new Error(`Missing ${key}`));
        const max = Math.max(1, shared[key], independent[key]);
        cells.forEach(({ bar, value }, i) => {
          const n = states[i][key];
          value.textContent = String(Number(n.toFixed(3)));
          bar.style.transform = `scaleX(${n / max})`;
        });
      }
      if (week === recipe.steps) {
        recorded.hidden = false;
        const answer = independent.peakLoss < shared.peakLoss ? "Yes" : "No";
        const verdict = prediction === answer ? "You called it!" : "Not this time.";
        stop(`${verdict} ${answer} for seed ${seed}. Worst week: ${shared.peakLoss} shared vs ${independent.peakLoss} separate.`);
      } else if (running) next();
      else status.textContent = `Week ${week}. Step again or Run to week ${recipe.steps}.`;
    }
    const out = slide({
      group: "communities", kicker: "Monoculture · Synthetic study",
      title: "Three reviewers, one answer sheet",
      lede: "All three approved a price of 90 credits. They checked the same spreadsheet. What if each set of tools used its own source?",
      towns: [t],
      side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": question }, h("b", {}, question), choices),
        h("div", { class: "rt-tags" }, step, run, reset, clockLabel),
        results,
        h("p", { class: "rt-note" }, "Compare bars within a row. A concentration of 1 means all checks use one source."),
        recorded,
        status,
        h("a", { class: "rt-btn", href: "../monoculture.html?seed=7", target: "_blank", rel: "noopener" }, "Explore the portfolio ↗"),
      ],
      enter: () => clear(),
      extra: { remaining: () => loading || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0 },
      notes: `What: Two workers replay the same synthetic workload. The live checkout town is a separate puzzle.
Why: Three reviewers who copy a single wrong answer can miss the same mistake together.
When: Compare the approved price with the sale rule. Predict, run and compare the worst week, then check delivery and spending. One seed cannot establish a general effect.`,
    });
    clear();
    out.el.append(window.CracktroDeck.preview(h("div", { class: "check", role: "img", "aria-label": "Review check" },
      window.CracktroDeck.aw.iconSvg("check", "currentColor")), "visual"));
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(pair.map(({ arm, model, config, seed }) => [arm, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(_handles, _slide, clock) { clock.onFrame(show); },
    });
  },
});
