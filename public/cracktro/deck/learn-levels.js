window.CracktroDeck.slide({
  id: "learn-levels",
  css: `
    .s-learn-levels .rt-side ol { list-style: none; padding: 0; gap: 24px; }
    .s-learn-levels li { display: grid; grid-template-columns: 50px 1fr; gap: 16px; position: relative; font-size: 23px; }
    .s-learn-levels li:not(:last-child)::after { content: ""; position: absolute; left: 24px; top: 54px;
      bottom: -20px; border-left: 2px solid var(--rt-line); }
    .s-learn-levels li span { display: grid; place-items: center; height: 50px; border-radius: 50%;
      background: var(--rt-panel); border: 2px solid var(--rt-green); color: var(--rt-green); font: 700 24px var(--mono); }
    .s-learn-levels li b { display: block; font-size: 26px; }
    .s-learn-levels li small { display: block; color: var(--rt-green); font: 600 18px/1.6 var(--mono); }
    .s-learn-levels .rt-side .rt-note { font-size: 22px; }
  `,
  build: ({ h, town, slide, tags }) => {
    const t = town({ edit: true,
      title: "Campaign practice",
      variants: [{ label: "Fresh menu" }, { label: "Try Level 2", level: "pages-action" }],
      hint: "Try Level 2 → Play. Wait for Mona, press B and assign. After the merge, open RepoTown at bottom right. Shift+Esc returns.",
    });
    const route = [
      ["Start here", "Build a poem generator", "Turn a reader’s theme into a four-line poem."],
      ["After Level 1", "Add an Action for Pages", "Publish the site on push or on demand."],
      ["After Level 2", "Add an Agentic Workflow", "Sample poems and propose a pull request to replace repeated lines."],
    ];
    const sl = slide({
      group: "learn", kicker: "Learning to play · Campaign",
      title: "Unlock the next lesson with one merge",
      lede: "Pick a tile and assign the task to Copilot. Mona must merge that task’s pull request.",
      side: [
        tags("implemented", "simulated"),
        h("ol", { "aria-label": "Campaign goals and prerequisites" }, route.map(([gate, goal, text], i) =>
          h("li", {}, h("span", { "aria-hidden": "true" }, String(i + 1)), h("div", {}, h("small", {}, gate), h("b", {}, goal), text)))),
        h("p", { class: "rt-note" }, h("b", {}, "Limits. "), "One simulated repository per level. No economy, editor or GitHub writes."),
        h("p", { class: "rt-note" }, h("b", {}, "Campaign. "), "Your browser saves completed levels. Replay them or continue in order."),
        h("p", { class: "rt-note" }, h("b", {}, "Practice. "), "Try Level 2 treats Level 1 as complete. Reset restarts practice without touching your save."),
      ],
      towns: [t],
      notes: "Compare the locked lessons in Fresh menu with Try Level 2. Assign the Pages task and wait for the simulated merge. Open the in-game RepoTown menu to see Level 3 available before resetting.",
    });
    sl.el.classList.add("s-learn-levels");
    return sl;
  },
});
