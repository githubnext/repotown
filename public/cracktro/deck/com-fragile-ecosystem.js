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
    .rt-side { gap: 12px; padding: 12px 18px; border-radius: 18px; font-size: 23px; background: var(--rt-panel-2); }
    .rt-side .rt-note { font-size: 21px; }
    .rt-tags { gap: 12px; }
    .rt-btn:disabled { color: var(--rt-muted); border-color: var(--rt-line); cursor: default; }
    .cargo { display: flex; align-items: center; gap: 22px; }
    .cargo svg { width: 190px; flex: none; color: var(--rt-accent, var(--rt-green)); }
    .cargo strong { display: block; font: 700 28px/1.4 var(--mono); }
    .ports { display: grid; gap: 12px; }
    .ports[hidden], .rt-table[hidden] { display: none; }
    .route { display: grid; grid-template-columns: 165px 130px 1fr 145px; gap: 8px; align-items: center;
      padding: 15px 12px; background: var(--rt-panel); border-radius: 12px; }
    .route small { display: block; color: var(--rt-muted); font-size: 20px; }
    .dock { text-align: center; }
    .dock b { display: block; font: 700 53px/1.1 var(--mono); }
    .dock:last-child b { color: var(--rt-blue); }
    .lane { position: relative; border-bottom: 4px dashed var(--rt-muted); }
    .lane::before { content: ""; position: absolute; width: var(--filled); border-top: 4px solid var(--rt-blue); }
    .lane::after { content: ""; position: absolute; right: 0; top: -6px; width: 12px; height: 12px;
      border: solid var(--rt-fg); border-width: 4px 4px 0 0; transform: rotate(45deg); }
    .compare { display: flex; justify-content: space-between; align-items: center; }
    .rt-table :is(th,td) { padding: 2px 10px; }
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
        view: { minimap: { open: false, layer: "ecosystem" } },
      },
      hint: "Play to inspect a boat. Open Map to trace packages. Shift+Esc returns to the study.",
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
    const routes = pair.map(({ arm }, i) => {
      const incidents = h("b"), recovered = h("b");
      const lane = h("div", { class: "lane", "aria-hidden": "true" });
      const el = h("div", { class: "route" },
        h("div", {}, h("b", {}, arm), h("small", {}, i ? "Daily checks" : "Weekly checks")),
        h("div", { class: "dock" }, incidents, "incidents"), lane,
        h("div", { class: "dock" }, recovered, "recoveries"));
      return { el, incidents, recovered, lane };
    });
    const ports = h("div", { class: "ports" }, routes.map(route => route.el));
    const details = button("Show details", null, { onclick: () => showDetails(!ports.hidden) });
    function showDetails(open) {
      ports.hidden = open;
      results.hidden = !open;
      details.textContent = open ? "Show routes" : "Show details";
      details.setAttribute("aria-expanded", String(open));
    }
    const message = h("p", {}, "Watch the version on the boat. Recovery means the fix reached users, not just the package registry.");
    const recorded = h("p", { class: "rt-note" },
      h("a", { href: "https://github.com/githubnext/repotown/blob/main/spec/empirical/fragile-ecosystem.md",
        target: "_blank", rel: "noopener" }, "Recorded study"),
      " · Across 8 paired simulations, automation averaged 13.9 more recoveries by day 14 (95% bootstrap interval: 8.8 to 18.8).");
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
      showDetails(false);
      for (const route of routes) {
        route.incidents.textContent = route.recovered.textContent = "–";
        route.lane.style.setProperty("--filled", "0%");
      }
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
        pair.forEach(({ arm }, i) => {
          const { state } = frames[arm];
          const route = routes[i];
          const share = state.incidents ? state.recovered / state.incidents : 0;
          route.lane.style.setProperty("--filled", `${100 * share}%`);
          fields.forEach(([key], row) => {
            const value = window.CracktroMeasurements.format({ value: state[key] });
            const cell = results.tBodies[0].rows[row].cells[i + 1];
            for (const node of [cell, route[key]].filter(Boolean)) {
              node.classList.toggle("changed", day > 0 && value !== node.textContent && !window.CracktroDeck.reducedMotion());
              node.textContent = value;
            }
          });
        });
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
      group: "communities", kicker: "Synthetic study · The Fragile Ecosystem",
      title: "Publishing a fix doesn’t end an incident",
      lede: "Ship a broken patch. Which town will recover by day 14: weekly checks or daily checks?",
      towns: [t],
      side: [
        h("div", { class: "rt-tags" }, next, run, reset, status),
        h("div", { class: "cargo" }, ship, cargo),
        h("div", { class: "compare" }, h("b", {}, "Worker rerun · Two update policies"), details),
        ports, results, message, recorded,
        h("p", { class: "rt-note" }, h("b", {}, "Assumptions. "), "100 synthetic repositories per town. Later releases and an advisory also affect these totals."),
      ],
      notes: "What: Ship an incompatible patch into a synthetic network and compare weekly with daily checks.\nWhy: Follow each route from incidents to recoveries. Publishing a fix does not deploy it.\nWhen: Ask for predictions, run to day 14, then open details to compare failed checks and merged updates.",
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
