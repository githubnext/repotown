window.CracktroDeck.slide({
  id: "play-big",
  css: `
    .s-play-big .rt-side { gap: 14px; }
    .s-play-big .s-pb-gen { margin: 0; color: var(--rt-muted); font-size: 18px; line-height: 1.35; }
    .s-play-big .s-pb-gen b { color: var(--rt-fg); font-weight: 600; }
    .s-play-big .s-pb-read { padding: 12px 16px; border: 2px solid var(--rt-line); border-radius: 12px; }
    .s-play-big .s-pb-read h3 { margin: 0 0 10px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
      color: var(--rt-fg); font: 700 18px/1.2 var(--mono); letter-spacing: .06em; text-transform: uppercase; }
    .s-play-big .s-pb-read dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; }
    .s-play-big .s-pb-read dt { color: var(--rt-muted); font: 400 18px/1.3 var(--sans); }
    .s-play-big .s-pb-read dd { margin: 0; color: var(--rt-fg); font: 600 18px/1.3 var(--mono); font-variant-numeric: tabular-nums; }
    .s-play-big .s-pb-note { margin: 0; color: var(--rt-muted); font-size: 18px; line-height: 1.35; }
  `,
  build: (k) => {
    const { h, town, slide, tags, tag, data } = k;
    const ISSUE = ["dark-theme", "accents", "config-docs", "leap-day", "csv-export", "map-pins", "cold-start",
      "focus-trap", "uploads", "flaky-test", "rate-limit", "offline"];
    const PULL = ["cache-search", "theme-tokens", "paging", "db-index", "focus-fix", "sync-test", "tiles"];
    const BOOKS = ["town.review", "town.code", "town.review", "town.delegate", "town.triage", "town.repair"];
    // One generator, one seed: only the resident count changes and the backlog scales with it. Kept compact
    // because the whole town travels in the URL.
    // Untitled items show their id, so ids double as short titles.
    const slug = (pool, i) => `${pool[i % pool.length]}${i >= pool.length ? `-${Math.floor(i / pool.length) + 1}` : ""}`;
    const gen = n => {
      const ids = Array.from({ length: n }, (_, i) => `d${i + 1}`);
      const people = ids.map((id, i) => ({ id, avatar: i % 2 ? "ducky" : "mona" }));
      const issues = Array.from({ length: 2 + Math.round(n / 2) }, (_, i) => ({ id: slug(ISSUE, i), ...(i % 7 === 6 && { state: "closed" }) }));
      const pulls = Array.from({ length: 1 + Math.round(n / 3) }, (_, i) => ({ id: slug(PULL, i),
        checks: i % 4 === 1 ? "failure" : "success",
        ...(i % 3 === 2 && { author: "copilot" }), ...(i % 5 === 4 && { state: "merged" }) }));
      const big = n >= 20;
      return {
        data: {
          name: "demo/metro",
          branch: { status: "running" },
          issues, pulls,
          runs: [
            { id: "r1", name: "CI", status: "running", for: "branch" },
            { id: "r2", name: "CI", status: "failure", for: PULL[1] },
          ],
          agents: [
            { id: "issue-scout", engine: "copilot", workflow: { on: "schedule", outputs: ["create-issue"] } },
            { id: "labeler", engine: "copilot", status: "running", workflow: { on: "issues", outputs: ["add-labels"] } },
            ...(big ? [{ id: "test-gardener", engine: "copilot", workflow: { on: "schedule", outputs: ["create-pull-request"] } }] : []),
            { id: "search-shortcut", engine: "copilot", lab: true, status: "running" },
            ...(big ? [{ id: "offline-mode", engine: "copilot", lab: true, status: "pending", sessionPrompt: "Work offline" }] : []),
          ],
          deployments: [{ id: "github-pages", status: "success" }, { id: "staging", status: "running" }],
          releases: [{ id: "v1", tag: "v1.4.0" }, { id: "v2", tag: "v1.5.0-rc.1", state: "prerelease", assets: 2 }],
          people,
        },
        game: { game: "town", seed: "play-big" },
        playbooks: [...new Set(BOOKS)].map(manifest => ({ manifest, developers: ids.filter((_, i) => BOOKS[i % BOOKS.length] === manifest) })),
      };
    };
    const SIZES = [6, 20, 48];
    const VARIANTS = SIZES.map((n, i) => ({ label: `${["Small", "Medium", "Large"][i]} · ${n}`, config: gen(n) }));
    const gens = SIZES.map(n => { const c = gen(n).data; return `${c.issues.length} issues, ${c.pulls.length} PRs`; });
    const genLine = h("p", { class: "s-pb-gen" });
    const t = town({ title: "demo/metro", variants: VARIANTS, initial: 1,
      hint: "Clock running. Same generator and seed; only the number of residents changes. Play to take control.",
      onVariant: i => { describe(i); reset(); } });
    const describe = i => genLine.replaceChildren(h("b", {}, `${SIZES[i]} residents`),
      ` · ${gens[i]}, ${SIZES[i] >= 20 ? 3 : 2} agentic workflows, ${SIZES[i] >= 20 ? 2 : 1} Copilot session${SIZES[i] >= 20 ? "s" : ""}, 2 deployments, 2 releases`);
    describe(t.index);

    const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    const row = label => { const dd = h("dd", {}, "–"); return [dd, [h("dt", {}, label), dd]]; };
    const ROWS = [["clock", "Simulated time"], ["people", "People · walking now"], ["issues", "Issues open · closed"],
      ["pulls", "PRs open · merged"], ["work", "Submitted · reviewed · merged"], ["credits", "Workflow runs · AI Credits"]];
    const out = {};
    const readout = h("div", { class: "s-pb-read" },
      h("h3", {}, "Live totals", tag("simulated")),
      h("dl", { "aria-label": "Live town totals, simulated" },
        ROWS.map(([key, label]) => [h("dt", {}, label), out[key] = h("dd", {}, "–")])));
    const reset = () => Object.values(out).forEach(d => { d.textContent = "–"; });
    const read = () => t.win()?.town?.viewer && t.run((v, w) => {
      const q = what => w.RepoTown.query("town", what);
      const st = q("state"), eco = q("economy").economy, npcs = q({ what: "npcs", limit: 100 });
      const pb = st.playbooks ?? {}, vit = st.vitals ?? {}, m = Math.floor((pb.now ?? 0) / 60), sx = pb.stats ?? {};
      out.clock.textContent = `${DAYS[Math.floor(m / 1440) % 7]} ${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      out.people.textContent = `${npcs.total} · ${npcs.items.filter(n => n.walking).length}`;
      out.issues.textContent = `${vit.openIssues ?? 0} · ${vit.closedIssues ?? 0}`;
      out.pulls.textContent = `${(vit.openPulls ?? 0) + (vit.drafts ?? 0)} · ${vit.merged ?? 0}`;
      out.work.textContent = `${sx.submissions ?? 0} · ${sx.reviews ?? 0} · ${sx.merges ?? 0}`;
      out.credits.textContent = eco ? `${eco.runs} · ${Math.round(eco.spent)} of ${eco.budget}` : "–";
    });
    let poll = 0;
    const stop = () => { clearInterval(poll); poll = 0; };

    const sl = slide({
      group: "play",
      kicker: "A game to play GitHub",
      title: "Everything at once: a busy town stays readable at 6, 20 or 48 residents",
      lede: "One synthetic repo, generated at three sizes from the same seed, on a running clock.",
      side: [
        tags("implemented", "simulated"),
        genLine,
        readout,
        h("p", { class: "s-pb-note" }, "Residents follow code, review, delegate, triage and repair playbooks; Copilot labs, Actions factories, a farm, stadiums and a shipyard run beside them."),
      ],
      towns: [t],
      enter: () => { stop(); reset(); poll = setInterval(read, 1000); },
      leave: stop,
      notes: "Synthetic town demo/metro built by one generator with seed play-big at 6, 20 and 48 residents: dozens of issues and pull requests, Actions runs, agentic workflows including a farm, one or two Copilot session labs, two deployments and two releases. The clock runs; totals are read once a second from the town's read-only query API while the slide is active. All activity and AI Credit amounts are simulated.",
    });
    sl.el.classList.add("s-play-big");
    return sl;
  },
});
