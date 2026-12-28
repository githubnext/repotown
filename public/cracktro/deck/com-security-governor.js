// Illustrative: the workload, security conditions and delayed reports are synthetic.
import recipe from "../studies/security-governor.json" with { type: "json" };
import { trials } from "../studies/study.js";

const seed = 7;
const policies = [recipe.reference, "Hybrid"];
const runs = trials(recipe, new URL("../studies/security-governor.json", import.meta.url))
  .filter(run => run.seed === seed && policies.includes(run.arm));

window.CracktroDeck.slide({
  id: "com-security-governor",
  scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#1a7f37, #3fb950);
      background: light-dark(#fff, transparent); }
    .rt-body { grid-template-columns: 960px 1fr; gap: 32px; }
    .rt-side { gap: 14px; padding: 18px 22px; border-radius: 18px; background: var(--rt-panel-2); font-size: 24px; }
    .rt-tags { align-items: center; gap: 10px; }
    .rt-tags b { margin-right: auto; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); }
    .rt-btn:disabled { cursor: default; }
    .rt-btn:disabled:not([aria-pressed=true]) { color: var(--rt-muted); }
    .rt-side .rt-note, .clock { font-size: 21px; }
    .clock { margin-left: auto; }
    .rt-table { table-layout: fixed; }
    .rt-table th, .rt-table td { padding: 10px; vertical-align: middle; }
    .rt-table th { font: 600 22px/1.2 var(--sans); text-transform: none; letter-spacing: normal; color: var(--rt-fg); }
    .rt-table td { font: 600 25px/1.2 var(--mono); }
    .rt-table :is(th, td):nth-child(4) { width: 224px; background: var(--rt-panel); }
    .track { position: relative; height: 10px; margin: 8px 0 4px; background: var(--rt-line); }
    .track i { display: block; height: 100%; transform-origin: left; transform: scaleX(0);
      background: light-dark(#0969da, #79c0ff); transition: transform .15s; }
    .track.over i { background: light-dark(#bc4c00, #ffa657); }
    .track::after { content: ""; position: absolute; inset: -5px auto -5px var(--limit, 0%);
      border-left: 3px solid var(--rt-fg); }
    .rt-side a { align-self: start; }
  `,
  build({ h, slide, town, table, button }) {
    const t = town({
      title: "Live town · separate example", delay: 0,
      hint: "Play to inspect a fix with passing checks. Has it shipped? Shift+Esc returns here.",
      config: {
        data: {
          name: "demo/parcel-post", host: false,
          issues: [{ id: "report", number: 1, title: "A shared label still shows the sender’s address", state: "open" }],
          pulls: [{ id: "repair", number: 2, title: "Hide sender addresses on shared labels", state: "open",
            closes: "report", review: "pending", checks: "success" }],
        },
        game: { game: "town", seed: "parcel-post" },
        view: { select: "repair" },
      },
    });
    t.resetButton.remove();
    const rows = policies.map(arm => {
      const bar = h("i", { class: "cr-motion", "data-cr-chart-mark": "" });
      const track = h("div", { class: "track", "aria-hidden": "true" }, bar);
      return { arm, bar, track, queue: h("span"), estimate: h("span"), debt: h("span"),
        days: h("span"), delivered: h("span") };
    });
    const results = table(["Policy", "Queue", "Estimate", "Debt / budget", "Days over", "Delivered"],
      rows.map(row => [row.arm, row.queue, row.estimate, [row.debt, row.track], row.days, row.delivered]));
    results.setAttribute("aria-label", "Defense tasks, estimated and actual security debt, days over budget and changes delivered");
    results.setAttribute("data-cr-chart", "security-governor");
    window.CracktroDeck.preview(results, "visual");
    const clockLabel = h("p", { class: "clock" });
    const example = h("p");
    const answer = h("p", { role: "status", "aria-live": "polite", "aria-atomic": "true" });
    const guesses = ["Yes", "No"].map((label, i) => button(label, null, {
      onclick: () => guesses.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j))),
    }));
    const step = button("Step", null, { title: "Advance one day", onclick: () => advance(false) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick: () => autoplay ? stop() : advance(true) });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    const observations = new Map();
    let autoplay, loading, smallest;
    function clear(play = false) {
      autoplay = play;
      observations.clear();
      smallest = Infinity;
      loading = step.disabled = run.disabled = true;
      run.textContent = "Run";
      clockLabel.textContent = "Starting two workers…";
      answer.textContent = "Step one day or run both policies. How many changes can each team deliver?";
      example.textContent = "A passing check doesn’t reduce debt. A repair has to ship and work.";
      guesses.forEach(b => {
        b.disabled = false;
        b.setAttribute("aria-pressed", "false");
      });
      for (const row of rows) {
        row.over = 0;
        row.first = null;
        row.track.hidden = true;
        for (const cell of [row.queue, row.estimate, row.debt, row.days, row.delivered]) cell.textContent = "—";
      }
    }
    function restart(play) {
      clear(play);
      t.reset();
      out.sims.open().catch(() => {}); // The synchronized group reports errors through onError.
    }
    function failed(error) {
      loading = autoplay = false;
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
      if (continuous) run.textContent = "Stop";
      else run.disabled = true;
      try {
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
      const max = Math.max(1, ...policies.flatMap(arm => [batch[arm].state.debt, batch[arm].state.limit]));
      for (const row of rows) {
        const { queue, estimate, debt, limit, delivered } = batch[row.arm].state;
        const over = debt > limit;
        if (over) {
          row.first ??= day;
          row.over++;
        }
        row.queue.textContent = queue;
        row.estimate.textContent = estimate < 0 ? "—" : window.CracktroMeasurements.format({ value: estimate, digits: 1 });
        row.debt.textContent = `${debt} / ${limit}`;
        row.days.textContent = row.over;
        row.delivered.textContent = delivered;
        row.track.hidden = false;
        row.track.classList.toggle("over", over);
        row.track.style.setProperty("--limit", `${100 * limit / max}%`);
        row.bar.style.transform = `scaleX(${debt / max})`;

        // Keep the smallest queue observed on both sides of the budget.
        if (queue >= smallest) continue;
        const prior = observations.get(queue);
        const reading = `${row.arm} day ${day}: ${debt}/${limit}`;
        if (prior && prior.over !== over) {
          smallest = queue;
          example.textContent = `Same queue size (${queue}), different debt. ${prior.reading} points. ${reading} points.`;
        } else observations.set(queue, { over, reading });
      }
      if (day === recipe.steps) {
        const hybrid = rows[1];
        const guess = guesses.find(b => b.getAttribute("aria-pressed") === "true");
        const right = guess?.textContent === (hybrid.first ? "No" : "Yes");
        const verdict = !guess ? "" : right ? "Right! " : "Not this time. ";
        const result = hybrid.first ? `Hybrid first went over budget on day ${hybrid.first}.` : "Hybrid stayed within budget every day.";
        answer.textContent = `${verdict}${result} Changes delivered: Open ${batch.Open.state.delivered}, Hybrid ${batch.Hybrid.state.delivered}.`;
        stop();
      } else if (autoplay) advance(true);
    }
    const out = slide({
      group: "communities", kicker: "The Security Governor · Synthetic study",
      title: "Can a quiet queue hide security debt?",
      lede: "Open lets work in freely. Hybrid uses delayed reports to decide how much new work to accept.",
      towns: [t],
      side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": "Predict whether Hybrid stays within budget" },
          h("b", {}, `Will Hybrid stay within budget all ${recipe.steps} days?`), guesses),
        h("div", { class: "rt-tags" }, step, run, reset, clockLabel),
        results,
        h("p", { class: "rt-note" }, "Queue counts defense tasks. Debt adds up the severity of all unfixed problems, even undiscovered ones. The line marks the budget. A dash means no estimate."),
        example, answer,
        h("a", { class: "rt-btn", href: "../security-governor.html", target: "_blank", rel: "noopener" }, "Explore the Security Governor ↗"),
      ],
      enter: () => clear(),
      extra: { remaining: () => loading || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0 },
      notes: `What: Two workers replay one synthetic enterprise on seed 7. The live town illustrates a separate repair, not a result of the study.
Why: The defense queue can miss undiscovered problems. Compare actual debt to the budget, then check how many changes each policy delivered.
When: Predict whether Hybrid stays within budget every day. Run to day 182. One breach disproves a guarantee, but one clean run cannot prove it.`,
    });
    clear();
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(runs.map(({ arm, model, config, seed }) => [arm, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(_handles, _slide, clock) {
        // Step after each matched frame so a short budget breach cannot be skipped.
        clock.onFrame(show);
      },
    });
  },
});
