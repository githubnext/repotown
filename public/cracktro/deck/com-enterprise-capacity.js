import { advance, trials } from "../studies/study.js";
import recipe from "../studies/enterprise-capacity.json" with { type: "json" };

const recipeURL = new URL("../studies/enterprise-capacity.json", import.meta.url);
const pair = trials(recipe, recipeURL).filter(run =>
  run.seed === recipe.seeds[0] && ["shared", "dedicated"].includes(run.arm));
const organizations = ["Payments", "Platform", "Mobile", "Research"];

window.CracktroDeck.slide({
  id: "com-enterprise-capacity",
  scope: true,
  css: `
    .cr-head .kicker { color: var(--rt-muted); }
    .rt-body { grid-template-columns: 670px 1fr; }
    .rt-side { gap: 10px; padding: 16px; background: var(--rt-panel-2); border: 2px solid var(--rt-line); border-radius: 18px; font-size: 23px; }
    .rt-side .rt-note { font-size: 20px; }
    .rt-side a { color: var(--rt-fg); text-underline-offset: 4px; }
    .rt-side button:disabled { color: var(--rt-muted); border-color: var(--rt-line); cursor: default; }
    .rt-table tr > * { padding: 6px 8px; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table th { font: 600 21px/1.25 var(--sans); text-transform: none; letter-spacing: normal; }
    .rt-table td { font: 600 21px/1.25 var(--mono); }
    .rt-table tbody tr:first-child > * { background: var(--rt-panel); color: var(--rt-fg); }
  `,
  build({ h, slide, runnerTown, table, button }) {
    const { seed, steps } = pair[0];
    const { t, resetTown } = runnerTown({
      name: "payments/checkout", seed: "checkout", pull: "refund", title: "Fix duplicate refunds",
      workflow: "Payments CI", jobs: ["build", "lint"], slots: 1,
      hint: "Dispatch two jobs on one runner. Which waits?",
    });

    const results = table(["Worker rerun", ...pair.map(run => run.arm === "shared" ? "Shared" : "Dedicated")],
      ["Payments runs over 7 min", "Fleet cost · internal credits", "Total value delivered · points",
        ...organizations.map(name => `${name} · % delivered`)].map(label => [label, "–", "–"]));
    const status = h("p", { role: "status" });
    const prompt = h("p");
    const recorded = h("p", { class: "rt-note" }, h("b", {}, "Separate study · 6 paired seeds. "),
      "Dedicated groups averaged 9.5 fewer late Payments runs in two hours (95% interval: 2.8 to 16.2 fewer).");
    const next = button("Step 30 min", null, { class: "rt-btn rt-primary", onclick: () => run(1) });
    const finish = button("Finish", null, { onclick: () => run(steps - step) });
    const reset = button("Reset study", "reset", {
      onclick: () => window.CracktroDeck.deck().go("com-enterprise-capacity", { restart: true }),
    });
    let active, step;
    async function run(count) {
      const visit = active;
      next.disabled = finish.disabled = true;
      try {
        const frames = await Promise.all(visit.map(sim => advance(sim, count)));
        if (active !== visit) return;
        const { position } = frames[0];
        step = position.step;
        if (step) frames.forEach(({ state }, column) => {
          const rows = JSON.parse(state.organizations);
          const shares = organizations.map(name => {
            const org = rows.find(row => row.id === name.toLowerCase());
            return org.offered ? `${(100 * org.ratio).toFixed(1)}%` : "–";
          });
          [state.criticalMisses, Math.round(state.infrastructure), state.value, ...shares].forEach((value, row) => {
            results.tBodies[0].rows[row].cells[column + 1].textContent = String(value);
          });
        });
        status.textContent = `Seed ${seed} · Step ${step}/${steps} · ${position.time / 60} min`;
        next.disabled = finish.disabled = step === steps;
        if (step === steps) {
          prompt.textContent = "Compare the total with each organization’s share of incoming value delivered. Who lost ground?";
          recorded.hidden = false;
        }
      } catch (error) {
        if (active === visit) status.textContent = `Replay failed: ${error.message}. Reset to retry.`;
      }
    }
    const out = slide({
      group: "communities", kicker: "The Enterprise Commons · Synthetic experiment",
      title: "Who loses when Payments gets its own runners?",
      lede: "Four organizations share eight self-hosted runners or divide ten among them.",
      notes: "What: Compare late Payments runs and the value each organization delivers in a synthetic enterprise.\nWhy: An enterprise total can hide a local loss. Both fleet size and access change.\nWhen: Predict a winner, finish the two hours, then compare Research with Payments. The live town has its own clock.",
      towns: [t],
      side: [
        prompt, h("div", { class: "rt-tags" }, next, finish, reset), status, results,
        h("p", { class: "rt-note" }, "Each percentage compares delivered with incoming value. Credits are not GitHub prices. ",
          h("a", { href: "../studies.html#enterprise-capacity", target: "_blank", rel: "noopener" }, "Try other policies")),
        recorded,
      ],
      enter() {
        resetTown();
        step = 0;
        next.disabled = finish.disabled = recorded.hidden = true;
        prompt.textContent = "Replay the same work as agent use grows. Can Payments miss fewer deadlines without another team delivering less?";
        status.textContent = "Starting both enterprises…";
        for (const cell of results.querySelectorAll("td")) cell.textContent = "–";
      },
      leave() { active = null; },
    });
    return window.CracktroSim.attach(out, {
      autostart: false,
      sims: Object.fromEntries(pair.map(({ arm, model, seed, config }) => [arm, { model, seed, config }])),
      ready(sims) {
        active = pair.map(({ arm }) => sims[arm]);
        if (active.some(sim => sim.status === "FAILED" || sim.closed)) {
          status.textContent = "Enterprise simulation unavailable. Reset to retry.";
          return;
        }
        run(0);
      },
    });
  },
});
