// Illustrative: two matched workers, plus an independent town running only playbooks.
import { trials } from "../studies/study.js";
import { cognitionTown } from "../studies/cognition-town.js";
import recipe from "../studies/npc-cognition.json" with { type: "json" };

const runs = trials(recipe, new URL("../studies/npc-cognition.json", import.meta.url));
const descriptions = {
  Decisions: "Decisions asks a local model for advice.",
  Hybrid: "Hybrid can fall back to rules if the model can’t answer.",
  Recorded: "Recorded replays saved assessments. The cost excludes making the recording.",
  "Without review": "The model skips advice on verification, mentoring, risk and interruptions. Reviews still run.",
  "Without delegation": "The model skips advice on delegating work to an agent. Developers can still delegate.",
};
const measures = [
  ["questions", "Questions asked"],
  ["changes", "Decisions changed"],
  ["cost", "Estimated cost (USD)", n => `$${n.toFixed(5)}`],
  ["merges", "PRs merged"],
  ["escaped", "Defective PRs merged"],
  ["coverage", "Parts with an expert", n => `${(100 * n).toFixed(1)}%`],
];

window.CracktroDeck.slide({
  id: "com-npc-cognition",
  scope: true,
  css: `
    .cr-head .cr-lede { font-size: 28px; max-width: 1650px; }
    .rt-side { gap: 12px; padding: 12px; background: var(--rt-panel-2); font-size: 22px; }
    .rt-side .rt-note { font-size: 20px; }
    .rt-controls, .rt-controls label, .rt-tags { display: flex; align-items: center; gap: 10px; }
    .rt-controls label:last-child, [role=status] { margin-left: auto; }
    .rt-controls select { color: var(--rt-fg); cursor: pointer; }
    .rt-side button:disabled { color: var(--rt-muted); border-color: var(--rt-line); cursor: default; }
    .rt-table { table-layout: fixed; }
    .rt-table tr > * { padding: 6px; vertical-align: middle; }
    .rt-table tr > :first-child { width: 37%; }
    .rt-table tr > :last-child { width: 34%; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table th { color: var(--rt-fg); font: 600 21px/1.25 var(--sans); text-transform: none; letter-spacing: normal; }
    .rt-table td { font: 600 21px/1.25 var(--mono); }
    .days { background: var(--rt-panel); }
    .days tr > :first-child { width: 34%; }
    .days tr > :not(:first-child) { width: auto; text-align: center; }
    .days tr > :nth-child(5) { border-left: 3px dashed var(--rt-accent, var(--rt-green)); }
    .days [aria-current] { text-decoration: underline 3px var(--rt-accent, var(--rt-green)); text-underline-offset: 5px; }
  `,
  build({ h, slide, town, button, table }) {
    const { seeds, steps } = recipe;
    const select = (name, values) => h("select", { "aria-label": name, onchange: reset },
      values.map(value => h("option", { value }, String(value))));
    const policy = select("Comparison policy", Object.keys(recipe.arms).filter(name => name !== "Playbooks"));
    const seed = select("Seed", seeds);
    function trial(arm) {
      const run = runs.find(r => r.arm === arm && r.seed === Number(seed.value));
      // Recorded initializes by running a full source trial before the first frame.
      return { ...run, initTimeout: 30000 };
    }
    const baseline = trial("Playbooks");
    const { data, game, playbooks } = cognitionTown(baseline.seed, baseline.config);
    const t = town({
      title: "Live town · Playbooks · Independent clock",
      config: { data, game, playbooks }, delay: 0,
      hint: "Play to inspect a developer’s work. Shift+Esc returns to the study. The workers step separately.",
    });
    const days = Array.from({ length: steps }, (_, i) => `Day ${i + 1}`);
    const timeline = table(["Issues finished", ...days], ["Playbooks", ""].map(name => [name, ...days.map(() => "–")]));
    timeline.classList.add("days");
    const results = table(["Worker rerun", "Playbooks", ""], measures.map(([, label]) => [label, "–", "–"]));
    const explanation = h("span");
    const status = h("span", { role: "status" });
    const next = button("Step 1 day", null, { class: "rt-btn rt-primary", onclick: () => {
      const clock = out.sims.clock;
      next.disabled = true;
      clock.step().catch(error => { if (clock === out.sims.clock) failed(error); });
    } });
    const sims = { playbooks: baseline, comparison: trial(policy.value) };
    let loading;
    function start() {
      loading = next.disabled = true;
      status.textContent = "Starting workers…";
      explanation.textContent = descriptions[policy.value];
      timeline.tBodies[0].rows[1].cells[0].textContent = results.tHead.rows[0].cells[2].textContent = policy.value;
      for (const cell of [...timeline.querySelectorAll("td"), ...results.querySelectorAll("td")]) cell.textContent = "–";
      timeline.querySelector("[aria-current]")?.removeAttribute("aria-current");
    }
    function reset() {
      start();
      sims.playbooks = trial("Playbooks");
      sims.comparison = trial(policy.value);
      out.sims.open().catch(() => {}); // The synchronized group reports initialization errors through onError.
    }
    function failed(error) {
      loading = false;
      next.disabled = true;
      status.textContent = `Rerun failed: ${error.message}`;
    }
    function show(frames, { step }) {
      loading = false;
      status.textContent = `Seed ${seed.value} · Day ${step} of ${steps}`;
      next.disabled = step === steps;
      if (!step) return;
      timeline.querySelector("[aria-current]")?.removeAttribute("aria-current");
      timeline.tHead.rows[0].cells[step].setAttribute("aria-current", "step");
      [frames.playbooks, frames.comparison].forEach(({ state }, i) => {
        timeline.tBodies[0].rows[i].cells[step].textContent = state.completed;
        measures.forEach(([key, , format = String], row) => {
          const value = state[key];
          results.tBodies[0].rows[row].cells[i + 1].textContent = value < 0 ? "–" : format(value);
        });
      });
    }
    const out = slide({
      group: "communities", layout: "narrow", kicker: "Synthetic study · Developer decisions",
      title: "Can a second opinion clear the queue?",
      lede: "A maintainer leaves on day four. Will paying for more assessments help the team finish more issues?",
      towns: [t],
      side: [
        h("div", { class: "rt-controls" }, h("label", {}, "Playbooks vs.", policy), h("label", {}, "Seed", seed)),
        h("div", { class: "rt-tags" }, next, button("Reset", "reset", { onclick: reset }), status),
        timeline,
        h("p", {}, "The maintainer leaves at the dashed line. Which team finishes more issues from day four onward?"),
        results,
        h("p", { class: "rt-note" }, "Playbooks uses rules alone. ", explanation, " Prices are illustrative, not Copilot rates."),
      ],
      notes: "What: Compare rules alone with model assessments on a synthetic backlog. The live town runs independently.\nWhy: Paying for advice doesn’t tell us whether developers change their choices or finish more issues.\nWhen: Predict a winner, step to day three, then cross the departure line. Compare delivery, defects and illustrative cost. Reset and try another seed.",
      enter: start,
      extra: { remaining: () => loading || !t.win()?.town?.viewer ? 1 : 0 },
    });
    return CracktroSim.attach(out, {
      sims, sync: true, autostart: false, onError: failed,
      ready(_sims, _slide, clock) {
        clock.onFrame((frames, position) => { if (clock === out.sims.clock) show(frames, position); });
      },
    });
  },
});
