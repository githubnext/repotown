// Illustrative hourly queues, not a continuation of the previous slide’s incident.
import recipe from "../studies/friday-followup.json" with { type: "json" };
import { trials } from "../studies/study.js";

const seed = 42;
const pair = trials({ ...recipe, seeds: [seed] }, new URL("../studies/friday-followup.json", import.meta.url))
  .filter(run => ["local", "cutoff"].includes(run.config.policy));
const checkpoints = [12, 14, recipe.steps];
const { format } = window.CracktroMeasurements;

window.CracktroDeck.slide({
  id: "com-friday-followup",
  scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #9198a1);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-green: light-dark(#1a7f37, #3fb950);
      background: light-dark(#fff, transparent); }
    .cr-head h2 { font: 700 60px/1.08 var(--display, var(--sans)); }
    .cr-lede { color: light-dark(#424a53, #c9d1d9); }
    .rt-body { grid-template-columns: 980px 1fr; gap: 32px; }
    .rt-frame .cr-live { width: max-content; height: auto; }
    .rt-side { font-size: 24px; gap: 10px; padding: 12px 20px; background: var(--rt-panel-2); border-radius: 18px; }
    .rt-side .rt-note { font-size: 22px; }
    .rt-tags { align-items: center; gap: 14px; }
    .rt-tags button:disabled { color: var(--rt-muted); cursor: default; }
    .checkpoints { margin-right: auto; font: 600 21px/1.3 var(--mono); }
    .rt-table { table-layout: fixed; }
    .rt-table th, .rt-table td { padding: 4px 12px; vertical-align: middle; }
    .rt-table th { font: 600 23px/1.3 var(--sans); letter-spacing: normal; text-transform: none; color: var(--rt-fg); }
    .rt-table th:first-child { width: 38%; }
    .rt-table thead { background: var(--rt-panel); }
    .rt-table td { font: 600 25px/1.3 var(--mono); }
    .track { height: 12px; margin-top: 5px; background: var(--rt-line); transform-origin: left; }
    .track i { display: block; height: 100%; background: var(--rt-green); transform-origin: left;
      transform: scaleX(0); transition: transform .25s; }
    .rt-side [role=status] { min-height: 2.8em; }
  `,
  build({ h, slide, town, table, button }) {
    const t = town({
      title: "Live town · separate clock", delay: 0,
      flags: ["demo", "production", "observability", "dashboard=repotown.otel:overview"],
      hint: "Play to inspect the monitor. Shift+Esc returns to the study.",
    });
    t.resetButton.remove();
    const cells = [];
    function exposure(label, field) {
      return [label, ...pair.map(({ config }) => {
        const value = h("span");
        const bar = h("i", { class: "cr-motion", "data-cr-chart-mark": "" });
        cells.push({ policy: config.policy, field, value, bar });
        return [value, h("div", { class: "track cr-motion", "data-cr-chart-mark": "", "aria-hidden": "true" }, bar)];
      })];
    }
    function comparison(title, rows) {
      const result = table([title, ...pair.map(run => run.arm)], rows);
      result.setAttribute("aria-label", `${title} · exposure in customer-minutes`);
      result.setAttribute("data-cr-chart", "customer-minutes");
      return result;
    }
    const pending = pair.map(() => h("span"));
    const cohort = comparison("Intake stops at week 12", [
      exposure("Exposure by week 12", "fixedExposure"),
      exposure("Same work with follow-up", "cohortExposure"),
      ["Open or dormant cases", ...pending],
    ]);
    const stream = comparison("New work keeps arriving", [
      exposure("Actual exposure", "exposure"),
      exposure("Detected exposure", "observed"),
    ]);
    const time = h("p", { class: "rt-note" });
    const status = h("p", { role: "status" });
    const step = button("Step", null, { class: "rt-btn rt-primary", onclick: () => advance(false) });
    const play = button("Run", null, { onclick: () => advance(true) });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    const link = (label, href) => h("a", { class: "rt-btn", href, target: "_blank", rel: "noopener" }, label);
    let rerun = false, autoplay = false;
    function restart(run) {
      rerun = run;
      window.CracktroDeck.deck().go("com-friday-followup", { restart: true });
    }
    function clear() {
      step.disabled = play.disabled = true;
      play.textContent = "Run";
      time.textContent = "Starting both workers…";
      status.textContent = "Step to week 12. Which team will have fewer customer-minutes of exposure, or will they tie?";
      for (const { value, bar } of cells) {
        value.textContent = "—";
        bar.style.transform = "scaleX(0)";
      }
      for (const cell of pending) cell.textContent = "—";
    }
    function failed(error) {
      clear();
      time.textContent = "Worker error";
      status.textContent = `${error.message}. Reset to retry.`;
    }
    function controls(clock) {
      const done = clock.position.step === recipe.steps;
      step.disabled = done || clock.running;
      play.disabled = false;
      play.textContent = done ? "Rerun" : clock.running ? "Stop" : "Run";
    }
    async function advance(continuous) {
      const clock = out.sims.clock;
      const week = clock.position.step;
      if (week === recipe.steps) return restart(true);
      step.disabled = play.disabled = true;
      try {
        if (clock.running) await clock.pause();
        else if (continuous) clock.start();
        else await clock.step(checkpoints.find(next => next > week) - week);
        if (clock === out.sims.clock) controls(clock);
      } catch (error) {
        if (clock === out.sims.clock) failed(error);
      }
    }
    function show(batch, { step: week }) {
      time.textContent = `Worker rerun · week ${week}/${recipe.steps}`;
      if (!week) return;
      const values = cells.map(({ policy, field }) => batch[policy].state[field]);
      const max = Math.max(1, ...values);
      cells.forEach(({ field, value, bar }, i) => {
        if (week < 12 && (field === "fixedExposure" || field === "cohortExposure")) return;
        value.textContent = format({ value: values[i] });
        bar.style.transform = `scaleX(${values[i] / max})`;
      });
      if (week < 12) return;
      pair.forEach(({ config }, i) => {
        const { cohortPending, cohortWeek } = batch[config.policy].state;
        pending[i].textContent = `${format({ value: cohortPending })} · week ${cohortWeek}`;
      });
      if (week === 12) {
        const tied = batch.local.state.fixedExposure === batch.cutoff.state.fixedExposure;
        status.textContent = `${tied ? "The teams tie" : "The teams differ"} at week 12. Intake stops in the top table. Will the comparison change by week 14?`;
      }
      if (week === 14) status.textContent = "The last step follows the first group to verified repair or the safety limit. Below, new work keeps arriving.";
      if (week === recipe.steps) {
        const unfinished = pair.some(({ config }) => batch[config.policy].state.cohortPending > 0);
        status.textContent = unfinished
          ? "Some cases remain at the limit. Exposure could still grow. A silent monitor doesn’t prove recovery."
          : "No open or dormant cases remain in the first group. Below, compare what customers experienced with what the monitors detected.";
        controls(out.sims.clock);
      }
    }
    const out = slide({
      group: "communities", kicker: `The Friday Release · Synthetic follow-up · Seed ${seed}`,
      title: "Neither a hold nor an alert fixes a bug",
      lede: "Does a Friday cutoff reduce customer exposure or delay it past week 12?",
      towns: [t],
      side: [
        h("p", {}, "Both teams work local shifts. Friday cutoff also blocks deployments from Friday 15:00 to Monday 00:00 UTC."),
        h("div", { class: "rt-tags" }, step,
          window.CracktroDeck.preview(h("b", { class: "checkpoints" }, checkpoints.join(" → ")), "visual"),
          play, reset, time),
        cohort, stream,
        h("p", { class: "rt-note" }, "All bars count customer-minutes: one customer exposed for one minute."),
        status,
        h("div", { class: "rt-tags" }, link("Investigate the cutoff", "../friday-release.html?extension=1"),
          link("Compare more seeds", "../studies.html#friday-followup")),
      ],
      enter() {
        clear();
        autoplay = rerun;
        rerun = false;
        // Reveal the empty scales before the first reading, never a sample result.
        if (!window.CracktroDeck.reducedMotion() && !cohort.closest(".still, .cr-still, .motion-off")) {
          for (const track of out.el.querySelectorAll(".track")) {
            track.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], 700);
          }
        }
      },
      notes: `What: Two synchronized workers compare local shifts with a Friday cutoff in a synthetic hourly model. The live monitor runs separately.
Why: A hold postpones deployment. Detection reveals exposure. Neither verifies a repair. Seed 42 is a demonstration, not a study estimate.
When: Predict first. Step to weeks 12, 14 and 26. Check the follow-up week and pending cases above, then compare detected and actual customer-minutes below.`,
    });
    clear();
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(pair.map(({ model, config }) => [config.policy, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(handles, _slide, clock) {
        // Stop on delivery even if a background tab delays the last frame.
        handles.local.subscribe(snapshot => {
          if (snapshot.position.step === recipe.steps) clock.pause().catch(() => {});
        });
        clock.onFrame(show);
        controls(clock);
        if (autoplay) advance(true);
      },
    });
  },
});
