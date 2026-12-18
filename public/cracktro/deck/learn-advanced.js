window.CracktroDeck.slide({
  id: "learn-advanced",
  css: `
    .s-learn-advanced .rt-card { padding: 20px; gap: 14px; font-size: 24px; }
    .s-learn-advanced .rt-card b { font-size: 27px; }
    .s-learn-advanced [role="status"] { font: 600 21px/1.4 var(--mono); color: var(--rt-green); }
    .s-learn-advanced .rt-btn:disabled { color: var(--rt-muted); cursor: default; border-color: var(--rt-line); }
  `,
  build: ({ h, town, slide, tags, button, facts }) => {
    const t = town({ edit: true,
      title: "Level 3 · Add an Agentic Workflow",
      level: "poem-workflow",
      hint: "Play → wait for Mona → press B → Assign to Copilot. Shift+Esc returns to the slide. Reset restarts Level 3.",
    });
    const status = h("p", { role: "status" });
    const inspect = (label, find) => button(label, null, { onclick: () => t.run(v => {
      const item = find(v.world.model);
      if (!item) return;
      v.select(item.id);
      v.focus(item.id);
      v.inspect(item.id);
    }) });
    const pull = model => model.entities.find(e => e.kind === "pull" && e.state === "merged");
    const workflow = model => model.byId.get("poet");
    const change = inspect("Inspect merged PR", pull);
    const result = inspect("Inspect workflow", workflow);

    function sync() {
      const w = t.win();
      const model = w && (new URLSearchParams(w.location.hash.slice(1)).get("level") ??
        new URLSearchParams(w.location.search).get("level")) === "poem-workflow" && w.town?.viewer?.world.model;
      const agent = model && workflow(model);
      const message = agent ? `${agent.label} · ${agent.state}`
        : w?.location.search.includes("creative") ? "In Creative · Reset to replay Level 3"
        : "Waiting for the lesson merge";
      if (status.textContent === message) return;
      status.textContent = message;
      change.disabled = !agent || !pull(model);
      result.disabled = !agent;
    }

    const sl = slide({
      group: "learn", kicker: "Learning to play · Final mission",
      title: "Inspect the workflow after the merge",
      lede: "Copilot’s pull request adds a workflow. It doesn’t rewrite a single line of poetry.",
      side: [
        tags("implemented", "simulated"),
        h("div", { class: "rt-card" },
          h("b", {}, "What did Mona merge?"),
          "Compare the merged pull request with the new building. Why is the workflow idle?",
          status, h("div", { class: "rt-seg" }, change, result)),
        h("div", { class: "rt-card" },
          h("b", {}, "What could it do next?"),
          facts([["Trigger", "Manual run"], ["Output", "Create pull request"]]),
          "Copilot would propose fresh lines in a separate pull request, keeping the poem’s theme."),
        h("p", { class: "rt-note" }, h("b", {}, "Level 3 lets you inspect, not edit. "),
          "Choose Explore Creative mode to edit workflows and resident playbooks in a separate town."),
      ],
      towns: [t], enter: sync, extra: { tick: sync },
      stateButtons: () => [change, result],
      restoreOverview: () => t.run(v => v.closeInspector()),
      notes: "In this simulated lesson, assign the task and wait for Mona’s merge. Inspect the merged PR, then the idle workflow. Compare its manual trigger with its proposed output. Explore Creative mode opens another town, not an editable copy of this one.",
    });
    sl.el.classList.add("s-learn-advanced");
    return sl;
  },
});
