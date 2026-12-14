window.CracktroDeck.slide({
  id: "auto-triggers",
  build: ({ h, town, slide, tags, button, table }) => {
    const agents = [
      { id: "spot", name: "Spot check", on: "workflow_dispatch" },
      { id: "watch", name: "Daily check", on: "schedule" },
      { id: "triage", name: "Triage", on: "issues" },
    ];
    const t = town({
      title: "demo/checks · Agentic workflows",
      flags: ["cityTime"],
      config: {
        data: {
          name: "demo/checks",
          agents: agents.map(({ id, name, on }) => ({
            id, name, engine: "copilot", status: "idle",
            workflow: { on, tools: ["github"], outputs: [on === "issues" ? "add-comment" : "create-issue"] },
          })),
        },
        game: { game: "town", seed: "checks", economy: false },
        view: { motion: false },
      },
      hint: "The clock pauses between turns. A spot check advances half a game day. Reset clears the reports and run counts.",
    });
    const runs = h("div", { role: "status", "aria-atomic": "true" });
    const observed = new WeakSet();
    function observe(v) {
      if (observed.has(v)) return;
      observed.add(v);
      const counts = new Map();
      runs.replaceChildren(table(["Factory", "Trigger", "Triggered", "Done"],
        agents.map(({ id, name, on }) => {
          const triggered = h("span", {}, "0"), completed = h("span", {}, "0");
          counts.set(id, { triggered, completed });
          return [name, on, triggered, completed];
        })));
      for (const kind of ["triggered", "completed"]) {
        v.world.on(`workflow:${kind}`, ({ id }) => {
          const cell = counts.get(id)?.[kind];
          if (cell) cell.textContent = String(Number(cell.textContent) + 1);
        });
      }
      v.zoom(1.5);
    }
    t.el.addEventListener("load", event => {
      const w = event.target.contentWindow;
      if (!w || w !== t.win() || w.location.href === "about:blank") return;
      t.run(v => { if (w === t.win() && v === w.town?.viewer) observe(v); });
    }, true);
    const turn = manual => t.run((v, w) => {
      observe(v);
      if (manual) v.world.dispatch("spot");
      w.RepoTown.advanceTime("town", { game: manual ? 10 : 20 });
    });
    return slide({
      group: "automation",
      kicker: "Programming automation · Triggers",
      title: "Start a check by hand or let the clock do it",
      lede: "Both checks open issues. Each new issue prompts Triage to comment.",
      towns: [t],
      side: [
        tags("implemented", "simulated"),
        h("div", { class: "rt-seg" },
          button("Run spot check", "play", { onclick: () => turn(true) }),
          button("Advance one day", null, { onclick: () => turn(false) })),
        runs,
        h("div", { class: "rt-card" }, h("b", {}, "Other events that start runs"),
          "pull_request (opened), issue_comment, push (merged PR), pull_request_review and workflow_run (finished check)."),
        h("div", { class: "rt-card" }, h("b", {}, "Export only"),
          "slash_command, discussion, discussion_comment and release. These events don’t fire in town, but you can still run the workflows manually."),
      ],
      notes: "Run the spot check, then advance one day. In this synthetic town the manual and scheduled checks each deliver an issue. Compare Triage’s completed runs with the total for both checks. AI Credit costs and random failures are off so the triggers are easy to compare.",
    });
  },
});
