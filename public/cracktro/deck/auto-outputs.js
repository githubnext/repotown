window.CracktroDeck.slide({
  id: "auto-outputs",
  css: `
    .s-auto-outputs .rt-side .rt-card { gap: 10px; }
    .s-auto-outputs .rt-btn:disabled { color: var(--rt-muted); cursor: default; }
    .s-auto-outputs .rt-facts { font-size: 22px; }
  `,
  build: ({ h, town, slide, tags, tag, button, facts }) => {
    const t = town({
      title: "demo/couriers · #7 Restore the station clock",
      flags: ["cityTime"],
      config: {
        data: {
          name: "demo/couriers",
          issues: [{ id: "clock", number: 7, title: "Restore the station clock" }],
          agents: [{
            id: "repair", name: "Clock repair", engine: "copilot", status: "idle", for: "clock",
            workflow: {
              on: "workflow_dispatch", tools: ["github", "edit"],
              prompt: "Label the clock issue and propose a fix.",
              outputs: ["add-labels", "create-pull-request"],
            },
          }],
        },
        game: { game: "town", seed: "couriers", economy: false },
        view: { motion: false },
      },
      hint: "The clock pauses between deliveries. Inspect the issue before and after the first courier arrives. Reset to replay.",
    });
    const readout = h("div", { role: "status", "aria-atomic": "true" });
    const pull = world => world.model.entities.find(e => e.kind === "pull" && e.closes === "clock");
    const cargo = world => world.npcs.filter(n => n.carrying?.agent === "repair");
    const inspect = target => t.run(v => {
      const id = target(v.world)?.id;
      if (id) { v.select(id); v.focus(id); v.inspect(id); }
    });
    const issueButton = button("Inspect #7", null, { onclick: () => inspect(world => world.model.byId.get("clock")) });
    const prButton = button("Inspect PR", null, { onclick: () => inspect(pull) });
    const step = button("Run factory", null, { class: "rt-btn rt-primary", onclick: () => t.run(advance) });
    function render(world) {
      const issue = world.model.byId.get("clock"), pr = pull(world), couriers = cargo(world);
      const parcel = output => couriers.find(n => n.carrying.output === output)?.id;
      const label = parcel("add-labels"), proposal = parcel("create-pull-request");
      readout.replaceChildren(facts([
        ["Factory", world.model.byId.get("repair").state],
        ["Issue #7", `${issue.state} · ${issue.labels.join(", ") || "no labels"}`],
        ["Pull request", pr ? `${pr.state} · linked to #7` : "Not created"],
        ["add-labels", label ? `${label} in transit` : issue.labels.includes("agentic-workflow") ? "Delivered" : "Waiting"],
        ["create-pull-request", proposal ? `${proposal} in transit` : pr ? "Delivered" : "Waiting"],
      ]));
      step.textContent = label ? "Deliver label" : proposal ? "Deliver PR" : pr ? "Delivered" : "Run factory";
      step.disabled = !!pr;
      prButton.disabled = !pr;
    }
    function advance(v, w) {
      v.closeInspector();
      const { world } = v;
      const count = cargo(world).length;
      const tick = game => w.RepoTown.advanceTime("town", { game });
      if (!count) {
        world.dispatch("repair");
        tick(world.game.step);
        const { until } = world.workflowStatus("repair");
        tick(until - world.time + 0.8); // Pause halfway through the first courier’s trip.
      } else {
        // Stop on the first tick that changes the cargo count, before any adoption decision.
        for (let i = 0; i < 60 && cargo(world).length === count; i++) tick(world.game.step);
        const id = pull(world)?.id ?? "clock";
        v.select(id);
        v.focus(id);
      }
      render(world);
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
      kicker: "Programming automation · Safe outputs",
      title: "Follow two couriers from one factory run",
      lede: "The run finishes before the issue gets its label. A second courier brings the pull request.",
      towns: [t],
      stateButtons: () => [issueButton, prButton],
      enter() { prButton.disabled = true; },
      restoreOverview: () => t.run(v => v.closeInspector()),
      side: [
        tags("implemented", "simulated"),
        h("div", { class: "rt-seg" }, step, issueButton, prButton),
        readout,
        h("div", { class: "rt-card" }, h("b", {}, "What changes in town"),
          "Open or close an issue or PR, add or remove the agentic-workflow label, trigger a comment event or queue work (town only)."),
        h("div", { class: "rt-card" }, h("div", {}, tag("gap")),
          h("p", {}, "Couriers can carry issue edits, assignments, reviewer requests, review comments and branch pushes without changing the target."),
          h("p", {}, "Discussions, scanning alerts, uploads, missing-tool and noop export without a delivery.")),
      ],
      notes: "Run the synthetic Clock repair factory. Pause with both couriers on the road, then deliver the label and inspect issue #7. Deliver the pull request and inspect its link to the still-open issue. Outputs are simulated, not GitHub writes.",
    });
    out.el.classList.add("s-auto-outputs");
    return out;
  },
});
