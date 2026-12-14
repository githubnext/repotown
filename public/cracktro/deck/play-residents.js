window.CracktroDeck.slide({
  id: "play-residents",
  css: `
    .s-play-residents .rt-side { gap: 14px; }
    .s-play-residents .rt-cards { overflow: visible; }
    .s-play-residents .rt-card b { font-size: 21px; }
    .s-play-residents .s-pr-who { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; font-size: 19px; line-height: 1.35; }
    .s-play-residents .s-pr-who b { color: var(--rt-fg); font-weight: 700; }
    .s-play-residents .s-pr-who li { color: var(--rt-muted); }
    .s-play-residents .s-pr-time { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .s-play-residents .s-pr-clock { margin: 0; color: var(--rt-fg); font: 600 19px/1.3 var(--mono); }
    .s-play-residents .s-pr-tally { margin: 0; color: var(--rt-muted); font-size: 19px; line-height: 1.35; }
  `,
  build: (k) => {
    const { h, town, slide, tags, inventory, button, data } = k;
    const people = [
      { id: "dev01", avatar: "mona", label: "Ada", script: "idle" },
      { id: "dev02", avatar: "ducky", label: "Bo", script: "idle" },
      { id: "dev03", avatar: "mona", label: "Cy", script: "idle" },
    ];
    const issueTitles = ["Search ignores accented letters", "Add a dark theme", "Docs: explain the config file", "Remember the last search"];
    const config = {
      data: {
        name: "demo/harbor",
        branch: { name: "main", status: "success" },
        issues: data.issues(4, i => ({ title: issueTitles[i], state: "open", labels: [i === 2 ? "documentation" : "enhancement"],
          work: { domain: "ui", regions: [["search"], ["theme"], ["docs"], ["history"]][i] } })),
        pulls: [{ id: "p1", number: 11, title: "Cache search results", state: "open", checks: "success", review: "pending",
          author: "copilot", size: 60, work: { domain: "ui", sponsor: "dev01", head: "h1", regions: ["cache"] },
          body: "Opened by a Copilot session that Ada briefed. Needs a human review before merge." }],
        runs: [{ id: "r1", number: 31, name: "CI", status: "running", for: "branch" }],
        agents: [
          { id: "a1", name: "Daily issue scout", engine: "copilot", status: "idle",
            workflow: { on: "schedule", tools: ["github"], outputs: ["create-issue"], prompt: "Look for gaps in the docs and file one issue." } },
          { id: "a2", name: "Issue labeler", engine: "copilot", status: "idle",
            workflow: { on: "issues", tools: ["github"], outputs: ["add-labels"], prompt: "Label each new issue." } },
          { id: "s1", name: "Keyboard shortcut for search", engine: "copilot", lab: true, status: "pending",
            sessionPrompt: "Add a `/` keyboard shortcut that focuses the search box." },
        ],
        people,
      },
      game: { game: "town", seed: "play-residents", simulation: { meetings: [],
        developers: { dev01: { skills: { ui: 85 }, sessionLimit: 2 }, dev02: { skills: { ui: 80 }, sessionLimit: 0 }, dev03: { skills: { ui: 90 }, sessionLimit: 0 } } } },
      playbooks: [
        { manifest: "town.delegate", developers: ["dev01"] },
        { manifest: "town.code", developers: ["dev02"] },
        { manifest: "town.review", developers: ["dev01", "dev02", "dev03"] },
      ],
    };
    const t = town({ title: "demo/harbor", config, flags: ["cityTime"],
      hint: "Clock paused: run or advance it from the slide. Click the lab to chat with its session." });
    const clock = h("p", { class: "s-pr-clock", "aria-live": "polite" }, "Monday 09:00 · paused");
    const tally = h("p", { class: "s-pr-tally" }, "Pull requests by residents 0 · by Copilot 0 · merged 0 · issues from workflows 0");
    const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    let running = 0, poll = 0;
    const read = () => t.run((v, w) => {
      const now = w.RepoTown.query("town", "state").playbooks?.now ?? 0, m = Math.floor(now / 60);
      const day = DAYS[Math.floor(m / 1440) % 7], hh = String(Math.floor(m / 60) % 24).padStart(2, "0"), mm = String(m % 60).padStart(2, "0");
      clock.textContent = `${day} ${hh}:${mm} · ${running ? "running" : "paused"}`;
      const items = v.world.model.entities, pulls = items.filter(e => e.kind === "pull");
      const agentPulls = pulls.filter(e => e.author === "copilot").length;
      tally.textContent = `Pull requests by residents ${pulls.length - agentPulls} · by Copilot ${agentPulls} · merged ${pulls.filter(e => e.state === "merged").length} · issues from workflows ${items.filter(e => e.kind === "issue" && /^a\d+-issue-/.test(e.id)).length}`;
    });
    // A paused clock also freezes construction; one game second (about an hour) lets the buildings rise.
    const start = () => t.run((v, w) => { if (!w.RepoTown.query("town", "state").time) { w.RepoTown.advanceTime("town", { game: 1 }); v.zoom(1.8); } return read(); });
    const advance = game => t.run((v, w) => { w.RepoTown.advanceTime("town", { game }); return read(); });
    const stop = () => { clearInterval(running); running = 0; runBtn.setAttribute("aria-pressed", "false"); runBtn.lastChild.textContent = "Run clock"; };
    const runBtn = button("Run clock", "play", { "aria-pressed": "false", "aria-label": "Run the town clock at game speed",
      onclick: () => { if (running) return void (stop(), read());
        running = setInterval(() => advance(0.2), 200); runBtn.setAttribute("aria-pressed", "true"); runBtn.lastChild.textContent = "Pause"; } });
    const cards = inventory(t, [
      { name: "Human → resident", glyph: "●", text: "Bo codes, Cy reviews; playbooks pick work", id: "dev02" },
      { name: "Supervisor → Ada", glyph: "◆", text: "delegates issues to Copilot, then verifies", id: "dev01" },
      { name: "Agent session → R&D lab", glyph: "▲", text: "a Copilot session; a task agent walks in to work", id: "s1" },
      { name: "Automation → farm, factory", glyph: "■", text: "scheduled agentic workflow; CI runs", id: "a1" },
    ], { cols: 2, action: (v, id) => { v.select(id); v.focus(id); } });
    const out = slide({
      group: "play",
      kicker: "A game to play GitHub",
      title: "People, Copilot agents and automation share one town, and people stay in charge",
      lede: "Residents pick work with playbooks, Copilot sessions build in labs, workflows run in farms and factories.",
      layout: "narrow",
      side: [
        tags("implemented", "simulated"),
        cards,
        h("ul", { class: "s-pr-who", "aria-label": "Who does what" },
          h("li", {}, h("b", {}, "Humans"), " code and review, and only their approvals merge; they brief each agent and verify its work."),
          h("li", {}, h("b", {}, "Agents"), " open pull requests a resident sponsors; they never approve or merge."),
          h("li", {}, h("b", {}, "Automation"), " reacts to triggers and ships only its declared safe outputs.")),
        h("div", { class: "s-pr-time", role: "group", "aria-label": "Advance the town clock" },
          runBtn,
          button("+1 hour", null, { "aria-label": "Advance the town by one simulated hour", onclick: () => advance(20 / 24) }),
          button("+1 day", null, { class: "rt-btn rt-primary", "aria-label": "Advance the town by one simulated day", onclick: () => advance(20) })),
        clock,
        tally,
      ],
      towns: [t],
      enter: () => {
        poll = setInterval(() => t.win()?.town?.viewer && t.run((v, w) => w.RepoTown.query("town", "state").time ? read() : start()), 1000);
        start();
      },
      leave: () => { stop(); clearInterval(poll); },
      notes: "Synthetic town demo/harbor: three residents bound to starter playbooks (Ada delegates and reviews, Bo codes and reviews, Cy reviews), one queued simulated Copilot session lab, a scheduled agentic workflow farm, an issue labeling workflow and a running CI factory. The clock is paused; the buttons advance simulated time so you can watch residents claim work, Copilot labs build and pull requests wait for human review. All activity is simulated.",
    });
    out.el.classList.add("s-play-residents");
    return out;
  },
});
