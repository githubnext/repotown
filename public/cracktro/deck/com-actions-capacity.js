// Synthetic study. The playable town illustrates contention on a separate clock.
import { advance, trials } from "../studies/study.js";
import recipe from "../studies/actions-capacity.json" with { type: "json" };

const recipeURL = new URL("../studies/actions-capacity.json", import.meta.url);
const pair = trials(recipe, recipeURL).filter(run => run.seed === recipe.seeds[0]);
const fields = [
  ["backlog", "Unfinished runs"], ["success", "Successful runs"], ["cancellations", "Cancelled runs"],
  ["p95", "Job wait · 95th percentile (s)", Math.round], ["violations", "Jobs that waited over 5 min"],
  ["utilization", "Runner utilization", n => `${(100 * n).toFixed(1)}%`],
  ["wasted", "Cancelled job time (s)", Math.round], ["cost", "Runner cost (units)", n => n.toFixed(2)],
  ["inference", "Inference cost (units)"],
];

window.CracktroDeck.slide({
  id: "com-actions-capacity",
  scope: true,
  css: `
    .cr-head .kicker { color: var(--rt-muted); }
    .rt-body { grid-template-columns: 670px 1fr; }
    .rt-side { gap: 10px; padding: 6px; font-size: 23px; }
    .rt-side .rt-note { font-size: 20px; }
    .rt-side a { color: var(--rt-fg); text-underline-offset: 4px; }
    .rt-table tr > * { padding: 4px 8px; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table th { font: 600 21px/1.25 var(--sans); text-transform: none; letter-spacing: normal; }
    .rt-table td { font: 600 21px/1.25 var(--mono); }
    .rt-table tbody tr:first-child > * { background: var(--rt-panel); color: var(--rt-fg); font-weight: 700; }
    .rt-side button:disabled { color: var(--rt-muted); border-color: var(--rt-line); cursor: default; }
    .rt-side [role=status] { font-weight: 700; }
  `,
  build({ h, slide, town, table, button }) {
    const { seed, steps } = pair[0];
    const jobs = h("span", { role: "status" });
    const t = town({
      title: "Live town · separate example · 2 runners", edit: true, flags: ["cityTime"],
      hint: jobs,
      config: {
        data: {
          name: "demo/pinball", host: false,
          pulls: [{ id: "bonus", number: 1, title: "Add a bonus round", checks: "success" }],
          runs: [{ id: "ci", name: "Pinball CI", for: "bonus", status: "success", workflow: {
            on: ["pull_request", "workflow_dispatch"], jobs: ["lint", "build", "test"].map(id => ({ id, steps: [id] })),
          } }],
        },
        game: { game: "town", seed: "pinball", simulation: { runnerSlots: 2, meetings: [] } },
        view: { motion: false, select: "ci" },
      },
    });
    const dispatch = button("Dispatch CI", null, { onclick: () => t.run(({ world }, w) => {
      if (world.runStatus("ci")?.dispatchable) world.dispatchRun("ci");
      w.RepoTown.advanceTime("town", { game: 1.5 });
      const run = world.runStatus("ci");
      dispatch.textContent = run?.running || run?.queued ? "Step jobs" : "Dispatch CI";
      jobs.textContent = run?.jobs.map(job => `${job.id}: ${job.state}`).join(" · ") || "Reset the town to restore Pinball CI.";
    }) });
    function resetTown() {
      dispatch.textContent = "Dispatch CI";
      jobs.textContent = "Dispatch Pinball CI. Which of the three jobs waits? Play enters the town. Shift+Esc returns.";
    }
    t.resetButton.before(dispatch);
    t.resetButton.addEventListener("click", resetTown);

    const results = table(["Worker rerun · Linux", ...pair.map(run => run.arm)],
      fields.map(([, label]) => [label, "–", "–"]));
    const status = h("p", { role: "status" });
    const prompt = h("p");
    const forecast = h("p", { class: "rt-note" }, h("b", {}, "Separate recorded forecast. "),
      "Near four Linux runners, one more runner meant 31.9 fewer unfinished runs on average (6 randomized blocks, block-normal 95% interval: 18.9 to 44.9 fewer).");
    const next = button("Step 30 min", null, { class: "rt-btn rt-primary", onclick: () => run(1) });
    const finish = button("Finish", null, { onclick: () => run(steps - step) });
    const reset = button("Reset study", "reset", {
      onclick: () => window.CracktroDeck.deck().go("com-actions-capacity", { restart: true }),
    });
    let step, active;
    async function run(count) {
      const visit = active;
      next.disabled = finish.disabled = true;
      try {
        const frames = await Promise.all(visit.map(sim => advance(sim, count)));
        if (active !== visit) return;
        const { position } = frames[0];
        step = position.step;
        status.textContent = `Seed ${seed} · Step ${step}/${steps} · ${position.time / 60} min`;
        frames.forEach(({ state }, i) => fields.forEach(([key, , format = String], j) => {
          results.tBodies[0].rows[j].cells[i + 1].textContent = format(state[key]);
        }));
        next.disabled = finish.disabled = step === steps;
        if (step === steps) {
          const [two, four] = frames.map(frame => frame.state.backlog);
          prompt.textContent = `${two} → ${four} unfinished runs. What did the extra runners cost?`;
          forecast.hidden = false;
        }
      } catch (error) {
        if (active === visit) status.textContent = `Replay failed: ${error.message}. Reset to retry.`;
      }
    }
    const out = slide({
      group: "communities", kicker: "GitHub Actions · Synthetic experiment",
      title: "Twice the runners, half the backlog?",
      lede: "Eight repositories send the same work to both pools. Each also has one GPU runner.",
      notes: "What: Compare unfinished workflow runs in two synthetic Linux pools.\nWhy: Extra runners can reduce waiting but cost more. The wait statistic misses jobs that never started.\nWhen: Predict first, finish both hours, then dispatch three jobs in the separate Pinball CI town.",
      towns: [t],
      side: [
        prompt, h("div", { class: "rt-tags" }, next, finish, reset), status, results,
        h("p", { class: "rt-note" }, "Waits cover started jobs only. Prices are synthetic. ",
          h("a", { href: "https://github.com/githubnext/repotown/blob/main/spec/empirical/actions.md",
            target: "_blank", rel: "noopener" }, "Study model")),
        forecast,
      ],
      enter() {
        resetTown();
        step = 0;
        next.disabled = finish.disabled = forecast.hidden = true;
        prompt.textContent = "One job per runner. Predict: will four Linux runners leave at most half as many runs unfinished after two hours?";
        status.textContent = "Starting both pools…";
        for (const cell of results.querySelectorAll("td")) cell.textContent = "–";
      },
      leave() { active = null; },
    });
    return window.CracktroSim.attach(out, {
      autostart: false,
      sims: Object.fromEntries(pair.map(({ model, seed, config }, i) => [`arm${i}`, { model, seed, config }])),
      ready(sims) {
        active = Object.values(sims);
        if (active.some(sim => sim.status === "FAILED" || sim.closed)) {
          status.textContent = "Runner simulation unavailable. Reset to retry.";
          return;
        }
        run(0);
      },
    });
  },
});
