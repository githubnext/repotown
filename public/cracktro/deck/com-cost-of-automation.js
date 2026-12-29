// Illustrative: two synthetic policies share a workload. The review town runs separately.
import recipe from "../studies/cost-of-automation.json" with { type: "json" };
import { trials } from "../studies/study.js";
import { reviewTown } from "../studies/review-town.js";

const seed = 41;
const arms = ["Local", "Evidence"];
const runs = trials(recipe, new URL("../studies/cost-of-automation.json", import.meta.url));
const pair = runs.filter(run => run.seed === seed && arms.includes(run.arm));

window.CracktroDeck.slide({
  id: "com-cost-of-automation",
  scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-green: light-dark(#1a7f37, #3fb950);
      background: light-dark(#fff, transparent); }
    .rt-body { grid-template-columns: 880px 1fr; gap: 32px; }
    .rt-side { gap: 12px; padding: 14px 18px; font-size: 24px; border-radius: 18px; background: var(--rt-panel-2); }
    .rt-frame .cr-live { width: max-content; height: auto; }
    .rt-tags { align-items: center; gap: 10px; }
    .rt-tags b { margin-right: auto; }
    .rt-side .rt-note, .clock { font-size: 21px; }
    .clock { margin-left: auto; }
    .rt-side button:disabled { cursor: default; }
    .rt-side button:disabled:not([aria-pressed=true]) { color: var(--rt-muted); }
    .rt-side button[aria-pressed=true] { color: var(--rt-panel-2); background: var(--rt-green);
      border-color: var(--rt-green); text-decoration: underline; text-underline-offset: 4px; }
    .rt-table { table-layout: fixed; }
    .rt-table tr > * { vertical-align: middle; padding: 8px 14px; }
    .rt-table th { text-transform: none; letter-spacing: normal; font: 600 24px/1.25 var(--sans); color: var(--rt-fg); }
    .rt-table th:first-child { width: 42%; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table td { font: 600 26px/1.25 var(--mono); }
    .rt-table thead, .rt-table tbody tr:last-child { background: var(--rt-panel); }
    .proposal { display: none; }
    :scope[data-cr-reframe] .proposal { display: block; position: absolute; width: 240px; height: 240px; color: var(--rt-green); }
  `,
  build({ h, slide, town, table, button }) {
    const t = town({
      title: "Live town · Two reviewers, eight proposals", delay: 0,
      config: reviewTown(seed, 1, { staff: 2, demand: 8 }),
      hint: "Play to inspect a Copilot pull request. This town has its own clock. Shift+Esc returns to the study.",
    });
    t.resetButton.remove();
    const fields = [
      ["selected", "Repository selections"],
      ["proposals", "AI proposals"],
      ["reviewQueue", "Waiting for review"],
      ["humanMerges", "Human PRs merged"],
      ["credits", "AI Credits spent"],
      ["value", "Value delivered"],
    ];
    const results = table(["Worker rerun", "Local", "Repo Assist (Evidence)"],
      fields.map(([, label]) => [label, "—", "—"]));
    results.setAttribute("aria-label", "Local automation and centralized Repo Assist on the same workload");
    const clockLabel = h("span", { class: "clock", "aria-live": "off" });
    const answer = h("p", { role: "status" });
    const guesses = ["Local", "Repo Assist", "Tie"].map(label => button(label, null, {
      onclick: () => guesses.forEach(b => b.setAttribute("aria-pressed", String(b.textContent === label))),
    }));
    const step = button("Step", null, { title: "Advance both workers by six hours", onclick: () => advance(false) });
    const play = button("Run", null, { class: "rt-btn rt-primary", onclick: () => advance(true) });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    let rerun = false, autoplay, loading;

    function clear() {
      autoplay = rerun;
      rerun = false;
      loading = true;
      step.disabled = play.disabled = true;
      play.textContent = "Run";
      clockLabel.textContent = "Starting both workers…";
      answer.textContent = "Who reviews those proposals? Watch the queue and how many human changes land.";
      answer.removeAttribute("title");
      guesses.forEach(b => {
        b.disabled = false;
        b.setAttribute("aria-pressed", "false");
      });
      for (const cell of results.querySelectorAll("td")) cell.textContent = "—";
    }
    function restart(run) {
      rerun = run;
      window.CracktroDeck.deck().go("com-cost-of-automation", { restart: true });
    }
    function failed(error) {
      loading = autoplay = false;
      step.disabled = play.disabled = true;
      for (const cell of results.querySelectorAll("td")) cell.textContent = "—";
      clockLabel.textContent = "Comparison unavailable";
      answer.title = error.message;
      answer.textContent = "Worker error. Reset to retry.";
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
    function show(batch, { step: tick }) {
      const { hour } = batch.Local.state;
      const phase = hour < 12 ? "Warm-up" : hour < 72 ? "Automation" : "Recovery";
      clockLabel.textContent = `Seed ${seed} · Step ${tick}/${recipe.steps} · ${hour} h · ${phase}`;
      if (!tick) return;
      fields.forEach(([key], row) => arms.forEach((arm, column) => {
        const cell = results.tBodies[0].rows[row].cells[column + 1];
        cell.textContent = window.CracktroMeasurements.format({ value: batch[arm].state[key] });
      }));
      if (tick === recipe.steps) {
        const local = batch.Local.state.value, central = batch.Evidence.state.value;
        const winner = local === central ? "Tie" : local > central ? "Local" : "Repo Assist";
        const guess = guesses.find(b => b.getAttribute("aria-pressed") === "true");
        const verdict = !guess ? "" : guess.textContent === winner ? "You called it. " : "Not this time. ";
        answer.textContent = verdict + (winner === "Tie" ? "Both delivered the same value." : `${winner} delivered more value.`)
          + " What happened to human PRs?";
        controls(out.sims.clock);
      }
    }
    const out = slide({
      group: "communities", kicker: "The Cost of Automation · Synthetic study",
      title: "Who should pick the next task?",
      lede: "Repo Assist chooses across repositories. Local automation chooses within each one. Both get the same AI Credits and runners.",
      towns: [t],
      side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": "Your prediction" },
          h("b", {}, "Who delivers more value by hour 96?"), guesses),
        h("div", { class: "rt-tags" }, step, play, reset, clockLabel),
        results, answer,
        h("p", { class: "rt-note" }, "Step advances six hours. Automation runs from hour 12 to 72, then the team has 24 hours to catch up. One synthetic run can’t tell us which policy is better in general."),
        h("div", { class: "rt-tags" },
          h("a", { class: "rt-btn", href: "../studies.html#cost-of-automation", target: "_blank", rel: "noopener" }, "Open in Studies ↗"),
          h("a", { class: "rt-btn", href: "https://github.com/githubnext/repotown/blob/main/spec/empirical/cost-of-automation.md",
            target: "_blank", rel: "noopener" }, "Study design ↗")),
      ],
      enter: clear,
      extra: { remaining: () => loading || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0 },
      notes: `What: Compare Local with Evidence, a central Repo Assist policy, on synthetic seed 41. The live review town illustrates the mechanism separately.
Why: AI proposals compete with human work for review. Compare delivered value with the queue, human merges and credits spent, not just proposal counts.
When: Predict the outcome, then step six hours or run through recovery. This is one illustration, not a study estimate or a claim about GitHub.`,
    });
    clear();
    out.el.append(window.CracktroDeck.preview(h("div", { class: "proposal", role: "img", "aria-label": "Pull request" },
      window.CracktroDeck.aw.iconSvg("pr", "currentColor")), "visual"));
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(pair.map(({ arm, model, config, seed }) => [arm, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(handles, _slide, clock) {
        loading = false;
        // Enforce the cutoff even if a background tab defers painting the final frame.
        handles.Local.subscribe(snapshot => {
          if (snapshot.position.step === recipe.steps) clock.pause().catch(error => {
            if (clock === out.sims.clock) failed(error);
          });
        });
        clock.onFrame(show);
        controls(clock);
        if (autoplay) advance(true);
        autoplay = false;
      },
    });
  },
});
