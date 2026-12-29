// Illustrative: matched synthetic errors, not measurements of commercial reviewers.
import recipe from "../studies/monoculture.json" with { type: "json" };
import { trials } from "../studies/study.js";

const seed = 7;
const arms = ["Shared evidence", "Independent stacks"];
const runs = trials(recipe, new URL("../studies/monoculture.json", import.meta.url))
  .filter(run => run.seed === seed && arms.includes(run.arm));

window.CracktroDeck.slide({
  id: "com-monoculture", scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#1a7f37, #3fb950);
      background: light-dark(#fff, transparent); }
    .rt-body { grid-template-columns: 938px 1fr; gap: 32px; }
    .rt-side { padding: 14px 18px; gap: 14px; font-size: 24px; background: var(--rt-panel-2); }
    .rt-tags { align-items: center; gap: 10px; }
    .rt-tags b { margin-right: auto; font-size: 23px; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); text-decoration: underline; }
    .rt-btn:disabled { cursor: default; }
    .rt-btn:disabled:not([aria-pressed=true]) { color: var(--rt-muted); }
    .rt-side .rt-note, .clock { font-size: 21px; }
    .clock { margin-left: auto; }
    .rt-table { table-layout: fixed; }
    .rt-table th { font: 600 22px/1.2 var(--sans); text-transform: none; letter-spacing: normal; color: var(--rt-fg); }
    .rt-table td { font: 600 24px/1.2 var(--mono); }
    .rt-table :is(td, th[scope=col]:not(:first-child)) { text-align: right; }
    .rt-table tbody tr:last-child { background: var(--rt-panel); }
    .match { display: grid; grid-template-columns: 1fr 104px; align-items: center; gap: 12px; }
    .track { background: var(--rt-line); }
    .track i { display: block; height: 16px; background: var(--rt-accent); }
    .rt-side a { align-self: start; }
    .source { display: none; }
    :scope[data-cr-reframe] .source { display: flex; position: absolute; align-items: center;
      gap: 26px; color: var(--rt-accent); font: 700 54px var(--sans); white-space: nowrap; }
    .source svg { width: 116px; height: 116px; }
  `,
  build({ h, slide, town, table, button }) {
    const t = town({
      title: "Live town · separate example", delay: 0,
      hint: "Play to inspect both checks. Does outbound.csv cover returns? Shift+Esc returns here.",
      config: {
        data: {
          name: "demo/parcels", host: false,
          pulls: [{ id: "returns", number: 1, title: "Track returned parcels", state: "open",
            checks: "success", review: "pending" }],
          runs: ["Labels", "Tracking"].map((name, i) => ({
            id: `check-${i}`, number: i + 1, name: `${name} · outbound.csv`, for: "returns", status: "success",
          })),
        },
        game: { game: "town", seed }, view: { select: "returns" },
      },
    });
    t.resetButton.remove();

    const rows = [
      ["Same model family", "modelHHI"],
      ["Same evidence source", "evidenceHHI"],
      ["Planted bugs", "probes"],
      ["Individual miss rate", "miss"],
      ["All ten missed", "joint"],
      ["Effective reviews", "effective"],
    ].map(([label, key]) => {
      const cells = arms.map(() => {
        const text = h("span");
        const bar = key.endsWith("HHI") && h("i");
        const el = bar ? h("span", { class: "match" }, h("span", { class: "track", "aria-hidden": "true" }, bar), text) : text;
        return { el, bar, text };
      });
      return { label, key, cells };
    });
    const results = table(["Review panel", ...arms], rows.map(row => [row.label, ...row.cells.map(cell => cell.el)]));
    results.setAttribute("aria-label", "Matched review panels: source concentration, planted bugs and effective reviews");
    const label = h("span", { class: "clock" });
    const answer = h("p", { role: "status", "aria-live": "polite", "aria-atomic": "true" });
    const question = "Which panel gives more effective reviews?";
    let prediction, running, pending, due;
    const guesses = ["Shared", "Independent", "Tie"].map(text => button(text, null, {
      onclick: () => {
        prediction = text;
        for (const b of guesses) b.setAttribute("aria-pressed", String(b.textContent === text));
        step.disabled = run.disabled = pending;
        answer.textContent = "Step one month or run two years. Look for the source the reviewers have in common.";
      },
    }));
    const step = button("Step", null, { title: "Advance one month", onclick: () => advance(false) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick: () => {
      if (running) return stop("Stopped. Rerun starts both panels from month zero.");
      if (!out.sims.clock) return restart(true);
      answer.textContent = "Both panels are checking the same planted bugs…";
      advance(true);
    } });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });

    function clear(play = false) {
      running = play;
      pending = step.disabled = run.disabled = true;
      run.textContent = "Run";
      label.textContent = "Starting two workers…";
      if (!play) prediction = null;
      answer.textContent = play ? "Replaying both panels…" : "Predict first. Then compare what the models read with what they miss.";
      for (const b of guesses) {
        b.disabled = play;
        b.setAttribute("aria-pressed", String(b.textContent === prediction));
      }
      for (const { cells } of rows) for (const { text, bar } of cells) {
        text.textContent = "—";
        if (bar) bar.style.width = "0%";
      }
    }
    function restart(play) {
      clear(play);
      t.reset();
      out.sims.open().catch(() => {}); // The synchronized group reports errors through onError.
    }
    function failed(error) {
      running = pending = false;
      step.disabled = run.disabled = true;
      for (const b of guesses) b.disabled = true;
      label.textContent = "Worker error";
      answer.textContent = `${error.message}. Reset to retry.`;
    }
    function stop(message) {
      running = pending = false;
      out.sims.close();
      step.disabled = true;
      run.disabled = false;
      run.textContent = "Rerun";
      answer.textContent = message;
    }
    function advance(play) {
      const clock = out.sims.clock;
      running = play;
      pending = step.disabled = true;
      run.disabled = !play;
      for (const b of guesses) b.disabled = true;
      if (play) run.textContent = "Stop";
      clock.step().catch(error => { if (clock === out.sims.clock) failed(error); });
    }
    function show(batch, { step: month }) {
      pending = false;
      label.textContent = `Worker rerun · seed ${seed} · month ${month}/${recipe.steps}`;
      run.disabled = !prediction;
      step.disabled = running || !prediction;
      if (!month) {
        if (running) advance(true);
        return;
      }
      const panels = arms.map(arm => batch[arm].state);
      for (const { key, cells } of rows) {
        cells.forEach(({ text, bar }, i) => {
          const value = panels[i][key];
          if (bar) bar.style.width = `${value * 100}%`;
          if (value < 0) text.textContent = "n/a";
          else if (key === "probes") text.textContent = String(value);
          else if (key === "effective") text.textContent = value.toFixed(2);
          else text.textContent = `${(value * 100).toFixed(1)}%`;
        });
      }
      if (month === recipe.steps) {
        const [shared, independent] = panels.map(panel => Number(panel.effective.toFixed(2)));
        if (shared < 0 || independent < 0) return stop("Not enough variation to estimate effective reviews.");
        const result = shared === independent ? "Tie" : shared > independent ? "Shared" : "Independent";
        const verdict = prediction === result ? "Right!" : "Not this time.";
        const finding = result === "Tie" ? "The panels tied to two decimals" : `${result} gave more effective reviews`;
        stop(`${verdict} ${finding}. Ten model families can still rely on one source.`);
      } else if (running) due = window.CracktroDeck.now() + 350;
      else answer.textContent = `Month ${month} complete. Compare model and evidence matches before stepping again.`;
    }
    const out = slide({
      group: "communities", kicker: "The Monoculture · Synthetic study",
      title: "Ten model families. One blind spot?",
      lede: "Across 12 repositories, ten reviewers look for planted bugs. Give them one evidence source or a separate source each.",
      towns: [t], side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": question }, h("b", {}, question), guesses),
        h("div", { class: "rt-tags" }, step, run, reset, label), results,
        h("p", { class: "rt-note" }, "Bars show the chance of a match in two draws this month, with replacement. Effective reviews estimate how many independent votes would give the same precision."),
        answer, h("a", { class: "rt-btn", href: "../studies.html?cityTime&arm=Shared%20evidence&seed=7#monoculture",
          target: "_blank", rel: "noopener" }, "Trace the shared evidence in Studies ↗"),
      ],
      enter: () => clear(),
      extra: {
        remaining: () => pending || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0,
        tick(time) { if (running && !pending && time >= due) advance(true); },
      },
      notes: `What: Compare two synthetic panels on the same planted bugs. The live town shows two checks using the same parcel file, not the worker results.
Why: Different models can inherit a blind spot from the same evidence. Effective reviews match the variance of the panel average, not the number of approvals.
When: Predict, step a month or run both years. Compare source matches and misses. One seed cannot establish a vendor’s reliability.`,
    });
    clear();
    out.el.append(window.CracktroDeck.preview(h("div", { class: "source", role: "img",
      "aria-label": "Ten reviewers consult one source in the shared panel" }, "10 reviewers ←",
    window.CracktroDeck.aw.iconSvg("package", "currentColor"), "1 source"), "visual"));
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(runs.map(({ arm, model, config, seed }) => [arm, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(_handles, _slide, clock) { clock.onFrame(show); },
    });
  },
});
