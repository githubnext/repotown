// Illustrative: matched synthetic workloads, not fitted forecasts. The town has its own clock.
import recipe from "../studies/calibrated-enterprise.json" with { type: "json" };
import { trials } from "../studies/study.js";

const runs = trials(recipe, new URL("../studies/calibrated-enterprise.json", import.meta.url))
  .filter(run => run.seed === 7);
const { seed, steps } = runs[0];
const week = 7 * 24;
const fields = [
  ["arrived", "Tasks received"], ["completed", "Tasks completed"], ["unfinished", "Unfinished"],
  ["reviews", "Approvals"], ["runnerHours", "Runner hours"], ["wait", "Total queue wait (h)"],
];

window.CracktroDeck.slide({
  id: "com-calibrated-enterprise",
  scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-green: light-dark(#1a7f37, #3fb950);
      background: light-dark(#fff, transparent); }
    .cr-head .cr-lede { color: var(--rt-muted); }
    .rt-body { grid-template-columns: 760px 1fr; gap: 32px; }
    .rt-side { gap: 14px; padding: 16px; background: var(--rt-panel-2); border-radius: 18px; font-size: 24px; }
    .rt-side .rt-note { font-size: 21px; }
    .rt-tags { align-items: center; gap: 12px; }
    .rt-tags b { margin-left: auto; }
    .rt-table tr > * { padding: 6px 12px; }
    .rt-table th { font: 600 22px/1.3 var(--sans); color: var(--rt-fg); text-transform: none; letter-spacing: normal; }
    .rt-table td { font: 600 23px/1.3 var(--mono); }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table thead, .rt-table tbody tr:nth-child(3) { background: var(--rt-panel); }
    .rt-side button:disabled { cursor: default; color: var(--rt-muted); border-color: var(--rt-line); }
    .rt-side a { color: var(--rt-fg); text-underline-offset: 4px; }
    .rt-frame .cr-live { width: max-content; height: auto; }
    .timer { display: none; }
    :scope[data-cr-reframe] .timer { display: block; position: absolute; width: 240px; height: 240px; color: var(--rt-green); }
  `,
  build({ h, slide, town, table, button }) {
    const jobs = h("span", { role: "status" });
    const t = town({
      title: "Live town · Three runners · Separate clock", edit: true, flags: ["cityTime"], delay: 0, hint: jobs,
      config: {
        data: {
          name: "demo/midway", host: false,
          pulls: [{ id: "coaster", number: 1, title: "Add a roller coaster", checks: "success" }],
          runs: [{ id: "checks", name: "Ride checks", for: "coaster", status: "success", workflow: {
            on: ["pull_request", "workflow_dispatch"],
            jobs: ["lint", "build", "test", "docs"].map(id => ({ id, steps: [id === "docs" ? "build" : id] })),
          } }],
        },
        game: { game: "town", seed: "midway", simulation: { runnerSlots: 3, meetings: [] } },
        view: { motion: false, select: "checks" },
      },
    });
    const dispatch = button("Dispatch four jobs", null, { onclick: () => t.run(({ world }, w) => {
      if (world.runStatus("checks")?.dispatchable) world.dispatchRun("checks");
      w.RepoTown.advanceTime("town", { game: 1.5 });
      const run = world.runStatus("checks");
      dispatch.textContent = run?.running || run?.queued ? "Step jobs" : "Dispatch four jobs";
      jobs.textContent = run?.jobs.map(job => `${job.id}: ${job.state}`).join(" · ") || "Reset to restore the ride checks.";
    }) });
    t.resetButton.replaceWith(dispatch);

    const results = table(["Worker totals", ...runs.map(run => run.arm)], [
      ["Owned + borrowed", ...runs.map(() => "—")],
      ...fields.map(([, label]) => [label, ...runs.map(() => "—")]),
    ]);
    const time = h("b");
    const prompt = h("p", { role: "status" });
    let weekTotals;
    const step = button("Advance 1 week", null, { class: "rt-btn rt-primary", onclick: () => {
      step.disabled = true;
      const clock = out.sims.clock;
      const hours = clock.position.step === 0 ? week : steps - week;
      clock.step(hours).catch(error => { if (clock === out.sims.clock) failed(error); });
    } });
    const reset = button("Reset", "reset", {
      onclick: () => window.CracktroDeck.deck().go("com-calibrated-enterprise", { restart: true }),
    });
    let loading;
    function failed(error) {
      loading = false;
      step.disabled = true;
      time.textContent = "Replay unavailable";
      prompt.title = error.message;
      prompt.textContent = "Worker error. Reset to retry the comparison.";
    }
    function show(batch, { step: hour }) {
      loading = false;
      step.disabled = hour === steps;
      step.textContent = !hour ? "Advance 1 week" : hour === week ? "Advance 1 day" : "Complete";
      time.textContent = `Seed ${seed} · Hour ${hour} / ${steps}`;
      const rows = results.tBodies[0].rows;
      runs.forEach(({ arm, config }, i) => {
        const owned = hour > week ? config.increaseTo ?? config.base : config.base;
        rows[0].cells[i + 1].textContent = `${owned} + ${config.borrowed}`;
        fields.forEach(([key], j) => {
          rows[j + 1].cells[i + 1].textContent = hour ? batch[arm].state[key] : "—";
        });
      });
      if (!hour) {
        weekTotals = null;
        prompt.textContent = "Predict: will borrowing one of the three runners change how long jobs wait over a full week?";
      } else if (hour === week) {
        weekTotals = batch;
        prompt.textContent = "Same week, different ownership. Will six runners finish more tasks than five on day eight?";
      } else {
        const finished = arm => batch[arm].state.completed - weekTotals[arm].state.completed;
        prompt.textContent = `Tasks completed on day eight: ${finished("Owned")} with five runners, ${finished("Borrowed")} with six. Would the loan help on another workload?`;
      }
    }
    const out = slide({
      group: "communities", kicker: "The Calibrated Enterprise · Synthetic study",
      title: "Can a queue tell you who owns the runners?",
      lede: "Follow a week of daily work across four repositories sharing three GitHub Actions runners.",
      towns: [t],
      side: [
        h("div", { class: "rt-tags" }, step, reset, time),
        results, prompt,
        h("p", {}, `At hour ${week}, Owned and Borrowed each get five runners of their own. Borrowed keeps the loan. Unchanged keeps three.`),
        h("p", { class: "rt-note" }, "One example, not a fitted forecast. ",
          h("a", { href: "../studies.html#calibration", target: "_blank", rel: "noopener" }, "Check independent evidence ↗")),
      ],
      enter() {
        loading = step.disabled = true;
        time.textContent = "Starting workers…";
        prompt.removeAttribute("title");
        prompt.textContent = "";
        for (const cell of results.querySelectorAll("td")) cell.textContent = "—";
        dispatch.textContent = "Dispatch four jobs";
        jobs.textContent = "Which job waits for a runner? Play enters town. Shift+Esc returns.";
      },
      extra: { remaining: () => loading || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0 },
      notes: `What: Three synthetic runs share a week of daily arrivals and a one-day follow-up. The backlog carries over. The live town illustrates a separate queue.
Why: Even a full week of matching waits need not identify who supplied the runners. Test forecasts on evidence withheld from calibration.
When: Dispatch the ride checks, predict the wait and advance one week. Predict the effect of keeping the loan, then advance one day. This seed is not a fitted forecast.`,
    });
    out.el.append(window.CracktroDeck.preview(h("div", { class: "timer", role: "img", "aria-label": "Queue wait" },
      window.CracktroDeck.aw.iconSvg("stopwatch", "currentColor")), "visual"));
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(runs.map(({ arm, model, config, seed }) => [arm, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(_handles, _slide, clock) { clock.onFrame(show); },
    });
  },
});
