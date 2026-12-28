// Illustrative: the pool failure, release traffic and customer exposure are synthetic.
import recipe from "../studies/shared-build.json" with { type: "json" };
import { trials } from "../studies/study.js";

const seed = 6;
const runs = trials(recipe, new URL("../studies/shared-build.json", import.meta.url));
const pair = [recipe.reference, "Isolated"].map(name => runs.find(run => run.seed === seed && run.arm === name));
const { format } = window.CracktroMeasurements;

window.CracktroDeck.slide({
  id: "com-shared-build",
  scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-green: light-dark(#1a7f37, #3fb950);
      background: light-dark(#fff, transparent); }
    .rt-body { grid-template-columns: 960px 1fr; gap: 32px; }
    .rt-side { font-size: 25px; gap: 9px; padding: 16px 22px; border-radius: 18px; background: var(--rt-panel-2); }
    .rt-frame .cr-live { width: max-content; height: auto; }
    .rt-tags { align-items: center; gap: 12px; }
    .rt-tags b { margin-right: auto; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); }
    .rt-side .rt-note, .clock { font-size: 22px; }
    .clock { margin-left: auto; }
    .rt-side button:disabled { cursor: default; }
    .rt-side button:disabled:not([aria-pressed=true]) { color: var(--rt-muted); }
    .rt-table { table-layout: fixed; }
    .rt-table th, .rt-table td { vertical-align: middle; padding: 9px 12px; }
    .rt-table th { text-transform: none; letter-spacing: normal; font: 600 24px/1.3 var(--sans); color: var(--rt-fg); }
    .rt-table th:first-child { width: 38%; }
    .rt-table td { font: 700 28px/1.3 var(--mono); }
    .rt-table small { display: block; font: 400 21px/1.4 var(--sans); color: var(--rt-muted); }
    .rt-table thead, .rt-table tbody tr:nth-child(2) { background: var(--rt-panel); }
    .reach { display: flex; gap: 5px; margin-top: 6px; }
    .reach i { flex: 1; height: 18px; background: var(--rt-line); transition: background-color .25s; }
    .reach i.affected { background: light-dark(#bc4c00, #ffa657); }
    .rt-side a { align-self: start; }
    .check { display: none; }
    :scope[data-cr-reframe] .check { display: block; position: absolute; width: 240px; height: 240px; color: var(--rt-green); }
  `,
  build({ h, slide, town, table, button }) {
    const t = town({
      title: "Live town · separate example", delay: 0,
      hint: "Play to inspect the green build. What did it check? Shift+Esc returns to the study.",
      config: {
        data: {
          name: "demo/parcel-tracker", host: false,
          pulls: [{ id: "eta", number: 1, title: "Show delivery windows", checks: "success" }],
          runs: [{ id: "build", name: "Build tracker", for: "eta", status: "success", workflow: {
            on: ["pull_request"], jobs: ["build", "test"].map(id => ({ id, steps: [id] })),
          } }],
        },
        game: { game: "town", seed: "parcel-tracker" },
        view: { select: "build" },
      },
    });
    t.resetButton.remove();
    const columns = pair.map(() => ({
      count: h("span"), exposure: h("span"), queue: h("span"),
      marks: Array.from({ length: 6 }, () => h("i", { class: "cr-motion", "data-cr-chart-mark": "" })),
    }));
    const label = (name, detail) => h("span", {}, name, h("small", {}, detail));
    const results = table(["Six runners", label("Shared", "One persistent pool"), label("Isolated", "One pool per repo")], [
      [label("Affected repositories", "One or more bad builds"), ...columns.map(c => [
        c.count, h("div", { class: "reach", "aria-hidden": "true" }, c.marks),
      ])],
      [label("Customer-minutes", "On compromised releases"), ...columns.map(c => c.exposure)],
      [label("Queue minutes", "Total wait for jobs that started"), ...columns.map(c => c.queue)],
    ]);
    results.setAttribute("aria-label", "Build integrity and waiting time by runner pool policy");
    results.setAttribute("data-cr-chart", "affected-repositories");
    const progress = h("p", { class: "clock", role: "status", "aria-live": "off" });
    const answer = h("p", { "aria-live": "polite", "aria-atomic": "true" });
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
        c.count.textContent = c.exposure.textContent = c.queue.textContent = "—";
        c.marks.forEach(mark => mark.classList.remove("affected"));
      });
      step.disabled = play.disabled = true;
      play.textContent = "Run";
      progress.textContent = "Starting both workers…";
      answer.removeAttribute("title");
      answer.textContent = "Count affected repositories, then compare customer exposure.";
    }
    function restart(run) {
      autoplay = run;
      window.CracktroDeck.deck().go("com-shared-build", { restart: true });
    }
    function failed(error) {
      loading = autoplay = false;
      step.disabled = play.disabled = true;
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
    function show(batch, { step: hour }) {
      progress.textContent = `Worker rerun · seed ${seed} · hour ${hour}/${recipe.steps}`;
      if (!hour) return;
      pair.forEach(({ arm }, index) => {
        const { repositories, customerMinutes, queueMinutes } = batch[arm].state;
        const c = columns[index];
        c.count.textContent = `${repositories} of ${c.marks.length}`;
        c.marks.forEach((mark, i) => mark.classList.toggle("affected", i < repositories));
        c.exposure.textContent = format({ value: customerMinutes });
        c.queue.textContent = format({ value: queueMinutes });
      });
      if (hour === recipe.steps) {
        const difference = batch.Shared.state.repositories - batch.Isolated.state.repositories;
        const guess = guesses.find(b => b.getAttribute("aria-pressed") === "true");
        const right = guess?.textContent === (difference > 0 ? "Yes" : "No");
        const verdict = !guess ? "" : right ? "Right. " : "Not this time. ";
        answer.textContent = verdict + (difference === 0 ? "Both setups affected the same number of repositories."
          : `Shared affected ${Math.abs(difference)} ${difference > 0 ? "more" : "fewer"} ${Math.abs(difference) === 1 ? "repository" : "repositories"}.`);
        controls(out.sims.clock);
      }
    }
    const out = slide({
      group: "communities", kicker: "The Shared Build · Synthetic study",
      title: "Green checks don’t guarantee a clean build",
      lede: "Six unrelated services. Two organizations. One faulty runner pool.",
      towns: [t],
      side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": "Your prediction" },
          h("b", {}, "Will Shared affect more repositories than Isolated?"), guesses),
        h("div", { class: "rt-tags" }, step, play, reset, progress),
        results, answer,
        h("p", { class: "rt-note" }, "Both share caches and selectively contain suspect builds. One customer exposed for one minute adds one customer-minute."),
        h("p", { class: "rt-note" }, "Recorded · 8 paired enterprises: isolation spared 4.88 repositories on average (95% paired interval: 4.63 to 5)."),
        h("a", { class: "rt-btn", href: "../studies.html?cityTime&arm=Shared&seed=6#shared-build", target: "_blank", rel: "noopener" },
          "Trace the builds in the study ↗"),
      ],
      enter() {
        clear();
        if (window.CracktroDeck.reducedMotion() || results.closest(".still, .motion-off")) return;
        for (const { marks } of columns) marks.forEach((mark, i) =>
          mark.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
            { duration: 600, delay: 90 * i, fill: "backwards" }));
      },
      extra: { remaining: () => loading || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0 },
      notes: `What: Two synchronized workers use six runners, shared caches and the same selective containment policy. The live town illustrates a successful workflow separately.
Why: A passing check does not prove the artifact matches the reviewed code. Isolated minus Shared affected −4.875 repositories (95% paired bootstrap: −5 to −4.625, 1,000 draws). Source: spec/experiments/2026-12-28-shared-build.json.
When: Predict first. Step an hour or run all 14. Compare affected repositories, customer exposure and the total wait of jobs that started. Seed 6 is synthetic, not a production estimate.`,
    });
    clear();
    out.el.append(window.CracktroDeck.preview(h("div", { class: "check", role: "img", "aria-label": "Passing check" },
      window.CracktroDeck.aw.iconSvg("check", "currentColor")), "visual"));
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(pair.map(({ arm, model, config, seed }) => [arm, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(handles, _slide, clock) {
        loading = false;
        // Stop at the cutoff even when a background tab delays the final paint.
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
