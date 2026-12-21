import { trials } from "../studies/study.js";
import { advanceTrust, aiTrustTown } from "../studies/ai-trust-town.js";
import recipe from "../studies/ai-trust.json" with { type: "json" };

const recipeURL = new URL("../studies/ai-trust.json", import.meta.url);
const pair = trials(recipe, recipeURL).filter(run => run.seed === recipe.seeds[0]);

window.CracktroDeck.slide({
  id: "com-ai-trust",
  scope: true,
  css: `
    .cr-head .cr-lede { font-size: 28px; max-width: 1650px; }
    .rt-body { grid-template-columns: 684px 1fr; }
    .rt-side { gap: 12px; font-size: 22px; padding: 6px; }
    .rt-side .rt-note { font-size: 21px; }
    .rt-note a { color: var(--rt-fg); text-decoration: underline; text-underline-offset: 4px; }
    .rt-tags, label { align-items: center; gap: 12px; }
    label { margin-left: auto; display: flex; cursor: pointer; }
    input { width: 24px; height: 24px; accent-color: var(--rt-accent, var(--rt-green)); }
    input:focus-visible { outline: 4px solid var(--rt-blue); outline-offset: 3px; }
    .rt-side button[aria-pressed=true] { text-decoration: underline; text-underline-offset: 4px; }
    .rt-side button:disabled { color: var(--rt-muted); border-color: var(--rt-line); cursor: default; }
    [role=status] { margin-left: auto; font-size: 20px; font-weight: 700; }
    .rt-table { table-layout: fixed; }
    .rt-table tr > * { padding: 5px 10px; vertical-align: middle; }
    .rt-table tr > :first-child { width: 45%; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table tbody th { text-transform: none; letter-spacing: normal; font: 500 22px/1.25 var(--sans); color: var(--rt-fg); }
    .rt-table td { font: 600 22px/1.25 var(--mono); }
    .rt-table td[data-score]::before { content: ""; display: inline-block; width: 90px; height: 10px; margin-right: 10px;
      background: linear-gradient(to right, var(--rt-accent, var(--rt-green)) var(--score), var(--rt-line) var(--score)); }
  `,
  build({ h, slide, town, table, button }) {
    const { seed, steps } = pair[0];
    const sims = Object.fromEntries(pair.map(({ arm, model, config }) => [arm, { model, seed, config }]));
    const t = town({
      title: "Live town · Human review required", flags: ["cityTime"],
      config: aiTrustTown(seed, sims.required.config),
      hint: "Play to inspect Ada’s work and the review queue. Shift+Esc returns to the study.",
    });
    t.resetButton.remove();
    const fields = [
      ["delegations", "Team delegations"],
      ["verified", "Of those, human-reviewed"],
      ["trust", "Ada’s trust (0–100)"],
      ["distrust", "Ada’s distrust (0–100)"],
      ["failures", "Failures Ada observed"],
      ["merges", "PRs merged"],
      ["value", "Clean merge value (points)"],
      ["debt", "Technical debt (minutes)"],
    ];
    const results = table(["Human review", "Optional", "Required"], fields.map(([, label]) => [label, "–", "–"]));
    results.setAttribute("aria-label", "Worker replay by human review policy");
    const status = h("span", { role: "status" });
    const report = h("p", { class: "rt-note" });
    const failure = h("input", { type: "checkbox", name: "failure", onchange: () => restart() });
    failure.checked = sims.required.config.failure;
    const minutesOptions = [15, 120];
    const costs = minutesOptions.map(minutes => button(`${minutes} min`, null, {
      "aria-pressed": String(minutes === sims.required.config.minutes), onclick: () => restart(minutes),
    }));
    const next = button("Step 1 day", null, { class: "rt-btn rt-primary", onclick: () => run(1) });
    const finish = button("Finish", null, { onclick: () => run(steps - day) });
    const reset = button("Reset", "reset", { onclick: () => restart() });
    let day = 0;

    function start() {
      day = 0;
      next.disabled = finish.disabled = true;
      status.textContent = "Starting both policies…";
      report.textContent = failure.checked
        ? "At the start of day 2, all four authors hear that a Copilot API change was rolled back."
        : "No rollback report. Authors can still learn about mistakes through tests and reviews.";
      for (const cell of results.querySelectorAll("td")) {
        cell.textContent = "–";
        cell.removeAttribute("data-score");
      }
    }
    function restart(minutes = sims.required.config.minutes) {
      for (const sim of Object.values(sims)) sim.config = { ...sim.config, minutes, failure: failure.checked };
      costs.forEach((b, i) => b.setAttribute("aria-pressed", String(minutesOptions[i] === minutes)));
      start();
      t.setVariant({ config: aiTrustTown(seed, sims.required.config) });
      // A synchronized clock owns both workers. Reopen the pair rather than resetting one member.
      out.sims.open().catch(failed);
    }
    function failed(error) {
      next.disabled = finish.disabled = true;
      status.textContent = `Replay failed: ${error.message}`;
    }
    async function run(count) {
      const clock = out.sims.clock;
      next.disabled = finish.disabled = true;
      try { await clock.step(count); }
      catch (error) { if (clock === out.sims.clock) failed(error); }
    }
    async function show(clock, frames, step) {
      try {
        const v = await t.viewer(), w = t.win();
        if (clock !== out.sims.clock || v !== w?.town?.viewer) return;
        for (let i = day; i < step; i++) {
          advanceTrust(w.RepoTown, v.world, seed, sims.required.config, i, () => w.RepoTown.advanceTime("town", { game: 20 }));
        }
        day = step;
        fields.forEach(([key], row) => pair.forEach(({ arm }, column) => {
          const cell = results.tBodies[0].rows[row].cells[column + 1];
          const value = frames[arm].state[key];
          cell.textContent = value;
          if (key === "trust" || key === "distrust") {
            cell.setAttribute("data-score", "");
            cell.style.setProperty("--score", `${value}%`);
          }
        }));
        status.textContent = `Workers · Seed ${seed} · Day ${day} of ${steps}`;
        next.disabled = finish.disabled = day === steps;
      } catch (error) {
        if (clock === out.sims.clock) failed(error);
      }
    }
    const out = slide({
      group: "communities", kicker: "Synthetic study · Human review",
      title: "Delegating to Copilot doesn’t prove trust",
      lede: "Will four authors delegate more if a human must review every PR? Watch Ada’s trust and distrust.",
      towns: [t],
      side: [
        h("div", { class: "rt-tags" }, "Verification cost",
          h("div", { class: "rt-seg", role: "group", "aria-label": "Verification cost" }, costs),
          h("label", {}, failure, "API rollback report")),
        report,
        h("div", { class: "rt-tags" }, next, finish, reset, status),
        results,
        h("p", {}, "Ada can distrust API changes yet delegate tests. Each score averages her beliefs across tasks."),
        h("p", { class: "rt-note" }, "One-seed illustration, not the study panel. ",
          h("a", { href: "https://github.com/githubnext/repotown/blob/main/spec/empirical/ai-trust-results.md",
            target: "_blank", rel: "noopener" }, "Recorded study and limits")),
      ],
      notes: "What: Compare two synthetic towns with identical assignments and different human review rules.\nWhy: A delegation records a choice, not a belief. Look at Ada’s two scores alongside the team’s delivery.\nWhen: Step past the day-two report, then raise the cost of checking and replay the same seed.",
      enter: start,
    });
    return CracktroSim.attach(out, {
      sims, sync: true, autostart: false, onError: failed,
      ready(_sims, _slide, clock) {
        clock.onFrame((frames, { step }) => show(clock, frames, step));
      },
    });
  },
});
