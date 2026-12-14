window.CracktroDeck.slide({
  id: "auto-factory",
  build: ({ h, town, slide, tags, inventory, table }) => {
    const pull = { id: "search", number: 18, title: "Add a keyboard shortcut for search", checks: "success" };
    const checks = {
      id: "checks", name: "Shortcut checks", number: 42, status: "success", for: pull.id,
      workflow: {
        on: ["pull_request", "workflow_dispatch"], runsOn: "ubuntu-latest",
        jobs: ["lint", { id: "test", needs: ["lint"] }],
        permissions: ["contents:read"], timeoutMinutes: 10,
      },
    };
    const review = {
      id: "review", name: "Keyboard review", engine: "copilot", status: "idle", for: pull.id,
      workflow: {
        on: "pull_request", prompt: "Check for shortcut conflicts. Comment with a keyboard test for the reviewer.",
        tools: ["github", "repo-memory"], outputs: ["add-comment"], memoryBranch: "memory/shortcuts",
        permissions: ["pull-requests", "contents"], timeoutMinutes: 5,
      },
    };
    const t = town({
      title: "demo/shortcuts · Pull request #18",
      config: {
        data: { name: "demo/shortcuts", pulls: [pull], runs: [checks], agents: [review] },
        game: { game: "town", seed: "shortcuts" },
        view: { motion: false },
      },
      hint: "Pick a factory card to centre it, then click the building to inspect its workflow.",
    });
    return slide({
      group: "automation",
      kicker: "Programming automation",
      title: "Compare two factories on the same pull request",
      lede: "Actions jobs follow fixed steps. An agentic workflow gives Copilot a goal and limits what it can do.",
      layout: "narrow",
      towns: [t],
      enter: () => t.run(v => v.zoom(1.5)),
      side: [
        tags("implemented", "simulated"),
        inventory(t, [
          { id: checks.id, name: checks.name, glyph: "GitHub Actions", text: "Run lint and tests." },
          { id: review.id, name: review.name, glyph: "Agentic workflow", text: "Look for shortcut conflicts." },
        ]),
        table(["Factory", "GitHub Actions", "Agentic workflow"], [
          ["Input", "Code in PR #18", "PR #18 and a review prompt"],
          ["Runner / engine", "Ubuntu", "Copilot"],
          ["Tools", "Node.js and npm", "GitHub and repo memory"],
          ["Output", "Pass or fail", "A PR comment"],
          ["Read access", "Contents", "PRs and contents"],
          ["Timeout", "10 min per job", "5 min per run"],
          ["Dependencies", "Test needs Lint to pass.", "Repo memory uses the memory/shortcuts branch."],
        ]),
      ],
      notes: "Synthetic pull request #18 adds a search shortcut. Select each factory to compare the Actions job dependency with the agent’s use of a repo-memory branch. Runs are simulated: the check starts green and the idle agent’s comment is an allowed output, not a posted review.",
    });
  },
});
