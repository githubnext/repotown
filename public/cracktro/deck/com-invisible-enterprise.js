// The paired dashboards and measurements are synthetic; no production telemetry is used.
const model = new URL("../studies/invisible-enterprise-challenge.js", import.meta.url).href;
const measurements = [
  ["audit", "Randomized audit", "7 credits · 3 investigator hours"],
  ["provider", "Independent assessment", "8 credits · 4 investigator hours"],
  ["telemetry", "Expanded telemetry", "5 credits · 2 investigator hours"],
  ["retention", "Longer evidence retention", "3 credits · 1 investigator hour"],
  ["verification", "Verify closed repairs", "5 credits · 2 investigator hours"],
];
const format = value => value < 0 ? "—" : Math.round(value * 10) / 10;

window.CracktroDeck.slide({
  id: "com-invisible-enterprise",
  scope: true,
  css: `
    :scope { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #c9d1d9);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-accent: light-dark(#1a7f37, #3fb950);
      background: light-dark(#fff, transparent); }
    .rt-body { grid-template-columns: minmax(0, 1fr); gap: 0; }
    .rt-side { gap: 9px; width: 100%; max-width: 1180px; max-height: calc(100vh - 230px); margin: 0 auto;
      overflow: auto; padding: 12px 16px; border-radius: 18px; background: var(--rt-panel-2); font-size: 18px; }
    .rt-side .rt-note, .rt-status { font-size: 16px; line-height: 1.35; }
    .rt-table { table-layout: fixed; }
    .rt-table th, .rt-table td { padding: 6px 9px; vertical-align: middle; }
    .rt-table th { font: 600 17px/1.2 var(--sans); text-transform: none; letter-spacing: normal; color: var(--rt-fg); }
    .rt-table td { font: 600 18px/1.2 var(--mono); }
    .rt-table th:first-child { width: 32%; }
    .rt-table tr:nth-child(odd) { background: var(--rt-panel); }
    .rt-actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .rt-actions .rt-btn { font-size: 14px; }
    .rt-side button:disabled { cursor: default; color: var(--rt-muted); border-color: var(--rt-line); }
    .rt-side a { color: var(--rt-fg); text-underline-offset: 4px; }
    .rt-status { min-height: 2.8em; }
    .rt-budget { font: 600 18px/1.3 var(--mono); color: var(--rt-accent); }
  `,
  build({ h, slide, table, button }) {
    const tableRows = [
      ["Reported alerts", "alertsA", "alertsB"],
      ["Observed backlog", "backlogA", "backlogB"],
      ["Recorded coverage (%)", "coverageA", "coverageB"],
      ["Verified closeouts", "verifiedA", "verifiedB"],
      ["Revised estimate (conditions)", "estimateA", "estimateB"],
      ["Assumption range (conditions)", "lowerA", "upperA", "lowerB", "upperB"],
      ["New measured findings", "auditA", "auditB"],
      ["Hidden conditions revealed", "truthA", "truthB"],
    ];
    const cells = new Map();
    const rows = tableRows.map(([label, ...keys]) => {
      const values = keys.map(key => {
        const cell = h("span");
        cells.set(key, cell);
        return cell;
      });
      return [label, ...values];
    });
    const results = table(["Security Observatory", "Enterprise A", "Enterprise B"],
      rows.map(row => row.length === 2 ? row : row.length === 3 ? row :
        [row[0], h("span", { class: "range-a" }, row[1]), h("span", { class: "range-b" }, row[2])]));
    results.setAttribute("aria-label", "Two matched synthetic security dashboards, estimates and measurement results");
    results.setAttribute("data-cr-chart", "invisible-enterprise");
    const rangeRow = results.tBodies[0].rows[5];
    rangeRow.cells[1].replaceChildren(h("span", { class: "range-a" }, cells.get("lowerA"), " – ", cells.get("upperA")));
    rangeRow.cells[2].replaceChildren(h("span", { class: "range-b" }, cells.get("lowerB"), " – ", cells.get("upperB")));
    const revealedRow = results.tBodies[0].rows[7];
    revealedRow.hidden = true;

    const budget = h("p", { class: "rt-budget", role: "status", "aria-live": "polite" });
    const status = h("p", { class: "rt-status", role: "status", "aria-live": "polite", "aria-atomic": "true" });
    const measurementButtons = measurements.map(([id, label, cost]) => button(`${label} · ${cost}`, null, {
      title: `Purchase ${label} for both synthetic enterprises`,
      onclick: () => purchase(id),
    }));
    const measureGroup = h("div", { class: "rt-actions", role: "group", "aria-label": "Purchase additional measurements" },
      measurementButtons);
    const diagnosisButtons = ["A", "B", "equal"].map((choice, index) => button(
      ["A has more hidden debt", "B has more hidden debt", "Still indistinguishable"][index], null, {
        onclick: () => commit(choice),
      }));
    const diagnosisGroup = h("div", { class: "rt-actions", role: "group", "aria-label": "Commit a diagnosis before revealing ground truth" },
      diagnosisButtons);
    const reset = button("Reset challenge", "reset", {
      onclick: () => window.CracktroDeck.deck().go("com-invisible-enterprise", { restart: true }),
    });
    let activeWorker, unsubscribe, waiting = false, rendered;

    function render(state) {
      rendered = state;
      const numeric = ["alertsA", "alertsB", "backlogA", "backlogB", "coverageA", "coverageB",
        "verifiedA", "verifiedB", "estimateA", "estimateB", "lowerA", "upperA", "lowerB", "upperB",
        "auditA", "auditB", "truthA", "truthB"];
      for (const key of numeric) cells.get(key).textContent = format(state[key]);
      revealedRow.hidden = !state.revealed;
      budget.textContent = `${state.remainingCredits} credits left · ${state.remainingHours} investigator hours left · ` +
        `${state.samples} measurements purchased`;
      status.textContent = state.revealed ?
        `Diagnosis ${state.correct ? "correct" : "not supported"}. Ground truth: A had ${state.truthA}, B had ${state.truthB} active or unverified conditions.` :
        state.samples ? `${state.measurement} returned ${state.auditA} findings for A and ${state.auditB} for B. Estimates remain uncertain; commit only after choosing your evidence.` :
          "The dashboards match on reported alerts, backlog and recorded coverage. Select a measurement, or commit that the evidence cannot distinguish them.";
      measurementButtons.forEach((control, index) => {
        const [id] = measurements[index], [credits, hours] = { audit: [7, 3], provider: [8, 4], telemetry: [5, 2],
          retention: [3, 1], verification: [5, 2] }[id];
        control.disabled = waiting || state.committed || state.purchased.split(",").includes(id) ||
          state.remainingCredits < credits || state.remainingHours < hours;
      });
      diagnosisButtons.forEach(control => { control.disabled = waiting || state.committed; });
      reset.disabled = waiting;
    }

    async function purchase(measurement) {
      if (!activeWorker || waiting || !rendered) return;
      waiting = true;
      render(rendered);
      let failure;
      try {
        const state = await activeWorker.commands.Measure({ measurement });
        if (activeWorker === out.sims.sims?.challenge) render(state);
      } catch (error) {
        failure = `Measurement failed: ${error.message}`;
      } finally {
        waiting = false;
        if (rendered) render(rendered);
        if (failure) status.textContent = failure;
      }
    }

    async function commit(choice) {
      if (!activeWorker || waiting || !rendered) return;
      waiting = true;
      render(rendered);
      let failure;
      try {
        const state = await activeWorker.commands.Commit({ choice });
        if (activeWorker === out.sims.sims?.challenge) render(state);
      } catch (error) {
        failure = `Diagnosis could not be committed: ${error.message}`;
      } finally {
        waiting = false;
        if (rendered) render(rendered);
        if (failure) status.textContent = failure;
      }
    }

    const out = slide({
      group: "communities",
      kicker: "The Invisible Enterprise · Registered study",
      title: "Two dashboards. One diagnosis.",
      lede: "Reported alerts look the same. What should you measure before deciding which enterprise is carrying more hidden security debt?",
      side: [
        h("p", { class: "rt-note" }, "Both synthetic enterprises begin with the same reported alerts, observed backlog and recorded coverage. The estimates are deliberately broad because silence is not evidence of safety."),
        results,
        h("h3", {}, "Buy information"),
        measureGroup,
        budget,
        h("h3", {}, "Commit before the reveal"),
        diagnosisGroup,
        status,
        h("div", { class: "rt-actions" }, reset,
          h("a", { class: "rt-btn", href: "../studies.html#invisible-enterprise", target: "_blank", rel: "noopener" },
            "Explore the registered study ↗"),
          h("a", { class: "rt-btn", href: "../security-governor.html", target: "_blank", rel: "noopener" },
            "Compare governance policies ↗")),
      ],
      enter() {
        unsubscribe?.();
        unsubscribe = null;
        activeWorker = null;
        rendered = null;
        waiting = true;
        status.textContent = "Starting the blinded challenge…";
        revealedRow.hidden = true;
      },
      leave() {
        unsubscribe?.();
        unsubscribe = null;
        activeWorker = null;
        rendered = null;
      },
      notes: `What: Two conditioned synthetic dashboards begin with identical reported alerts, backlog and coverage, but different hidden condition loads.
Why: Detection, reporting and verification are uncertain. Additional evidence costs credits and investigator time; no instrument can identify every latent quantity.
When: Purchase one or more measurements, revise your estimate, and commit A, B or indistinguishable before the worker reveals the synthetic ground truth.`,
    });

    return window.CracktroSim.attach(out, {
      sims: { challenge: { model, seed: 7, config: {} } },
      autostart: false,
      onError(error) {
        waiting = false;
        status.textContent = `Challenge worker unavailable: ${error.message}`;
      },
      ready({ challenge }) {
        activeWorker = challenge;
        if (challenge.status !== "READY") {
          activeWorker = null;
          waiting = false;
          status.textContent = "Challenge worker did not initialize.";
          return;
        }
        unsubscribe = challenge.subscribe(snapshot => {
          if (activeWorker !== challenge || !snapshot?.state) return;
          waiting = false;
          try {
            render(snapshot.state);
          } catch (error) {
            activeWorker = null;
            waiting = false;
            unsubscribe?.();
            unsubscribe = null;
            status.textContent = `Challenge could not render: ${error.message}`;
          }
        });
      },
    });
  },
});
