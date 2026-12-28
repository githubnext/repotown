// Illustrative: one synthetic seed from the study, not a calibrated incident rate.
import { trials } from "../studies/study.js";
import recipe from "../studies/phishing-epidemic.json" with { type: "json" };

const recipeURL = new URL("../studies/phishing-epidemic.json", import.meta.url);
const policies = ["Shared desk", "Easy reporting", "Continuous", "More responders"];
const runs = trials(recipe, recipeURL).filter(run => run.seed === 7 && policies.includes(run.arm));
const fields = [
  ["reports", "Reports filed"],
  ["contained", "Campaigns contained"],
  ["affected", "People affected"],
  ["falseSuspicion", "Benign cases flagged"],
];

function inbox() {
  const { s } = window.CracktroDeck;
  const mail = s("g");
  const tray = s("svg", { viewBox: "0 0 146 168", "aria-hidden": "true" },
    s("path", { d: "M8 133L26 90H120L138 133Z" }), mail,
    s("path", { d: "M8 133H47L55 144H91L99 133H138V155Q138 162 131 162H15Q8 162 8 155Z" }));
  function draw(count) {
    mail.replaceChildren();
    for (let i = count - 1; i >= 0; i--) {
      mail.append(s("g", { transform: `translate(${i % 2 ? 24 : 18} ${78 - i * 24})` },
        s("rect", { width: 104, height: 62, rx: 5 }),
        s("path", { d: "M2 2L52 37L102 2M2 59L36 26M102 59L68 26" })));
    }
  }
  return { tray, draw };
}

