// Illustrative: the town and both workers replay the study's synthetic workload.
import { trials } from "../studies/study.js";
import { advanceResilience, communityResilienceTown } from "../studies/resilience-town.js";
import recipe from "../studies/community-resilience.json" with { type: "json" };

const runs = trials(recipe, new URL("../studies/community-resilience.json", import.meta.url));
const policies = Object.keys(recipe.arms);
const percent = n => `${(100 * n).toFixed(1)}%`;
const fields = [
  ["redundancy", "Parts with a backup", percent],
  ["coverage", "Parts with ≥1 expert", percent],
  ["active", "Active contributors"],
  ["invested", "Time invested (person-hours)", n => (n / 3600).toFixed(1)],
  ["merges", "PRs merged"],
  ["defective", "Of those, defective"],
  ["open", "Open issues and PRs"],
  ["retention", "Retention", percent],
  ["documentation", "Parts documented", percent],
  ["trust", "Mean trust in Copilot", percent],
];

window.CracktroDeck.slide({
  id: "com-community-resilience",
  scope: true,
  css: `
    .cr-head .cr-lede { font-size: 28px; max-width: 1650px; }
    .rt-body { grid-template-columns: 714px 1fr; }
    .rt-side { gap: 10px; padding: 10px; font-size: 22px; background: var(--rt-panel-2); }
    .rt-side .rt-note, [role=status] { font-size: 20px; }
    .rt-tags, label { display: flex; align-items: center; gap: 10px; }
    label:last-child, [role=status] { margin-left: auto; }
    select { background: var(--rt-panel-2); color: var(--rt-fg); font: 600 21px var(--sans);
      border: 2px solid var(--rt-line); border-radius: 10px; padding: 7px; cursor: pointer; }
    select:focus-visible { outline: 4px solid var(--rt-blue); outline-offset: 2px; }
    .rt-side button:disabled { color: var(--rt-muted); border-color: var(--rt-line); cursor: default; }
    .rt-side a { color: var(--rt-fg); text-underline-offset: 4px; }
    .rt-table { table-layout: fixed; }
    .rt-table tr > * { vertical-align: middle; padding: 4px 8px; }
    .rt-table tr > :first-child { width: 44%; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table th { text-transform: none; letter-spacing: normal; font: 600 21px/1.25 var(--sans); }
    .rt-table tbody th { font-weight: 500; color: var(--rt-fg); }
    .rt-table td { font: 600 21px/1.25 var(--mono); }
    .daily { display: flex; gap: 1px; height: 60px; align-items: end; background: var(--rt-panel); }
    .daily span { flex: 1; height: var(--share, 0); background: var(--rt-accent, var(--rt-green)); }
    .daily span:nth-child(7n):not(:last-child) { margin-right: 4px; }
    @media (forced-colors: active) { .daily span { background: CanvasText; } }
  `,
  build({ h, slide, town, table, button }) {
    const { steps, seeds } = recipe;
    let pair;
    function select(name, values, index = 0) {
      const el = h("select", { "aria-label": name, onchange: () => {
        if (first.value === second.value) {
          if (el === first) second.value = pair[0].arm;
          else first.value = pair[1].arm;
        }
        restart();
      } },
        values.map(value => h("option", { value }, String(value))));
      el.selectedIndex = index;
      return el;
    }
    const first = select("Live town policy", policies);
    const second = select("Comparison policy", policies, 1);
    const seed = select("Seed", seeds);
    const sims = {};
    function configure() {
      pair = [first, second].map(input => runs.find(r => r.arm === input.value && r.seed === Number(seed.value)));
      pair.forEach(({ model, config, seed }, i) => { sims[i ? "comparison" : "town"] = { model, config, seed }; });
      return communityResilienceTown(pair[0].seed, pair[0].config);
    }
    const t = town({
      title: "Live town", flags: ["cityTime"], config: configure(), delay: 0,
      hint: "Play to inspect contributors and their pull requests. Shift+Esc returns to the study.",
    });
    t.resetButton.remove();
    const bars = [first, second].map(() => h("div", { class: "daily", role: "img", "data-cr-chart": "daily-backups" },
      Array.from({ length: steps }, () => h("span", { "data-cr-chart-mark": "" }))));
    const results = table(["Worker rerun", "", ""], [
      ["Backups by day · 0–100%", ...bars],
      ...fields.map(([, label]) => [label, "–", "–"]),
    ]);
    const status = h("span", { role: "status" });
    const guide = h("p", {}, "A backup means at least two available experts. In Departure and Succession, a maintainer leaves on day 15.");
    const estimate = h("span", {}, " · Day 28, 8 pairs: Mentoring averaged 0.38 fewer merges than Delivery (95% bootstrap interval: 4.38 fewer to 5.38 more).");
    const next = button("Step 1 day", null, { class: "rt-btn rt-primary", onclick: () => step(out.sims.clock) });
    const run = button("Run", null, { onclick: () => {
      if (running) {
        out.sims.close();
        running = false;
        run.textContent = "Rerun";
        status.textContent = `Stopped at day ${day} of ${steps}`;
      } else if (!out.sims.clock || day === steps) restart(true);
      else {
        running = true;
        run.textContent = "Stop";
        step(out.sims.clock);
      }
    } });
    const reset = button("Reset", "reset", { onclick: () => restart() });
    let day, running, loading;

    function start(auto = false) {
      day = 0;
      loading = true;
      running = auto;
      guide.hidden = false;
      estimate.hidden = true;
      next.disabled = run.disabled = true;
      run.textContent = auto ? "Stop" : "Run";
      status.textContent = "Starting both workers…";
      t.el.querySelector(".rt-name").textContent = `Live town · ${first.value} · Seed ${seed.value}`;
      [first, second].forEach((input, i) => {
        results.tHead.rows[0].cells[i + 1].textContent = input.value;
        bars[i].setAttribute("aria-label", "No days completed");
        for (const mark of bars[i].children) mark.style.removeProperty("--share");
      });
      for (const cell of results.querySelectorAll("tbody tr:not(:first-child) td")) cell.textContent = "–";
    }
    function restart(auto = false) {
      start(auto);
      t.setVariant({ config: configure() });
      out.sims.open().catch(() => {}); // The synchronized group reports initialization failures through onError.
    }
    function failed(error) {
      loading = false;
      next.disabled = run.disabled = true;
      status.textContent = `Replay failed: ${error.message}`;
    }
    async function step(clock) {
      next.disabled = true;
      run.disabled = !running;
      try { await clock.step(); }
      catch (error) { if (clock === out.sims.clock) failed(error); }
    }
    async function show(clock, frames, index) {
      try {
        const v = await t.viewer(), w = t.win();
        if (clock !== out.sims.clock || v !== w?.town?.viewer) return;
        const { seed, config } = sims.town;
        if (index > day) advanceResilience(w.RepoTown, v.world, seed, config, day,
          () => w.RepoTown.advanceTime("town", { game: 20 }));
        day = index;
        loading = false;
        [frames.town, frames.comparison].forEach(({ state }, i) => {
          if (day) {
            const share = state.redundancy < 0 ? "–" : percent(state.redundancy);
            if (state.redundancy >= 0) bars[i].children[day - 1].style.setProperty("--share", share);
            bars[i].ariaLabel = `${day > 1 ? `${bars[i].ariaLabel}, ` : ""}Day ${day}: ${share}`;
          }
          fields.forEach(([key, , format = String], row) => {
            const value = state[key];
            results.tBodies[0].rows[row + 1].cells[i + 1].textContent = value < 0 ? "–" : format(value);
          });
        });
        status.textContent = `Seed ${seed} · Day ${day} of ${steps}`;
        if (day === steps) {
          running = false;
          run.textContent = "Rerun";
          guide.hidden = true;
          estimate.hidden = false;
        }
        run.disabled = false;
        next.disabled = running || day === steps;
        if (running) step(clock);
      } catch (error) { if (clock === out.sims.clock) failed(error); }
    }
    const out = slide({
      group: "communities", kicker: "Synthetic study · Community resilience",
      title: "Merges don’t tell you who can take over",
      lede: "Will mentoring newcomers give more code a backup at the cost of fewer merges?",
      towns: [t],
      side: [
        h("div", { class: "rt-tags" }, h("label", {}, "Town", first), h("label", {}, "vs.", second), h("label", {}, "Seed", seed)),
        h("div", { class: "rt-tags" }, next, run, reset, status),
        results,
        guide,
        h("p", { class: "rt-note" },
          h("a", { href: "https://github.com/githubnext/repotown/blob/main/spec/empirical/community-resilience.md",
            target: "_blank", rel: "noopener" }, "Recorded study"), estimate),
      ],
      notes: "What: Compare two policies on a synthetic workload. Each daily bar shows the share of components with a backup.\nWhy: Merging a change and teaching someone else to maintain it compete for time. Check both outcomes.\nWhen: Predict the trade-off, step one day, then run four weeks. Compare Departure and Succession around day 15 and try a different seed.",
      enter: () => start(),
      extra: { remaining: () => loading ? 1 : 0 },
    });
    return CracktroSim.attach(out, {
      sims, sync: true, autostart: false, onError: failed,
      ready(_sims, _slide, clock) {
        clock.onFrame((frames, { step }) => show(clock, frames, step));
      },
    });
  },
});
