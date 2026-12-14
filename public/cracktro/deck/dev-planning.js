window.CracktroDeck.slide({
  id: "dev-planning",
  build: ({ h, town, slide, tags, button }) => {
    const config = {
      data: {
        name: "demo/planning",
        branch: { name: "main", status: "success" },
        issues: [{ id: "search", number: 1, title: "Search by label", state: "open", work: { domain: "api", unplaced: true } }],
        people: [
          { id: "pm", avatar: "waypoint", label: "Waypoint", script: "idle" },
          { id: "dev", avatar: "ducky", label: "Ducky", script: "idle" },
        ],
      },
      game: { game: "town", seed: "dev-planning", simulation: {
        meetings: [], developers: { pm: { role: "pm" }, dev: { skills: { api: 90 } } },
      } },
      playbooks: [{ manifest: "town.place", developers: ["pm"] }],
      view: { minimap: false, motion: false },
    };
    // The kit calls onVariant just before unloading the previous viewer.
    const t = town({ title: "demo/planning", minimal: true, flags: ["cityTime"], config, onVariant: () => queueMicrotask(start) });
    const lot = h("b"), owner = h("b"), claim = h("b");
    const step = button("Advance Waypoint", null, { class: "rt-btn rt-primary", onclick: () => t.run((v, w) => {
      const { plan, playbooks } = v.world;
      if (plan.lots.has("search")) {
        playbooks.enable(w.RepoTown.playbooks.find(book => book.id === "town.code"), ["dev"]);
      }
      w.RepoTown.advanceTime("town", { game: 1 });
      read(v);
    }) });

    function read(v) {
      const { world } = v;
      const issue = world.resolve("search"), placed = world.plan.lots.has(issue.id);
      const work = world.playbooks.currentWork("dev");
      const coding = work?.action === "code" && work.target === issue.id;
      lot.textContent = placed ? "Placed in town" : "Backlog only";
      owner.textContent = issue.work.assigneeId || issue.assignee || "None";
      claim.textContent = coding ? `Ducky · ${work.phase}` : "None";
      step.textContent = coding ? "Ducky claimed #1" : placed ? "Enable Ducky’s code playbook and advance" : "Advance Waypoint";
      step.disabled = coding;
      v.fitEntities(["branch", "pm", "dev", ...(placed ? [issue.id] : [])].filter(id => v.locate(id)));
    }
    function start() {
      step.disabled = true;
      lot.textContent = owner.textContent = claim.textContent = "…";
      step.textContent = "Advance Waypoint";
      t.run(read);
    }

    return slide({
      group: "developers",
      kicker: "Programming the developers · program managers",
      title: "Waypoint puts backlog issues on the map",
      lede: "Advance the paused town to place #1. Then let Ducky choose work without assigning the issue.",
      side: [
        tags("implemented", "simulated"),
        h("div", { class: "rt-card", role: "status" },
          h("b", {}, "#1 · Search by label"),
          h("p", {}, "Location: ", lot), h("p", {}, "Assignee: ", owner), h("p", {}, "Coding claim: ", claim)),
        step, button("Reset", "reset", { onclick: () => t.show(0) }),
        h("p", { class: "rt-note" }, "A program manager can create one issue or an epic with two children. Each starts in the backlog without a lot."),
        h("p", { class: "rt-note" }, h("b", {}, "town.place"), " adds a lot. Enable ", h("b", {}, "town.assign"),
          " separately to pick a qualified developer instead of letting one volunteer."),
      ],
      towns: [t], enter: start,
      notes: "Waypoint has town.place. Advance to see the issue appear with no assignee or coding claim. Enable town.code for Ducky and advance again. Ducky claims the issue without becoming its assignee.",
    });
  },
});
