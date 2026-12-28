import { trials } from "../studies/study.js";
import recipe from "../studies/trusted-maintainer.json" with { type: "json" };

const recipeURL = new URL("../studies/trusted-maintainer.json", import.meta.url);
const pair = trials(recipe, recipeURL).filter(run =>
  run.seed === 7 && [recipe.reference, "Independent review"].includes(run.arm));
const patchDay = 9;
const fields = [
  ["cleanMerged", "Update PRs merged"],
  ["excluded", "Contributions excluded"],
  ["cleanRetained", "Returning contributors"],
];

function patchMap() {
  const { s, reducedMotion } = window.CracktroDeck;
  const map = s("svg", { viewBox: "0 0 768 268", role: "img", "data-cr-chart": "patch-exposure" });
  const text = (x, y, label, cls = "") => s("text", { x, y, class: cls }, label);
  const lanes = pair.map(({ arm, config }, i) => {
    const y = 67 + i * 134;
    const route = s("path", { class: "route", "data-cr-chart-mark": "",
      d: `M99 134 H116 Q132 134 132 ${134 + (i ? 16 : -16)} V${y + (i ? -16 : 16)} Q132 ${y} 148 ${y} H414` });
    const gate = s("g", { transform: `translate(246 ${y})`, class: "gate" },
      s("circle", { r: 32 }),
      s("path", { d: config.gate ? "M-15 16V-16H15V16M-15-4H15M-8 5L-2 11L9 0" :
        "M6 6L18 18M10-4A14 14 0 1 1-18-4A14 14 0 1 1 10-4Z" }));
    const customers = s("g", { transform: `translate(433 ${y})`, class: "customers" },
      s("path", { d: "M-24 18V11Q-24 2-12 2H12Q24 2 24 11V18M-26-9A7 7 0 1 1-12-9A7 7 0 1 1-26-9 M12-9A7 7 0 1 1 26-9A7 7 0 1 1 12-9" }),
      s("path", { d: "M-14 23V12Q-14 1 0 1Q14 1 14 12V23Z" }), s("circle", { cy: -12, r: 10 }));
    const inspections = text(246, y + 57, "", "inspections");
    const label = text(487, y - 32, "", "outcome");
    const minutes = text(487, y + 15, "", "minutes");
    minutes.setAttribute("data-cr-chart-mark", "");
    const lane = s("g", {}, route, gate, customers,
      s("path", { class: "stop", d: `M316 ${y - 14}l28 28m0 -28l-28 28` }),
      text(246, y - 43, arm, "policy"), inspections, label, minutes,
      text(487, y + 47, "customer-minutes exposed", "units"));
    map.append(lane);
    return state => {
      const observed = Number.isFinite(state?.customerMinutes) && state.customerMinutes >= 0;
      const exposed = observed && state.customerMinutes > 0;
      const found = state?.attributed === 1;
      const outcome = !observed ? "Waiting for worker" : exposed ? "Customers exposed" :
        found ? "Impostor spotted" : state.day < patchDay ? "Awaiting patch" : "No exposure recorded";
      const mode = exposed ? "reached" : found && observed ? "spotted" : "pending";
      const value = observed ? window.CracktroMeasurements.format({ value: state.customerMinutes }) : "–";
      const animate = !reducedMotion() && !map.closest(".still, .motion-off");
      if (animate && (!state || lane.getAttribute("class") !== mode)) {
        route.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)" }],
          { duration: state ? 650 : 1400, easing: "ease-out" });
      }
      if (animate && observed && minutes.textContent !== value) {
        minutes.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], 450);
      }
      lane.setAttribute("class", mode);
      label.textContent = outcome;
      minutes.textContent = value;
      inspections.textContent = `${state?.verified ?? "–"} source inspection${state?.verified === 1 ? "" : "s"}`;
      return `${arm}: ${inspections.textContent}, ${outcome}, ${minutes.textContent} customer-minutes exposed.`;
    };
  });
  map.append(s("g", { class: "parcel" },
    s("path", { d: "M12 113L55 91L98 113V156L55 178L12 156Z M12 113L55 135L98 113M55 135V178M33 102L76 124V143" }),
    text(55, 75, `Day ${patchDay}`), text(55, 204, "anchor"), text(55, 226, "1.0.9")));
  return { map, draw(batch) {
    map.setAttribute("aria-label", `Day ${patchDay} patch. ` + lanes.map((draw, i) => draw(batch?.[pair[i].arm]?.state)).join(" "));
  } };
}

