// Illustrative: synthetic work, turnover and lesson transfer. The two towns are examples, not study data.
import recipe from "../studies/digital-immune-system.json" with { type: "json" };
import { trials } from "../studies/study.js";

const seed = 7;
const arms = [recipe.reference, "Validated"];
const runs = trials(recipe, new URL("../studies/digital-immune-system.json", import.meta.url))
  .filter(run => run.seed === seed && arms.includes(run.arm));

window.CracktroDeck.slide({
  id: "com-digital-immune-system",
  scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#116329, #7ee787);
      --rt-blue: light-dark(#0969da, #79c0ff); background: light-dark(#fff, transparent); }
    .rt-body { grid-template-columns: 934px 1fr; gap: 32px; }
    .rt-side { padding: 12px 22px; gap: 10px; background: var(--rt-panel-2); border-radius: 18px; font-size: 24px; }
    .rt-side .rt-note, .clock { font-size: 21px; line-height: 1.3; }
    .rt-tags { align-items: center; gap: 10px; }
    .rt-tags b { margin-right: auto; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); }
    .rt-btn:disabled { cursor: default; }
    .rt-btn:disabled:not([aria-pressed=true]) { color: var(--rt-muted); background: var(--rt-panel); }
    .clock { margin-left: auto; font-variant-numeric: tabular-nums; }
    .rt-table { table-layout: fixed; }
    .rt-table th, .rt-table td { padding: 7px 10px; vertical-align: middle; }
    .rt-table th { color: var(--rt-fg); font: 600 22px/1.25 var(--sans); text-transform: none; letter-spacing: normal; }
    .rt-table thead { background: var(--rt-panel); }
    .rt-table thead th:nth-child(2) { border-top: 5px solid var(--rt-blue); }
    .rt-table thead th:last-child { border-top: 5px solid var(--rt-accent); }
    .metric { display: grid; grid-template-columns: 1fr 6ch; align-items: center; gap: 10px;
      text-align: right; font: 600 24px/1.25 var(--mono); }
    .metric i { height: 14px; transform-origin: left; transform: scaleX(0); background: var(--rt-blue); }
    td:last-child .metric i { background: var(--rt-accent); }
    @media (prefers-reduced-motion: no-preference) { .metric i { transition: transform .12s; } }
    @media (forced-colors: active) { .metric i { background: CanvasText !important; } }
    .rt-side a { align-self: start; }
    .shield { display: none; }
    :scope[data-cr-reframe] .shield { display: block; position: absolute; width: 240px; height: 240px; color: var(--rt-accent); }
  `,
  build({ h, slide, town, table, button }) {
    const t = town({
      title: "Live town · separate example", delay: 0,
      hint: "Play to inspect the Labels fix. Switch to Receipts to see the proposed test. Shift+Esc returns here.",
      variants: [
        { label: "Labels", config: {
          data: {
            name: "demo/labels", host: false,
            issues: [{ id: "report", number: 1, title: "A shared label shows the sender’s home address", state: "closed" }],
            pulls: [{ id: "fix", number: 2, title: "Hide home addresses on shared labels", state: "merged",
              body: "Add a test: share a label and check that the sender’s home address is missing.",
              closes: "report", review: "approved", checks: "success" }],
          },
          game: { game: "town", seed: "labels" }, view: { select: "fix" },
        } },
        { label: "Receipts", config: {
          data: {
            name: "demo/receipts", host: false,
            issues: [{ id: "share", number: 1, title: "Let customers share a receipt", state: "open" }],
            pulls: [{ id: "test", number: 2, title: "Reuse the Labels privacy test for shared receipts", state: "open",
              body: "The label test checks the sender’s address. Here we need to check the buyer’s address before we ship.",
              closes: "share", review: "pending", checks: "pending" }],
          },
          game: { game: "town", seed: "receipts" }, view: { select: "test" },
        } },
      ],
    });
    t.resetButton.remove();
    const metrics = [
      ["delivered", "Changes delivered"], ["violations", "Days over budget"], ["debt", "Debt (limit 180)"],
      ["departed", "People who left"], ["adopted", "Lesson adoptions"], ["prevented", "Problems prevented"],
    ].map(([key, label]) => ({
      key, label, cells: arms.map(() => {
        const bar = h("i", { class: "cr-motion", "data-cr-chart-mark": "", "aria-hidden": "true" });
        const value = h("span");
        return { bar, value, el: h("div", { class: "metric" }, bar, value) };
      }),
    }));
    const results = table(["Same workload", ...arms], metrics.map(row => [row.label, ...row.cells.map(c => c.el)]));
    results.setAttribute("aria-label", "Matched simulation results for None and Validated. Compare bars within each row.");
    results.setAttribute("data-cr-chart", "digital-immune-system");
    const clockLabel = h("p", { class: "clock" });
    const status = h("p", { role: "status", "aria-live": "polite", "aria-atomic": "true" });
    const question = "Will Validated ship as much with fewer days over budget?";
    const choices = ["Yes", "No"].map(label => button(label, null, {
      onclick: () => {
        prediction = label;
        choices.forEach(b => b.setAttribute("aria-pressed", String(b.textContent === label)));
        step.disabled = run.disabled = loading;
      },
    }));
    const step = button("Step", null, { title: "Advance both policies one day", onclick: () => advance(false) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick: () => {
      if (autoplay) stop(`Stopped at day ${out.sims.clock.position.step}. Rerun starts the same comparison from day zero.`);
      else if (out.sims.clock) advance(true);
      else restart(true);
    } });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    let loading, autoplay, prediction;

    function clear(play = false) {
      autoplay = play;
      if (!play) prediction = null;
      loading = step.disabled = run.disabled = true;
      run.textContent = "Run";
      clockLabel.textContent = "Starting two workers…";
      status.textContent = play ? "Replaying the same workload." : "Predict Yes or No, then Step one day or Run both policies.";
      for (const b of choices) {
        b.disabled = play;
        b.setAttribute("aria-pressed", String(b.textContent === prediction));
      }
      for (const row of metrics) for (const cell of row.cells) {
        cell.value.textContent = "—";
        cell.bar.style.transform = "scaleX(0)";
      }
    }
    function restart(play) {
      clear(play);
      t.variants[0].click();
      out.sims.open().catch(() => {}); // The group reports startup errors through onError.
    }
    function failed(error) {
      loading = autoplay = false;
      step.disabled = run.disabled = true;
      choices.forEach(b => b.disabled = true);
      clockLabel.textContent = "Worker error";
      status.textContent = `${error.message}. Reset to retry.`;
    }
    function stop(message) {
      autoplay = false;
      out.sims.close();
      step.disabled = true;
      run.disabled = false;
      run.textContent = "Rerun";
      status.textContent = message;
    }
    function advance(continuous) {
      autoplay = continuous;
      step.disabled = true;
      run.disabled = !continuous;
      run.textContent = continuous ? "Stop" : "Run";
      choices.forEach(b => b.disabled = true);
      if (continuous) status.textContent = "Watch what teams adopt as people leave. Check both delivery and days over budget.";
      next();
    }
    async function next() {
      const clock = out.sims.clock;
      try {
        await clock.step(autoplay ? Math.min(3, recipe.steps - clock.position.step) : 1);
      } catch (error) {
        if (clock === out.sims.clock) failed(error);
      }
    }
    function show(batch) {
      loading = false;
      const states = arms.map(arm => batch[arm].state);
      const [none, validated] = states;
      const { day } = none;
      clockLabel.textContent = `Worker rerun · seed ${seed} · day ${day}/${recipe.steps}`;
      step.disabled = autoplay || !prediction;
      run.disabled = !prediction;
      if (!day) {
        if (autoplay) advance(true);
        return;
      }
      for (const { key, cells } of metrics) {
        const max = Math.max(1, none[key], validated[key]);
        cells.forEach((cell, i) => {
          cell.value.textContent = states[i][key];
          cell.bar.style.transform = `scaleX(${states[i][key] / max})`;
        });
      }
      if (day === recipe.steps) {
        const yes = validated.delivered >= none.delivered && validated.violations < none.violations;
        const verdict = prediction === (yes ? "Yes" : "No") ? "You called it!" : "Not this time.";
        stop(`${verdict} Validated vs None: ${validated.delivered} vs ${none.delivered} delivered, ${validated.violations} vs ${none.violations} days over budget.`);
      } else if (autoplay) next();
      else {
        status.textContent = `Day ${day}. Validated has ${validated.adopted} adoptions and ${validated.prevented} problems prevented.`;
      }
    }
    const out = slide({
      group: "communities", kicker: "The Digital Immune System · Synthetic study",
      title: "Can a lesson outlive its author?",
      lede: "None fixes problems locally. Validated also tests and shares lessons so another repository can use them.",
      towns: [t],
      side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": question }, h("b", {}, question), choices),
        h("div", { class: "rt-tags" }, step, run, reset, clockLabel),
        results,
        h("p", { class: "rt-note" }, "Compare bars within each row. Debt adds up the severity of unfixed problems. Prevented counts problems avoided on work that shipped, before subtracting any harm."),
        status,
        h("a", { class: "rt-btn", href: "../digital-immune-system.html", target: "_blank", rel: "noopener" }, "Explore institutional memory ↗"),
      ],
      enter: () => clear(),
      extra: { remaining: () => loading || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0 },
      notes: `What: Prediction challenge. Two workers replay one synthetic workload on seed 7. The live town illustrates a separate handoff from Labels to Receipts.
Why: Sharing a test costs time. A team can avoid trouble simply by shipping less, and an adoption is not proof of prevention.
When: Predict, then run both policies. Compare days above 180 severity points and changes delivered. One rerun cannot establish how well learning works across enterprises.`,
    });
    clear();
    out.el.append(window.CracktroDeck.preview(h("div", { class: "shield", role: "img", "aria-label": "Validated control" },
      window.CracktroDeck.aw.iconSvg("shieldCheck", "currentColor")), "visual"));
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(runs.map(({ arm, model, config, seed }) => [arm, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(_handles, _slide, clock) { clock.onFrame(show); },
    });
  },
});
