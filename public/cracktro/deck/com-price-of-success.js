// Synthetic: both workers and the inspectable town use the study scenario.
import { trials } from "../studies/study.js";
import { advanceSuccessTown, successTown } from "../studies/success-town.js";
import recipe from "../studies/price-of-success.json" with { type: "json" };

const runs = trials(recipe, new URL("../studies/price-of-success.json", import.meta.url));
const { steps, seeds, comparisons } = recipe;
const fields = [
  ["acquired", "Users acquired"], ["active", "Active users"], ["churned", "Churn events"],
  ["reports", "Reports"], ["open", "Open issues and PRs"], ["merges", "PRs merged"],
  ["debt", "Debt (minutes)"], ["incidents", "Production incidents"],
];
const prompts = {
  Viral: "Viral raises word of mouth. The same three maintainers handle the extra work. Which queue will grow?",
  Growth: "In Growth, users report problems. External draws work from an independent schedule. Compare open work, not just user reports.",
  Reliability: "Give bug fixes priority over new features. Will more users stay?",
  Docs: "Ada spends two hours each Monday on documentation instead of development. Watch reports and merges.",
  Rapid: "Deliver changes daily instead of every two weeks. Will more users try the product? Will they stay?",
  Leaky: "Both start with strong word of mouth. Leaky starts with lower quality. Compare acquisition with active use.",
  "Early storm": "A two-day storm starts on day 3. Does the service have an incident? Watch the active audience.",
  "Late storm": "A two-day storm starts on day 17. Compare incidents and the number of people still using the service.",
  Copilot: "Let the same maintainers delegate work to Copilot. Do extra merges translate to active users?",
  Community: "Users are more likely to send a fix. Can the same reviewers keep up with the extra pull requests?",
  Recovery: "Both towns start with 7,500 active users. On day 8, Recovery prioritizes reliability and starts weekly support shifts.",
};

