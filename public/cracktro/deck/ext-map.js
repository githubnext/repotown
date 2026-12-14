window.CracktroDeck.slide({
  id: "ext-map",
  css: `
    .rt.rt-narrow.s-ext-map .rt-body { grid-template-columns: 720px 1fr; }
    .s-ext-map .rt-side { gap: 12px; min-height: 0; }
    .s-ext-map [hidden] { display: none !important; }
    .s-ext-map .s-xm-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-ext-map .s-xm-row .rt-btn { padding: 5px 10px; }
    .s-ext-map .s-xm-tabs .rt-btn { font: 600 18px/1.2 var(--mono); }
    .s-ext-map .s-xm-pane { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; align-content: start; min-height: 0; min-width: 0; }
    .s-ext-map .s-xm-note { margin: 0; color: var(--rt-muted); font: 400 19px/1.38 var(--sans); }
    .s-ext-map .s-xm-note b, .s-ext-map .s-xm-note code { color: var(--rt-fg); }
    .s-ext-map code { font: 500 18px/1.3 var(--mono); }
    .s-ext-map pre.rt-code { margin: 0; font-size: 18px; line-height: 1.25; max-height: 250px; overflow: auto; }
    .s-ext-map .s-xm-lbl { font: 600 18px/1.2 var(--sans); color: var(--rt-muted); margin-right: 2px; }
    .s-ext-map .s-xm-out { margin: 0; min-height: 2.8em; max-height: 190px; overflow: auto; padding: 8px 10px; border-radius: 8px; background: rgba(255,255,255,.05); border-left: 4px solid #9198a1; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); overflow-wrap: anywhere; white-space: pre-line; }
    .s-ext-map .s-xm-out.ok { border-left-color: #3fb950; }
    .s-ext-map .s-xm-out.bad { border-left-color: #f85149; }
  `,
  build: (k) => {
    const { h, town, slide, tag, tags, button, json } = k;
    const clone = x => JSON.parse(JSON.stringify(x));

    // ---------- Synthetic release train, identical in both variants ----------
    const base = {
      name: "demo/release-train",
      branch: { name: "main", status: "success" },
      issues: [
        { id: "i1", number: 1, title: "Ship v2.0", state: "open", labels: ["epic"] },
        { id: "i2", number: 2, title: "Move settings to the new store", state: "open", related: [{ relation: "parent", ref: "#1" }] },
        { id: "i3", number: 3, title: "Sync offline edits", state: "open", related: [{ relation: "parent", ref: "#1" }, { relation: "blockedBy", ref: "#2" }] },
        { id: "i4", number: 4, title: "Write the v2.0 upgrade guide", state: "open", related: [{ relation: "parent", ref: "#1" }, { relation: "blockedBy", ref: "#3" }] },
        { id: "i5", number: 5, title: "Footer typo", state: "open", labels: ["docs"] },
      ],
      pulls: [
        { id: "p6", number: 6, title: "Settings store adapter", state: "open", closes: "i2", checks: "failure", review: "pending", health: 42, size: 620, author: "copilot" },
        { id: "p7", number: 7, title: "Offline edit queue", state: "open", closes: "i3", checks: "success", review: "changes", health: 68, size: 340, author: "claude" },
        { id: "p8", number: 8, title: "Upgrade guide draft", state: "draft", closes: "i4", checks: "running", review: "pending", health: 81, size: 90, author: "mona" },
        { id: "p9", number: 9, title: "Fix footer typo", state: "open", closes: "i5", checks: "success", review: "approved", health: 93, size: 4, author: "codex" },
        { id: "p10", number: 10, title: "Release scaffolding", state: "merged", checks: "success", review: "approved", health: 88, size: 210, author: "mona" },
      ],
      runs: [{ id: "r1", number: 31, name: "CI", status: "failure", for: "p6" }],
      agents: [{ id: "a1", number: 2, name: "Release notes writer", engine: "copilot", status: "running", for: "i4" }],
      releases: [{ id: "rel", tag: "v2.0.0-rc.1", name: "Release candidate", state: "prerelease", assets: 2 }],
      dependencies: [{ id: "dep", name: "demo/storage-kit", version: "3.1.0", latest: "4.0.0", state: "outdated" }],
      people: [
        { id: "dev01", avatar: "mona", label: "Ada", script: "idle" },
        { id: "dev02", avatar: "ducky", label: "Bo", script: "idle" },
      ],
    };
    let world = clone(base);
    const openPulls = s => s.pulls.filter(p => p.state === "open" || p.state === "draft");
    const ACTIONS = {
      approve: s => { const p = openPulls(s).find(x => x.review !== "approved"); if (!p) return null; p.review = "approved"; return `Approved PR #${p.number}.`; },
      changes: s => { const p = openPulls(s).find(x => x.review === "approved"); if (!p) return null; p.review = "changes"; return `Requested changes on PR #${p.number}.`; },
      failChecks: s => { const p = openPulls(s).find(x => x.checks !== "failure"); if (!p) return null; p.checks = "failure"; return `Checks failed on PR #${p.number}.`; },
      fixChecks: s => { const ps = openPulls(s).filter(x => x.checks === "failure"); if (!ps.length) return null; for (const p of ps) p.checks = "success"; return `Fixed checks on ${ps.map(p => `#${p.number}`).join(", ")}.`; },
      repair: s => { const p = openPulls(s).filter(x => x.health < 75).sort((a, b) => a.health - b.health)[0]; if (!p) return null; p.health = 86; return `Repaired PR #${p.number}: health now 86.`; },
      split: s => { const p = openPulls(s).sort((a, b) => b.size - a.size)[0]; if (!p || p.size < 40) return null; p.size = Math.round(p.size / 2); return `Split PR #${p.number}: now ${p.size} lines.`; },
    };

    // ---------- One manifest per point ----------
    const MANIFESTS = {
      layers: { version: 1, id: "demo.release-map", contributes: [
        { id: "review", point: "minimap.layers", layer: {
          name: "Review state", hint: "Open and draft PRs by review decision", list: true,
          query: "SELECT title, review AS status FROM pulls WHERE state IN ('open', 'draft')",
          tones: { approved: "ok", changes: "fail", pending: "warn" },
          legend: "Brightest: approved · medium: changes requested · faint: pending",
          town: { levels: { approved: 1, changes: 0.6, pending: 0.3 }, tint: 0.5 }, empty: "No open pull requests" } },
        { id: "size", point: "minimap.layers", layer: {
          name: "PR size", hint: "Lines changed per open PR", list: true,
          query: "SELECT title, size AS value FROM pulls WHERE state IN ('open', 'draft')",
          palette: { name: "cividis", min: 0, max: 800 },
          legend: "Lines changed, 0 to 800: lighter means bigger", town: { tint: 0.5 }, empty: "No open pull requests" } },
      ] },
      attention: { version: 1, id: "demo.release-triage", contributes: [
        { id: "rules", point: "minimap.attention", view: { rules: [
          { when: "failing", kind: "pull", tone: "fail", reason: "Blocks the release: checks failed" },
          { when: "failing", kind: "run", tone: "fail", reason: "Release pipeline failed: read the logs" },
          { when: "poorHealth", kind: "pull", tone: "warn", reason: "Health {health}: repair before merging" },
          { when: "outdated", tone: "info", reason: "Outdated: upgrade after the release" },
        ] } },
      ] },
      streets: { version: 1, id: "demo.release-paths", contributes: [
        { id: "path", point: "city.layers", layer: { name: "Release path", tone: "warn", enabled: true, relations: ["blocks", "parent"] } },
        { id: "shipping", point: "city.layers", layer: { name: "Shipping PRs", tone: "ok", enabled: true, relations: ["closes"] } },
        { id: "candidate", point: "city.layers", layer: { name: "Bound for v2.0.0", tone: "info", enabled: false,
          connections: [{ from: "#9", to: "rel" }, { from: "#10", to: "rel" }] } },
        { id: "agents", point: "city.layers", layer: { name: "Agent work", tone: "agent", enabled: false, relations: ["for"] } },
      ] },
      bars: { version: 1, id: "demo.review-load", contributes: [
        { id: "size", point: "city.bars", view: {
          query: "SELECT size AS value FROM pulls WHERE state IN ('open', 'draft')", max: 400,
          bands: [{ min: 0, tone: "ok" }, { min: 50, tone: "warn" }, { min: 100, tone: "fail" }] } },
        { id: "done", point: "city.bars", view: { query: "SELECT id FROM pulls WHERE state = 'merged'", bands: [] } },
      ] },
      lots: { version: 1, id: "demo.release-lots", contributes: [
        { id: "plan", point: "lots.actions", view: { kind: "issue", order: 1, label: "Plan release work", aboutLabel: "Plan release work on {label}",
          icon: "rocket", hint: "File an issue for the v2.0 milestone" } },
        { id: "ask", point: "lots.actions", view: { kind: "task", order: 2, label: "Ask Copilot to help ship", icon: "copilot",
          hint: "Start a simulated agent session on this lot" } },
        { id: "automate", point: "lots.actions", view: { kind: "agent", order: 3, label: "Automate a release chore", icon: "workflow",
          hint: "Build an agentic workflow for the release" } },
      ] },
    };

    const VIEWS = {
      layers: [{ layer: "health-map", open: true }, { layer: "review", open: true }],
      attention: [{ layer: "attention", open: true }, { layer: "attention", open: true }],
      streets: [{ open: false }, { open: false }],
      bars: [{ open: false }, { open: false }],
      lots: [{ open: false }, { open: false }],
    };
    const game = { game: "town", seed: "ext-map" };
    const variants = [
      { label: "Without", config: { data: world, game } },
      { label: "With extension", config: { data: world, game, extensions: [MANIFESTS.layers] } },
    ];
    let current = "layers";
    function configure() {
      variants.forEach((v, i) => {
        v.config.data = clone(world);
        v.config.view = { motion: false, sound: false, minimap: VIEWS[current][i] };
      });
      variants[1].config.extensions = [MANIFESTS[current]];
    }
    configure();

    const out = h("p", { class: "s-xm-out", role: "status", "aria-live": "polite" }, "");
    function say(text, kind) { out.className = `s-xm-out ${kind || ""}`; out.textContent = text; }
    const withExt = () => t.index === 1;
    const AFTER = { streets: () => setTimeout(syncWires, 300), bars: () => setTimeout(readBars, 600) };
    const t = town({ title: "demo/release-train", variants, initial: 1, hint: "",
      onVariant: i => {
        for (const v of variants) v.config.data = clone(world);
        say(i ? `With ${MANIFESTS[current].id}: same data and seed, one manifest added.` : "Without: the built-in map and streets only, same data and seed.", "ok");
        AFTER[current]?.();
      } });
    const hintEl = t.el.querySelector(".rt-hint");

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
      AFTER[current]?.();
    }
    function resetWorld() {
      world = clone(base);
      for (const v of variants) v.config.data = clone(world);
      t.reset();
      say("World reset: 4 open PRs (1 failing checks, 1 changes requested, 1 draft), 1 merged, an epic with 3 sub-issues.", "ok");
      AFTER[current]?.();
    }
    const worldBtn = (label, name, aria) => button(label, null, { "aria-label": aria, onclick: () => act(name) });
    const pane = (...children) => h("div", { class: "s-xm-pane", hidden: true }, ...children);
    const row = (label, ...children) => h("div", { class: "s-xm-row", role: "group", "aria-label": label },
      h("span", { class: "s-xm-lbl", "aria-hidden": "true" }, `${label}:`), ...children,
      label === "World" ? button("Reset", "reset", { "aria-label": "Reset the synthetic town data to its starting state", onclick: resetWorld }) : null);
    const note = (...c) => h("p", { class: "s-xm-note" }, ...c);

    // Reads the Map's Data list (the same readings the panel shows) into the side.
    const readData = (prefix) => t.run((v, w) => {
      v.minimap(true);
      const map = w.document.querySelector(".ccity-minimap canvas");
      if (!map) return say("Map not found.", "bad");
      map.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter" }));
      const items = [...w.document.querySelectorAll(".ccity-map-data li")].map(li => li.textContent);
      say(`${prefix} (${v.minimapLayer()}):\n${items.join("\n")}`, "ok");
    });

    // ---------- minimap.layers ----------
    const LAYERS = [["status", "Status"], ["health-map", "Health"], ["review", "Review state"], ["size", "PR size"]];
    const layerBtns = LAYERS.map(([id, name]) => button(name, null, { "data-town-step": "", "data-layer": id, "aria-pressed": "false",
      "aria-label": `Show the ${name} layer on the Map`, onclick: () => t.run((v, w) => {
        v.minimap(true);
        let ok = false;
        try { ok = v.minimapLayer(id) === id; } catch { ok = false; }
        syncLayerBtns(v, w);
        if (!ok) return say(`${name} isn't installed here: press With extension.`, "bad");
        const legend = MANIFESTS.layers.contributes.find(c => c.id === id)?.layer.legend;
        say(`Map layer: ${name}.${legend ? ` Legend: ${legend}` : ""}`, "ok");
      }) }));
    const paint = button("Apply layer to town", null, { "aria-pressed": "false",
      "aria-description": "Apply the Map layer to the town's buildings (the Map's Apply layer to town checkbox)",
      onclick: () => t.run((v, w) => {
        v.minimap(true);
        const box = w.document.querySelector(".ccity-town-layer input");
        if (!box) return say("Apply layer to town not found.", "bad");
        box.click(); syncLayerBtns(v, w);
        say(box.checked ? `Painting the town with ${v.minimapLayer()}: matching lots keep colour, the rest turn gray.` : "Town colours restored.", "ok");
      }) });
    function syncLayerBtns(v, w) {
      const cur = v.minimapLayer();
      for (const b of layerBtns) b.setAttribute("aria-pressed", String(b.dataset.layer === cur));
      paint.setAttribute("aria-pressed", String(!!w.document.querySelector(".ccity-town-layer input")?.checked));
    }
    const layersPane = pane(
      note(tag("implemented"), " Two ", h("b", {}, "Map layers"), " from SQL: review decisions as theme tones with ", h("b", {}, "town levels"),
        " and a legend, and PR size on the colour-blind-safe ", h("b", {}, "Cividis"), " scale. Press Enter on the map to list readings."),
      json(MANIFESTS.layers, { "aria-label": "minimap.layers manifest" }),
      row("Map", ...layerBtns),
      row("Town", paint, button("Read Data", null, { "aria-label": "Open the Map's Data list for the current layer", onclick: () => readData("Data") })),
      row("World", worldBtn("Approve a PR", "approve", "Approve the next open pull request"),
        worldBtn("Split biggest PR", "split", "Halve the size of the largest open pull request")));

    // ---------- minimap.attention ----------
    const attentionPane = pane(
      note(tag("implemented"), " One ", h("b", {}, "rule list"), " replaces what Attention flags. First match wins; each rule has a tone and a ",
        h("b", {}, "reason"), " in words. Here low health (under 75) stays quiet and outdated deps read as info, not warn."),
      json(MANIFESTS.attention, { "aria-label": "minimap.attention manifest" }),
      row("Map", button("Read Attention", null, { "aria-label": "Open the Attention layer's Data list with each reason", onclick: () => t.run(v => {
        v.minimapLayer("attention"); return readData("Attention");
      }) })),
      row("World", worldBtn("Fail checks", "failChecks", "Make checks fail on the next open pull request"),
        worldBtn("Fix checks", "fixChecks", "Make all failing checks pass"),
        worldBtn("Repair a PR", "repair", "Raise the health of the weakest open pull request to 86")));

    // ---------- city.layers ----------
    const WIRES = [["path", "Release path"], ["shipping", "Shipping PRs"], ["candidate", "Bound for v2.0.0"], ["agents", "Agent work"]];
    const wireOn = Object.fromEntries(WIRES.map(([id]) => [id, MANIFESTS.streets.contributes.find(c => c.id === id).layer.enabled]));
    const wireBox = (w, id) => w.document.querySelector(`input[data-layer="demo.release-paths:${id}"]`);
    const wireBtns = WIRES.map(([id, name]) => button(name, null, { "aria-pressed": String(wireOn[id]), "aria-label": `Toggle the ${name} street layer`,
      onclick: () => { if (!withExt()) return say("This town has no extension: press With extension first.", "bad"); wireOn[id] = !wireOn[id]; syncWires(); } }));
    function syncWires() {
      WIRES.forEach(([id], i) => wireBtns[i].setAttribute("aria-pressed", String(wireOn[id])));
      if (!withExt()) return;
      t.run((v, w) => {
        for (const [id] of WIRES) {
          const box = wireBox(w, id);
          if (box && box.checked !== wireOn[id]) { box.checked = wireOn[id]; box.dispatchEvent(new w.Event("change")); }
        }
        setTimeout(() => {
          const parts = WIRES.filter(([id]) => wireOn[id]).map(([id, name]) => `${name}: ${wireBox(w, id)?.parentElement?.lastElementChild?.textContent || "0"} wires`);
          say(parts.length ? parts.join(" · ") : "All contributed street layers off.", "ok");
        }, 500);
      });
    }
    const pick = (id, label) => button(label, null, { "data-town-step": "", "aria-label": `Select ${label} to dim unrelated wires`, onclick: () => t.run(v => {
      v.select(id); v.focus(id); say(`Selected ${label}: its wires stay bright, the rest dim.`, "ok");
    }) });
    const streetsPane = pane(
      note(tag("implemented"), " ", h("b", {}, "Street layers"), " draw relationships as wires on the roads. Combine relation types into one layer, or connect ",
        "buildings by reference. Each becomes a checkbox in the town's ", h("b", {}, "Layers"), " panel."),
      json(MANIFESTS.streets, { "aria-label": "city.layers manifest" }),
      row("Layers", ...wireBtns),
      row("Town", pick("i4", "Issue #4"), pick("p6", "PR #6"), button("Open Layers", null, { "data-town-step": "", "aria-label": "Open the town's Layers panel with connection lists", onclick: () => t.run((v, w) => {
        const b = w.document.querySelector('button[aria-label="Layers"], button[title="Layers"]');
        if (!b) return say("Layers button not found.", "bad");
        b.click(); say(withExt() ? "Layers: the four contributed rows follow the built-ins; expand a row to list its connections." : "Layers: built-in rows only.", "ok");
      }) })));

    // ---------- city.bars ----------
    function readBars() {
      t.run((v, w) => {
        const rows = [...w.document.querySelectorAll("button[data-id]")]
          .filter(b => /^p\d+$/.test(b.dataset.id))
          .map(b => { const p = world.pulls.find(x => x.id === b.dataset.id); const m = /(\d+)%/.exec(b.getAttribute("aria-description") || "");
            return `PR #${p.number} (${p.size} lines, health ${p.health}): ${m ? `bar ${m[1]}%` : "no bar"}`; });
        say(rows.length ? `Buildings list bars:\n${rows.join("\n")}` : "Buildings list not ready yet.", rows.length ? "ok" : "bad");
      });
    }
    const barsPane = pane(
      note(tag("implemented"), " ", h("b", {}, "Bars"), " over buildings from SQL. This one swaps PR health for review load (lines over a 400-line budget, ",
        "bands at 50% and 100%) and hides bars on merged PRs. The Buildings list reads each bar as a percentage."),
      json(MANIFESTS.bars, { "aria-label": "city.bars manifest" }),
      row("Read", button("Read bars", null, { "aria-label": "Read each pull request's bar percentage from the town's Buildings list", onclick: readBars })),
      row("World", worldBtn("Split biggest PR", "split", "Halve the size of the largest open pull request"),
        worldBtn("Repair a PR", "repair", "Raise the health of the weakest open pull request to 86")));

    // ---------- lots.actions ----------
    const openMenu = (about) => t.run((v, w) => {
      v.closeIssue?.();
      if (about) { v.select("i1"); } else v.select(null);
      setTimeout(() => {
        if (!v.buildMenu()) return say("No free lot near the view.", "bad");
        const menu = w.document.querySelector(".ccity-build");
        const items = [...(menu?.querySelectorAll('[role="menuitem"], button') ?? [])].map(b => (b.textContent || "").trim()).filter(Boolean);
        say(`Build menu:\n${items.join("\n")}`, "ok");
      }, 150);
    });
    const lotsPane = pane(
      note(tag("implemented"), " ", h("b", {}, "Empty-lot choices"), ": rename, re-icon and reorder what the build menu offers. ",
        "The host still decides which choices are eligible and runs them."),
      json(MANIFESTS.lots, { "aria-label": "lots.actions manifest" }),
      row("Lot", button("Open build menu", null, { "data-town-step": "", "aria-label": "Open the build menu on the free lot nearest the view's centre", onclick: () => openMenu(false) }),
        button("…about issue #1", null, { "data-town-step": "", "aria-label": "Select issue #1, then open the build menu on a free lot", onclick: () => openMenu(true) })));

    const PANES = [
      ["layers", "minimap.layers", layersPane, "Map (bottom right): compare Health with the two contributed layers, then apply one to the town."],
      ["attention", "minimap.attention", attentionPane, "Map shows Attention: compare which buildings it flags and why (Read Attention lists reasons)."],
      ["streets", "city.layers", streetsPane, "Wires on the roads: the release path (blockers and parents) and closing PRs. Select a building to dim the rest."],
      ["bars", "city.bars", barsPane, "Bars over PRs: Without shows health; With shows review load and none on the merged PR."],
      ["lots", "lots.actions", lotsPane, "Open the build menu on an empty lot: compare its choices, labels and order."],
    ];
    const tabs = PANES.map(([key, point], i) => button(point, null, { "aria-pressed": String(i === 0), "aria-label": `Show the ${point} contribution`, onclick: () => showTab(key) }));
    function showTab(key, reload = true) {
      current = key;
      PANES.forEach(([k2, , p, hint], j) => {
        p.hidden = k2 !== key; tabs[j].setAttribute("aria-pressed", String(k2 === key));
        if (k2 === key && hintEl) hintEl.textContent = hint;
      });
      configure();
      if (reload) { t.show(t.index); }
    }

    const sl = slide({
      group: "extend",
      kicker: "Extending RepoTown",
      title: "Map and street extensions paint, rank and connect the same town in new ways",
      lede: "Each tab adds one manifest to the same release-train town; change the world and it follows.",
      layout: "narrow",
      side: [
        h("div", { class: "s-xm-row s-xm-tabs", role: "group", "aria-label": "Contribution point" }, ...tabs),
        layersPane, attentionPane, streetsPane, barsPane, lotsPane,
        out,
      ],
      towns: [t],
      stateTabs: tabs, statePanels: PANES.map(p => p[2]),
      enter: () => { world = clone(base); showTab(current, false); say("Pick a tab, then compare Without and With extension or change the world."); },
      notes: "Synthetic town demo/release-train: an epic issue with three sub-issues chained by blockers, four open or draft pull requests that close them (one failing checks with health 42 and 620 lines, one with changes requested, one draft, one approved), a merged pull request, a failing CI run, a running release-notes agent, a release candidate and an outdated dependency. Two variants share data and seed; With extension adds one manifest chosen by the tab. minimap.layers adds two Map layers written in SQL: review decisions mapped to theme tones with town levels and a legend, and pull request size on the Cividis scale; Apply layer to town paints the same reading on the lots, and Data lists every reading in words. minimap.attention replaces the built-in Attention rule list: failing checks and failed runs stay red with a release reason, poor health becomes a warning with the score, outdated dependencies become information, and low health alone no longer flags. city.layers adds four street layers: blockers plus parent issues as one Release path, closing pull requests, explicit connections to the release, and agent work; each appears as a checkbox in the town's Layers panel and selecting a building dims unrelated wires. city.bars replaces health bars on pull requests with review load against a 400-line budget and hides bars on merged pull requests; the Buildings list reads each bar as a percentage. lots.actions renames, re-icons and reorders the empty-lot build menu; the host still chooses eligible actions. All values are synthetic.",
    });
    sl.el.classList.add("s-ext-map");
    return sl;
  },
});
