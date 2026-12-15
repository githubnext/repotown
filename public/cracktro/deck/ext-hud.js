window.CracktroDeck.slide({
  id: "ext-hud",
  css: `
    .rt.rt-narrow.s-ext-hud .rt-body { grid-template-columns: 720px 1fr; }
    .s-ext-hud .rt-side { gap: 12px; min-height: 0; position: relative; }
    .s-ext-hud [hidden] { display: none !important; }
    .s-ext-hud .s-eh-head { display: flex; align-items: center; gap: 10px; margin: 0; color: var(--rt-muted); font: 600 18px/1.2 var(--sans); }
    .s-ext-hud .rt-tag.illustrative { color: var(--rt-yellow); text-transform: uppercase; font: 700 15px/1.2 var(--mono); padding: 3px 10px; }
    .s-ext-hud .s-eh-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .s-ext-hud .s-eh-frame { display: grid; grid-template-rows: auto auto 1fr auto; gap: 8px; min-width: 0; padding: 10px 12px; border: 2px solid var(--rt-line);
      border-radius: 10px; background: var(--rt-panel); transition: border-color .3s, box-shadow .3s; }
    .s-ext-hud .s-eh-frame.predicted { border-style: dashed; }
    .s-ext-hud .s-eh-frame.on { border-color: var(--rt-green); box-shadow: inset 0 6px 0 var(--rt-green); }
    .s-ext-hud .s-eh-frame h3 { margin: 0; font: 700 20px/1.15 var(--sans); color: var(--rt-fg); }
    .s-ext-hud .s-eh-k { display: block; font: 600 15px/1.2 var(--mono); color: var(--rt-muted); text-transform: uppercase; letter-spacing: .04em; }
    .s-ext-hud .s-eh-search, .s-ext-hud .s-eh-alert { margin: 0; padding: 6px 8px; border-radius: 8px; transition: background-color .3s; }
    .s-ext-hud .s-eh-search.on, .s-ext-hud .s-eh-alert.on { background: rgba(130, 80, 223, .16); }
    .s-ext-hud .s-eh-search b { font: 700 19px/1.25 var(--sans); color: var(--rt-fg); }
    .s-ext-hud .s-eh-search span { display: block; font: 400 17px/1.3 var(--mono); color: var(--rt-fg); }
    .s-ext-hud .s-eh-search span.fail { color: var(--rt-red); }
    .s-ext-hud .s-eh-pill { display: flex; align-items: center; gap: 8px; margin-top: 4px; padding: 6px 10px; border: 2px solid currentColor; border-radius: 999px;
      font: 600 17px/1.25 var(--sans); }
    .s-ext-hud .s-eh-pill.warn { color: var(--rt-yellow); }
    .s-ext-hud .s-eh-pill.fail { color: var(--rt-red); }
    .s-ext-hud .s-eh-pill i { font: 700 18px/1 var(--mono); font-style: normal; }
    .s-ext-hud .s-eh-pill em { margin-left: auto; padding: 1px 0; opacity: .8; white-space: nowrap; font: 600 15px/1.3 var(--sans); font-style: normal; }
    .s-ext-hud .s-eh-none { display: block; margin-top: 4px; padding: 8px 10px; border: 2px dashed var(--rt-line); border-radius: 999px; color: var(--rt-muted); font: 600 17px/1.25 var(--sans); }
    .s-ext-hud .s-eh-src { font: 500 15px/1.25 var(--mono); color: var(--rt-muted); }
    .s-ext-hud .s-eh-steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
    .s-ext-hud .s-eh-steps .rt-card { padding: 8px 10px; text-align: left; font: inherit; color: var(--rt-fg); }
    .s-ext-hud .s-eh-steps .rt-card b { font: 700 18px/1.15 var(--sans); }
    .s-ext-hud .s-eh-steps .rt-card small { font: 400 15px/1.2 var(--mono); color: var(--rt-muted); }
    .s-ext-hud .s-eh-out { margin: 0; min-height: 2.7em; padding: 8px 10px; border-radius: 8px; background: var(--rt-panel); border-left: 4px solid var(--rt-muted);
      color: var(--rt-fg); font: 400 18px/1.35 var(--sans); overflow-wrap: anywhere; white-space: pre-line; }
    .s-ext-hud .s-eh-out.ok { border-left-color: var(--rt-green); }
    .s-ext-hud .s-eh-out.bad { border-left-color: var(--rt-red); }
    .s-ext-hud details { color: var(--rt-muted); font: 400 18px/1.35 var(--sans); }
    .s-ext-hud details summary { cursor: pointer; font-weight: 600; }
    /* The optional detail opens over the side column, so it never pushes the comparison off the stage. */
    .s-ext-hud details[open] { position: absolute; inset: 0; z-index: 2; display: grid; grid-template-rows: auto auto auto minmax(0, 1fr); grid-template-columns: minmax(0, 1fr); gap: 10px; overflow: hidden;
      padding: 12px; border: 2px solid var(--rt-line); border-radius: 10px; background: var(--rt-panel); }
    .s-ext-hud .s-eh-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-ext-hud .s-eh-row .rt-btn { padding: 5px 10px; }
    .s-ext-hud .s-eh-row .rt-btn[aria-pressed="true"] { border-color: var(--rt-accent, var(--rt-purple)); }
    .s-ext-hud .s-eh-more-note { margin: 0; font: 400 17px/1.35 var(--sans); color: var(--rt-muted); }
    .s-ext-hud details .rt-code.s-eh-off { opacity: .45; }
    .s-ext-hud details .rt-code { min-height: 0; margin: 0; overflow: auto; font-size: 15px; line-height: 1.25; }
    .still .s-ext-hud .s-eh-frame, .motion-off .s-ext-hud .s-eh-frame,
    .still .s-ext-hud .s-eh-search, .motion-off .s-ext-hud .s-eh-search,
    .still .s-ext-hud .s-eh-alert, .motion-off .s-ext-hud .s-eh-alert { transition: none !important; }
    @media (prefers-reduced-motion: reduce) { .s-ext-hud .s-eh-frame, .s-ext-hud .s-eh-search, .s-ext-hud .s-eh-alert { transition: none !important; } }
  `,
  build: (k) => {
    const { h, town, slide, tag, button, json } = k;
    const clone = x => JSON.parse(JSON.stringify(x));

    // ---------- Synthetic town ----------
    const base = {
      name: "demo/ops-deck",
      issues: [
        { id: "i4", number: 4, title: "Search ignores accented letters", state: "open", labels: ["bug"] },
        { id: "i5", number: 5, title: "Export drops the last row", state: "open", labels: ["bug"] },
        { id: "i6", number: 6, title: "Tooltip covers the close button", state: "open", labels: ["bug"] },
      ],
      pulls: [
        { id: "p11", number: 11, title: "Normalize accents before search", state: "open", checks: "success", review: "approved", author: "copilot" },
        { id: "p12", number: 12, title: "Include the final export row", state: "open", checks: "failure", review: "approved", author: "mona" },
        { id: "p13", number: 13, title: "Move tooltip above the button", state: "open", checks: "success", review: "pending", author: "claude" },
        { id: "p14", number: 14, title: "Keyboard shortcuts page", state: "draft", checks: "running", review: "pending", author: "codex" },
      ],
      people: [
        { id: "dev01", avatar: "mona", label: "Ada", script: "idle" },
        { id: "dev02", avatar: "ducky", label: "Bo", script: "idle" },
      ],
    };
    const FOCUS = "p12";

    // ---------- The alert manifest the steps follow, plus the other HUD points behind the disclosure ----------
    const ALERT = { version: 1, id: "demo.check-watch", contributes: [
      { id: "failing-prs", point: "picker.views", view: {
        heading: "Open PRs with failing checks", aliases: ["red checks"],
        filter: { kind: "pull", state: "open", checks: "failure" }, secondary: "review" } },
      { id: "checks-alert", point: "alerts", widget: {
        type: "badge", tone: "warn", picker: "failing-prs",
        visible: { pickerCount: "failing-prs", above: 0 },
        highlight: { when: { pickerCount: "failing-prs", above: 1 }, tone: "fail" },
        value: { when: { pickerCount: "failing-prs", above: 1 },
          then: "Failing checks on several open PRs: fix before merging",
          else: "Failing checks on an open PR: fix before merging" } } },
    ] };
    const MORE = {
      hud: { version: 1, id: "demo.triage-desk", contributes: [
        { id: "backlog-goal", point: "hud.widgets", widget: {
          type: "goal", avatar: "ducky", label: "Clear the bug backlog",
          value: { template: "{openIssues} issues left" }, title: "Close issues until none are left.",
          visible: { field: "openIssues", above: 0 } } },
        { id: "review-count", point: "hud.widgets", widget: {
          type: "counter", icon: "eye", label: "awaiting review", picker: "awaitingReview",
          trend: { samples: 12 }, highlight: { when: { pickerCount: "awaitingReview", above: 1 }, tone: "warn" } } },
        { id: "work-mix", point: "hud.widgets", widget: {
          type: "chart", label: "Open issues / open PRs / drafts", palette: "categorical",
          series: [{ field: "openIssues" }, { field: "openPulls" }, { field: "drafts" }] } },
        { id: "map-button", point: "hud.widgets", widget: {
          type: "button", icon: "globe", title: "Show or hide the Map", command: "minimap.toggle" } },
      ] },
      legend: { version: 1, id: "demo.beacon-key", contributes: [
        { id: "check-light", point: "legend.items", item: {
          markers: [{ icon: "sync", tone: "run" }, { icon: "check-circle", tone: "ok" }, { icon: "x-circle", tone: "fail" }],
          picker: "checksFailing", visible: { field: "pullsEnabled" },
          value: { when: { pickerCount: "checksFailing", above: 0 },
            then: "Rooftop light: a PR's checks (running, passed, failed); a glow means running or failed. Click to list failures",
            else: "Rooftop light: a PR's checks (running, passed, failed); a glow means running or failed" } } },
      ] },
      settings: { version: 1, id: "demo.quiet-settings", contributes: [
        { id: "music", point: "settings.controls", view: {
          control: "music", order: 5, label: "Town music",
          hint: { when: { field: "soundEnabled" }, then: "Volume: {musicVolume}%", else: "Silent: turn on Sound to hear it." } } },
        { id: "sound", point: "settings.controls", view: {
          control: "sound", hint: { when: { field: "soundAvailable" },
            then: "Press M in town to switch all sound.", else: "This browser can't play sound here." } } },
        { id: "language", point: "settings.controls", view: {
          control: "language", hint: { template: "Requested locale: {language}" } } },
      ] },
      notify: { version: 1, id: "demo.inbox-rules", contributes: [
        { id: "dependency-bumps", point: "notifications.filters", view: {
          label: "Dependency bumps", types: ["PullRequest"],
          reasons: ["review_requested", "subscribed"], titleContains: "Bump" } },
      ] },
    };

    // The alert as its manifest defines it, evaluated against a town state: what the HUD would show.
    const view = ALERT.contributes[0].view, widget = ALERT.contributes[1].widget;
    const matches = s => s.pulls.filter(p => Object.entries(view.filter).every(([key, want]) => key === "kind" || p[key] === want));
    function alertFor(s) {
      const hits = matches(s), n = hits.length;
      const shown = n > widget.visible.above;
      return { hits, shown, text: n > widget.value.when.above ? widget.value.then : widget.value.else,
        tone: n > widget.highlight.when.above ? widget.highlight.tone : widget.tone };
    }
    const fixed = s => { const t = clone(s); for (const p of t.pulls) if (p.id === FOCUS) p.checks = "success"; return t; };

    // ---------- Before and after, drawn from the data before the town loads ----------
    function frame(title) {
      const heading = h("h3", {}, title);
      const search = h("div", { class: "s-eh-search" });
      const alert = h("div", { class: "s-eh-alert" });
      const src = h("span", { class: "s-eh-src" });
      const el = h("div", { class: "s-eh-frame", role: "group", "aria-label": title }, heading, search, alert, src);
      return { el, heading, search, alert, src };
    }
    function paint(f, s, source) {
      const a = alertFor(s);
      f.search.replaceChildren(h("span", { class: "s-eh-k" }, "Saved search"), h("b", {}, view.heading),
        ...(a.hits.length ? a.hits.map(p => h("span", { class: "fail" }, `✗ PR #${p.number} ${p.title}`)) : [h("span", {}, "0 matches")]));
      f.alert.replaceChildren(h("span", { class: "s-eh-k" }, "HUD alert"),
        a.shown ? h("span", { class: `s-eh-pill ${a.tone}` }, h("i", { "aria-hidden": "true" }, a.tone === "fail" ? "✕" : "!"), h("span", {}, a.text), h("em", { "aria-label": "View: in the town it opens this search" }, "View ›"))
          : h("span", { class: "s-eh-none" }, "No alert: the search is empty"));
      f.src.textContent = source;
    }
    // The After frame stays open until the player fixes PR #12; the lede says what to expect.
    function pending(f) {
      f.search.replaceChildren(h("span", { class: "s-eh-k" }, "Saved search"), h("b", {}, view.heading), h("span", {}, "? matches"));
      f.alert.replaceChildren(h("span", { class: "s-eh-k" }, "HUD alert"), h("span", { class: "s-eh-none" }, "? Fix PR #12 to find out"));
      f.src.textContent = "Nothing has changed yet";
    }
    const before = frame("Before the fix");
    const after = frame("After PR #12's checks pass");

    let world = clone(base);
    function drawCold() {
      world = clone(base);
      paint(before, world, "From illustrative data");
      pending(after);
      after.el.classList.add("predicted");
    }

    // ---------- The town and its steps ----------
    const game = { game: "town", seed: "ext-hud" };
    const settings = { motion: false, sound: false, minimap: { open: false } };
    let extra = null;
    const withVariant = { label: "With extension", config: { data: clone(base), game, view: settings, extensions: [ALERT] } };
    const plainVariant = { label: "Without", config: { data: clone(base), game, view: settings } };
    const variants = [withVariant];
    const plain = () => variants[0] === plainVariant;
    function configure() {
      withVariant.config.data = clone(world); plainVariant.config.data = clone(world);
      withVariant.config.extensions = extra ? [ALERT, MORE[extra]] : [ALERT];
    }
    const t = town({ title: "demo/ops-deck", variants, hint: "demo/ops-deck · Illustrative data. Click the town to play; Shift+Esc returns to the slides." });

    const out = h("p", { class: "s-eh-out", role: "status", "aria-live": "polite" }, "");
    let more = null;
    const moreOut = h("p", { class: "s-eh-out", role: "status", "aria-live": "polite" }, "");
    // While the disclosure covers the main status line, its own controls report inside it.
    function say(text, kind) { const o = more?.open ? moreOut : out; o.className = `s-eh-out ${kind || ""}`; o.textContent = text; }
    const after_ = ms => new Promise(r => setTimeout(r, ms));
    const townAlert = w => {
      const pick = w.document.querySelector(`button[data-pick="failing-prs"]`);
      return pick?.isConnected ? pick.closest(".ccity-alert-action")?.querySelector(".ccity-pill")?.textContent ?? "" : null;
    };

    let step = 0;
    function mark(n) {
      before.el.classList.toggle("on", n === 1 || n === 2);
      before.alert.classList.toggle("on", n === 1);
      before.search.classList.toggle("on", n === 2);
      after.el.classList.toggle("on", n === 3);
      after.alert.classList.toggle("on", n === 3);
      for (const [i, c] of cards.entries()) c.setAttribute("aria-pressed", String(i + 1 === n));
    }
    const PREVIEW = [
      "Only PR #12 fails, so the alert shows. Press Next.",
      "Reading the alert in the town…",
      "Opening the alert's View…",
      "PR #12's checks pass (simulated fix). The rule projects 0 matches: no alert.",
    ];
    async function apply(n) {
      step = n;
      mark(n);
      if (plain()) { variants[0] = withVariant; compareOn(); configure(); t.reset(); }
      // Fix PR #12 fills After from the authored rule at once; the live town replaces it with its own reading.
      if (n < 3) pending(after);
      else paint(after, fixed(base), "Projected by the alert rule · the town confirms once loaded");
      after.el.classList.add("predicted");
      say(PREVIEW[n], n === 3 ? "ok" : n ? "bad" : "");
      // An invisible, finite animation keeps the step unsettled while the town answers, so captures show its reading.
      const pulse = out.animate?.({ outlineColor: ["transparent", "transparent"] }, { duration: 8000 });
      try { await reading(n); } finally { pulse?.cancel(); }
    }
    function reading(n) {
      return t.run(async (v, w) => {
        if (step !== n) return;
        // Steps 0 to 2 show the starting data; only Fix PR #12 changes the checks, and Back rewinds it.
        const want = n === 3 ? fixed(base) : clone(base);
        const now = w.RepoTown.toState(v.world.model);
        const pr = now.pulls.find(p => p.id === FOCUS);
        if (pr && pr.checks !== want.pulls.find(p => p.id === FOCUS).checks) { pr.checks = want.pulls.find(p => p.id === FOCUS).checks; v.world.update(w.JSON.parse(JSON.stringify(now))); }
        world = clone(now);
        if (n !== 2) v.closeVital?.();
        v.closeInspector?.();
        if (n === 0) { v.select(null); v.focus(FOCUS); drawCold(); world = clone(now); return say(PREVIEW[0], ""); }
        // After the fix, let the town rebuild first so its selection status line describes PR #12's new checks.
        if (n === 3) { await after_(500); if (step !== n) return; v.select(null); }
        v.select(FOCUS); v.focus(FOCUS);
        await after_(300);
        if (step !== n) return;
        const state = w.RepoTown.toState(v.world.model), a = alertFor(state), shown = townAlert(w);
        if (n === 1) {
          paint(before, state, "Drawn from town state by the rule");
          return say(shown != null ? `Live badge, top left of the town. Its search matches ${a.hits.length}: ${a.hits.map(p => `PR #${p.number}`).join(", ")}.`
            : "No alert is showing in the town.", shown != null ? "bad" : "ok");
        }
        if (n === 2) {
          w.document.querySelector(`button[data-pick="failing-prs"]`)?.click();
          await after_(250);
          if (step !== n) return;
          const rows = [...w.document.querySelectorAll(".ccity-pick:not([hidden]) .ccity-pick-label")].map(x => x.textContent.trim());
          paint(before, state, "Drawn from town state by the rule");
          return say(rows.length ? `View opened "${view.heading}": ${rows.join("; ")}. Same list the alert counts.` : "The alert has no View: its search is empty.", rows.length ? "bad" : "ok");
        }
        paint(after, state, "Simulated fix · read from the running town");
        after.el.classList.remove("predicted");
        return say(shown == null ? `Town confirms: ${a.hits.length} matches, so the alert is gone.`
          : `The alert still shows: "${shown}".`, shown == null ? "ok" : "bad");
      });
    }
    const STEPS = [
      ["Read the alert", "HUD badge", "Read the failing-checks alert in the running town"],
      ["Open its search", "View", "Press the alert's View button and list the saved search it counts"],
      ["Fix PR #12", "checks pass", "Push a fix so PR #12's checks pass, then watch the alert disappear"],
    ];
    const cards = STEPS.map(([name, sub, label], i) => h("button", { type: "button", class: "rt-card", "aria-pressed": "false",
      "aria-label": `${name}: ${label}`, onclick: () => apply(i + 1) }, h("b", {}, name), h("small", {}, sub)));

    // ---------- Optional detail: the manifest, Compare, and the other HUD points ----------
    function compareOn() {
      compare.setAttribute("aria-pressed", "false"); compare.textContent = "Compare without extension"; code.classList.remove("s-eh-off");
    }
    const compare = button("Compare without extension", null, { "aria-pressed": "false",
      "aria-label": "Compare without the extension: reload the same data and seed with the built-in HUD only", onclick: () => {
        variants[0] = plain() ? withVariant : plainVariant;
        compare.setAttribute("aria-pressed", String(plain()));
        compare.textContent = plain() ? "Extension off: turn it on" : "Compare without extension";
        code.classList.toggle("s-eh-off", plain());
        if (plain() && extra) { extra = null; for (const b of pointButtons) b.setAttribute("aria-pressed", "false"); code.replaceChildren(...source().childNodes); }
        configure(); t.reset();
        const red = alertFor(world).hits.length > 0;
        say(plain() ? `Without: same data and seed, built-in HUD only. ${red ? "PR #12's rooftop light is still red, but no alert says what to do." : "PR #12's checks pass, and there is no alert either way."}`
          : `With extension: alert manifest restored${red ? ", and the alert shows." : "; the search is empty, so no alert."}`, "ok");
      } });
    const POINTS = [
      ["hud", "Goal, counter and chart", "hud.widgets: goal card, awaiting review counter with trend, chart with values as text, Map button"],
      ["legend", "Legend row", "legend.items: open Legend to read the Rooftop light row"],
      ["settings", "Settings hints", "settings.controls: open Settings → Audio for Town music and live hints"],
      ["notify", "Notification filter", "notifications.filters: installs and validates, but only signed-in live towns have a bell to filter"],
    ];
    const pointButtons = POINTS.map(([key, name, hint]) => button(name, null, { "aria-pressed": "false", "aria-label": `Add ${name}: ${hint}`, onclick: () => {
      extra = extra === key ? null : key;
      for (const [i, b] of pointButtons.entries()) b.setAttribute("aria-pressed", String(POINTS[i][0] === extra));
      if (plain()) { variants[0] = withVariant; compareOn(); }
      configure(); t.reset();
      code.replaceChildren(...source().childNodes);
      say(extra ? `Added ${hint}.` : "Back to the alert manifest only.", "ok");
    } }));
    let rewound = null;
    const rewind = h("button", { type: "button", hidden: true });
    const breakCheck = button("Fail PR #12's checks again", null, { "aria-label": "Make PR #12's checks fail again in the running town", onclick: () => !plain()
      // Rewind through the deck so its step counter returns to the start with the slide.
      ? (rewound = "PR #12's checks failed again: the alert comes back. The comparison is rewound.", rewind.click())
      : t.run((v, w) => {
      const s = w.RepoTown.toState(v.world.model), pr = s.pulls.find(p => p.id === FOCUS);
      if (!pr || pr.checks === "failure") return say("PR #12's checks are already failing.", "bad");
      pr.checks = "failure"; v.world.update(w.JSON.parse(JSON.stringify(s))); world = clone(s);
      say(plain() ? "PR #12's checks failed again. The extension is off, so only its rooftop light turns red." : "PR #12's checks failed again: the alert comes back.", "bad");
    }) });
    const source = () => json(extra ? [ALERT, MORE[extra]] : ALERT, { "aria-label": "The installed manifests" });
    const code = source();
    const summary = h("summary", {}, "The manifest, and four more HUD points");
    more = h("details", { ontoggle: () => { more.replaceChildren(summary, ...(more.open ? [
      h("p", { class: "s-eh-more-note" }, tag("implemented"), " Each adds one more manifest to the same town. The notification filter draws nothing here: only signed-in live towns have a bell."),
      h("div", { class: "s-eh-row", role: "group", "aria-label": "More HUD points" }, compare, ...pointButtons),
      h("div", { class: "s-eh-row", role: "group", "aria-label": "Change the town" }, breakCheck),
      moreOut, code] : [])); if (!more.open && plain()) apply(step); } }, summary);

    drawCold();
    const sl = slide({
      group: "extend",
      kicker: "Extending RepoTown",
      title: "Fix the last red check and the HUD alert disappears",
      lede: "The badge shows while its saved search matches.",
      layout: "narrow",
      side: [
        h("p", { class: "s-eh-head" }, tag("illustrative"), "One alert in demo/ops-deck"),
        h("div", { class: "s-eh-pair" }, before.el, after.el),
        h("div", { class: "s-eh-steps", role: "group", "aria-label": "Follow the alert" }, ...cards),
        out, more,
      ],
      towns: [t],
      overviewButton: rewind,
      restoreOverview: () => apply(0).then(() => { if (rewound) say(rewound, "bad"); rewound = null; }),
      enter: () => {
        variants[0] = withVariant; extra = null;
        compareOn();
        for (const b of pointButtons) b.setAttribute("aria-pressed", "false");
        more.open = false;
        drawCold(); configure();
        apply(0);
      },
      notes: [
        "What: One alert manifest adds a saved search for open pull requests with failing checks and a HUD badge that shows while it matches. In the illustrative demo/ops-deck town only PR #12 fails, so the badge says so; the steps read it, open its search, then fix PR #12 and watch the badge go.",
        "Why: The extension adds no behaviour: it reads live town facts. The checks stay red until someone acts, and the alert simply follows the search, so fixing the last match is what clears it.",
        "When: Use it after the manifest slide to show a counter's sibling, an alert, reacting to real change. The Before and After frames are drawn from the data; After stays open until the player presses Fix PR #12, then shows the rule's projection until the town confirms it. The disclosure keeps the other HUD points.",
      ].join("\n"),
    });
    sl.el.classList.add("s-ext-hud");
    return sl;
  },
});
