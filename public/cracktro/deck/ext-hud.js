window.CracktroDeck.slide({
  id: "ext-hud",
  css: `
    .rt.rt-narrow.s-ext-hud .rt-body { grid-template-columns: 720px 1fr; }
    .s-ext-hud .rt-side { gap: 12px; min-height: 0; }
    .s-ext-hud [hidden] { display: none !important; }
    .s-ext-hud .s-eh-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-ext-hud .s-eh-row .rt-btn { padding: 5px 10px; }
    .s-ext-hud .s-eh-tabs .rt-btn { font: 600 18px/1.2 var(--mono); }
    .s-ext-hud .s-eh-pane { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; align-content: start; min-height: 0; min-width: 0; }
    .s-ext-hud .s-eh-note { margin: 0; color: var(--rt-muted); font: 400 19px/1.38 var(--sans); }
    .s-ext-hud .s-eh-note b, .s-ext-hud .s-eh-note code { color: var(--rt-fg); }
    .s-ext-hud code { font: 500 18px/1.3 var(--mono); }
    .s-ext-hud pre.rt-code { margin: 0; font-size: 18px; line-height: 1.25; max-height: 340px; overflow: auto; }
    .s-ext-hud .s-eh-lbl { font: 600 18px/1.2 var(--sans); color: var(--rt-muted); margin-right: 2px; }
    .s-ext-hud .s-eh-out { margin: 0; min-height: 2.8em; padding: 8px 10px; border-radius: 8px; background: rgba(255,255,255,.05); border-left: 4px solid #9198a1; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); overflow-wrap: anywhere; white-space: pre-line; }
    .s-ext-hud .s-eh-out.ok { border-left-color: #3fb950; }
    .s-ext-hud .s-eh-out.bad { border-left-color: #f85149; }
  `,
  build: (k) => {
    const { h, town, slide, tag, tags, button, json } = k;
    const clone = x => JSON.parse(JSON.stringify(x));

    // ---------- Synthetic world, identical in both variants ----------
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
    let world = clone(base);
    const NEW_ISSUES = ["Date picker skips Sundays", "Logout keeps the session", "Avatar upload rotates photos", "Empty state shows a spinner", "CSV import trims zeros", "Pagination repeats page 2"];
    const NEW_PRS = ["Fix date picker week start", "Clear session on logout", "Respect photo orientation", "Show empty state copy", "Keep leading zeros on import", "Fix page offset"];
    const nextNumber = s => Math.max(0, ...s.issues.map(x => x.number), ...s.pulls.map(x => x.number)) + 1;
    const ACTIONS = {
      fileIssue: s => { const n = nextNumber(s); s.issues.push({ id: `i${n}`, number: n, title: NEW_ISSUES[n % NEW_ISSUES.length], state: "open", labels: ["bug"] }); return `Filed issue #${n}.`; },
      closeIssue: s => { const i = s.issues.find(x => x.state === "open"); if (!i) return null; i.state = "closed"; return `Closed issue #${i.number}.`; },
      openPull: s => { const n = nextNumber(s); s.pulls.push({ id: `p${n}`, number: n, title: NEW_PRS[n % NEW_PRS.length], state: "open", checks: "success", review: "pending", author: "copilot" }); return `Opened PR #${n}, awaiting review.`; },
      approve: s => { const p = s.pulls.find(x => x.state === "open" && x.review === "pending"); if (!p) return null; p.review = "approved"; return `Approved PR #${p.number}.`; },
      failChecks: s => { const p = s.pulls.find(x => x.state === "open" && x.checks !== "failure"); if (!p) return null; p.checks = "failure"; return `Checks failed on PR #${p.number}.`; },
      fixChecks: s => { const ps = s.pulls.filter(x => x.state !== "merged" && x.checks === "failure"); if (!ps.length) return null; for (const p of ps) p.checks = "success"; return `Fixed checks on ${ps.map(p => `#${p.number}`).join(", ")}.`; },
    };

    // ---------- One manifest per point ----------
    const MANIFESTS = {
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
      alerts: { version: 1, id: "demo.check-watch", contributes: [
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

    const game = { game: "town", seed: "ext-hud" };
    const view = { motion: false, sound: false, minimap: { open: false } };
    const variants = [
      { label: "Without", config: { data: world, game, view } },
      { label: "With extension", config: { data: world, game, view, extensions: [MANIFESTS.hud] } },
    ];
    let current = "hud";
    const out = h("p", { class: "s-eh-out", role: "status", "aria-live": "polite" }, "");
    function say(text, kind) { out.className = `s-eh-out ${kind || ""}`; out.textContent = text; }

    const t = town({ title: "demo/ops-deck", variants, initial: 1, hint: "",
      onVariant: i => {
        for (const v of variants) v.config.data = clone(world);
        say(i ? `With ${MANIFESTS[current].id}: same data and seed, one manifest added.` : "Without: the built-in HUD only, same data and seed.", "ok");
      } });
    const hintEl = t.el.querySelector(".rt-hint");

    const withExt = () => t.index === 1;
    async function act(name) {
      const msg = ACTIONS[name](world);
      if (!msg) return say("Nothing to change for that action.", "bad");
      for (const v of variants) v.config.data = clone(world);
      await t.run((v, w) => {
        const s = w.RepoTown.toState(v.world.model);
        ACTIONS[name](s);
        v.world.update(w.JSON.parse(JSON.stringify(s)));
      });
      say(`${msg} ${withExt() ? "Watch the contribution follow." : "Switch to With extension to compare."}`, "ok");
    }
    function resetWorld() {
      world = clone(base);
      for (const v of variants) v.config.data = clone(world);
      t.reset();
      say("World reset: 3 open bugs, 4 PRs (1 failing checks, 1 awaiting review, 1 draft).", "ok");
    }
    const worldBtn = (label, name, aria) => button(label, null, { "aria-label": aria, onclick: () => act(name) });
    const needsWith = () => { if (withExt()) return false; say("This town has no extension: press With extension first.", "bad"); return true; };
    const clickIn = (sel, ok, missing) => t.run((v, w) => {
      const el = w.document.querySelector(sel);
      if (!el || el.disabled) return say(missing, "bad");
      el.click(); say(ok, "ok");
    });

    // ---------- Panes ----------
    const pane = (...children) => h("div", { class: "s-eh-pane", hidden: true }, ...children);
    const row = (label, ...children) => h("div", { class: "s-eh-row", role: "group", "aria-label": label }, h("span", { class: "s-eh-lbl", "aria-hidden": "true" }, `${label}:`), ...children,
      label === "World" ? button("Reset", "reset", { "aria-label": "Reset the synthetic town data to its starting state", onclick: resetWorld }) : null);

    const hudPane = pane(
      h("p", { class: "s-eh-note" }, tag("implemented"), " A ", h("b", {}, "goal card"), " with a live template, a picker ", h("b", {}, "counter"),
        " with a trend sparkline and a warning highlight above 1, a three-series ", h("b", {}, "chart"), " with its values as text, and a ", h("b", {}, "button"), " that runs a host command."),
      json(MANIFESTS.hud, { "aria-label": "hud.widgets manifest" }),
      row("World", worldBtn("File bug", "fileIssue", "File a new bug issue in the synthetic town"),
        worldBtn("Close bug", "closeIssue", "Close the oldest open issue"),
        worldBtn("Open PR", "openPull", "Open a new pull request awaiting review"),
        worldBtn("Approve PR", "approve", "Approve the first pull request awaiting review")),
      row("HUD", button("Open the counter's search", null, { "data-town-step": "", "aria-label": "Click the awaiting review counter in the town to open its saved search", onclick: () => {
        if (!needsWith()) clickIn('button[data-pick="awaitingReview"]', "Opened Pull requests awaiting review: the same list the counter counts.", "The counter has no matches, so it isn't clickable.");
      } })));

    const alertsPane = pane(
      h("p", { class: "s-eh-note" }, tag("implemented"), " A ", h("b", {}, "badge"), " under the counters while a saved search matches. Its words carry the state; tone escalates from warn to fail above 1. ",
        h("b", {}, "View"), " opens the same search."),
      json(MANIFESTS.alerts, { "aria-label": "alerts manifest" }),
      row("World", worldBtn("Fail checks", "failChecks", "Make checks fail on the next open pull request"),
        worldBtn("Fix all checks", "fixChecks", "Make all failing checks pass")),
      row("HUD", button("Press View", null, { "aria-label": "Press the alert's View button in the town", onclick: () => {
        if (!needsWith()) clickIn('button[data-pick="failing-prs"]', "Opened Open PRs with failing checks, with review state beside each.", "No alert: no open PR has failing checks.");
      } })));

    const legendPane = pane(
      h("p", { class: "s-eh-note" }, tag("implemented"), " The built-in Legend doesn't explain the light on top of each PR. One ",
        h("b", {}, "legend row"), " does, in words; with failures it becomes a button to the built-in ", h("code", {}, "checksFailing"), " search."),
      json(MANIFESTS.legend, { "aria-label": "legend.items manifest" }),
      row("World", worldBtn("Fail checks", "failChecks", "Make checks fail on the next open pull request"),
        worldBtn("Fix all checks", "fixChecks", "Make all failing checks pass")),
      row("HUD", button("Open Legend", null, { "data-town-step": "", "aria-label": "Open the town's Legend", onclick: () => t.run((v, w) => {
        const d = w.document.querySelector("details.ccity-legend");
        if (!d) return say("Legend not found.", "bad");
        d.open = true; say(withExt() ? "Legend open: the Rooftop light row is last." : "Legend open: no row explains the rooftop light.", "ok");
      }) }), button("Click the row", null, { "aria-label": "Click the Rooftop light legend row", onclick: () => {
        if (needsWith()) return;
        t.run((v, w) => {
          const d = w.document.querySelector("details.ccity-legend");
          if (d) d.open = true;
          const b = [...(d?.querySelectorAll("button") ?? [])].find(x => /Rooftop light/.test(x.getAttribute("aria-label") || x.textContent));
          if (!b || b.disabled) return say("The row is text only while no PR fails checks.", "bad");
          b.click(); say("Opened Pull requests with failing checks from the Legend row.", "ok");
        });
      } })));

    const openSettings = (query) => t.run((v, w) => {
      const b = [...w.document.querySelectorAll("button")].find(x => x.getAttribute("aria-label") === "Settings");
      if (!b) return say("Settings button not found.", "bad");
      b.click();
      w.setTimeout(() => {
        const dlg = w.document.getElementById("settings");
        const tab = [...(dlg?.querySelectorAll('[role="tab"]') ?? [])].find(x => /Audio/.test(x.textContent));
        if (query == null) tab?.click();
        else { const s = dlg?.querySelector('input[type="search"]'); if (s) { s.value = query; s.dispatchEvent(new w.Event("input", { bubbles: true })); } }
      }, 150);
      say(query == null ? (withExt() ? "Audio: Town music now comes first, and each hint reads live values." : "Audio: built-in order and hints (Sound, Music, Sound effects).")
        : `Searched Settings for "${query}": labels and hints both match.`, "ok");
    });
    const settingsPane = pane(
      h("p", { class: "s-eh-note" }, tag("implemented"), " Reorder, rename and explain existing ", h("b", {}, "Settings"),
        " rows. Hints bind to live values such as ", h("code", {}, "soundEnabled"), "; extensions can't change a value."),
      json(MANIFESTS.settings, { "aria-label": "settings.controls manifest" }),
      row("Settings", button("Open Audio", null, { "data-town-step": "", "aria-label": "Open the town's Settings on the Audio tab", onclick: () => openSettings(null) }),
        button("Search “town”", null, { "data-town-step": "", "aria-label": "Search the town's Settings for the word town", onclick: () => openSettings("town") }),
        button("Search “locale”", null, { "data-town-step": "", "aria-label": "Search the town's Settings for the word locale", onclick: () => openSettings("locale") })));

    const notifyPane = pane(
      h("p", { class: "s-eh-note" }, tags("implemented", "live"), " A ", h("b", {}, "filter recipe"), " for the notification bell: alternatives in a list match with OR, different conditions with AND. ",
        "Only a signed-in live town has a bell, so here we can only install and validate it."),
      json(MANIFESTS.notify, { "aria-label": "notifications.filters manifest" }),
      row("Check", button("What did the town install?", null, { "aria-label": "Query the running town for installed custom contributions", onclick: () => t.run((v, w) => {
        const q = w.RepoTown.query("town", { what: "ui", customOnly: true });
        const items = q.contributions.items.map(c => `${c.point} · ${c.id}`);
        say(items.length ? `Installed: ${items.join("; ")}\nNo bell here, so nothing is drawn.` : "No custom contributions: this is the Without town.", items.length ? "ok" : "bad");
      }) }), button("Install a filter with no condition", null, { "aria-label": "Try to install a notification filter with a label but no condition", onclick: () => t.run((v, w) => {
        try {
          v.ui.install(w.JSON.parse(JSON.stringify({ version: 1, id: "demo.empty-rule", contributes: [{ id: "all", point: "notifications.filters", view: { label: "Everything" } }] }))).dispose();
          say("Accepted (unexpected).", "ok");
        } catch (e) { say(`✕ Rejected: a filter needs types, reasons or titleContains.\n${e.message.slice(0, 150)}`, "bad"); }
      }) })),
      h("p", { class: "s-eh-note" }, tag("gap"), " Synthetic towns have no notification inbox, so a recipe can't be previewed without signing in."));

    const PANES = [
      ["hud", "hud.widgets", hudPane, "Compare the top-left HUD: goal card, awaiting review counter with sparkline, three-bar chart and a globe button that toggles the Map."],
      ["alerts", "alerts", alertsPane, "With extension, a badge with a View button sits under the HUD counters while a PR fails checks."],
      ["legend", "legend.items", legendPane, "Open the Legend (bottom left): the extension adds a Rooftop light row."],
      ["settings", "settings.controls", settingsPane, "Open Settings → Audio: compare row order, labels and hints."],
      ["notify", "notifications.filters", notifyPane, "No visible change: the bell exists only in signed-in live towns."],
    ];
    const tabs = PANES.map(([key, point], i) => button(point, null, { "aria-pressed": String(i === 0), "aria-label": `Show the ${point} contribution`, onclick: () => showTab(key) }));
    function showTab(key, reload = true) {
      current = key;
      PANES.forEach(([k2, , p, hint], j) => {
        p.hidden = k2 !== key; tabs[j].setAttribute("aria-pressed", String(k2 === key));
        if (k2 === key && hintEl) hintEl.textContent = hint;
      });
      variants[1].config.extensions = [MANIFESTS[key]];
      if (reload && withExt()) t.show(1);
    }

    const sl = slide({
      group: "extend",
      kicker: "Extending RepoTown",
      title: "HUD extensions turn live town facts into goals, trends, alerts and explanations",
      lede: "Each tab adds one manifest to the same town; change the world and it follows.",
      layout: "narrow",
      side: [
        h("div", { class: "s-eh-row s-eh-tabs", role: "group", "aria-label": "Contribution point" }, ...tabs),
        hudPane, alertsPane, legendPane, settingsPane, notifyPane,
        out,
      ],
      towns: [t],
      stateTabs: tabs, statePanels: PANES.map(p => p[2]),
      enter: () => { world = clone(base); for (const v of variants) v.config.data = clone(world); showTab(current, false); say("Pick a tab, then change the world or compare Without and With extension."); },
      notes: "Synthetic town demo/ops-deck: three open bugs and four pull requests, one with failing checks, one awaiting review and one draft. Two variants share data and seed: Without shows the built-in HUD; With extension adds one manifest chosen by the tab. hud.widgets adds a goal card whose progress line reads the open issue count and which disappears at zero, a counter bound to the built-in awaiting review search with a trend sparkline and a warning highlight above one, a three-series categorical chart that also prints its values, and a toolbar button that runs the host's Map toggle; toolbar buttons cannot open searches. World buttons file or close bugs, open or approve pull requests, and the counters, chart and goal follow. alerts adds a saved search for open pull requests with failing checks and a badge visible while it matches; its text states the condition and escalates from warn to fail above one; View opens the same list. legend.items explains the light on top of each pull request, which the built-in Legend leaves out; while checks fail, the row becomes a button to the built-in failing checks search. settings.controls moves Music to the top as Town music and adds hints bound to live sound and language values; extensions cannot change the values. notifications.filters adds a hide recipe for the notification bell, which only signed-in live towns have; in a synthetic town it installs and validates but draws nothing, and a filter without conditions is rejected.",
    });
    sl.el.classList.add("s-ext-hud");
    return sl;
  },
});
