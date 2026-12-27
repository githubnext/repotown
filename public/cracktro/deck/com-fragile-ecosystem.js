// Illustrative: the same synthetic workload drives both workers and the live town.
import { trials } from "../studies/study.js";
import { advanceDay, bindTrial, scenario } from "../studies/fragile-town.js";
import recipe from "../studies/fragile-ecosystem.json" with { type: "json" };
import { DAY } from "../../engine/modules/economy.js";

const recipeURL = new URL("../studies/fragile-ecosystem.json", import.meta.url);
const runs = trials(recipe, recipeURL).filter(run => run.seed === recipe.seeds[0]);
const pair = [runs.find(run => run.arm === "Manual"), runs.find(run => run.arm === "Automated")];
const fields = [
  ["opened", "Update PRs opened"], ["merged", "Update PRs merged"], ["failed", "Failed checks"],
  ["incidents", "Incidents"], ["recovered", "Recoveries"], ["exposureMinutes", "Exposure (min)"],
];

window.CracktroDeck.slide({
  id: "com-fragile-ecosystem",
  scope: true,
  css: `
    .rt-body { grid-template-columns: 666px 1fr; gap: 30px; }
    .rt-side { gap: 14px; padding: 12px 18px; border-radius: 18px; font-size: 23px; background: var(--rt-panel-2); }
    .rt-side .rt-note { font-size: 21px; }
    .rt-tags { gap: 12px; }
    .rt-btn:disabled { color: var(--rt-muted); border-color: var(--rt-line); cursor: default; }
    .cargo { display: flex; align-items: center; gap: 22px; }
    .cargo svg { width: 190px; flex: none; color: var(--rt-accent, var(--rt-green)); }
    .cargo strong { display: block; font: 700 28px/1.4 var(--mono); }
    .rt-table :is(th,td) { padding: 6px 10px; }
    .rt-table th { text-transform: none; letter-spacing: 0; font: 600 22px/1.4 var(--sans); }
    .rt-table :is(th,td):not(:first-child) { text-align: right; }
    .rt-table td { font: 600 23px/1.35 var(--mono); }
    .rt-table tbody th { color: var(--rt-fg); font-weight: 400; }
    [role=status] { font: 600 20px/1.4 var(--mono); }
    @media (prefers-reduced-motion: no-preference) {
      .changed { animation: arrive .35s ease-out; }
      @keyframes arrive { from { transform: translateY(-5px); } }
    }
  `,
  build({ h, slide, town, table, button }) {
    const { seed, steps, config } = pair[1];
    const graph = scenario(seed, config);
    const consumer = graph.repositories[10].name;
    const title = `Live town · ${pair[1].arm} · ${consumer}`;
    const t = town({
      title, delay: 0, flags: ["cityTime"],
      config: {
        data: { name: consumer, host: false },
        game: { game: "town", seed, simulation: { ecosystem: graph } },
        view: { minimap: { open: true, layer: "ecosystem" } },
      },
      hint: "Play to inspect a dependency boat or trace a package on the map. Shift+Esc returns to the study.",
    });
    t.resetButton.remove();
    const { s } = window.CracktroDeck;
    const ship = s("svg", { viewBox: "0 0 190 106", fill: "currentColor", "aria-hidden": "true" },
      s("path", { d: "M10 62h138l17-12h20l-22 32H34Z M20 56V26h13V10h7v16h15v30Z" }),
      s("path", { d: "M27 34h8v8h-8zm13 0h8v8h-8z", fill: "var(--rt-panel-2)" }),
      s("path", { d: "M61 56V35h25v21zm30 0V35h25v21zm30 0V35h25v21zM91 30V9h25v21z" }),
      s("path", { d: "M5 95q15-10 30 0t30 0t30 0t30 0t30 0t30 0", fill: "none", stroke: "currentColor", "stroke-width": 5 }));
    const cargo = h("div");
    const status = h("p", { role: "status" });
    const results = table(["Worker rerun", ...pair.map(run => run.arm)], fields.map(([, label]) => [label, "–", "–"]));
    const message = h("p", {}, "A failed check can stop bad cargo. A published fix still has to reach the affected repositories.");
    const recorded = h("p", { class: "rt-note" },
      h("a", { href: "https://github.com/githubnext/repotown/blob/main/spec/empirical/fragile-ecosystem.md",
        target: "_blank", rel: "noopener" }, "Recorded study"),
      " · Across 8 paired simulations, automation averaged 13.5 more recoveries by day 14 (95% bootstrap interval: 8.6 to 18.3).");
    const next = button("Ship 1.0.1", null, { class: "rt-btn rt-primary", onclick: step });
    const run = button("Run", null, { onclick() {
      const clock = out.sims.clock;
      if (!clock) restart(true);
      else if (clock.running) stop();
      else play(clock);
    } });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    let live, day, autoplay, loading;
    function start(auto = false) {
      live = null;
      day = 0;
      autoplay = auto;
      loading = next.disabled = run.disabled = true;
      recorded.hidden = true;
      message.hidden = false;
      next.textContent = "Ship 1.0.1";
      run.textContent = auto ? "Stop" : "Run";
      status.textContent = "Starting both policies…";
      t.el.querySelector(".rt-name").textContent = title;
      cargo.replaceChildren();
      for (const cell of results.querySelectorAll("td")) cell.textContent = "–";
    }
    function play(clock) {
      next.disabled = true;
      run.textContent = "Stop";
      clock.start();
    }
    function stop() {
      out.sims.close();
      run.textContent = "Rerun";
      next.disabled = true;
    }
    function restart(auto) {
      start(auto);
      t.reset();
      out.sims.open().catch(() => {}); // The synchronized group reports failures via onError.
    }
    function failed(error) {
      out.sims.close();
      loading = false;
      next.disabled = run.disabled = true;
      status.textContent = `Replay failed: ${error.message}`;
    }
    async function step() {
      const clock = out.sims.clock;
      next.disabled = run.disabled = true;
      try { await clock.step(); }
      catch (error) { if (clock === out.sims.clock) failed(error); }
    }
    function showCargo(view) {
      const pkg = view.packages.find(pkg => pkg.name === "pkg-0");
      const version = pkg.versions.at(-1).version;
      const direct = view.repositories.filter(repo => repo.dependencies.some(d => d.name === pkg.name));
      const installed = direct.filter(repo => repo.installed.some(d => !d.from && d.name === pkg.name && d.version === version));
      cargo.replaceChildren(h("strong", {}, `${pkg.name}@${version}`),
        `Installed by ${installed.length} of ${direct.length} direct consumers in the automated town.`);
      const port = direct.find(repo => repo.name === consumer);
      const deployed = port.deployed.find(d => !d.from && d.name === pkg.name);
      t.el.querySelector(".rt-name").textContent =
        `${title} · ${pkg.name}@${deployed?.version ?? "—"} deployed${port.incident ? " · Incident" : ""}`;
    }
    async function show(clock, frames, index) {
      try {
        const viewer = await t.viewer();
        if (clock !== out.sims.clock || viewer !== t.win()?.town?.viewer) return;
        live ??= bindTrial(viewer.world.ecosystem, graph, config);
        if (index > day) {
          // The group can coalesce frames. Apply each intervening day's scheduled events.
          for (let d = day + 1; d <= index; d++) advanceDay(live, d);
          t.win().RepoTown.advanceTime("town", { game: (index - day) * DAY });
        }
        const view = live.view();
        if (view.now !== index * 1440 || pair.some(({ arm }) => frames[arm].state.workload !== live.fingerprint)) {
          throw new Error("Town and worker checkpoints disagree");
        }
        day = index;
        loading = false;
        showCargo(view);
        pair.forEach(({ arm }, i) => fields.forEach(([key], row) => {
          const cell = results.tBodies[0].rows[row].cells[i + 1];
          const value = window.CracktroMeasurements.format({ value: frames[arm].state[key] });
          cell.classList.toggle("changed", day > 0 && value !== cell.textContent && !window.CracktroDeck.reducedMotion());
          cell.textContent = value;
        }));
        status.textContent = `Seed ${seed} · Day ${day}/${steps}`;
        if (day) next.textContent = "Step 1 day";
        message.hidden = day === steps;
        recorded.hidden = day !== steps;
        if (day === steps) stop();
        else if (autoplay && !day) play(clock);
        else next.disabled = clock.running;
        run.disabled = false;
      } catch (error) { if (clock === out.sims.clock) failed(error); }
    }
    const out = slide({
      group: "communities", kicker: "Synthetic study · Dependency updates",
      title: "The Fragile Ecosystem",
      lede: "A patch breaks an API. Will daily updates catch it sooner or spread it to more users?",
      towns: [t],
      side: [
        h("div", { class: "rt-tags" }, next, run, reset, status),
        h("div", { class: "cargo" }, ship, cargo),
        results, message, recorded,
        h("p", { class: "rt-note" }, h("b", {}, "Assumptions. "), "100 synthetic repositories. Manual checks weekly, automation daily. Later releases and an advisory also affect these totals."),
      ],
      notes: "What: Ship an incompatible patch into a synthetic network and compare two update schedules.\nWhy: Check failures can block delivery before an incident. Watch the cargo manifest for actual adoption.\nWhen: Ask for predictions, step through the first day, then run to the cutoff. Later releases and an advisory also affect the totals.",
      enter: () => start(),
      leave() { live = null; },
      extra: { remaining: () => loading ? 1 : 0 },
    });
    return CracktroSim.attach(out, {
      sims: Object.fromEntries(pair.map(({ arm, model, seed, config }) => [arm, { model, seed, config }])),
      sync: true, autostart: false, onError: failed,
      ready(_sims, _slide, clock) { clock.onFrame((frames, { step }) => show(clock, frames, step)); },
    });
  },
});