window.CracktroDeck.slide({
  id: "com-price-of-success",
  scope: true,
  css: `
    .rt-body { grid-template-columns: 708px 1fr; }
    .rt-side { gap: 10px; padding: 10px; font-size: 22px; background: var(--rt-panel-2); }
    .rt-tags, label { display: flex; align-items: center; gap: 10px; }
    label:last-child, [role=status] { margin-left: auto; }
    select { background: var(--rt-panel-2); color: var(--rt-fg); font: 600 21px var(--sans);
      border: 2px solid var(--rt-line); border-radius: 10px; padding: 7px; cursor: pointer; }
    select:focus-visible { outline: 4px solid var(--rt-blue); outline-offset: 2px; }
    .rt-side button:disabled { color: var(--rt-muted); border-color: var(--rt-line); cursor: default; }
    .rt-table { table-layout: fixed; }
    .rt-table tr > * { vertical-align: middle; padding: 5px 7px; }
    .rt-table tr > :first-child { width: 40%; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table th { text-transform: none; letter-spacing: normal; font: 600 21px/1.25 var(--sans); }
    .rt-table tbody th { font-weight: 500; color: var(--rt-fg); }
    .rt-table td { font: 600 21px/1.25 var(--mono); }
    .trend { display: flex; align-items: end; height: 100px; gap: 1px; background: var(--rt-panel); }
    .trend span { flex: 1; height: var(--share, 0); background: var(--rt-blue); }
    .trend span:nth-child(7n+1):not(:last-child) { margin-right: 3px; }
    td:last-child .trend span { background: var(--rt-orange); }
    .rt-side .rt-note, [role=status] { font-size: 20px; }
    .rt-side a { color: var(--rt-fg); text-underline-offset: 4px; }
    @media (forced-colors: active) { .trend span { background: CanvasText; } }
  `,
  build({ h, slide, town, table, button }) {
    const select = values => h("select", { onchange: () => restart() },
      values.map(value => h("option", { value }, String(value))));
    const pair = select(comparisons.map(names => names.join(" vs "))), seed = select(seeds);
    const sims = {};
    function configure() {
      comparisons[pair.selectedIndex].forEach((arm, i) => {
        const trial = runs.find(r => r.arm === arm && r.seed === Number(seed.value));
        sims[i ? "control" : "town"] = { seed: trial.seed, config: trial.config, model: trial.model };
      });
      return successTown(sims.town.seed, sims.town.config);
    }
    const t = town({ title: "Live town", flags: ["cityTime"], config: configure(), delay: 0,
      hint: "Play to inspect the queue. Shift+Esc returns to the study." });
    t.resetButton.remove();
    const charts = [0, 1].map(() => h("div", { class: "trend", role: "img", "data-cr-chart": "daily-active-users" },
      Array.from({ length: steps + 1 }, () => h("span", { "data-cr-chart-mark": "" }))));
    const results = table(["Worker rerun", "", ""], [
      ["Active by day · 0 to 10,000", ...charts], ...fields.map(([, label]) => [label, "–", "–"]),
    ]);
    const status = h("span", { role: "status" });
    const prompt = h("p");
    const recorded = h("p", { class: "rt-note" },
      h("a", { href: "https://github.com/githubnext/repotown/blob/main/spec/empirical/price-of-success.md",
        target: "_blank", rel: "noopener" }, "Recorded study"), " · Day 28, 8 pairs: Viral averaged 4.38 more open items than Growth (95% bootstrap interval: 0.88 to 8.13 more).");
    let day, running, stopping, loading;
    const next = button("Step 1 day", null, { class: "rt-btn rt-primary", onclick: () => advance(out.sims.clock) });
    const run = button("Run", null, { onclick: () => {
      if (running) {
        stopping = true;
        run.disabled = true;
        run.textContent = "Stopping…";
      } else if (day === steps || !out.sims.clock) restart(true);
      else {
        running = true;
        run.textContent = "Stop";
        advance(out.sims.clock);
      }
    } });
    const reset = button("Reset", "reset", { onclick: () => restart() });

    function start(auto = false) {
      day = 0;
      loading = true;
      running = auto;
      stopping = false;
      next.disabled = run.disabled = true;
      run.textContent = auto ? "Stop" : "Run";
      status.textContent = "Starting both workers…";
      const names = comparisons[pair.selectedIndex];
      t.el.querySelector(".rt-name").textContent = `Live town · ${names[0]} · Seed ${seed.value}`;
      prompt.textContent = prompts[names[0]];
      prompt.hidden = false;
      recorded.hidden = true;
      names.forEach((name, i) => {
        results.tHead.rows[0].cells[i + 1].textContent = name;
        charts[i].ariaLabel = name;
        for (const bar of charts[i].children) bar.style.removeProperty("--share");
      });
      for (const cell of results.querySelectorAll("tbody tr:not(:first-child) td")) cell.textContent = "–";
    }
    function restart(auto = false) {
      start(auto);
      t.setVariant({ config: configure() });
      out.sims.open().catch(() => {}); // The group reports failures through onError.
    }
    function failed(error) {
      loading = running = false;
      next.disabled = run.disabled = true;
      status.textContent = `Replay failed: ${error.message}`;
    }
    async function advance(clock) {
      next.disabled = true;
      run.disabled = !running;
      try { await clock.step(); }
      catch (error) { if (clock === out.sims.clock) failed(error); }
    }
    async function show(clock, frames, index) {
      try {
        const viewer = await t.viewer(), w = t.win();
        if (clock !== out.sims.clock || viewer !== w?.town?.viewer) return;
        const { config, seed } = sims.town;
        if (index > day) await advanceSuccessTown(w.RepoTown, viewer.world, seed, config, day);
        if (clock !== out.sims.clock || viewer !== t.win()?.town?.viewer) return;
        day = index;
        loading = false;
        [frames.town, frames.control].forEach(({ state }, i) => {
          charts[i].children[day].style.setProperty("--share", `${state.active / 100}%`);
          charts[i].ariaLabel += `, day ${day}: ${state.active}`;
          fields.forEach(([key], row) => {
            results.tBodies[0].rows[row + 1].cells[i + 1].textContent =
              key === "incidents" && !config.production ? "–" : String(state[key]);
          });
        });
        if (day === steps || stopping) {
          running = false;
          run.textContent = "Rerun";
          next.disabled = true;
          if (day !== steps) out.sims.close();
        } else next.disabled = running;
        run.disabled = false;
        prompt.hidden = day === steps;
        recorded.hidden = day !== steps;
        status.textContent = `Seed ${seed} · Day ${day} of ${steps}`;
        if (running) advance(clock);
      } catch (error) { if (clock === out.sims.clock) failed(error); }
    }
    const out = slide({
      group: "communities", kicker: "Synthetic study · The Price of Success",
      title: "Can three maintainers keep up?",
      lede: "Which team will keep more users? Which will leave more work open?",
      towns: [t],
      side: [
        h("div", { class: "rt-tags" }, h("label", {}, "Compare", pair), h("label", {}, "Seed", seed)),
        h("div", { class: "rt-tags" }, next, run, reset, status), results, prompt, recorded,
      ],
      notes: "What: Compare two synthetic towns with the same roadmap and staff. The bars start at day zero.\nWhy: Growth can bring both more users and more work. Inspect the live queue alongside the workers.\nWhen: Predict the backlog before running. Try Leaky versus Viral and compare acquisitions with people still active.",
      enter: () => start(), extra: { remaining: () => loading ? 1 : 0 },
    });
    return CracktroSim.attach(out, {
      sims, sync: true, autostart: false, onError: failed,
      ready(_sims, _slide, clock) { clock.onFrame((frames, { step }) => show(clock, frames, step)); },
    });
  },
});
