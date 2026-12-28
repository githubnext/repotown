import { trials } from "../studies/study.js";
import recipe from "../studies/observability.json" with { type: "json" };

const runs = trials(recipe, new URL("../studies/observability.json", import.meta.url));
const { seeds: [seed], steps } = recipe;
const policies = ["minimal", "targeted", "comprehensive"];

window.CracktroDeck.slide({
  id: "com-observability",
  scope: true,
  css: `
    .rt-body { grid-template-columns: 760px 1fr; }
    .rt-side { gap: 18px; font-size: 25px; padding: 6px; }
    .rt-side .rt-note { font-size: 22px; }
    .rt-side .rt-tags { align-items: center; gap: 10px; }
    .rt-side a { color: var(--rt-blue); }
    .rt-side select { background: var(--rt-panel); color: var(--rt-fg); }
    .rt-table th, .rt-table td { text-align: right; padding: 12px 6px; }
    .rt-table th:first-child { text-align: left; }
    .rt-table td { font: 600 23px/1.3 var(--mono); }
    .rt-table td:nth-child(5) { background: var(--rt-panel); }
    .rt-side progress { width: 100%; accent-color: var(--rt-accent, var(--rt-green)); }
  `,
  build({ h, slide, town, table, button }) {
    const t = town({
      title: "Live town · separate clock", delay: 0,
      flags: ["demo", "production", "observability", "dashboard=repotown.otel:overview"],
      hint: "Play to inspect the dashboard. Shift+Esc returns to the workers.",
    });
    const sims = {};
    let clock, autoplay;
    const status = h("p", { role: "status" });
    const progress = h("progress", { max: steps, value: 0, "aria-label": "Simulated time" });
    const mode = h("select", { class: "rt-btn", "aria-label": "Team response", onchange: () => restart() },
      h("option", { value: "passive" }, "Passive · observe"),
      h("option", { value: "closed" }, "Closed loop · respond"));
    const next = button("Step 15 min", null, { onclick: () => step(1) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick: toggle });
    const finish = button("Finish", null, { onclick: () => step(steps - clock.position.step) });
    const reset = button("Reset", "reset", { onclick: () => restart() });
    const results = table(["Collection", "Actual", "Seen", "Pages", "Failed", "Spend"],
      policies.map(policy => [policy, ...Array(5).fill("–")]));
    results.setAttribute("aria-label", "Matched worker results by collection policy");
    const question = h("p");
    function clear() {
      clock = null;
      autoplay = false;
      progress.value = 0;
      next.disabled = run.disabled = finish.disabled = true;
      run.textContent = "Run";
      status.textContent = "Loading matched workers…";
      for (const cell of results.querySelectorAll("td")) cell.textContent = "–";
      for (const policy of policies) {
        const { model, config } = runs.find(r => r.seed === seed && r.arm === `${policy}/${mode.value}`);
        sims[policy] = { model, config, seed };
      }
      question.textContent = mode.value === "passive" ?
        "The team only watches. Can more pages prevent any failures?" :
        "Now the team can act. Which clues are worth paying for?";
    }
    function restart(play = false) {
      clear();
      autoplay = play;
      out.sims.open().catch(() => {}); // The group reports errors through onError.
    }
    function failed(error) {
      clock = null;
      next.disabled = run.disabled = finish.disabled = true;
      status.textContent = `Worker error: ${error.message}. Reset to retry.`;
    }
    async function step(count) {
      const active = clock;
      next.disabled = run.disabled = finish.disabled = true;
      try { await active.step(count); }
      catch (error) { if (clock === active) failed(error); }
    }
    async function toggle() {
      if (clock.position.step === steps) return restart(true);
      if (clock.running) {
        const active = clock;
        run.disabled = true;
        try { await active.pause(); }
        catch (error) { if (clock === active) failed(error); return; }
        if (active !== clock || active.position.step === steps) return;
        run.textContent = "Run";
        next.disabled = run.disabled = finish.disabled = false;
      } else {
        next.disabled = finish.disabled = true;
        run.textContent = "Stop";
        clock.start();
      }
    }
    function show(batch, position) {
      const done = position.step === steps;
      progress.value = position.step;
      status.textContent = `Worker rerun · seed ${seed} · step ${position.step}/${steps} · ${position.time} h`;
      next.disabled = finish.disabled = done || clock.running;
      run.disabled = false;
      run.textContent = done ? "Rerun" : clock.running ? "Stop" : "Run";
      if (!position.step) return;
      const rate = n => n < 0 ? "–" : `${(100 * n).toFixed(1)}%`;
      for (const [i, policy] of policies.entries()) {
        const { state: s } = batch[policy];
        const row = results.tBodies[0].rows[i];
        [rate(s.actualError), rate(s.observedError), s.pages, s.failed, s.spend.toFixed(2)]
          .forEach((value, j) => { row.cells[j + 1].textContent = value; });
      }
    }
    const out = slide({
      group: "communities", kicker: "Observability · Synthetic experiment",
      title: "A page is not a recovery",
      lede: "Which team will get the most alerts? Count the requests that still fail.",
      towns: [t], stateSelect: mode,
      notes: "What: Compare three collection policies on a synthetic incident.\nWhy: An alert needs a useful response to prevent failures.\nWhen: Replay with the team enabled and compare the cost against failed requests.",
      side: [
        question, h("div", { class: "rt-tags" }, mode, next, run, finish, reset),
        status, progress, results,
        h("p", { class: "rt-note" }, "Actual and Seen compare service and recorded error rates. A dash means no reading. Spend includes labor in simulated dollars."),
        h("p", {}, h("b", {}, "Recorded study · "), "With response enabled, targeted averaged 693.5 fewer failures than minimal over eight hours ",
          "(paired 95% interval: 683–704 fewer). ",
          h("a", { href: "../studies.html#observability", target: "_blank", rel: "noopener" }, `Compare ${recipe.seeds.length} matched seeds ↗`)),
      ],
      enter: clear, leave: clear,
    });
    return window.CracktroSim.attach(out, {
      sims, sync: true, autostart: false, onError: failed,
      ready(handles, _slide, group) {
        clock = group;
        // Stop at the worker cutoff even if the browser has suspended animation frames.
        handles.targeted.subscribe(snapshot => {
          if (clock === group && snapshot.position.step === steps) group.pause().catch(() => {});
        });
        clock.onFrame(show);
        if (autoplay) toggle();
      },
    });
  },
});
