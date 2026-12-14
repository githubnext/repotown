window.CracktroDeck.slide({
  id: "world-guide",
  css: `
    .s-world-guide .rt-side { gap: 12px; }
    .s-world-guide .s-wg-tabs { display: flex; flex-wrap: wrap; gap: 8px; }
    .s-world-guide .s-wg-tabs button { font: 600 18px/1 var(--sans, inherit); padding: 10px 14px; border-radius: 999px;
      border: 2px solid var(--rt-line); background: var(--rt-panel); color: var(--rt-fg); cursor: pointer; }
    .s-world-guide .s-wg-tabs button[aria-selected="true"] { border-color: var(--rt-accent, var(--rt-green)); box-shadow: inset 0 -4px 0 var(--rt-accent, var(--rt-green)); }
    .s-world-guide .s-wg-tabs button:focus-visible { outline: 4px solid var(--rt-blue); outline-offset: 2px; }
    .s-world-guide .rt-cards { gap: 8px; overflow: visible; }
    .s-world-guide .rt-cards[hidden] { display: none; }
    .s-world-guide .rt-card { padding: 8px 10px; gap: 2px 8px; grid-template-columns: auto 1fr; align-content: start; text-align: left; }
    .s-world-guide .rt-card .rt-glyph { grid-row: span 2; padding-top: 2px; }
    .s-world-guide .rt-card b { font-size: 19px; line-height: 1.2; }
    .s-world-guide .rt-card small { font-size: 18px; line-height: 1.25; }
    .s-world-guide .rt-card .rt-glyph { font-size: 18px; }
    .s-world-guide .s-wg-field { font: 18px/1.3 var(--mono); color: var(--rt-fg); margin: 0; }
    .s-world-guide .s-wg-field span { color: var(--rt-muted); font-family: inherit; }
    .s-world-guide .s-wg-gap { margin: 0; font-size: 18px; line-height: 1.35; color: var(--rt-muted); }
  `,
  build: (k) => {
    const { h, town, slide, tags, tag, inventory } = k;

    const config = {
      data: {
        name: "demo/field-guide",
        stars: 1280,
        branch: { name: "main", status: "success", files: [{ path: "README.md", content: "# Field guide\nExplore one district at a time." }] },
        features: [{ id: "f-search", title: "Search revamp" }],
        issues: [
          { id: "i-open", number: 1, title: "Search ignores accented letters", state: "open", labels: ["bug"],
            related: [{ relation: "blockedBy", ref: "#2" }] },
          { id: "i-done", number: 2, title: "Normalize Unicode input", state: "closed", closeReason: "completed" },
          { id: "i-skip", number: 3, title: "Rewrite in another language", state: "closed", closeReason: "not planned" },
        ],
        codeScanning: [
          { id: "cs-open", number: 7, title: "Reflected cross-site scripting", rule: "js/reflected-xss", severity: "high",
            path: "src/search.js", line: 42, state: "open" },
          { id: "cs-fixed", number: 8, rule: "js/unsafe-regex", severity: "warning", path: "src/query.js", line: 9, state: "fixed" },
          { id: "cs-dismissed", number: 9, rule: "js/unused-local", severity: "note", path: "src/util.js", line: 3, state: "dismissed" },
        ],
        pulls: [
          { id: "ps-base", number: 11, title: "Search index schema", state: "merged", feature: "f-search", checks: "success",
            review: "approved", author: "mona", size: 120, health: 92, closes: "i-done" },
          { id: "ps-wait", number: 12, title: "Accent-folding tokenizer", state: "open", feature: "f-search", checks: "success",
            review: "pending", author: "ducky", size: 80, closes: "i-open" },
          { id: "ps-top", number: 13, title: "Search results page", state: "open", feature: "f-search", checks: "success",
            review: "approved", author: "copilot", size: 60 },
          { id: "p-draft", number: 14, title: "Fuzzy matching spike", state: "draft", checks: "pending", review: "pending",
            author: "claude", size: 40 },
          { id: "p-ready", number: 15, title: "Faster startup", state: "open", checks: "success", review: "approved",
            author: "mona", size: 30 },
          { id: "p-shoddy", number: 16, title: "Quick cache hack", state: "merged", checks: "success", review: "approved",
            author: "pi", size: 50, health: 42 },
          { id: "p-closed", number: 17, title: "Abandoned redesign", state: "closed", author: "ducky", size: 200 },
        ],
        runs: [
          { id: "r-ci", number: 31, name: "CI", status: "running", for: "branch" },
          { id: "r-fail", number: 32, name: "Lint", status: "failure", for: "p-ready" },
          { id: "r-pages", number: 33, name: "Deploy Pages", status: "success", for: "branch" },
        ],
        deployments: [
          { id: "d-pages", environment: "github-pages", status: "success" },
          { id: "d-staging", environment: "staging", status: "running" },
        ],
        releases: [
          { id: "rel-stable", tag: "v1.0.0", name: "First light", assets: 2, notes: "Search across every page." },
          { id: "rel-rc", tag: "v1.1.0-rc.1", state: "prerelease", assets: 1 },
        ],
        agents: [
          { id: "ag-triage", name: "Issue triage", engine: "copilot", status: "running", for: "i-open",
            workflow: { on: "issues", tools: ["github"], outputs: ["add-labels", "enqueue"], prompt: "Label new issues and queue follow-ups." } },
          { id: "ag-farm", name: "Daily docs scout", engine: "claude", status: "idle",
            workflow: { on: "schedule", tools: ["github"], outputs: ["create-issue"], prompt: "File one issue for a gap in the docs." } },
          { id: "ag-notes", name: "Release notes keeper", engine: "codex", status: "success",
            workflow: { on: "push", tools: ["github", "repo-memory"], outputs: ["add-comment"], prompt: "Remember what shipped." } },
          { id: "lab-1", name: "Keyboard shortcut for search", engine: "copilot", lab: true, status: "running",
            sessionPrompt: "Add a / shortcut that focuses the search box." },
        ],
        memories: [{ id: "memory/default", files: [{ path: "ag-notes.md", content: "v1.0.0 shipped search." }] }],
        queues: [{ id: "q-inbox", name: "Triage inbox", agent: "ag-triage", items: [
          { id: "job-1", title: "Reproduce the accent bug", target: "i-open" },
          { id: "job-2", title: "Check the tokenizer PR", target: "ps-wait" },
          { id: "job-3", title: "Plan the search feature", target: "f-search" },
        ] }],
        dependencies: [
          { id: "dep-ok", name: "actions/checkout", ecosystem: "actions", version: "4.2.0", latest: "4.2.0" },
          { id: "dep-old", name: "left-pad", ecosystem: "npm", version: "1.1.0", latest: "1.3.0" },
          { id: "dep-alert", name: "tiny-parser", ecosystem: "npm", version: "2.0.1", latest: "2.0.4", severity: "critical", number: 5 },
        ],
        people: [
          { id: "dev01", avatar: "mona", label: "Ada" },
          { id: "dev02", avatar: "ducky", label: "Bo" },
          { id: "walker", avatar: "copilot", label: "Copilot coding agent", visits: ["branch"] },
        ],
        flows: [
          { from: "p-ready", to: "branch", label: "merge", active: true },
          { from: "r-pages", to: "d-pages", label: "deploy", active: true },
        ],
        events: [{ text: "Field guide town opened" }, { text: "Issue triage labelled #1" }],
      },
      game: { game: "town", seed: "field-guide" },
      playbooks: [{ manifest: "town.review", developers: ["dev01", "dev02"] }],
      view: { motion: false },
    };

    const districts = [
      ["issues", "codeScanning"], ["pulls", "features"], ["runs", "agents", "memories", "queues"],
      ["deployments", "releases", "dependencies"], ["people", "pulls", "npcEditor"],
    ];
    function category(i) {
      const people = districts[i].includes("people");
      // The playbook board needs pull support, but not the construction examples.
      const { name, branch } = config.data;
      return { districts: districts[i], config: { ...config, playbooks: people ? config.playbooks : [],
        data: people ? { name, branch, people: config.data.people } : config.data } };
    }
    let active = 0;
    const t = town({ title: "demo/field-guide", ...category(active), flags: ["cityTime"],
      hint: "Clock paused so every state stays on show. Pick a card to centre that object, or press Play to explore." });
    const raise = () => t.run((v, w) => {
      if (!w.RepoTown.query("town", "state").time) w.RepoTown.advanceTime("town", { game: 1 });
    });

    const field = h("p", { class: "s-wg-field", "aria-live": "polite" }, h("span", {}, "Config: "), "pick a card");
    const card = (name, glyph, text, id, cfg) => ({ name, glyph, text, id, cfg });
    const groups = [
      ["Work", [
        card("Zoned plot", "◉", "Issue: open", "i-open", "data.issues[].state"),
        card("Closed plot", "✓", "Issue: completed", "i-done", "state: \"closed\""),
        card("Not planned", "⊘", "Issue: not planned", "i-skip", "closeReason"),
        card("Hazard plot", "⚠", "Code scanning alert: open", "cs-open", "data.codeScanning[]"),
        card("Fixed hazard", "✓", "Alert fixed", "cs-fixed", "codeScanning[].state"),
        card("Dismissed hazard", "✕", "Alert dismissed", "cs-dismissed", "codeScanning[].state"),
      ]],
      ["Construction", [
        card("Wireframe", "▢", "Draft pull request", "p-draft", "data.pulls[].state"),
        card("Barrier tape", "▤", "Open PR awaiting approval", "ps-wait", "pulls[].review"),
        card("Merge conflict", "✕", "Floor above an unmerged one", "ps-top", "pulls[].feature order"),
        card("Ready to merge", "▲", "Approved, checks green", "p-ready", "review + checks"),
        card("Lit building", "■", "Merged pull request", "ps-base", "state: \"merged\""),
        card("Cracked walls", "▥", "Merged, low health", "p-shoddy", "pulls[].health"),
        card("Rubble", "░", "Closed pull request", "p-closed", "state: \"closed\""),
        card("Construction stack", "≡", "Feature: PRs stacked", "f-search", "data.features[]"),
      ]],
      ["Industry", [
        card("Factory", "⚙", "Actions run", "r-ci", "data.runs[]"),
        card("Agent factory", "◆", "Agentic workflow", "ag-triage", "data.agents[].workflow"),
        card("Farm", "❀", "Scheduled workflow filing issues", "ag-farm", "on: schedule + create-issue"),
        card("R&D lab", "▲", "Copilot agent session", "lab-1", "agents[].lab: true"),
        card("Data center", "▦", "Repo memory branch", "memory/default", "data.memories[]"),
        card("Crate stack", "▣", "Work queue items", "q-inbox", "data.queues[]"),
      ]],
      ["Ship", [
        card("Airport", "◎", "Deployment: GitHub Pages", "d-pages", "data.deployments[]"),
        card("Airport, live", "◎", "Deployment running", "d-staging", "deployments[].status"),
        card("Shipyard dock", "⚓", "Published release", "rel-stable", "data.releases[]"),
        card("Prerelease dock", "⌛", "Release candidate", "rel-rc", "state: \"prerelease\""),
        card("Cargo boat", "⛴", "Healthy dependency", "dep-ok", "data.dependencies[]"),
        card("Amber cargo", "⌛", "Outdated dependency", "dep-old", "version ≠ latest"),
        card("Sinking boat", "⚡", "Dependabot alert", "dep-alert", "severity / number"),
      ]],
      ["Town & people", [
        card("Town Hall", "⌂", "Default branch and CI", "branch", "data.branch"),
        card("Mona resident", "●", "Human developer", "dev01", "data.people[].avatar"),
        card("Ducky resident", "●", "Human developer", "dev02", "avatar: \"ducky\""),
        card("Coding agent", "◆", "Copilot walker", "walker", "avatar: engine id"),
        card("Crafting table", "⚒", "Playbook in town", "playbook:town.review", "config.playbooks[]"),
        card("New playbook lot", "+", "Empty crafting table", "playbook:+", "config.playbooks[]"),
      ]],
    ];

    const panels = groups.map(([, items]) => inventory(t, items, {
      cols: 3, action: (v, id, item) => {
        field.replaceChildren(h("span", {}, "Config: "), item.cfg);
        v.select(id); v.focus(id);
      },
    }));
    const tabs = groups.map(([name], i) => h("button", { type: "button", role: "tab", id: `s-wg-tab-${i}`,
      "aria-selected": String(i === 0), "aria-controls": `s-wg-panel-${i}`, tabindex: i === 0 ? "0" : "-1",
      onclick: () => show(i), onkeydown: e => {
        const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!d) return;
        e.preventDefault(); e.stopPropagation();
        const j = (i + d + groups.length) % groups.length;
        show(j); tabs[j].focus();
      } }, `${name} (${groups[i][1].length})`));
    panels.forEach((p, i) => { p.id = `s-wg-panel-${i}`; p.setAttribute("role", "tabpanel"); p.setAttribute("aria-labelledby", `s-wg-tab-${i}`); p.hidden = i !== 0; });
    function show(i) {
      tabs.forEach((b, j) => { b.setAttribute("aria-selected", String(j === i)); b.tabIndex = j === i ? 0 : -1; });
      panels.forEach((p, j) => { p.hidden = j !== i; });
      if (active === i) return;
      active = i;
      field.replaceChildren(h("span", {}, "Config: "), "pick a card");
      t.setVariant(category(i));
      raise();
    }

    const out = slide({
      group: "world",
      kicker: "The world of RepoTown",
      title: "Explore the repository one district at a time",
      lede: "Issues are plots, pull requests are constructions, workflows are factories, releases sail from the Shipyard.",
      layout: "narrow",
      side: [
        tags("implemented", "simulated"),
        h("div", { class: "s-wg-tabs", role: "tablist", "aria-label": "Field guide categories" }, tabs),
        ...panels,
        field,
        h("p", { class: "s-wg-gap" }, tag("gap"), " Planetariums (Clover's UI extension tiles) are saved from Clover in the browser and can't be set in a URL config."),
      ],
      towns: [t],
      cardPanel: show,
      cardOverview: () => { show(0); field.replaceChildren(h("span", {}, "Config: "), "pick a card"); },
      // One game second raises the buildings without letting the simulation change their states.
      enter: raise,
      notes: "The five tabs show 33 examples in separate views of demo/field-guide. Work covers issues and scanning alerts, Construction covers pull requests and feature stacks, Industry covers automation, Ship covers deployments, releases and dependencies, and Town & people covers residents and playbooks. Each card selects and centres the real object. All data is simulated.",
    });
    out.el.classList.add("s-world-guide");
    return out;
  },
});
