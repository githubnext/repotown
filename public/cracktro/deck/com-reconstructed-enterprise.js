// Illustrative: three synthetic changes, one runner, no new work. The town has its own clock.
import recipe from "../studies/reconstructed-enterprise.json" with { type: "json" };
import { trials } from "../studies/study.js";

const pair = trials(recipe, new URL("../studies/reconstructed-enterprise.json", import.meta.url))
  .filter(run => run.seed === 7);
const cutoff = 4;
const fields = [
  ["completed", "Changes finished"], ["unfinished", "Still open"], ["reviews", "New approvals"],
  ["runnerHours", "Runner hours used"], ["wait", "Queue wait (hours)"],
];

window.CracktroDeck.slide({
  id: "com-reconstructed-enterprise",
  scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-green: light-dark(#1a7f37, #3fb950);
      background: light-dark(#fff, transparent); }
    .cr-head .kicker { color: light-dark(#424a53, #9198a1); }
    .cr-head .cr-lede { color: var(--rt-muted); max-width: 1700px; font-size: 30px; }
    .rt-body { grid-template-columns: 710px 1fr; gap: 32px; }
    .rt-side { gap: 14px; padding: 16px; background: var(--rt-panel-2); border-radius: 18px; font-size: 24px; }
    .rt-side .rt-note { font-size: 21px; }
    .rt-side a { color: var(--rt-fg); text-underline-offset: 4px; }
    .rt-tags { align-items: center; gap: 12px; }
    .rt-tags b { margin-left: auto; }
    .rt-side button:disabled { color: var(--rt-muted); border-color: var(--rt-line); cursor: default; }
    .rt-side button[aria-pressed="true"] { background: var(--rt-panel); color: var(--rt-fg); border-color: var(--rt-green); }
    .rt-side button[aria-pressed="true"]::before { content: "✓"; }
    .rt-table tr > * { padding: 7px 12px; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table th { font: 600 22px/1.3 var(--sans); text-transform: none; letter-spacing: normal; color: var(--rt-fg); }
    .rt-table td { font: 600 23px/1.3 var(--mono); }
    .rt-table tbody tr:first-child { background: var(--rt-panel); }
    .rt-table tbody tr:first-child > * { font-size: 30px; }
    .rt-frame .cr-live { width: max-content; height: auto; }
    .change { display: none; }
    :scope[data-cr-reframe] .change { display: block; position: absolute; width: 240px; height: 240px; color: var(--rt-green); }
  `,
  build({ h, slide, runnerTown, table, button }) {
    const { t, resetTown } = runnerTown({
      name: "demo/rides", seed: "rides", pull: "coaster", title: "Add a roller coaster",
      workflow: "Ride checks", jobs: ["build", "test"], slots: 1,
      hint: "Separate clock. Dispatch two jobs and see which one waits.",
    });
    t.resetButton.remove();

    const predictions = ["Resume", "Tie", "Restart"].map(label => button(label, null, {
      "aria-pressed": "false", onclick() {
        for (const choice of predictions) choice.setAttribute("aria-pressed", String(choice === this));
      },
    }));
    const results = table(["Worker rerun", ...pair.map(run => run.arm)],
      fields.map(([, label]) => [label, "—", "—"]));
    const time = h("b");
    const status = h("p", { role: "status", "aria-live": "polite" });
    const step = button("Step 1 hour", null, { class: "rt-btn rt-primary", onclick: () => {
      step.disabled = true;
      for (const choice of predictions) choice.disabled = true;
      const clock = out.sims.clock;
      clock.step().catch(error => { if (clock === out.sims.clock) failed(error); });
    } });
    const reset = button("Reset", "reset", {
      onclick: () => window.CracktroDeck.deck().go("com-reconstructed-enterprise", { restart: true }),
    });
    let loading;
    function failed(error) {
      loading = false;
      step.disabled = true;
      time.textContent = "Worker error";
      status.textContent = `${error.message} Reset to retry.`;
    }
    function show(batch, { step: hour }) {
      loading = false;
      time.textContent = `Seed ${pair[0].seed} · Hour ${hour} / ${cutoff}`;
      step.disabled = hour === cutoff;
      pair.forEach(({ arm }, i) => fields.forEach(([key], j) => {
        results.tBodies[0].rows[j].cells[i + 1].textContent = batch[arm].state[key];
      }));
      const resume = batch.Reconstructed.state.completed;
      const restart = batch.Simplified.state.completed;
      if (!hour) {
        status.textContent = "Both start with three open changes. No new work arrives.";
      } else if (hour < cutoff) {
        const question = [
          "Which change could finish without a new vote?",
          "Does less time in the queue mean more work got done?",
          "Does a new approval count as a finish yet?",
        ][hour - 1];
        status.textContent = `Hour ${hour}: ${resume} finished after resuming, ${restart} after restarting. ${question}`;
      } else {
        const winner = resume === restart ? "Tie" : resume > restart ? "Resume" : "Restart";
        const guess = predictions.find(choice => choice.getAttribute("aria-pressed") === "true");
        const verdict = !guess ? "" : guess.textContent === winner ? "You called it! " : "Not quite. ";
        status.textContent = `${verdict}By hour ${hour}, ${resume} finished after resuming and ${restart} after restarting. The earlier approval counts only when we resume.`;
      }
    }
    const out = slide({
      group: "communities", kicker: "The Reconstructed Enterprise · Synthetic study",
      title: "What happens if we restart all three changes?",
      lede: "One check has two hours left on the only runner. A second waits. The third change already has approval.",
      towns: [t],
      side: [
        h("p", {}, h("b", {}, "Reconstructed: "), "resume where we left off.", h("br"),
          h("b", {}, "Simplified: "), "restart all three from scratch."),
        h("p", {}, "Predict: which finishes more changes by hour 4?"),
        h("div", { class: "rt-tags", role: "group", "aria-label": "Your prediction" }, predictions),
        h("div", { class: "rt-tags" }, step, reset, time),
        results, status,
        h("p", { class: "rt-note" }, "Synthetic example, not a forecast. ",
          h("a", { href: "../studies.html#calibration-reconstruction", target: "_blank", rel: "noopener" }, "Reconstruction dashboard ↗")),
      ],
      enter() {
        resetTown();
        loading = step.disabled = true;
        time.textContent = "Starting workers…";
        status.textContent = "";
        for (const choice of predictions) {
          choice.disabled = false;
          choice.setAttribute("aria-pressed", "false");
        }
        for (const cell of results.querySelectorAll("td")) cell.textContent = "—";
      },
      extra: { remaining: () => loading || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0 },
      notes: `What: Two synthetic runs start with the same three changes and one runner. No new work arrives. Only the reconstructed run keeps progress and approval.
Why: An open count alone loses which check holds the runner and which change can finish without another vote. This example is not a forecast.
When: Predict which run finishes more by hour four. Step one hour at a time, then reset. Dispatch two jobs in the live town to inspect a queue on a separate clock.`,
    });
    out.el.append(window.CracktroDeck.preview(h("div", { class: "change", role: "img", "aria-label": "Pull request" },
      window.CracktroDeck.aw.iconSvg("pr", "currentColor")), "visual"));
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(pair.map(({ arm, model, config, seed }) => [arm, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(_sims, _slide, clock) { clock.onFrame(show); },
    });
  },
});
