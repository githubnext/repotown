import { resolveTreatment } from "../../engine/modules/adoption-treatment.js";
import { aiTrustTown } from "../studies/ai-trust-town.js";
import { trials } from "../studies/study.js";
import recipe from "../studies/agent-adoption-verification.json" with { type: "json" };

const recipeURL = new URL("../studies/agent-adoption-verification.json", import.meta.url);
const pair = trials(recipe, recipeURL).filter(run => run.seed === 2701 && ["A", "B"].includes(run.arm));

window.CracktroDeck.slide({
  id: "com-adoption-verification",
  scope: true,
  css: `
    .rt-body { grid-template-columns: 680px 1fr; }
    .rt-side { gap: 16px; font-size: 24px; }
    .rt-side .rt-note { font-size: 21px; }
    .rt-tags { gap: 12px; }
    .rt-side button[aria-pressed=true] { text-decoration: underline; text-underline-offset: 4px; }
    .rt-primary:disabled { border-color: var(--rt-line); color: var(--rt-muted); cursor: default; }
    .rt-table tbody th { font: 500 23px/1.3 var(--sans); color: var(--rt-fg); text-transform: none; letter-spacing: normal; }
    .rt-table td { font: 600 24px/1.3 var(--mono); }
    .rt-table tr > :not(:first-child) { text-align: right; }
    [role=status] { font-weight: 700; }
  `,
  build({ h, slide, town, table, button }) {
    const { seed, steps } = pair[0];
    const sims = Object.fromEntries(pair.map(({ arm, model, config }) => [arm, { model, seed, config }]));
    const t = town({
      title: "Live town · Separate delegation example",
      config: aiTrustTown(seed, resolveTreatment(sims.B.config)),
      hint: "Inspect the authors and reviewers. This town runs on its own clock. Shift+Esc returns to the study.",
    });
    t.resetButton.remove();
    const fields = [
      ["cleanMerges", "Clean merges"],
      ["unfinishedDemand", "Unfinished issues"],
      ["escapedDefects", "Escaped defects"],
    ];
    const results = table(["After four days", "A · Manual", "B · Delegation"], fields.map(([, label]) => [label, "–", "–"]));
    const status = h("p", { role: "status" });
    const replication = h("p", { class: "rt-note" },
      h("b", {}, "Recorded replication · 16 new synthetic pairs (seeds 3701–3716). "),
      "Over four days, B − A averaged −0.81 clean merges (pointwise 95% paired bootstrap interval: −1.81 to +0.13). Inconclusive, not a measure of return on investment.");
    const choices = ["A · Manual", "Tie", "B · Delegation"].map(label => button(label, null, {
      "aria-pressed": "false",
      onclick(event) {
        for (const choice of choices) choice.setAttribute("aria-pressed", String(choice === event.currentTarget));
        next.disabled = false;
      },
    }));
    const next = button("Step 4 days", null, { class: "rt-btn rt-primary", onclick: run });
    const reset = button("Reset study", "reset", {
      onclick: () => window.CracktroDeck.deck().go("com-adoption-verification", { restart: true }),
    });
    async function run() {
      const clock = out.sims.clock;
      next.disabled = true;
      for (const choice of choices) choice.disabled = true;
      try { await clock.step(steps); }
      catch (error) { if (clock === out.sims.clock) failed(error); }
    }
    function failed(error) {
      next.disabled = true;
      for (const choice of choices) choice.disabled = true;
      status.textContent = `Replay failed: ${error.message}. Reset to retry.`;
    }
    const out = slide({
      group: "communities", kicker: "Synthetic study · Agent adoption and verification",
      title: "Does delegation get more clean changes merged?",
      lede: "Four authors, two reviewers, sixteen issues. Each change needs one independent approval.",
      towns: [t],
      side: [
        h("p", {}, "Only B can delegate to Copilot. Both teams draw review times from the same distribution. Which team merges more changes without defects?"),
        h("div", { class: "rt-tags", role: "group", "aria-label": "Predict more clean merges" }, choices),
        h("div", { class: "rt-tags" }, next, reset),
        status, results, replication,
      ],
      notes: "What: Replay a synthetic pair with and without delegation.\nWhy: Finishing more issues need not mean merging more clean changes.\nWhen: Predict before stepping. Compare the worker pair with the independent replication, not the separate town’s counters.",
      enter() {
        status.textContent = "Starting both workers…";
        next.disabled = true;
        replication.hidden = true;
        for (const choice of choices) {
          choice.disabled = true;
          choice.setAttribute("aria-pressed", "false");
        }
        for (const cell of results.querySelectorAll("td")) cell.textContent = "–";
      },
    });
    return CracktroSim.attach(out, {
      sims, sync: true, autostart: false, onError: failed,
      ready(_sims, _slide, clock) {
        status.textContent = `Worker replay · Seed ${seed} · Predict first`;
        for (const choice of choices) choice.disabled = false;
        clock.onFrame((frames, { step }) => {
          if (step !== steps || clock !== out.sims.clock) return;
          fields.forEach(([key], row) => ["A", "B"].forEach((arm, column) => {
            results.tBodies[0].rows[row].cells[column + 1].textContent = frames[arm].state[key];
          }));
          status.textContent = `Workers · Seed ${seed} · Step ${step} · Clean merges: A ${frames.A.state.cleanMerges}, B ${frames.B.state.cleanMerges}`;
          replication.hidden = false;
        });
      },
    });
  },
});
