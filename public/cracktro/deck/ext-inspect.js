window.CracktroDeck.slide({
  id: "ext-inspect",
  scope: true,
  css: `
    .s-ext-inspect { --xi-fail: var(--rt-red); --xi-pass: var(--rt-green); --xi-mark: var(--rt-blue); }
    body.light .s-ext-inspect {
      --rt-fg: #1f2328; --rt-muted: #424a53; --rt-line: #d1d9e0; --rt-panel: #f6f8fa; --rt-panel-2: #fff;
      --rt-blue: #0550ae; --rt-green: #116329; --rt-orange: #953800; --rt-purple: #6639ba;
      --xi-fail: #a40e26; --xi-pass: #116329; --xi-mark: #0550ae;
    }
    .s-ext-inspect [hidden] { display: none !important; }
    .s-ext-inspect .cr-lede { color: var(--rt-muted); }
    .s-ext-inspect .rt-body { grid-template-columns: 560px 1fr; }
    .s-ext-inspect .rt-side { gap: 14px; min-height: 0; overflow: auto; padding: 4px; }
    .s-ext-inspect .rt-bar { flex-wrap: wrap; }
    .s-ext-inspect .xi-label { margin: 0; color: var(--rt-muted); font: 700 18px/1.3 var(--mono); text-transform: uppercase; }
    .s-ext-inspect table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    .s-ext-inspect th, .s-ext-inspect td { padding: 9px 10px; border-top: 2px solid var(--rt-line); text-align: left; vertical-align: top; font-size: 21px; line-height: 1.3; }
    .s-ext-inspect thead th { color: var(--rt-muted); font: 700 18px/1.25 var(--mono); }
    .s-ext-inspect thead th:first-child { width: 27%; }
    .s-ext-inspect tbody th { color: var(--rt-muted); font-weight: 600; }
    .s-ext-inspect td small { display: block; color: var(--rt-muted); font-size: 18px; }
    .s-ext-inspect td[data-state="failure"] b { color: var(--xi-fail); }
    .s-ext-inspect td[data-state="success"] b { color: var(--xi-pass); }
    .s-ext-inspect tr.xi-advice th, .s-ext-inspect tr.xi-advice td { border-top: 3px solid var(--xi-mark); background: var(--rt-panel); }
    .s-ext-inspect tr.xi-advice td.xi-quote b { color: var(--rt-fg); }
    .s-ext-inspect .xi-status { margin: 0; min-height: 2.6em; color: var(--rt-fg); font-size: 22px; line-height: 1.35; }
    .s-ext-inspect .xi-controls { display: flex; flex-wrap: wrap; gap: 10px; }
    .s-ext-inspect .rt-btn:focus-visible, .s-ext-inspect summary:focus-visible { outline: 3px solid var(--xi-mark); outline-offset: 3px; }
    .s-ext-inspect details { width: 100%; min-width: 0; color: var(--rt-muted); font-size: 19px; }
    .s-ext-inspect summary { width: fit-content; cursor: pointer; }
    .s-ext-inspect details p { margin: 10px 0; line-height: 1.35; }
    .s-ext-inspect details code { color: var(--rt-fg); font: 500 17px/1.3 var(--mono); }
    .s-ext-inspect pre.rt-code { box-sizing: border-box; width: 100%; margin: 0; font-size: 16px; line-height: 1.25; max-height: 360px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
  `,
  build: ({ h, town, slide, button, json }) => {
    // Synthetic triage desk: the same data and seed in both towns.
    const data = {
      name: "demo/triage-desk",
      branch: { name: "main", status: "success" },
      issues: [
        { id: "i1", number: 4, title: "Login fails on Safari 17", state: "open", labels: ["bug"], assignee: "mona" },
        { id: "i2", number: 5, title: "Export results as CSV", state: "open", labels: ["enhancement"], assignee: "copilot" },
        { id: "i3", number: 6, title: "Document keyboard shortcuts", state: "open", labels: ["documentation"] },
      ],
      pulls: [
        { id: "p1", number: 11, title: "Fix Safari cookie flag", state: "open", branch: "fix/safari-cookie", closes: "i1",
          checks: "failure", review: "pending", health: 48, size: 120, author: "copilot" },
        { id: "p2", number: 12, title: "CSV export button", state: "open", branch: "feat/csv-export", closes: "i2",
          checks: "success", review: "pending", health: 82, size: 260, author: "claude" },
        { id: "p3", number: 13, title: "Shortcut cheat sheet", state: "open", branch: "docs/shortcuts", closes: "i3",
          checks: "success", review: "approved", health: 91, size: 40, author: "mona" },
      ],
      people: [
        { id: "dev01", avatar: "mona", label: "Ada", script: "idle" },
        { id: "dev02", avatar: "ducky", label: "Bo", script: "idle" },
      ],
    };
    const ADVICE = "Before you review";
    const manifest = { version: 1, id: "demo.review-notes", contributes: [
      { id: "failing-prs", point: "picker.views", view: { heading: "Failing pull requests", filter: { kind: "pull", state: "open", checks: "failure" } } },
      { id: "advice", point: "inspector.sections", widget: { type: "section", label: ADVICE,
        visible: { itemInPicker: "failing-prs" },
        value: { template: "Checks are failing on {itemRef}. Ask {itemAuthor} to fix them before anyone reviews." } } },
    ] };
    const game = { game: "town", seed: "ext-inspect" };
    const view = { motion: false, sound: false, minimap: { open: false } };
    const towns = [false, true].map(ext => town({
      title: ext ? "With extension" : "Without",
      config: { data, game, view, ...(ext && { extensions: [manifest] }) },
      hint: ext ? "One manifest added. Play enters the town; Shift+Esc returns." : "Built-in inspector only. Same data and seed.",
    }));

    const text = el => (el?.textContent || "").replace(/\s+/g, " ").trim();
    const cell = () => h("td", {}, h("b", {}, "…"), h("small", {}));
    const rows = {
      checks: ["Checks", cell(), cell()],
      review: ["Review", cell(), cell()],
      state: ["Pull request", cell(), cell()],
      advice: [ADVICE, cell(), cell()],
    };
    const tr = (key, cls) => h("tr", { class: cls }, h("th", { scope: "row" }, rows[key][0]), rows[key][1], rows[key][2]);
    const adviceRow = tr("advice", "xi-advice");
    rows.advice[2].classList.add("xi-quote");
    const ledgerLabel = h("p", { class: "xi-label", id: "xi-ledger-label" }, "Synthetic · demo/triage-desk · PR #11");
    const ledger = h("table", { "aria-labelledby": "xi-ledger-label" },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "PR #11"),
        h("th", { scope: "col" }, "Without"), h("th", { scope: "col" }, "With extension"))),
      h("tbody", {}, tr("checks"), tr("review"), tr("state"), adviceRow));
    const status = h("p", { class: "xi-status", role: "status", "aria-live": "polite" });

    let step = 0, interval = 0, busy = false, recorded = false;
    const seen = [null, null];
    const live = [null, null];
    const shown = [false, false];
    const framed = [null, null];

    function put(td, value, note = "", state = "") {
      const [b, small] = td.children;
      if (b.textContent !== value) b.textContent = value;
      if (small.textContent !== note) small.textContent = note;
      if (td.dataset.state !== state) td.dataset.state = state;
    }
    const CHECKS = { failure: "Failing", success: "Passing", pending: "Running", running: "Running" };
    const REVIEW = { pending: "Waiting for review", approved: "Approved", changes: "Changes requested" };
    function read(i) {
      const t = towns[i], w = t.win(), v = w?.town?.viewer;
      if (!v) return null;
      if (seen[i] !== w) {
        seen[i] = w; shown[i] = false;
        if (step === 2) setChecks("success", [i]);
        else if (step === 1) inspect(i);
        else point(i);
      }
      const pull = w.RepoTown.query("town", { what: "entity", ref: "#11" });
      const dlg = w.document.querySelector("dialog[open], .ccity-details:not([hidden])");
      const section = [...(dlg?.querySelectorAll(".ccity-inspector > *") ?? [])].find(n => text(n.firstElementChild) === ADVICE);
      const advice = section ? text(section.lastElementChild) : "";
      // Scroll both inspectors toward Related work, just above where the section appears (or to the end, so the
      // Review required rows line up), once per render. Never scroll the deck.
      const anchor = dlg && [...dlg.querySelectorAll("*")].find(n => !n.childElementCount && text(n) === "Related work");
      if (anchor && framed[i] !== anchor) {
        framed[i] = anchor;
        for (let box = anchor.parentElement; box && box !== dlg.parentElement; box = box.parentElement) {
          if (box.scrollHeight > box.clientHeight + 4) { box.scrollTop += anchor.getBoundingClientRect().top - box.getBoundingClientRect().top - 24; break; }
        }
      }
      if (advice && pull?.checks === "failure") shown[i] = advice;
      return { pull, open: !!dlg, advice };
    }
    function render(recorded = false) {
      for (let i = 0; i < 2; i++) {
        const r = recorded ? { pull: { checks: "success", review: "pending", state: "open" }, open: true, advice: "" } : live[i];
        const col = i + 1, pull = r?.pull;
        if (!pull && step === 2) { for (const k of Object.keys(rows)) put(rows[k][col], "Loading town…"); continue; }
        if (!pull) {
          // Until a town reports, show the shared starting data both towns load.
          const start = data.pulls[0];
          put(rows.checks[col], CHECKS[start.checks], "Starting data", start.checks);
          put(rows.review[col], REVIEW[start.review], "Starting data");
          put(rows.state[col], "Open", "Starting data");
          put(rows.advice[col], "Loading town…");
          continue;
        }
        const was = recorded || step === 2 ? "Failing before Fix checks" : "";
        put(rows.checks[col], CHECKS[pull.checks] ?? pull.checks, pull.checks === "success" ? was : "", pull.checks);
        put(rows.review[col], REVIEW[pull.review] ?? pull.review);
        put(rows.state[col], pull.state === "open" ? "Open" : pull.state, pull.state === "open" ? "Not merged" : "");
        const before = recorded ? (i ? "Checks are failing on #11. Ask Copilot to fix them before anyone reviews." : false) : shown[i];
        if (!r.open) put(rows.advice[col], "Inspector closed", "Press Inspect #11");
        else if (r.advice) put(rows.advice[col], `“${r.advice}”`, "Text only: no new rule or button");
        else if (before) put(rows.advice[col], "Gone", "Shown while checks failed; removed once they passed");
        else put(rows.advice[col], "No section", !i ? "No extension installed" : pull.checks === "failure" ? "Reading the inspector…" : "Hidden while checks pass");
      }
    }
    function observe() {
      if (document.body.classList.contains("cracktro-reading")) return;
      for (let i = 0; i < 2; i++) live[i] = read(i);
      const [a, b] = live;
      if (recorded && (!a?.pull || !b?.pull)) return;
      recorded = false;
      render();
      if (!a?.pull || !b?.pull) return void (status.textContent = "Loading both towns with the same data and seed…");
      const same = ["checks", "review", "state"].every(k => a.pull[k] === b.pull[k]);
      status.textContent = busy ? "Updating checks on #11 in both towns…"
        : !same ? "The towns differ: press Reset in a town or Restore failing checks."
        : step === 0 ? "Same failing PR in both towns: checks failing, waiting for review, open."
        : step === 1 ? (b.advice ? "Only the extended inspector adds advice. The PR’s state is identical." : "Open #11 in the extended town to read its section.")
        : a.pull.checks === "success" && !b.advice ? "Checks pass in both towns. The advice is gone; #11 is still open and waiting for review."
        : "Waiting for the towns to update…";
    }
    function inspect(i) {
      return towns[i].run(v => { v.closeVital?.(); v.closeIssue?.(); v.select("p1"); v.focus("p1"); v.inspect("p1"); });
    }
    // Step 0 shows #11 selected on the map; its inspector, and any extension section, opens at the Peak.
    function point(i) {
      return towns[i].run(v => { v.closeInspector?.(); v.select("p1"); v.focus("p1"); });
    }
    // Each step owns one world state: failing before Fix checks, passing after it.
    function setChecks(checks, which = [0, 1]) {
      busy = true;
      return Promise.all(which.map(i => towns[i].run((v, w) => {
        const s = w.RepoTown.toState(v.world.model);
        for (const p of s.pulls) if (p.id === "p1") p.checks = checks;
        v.world.update(w.JSON.parse(JSON.stringify(s)));
        return new Promise(r => w.setTimeout(() => { inspect(i); r(); }, 400));
      }))).finally(() => { busy = false; observe(); });
    }
    const fix = button("Fix checks on #11", null, { "aria-label": "Fix checks: make the failing checks on pull request #11 pass in both towns", onclick: () => setStep(2) });
    const restore = button("Restore failing checks", "reset", { "aria-label": "Make the checks on pull request #11 fail again in both towns", onclick: () => setStep(1) });
    const reinspect = button("Inspect #11", null, { "aria-label": "Open pull request #11 in both towns’ inspectors", onclick: () => { inspect(0); inspect(1); } });
    const controls = h("div", { class: "xi-controls", role: "group", "aria-label": "Change the world" }, fix, restore, reinspect);

    function setStep(n, act = true) {
      const from = step;
      const focus = document.activeElement;
      step = n;
      if (act && from === 0 && n > 0) { inspect(0); inspect(1); }
      if (act && from > 0 && n === 0) { point(0); point(1); }
      adviceRow.hidden = n === 0;
      fix.hidden = n !== 1;
      restore.hidden = n !== 2;
      reinspect.hidden = n === 0;
      if (act && from === 2 && n < 2) setChecks("failure");
      if (act && from < 2 && n === 2) setChecks("success");
      if (focus === fix && n === 2) restore.focus({ preventScroll: true });
      if (focus === restore && n < 2) fix.focus({ preventScroll: true });
      observe();
    }

    const summary = h("summary", {}, "Manifest and authoring details");
    const details = [
      h("p", {}, h("code", {}, "picker.views"), " defines a saved search, Failing pull requests. ",
        h("code", {}, "inspector.sections"), " shows a Before you review section only while the inspected PR matches it (",
        h("code", {}, "itemInPicker"), "). The section is text: it adds no button, check or review rule."),
      json(manifest, { "aria-label": "inspector.sections manifest" }),
      h("p", {}, "The same points also add saved searches, Buildings list headings, tooltip facts, release and dependency advice, and issue-form layouts. See Reading for the full list."),
    ];
    // While open, the manifest takes the ledger's place so the column stays on stage.
    const more = h("details", { ontoggle: () => {
      more.replaceChildren(summary, ...(more.open ? details : []));
      for (const el of [ledgerLabel, ledger, status]) el.hidden = more.open;
    } }, summary);

    const sl = slide({
      group: "extend",
      kicker: "Synthetic town · Extending RepoTown",
      title: "Failing checks surface review advice without changing review rules",
      lede: "Same PR #11, same data and seed. Only the right-hand town loads the manifest.",
      side: [ledgerLabel, ledger, status, controls, more],
      towns,
      enter(dir) {
        for (let i = 0; i < 2; i++) { seen[i] = null; live[i] = null; shown[i] = false; }
        step = 0; recorded = false; setStep(dir < 0 ? 2 : 0, false);
        interval = window.setInterval(observe, 300);
      },
      leave() { window.clearInterval(interval); more.open = false; },
      extra: {
        stepNav: true,
        steps: () => [step, 2],
        describe: i => [
          "PR #11 in both towns: checks failing, waiting for review, open.",
          "Only the extended inspector shows a Before you review section. The PR’s checks, review and state are identical.",
          "Fix checks: checks pass in both towns, the advice disappears, and #11 is still open and waiting for review.",
        ][i],
        onNext() { if (step === 2) return false; setStep(step + 1); return true; },
        onPrev() { if (!step) return false; setStep(step - 1); return true; },
        // Static frames show the recorded outcome until both live towns report the same step.
        still() {
          recorded = true;
          setStep(2);
          render(true);
          status.textContent = "Recorded after Fix checks: the advice is gone; #11 is still open and waiting for review.";
        },
      },
      notes: "What: The same synthetic PR #11, failing checks, in two towns with the same data and seed; only one has the manifest.\nWhy: The extension adds a Before you review note in the inspector. Checks, review and PR state stay identical, so it advises without changing rules.\nWhen: Press Fix checks to show the advice disappear while #11 still waits for review, then move on to actions that draft the next step.",
    });
    sl.el.classList.add("s-ext-inspect");
    return sl;
  },
});
