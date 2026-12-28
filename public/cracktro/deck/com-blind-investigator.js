// Illustrative: evidence errors, costs and downstream timing are synthetic.
import recipe from "../studies/blind-investigator.json" with { type: "json" };
import { trials } from "../studies/study.js";

const seed = 6;
const runs = trials(recipe, new URL("../studies/blind-investigator.json", import.meta.url));
const pair = [recipe.reference, "Complete"].map(name => runs.find(run => run.seed === seed && run.arm === name));
const { format } = window.CracktroMeasurements;

window.CracktroDeck.slide({
  id: "com-blind-investigator",
  scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #9198a1);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-green: light-dark(#1a7f37, #3fb950);
      background: light-dark(#fff, transparent); }
    .cr-lede { color: light-dark(#424a53, #c9d1d9); }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); }
    .rt-body { grid-template-columns: 960px 1fr; gap: 32px; }
    .rt-side { font-size: 25px; gap: 12px; padding: 18px 22px; border-radius: 18px; background: var(--rt-panel-2); }
    .rt-frame .cr-live { width: max-content; height: auto; }
    .rt-tags { align-items: center; gap: 12px; }
    .rt-tags b { margin-right: auto; }
    .rt-side .rt-note, .rt-side [role=status] { font-size: 22px; }
    .rt-side [role=status] { margin-left: auto; }
    .rt-side button:disabled { cursor: default; }
    .rt-side button:disabled:not([aria-pressed=true]) { color: var(--rt-muted); }
    .rt-table { table-layout: fixed; }
    .rt-table th, .rt-table td { vertical-align: middle; padding: 10px 12px; }
    .rt-table th { text-transform: none; letter-spacing: normal; font: 600 24px/1.3 var(--sans); color: var(--rt-fg); }
    .rt-table th:first-child { width: 38%; }
    .rt-table td { font: 700 28px/1.3 var(--mono); }
    .rt-table small { display: block; font: 400 21px/1.4 var(--sans); color: var(--rt-muted); }
    .rt-table thead, .rt-table tbody tr:last-child { background: var(--rt-panel); }
    .track { height: 18px; background: var(--rt-line); margin-top: 8px; }
    .track i { display: block; height: 100%; background: var(--rt-green); transition: width .25s; }
    .rt-side a { align-self: start; }
    .parcel { display: none; }
    :scope[data-cr-reframe] .parcel { display: block; position: absolute; width: 240px; height: 240px; color: var(--rt-green); }
  `,
  build({ h, slide, town, table, button }) {
    const t = town({
      title: "Live town · separate illustration", delay: 0,
      flags: ["demo", "incident=ordinary"],
      hint: "Play → Layers → Episodes to trace a dependency. Shift+Esc returns to the study.",
    });
    t.resetButton.remove();
    const columns = pair.map(() => ({
      verdict: h("span"), recall: h("span"), minutes: h("span"),
      bar: h("i", { class: "cr-motion", "data-cr-chart-mark": "" }),
    }));
    const label = (name, detail) => h("span", {}, name, h("small", {}, detail));
    const results = table(["Same history", ...pair.map(run => run.arm)], [
      [label("Right release?", "Passive · no intervention"), ...columns.map(c => c.verdict)],
      [label("Causal links found", "Passive · edge recall"), ...columns.map(c => [
        c.recall, h("div", { class: "track cr-motion", "data-cr-chart-mark": "", "aria-hidden": "true" }, c.bar),
      ])],
      [label("Customer-minutes exposed", "Closed loop · can halt and repair"), ...columns.map(c => c.minutes)],
    ]);
    results.setAttribute("aria-label", "Investigator results by evidence policy");
    results.setAttribute("data-cr-chart", "edge-recall");
    const status = h("p", { role: "status" });
    const answer = h("p", { "aria-live": "polite" });
    const guesses = ["Yes", "No"].map(text => button(text, null, {
      onclick: () => guesses.forEach(b => b.setAttribute("aria-pressed", String(b.textContent === text))),
    }));
    const step = button("Step", null, { onclick: () => advance(false) });
    const play = button("Run", null, { class: "rt-btn rt-primary", onclick: () => advance(true) });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    let autoplay = false, loading;
    function clear() {
      loading = true;
      guesses.forEach(b => {
        b.disabled = false;
        b.setAttribute("aria-pressed", "false");
      });
      columns.forEach(c => {
        c.verdict.textContent = c.recall.textContent = c.minutes.textContent = "—";
        c.bar.style.width = "0%";
      });
      step.disabled = play.disabled = true;
      play.textContent = "Run";
      status.removeAttribute("title");
      status.textContent = "Starting both workers…";
      answer.textContent = "Trace the links first. Does finding more of them mean less time exposed?";
    }
    function restart(run) {
      autoplay = run;
      window.CracktroDeck.deck().go("com-blind-investigator", { restart: true });
    }
    function failed(error) {
      loading = false;
      step.disabled = play.disabled = true;
      status.title = error.message;
      status.textContent = "Worker error. Reset to retry.";
    }
    function controls(clock) {
      const done = clock.position.step === recipe.steps;
      step.disabled = clock.running || done;
      play.disabled = false;
      play.textContent = done ? "Rerun" : clock.running ? "Stop" : "Run";
    }
    async function advance(continuous) {
      const clock = out.sims.clock;
      if (clock.position.step === recipe.steps) return restart(true);
      guesses.forEach(b => { b.disabled = true; });
      step.disabled = play.disabled = true;
      try {
        if (clock.running) await clock.pause();
        else if (continuous) clock.start();
        else await clock.step();
        if (clock === out.sims.clock) controls(clock);
      } catch (error) {
        if (clock === out.sims.clock) failed(error);
      }
    }
    function show(batch, { step: round }) {
      status.textContent = `Worker rerun · seed ${seed} · round ${round}/${recipe.steps}`;
      if (!round) return;
      pair.forEach(({ arm }, index) => {
        const { attribution, falseAttribution, edgeRecall, customerMinutes } = batch[arm].state;
        const c = columns[index];
        c.verdict.textContent = attribution ? "Yes" : falseAttribution ? "No" : "No guess";
        c.recall.textContent = format({ value: 100 * edgeRecall, unit: "%", digits: 1 });
        c.bar.style.width = `${100 * edgeRecall}%`;
        c.minutes.textContent = format({ value: customerMinutes });
      });
      if (round === recipe.steps) {
        const { attribution, edgeRecall, customerMinutes } = batch[recipe.reference].state;
        const result = attribution && edgeRecall < 1 ? "Yes" : "No";
        const guess = guesses.find(b => b.getAttribute("aria-pressed") === "true");
        const exposure = batch.Complete.state.customerMinutes;
        const change = exposure === customerMinutes ? "the same" : exposure < customerMinutes ? "less" : "more";
        const verdict = !guess ? result : guess.textContent === result ? "Right" : "Not this time";
        answer.textContent = `${verdict}. With intervention, Complete saw ${change} exposure.`;
        controls(out.sims.clock);
      }
    }
    const out = slide({
      group: "communities", kicker: "The Blind Investigator · Synthetic study",
      title: "Knowing the release isn’t knowing the route",
      lede: "Audit only sees the audit log. Complete adds application and infrastructure records.",
      towns: [t],
      side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": "Your prediction" },
          h("b", {}, "Will Audit only name the release but miss a link?"), guesses),
        h("div", { class: "rt-tags" }, step, play, reset, status),
        results, answer,
        h("p", { class: "rt-note" }, "One customer exposed for one minute adds one customer-minute. Only the separate closed-loop run can stop delivery and order repairs."),
        h("p", { class: "rt-note" }, h("b", {}, "Recorded · 12 paired histories: "),
          "Complete gained 65 percentage points of causal edge recall over Audit only (95% interval: +43 to +87)."),
        h("a", { class: "rt-btn", href: "../studies.html?cityTime&arm=Complete&seed=6#blind-investigator", target: "_blank", rel: "noopener" },
          "Investigate the release yourself ↗"),
      ],
      enter() {
        clear();
        if (!window.CracktroDeck.reducedMotion() && !results.closest(".still, .motion-off")) {
          for (const track of results.querySelectorAll(".track")) {
            track.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0)" }], 1200);
          }
        }
      },
      extra: { remaining: () => loading || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0 },
      notes: `What: Two workers replay one synthetic release. The live town runs independently. The recorded study pairs 10 policies across 12 histories, with 95% paired bootstrap intervals from 1,000 draws.
Why: Complete minus Audit only gained 64.85 percentage points of passive edge recall (+43.05 to +86.72). Closed-loop exposure changed by −7,158 customer-minutes (−15,392 to 0), so the interval includes no change.
When: Predict first, then run all rounds. Costs, errors and subscriber timing are assumptions. Source: spec/experiments/2026-12-28-blind-investigator.json.`,
    });
    clear();
    out.el.append(window.CracktroDeck.preview(h("div", { class: "parcel", role: "img", "aria-label": "Dependency package" },
      window.CracktroDeck.aw.iconSvg("package", "currentColor")), "visual"));
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(pair.map(({ arm, model, config, seed }) => [arm, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(handles, _slide, clock) {
        loading = false;
        // Pause on delivery, even if a background tab defers the final paint.
        handles[recipe.reference].subscribe(snapshot => {
          if (snapshot.position.step === recipe.steps) clock.pause().catch(() => {});
        });
        clock.onFrame(show);
        controls(clock);
        if (autoplay) advance(true);
        autoplay = false;
      },
    });
  },
});
