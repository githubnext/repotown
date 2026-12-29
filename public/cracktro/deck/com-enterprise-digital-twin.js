// Illustrative: the two workers share a synthetic future; the live town has its own queue.
import recipe from "../studies/enterprise-digital-twin.json" with { type: "json" };
import { trials } from "../studies/study.js";

const { steps, seeds } = recipe;
const pair = trials(recipe, new URL("../studies/enterprise-digital-twin.json", import.meta.url))
  .filter(run => run.seed === seeds[0]);
const metrics = [
  ["credits", "Worker credits"], ["clean", "Clean deliveries"], ["reviewQueue", "Waiting for review"],
  ["debt", "Maintenance debt (h)"], ["incidents", "Incidents"],
];

window.CracktroDeck.slide({
  id: "com-enterprise-digital-twin", scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#116329, #7ee787);
      --rt-blue: light-dark(#0969da, #79c0ff); background: light-dark(#fff, transparent); }
    .cr-head .cr-lede { color: var(--rt-muted); }
    .rt-body { grid-template-columns: 785px 1fr; gap: 32px; }
    .rt-side { padding: 10px; gap: 12px; font-size: 24px; background: var(--rt-panel-2); border-radius: 14px; }
    .rt-side .rt-note { font-size: 21px; }
    .rt-tags { align-items: center; gap: 12px; }
    .rt-tags b, .rt-tags span { flex: 1; }
    .rt-btn:disabled { color: var(--rt-muted); cursor: default; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); text-decoration: underline; }
    .rt-table th { color: var(--rt-fg); font: 600 22px/1.3 var(--sans); text-transform: none; letter-spacing: normal; }
    .rt-table tr > * { padding: 6px 10px; }
    .rt-table td { font: 600 24px/1.3 var(--mono); }
    .rt-table tr > :not(:first-child) { text-align: right; width: 18%; }
    .rt-table thead, .rt-table tr > :last-child { background: var(--rt-panel); }
    .rt-table tbody tr:nth-child(2) { border-bottom: 4px solid var(--rt-line); }
    .rt-side a { align-self: start; }
    .caps { display: none; }
    :scope[data-cr-reframe] .caps { display: flex; position: absolute; align-items: center;
      gap: 28px; color: var(--rt-accent); font: 700 80px var(--mono); white-space: nowrap; }
    .caps svg { width: 110px; height: 110px; }
  `,
  build({ h, slide, town, table, button }) {
    const t = town({
      title: "Live town · separate example", delay: 0,
      hint: "Play to inspect the pull requests. Which fix would you review first? Shift+Esc returns here.",
      config: {
        data: { name: "demo/checkout", host: false, pulls: [
          { id: "retry", number: 1, title: "Retry failed receipt emails", state: "open", checks: "success", review: "pending" },
          { id: "charge", number: 2, title: "Prevent a second charge on retry", state: "open", checks: "success", review: "pending" },
        ] },
        game: { game: "town", seed: seeds[0] }, view: { select: "charge" },
      },
    });
    t.resetButton.remove();
    const results = table(["Change = Cap 2 − Cap 6", ...pair.map(r => r.arm), "Change"],
      metrics.map(([, label]) => [label, "—", "—", "—"]));
    results.setAttribute("aria-label", "Both dispatch caps on the same synthetic workload");
    const clock = h("span", { class: "rt-note" });
    const status = h("p", { role: "status", "aria-live": "polite", "aria-atomic": "true" });
    const note = h("p", { class: "rt-note" });
    const question = "Cap 2: fewer credits and at least as many clean deliveries?";
    let prediction, running, pending, due;
    const guesses = ["Yes", "No"].map(answer => button(answer, null, { onclick() {
      prediction = answer;
      for (const b of guesses) b.setAttribute("aria-pressed", String(b.textContent === answer));
      step.disabled = run.disabled = pending;
      status.textContent = `Step one day or run all ${steps}. Compare the two caps within each row.`;
    } }));
    const step = button("Step", null, { title: "Advance one day", onclick: () => advance(false) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick() {
      if (running) return stop("Stopped. Rerun starts the same pair again from day one.");
      if (!out.sims.clock) return restart(true);
      status.textContent = "Running both caps on the same workload…";
      advance(true);
    } });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    function clear(play = false) {
      running = play;
      if (!play) prediction = null;
      pending = step.disabled = run.disabled = true;
      run.textContent = "Run";
      for (const b of guesses) {
        b.disabled = play;
        b.setAttribute("aria-pressed", String(b.textContent === prediction));
      }
      for (const cell of results.querySelectorAll("td")) cell.textContent = "—";
      clock.textContent = "Starting workers…";
      status.textContent = play ? "Replaying the same workload…" : "Predict first. A clean delivery is an accepted fix that lasts without an incident.";
      note.textContent = "A smaller queue can mean fewer proposals came in. This is one synthetic future, not a production forecast. Nothing is applied.";
    }
    function restart(play) {
      clear(play);
      t.reset();
      out.sims.open().catch(() => {}); // The synchronized group reports initialization failures through onError.
    }
    function failed(error) {
      pending = running = false;
      step.disabled = run.disabled = true;
      for (const b of guesses) b.disabled = true;
      clock.textContent = "Worker error";
      status.textContent = `${error.message}. Reset to retry.`;
    }
    function stop(message) {
      pending = running = false;
      out.sims.close();
      step.disabled = true;
      run.disabled = false;
      run.textContent = "Rerun";
      status.textContent = message;
    }
    function advance(play) {
      const group = out.sims.clock;
      running = play;
      pending = step.disabled = true;
      run.disabled = !play;
      for (const b of guesses) b.disabled = true;
      if (play) run.textContent = "Stop";
      group.step().catch(error => { if (group === out.sims.clock) failed(error); });
    }
    function show(batch, { step: day }) {
      pending = false;
      clock.textContent = `Worker rerun · seed ${seeds[0]} · day ${day}/${steps}`;
      step.disabled = running || !prediction;
      run.disabled = !prediction;
      if (!day) {
        if (running) advance(true);
        return;
      }
      const [base, cap] = pair.map(r => batch[r.arm].state);
      metrics.forEach(([key], i) => {
        const cells = results.tBodies[0].rows[i].cells;
        const delta = cap[key] - base[key];
        cells[1].textContent = base[key];
        cells[2].textContent = cap[key];
        cells[3].textContent = delta > 0 ? `+${delta}` : delta;
      });
      if (day === steps) {
        const saved = cap.credits < base.credits, kept = cap.clean >= base.clean;
        const answer = saved && kept ? "Yes" : "No";
        note.textContent = "Recorded study · 8 synthetic pairs, day 30. Cap 2 saved 284.5 credits on average (range 250–305) but delivered 26.1 fewer clean fixes (range 19–30). Not a production forecast.";
        stop(`${prediction === answer ? "You called it." : "Not this time."} Cap 2 ${saved ? "saved credits" : "didn’t save credits"} and ${kept ? "kept up" : "delivered fewer clean fixes"}. Check debt and incidents before deciding.`);
      } else if (running) due = window.CracktroDeck.now() + 180;
      else status.textContent = `Day ${day} complete. Step again or run to day ${steps}.`;
    }
    const out = slide({
      group: "communities", kicker: "The Enterprise Digital Twin · Synthetic study",
      title: "Can we spend less without shipping less?",
      lede: "One reviewer, 12 repositories. Try a daily dispatch cap of two instead of six in cao.json.",
      towns: [t], side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": question }, h("b", {}, question), guesses),
        h("div", { class: "rt-tags" }, clock, step, run, reset),
        results, status, note,
        h("a", { class: "rt-btn", href: "../studies.html#enterprise-digital-twin", target: "_blank", rel: "noopener" },
          `Compare all ${seeds.length} pairs in Studies ↗`),
      ],
      enter() { clear(); },
      extra: {
        remaining: () => pending || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0,
        tick(time) { if (running && !pending && time >= due) advance(true); },
      },
      notes: `What: Predict whether a smaller dispatch cap saves worker credits without cutting clean deliveries on a synthetic workload.
Why: Launching fewer runs can save credits but leave useful work undone. Check the review queue, maintenance debt and incidents too.
When: Step or run the pair. Inspect the separate live town to decide which fix deserves the reviewer's time.`,
    });
    clear();
    out.el.append(window.CracktroDeck.preview(h("div", { class: "caps", role: "img", "aria-label": "Cut dispatches from six to two" },
      window.CracktroDeck.aw.iconSvg("pr", "currentColor"), "6 → 2"), "visual"));
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(pair.map(({ arm, model, seed, config }) => [arm, { model, seed, config }])),
      sync: true, autostart: false, onError: failed,
      ready(_handles, _slide, group) { group.onFrame(show); },
    });
  },
});
