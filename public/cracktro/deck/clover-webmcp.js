window.CracktroDeck.slide({
  id: "clover-webmcp",
  css: `
    .s-clover-webmcp .rt-side { gap: 14px; }
    .s-clover-webmcp .rt-side p { font-size: 22px; }
    .s-clover-webmcp .rt-side code { font: 600 19px/1.4 var(--mono); }
    .s-clover-webmcp .rt-card { gap: 8px; padding: 14px 18px; }
    .s-clover-webmcp .rt-card code { color: var(--rt-green); }
    .s-clover-webmcp .rt-facts { font-size: 22px; gap: 4px 18px; }
    .s-clover-webmcp .rt-facts dt { font-size: 18px; }
    .s-clover-webmcp .rt-seg { gap: 12px; }
  `,
  build: ({ h, town, slide, tags, button, facts }) => {
    const scenario = team => ({
      data: {
        name: "demo/rail",
        people: [
          { id: "kai", avatar: "mona", label: "Kai", script: "idle" },
          { id: "bea", avatar: "ducky", label: "Bea", script: "idle" },
        ],
        pulls: [{ id: "routes", number: 42, title: "Show express routes", state: "open",
          author: "mona", checks: "success", review: "pending", work: { domain: "api", authorId: "kai" } }],
      },
      game: { game: "town", seed: "brief", simulation: {
        meetings: [], requiredReviewers: 1,
        developers: { kai: { team: "routes", skills: { api: 85 } }, bea: { team, skills: { api: 85 } } },
      } },
      playbooks: [{ manifest: "town.review", developers: ["bea"] }],
      view: { select: "routes", motion: false },
    });
    const t = town({
      title: "demo/rail",
      variants: [
        { label: "Different teams", flags: ["cityTime"], config: scenario("maps") },
        { label: "Same team", flags: ["cityTime"], config: scenario("routes") },
      ],
      onVariant: () => { result.textContent = "Loading town…"; },
      hint: "Paused at 09:00. Switching teams reloads the scenario. The inspector never advances time or edits the town.",
    });

    const queries = [{ what: "state" }, { what: "entity", ref: "routes" }, { what: "npc", ref: "bea" }];
    const result = h("div", { class: "rt-card", role: "status", "aria-atomic": "true" });
    let current = 0;
    const controls = ["Metric", "Pull request", "Reviewer · Bea"].map((label, i) =>
      button(label, null, { "aria-pressed": String(i === current), onclick: () => inspect(i) }));

    function fields(i, item) {
      if (i === 0) return [
        ["vitals.openPulls", item.vitals.openPulls],
        ["vitals.blocked", item.vitals.blocked],
        ["selected", item.selected ?? "None"],
      ];
      if (i === 1) return [
        ["ref", `${item.ref} · ${item.label}`],
        ["work.authorId", item.work.authorId],
        ["checks / review", `${item.checks} / ${item.review}`],
        ["playbook.reason", item.playbook?.reason ?? "None"],
      ];
      const book = item.playbook;
      const rejected = book?.rejected.find(r => r.target === "routes");
      const offer = book?.todo.find(r => r.target === "routes");
      return [
        ["playbook.reason", book ? book.reason ?? "None" : "No playbook"],
        ["rejected.target", rejected?.target ?? "None"],
        ["rejected.reason", rejected?.reason ?? "None"],
        ["todo", offer ? `${offer.action} → ${offer.target}` : "No offer for routes"],
      ];
    }

    function inspect(i) {
      current = i;
      controls.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
      result.textContent = "Reading town…";
      return t.run((_, w) => {
        if (i !== current) return;
        const { cities } = w.RepoTown.diagnostics();
        const city = cities[0].id;
        const query = queries[i];
        const item = w.RepoTown.query(city, query);
        result.replaceChildren(
          h("code", {}, JSON.stringify({ city, ...query })),
          facts(fields(i, item)),
        );
      }).catch(() => { result.textContent = "Query unavailable. Reset the town and try again."; });
    }
    t.el.addEventListener("load", event => {
      if (event.target.contentWindow === t.win() && t.win()?.location.href !== "about:blank") inspect(current);
    }, true);

    const sl = slide({
      group: "clover", layout: "narrow", kicker: "Meet Clover · Read-only WebMCP",
      title: "Trace a blocked pull request to a missing briefing",
      lede: "Kai’s checks pass. Why can’t Bea review the change?",
      side: [
        tags("implemented", "simulated"),
        h("p", {}, "In browsers with WebMCP, ", h("code", {}, "repotown_city_state"), " lists towns and queries. ",
          h("code", {}, "repotown_city_query"), " reads one result."),
        h("p", { class: "rt-note" }, "This inspector uses ", h("code", {}, "RepoTown.query"), " in the game beside it. Follow the blocked count to the pull request, then check Bea’s playbook."),
        h("div", { class: "rt-seg", role: "group", "aria-label": "Read town diagnostics" }, controls),
        result,
        h("p", {}, h("b", {}, "Try Same team. "), "No meetings are scheduled. Does the review appear on Bea’s to-do list? Check whether the blocked count changes."),
      ],
      towns: [t],
      stateTabs: controls,
      enter: () => { result.textContent = "Loading town…"; },
      notes: "Synthetic, paused example. Read the metric, then the pull request, then the reviewer. One open pull request is blocked. The checks succeeded but review is pending. The pull request and Bea’s rejected offer both say Waiting for a team briefing. Cross-team review needs a current briefing. Switch only Bea’s team and query the reviewer again. Review now appears on the to-do list, but there is no approval yet. The blocked count is still one. The inspector uses the page’s JavaScript diagnostics, not a conversation with Clover or an invocation of WebMCP.",
    });
    sl.el.classList.add("s-clover-webmcp");
    return sl;
  },
});
