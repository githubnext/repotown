// Illustrative: one synthetic enterprise, fixed execution and no existing workflows to migrate.
import recipe from "../studies/centralization-dividend.json" with { type: "json" };
import { trials } from "../studies/study.js";

const seed = 7;
const arms = ["Local", "CAO"];
const runs = trials(recipe, new URL("../studies/centralization-dividend.json", import.meta.url))
  .filter(run => run.seed === seed && arms.includes(run.arm));

window.CracktroDeck.slide({
  id: "com-centralization-dividend", scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#1a7f37, #3fb950);
      background: light-dark(#fff, transparent); }
    .rt-body { grid-template-columns: 960px 1fr; gap: 32px; }
    .rt-side { gap: 14px; padding: 18px 22px; background: var(--rt-panel-2); font-size: 24px; }
    .rt-tags { align-items: center; gap: 10px; }
    .rt-tags b { margin-right: auto; font-size: 22px; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); text-decoration: underline; }
    .rt-btn:disabled { cursor: default; }
    .rt-btn:disabled:not([aria-pressed=true]) { color: var(--rt-muted); }
    .rt-side .rt-note, .clock { font-size: 21px; }
    .clock { margin-left: auto; }
    .rt-table { table-layout: fixed; }
    .rt-table th { font: 600 22px/1.2 var(--sans); text-transform: none; letter-spacing: normal; color: var(--rt-fg); }
    .rt-table td { font: 600 25px/1.2 var(--mono); }
    .rt-table :is(td, th[scope=col]:not(:first-child)) { text-align: right; }
    .rt-table tbody tr:nth-child(-n+2) { background: var(--rt-panel); }
    .rt-side a { align-self: start; }
    .shared { display: none; }
    :scope[data-cr-reframe] .shared { display: flex; position: absolute; align-items: center;
      gap: 28px; color: var(--rt-accent); font: 700 56px var(--sans); white-space: nowrap; }
    .shared svg { width: 144px; height: 144px; }
  `,
  build({ h, slide, town, table, button }) {
    const t = town({
      title: "Live town · separate example", delay: 0,
      hint: "Play to inspect the runtime upgrade. Has anyone approved it yet? Shift+Esc returns here.",
      config: {
        data: { name: "demo/parcel", host: false,
          pulls: [{ id: "upgrade", number: 1, title: "Upgrade the release workflow’s runtime",
            state: "open", checks: "success", review: "pending" }] },
        game: { game: "town", seed }, view: { select: "upgrade" },
      },
    });
    t.resetButton.remove();
    const rows = [
      ["Upkeep (h)", "maintenance"],
      ["Total cost ($)", "cost"],
      ["Platform work (h)", "platformHours"],
      ["Backlog now (h)", "backlog"],
      ["Useful outcomes", "useful"],
      ["Discounted net benefit ($)", "benefit"],
    ].map(([label, key]) => ({ label, key, cells: arms.map(() => h("span")) }));
    const results = table(["Year to date", ...arms], rows.map(row => [row.label, ...row.cells]));
    results.setAttribute("aria-label", "Local and CAO worker results in hours, dollars and useful outcomes");
    const label = h("span", { class: "clock" });
    const answer = h("p", { role: "status", "aria-live": "polite", "aria-atomic": "true" });
    const question = "What will CAO cut by year end?";
    const guesses = ["Upkeep hours", "Total cost", "Both", "Neither"].map(text => button(text, null, {
      onclick: () => {
        prediction = text;
        for (const b of guesses) b.setAttribute("aria-pressed", String(b.textContent === text));
        step.disabled = run.disabled = pending;
        answer.textContent = "Step one month or run the year. Compare maintenance hours with total cost.";
      },
    }));
    let prediction, running, pending, due;
    const step = button("Step", null, { title: "Advance one fiscal month", onclick: () => advance(false) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick: () => {
      if (running) return stop("Stopped. Rerun starts both workers from month zero.");
      if (!out.sims.clock) return restart(true);
      answer.textContent = "Running both policies on the same schedule…";
      advance(true);
    } });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    function clear(play = false) {
      running = play;
      pending = step.disabled = run.disabled = true;
      run.textContent = "Run";
      label.textContent = "Starting two workers…";
      if (!play) prediction = null;
      answer.textContent = play ? "Replaying the same year…" : "Predict first, then step a month or run the year.";
      for (const b of guesses) {
        b.disabled = play;
        b.setAttribute("aria-pressed", String(b.textContent === prediction));
      }
      for (const row of rows) for (const cell of row.cells) cell.textContent = "—";
    }
    function restart(play) {
      clear(play);
      t.reset();
      out.sims.open().catch(() => {}); // The synchronized group reports failures through onError.
    }
    function failed(error) {
      pending = running = false;
      step.disabled = run.disabled = true;
      for (const b of guesses) b.disabled = true;
      label.textContent = "Worker error";
      answer.textContent = `${error.message}. Reset to retry.`;
    }
    function stop(message) {
      running = pending = false;
      out.sims.close();
      step.disabled = true;
      run.disabled = false;
      run.textContent = "Rerun";
      answer.textContent = message;
    }
    function advance(play) {
      const clock = out.sims.clock;
      running = play;
      pending = step.disabled = true;
      run.disabled = !play;
      for (const b of guesses) b.disabled = true;
      if (play) run.textContent = "Stop";
      clock.step().catch(error => { if (clock === out.sims.clock) failed(error); });
    }
    function show(batch, { step: month }) {
      pending = false;
      label.textContent = `Worker rerun · seed ${seed} · month ${month}/${recipe.steps}`;
      run.disabled = !prediction;
      step.disabled = running || !prediction;
      if (!month) {
        if (running) advance(true);
        return;
      }
      for (const { key, cells } of rows) {
        arms.forEach((arm, i) => {
          const value = batch[arm].state[key];
          cells[i].textContent = window.CracktroMeasurements.format({ value, digits: Number.isInteger(value) ? 0 : 2 });
        });
      }
      if (month === recipe.steps) {
        const local = batch.Local.state, cao = batch.CAO.state;
        const cuts = [];
        if (cao.maintenance < local.maintenance) cuts.push("Upkeep hours");
        if (cao.cost < local.cost) cuts.push("Total cost");
        const result = cuts.length === 2 ? "Both" : cuts[0] ?? "Neither";
        const verdict = prediction === result ? "Right!" : "Not this time.";
        const outcome = cuts.length ? cuts.join(" and ").toLowerCase() : "neither upkeep hours nor total cost";
        stop(`${verdict} CAO cut ${cuts.length === 1 ? "only " : ""}${outcome} in this synthetic year.`);
      } else if (running) due = window.CracktroDeck.now() + 500;
      else answer.textContent = `Month ${month} complete. Step again or run to year end.`;
    }
    const cao = window.CracktroDeck.acronym({ term: "CAO", expansion: "Central Agentic Ops",
      text: "A shared platform runs automation campaigns across repositories." });
    const out = slide({
      group: "communities", kicker: "The Centralization Dividend · Synthetic study",
      title: "Will a shared fix pay for a platform team?",
      lede: ["Local teams maintain their own workflows. Central Agentic Ops (", cao, ") reserves one engineer for a shared platform."],
      towns: [t], side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": question }, h("b", {}, question), guesses),
        h("div", { class: "rt-tags" }, step, run, reset, label), results,
        h("p", { class: "rt-note" }, "Both start with 100 new repos, the same demand, targets and schedule. Platform hours count work done, not time reserved."),
        answer, h("a", { class: "rt-btn", href: "../studies.html#centralization-dividend", target: "_blank", rel: "noopener" },
          "Open Studies: controls and evidence ↗"),
      ],
      enter: () => clear(),
      extra: {
        remaining: () => pending || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0,
        tick(time) { if (running && !pending && time >= due) advance(true); },
      },
      notes: `What: Predict the maintenance hours and total cost of Local versus CAO in one synthetic year. The town shows a separate runtime upgrade.
Why: Sharing a repair can save upkeep, but the platform reserves an engineer. Fixed execution isolates ownership, not targeting.
When: Step through the months or run to year end. Check the backlog and useful outcomes before drawing conclusions from one seed.`,
    });
    clear();
    out.el.append(window.CracktroDeck.preview(h("div", { class: "shared", role: "img",
      "aria-label": "One shared implementation serves 100 repositories" },
    window.CracktroDeck.aw.iconSvg("package", "currentColor"), "→ 100 repos"), "visual"));
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(runs.map(({ arm, model, config, seed }) => [arm, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(_handles, _slide, clock) { clock.onFrame(show); },
    });
  },
});
