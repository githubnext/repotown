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
    /* One quiet Play per town, so neither competes with the ledger; hints move to the side note. */
    .s-ext-inspect .rt-bar { padding: 4px 10px; }
    .s-ext-inspect .rt-bar .rt-btn { padding: 4px 12px; font-size: 19px; }
    .s-ext-inspect .rt-bar .rt-btn.rt-primary { border-color: var(--rt-line); }
    .s-ext-inspect .rt-town .rt-hint { display: none; }
    .s-ext-inspect .xi-demo { margin: 0; color: var(--rt-muted); font-size: 18px; line-height: 1.35; }
    .s-ext-inspect .xi-record { grid-column: 1 / -1; display: none; align-content: start; gap: 14px; padding: 22px 24px;
      border: 2px solid var(--rt-line); border-radius: 16px; background: var(--rt-panel); }
    .s-ext-inspect.xi-still .rt-stage > .rt-town { display: none; }
    .s-ext-inspect.xi-still .xi-record { display: grid; }
    .s-ext-inspect.xi-still .xi-live-only { display: none !important; }
    .s-ext-inspect .xi-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
    .s-ext-inspect .xi-card { padding: 14px 16px; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel-2); }
    .s-ext-inspect .xi-card h3 { margin: 0 0 6px; color: var(--rt-fg); font: 700 24px/1.25 var(--sans); }
    .s-ext-inspect .xi-card th, .s-ext-inspect .xi-card td { font-size: 19px; padding: 8px 8px; }
    .s-ext-inspect .xi-card thead th:first-child { width: 30%; }
    .s-ext-inspect .xi-record > p { margin: 0; color: var(--rt-muted); font-size: 20px; }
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
    const ledgerLabel = h("p", { class: "xi-label xi-live-only", id: "xi-ledger-label" }, "Synthetic · demo/triage-desk · PR #11");
    const ledger = h("table", { class: "xi-live-only", "aria-labelledby": "xi-ledger-label" },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "PR #11"),
        h("th", { scope: "col" }, "Without"), h("th", { scope: "col" }, "With extension"))),
      h("tbody", {}, tr("checks"), tr("review"), tr("state"), adviceRow));
    const status = h("p", { class: "xi-status", role: "status", "aria-live": "polite" });

    let step = 0, interval = 0, busy = false, recorded = false;
    const seen = [null, null];
    const live = [null, null];
    const shown = [false, false];
    let framed = [null, null], frameUntil = 0, held = null;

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
        const was = recorded || step === 2 ? "Failing before the demo fix" : "";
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
    // Scroll both inspectors (the dialog itself scrolls) to the same offset: the content above Related work is
    // identical, so Related work lines up, and the first row under the sticky back bar is never cut. Reframe
    // briefly after each step or re-render, then leave the inspectors to the audience. Never scroll the deck.
    // Keep both inspectors on one scroll so Related work lines up, with the advice
    // and the Review required row above the sticky Review changes bar. A spacer above
    // Review changes in these two towns gives the shorter inspector room to scroll as far.
    function align() {
      if (step === 0) held = null;
      const dialogs = towns.map(t => t.win()?.document.querySelector("dialog.ccity-details[open]") ?? null);
      if (step === 0 || dialogs.some(d => !d)) return;
      const keys = dialogs.map(d => d.querySelector("dl"));
      if (performance.now() > frameUntil && keys.every((k, i) => k === framed[i])) return;
      framed = keys;
      for (const d of dialogs) if (!d.ownerDocument.getElementById("xi-room")) d.ownerDocument.head.append(Object.assign(d.ownerDocument.createElement("style"),
        { id: "xi-room", textContent: "dialog.ccity-details[open] > .ccity-review{margin-top:var(--xi-room,0px);box-shadow:0 24px 0 var(--_cc-bg)}" }));
      // Leave the advice's height blank above Review required in the inspector without it, so Related work
      // and the Review required rows line up at the Peak; the gap closes once the advice is gone.
      const merges = dialogs.map(d => {
        const m = d.querySelector(".ccity-merge");
        if (!m) return null;
        m.dataset.xiBase ??= String(parseFloat(getComputedStyle(m).marginTop) || 0);
        const y = m.getBoundingClientRect().top - d.getBoundingClientRect().top + d.scrollTop - (parseFloat(m.dataset.xiGap) || 0);
        return { m, y };
      });
      if (merges.every(Boolean)) {
        const target = Math.max(...merges.map(x => x.y));
        for (const { m, y } of merges) {
          const gap = Math.round(target - y);
          m.dataset.xiGap = String(gap);
          m.style.marginTop = gap ? `${+m.dataset.xiBase + gap}px` : "";
        }
      }
      const geo = dialogs.map(d => {
        const top = d.getBoundingClientRect().top;
        const bar = d.querySelector(".ccity-back-bar")?.getBoundingClientRect().bottom - top || 0;
        const review = d.querySelector(".ccity-review"), px = (el, k) => el ? parseFloat(getComputedStyle(el)[k]) || 0 : 0;
        const floor = d.clientHeight - (review?.offsetHeight ?? 0) - px(review, "bottom") - px(d, "paddingBottom");
        const room = parseFloat(d.style.getPropertyValue("--xi-room")) || 0;
        const at = el => el.getBoundingClientRect().top - top + d.scrollTop;
        const rows = [...(d.querySelector("dl")?.children ?? [])].filter(el => el.offsetHeight).map(el => [at(el), el.offsetHeight]);
        const last = d.querySelector(".ccity-merge");
        return { d, bar, rows, max: d.scrollHeight - d.clientHeight - room, need: last ? at(last) + last.offsetHeight - floor + 6 : 0 };
      });
      if (geo.some(g => !g.rows.length)) return;
      let scroll = Math.max(held ?? 0, ...geo.map(g => g.need));
      const cut = geo[0].rows.find(([y, hgt]) => y - scroll < geo[0].bar + 2 && y + hgt - scroll > geo[0].bar + 2);
      if (cut) scroll = cut[0] + cut[1] - geo[0].bar + 2;
      scroll = Math.max(0, Math.round(scroll));
      held = scroll;
      for (const { d, max } of geo) {
        d.style.setProperty("--xi-room", `${Math.max(0, scroll - max)}px`);
        if (Math.abs(d.scrollTop - scroll) > 1) d.scrollTop = scroll;
      }
    }
    function observe() {
      if (document.body.classList.contains("cracktro-reading")) return;
      for (let i = 0; i < 2; i++) live[i] = read(i);
      align();
      const [a, b] = live;
      if (recorded && (sl.el.classList.contains("xi-still") || !a?.pull || !b?.pull)) return;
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
      frameUntil = performance.now() + 4000;
      return towns[i].run(v => { v.closeVital?.(); v.closeIssue?.(); v.select("p1"); v.focus("p1"); v.inspect("p1"); });
    }
    // Step 0 shows #11 selected on the map; its inspector, and any extension section, opens at the Peak.
    function point(i) {
      return towns[i].run(v => { v.closeInspector?.(); v.select("p1"); v.focus("p1"); });
    }
    // Each step owns one world state: failing before the demo fix, passing after it.
    function setChecks(checks, which = [0, 1]) {
      busy = true;
      return Promise.all(which.map(i => towns[i].run((v, w) => {
        const s = w.RepoTown.toState(v.world.model);
        for (const p of s.pulls) if (p.id === "p1") p.checks = checks;
        v.world.update(w.JSON.parse(JSON.stringify(s)));
        return new Promise(r => w.setTimeout(() => { inspect(i); r(); }, 400));
      }))).finally(() => { busy = false; observe(); });
    }
    const fix = button("Demo: fix checks on #11", null, { "aria-label": "Slide demo control: set the checks on pull request #11 to passing in both towns", onclick: () => setStep(2) });
    const restore = button("Demo: restore failing checks", "reset", { "aria-label": "Slide demo control: set the checks on pull request #11 back to failing in both towns", onclick: () => setStep(1) });
    const reinspect = button("Inspect #11", null, { "aria-label": "Open pull request #11 in both towns’ inspectors", onclick: () => { inspect(0); inspect(1); } });
    const controls = h("div", { class: "xi-controls xi-live-only", role: "group", "aria-label": "Slide demo controls" }, fix, restore, reinspect);
    const demoNote = h("p", { class: "xi-demo xi-live-only" }, "Demo controls set #11’s checks directly in both towns; no workflow or CI runs. Play enters a town; Shift+Esc returns.");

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
      if (n > 0) frameUntil = performance.now() + 4000;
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

    // Static frames (PDF, rank captures) cannot show iframes: a labelled recording of the live run replaces the towns.
    const quote = "“Checks are failing on #11. Ask Copilot to fix them before anyone reviews.”";
    const recCard = (name, before, after) => h("div", { class: "xi-card" }, h("h3", {}, name),
      h("table", { "aria-label": `${name}: PR #11 before and after the demo fix` },
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Inspector"), h("th", { scope: "col" }, "Checks failing"), h("th", { scope: "col" }, "After demo fix"))),
        h("tbody", {},
          h("tr", {}, h("th", { scope: "row" }, "Checks"), h("td", { "data-state": "failure" }, h("b", {}, "Failing")), h("td", { "data-state": "success" }, h("b", {}, "Passing"))),
          h("tr", {}, h("th", { scope: "row" }, "Review"), h("td", {}, "Waiting for review"), h("td", {}, "Waiting for review")),
          h("tr", {}, h("th", { scope: "row" }, "Merge"), h("td", {}, "Review required"), h("td", {}, "Review required")),
          h("tr", { class: "xi-advice" }, h("th", { scope: "row" }, ADVICE), h("td", { class: "xi-quote" }, before), h("td", {}, after)))));
    const liveBack = button("Show live towns", "play", { "aria-label": "Replace the recording with the two live towns", onclick: () => {
      sl.el.classList.remove("xi-still"); recorded = false; observe(); } });
    const record = h("div", { class: "xi-record" },
      h("p", { class: "xi-label" }, "Synthetic · Recorded live run · same data and seed · PR #11 stays open"),
      h("div", { class: "xi-cards" },
        recCard("Without", h("b", {}, "No section"), h("b", {}, "No section")),
        recCard("With extension", h("b", {}, quote), h("b", {}, "Removed"))),
      h("p", {}, "Only the extended inspector adds advice, and only while checks fail. Nobody reviewed, approved or merged #11."),
      h("div", {}, liveBack));

    const sl = slide({
      group: "extend",
      kicker: "Synthetic town · Extending RepoTown",
      title: "Extension advice on a failing PR leaves review rules unchanged",
      lede: "Same PR #11, same data and seed. Only the right-hand town loads the manifest.",
      side: [ledgerLabel, ledger, status, controls, demoNote, more],
      stage: h("div", { class: "rt-stage rt-two" }, ...towns.map(t => t.el), record),
      towns,
      enter(dir) {
        for (let i = 0; i < 2; i++) { seen[i] = null; live[i] = null; shown[i] = false; }
        step = 0; recorded = false; sl.el.classList.remove("xi-still"); setStep(dir < 0 ? 2 : 0, false);
        interval = window.setInterval(observe, 300);
      },
      leave() { window.clearInterval(interval); more.open = false; },
      extra: {
        stepNav: true,
        steps: () => [step, 2],
        describe: i => [
          "PR #11 in both towns: checks failing, waiting for review, open.",
          "Only the extended inspector shows a Before you review section. The PR’s checks, review and state are identical.",
          "Demo fix: checks pass in both towns, the advice disappears, and #11 is still open and waiting for review.",
        ][i],
        onNext() { if (step === 2) return false; setStep(step + 1); return true; },
        onPrev() { if (!step) return false; setStep(step - 1); return true; },
        // Static frames show the recorded outcome until both live towns report the same step.
        still() {
          recorded = true;
          setStep(2);
          sl.el.classList.add("xi-still");
          render(true);
          status.textContent = "Recorded after the demo fix: the advice is gone; #11 is still open and waiting for review.";
        },
      },
      notes: "What: The same synthetic PR #11, failing checks, in two towns with the same data and seed; only one has the manifest.\nWhy: The extension adds a Before you review note in the inspector. Checks, review and PR state stay identical, so it advises without changing rules.\nWhen: Press the demo control Fix checks to show the advice disappear while #11 still waits for review, then move on to actions that draft the next step.",
    });
    sl.el.classList.add("s-ext-inspect");
    return sl;
  },
});
