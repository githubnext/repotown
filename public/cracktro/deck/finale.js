window.CracktroDeck.slide({
  id: "finale",
  scope: true,
  css: `
    .s-finale { --finale-failure: var(--rt-red); --finale-success: var(--rt-green); }
    body.light .s-finale {
      --rt-fg: #1f2328; --rt-muted: #424a53; --rt-line: #d1d9e0;
      --rt-panel: #f6f8fa; --rt-panel-2: #fff; --rt-green: #1a7f37;
      --finale-failure: #a40e26; --finale-success: #116329;
    }
    .s-finale [hidden] { display: none !important; }
    .s-finale .cr-lede { color: var(--rt-muted); }
    .s-finale .rt-body { grid-template-columns: 560px 1fr; }
    .s-finale .rt-side { gap: 14px; padding: 4px; overflow: auto; }
    .s-finale .rt-bar { flex-wrap: wrap; }
    .s-finale .rt-hint { display: flex; align-items: center; gap: 12px; }
    .s-finale .finale-controls .rt-btn[aria-pressed="true"] {
      background: var(--rt-fg); color: var(--rt-panel-2); border-color: var(--rt-fg); font-weight: 750;
    }
    .s-finale .rt-btn:focus-visible, .s-finale summary:focus-visible { outline: 3px solid var(--rt-blue); outline-offset: 3px; }
    .s-finale .finale-controls { display: flex; flex-wrap: wrap; gap: 10px; }
    .s-finale .finale-live-label, .s-finale .finale-record-label { color: var(--rt-muted); font: 700 18px/1.3 var(--mono); text-transform: uppercase; }
    .s-finale .finale-status { min-height: 2.5em; font-size: 23px; }
    .s-finale .finale-live-cards { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
    .s-finale .finale-live-cards li { display: grid; gap: 3px; padding: 13px 15px; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); }
    .s-finale .finale-check { color: var(--rt-muted); font: 600 18px/1.2 var(--mono); }
    .s-finale .finale-check[data-state="failure"] { color: var(--finale-failure); }
    .s-finale .finale-check[data-state="success"] { color: var(--finale-success); }
    .s-finale .finale-pr { font-size: 23px; }
    .s-finale .finale-state { font-size: 25px; font-weight: 700; }
    .s-finale .finale-tour { display: grid; gap: 10px; justify-items: start; font-size: 20px; }
    .s-finale details { width: 100%; color: var(--rt-muted); }
    .s-finale summary { width: fit-content; cursor: pointer; }
    .s-finale .finale-routes { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 4px 5px; }
    .s-finale .finale-limit { padding-top: 8px; font-size: 18px; }
    .s-finale .finale-record { align-self: center; padding: 32px; border: 2px solid var(--rt-line); border-radius: 18px; background: var(--rt-panel); }
    .s-finale .finale-record table { width: 100%; margin-top: 14px; border-collapse: collapse; table-layout: fixed; }
    .s-finale .finale-record th, .s-finale .finale-record td { padding: 18px 14px; border-top: 2px solid var(--rt-line); text-align: left; vertical-align: top; font-size: 25px; }
    .s-finale .finale-record thead th { width: 34%; font-size: 23px; }
    .s-finale .finale-record thead th:first-child { width: 32%; }
    .s-finale .finale-record small { display: block; color: var(--rt-muted); font-size: 20px; }
    .s-finale .finale-record p { margin: 16px 0 0; color: var(--rt-muted); font-size: 21px; }
  `,
  build: ({ h, town, slide, data, button }) => {
    const repo = {
      name: "demo/night-train",
      people: [{ id: "ada", label: "Ada", avatar: "mona", script: "idle" }],
      pulls: data.pulls(2, i => ({
        title: ["Fix the midnight timetable", "Show accessible platforms"][i],
        checks: i ? "success" : "failure", state: "open", review: "pending", author: "copilot",
        size: 40, work: { domain: "ui" },
      })),
    };
    const variant = (label, manifest) => ({
      label,
      config: {
        data: repo,
        game: { game: "town", seed: "night-train", simulation: {
          meetings: [], developers: { ada: { skills: { ui: 85 } } },
        } },
        playbooks: manifest ? [{ manifest, developers: ["ada"] }] : [],
        view: { select: "ada", minimap: false },
      },
    });
    const cards = repo.pulls.map(pull => {
      const check = h("small", { class: "finale-check" });
      const state = h("strong", { class: "finale-state" });
      return { check, state, el: h("li", {},
        h("b", { class: "finale-pr" }, `#${pull.number} · ${pull.title}`), check, state) };
    });
    const liveCards = h("ul", { class: "finale-live-cards", "aria-label": "Current pull requests" }, cards.map(card => card.el));
    const liveLabel = h("p", { class: "finale-live-label" }, "Live backlog · Night train");
    const progress = h("p", { class: "finale-status", role: "status" });
    let activeFrame, interval, step = 0;
    const text = (element, value) => { if (element.textContent !== value) element.textContent = value; };
    function renderPulls(pulls, waiting = false) {
      pulls.forEach((pull, i) => {
        const { check, state } = cards[i];
        const inspected = pull.playbook?.reason === "investigated - checks still failing";
        const checks = { failure: "Checks failing", success: "Checks passed", pending: "Checks pending" };
        if (check.dataset.state !== pull.checks) check.dataset.state = pull.checks;
        text(check, waiting ? "Loading checks…" : checks[pull.checks] ?? "No checks");
        text(state, waiting ? "Replaying…" : pull.state === "merged" ? "Merged"
          : pull.state !== "open" ? pull.state : inspected ? "Investigated · Still failing"
          : pull.checks === "failure" ? "Open · Waiting for a fix"
          : pull.review === "approved" ? "Approved · Waiting to merge"
          : pull.review === "pending" ? "Open · Waiting for review" : `Open · ${pull.review}`);
      });
    }
    const replay = button("Replay choice", "reset", { onclick: () => t.show(t.index) });
    const t = town({
      title: repo.name,
      minimal: false,
      variants: [variant("Unassigned"), variant("Investigate #101", "town.triage"), variant("Review #102", "town.review")],
      onVariant(index) {
        replay.disabled = index === 0;
        activeFrame = null;
        renderPulls(repo.pulls, index !== 0);
        text(progress, index ? "Restarting the same morning…" : "One developer. Two open pull requests.");
      },
      hint: [
        button("Inspect Ada", null, { onclick: () => t.run(v => v.inspect("ada")) }),
        "Play enters the town. Shift+Esc returns to the slide.",
      ],
    });
    function observe() {
      if (step !== 0 || document.body.classList.contains("cracktro-reading")) return;
      const w = t.win();
      if (!w?.town?.viewer) {
        if (activeFrame) {
          activeFrame = null;
          renderPulls(repo.pulls, true);
          text(progress, "Restarting the same morning…");
        }
        return;
      }
      activeFrame = w;
      const query = what => w.RepoTown.query("town", what);
      const pulls = repo.pulls.map(pull => query({ what: "entity", ref: `#${pull.number}` }));
      const work = query({ what: "npc", ref: "ada" }).playbook;
      renderPulls(pulls);
      const last = work?.last;
      const doing = work?.doing;
      const merged = pulls[1].state === "merged";
      const developersMerged = merged && last?.target === pulls[1].id && last.result === "Approved"
        && query({ what: "events", type: "pull:merged" }).items.some(event => event.id === pulls[1].id && event.by === "Developers");
      const assignment = t.index === 1 ? "Ada is assigned to investigate #101." : "Ada is assigned to review #102.";
      text(progress, !t.index ? "One developer. Two open pull requests."
        : last?.result === "investigated" ? "Ada investigated #101."
        : developersMerged ? "Ada approved #102. Developers merged it."
        : merged ? "#102 merged. See which work is still open."
        : pulls[1].review === "approved" ? "Ada approved #102. The town has not merged it yet."
        : doing?.action === "investigate" ? "Ada is investigating #101."
        : doing?.action === "review" ? "Ada is reviewing #102."
        : assignment);
    }
    const choiceGroup = t.variants[0].parentElement;
    choiceGroup.setAttribute("aria-label", "Choose Ada’s next task");
    t.variants[0].hidden = true;
    const choices = h("div", { class: "finale-controls" }, choiceGroup, replay);
    replay.disabled = true;
    renderPulls(repo.pulls);
    text(progress, "One developer. Two open pull requests.");
    const link = (id, label) => h("a", { class: "rt-btn", href: `#band-${id}` }, label);
    const menu = h("details", {}, h("summary", {}, "More tour stops & limitations"),
      h("div", { class: "finale-routes" }, [
        ["world", "Explore the map"], ["learn", "Try a level"], ["developers", "Write a rule"], ["automation", "Build a factory"],
        ["extend", "Add a widget"], ["economy", "Trace costs"], ["communities", "Compare teams"], ["clover", "Meet Clover"],
      ].map(([id, label]) => link(id, label))),
      h("p", { class: "finale-limit" }, "Simulation: not empirical evidence about real teams."),
      h("p", { class: "finale-limit" }, "Live Clover chat requires the Copilot SDK."));
    const tour = h("nav", { class: "finale-tour", "aria-label": "Revisit the tour" },
      link("play", "Take another turn"), menu);
    const record = h("div", { class: "finale-record", hidden: true },
      h("div", { class: "finale-record-label", id: "finale-record-label" }, "Synthetic · Recorded replays"),
      h("table", { "aria-labelledby": "finale-record-label" },
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Ada’s task"),
          h("th", { scope: "col" }, "#101 · Timetable", h("small", {}, "Started open · Checks failing")),
          h("th", { scope: "col" }, "#102 · Accessible platforms", h("small", {}, "Started open · Checks passed")))),
        h("tbody", {},
          h("tr", {}, h("th", { scope: "row" }, "Investigate #101"),
            h("td", {}, "Investigated", h("small", {}, "Open · Still failing")),
            h("td", {}, "Waiting for review", h("small", {}, "Open · Checks passed"))),
          h("tr", {}, h("th", { scope: "row" }, "Review #102"),
            h("td", {}, "Waiting for a fix", h("small", {}, "Open · Still failing")),
            h("td", {}, "Merged", h("small", {}, "Ada approved; Developers merged."))))),
      h("p", {}, "Same seed, same starting checks. Only Ada’s assignment changed."));
    const invitation = h("p", { hidden: true }, "Back to town: what would you ask Ada to do next?");
    const compare = button("Compare recorded outcomes", null, { onclick: () => show(1) });
    const back = button("Back to live town", null, { onclick: () => show(0), hidden: true });
    function show(index, moveFocus = true) {
      const focus = document.activeElement;
      step = index;
      const live = index === 0;
      for (const el of [t.el, choices, liveCards, liveLabel, progress, compare]) el.hidden = !live;
      record.hidden = live;
      back.hidden = live;
      invitation.hidden = index !== 2;
      tour.hidden = index === 1;
      if (index !== 2) menu.open = false;
      if (moveFocus && focus === compare) back.focus();
      if (moveFocus && focus === back) compare.focus();
      if (live) observe();
    }
    const finale = slide({
      group: "finale",
      kicker: "Synthetic town · Your turn",
      title: "Pick Ada’s next task. See which PR waits.",
      lede: "Choose an assignment, then replay the same morning with the other one.",
      side: [choices, liveLabel, liveCards, progress, compare, back, invitation, tour],
      stage: h("div", { class: "rt-stage" }, t.el, record),
      towns: [t],
      enter(dir) {
        show(dir < 0 ? 2 : 0, false);
        interval = window.setInterval(observe, 250);
      },
      leave() {
        window.clearInterval(interval);
        t.show(0);
      },
      extra: {
        stepNav: true,
        steps: () => [step, 2],
        describe: index => [
          "Ada has two open pull requests and no assigned task.",
          "Compare both recorded replays. In each, a different next action is left waiting.",
          "Take another turn or return to the live town.",
        ][index],
        onNext() { if (step === 2) return false; show(step + 1); return true; },
        onPrev() { if (!step) return false; show(step - 1); return true; },
        still() { show(2, false); },
      },
      notes: "What: Give Ada one assignment in the same synthetic morning.\nWhy: Investigating identifies the failure, not a fix. Reviewing lets this town’s Developers merge the other PR.\nWhen: Ask what’s still waiting, then replay or take another turn.",
    });
    finale.el.classList.add("s-finale");
    return finale;
  },
});
