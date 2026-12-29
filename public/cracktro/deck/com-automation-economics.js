// Illustrative matched year. The embedded town is a separate inspection example.
import recipe from "../studies/automation-economics.json" with { type: "json" };
import { trials } from "../studies/study.js";

const runs = trials(recipe, new URL("../studies/automation-economics.json", import.meta.url))
  .filter(run => run.seed === 7 && ["Manual", "Local"].includes(run.arm));

window.CracktroDeck.slide({
  id: "com-automation-economics", scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#1a7f37, #3fb950);
      background: light-dark(#fff, transparent); }
    .rt-body { grid-template-columns: 960px 1fr; gap: 32px; }
    .rt-side { gap: 18px; padding: 22px; background: var(--rt-panel-2); font-size: 24px; }
    .rt-tags { align-items: center; gap: 12px; }
    .rt-tags b { margin-right: auto; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); }
    .rt-btn:disabled:not([aria-pressed=true]) { color: var(--rt-muted); }
    .rt-table th { font: 600 22px/1.3 var(--sans); color: var(--rt-fg); text-transform: none; letter-spacing: normal; }
    .rt-table td { font: 600 26px/1.4 var(--mono); }
    .rt-side a { align-self: start; }
  `,
  build({ h, slide, town, table, button }) {
    const t = town({ title: "Live town · separate example", delay: 0,
      hint: "Inspect the release workflow proposal. Who still needs to approve it? Shift+Esc returns here.",
      config: { data: { name: "demo/parcel", host: false,
        pulls: [{ id: "notes", number: 1, title: "Automate the weekly release notes", state: "open",
          checks: "success", review: "pending" }] },
      game: { game: "town", seed: 7 }, view: { select: "notes" } } });
    t.resetButton.remove();
    const rows = runs.map(({ arm }) => ({ arm, gross: h("span"), hours: h("span"), product: h("span") }));
    const results = table(["Team", "Saved (h)", "Spent (h)", "Shipped"],
      rows.map(r => [r.arm, r.gross, r.hours, r.product]));
    results.setAttribute("aria-label", "Manual hours saved, automation hours spent and product changes delivered");
    window.CracktroDeck.preview(results, "visual");
    const label = h("span"), answer = h("p", { role: "status" });
    const guesses = ["Yes", "No"].map((text, i) => button(text, null, {
      onclick: () => guesses.forEach((el, j) => el.setAttribute("aria-pressed", String(i === j))),
    }));
    let running, loading;
    const step = button("Step", null, { onclick: () => advance(false) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick: () => running ? stop() : advance(true) });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    function clear(play = false) {
      running = play;
      loading = run.disabled = step.disabled = true;
      run.textContent = "Run";
      label.textContent = "Starting workers…";
      answer.textContent = "Predict first, then step a week or run the whole year.";
      for (const el of guesses) { el.disabled = false; el.setAttribute("aria-pressed", "false"); }
      for (const r of rows) for (const el of [r.gross, r.hours, r.product]) el.textContent = "—";
    }
    function failed(error) {
      loading = running = false;
      step.disabled = run.disabled = true;
      answer.textContent = `${error.message}. Reset to retry.`;
    }
    function restart(play) {
      clear(play);
      t.reset();
      out.sims.open().catch(failed);
    }
    function stop() {
      running = false;
      out.sims.close();
      step.disabled = true;
      run.disabled = false;
      run.textContent = "Rerun";
    }
    async function advance(play) {
      const clock = out.sims.clock;
      if (!clock) return restart(true);
      running = play;
      for (const el of guesses) el.disabled = true;
      step.disabled = true;
      run.disabled = !play;
      if (play) run.textContent = "Stop";
      try { await clock.step(); }
      catch (error) { if (out.sims.clock === clock) failed(error); }
    }
    function show(batch, { step: week }) {
      label.textContent = `Seed 7 · week ${week}/${recipe.steps}`;
      loading = run.disabled = false;
      step.disabled = running;
      if (week) for (const row of rows) {
        for (const key of ["gross", "hours", "product"]) row[key].textContent = batch[row.arm].state[key];
      }
      if (week === recipe.steps) {
        const ahead = batch.Local.state.product > batch.Manual.state.product;
        const guess = guesses.find(el => el.getAttribute("aria-pressed") === "true");
        const verdict = guess ? (guess.textContent === "Yes") === ahead ? "Right! " : "Not this time. " : "";
        answer.textContent = `${verdict}Local recovered ${batch.Local.state.net} hours net. Compare shipped changes, not workflow counts.`;
        stop();
      } else if (running) advance(true);
    }
    const out = slide({
      group: "communities", kicker: "The Automation Tax · Synthetic study",
      title: "Will the workflow pay for itself?",
      lede: "Local automates recurring work. Manual does it by hand. Both face the same changes for a year.",
      towns: [t], side: [
        h("div", { class: "rt-tags" }, h("b", {}, "Will Local ship more changes?"), guesses),
        h("div", { class: "rt-tags" }, step, run, reset, label), results,
        h("p", {}, "Only accepted work saves hours. The team spends time building, reviewing and repairing workflows."),
        answer, h("a", { class: "rt-btn", href: "../automation-economics.html", target: "_blank", rel: "noopener" }, "Play The Automation Tax ↗"),
      ],
      enter: () => clear(),
      extra: { remaining: () => loading || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0 },
      notes: `What: Two workers replay a synthetic year. The town illustrates a separate review.
Why: Savings from accepted work must cover maintenance and review.
When: Predict before running, then compare product delivery at week 52.`,
    });
    clear();
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(runs.map(({ arm, model, seed, config }) => [arm, { model, seed, config }])),
      sync: true, autostart: false, onError: failed,
      ready(_handles, _slide, clock) { clock.onFrame(show); },
    });
  },
});
