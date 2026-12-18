window.CracktroDeck.slide({
  id: "learn-first",
  css: `
    .s-learn-first .rt-side ol { padding: 0; list-style: none; gap: 14px; }
    .s-learn-first .rt-side li { display: grid; grid-template-columns: 48px 1fr; gap: 12px;
      padding: 18px; border: 2px solid var(--rt-line); border-radius: 14px; font-size: 23px; }
    .s-learn-first li[aria-current] { background: var(--rt-panel); border-color: var(--rt-green); }
    .s-learn-first li span { font: 600 25px/1.4 var(--mono); color: var(--rt-green); }
    .s-learn-first li b { display: block; margin-bottom: 4px; font-size: 27px; }
    .s-learn-first .s-learn-first-status { font: 600 22px/1.4 var(--mono); }
  `,
  build: ({ h, town, slide, tags }) => {
    const t = town({ edit: true, title: "Level 1 · Build a poem generator", level: "poem-generator",
      hint: "Play focuses the town. Press B to choose a tile once Mona arrives. Shift+Esc returns to the slides." });
    const steps = [
      ["Pick a spot", "Select an outlined tile or use Choose nearest tile on Mona’s goal card."],
      ["Assign the task", "Read the brief, then select Assign to Copilot. This creates an issue."],
      ["Watch the handoff", "Copilot opens a pull request. Mona reviews and merges it for you."],
    ].map(([title, detail], i) => h("li", {}, h("span", {}, `0${i + 1}`), h("div", {}, h("b", {}, title), detail)));
    const status = h("p", { class: "s-learn-first-status", role: "status" });

    // Mirror the town's goal card, including canceled tasks and fresh attempts after Reset.
    function sync() {
      const goal = t.win()?.document.querySelector(".ccity-goal");
      const first = goal?.querySelector("small")?.textContent.match(/^Level 1 · (\d)\/3/);
      const done = first ? Number(first[1]) : 0;
      const label = goal?.querySelector(done === 3 ? "h2" : "p:not([hidden]), button")?.textContent;
      const message = first ? `${done}/3 · ${label}`
        : goal ? "Reset to replay Level 1" : "Waiting for the town…";
      if (status.textContent === message) return;
      status.textContent = message;
      steps.forEach((step, i) => {
        step.firstChild.textContent = i < done ? "✓" : `0${i + 1}`;
        if (first && i === done) step.setAttribute("aria-current", "step");
        else step.removeAttribute("aria-current");
      });
    }

    const sl = slide({
      group: "learn", kicker: "Learning to play · First mission",
      title: "Hand off your first task to Copilot",
      lede: "Build a page that turns a theme into a four-line poem. One merge completes the level.",
      side: [tags("implemented", "simulated"), status, h("ol", {}, steps),
        h("p", { class: "rt-note" }, "Practice leaves your saved campaign and GitHub untouched. Reset starts a fresh attempt.")],
      towns: [t], enter: sync, extra: { tick: sync },
      notes: "Play the simulated first level. If the task dialog closes, choose Create agent task on the goal card to reopen it. Wait for Level 1 complete and the link to the Pages lesson.",
    });
    sl.el.classList.add("s-learn-first");
    return sl;
  },
});
