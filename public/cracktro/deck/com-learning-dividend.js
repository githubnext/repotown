// Illustrative: the same synthetic workload, two learning policies, a separate town.
import recipe from "../studies/learning-dividend.json" with { type: "json" };
import { trials } from "../studies/study.js";

const seed = 7;
const arms = [recipe.reference, "Local enterprise"];
const runs = trials(recipe, new URL("../studies/learning-dividend.json", import.meta.url))
  .filter(run => run.seed === seed && arms.includes(run.arm));

window.CracktroDeck.slide({
  id: "com-learning-dividend", scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#116329, #7ee787);
      --rt-blue: light-dark(#0969da, #79c0ff); background: light-dark(#fff, transparent); }
    .cr-head .kicker, .cr-head .cr-lede { color: var(--rt-muted); }
    .rt-body { grid-template-columns: 930px 1fr; gap: 32px; }
    .rt-side { padding: 10px 18px; gap: 9px; background: var(--rt-panel-2); font-size: 23px; }
    .rt-tags { align-items: center; gap: 10px; }
    .rt-tags b, .rt-tags label { margin-right: auto; }
    .rt-side .rt-note, .clock { font-size: 21px; line-height: 1.3; }
    .rt-btn[aria-pressed=true] { color: var(--rt-panel-2); text-decoration: underline; }
    .rt-btn:disabled { cursor: default; }
    .rt-btn:disabled:not([aria-pressed=true]) { color: var(--rt-muted); background: var(--rt-panel); }
    .rt-table { table-layout: fixed; }
    .rt-table th, .rt-table td { padding: 5px 10px; vertical-align: middle; }
    .rt-table th { color: var(--rt-fg); font: 600 22px/1.25 var(--sans); text-transform: none; letter-spacing: normal; }
    .rt-table thead { background: var(--rt-panel); }
    .rt-table thead th:nth-child(2) { border-top: 5px solid var(--rt-blue); }
    .rt-table thead th:last-child { border-top: 5px solid var(--rt-accent); }
    .measure { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 10px;
      font: 600 23px/1.25 var(--mono); text-align: right; }
    .measure i { width: 110px; height: 13px; background: var(--rt-blue); transform-origin: left; }
    td:last-child i { background: var(--rt-accent); }
    @media (forced-colors: active) { .measure i { background: CanvasText !important; } }
    .trail { padding: 10px 14px; border-left: 5px solid var(--rt-accent); background: var(--rt-panel); }
    .rt-side a { align-self: start; }
    .handoff { display: none; }
    :scope[data-cr-reframe] .handoff { display: flex; align-items: center; position: absolute;
      gap: 28px; color: var(--rt-accent); font: 700 56px var(--sans); white-space: nowrap; }
    .handoff svg { width: 144px; height: 144px; }
  `,
  build({ h, slide, town, table, button }) {
    const t = town({
      title: "Live town · separate example", delay: 0,
      hint: "Play to inspect the proposed fix. Do the checks support reusing it? Shift+Esc returns here.",
      config: {
        data: { name: "demo/receipts", host: false,
          issues: [{ id: "failure", number: 1, title: "Release check fails after a runtime upgrade", state: "open" }],
          pulls: [{ id: "patch", number: 2, title: "Try the runtime fix from the Labels team", state: "open",
            body: "Labels pinned a compatible action. Does that version also work with our release workflow?",
            closes: "failure", checks: "pending", review: "pending" }] },
        game: { game: "town", seed }, view: { select: "patch" },
      },
    });
    t.resetButton.remove();
    const sims = Object.fromEntries(runs.map(({ arm, model, config }) => [arm, { model, config, seed }]));
    const rows = [
      ["Duplicate work (h)", "duplicateHours"], ["Learning effort (h)", "investment"],
      ["Validated uses", "validatedApplications"], ["Incorrect uses", "incorrect"],
      ["Cross-repo uses", "transfers"], ["Total cost ($)", "cost"],
    ].map(([label, key]) => ({ label, key, cells: arms.map(() => {
      const bar = h("i", { "aria-hidden": "true" }), text = h("span");
      return { bar, text, el: h("div", { class: "measure" }, bar, text) };
    }) }));
    const results = table(["Year to date", "No learning", "Enterprise"], rows.map(r => [r.label, ...r.cells.map(c => c.el)]));
    results.setAttribute("aria-label", "Matched Local workers with no learning and enterprise learning");
    const clock = h("span", { class: "clock" });
    const answer = h("p", { role: "status", "aria-live": "polite" });
    const recorded = h("p", { class: "rt-note", hidden: true },
      h("b", {}, "Recorded study · 4 pairs, no intervention. "),
      "Enterprise vs no learning: −58 duplicate hours (−86.1 to −35.7), +$30,086 cost (+$20,882 to +$35,948). Paired 95% bootstrap intervals.");
    const trail = h("p", { class: "rt-note trail" });
    const shock = h("select", { class: "rt-btn", "aria-label": "Month 7 intervention", onchange: () => restart(false) },
      Object.entries({ "": "No change", runtime: "Change runtime", departure: "Expert leaves", turnover: "Raise turnover",
        publish: "Publish a lesson", incorrect: "Share bad advice" }).map(([value, text]) => h("option", { value }, text)));
    const question = "Will sharing cut both duplicate hours and cost?";
    let prediction, running, pending, due;
    const guesses = ["Yes", "No"].map(text => button(text, null, { onclick() {
      prediction = text;
      for (const b of guesses) b.setAttribute("aria-pressed", String(b.textContent === text));
      run.disabled = step.disabled = pending;
      answer.textContent = "Step one month or run the year. Watch what teams spend on learning.";
    } }));
    const step = button("Step", null, { title: "Advance one fiscal month", onclick: () => advance(false) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick() {
      if (running) return stop("Stopped. Rerun repeats this comparison from the start.");
      if (!out.sims.clock) return restart(true);
      answer.textContent = "Running both policies on the same schedule…";
      advance(true);
    } });
    const reset = button("Reset", "reset", { onclick() { shock.value = ""; restart(false); } });
    function clear(play = false) {
      running = play;
      pending = run.disabled = step.disabled = true;
      run.textContent = "Run";
      clock.textContent = "Starting two workers…";
      if (!play) prediction = null;
      recorded.hidden = true;
      for (const b of guesses) {
        b.disabled = play;
        b.setAttribute("aria-pressed", String(b.textContent === prediction));
      }
      for (const { cells } of rows) for (const cell of cells) {
        cell.text.textContent = "—";
        cell.bar.style.transform = "scaleX(0)";
      }
      for (const { arm, config } of runs) {
        const sharing = arm !== recipe.reference;
        const sharedShock = ["runtime", "departure", "turnover"].includes(shock.value);
        sims[arm].config = { ...config, trace: sharing, evidenceMonth: recipe.steps,
          ...(shock.value && (sharing || sharedShock) && { intervention: shock.value, month: 7 }) };
      }
      trail.textContent = "At year end, trace a use back to its source. A published fix isn’t proof that it works elsewhere.";
      answer.textContent = play ? "Replaying the same year…" : "Choose a prediction to start. Each row has its own scale.";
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
      pending = running = false;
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
      for (const b of guesses) b.disabled = true;
      if (play) run.textContent = "Stop";
      group.step().catch(error => { if (group === out.sims.clock) failed(error); });
    }
    function show(batch, { step: month }) {
      pending = false;
      clock.textContent = `Worker rerun · seed ${seed} · month ${month}/${recipe.steps}`;
      run.disabled = !prediction;
      step.disabled = running || !prediction;
      if (!month) {
        if (running) advance(true);
        return;
      }
      const states = arms.map(arm => batch[arm].state);
      for (const { key, cells } of rows) {
        const max = Math.max(1, ...states.map(s => s[key]));
        cells.forEach(({ bar, text }, i) => {
          bar.style.transform = `scaleX(${states[i][key] / max})`;
          const value = states[i][key];
          text.textContent = window.CracktroMeasurements.format({ value, digits: key === "cost" || Number.isInteger(value) ? 0 : 2 });
        });
      }
      if (month === recipe.steps) {
        const [base, shared] = states;
        const result = shared.duplicateHours < base.duplicateHours && shared.cost < base.cost ? "Yes" : "No";
        const { events } = JSON.parse(shared.evidence);
        const uses = events.filter(e => e.type === "validated" || e.type === "contradicted");
        const use = uses.find(e => e.origin !== e.repo) ?? uses[0];
        trail.textContent = use ? `Week ${use.week} · Lesson ${use.lesson} · ${use.kind} v${use.version} · repo ${use.origin} → repo ${use.repo}: ${use.type}.`
          : "No validated or contradicted use was recorded. Check the learning effort and duplicate work.";
        recorded.hidden = false;
        const hours = shared.duplicateHours < base.duplicateHours ? "cut" : "didn’t cut";
        const cost = shared.cost < base.cost ? "cut" : "didn’t cut";
        stop(`${result === prediction ? "You called it." : "Not this time."} Sharing ${hours} duplicate hours and ${cost} cost.`);
      } else if (running) due = window.CracktroDeck.now() + 400;
      else answer.textContent = `Month ${month} complete. Step again or run to year end.`;
    }
    const out = slide({
      group: "communities", kicker: "The Learning Dividend · Synthetic study",
      title: "Can the next team skip the investigation?",
      lede: "100 new repos run their own workflows. Start fresh on each failure or share fixes?",
      towns: [t], side: [
        h("div", { class: "rt-tags", role: "group", "aria-label": question }, h("b", {}, question), guesses),
        h("div", { class: "rt-tags" }, h("label", {}, "Month 7 ", shock), clock),
        h("div", { class: "rt-tags" }, step, run, reset, h("span", { class: "rt-note" }, "Publishing changes only the sharing run.")),
        results, trail, answer, recorded,
        h("a", { class: "rt-btn", href: "../studies.html#learning-dividend", target: "_blank", rel: "noopener" },
          "Trace lessons and try other ownership models ↗"),
      ],
      enter() { shock.value = ""; clear(); },
      extra: {
        remaining: () => pending || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert ? 1 : 0,
        tick(time) { if (running && !pending && time >= due) advance(true); },
      },
      notes: `What: Predict whether sharing diagnoses lowers duplicate hours and total cost in a matched synthetic year.
Why: Sharing takes time. An apparently familiar failure can require a different fix.
When: Step or run the workers, inspect a lesson, then try changing the runtime. The town is a separate example.`,
    });
    clear();
    out.el.append(window.CracktroDeck.preview(h("div", { class: "handoff", role: "img",
      "aria-label": "One fix shared between two repositories" },
    window.CracktroDeck.aw.iconSvg("package", "currentColor"), "→ Same fix?"), "visual"));
    return window.CracktroSim.attach(out, { sims, sync: true, autostart: false, onError: failed,
      ready(_handles, _slide, group) { group.onFrame(show); } });
  },
});
