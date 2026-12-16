window.CracktroDeck.slide({
  id: "title",
  css: `
    .s-title .rt-hero-copy { gap: 0; }
    .s-title .s-title-mark { color: var(--rt-green); font: 600 22px/1 var(--mono); letter-spacing: .14em; text-transform: uppercase; margin: 0 0 22px; }
    .s-title h1 { color: var(--rt-fg); }
    .s-title .rt-sub { color: var(--rt-fg); font-weight: 500; line-height: 1.25; text-wrap: balance; }
    .s-title .s-title-pillars { list-style: none; margin: 48px 0 0; padding: 0; display: grid; gap: 14px; }
    .s-title .s-title-pillars li { display: grid; grid-template-columns: 52px 1fr; align-items: center; gap: 18px;
      padding: 14px 18px; border: 2px solid var(--rt-line); border-left: 6px solid var(--rt-green); border-radius: 12px;
      background: var(--rt-panel); font: 500 28px/1.25 var(--sans); }
    .s-title .s-title-pillars b { color: var(--rt-green); font: 700 24px/1 var(--mono); text-align: center; }
    .s-title .s-title-play { align-self: flex-start; display: inline-flex; align-items: center; gap: 18px; margin: 44px 0 0;
      padding: 22px 44px 22px 36px; border: 3px solid var(--rt-green); border-radius: 16px; background: var(--rt-green);
      color: #0d1117; font: 800 44px/1 var(--display, var(--sans)); letter-spacing: -.01em; text-decoration: none;
      box-shadow: 0 12px 32px #3fb95040; transition: box-shadow .2s, transform .2s; }
    .s-title .s-title-play:hover { box-shadow: 0 12px 32px #3fb95055; transform: translateY(-2px); }
    .s-title .s-title-play:focus-visible { outline: 5px solid var(--rt-blue); outline-offset: 5px; }
    .s-title .s-title-play span[aria-hidden] { font-size: 34px; }
    @media (prefers-reduced-motion: reduce) { .s-title .s-title-play { transition: none; } .s-title .s-title-play:hover { transform: none; } }
    @media (forced-colors: active) { .s-title .s-title-play { border-color: ButtonText; } .s-title .s-title-play:focus-visible { outline-color: Highlight; } }
    .s-title .s-title-keys { display: grid; gap: 10px; margin: 32px 0 0; color: var(--rt-muted); font: 400 21px/1.6 var(--sans); }
    .s-title .s-title-keys kbd { font-size: 18px; }
  `,
  build: (k) => {
    const { h, town, data, kbd, GAME } = k;
    const issueTitles = ["Fix flaky login test", "Dark mode contrast on badges", "Add retry to webhook sender",
      "Docs: quick start is out of date", "Crash when the repository is empty", "Speed up search indexing",
      "Keyboard trap in settings dialog", "Upgrade the YAML parser"];
    const pullTitles = ["Retry webhook deliveries", "Badge contrast tokens", "Search index batching",
      "Settings dialog focus order", "Quick start rewrite", "Empty repository guard"];
    const checks = ["success", "failure", "pending", "success", "running", "failure"];
    const reviews = ["approved", "changes", "pending", "pending", "approved", "pending"];
    const people = data.people(6, i => ({ label: ["Ada", "Bo", "Cy", "Dee", "Eli", "Fay"][i] }));
    const ids = people.map(p => p.id);
    const config = {
      data: {
        name: "demo/repotown",
        branch: { name: "main", status: "success" },
        issues: data.issues(8, i => ({ title: issueTitles[i], state: "open", labels: i % 3 === 0 ? ["bug"] : [] })),
        pulls: data.pulls(6, i => ({ title: pullTitles[i], state: "open", checks: checks[i], review: reviews[i],
          author: people[i].avatar, work: { authorId: ids[i] }, size: [40, 120, 260, 60, 520, 90][i], closes: `i${[3, 2, 6, 7, 4, 5][i]}` })),
        people,
      },
      game: { game: "town", seed: "title" },
      playbooks: [
        { manifest: "town.triage", developers: [ids[0], ids[1]] },
        { manifest: "town.review", developers: [ids[2], ids[3]] },
        { manifest: "town.code", developers: [ids[4]] },
        { manifest: "town.repair", developers: [ids[5]] },
      ],
    };
    const t = town({ title: "demo/repotown", config, minimal: true, zen: true,
      hint: "A live synthetic preview in zen mode: residents investigate, review, code and repair on their own while the camera follows each story." });

    const pillar = (glyph, text) => h("li", {}, h("b", { "aria-hidden": "true" }, glyph), h("span", {}, text));
    const copy = h("div", { class: "rt-hero-copy" },
      h("p", { class: "s-title-mark" }, "GitHub Next"),
      h("h1", {}, "RepoTown"),
      h("p", { class: "rt-sub" }, "Play GitHub"),
      h("ul", { class: "s-title-pillars", "aria-label": "What RepoTown is" },
        pillar("▶", "A game to play GitHub"),
        pillar("{ }", "A programmable software world"),
        pillar("◎", "A research environment for developer communities")),
      h("a", { class: "s-title-play", href: GAME, target: "_top" }, h("span", { "aria-hidden": "true" }, "▶"), "Play"),
      h("p", { class: "s-title-keys" },
        h("span", {}, h("b", {}, "Play"), " opens the full game. ", kbd("←"), " ", kbd("→"), " keep exploring the slides.")));
    const el = h("section", { class: "slide rt rt-hero-slide s-title" }, h("div", { class: "rt-hero" }, copy, t.el));
    return {
      group: "intro",
      el,
      notes: "What: This live, synthetic town has six residents with starter playbooks. Why: Watch them triage, review and repair work to see how repository activity becomes visible in the town; zen mode's camera follows one story at a time and names it in a caption. When: Select the green Play button to open the full game in this tab when you want to direct the work yourself.",
      enter() { t.enter(); },
      leave() { t.leave(); },
    };
  },
});
