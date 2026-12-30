import recipe from "../studies/going-viral.json" with { type: "json" };
import { trials } from "../studies/study.js";
import games from "../../engine/modules/gameplay.contributes.json" with { type: "json" };

const seed = 7;
const { quality } = games.contributes.find(c => c.id === "going-viral").game.scenario;
const pair = trials(recipe, new URL("../studies/going-viral.json", import.meta.url))
  .filter(run => run.seed === seed && [recipe.reference, "Tests"].includes(run.arm));

window.CracktroDeck.slide({
  id: "com-going-viral", scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#116329, #7ee787);
      background: var(--rt-panel-2); }
    .cr-head .kicker, .cr-head .cr-lede { color: var(--rt-muted); }
    .rt-body { grid-template-columns: 840px 1fr; gap: 32px; }
    .rt-side { padding: 8px; gap: 10px; font-size: 24px; background: var(--rt-panel-2); }
    .rt-tags { align-items: center; gap: 12px; }
    .rt-tags b { margin-right: auto; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); text-decoration: underline; }
    .rt-btn:disabled { cursor: default; }
    .rt-btn:disabled:not([aria-pressed=true]) { color: var(--rt-muted); background: var(--rt-panel); }
    .rt-side .rt-note { font-size: 21px; }
    .rt-table th { font: 600 22px/1.3 var(--sans); text-transform: none; letter-spacing: normal; }
    .rt-table tbody th { color: var(--rt-fg); }
    .rt-table td { font: 600 26px/1.4 var(--mono); }
    .rt-table tr > * { vertical-align: middle; padding: 7px 9px; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table tr > :is(:nth-child(2), :nth-child(3)) { background: var(--rt-panel); width: 22%; }
    .assumptions { display: grid; gap: 12px; padding: 16px; background: var(--rt-panel); }
    .assumptions > div { display: grid; grid-template-columns: 7em 1fr 4ch; gap: 14px; align-items: center; }
    .assumptions strong { font-family: var(--mono); text-align: right; }
    .comparison.measured .assumptions, .comparison:not(.measured) .rt-table { display: none; }
    :scope[data-cr-reframe] .comparison .assumptions { display: grid; position: absolute; width: 440px;
      gap: 30px; padding: 24px; font: 700 38px/1.2 var(--sans); }
    :scope[data-cr-reframe] .assumptions > div { grid-template-columns: 1fr auto; }
    :scope[data-cr-reframe] .assumptions .track { grid-area: 2 / 1 / 3 / 3; height: 26px; }
    .track { display: block; height: 12px; background: var(--rt-line); }
    .track i, .timeline i { display: block; height: 100%; background: var(--rt-accent);
      transform-origin: left; transform: scaleX(0); transition: transform .24s ease-out; }
    .assumptions i { width: var(--chance); transform: none; }
    .timeline { position: relative; display: flex; justify-content: space-between; padding-top: 22px;
      font: 600 20px/1.3 var(--sans); color: var(--rt-muted); }
    .timeline::before, .timeline i { position: absolute; inset: 7px 0 auto; height: 10px; }
    .timeline::before { content: ""; background: var(--rt-line); }
    .window { position: absolute; inset: 0 auto auto 0; width: var(--checkpoint); height: 6px;
      box-sizing: border-box; border: 2px solid currentColor; border-bottom: 0; }
    .timeline b { position: absolute; left: var(--checkpoint); transform: translateX(-50%); }
    .timeline b::before { content: ""; position: absolute; left: 50%; top: -17px; height: 14px;
      border-left: 4px solid var(--rt-fg); }
    :scope.active :is(.window, .assumptions i) { animation: reveal .65s ease-out; }
    @keyframes reveal { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
    @media (forced-colors: active) { .track i, .timeline i { background: CanvasText; } }
  `,
  build({ h, town, slide, table, button }) {
    const t = town({
      title: "Live town · separate example", delay: 0,
      hint: "What’s holding up the PR? Play to inspect. Shift+Esc returns here.",
      config: {
        data: { name: "studio/parcel", host: false,
          issues: [{ id: "defects", number: 1, title: "Catch defects before deployment", state: "open" }],
          pulls: [{ id: "tests", number: 2, title: "Test pull requests with Actions",
            closes: "defects", state: "open", checks: "success", review: "pending" }] },
        game: { game: "town", seed }, view: { select: "tests" },
      },
    });
    t.resetButton.remove();
    const headers = ["Team", "Uptime", "Features/week", "Escapes", "Author h", "Runner h"];
    const mark = { class: "cr-motion", "data-cr-chart-mark": "", "aria-hidden": "true" };
    const track = () => h("div", { class: "track" }, h("i", mark));
    const detection = (label, chance) => h("div", { "--chance": `${chance}%` },
      label, track(), h("strong", {}, `${chance}%`));
    const assumptions = window.CracktroDeck.preview(h("div", { class: "assumptions", role: "img",
      "aria-label": `Assumed chance to catch a PR defect: manual ${quality.manualDetection}%, active tests ${quality.testDetection}%` },
      h("b", {}, "Assumed chance to catch a PR defect"),
      detection("Manual", quality.manualDetection), detection("Tests (active)", quality.testDetection)), "visual");
    const results = table(headers, pair.map(({ arm }) => [arm, ...headers.slice(1).map((_, i) =>
      [h("span", {}, "—"), i < 2 ? track() : null])]));
    results.setAttribute("aria-label", "Worker rerun: full-window uptime, distinct working features per week, escaped defects and pull request testing hours by author and runner");
    const chart = h("div", { class: "comparison", "data-cr-chart": "going-viral" }, assumptions, results);
    const elapsed = h("i", mark);
    const timeline = h("div", { class: "timeline", role: "img",
      "data-cr-chart": "study-window", "aria-label": `Week 16 checkpoint in a ${recipe.steps}-week launch` },
      h("span", { ...mark, class: "window cr-motion" }), elapsed,
      h("span", {}, "Start"), h("b", {}, "Week 16"), h("span", {}, `Week ${recipe.steps}`));
    timeline.style.setProperty("--checkpoint", `${100 * 16 / recipe.steps}%`);
    const checkpoint = h("p", { class: "rt-note checkpoint" });
    const percent = value => `${(100 * value).toFixed(2)}%`;
    const clock = h("span", { class: "rt-note clock" });
    const answer = h("p", { role: "status" });
    const question = `Who has higher uptime at week ${recipe.steps}?`;
    let prediction, pending, running, due;
    const guesses = [...pair.map(({ arm }) => arm), "Tie"].map(choice => button(choice, null, { onclick() {
      prediction = choice;
      for (const b of guesses) b.setAttribute("aria-pressed", String(b.textContent === choice));
      step.disabled = run.disabled = pending;
      answer.textContent = "Step one week or run to the end. Watch for defects that slip through.";
    } }));
    const step = button("Step", null, { title: "Advance one week", onclick: () => advance(false) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick() {
      if (running) return stop("Stopped. Rerun starts both policies from week one.");
      if (!out.sims.clock) return restart(true);
      advance(true);
    } });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    function clear(play = false) {
      if (!play) prediction = null;
      running = play;
      pending = step.disabled = run.disabled = true;
      run.textContent = "Run";
      clock.textContent = "Starting workers…";
      elapsed.style.transform = "scaleX(0)";
      checkpoint.textContent = "Week 16 checkpoint · Both teams get the same requests, sizes and owners.";
      answer.textContent = play ? "Replaying both policies…" : "Pick a prediction to start.";
      for (const b of guesses) {
        b.disabled = play;
        b.setAttribute("aria-pressed", String(b.textContent === prediction));
      }
      chart.classList.remove("measured");
      for (const label of results.querySelectorAll("td span")) label.textContent = "—";
      for (const mark of results.querySelectorAll("td i")) mark.style.transform = "scaleX(0)";
    }
    function restart(play) {
      clear(play);
      t.reset();
      out.sims.open().catch(() => {}); // The group reports initialization errors through onError.
    }
    function failed(error) {
      pending = running = false;
      step.disabled = run.disabled = true;
      for (const b of guesses) b.disabled = true;
      clock.textContent = "Worker error";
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
      const group = out.sims.clock;
      running = play;
      pending = step.disabled = true;
      run.disabled = !play;
      if (play) run.textContent = "Stop";
      for (const b of guesses) b.disabled = true;
      group.step().catch(error => { if (group === out.sims.clock) failed(error); });
    }
    function show(batch, { step: week }) {
      pending = false;
      clock.textContent = `Worker rerun · seed ${seed} · week ${week}/${recipe.steps}`;
      elapsed.style.transform = `scaleX(${week / recipe.steps})`;
      step.disabled = running || !prediction;
      run.disabled = !prediction;
      if (!week) {
        if (running) advance(true);
        return;
      }
      chart.classList.add("measured");
      const velocityScale = Math.max(1, ...pair.map(({ arm }) => batch[arm].state.featureVelocity));
      pair.forEach(({ arm }, i) => {
        const { state } = batch[arm], cells = results.tBodies[0].rows[i].cells;
        const values = [percent(state.uptime), state.featureVelocity.toFixed(2), state.escapes, state.manualTestHours, state.testRunnerHours];
        values.forEach((value, col) => { cells[col + 1].querySelector("span").textContent = value; });
        cells[1].querySelector("i").style.transform = `scaleX(${state.uptime})`;
        cells[2].querySelector("i").style.transform = `scaleX(${state.featureVelocity / velocityScale})`;
      });
      if (week >= 16) checkpoint.textContent = "Week 16 · " + pair.map(({ arm }) => {
        const { week16Uptime, week16FeatureVelocity } = batch[arm].state;
        return `${arm}: ${percent(week16Uptime)}, ${week16FeatureVelocity.toFixed(2)} features/week`;
      }).join(" · ");
      function higher(metric) {
        const gap = batch.Tests.state[metric] - batch.Manual.state[metric];
        return gap > 0 ? "Tests" : gap < 0 ? "Manual" : "Tie";
      }
      const uptime = higher("uptime");
      const comparison = `Uptime: ${uptime}. Features/week: ${higher("featureVelocity")}.`;
      if (week === recipe.steps) {
        stop(!prediction ? comparison : `${comparison} ${prediction === uptime ? "You called the uptime result!" : `Your uptime pick: ${prediction}.`}`);
      } else {
        answer.textContent = comparison;
        if (running) due = window.CracktroDeck.now() + (week === 16 ? 1500 : 120);
      }
    }
    const out = slide({
      group: "communities", kicker: "Going Viral · One synthetic launch, not a forecast",
      title: "Can automated tests keep a viral app online?",
      lede: "Two developers, one changing workload. Compare manual PR checks with GitHub Actions over a year.",
      towns: [t], side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": question }, h("b", {}, question), guesses),
        h("div", { class: "rt-tags" }, step, run, reset, clock),
        timeline, chart, checkpoint, answer,
        h("p", {}, "Time before launch lowers uptime. Features/week counts distinct working features, not fixes or redeployments."),
        h("p", { class: "rt-note" }, "Manual PR checks cost author hours; Actions tests cost runner hours. A failed main check blocks feature work until a new repair PR passes. Escapes are defects that reach production."),
        h("div", { class: "rt-tags" },
          h("a", { class: "rt-btn", href: "../going-viral.html", target: "_blank", rel: "noopener" }, "Play Going Viral ↗"),
          h("a", { class: "rt-btn", href: "https://github.com/githubnext/repotown/blob/main/spec/empirical/going-viral.md",
            target: "_blank", rel: "noopener" }, "Study protocol ↗")),
      ],
      enter: () => clear(),
      extra: {
        remaining: () => pending || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0,
        tick(time) { if (running && !pending && time >= due) advance(true); },
        async still() {
          clear();
          await out.sims.open();
          const group = out.sims.clock;
          if (!group) return;
          await group.seek(recipe.steps);
          if (group === out.sims.clock) {
            const batch = Object.fromEntries(pair.map(({ arm }) => [arm, out.sims.sims[arm].latest()]));
            show(batch, group.position);
          }
        },
      },
      notes: `What: Two workers replay the same synthetic year with two developers. The town shows a separate pull request to add tests.
Why: A defect can reach production without causing an outage. Compare uptime and working features per week separately.
When: Predict uptime, step a week, then run to week 52. Compare the week 16 checkpoint with year end, including escaped defects and testing effort.`,
    });
    clear();
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(pair.map(({ arm, model, config }) => [arm, { model, config, seed, timeout: 30000 }])),
      sync: true, autostart: false, onError: failed,
      ready(_handles, _slide, group) { group.onFrame(show); },
    });
  },
});
