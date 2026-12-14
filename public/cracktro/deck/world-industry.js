window.CracktroDeck.slide({
  id: "world-industry",
  css: `
    .s-world-industry .rt-side { gap: 10px; }
    .s-world-industry .rt-cards { gap: 6px; overflow: visible; }
    .s-world-industry .rt-card { padding: 6px 10px; gap: 0 8px; grid-template-columns: auto auto 1fr; align-items: baseline; text-align: left; }
    .s-world-industry .rt-card .rt-glyph { font: 700 18px/1.3 var(--mono); color: var(--rt-muted); }
    .s-world-industry .rt-card small { white-space: nowrap; }
    .s-world-industry .rt-card b { font-size: 19px; line-height: 1.2; }
    .s-world-industry .rt-card small { font-size: 18px; line-height: 1.2; }
    .s-world-industry .s-wi-entry { font-size: 18px; line-height: 1.28;
      padding: 8px 10px; border: 2px solid var(--rt-line); border-radius: 10px; background: var(--rt-panel); }
    .s-world-industry .s-wi-entry h3 { margin: 0 0 5px; font-size: 21px; color: var(--rt-fg); }
    .s-world-industry .s-wi-entry dl { display: grid; grid-template-columns: 7.2em 1fr; gap: 3px 10px; margin: 0; }
    .s-world-industry .s-wi-entry dt { color: var(--rt-accent, var(--rt-green)); font: 700 18px/1.28 var(--mono); }
    .s-world-industry .s-wi-entry dd { margin: 0; color: var(--rt-fg); }
    .s-world-industry .s-wi-label { margin: 0; color: var(--rt-muted); font: 600 18px/1.2 var(--mono); letter-spacing: .06em; text-transform: uppercase; }
    .s-world-industry .s-wi-ctl { display: flex; flex-wrap: wrap; gap: 8px; }
    .s-world-industry .s-wi-ctl .rt-btn { font-size: 18px; }
    .s-world-industry .s-wi-live { margin: 0; min-height: 2.6em; font: 18px/1.3 var(--mono); color: var(--rt-fg); white-space: pre-line; }
    .s-world-industry .s-wi-live span { color: var(--rt-muted); }
  `,
  build: (k) => {
    const { h, town, slide, tags, inventory, button } = k;

    const config = {
      data: {
        name: "demo/industrial-district",
        branch: { name: "main", status: "success" },
        issues: [
          { id: "i-bug", number: 4, title: "Login page times out on slow networks", state: "open", labels: ["bug"] },
          { id: "i-docs", number: 5, title: "Document the export command", state: "open", labels: ["docs"] },
        ],
        runs: [
          { id: "r-queued", number: 40, name: "Nightly build", status: "queued", for: "branch" },
          { id: "r-ci", number: 41, name: "CI", status: "running", for: "branch" },
          { id: "r-ok", number: 42, name: "Deploy docs", status: "success", for: "branch" },
          { id: "r-fail", number: 43, name: "Lint", status: "failure", for: "branch" },
        ],
        agents: [
          { id: "ag-triage", name: "Issue triage", engine: "copilot", status: "idle", dispatchRole: "worker",
            workflow: { on: "issues", tools: ["github"], outputs: ["add-labels", "enqueue"], prompt: "Label new issues and queue follow-up work." } },
          { id: "ag-farm", name: "Daily docs scout", engine: "claude", status: "idle",
            workflow: { on: "schedule", tools: ["github"], outputs: ["create-issue"], prompt: "File one issue for a gap in the docs." } },
          { id: "ag-scribe", name: "Changelog scribe", engine: "codex", status: "success", for: "i-docs", memory: 3,
            workflow: { on: "push", tools: ["github", "edit", "repo-memory"], outputs: ["add-comment", "add-labels"], prompt: "Note what changed and remember it." } },
          { id: "ag-flaky", name: "Flaky test fixer", engine: "copilot", status: "failure",
            workflow: { on: "workflow_run", tools: ["github", "bash"], outputs: ["create-pull-request"], prompt: "Fix the flakiest test." } },
          { id: "ag-release", name: "Release conductor", engine: "claude", status: "idle", dispatchRole: "orchestrator",
            workflow: { on: "workflow_dispatch", tools: ["github"], outputs: ["add-comment"], prompt: "Hand release chores to workers." } },
          { id: "lab-1", name: "Keyboard shortcut for search", engine: "copilot", lab: true, status: "running",
            sessionPrompt: "Add a / shortcut that focuses the search box." },
        ],
        memories: [
          { id: "memory/default", files: [{ path: "ag-scribe.md", content: "# Changelog scribe\n- v1.2: export command\n" }] },
          { id: "memory/scratch", files: [] },
        ],
        queues: [
          { id: "q-inbox", name: "Triage inbox", agent: "ag-triage", items: [
            { id: "job-1", title: "Reproduce the timeout", target: "i-bug" },
            { id: "job-2", title: "Draft the export docs", target: "i-docs" },
          ] },
          { id: "q-idle", name: "Release chores", agent: "ag-release", items: [] },
        ],
        flows: [{ from: "ag-release", to: "ag-triage", label: "dispatch-workflow", active: false }],
        events: [{ text: "Industrial district opened" }],
      },
      game: { game: "town", seed: "industry" },
      view: { motion: false, sound: false },
    };

    // A paused clock: nothing runs until a delivery is followed, so every resting state stays on show.
    const t = town({ title: "demo/industrial-district", config, flags: ["cityTime"],
      hint: "Clock paused. Pick a card to centre that building, or follow a delivery." });

    const ENTRIES = {
      "r-ci": { title: "Actions factory · data.runs[]",
        is: "A GitHub Actions workflow run: a saw-tooth hall with a chimney whose beacon shows the result.",
        use: "Shows the CI and deploy work the repository automates.",
        act: "Select it for run, jobs and target; simulated towns can dispatch a run.",
        states: "queued · running (lit door) · success · failure · cancelled (faded walls).",
        links: "A run is for the branch or a pull request; a finished run fires workflow_run factories." },
      "ag-triage": { title: "Agent factory · data.agents[].workflow",
        is: "An agentic workflow: WHEN a trigger, DO with tools, THEN ship safe outputs.",
        use: "Automates repository chores with an AI engine (Copilot, Claude, Codex…).",
        act: "Select to inspect its workflow; open its crafting table to edit or run it.",
        states: "idle (dim) · running (lit band) · success · failure. Holds at most 3 pending runs; extra triggers are dropped.",
        links: "Issues, PRs, pushes, reviews, comments and runs trigger it; outputs go to issues, PRs and queues. Each run costs AI Credits." },
      "ag-farm": { title: "Farm · schedule + create-issue/PR",
        is: "A scheduled agentic workflow that files issues or opens pull requests: barn, silo and crop rows.",
        use: "Grows new work on a timer, like a daily scout or report.",
        act: "Same as any factory: select, inspect, edit, run.",
        states: "idle · running · success · failure. Fires about once per game day (20 game seconds).",
        links: "Its harvest is new issues or PRs, which can trigger other factories (here: Issue triage)." },
      "lab-1": { title: "R&D lab · agents[].lab",
        is: "A Copilot coding agent session: a glass lab with stacked observation decks.",
        use: "Delegated work in progress, like the Copilot app's Agents panel.",
        act: "Click the lab to follow up; Create session places a new lab.",
        states: "pending (waits for a free task agent) · running · success · failure.",
        links: "A Copilot task agent walks in; a simulated session takes 4 game seconds and bills AI Credits." },
      "memory/default": { title: "Data center · data.memories[]",
        is: "A repo-memory branch: a server hall with one lit rack bay and one rail node per file.",
        use: "What agentic workflows remember between runs.",
        act: "Centre it, then click or press Enter to read its files.",
        states: "empty (dim) · stored (holds files) · writing (a factory that uses it is running).",
        links: "Each successful repo-memory run sends a courier; the note lands in <agent>.md on arrival." },
      "q-inbox": { title: "Crate stack · data.queues[]",
        is: "A work queue: a pallet with one strapped crate per waiting item (up to 6 drawn).",
        use: "Work waiting for a factory, each crate aimed at an issue, PR or feature.",
        act: "Select a crate, then Dispatch (runs the queue's factory on its target) or Cancel work.",
        states: "waiting · empty (the pallet stays on the map).",
        links: "workflow → enqueue → crate → dispatch → factory → outputs. Simulation only." },
      "ag-scribe": { title: "Attachments · the workflow made visible",
        is: "Parts bolted onto a factory that spell out its workflow.",
        use: "Read what a factory does without opening it.",
        act: "Select it: the details name its trigger, tools, memory and outputs.",
        states: "Memory addons fill one slab or tank level per successful run, up to 8.",
        links: "West intake = trigger · one roof unit per tool · one east loading dock per safe output · front tank (cache) or archive (repo memory)." },
      "ag-release": { title: "Dispatch mast · dispatchRole",
        is: "An orchestrator's branching signal mast; its workers carry a receiving hopper.",
        use: "Shows which workflows can start which others.",
        act: "Select the orchestrator to draw arrows toward its workers.",
        states: "Configured capability only: the arrows never start work by themselves.",
        links: "Drawn from flows labelled dispatch-workflow (here: Release conductor → Issue triage)." },
    };

    const ROWS = [["is", "What"], ["use", "Purpose"], ["act", "Interact"], ["states", "States"], ["links", "Relations"]];
    const entry = h("div", { class: "s-wi-entry", "aria-live": "polite" });
    function showEntry(id) {
      const e = ENTRIES[id];
      entry.replaceChildren(h("h3", {}, e.title),
        h("dl", {}, ROWS.flatMap(([key, label]) => [h("dt", {}, label), h("dd", {}, e[key])])));
    }
    showEntry("ag-triage");

    const cards = inventory(t, [
      { name: "Actions factory", glyph: "⚙", text: "Workflow run", id: "r-ci" },
      { name: "Agent factory", glyph: "◆", text: "Agentic", id: "ag-triage" },
      { name: "Farm", glyph: "❀", text: "Scheduled", id: "ag-farm" },
      { name: "R&D lab", glyph: "▲", text: "Copilot session", id: "lab-1" },
      { name: "Data center", glyph: "▦", text: "Repo memory", id: "memory/default" },
      { name: "Crate stack", glyph: "▣", text: "Work queue", id: "q-inbox" },
      { name: "Attachments", glyph: "⊕", text: "Workflow parts", id: "ag-scribe" },
      { name: "Dispatch mast", glyph: "⑂", text: "Orchestrator", id: "ag-release" },
    ], { cols: 2, action: (v, id) => { showEntry(id); v.select(id); v.focus(id); } });

    // Each delivery is a real simulated run; couriers are world NPCs whose `carrying` names the parcel.
    const DELIVERIES = [
      { label: "Farm harvest", icon: "play", from: "ag-farm", output: "create-issue",
        say: "Waiting for the farm's daily schedule…" },
      { label: "Triage → crate", icon: "play", from: "ag-triage", output: "enqueue", dispatch: "i-bug",
        say: "Dispatched Issue triage on #4…" },
      { label: "Scribe → memory", icon: "play", from: "ag-scribe", output: "repo-memory", dispatch: "i-docs",
        say: "Dispatched Changelog scribe…" },
    ];
    const live = h("p", { class: "s-wi-live", "aria-live": "polite" }, h("span", {}, "Delivery: "), "pick one to follow");
    const say = text => live.replaceChildren(h("span", {}, "Delivery: "), text);
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
    const nameOf = (v, id) => { const e = v.world.model.byId.get(id); return e ? e.label : id; };
    let gen = 0;
    const buttons = DELIVERIES.map(d => button(d.label, d.icon, { class: "rt-btn", "aria-label": `Follow a delivery: ${d.label}`, onclick: () => follow(d) }));

    async function follow(d) {
      const g = ++gen;
      buttons.forEach(b => b.disabled = true);
      try {
        await t.run(async (v, w) => {
          const step = s => w.RepoTown.advanceTime("town", { game: s });
          if (!w.RepoTown.query("town", "state").time) step(1);
          if (d.dispatch) v.world.dispatch(d.from, d.dispatch);
          v.select(d.from); v.focus(d.from);
          say(d.say);
          let courier = null;
          for (let n = 0; n < 1200 && g === gen && !courier; n++) {
            step(0.05);
            courier = v.world.npcs.find(c => c.carrying?.agent === d.from && c.carrying.output === d.output) ?? null;
            if (n % 10 === 9) {
              const f = v.world.model.byId.get(d.from);
              const mem = v.world.model.byId.get("memory/default");
              say(`${f.label}: ${f.state}${d.output === "repo-memory" ? ` · memory/default ${mem?.state}` : ""}`);
              if (!still()) await sleep(25);
            }
          }
          if (!courier || g !== gen) { if (g === gen) say("No courier left the factory."); return; }
          const { target, output } = courier.carrying, id = courier.id;
          const where = () => v.world.model.byId.has(target) ? nameOf(v, target) : `a new lot (${target})`;
          say(`Courier left ${nameOf(v, d.from)} carrying ${output}\n→ ${where()}`);
          for (let n = 0; n < 400 && g === gen && v.world.npcs.some(c => c.id === id); n++) {
            step(0.025);
            if (!still()) await sleep(30);
          }
          if (g !== gen) return;
          const e = v.world.model.byId.get(target);
          if (e) { v.select(target); v.focus(target); }
          const what = e?.kind === "queue" ? `${e.label}: ${e.count} crate${e.count === 1 ? "" : "s"}` : e?.kind === "memory" ? `${e.label}: ${e.state}, ${e.files.length} file${e.files.length === 1 ? "" : "s"}` :
            e?.kind === "issue" ? `new issue: ${e.label}` : where();
          say(`Delivered ${output} on arrival\n→ ${what}`);
        });
      } finally { if (g === gen) buttons.forEach(b => b.disabled = false); }
    }

    const out = slide({
      group: "world",
      kicker: "The world of RepoTown",
      title: "Industry is the repository's automation, built as factories, labs, farms and depots",
      lede: "Each building is a real automation object; couriers carry its outputs across town.",
      layout: "narrow",
      side: [
        tags("implemented", "simulated"),
        cards,
        entry,
        h("p", { class: "s-wi-label" }, "Follow a delivery (paused clock)"),
        h("div", { class: "s-wi-ctl" }, buttons),
        live,
      ],
      towns: [t],
      enter: () => {
        const g = ++gen;
        say("pick one to follow"); buttons.forEach(b => b.disabled = false);
        t.run(v => { if (g === gen) v.zoom(1.5); });
      },
      leave: () => { gen++; },
      notes: "Synthetic town demo/industrial-district on a paused clock (?cityTime). It isolates industry: four Actions runs (queued, running, success, failure), agent factories (idle triage worker, failed fixer, successful changelog scribe with repo memory and three tools, an orchestrator with a dispatch mast), a scheduled farm, a running Copilot R&D lab, two data centers (stored and empty), and two work queues (two crates and an empty pallet). Cards select each building and show its encyclopedia entry. The delivery buttons advance simulated time until a courier, an agent NPC carrying a crate with the output's sign, reaches its target: the farm's scheduled harvest opens a new issue, the triage factory enqueues a crate, and the scribe writes a note to its data center. All runs and outcomes are simulated.",
    });
    out.el.classList.add("s-world-industry");
    return out;
  },
});
