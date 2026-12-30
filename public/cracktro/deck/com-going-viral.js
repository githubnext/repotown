import recipe from "../studies/going-viral.json" with { type: "json" };
import { trials } from "../studies/study.js";

const seed = 7;
const pair = trials(recipe, new URL("../studies/going-viral.json", import.meta.url))
  .filter(run => run.seed === seed && [recipe.reference, "Tests"].includes(run.arm));

window.CracktroDeck.slide({
  id: "com-going-viral", scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#116329, #7ee787);
      background: light-dark(#fff, transparent); }
    .cr-head .kicker, .cr-head .cr-lede { color: var(--rt-muted); }
    .rt-body { grid-template-columns: 840px 1fr; gap: 32px; }
    .rt-side { padding: 8px; gap: 18px; font-size: 24px; }
    .rt-tags { align-items: center; gap: 12px; }
    .rt-tags b { margin-right: auto; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); text-decoration: underline; }
    .rt-btn:disabled { cursor: default; }
    .rt-btn:disabled:not([aria-pressed=true]) { color: var(--rt-muted); background: var(--rt-panel); }
    .rt-side .rt-note { font-size: 21px; }
    .rt-table th { font: 600 22px/1.3 var(--sans); text-transform: none; letter-spacing: normal; }
    .rt-table tbody th { color: var(--rt-fg); }
    .rt-table td { font: 600 26px/1.4 var(--mono); }
    .rt-table tr > * { vertical-align: middle; padding: 12px; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table tr > :is(:nth-child(2), :nth-child(3)) { background: var(--rt-panel); width: 22%; }
    .rt-table td:is(:nth-child(2), :nth-child(3))::after { content: ""; display: block; height: 8px;
      width: var(--share, 0%); background: var(--rt-accent); }
  `,
  build({ h, town, slide, table, button }) {
    const t = town({
      title: "Live town · separate example", delay: 0,
      hint: "Play to inspect the test workflow. What’s holding up the pull request? Shift+Esc returns here.",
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
    const results = table(headers, pair.map(({ arm }) => [arm, ...headers.slice(1).map(() => "—")]));
    results.setAttribute("aria-label", "Worker rerun: full-window uptime, distinct working features per week, escaped defects and testing hours by author and runner");
    window.CracktroDeck.preview(results, "visual");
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
      answer.textContent = play ? "Replaying both policies…" : "Pick a prediction to start.";
      for (const b of guesses) {
        b.disabled = play;
        b.setAttribute("aria-pressed", String(b.textContent === prediction));
      }
      for (const cell of results.querySelectorAll("td")) {
        cell.textContent = "—";
        cell.style.removeProperty("--share");
      }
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
      step.disabled = running || !prediction;
      run.disabled = !prediction;
      if (!week) {
        if (running) advance(true);
        return;
      }
      pair.forEach(({ arm }, i) => {
        const { state } = batch[arm], cells = results.tBodies[0].rows[i].cells;
        cells[1].textContent = `${(100 * state.uptime).toFixed(1)}%`;
        cells[2].textContent = state.featureVelocity.toFixed(2);
        cells[1].style.setProperty("--share", `${100 * state.uptime}%`);
        cells[2].style.setProperty("--share", `${100 * state.featureVelocity}%`);
        cells[3].textContent = state.escapes;
        cells[4].textContent = state.manualTestHours;
        cells[5].textContent = state.testRunnerHours;
      });
      function higher(metric) {
        const gap = batch.Tests.state[metric] - batch.Manual.state[metric];
        return gap > 0 ? "Tests" : gap < 0 ? "Manual" : "Tie";
      }
      const uptime = higher("uptime");
      const comparison = `Uptime: ${uptime}. Features/week: ${higher("featureVelocity")}.`;
      if (week === recipe.steps) {
        stop(`${comparison} ${prediction === uptime ? "You called the uptime result!" : `Your uptime pick: ${prediction}.`}`);
      } else {
        answer.textContent = comparison;
        if (running) due = window.CracktroDeck.now() + 250;
      }
    }
    const out = slide({
      group: "communities", kicker: "Going Viral · Synthetic study",
      title: "Can automated tests keep a viral app online?",
      lede: "Your app takes off. Both teams start by testing changes by hand. The Tests team adds GitHub Actions to check pull requests.",
      towns: [t], side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": question }, h("b", {}, question), guesses),
        h("div", { class: "rt-tags" }, step, run, reset, clock),
        results, answer,
        h("p", {}, "Uptime is the share of time online. Hours before launch count as offline. Features/week counts only distinct working features."),
        h("p", { class: "rt-note" }, "Manual checks use author hours. Actions tests use runner hours. An escape is a defect that reaches production. Only severe escapes cause outages."),
        h("p", { class: "rt-note" }, "This is one simulated launch, not a forecast."),
        h("div", { class: "rt-tags" },
          h("a", { class: "rt-btn", href: "../going-viral.html", target: "_blank", rel: "noopener" }, "Play Going Viral ↗"),
          h("a", { class: "rt-btn", href: "https://github.com/githubnext/repotown/blob/main/spec/empirical/going-viral.md",
            target: "_blank", rel: "noopener" }, "Study protocol ↗")),
      ],
      enter: () => clear(),
      extra: {
        remaining: () => pending || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0,
        tick(time) { if (running && !pending && time >= due) advance(true); },
      },
      notes: `What: Two workers replay the same synthetic launch. The town shows a separate pull request to add tests.
Why: A defect can reach production without causing an outage. Compare uptime and working features per week separately.
When: Predict uptime, step a week, then run to week 16. Compare escaped defects and the hours authors and runners spent testing.`,
    });
    clear();
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(pair.map(({ arm, model, config }) => [arm, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(_handles, _slide, group) { group.onFrame(show); },
    });
  },
});
