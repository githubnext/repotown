// Illustrative design review. Only the shared study worker supplies evidence and outcomes.
import { advance, trials } from "../studies/study.js";
import { endlessTown } from "../studies/endless-town.js";
import recipe from "../studies/endless-pull-request.json" with { type: "json" };

const runs = trials(recipe, new URL("../studies/endless-pull-request.json", import.meta.url));
const base = runs.find(run => run.arm === "Maintainer");
const { seed, steps } = base;
const designs = {
  direct: ["Direct", "Change the public ID format."],
  adapter: ["Adapter", "Support both formats."],
  encapsulate: ["Encapsulate", "Hide the format behind an interface."],
};
const format = value => window.CracktroMeasurements.format({ value, digits: Number.isInteger(value) ? 0 : 2 });

window.CracktroDeck.slide({
  id: "com-endless-pull-request",
  scope: true,
  css: `
    :scope { gap: 20px; }
    .cr-head { gap: 12px; }
    .cr-head h2 { font: 700 60px/1.08 var(--display); letter-spacing: normal; }
    .cr-head .cr-lede { font-size: 28px; line-height: 1.25; max-width: 1680px; }
    .rt-body { grid-template-columns: 910px minmax(0, 1fr); gap: 28px; }
    .rt-side { gap: 15px; padding: 7px; font: 400 23px/1.3 var(--sans); overflow: auto; background: var(--rt-panel-2); }
    .rt-frame .cr-interactive-frame-activate.cr-live { width: max-content; height: auto; }
    .rt-side button:disabled { color: var(--rt-muted); cursor: default; border-color: var(--rt-line); }
    .rt-side button[aria-pressed=true] { background: var(--rt-panel); color: var(--rt-fg);
      border-color: var(--rt-green); box-shadow: inset 0 -5px var(--rt-green); }
    .thread { background: var(--rt-panel); border: 2px solid var(--rt-line); border-radius: 16px; }
    .thread > * { padding: 14px 18px; }
    .objection { border-left: 7px solid var(--rt-orange); border-top-left-radius: 14px; text-wrap: balance; }
    .probe, .decision, .rt-tags { display: flex; gap: 16px; align-items: center; }
    .probe { font-size: 21px; min-height: 56px; border-top: 2px solid var(--rt-line); }
    .fork { width: 100%; height: 56px; display: block; }
    .fork g { fill: var(--rt-panel-2); stroke: var(--rt-muted); stroke-width: 4; }
    .fork g.chosen { stroke: var(--rt-green); stroke-width: 7; }
    .fork path { fill: none; }
    .choices { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
    .choices button { display: grid; align-content: start; justify-items: center; font: 400 21px/1.2 var(--sans);
      padding: 12px; white-space: normal; min-height: 153px; }
    .choices small { font: 600 19px/1.2 var(--mono); }
    .choices strong { font: 700 28px/1.1 var(--display); }
    .decision { justify-content: space-between; font-size: 21px; }
    .rt-tags { gap: 10px; }
    [role=status] { margin-left: auto; font-size: 21px; font-weight: 600; }
    .months { display: grid; grid-auto-flow: column; gap: 5px; }
    .months span { height: 12px; border: 2px solid var(--rt-muted); border-radius: 4px; }
    .months .past { background: var(--rt-green); border-color: var(--rt-green); }
    .months span:nth-child(6n):not(:last-child) { margin-right: 10px; }
    .rt-table { table-layout: fixed; }
    .rt-table th { color: var(--rt-fg); font: 600 21px/1.25 var(--sans); text-transform: none; letter-spacing: normal; }
    .rt-table td { font: 500 22px/1.25 var(--mono); }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table tr > :first-child { width: 20%; }
    .rt-table tbody tr:last-child { background: var(--rt-panel); }
    .rt-side .rt-note { font-size: 20px; color: var(--rt-fg); }
    .rt-note a { color: inherit; text-underline-offset: 4px; white-space: nowrap; }
    .rt-note a:focus-visible { outline: 4px solid var(--rt-blue); }
    @media (prefers-reduced-motion: no-preference) {
      .arrive { display: inline-block; animation: land .2s ease-out; }
      .chosen path { stroke-dasharray: 1; animation: trace .34s ease-out; }
      @keyframes trace { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
      @keyframes land { from { transform: translateY(-5px); } }
    }
    :is(.still, .motion-off) :is(.arrive, .chosen path) { animation: none; }
    @media (forced-colors: active) {
      .fork g { stroke: CanvasText; fill: Canvas; }
      .fork g.chosen { stroke: Highlight; }
      .months .past { background: Highlight; }
    }
  `,
  build({ h, s, slide, town, table, button }) {
    const sims = { study: base };
    const t = town({
      title: `Live town · Maintainer · Seed ${seed}`, config: endlessTown(seed, base.config), delay: 0,
      hint: "Separate clock. Play to inspect the town. Shift+Esc returns to the review.",
    });
    t.resetButton.remove();
    const objection = h("p", { class: "objection" });
    const evidence = h("span", { "aria-live": "polite" });
    const decision = h("b"), effort = h("span");
    const status = h("span", { role: "status" });
    const probe = button("Request independent test", null, { onclick: () => start("experiment", 0) });
    const branches = [144, 450, 756].map(x => s("g", {},
      s("path", { d: `M450 0 V5 Q450 18 ${(x + 450) / 2} 18 T${x} 32 V46`, pathLength: 1 }),
      s("circle", { cx: x, cy: 46, r: 7 })));
    const choices = Object.entries(designs).map(([action, [name, description]]) =>
      button([h("small"), h("strong", {}, name), description], null, { "data-design": action,
        onclick: () => start(action, 1, tested()) }));
    const next = button("Step 1 month", null, { onclick: () => move(month + 1) });
    const run = button("Run to month 24", null, { onclick: () => {
      if (running()) {
        out.sims.close();
        settle();
        controls(`Stopped at month ${month} of ${steps}`);
      } else if (!out.sims.sims || month === steps) start(intervention, steps, tested());
      else move(steps);
    } });
    const reset = button("Reset", "reset", { onclick: () => start("none", 0) });
    const ticks = Array.from({ length: steps }, () => h("span"));
    const results = table(["Worker rerun", "Work (min)", "Upkeep (min)", "Delivered", "Escaped faults"],
      [["Month 1", "–", "–", "–", "–"], ["To date", "–", "–", "–", "–"]]);
    let intervention, month, target, pending, exporting;
    const running = () => !!pending && target === steps;
    const tested = () => intervention === "experiment" || !!sims.study.config.probe;
    const stage = () => target === steps ? 3 : target ? 2 : tested() ? 1 : 0;

    function update(el, text) {
      if (el.textContent === text) return;
      if (window.CracktroDeck.reducedMotion()) el.textContent = text;
      else el.replaceChildren(h("span", { class: "arrive" }, text));
    }
    function controls(message) {
      status.textContent = message;
      const active = !!out.sims.sims;
      next.disabled = !!pending || !active || month === steps;
      run.disabled = !!pending && !running();
      run.textContent = running() ? "Stop" : !active || month === steps ? "Rerun" : `Run to month ${steps}`;
      probe.disabled = tested() || !!pending;
      probe.classList.toggle("rt-primary", !tested());
      for (const b of choices) b.disabled = !!pending;
    }
    function review(state) {
      const { events, actors, proposals } = JSON.parse(state.discussion);
      const role = author => actors.find(a => a.id === author)?.role ?? author;
      const dissent = events.find(e => e.kind === "objection" && e.claim === "independent");
      const test = events.find(e => e.kind === "evidence" && e.evidence?.source === "experiment");
      objection.replaceChildren(...dissent
        ? [h("b", {}, `${role(dissent.author)} objects · `), "Does the direct fix miss a caller that relies on private code?"]
        : [h("b", {}, "Review question · "), "Does any caller rely on private code?"]);
      update(evidence, test ? `${role(test.author)} tested: ${test.position
        ? "no private imports found." : "a caller imports private code that writes IDs."}`
        : "Get fresh evidence before choosing a design.");
      choices.forEach((b, i) => {
        const action = b.dataset.design;
        const proposal = proposals.find(p => p.action === action);
        b.querySelector("small").textContent = role(proposal.author);
        b.setAttribute("aria-pressed", String(action === intervention));
        branches[i].classList.toggle("chosen", action === state.choice);
      });
      update(decision, `${designs[intervention] ? "Your call" : "Maintainer’s pick"} · ${designs[state.choice]?.[0] ?? state.state}`);
      update(effort, `Discussion · ${format(state.effort)} person-seconds`);
    }
    function show(state) {
      month = state.months;
      ticks.forEach((tick, i) => tick.classList.toggle("past", i < month));
      const [first, current] = results.tBodies[0].rows;
      current.cells[0].textContent = `Through M${month}`;
      for (const row of month === 1 ? [first, current] : [current]) {
        [state.cost, state.maintenance, state.delivered, state.escaped].forEach((value, i) => update(row.cells[i + 1], format(value)));
      }
    }
    function settle() {
      pending?.resolve();
      pending = null;
    }
    function start(action, end, includeTest = false, entering = false) {
      settle();
      pending = Promise.withResolvers();
      intervention = action;
      target = end;
      month = 0;
      const config = { ...base.config, intervention, probe: includeTest && !!designs[action] };
      sims.study = { ...base, config };
      t.setVariant({ config: endlessTown(seed, config) });
      t.el.querySelector(".rt-name").textContent = `Live town · ${designs[action]?.[0] ?? "Maintainer"} · Seed ${seed}`;
      for (const el of [objection, evidence, decision, effort]) el.textContent = "";
      for (const b of choices) b.setAttribute("aria-pressed", "false");
      for (const g of branches) g.classList.remove("chosen");
      for (const tick of ticks) tick.classList.remove("past");
      for (const cell of results.querySelectorAll("td")) cell.textContent = "–";
      results.tBodies[0].rows[1].cells[0].textContent = "To date";
      controls("Opening the review…");
      if (!entering) out.sims.open();
      return true;
    }
    function move(end) {
      if (!pending && !out.sims.sims) return start(intervention, end, tested());
      target = end;
      if (!pending) {
        pending = Promise.withResolvers();
        play(out.sims.sims.study);
      }
      return true;
    }
    async function play(study) {
      const active = () => out.sims.sims?.study === study;
      try {
        if (study.closed || study.status === "FAILED") throw study.error ?? new Error("Worker unavailable");
        if (!month) {
          const { state, error } = await advance(study, 0);
          if (!active()) return;
          if (!state) throw new Error(error || "Missing review");
          review(state);
        }
        while (month < target) {
          controls(`Running month ${month + 1} of ${steps}…`);
          const { state } = await advance(study, 1);
          if (!active()) return;
          if (state.months !== month + 1) throw new Error("Missing monthly result");
          show(state);
        }
        settle();
        controls(`Seed ${seed} · Month ${month} of ${steps}`);
      } catch (error) {
        if (!active()) return;
        out.sims.close();
        settle();
        controls(`Replay failed: ${error.message}. Reset to retry.`);
      }
    }
    const out = slide({
      group: "communities", kicker: "Synthetic study · The endless pull request",
      title: "Which design would you defend two years later?",
      lede: "The team wants string user IDs. Which fix will take the least work? Pick a design to replay the first month.",
      towns: [t],
      side: [
        h("div", {},
          h("div", { class: "thread" }, objection, h("div", { class: "probe" }, probe, evidence)),
          s("svg", { class: "fork", viewBox: "0 0 900 56", "aria-hidden": "true" }, branches),
          h("div", { class: "choices", role: "group", "aria-label": "Choose a design and replay month 1" }, choices)),
        h("p", { class: "decision", "aria-live": "polite" }, decision, effort),
        h("div", { class: "rt-tags" }, next, run, reset, status),
        h("div", { class: "months", "aria-hidden": "true" }, ticks),
        results,
        h("p", { class: "rt-note" }, "Work includes upkeep on merged changes. Check what shipped, too. ",
          h("a", { href: "https://github.com/githubnext/repotown/blob/main/spec/empirical/endless-pull-request.md",
            target: "_blank", rel: "noopener" }, "Study design")),
      ],
      notes: "What: This synthetic review asks how to change user IDs. The workers model discussion and maintenance; the town runs separately.\nWhy: A new test costs time and checks one risk. The design still affects what ships and what breaks later.\nWhen: Ask for a prediction, request evidence, then pick a design or let the maintainer decide. Compare month one with month 24.",
      enter: dir => start(dir < 0 ? "experiment" : "none", dir < 0 ? steps : 0, false, true),
      leave() { exporting = false; settle(); },
      extra: {
        stepNav: true, steps: () => [stage(), 3],
        onNext() {
          if (stage() === 0) return start("experiment", 0);
          if (stage() === 3) return false;
          return move(stage() === 1 ? 1 : steps);
        },
        onPrev() {
          if (stage() === 3) return start(intervention, 1, tested());
          if (stage() === 2) return start("experiment", 0);
          return stage() === 1 && start("none", 0);
        },
        describe: n => [
          "Predict which design will need the least work.",
          "Request an independent test of the ID change.",
          "Inspect the first month of work.",
          "Compare the first month with two years of maintenance.",
        ][n],
        remaining: () => !exporting && (pending || !t.win()?.town?.viewer || t.el.querySelector(".rt-frame").inert) ? 1 : 0,
        still: () => pending?.promise,
      },
    });
    // Still captures fast-forward the slide clock, not the worker's monthly steps.
    window.addEventListener("cracktro:slide", ({ detail }) => {
      if (detail.id !== out.id) return;
      exporting = detail.exporting;
      if (exporting) start("experiment", steps);
    });
    return CracktroSim.attach(out, { sims, autostart: false, ready: ({ study }) => play(study) });
  },
});
