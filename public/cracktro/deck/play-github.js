window.CracktroDeck.slide({
  id: "play-github",
  css: `
    .s-play-github .rt-side { gap: 14px; }
    .s-play-github .rt-side > * { flex-shrink: 0; }
    .s-play-github .rt-cards { overflow: visible; }
    .s-play-github .rt-card b { font-size: 21px; }
    .s-play-github .s-pg-map { margin: 0; color: var(--rt-muted); font-size: 19px; line-height: 1.4; }
    .s-play-github .s-pg-map b { color: var(--rt-fg); font-weight: 600; }
    .s-play-github .s-pg-label { margin: 0; color: var(--rt-muted); font: 600 18px/1 var(--mono); letter-spacing: .08em; text-transform: uppercase; }
    .s-play-github .s-pg-keys { display: grid; grid-template-columns: max-content 1fr; gap: 8px 16px; margin: 0; font-size: 19px; line-height: 1.35; }
    .s-play-github .s-pg-keys dt { color: var(--rt-accent, var(--rt-green)); font: 700 19px/1.35 var(--mono); }
    .s-play-github .s-pg-keys dd { margin: 0; }
    .s-play-github .s-pg-keys kbd { font-size: 18px; }
    .s-play-github .s-pg-try { display: flex; flex-wrap: wrap; gap: 10px; }
  `,
  build: (k) => {
    const { h, town, slide, tags, inventory, button, data, kbd } = k;
    const people = [
      { id: "dev01", avatar: "mona", label: "Ada", visits: ["i1", "p1", "branch"] },
      { id: "dev02", avatar: "ducky", label: "Bo", visits: ["p2", "i2", "r1"] },
    ];
    const config = {
      data: {
        name: "demo/lighthouse",
        stars: 128,
        branch: { name: "main", status: "success" },
        issues: data.issues(3, i => ({
          title: ["Search ignores accented letters", "Add a dark theme", "Docs: explain config file"][i],
          state: "open", labels: i === 0 ? ["bug"] : ["enhancement"],
          body: ["Searching for `café` finds nothing.", "Offer a dark theme that follows the system setting.", "The README never mentions `lighthouse.json`."][i],
        })),
        pulls: data.pulls(2, i => ({
          title: ["Normalize accents before searching", "Dark theme tokens"][i],
          state: "open", checks: ["success", "running"][i], review: ["approved", "pending"][i],
          author: people[i].avatar, work: { authorId: people[i].id }, size: [80, 240][i], closes: `i${i + 1}`,
          body: ["Fold accents with `normalize(\"NFD\")` so `cafe` matches `café`.", "Adds color tokens and a theme switch."][i],
        })),
        runs: [{ id: "r1", number: 7, name: "CI", status: "running", for: "p2" }],
        people,
      },
      game: { game: "town", seed: "play-github" },
    };
    const t = town({ title: "demo/lighthouse", config,
      hint: "Drag to pan, scroll to zoom, R to rotate. Click once to select and centre, click again to inspect." });

    const items = [
      { name: "Repository → Town Hall", glyph: "⌂", text: "its icon shows default-branch CI", id: "branch" },
      { name: "Issue → zoned plot", glyph: "◇", text: "planned work, nothing built yet", id: "i1" },
      { name: "Pull request → construction", glyph: "▲", text: "lines changed set its scale", id: "p1" },
      { name: "Person → resident", glyph: "●", text: "walks to the work they touch", id: "dev01" },
    ];
    const cards = inventory(t, items);
    const buttons = [...cards.children];
    const step = () => buttons.findIndex(b => b.getAttribute("aria-pressed") === "true") + 1;
    function show(n, entering = false) {
      if (n < 0 || n > items.length) return false;
      if (n) buttons[n - 1].click();
      else {
        for (const b of buttons) b.setAttribute("aria-pressed", "false");
        if (!entering) t.run(v => { v.select(null); v.fit(); });
      }
      return true;
    }

    const tryBar = h("div", { class: "s-pg-try", role: "group", "aria-label": "Try the camera and inspector" },
      button("Rotate", "reset", { "aria-label": "Rotate the town camera right", onclick: () => t.run(v => v.rotate(1)) }),
      button("Zoom in", null, { "aria-label": "Zoom the town camera in", onclick: () => t.run(v => v.zoom(1.4)) }),
      button("Fit", null, { "aria-label": "Fit the whole town in view", onclick: () => t.run(v => v.fit()) }),
      button("Inspect", null, { class: "rt-btn rt-primary", "aria-label": "Inspect the chosen card's item in the town",
        onclick: () => t.run(v => {
          const { id } = items[Math.max(0, step() - 1)];
          v.select(id); v.focus(id); v.inspect(id);
        }) }));

    const key = (...ks) => ks.flatMap((x, i) => (i ? [" ", kbd(x)] : [kbd(x)]));
    const keys = h("dl", { class: "s-pg-keys", "aria-label": "How to play" },
      h("dt", {}, "Explore"), h("dd", {}, "drag or ", ...key("←", "→", "↑", "↓"), " to pan · scroll or ", ...key("+", "−"), " to zoom · ",
        ...key("R"), " / ", ...key("Shift"), "+", ...key("R"), " to rotate · ", ...key("0"), " fits the town"),
      h("dt", {}, "Select"), h("dd", {}, "click an item to centre it · ", ...key("[", "]"), " step through buildings · ", ...key("Esc"), " clears"),
      h("dt", {}, "Inspect"), h("dd", {}, "click the centred item again, or press ", ...key("Enter")));

    const out = slide({
      group: "play",
      kicker: "A game to play GitHub",
      title: "A repository becomes a town you can explore, select and inspect",
      lede: "Every GitHub object has a place on the map. Use ← and → to step through the cards, or pick one.",
      layout: "narrow",
      side: [
        tags("implemented", "simulated"),
        cards,
        h("p", { class: "s-pg-map" }, "Also: ", h("b", {}, "Actions run"), " → factory · ", h("b", {}, "deployment"), " → airport · ",
          h("b", {}, "release"), " → cargo boat · ", h("b", {}, "agentic workflow"), " → farm or agent factory"),
        h("p", { class: "s-pg-label" }, "How to play"),
        keys,
        tryBar,
      ],
      towns: [t],
      enter: dir => show(dir < 0 ? items.length : 0, true),
      extra: {
        stepNav: true,
        steps: () => [step(), items.length],
        onNext: () => show(step() + 1),
        onPrev: () => show(step() - 1),
        describe: n => n ? `${items[n - 1].name}: ${items[n - 1].text}.` : "The whole town is in view.",
      },
      notes: "A small synthetic town, demo/lighthouse, with three issues, two pull requests, one CI run and two residents and no playbooks, so the basic mechanics stay clear: explore the camera, select an item to centre it, then inspect it for details.",
    });
    out.el.classList.add("s-play-github");
    return out;
  },
});
