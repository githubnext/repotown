window.CracktroDeck.slide({
  id: "clover-sdk",
  css: `
    .s-clover-sdk .rt-side { gap: 14px; font-size: 22px; }
    .s-clover-sdk .rt-card { gap: 10px; padding: 16px 18px; font-size: 22px; }
    .s-clover-sdk .rt-tags { align-items: center; gap: 12px; }
    .s-clover-sdk .rt-btn:disabled { color: var(--rt-muted); cursor: not-allowed; }
    .s-clover-sdk .rt-seg { gap: 12px; padding: 6px; }
    .s-clover-sdk [role="status"] { overflow-wrap: anywhere; }
  `,
  build: ({ h, town, slide, tag, code, button, data }) => {
    const draft = `{ "version": 1, "id": "demo.review",
  "contributes": [{
    "id": "inbox", "point": "picker.views",
    "view": { "heading": "Review inbox",
      "filter": { "kind": "pull", "state": "open",
                  "checks": "success", "review": "pending" }
    }
  }] }`;
    const base = {
      data: {
        name: "demo/rail",
        pulls: data.pulls(3, i => ({
          title: ["Show express routes", "Add weekend departures", "Label station exits"][i],
          state: "open", author: "mona",
          checks: i === 1 ? "failure" : "success", review: i === 2 ? "approved" : "pending",
        })),
      },
      game: { seed: "rail" },
      view: { motion: false },
    };
    const t = town({
      title: "demo/rail · Three open pull requests",
      config: base, flags: ["cityTime"],
      hint: "Approve to keep the search in Open and Reset. Undo restores the original town. Shift+Esc returns here.",
    });
    const status = h("p", { role: "status" });
    const preview = button("Validate & preview", "play", { onclick: () => inspect(true) });
    const approve = button("Approve search", null, { onclick: () => configure(true) });
    const undo = button("Undo", "reset", { onclick: () => configure(false) });
    let approved = false;

    function show(state, message) {
      preview.disabled = state !== "draft";
      approve.disabled = state !== "preview";
      undo.disabled = state !== "preview" && !approved;
      status.textContent = message;
    }
    function configure(keep) {
      approved = keep;
      show("loading", "Reloading town…");
      t.setVariant({ config: keep ? { ...base, extensions: [JSON.parse(draft)] } : base });
    }
    function inspect(trial) {
      const frame = t.win();
      show("loading", trial ? "Checking the manifest…" : "Loading town…");
      t.run(async (viewer, w) => {
        if (w !== frame) return;
        if (!trial && !approved) {
          show("draft", "Which PR still needs a review after passing checks?");
          return;
        }
        if (trial) viewer.ui.install(w.JSON.parse(draft));
        await viewer.ui.ready;
        if (t.win() !== w) return;
        const match = viewer.ui.savedSearches.find(({ search }) => search.id === "inbox");
        if (!match || !viewer.pickVital("inbox")) throw new Error("Review inbox unavailable.");
        show(trial ? "preview" : "approved", `${trial ? "Valid preview" : "Approved for this demo"} · ${match.count} of 3 PRs in Review inbox.`);
      }).catch(error => {
        if (t.win() === frame) show("error", `${error.message} Reset the town to retry.`);
      });
    }
    t.el.addEventListener("load", event => {
      if (event.target.contentWindow === t.win() && t.win()?.location.href !== "about:blank") inspect(false);
    }, true);

    const sl = slide({
      group: "clover", layout: "narrow", kicker: "Meet Clover · Copilot SDK",
      title: "Clover can propose a search. You decide what stays.",
      lede: "Local /clover searches the town but can’t write extensions. This demo runs no model.",
      side: [
        h("div", { class: "rt-card" },
          h("div", { class: "rt-tags" }, tag("live"), h("b", {}, "Clover with the Copilot SDK")),
          h("p", {}, "Ask about town items or one GitHub repository. Clover can read issues, PRs, reviews and checks, but can’t write to GitHub."),
          h("p", {}, "Use /review for changes or /plan to propose work. The /research skill traces repository evidence. Its SDK command is opt-in."),
          h("p", {}, "Clover can inspect UI diagnostics, then draft and validate a saved search. Review the JSON, then install locally or dismiss.")),
        h("div", { class: "rt-tags" }, tag("implemented"), tag("simulated"), h("b", {}, "Local preview · hand-written JSON")),
        code(draft, { "aria-label": "Hand-written Review inbox extension" }),
        h("div", { class: "rt-seg", role: "group", "aria-label": "Review the search in this demo" }, preview, approve, undo),
        status,
      ],
      towns: [t],
      enter: () => show("loading", "Loading town…"),
      notes: "This synthetic town runs no inference. Local help and saved searches work in the browser. With the Copilot SDK, Clover can inspect town items, UI diagnostics and the last approved manifest. GitHub reads target one real repository, even in a simulation. The bundled research skill works in SDK chat without enabling the optional built-in research command. Here the slide supplies the JSON and approval controls, not Clover. Preview temporarily installs the validated search. Only Show express routes passes checks and awaits review. Approve to include the search in the demo URL, or undo to return to the unmodified town.",
    });
    sl.el.classList.add("s-clover-sdk");
    return sl;
  },
});
