import { advance, trials } from "../studies/study.js";
import { reviewTown } from "../studies/review-town.js";
import recipe from "../studies/review-gates.json" with { type: "json" };

const recipeURL = new URL("../studies/review-gates.json", import.meta.url);
const pair = trials(recipe, recipeURL).filter(run => run.seed === recipe.seeds[0]);

window.CracktroDeck.slide({
  id: "com-review-gates",
  scope: true,
  css: `
    .rt-body { grid-template-columns: 630px 1fr; }
    .rt-side { gap: 20px; font-size: 24px; }
    .rt-tags { gap: 14px; }
    .rt-table td { font: 600 24px/1.4 var(--mono); }
    .rt-table td:last-child { color: var(--rt-accent, var(--rt-fg)); }
    .rt-note { font-size: 21px; }
    [role=status] { font-weight: 700; }
  `,
  build({ h, slide, town, table, button }) {
    const { seed, steps } = pair[0];
    const t = town({
      title: "Two approvals", flags: ["cityTime"],
      config: reviewTown(seed, pair[1].config.requiredReviewers),
      hint: "Inspect the two-approval town. Shift+Esc returns to the study.",
    });
    const results = table(["Required", "Reviews", "Merged", "Open"], pair.map(run => [run.arm, "–", "–", "–"]));
    const status = h("p", { role: "status" });
    const next = button("Step 8 hours", null, { class: "rt-btn rt-primary", onclick: () => run(1) });
    const finish = button("Finish", null, { onclick: () => run(steps - step) });
    const reset = button("Reset study", "reset", {
      onclick: () => window.CracktroDeck.deck().go("com-review-gates", { restart: true }),
    });
    // Reset the workers and town together, never just the iframe.
    t.resetButton.remove();
    let step = 0, active;
    function lock(value) {
      next.disabled = finish.disabled = value || step === steps;
    }
    async function run(count) {
      const visit = active;
      lock(true);
      try {
        const frames = await Promise.all(visit.map(sim => advance(sim, count)));
        if (active !== visit) return;
        const viewer = await t.viewer();
        if (active !== visit || viewer !== t.win()?.town?.viewer) return;
        const hours = frames[0].position.time;
        const board = viewer.world.playbooks;
        const target = (9 + hours) * 3600;
        t.win().RepoTown.advanceTime("town", { game: (target - board.room().now) * 20 / 86400 });
        if (board.room().now !== target) throw new Error("Town missed the observation time");
        step = frames[0].position.step;
        frames.forEach(({ state }, i) => {
          const cells = results.tBodies[0].rows[i].cells;
          cells[1].textContent = state.reviews;
          cells[2].textContent = state.merged;
          cells[3].textContent = state.open;
        });
        const clock = 9 + hours;
        status.textContent = `Seed ${seed} · ${clock < 24 ? "Monday" : "Tuesday"} ${String(clock % 24).padStart(2, "0")}:00`;
        lock(false);
      } catch (error) {
        if (active === visit) status.textContent = `Replay failed: ${error.message}`;
      }
    }
    const out = slide({
      group: "communities", kicker: "Modeling developer communities · PR reviews",
      title: "What changes with a second approval?",
      lede: "Four reviewers, twelve pull requests. How many will still be waiting on Tuesday afternoon?",
      towns: [t],
      side: [
        h("div", { class: "rt-tags" }, next, finish, reset), status, results,
        h("p", {}, "The same reviewers can spread their votes across different PRs. One approval on each of two PRs clears neither under the stricter rule."),
        h("p", { class: "rt-note" }, h("b", {}, "40 paired simulations. "), "By Tuesday 17:00, requiring two approvals meant 4.48 fewer merges on average (95% bootstrap interval: 4.05 to 4.90 fewer)."),
        h("p", { class: "rt-note" }, "Fewer defective PRs merged, but fewer PRs merged overall. This does not establish a quality gain."),
      ],
      enter() {
        step = 0;
        lock(true);
        status.textContent = "Starting two review policies…";
        for (const cell of results.querySelectorAll("td")) cell.textContent = "–";
      },
      leave() { active = null; },
    });
    return CracktroSim.attach(out, {
      autostart: false,
      sims: Object.fromEntries(pair.map(({ model, seed, config }, i) => [`arm${i}`, { model, seed, config }])),
      ready(sims) {
        active = Object.values(sims);
        if (active.some(sim => sim.status === "FAILED" || sim.closed)) {
          status.textContent = "Review simulation unavailable. Reset to retry.";
          return;
        }
        run(0);
      },
    });
  },
});