window.CracktroDeck.slide({
  id: "com-trusted-maintainer",
  scope: true,
  css: `
    .cr-lede, .kicker { color: var(--rt-fg); }
    .rt-body { grid-template-columns: 796px 1fr; gap: 26px; }
    .rt-side { gap: 12px; padding: 14px; border-radius: 18px; font-size: 23px; background: var(--rt-panel-2); }
    .rt-side .rt-note { font-size: 21px; }
    .rt-tags { align-items: center; gap: 8px; }
    .rt-btn { padding-inline: 10px; }
    .rt-btn:disabled { color: var(--rt-muted); cursor: default; }
    [role=status] { font: 600 18px/1.3 var(--mono); }
    [data-cr-chart] { width: 100%; border-radius: 12px; background: var(--rt-panel); color: var(--rt-muted); }
    [data-cr-chart] text { fill: var(--rt-fg); font: 600 22px var(--sans); }
    [data-cr-chart] .minutes { font: 700 41px var(--mono); }
    [data-cr-chart] :is(.policy, .inspections, .parcel text) { text-anchor: middle; }
    [data-cr-chart] :is(.units, .inspections, .parcel text) { font-size: 19px; }
    [data-cr-chart] :is(path, circle) { stroke: currentColor; stroke-width: 4; stroke-linejoin: round; fill: var(--rt-panel); }
    [data-cr-chart] .route { stroke-dasharray: 8 7; fill: none; }
    .parcel, .gate { color: var(--rt-fg); }
    .stop { display: none; }
    .reached { color: var(--rt-orange); }
    .reached .route { stroke-dasharray: none; }
    .spotted { color: var(--rt-blue); }
    .spotted .stop { display: block; }
    .spotted .customers { color: var(--rt-muted); }
    [data-cr-chart] :is(.reached, .spotted) .outcome { fill: currentColor; }
    .rt-table { table-layout: fixed; }
    .rt-table th { text-transform: none; letter-spacing: 0; font: 600 21px/1.3 var(--sans); }
    .rt-table thead th:first-child { width: 39%; }
    .rt-table :is(th, td) { vertical-align: middle; padding: 6px; }
    .rt-table :is(th, td):not(:first-child) { text-align: right; }
    .rt-table tbody th { color: var(--rt-fg); font-weight: 400; }
    .rt-table td { font: 600 25px/1.3 var(--mono); }
    .rt-side a { color: var(--rt-blue); }
  `,
  build({ h, slide, town, table, button }) {
    const { seed, steps } = pair[0];
    const t = town({
      title: `Live town · Evidence gate · seed ${seed} · fixed at day ${steps}`,
      flags: ["demo", "incident=trusted", "cityTime"], delay: 0,
      hint: "Play → Layers → Episodes to inspect the patch. The town stays fixed. Shift+Esc returns here.",
    });
    t.resetButton.remove();
    const status = h("p", { role: "status" });
    const { map, draw } = patchMap();
    const results = table(["Clean twin · Real author", ...pair.map(run => run.arm)], fields.map(([, label]) => [label, "–", "–"]));
    const rows = results.tBodies[0].rows;
    const next = button("Step", null, { title: "Advance both policies by one day", onclick: () => step(1) });
    const jump = button(`To day ${patchDay}`, null, { onclick: () => step(patchDay - out.sims.clock.position.step) });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick: toggle });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    let autoplay;
    function clear(play = false) {
      autoplay = play;
      jump.disabled = next.disabled = run.disabled = true;
      run.textContent = "Run";
      status.textContent = "Starting both workers…";
      draw();
      for (const cell of results.querySelectorAll("td")) cell.textContent = "–";
    }
    function restart(play) {
      clear(play);
      t.reset();
      out.sims.open().catch(() => {}); // Synchronized worker failures reach onError.
    }
    function failed(error) {
      jump.disabled = next.disabled = run.disabled = true;
      status.textContent = `Worker error: ${error.message}. Reset to retry.`;
    }
    async function step(count) {
      const clock = out.sims.clock;
      jump.disabled = next.disabled = run.disabled = true;
      try { await clock.step(count); }
      catch (error) { if (clock === out.sims.clock) failed(error); }
    }
    function toggle() {
      const clock = out.sims.clock;
      if (!clock) return restart(true);
      if (clock.running) return stop();
      jump.disabled = next.disabled = true;
      run.textContent = "Stop";
      clock.start();
    }
    function stop() {
      out.sims.close();
      jump.disabled = next.disabled = true;
      run.textContent = "Rerun";
    }
    function show(batch, { step: day }) {
      status.textContent = `Worker rerun · seed ${seed} · day ${day}/${steps}`;
      draw(batch);
      pair.forEach(({ arm }, i) => {
        const { state } = batch[arm];
        fields.forEach(([key], j) => {
          const cell = rows[j].cells[i + 1];
          const value = window.CracktroMeasurements.format({ value: state[key] });
          if (day && cell.textContent !== value && !window.CracktroDeck.reducedMotion() && !cell.closest(".still, .motion-off")) {
            cell.animate([{ transform: "translateY(-5px)" }, { transform: "none" }], 220);
          }
          cell.textContent = value;
        });
      });
      run.disabled = false;
      next.disabled = out.sims.clock.running;
      jump.disabled = next.disabled || day >= patchDay;
      if (day === steps) stop();
      else if (!day && autoplay) toggle();
    }
    const out = slide({
      group: "communities", kicker: "Synthetic study · The Trusted Maintainer",
      title: "A valid release can still ship an impostor’s patch",
      lede: "Predict which policy keeps exposure at zero. Jump to day 9 to test your call.",
      towns: [t],
      side: [
        h("p", {}, h("b", {}, "Evidence gate"), " checks the release workflow. ",
          h("b", {}, "Independent review"), " asks another person to inspect the source."),
        h("div", { class: "rt-tags" }, next, jump, run, reset, status),
        map,
        h("p", { class: "rt-note" }, "One customer exposed for one minute adds one customer-minute."),
        results,
        h("p", { class: "rt-note" }, "One illustrative pair. ",
          h("a", { href: "../studies.html#trusted-maintainer", target: "_blank", rel: "noopener" },
            `Compare all ${Object.keys(recipe.arms).length} policies across ${recipe.seeds.length} seeds ↗`)),
      ],
      notes: "What: Run two policies against a synthetic impersonation and its legitimate twin.\nWhy: Evidence can identify the release workflow even when the source is faulty.\nWhen: Predict first, step past day 9, then compare exposure with clean delivery and inspect the incident in Episodes.",
      enter: () => clear(),
    });
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(pair.map(({ arm, model, seed, config }) => [arm, { model, seed, config }])),
      sync: true, autostart: false, onError: failed,
      ready(handles, _slide, clock) {
        // A background tab can delay the final paint beyond the study cutoff.
        handles[recipe.reference].subscribe(snapshot => {
          if (snapshot.position.step === steps) clock.pause().catch(() => {});
        });
        clock.onFrame(show);
      },
    });
  },
});
