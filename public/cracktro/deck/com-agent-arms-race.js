// Illustrative: the deliveries, queues and verified repairs are synthetic.
import recipe from "../studies/agent-arms-race.json" with { type: "json" };
import { trials } from "../studies/study.js";

const seed = 7;
const policies = [recipe.reference, "Development", "Symmetric", "Independent", "Reserved", "Adaptive"];
const runs = trials(recipe, new URL("../studies/agent-arms-race.json", import.meta.url))
  .filter(run => run.seed === seed && policies.includes(run.arm));
const early = 14, late = recipe.steps - early;

window.CracktroDeck.slide({
  id: "com-agent-arms-race",
  scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#1a7f37, #3fb950);
      background: light-dark(#fff, transparent); }
    .rt-body { grid-template-columns: 974px 1fr; gap: 28px; }
    .rt-side { gap: 10px; padding: 10px 18px; border-radius: 18px; background: var(--rt-panel-2); font-size: 24px; }
    .rt-tags { align-items: center; gap: 10px; }
    .rt-tags b { margin-right: auto; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); }
    .rt-btn:disabled { cursor: default; }
    .rt-btn:disabled:not([aria-pressed=true]) { color: var(--rt-muted); }
    .rt-side .rt-note, .clock { font-size: 21px; }
    .clock { margin-left: auto; }
    .rt-table { table-layout: fixed; }
    .rt-table th, .rt-table td { padding: 4px 8px; vertical-align: middle; }
    .rt-table th { font: 600 22px/1.2 var(--sans); text-transform: none; letter-spacing: normal; color: var(--rt-fg); }
    .rt-table th:first-child { width: 151px; }
    .rt-table thead th { text-wrap: balance; }
    .rt-table td { font: 600 24px/1.2 var(--mono); }
    .rt-table :is(th, td):is(:nth-child(4), :nth-child(5)) { background: var(--rt-panel); }
    .track { height: 6px; margin-top: 4px; background: var(--rt-line); transform-origin: left; }
    :scope.active .track { animation: reveal-scale .5s ease-out; }
    @keyframes reveal-scale { from { transform: scaleX(0); } to { transform: scaleX(1); } }
    .rt-table i { display: block; height: 100%; background: var(--rt-muted); transform-origin: left;
      transform: scaleX(0); transition: transform .2s; }
    .rt-table td:nth-child(5) i { background: var(--rt-accent, var(--rt-green)); }
    .rt-side a { align-self: start; }
  `,
  build({ h, slide, town, table, button }) {
    const t = town({
      title: "Live town · separate example", delay: 0,
      hint: "Play to inspect a repair awaiting review. Shift+Esc returns here.",
      config: {
        data: {
          name: "demo/parcel-post", host: false,
          issues: [{ id: "report", number: 1, title: "A returned parcel still shows as delivered", state: "open" }],
          pulls: [{ id: "repair", number: 2, title: "Update tracking when a parcel comes back", state: "open",
            closes: "report", review: "pending", checks: "success" }],
        },
        game: { game: "town", seed: "parcel-post" },
        view: { select: "repair" },
      },
    });
    t.resetButton.remove();
    const rows = policies.map(arm => {
      const counts = Array.from({ length: 6 }, () => h("span"));
      const bars = [0, 1].map(() => h("i", { class: "cr-motion", "data-cr-chart-mark": "" }));
      const tracks = bars.map(bar => h("div", { class: "track cr-motion", "data-cr-chart-mark": "", "aria-hidden": "true" }, bar));
      return { arm, counts, bars, tracks };
    });
    const results = table(["Policy", "Shipped 1–14", "Shipped 71–84", "Queue day 14", "Queue now", "Verified", "Open"],
      rows.map(({ arm, counts, tracks }) => [arm, counts[0], counts[1], [counts[2], tracks[0]], [counts[3], tracks[1]], counts[4], counts[5]]));
    results.setAttribute("aria-label", "Changes delivered in two equal windows, queued work and verified recoveries by policy");
    results.setAttribute("data-cr-chart", "agent-arms-race");
    window.CracktroDeck.preview(results, "visual");
    const clockLabel = h("p", { class: "clock" });
    const answer = h("p", { role: "status" });
    const guesses = ["Yes", "No"].map((label, i) => button(label, null, {
      onclick: () => guesses.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j))),
    }));
    const step = button("Step", null, { title: "Advance one day", onclick: () => advance(false) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick: () => autoplay ? stop() : advance(true) });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    let autoplay, loading, above;
    function clear(play = false) {
      autoplay = play;
      above = 0;
      loading = step.disabled = run.disabled = true;
      run.textContent = "Run";
      clockLabel.textContent = "Starting six workers…";
      answer.textContent = "Look for an early lead. Does it last if the repair queue grows?";
      guesses.forEach(b => {
        b.disabled = false;
        b.setAttribute("aria-pressed", "false");
      });
      for (const row of rows) {
        row.first = row.beforeLast = null;
        row.counts.forEach(cell => cell.textContent = "—");
        row.bars.forEach(bar => bar.style.transform = "scaleX(0)");
      }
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
      autoplay = false;
      out.sims.close();
      step.disabled = true;
      run.disabled = false;
      run.textContent = "Rerun";
    }
    async function advance(continuous) {
      const clock = out.sims.clock;
      if (!clock) return restart(true);
      autoplay = continuous;
      guesses.forEach(b => b.disabled = true);
      step.disabled = true;
      try {
        if (continuous) run.textContent = "Stop";
        else run.disabled = true;
        await clock.step();
      } catch (error) {
        if (clock === out.sims.clock) failed(error);
      }
    }
    function show(batch, { step: day }) {
      loading = false;
      clockLabel.textContent = `Worker rerun · seed ${seed} · day ${day}/${recipe.steps}`;
      run.disabled = false;
      step.disabled = autoplay;
      if (!day) {
        if (autoplay) advance(true);
        return;
      }
      for (const row of rows) {
        const state = batch[row.arm].state;
        if (day === early) row.first = state;
        if (day === late) row.beforeLast = state.delivered;
        if (row.arm === "Symmetric" && day > late && state.queue > row.first.queue) above++;
      }
      const max = Math.max(1, ...rows.flatMap(({ arm, first }) => [first?.queue ?? 0, batch[arm].state.queue]));
      const final = {};
      for (const { arm, first, beforeLast, counts, bars } of rows) {
        const { delivered, queue, verified, stock } = batch[arm].state;
        final[arm] = day > late ? delivered - beforeLast : null;
        const values = [first?.delivered ?? delivered, final[arm], first?.queue, queue, verified, stock];
        counts.forEach((cell, i) => cell.textContent = values[i] ?? "—");
        bars.forEach((bar, i) => bar.style.transform = `scaleX(${(values[i + 2] ?? 0) / max})`);
      }
      if (day === early) {
        const first = arm => rows.find(row => row.arm === arm).first.delivered;
        answer.textContent = `First two weeks: Symmetric shipped ${first("Symmetric")}, Human ${first("Human")}. Watch the queues.`;
      }
      if (day === recipe.steps) {
        const guess = guesses.find(b => b.getAttribute("aria-pressed") === "true");
        const right = guess?.textContent === (final.Symmetric > final.Human ? "Yes" : "No");
        const verdict = !guess ? "" : right ? "Right! " : "Not this time. ";
        answer.textContent = `${verdict}Last two weeks: Symmetric shipped ${final.Symmetric}, Human ${final.Human}. Symmetric’s queue was larger than on day 14 for ${above} of those 14 days.`;
        stop();
      } else if (autoplay) advance(true);
    }
    const out = slide({
      group: "communities", kicker: "The Agent Arms Race · Synthetic study",
      title: "Can the repair team keep up?",
      lede: "Human uses no agents. Development adds coding agents. Symmetric adds defense too.",
      towns: [t],
      side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": "Predict delivery in the last two weeks" },
          h("b", {}, "Will Symmetric ship more than Human on days 71–84?"), guesses),
        h("div", { class: "rt-tags" }, step, run, reset, clockLabel),
        results, answer,
        h("p", { class: "rt-note" }, "Queue bars share one scale. Verified counts independently checked recoveries to date. Open includes problems nobody has spotted yet."),
        h("a", { class: "rt-btn", href: "../agent-arms-race.html", target: "_blank", rel: "noopener" }, "Inspect the repair queue ↗"),
      ],
      enter: () => clear(),
      extra: { remaining: () => loading || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0 },
      notes: `What: Six policies replay one synthetic 84-day example on seed 7. The live town illustrates a separate repair awaiting review.
Why: A cumulative delivery lead can hide a slowdown. Compare equal windows and follow the queue over time before calling a busy day sustained overload.
When: Predict whether Symmetric ships more changes than Human in the last two weeks. Run, compare with the first two weeks and inspect verified recoveries.`,
    });
    clear();
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(runs.map(({ arm, model, config, seed }) => [arm, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(_handles, _slide, clock) {
        // Advance only after painting a matched day, so no queue observations are skipped.
        clock.onFrame(show);
      },
    });
  },
});
