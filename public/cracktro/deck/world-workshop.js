window.CracktroDeck.slide({
  id: "world-workshop",
  css: `
    .s-world-workshop .rt-side { gap: 10px; }
    .s-world-workshop .s-ww-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .s-world-workshop .s-ww-cards .rt-card { padding: 6px 10px; gap: 0 8px; grid-template-columns: auto 1fr; align-items: baseline; text-align: left; }
    .s-world-workshop .s-ww-cards .rt-glyph { font: 700 18px/1.3 var(--mono); color: var(--rt-muted); }
    .s-world-workshop .s-ww-cards b { font-size: 19px; line-height: 1.2; }
    .s-world-workshop .s-ww-cards small { grid-column: 2; font-size: 18px; line-height: 1.2; white-space: nowrap; }
    .s-world-workshop .s-ww-entry { font-size: 18px; line-height: 1.28;
      padding: 8px 10px; border: 2px solid var(--rt-line); border-radius: 10px; background: var(--rt-panel); }
    .s-world-workshop .s-ww-entry h3 { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin: 0 0 5px; font-size: 21px; color: var(--rt-fg); }
    .s-world-workshop .s-ww-entry dl { display: grid; grid-template-columns: 6.4em 1fr; gap: 3px 10px; margin: 0; }
    .s-world-workshop .s-ww-entry dt { color: var(--rt-accent, var(--rt-green)); font: 700 18px/1.28 var(--mono); }
    .s-world-workshop .s-ww-entry dd { margin: 0; color: var(--rt-fg); }
    .s-world-workshop .s-ww-ctl { display: flex; flex-wrap: wrap; gap: 8px; }
    .s-world-workshop .s-ww-ctl .rt-btn { font-size: 18px; }
    .s-world-workshop .s-ww-live { margin: 0; min-height: 1.3em; font: 18px/1.3 var(--mono); color: var(--rt-fg); }
    .s-world-workshop .s-ww-live span { color: var(--rt-muted); }
  `,
  build: (k) => {
    const { h, town, slide, tag, tags, button } = k;

    const docsBook = { version: 1, id: "team.docs", contributes: [
      { id: "open", point: "simulation.queries", query: { kind: "issue", state: "open" } },
      { id: "code", point: "simulation.rules", rule: { action: { id: "code", targets: "open" }, priority: 4, cooldownMinutes: 0 } },
    ] };
    const config = {
      data: {
        name: "demo/workshop",
        branch: { name: "main", status: "success" },
        issues: [
          { id: "i-docs", number: 1, title: "Document the export command", state: "open", labels: ["documentation"] },
          { id: "i-dark", number: 2, title: "Add a dark mode toggle", state: "open", labels: ["enhancement"] },
        ],
        pulls: [
          { id: "p-login", number: 3, title: "Fix login timeout", state: "open", author: "mona", checks: "failure" },
          { id: "p-cache", number: 4, title: "Cache search results", state: "open", author: "ducky", checks: "success" },
        ],
        agents: [{ id: "ag-triage", name: "Issue triage", engine: "copilot", status: "idle",
          workflow: { on: "issues", tools: ["github"], outputs: ["add-labels"], prompt: "Label new issues by area." } }],
        planetariums: [{ id: "team.triage", name: "Triage Planetarium", summary: "Adds a Triage picker that lists open issues.",
          contributes: [{ id: "triage", point: "picker.views", view: { heading: "Triage", filter: { kind: "issue", state: "open" } } }] }],
        people: [{ id: "dev01", avatar: "mona" }, { id: "dev02", avatar: "ducky" }, { id: "dev03", avatar: "mona" }],
        events: [{ text: "Workshop district opened" }],
      },
      game: { game: "town", seed: "workshop" },
      extensions: [{ version: 1, id: "team.workshop", contributes: [
        { id: "plan", point: "lots.actions", view: { kind: "issue", label: "Plan work", aboutLabel: "Plan work on {label}", icon: "issue-opened", order: 5 } },
        { id: "bench", point: "lots", lot: { district: "playbook", tone: "accent", pattern: "grid", scenes: ["garden"] } },
      ] }],
      playbooks: [
        { manifest: "town.review", developers: ["dev01", "dev02"] },
        { manifest: docsBook, developers: ["dev03"] },
      ],
      view: { motion: false, sound: false },
    };
    // The URL can't seed assignments into a locked town (the board refuses enable), so the locked variant has none.
    const { playbooks: _seeded, ...unseeded } = config;
    const locked = { ...unseeded, game: { ...config.game, features: { npcEditor: false } } };

    const t = town({ title: "demo/workshop", flags: ["cityTime"],
      variants: [{ label: "Editable", config, flags: ["cityTime"] }, { label: "Locked · npcEditor off", config: locked, flags: ["cityTime"] }],
      hint: "Clock paused. Pick a workshop, then open its real table; press Play to work inside it.",
      onVariant: i => say(i ? "Locked: every playbook table and personal grid is gone." : "Editable: residents and playbooks can be changed.") });

    const closeAll = (v, w) => {
      v.closeEditor(); v.closeIssue();
      for (const d of w.document.querySelectorAll("dialog[open]")) d.close();
    };
    const pinned = v => v.world.playbooks.entries().find(e => e.manifest.id === "team.docs");

    const ENTRIES = [
      { key: "new", name: "New playbook", glyph: "+", text: "Empty table", id: "playbook:+", tags: ["implemented"],
        is: "The empty crafting table with a + sign in the Playbooks district.",
        use: "Design a new resident behavior: what to look for and what work to offer.",
        act: "Start from scratch or pick one of nine starters, then choose Create playbook.",
        states: "Always empty; a created design gets its own unassigned table beside it.",
        links: "Nobody works a new design until you assign residents.",
        open: "Open the + table", run: v => v.editPlaybooks("playbook:+") },
      { key: "review", name: "Review open PRs", glyph: "⚒", text: "Enabled starter", id: "playbook:town.review", tags: ["implemented", "simulated"],
        is: "A crafting table holding a shared playbook: rules that offer work to residents.",
        use: "Decides which open pull requests residents pick up, and for how many coins.",
        act: "Edit Queries, Metrics and Rules. Check Preview and Assignees, then Save playbook.",
        states: "enabled (offering work) · disabled. Preview predicts choices without taking work.",
        links: "Assigned to two residents here; each accepted review pays coins.",
        open: "Open the playbook board", run: v => v.editPlaybooks("playbook:town.review") },
      { key: "docs", name: "team.docs", glyph: "⚒", text: "Custom, pinned", id: "playbook:team.docs", tags: ["implemented", "simulated"],
        is: "A table for a playbook authored as JSON, labelled with its id and action.",
        use: "Your own rules sit beside the starters, here coding open issues.",
        act: "Open it like any book, or disable it: the table stays, pinned but idle.",
        states: "enabled · disabled but pinned. Disabling stops new claims, not accepted work.",
        links: "Enabled for one resident; the URL can't seed a pinned, unassigned design.",
        open: "Open the playbook board", run: v => v.editPlaybooks("playbook:team.docs"),
        toggle: true },
      { key: "repair", name: "Repair findings", glyph: "⚒", text: "Starter, off", id: "playbook:town.repair", tags: ["implemented"],
        is: "A starter playbook on offer but not in use: one table per starter.",
        use: "A ready design to preview, copy or switch on.",
        act: "Open it, pick Assignees and choose Enable playbook.",
        states: "disabled until enabled for at least one resident.",
        links: "Four Waypoint starters plan issues or epics, assign issues or place them.",
        open: "Open the playbook board", run: v => v.editPlaybooks("playbook:town.repair") },
      { key: "grid", name: "Town Hall", glyph: "☺", text: "Team & resident grid", id: "branch", tags: ["implemented", "simulated"],
        is: "The Team tab shows the roster and an inventory of available residents.",
        use: "Drag or Shift-click to add or remove residents, then Apply team changes.",
        act: "Pick up a teammate and select the book to open their personal grid.",
        states: "Locked: view the team without changing residents or playbooks.",
        links: "Place books, set priorities (-100 to 100), then Apply changes. Slot order doesn't rank jobs.",
        open: "Open Town Hall", run: v => v.inspect("branch") },
      { key: "craft", name: "Workflow table", glyph: "◆", text: "Agent factory", id: "ag-triage", tags: ["implemented", "simulated"],
        is: "The crafting table of an agent factory: one agentic workflow as blocks.",
        use: "Program automation: a trigger, the prompt, tools and safe outputs.",
        act: "Open it: Craft, Engine, Network, Perms, Settings, Recipes, Search, gh-aw tabs.",
        states: "The result slot runs the workflow; the status shows spend and stalls.",
        links: "Locked separately (features.editor), not by npcEditor.",
        open: "Open the crafting table", run: v => v.editWorkflow("ag-triage") },
      { key: "lot", name: "Empty lot", glyph: "▢", text: "Build menu", id: null, tags: ["implemented", "simulated"],
        is: "Any free lot: lawn, trees, meadow, garden or parking. Press B for the nearest.",
        use: "Where the town grows: every new issue, factory or session lands on a lot.",
        act: "Click it: Issue, Agentic workflow (10 AIC, opens its table) or Agent session.",
        states: "free (lights on hover) · reserved for an incoming delivery · built.",
        links: "An extension renamed Issue to Plan work here (lots.actions).",
        open: "Open the build menu", run: v => { v.select(null); return v.buildMenu(); } },
      { key: "planet", name: "Planetarium", glyph: "★", text: "UI extension", id: "team.triage", tags: ["implemented", "live"],
        is: "A domed building in the Agents district that holds one UI extension.",
        use: "Changes the game's interface, here adding a Triage picker of open issues.",
        act: "Open its details: summary and extension JSON; Edit with Clover in SDK mode.",
        states: "installed. Clover proposes revisions; only approval saves one.",
        links: "Seeded from data.planetariums, or built by Clover's /extension (live).",
        open: "Open its details", run: v => v.inspect("team.triage") },
    ];
    const ROWS = [["is", "What"], ["use", "Purpose"], ["act", "Interact"], ["states", "States"], ["links", "Relations"]];

    const entry = h("div", { class: "s-ww-entry", "aria-live": "polite" });
    const live = h("p", { class: "s-ww-live", "aria-live": "polite" });
    const say = text => live.replaceChildren(h("span", {}, "Town: "), text);
    const openBtn = button("Open", "open", { class: "rt-btn rt-primary", onclick: () => openCurrent() });
    const toggleBtn = button("Disable team.docs", null, { class: "rt-btn", onclick: () => toggleDocs() });
    const gridBtn = button("Open resident grid", null, { class: "rt-btn", onclick: () =>
      openCurrent({ id: "dev01", open: "Open resident grid", run: v => v.editPlaybooks("dev01") }) });
    let current = ENTRIES[1];

    function show(e) {
      current = e;
      entry.replaceChildren(
        h("h3", {}, e.name, ...e.tags.map(tag)),
        h("dl", {}, ...ROWS.flatMap(([key, label]) => [h("dt", {}, label), h("dd", {}, e[key])])),
      );
      openBtn.lastChild.textContent = e.open;
      openBtn.setAttribute("aria-label", `${e.open}: ${e.name}`);
      toggleBtn.style.display = e.toggle ? "" : "none";
      gridBtn.style.display = e.key === "grid" ? "" : "none";
      for (const c of cards.children) c.setAttribute("aria-pressed", String(c.dataset.key === e.key));
    }
    const cards = h("div", { class: "s-ww-cards" }, ENTRIES.map(e => h("button", { type: "button", class: "rt-card", "data-key": e.key,
      "aria-pressed": "false", "aria-label": `${e.name}: ${e.text}. Show it in the town`, onclick: () => pick(e) },
      h("span", { class: "rt-glyph", "aria-hidden": "true" }, e.glyph), h("b", {}, e.name), h("small", {}, e.text))));

    async function pick(e) {
      show(e);
      await t.run((v, w) => {
        closeAll(v, w);
        if (!e.id) { v.select(null); say("Pick Open the build menu to choose what to build."); return; }
        if (!v.model.byId.has(e.id)) { say(`${e.name} isn't in this town: npcEditor is off, so its table is absent.`); return; }
        v.select(e.id); v.focus(e.id);
        say(e.toggle ? docsState(v) : `${v.model.byId.get(e.id).label} selected.`);
      });
    }
    function docsState(v) {
      const p = pinned(v);
      toggleBtn.lastChild.textContent = p?.enabled === false ? "Enable team.docs" : "Disable team.docs";
      return p ? `team.docs is pinned and ${p.enabled ? "enabled" : "disabled"}.` : "team.docs is not pinned.";
    }
    async function openCurrent(e = current) {
      await t.run((v, w) => {
        closeAll(v, w);
        if (e.id && v.model.byId.has(e.id)) v.select(e.id);
        const ok = e.run(v, w);
        say(ok ? `${e.open}: done. Press Play to work in it.` :
          e.id && e.id !== "ag-triage" && e.id !== "team.triage" ? "Locked: npcEditor is off, so no playbook table opens." : "Nothing to open here.");
      });
    }
    async function toggleDocs() {
      await t.run((v, w) => {
        closeAll(v, w);
        const p = pinned(v);
        if (!p) { say("Locked: the board refuses changes while npcEditor is off."); return; }
        try {
          if (p.enabled) v.world.playbooks.disable("team.docs");
          else v.world.playbooks.enable(docsBook, ["dev03"]);
        } catch (err) { say(`Refused: ${err.message.replace(/^RepoTown: /, "")}`); return; }
        v.select("playbook:team.docs"); v.focus("playbook:team.docs");
        say(docsState(v));
      });
    }

    show(current);
    say("Editable: residents and playbooks can be changed.");

    const out = slide({
      group: "world",
      kicker: "The world of RepoTown",
      title: "Workshops are where players program the town",
      lede: "Build a team at Town Hall, write shared rules at a playbook table and assign books to residents.",
      layout: "narrow",
      side: [
        tags("implemented", "simulated", "live"),
        cards,
        entry,
        h("div", { class: "s-ww-ctl" }, openBtn, gridBtn, toggleBtn),
        live,
      ],
      towns: [t],
      enter: () => { t.run(v => { v.zoom(1.4); if (v.model.byId.has(current.id)) { v.select(current.id); v.focus(current.id); } }); },
      notes: "Synthetic town demo/workshop on a paused clock. Two playbooks are enabled from the URL (the starter Review open PRs for two residents and a custom team.docs book for a third), the other starters sit on disabled tables, and the empty + table starts new designs. An Issue triage agent factory has a workflow crafting table, a Triage Planetarium is seeded from data.planetariums, and an extension renames the empty-lot Issue choice to Plan work and themes the Playbooks district. Cards select each workshop; Open calls the viewer's own editPlaybooks, editWorkflow, buildMenu and inspect. The Locked variant sets game.features.npcEditor to false: playbook tables and personal grids disappear and the board refuses changes. In a locked town existing assignments keep running, but the URL cannot seed them, so this variant has none. Disabling team.docs keeps it pinned. All work and coins are simulated. Clover editing of a Planetarium needs the local Copilot SDK preview.",
    });
    out.el.classList.add("s-world-workshop");
    return out;
  },
});
