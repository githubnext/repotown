window.CracktroDeck.slide({
  id: "ext-combined",
  css: `
    .rt.rt-narrow.s-ext-combined .rt-body { grid-template-columns: 720px 1fr; }
    .s-ext-combined .rt-side { gap: 10px; min-height: 0; }
    .s-ext-combined [hidden] { display: none !important; }
    .s-ext-combined .s-xc-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-ext-combined .s-xc-row .rt-btn { padding: 5px 10px; }
    .s-ext-combined .s-xc-lbl { font: 600 18px/1.2 var(--sans); color: var(--rt-muted); margin-right: 2px; }
    .s-ext-combined .s-xc-pane { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; align-content: start; min-height: 0; min-width: 0; }
    .s-ext-combined .s-xc-note { margin: 0; color: var(--rt-muted); font: 400 18px/1.38 var(--sans); }
    .s-ext-combined .s-xc-note b, .s-ext-combined .s-xc-note code { color: var(--rt-fg); }
    .s-ext-combined code { font: 500 18px/1.3 var(--mono); }
    .s-ext-combined .s-xc-out { margin: 0; min-height: 2.8em; padding: 8px 10px; border-radius: 8px; background: rgba(255,255,255,.05); border-left: 4px solid #9198a1; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); overflow-wrap: anywhere; white-space: pre-line; max-height: 100px; overflow: auto; }
    .s-ext-combined .s-xc-out.ok { border-left-color: #3fb950; }
    .s-ext-combined .s-xc-out.bad { border-left-color: #f85149; }
    .s-ext-combined .s-xc-json pre.rt-code { margin: 0; font-size: 18px; line-height: 1.25; max-height: 290px; overflow: auto; }
    .s-ext-combined .s-xc-list { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
    .s-ext-combined .s-xc-list li { display: grid; grid-template-columns: 210px minmax(0, 1fr); gap: 10px; font: 400 18px/1.3 var(--sans); color: var(--rt-fg); }
    .s-ext-combined .s-xc-list li code { color: #79c0ff; }
    .s-ext-combined table { width: 100%; border-collapse: collapse; color: var(--rt-fg); font: 400 18px/1.3 var(--sans); }
    .s-ext-combined th, .s-ext-combined td { padding: 5px 8px; text-align: left; vertical-align: middle; border-bottom: 1px solid rgba(255,255,255,.12); }
    .s-ext-combined thead th { color: var(--rt-muted); font: 600 18px/1.25 var(--mono); }
    .s-ext-combined tbody th { font-weight: 600; }
    .s-ext-combined tbody th small { display: block; font: 500 18px/1.2 var(--mono); color: #d2a8ff; }
    .s-ext-combined td .rt-btn { padding: 4px 10px; }
    .s-ext-combined ol.s-xc-steps { margin: 0; padding-left: 26px; display: grid; gap: 6px; font: 400 18px/1.35 var(--sans); color: var(--rt-fg); }
    .s-ext-combined ol.s-xc-steps b { color: var(--rt-fg); }
    .s-ext-combined ol.s-xc-steps span { color: var(--rt-muted); }
    .s-ext-combined .s-xc-take { margin: 2px 0 0; padding: 10px 14px; border-radius: 8px; border: 1px solid rgba(63,185,80,.55); background: rgba(46,160,67,.10); color: var(--rt-fg); font: 400 19px/1.38 var(--sans); }
    .s-ext-combined .s-xc-take b { color: #3fb950; }
  `,
  build: (k) => {
    const { h, town, slide, tag, button, json } = k;

    // ---------- Synthetic security desk ----------
    const data = {
      name: "demo/security-desk",
      issues: [
        { id: "i1", number: 1, title: "Rotate the staging deploy token", state: "open", labels: ["security"] },
        { id: "i2", number: 2, title: "Publish a security policy", state: "open", labels: ["documentation"] },
        { id: "i3", number: 3, title: "Dark mode for settings", state: "open", labels: ["enhancement"] },
      ],
      pulls: [
        { id: "p1", number: 31, title: "Parameterize search queries", state: "open", checks: "success", review: "pending", health: 82, author: "copilot" },
        { id: "p2", number: 32, title: "Escape error page output", state: "open", checks: "failure", review: "pending", health: 58, author: "claude" },
        { id: "p3", number: 33, title: "Bump demo/json-parse to 2.1.3", state: "open", checks: "success", review: "approved", health: 95, author: "copilot" },
        { id: "p4", number: 34, title: "Dark mode settings page", state: "draft", checks: "running", review: "pending", health: 74, author: "mona" },
      ],
      codeScanning: [
        { id: "s1", number: 21, title: "SQL injection in search endpoint", rule: "js/sql-injection", severity: "critical",
          path: "api/search.js", line: 42, message: "Query built from user input without parameters." },
        { id: "s2", number: 22, title: "Reflected cross-site scripting", rule: "js/reflected-xss", severity: "high",
          path: "web/error.js", line: 17, message: "Request text written to the page without escaping." },
        { id: "s3", number: 23, title: "Hard-coded credentials", rule: "js/hardcoded-credentials", severity: "medium",
          path: "scripts/seed.js", line: 8, message: "A password literal is used as a credential." },
        { id: "s4", number: 24, title: "Insecure randomness", rule: "js/insecure-randomness", severity: "low", state: "fixed",
          path: "lib/token.js", line: 5, message: "Math.random used to make a token." },
      ],
      dependencies: [
        { id: "d1", name: "demo/json-parse", ecosystem: "npm", version: "2.1.0", latest: "2.1.3", severity: "critical" },
        { id: "d2", name: "demo/http-client", ecosystem: "npm", version: "4.0.0", latest: "4.2.0", severity: "moderate" },
        { id: "d3", name: "demo/date-kit", ecosystem: "npm", version: "1.8.0", latest: "1.8.0" },
      ],
      people: [
        { id: "dev01", avatar: "mona", label: "Ada", script: "idle" },
        { id: "dev02", avatar: "ducky", label: "Bo", script: "idle" },
      ],
    };

    // ---------- Three Planetariums, one concern each ----------
    const TILES = [
      { id: "desk.watch", name: "Watchtower", summary: "Counts vulnerable packages and raises a badge while a critical or high code scanning alert is open.",
        contributes: [
          { id: "risky-deps", point: "picker.views", view: { heading: "Vulnerable packages", aliases: ["dependabot", "cve"],
            filter: { kind: "dependency", severity: ["high", "critical"] }, secondary: "severity" } },
          { id: "risky-count", point: "hud.widgets", widget: { type: "counter", icon: "package", tone: "fail",
            label: "vulnerable packages", picker: "risky-deps" } },
          { id: "critical-scans", point: "picker.views", view: { heading: "Critical and high findings",
            filter: { kind: "scan", state: "open", severity: ["critical", "high"] }, secondary: "severity" } },
          { id: "critical-badge", point: "alerts", widget: { type: "badge", tone: "fail", picker: "critical-scans",
            visible: { pickerCount: "critical-scans", above: 0 },
            value: "Critical or high code scanning alert open: fix before the next release" } },
        ] },
      { id: "desk.map", name: "Map room", summary: "Shades findings by severity, ranks security Attention first and wires each fix PR to its finding.",
        contributes: [
          { id: "exposure", point: "minimap.layers", layer: { name: "Security exposure", hint: "Open findings and package alerts by severity", list: true,
            query: "SELECT title, severity AS status FROM entities WHERE severity IN ('critical', 'high', 'medium', 'moderate', 'low') AND state IN ('open', 'alert')",
            tones: { critical: "fail", high: "fail", medium: "warn", moderate: "warn", low: "info" },
            legend: "Brightest: critical · bright: high · medium: medium or moderate · faint: low",
            town: { levels: { critical: 1, high: 0.8, medium: 0.55, moderate: 0.55, low: 0.3 }, tint: 0.5 }, empty: "No open findings" } },
          { id: "triage", point: "minimap.attention", view: { rules: [
            { when: "alert", tone: "fail", reason: "Security alert: patch or upgrade now" },
            { when: "failing", kind: "pull", tone: "warn", reason: "Fix is blocked: its checks failed" },
            { when: "outdated", tone: "info", reason: "Outdated: upgrade after the alerts" },
          ] } },
          { id: "fixes", point: "city.layers", layer: { name: "Fixes in flight", tone: "ok", enabled: true,
            connections: [{ from: "p1", to: "s1" }, { from: "p2", to: "s2" }, { from: "p3", to: "d1" }] } },
        ] },
      { id: "desk.triage", name: "Triage desk", summary: "Lists findings first, adds a response window to each, drafts fix issues and paints hazard stripes on the findings district.",
        contributes: [
          { id: "findings", point: "navigation.groups", view: { kind: "scan", heading: "Security findings", order: 1, row: "{itemSeverity} · {itemLocation}" } },
          { id: "window", point: "inspector.sections", widget: { type: "field", label: "Response window",
            visible: { field: "itemKind", equals: "scan" },
            value: { when: { field: "itemSeverity", equals: "critical" }, then: "1 day: critical finding", else: "7 days: {itemSeverity} finding" } } },
          { id: "fix-scan", point: "issue.templates", view: { kind: "scan", state: "open", title: "Fix {label}",
            body: "Code scanning flagged {label}.\n\nFix the root cause, add a regression test and link the pull request here.",
            labels: ["bug"], assignee: "copilot" } },
          { id: "upgrade", point: "issue.templates", view: { kind: "dependency", title: "Upgrade {label}",
            body: "{label} has a security alert. Upgrade to the patched version and run the tests.", labels: ["bug"] } },
          { id: "hazard", point: "lots", lot: { district: "issue", tone: "fail", pattern: "stripes", scenes: ["parking"] } },
          { id: "docks", point: "lots", lot: { district: "dependency", tone: "warn", pattern: "rails" } },
        ] },
    ];
    const points = [...new Set(TILES.flatMap(x => x.contributes.map(c => c.point)))];
    const count = TILES.reduce((n, x) => n + x.contributes.length, 0);

    const clone = x => JSON.parse(JSON.stringify(x));
    const base = { game: { game: "town", seed: "ext-combined" }, view: { motion: false, sound: false } };
    const variants = [
      { label: "Stock", config: { ...base, data } },
      { label: "Security desk", config: { ...base, data: { ...data, planetariums: TILES } } },
    ];
    const installed = Object.fromEntries(TILES.map(x => [x.id, true]));
    const custom = () => t.index === 1;

    const out = h("p", { class: "s-xc-out", role: "status", "aria-live": "polite" }, "");
    const slotA = h("div", { class: "s-xc-slot" }), slotB = h("div", { class: "s-xc-slot" });
    const say = (text, kind) => { out.className = `s-xc-out ${kind || ""}`; out.textContent = text; };
    const text = n => (n?.textContent || "").replace(/\s+/g, " ").trim();
    const t = town({ edit: true, title: "demo/security-desk", variants, initial: 1, hint: "",
      onVariant: i => {
        for (const x of TILES) installed[x.id] = true;
        syncTiles();
        say(i ? `Security desk: the same town plus three Planetariums, ${count} contributions over ${points.length} points.` :
          "Stock: the same synthetic data and seed, built-in HUD, Map and inspector only.", "ok");
      } });
    t.el.querySelector(".rt-hint").textContent = "Compare Stock and Security desk: HUD counter and badge, hazard-striped district, green fix wires, three Planetariums.";

    const closeAll = (v, w) => {
      v.closeInspector(); v.closeVital(); v.closeIssue(); v.closeEditor();
      for (const d of w.document.querySelectorAll("dialog[open]")) d.close();
    };
    const row = (label, ...c) => h("div", { class: "s-xc-row", role: "group", "aria-label": label },
      h("span", { class: "s-xc-lbl", "aria-hidden": "true" }, `${label}:`), ...c);
    const note = (...c) => h("p", { class: "s-xc-note" }, ...c);

    // ---------- Look: drive the town to each customization ----------
    const showLayer = () => t.run((v, w) => {
      closeAll(v, w); v.minimap(true);
      let layer = null;
      try { layer = v.minimapLayer("exposure"); } catch { layer = null; }
      if (layer !== "exposure") { v.minimapLayer("attention"); }
      const box = w.document.querySelector(".ccity-town-layer input");
      if (box && !box.checked) box.click();
      w.document.querySelector(".ccity-minimap canvas")?.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter" }));
      setTimeout(() => {
        const items = [...w.document.querySelectorAll(".ccity-map-data li")].map(text);
        say(layer === "exposure" ? `Map → Security exposure, applied to town:\n${items.join("\n") || "No open findings"}` :
          `Stock has no Security exposure layer; showing built-in Attention:\n${items.join("\n")}`, "ok");
      }, 300);
    });
    const readAttention = () => t.run((v, w) => {
      closeAll(v, w); v.minimap(true); v.minimapLayer("attention");
      w.document.querySelector(".ccity-minimap canvas")?.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter" }));
      setTimeout(() => {
        const items = [...w.document.querySelectorAll(".ccity-map-data li")].map(text);
        say(`Attention (${custom() ? "security rules" : "built-in rules"}):\n${items.join("\n") || "All clear"}`, "ok");
      }, 300);
    });
    const inspect = () => t.run((v, w) => {
      closeAll(v, w); v.minimap(false); v.select("s1"); v.focus("s1");
      if (!v.inspect("s1")) return say("Alert #21 not found.", "bad");
      setTimeout(() => {
        const d = w.document.querySelector("dialog[open], .ccity-details:not([hidden])");
        const rows = [...(d?.querySelectorAll("dt") ?? [])].map(dt => `${text(dt)}: ${text(dt.nextElementSibling)}`);
        const win = rows.find(r => r.startsWith("Response window"));
        say(`Inspecting code scanning alert #21: ${rows.length} rows.\n${win ? `+ ${win} (Triage desk)` : "No Response window row: stock inspector."}`, "ok");
      }, 300);
    });
    const draft = (id, name) => t.run((v, w) => {
      closeAll(v, w); v.minimap(false); v.select(id);
      if (!v.newIssue(id)) return say("Issue form unavailable in this town.", "bad");
      setTimeout(() => {
        const form = w.document.querySelector(".ccity-is:not([hidden]) form");
        if (!form) return say("The issue form did not open.", "bad");
        const title = form.querySelector("input:not([type=search]):not([type=hidden])");
        const body = form.querySelector("textarea");
        const picked = [...form.querySelectorAll("[aria-pressed=true], [aria-checked=true]")].map(text).filter(x => x && !/^Close as/.test(x));
        say(`Draft about ${name} (not filed until you submit):\nTitle: ${title?.value || "—"}\nChosen: ${picked.join(", ") || "none"}\nBody: ${(body?.value || "—").replace(/\n+/g, " ⏎ ")}`, "ok");
      }, 400);
    });

    // The combined manifests, one tab per Planetarium.
    const manView = h("div", { class: "s-xc-json" });
    const manBtns = TILES.map((x, i) => button(`${x.name} (${x.contributes.length})`, null, { "aria-pressed": String(i === 0),
      "aria-label": `Show the ${x.name} manifest, ${x.id}`, onclick: () => showManifest(i) }));
    function showManifest(i) {
      manBtns.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
      const x = TILES[i];
      manView.replaceChildren(json({ version: 1, id: x.id, contributes: x.contributes }, { "aria-label": `${x.name} manifest, ${x.id}` }));
    }
    showManifest(0);
    const manifestsPane = h("div", { class: "s-xc-pane" },
      note(tag("implemented"), " ", h("b", {}, `${count} contributions on ${points.length} points`), " from every group of the band, split into three Planetariums by concern. Same data and seed in both variants."),
      row("Look", button("Map layer", null, { "data-town-step": "", "aria-label": "Open the Map on the Security exposure layer, applied to the town, and read its list", onclick: showLayer }),
        button("Attention", null, { "data-town-step": "", "aria-label": "Read the Map's Attention list with its reasons", onclick: readAttention }),
        button("Inspect #21", null, { "data-town-step": "", "aria-label": "Inspect code scanning alert #21 and read its rows", onclick: inspect }),
        button("Draft fix", null, { "aria-label": "Open a new issue draft about code scanning alert #21 and read it", onclick: () => draft("s1", "alert #21") }),
        button("Draft upgrade", null, { "aria-label": "Open a new issue draft about the demo/json-parse dependency and read it", onclick: () => draft("d1", "demo/json-parse") })),
      slotA,
      row("JSON", ...manBtns),
      manView);

    // ---------- Planetariums: buildings that carry extensions ----------
    const toggles = {};
    const syncTiles = () => TILES.forEach(x => {
      const b = toggles[x.id];
      b.setAttribute("aria-pressed", String(custom() && installed[x.id]));
      b.lastChild.textContent = custom() && installed[x.id] ? "Installed" : "Removed";
    });
    const openTile = x => t.run((v, w) => {
      if (!custom() || !installed[x.id]) return say(`${x.name} isn't in this town: ${custom() ? "restore it first" : "switch to Security desk"}.`, "bad");
      closeAll(v, w); v.minimap(false); v.select(x.id); v.focus(x.id); v.inspect(x.id);
      w.setTimeout(() => {
        if (tilesPane.hidden || w.RepoTown.query("town", "navigation").inspected !== x.id) return;
        const d = w.document.querySelector("dialog[open], .ccity-details:not([hidden])");
        const json = d?.querySelector("details pre");
        say(`Opened the ${x.name} Planetarium: its summary and Extension JSON (${json ? `${JSON.parse(json.textContent).contributes.length} contributions` : "not found"}).\n${x.summary}`, d ? "ok" : "bad");
      }, 350);
    });
    const toggleTile = x => {
      if (!custom()) return say("Stock has no Planetariums: switch to Security desk.", "bad");
      installed[x.id] = !installed[x.id];
      syncTiles();
      t.run((v, w) => {
        closeAll(v, w);
        const s = w.RepoTown.toState(v.world.model);
        s.planetariums = TILES.filter(p => installed[p.id]).map(clone);
        v.world.update(w.JSON.parse(JSON.stringify(s)));
        setTimeout(() => {
          const ui = w.RepoTown.query("town", "ui");
          const ids = (ui?.extensions?.items ?? []).filter(e => e.startsWith("desk."));
          say(`${installed[x.id] ? "Restored" : "Removed"} the ${x.name} building in town data: ${installed[x.id] ? "its manifest validated and installed again" : "its contributions are gone"}. Installed now: ${ids.join(", ") || "none"}.`, "ok");
        }, 1000);
      });
    };
    const tileRows = TILES.map(x => {
      toggles[x.id] = button("Installed", null, { "aria-pressed": "true", "aria-label": `Add or remove the ${x.name} Planetarium building from town data`, onclick: () => toggleTile(x) });
      return h("tr", {}, h("th", { scope: "row" }, x.name, h("small", {}, x.id)),
        h("td", {}, `${x.contributes.length}`),
        h("td", {}, button("Open", null, { "data-town-step": "", "aria-label": `Open the ${x.name} Planetarium's details`, onclick: () => openTile(x) })),
        h("td", {}, toggles[x.id]));
    });
    const tilesPane = h("div", { class: "s-xc-pane", hidden: true },
      note(tag("implemented"), " A ", h("b", {}, "Planetarium"), " is a building in the Agents district whose data is a manifest. Opening it shows its summary and Extension JSON. Removing it from town data uninstalls its contributions; adding it back installs them."),
      h("table", { "aria-label": "Security desk Planetariums" },
        h("thead", {}, h("tr", {}, ["Building", "Entries", "Details", "In town data"].map(x => h("th", { scope: "col" }, x)))),
        h("tbody", {}, tileRows)),
      note("Remove the ", h("b", {}, "Watchtower"), " and the counter and badge disappear while the map and triage desk keep working: each concern can be shipped, reviewed and rolled back on its own."),
      slotB);

    // ---------- Clover: agent-assisted authoring ----------
    const cloverPane = h("div", { class: "s-xc-pane", hidden: true },
      note(tag("live"), " Clover writes extensions only in the local Copilot SDK preview, so this static deck does not run it and shows no AI output."),
      h("ol", { class: "s-xc-steps", "aria-label": "Authoring an extension with Clover" },
        h("li", {}, h("b", {}, "Ask"), h("span", {}, " in Clover chat, for example “Show a clickable count of open issues labelled Inbox”, or choose Edit with Clover on a Planetarium.")),
        h("li", {}, h("b", {}, "Clover reads"), h("span", {}, " the contribution points, the viewer's diagnostics and the approved manifest.")),
        h("li", {}, h("b", {}, "Validated proposal"), h("span", {}, ": the same validator as on load; errors go back to Clover to correct.")),
        h("li", {}, h("b", {}, "Independent summary"), h("span", {}, ": a fresh session explains what changes; check it against Review JSON.")),
        h("li", {}, h("b", {}, "You decide"), h("span", {}, ": Install extension, Reload extension or Dismiss. Dismissing keeps the installed version.")),
        h("li", {}, h("b", {}, "Saved locally"), h("span", {}, ": approval saves the Planetarium in your checkout; nothing is committed or pushed."))),
      note("Without the SDK, Clover can still browse the searches these extensions add (Clover → Browse)."));

    // ---------- Tabs ----------
    const panes = [["Manifests", manifestsPane], ["Planetariums", tilesPane], ["Clover authoring", cloverPane]];
    const tabs = panes.map(([name], i) => button(name, null, { "aria-pressed": String(i === 0), "aria-label": `Show ${name}`, onclick: () => showTab(i) }));
    function showTab(i) {
      panes.forEach(([, p], j) => { p.hidden = i !== j; tabs[j].setAttribute("aria-pressed", String(i === j)); });
      // One live status line, moved into the visible pane.
      (i === 1 ? slotB : slotA).append(out);
    }

    const take = h("p", { class: "s-xc-take" }, h("b", {}, "Takeaway: "),
      "small, declarative manifests compose. Stack them into a town for your role, ship each as a building, and review every change as JSON before it installs.");

    const sl = slide({
      group: "extend",
      kicker: "Extending RepoTown",
      title: "Stacked extensions turn the stock town into a security desk",
      lede: "Three Planetariums, one concern each, reshape the whole town at once.",
      layout: "narrow",
      side: [h("div", { class: "s-xc-row", role: "group", "aria-label": "Side panel view" }, ...tabs),
        manifestsPane, tilesPane, cloverPane, take],
      towns: [t],
      stateTabs: tabs, statePanels: panes.map(p => p[1]),
      restoreOverview: () => t.run(closeAll),
      enter: () => {
        for (const x of TILES) installed[x.id] = true;
        syncTiles(); showTab(0);
        say("Security desk: compare with Stock, then use Look to visit each customization.", "ok");
      },
      notes: "Synthetic town demo/security-desk: three issues, four pull requests (three fixes, one failing checks), four code scanning alerts (critical SQL injection, high cross-site scripting, medium hard-coded credentials, a fixed low finding) and three npm packages (one critical alert, one moderate, one current). Two variants share data and seed. Stock shows RepoTown's built-in HUD, Map and inspector. Security desk adds three Planetarium buildings to the town data, each carrying one manifest: Watchtower (Vulnerable packages and Critical and high findings saved searches, a HUD counter bound to the first and an alert badge while the second has matches), Map room (a Security exposure Map layer shading findings by severity with words and strengths, Attention rules that put security alerts first with a reason, and a Fixes in flight street layer wiring each fix PR to its finding) and Triage desk (Security findings first in the Buildings list with severity and location, a Response window row in the alert inspector, issue templates that draft Fix and Upgrade issues, and hazard-striped terrain in the findings district and rails in the docks). Thirteen contributions on ten points cover all five groups of the band. The Manifests tab shows each Planetarium's manifest in its own tab and drives the town to each change. The Planetariums tab opens each building's summary and Extension JSON and removes or restores it in the town data, which uninstalls or reinstalls only that concern. Clover authoring needs the local Copilot SDK preview and is described, not shown: Clover reads the contribution points and diagnostics, proposes a validated manifest, an independent session summarizes the change, and the player installs, reloads or dismisses it; approval saves locally and commits nothing. Takeaway: small declarative manifests compose into a town for a role.",
    });
    sl.el.classList.add("s-ext-combined");
    return sl;
  },
});
