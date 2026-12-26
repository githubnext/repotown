// Illustrative comparison: the same workload, with and without player learning.
import { advance, trials } from "../studies/study.js";
import { directorTown } from "../studies/director-town.js";
import { startPopulationPolicy } from "../studies/population-town.js";
import recipe from "../studies/adaptive-players.json" with { type: "json" };

const recipeURL = new URL("../studies/adaptive-players.json", import.meta.url);
const arms = ["Explorer static", "Explorer learning"];
const runs = trials({
  ...recipe, seeds: [101],
  arms: Object.fromEntries(arms.map(arm => [arm, recipe.arms[arm]])),
}, recipeURL);

window.CracktroDeck.slide({
  id: "com-adaptive-players",
  scope: true,
  css: `
    .rt-body { grid-template-columns: 820px 1fr; }
    .rt-side { gap: 10px; padding: 6px; font-size: 23px; background: var(--rt-panel); }
    .rt-side .rt-note { font-size: 21px; }
    .rt-tags { gap: 14px; }
    .rt-stage > * { grid-area: 1 / 1; }
    .rt-stage > [inert] { visibility: hidden; }
    .dashboard { display: grid; grid-template-columns: 1fr auto; grid-template-rows: auto minmax(0, 1fr);
      align-items: center; gap: 10px; min-height: 0; font-size: 21px; }
    .dashboard iframe { grid-column: 1 / -1; }
    [role=status] { font-weight: 700; }
    .rt-side button:disabled { color: var(--rt-muted); border-color: var(--rt-line); cursor: default; }
    .rt-table tr > * { padding: 8px 5px; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table th { text-transform: none; letter-spacing: normal; font: 600 21px/1.2 var(--sans); }
    .rt-table tbody th { color: var(--rt-fg); }
    .rt-table td { font: 600 22px/1.3 var(--mono); }
    .history { display: grid; gap: 4px; font: 600 19px/1.2 var(--mono); text-align: center; }
    .history > div { display: grid; align-items: end; gap: 5px; }
    .history b { text-align: left; font: 600 21px/1.2 var(--sans); }
    .history .series { height: 54px; border-bottom: 2px solid var(--rt-line); }
    .series span::after { content: ""; display: block; height: var(--height); background: var(--rt-blue); }
    .series.learning span::after { background: var(--rt-green); }
  `,
  build({ h, slide, town, table, button }) {
    const { seed, steps } = runs[0];
    const t = town({
      title: "Live town · Explorer learning", flags: ["cityTime"], config: directorTown(seed),
      hint: "Play to inspect a pull request. Shift+Esc returns to the study.",
    });
    t.resetButton.remove();
    const results = table(["Explorer", "Verified", "Automated", "Unfinished", "Skill gain", "Trust", "Spent"],
      ["Static", "Learning"].map(label => [label, "–", "–", "–", "–", "–", "–"]));
    results.setAttribute("aria-label", "Worker replay: pull requests, mean skill gain, trust and AI Credits spent");
    const status = h("p", { role: "status" });
    const history = h("div", { class: "history" });
    const next = button("Step 1 day", null, { class: "rt-btn rt-primary", onclick: () => run(1) });
    const finish = button("Finish", null, { onclick: () => run(steps - day) });
    const reset = button("Reset study", "reset", {
      onclick: () => window.CracktroDeck.deck().go("com-adaptive-players", { restart: true }),
    });
    const dashboard = h("div", { class: "dashboard", id: "explorer-optimization", inert: true },
      "Tune the director or a rollout. Shift+Esc returns to the slide.");
    const optimize = button("Optimization dashboard", null, {
      "aria-controls": dashboard.id, "aria-expanded": "false", onclick: () => showDashboard(dashboard.inert),
    });
    let day = 0, active, frame;

    function showDashboard(open) {
      // Keep the town mounted at its current size while the benchmark covers it.
      t.el.inert = open;
      dashboard.inert = !open;
      optimize.setAttribute("aria-expanded", String(open));
      optimize.textContent = open ? "Back to town" : "Optimization dashboard";
      if (!open) return frame?.leave();
      frame ??= window.CracktroDeck.interactiveFrame(dashboard, {
        src: "../studies.html#optimize", title: "RepoTown optimization benchmarks", label: "Focus dashboard",
      });
      frame.enter();
      const focus = dashboard.querySelector(".cr-interactive-frame-activate");
      focus.classList.add("rt-btn");
      focus.click();
    }

    function plot(paths) {
      const scale = Math.max(1, ...paths.flat().map(point => point.qualified));
      const grid = `grid-template-columns: 220px repeat(${steps}, 1fr)`;
      history.replaceChildren(h("div", { style: grid }, h("b", {}, "Total by day"),
        Array.from({ length: steps }, (_, i) => h("span", {}, String(i + 1)))));
      for (const [key, label] of [["qualified", "Verified"], ["automated", "Automated"]]) {
        paths.forEach((path, i) => {
          const name = `${label} · ${i ? "Learning" : "Static"}`;
          history.append(h("div", { class: `series ${i ? "learning" : "static"}`, style: grid },
            h("b", {}, name), path.map(point => h("span", {
              style: `--height: ${30 * point[key] / scale}px`,
              title: `${name} · Day ${point.day}: ${point[key]}`,
            }, String(point[key])))));
        });
      }
    }
    function clear() {
      next.disabled = finish.disabled = true;
      for (const cell of results.querySelectorAll("td")) cell.textContent = "–";
      history.replaceChildren();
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
        else startPopulationPolicy(viewer.world, runs[1].config);

        day = frames[0].position.step;
        frames.forEach(({ state: s }, i) => {
          const cells = results.tBodies[0].rows[i].cells;
          const values = [s.qualified, s.automated, s.remaining, `${Math.round(s.learning * 100)}%`,
            `${Math.round(s.trust * 100)}%`, s.spent];
          values.forEach((value, j) => { cells[j + 1].textContent = value; });
        });
        plot(frames.map(({ state }) => JSON.parse(state.trajectory)));
        status.textContent = `Worker replay · Seed ${seed} · Day ${day} of ${steps}`;
        next.disabled = finish.disabled = day === steps;
      } catch (error) {
        if (active !== visit) return;
        clear();
        status.textContent = `Replay failed: ${error.message}`;
      }
    }
    const out = slide({
      group: "communities", kicker: "Synthetic study · Adaptive players",
      title: "Does learning lead to more hands-off work?",
      lede: "Predict: will the Explorer who automates more also verify more by day 14?",
      towns: [t],
      stage: h("div", { class: "rt-stage" }, t.el, dashboard),
      side: [
        h("div", { class: "rt-tags" }, next, finish, reset, optimize), status,
        h("p", {}, "Same requests. ", h("b", {}, "Static "), "keeps its starting skills and strategy. ",
          h("b", {}, "Learning "), "can adapt from experience."),
        results, history,
        h("p", { class: "rt-note" }, h("b", {}, "Verified "), "work passed tests on the merged revision. ",
          h("b", {}, "Automated "), "is the hands-off subset. Spent counts AI Credits."),
        h("p", { class: "rt-note" }, "Skill gain and trust are synthetic, not measures of enjoyment."),
      ],
      notes: "What: Compare two synthetic Explorers on a fixed workload. Only one can learn.\nWhy: The daily bars use one scale. Automated work is part of verified work, not extra deliveries.\nWhen: Predict first, step one day and inspect the learning town. Finish to find when the totals diverge, if at all. One seed cannot establish a general effect. Try either optimization benchmark and check the result on unseen scenarios.",
      enter() {
        day = 0;
        clear();
        status.textContent = "Starting two Explorers…";
      },
      leave() { active = null; showDashboard(false); },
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