window.CracktroDeck.slide({
  id: "com-phishing-epidemic",
  scope: true,
  css: `
    .kicker, .cr-lede { color: var(--rt-fg); }
    .rt-body { grid-template-columns: 932px 1fr; gap: 26px; }
    .rt-side { gap: 12px; padding: 16px; border-radius: 18px; background: var(--rt-panel-2); font-size: 22px; }
    .rt-tags { align-items: center; gap: 10px; }
    .rt-seg { margin-right: auto; }
    .rt-btn:disabled { cursor: default; }
    .rt-btn:disabled:not([aria-pressed=true]) { color: var(--rt-muted); }
    .rt-btn[aria-pressed=true] { background: var(--rt-panel); color: var(--rt-fg); border-color: var(--rt-blue); }
    [role=status] { font: 600 19px/1.4 var(--mono); }
    .rt-table { table-layout: fixed; }
    .rt-table :is(th, td) { text-align: center; padding: 5px 4px; vertical-align: middle; }
    .rt-table th { text-transform: none; letter-spacing: 0; font: 600 21px/1.25 var(--sans); color: var(--rt-fg); }
    .rt-table th:first-child { width: 250px; text-align: left; }
    .rt-table td { font: 600 25px/1.2 var(--mono); }
    .rt-table tbody tr:first-child { background: var(--rt-panel); }
    .rt-table tbody tr:first-child th { padding-left: 16px; font-size: 28px; }
    .rt-table small { display: block; margin-top: 12px; font: 400 20px/1.3 var(--sans); }
    .rt-table b { font-size: 34px; }
    .rt-table svg { display: block; height: 155px; margin: auto; fill: var(--rt-panel-2); stroke: var(--rt-fg); stroke-width: 4; stroke-linejoin: round; }
    .rt-table svg g { stroke: var(--rt-orange); }
    .rt-table svg rect { fill: var(--rt-panel); }
    .rt-table svg g path { fill: none; }
    .rt-side .rt-note { font-size: 20px; color: var(--rt-fg); }
    .rt-side a { color: var(--rt-blue); }
    .rt-stage { grid-template-rows: auto 1fr; gap: 10px; }
    .rt-card { grid-template-columns: auto 1fr; align-items: center; gap: 2px 12px; }
    .rt-card small { color: var(--rt-fg); }
    .rt-glyph { grid-row: span 2; }
    .rt-glyph img { display: block; width: 50px; height: 50px; border-radius: 50%; }
  `,
  build({ h, slide, town, table, button, inventory }) {
    const { seed, steps } = runs[0];
    const residents = [
      { id: "employee", name: "Mona", role: "Employee", avatar: "mona", visits: ["intake"] },
      { id: "responder", name: "Ducky", role: "Security responder", avatar: "ducky", home: "house:desk", visits: ["reports"] },
      { id: "champion", name: "Pip", role: "Champion", avatar: "pip", home: "house:warning", visits: ["intake"] },
    ];
    const t = town({
      title: "Live town · port/anchor · separate clock",
      districts: ["issues", "people", "queues"], delay: 0,
      config: {
        data: {
          name: "port/anchor", host: false,
          issues: [{ id: "intake", number: 1, title: "Report intake" }],
          queues: [{ id: "reports", name: "Report inbox", items: [] }],
          houses: [
            { id: "house:desk", name: "Investigation desk", neighborhood: "Security" },
            { id: "house:warning", name: "Warning station", neighborhood: "Security" },
          ],
          advisories: [{ id: "warning", title: "Community warning", state: "draft" }],
          people: residents.map(({ name, role, ...person }) => ({ ...person, label: `${name} · ${role}`, script: "patrol" })),
        },
        game: { game: "town", seed: "port/anchor" },
      },
      hint: "Select a resident or use Play to inspect the desks. Shift+Esc returns here.",
    });
    t.resetButton.remove();
    const cast = inventory(t, residents.map(({ id, name, role, avatar }) => ({
      id, name, text: role, glyph: h("img", { src: `../engine/assets/avatars/${avatar}.jpg`, alt: "" }),
    })), { cols: 3 });
    const trays = runs.map(inbox);
    const totals = runs.map(() => h("b", {}, "–"));
    const scale = h("small");
    const results = table(["Response policy", ...runs.map(run => run.arm)], [
      [h("div", {}, "Waiting now", h("small", {}, "Reports and follow-up tasks"), scale),
        ...trays.map(({ tray }, i) => h("div", {}, tray, totals[i]))],
      ...fields.map(([, label]) => [label, ...runs.map(() => "–")]),
    ]);
    const status = h("p", { role: "status" });
    const guesses = ["Empty", "Work left"].map((label, i) => button(label, null, {
      "aria-pressed": "false", onclick: () => guesses.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j))),
    }));
    const next = button("Step", null, { title: "Advance one day", onclick: step });
    const run = button("Run", null, { class: "rt-btn rt-primary", onclick: toggle });
    const reset = button("Reset", "reset", { onclick: () => restart(false) });
    let autoplay;
    function clear(play = false) {
      autoplay = play;
      next.disabled = run.disabled = true;
      run.textContent = "Run";
      status.textContent = "Starting the response desks…";
      scale.textContent = "";
      guesses.forEach(b => {
        b.disabled = true;
        b.setAttribute("aria-pressed", "false");
      });
      trays.forEach(({ draw }, i) => { draw(0); totals[i].textContent = "–"; });
      for (const cell of results.querySelectorAll("tbody tr:not(:first-child) td")) cell.textContent = "–";
    }
    function restart(play) {
      clear(play);
      t.reset();
      cast.querySelector('[aria-pressed="true"]')?.click();
      out.sims.open().catch(() => {}); // The synchronized group reports failures through onError.
    }
    function failed(error) {
      clear();
      status.textContent = `Worker error: ${error.message}. Reset to retry.`;
    }
    async function step() {
      const clock = out.sims.clock;
      next.disabled = run.disabled = true;
      guesses.forEach(b => b.disabled = true);
      try { await clock.step(); }
      catch (error) { if (clock === out.sims.clock) failed(error); }
    }
    function stop() {
      out.sims.close();
      next.disabled = true;
      run.textContent = "Rerun";
    }
    function toggle() {
      const clock = out.sims.clock;
      if (!clock) return restart(true);
      if (clock.running) return stop();
      guesses.forEach(b => b.disabled = true);
      next.disabled = true;
      run.textContent = "Stop";
      clock.start();
    }
    function show(batch, { step: day }) {
      const states = runs.map(({ arm }) => batch[arm].state);
      const unit = Math.max(1, Math.ceil(Math.max(...states.map(state => state.pending)) / 4));
      scale.textContent = unit === 1 ? "1 envelope = 1 task" : `Up to ${unit} tasks per envelope`;
      states.forEach((state, i) => {
        trays[i].draw(Math.ceil(state.pending / unit));
        if (day && totals[i].textContent !== String(state.pending) &&
            !window.CracktroDeck.reducedMotion() && !results.closest(".still, .motion-off")) {
          trays[i].tray.animate([{ transform: "translateY(-8px)" }, { transform: "none" }], 220);
        }
        totals[i].textContent = state.pending;
        fields.forEach(([key], j) => results.tBodies[0].rows[j + 1].cells[i + 1].textContent = state[key]);
      });
      status.textContent = `Worker rerun · seed ${seed} · day ${day}/${steps}`;
      guesses.forEach(b => b.disabled = day > 0);
      run.disabled = false;
      next.disabled = out.sims.clock.running;
      if (day === steps) {
        const answer = batch["Easy reporting"].state.pending ? "work left" : "empty";
        status.textContent += ` · Easy reporting: ${answer}`;
        stop();
      } else if (!day && autoplay) toggle();
    }
    const out = slide({
      group: "communities", kicker: "Synthetic study · Phishing reports",
      title: "Can the same desk keep up with more reports?",
      lede: `Will the Easy reporting inbox be empty by day ${steps}?`,
      towns: [t],
      stage: h("div", { class: "rt-stage" }, cast, t.el),
      side: [
        h("div", { class: "rt-tags" }, "Your call:",
          h("div", { class: "rt-seg", role: "group", "aria-label": "Predict the Easy reporting inbox" }, guesses),
          next, run, reset),
        status, results,
        h("p", {}, "Start with one responder. Make reporting easier, staff the desk with three people or keep it open around the clock."),
        h("p", { class: "rt-note" }, "Benign cases come from a separate run without phishing. No real incident rates. ",
          h("a", { href: "../studies.html#phishing-epidemic", target: "_blank", rel: "noopener" },
            "Investigate in Attempts → Explore ↗")),
      ],
      enter: () => clear(),
      notes: "What: A prediction challenge with four simulated response desks, not measured incident rates.\nWhy: Reviewing reports and checking evidence compete for the same responders. A full inbox alone cannot tell us how many people were affected.\nWhen: Predict the easy reporting backlog, step a day, then run to the end and compare people affected with benign cases flagged in the clean twin.",
    });
    return window.CracktroSim.attach(out, {
      sims: Object.fromEntries(runs.map(({ arm, model, seed, config }) => [arm, { model, seed, config }])),
      sync: true, autostart: false, onError: failed,
      ready(handles, _slide, clock) {
        // Stop at the last day even if painting is delayed in a background tab.
        handles[recipe.reference].subscribe(snapshot => {
          if (snapshot.position.step === steps) clock.pause().catch(() => {});
        });
        clock.onFrame(show);
      },
    });
  },
});
