window.CracktroDeck.slide({
  id: "world-work",
  css: `
    .s-world-work .rt-side { gap: 12px; }
    .s-world-work .s-ww-tabs { display: flex; flex-wrap: wrap; gap: 8px; }
    .s-world-work .s-ww-tabs button { font: 600 19px/1 var(--sans, inherit); padding: 10px 14px; border-radius: 999px;
      border: 2px solid var(--rt-line); background: var(--rt-panel); color: var(--rt-fg); cursor: pointer; }
    .s-world-work .s-ww-tabs button[aria-selected="true"] { border-color: var(--rt-accent, var(--rt-green)); box-shadow: inset 0 -4px 0 var(--rt-accent, var(--rt-green)); }
    .s-world-work .s-ww-tabs button:focus-visible { outline: 4px solid var(--rt-blue); outline-offset: 2px; }
    .s-world-work .s-ww-entry { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 0; font-size: 19px; line-height: 1.3; }
    .s-world-work .s-ww-entry dt { color: var(--rt-accent, var(--rt-green)); font: 700 18px/1.4 var(--mono); text-transform: uppercase; letter-spacing: .06em; }
    .s-world-work .s-ww-entry dd { margin: 0; color: var(--rt-fg); }
    .s-world-work .s-ww-entry code { font: 18px var(--mono); color: var(--rt-muted); }
    .s-world-work .s-ww-label { margin: 0; color: var(--rt-muted); font: 600 18px/1.2 var(--mono); letter-spacing: .06em; text-transform: uppercase; }
    .s-world-work .rt-cards { gap: 6px; overflow: visible; }
    .s-world-work .rt-cards[hidden] { display: none; }
    .s-world-work .rt-card { padding: 4px 10px; gap: 0 8px; grid-template-columns: auto 1fr; align-content: start; }
    .s-world-work .rt-card .rt-glyph { grid-row: span 2; font: 700 18px/1.3 var(--mono); color: var(--rt-muted); }
    .s-world-work .rt-card b { font-size: 19px; line-height: 1.2; }
    .s-world-work .rt-card small { font-size: 18px; line-height: 1.2; }
    .s-world-work .s-ww-live { margin: 0; min-height: 2.5em; font: 18px/1.3 var(--mono); color: var(--rt-fg); white-space: pre-line; }
    .s-world-work .s-ww-live span { color: var(--rt-muted); }
    .s-world-work .s-ww-watch, .s-world-work .s-ww-ladder { display: grid; gap: 12px; }
    .s-world-work .s-ww-watch[hidden], .s-world-work .s-ww-ladder[hidden] { display: none; }
    .s-world-work .s-ww-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; counter-reset: st; }
    .s-world-work .s-ww-steps li { display: grid; grid-template-columns: 34px 1fr; gap: 0 10px; padding: 6px 10px; border: 2px solid var(--rt-line);
      border-radius: 10px; background: var(--rt-panel); font-size: 19px; line-height: 1.25; color: var(--rt-muted); }
    .s-world-work .s-ww-steps li b { color: var(--rt-fg); font-weight: 600; }
    .s-world-work .s-ww-steps li .m { font: 700 18px/1.25 var(--mono); grid-row: span 2; }
    .s-world-work .s-ww-steps li.now { border-color: var(--rt-accent, var(--rt-green)); box-shadow: inset 6px 0 0 var(--rt-accent, var(--rt-green)); color: var(--rt-fg); }
    .s-world-work .s-ww-steps li.now b { font-weight: 800; }
    .s-world-work .s-ww-ctl { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .s-world-work .s-ww-ctl .rt-btn[disabled] { opacity: .5; cursor: default; }
  `,
  build: (k) => {
    const { h, town, slide, tags, tag, inventory, button } = k;

    // State ladder town: one entity per drawn state, nothing walks or works, the clock is paused.
    const ladder = {
      data: {
        name: "demo/work-yard",
        branch: { name: "main", status: "success" },
        issues: [
          { id: "i-open", number: 1, title: "Search ignores accents", state: "open", labels: ["bug"],
            related: [{ relation: "blockedBy", ref: "#2" }] },
          { id: "i-mine", number: 2, title: "Normalize Unicode input", state: "open", assignee: "mona", labels: ["enhancement"] },
          { id: "i-done", number: 3, title: "Add a search box", state: "closed", closeReason: "completed" },
          { id: "i-skip", number: 4, title: "Rewrite in another language", state: "closed", closeReason: "not planned" },
        ],
        codeScanning: [
          { id: "cs-high", number: 7, title: "Reflected cross-site scripting", rule: "js/reflected-xss", severity: "critical", path: "src/search.js", line: 42, state: "open" },
          { id: "cs-warn", number: 8, rule: "js/unsafe-regex", severity: "warning", path: "src/query.js", line: 9, state: "open" },
          { id: "cs-fixed", number: 9, rule: "js/sql-injection", severity: "high", path: "src/db.js", line: 12, state: "fixed" },
          { id: "cs-dismissed", number: 10, rule: "js/unused-local", severity: "note", path: "src/util.js", line: 3, state: "dismissed" },
        ],
        features: [
          { id: "f-plan", title: "Saved searches" },
          { id: "f-build", title: "Search filters" },
          { id: "f-block", title: "Search ranking" },
          { id: "f-ship", title: "Search index" },
        ],
        pulls: [
          { id: "p-draft", number: 21, title: "Fuzzy matching spike", state: "draft", checks: "pending", author: "claude", size: 60 },
          { id: "p-wait", number: 22, title: "Accent folding", state: "open", review: "pending", checks: "success", author: "ducky", size: 80, closes: "i-open" },
          { id: "p-run", number: 23, title: "Faster tokenizer", state: "open", review: "approved", checks: "running", author: "mona", size: 120 },
          { id: "p-fail", number: 24, title: "Highlight matches", state: "open", review: "approved", checks: "failure", author: "copilot", size: 90 },
          { id: "p-ready", number: 25, title: "Normalize Unicode", state: "open", review: "approved", checks: "success", author: "copilot", size: 70, closes: "i-mine" },
          { id: "p-small", number: 26, title: "Fix a typo", state: "merged", review: "approved", checks: "success", author: "mona", size: 4, health: 95 },
          { id: "p-large", number: 27, title: "New search engine", state: "merged", review: "approved", checks: "success", author: "mona", size: 3000, health: 90 },
          { id: "fb-1", number: 31, title: "Filter model", state: "merged", feature: "f-build", review: "approved", checks: "success", author: "mona", size: 100, health: 90 },
          { id: "fb-2", number: 32, title: "Filter sidebar", state: "draft", feature: "f-build", checks: "pending", author: "ducky", size: 140 },
          { id: "fx-1", number: 41, title: "Ranking signals", state: "merged", feature: "f-block", review: "approved", checks: "success", author: "mona", size: 90, health: 88 },
          { id: "fx-2", number: 42, title: "Ranking weights", state: "open", feature: "f-block", review: "pending", checks: "success", author: "ducky", size: 60 },
          { id: "fx-3", number: 43, title: "Ranking UI", state: "open", feature: "f-block", review: "approved", checks: "success", author: "copilot", size: 80 },
          { id: "fs-1", number: 51, title: "Index schema", state: "merged", feature: "f-ship", review: "approved", checks: "success", author: "mona", size: 120, health: 92 },
          { id: "fs-2", number: 52, title: "Quick cache hack", state: "merged", feature: "f-ship", review: "approved", checks: "success", author: "pi", size: 50, health: 28 },
          { id: "fs-3", number: 53, title: "Abandoned rewrite", state: "closed", feature: "f-ship", author: "ducky", size: 200 },
        ],
      },
      game: { game: "town", seed: "work-yard" },
      view: { motion: false },
    };

    // One pull request to walk through its states: a floor on a feature whose base has already merged.
    const watch = {
      data: {
        name: "demo/one-pr",
        branch: { name: "main", status: "success" },
        issues: [{ id: "i-cart", number: 5, title: "Checkout loses the cart on reload", state: "open", labels: ["bug"] }],
        features: [{ id: "f-checkout", title: "Checkout redesign" }],
        pulls: [
          { id: "w-base", number: 60, title: "Checkout layout", state: "merged", feature: "f-checkout", review: "approved", checks: "success", author: "mona", size: 90, health: 90 },
          { id: "w-pr", number: 61, title: "Persist the cart", state: "draft", feature: "f-checkout", checks: "pending", author: "copilot", size: 240, health: 86, closes: "i-cart" },
        ],
      },
      game: { game: "town", seed: "one-pr" },
      view: { motion: false, select: "w-pr", focus: "w-pr" },
    };

    const districts = [["issues"], ["pulls", "features"], ["pulls", "features"], ["codeScanning", "agents", "sessions"]];
    let mode = 0, active = 1;
    function yard(i) {
      const data = ladder.data;
      const features = i === 2 ? data.features : data.features.filter(f => f.id === "f-block" || f.id === "f-ship");
      const pulls = data.pulls.filter(p => p.feature ? features.some(f => f.id === p.feature) : i === 1);
      return { districts: districts[i], config: { ...ladder, data: { ...data, pulls, features } } };
    }
    const t = town({ title: "Work item towns", flags: ["cityTime"],
      variants: [{ label: "State ladder", ...yard(active), flags: ["cityTime"] },
        { label: "Watch one PR", config: watch, districts: ["issues", "pulls", "features"], flags: ["cityTime"] }],
      hint: "Clock paused so states hold still. Pick a state card to centre the real building, or press Play to explore.",
      onVariant: i => { mode = i; ladderBox.hidden = i !== 0; watchBox.hidden = i !== 1; step = 0; renderSteps(); setTimeout(frame); } });
    // Frame the work yard (or the one PR) rather than the whole map.
    const frame = () => t.run((v, w) => {
      if (!w.RepoTown.query("town", "state").time) w.RepoTown.advanceTime("town", { game: 1 });
      const refs = mode === 0 ? KINDS[active].states.map(s => s.id) : ["w-pr", "w-base", "i-cart"];
      v.fitEntities(refs.filter(id => v.locate(id)));
    });

    // ----- Encyclopedia entries and state ladders -----
    const c = (name, glyph, text, id) => ({ name, glyph, text, id });
    const KINDS = [
      { name: "Issue", entry: [
        ["Is", "Planned work: a zoned plot, its Octicon on the ground, nothing built."],
        ["You", "File on a free lot (I); click to edit, assign, comment or close."],
        ["Links", "Closed by PRs; blocked by, parent, mentions in Related work."],
        ["Play", "Assign Copilot: its coding agent walks over and opens a draft PR."],
      ], states: [
        c("Open", "◉", "Survey stakes at the corners", "i-open"),
        c("Assigned", "▲", "Cones and a site trailer", "i-mine"),
        c("Completed", "✓", "Purple check, stakes gone", "i-done"),
        c("Not planned", "⊘", "Grey slash on the plot", "i-skip"),
      ] },
      { name: "Pull request", entry: [
        ["Is", "A construction; its id picks the design, more lines add height."],
        ["You", "Select it for checks, review, health and blockers."],
        ["Links", "Closes an issue; a floor of a feature, in dependency order."],
        ["Play", "Residents review, repair and merge it once approved and green."],
      ], states: [
        c("Draft", "▢", "Wireframe of its design", "p-draft"),
        c("Awaiting approval", "▤", "Amber tape round the base", "p-wait"),
        c("Checks running", "◌", "A glowing light on the roof", "p-run"),
        c("Checks failing", "!", "Red light and ! by its sign", "p-fail"),
        c("Ready to merge", "▲", "Walls, crane, no tape", "p-ready"),
        c("Merge conflict", "✕", "Red tape, cross: lower floor open", "fx-3"),
        c("Merged", "■", "Lit windows, crane gone", "fs-1"),
        c("Low health", "▥", "Walls tint red, crack below 50", "fs-2"),
        c("Closed", "░", "Rubble beside its feature", "fs-3"),
        c("Small change", "▫", "4 lines: an apartment", "p-small"),
        c("Large change", "▉", "3,000 lines: same design, taller", "p-large"),
      ] },
      { name: "Feature", entry: [
        ["Is", "A building whose floors are its pull requests, bottom first."],
        ["You", "Select it for floor counts, blockers and mean health."],
        ["Links", "Pull requests join it; issues can be filed about it."],
        ["Play", "One unapproved or unmerged floor holds up all floors above."],
      ], states: [
        c("Planned", "▢", "Lobby and an outline, no floors", "f-plan"),
        c("Building", "⚒", "Open or draft floors, crane", "f-build"),
        c("Blocked", "⊘", "A floor awaits approval", "f-block"),
        c("Shipped", "■", "All floors merged or closed", "f-ship"),
      ] },
      { name: "Code scanning", entry: [
        ["Is", "A code scanning alert: a shield-marked hazard plot."],
        ["You", "Read rule and location; Create agent session drafts a fix."],
        ["Links", "Sits in the Issues district; never opens the issue editor."],
        ["Play", "Fenced off until the alert is fixed or dismissed."],
      ], states: [
        c("Open, critical", "⚠", "Barriers, tall red beacons", "cs-high"),
        c("Open, warning", "⚠", "Barriers, short beacons", "cs-warn"),
        c("Fixed", "✓", "Shield check, fence gone", "cs-fixed"),
        c("Dismissed", "✕", "Shield cross, fence gone", "cs-dismissed"),
      ] },
    ];

    const live = h("p", { class: "s-ww-live", "aria-live": "polite" }, h("span", {}, "Live: "), "pick a state");
    const fmt = e => {
      const s = e.stack ?? {};
      const bits = [`${e.ref || e.id} ${e.state}`];
      if (e.kind === "pull") {
        if (e.checks) bits.push(`checks ${e.checks}`);
        if (e.review) bits.push(e.review === "approved" ? "approved" : `review ${e.review}`);
        if (e.health != null) bits.push(`health ${e.health}`);
        bits.push(`${e.size} lines`);
        const flag = s.conflict ? "conflict" : s.blocked ? "blocked" : s.ready ? "ready" : "";
        if (flag) bits.push(flag);
      }
      if (e.kind === "issue") { if (e.closeReason) bits.push(e.closeReason); bits.push(e.assignee ? `assignee ${e.assignee}` : "unassigned"); }
      if (e.kind === "scan") bits.push(e.severity);
      if (e.kind === "feature") bits.push(`${s.merged} merged, ${s.open} open, ${s.draft} draft${s.closed ? `, ${s.closed} closed` : ""}`);
      return `${e.label}\n${bits.join(" · ")}`;
    };
    const show = (w, id) => {
      try {
        const e = w.RepoTown.query("town", { what: "entity", ref: id });
        live.replaceChildren(h("span", {}, "Live: "), fmt(e));
      } catch { /* town still loading */ }
    };
    const panels = KINDS.map(kd => inventory(t, kd.states, {
      cols: 2, action: (v, id) => { v.select(id); v.focus(id); show(t.win(), id); },
    }));
    const entries = KINDS.map(kd => h("dl", { class: "s-ww-entry" }, kd.entry.flatMap(([k2, v]) => [h("dt", {}, k2), h("dd", {}, v)])));
    const tabs = KINDS.map((kd, i) => h("button", { type: "button", role: "tab", id: `s-ww-tab-${i}`,
      "aria-selected": String(i === 1), "aria-controls": `s-ww-panel-${i}`, tabindex: i === 1 ? "0" : "-1",
      onclick: () => pick(i), onkeydown: e => {
        const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!d) return;
        e.preventDefault(); e.stopPropagation();
        const j = (i + d + KINDS.length) % KINDS.length;
        pick(j); tabs[j].focus();
      } }, `${kd.name} (${kd.states.length})`));
    const bodies = KINDS.map((kd, i) => {
      const p = h("div", { id: `s-ww-panel-${i}`, role: "tabpanel", "aria-labelledby": `s-ww-tab-${i}`, style: "display:grid;gap:10px" },
        entries[i], h("p", { class: "s-ww-label" }, "State ladder: pick one"), panels[i]);
      p.hidden = i !== 1;
      return p;
    });
    function pick(i) {
      tabs.forEach((b, j) => { b.setAttribute("aria-selected", String(j === i)); b.tabIndex = j === i ? 0 : -1; });
      bodies.forEach((p, j) => { p.hidden = j !== i; p.style.display = j === i ? "grid" : "none"; });
      if (active === i) return;
      active = i;
      live.replaceChildren(h("span", {}, "Live: "), "pick a state");
      t.setVariant(yard(i));
      frame();
    }
    pick(1);
    const ladderBox = h("div", { class: "s-ww-ladder" },
      h("div", { class: "s-ww-tabs", role: "tablist", "aria-label": "Work item kinds" }, tabs), ...bodies, live);

    // ----- Watch one PR: each Advance is one real change to the same pull request -----
    const setChecks = value => (v, w) => {
      const state = w.RepoTown.toState(v.world.model);
      state.pulls.find(p => p.id === "w-pr").checks = value;
      v.world.update(state);
    };
    const STEPS = [
      { name: "Draft", look: "Wireframe of an Empire State design, crane on top", act: null },
      { name: "Ready for review", look: "Walls go up; amber tape: awaiting approval", act: v => v.world.markReady("w-pr", "Copilot") },
      { name: "Checks running", look: "A light glows on the floor's corner", act: setChecks("running") },
      { name: "Checks fail", look: "The light turns red and a ! joins the sign", act: setChecks("failure") },
      { name: "Fix pushed, checks pass", look: "The red light goes out", act: setChecks("success") },
      { name: "Approved", look: "Tape comes off: ready to merge", act: v => v.world.approve("w-pr", "Ada") },
      { name: "Merged", look: "Lit windows, crane gone, feature shipped", act: v => v.world.merge("w-pr", "Ada") },
    ];
    let step = 0;
    const items = STEPS.map((st, i) => h("li", {}, h("span", { class: "m", "aria-hidden": "true" }, String(i + 1)), h("b", {}, st.name), h("span", {}, st.look)));
    const list = h("ol", { class: "s-ww-steps", "aria-label": "Pull request #61 states" }, items);
    const advance = button("Advance", "play", { class: "rt-btn rt-primary", "aria-label": "Advance pull request #61 to its next state", onclick: () => next() });
    const again = button("Restart", "reset", { "aria-label": "Restart pull request #61 as a draft", onclick: () => { step = 0; renderSteps(); t.reset(); frame(); } });
    const wlive = h("p", { class: "s-ww-live", "aria-live": "polite" }, h("span", {}, "Live: "), "draft");
    function renderSteps() {
      items.forEach((li, i) => { li.className = i === step ? "now" : ""; li.querySelector(".m").textContent = i < step ? "✓" : i === step ? "▶" : String(i + 1); });
      advance.disabled = step >= STEPS.length - 1;
    }
    async function next() {
      if (step >= STEPS.length - 1) return;
      const st = STEPS[step + 1];
      await t.run((v, w) => {
        st.act(v, w);
        w.RepoTown.advanceTime("town", { game: 0.05 });
        v.select("w-pr"); v.focus("w-pr");
        const e = w.RepoTown.query("town", { what: "entity", ref: "w-pr" });
        wlive.replaceChildren(h("span", {}, "Live: "), fmt(e));
      });
      step++; renderSteps();
    }
    const watchBox = h("div", { class: "s-ww-watch" },
      h("p", { class: "s-ww-label" }, "One pull request, paused clock"),
      list, h("div", { class: "s-ww-ctl" }, advance, again), wlive,
      h("p", { style: "font-size:18px;color:var(--rt-muted)" }, tag("simulated"), " Checks arrive as data, like CI."));
    watchBox.hidden = true;
    renderSteps();

    const out = slide({
      group: "world",
      kicker: "The world of RepoTown",
      title: "Every state of a work item has a look you can read from across town",
      lede: "Plots, constructions, stacks and hazards: pick a state to centre the real building.",
      layout: "narrow",
      side: [tags("implemented", "simulated"), ladderBox, watchBox],
      towns: [t],
      cardPanel: i => { if (mode !== 0) t.show(0); pick(i); },
      cardOverview: () => {
        if (mode !== 0) t.show(0);
        pick(1);
        live.replaceChildren(h("span", {}, "Live: "), "pick a state");
      },
      enter: () => {
        step = 0; renderSteps();
        frame();
      },
      notes: "Synthetic town demo/work-yard isolates work items: four issue plots (open, assigned, completed, not planned), four code scanning hazard plots (critical, warning, fixed, dismissed), standalone pull requests (draft wireframe, awaiting approval, checks running, checks failing, ready, small and large change of the same design) and four features (planned, building, blocked with a merge conflict, shipped with a low-health floor and closed rubble). Each state card selects the real building and reads its live state. The Watch one PR variant takes pull request #61 from draft through review, failing and passing checks, approval and merge on a paused clock. All data is simulated.",
    });
    out.el.classList.add("s-world-work");
    return out;
  },
});
