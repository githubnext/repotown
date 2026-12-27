window.CracktroDeck.slide({
  id: "com-coordination-tax",
  scope: true,
  css: `
    .rt-town { grid-template-columns: 1fr auto auto; align-items: center; }
    .rt-bar { border: 0; background: transparent; }
    .rt-btn { margin-right: 12px; }
    iframe { grid-column: 1 / -1; }
  `,
  build({ h, slide }) {
    const src = "../portfolio.html";
    const stage = h("div", { class: "rt-town" },
      h("div", { class: "rt-bar" },
        h("b", {}, "Try it:"),
        "Step to the outage. Check Runners & credits, then compare both goals in Objectives. Shift+Esc returns to the slide."),
      h("a", { class: "rt-btn", href: src, target: "_blank", rel: "noopener" }, "Open"));
    const simulation = window.CracktroDeck.interactiveFrame(stage, {
      src, title: "The Coordination Tax: three-town organization simulation", label: "Play",
    });
    return slide({
      group: "communities", layout: "wide", kicker: "Synthetic simulation · The Coordination Tax",
      title: "Does the outage need a developer or a runner?",
      lede: "Can you restore service without delaying a three-town platform migration?",
      stage,
      enter() {
        simulation.enter();
        const play = stage.querySelector(".cr-interactive-frame-activate");
        const frame = stage.querySelector("iframe");
        play.classList.add("rt-btn", "rt-primary");
        // Preview the simulation without taking keyboard focus from the deck.
        stage.inert = true;
        play.click();
        if (frame.hasAttribute("src")) frame.addEventListener("load", () => { stage.inert = false; }, { once: true });
        else stage.inert = false;
      },
      leave: simulation.leave,
      notes: `What: Three simulated repositories share a migration, developers and GitHub Actions runners.
Why: Helping one town can cost another time. Check whether the whole migration finished, not just how many tasks closed.
When: Ask for a prediction at the incident. Compare the history before and after moving a developer.`,
    });
  },
});
