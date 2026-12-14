window.CracktroDeck.slide({
  id: "ext-manifest",
  css: `
    .rt.rt-narrow.s-ext-manifest .rt-body { grid-template-columns: 690px 1fr; transition: none; }
    .rt.rt-narrow.s-ext-manifest.s-em-wide .rt-body { grid-template-columns: 1180px 1fr; }
    .s-ext-manifest .rt-bar .rt-name { display: none; }
    .s-ext-manifest .rt-bar { flex-wrap: wrap; justify-content: center; }
    .s-ext-manifest .rt-seg { justify-content: center; }
    .s-ext-manifest .rt-bar .rt-btn { padding: 6px 9px; font-size: 18px; }
    .s-ext-manifest .rt-side { gap: 10px; min-height: 0; }
    .s-ext-manifest [hidden] { display: none !important; }
    .s-ext-manifest .s-em-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-ext-manifest .s-em-row .rt-btn { padding: 5px 10px; }
    .s-ext-manifest .s-em-pane { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; align-content: start; min-height: 0; min-width: 0; }
    .s-ext-manifest .s-em-note { margin: 0; color: var(--rt-muted); font: 400 18px/1.35 var(--sans); }
    .s-ext-manifest .s-em-note b, .s-ext-manifest .s-em-note code { color: var(--rt-fg); }
    .s-ext-manifest code { font: 500 18px/1.3 var(--mono); }
    .s-ext-manifest .s-em-json pre { margin: 0; font-size: 18px; line-height: 1.25; max-height: 330px; overflow: auto; }
    .s-ext-manifest .s-em-anat dd code { white-space: normal; }
    .s-ext-manifest .s-em-anat { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 3px 14px; margin: 0; font: 400 18px/1.3 var(--sans); color: var(--rt-fg); }
    .s-ext-manifest .s-em-anat dt { font: 600 18px/1.3 var(--mono); color: #79c0ff; white-space: nowrap; }
    .s-ext-manifest .s-em-anat dd { margin: 0; }
    .s-ext-manifest .s-em-inv { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0 26px; align-items: start; }
    .s-ext-manifest .s-em-grp + .s-em-grp { margin-top: 5px; }
    .s-ext-manifest .s-em-grp h3 { margin: 0 0 4px; font: 700 19px/1.25 var(--sans); color: var(--rt-fg); display: flex; justify-content: space-between; gap: 8px; border-bottom: 1px solid rgba(255,255,255,.18); padding-bottom: 2px; }
    .s-ext-manifest .s-em-grp h3 small { font: 500 18px/1.25 var(--mono); color: #d2a8ff; white-space: nowrap; }
    .s-ext-manifest .s-em-grp ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 1px; }
    .s-ext-manifest .s-em-grp li { display: grid; gap: 0; line-height: 1.15; }
    .s-ext-manifest .s-em-grp li code { line-height: 1.15; }
    .s-ext-manifest .s-em-grp li code { color: #79c0ff; font-weight: 600; }
    .s-ext-manifest .s-em-grp li code.here::after { content: " ★ here"; color: #3fb950; font: 600 18px var(--sans); }
    .s-ext-manifest .s-em-grp li span { color: var(--rt-muted); font: 400 18px/1.1 var(--sans); }
    .s-ext-manifest .s-em-out { margin: 0; min-height: 4.2em; padding: 8px 10px; border-radius: 8px; background: rgba(255,255,255,.05); border-left: 4px solid #9198a1; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); overflow-wrap: anywhere; white-space: pre-line; }
    .s-ext-manifest .s-em-out.ok { border-left-color: #3fb950; }
    .s-ext-manifest .s-em-out.bad { border-left-color: #f85149; }
    .s-ext-manifest .s-em-out b { font-family: var(--sans); }
    .s-ext-manifest table { width: 100%; border-collapse: collapse; color: var(--rt-fg); font: 400 18px/1.3 var(--sans); }
    .s-ext-manifest th, .s-ext-manifest td { padding: 4px 8px; text-align: left; vertical-align: top; border-bottom: 1px solid rgba(255,255,255,.12); }
    .s-ext-manifest thead th { color: var(--rt-muted); font: 600 18px/1.25 var(--mono); }
    .s-ext-manifest tbody th { font-weight: 600; white-space: nowrap; }
    .s-ext-manifest .s-em-tests .rt-btn { font-size: 18px; }
    .s-ext-manifest .s-em-routes td { padding-top: 3px; padding-bottom: 3px; line-height: 1.2; }
    .s-ext-manifest .s-em-routes td:last-child { white-space: nowrap; }
    .s-ext-manifest .s-em-routes code { color: #79c0ff; }
    .s-ext-manifest .s-em-routes .rt-tag { font-size: 18px; padding: 1px 8px; }
  `,
  build: (k) => {
    const { h, town, slide, tag, tags, button, json } = k;

    // The demo extension: one saved search reused by a HUD counter and a Legend row.
    const manifest = {
      version: 1,
      id: "demo.merge-desk",
      contributes: [
        { id: "ready-prs", point: "picker.views", view: {
          heading: "Ready to merge", aliases: ["mergeable"], filter: { kind: "pull", ready: true } } },
        { id: "ready-count", point: "hud.widgets", widget: {
          type: "counter", label: "Ready to merge", icon: "git-merge", tone: "ok", picker: "ready-prs" } },
        { id: "ready-legend", point: "legend.items", item: {
          markers: [{ icon: "git-merge", tone: "ok" }], picker: "ready-prs",
          value: "Ready to merge: approved, checks passing, no conflict" } },
      ],
    };
    const analytics = {
      version: 1,
      id: "demo.flow",
      contributes: [
        { id: "open", point: "metrics", view: {
          query: "SELECT COUNT(*) AS value FROM pulls WHERE state = 'open'", interval: 1, capacity: 60 } },
        { id: "desk", point: "dashboards", view: {
          apiVersion: "repotown.dev/v1alpha1", kind: "Dashboard", metadata: { name: "desk" },
          spec: {
            display: { name: "Merge desk" }, duration: "1m",
            panels: { trend: { kind: "Panel", spec: {
              display: { name: "Open PRs (excluding drafts)" },
              plugin: { kind: "TimeSeriesChart", spec: { decimals: 0 } },
              queries: [{ kind: "TableQuery", spec: { plugin: { kind: "RepoTownSQLQuery", spec: {
                id: "trend", query: "SELECT time, value FROM observations WHERE metric = 'demo.flow:open' AND time >= :range_start AND time <= :range_end ORDER BY time",
              } } } }],
            } } },
            layouts: [{ kind: "Grid", spec: { items: [
              { x: 0, y: 0, width: 12, height: 4, content: { $ref: "#/spec/panels/trend" } },
            ] } }],
          },
        } },
      ],
    };
    const data = {
      name: "demo/merge-desk",
      issues: [
        { id: "i1", number: 4, title: "Search ignores accents", state: "open", labels: ["bug"] },
        { id: "i2", number: 5, title: "Export results as CSV", state: "open", labels: ["enhancement"] },
        { id: "i3", number: 6, title: "Document keyboard shortcuts", state: "open", labels: ["documentation"] },
      ],
      pulls: [
        { id: "p1", number: 11, title: "Normalize accents before search", state: "open", checks: "success", review: "approved", author: "copilot" },
        { id: "p2", number: 12, title: "CSV export button", state: "open", checks: "success", review: "approved", author: "mona" },
        { id: "p3", number: 13, title: "Shortcut cheat sheet", state: "open", checks: "failure", review: "approved", author: "claude" },
        { id: "p4", number: 14, title: "Faster result paging", state: "open", checks: "success", review: "pending", author: "codex" },
        { id: "p5", number: 15, title: "Dark mode results page", state: "draft", checks: "running", review: "pending", author: "mona" },
      ],
      people: [
        { id: "dev01", avatar: "mona", label: "Ada", script: "idle" },
        { id: "dev02", avatar: "ducky", label: "Bo", script: "idle" },
      ],
    };
    const base = { game: { game: "town", seed: "ext-manifest" }, view: { motion: false, sound: false } };
    const legendOpen = { minimap: { open: false } };
    const variants = [
      { label: "Without extension", flags: ["diagnose"], config: { data, ...base, view: { ...base.view, ...legendOpen } } },
      { label: "config.extensions", flags: ["diagnose"], config: { data, ...base, extensions: [manifest], view: { ...base.view, ...legendOpen } } },
      { label: "As a Planetarium", flags: ["diagnose"], config: { ...base, view: { ...base.view, ...legendOpen },
        data: { ...data, planetariums: [{ id: manifest.id, name: "Merge desk", summary: "Adds a Ready to merge counter, search and Legend row.", contributes: manifest.contributes }] } } },
      { label: "Dashboard", flags: ["diagnose", "dashboard=demo.flow:desk"], config: { data, ...base, extensions: [analytics], view: { ...base.view, ...legendOpen } } },
    ];
    let handle = null, stage = 0;
    const searchNote = "Three entries share one search: Ready to merge lists, counts and explains the same two pull requests.";
    const t = town({ title: "demo/merge-desk", variants, initial: 1,
      hint: "Ready to merge opens the two matching PRs. Choose Dashboard to chart all four open PRs, excluding the draft.",
      onVariant: i => { handle = null; stage = 0; syncRuntime();
        example.replaceChildren(json(i === 3 ? analytics : manifest));
        explanation.textContent = i === 3 ?
          "Experimental: the metric keeps up to 60 samples of the open PR count. The dashboard charts demo.flow:open. Select Merge desk to collapse or expand it." : searchNote;
        say(i === 0 ? "No extension installed: the HUD shows only built-in counters." :
        i === 1 ? "Installed from the town's config.extensions on load: look for the Ready to merge counter." :
        i === 3 ? "The URL opens demo.flow:desk. Use Dashboards to close or reopen it." :
        "Same contributions delivered as a Planetarium building in the town data; it installs on load.", "ok");
        // onVariant runs before the new town loads; wait for it.
        if (i === 2) setTimeout(() => t.run((v, w) => {
          // The Planetarium tile joins the town just after the UI is ready.
          const pick = (n = 0) => {
            if (t.win() !== w || t.index !== 2 || n > 12 || w.RepoTown.query("town", "navigation")?.selected === manifest.id) return;
            if (n) { v.select(manifest.id); v.focus(manifest.id); }
            setTimeout(() => pick(n + 1), 500);
          };
          pick();
        })); } });

    // ---------- Anatomy ----------
    const example = h("div", { class: "s-em-json" }, json(manifest));
    const explanation = h("p", { class: "s-em-note" }, searchNote);
    const anatomy = h("div", { class: "s-em-pane" },
      h("dl", { class: "s-em-anat", "aria-label": "Manifest anatomy" },
        h("dt", {}, "version"), h("dd", {}, "Always 1."),
        h("dt", {}, "id"), h("dd", {}, "Stable and unique: lowercase, digits, dots, hyphens, up to 64."),
        h("dt", {}, "contributes[ ]"), h("dd", {}, "1 to 1,024 entries; each has an ", h("code", {}, "id"), ", a ", h("code", {}, "point"), " and exactly one payload."),
        h("dt", {}, "payload"), h("dd", {}, h("code", {}, "widget · layer · view · item · action · dialog · interaction · lot · recipe · brand")),
        h("dt", {}, "values"), h("dd", {}, "Text, or bindings to town facts, counts, searches, templates and read-only SQL.")),
      example, explanation);

    // ---------- Inventory ----------
    const GROUPS = [
      ["HUD and signals", "ext-hud", [
        ["hud.widgets", "Counters, charts, goal cards, buttons", true],
        ["alerts", "A warning badge while a condition holds"],
        ["legend.items", "Explain a marker in the Legend", true],
        ["settings.controls", "Arrange and explain Settings rows"],
        ["notifications.filters", "Suggest a rule to hide notifications"],
      ]],
      ["Map and streets", "ext-map", [
        ["minimap.layers", "A Map layer from a search or SQL"],
        ["minimap.attention", "Rank what Attention flags, with a reason"],
        ["city.layers", "Draw relationships along streets"],
        ["city.bars", "Bars over buildings or people"],
        ["lots.actions", "Choices offered on empty lots"],
      ]],
      ["Look and language", "ext-themes", [
        ["lots", "District terrain: tone, pattern, scenery"],
        ["brands", "Custom marks reused as icons"],
        ["ui.locales", "Translate the built-in UI"],
      ]],
      ["Find and inspect", "ext-inspect", [
        ["picker.views", "Saved searches in Clover → Browse", true],
        ["navigation.groups", "Headings and rows of the Buildings list"],
        ["inspector.sections", "Extra facts on the inspected item"],
        ["tooltip.fields", "A fact on hover or keyboard focus"],
        ["dialog.views", "A details dialog per building kind"],
        ["dialog.fields", "Issue title, description, comment"],
        ["dialog.timeline", "Where the issue timeline sits"],
        ["dialog.labels", "Where issue labels sit"],
        ["dialog.users", "Where the assignee sits"],
        ["dialog.actions", "Order of the dialog buttons"],
      ]],
      ["Act and delegate", "ext-actions", [
        ["actions", "Next steps in Clover, lists, inspector"],
        ["interactions", "What click and Ctrl+click do"],
        ["issue.templates", "Draft a new issue about an item"],
        ["session.prompts", "Editable first message for a session"],
        ["session.context", "Source details above the prompt"],
        ["session.review", "Check finished work against the goal"],
        ["queue.cards", "Subtitles on waiting work crates"],
        ["queue.review", "Facts when reviewing a crate"],
        ["craft.recipes", "Agent and Actions workflow presets"],
        ["crafting.tabs", "Rename and order crafting stations"],
        ["clover.projections", "Style of Clover's extension summary"],
      ]],
      ["Experimental", "ext-manifest", [
        ["dashboards", "Dock a chart beside the town", true],
        ["metrics", "Sample a SQL aggregate over time", true],
      ]],
    ];
    const total = GROUPS.reduce((n, g) => n + g[2].length, 0);
    const inventoryPane = h("div", { class: "s-em-pane", hidden: true },
      h("p", { class: "s-em-note" }, h("b", {}, `${total} contribution points`), " in the version 1 schema. → names the slide that demonstrates each group; ★ marks this demo."),
      h("div", { class: "s-em-inv", role: "list", "aria-label": `All ${total} contribution points` },
        [[0, 1, 5], [3, 2], [4]].map(col => h("div", { role: "presentation" }, col.map(g => GROUPS[g]).map(([name, sid, items]) => h("section", { class: "s-em-grp", role: "listitem", "aria-label": `${name}: ${items.length} points, shown on slide ${sid}` },
          h("h3", {}, h("span", {}, `${name} (${items.length})`), h("small", {}, `→ ${sid}`)),
          h("ul", {}, items.map(([p, d, here]) => h("li", {}, h("code", { class: here ? "here" : "" }, p), h("span", {}, d))))))))));

    // ---------- Validate ----------
    const out = h("p", { class: "s-em-out", role: "status", "aria-live": "polite" }, "Pick a manifest to install into the running town.");
    const clip = text => text.length > 190 ? `${text.slice(0, 190)}…` : text;
    function say(text, kind) { out.className = `s-em-out ${kind || ""}`; out.textContent = text; }
    const m = (id, c) => ({ version: 1, id: `demo.${id}`, contributes: [{ id: "c", ...c }] });
    const TESTS = [
      ["Unknown point", m("sidebar", { point: "hud.sidebar", widget: { type: "text", value: "Hi" } })],
      ["Custom CSS", m("styled", { point: "hud.widgets", widget: { type: "counter", label: "Bugs", value: 3, style: "color: red" } })],
      ["RGB colour", m("red", { point: "hud.widgets", widget: { type: "counter", label: "Bugs", value: 3, tone: "#ff0000" } })],
      ["Low-contrast logo", m("grey", { point: "brands", brand: { paths: ["M2 2h12v12H2z"], fg: "#777777", bg: "#888888" } })],
      ["Blank chart label", m("chart", { point: "hud.widgets", widget: { type: "chart", label: " ", series: [{ field: "openIssues" }] } })],
      ["Blank legend text", m("legend", { point: "legend.items", item: { markers: [{ tone: "ok" }], value: " " } })],
      ["Script command", m("script", { point: "hud.widgets", widget: { type: "button", label: "Go", command: "javascript:alert(1)" } })],
      ["Unknown search", m("ghost", { point: "hud.widgets", widget: { type: "counter", label: "Ghosts", picker: "ghosts" } })],
    ];
    // Manifests must be plain objects of the town's own realm.
    const own = (w, man) => w.JSON.parse(JSON.stringify(man));
    const tryInstall = (label, man) => t.run((v, w) => {
      try { const x = v.ui.install(own(w, man)); x.dispose(); say(`${label}: accepted (unexpected).`, "ok"); }
      catch (e) { say(`✕ Rejected · ${label}\n${clip(e.message)}`, "bad"); }
    });
    const tests = h("div", { class: "s-em-row s-em-tests", role: "group", "aria-label": "Try installing a broken manifest" },
      TESTS.map(([label, man]) => button(label, null, { "aria-label": `Try to install a manifest with: ${label}`, onclick: () => tryInstall(label, man) })));

    const addon = n => ({ version: 1, id: "demo.blocked-alert", contributes: [
      { id: "blocked-badge", point: "alerts", widget: { type: "badge", tone: n ? "fail" : "warn", picker: "blocked",
        value: n ? "Merge queue stuck: blocked pull requests need review" : "Blocked pull requests need a review" } }] });
    const install = button("Install", "play", { class: "rt-btn rt-primary", "aria-label": "Install a small alert extension into the running town", onclick: () => t.run((v, w) => {
      try {
        if (handle) { handle.reload(own(w, addon(stage = stage ? 0 : 1))); say(`✓ Hot reload · demo.blocked-alert\nThe alert badge text and tone changed in place, without reloading the town.`, "ok"); }
        else { handle = v.ui.install(own(w, addon(stage = 0))); say("✓ Installed demo.blocked-alert at runtime\nA warning badge appears under the HUD counters while pull requests are blocked.", "ok"); }
      } catch (e) { say(`✕ ${e.message}`, "bad"); }
      syncRuntime();
    }) });
    const broken = button("Reload broken", null, { "aria-label": "Hot reload the installed alert with an invalid manifest", disabled: true, onclick: () => t.run((v, w) => {
      try { handle.reload(own(w, { ...addon(0), contributes: [{ id: "blocked-badge", point: "alerts", widget: { type: "badge", tone: "warn", value: "Blocked", tone: "#ff0000" } }] })); }
      catch (e) { say(`✕ Reload rejected; the last good version stays installed\n${clip(e.message)}`, "bad"); }
    }) });
    const remove = button("Remove", null, { "aria-label": "Remove the runtime alert extension", disabled: true, onclick: () => {
      handle?.dispose(); handle = null; say("Removed demo.blocked-alert; other extensions are untouched.", "ok"); syncRuntime(); } });
    function syncRuntime() {
      install.lastChild.textContent = handle ? "Hot reload" : "Install";
      install.setAttribute("aria-label", handle ? "Hot reload the runtime alert extension with new text and tone" : "Install a small alert extension into the running town");
      broken.disabled = remove.disabled = !handle;
    }
    const preview = button("Open Extension preview", null, { "aria-label": "Open the town's own Extension preview dialog", onclick: () => t.run((v, w) => {
      const b = [...w.document.querySelectorAll(".ccity-bar button")].find(x => x.textContent === "Extension preview");
      b?.click();
      say(b ? "The town's Extension preview: edit JSON, Install or Reload preview, Remove, and see diagnostics. Press Play to type in it." : "Extension preview needs the ?diagnose flag.", b ? "ok" : "bad");
    }) });
    const validatePane = h("div", { class: "s-em-pane", hidden: true },
      h("p", { class: "s-em-note" }, "These buttons install real manifests into the running town. The validator rejects the whole manifest and names the path:"),
      tests,
      h("div", { class: "s-em-row", role: "group", "aria-label": "Install and hot reload at runtime" }, install, broken, remove, preview),
      out,
      h("p", { class: "s-em-note" }, "Also rejected: duplicate IDs, more than three categorical chart series, a numeric palette mixed with a search, and over-limit sizes. Passing the schema does not prove WCAG conformance."));

    // ---------- Install ----------
    const installPane = h("div", { class: "s-em-pane", hidden: true },
      h("table", { class: "s-em-routes", "aria-label": "Ways to install an extension" },
        h("thead", {}, h("tr", {}, ["Route", "How the player gets it", "Status"].map(x => h("th", { scope: "col" }, x)))),
        h("tbody", {}, [
          ["config.extensions", "Listed in the town's URL scenario; installs on load", "implemented"],
          ["Planetarium", "A building in town data; editing it reloads, deleting it uninstalls", "implemented"],
          ["Extension preview", "With ?diagnose: paste JSON, install, reload, remove", "implemented"],
          ["Embedding page", "Viewer option, or install, reload, dispose at runtime", "implemented"],
          ["Clover authoring", "Ask Clover, review JSON and summary, approve", "live"],
          ["Manifest URL", "No way to load a hosted manifest file", "gap"],
          ["Gallery", "No in-game catalog or enable/disable list", "gap"],
          ["File watch", "Editing a manifest file doesn't reload a town", "gap"],
        ].map(([a, b, c]) => h("tr", {}, h("th", { scope: "row" }, h("code", {}, a)), h("td", {}, b), h("td", {}, tag(c)))))),
      h("p", { class: "s-em-note" }, h("b", {}, "Hot reload: "), "a reload with the same ID replaces contributions in place; a rejected reload keeps the last good version. Startup skips a rejected manifest and logs why."));

    const panes = [["Anatomy", anatomy], [`All ${total} points`, inventoryPane], ["Validate", validatePane], ["Install", installPane]];
    let out_;
    const tabs = panes.map(([name], i) => button(name, null, { "aria-pressed": String(i === 0), "aria-label": `Show ${name}`, onclick: () => showTab(i) }));
    function showTab(i) {
      panes.forEach(([, p], j) => { p.hidden = i !== j; tabs[j].setAttribute("aria-pressed", String(i === j)); });
      out_?.el.classList.toggle("s-em-wide", i === 1);
    }

    out_ = slide({
      group: "extend",
      kicker: "Extending RepoTown",
      title: `One JSON manifest plugs new views into ${total} points of the town`,
      lede: "RepoTown validates each contribution, installs it live and swaps it without a restart.",
      layout: "narrow",
      side: [
        h("div", { class: "s-em-row", role: "group", "aria-label": "Side panel view" }, ...tabs, tags("implemented", "live", "gap")),
        anatomy, inventoryPane, validatePane, installPane,
      ],
      towns: [t],
      stateTabs: tabs,
      enter: () => { handle = null; stage = 0; syncRuntime(); showTab(0); say("Pick a manifest to install into the running town."); },
      notes: `Compare four variants of demo/merge-desk, a synthetic town with three issues and five PRs. Without extension shows the built-in HUD. config.extensions installs a saved search, counter and Legend row from the URL. Select Ready to merge to see the two approved PRs with passing checks and no conflict. As a Planetarium installs the same contributions through a building. Dashboard loads a separate experimental manifest via config.extensions. Its metrics contribution samples four open PRs, excluding the draft, and retains up to 60 samples. Its dashboards contribution plots demo.flow:open over the last minute of simulation time. Select Merge desk to collapse or expand it, or Dashboards to close or reopen it. Anatomy shows the example JSON. All ${total} points groups the v1 schema by purpose. Validate tries eight invalid manifests and reports the failing paths. Install an alert, hot reload it, then try a broken reload: the last good version stays. Remove disposes only the alert. Extension preview requires ?diagnose, set on all four variants. Clover authoring requires the local Copilot SDK preview. No hosted manifest URL, gallery or file watcher.`,
    });
    out_.el.classList.add("s-ext-manifest");
    return out_;
  },
});
