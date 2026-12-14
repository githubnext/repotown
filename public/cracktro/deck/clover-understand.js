window.CracktroDeck.slide({
  id: "clover-understand",
  css: `.s-clover-understand .rt-frame iframe {
    width: calc(100% / 1.35); height: calc(100% / 1.35); transform: scale(1.35); transform-origin: top left;
  }`,
  build: ({ h, town, slide, tags, button }) => {
    const t = town({
      title: "demo/box-office · Ticket sales",
      config: {
        data: {
          name: "demo/box-office",
          issues: [
            { id: "seats", number: 7, title: "Two buyers can reserve the same seat" },
            { id: "dates", number: 8, title: "Tickets show the wrong showtime" },
          ],
          pulls: [
            { id: "hold", number: 12, title: "Lock seats at checkout", author: "mona", state: "open",
              review: "approved", checks: "failure", closes: "seats" },
            { id: "zone", number: 13, title: "Use the venue’s time zone", author: "ducky", state: "open",
              review: "approved", checks: "success", closes: "dates" },
          ],
        },
        game: { game: "town", seed: "box-office" },
      },
      hint: "T opens Clover. Type “checks” to find the saved search again. Shift+Esc returns to the slide.",
    });

    // Leave the suggestion for the player to choose. Typing its full name would request inference.
    function discover(skills = false) {
      return t.run((viewer, w) => {
        viewer.closeInspector();
        viewer.closeVital();
        const form = viewer.el.querySelector(".clover-console form");
        const input = form.querySelector("input");
        const toggle = viewer.el.querySelector(".clover-toggle");
        if (form.hidden) toggle.click();
        if (skills) {
          input.value = "/skills";
          form.requestSubmit();
          toggle.click();
        }
        input.value = "checks";
        input.dispatchEvent(new w.Event("input", { bubbles: true }));
      });
    }
    t.el.querySelector(".rt-primary").addEventListener("click", () => {
      t.win()?.document.querySelector(".clover-console form:not([hidden]) input")?.focus();
    });

    const sl = slide({
      group: "clover", kicker: "Meet Clover · Saved searches",
      title: "Trace a failing check to the fix it delays",
      lede: "Both ticketing fixes passed review. Which customer problem is still waiting on checks?",
      side: [
        tags("implemented", "simulated"),
        h("div", { class: "rt-card" },
          h("b", {}, "Discover the local skill"),
          h("p", {}, "See what Clover can find, then try the suggested search for “checks”."),
          h("div", { class: "rt-seg" },
            button("Run /skills", null, { "data-town-step": "", onclick: () => discover(true) }),
            button("Show suggestion", null, { "data-town-step": "", onclick: () => discover() }))),
        h("div", { class: "rt-card" },
          h("b", {}, "Find the failing pull request"),
          h("p", {}, "Choose Play, then Tab to select “Pull requests with failing checks”. Press Enter without editing it. No model needed.")),
        h("div", { class: "rt-card" },
          h("b", {}, "Follow the fix"),
          h("p", {}, "Press Enter to select the result and Enter again to inspect it. Follow the issue under Related work, then choose Back to PR.")),
        h("p", { class: "rt-note" }, "Free-form ", h("b", {}, "/clover"),
          " requests use an optional on-device model. You confirm the download first. It can find things, not rerun checks or merge fixes."),
      ],
      towns: [t],
      restoreOverview: () => discover(),
      enter: () => discover(),
      notes: "In this synthetic box office, both pull requests have approval. Run /skills, then Play, Tab and Enter to open Clover’s saved search unchanged. Only #12 fails checks. Press Enter twice to inspect it. Related work links to issue #7, a double booking. Back to PR preserves the selection. The time zone fix for #8 passes checks. No model is needed. Do not type the full search name or submit a free-form request.",
    });
    sl.el.classList.add("s-clover-understand");
    return sl;
  },
});
