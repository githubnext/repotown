window.CracktroDeck.slide({
  id: "finale",
  css: `
    .s-finale .rt-side { gap: 32px; justify-content: center; }
    .s-finale nav { display: grid; gap: 28px; padding: 6px; }
    .s-finale nav div { display: grid; grid-template-columns: 1fr 1.25fr 1fr; gap: 12px; }
    .s-finale h3 { grid-column: 1 / -1; margin: 0; font: 700 28px/1.3 var(--sans); }
    .s-finale nav a { font-size: 19px; justify-content: center; padding: 14px 6px; }
    .s-finale nav a::after { content: "→"; color: var(--rt-green); }
    .s-finale .s-finale-limits { display: grid; gap: 18px; padding-top: 26px; border-top: 2px solid var(--rt-line); }
    .s-finale .s-finale-limits p { font-size: 23px; }
    .s-finale .rt-hint { display: flex; gap: 16px; align-items: center; padding: 10px 12px; }
  `,
  build: ({ h, town, slide, tag, data, button }) => {
    const repo = {
      name: "demo/night-train",
      people: [{ id: "ada", label: "Ada", avatar: "mona", script: "idle" }],
      pulls: data.pulls(2, i => ({
        title: ["Fix the midnight timetable", "Show accessible platforms"][i],
        checks: i ? "success" : "failure", state: "open", review: "pending", author: "copilot",
        size: 40, work: { domain: "ui" },
      })),
    };
    const variant = (label, manifest) => ({
      label,
      config: {
        data: repo,
        game: { game: "town", seed: "night-train", simulation: {
          meetings: [], developers: { ada: { skills: { ui: 85 } } },
        } },
        playbooks: [{ manifest, developers: ["ada"] }],
        view: { select: "ada", minimap: false },
      },
    });
    const t = town({
      title: repo.name,
      variants: [variant("Investigate #101", "town.triage"), variant("Review #102", "town.review")],
      hint: [
        button("Inspect Ada", null, { "data-town-step": "", onclick: () => t.run(v => v.inspect("ada")) }),
        "Check Ada’s task or last outcome. Switching playbooks restarts the same seed. Shift+Esc returns here.",
      ],
    });
    const route = (title, links) => h("div", {}, h("h3", {}, title),
      links.map(([id, label]) => h("a", { class: "rt-btn", href: `#band-${id}` }, label)));
    const finale = slide({
      group: "finale",
      kicker: "RepoTown · Your turn",
      title: "Play GitHub",
      lede: "Pick Ada’s playbook: investigate failing checks or review the PR that passed. Which change waits?",
      side: [
        h("nav", { "aria-label": "Revisit the tour" },
          route("Take another turn", [["play", "Play GitHub"], ["world", "Explore the map"], ["learn", "Try a level"]]),
          route("Change the rules", [["developers", "Write a rule"], ["automation", "Build a factory"], ["extend", "Add a widget"]]),
          route("Ask a new question", [["economy", "Trace costs"], ["communities", "Compare teams"], ["clover", "Meet Clover"]])),
        h("div", { class: "s-finale-limits" },
          h("p", {}, tag("simulated"), " These outcomes aren’t empirical evidence about real teams."),
          h("p", {}, tag("live"), " Live Clover chat requires the Copilot SDK.")),
      ],
      towns: [t],
      restoreOverview: () => t.run(v => v.closeInspector()),
      notes: "Switch Ada’s playbook in this synthetic town. Investigation reports the failure without fixing it; review targets the other pull request. Ask what still needs attention in each run. Use the links to revisit the tour.",
    });
    finale.el.classList.add("s-finale");
    return finale;
  },
});
