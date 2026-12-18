window.CracktroDeck.slide({
  id: "learn-creative",
  css: `
    .s-learn-creative .rt-card { gap: 8px; padding: 12px 16px; font-size: 22px; }
    .s-learn-creative .rt-card button { justify-self: start; }
    .s-learn-creative .rt-btn:disabled { color: var(--rt-muted); cursor: default; }
  `,
  build: ({ h, town, slide, tags, button }) => {
    const t = town({ edit: true,
      title: "demo/rhyme · Creative mode",
      flags: ["creative"],
      config: {
        data: {
          name: "demo/rhyme",
          people: [{ id: "kit", label: "Kit", avatar: "ducky", script: "idle" }],
          agents: [{
            id: "poet", name: "Poet", engine: "copilot", status: "idle",
            workflow: { on: "workflow_dispatch", prompt: "Report a repeated line.", tools: ["github"], outputs: [] },
          }],
        },
        game: {
          game: "town", seed: "rhyme", economy: false,
          features: { npcEditor: false, editor: false },
          simulation: { meetings: [] },
        },
        view: { focus: "branch", motion: false },
      },
      hint: "Shift+Enter adds a focused block. Esc closes the editor. Shift+Esc returns to the slide.",
    });
    const close = (v, w) => {
      w.document.getElementById("settings")?.close();
      v.closeEditor();
      v.closeInspector();
    };
    const open = (label, action) => button(label, null, { onclick: () => t.run((v, w) => {
      close(v, w);
      action(v, w.document);
    }) });
    const settings = open("Settings", (v, doc) => {
      doc.querySelector("button.settings").click();
      doc.querySelector("#settings-tab-work").click();
    });
    const resident = open("Edit Kit", v => v.editPlaybooks("kit"));
    const factory = open("Edit Poet", v => v.editWorkflow("poet"));
    const inspect = open("Inspect Kit", v => v.inspect("kit"));
    const status = h("p", { role: "status" });
    function sync() {
      const world = t.win()?.town?.viewer?.world;
      const features = world?.plan.features;
      resident.disabled = !features?.npcEditor || !features.people;
      factory.disabled = !features?.editor || !features.agents;
      inspect.disabled = !features?.people;
      const items = world?.model.entities;
      const count = kind => items.filter(e => e.kind === kind).length;
      const state = items ? `Poet: ${world.model.byId.get("poet")?.state ?? "off"} · Issues: ${count("issue")} · PRs: ${count("pull")}` : "Loading town…";
      if (status.textContent !== state) status.textContent = state;
    }
    const sl = slide({
      group: "learn", kicker: "Learning to play · Creative mode",
      title: "Give Kit a job when Poet files an issue",
      lede: "Missions lock the editors. Creative lets you program both residents and factories.",
      side: [
        tags("implemented", "simulated"),
        h("div", { class: "rt-card" }, settings,
          h("p", {}, "Enable ", h("b", {}, "Work → Edit NPC behavior"), " and ", h("b", {}, "Delivery → Workflow editor"),
            ". ", h("b", {}, "Apply features"), " restarts the town.")),
        h("div", { class: "rt-card" }, resident,
          h("p", {}, "Shift-click ", h("b", {}, "Code an open issue"), ", then ", h("b", {}, "Apply changes"), ".")),
        h("div", { class: "rt-card" }, factory,
          h("p", {}, "Shift-click ", h("b", {}, "Create issue"), " under safe-outputs. Click the result slot to run.")),
        h("div", { class: "rt-card" }, inspect, status,
          h("p", {}, "After delivery, read ", h("b", {}, "Last outcome"), ". ", h("b", {}, "Reset"), " and try without Kit’s playbook.")),
      ],
      towns: [t], enter: sync, extra: { tick: sync },
      stateButtons: () => [settings, resident, factory, inspect],
      restoreOverview: () => t.run(close),
      notes: "This synthetic Creative town starts with both editors off. Apply features restarts it. Give Kit the coding starter and add Create issue to Poet’s manual workflow. Wait for delivery after the factory succeeds. Check Kit’s Doing and Last outcome: the issue can close before Kit finishes. Reset restores the original switches. Enable both editors again but skip assigning the playbook and compare.",
    });
    sl.el.classList.add("s-learn-creative");
    return sl;
  },
});
