import recipe from "../studies/going-viral.json" with { type: "json" };
import { trials } from "../studies/study.js";

const seed = 7;
const pair = trials(recipe, new URL("../studies/going-viral.json", import.meta.url))
  .filter(run => run.seed === seed && [recipe.reference, "Selective"].includes(run.arm));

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
    .rt-table tr > :last-child { background: var(--rt-panel); width: 22%; }
    .rt-table td:last-child::after { content: ""; display: block; height: 8px;
      width: var(--share, 0%); background: var(--rt-accent); }
  `,
  build({ h, town, slide, table, button }) {
    const t = town({
      title: "Live town · separate example", delay: 0,
      hint: "Play to inspect the support workflow. What’s holding up the pull request? Shift+Esc returns here.",
      config: {
        data: { name: "studio/parcel", host: false,
          issues: [{ id: "support", number: 1, title: "Route support requests as they arrive", state: "open" }],
          pulls: [{ id: "route", number: 2, title: "Route support with Actions",
            closes: "support", state: "open", checks: "success", review: "pending" }] },
        game: { game: "town", seed }, view: { select: "route" },
      },
    });
    t.resetButton.remove();
    const metrics = ["product", "outstanding", "maintenanceHours", "score"];
    const results = table(["Policy", "Shipped", "Open duties", "Upkeep (h)", "Score"],
      pair.map(({ arm }) => [arm, ...metrics.map(() => "—")]));
    results.setAttribute("aria-label", "Worker rerun: product changes shipped, open duties, workflow upkeep hours and game points");
    window.CracktroDeck.preview(results, "visual");
    const clock = h("span", { class: "rt-note clock" });
    const answer = h("p", { role: "status" });
    const recorded = h("p", { class: "rt-note", hidden: true },
      h("b", {}, "Recorded study · 6 matched synthetic seeds. "),
      "At week 16, Selective minus Manual averaged −63.67 points (paired 95% bootstrap interval: −93.17 to −33.82).");
    const question = `Who scores higher by week ${recipe.steps}?`;
    let prediction, pending, running, due;
    const guesses = pair.map(({ arm }) => button(arm, null, { onclick() {
      prediction = arm;
      for (const b of guesses) b.setAttribute("aria-pressed", String(b.textContent === arm));
      step.disabled = run.disabled = pending;
      answer.textContent = "Step one week or run to the end. Watch how much time goes into upkeep.";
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
      pending = step.disabled = run.disabled = recorded.hidden = true;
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
      const max = Math.max(1, batch.Manual.state.score, batch.Selective.state.score);
      pair.forEach(({ arm }, i) => {
        const { state } = batch[arm], cells = results.tBodies[0].rows[i].cells;
        metrics.forEach((key, j) => { cells[j + 1].textContent = state[key]; });
        cells[metrics.length].style.setProperty("--share", `${100 * state.score / max}%`);
      });
      const gap = batch.Selective.state.score - batch.Manual.state.score;
      const leader = gap > 0 ? "Selective" : "Manual";
      const points = Math.abs(gap);
      const comparison = gap ? `${leader} leads by ${points} point${points === 1 ? "" : "s"}.` : "The scores are tied.";
      if (week === recipe.steps) {
        recorded.hidden = false;
        stop(`${comparison} ${gap && prediction === leader ? "You called it!" : `You picked ${prediction}.`}`);
      } else {
        answer.textContent = comparison;
        if (running) due = window.CracktroDeck.now() + 250;
      }
    }
    const out = slide({
      group: "communities", kicker: "Going Viral · Synthetic study",
      title: "Can automation keep up with a viral launch?",
      lede: "Your app takes off. Manual handles recurring work by hand. Selective builds workflows when it expects to save time.",
      towns: [t], side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": question }, h("b", {}, question), guesses),
        h("div", { class: "rt-tags" }, step, run, reset, clock),
        results, answer,
        h("p", {}, "Ship a product change for 10 points. You also earn points for completing duties and lose them for open duties and maintenance debt."),
        recorded,
        h("p", { class: "rt-note" }, "Game points don’t measure human enjoyment or real team performance."),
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
      notes: `What: Two workers replay one of six matched synthetic seeds. The town shows a separate workflow proposal.
Why: Building and repairing workflows competes with shipping product changes as support demand grows.
When: Predict a winner, step a week, then run to week 16 and compare this pair with the recorded study.`,
    });
    clear();
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(pair.map(({ arm, model, config }) => [arm, { model, config, seed }])),
      sync: true, autostart: false, onError: failed,
      ready(_handles, _slide, group) { group.onFrame(show); },
    });
  },
});
