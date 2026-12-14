window.CracktroDeck.slide({
  id: "world-links",
  css: `
    .s-world-links .rt-side { gap: 12px; }
    .s-world-links .s-wl-pane { display: grid; gap: 10px; }
    .s-world-links .s-wl-pane[hidden] { display: none; }
    .s-world-links .s-wl-label { margin: 0; color: var(--rt-muted); font: 600 18px/1.2 var(--mono); letter-spacing: .06em; text-transform: uppercase; }
    .s-world-links .s-wl-text { margin: 0; font-size: 19px; line-height: 1.35; color: var(--rt-muted); }
    .s-world-links .s-wl-text b { color: var(--rt-fg); }
    .s-world-links .s-wl-layers { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .s-world-links .s-wl-layers button { display: grid; grid-template-columns: auto 1fr; gap: 0 8px; align-items: center; text-align: left;
      font: 600 19px/1.2 var(--sans, inherit); padding: 6px 10px; border-radius: 10px; border: 2px solid var(--rt-line);
      background: var(--rt-panel); color: var(--rt-fg); cursor: pointer; }
    .s-world-links .s-wl-layers button small { grid-column: 2; font: 400 18px/1.2 var(--sans, inherit); color: var(--rt-muted); }
    .s-world-links .s-wl-layers button .box { grid-row: span 2; font: 700 20px/1 var(--mono); }
    .s-world-links .s-wl-layers button[aria-pressed="true"] { border-color: var(--rt-accent, var(--rt-green)); box-shadow: inset 6px 0 0 var(--rt-accent, var(--rt-green)); }
    .s-world-links .s-wl-layers button:focus-visible { outline: 4px solid var(--rt-blue); outline-offset: 2px; }
    .s-world-links .rt-cards { gap: 6px; overflow: visible; }
    .s-world-links .rt-card { padding: 4px 10px; gap: 0 8px; grid-template-columns: auto 1fr; align-content: start; }
    .s-world-links .rt-card .rt-glyph { grid-row: span 2; font: 700 18px/1.3 var(--mono); color: var(--rt-muted); }
    .s-world-links .rt-card b { font-size: 19px; line-height: 1.2; }
    .s-world-links .rt-card small { font-size: 18px; line-height: 1.2; }
    .s-world-links .s-wl-live { margin: 0; min-height: 1.4em; font: 18px/1.3 var(--mono); color: var(--rt-fg); white-space: pre-line; }
    .s-world-links .s-wl-live span { color: var(--rt-muted); }
    .s-world-links .s-wl-ctl { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  `,
  build: (k) => {
    const { h, town, slide, tags, tag, inventory, button, kbd } = k;

    // Related work: an epic with sub-issues, a blocker, closing PRs, a mention, a feature stack, a run and an agent.
    const related = {
      data: {
        name: "demo/offline-mode",
        branch: { name: "main", status: "success" },
        issues: [
          { id: "i-epic", number: 10, title: "Offline mode", state: "open", labels: ["enhancement"] },
          { id: "i-sync", number: 11, title: "Queue edits while offline", state: "open", labels: ["enhancement"],
            related: [{ relation: "parent", ref: "#10" }] },
          { id: "i-cache", number: 12, title: "Cache pages for offline reading", state: "open", labels: ["enhancement"],
            related: [{ relation: "parent", ref: "#10" }, { relation: "blockedBy", ref: "#13" }] },
          { id: "i-schema", number: 13, title: "Versioned storage schema", state: "open", labels: ["enhancement"] },
          { id: "i-bug", number: 14, title: "Edits lost when the tab closes", state: "open", labels: ["bug"],
            related: [{ relation: "mentions", ref: "#21" }] },
        ],
        features: [{ id: "f-cache", title: "Offline cache" }],
        pulls: [
          { id: "p-sync", number: 21, title: "Persist the edit queue", state: "open", checks: "running", review: "pending", author: "copilot", size: 140, closes: "i-sync" },
          { id: "p-schema", number: 22, title: "Storage schema v2", state: "open", checks: "success", review: "approved", author: "mona", size: 90, closes: "i-schema" },
          { id: "p-c1", number: 23, title: "Cache store", state: "merged", feature: "f-cache", checks: "success", review: "approved", author: "mona", size: 120, health: 90 },
          { id: "p-c2", number: 24, title: "Cache eviction", state: "open", feature: "f-cache", checks: "success", review: "pending", author: "ducky", size: 80 },
          { id: "p-c3", number: 25, title: "Offline reader", state: "open", feature: "f-cache", checks: "success", review: "approved", author: "copilot", size: 110, closes: "i-cache" },
        ],
        runs: [{ id: "r-ci", number: 301, name: "CI", status: "running", for: "p-sync" }],
        agents: [{ id: "ag-triage", name: "Issue triage", engine: "copilot", status: "running", for: "i-bug",
          workflow: { on: "issues", tools: ["github"], outputs: ["add-comment"], prompt: "Label new issues." } }],
      },
      game: { game: "town", seed: "offline-mode" },
      view: { motion: false, focus: "i-cache" },
    };

    // Streets and river: walkers on fixed routes, boats, docks, airports, and a URL-installed layer that draws flows.
    const harbor = {
      data: {
        name: "demo/harbor",
        branch: { name: "main", status: "success" },
        issues: [{ id: "i-docs", number: 3, title: "Document the export command", state: "open", labels: ["docs"] }],
        pulls: [{ id: "p-ready", number: 9, title: "Export to CSV", state: "open", checks: "success", review: "approved", author: "mona", size: 80, closes: "i-docs" }],
        runs: [
          { id: "r-deploy", number: 88, name: "Deploy site", status: "success", for: "branch" },
          { id: "r-release", number: 89, name: "Release", status: "success", for: "branch" },
        ],
        deployments: [
          { id: "d-pages", environment: "github-pages", status: "success", url: "https://example.org/" },
          { id: "d-stage", environment: "staging", status: "running", url: "https://staging.example.org/" },
        ],
        releases: [
          { id: "rel-1", tag: "v2.3.0", name: "Harbor lights", assets: 2, notes: "Adds CSV export." },
          { id: "rel-rc", tag: "v2.4.0-rc.1", state: "prerelease", assets: 1 },
        ],
        dependencies: [
          { id: "dep-ok", name: "demo/parser", version: "4.1.0", latest: "4.1.0", ecosystem: "npm", state: "healthy" },
          { id: "dep-old", name: "demo/http", version: "1.2.0", latest: "2.0.0", ecosystem: "npm", state: "outdated" },
          { id: "dep-alert", name: "demo/yaml", version: "0.9.1", latest: "0.9.3", ecosystem: "npm", severity: "high", state: "alert" },
        ],
        people: [
          { id: "dev01", avatar: "mona", label: "Ada", visits: ["p-ready", "r-deploy", "d-pages"], script: "patrol" },
          { id: "dev02", avatar: "ducky", label: "Bo", visits: ["dep-old", "rel-1", "i-docs"], script: "patrol" },
        ],
        flows: [
          { from: "p-ready", to: "branch", label: "merge", active: true },
          { from: "r-deploy", to: "d-pages", label: "deploy", active: true },
          { from: "r-release", to: "rel-1", label: "publish", active: true },
        ],
      },
      game: { game: "town", seed: "harbor" },
      extensions: [{ version: 1, id: "demo.links", contributes: [
        { id: "deliver", point: "city.layers", layer: { name: "Delivery routes", tone: "info", enabled: true,
          connections: [{ from: "p-ready", to: "branch" }], flow: "deploy" } },
        { id: "publish", point: "city.layers", layer: { name: "Publishing", tone: "ok", enabled: true, flow: "publish" } },
      ] }],
      view: { motion: false, minimap: { open: true, layer: "status" } },
    };

    // Islands: the starting town with a published release, opened on the repository map.
    const isle = {
      data: {
        name: "demo/harbor",
        branch: { name: "main", status: "success" },
        issues: [{ id: "i-docs", number: 3, title: "Document the export command", state: "open" }],
        releases: [{ id: "rel-1", tag: "v2.3.0", name: "Harbor lights", assets: 2 }],
        dependencies: [{ id: "dep-ok", name: "demo/parser", version: "4.1.0", latest: "4.1.0", state: "healthy" }],
      },
      game: { game: "town", seed: "harbor", maxRepos: 3 },
      view: { motion: false },
    };

    let mode = 0;
    const HINTS = [
      "Toggles drive the town's own Layers panel (stack icon, camera toolbar). Select a building to dim unrelated wires.",
      "Residents patrol fixed routes; the Map shows districts. Layers lists the two URL-installed layers beside the built-ins.",
      "Opens on the repository map. Click a dashed tile to add an island yourself, or a town label to visit it.",
    ];
    const t = town({ title: "Connected towns",
      variants: [
        { label: "Related work", config: related, districts: ["issues", "pulls", "features", "runs", "agents"] },
        { label: "Streets & river", config: harbor, districts: ["issues", "pulls", "runs", "deployments", "releases", "dependencies", "people", "minimap"] },
        { label: "Islands", config: isle, flags: ["islands"], districts: ["releases", "dependencies", "islands"] },
      ],
      hint: HINTS[0],
      onVariant: i => {
        mode = i;
        panes.forEach((p, j) => { p.hidden = j !== i; });
        t.el.querySelector(".rt-hint").textContent = HINTS[i];
        setTimeout(() => applyLayers());
      } });

    // ----- Related work: the five built-in Layers checkboxes, driven from the slide -----
    const LAYERS = [
      { id: "closes", name: "Closing PRs", text: "PR → issue it closes", on: true },
      { id: "blocks", name: "Blockers", text: "Prerequisite → blocked work", on: true },
      { id: "parent", name: "Parent issues", text: "Sub-issue → parent", on: true },
      { id: "mentions", name: "Mentions", text: "Issue → what it mentions", on: false },
      { id: "work", name: "Runs and agents", text: "Run or agent → target", on: false },
    ];
    const input = (w, id) => w.document.querySelector(`input[data-layer="repotown.hud:layers.${id}"]`);
    const live = h("p", { class: "s-wl-live", "aria-live": "polite" }, h("span", {}, "Wires: "), "loading");
    function readCounts(w) {
      const parts = LAYERS.filter(l => l.on).map(l => {
        const n = input(w, l.id)?.parentElement?.lastElementChild?.textContent || "0";
        return `${l.name.split(" ")[0]} ${n}`;
      });
      live.replaceChildren(h("span", {}, "Wires: "), parts.join(" · ") || "all layers off");
    }
    function applyLayers() {
      if (mode !== 0) return;
      t.run((v, w) => {
        for (const l of LAYERS) {
          const box = input(w, l.id);
          if (box && box.checked !== l.on) { box.checked = l.on; box.dispatchEvent(new w.Event("change")); }
        }
        for (const ms of [300, 1200, 2500]) setTimeout(() => readCounts(w), ms);
      });
    }
    const toggles = LAYERS.map(l => {
      const mark = h("span", { class: "box", "aria-hidden": "true" }, l.on ? "☑" : "☐");
      const b = h("button", { type: "button", "aria-pressed": String(l.on), onclick: () => {
        l.on = !l.on;
        b.setAttribute("aria-pressed", String(l.on));
        mark.textContent = l.on ? "☑" : "☐";
        applyLayers();
      } }, mark, l.name, h("small", {}, l.text));
      return b;
    });
    const relCards = inventory(t, [
      { name: "Parent issue", glyph: "◎", text: "#10 Offline mode", id: "i-epic" },
      { name: "Blocked issue", glyph: "⊘", text: "#12 waits on #13", id: "i-cache" },
      { name: "Closing PR", glyph: "⇢", text: "#21 closes #11", id: "p-sync" },
      { name: "Stacked floor", glyph: "▤", text: "#25 waits on floor #24", id: "p-c3" },
    ], { cols: 2, action: (v, id) => { v.select(id); v.focus(id); } });
    const relPane = h("div", { class: "s-wl-pane" },
      h("p", { class: "s-wl-label" }, "Related work layers"),
      h("div", { class: "s-wl-layers", role: "group", "aria-label": "Related work layers" }, toggles),
      live,
      h("p", { class: "s-wl-label" }, "Select one: its wires stay bright"),
      relCards,
      h("p", { class: "s-wl-text" }, h("b", {}, "Duplicates"), " aren't a link kind yet: only closes, blocks, parent and mentions. ", tag("gap")));

    // ----- Streets & river -----
    const harborCards = inventory(t, [
      { name: "Walker on a route", glyph: "☺", text: "Ada patrols PR → run → airport", id: "dev01" },
      { name: "Airport", glyph: "◎", text: "Deployment, fed by the run", id: "d-pages" },
      { name: "Shipyard dock", glyph: "⚓", text: "Release v2.3.0 sails from here", id: "rel-1" },
      { name: "Healthy boat", glyph: "✓", text: "demo/parser 4.1.0", id: "dep-ok" },
      { name: "Outdated boat", glyph: "⌛", text: "demo/http 1.2.0 → 2.0.0", id: "dep-old" },
      { name: "Alert boat", glyph: "!", text: "demo/yaml, high severity", id: "dep-alert" },
    ], { cols: 2 });
    const harborPane = h("div", { class: "s-wl-pane", hidden: true },
      h("p", { class: "s-wl-text" }, h("b", {}, "Streets"), " join every district to Town Hall; residents and couriers walk them. ",
        h("b", {}, "The river"), " on the north edge carries dependency boats and the Shipyard's releases."),
      h("p", { class: "s-wl-label" }, "Pick one to centre it"),
      harborCards,
      h("p", { class: "s-wl-text" }, h("b", {}, "Wires here"), " come from a two-layer extension in the URL config: ",
        "it draws the ", h("i", {}, "deploy"), " and ", h("i", {}, "publish"), " flows on the streets."));

    // ----- Islands -----
    const isleLive = h("p", { class: "s-wl-live", "aria-live": "polite" }, h("span", {}, "Map: "), "demo/harbor alone");
    const addIsland = button("Add a neighbour island", "play", { class: "rt-btn rt-primary",
      "aria-label": "Add a simulated neighbour town on the repository map", onclick: () => t.run(async (v, w) => {
        const d = w.document;
        const tile = d.querySelector(".ccity-islands button.ccity-empty-island");
        if (!tile) { isleLive.replaceChildren(h("span", {}, "Map: "), "no free tile (limit reached)"); return; }
        tile.click();
        await new Promise(r => setTimeout(r, 150));
        const sim = [...d.querySelectorAll(".ccity-island-form button")].find(b => b.getAttribute("aria-label") === "Add a simulated town");
        sim?.click();
        await new Promise(r => setTimeout(r, 600));
        const names = [...d.querySelectorAll(".ccity-islands button[data-island]")].map(b => b.textContent).filter(n => n.includes("/"));
        const ships = [...d.querySelectorAll(".ccity-islands .ccity-cargo")].map(b => b.title);
        isleLive.replaceChildren(h("span", {}, "Map: "), `${names.join(", ")}\n${ships.join("\n") || "no boats yet"}`);
      }) });
    const islePane = h("div", { class: "s-wl-pane", hidden: true },
      h("p", { class: "s-wl-text" }, "Each repository is an island. A boat sails a release to towns that depend on it."),
      h("div", { class: "s-wl-ctl" }, addIsland),
      isleLive,
      h("p", { class: "s-wl-text" }, kbd("G"), " map · ", kbd("E"), " / ", kbd("Q"), " next or previous island · ", kbd("Esc"), " back to town."),
      h("p", { class: "s-wl-text" }, "In custom towns, add neighbours on the map. A world recipe URL generates up to eight islands per map."));

    const panes = [relPane, harborPane, islePane];

    const sl = slide({
      group: "world",
      kicker: "How things connect",
      title: "Related work runs along the streets, and releases sail between repositories",
      lede: "Layers wire related work along the roads; boats carry dependencies and releases.",
      side: [tags("implemented", "simulated"), ...panes],
      towns: [t],
      cardPanel: i => { if (mode !== i) t.show(i); },
      cardOverview: () => { if (mode !== 0) t.show(0); },
      enter: () => { setTimeout(applyLayers, 400); },
      notes: "Three synthetic towns. Related work (demo/offline-mode): an epic with two sub-issues, a blocked issue, closing PRs, a mention, a three-floor feature stack, a CI run and a triage agent; slide toggles drive the town's built-in Layers checkboxes. Streets & river (demo/harbor): residents patrol fixed routes, boats show healthy, outdated and alert dependencies, the Shipyard docks releases, airports show deployments, and a URL-installed extension draws deploy and publish flows as wires. Islands: this custom harbour adds a simulated neighbour on the repository map. A boat carries the home release to that neighbour. A world recipe URL instead generates up to eight islands per map, including home. All data is simulated. Related work does not support duplicate-of links.",
    });
    sl.el.classList.add("s-world-links");
    return sl;
  },
});
