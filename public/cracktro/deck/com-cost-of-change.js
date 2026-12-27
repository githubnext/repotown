import { trials } from "../studies/study.js";
import { changeTown } from "../studies/change-town.js";
import recipe from "../studies/cost-of-change.json" with { type: "json" };

const runs = trials(recipe, new URL("../studies/cost-of-change.json", import.meta.url));
const { steps, seeds } = recipe;
const number = (value, unit) => Number.isFinite(value)
  ? window.CracktroMeasurements.format({ value, unit, digits: Number.isInteger(value) ? 0 : 2 })
  : "–";
const approaches = {
  Direct: { action: "Introduce change", explanation: "Change the public format" },
  Encapsulate: { action: "Encapsulate and replay", explanation: "Hide the format" },
  Adapter: { action: "Try adapter", explanation: "Keep a compatibility layer" },
};
const measures = [
  ["First change (min)", x => x.firstCost],
  ["Later work (min)", x => x.subsequentCost],
  ["Total paid (min)", x => x.cost],
  ["Delivered / open", x => `${number(x.delivered)} / ${number(x.open)}`],
  ["Escaped faults", x => x.escaped],
  ["Failed requests", x => x.failed],
];

// The roads are the starting dependencies, drawn from provider to consumer.
// Only the worker can say which ones actually carry a change.
const lots = {
  db: [209, 28, "DB"], users: [209, 88, "Users"], auth: [209, 148, "Auth"],
  suite: [325, 28, "Tests"], api: [325, 88, "API"], web: [428, 88, "Web"], cli: [428, 193, "CLI"],
};
const roads = {
  serializer: { db: "M128 64 Q130 28 166 28", users: "M132 88 H166", auth: "M128 112 Q130 148 166 148",
    cli: "M70 120 V175 Q70 193 88 193 H389" },
  db: { users: "M209 47 V69" },
  users: { api: "M252 88 H286", suite: "M240 69 Q252 28 286 28" },
  auth: { api: "M252 148 H305 Q325 148 325 128 V107" },
  api: { web: "M364 88 H389", cli: "M353 107 Q428 107 428 174", suite: "M325 69 V47" },
};

