window.CracktroDeck.slide({
  id: "auto-chains",
  css: `
    .s-auto-chains .rt-btn:disabled { color: var(--rt-muted); cursor: default; }
    .s-auto-chains .rt-side { gap: 14px; }
    .s-auto-chains .rt-card { gap: 8px; }
    .s-auto-chains .rt-seg { gap: 10px; }
  `,
  build: ({ h, town, slide, tags, button, facts }) => {
    const t = town({
      title: "demo/wayfinding · #8 Fix the station signs",
      flags: ["cityTime"],
      config: {
        data: {
          name: "demo/wayfinding",
          issues: [{ id: "signs", number: 8, title: "Fix the station signs" }],
          agents: [
            { id: "intake", name: "Intake", engine: "copilot", dispatchRole: "orchestrator", for: "signs",
              workflow: { on: "workflow_dispatch", tools: ["github"], outputs: ["enqueue"] } },
            { id: "repair", name: "Sign repair", engine: "copilot", dispatchRole: "worker",
              workflow: { on: "workflow_dispatch", tools: ["github", "edit"], outputs: ["create-pull-request"] } },
          ],
          flows: [{ from: "intake", to: "repair", label: "dispatch-workflow", active: false }],
          queues: [{ id: "orders", name: "Work orders", agent: "repair", items: [] }],
        },
        game: { game: "town", seed: "wayfinding", economy: false },
        view: { select: "intake", focus: "intake", motion: false },
      },
      hint: "Select either factory to see the arrow again. The clock pauses between actions. Reset to try the other load.",
    });
    const status = h("div", { role: "status", "aria-atomic": "true" });
    const pool = world => world.model.byId.get("orders");
    const pulls = world => world.model.entities.filter(e => e.kind === "pull" && e.closes === "signs");
    const worker = world => world.workflowStatus("repair");
    const act = fn => () => t.run((v, w) => {
      v.closeInspector();
      const target = fn(v.world, game => w.RepoTown.advanceTime("town", { game }));
      if (target) { v.select(target); v.focus(target); }
      render(v.world);
    });
    const intake = n => act((world, tick) => {
      for (let i = 0; i < n; i++) {
        if (!world.dispatch("intake", "orders")) break;
        tick(6); // One Intake run and its courier's trip to the pallet.
      }
      return "orders";
    });
    const run = button("Run Intake", "play", { onclick: intake(1) });
    const burst = button("Run Intake ×7", null, { onclick: intake(7) });
    const dispatch = button("Dispatch crate", null, { onclick: act((world, tick) => {
      for (const item of pool(world).items) {
        if (!world.dispatchWork("orders", item.id)) break;
        tick(world.game.step);
      }
      return "repair";
    }) });
    const finish = button("Finish one run", null, { onclick: act((world, tick) => {
      if (!worker(world).running) tick(world.game.step);
      const { until } = worker(world);
      if (until) tick(until - world.time + 2); // Include delivery of the pull request.
      return pulls(world).at(-1)?.id;
    }) });
    const inspect = button("Inspect PR", null, { onclick: () => t.run(v => {
      const pr = pulls(v.world).at(-1);
      if (pr) v.inspect(pr.id);
    }) });

    function render(world) {
      const { running, queued } = worker(world), count = pool(world).count, results = pulls(world);
      run.disabled = burst.disabled = !!(count || running || queued);
      dispatch.disabled = !count || queued === 3;
      dispatch.textContent = count > 1 ? "Dispatch crates" : "Dispatch crate";
      finish.disabled = !running && !queued;
      inspect.disabled = !results.length;
      status.replaceChildren(facts([
        ["Intake", world.model.byId.get("intake").state],
        ["Work orders", `${count} waiting on the pallet`],
        ["Sign repair", `${running ? "Running" : "Idle"} · ${queued} of 3 queued`],
        ["Pull requests", `${results.length} linked to #8`],
      ]));
    }
    t.el.addEventListener("load", event => {
      const frame = event.target.contentWindow;
      if (!frame || frame !== t.win() || frame.location.href === "about:blank") return;
      t.run(v => {
        if (v !== frame.town?.viewer) return;
        render(v.world);
      });
    }, true);
    const out = slide({
      group: "automation",
      kicker: "Programming automation · Production chains",
      title: "Dispatch a crate to start the worker",
      lede: "The arrow shows which worker Intake can reach. It doesn’t start a run.",
      towns: [t],
      stateButtons: () => [inspect],
      enter() { inspect.disabled = true; },
      restoreOverview: () => t.run(v => v.closeInspector()),
      side: [
        tags("implemented", "simulated"),
        h("div", { class: "rt-card" },
          h("b", {}, "1 · Run the orchestrator"),
          "Intake’s town-only enqueue output delivers a crate for issue #8 to the Work orders queue.",
          h("div", { class: "rt-seg" }, run, burst)),
        h("div", { class: "rt-card" },
          h("b", {}, "2 · Hand off to Sign repair"),
          "Dispatch starts the worker. Finish a run to get a PR.",
          h("div", { class: "rt-seg" }, dispatch, finish, inspect)),
        status,
        h("div", { class: "rt-card" },
          h("b", {}, "Try seven copies of the same order"),
          "The pallet shows up to six crates. The worker runs one job and queues three. Extras stay on the pallet."),
      ],
      notes: "Select Intake to see the capability arrow in this synthetic town. Run Intake, dispatch its crate, finish a run and inspect the simulated pull request. Reset and repeat with seven copies. Compare the six visible crates with seven waiting, then dispatch and find three still on the pallet.",
    });
    out.el.classList.add("s-auto-chains");
    return out;
  },
});
