window.CracktroDeck.slide({
  id: "dev-assign",
  css: `
    .rt.rt-narrow.s-dev-assign .rt-body { grid-template-columns: 760px 1fr; }
    .s-dev-assign .rt-side { gap: 10px; min-height: 0; }
    .s-dev-assign [hidden] { display: none !important; }
    .s-dev-assign .s-da-tabs, .s-dev-assign .s-da-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-dev-assign .s-da-tabs .rt-btn, .s-dev-assign .s-da-row .rt-btn { padding: 5px 12px; }
    .s-dev-assign .s-da-tabs .rt-btn[aria-pressed="true"] { color: #0d1117; }
    .s-dev-assign .s-da-pane { display: grid; gap: 10px; align-content: start; min-height: 0; }
    .s-dev-assign .s-da-h { margin: 2px 0 0; color: var(--rt-muted); font: 600 18px/1.3 var(--mono); }
    .s-dev-assign .s-da-clock { margin: 0; color: var(--rt-fg); font: 600 18px/1.3 var(--mono); }
    .s-dev-assign .s-da-stats { margin: 0; display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
    .s-dev-assign .s-da-stats div { border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); padding: 6px 10px; }
    .s-dev-assign .s-da-stats dt { color: var(--rt-muted); font: 600 18px/1.2 var(--sans); }
    .s-dev-assign .s-da-stats dd { margin: 0; color: var(--rt-fg); font: 700 30px/1.2 var(--mono); }
    .s-dev-assign .s-da-log { margin: 0; padding: 6px 12px; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel);
      color: var(--rt-fg); font: 500 18px/1.35 var(--mono); min-height: 4.2em; overflow-wrap: anywhere; }
    .s-dev-assign .rt-code { font-size: 18px; line-height: 1.3; margin: 0; padding: 8px 12px; }
    .s-dev-assign .s-da-board { max-height: 300px; overflow: auto; }
    .s-dev-assign .s-da-book { max-height: 330px; overflow: auto; }
    .s-dev-assign .s-da-note { margin: 0; color: var(--rt-muted); font: 400 18px/1.35 var(--sans); }
    .s-dev-assign .s-da-note b, .s-dev-assign .s-da-note code { color: var(--rt-fg); }
    .s-dev-assign .s-da-note code { font: 500 18px/1.2 var(--mono); }
    .s-dev-assign .s-da-note .rt-tag { vertical-align: middle; }
  `,
  build: (k) => {
    const { h, town, slide, tags, tag, button, json } = k;

    const issue = (n, title, domain) => ({ id: `i${n}`, number: n, title, state: "open", labels: ["enhancement"], work: { domain } });
    const data = {
      name: "demo/assign",
      branch: { name: "main", status: "success" },
      issues: [
        issue(1, "Add a dark theme", "ui"),
        issue(2, "Paginate the users API", "api"),
        issue(3, "Show build time in the footer", "ui"),
        issue(4, "Export orders as CSV", "api"),
      ],
      pulls: [
        { id: "p1", number: 11, title: "Cache search results", state: "open", checks: "success", review: "pending", author: "copilot", size: 60,
          work: { domain: "ui", head: "h1" } },
        { id: "p2", number: 12, title: "Rate-limit the login API", state: "open", checks: "success", review: "pending", author: "copilot", size: 90,
          work: { domain: "api", head: "h2" } },
      ],
      people: [
        { id: "mona", avatar: "mona", label: "Mona", script: "idle" },
        { id: "ducky", avatar: "ducky", label: "Ducky", script: "idle" },
      ],
    };
    const game = { game: "town", seed: "dev-assign", simulation: { meetings: [], requiredReviewers: 1, developers: {
      mona: { skills: { ui: 85, api: 80 }, team: "web" },
      ducky: { skills: { ui: 80, api: 75 }, team: "web" },
    } } };
    const review = { manifest: "town.review", developers: ["mona"] }, codes = { manifest: "town.code", developers: ["ducky"] };
    const seeds = [[], [review], [codes], [review, codes]];
    const variant = (label, playbooks) => ({ label, flags: ["cityTime"],
      config: { data, game, ...(playbooks.length && { playbooks }), view: { sound: false, minimap: false } } });
    const t = town({
      title: "demo/assign",
      variants: [variant("No playbook", seeds[0]), variant("Mona reviews", seeds[1]), variant("Ducky codes", seeds[2]), variant("Both", seeds[3])],
      hint: "Same data and seed in every variant; only config.playbooks differs. Clock paused at Monday 09:00; Play runs it.",
      onPlay: on => {
        clearInterval(running); running = 0;
        if (on) running = setInterval(() => advance(TICK, false), 100);
        read();
      },
      onVariant: i => { seedPre.replaceChildren(...json(seeds[i]).childNodes); log("Reloaded with the seeded assignments. The clock is paused.", true); },
    });

    const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const DAY = 20; // game seconds per simulated day
    const TICK = 0.025; // days per 100 ms while playing: one simulated day every four seconds
    let running = 0;
    const stat = (label) => { const dd = h("dd", {}, "0"); return [h("div", {}, h("dt", {}, label), dd), dd]; };
    const [claimsBox, claims] = stat("claims"), [opened, prs] = stat("PRs opened"), [revBox, reviews] = stat("reviews"),
      [mergedBox, merges] = stat("merged"), [paidBox, paid] = stat("coins paid");
    const stats = h("dl", { class: "s-da-stats", "aria-live": "polite", "aria-label": "Playbook board counters" },
      claimsBox, opened, revBox, mergedBox, paidBox);
    const clock = h("p", { class: "s-da-clock", "aria-live": "polite" }, "Mon 09:00 · paused");
    const logEl = h("p", { class: "s-da-log", role: "status", "aria-label": "Last board call" }, "…");
    let lines = [];
    const log = (text, fresh) => { lines = fresh ? [text] : [...lines, text].slice(-3); logEl.replaceChildren(...lines.flatMap((l, i) => i ? [h("br"), l] : [l])); };
    const boardPre = json([], { class: "rt-code s-da-board", "aria-label": "Live board entries as JSON" });
    const seedPre = json(seeds[0], { "aria-label": "config.playbooks for the current variant" });
    const bookPre = json(null, { class: "rt-code s-da-book", "aria-label": "Starter playbook manifest" });
    let elapsed = 0, poll = 0;

    const read = () => t.run((v, w) => {
      const board = v.world.playbooks, snap = board.snapshot();
      const minutes = 9 * 60 + Math.round(elapsed * 1440 / DAY);
      clock.textContent = `${DAYS[Math.floor(minutes / 1440) % 7]} ${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")} · ${running ? "running" : "paused"}${Math.floor(minutes / 1440) % 7 >= 5 ? " · weekend, off shift" : ""}`;
      claims.textContent = String(snap?.trace.filter(e => e.type === "claimed").length ?? 0);
      prs.textContent = String(snap?.stats.submissions ?? 0);
      reviews.textContent = String(snap?.stats.reviews ?? 0);
      merges.textContent = String(snap?.stats.merges ?? 0);
      paid.textContent = String(snap?.payroll.paid ?? 0);
      const entries = board.entries().map(e => ({ manifest: e.manifest.id, enabled: e.enabled !== false,
        developers: e.developers.map(d => d.priority != null ? { id: d.id, priority: d.priority } : d.id) }));
      boardPre.replaceChildren(...json(entries).childNodes);
    });
    const advance = (days, logged = true) => t.run((v, w) => {
      w.RepoTown.advanceTime("town", { game: days * DAY });
      elapsed += days * DAY;
      if (logged) log(`RepoTown.advanceTime("town", { game: ${days * DAY} })`);
      return read();
    });
    const starter = (w, id) => JSON.parse(JSON.stringify(w.RepoTown.playbooks.find(b => b.id === id)));
    const call = (text, fn) => t.run(async (v, w) => {
      try { fn(v.world.playbooks, w); log(`${text} ✓`); } catch (e) { log(`${text} ✗ ${e.message}`); }
      return read();
    });

    const panes = {
      run: h("div", { class: "s-da-pane", id: "s-da-run", role: "tabpanel", "aria-label": "Run the clock" },
        h("p", { class: "s-da-h" }, "1 · play or advance the paused clock"),
        h("div", { class: "s-da-row", role: "group", "aria-label": "Advance the town clock" },
          button("+1 day", null, { "aria-label": "Advance the town by one simulated day", onclick: () => advance(1) }),
          button("+3 days", null, { "aria-label": "Advance the town by three simulated days", onclick: () => advance(3) }),
          clock),
        stats,
        h("p", { class: "s-da-h" }, "2 · or assign live through the board API"),
        h("div", { class: "s-da-row", role: "group", "aria-label": "Call the playbook board" },
          button("pin town.repair", null, { "aria-label": "Pin town.repair without assigning it", onclick: () =>
            call(`board.pin(town.repair)`, (b, w) => b.pin(starter(w, "town.repair"))) }),
          button("setAssignments mona", null, { "aria-label": "Assign town.review to Mona with setAssignments", onclick: () =>
            call(`board.setAssignments("mona", [{ manifest: town.review }])`, (b, w) => b.setAssignments("mona", [{ manifest: starter(w, "town.review") }])) }),
          button("enable town.code", null, { "aria-label": "Enable town.code for Ducky", onclick: () =>
            call(`board.enable(town.code, ["ducky"])`, (b, w) => b.enable(starter(w, "town.code"), ["ducky"])) }),
          button("clear", null, { "aria-label": "Clear both residents' assignments", onclick: () =>
            call(`board.setAssignments(id, []) for mona, ducky`, b => { b.setAssignments("mona", []); b.setAssignments("ducky", []); }) })),
        logEl,
        h("p", { class: "s-da-note" }, h("b", {}, "Pin"), " saves a disabled book: nothing moves. Only ", h("code", {}, "enable"), " or ",
          h("code", {}, "setAssignments"), " starts offering work; import and preview never do.")),
      json: h("div", { class: "s-da-pane", id: "s-da-json", role: "tabpanel", "aria-label": "Assignment JSON", hidden: "" },
        h("p", { class: "s-da-h" }, "config.playbooks · this variant's URL seed"), seedPre,
        h("p", { class: "s-da-h" }, "board.entries() · live, after your calls"), boardPre,
        h("p", { class: "s-da-note" }, "A string names a starter. A full manifest object works too. Bind by resident id; ",
          h("code", {}, "{ id, priority }"), " overrides the rule priority for one person.")),
      book: h("div", { class: "s-da-pane", id: "s-da-book", role: "tabpanel", "aria-label": "Manifest", hidden: "" },
        h("div", { class: "s-da-row", role: "group", "aria-label": "Starter manifest" },
          ...["town.review", "town.code"].map((id, i) => button(id, null, { "aria-pressed": String(!i), "data-book": id, onclick: () => showBook(id) }))),
        bookPre,
        h("p", { class: "s-da-note" }, "A declarative query → rule. ", h("code", {}, "model"), " holds the simulated timing distributions. The board decides who claims which target.")),
      game: h("div", { class: "s-da-pane", id: "s-da-game", role: "tabpanel", "aria-label": "In game", hidden: "" },
        h("p", { class: "s-da-note" }, "Players do the same without code. Click a ", h("b", {}, "crafting table"),
          " in the Playbooks district: the book opens in the issue-style form; pick residents under ", h("b", {}, "Assignees"),
          " and choose ", h("b", {}, "Enable playbook"), ". Or select a resident and drop books into their grid, then ", h("b", {}, "Apply changes"), "."),
        h("div", { class: "s-da-row" },
          button("Open Mona's crafting grid", null, { "aria-label": "Open Mona's playbook crafting grid in the town", onclick: () =>
            t.run(v => { v.select("mona"); v.focus("mona"); v.editPlaybooks("mona"); }) }),
          button("Open town.review table", null, { "aria-label": "Open the town.review crafting table form in the town", onclick: () =>
            t.run(v => { if (!v.editPlaybooks("playbook:town.review")) log("No town.review table in this town yet."); }) })),
        h("p", { class: "s-da-note" }, tag("implemented"), " Levels can lock it: ", h("code", {}, "game.features.npcEditor"),
          " off hides the tables, and ", h("code", {}, "pin"), ", ", h("code", {}, "enable"), ", ", h("code", {}, "setAssignments"),
          " throw. Existing assignments still work and pay."),
        h("p", { class: "s-da-note" }, tag("gap"), " A URL can't seed ", h("code", {}, "config.playbooks"), " in a locked town; prepare a saved board instead.")),
    };
    function showBook(id) {
      for (const b of panes.book.querySelectorAll("[data-book]")) b.setAttribute("aria-pressed", String(b.dataset.book === id));
      t.run((v, w) => { bookPre.replaceChildren(...json(starter(w, id)).childNodes); });
    }
    const order = ["run", "json", "book", "game"], labels = { run: "Run", json: "Assignment JSON", book: "Manifest", game: "In game" };
    let pane = 0;
    const tabBtns = order.map((key, i) => button(labels[key], null, { "aria-pressed": String(!i), "aria-controls": `s-da-${key}`,
      "aria-label": `Show ${labels[key]}`, onclick: () => show(i) }));
    function show(i) {
      pane = i;
      order.forEach((key, j) => { panes[key].hidden = j !== i; tabBtns[j].setAttribute("aria-pressed", String(j === i)); });
    }
    // The kit reloads the frame on variant change or Reset; restart the local clock when a fresh frame appears.
    let frameWin = null;
    const watch = () => {
      const w = t.win();
      if (!w?.town?.viewer || w === frameWin) return;
      frameWin = w; elapsed = 0;
      read();
      showBook(panes.book.querySelector('[aria-pressed="true"]')?.dataset.book ?? "town.review");
    };

    const sl = slide({
      group: "developers",
      kicker: "Programming the developers · assign a playbook",
      title: "Nothing moves until a playbook is assigned to a resident",
      lede: "Same town, same seed. Seed assignments in the URL or call the board, then play or advance the paused clock.",
      layout: "narrow",
      side: [
        tags("implemented", "simulated"),
        h("div", { class: "s-da-tabs", role: "group", "aria-label": "Slide sections" }, ...tabBtns),
        panes.run, panes.json, panes.book, panes.game,
      ],
      towns: [t],
      enter: () => { show(0); frameWin = null; poll = setInterval(watch, 500); },
      leave: () => { clearInterval(poll); poll = 0; },
      notes: "Synthetic town demo/assign: four open issues, two green pull requests by Copilot, and two idle residents, Mona and Ducky, with UI and API skills. The four variants share the same data and seed and differ only in config.playbooks: none, Mona on town.review, Ducky on town.code, or both. The clock is paused at Monday 09:00; Play runs it at one simulated day every four seconds until Pause. Advancing it with no playbook changes nothing. With town.review, Mona claims and approves both pull requests and they merge. With town.code, Ducky claims issues and opens one pull request per issue, which wait for review. With both, Ducky's pull requests are reviewed by Mona and merge too. The board buttons show the public API: pin saves a disabled book and nothing happens; setAssignments and enable activate work live. The JSON tab shows the URL seed and the live board entries; the Manifest tab shows the starter declarations. In game, players do the same at the crafting tables, and levels can lock this with the npcEditor feature. All work and counts are simulated.",
      extra: {
        onNext: () => { if (pane >= order.length - 1) return false; show(pane + 1); return true; },
        onPrev: () => { if (pane <= 0) return false; show(pane - 1); return true; },
        stepNav: true,
      },
    });
    sl.el.classList.add("s-dev-assign");
    return sl;
  },
});
