// Illustrative: a matched synthetic year, not observed customer data.
import recipe from "../studies/security-campaigns.json" with { type: "json" };
import { trials } from "../studies/study.js";

const seed = 7;
const arms = ["Annual", "Continuous"];
const runs = trials(recipe, new URL("../studies/security-campaigns.json", import.meta.url));
const sims = Object.fromEntries(arms.map(label => {
  const name = label === "Annual" ? "The Annual Pen Test" : label;
  const { model, config } = runs.find(run => run.seed === seed && run.arm === name);
  return [label, { model, config, seed }];
}));

window.CracktroDeck.slide({
  id: "com-security-campaigns", scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#116329, #7ee787);
      --rt-blue: light-dark(#0969da, #79c0ff); background: light-dark(#fff, transparent); }
    .cr-head .kicker, .cr-head .cr-lede { color: var(--rt-muted); }
    .rt-body { grid-template-columns: 850px 1fr; gap: 32px; }
    .rt-side { padding: 10px; font-size: 25px; gap: 16px; }
    .rt-side .rt-note { font-size: 22px; }
    .rt-tags { align-items: center; gap: 12px; }
    .rt-tags > :first-child { margin-right: auto; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); text-decoration: underline; }
    .rt-btn:disabled { cursor: default; }
    .rt-btn:disabled:not([aria-pressed=true]) { color: var(--rt-muted); background: var(--rt-panel); }
    .rt-table { table-layout: fixed; }
    .rt-table th { color: var(--rt-fg); font: 600 23px/1.3 var(--sans); text-transform: none; letter-spacing: normal; }
    .rt-table thead { background: var(--rt-panel); }
    .rt-table th:first-child { width: 38%; }
    .rt-table td, .rt-table th:not(:first-child) { text-align: right; }
    .rt-table td, .exposure strong { font: 600 24px/1.25 var(--mono); }
    .exposure { display: grid; gap: 8px; }
    .exposure-row { display: grid; grid-template-columns: 150px 1fr 230px; align-items: center; gap: 12px; font-size: 23px; }
    .exposure-row strong { text-align: right; }
    .exposure-row i { height: 22px; background: var(--rt-blue); transform-origin: left; }
    .exposure-row:last-child i { background: var(--rt-accent); }
    @media (forced-colors: active) { .exposure-row i { background: CanvasText !important; } }
    .rt-side a { align-self: start; }
    .repair { display: none; }
    :scope[data-cr-reframe] .repair { display: block; position: absolute;
      color: var(--rt-accent); font: 700 64px var(--sans); white-space: nowrap; }
  `,
  build({ h, slide, town, button, table }) {
    const t = town({
      title: "Live town · separate example", delay: 0,
      hint: "Play to inspect the checkout repair. What’s waiting for review? Shift+Esc returns here.",
      config: {
        data: { name: "demo/checkout", host: false,
          issues: [{ id: "report", number: 1, title: "Review access to receipts", state: "open" }],
          pulls: [{ id: "repair", number: 2, title: "Limit receipts to the account owner",
            state: "open", checks: "success", review: "pending" }] },
        game: { game: "town", seed }, view: { select: "repair" },
      },
    });
    t.resetButton.remove();
    const rows = [
      ["Assessments", "assessments"], ["Findings", "findings"], ["Verified repairs", "verified"],
    ].map(([label, key]) => ({ label, key, cells: arms.map(() => h("span")) }));
    const counts = table(["Year to date", ...arms], rows.map(r => [r.label, ...r.cells]));
    counts.setAttribute("aria-label", "Assessment activity and verified repairs by schedule");
    const exposure = arms.map(label => {
      const bar = h("i", { "aria-hidden": "true" }), value = h("strong");
      return { bar, value, el: h("div", { class: "exposure-row" }, h("span", {}, label), bar, value) };
    });
    const clock = h("span", { class: "rt-note" });
    const status = h("p", { role: "status", "aria-live": "polite", "aria-atomic": "true" });
    const question = "Will Continuous cut exposure by year end?";
    let prediction, pending, running, due;
    const guesses = ["Yes", "No"].map(answer => button(answer, null, { onclick() {
      prediction = answer;
      for (const b of guesses) b.setAttribute("aria-pressed", String(b.textContent === answer));
      step.disabled = run.disabled = pending;
      status.textContent = `Step one month or run all ${recipe.steps}. A tie counts as No.`;
    } }));
    const step = button("Step", null, { title: "Advance one month", onclick: () => advance(false) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick() {
      if (running) return stop("Stopped at the last matched month. Rerun starts the year again.");
      if (!out.sims.clock) return restart(true);
      status.textContent = "Running both schedules on the same workload…";
      advance(true);
    } });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    function clear(play = false) {
      running = play;
      pending = step.disabled = run.disabled = true;
      run.textContent = "Run";
      clock.textContent = "Starting both workers…";
      if (!play) prediction = null;
      for (const b of guesses) {
        b.disabled = play;
        b.setAttribute("aria-pressed", String(b.textContent === prediction));
      }
      for (const row of rows) for (const cell of row.cells) cell.textContent = "—";
      for (const { bar, value } of exposure) {
        bar.style.transform = "scaleX(0)";
        value.textContent = "—";
      }
      status.textContent = play ? "Replaying the same year…" : "Predict first. Then compare customer-weeks, not just reports.";
    }
    function restart(play) {
      clear(play);
      t.reset();
      out.sims.open().catch(() => {}); // Initialization errors reach onError.
    }
    function failed(error) {
      running = pending = false;
      step.disabled = run.disabled = true;
      for (const b of guesses) b.disabled = true;
      clock.textContent = "Worker error";
      status.textContent = `${error.message}. Reset to retry.`;
    }
    function stop(message) {
      running = pending = false;
      out.sims.close();
      step.disabled = true;
      run.disabled = false;
      run.textContent = "Rerun";
      status.textContent = message;
    }
    function advance(play) {
      const group = out.sims.clock;
      running = play;
      pending = step.disabled = true;
      run.disabled = !play;
      for (const b of guesses) b.disabled = true;
      if (play) run.textContent = "Stop";
      group.step().catch(error => { if (group === out.sims.clock) failed(error); });
    }
    function show(batch, { step: month }) {
      pending = false;
      clock.textContent = `Worker rerun · seed ${seed} · month ${month}/${recipe.steps}`;
      run.disabled = !prediction;
      step.disabled = running || !prediction;
      if (!month) {
        if (running) advance(true);
        return;
      }
      const states = arms.map(arm => batch[arm].state);
      const format = value => window.CracktroMeasurements.format({ value, digits: Number.isInteger(value) ? 0 : 2 });
      for (const { key, cells } of rows) cells.forEach((cell, i) => { cell.textContent = format(states[i][key]); });
      const values = states.map(s => s.customerExposure);
      const max = Math.max(...values);
      exposure.forEach(({ bar, value }, i) => {
        bar.style.transform = `scaleX(${max ? values[i] / max : 0})`;
        value.textContent = format(values[i]);
      });
      if (month === recipe.steps) {
        const [annual, continuous] = values;
        const result = continuous < annual ? "Yes" : "No";
        const comparison = continuous === annual ? "Exposure tied." :
          `Continuous left customers exposed for ${continuous < annual ? "less" : "more"} time.`;
        stop(`${result === prediction ? "You called it." : "Not this time."} ${comparison} One seed isn’t a forecast.`);
      } else if (running) due = window.CracktroDeck.now() + 650;
      else status.textContent = `Month ${month}: Annual ${format(values[0])}, Continuous ${format(values[1])} customer-weeks.`;
    }
    const out = slide({
      group: "communities", kicker: "Continuous Agentic Security Campaigns · Synthetic · Exploratory",
      title: "Do more security checks mean less exposure?",
      lede: "Agents can file a report today. Customers may still be waiting for a fix next week.",
      towns: [t], side: [
        h("p", {}, h("b", {}, "Annual"), " tests once a year. ", h("b", {}, "Continuous"),
          " checks more often. Both face the same workload and repair capacity."),
        h("div", { class: "rt-tags", role: "group", "aria-label": question }, h("b", {}, question), guesses),
        h("div", { class: "rt-tags" }, clock, step, run, reset),
        counts,
        h("div", { class: "exposure" }, h("b", {}, "Customer exposure · customer-weeks"),
          exposure.map(e => e.el)),
        status,
        h("a", { class: "rt-btn", href: "../studies.html#security-campaigns", target: "_blank", rel: "noopener" },
          "Explore the full study ↗"),
      ],
      enter() { clear(); },
      extra: {
        remaining: () => pending || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0,
        tick(time) { if (running && !pending && time >= due) advance(true); },
      },
      notes: `What: Compare annual and continuous security assessments in one exploratory synthetic year.
Why: A finding is a report. A repair still needs verification. One customer exposed for one week adds one customer-week.
When: Predict, then step through the matched workers. Inspect the pending repair in the separate live town.`,
    });
    clear();
    out.el.append(window.CracktroDeck.preview(h("div", { class: "repair" }, "Finding ≠ verified repair"), "visual"));
    return window.CracktroSim.attach(out, { sims, sync: true, autostart: false, onError: failed,
      ready(_handles, _slide, group) { group.onFrame(show); } });
  },
});
