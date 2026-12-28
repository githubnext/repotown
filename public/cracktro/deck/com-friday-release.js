import recipe from "../studies/friday-release.json" with { type: "json" };
import { FRIDAY_START } from "../studies/friday-release-model.js";
import { trials } from "../studies/study.js";

const seed = 42;
// The demo seed is deliberately outside the registered study panel.
const pair = trials({ ...recipe, seeds: [seed] }, new URL("../studies/friday-release.json", import.meta.url))
  .filter(run => ["continuous", "oncall"].includes(run.config.policy));
const friday = 4 * 168; // Friday at 16:00 UTC, at the end of week 4.
const checkpoints = [friday + 2, friday + 8, friday + 72, recipe.steps];
const start = (friday - 2) * 60, end = (friday + 72) * 60;
const offset = minutes => `${100 * (minutes - start) / (end - start)}%`;
const stages = { detection: "Reported", acknowledgement: "Acknowledged", containment: "Contained", recovery: "Verified recovery" };
const date = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
});
const stamp = minutes => date.format(Date.parse(FRIDAY_START) + minutes * 60000);

window.CracktroDeck.slide({
  id: "com-friday-release",
  scope: true,
  css: `
    .rt-body { grid-template-columns: 1060px 1fr; gap: 28px; }
    .rt-side { padding: 14px 18px; gap: 9px; font-size: 24px; background: var(--rt-panel-2); border-radius: 18px; }
    .rt-frame .cr-live { width: max-content; height: auto; }
    .rt-side .rt-note { font-size: 22px; }
    .rt-side .rt-tags { gap: 14px; align-items: center; }
    .rt-side [role=status] { margin-left: auto; font-size: 21px; }
    .weekend { display: grid; grid-template-columns: 190px 10fr 24fr 24fr 16fr; grid-template-rows: 40px 58px 58px; align-items: center; }
    .weekend > span { text-align: center; font: 600 20px/1.3 var(--mono); }
    .weekend > span:first-child { text-align: left; }
    .shade { background: var(--rt-panel); align-self: stretch; grid-row: 1 / 4; grid-column: 3 / 5; }
    .weekend .sat { grid-area: 1 / 3; z-index: 1; }
    .weekend .sun { grid-area: 1 / 4; z-index: 1; }
    .weekend > b { grid-column: 1; }
    .track { grid-column: 2 / -1; position: relative; height: 6px; background: var(--rt-line); }
    .elapsed { position: absolute; height: 100%; background: var(--rt-green); transition: right .3s; }
    .mark { display: inline-block; width: 15px; height: 15px; background: var(--rt-fg); box-shadow: 0 0 0 3px var(--rt-panel-2); }
    .track .mark { position: absolute; top: 50%; translate: -50% -50%; }
    .mark[hidden] { display: none; }
    .detection { border-radius: 50%; background: var(--rt-orange); }
    .acknowledgement { rotate: 45deg; }
    .track .detection { margin-top: -8px; }
    .track .acknowledgement { margin-top: 8px; }
    .containment { background: var(--rt-green); }
    .rt-table { table-layout: fixed; }
    .rt-table th, .rt-table td { padding: 5px 12px; }
    .rt-table th { text-transform: none; letter-spacing: normal; font: 600 22px/1.3 var(--sans); }
    .rt-table .mark { margin-right: 14px; }
    .rt-table td { font: 600 21px/1.4 var(--mono); white-space: nowrap; }
    .rt-table tbody tr:last-child { background: var(--rt-panel); }
    .rt-table tbody tr:last-child th { color: var(--rt-fg); }
    .rt-side progress { width: 100%; height: 10px; accent-color: var(--rt-green); }
    .rt-side button:disabled { cursor: default; color: var(--rt-muted); }
    .handoff { display: none; }
    :scope[data-cr-reframe] .handoff { display: block; position: absolute; width: 240px; height: 240px; color: var(--rt-green); }
    .handoff b { position: absolute; inset: 50% 0 auto; text-align: center; color: var(--rt-fg); font: 700 70px/1 var(--mono); }
  `,
  build({ h, slide, town, table, button }) {
    const t = town({
      title: "Live town · separate clock", delay: 0,
      flags: ["demo", "production", "observability", "dashboard=repotown.otel:overview"],
      hint: "Play to inspect the monitor. Shift+Esc returns to the study.",
    });
    t.resetButton.remove();
    const marker = stage => h("i", { class: `mark ${stage}`, "aria-hidden": "true" });
    const lanes = pair.map(({ arm }, i) => {
      const elapsed = h("div", { class: "elapsed cr-motion", "data-cr-chart-mark": "" });
      const marks = ["detection", "acknowledgement", "containment"].map(marker);
      const style = `grid-row:${i + 2}`;
      const track = h("div", { class: "track", style }, elapsed, marks);
      return { label: h("b", { style }, arm), elapsed, marks, track };
    });
    const shade = h("div", { class: "shade cr-motion", "data-cr-chart-mark": "" });
    const weekend = h("div", { class: "weekend", "aria-hidden": "true", "data-cr-chart": "weekend" },
      h("span", {}, "Week 4 · UTC"), h("span", {}, "Fri 14:00"),
      shade,
      h("span", { class: "sat" }, "Saturday"), h("span", { class: "sun" }, "Sunday"), h("span", {}, "Mon 16:00"),
      lanes.flatMap(({ label, track }) => [label, track]));
    const results = table(["Stage (UTC)", ...pair.map(run => run.arm)],
      Object.entries(stages).map(([stage, label]) => [
        stage === "recovery" ? label : h("span", {}, marker(stage), label), "Pending", "Pending",
      ]));
    results.setAttribute("aria-label", "Week 4 shared infrastructure incident by response policy");
    const status = h("p", { role: "status" });
    const progress = h("progress", { max: recipe.steps, value: 0, "aria-label": "Worker hours" });
    const step = button("Step", null, {
      class: "rt-btn rt-primary", onclick: () => run(checkpoints.find(hour => hour > clock.position.step)),
    });
    const play = button("Run", null, { onclick: () => {
      if (running) {
        running = false;
        play.disabled = true;
      } else if (clock.position.step === recipe.steps) restart(true);
      else run(recipe.steps);
    } });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    const link = (label, href) => h("a", { class: "rt-btn", href, target: "_blank", rel: "noopener" }, label);
    let clock, running, rerun;
    function restart(autoplay) {
      rerun = autoplay;
      window.CracktroDeck.deck().go("com-friday-release", { restart: true });
    }
    function clear() {
      clock = null;
      running = false;
      progress.value = 0;
      step.disabled = play.disabled = true;
      play.textContent = "Run";
      status.textContent = "Starting both workers…";
      lanes.forEach((_, column) => updateLane(column, 0));
    }
    function updateLane(column, now, incident) {
      const { elapsed, marks } = lanes[column];
      const reported = incident?.detection;
      const until = incident?.containment >= 0 ? incident.containment : now;
      elapsed.hidden = !(reported >= start && reported <= end);
      if (!elapsed.hidden) {
        elapsed.style.left = offset(reported);
        elapsed.style.right = `calc(100% - ${offset(Math.min(until, end))})`;
      }
      Object.keys(stages).forEach((stage, i) => {
        const time = incident?.[stage];
        const cell = results.tBodies[0].rows[i].cells[column + 1];
        cell.textContent = time >= 0 ? stamp(time) : "Pending";
        // Verified recovery belongs to follow-up, not the weekend scale.
        if (!marks[i]) return;
        marks[i].hidden = !(time >= start && time <= end);
        if (!marks[i].hidden) marks[i].style.left = offset(time);
      });
    }
    function show(batch, position) {
      const hour = position.step;
      progress.value = hour;
      status.textContent = `Worker rerun · hour ${hour}/${recipe.steps} · ${stamp(hour * 60)} UTC`;
      pair.forEach(({ config }, column) => {
        const incident = batch[config.policy].state.incidents.find(row => row.id === "case-3-1");
        updateLane(column, hour * 60, incident);
      });
    }
    function failed(error) {
      clear();
      status.textContent = `Worker error: ${error.message}. Reset to retry.`;
    }
    async function run(target) {
      const visit = clock;
      running = true;
      step.disabled = true;
      play.textContent = "Stop";
      try {
        while (running && visit.position.step < target) {
          await visit.step(Math.min(recipe.batchSteps, target - visit.position.step));
          if (clock !== visit) return;
        }
        running = false;
        step.disabled = visit.position.step === recipe.steps;
        play.disabled = false;
        play.textContent = step.disabled ? "Rerun" : "Run";
      } catch (error) {
        if (clock === visit) failed(error);
      }
    }
    const out = slide({
      group: "communities", kicker: `The Friday Release · Synthetic incident · Seed ${seed}`,
      title: "Friday’s alert can outlast the shift",
      lede: "Who can contain Friday’s incident by midnight? When can each team verify recovery?",
      towns: [t],
      side: [
        h("p", {}, "Both allow releases 24/7. Continuous uses local shifts. On-call desk adds coverage for reports and approvals, not deployments."),
        h("div", { class: "rt-tags" }, step, play, reset, status),
        progress, weekend,
        h("p", { class: "rt-note" }, "Each line runs from the first report until containment or the current hour."),
        results,
        h("p", {}, h("b", {}, "Monitoring can’t approve containment or ship a fix.")),
        h("div", { class: "rt-tags" }, link("Investigate the handoff", "../friday-release.html"),
          link("Compare more seeds", "../studies.html#friday-release")),
      ],
      enter() {
        clear();
        if (!window.CracktroDeck.reducedMotion() && !weekend.closest(".still, .motion-off")) {
          shade.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0)" }], 1200);
        }
      },
      leave: clear,
      notes: `What: Two workers replay one synthetic Friday report. The live town illustrates monitoring on a separate clock.
Why: An alert is not approval. Containing an incident is not the same as deploying and verifying a repair.
When: Ask for a prediction, then step to Friday evening, midnight, Monday and the end of follow-up. Compare the two columns, not the town counters.`,
    });
    clear();
    const calendar = h("div", { class: "handoff", role: "img", "aria-label": "Friday release calendar" },
      window.CracktroDeck.aw.iconSvg("calendar", "currentColor"), h("b", {}, "FRI"));
    out.el.append(window.CracktroDeck.preview(calendar, "visual"));
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(pair.map(({ model, config }) => [config.policy, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(_sims, _slide, group) {
        clock = group;
        group.onFrame(show);
        step.disabled = play.disabled = false;
        if (rerun) run(recipe.steps);
        rerun = false;
      },
    });
  },
});
