// Illustrative replay of simulated players, not observations of human learning.
import { advance, trials } from "../studies/study.js";
import { balanceTown, startLearner } from "../studies/balance-town.js";
import recipe from "../studies/player-mastery.json" with { type: "json" };

const recipeURL = new URL("../studies/player-mastery.json", import.meta.url);
const players = trials(recipe, recipeURL).filter(run => run.seed === recipe.seeds[0]).slice(0, 6);
const expert = players.find(run => run.arm === "Expert orchestrator");

window.CracktroDeck.slide({
  id: "com-player-mastery",
  scope: true,
  css: `
    .rt-body { grid-template-columns: 832px 1fr; }
    .rt-side { gap: 12px; padding: 14px; font-size: 23px;
      background: var(--rt-panel-2); border-radius: 18px; }
    .rt-side .rt-note { font-size: 21px; }
    .rt-tags { gap: 14px; }
    [role=status] { font-weight: 700; }
    .rt-side button:disabled { color: var(--rt-muted); border-color: var(--rt-line); cursor: default; }
    .rt-table tr > * { padding: 6px 8px; vertical-align: middle; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table th { text-transform: none; letter-spacing: normal; font: 600 20px/1.2 var(--sans); }
    .rt-table tbody th { color: var(--rt-fg); }
    .rt-table td { font: 600 23px/1.3 var(--mono); }
    .rt-table tr > :nth-child(4) { background: var(--rt-panel); color: var(--rt-fg); }
    .rt-table td:nth-child(4)::after { content: ""; display: block; height: 6px;
      background: var(--rt-accent, var(--rt-green)); transform: scaleX(var(--share, 0)); transform-origin: left; }
    @media (prefers-reduced-motion: no-preference) {
      .rt-table td:nth-child(4)::after { transition: transform 180ms ease-out; }
    }
    .motion-off .rt-table td::after, .still .rt-table td::after { transition: none; }
  `,
  build({ h, slide, town, table, button }) {
    const { seed, steps, config } = expert;
    const t = town({
      title: `Live town · ${expert.arm}`, flags: ["cityTime"], config: balanceTown(seed),
      hint: "Play to inspect issue labels and workflows. Shift+Esc returns to the study.",
    });
    t.resetButton.remove();
    const results = table(["Player", "Unaided", "Hinted", "Transfer", "System", "Confidence %"],
      players.map(({ arm }) => [arm, "–", "–", "–", "–", "–"]));
    results.setAttribute("aria-label", "Worker replay of six simulated players on the same incoming issues");
    const status = h("p", { role: "status" });
    const next = button("Step 1 day", null, { class: "rt-btn rt-primary", onclick: () => run(1) });
    const finish = button("Finish", null, { onclick: () => run(steps - day) });
    const reset = button("Reset study", "reset", {
      onclick: () => window.CracktroDeck.deck().go("com-player-mastery", { restart: true }),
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
        else startLearner(viewer.world, config);

        day = frames[0].position.step;
        if (viewer.world.frame !== day * 600) throw new Error("The live town did not reach the study day.");
        const max = Math.max(1, ...frames.map(({ state }) => state.transfer));
        frames.forEach(({ state }, i) => {
          const cells = results.tBodies[0].rows[i].cells;
          cells[1].textContent = state.independent;
          cells[2].textContent = state.assisted;
          cells[3].textContent = state.transfer;
          cells[3].style.setProperty("--share", state.transfer / max);
          cells[4].textContent = state.system;
          cells[5].textContent = state.confidence;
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
      group: "communities", kicker: "Synthetic study · Player mastery",
      title: "Who got the issue label right?",
      lede: "Six simulated players face the same issues. Who can label a new kind of request without help?",
      towns: [t],
      side: [
        h("div", { class: "rt-tags" }, next, finish, reset), status, results,
        h("p", {}, h("b", {}, "Unaided and Hinted "), "count correct labels. ",
          h("b", {}, "Transfer "), "counts new categories the player gets right unaided after the first."),
        h("p", {}, h("b", {}, "System "), "counts distinct team and workflow outcomes, not manual skill."),
        h("p", { class: "rt-note" }, "Confidence reflects observed attempts, not accuracy."),
      ],
      notes: "What: Compare six synthetic players on one set of incoming issues.\nWhy: Correct labels can come from hints or workflows. Transfer is part of unaided success, not an extra task.\nWhen: Ask for a prediction, step a day and inspect the expert’s town. Finish to compare the workers. This is not evidence of human learning.",
      enter() {
        day = 0;
        clear();
        status.textContent = "Starting six players…";
      },
      leave() { active = null; },
    });
    return CracktroSim.attach(out, {
      autostart: false,
      sims: Object.fromEntries(players.map(({ arm, model, config }) => [arm, { model, seed, config }])),
      ready(sims) {
        active = players.map(({ arm }) => sims[arm]);
        const failed = active.find(sim => sim.status === "FAILED" || sim.closed);
        if (failed) {
          status.textContent = `Study unavailable: ${failed.error?.message ?? "Reset to retry."}`;
          return;
        }
        run(0);
      },
    });
  },
});
