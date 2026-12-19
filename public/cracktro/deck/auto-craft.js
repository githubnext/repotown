window.CracktroDeck.slide({
  id: "auto-craft",
  css: `
    .s-auto-craft .rt-side ol { font-size: 26px; gap: 16px; }
    .s-auto-craft .rt-side li b { white-space: nowrap; }
    .s-auto-craft .rt-card { gap: 10px; }
    .s-auto-craft .rt-facts dd { margin: 0; overflow-wrap: anywhere; }
  `,
  build: ({ h, town, slide, tags, facts }) => {
    const t = town({ edit: true,
      title: "demo/issue-notes · #8 Clock skips noon",
      config: {
        data: { name: "demo/issue-notes", issues: [{ id: "clock", number: 8, title: "Clock skips noon" }] },
        game: { game: "town", seed: "issue-notes" },
        view: { motion: false },
      },
      hint: "Play, then B opens the build menu. Use Shift+Enter to add a focused block. Shift+Esc returns to the slide.",
    });
    const setup = h("div", { class: "rt-card", role: "status" });
    const reset = () => setup.replaceChildren(h("b", {}, "Your workflow"), "No factory yet. Start on the empty lot.");
    const short = text => text.length > 52 ? `${text.slice(0, 51)}…` : text;
    t.el.addEventListener("load", event => {
      const frame = event.target.contentWindow;
      if (!frame || frame !== t.win() || frame.location.href === "about:blank") return;
      reset();
      t.run((v, w) => {
        if (w !== frame || v !== w.town?.viewer) return;
        v.world.on("workflow:changed", ({ id }) => {
          const agent = v.world.model.byId.get(id);
          if (!agent?.workflow) return;
          const { tools, prompt } = agent.workflow;
          setup.replaceChildren(h("b", {}, agent.label), facts([
            ["Tools", short(tools.join(", ")) || "None"],
            ["Prompt", short(prompt) || "Empty"],
          ]));
        });
        v.buildMenu();
      });
    }, true);
    const out = slide({
      group: "automation",
      kicker: "Programming automation · Crafting table",
      title: "Turn a prompt and a tool into an agentic workflow",
      lede: "Ask Copilot to summarize issue #8, then inspect the workflow without running it.",
      towns: [t],
      enter: reset,
      side: [
        tags("implemented", "simulated"),
        h("ol", {},
          h("li", {}, "Choose ", h("b", {}, "Agentic workflow"), " on the empty lot to open the crafting table."),
          h("li", {}, "In ", h("b", {}, "Craft"), ", type a prompt: “Summarize issue #8 in a comment.”"),
          h("li", {}, "In ", h("b", {}, "Inventory → tools"), ", Shift-click the first block, ", h("b", {}, "GitHub"), ", to add it to the grid."),
          h("li", {}, "Open ", h("b", {}, "gh-aw"), " to find the tool and prompt. In ", h("b", {}, "Craft"), ", ask for just one sentence. Check ", h("b", {}, "gh-aw"), " again.")),
        setup,
      ],
      notes: "This synthetic town starts with one issue and no factories. Choose Agentic workflow, enter a prompt and add the GitHub block. Inspect the generated Markdown in gh-aw, then edit the prompt and switch back to compare. The table updates the workflow without starting a run.",
    });
    out.el.classList.add("s-auto-craft");
    return out;
  },
});
