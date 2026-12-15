window.CracktroDeck.slide({
  id: "com-recipes",
  css: `
    .s-com-recipes .rt-side { gap: 12px; font-size: 22px; }
    .s-com-recipes .rt-side .rt-note { font-size: 20px; }
    .s-com-recipes .rt-table { margin: 10px 0; }
    .s-com-recipes .rt-table :is(th, td) { padding: 5px 8px; }
    .s-com-recipes .rt-table tbody th { font: 500 21px/1.4 var(--sans); text-transform: none; letter-spacing: normal; color: var(--rt-fg); }
    .s-com-recipes .rt-table :is(th, td):not(:first-child) { text-align: right; font-variant-numeric: tabular-nums; }
    .s-com-recipes .rt-table td:nth-child(2) { color: var(--rt-accent); font-weight: 700; }
  `,
  build: ({ h, town, slide, tags, table }) => {
    const workforce = { seed: 42, size: 250, repos: 20, affinity: 75, experience: 50, workload: 2 };
    const rush = { seed: 42, size: 16, repos: 2, affinity: 50, experience: 75,
      profile: { issues: 4, pulls: 10, reviewers: 3 } };
    const maps = town({
      title: "Synthetic maps",
      slideControls: true,
      variants: [
        ...[1, 9, 17].map(first => ({
          label: `Repos ${first}–${Math.min(first + 7, workforce.repos)}`,
          config: { world: workforce }, flags: [`repo=${first}`],
        })),
        { label: "Review rush", config: { world: rush } },
      ],
      hint: "Click or Tab into the town. Q / E switches islands · G opens the map · Shift+Esc returns to the map choices.",
    });
    const census = h("div", { "aria-live": "polite", "aria-atomic": "true" });
    let lastBoard, revision;
    function inspect() {
      const frame = maps.win(), world = frame?.town?.viewer?.world, board = world?.playbooks;
      if (lastBoard === board && revision === board?.catalogVersion) return;
      lastBoard = board;
      revision = board?.catalogVersion;
      if (!board) {
        census.textContent = "Opening the map…";
        return;
      }
      // Read the current link too: Random town can open another recipe inside the frame.
      const config = JSON.parse(new URLSearchParams(frame.location.search).get("config"));
      if (!config?.world) {
        census.textContent = "Choose a map above to inspect a generated community.";
        return;
      }
      const { seed, size, repos, affinity, experience, workload, profile } = config.world;
      const delegates = Math.round(size * affinity / 100);
      const roster = board.roster(), people = world.game.simulation.developers;
      const managers = roster.filter(id => people[id]?.role === "pm").length;
      const base = Math.floor(size / repos), extra = size % repos;
      const totalManagers = (repos - extra) * Math.ceil(base / 6) + extra * Math.ceil((base + 1) / 6);
      const books = new Map(board.entries().filter(b => b.enabled).map(b => [b.manifest.id, b.developers]));
      const assigned = name => books.get(`town.${name}`) ?? [];
      const experienced = assigned("delegate").filter(({ id }) => people[id]?.proficiency === "experienced");
      const start = profile
        ? `Profile: ${profile.issues} issues, ${profile.pulls} PRs and ${profile.reviewers} reviewers per repo.`
        : `Workload: ${workload} issues per developer.`;
      census.replaceChildren(
        h("p", {}, h("b", {}, `Seed ${seed} · ${repos} repos`), ` · ${affinity}% of developers delegate to Copilot. ${experience}% of those start experienced. `, start),
        table(["Roster & roles", `Repo ${world.model.name.split("-").at(-1)}`, "Recipe start"], [
          ["Developers", roster.length - managers, size],
          ["Waypoint PMs", managers, totalManagers],
          ["Delegate to Copilot", assigned("delegate").length, delegates],
          ["Experienced delegates", experienced.length, Math.round(delegates * experience / 100)],
          ["Code manually", assigned("code").length, size - delegates],
          ["Review", assigned("review").length, profile ? profile.reviewers * repos : size],
        ]),
        h("p", { class: "rt-note" }, "Waypoint PMs place backlog issues before coding starts. Developer playbooks can overlap."),
      );
    }
    const result = slide({
      group: "communities", kicker: "Town recipes",
      title: "Split 250 developers across 20 repositories",
      lede: "Only the active island runs. Explore up to eight per map, then try Review rush.",
      side: [
        tags("implemented", "simulated"), census,
        h("p", {}, h("b", {}, "Both recipes are synthetic."), " Outside this demo, a read-only GitHub scan can estimate a recipe."),
        h("p", { class: "rt-note" }, "Copilot’s share of PRs suggests delegation. Repeat PR authors suggest experience, not proven skill."),
      ],
      towns: [maps],
      enter() { census.textContent = "Opening the map…"; },
      leave() { lastBoard = undefined; revision = undefined; },
      extra: { tick: inspect },
      notes: "Synthetic practice only. Switch from repos 1–8 to 9–16 and 17–20, then click or Tab into the town and use E to inspect each island. Read the active board against whole-recipe starting totals, not simultaneous activity. Review rush is a separate built-in profile, not a controlled comparison. Outside the deck an authenticated, read-only scan pools recent GitHub activity into numeric estimates, not identities or verified skill measurements.",
    });
    result.el.classList.add("s-com-recipes");
    return result;
  },
});
