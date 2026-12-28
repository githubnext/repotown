import recipe from "../studies/friday-release.json" with { type: "json" };
import { FRIDAY_START } from "../studies/friday-release-model.js";
import { trials } from "../studies/study.js";

const seed = 42;
// The demo seed is deliberately outside the registered study panel.
const pair = trials({ ...recipe, seeds: [seed] }, new URL("../studies/friday-release.json", import.meta.url))
  .filter(run => ["continuous", "oncall"].includes(run.config.policy));
const friday = 4 * 168; // Friday at 16:00 UTC, at the end of week 4.
const checkpoints = [friday + 2, friday + 8, friday + 72, recipe.steps];
const stages = { detection: "Reported", acknowledgement: "Acknowledged", containment: "Contained", recovery: "Verified recovery" };
const date = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
});
const stamp = minutes => date.format(Date.parse(FRIDAY_START) + minutes * 60000);

window.CracktroDeck.slide({
  id: "com-friday-release",
  scope: true,
  css: `
    .rt-body { grid-template-columns: 770px 1fr; }
    .rt-side { padding: 18px; gap: 12px; font-size: 24px; background: var(--rt-panel-2); border-radius: 18px; }
    .rt-frame .cr-live { width: max-content; height: auto; }
    .rt-side .rt-note { font-size: 22px; }
    .rt-side .rt-tags { gap: 14px; }
    .rt-table { table-layout: fixed; }
    .rt-table th, .rt-table td { padding: 11px 6px; }
    .rt-table th { text-transform: none; letter-spacing: normal; font: 600 24px/1.3 var(--sans); }
    .rt-table td { font: 600 21px/1.4 var(--mono); white-space: nowrap; }
    .rt-table tbody tr:last-child { background: var(--rt-panel); }
    .rt-table tbody tr:last-child th { color: var(--rt-fg); }
    .rt-side progress { width: 100%; accent-color: var(--rt-green); }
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
    const results = table(["Stage (UTC)", ...pair.map(run => run.arm)],
      Object.values(stages).map(label => [label, "—", "—"]));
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
      for (const cell of results.querySelectorAll("td")) cell.textContent = "—";
    }
    function show(batch, position) {
      const hour = position.step;
      progress.value = hour;
      status.textContent = `Worker rerun · hour ${hour}/${recipe.steps} · ${stamp(hour * 60)} UTC`;
      pair.forEach(({ config }, column) => {
        const incident = batch[config.policy].state.incidents.find(row => row.id === "case-3-1");
        Object.keys(stages).forEach((stage, i) => {
          const time = incident?.[stage];
          results.tBodies[0].rows[i].cells[column + 1].textContent = time >= 0 ? stamp(time) : "—";
        });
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
      lede: "Who can contain the incident by midnight? Who can ship a fix?",
      towns: [t],
      side: [
        h("p", {}, "Both allow releases 24/7. Continuous uses local shifts. On-call desk adds coverage for reports and approvals, not deployments."),
        h("div", { class: "rt-tags" }, step, play, reset),
        status, progress, results,
        h("p", { class: "rt-note" }, "Week 4 · Shared infrastructure. A dash means not yet observed."),
        h("p", {}, h("b", {}, "Monitoring can’t approve containment or ship a fix.")),
        h("div", { class: "rt-tags" }, link("Investigate the handoff", "../friday-release.html"),
          link("Compare more seeds", "../studies.html#friday-release")),
      ],
      enter: clear, leave: clear,
      notes: `What: Two workers replay one synthetic Friday report. The live town illustrates monitoring on a separate clock.
Why: An alert is not approval. Containing an incident is not the same as deploying and verifying a repair.
When: Ask for a prediction, then step to Friday evening, midnight, Monday and the end of follow-up. Compare the two columns, not the town counters.`,
    });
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
