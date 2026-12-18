window.CracktroDeck.slide({
  id: "play-oversight",
  css: `
    .s-play-oversight .rt-side { gap: 12px; }
    .s-play-oversight .rt-cards { overflow: visible; }
    .s-play-oversight .rt-card { grid-template-columns: auto minmax(0, 1fr); column-gap: 10px; row-gap: 2px; padding: 8px 12px; align-items: baseline; }
    .s-play-oversight .rt-card small { grid-column: 2; }
    .s-play-oversight .rt-card b { font-size: 20px; }
    .s-play-oversight .rt-cards > :last-child { grid-column: 1 / -1; }
    .s-play-oversight .s-po-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 0; }
    .s-play-oversight .s-po-cols h3 { margin: 0 0 6px; color: var(--rt-fg); font: 700 18px/1.2 var(--mono); letter-spacing: .06em; text-transform: uppercase; }
    .s-play-oversight .s-po-cols ul { margin: 0; padding: 0 0 0 1.1em; display: grid; gap: 5px; color: var(--rt-muted); font-size: 18px; line-height: 1.3; }
    .s-play-oversight .s-po-cols b { color: var(--rt-fg); font-weight: 600; }
    .s-play-oversight .s-po-cols .rt-tag { vertical-align: middle; }
    .s-play-oversight .s-po-time { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .s-play-oversight .s-po-status { margin: 0; color: var(--rt-fg); font: 600 18px/1.35 var(--mono); }
  `,
  build: (k) => {
    const { h, town, slide, tags, tag, inventory, button } = k;
    const config = {
      data: {
        name: "demo/ferry",
        branch: { name: "main", status: "success" },
        issues: [
          { id: "i1", number: 4, title: "Add a ferry timetable page", state: "open", labels: ["enhancement"],
            body: "Show today's sailings with departure times.", work: { domain: "ui", regions: ["timetable"] } },
          { id: "i2", number: 5, title: "Tide table shows yesterday", state: "open", labels: ["bug"],
            body: "After midnight the tide table still shows the previous day.", work: { domain: "ui", regions: ["tides"] } },
        ],
        pulls: [{ id: "p1", number: 9, title: "Cache the tide feed", state: "open", checks: "success", review: "pending",
          author: "copilot", size: 60, work: { domain: "ui", sponsor: "dev01", head: "h1", regions: ["cache"] },
          body: "Opened by a Copilot session that Ada briefed. Waiting for a human review." }],
        agents: [{ id: "a1", name: "Daily docs scout", engine: "copilot", status: "idle",
          workflow: { on: "schedule", tools: ["github"], outputs: ["create-issue"], prompt: "Look for a gap in the docs and file one issue." } }],
        people: [
          { id: "dev01", avatar: "mona", label: "Ada", script: "idle" },
          { id: "dev02", avatar: "ducky", label: "Bo", script: "idle" },
        ],
      },
      game: { game: "town", seed: "play-oversight", economy: { budget: 300, maxDailyAic: 20 },
        simulation: { meetings: [], developers: { dev01: { skills: { ui: 85 }, sessionLimit: 1 }, dev02: { skills: { ui: 80 }, sessionLimit: 0 } } } },
      playbooks: [{ manifest: "town.review", developers: ["dev01", "dev02"] }],
      view: { select: "p1" },
    };
    const t = town({ edit: true, title: "demo/ferry", config, flags: ["cityTime"],
      hint: "Clock paused: nothing happens until you advance it. Each card opens the real dialog for that decision." });

    const clear = (v, w) => {
      v.closeInspector(); v.closeIssue(); v.closeEditor(); v.closeVital();
      for (const d of w.document.querySelectorAll("dialog[open]")) d.close();
    };
    const click = (w, scope, re) => [...w.document.querySelectorAll(`${scope} button`)].find(b => re.test(b.textContent))?.click();
    const OPEN = {
      i1: (v, w) => { v.inspect("i1"); click(w, "dialog[open]", /agent session/i); },
      i2: (v, w) => { v.editIssue("i2");
        [...w.document.querySelectorAll("button")].find(b => b.textContent.trim() === "Copilot" && b.offsetParent)?.scrollIntoView({ block: "center" }); },
      p1: v => v.inspect("p1"),
      a1: (v, w) => { v.editWorkflow("a1"); click(w, "", /^\s*Settings\s*$/); },
      dev01: v => v.editPlaybooks("dev01"),
    };
    const cards = inventory(t, [
      { name: "Brief Copilot", glyph: "▲", text: "edit the prompt, then Start session", id: "i1" },
      { name: "Assign issue #5", glyph: "◇", text: "Copilot, a person or nobody", id: "i2" },
      { name: "Copilot's PR #9", glyph: "●", text: "blocked until a developer approves", id: "p1" },
      { name: "Cap a workflow", glyph: "■", text: "AI Credits per run and per day", id: "a1" },
      { name: "Ada's playbooks", glyph: "◆", text: "she sponsored #9, so she cannot review it", id: "dev01" },
    ], { cols: 2, action: (v, id) => { const w = t.win(); clear(v, w); v.select(id); v.focus(id); OPEN[id](v, w); } });

    const status = h("p", { class: "s-po-status", "aria-live": "polite" }, "Monday 09:00 · paused · PR #9 awaiting approval");
    const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    const read = () => t.run((v, w) => {
      const pb = w.RepoTown.query("town", "state").playbooks ?? {}, m = Math.floor((pb.now ?? 0) / 60);
      const when = `${DAYS[Math.floor(m / 1440) % 7]} ${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      const pull = v.model.byId.get("p1");
      const done = (pb.trace ?? []).find(e => e.type === "completed" && e.action === "review" && e.target === "p1");
      const who = done && (v.model.people.find(p => p.id === done.owner)?.label ?? done.owner);
      status.textContent = `${when} · paused · PR #9 ${pull?.state === "merged" ? `approved by ${who ?? "a developer"}, merged`
        : done ? `${done.result.toLowerCase()} by ${who}` : "awaiting approval"}`;
    });
    // A paused clock also freezes construction; one game second lets the buildings rise.
    const start = () => t.run((v, w) => { if (!w.RepoTown.query("town", "state").time) w.RepoTown.advanceTime("town", { game: 1 }); return read(); });
    const advance = game => t.run((v, w) => { w.RepoTown.advanceTime("town", { game }); return read(); });
    const cols = h("div", { class: "s-po-cols" },
      h("div", {}, h("h3", {}, "Agents may"), h("ul", {},
        h("li", {}, h("b", {}, "Suggest"), " a session prompt you edit"),
        h("li", {}, h("b", {}, "Open PRs"), " from work you start, assign or schedule"),
        h("li", {}, h("b", {}, "Spend"), " AI Credits within your caps"),
        h("li", {}, h("b", {}, "Write"), " only through declared safe outputs"))),
      h("div", {}, h("h3", {}, "Only you decide"), h("ul", {},
        h("li", {}, h("b", {}, "What is sent"), " and who works on it"),
        h("li", {}, h("b", {}, "What merges:"), " a human approves, never the sponsor"),
        h("li", {}, h("b", {}, "Budgets, caps"), " and residents' playbooks"),
        h("li", {}, h("b", {}, "When time runs"), " and each live write: “It's for real!” ", tag("live")))));
    const out = slide({
      group: "play",
      kicker: "A game to play GitHub",
      title: "Agents propose; you decide what is sent, what merges and what it may spend",
      lede: "A paused town with five pending decisions. Each card opens the dialog where you make that call.",
      layout: "narrow",
      side: [
        tags("implemented", "simulated"),
        cards,
        cols,
        h("div", { class: "s-po-time", role: "group", "aria-label": "Advance the town clock" },
          button("+2 hours", null, { "aria-label": "Advance the town by two simulated hours", onclick: () => advance(20 / 12) }),
          button("+1 day", null, { class: "rt-btn rt-primary", "aria-label": "Advance the town by one simulated day", onclick: () => advance(20) })),
        status,
      ],
      towns: [t],
      clearCard: clear,
      enter: () => { start(); },
      notes: "Synthetic town demo/ferry on a paused clock: a simulated Copilot pull request sponsored by Ada, two open issues, a scheduled agentic workflow capped at 20 AI Credits a day under a 300 AIC monthly budget, and two residents bound to the review playbook. Cards open the real task dialog, issue form, pull request inspector, workflow limits and playbook editor. Advancing time lets Bo, not the sponsor, approve the pull request. Approvals and costs are simulated; live writes are not shown.",
    });
    out.el.classList.add("s-play-oversight");
    return out;
  },
});
