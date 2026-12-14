window.CracktroDeck.slide({
  id: "dev-coding",
  css: `
    .s-dev-coding .rt-card { gap: 14px; font-size: 24px; }
    .s-dev-coding .rt-path { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .s-dev-coding [aria-current="step"] { border-bottom: 3px solid var(--rt-green); font-weight: 700; }
  `,
  build: ({ h, town, slide, tags, button }) => {
    const config = {
      data: {
        // The repository name participates in the seeded file outcomes.
        name: "sample/playbooks",
        branch: { name: "main", status: "success" },
        people: [{ id: "ducky", avatar: "ducky", label: "Ducky", script: "idle" }],
        issues: [{ id: "x", number: 1, title: "Search by label", state: "open", work: { regions: [..."abcdefgh"] } }],
      },
      game: { game: "town", seed: "playbooks", step: 1 / 72, simulation: {
        setupMinutes: 0, manualMinutes: 2, meetings: [], focusPercent: 0, flakePercent: 0,
        developers: { ducky: { localChecks: "both" } },
      } },
      playbooks: [{ developers: ["ducky"], manifest: {
        version: 1, id: "town.code", contributes: [
          { id: "open", point: "simulation.queries", query: { kind: "issue", state: "open" } },
          { id: "code", point: "simulation.rules", rule: {
            action: { id: "code", targets: "open" }, priority: 7, cooldownMinutes: 0,
            model: { version: 1, preferenceOffset: [[-1, 50], [1, 50]],
              startDelayMinutes: [[0, 50], [1, 50]], workMinutes: [[2, 50], [3, 50]] },
          } },
        ],
      } }],
      view: { minimap: false, motion: false },
    };
    const t = town({ title: config.data.name, flags: ["cityTime"], config, onVariant: () => queueMicrotask(start) });
    const path = h("div", { class: "rt-path" }), status = h("b", { role: "status" });
    const step = button("Start coding", null, { class: "rt-btn rt-primary", onclick: () => t.run(advance) });
    const labels = { edit: "Edit", build: "Build", test: "Test", debug: "Debug", use: "Use" };
    function fit(v, pr) {
      v.fitEntities(["branch", "ducky", "x", pr?.id].filter(id => id && v.locate(id)));
    }
    function advance(v, w) {
      const { world } = v, board = world.playbooks;
      const phase = () => board.currentWork("ducky")?.phase;
      const before = phase();
      // Skip the commute, but stop on the first tick of each local action.
      for (let i = 0; i < 120; i++) {
        w.RepoTown.advanceTime("town", { game: world.game.step });
        const next = phase();
        const pr = world.model.entities.find(e => e.kind === "pull" && e.closes === "x");
        if (!pr && (!labels[next] || next === before)) continue;
        const label = pr ? "Submitted" : labels[next];
        if (path.lastElementChild) {
          path.lastElementChild.removeAttribute("aria-current");
          path.append("→");
        }
        path.append(h("span", { "aria-current": "step" }, label));
        const failure = board.status("ducky").doing?.failure;
        status.textContent = pr ? "Submitted · Local work ended" : failure
          ? `Debug · ${labels[failure.check]} failed on ${failure.path}` : `Ducky · ${label}`;
        step.textContent = pr ? "Submitted" : "Next action";
        step.disabled = !!pr;
        fit(v, pr);
        return;
      }
      status.textContent = "No new action in 120 ticks. Reset to try again.";
      step.disabled = true;
    }
    function start() {
      path.replaceChildren();
      status.textContent = "Ducky · Ready for #1";
      step.textContent = "Start coding";
      step.disabled = true;
      t.run(v => { fit(v); step.disabled = false; });
    }
    const sl = slide({
      group: "developers",
      kicker: "Programming the developers · local actions",
      title: "Ducky gets one retry before submission",
      lede: "Step through issue #1. Watch which check fails and where Ducky resumes after debugging.",
      side: [
        tags("implemented", "simulated"),
        h("div", { class: "rt-card" }, status, path),
        h("div", { class: "rt-path" }, step, button("Reset", "reset", { onclick: () => t.show(0) })),
        h("p", { class: "rt-note" }, h("b", {}, "Edit → Build → Test → Use"), ". Ducky’s localChecks setting is both: automated tests, then manual use. Pick test or use to run just one."),
        h("p", { class: "rt-note" }, h("b", {}, "First failure → Debug → Edit → Build"), ". A second failure submits the files as they are."),
        h("p", { class: "rt-note" }, "Submission ends local work. CI, review and merge happen separately."),
      ],
      towns: [t], enter: start,
      notes: "Step until Test fails. Ducky debugs one file, edits it and rebuilds before testing again. After manual use, point out the new PR. Submission is not a merge.",
    });
    sl.el.classList.add("s-dev-coding");
    return sl;
  },
});
