// Illustrative: the reports, desk workload and recoveries are synthetic.
import recipe from "../studies/security-marketplace.json" with { type: "json" };
import { trials } from "../studies/study.js";

const seed = 7;
const policies = [recipe.reference, "Fixed", "Hybrid", "Shared"];
const runs = trials(recipe, new URL("../studies/security-marketplace.json", import.meta.url))
  .filter(run => run.seed === seed && policies.includes(run.arm));
const fields = [
  ["reports", "Reports filed"],
  ["pending", "Pending tasks"],
  ["verified", "Verified recoveries"],
  ["spent", "Credits spent"],
];

window.CracktroDeck.slide({
  id: "com-security-marketplace",
  scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#1a7f37, #3fb950);
      background: light-dark(#fff, transparent); }
    .rt-body { grid-template-columns: 960px 1fr; gap: 32px; }
    .rt-side { gap: 12px; padding: 18px 22px; border-radius: 18px; background: var(--rt-panel-2); font-size: 24px; }
    .rt-tags { align-items: center; gap: 10px; }
    .rt-tags b { margin-right: auto; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); }
    .rt-btn:disabled { cursor: default; }
    .rt-btn:disabled:not([aria-pressed=true]) { color: var(--rt-muted); }
    .rt-side .rt-note, .clock { font-size: 21px; }
    .clock { margin-left: auto; }
    .rt-table { table-layout: fixed; }
    .rt-table th, .rt-table td { padding: 10px 14px; vertical-align: middle; }
    .rt-table th { font: 600 23px/1.2 var(--sans); text-transform: none; letter-spacing: normal; color: var(--rt-fg); }
    .rt-table th:first-child { width: 125px; }
    .rt-table td { font: 600 28px/1.2 var(--mono); }
    .rt-table :is(th, td):nth-child(4) { background: var(--rt-panel); }
    .rt-table i { display: block; height: 10px; margin-top: 6px; background: var(--rt-muted); transform-origin: left;
      transform: scaleX(0); transition: transform .2s; }
    .rt-table td:nth-child(4) i { background: var(--rt-accent); }
    .rt-side a { align-self: start; }
  `,
  build({ h, slide, town, table, button }) {
    const t = town({
      title: "Live town · separate example", delay: 0,
      hint: "Play to inspect the report and proposed repair. Shift+Esc returns here.",
      config: {
        data: {
          name: "demo/parcel-post", host: false,
          issues: [{ id: "report", number: 1, title: "Report: a parcel shows the wrong address", state: "open" }],
          pulls: [{ id: "repair", number: 2, title: "Match each parcel to its own label", state: "open",
            closes: "report", review: "pending", checks: "success" }],
        },
        game: { game: "town", seed: "parcel-post" },
        view: { select: "repair" },
      },
    });
    t.resetButton.remove();
    const columns = fields.map(([key, label]) => ({
      key, label,
      cells: policies.map(() => ({
        count: h("span"),
        bar: key === "spent" ? null : h("i", { class: "cr-motion", "data-cr-chart-mark": "", "aria-hidden": "true" }),
      })),
    }));
    const results = table(["Policy", ...columns.map(c => c.label)], policies.map((arm, i) => [
      arm, ...columns.map(({ cells }) => [cells[i].count, cells[i].bar]),
    ]));
    results.setAttribute("aria-label", "Security reports, desk workload, verified recoveries and enterprise credits by policy");
    results.setAttribute("data-cr-chart", "security-marketplace");
    window.CracktroDeck.preview(results, "visual");
    function render(batch) {
      for (const { key, cells } of columns) {
        const values = policies.map(arm => batch ? batch[arm].state[key] : 0);
        const max = Math.max(1, ...values);
        cells.forEach(({ count, bar }, i) => {
          count.textContent = batch ? window.CracktroMeasurements.format({ value: values[i] }) : "—";
          if (bar) bar.style.transform = `scaleX(${values[i] / max})`;
        });
      }
    }
    const clockLabel = h("p", { class: "clock" });
    const answer = h("p", { role: "status" });
    const guesses = ["Yes", "No"].map((label, i) => button(label, null, {
      onclick: () => guesses.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j))),
    }));
    const step = button("Step", null, { title: "Advance one day", onclick: () => advance(false) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick: () => advance(true) });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    let autoplay, loading;
    function clear(play = false) {
      autoplay = play;
      loading = true;
      step.disabled = run.disabled = true;
      run.textContent = "Run";
      clockLabel.textContent = "Starting four workers…";
      answer.textContent = "A report can be a duplicate. A recovery needs an independent check.";
      guesses.forEach(b => {
        b.disabled = false;
        b.setAttribute("aria-pressed", "false");
      });
      render(null);
    }
    function restart(play) {
      clear(play);
      t.reset();
      out.sims.open().catch(() => {}); // The synchronized group reports errors through onError.
    }
    function failed(error) {
      loading = false;
      step.disabled = run.disabled = true;
      clockLabel.textContent = "Worker error";
      answer.textContent = `${error.message}. Reset to retry.`;
    }
    function stop() {
      out.sims.close();
      step.disabled = true;
      run.disabled = false;
      run.textContent = "Rerun";
    }
    async function advance(continuous) {
      const clock = out.sims.clock;
      if (!clock) return restart(true);
      if (clock.running) return stop();
      guesses.forEach(b => b.disabled = true);
      step.disabled = true;
      try {
        if (continuous) {
          run.textContent = "Stop";
          clock.start();
        } else {
          run.disabled = true;
          await clock.step();
        }
      } catch (error) {
        if (clock === out.sims.clock) failed(error);
      }
    }
    function show(batch, { step: day }) {
      loading = false;
      clockLabel.textContent = `Worker rerun · seed ${seed} · day ${day}/${recipe.steps}`;
      run.disabled = false;
      step.disabled = out.sims.clock.running;
      if (!day) {
        if (autoplay) advance(true);
        return;
      }
      render(batch);
      if (day === recipe.steps) {
        const shared = batch.Shared.state.verified, hybrid = batch.Hybrid.state.verified;
        const guess = guesses.find(b => b.getAttribute("aria-pressed") === "true");
        const right = guess?.textContent === (shared > hybrid ? "Yes" : "No");
        const verdict = !guess ? "" : right ? "Right! " : "Not this time. ";
        answer.textContent = `${verdict}Independently verified recoveries: Shared ${shared}, Hybrid ${hybrid}.`;
        stop();
      }
    }
    const out = slide({
      group: "communities", kicker: "The Security Marketplace · Synthetic study",
      title: "Count recoveries, not just reports",
      lede: "Fixed offers a flat bounty. Shared pools part of Hybrid’s budget with projects your town depends on.",
      towns: [t],
      side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": "Predict the final recovery count" },
          h("b", {}, "Will Shared verify more recoveries than Hybrid?"), guesses),
        h("div", { class: "rt-tags" }, step, run, reset, clockLabel),
        results, answer,
        h("p", { class: "rt-note" }, "Pending counts desk tasks. Compare bars down each column: zero to today’s largest count. Spending is in enterprise credits."),
        h("p", { class: "rt-note" }, "One synthetic example. No real systems are tested."),
        h("a", { class: "rt-btn", href: "../studies.html#security-marketplace", target: "_blank", rel: "noopener" },
          "Compare all policies ↗"),
      ],
      enter: () => clear(),
      extra: { remaining: () => loading || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0 },
      notes: `What: Four synchronized workers replay synthetic seed 7. The live town shows a separate report and proposed repair, not a worker result.
Why: More reports can mean more work for the desk. Only independently verified recoveries count toward the prediction. No real systems are tested.
When: Predict whether Shared beats Hybrid. Step a day or run to day 30, then compare the pending tasks and enterprise credits alongside verified recoveries.`,
    });
    clear();
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(runs.map(({ arm, model, config, seed }) => [arm, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(handles, _slide, clock) {
        // Stop at the cutoff even when the browser delays the last paint.
        handles[recipe.reference].subscribe(snapshot => {
          if (snapshot.position.step === recipe.steps) clock.pause().catch(() => {});
        });
        clock.onFrame(show);
      },
    });
  },
});
