// Illustrative comparison: three policies for offering future work on one synthetic seed.
import { advance, trials } from "../studies/study.js";
import { directorTown, startDirectorPolicy } from "../studies/director-town.js";
import recipe from "../studies/adaptive-director.json" with { type: "json" };

const recipeURL = new URL("../studies/adaptive-director.json", import.meta.url);
const arms = ["Fixed", "Adaptive", "Assigned"];
const runs = trials({
  ...recipe, seeds: [101],
  arms: Object.fromEntries(arms.map(arm => [arm, recipe.arms[arm]])),
}, recipeURL);

window.CracktroDeck.slide({
  id: "com-adaptive-director",
  scope: true,
  css: `
    .rt-body { grid-template-columns: 808px 1fr; }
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
    .rt-table td:nth-child(2), .rt-table td:nth-child(3) { width: 92px; }
    .rt-table td:nth-child(2)::after, .rt-table td:nth-child(3)::after {
      content: ""; display: block; width: var(--share, 0%); height: 6px; background: var(--rt-muted);
    }
    .rt-table td:nth-child(3)::after { background: var(--rt-accent, var(--rt-green)); }
  `,
  build({ h, slide, town, table, button }) {
    const { seed, steps } = runs[0];
    const assigned = recipe.arms.Assigned;
    const t = town({
      title: "Live town · Assigned", flags: ["cityTime"], config: directorTown(seed, assigned),
      hint: "Play to inspect a pull request. Shift+Esc returns to the study.",
    });
    t.resetButton.remove();
    const results = table(["Policy", "In", "Verified", "Unfinished", "Offers", "Applied", "Won", "Spent"],
      arms.map(arm => [arm, "–", "–", "–", "–", "–", "–", "–"]));
    results.setAttribute("aria-label", "Worker replay: incoming requests, verified deliveries, unfinished work, offers and AI Credits spent");
    const status = h("p", { role: "status" });
    const next = button("Step 1 day", null, { class: "rt-btn rt-primary", onclick: () => run(1) });
    const finish = button("Finish", null, { onclick: () => run(steps - day) });
    const reset = button("Reset study", "reset", {
      onclick: () => window.CracktroDeck.deck().go("com-adaptive-director", { restart: true }),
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
        else startDirectorPolicy(viewer.world, assigned);

        day = frames[0].position.step;
        const scale = Math.max(1, ...frames.map(({ state }) => state.arrived));
        frames.forEach(({ state: s }, i) => {
          const cells = results.tBodies[0].rows[i].cells;
          const values = [s.arrived, s.qualified, s.remaining, s.offers, s.applied, s.won, s.spent];
          values.forEach((value, j) => { cells[j + 1].textContent = value; });
          cells[1].style.setProperty("--share", `${100 * s.arrived / scale}%`);
          cells[2].style.setProperty("--share", `${100 * s.qualified / scale}%`);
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
      group: "communities", kicker: "Synthetic study · Adaptive director",
      title: "Does a busier town deliver more?",
      lede: "Predict: by day 14, will Assigned beat Fixed on verified pull requests or just take in more work?",
      towns: [t],
      side: [
        h("div", { class: "rt-tags" }, next, finish, reset), status, results,
        h("p", {}, h("b", {}, "Fixed "), "gets the original requests. The director offers extra work for later. ",
          h("b", {}, "Adaptive "), "can decline. ", h("b", {}, "Assigned "), "accepts automatically."),
        h("p", { class: "rt-note" }, h("b", {}, "In "), "counts arrivals. ", h("b", {}, "Verified "), "requires completed work and passing tests on the merged revision. ",
          h("b", {}, "Unfinished "), "requests still owe work. The rest are complete but unverified."),
        h("p", { class: "rt-note" }, h("b", {}, "Applied "), "counts offers that added work. ", h("b", {}, "Won "), "counts goals met. ",
          h("b", {}, "Spent "), "counts AI Credits. One simulated seed measures work, not enjoyment."),
      ],
      notes: "What: Compare three policies for adding future work in a synthetic town. The bars use the same scale for arrivals and verified deliveries.\nWhy: The director can offer new requests, not change tests or existing outcomes. Separate unfinished work from completed requests without passing test evidence.\nWhen: Ask for a prediction, step a day and inspect Assigned. Finish to compare the three workers on one seed, not to infer player enjoyment.",
      enter() {
        day = 0;
        clear();
        status.textContent = "Starting three policies…";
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
