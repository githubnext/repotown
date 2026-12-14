window.CracktroDeck.slide({
  id: "dev-townbyte",
  build: ({ h, town, slide, tags, inventory }) => {
    const game = speed => [{ path: "main.tb", content: `speed = ${speed}
x = 0
y = 0
while 1:
    if y < 105:
        if held(RIGHT) and x + speed <= 144:
            x = x + speed
        if held(LEFT) and x >= speed:
            x = x - speed
        if x > 0 or y > 0:
            y = y + 1
    clear(15)
    rect(0, 112, 160, 1, 6)
    rect(x, 108, 16, 4, 7)
    rect(152, y, 4, 4, 1)
    if y == 105:
        number(x + 16 > 152, 78, 48, 1)
    flip()
` }];
    const config = {
      data: {
        name: "demo/catch",
        branch: { name: "main", files: game(1) },
        people: [{ id: "pm", avatar: "waypoint", label: "Waypoint", script: "idle" }],
        issues: [{ id: "drop", number: 1, title: "The paddle can’t reach the first drop", state: "open",
          body: "Hold Right from the start. The drop lands before the paddle gets there. It should be possible to catch it without moving the drop.",
          work: { domain: "ui", unplaced: true } }],
        pulls: [{ id: "faster", number: 2, title: "Double the paddle speed", branch: "faster", state: "open",
          closes: "drop", files: game(2) }],
      },
      game: { game: "town", seed: "dev-townbyte", step: 1 / 60, simulation: {
        meetings: [], developers: { pm: { role: "pm" } },
      } },
      playbooks: [{ manifest: "town.place", developers: ["pm"] }],
      view: { minimap: false },
    };
    const t = town({ title: config.data.name, config,
      hint: "Shift+Esc returns to the slides. Choose the other revision to compare." });
    const status = h("b", { role: "status" });
    function watchPlacement() {
      status.textContent = "Issue #1 · In the backlog";
      t.run(v => {
        const placed = () => {
          // Placement can arrive before the viewer has projected the new lot.
          v.sync();
          v.fitEntities(["branch", "drop", "faster"]);
          status.textContent = "Waypoint placed #1 in town";
        };
        if (v.world.plan.lots.has("drop")) placed();
        else {
          const off = v.world.on("issue:placed", () => { off(); placed(); });
        }
      });
    }
    t.resetButton.addEventListener("click", watchPlacement);
    return slide({
      group: "developers",
      kicker: "Programming the developers · TownByte",
      title: "Play the pull request before you merge",
      lede: "Can you catch the first drop? Try the same move on main and PR #2.",
      side: [
        tags("implemented", "simulated"),
        status,
        inventory(t, [
          { id: "drop", glyph: "Issue #1", name: "The paddle can’t reach the first drop", text: "Read how to reproduce the miss." },
          { id: "branch", glyph: "Baseline", name: "Town Hall · main", text: "speed = 1 pixel per frame" },
          { id: "faster", glyph: "Proposed fix", name: "PR #2 · faster", text: "speed = 2 pixels per frame" },
        ], { cols: 1, action: (v, id) => v.inspect(id) }),
        h("p", { class: "rt-note" }, "Choose ", h("b", {}, "Play"), " and hold ", h("b", {}, "Right"),
          " in each game. A miss scores 0. A catch scores 1."),
        h("p", { class: "rt-note" }, "Waypoint’s ", h("b", {}, "town.place"), " puts the issue on the map. The lesson supplies both versions of ",
          h("b", {}, "main.tb"), ". No resident wrote the fix."),
      ],
      towns: [t], enter: watchPlacement, overviewButton: t.resetButton,
      restoreOverview: () => t.run(v => v.closeInspector()),
      notes: "Open #1, then Town Hall. Choose Play and hold Right until you score 0. Shift+Esc returns to the deck. Try the same move on PR #2 for a catch. Expand main.tb in the Simulator to see the one-line change.",
    });
  },
});
