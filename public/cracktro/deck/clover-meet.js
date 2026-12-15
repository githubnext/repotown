window.CracktroDeck.slide({
  id: "clover-meet",
  css: `.s-clover-meet .rt-frame iframe {
    width: calc(100% / 1.35); height: calc(100% / 1.35); transform: scale(1.35); transform-origin: top left;
  }`,
  build: ({ h, town, slide, tags, button, data }) => {
    const t = town({
      title: "demo/night-train · Clover console",
      config: {
        data: {
          name: "demo/night-train",
          issues: data.issues(2, i => ({ title: ["Show the last train home", "Mark accessible stations"][i] })),
          pulls: data.pulls(1, () => ({ title: "Add a night timetable" })),
        },
        game: { game: "town", seed: "night-train" },
      },
      hint: "Play focuses the town. T opens chat. / shows commands. Shift+Esc returns to the slide.",
    });

    function consoleAction(action = "/") {
      return t.run((viewer, w) => {
        const host = viewer.el;
        host.querySelector(".ccity-catalog[open]")?.close();
        const form = host.querySelector(".clover-console form");
        const toggle = host.querySelector(".clover-toggle");
        const type = (input, value) => {
          input.value = value;
          input.dispatchEvent(new w.Event("input", { bubbles: true }));
        };
        if (form.hidden) toggle.click();
        const input = form.querySelector("input");
        if (action === "Browse") {
          input.dispatchEvent(new w.KeyboardEvent("keydown", { key: "k", altKey: true, bubbles: true }));
          type(host.querySelector(".ccity-catalog input"), "open");
          return;
        }
        if (action !== "/") {
          type(input, action);
          form.requestSubmit();
          toggle.click();
        }
        type(input, "/");
      });
    }
    // Play normally focuses the canvas, but this town starts with chat open.
    t.el.querySelector(".rt-primary").addEventListener("click", () => {
      const doc = t.win()?.document;
      const field = doc?.querySelector(".ccity-catalog[open] input") ??
        doc?.querySelector(".clover-console form:not([hidden]) input");
      field?.focus();
    });
    const tryIt = (label, description) => h("div", { class: "rt-card" },
      button(label, null, { "data-town-step": "", style: "justify-self:start", onclick: () => consoleAction(label) }),
      h("p", {}, description));

    const sl = slide({
      group: "clover", kicker: "Meet Clover · Local commands",
      title: "Find your way around a new town with Clover",
      lede: "Built-in help runs in your browser without sign-in, model downloads or Copilot credits.",
      side: [
        tags("implemented", "simulated"),
        h("p", {}, "Try Clover’s console in Night Train."),
        tryIt("/help", "See what Clover can do and how to send a command."),
        tryIt("/controls", "Find the key that opens the minimap."),
        tryIt("Browse", "Filter saved searches by “open”. How many issues match?"),
        h("p", { class: "rt-note" }, "These three actions use no AI. A free-form search with ",
          h("b", {}, "/clover"), " uses an optional on-device model."),
      ],
      towns: [t],
      restoreOverview: () => consoleAction(),
      enter: () => consoleAction(),
      notes: "This synthetic town has two open issues and one pull request. Show the slash menu, then run /help and /controls without arguments. Find N for the minimap. Browse lists two matches for Open issues. None of these actions calls a model. Use Play and T to reopen chat after Reset.",
    });
    sl.el.classList.add("s-clover-meet");
    return sl;
  },
});
