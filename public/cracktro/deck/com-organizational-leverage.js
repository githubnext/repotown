// Illustrative comparison: one synthetic workload, three ways to run the team.
import { advance, trials } from "../studies/study.js";
import { organizationTown, startOrganizationPolicy } from "../studies/organization-town.js";
import recipe from "../studies/organizational-leverage.json" with { type: "json" };

const recipeURL = new URL("../studies/organizational-leverage.json", import.meta.url);
const arms = ["Manual", "Automated", "Expert"];
const runs = trials({
  ...recipe, seeds: [recipe.seeds[0]],
  arms: Object.fromEntries(arms.map(arm => [arm, recipe.arms[arm]])),
}, recipeURL);

window.CracktroDeck.slide({
  id: "com-organizational-leverage",
  scope: true,
  css: `
    .rt-body { grid-template-columns: 792px 1fr; }
    .rt-side { gap: 18px; padding: 6px; font-size: 24px; background: var(--rt-panel); }
    .rt-side .rt-note { font-size: 21px; }
    .rt-tags { gap: 14px; }
    [role=status] { font-weight: 700; }
    .rt-side button:disabled { color: var(--rt-muted); border-color: var(--rt-line); cursor: default; }
    .rt-table tr > * { padding: 10px 8px; vertical-align: middle; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table th { text-transform: none; letter-spacing: normal; font: 600 21px/1.2 var(--sans); }
    .rt-table tbody th { color: var(--rt-fg); }
    .rt-table td { font: 600 24px/1.4 var(--mono); }
    .rt-table tr > :last-child { background: var(--rt-panel); color: var(--rt-fg); width: 112px; }
    .rt-table td:last-child::after { content: ""; display: block; width: var(--share, 0%); height: 6px;
      background: var(--rt-accent, var(--rt-green)); }
  `,
  build({ h, slide, town, table, button }) {
    const { seed, steps } = runs[0];
    const expert = recipe.arms.Expert;
    const t = town({
      title: "Live town · Expert", flags: ["cityTime"], config: organizationTown(seed, expert),
      hint: "Play to inspect the team’s work. Shift+Esc returns to the study.",
    });
    t.resetButton.remove();
    const results = table(["Approach", "PRs in", "Done", "Passed", "Actions", "Spent", "Left", "Streak"],
      arms.map(arm => [arm, "–", "–", "–", "–", "–", "–", "–"]));
    results.setAttribute("aria-label", "Worker replay: pull requests, player actions, AI Credits and delivery streak in days");
    const status = h("p", { role: "status" });
    const next = button("Step 1 day", null, { class: "rt-btn rt-primary", onclick: () => run(1) });
    const finish = button("Finish", null, { onclick: () => run(steps - day) });
    const reset = button("Reset study", "reset", {
      onclick: () => window.CracktroDeck.deck().go("com-organizational-leverage", { restart: true }),
    });
    let day = 0, active;

    function clear() {
      next.disabled = finish.disabled = true;
      for (const cell of results.querySelectorAll("td")) {
        cell.textContent = "–";
        cell.style.removeProperty("--share");
      }
    }
    async function run(count) {
      const visit = active;
      next.disabled = finish.disabled = true;
      try {
        const frames = await Promise.all(visit.map(sim => advance(sim, count)));
        if (active !== visit) return;
        const viewer = await t.viewer();
        if (active !== visit || viewer !== t.win()?.town?.viewer) return;
        if (count) t.win().RepoTown.advanceTime("town", { game: 20 * count });
        else startOrganizationPolicy(viewer.world, expert);

        day = frames[0].position.step;
        frames.forEach(({ state }, i) => {
          const cells = results.tBodies[0].rows[i].cells;
          cells[1].textContent = state.arrived;
          cells[2].textContent = state.completed;
          cells[3].textContent = state.qualified;
          cells[4].textContent = state.interventions;
          cells[5].textContent = state.spent;
          cells[6].textContent = state.wallet;
          cells[7].textContent = state.autonomousDays;
          cells[7].style.setProperty("--share", `${100 * state.autonomousDays / steps}%`);
        });
        status.textContent = `Worker replay · Seed ${seed} · Day ${day} of ${steps}`;
        next.disabled = finish.disabled = day === steps;
      } catch (error) {
        if (active !== visit) return;
        clear();
        status.textContent = `Replay failed: ${error.message}`;
      }
    }
    const out = slide({
      group: "communities", kicker: "Synthetic study · Organizational leverage",
      title: "How long can the team deliver without you?",
      lede: "Predict which team will have the longest streak of tested merges. How many AI Credits will it spend?",
      towns: [t],
      side: [
        h("div", { class: "rt-tags" }, next, finish, reset), status, results,
        h("p", {}, h("b", {}, "Streak "), "is the longest run of days when the team delivered at least one passing PR each day without a player action."),
        h("p", { class: "rt-note" }, h("b", {}, "Done "), "counts merged PRs with the required label and reply. ", h("b", {}, "Passed "), "counts those whose final PR revision passed tests."),
        h("p", { class: "rt-note" }, h("b", {}, "Actions "), "count what the player does, including setup. Compare delivery and test results with AI Credits spent and left."),
      ],
      notes: "What: Compare three approaches to the same synthetic workload. The bars show each team’s longest delivery streak without player actions.\nWhy: An idle team needs no help either. Check which pull requests passed tests and how much the team spent.\nWhen: Ask for a prediction, step a day and inspect the Expert town. Finish to compare all three workers on one seed, not an average.",
      enter() {
        day = 0;
        clear();
        status.textContent = "Starting three approaches…";
      },
      leave() { active = null; },
    });
    return CracktroSim.attach(out, {
      autostart: false,
      sims: Object.fromEntries(runs.map(({ arm, model, config }) => [arm, { model, seed, config }])),
      ready(sims) {
        active = arms.map(arm => sims[arm]);
        if (active.some(sim => sim.status === "FAILED" || sim.closed)) {
          status.textContent = "Study unavailable. Reset to retry.";
          return;
        }
        run(0);
      },
    });
  },
});