window.CracktroDeck.slide({
  id: "com-cost-of-change",
  scope: true,
  css: `
    :scope { gap: 22px; }
    .cr-head { gap: 12px; }
    .cr-head h2 { font: 700 60px/1.08 var(--display); letter-spacing: normal; }
    .cr-head .cr-lede { font-size: 28px; line-height: 1.25; max-width: 1650px; }
    .rt-body { grid-template-columns: 974px minmax(0, 1fr); gap: 26px; }
    .rt-side { padding: 7px; gap: 9px; overflow: auto; font-size: 21px; line-height: 1.25; background: var(--rt-panel-2); }
    .rt-frame .cr-interactive-frame-activate.cr-live { width: max-content; height: auto; }
    .rt-tags, label, figcaption { display: flex; align-items: center; gap: 10px; }
    .rt-tags label, [role=status], figcaption span { margin-left: auto; }
    [role=status] { overflow-wrap: anywhere; }
    select { font: 600 21px var(--sans); padding: 6px; background: var(--rt-panel-2); color: var(--rt-fg);
      border: 2px solid var(--rt-line); border-radius: 10px; }
    :is(select, input, a):focus-visible { outline: 4px solid var(--rt-blue); outline-offset: 2px; }
    .rt-side .rt-btn[aria-pressed=true] { background: var(--rt-panel); color: var(--rt-fg);
      border-color: var(--rt-green); box-shadow: inset 0 -4px var(--rt-green); }
    .rt-side button:disabled { color: var(--rt-muted); border-color: var(--rt-line); cursor: default; }
    .bridges, .ledger { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    figure { margin: 0; padding: 10px; border-radius: 14px; background: var(--rt-panel-2); }
    figcaption { font-weight: 700; }
    figcaption span { font-size: 19px; font-weight: 500; }
    .bridges p { text-align: center; font-size: 20px; }
    .bridges figure:first-child, .rt-table thead th:nth-child(2), .direct { --route: var(--rt-blue); }
    .bridges figure:last-child, .rt-table thead th:last-child, .alternative { --route: var(--rt-green); }
    figure svg { display: block; width: 100%; }
    figure svg text { font: 600 20px var(--sans); fill: var(--rt-fg); }
    figure svg path, figure svg polyline { fill: none; stroke: var(--rt-muted); stroke-width: 2; }
    .bridges svg .road { stroke-dasharray: 5 5; }
    .bridges svg .needed { stroke: var(--route); stroke-width: 6; }
    .bridges svg rect { fill: var(--rt-panel); stroke: var(--rt-muted); stroke-width: 2; }
    .bridges svg .source, .bridges svg .paid { fill: var(--rt-panel); stroke: var(--route); stroke-width: 4; }
    .bridges svg .escaped { stroke: var(--rt-orange); stroke-width: 4; }
    .bridges svg .sample { font: 600 19px var(--mono); }
    .bridges svg .bypass { font-size: 18px; }
    .ledger { grid-template-columns: 1fr 324px; }
    .rt-table { table-layout: fixed; background: var(--rt-panel-2); }
    .rt-table tr > * { padding: 5px 8px; vertical-align: middle; }
    .rt-table tr > :first-child { width: 41%; }
    .rt-table tr > :not(:first-child) { text-align: right; }
    .rt-table th { font: 600 21px/1.2 var(--sans); color: var(--rt-fg); letter-spacing: normal; text-transform: none; }
    .rt-table thead th:not(:first-child)::before { content: ""; display: inline-block; width: 24px; margin-right: 6px;
      border-top: 4px solid var(--route); vertical-align: middle; }
    .rt-table thead th:last-child::before { border-top-style: dashed; }
    .rt-table td { font: 500 21px/1.2 var(--mono); }
    .rt-table tr:nth-child(3) > * { font-weight: 700; background: var(--rt-panel); }
    .history { display: grid; gap: 4px; align-content: space-between; }
    .history polyline { stroke: var(--route); stroke-width: 4; }
    .history .alternative { stroke-dasharray: 9 6; }
    .history .cursor { stroke: var(--rt-fg); }
    .history input { min-width: 0; flex: 1; height: 30px; accent-color: var(--rt-green); }
    .rt-side .rt-note { font-size: 20px; color: var(--rt-fg); }
    .rt-note a { color: inherit; text-underline-offset: 4px; }
    @media (prefers-reduced-motion: no-preference) {
      .ripple .needed { stroke-dasharray: 1; animation: cross .3s ease-out var(--delay) backwards; }
      .growing [data-cr-chart-mark] { animation: accrue var(--duration) ease-out; }
      .arrive { display: inline-block; animation: settle-in .22s ease-out; }
      @keyframes cross { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
      @keyframes accrue { from { clip-path: inset(-4px var(--tail) -4px -4px); } to { clip-path: inset(-4px); } }
      @keyframes settle-in { from { transform: translateY(-4px); } }
    }
    :is(.still, .cr-still, .motion-off) :is(.needed, .arrive, [data-cr-chart-mark]) { animation: none; }
    @media (forced-colors: active) {
      figure svg text { fill: CanvasText; }
      figure svg path, figure svg rect, figure svg polyline { stroke: CanvasText !important; }
      .bridges svg rect, .bridges svg .source { fill: Canvas; }
    }
  `,
  build({ h, s, slide, town, table, button }) {
    function controlKey(event) {
      if (event.key.startsWith("Arrow") || ["Home", "End", "PageUp", "PageDown"].includes(event.key)) event.stopPropagation();
    }
    const seed = h("select", { onkeydown: controlKey, onchange: () => start(null) }, seeds.map(n => h("option", { value: n }, String(n))));
    const sims = {};
    let choice, comparison, running, pending, queuedReplay, exporting, due, visit = 0;
    const history = [];
    const trial = arm => runs.find(r => r.arm === arm && r.seed === Number(seed.value));
    const config = changeTown(seeds[0], trial("Direct").config);
    const t = town({ title: "Live town · demo/identity", config, delay: 0, flags: ["cityTime"],
      hint: "Independent clock · First issue only. Play to inspect. Shift+Esc returns to the study." });
    t.resetButton.remove();

    function bridge() {
      const title = h("figcaption"), summary = h("p");
      const map = s("svg", { viewBox: "0 0 470 218", role: "img", "text-anchor": "middle" });
      let last;
      function draw(arm, state, animate) {
        if (state && state.visibility === last) return;
        last = state?.visibility;
        const first = last && JSON.parse(last);
        title.replaceChildren(arm, h("span", {}, approaches[arm].explanation));
        summary.textContent = first
          ? `${number(first.intended.length, "intended")} → ${number(first.required.length, "needed")} · ${number(first.adapted.length, "paid")} · ${number(first.escaped.length, "escaped")}`
          : state ? "Waiting for the ID change to merge" : arm === "Direct" ? "Which consumers need edits?" : "Can a private import get around it?";
        const list = items => items.join(", ") || "none";
        map.setAttribute("aria-label", first
          ? `${arm}. Intended: ${list(first.intended)}. Required: ${list(first.required)}. Paid: ${list(first.adapted)}. Escaped: ${list(first.escaped)}.`
          : `${arm}. The serializer supplies IDs to the database, user service, authentication and CLI. The CLI imports private code.`);
        map.classList.toggle("ripple", !!first && animate);
        const text = (x, y, label, cls = "") => s("text", { x, y, class: cls }, label);
        const paths = config.game.simulation.architecture.structural.map(({ from: consumer, to: provider }) => {
          const d = roads[provider][consumer];
          const hop = first?.causes.find(c => c.required && c.from === provider && c.to === consumer);
          return hop ? s("path", { d, class: "needed", pathLength: 1, "--delay": `${(hop.distance - 1) * 220}ms` })
            : s("path", { d, class: "road" });
        });
        map.replaceChildren(...paths,
          arm === "Encapsulate" ? s("path", { class: "source", d: "M8 48 Q70 25 132 48 V90 Q132 132 70 154 Q8 132 8 90Z" })
            : s("rect", { x: 8, y: 48, width: 124, height: 80, rx: 14, class: "source" }),
          ...arm === "Adapter" ? [s("path", { class: "source", d: "M138 42 V134 M145 42 V134" })] : [],
          text(70, 81, "Serializer"), text(70, 110, '42 → "42"', "sample"), text(206, 186, "private import", "bypass"),
          ...Object.entries(lots).map(([id, [x, y, name]]) => {
            const paid = first?.adapted.includes(id), escaped = first?.escaped.includes(id);
            const w = x === 209 ? 86 : 78;
            return s("g", {}, s("rect", { x: x - w / 2, y: y - 19, width: w, height: 38, rx: 10,
              class: paid ? "paid" : escaped ? "escaped" : "" }), text(x, y + 7, `${name}${paid ? " ✓" : escaped ? " !" : ""}`));
          }));
      }
      return { el: h("figure", {}, title, map, summary), draw };
    }
    const bridges = [bridge(), bridge()];
    const results = table(["Worker rerun", "Direct", "Encapsulate"], measures.map(([label]) => [label, "–", "–"]));
    const status = h("span", { role: "status" });
    const scale = h("span"), month = h("span");
    const scrub = h("input", { type: "range", "aria-label": "View month", min: 1, max: 1, value: 1,
      onkeydown: controlKey, oninput: () => show(Number(scrub.value)) });
    const lines = s("g");
    const cursor = s("path", { class: "cursor" });
    const end = s("text", { x: 295, y: 151, "text-anchor": "end" });
    const chart = h("figure", { class: "history", "data-cr-chart": "paid-minutes" }, h("figcaption", {}, "Total minutes", scale),
      s("svg", { viewBox: "0 0 304 160", "aria-hidden": "true" },
        s("path", { d: "M9 8 V124 H295" }), lines, cursor, s("text", { x: 8, y: 151 }, "0"), end),
      h("label", {}, "View month", scrub, month));
    const actions = Object.entries(approaches).map(([arm, { action }]) =>
      button(action, null, { "data-arm": arm, onclick: () => start(arm) }));
    const next = button("Step 1 month", null, { onclick: () => advance(out.sims.clock) });
    const run = button("Run", null, { onclick: () => {
      if (running) {
        running = queuedReplay = false;
        out.sims.close();
        settle();
        controls(`Stopped at month ${history.length} of ${steps}`);
      } else if (!out.sims.clock || history.length === steps) start(choice, true);
      else {
        running = true;
        advance(out.sims.clock);
      }
    } });
    const reset = button("Reset", "reset", { onclick: () => start(null) });

    function settle() {
      pending?.resolve();
      pending = null;
    }
    function controls(message) {
      const busy = !!pending;
      status.textContent = message;
      next.disabled = !choice || busy || running || !out.sims.clock || history.length === steps;
      run.disabled = !choice || (busy && !running);
      run.textContent = running ? "Stop" : !busy && (!out.sims.clock || history.length === steps) ? "Rerun" : "Run";
      scrub.disabled = busy || running || history.length < 2;
    }
    function show(index, added = false) {
      const states = history[index - 1] ?? [];
      const animate = added && !window.CracktroDeck.reducedMotion();
      month.textContent = String(index);
      results.tHead.rows[0].cells[0].textContent = index ? `Worker rerun · M${index}` : "Worker rerun";
      scrub.max = String(Math.max(1, history.length));
      scrub.value = String(index);
      scrub.setAttribute("aria-valuetext", `Month ${index}`);
      const peak = Math.max(0, ...(history.at(-1) ?? []).map(x => x.cost));
      const x = n => 9 + 286 * n / Math.max(1, history.length);
      scale.textContent = peak ? `0–${number(peak)}` : "";
      end.textContent = history.length ? `Month ${history.length}` : "";
      cursor.setAttribute("d", index ? `M${x(index)} 8 V124` : "");
      // Reveal only the new month. Looking back moves the cursor, not the lines.
      lines.classList.toggle("growing", animate);
      if (added || !index) lines.replaceChildren(...states.map((_, i) => s("polyline", {
        class: i ? "alternative" : "direct", "data-cr-chart-mark": "", "--tail": `${100 / history.length}%`,
        "--duration": index === 1 ? "1s" : ".36s",
        points: ["9,124", ...history.map((pair, n) => `${x(n + 1)},${124 - 116 * pair[i].cost / (peak || 1)}`)].join(" "),
      })));
      bridges.forEach((bridge, i) => {
        const state = states[i];
        bridge.draw(i ? comparison : "Direct", state, animate);
        measures.forEach(([, read], row) => {
          const cell = results.tBodies[0].rows[row].cells[i + 1];
          const value = !state || (row < 2 && state.visibility === "null") ? "–" : read(state);
          const label = typeof value === "number" ? number(value) : value;
          if (cell.textContent !== label) cell.replaceChildren(h("span", {
            class: animate ? "arrive" : "",
          }, label));
        });
      });
    }
    function start(arm, auto = false, entering = false) {
      const current = ++visit;
      // The prediction screen already has a Direct worker at month zero.
      const prepared = !entering && !choice && arm === "Direct" && out.sims.clock;
      const ready = !pending;
      const keepFirstBill = queuedReplay && arm === "Encapsulate" && history.length === 1;
      queuedReplay = false;
      settle();
      choice = arm;
      comparison = arm === "Adapter" ? arm : "Encapsulate";
      running = auto;
      pending = Promise.withResolvers();
      history.length = 0;
      sims.direct = trial("Direct");
      if (arm === comparison) sims.replay = trial(arm);
      else delete sims.replay;
      results.tHead.rows[0].cells[2].textContent = comparison;
      out.el.classList.remove("cr-still");
      actions.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.arm === choice)));
      actions[0].classList.toggle("rt-primary", !choice);
      actions[1].classList.toggle("rt-primary", choice === "Direct");
      if (!keepFirstBill) show(0);
      controls(arm ? "Replaying month 1…" : "Preparing the change…");
      const selected = sims.replay ?? sims.direct;
      t.setVariant({ config: changeTown(selected.seed, selected.config), flags: arm ? [] : ["cityTime"] });
      t.el.querySelector(".rt-name").textContent = `Live town · demo/identity · ${selected.arm} · Seed ${selected.seed}`;
      t.run((v, w) => {
        if (current !== visit) return;
        // Reserve the fixed trace panel's height below the town, even when expanded.
        const main = w.document.querySelector("main");
        new w.ResizeObserver(([entry]) => {
          main.style.bottom = `${entry.borderBoxSize[0].blockSize}px`;
        }).observe(w.document.getElementById("trace"));
        if (v.world.model.byId.has("identity")) v.select("identity", true);
      });
      if (prepared) {
        if (ready) advance(prepared);
      } else if (!entering) out.sims.open().catch(() => {}); // attach reports setup errors through onError.
      return true;
    }
    function failed(error) {
      running = queuedReplay = false;
      settle();
      out.sims.close();
      controls(`Replay failed: ${error.message}. Reset to retry.`);
    }
    function advance(clock) {
      pending ??= Promise.withResolvers();
      controls(`Month ${history.length + 1} of ${steps}…`);
      clock.step().catch(error => { if (clock === out.sims.clock) failed(error); });
    }
    function frame(clock, frames, step) {
      if (clock !== out.sims.clock) return;
      try {
        if (!step && choice) return advance(clock);
        if (step) {
          const pair = [frames.direct.state];
          if (choice === comparison) pair.push(frames.replay.state);
          if (step !== history.length + 1 || pair.some(x => x.months !== step || x.tape !== pair[0].tape))
            throw new Error("Workers did not replay the same monthly requests");
          history.push(pair);
          show(step, true);
          if (queuedReplay) return start("Encapsulate");
        }
        settle();
        if (step === steps) running = false;
        due = window.CracktroDeck.now() + (step === 1 ? 900 : 400);
        controls(`Seed ${seed.value} · Month ${step} of ${steps}`);
      } catch (error) { failed(error); }
    }
    const out = slide({
      group: "communities", kicker: "Synthetic study · The cost of change",
      title: "One new ID format can ripple through town",
      lede: 'A user asks demo/identity to accept string IDs. If 42 becomes "42", which parts of the app will need edits?',
      towns: [t],
      side: [
        h("div", { class: "rt-tags" }, actions, h("label", {}, "Seed", seed)),
        h("div", { class: "bridges" }, bridges.map(b => b.el)),
        h("p", { class: "rt-note" }, "First change · Solid roads carry required edits. ✓ Paid adaptation · ! Escaped fault"),
        h("div", { class: "rt-tags" }, next, run, reset, status),
        h("div", { class: "ledger" }, results, chart),
        h("p", { class: "rt-note" }, h("a", { href: "https://github.com/githubnext/repotown/blob/main/spec/empirical/cost-of-change.md",
          target: "_blank", rel: "noopener" }, "Study design"), " · Compare minutes only alongside delivery, escaped faults and failed requests."),
      ],
      notes: "What: Try the same string ID feature in a synthetic repository, first directly and then behind a stable interface.\nWhy: An intended edit can force other components to adapt. The private CLI import bypasses the public interface. Compare later effort as well as the first bill.\nWhen: Predict the ripple, introduce the change, then encapsulate and replay. Try the adapter and inspect previous months. The live town has its own clock.",
      enter: dir => start(dir < 0 ? "Encapsulate" : null, false, true),
      leave() { visit++; running = queuedReplay = exporting = false; settle(); },
      extra: {
        stepNav: true, steps: () => [!choice ? 0 : choice === "Direct" && !queuedReplay ? 1 : 2, 2],
        onNext() {
          if (!choice) return start("Direct");
          if (choice !== "Direct" || queuedReplay) return false;
          if (!pending || history.length) return start("Encapsulate");
          // Fast Next: let the first bill land and stay visible while the pair starts.
          queuedReplay = true;
          return true;
        },
        onPrev() {
          if (!queuedReplay) return !!choice && start(choice === "Direct" ? null : "Direct");
          queuedReplay = false;
          return true;
        },
        describe(n) {
          if (n === 0) return "Predict which parts of the app need edits to accept string user IDs.";
          if (n === 1) return "Introduce string IDs and trace the required edits.";
          return "Encapsulate the format and replay the same issue against Direct.";
        },
        remaining: () => pending && !exporting ? 1 : 0,
        tick(time) { if (running && !pending && time >= due) advance(out.sims.clock); },
        still() {
          out.el.classList.add("cr-still");
          return pending?.promise;
        },
      },
    });
    // The export clock can fast-forward animations, not workers. Await the real
    // paired frame in still() rather than spending the step budget polling it.
    window.addEventListener("cracktro:slide", ({ detail }) => {
      if (detail.id !== out.id) return;
      exporting = detail.exporting;
      if (exporting) start("Encapsulate");
    });
    return CracktroSim.attach(out, {
      sims, sync: true, autostart: false, onError: failed,
      ready(_sims, _slide, clock) { clock.onFrame((frames, { step }) => frame(clock, frames, step)); },
    });
  },
});
