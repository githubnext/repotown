// Illustrative: two policies on the same synthetic enterprise, plus a separate town.
import recipe from "../studies/campaign-portfolio.json" with { type: "json" };
import { trials } from "../studies/study.js";

const seed = recipe.seeds[0];
const arms = ["Independent", "Review"];
const runs = trials(recipe, new URL("../studies/campaign-portfolio.json", import.meta.url))
  .filter(run => run.seed === seed && arms.includes(run.arm));

window.CracktroDeck.slide({
  id: "com-campaign-portfolio", scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#116329, #7ee787);
      --rt-blue: light-dark(#0969da, #79c0ff); background: light-dark(#fff, transparent); }
    .cr-head .kicker, .cr-head .cr-lede { color: var(--rt-muted); }
    .rt-body { grid-template-columns: 860px 1fr; gap: 32px; }
    .rt-side { padding: 12px; font-size: 25px; gap: 18px; }
    .rt-side .rt-note { font-size: 22px; }
    .rt-tags { align-items: center; gap: 12px; }
    .rt-tags b, .rt-tags span { margin-right: auto; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); text-decoration: underline; }
    .rt-btn:disabled { cursor: default; }
    .rt-btn:disabled:not([aria-pressed=true]) { color: var(--rt-muted); background: var(--rt-panel); }
    .rt-table { table-layout: fixed; }
    .rt-table th, .rt-table td { padding: 15px 10px; vertical-align: middle; }
    .rt-table th { color: var(--rt-fg); font: 600 23px/1.3 var(--sans); text-transform: none; letter-spacing: normal; }
    .rt-table thead { background: var(--rt-panel); }
    .rt-table th:first-child { width: 38%; }
    .rt-table thead th:nth-child(2) { border-top: 5px solid var(--rt-blue); }
    .rt-table thead th:last-child { border-top: 5px solid var(--rt-accent); }
    .measure { display: flex; align-items: center; justify-content: space-between; font: 600 26px var(--mono); }
    .measure i { width: 120px; height: 18px; background: var(--rt-blue); transform-origin: left; }
    td:last-child i { background: var(--rt-accent); }
    @media (forced-colors: active) { .measure i { background: CanvasText !important; } }
    .rt-side a { align-self: start; }
    .queue { display: none; }
    :scope[data-cr-reframe] .queue { display: flex; align-items: center; position: absolute;
      gap: 20px; color: var(--rt-accent); font: 700 56px var(--sans); white-space: nowrap; }
    .queue svg { width: 100px; height: 100px; }
  `,
  build({ h, slide, town, button, table }) {
    const t = town({
      title: "Live town · separate example", delay: 0,
      hint: "Play to inspect the pull requests. Which would you review first? Shift+Esc returns here.",
      config: {
        data: { name: "demo/checkout", host: false,
          pulls: [
            { id: "update", number: 1, title: "Update the payments library" },
            { id: "build", number: 2, title: "Cache dependencies to speed up builds" },
            { id: "feature", number: 3, title: "Let shoppers download receipts" },
          ].map(pull => ({ ...pull, state: "open", checks: "success", review: "pending" })) },
        game: { game: "town", seed }, view: { select: "feature" },
      },
    });
    t.resetButton.remove();
    const sims = Object.fromEntries(runs.map(({ arm, model, config }) => [arm, { model, config, seed }]));
    const rows = [
      ["Pipeline backlog", "reviewQueue"], ["Clean product deliveries", "clean"],
    ].map(([label, key]) => ({ label, key, cells: arms.map(() => {
      const bar = h("i", { "aria-hidden": "true" }), text = h("span");
      return { bar, text, el: h("div", { class: "measure" }, bar, text) };
    }) }));
    const results = table(["Each row has its own scale", ...arms], rows.map(r => [r.label, ...r.cells.map(c => c.el)]));
    results.setAttribute("aria-label", "Independent and Review workers on the same synthetic workload");
    const clock = h("span", { class: "rt-note" });
    const status = h("p", { role: "status", "aria-live": "polite", "aria-atomic": "true" });
    const recorded = h("p", { class: "rt-note", hidden: true },
      h("b", {}, `Recorded study · ${recipe.seeds.length} pairs · ${recipe.steps} months. `),
      "Review minus Independent (paired 95% bootstrap intervals): clean deliveries −11.6 (−16.9 to −7.5), backlog −0.5 (−3.4 to +1.8). Only the backlog interval spans zero.");
    const question = "Will Review cut the backlog and deliver more?";
    let prediction, pending, running, due;
    const guesses = ["Yes", "No"].map(text => button(text, null, { onclick() {
      prediction = text;
      for (const b of guesses) b.setAttribute("aria-pressed", String(b.textContent === text));
      run.disabled = step.disabled = pending;
      status.textContent = `Step one month or run all ${recipe.steps}. A tie on either measure counts as No.`;
    } }));
    const step = button("Step", null, { title: "Advance one month", onclick: () => advance(false) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick() {
      if (running) return stop("Stopped. Rerun repeats the comparison from the start.");
      if (!out.sims.clock) return restart(true);
      status.textContent = "Running both policies on the same workload…";
      advance(true);
    } });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    function clear(play = false) {
      running = play;
      pending = step.disabled = run.disabled = true;
      run.textContent = "Run";
      clock.textContent = "Starting two workers…";
      recorded.hidden = true;
      if (!play) prediction = null;
      for (const b of guesses) {
        b.disabled = play;
        b.setAttribute("aria-pressed", String(b.textContent === prediction));
      }
      for (const { cells } of rows) for (const cell of cells) {
        cell.text.textContent = "—";
        cell.bar.style.transform = "scaleX(0)";
      }
      status.textContent = play ? "Replaying the same workload…" : "Make a prediction, then follow both queues month by month.";
    }
    function restart(play) {
      clear(play);
      t.reset();
      out.sims.open().catch(() => {}); // The synchronized group reports initialization failures through onError.
    }
    function failed(error) {
      pending = running = false;
      step.disabled = run.disabled = true;
      for (const b of guesses) b.disabled = true;
      clock.textContent = "Worker error";
      status.textContent = `${error.message}. Reset to retry.`;
    }
    function stop(message) {
      pending = running = false;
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
      for (const { key, cells } of rows) {
        const max = Math.max(1, ...states.map(s => s[key]));
        cells.forEach(({ bar, text }, i) => {
          const value = states[i][key];
          bar.style.transform = `scaleX(${value / max})`;
          text.textContent = window.CracktroMeasurements.format({ value, digits: Number.isInteger(value) ? 0 : 2 });
        });
      }
      if (month === recipe.steps) {
        recorded.hidden = false;
        const [base, review] = states;
        const less = review.reviewQueue < base.reviewQueue, more = review.clean > base.clean;
        const result = less && more ? "Yes" : "No";
        stop(`${result === prediction ? "You called it." : "Not this time."} Review ${less ? "cut" : "didn’t cut"} the backlog and ${more ? "delivered more" : "didn’t deliver more"} clean product changes.`);
      } else if (running) due = window.CracktroDeck.now() + 650;
      else status.textContent = `Month ${month} complete. Step again or run to month ${recipe.steps}.`;
    }
    const out = slide({
      group: "communities", kicker: "The Campaign Portfolio · Synthetic study",
      title: "Can reviewers keep up with three campaigns?",
      lede: "Repo Assist, Dependabot and optimization share reviewers across ten repositories.",
      towns: [t], side: [
        h("p", {}, h("b", {}, "Independent"), " launches campaigns separately. ",
          h("b", {}, "Review"), " checks review capacity first. The backlog includes proposals awaiting implementation, checks, review or deployment."),
        h("div", { class: "rt-tags", role: "group", "aria-label": question }, h("b", {}, question), guesses),
        h("div", { class: "rt-tags" }, clock, step, run, reset),
        results, status, recorded,
        h("a", { class: "rt-btn", href: "../studies.html#campaign-portfolio", target: "_blank", rel: "noopener" },
          "Open the operations center ↗"),
      ],
      enter() { clear(); },
      extra: {
        remaining: () => pending || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0,
        tick(time) { if (running && !pending && time >= due) advance(true); },
      },
      notes: `What: Predict whether Review leaves fewer proposals waiting and delivers more clean product changes in a synthetic enterprise.
Why: Automation proposals and product changes compete for reviewers. A short queue alone doesn’t tell us what shipped.
When: Step or run the matched workers. Use the separate live town to choose which pull request you would review first.`,
    });
    clear();
    out.el.append(window.CracktroDeck.preview(h("div", { class: "queue", role: "img",
      "aria-label": "Three pull requests waiting for review" },
    [1, 2, 3].map(() => window.CracktroDeck.aw.iconSvg("pr", "currentColor")), "→ Review"), "visual"));
    return window.CracktroSim.attach(out, { sims, sync: true, autostart: false, onError: failed,
      ready(_handles, _slide, group) { group.onFrame(show); } });
  },
});
