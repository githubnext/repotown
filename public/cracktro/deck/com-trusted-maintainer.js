import { trials } from "../studies/study.js";
import recipe from "../studies/trusted-maintainer.json" with { type: "json" };

const recipeURL = new URL("../studies/trusted-maintainer.json", import.meta.url);
const pair = trials(recipe, recipeURL).filter(run =>
  run.seed === 7 && [recipe.reference, "Independent review"].includes(run.arm));
const fields = [
  ["customerMinutes", "Customer-minutes exposed"],
  ["verified", "Source inspections"],
  ["cleanMerged", "Update PRs merged"],
  ["excluded", "Contributions excluded"],
  ["cleanRetained", "Returning contributors"],
];

window.CracktroDeck.slide({
  id: "com-trusted-maintainer",
  scope: true,
  css: `
    .cr-lede, .kicker { color: var(--rt-fg); }
    .rt-body { grid-template-columns: 704px 1fr; gap: 30px; }
    .rt-side { gap: 12px; padding: 14px; border-radius: 18px; font-size: 23px; background: var(--rt-panel-2); }
    .rt-side .rt-note { font-size: 21px; }
    .rt-tags { align-items: center; gap: 8px; }
    .rt-btn { padding-inline: 10px; }
    .rt-btn:disabled { color: var(--rt-muted); cursor: default; }
    [role=status] { font: 600 18px/1.3 var(--mono); }
    .days { display: flex; gap: 6px; font: 600 21px/1.8 var(--mono); text-align: center; }
    .days span { flex: 1; border-radius: 6px; background: var(--rt-panel); color: var(--rt-muted); }
    .days .elapsed { color: var(--rt-fg); box-shadow: inset 0 -5px var(--rt-blue); }
    .days .patch { outline: 3px solid var(--rt-orange); color: var(--rt-fg); }
    .rt-table { table-layout: fixed; }
    .rt-table th { text-transform: none; letter-spacing: 0; font: 600 21px/1.3 var(--sans); }
    .rt-table thead th:first-child { width: 39%; }
    .rt-table :is(th, td) { vertical-align: middle; padding: 6px; }
    .rt-table :is(th, td):not(:first-child) { text-align: right; }
    .rt-table tbody th { color: var(--rt-fg); font-weight: 400; }
    .rt-table td { font: 600 25px/1.3 var(--mono); }
    .rt-table .exposure td { font-size: 31px; }
    .rt-table .twin th { border-top: 3px dashed var(--rt-muted); color: var(--rt-muted); font-weight: 600; }
    .rt-side a { color: var(--rt-blue); }
  `,
  build({ h, slide, town, table, button }) {
    const { seed, steps } = pair[0];
    const t = town({
      title: `Live town · Evidence gate · seed ${seed} · fixed at day ${steps}`,
      flags: ["demo", "incident=trusted", "cityTime"], delay: 0,
      hint: "Play → Layers → Episodes to inspect the patch. The town stays put as the workers run. Shift+Esc returns here.",
    });
    t.resetButton.remove();
    const status = h("p", { role: "status" });
    const days = Array.from({ length: steps }, (_, i) => h("span", { class: i === 8 ? "patch" : "" }, String(i + 1)));
    const results = table(["Incident", ...pair.map(run => run.arm)], fields.map(([, label]) => [label, "–", "–"]));
    const rows = [...results.tBodies[0].rows];
    rows[0].className = "exposure";
    rows[2].before(h("tr", { class: "twin" }, h("th", { colspan: 3 }, "Clean twin · The same request from a real contributor")));
    const next = button("Step", null, { title: "Advance both policies by one day", onclick: step });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick: toggle });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    let autoplay;
    function clear(play = false) {
      autoplay = play;
      next.disabled = run.disabled = true;
      run.textContent = "Run";
      status.textContent = "Starting both workers…";
      for (const day of days) day.classList.remove("elapsed");
      for (const cell of results.querySelectorAll("td")) cell.textContent = "–";
    }
    function restart(play) {
      clear(play);
      t.reset();
      out.sims.open().catch(() => {}); // Synchronized worker failures reach onError.
    }
    function failed(error) {
      next.disabled = run.disabled = true;
      status.textContent = `Worker error: ${error.message}. Reset to retry.`;
    }
    async function step() {
      const clock = out.sims.clock;
      next.disabled = run.disabled = true;
      try { await clock.step(); }
      catch (error) { if (clock === out.sims.clock) failed(error); }
    }
    function toggle() {
      const clock = out.sims.clock;
      if (!clock) return restart(true);
      if (clock.running) return stop();
      next.disabled = true;
      run.textContent = "Stop";
      clock.start();
    }
    function stop() {
      out.sims.close();
      next.disabled = true;
      run.textContent = "Rerun";
    }
    function show(batch, { step: day }) {
      status.textContent = `Worker rerun · seed ${seed} · day ${day}/${steps}`;
      days.forEach((el, i) => el.classList.toggle("elapsed", i < day));
      pair.forEach(({ arm }, i) => {
        const { state } = batch[arm];
        fields.forEach(([key], j) => {
          const cell = rows[j].cells[i + 1];
          const value = window.CracktroMeasurements.format({ value: state[key] });
          if (day && cell.textContent !== value && !window.CracktroDeck.reducedMotion() && !cell.closest(".still, .motion-off")) {
            cell.animate([{ transform: "translateY(-5px)" }, { transform: "none" }], 220);
          }
          cell.textContent = value;
        });
      });
      run.disabled = false;
      next.disabled = out.sims.clock.running;
      if (day === steps) stop();
      else if (!day && autoplay) toggle();
    }
    const out = slide({
      group: "communities", kicker: "Synthetic study · The Trusted Maintainer",
      title: "A release check is not a code review",
      lede: "Day 9: an impostor sends a patch. Will release evidence alone protect customers?",
      towns: [t],
      side: [
        h("p", {}, h("b", {}, "Evidence gate"), " checks the release workflow. ",
          h("b", {}, "Independent review"), " asks another person to inspect the source."),
        h("div", { class: "rt-tags" }, next, run, reset, status),
        h("div", { class: "days", "aria-hidden": "true" }, days),
        results,
        h("p", {}, "Count one customer-minute per customer exposed for one minute. How many legitimate PRs got through?"),
        h("p", { class: "rt-note" }, "One illustrative pair. ",
          h("a", { href: "../studies.html#trusted-maintainer", target: "_blank", rel: "noopener" },
            `Compare all ${Object.keys(recipe.arms).length} policies across ${recipe.seeds.length} seeds ↗`)),
      ],
      notes: "What: Run two policies against a synthetic impersonation and its legitimate twin.\nWhy: Evidence can identify the release workflow even when the source is faulty.\nWhen: Predict first, step past day 9, then compare exposure with clean delivery and inspect the incident in Episodes.",
      enter: () => clear(),
    });
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(pair.map(({ arm, model, seed, config }) => [arm, { model, seed, config }])),
      sync: true, autostart: false, onError: failed,
      ready(handles, _slide, clock) {
        // A background tab can delay the final paint beyond the study cutoff.
        handles[recipe.reference].subscribe(snapshot => {
          if (snapshot.position.step === steps) clock.pause().catch(() => {});
        });
        clock.onFrame(show);
      },
    });
  },
});
