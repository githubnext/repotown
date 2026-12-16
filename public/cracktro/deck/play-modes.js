window.CracktroDeck.slide({
  id: "play-modes",
  css: `
    .s-play-modes .s-pm-stage { display: grid; grid-template-columns: minmax(0, 1.8fr) minmax(0, 1fr); gap: 28px; min-height: 0; min-width: 0; }
    .s-play-modes .s-pm-modes { display: flex; flex-direction: column; gap: 10px; min-height: 0; }
    .s-play-modes table { width: 100%; border-collapse: collapse; font: 400 18px/1.3 var(--sans); color: var(--rt-fg); }
    .s-play-modes th, .s-play-modes td { padding: 3px 10px; text-align: left; vertical-align: top; border-bottom: 2px solid var(--rt-line); }
    .s-play-modes thead th { color: var(--rt-muted); font: 600 18px/1.2 var(--mono); letter-spacing: .04em; text-transform: uppercase; }
    .s-play-modes tbody th { font-weight: 700; width: 25%; }
    .s-play-modes tbody th .rt-tag { margin-top: 2px; }
    .s-play-modes td { color: var(--rt-muted); }
    .s-play-modes code { font: 500 18px/1.2 var(--mono); color: var(--rt-fg); }
    .s-play-modes tr.s-pm-band th { padding-top: 12px; color: var(--rt-fg); font: 700 18px/1.2 var(--mono); letter-spacing: .06em; text-transform: uppercase; border-bottom: 0; }
    .s-play-modes tr.s-pm-on th:first-child { box-shadow: inset 6px 0 0 var(--rt-accent, var(--rt-green)); }
    .s-play-modes tr.s-pm-on th:first-child::before { content: "▶ "; color: var(--rt-accent, var(--rt-green)); font: 700 18px/1 var(--mono); }
    .s-play-modes tr.s-pm-on td { color: var(--rt-fg); }
  `,
  build: (k) => {
    const { h, town, slide, tag } = k;
    const harbor = {
      data: {
        name: "demo/harbor",
        branch: { name: "main", status: "failure" },
        issues: [
          { id: "i1", number: 3, title: "Tide table shows yesterday", state: "open", labels: ["bug"] },
          { id: "i2", number: 4, title: "Add a ferry timetable page", state: "open", labels: ["enhancement"] },
        ],
        pulls: [{ id: "p1", number: 5, title: "Use the harbor's time zone", state: "open", checks: "failure", review: "pending",
          author: "ducky", closes: "i1", size: 60 }],
        runs: [{ id: "r1", number: 12, name: "CI", status: "failure", for: "p1" }],
        people: [
          { id: "dev01", avatar: "mona", label: "Ada", visits: ["p1", "i2"] },
          { id: "dev02", avatar: "ducky", label: "Bo", visits: ["i1", "r1"] },
        ],
      },
      game: { game: "town", seed: "play-modes" },
      view: { select: "p1" },
    };
    const VARIANTS = [
      { label: "Level 1", level: "poem-generator" },
      { label: "Creative", flags: ["creative"] },
      { label: "?config= town", config: harbor },
      { label: "Zen", zen: true },
    ];
    const ROW_OF = [0, 1, 1, 2];
    const t = town({ title: "Simulated play", variants: VARIANTS,
      hint: "Four simulated starts; none talk to GitHub. Choose a start above, or Play to take control (Zen only watches).",
      onVariant: i => mark(i) });

    const c = x => h("code", {}, x);
    const mode = (name, kind) => [name, h("br"), tag(kind)];
    const band = text => h("tr", { class: "s-pm-band" }, h("th", { scope: "colgroup", colspan: "5" }, text));
    const row = cells => h("tr", {}, cells.map((x, i) => i ? h("td", {}, x) : h("th", { scope: "row" }, x)));
    const simRows = [
      row([mode("Levels", "simulated"), ["Fictional ", c("octo/poem-generator")], "Follow Mona's goal: assign to Copilot, then review and merge",
        "Nothing on GitHub. Progress stays in this browser", "None"]),
      row([mode(["Creative or ", c("?config=")], "simulated"), "Bundled sample, or your synthetic repo JSON in the URL",
        "Build, file issues, run playbooks, edit workflows", "Nothing on GitHub", "None"]),
      row([mode(["Zen ", c("?zen")], "simulated"), ["A seeded random town, or any ", c("?config="), " town"],
        "Watch a camera follow each issue to merge", "Nothing. Zen towns are never saved", "None"]),
    ];
    const table = h("table", { "aria-label": "Ways to play RepoTown" },
      h("thead", {}, h("tr", {}, ["Mode", "Data", "You can", "What changes", "Sign-in"].map(x => h("th", { scope: "col" }, x)))),
      h("tbody", {},
        band("In this deck: one player, simulated"),
        simRows,
        band("Live modes: not in this static deck"),
        row([mode("Public repo", "live"), "Anonymous, read-only GitHub API (picker or islands)", "Explore it, place lots, sail between towns",
          "Nothing on GitHub. Lots saved in this browser", "None"]),
        row([mode(["For real ", c("--city-write")], "live"), "Your repo now, through the server's gh", "Star, file, edit, comment, merge, run, propose workflow edits",
          "Only the actions you choose; the first one asks “It's for real!”", "Server's gh account"]),
        row([mode(["Shared ", c("--multiplayer")], "live"), "One synthetic city on the server, up to 16 browsers", "Everyone pans, selects and builds",
          "Server memory only; resets on restart", "Join-link token"]),
        row([mode(["Room ", c("--room")], "live"), "Presenter's city, up to 500 phones", "Phones steer a temporary actor",
          "No ordinary GitHub writes; cloud tasks are presenter-only", "Self-declared login + join code"]),
        row([mode("Hosted sign-in", "live"), "Server-hosted simulation", "Play behind GitHub App sign-in",
          "No live writes, no private repos", "GitHub App OAuth + allowlist"]),
      ));
    function mark(i) {
      simRows.forEach((r, n) => r.classList.toggle("s-pm-on", n === ROW_OF[i]));
      t.el.querySelector(".rt-name").textContent = ["Level 1: octo/poem-generator", "Creative: octo-org/hello-city", "?config=: demo/harbor", "Zen: seeded random town"][i];
    }
    mark(0);

    const stage = h("div", { class: "s-pm-stage" }, h("div", { class: "s-pm-modes" }, table), t.el);
    const sl = slide({
      group: "play",
      kicker: "Ways to play",
      title: "Simulated towns never touch GitHub; real repos and shared play are opt-in",
      lede: "Play alone in a simulated town. A server adds real repos, friends or an audience.",
      layout: "wide",
      towns: [t],
      stage,
      notes: "Every town here is simulated with synthetic or fictional data: a level, Creative's bundled sample, a ?config= repo and a zen town that only watches. Live modes are listed, not shown.",
      extra: {
        reading: {
          blocks: [
            { type: "text", text: "The deck shows four simulated starts: Level 1, Creative, a synthetic ?config= town and a read-only zen town. None change GitHub." },
            { type: "table", caption: "Ways to play RepoTown", columns: ["Mode", "Data", "You can", "What changes", "Sign-in"], rows: [
              ["Levels (simulated)", "Fictional octo/poem-generator", "Follow Mona's goal: assign to Copilot, review, merge", "Nothing on GitHub; progress stays in the browser", "None"],
              ["Creative or ?config= (simulated)", "Bundled sample or synthetic repo JSON in the URL", "Build, file issues, run playbooks, edit workflows", "Nothing on GitHub", "None"],
              ["Zen ?zen (simulated)", "A seeded random town, or any ?config= town", "Watch a camera follow each issue to merge", "Nothing; zen towns are never saved", "None"],
              ["Public repo (live)", "Anonymous read-only GitHub API", "Explore, place lots, sail between towns", "Nothing on GitHub; lots saved in the browser", "None"],
              ["For real --city-write (live)", "The repository now, through the server's gh", "Star, file, edit, comment, merge, run, propose workflow edits", "Only chosen actions; the first asks for confirmation", "Server's gh account"],
              ["Shared --multiplayer (live)", "One synthetic city on the server, up to 16 browsers", "Everyone pans, selects and builds", "Server memory only", "Join-link token"],
              ["Room --room (live)", "Presenter's city, up to 500 phones", "Phones steer a temporary actor", "No ordinary GitHub writes; cloud tasks presenter-only", "Self-declared login and join code"],
              ["Hosted sign-in (live)", "Server-hosted simulation", "Play behind GitHub App sign-in", "No live writes, no private repositories", "GitHub App OAuth and allowlist"],
            ] },
          ],
        },
      },
    });
    sl.el.classList.add("s-play-modes");
    return sl;
  },
});
