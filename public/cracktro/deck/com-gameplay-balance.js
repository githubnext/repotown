// Illustrative replay: the workers measure synthetic actions, not player time.
import { advance, trials } from "../studies/study.js";
import { balanceTown, startPolicy } from "../studies/balance-town.js";
import recipe from "../studies/gameplay-balance.json" with { type: "json" };

const recipeURL = new URL("../studies/gameplay-balance.json", import.meta.url);
const pair = trials(recipe, recipeURL).filter(run => run.seed === recipe.seeds[0]);

window.CracktroDeck.slide({
  id: "com-gameplay-balance",
  scope: true,
  css: `
    .rt-body { grid-template-columns: 720px 1fr; }
    .rt-side { gap: 20px; padding: 6px; font-size: 24px; }
    .rt-side .rt-note { font-size: 21px; }
    .rt-tags { gap: 14px; }
    [role=status] { font-weight: 700; }
    .rt-side button:disabled { color: var(--rt-muted); border-color: var(--rt-line); cursor: default; }
    .rt-table tr > * { padding: 10px 8px; vertical-align: middle; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table th { text-transform: none; letter-spacing: normal; font: 600 21px/1.2 var(--sans); }
    .rt-table tbody th { color: var(--rt-fg); }
    .rt-table td { font: 600 24px/1.4 var(--mono); }
    .rt-table tr > :nth-child(4) { background: var(--rt-panel); color: var(--rt-fg); }
    .rt-table td:nth-child(4)::after { content: ""; display: block; width: var(--share, 0%); height: 6px;
      background: var(--rt-accent, var(--rt-green)); }
  `,
  build({ h, slide, town, table, button }) {
    const { seed, steps } = pair[0];
    const t = town({
      title: "Live town · Automated", flags: ["cityTime"], config: balanceTown(seed),
      hint: "Play to inspect the team’s work. Shift+Esc returns to the study.",
    });
    t.resetButton.remove();
    const results = table(["Approach", "PRs in", "Merged", "Decisions", "Team tasks", "AI Credits spent"],
      pair.map(({ arm }) => [arm, "–", "–", "–", "–", "–"]));
    results.setAttribute("aria-label", "Worker replay of the same incoming contributions");
    const status = h("p", { role: "status" });
    const next = button("Step 1 day", null, { class: "rt-btn rt-primary", onclick: () => run(1) });
    const finish = button("Finish", null, { onclick: () => run(steps - day) });
    const reset = button("Reset study", "reset", {
      onclick: () => window.CracktroDeck.deck().go("com-gameplay-balance", { restart: true }),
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
        else startPolicy(viewer.world, pair[2].config);

        day = frames[0].position.step;
        const max = Math.max(1, ...frames.map(({ state }) => state.interventions));
        frames.forEach(({ state }, i) => {
          const cells = results.tBodies[0].rows[i].cells;
          cells[1].textContent = state.arrived;
          cells[2].textContent = state.merged;
          cells[3].textContent = state.interventions;
          cells[3].style.setProperty("--share", `${100 * state.interventions / max}%`);
          cells[4].textContent = state.autonomous;
          cells[5].textContent = state.spent;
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
      group: "communities", kicker: "Synthetic study · Gameplay balance",
      title: "Same pull requests, fewer player decisions?",
      lede: "Predict which approach will merge the most PRs with the fewest decisions: do it yourself, delegate or automate.",
      towns: [t],
      side: [
        h("div", { class: "rt-tags" }, next, finish, reset), status, results,
        h("p", {}, h("b", {}, "Decisions "), "count successful actions the player took, including setup. A shorter bar can also mean more PRs left waiting. Check the merges."),
        h("p", { class: "rt-note" }, h("b", {}, "Team tasks "), "count tested team merges on requests from day 6 onward with both an automated label and a reply."),
        h("p", { class: "rt-note" }, "This single synthetic run counts actions, not human time or enjoyment."),
      ],
      notes: "What: Replay three ways to handle the same synthetic contributions.\nWhy: Fewer player actions can also mean less work got done. Compare decisions with merges and spending.\nWhen: Ask for a prediction before stepping. Inspect the automated town, then use the workers for the comparison.",
      enter() {
        day = 0;
        clear();
        status.textContent = "Starting three approaches…";
      },
      leave() { active = null; },
    });
    return CracktroSim.attach(out, {
      autostart: false,
      sims: Object.fromEntries(pair.map(({ arm, model, config }) => [arm, { model, seed, config }])),
      ready(sims) {
        active = pair.map(({ arm }) => sims[arm]);
        if (active.some(sim => sim.status === "FAILED" || sim.closed)) {
          status.textContent = "Study unavailable. Reset to retry.";
          return;
        }
        run(0);
      },
    });
  },
});
