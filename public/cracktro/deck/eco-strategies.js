window.CracktroDeck.slide({
  id: "eco-strategies",
  css: `
    .s-eco-strategies .rt-body { grid-template-columns: 1fr; grid-template-rows: minmax(0, 1fr) auto; gap: 16px; }
    .s-eco-strategies .s-es-towns { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; min-height: 0; }
    .s-eco-strategies .s-es-towns .rt-town { min-height: 0; }
    .s-eco-strategies .s-es-low { display: grid; grid-template-columns: 400px 1fr 540px; gap: 24px; align-items: start; }
    .s-eco-strategies .s-es-ctl { display: flex; flex-direction: column; gap: 8px; }
    .s-eco-strategies .s-es-ctl .rt-tags, .s-eco-strategies .s-es-ctl > :first-child { display: flex; flex-wrap: wrap; gap: 8px; }
    .s-eco-strategies .s-es-ctl .s-es-btns { display: flex; flex-wrap: wrap; gap: 8px; }
    .s-eco-strategies .s-es-say { margin: 0; min-height: 4em; max-height: 5.4em; overflow: hidden; color: var(--rt-fg); font: 400 18px/1.33 var(--mono); }
    .s-eco-strategies .s-es-take { margin: 0; color: var(--rt-fg); font: 600 20px/1.3 var(--sans); }
    .s-eco-strategies table { width: 100%; border-collapse: collapse; font: 400 18px/1.15 var(--mono); color: var(--rt-fg); }
    .s-eco-strategies th, .s-eco-strategies td { padding: 2px 8px; text-align: right; border-bottom: 1px solid rgba(255,255,255,.12); white-space: nowrap; }
    .s-eco-strategies th:first-child, .s-eco-strategies td:first-child { text-align: left; }
    .s-eco-strategies thead th { color: var(--rt-muted); font-weight: 600; }
    .s-eco-strategies tr.s-es-key td { font-weight: 700; }
    .s-eco-strategies td small { color: var(--rt-muted); font-size: 18px; }
    .s-eco-strategies .s-es-chart { width: 100%; height: auto; display: block; }
    .s-eco-strategies .s-es-chart text { fill: var(--rt-fg); font: 400 18px var(--mono); }
    .s-eco-strategies .s-es-chart .mu { fill: #9198a1; }
    .s-eco-strategies .s-es-chart .ax { stroke: #9198a1; stroke-width: 1.5; }
    .s-eco-strategies .s-es-chart .grid { stroke: rgba(255,255,255,.12); stroke-width: 1; }
    .s-eco-strategies .s-es-chart .ln { fill: none; stroke-width: 3; }
    .s-eco-strategies .s-es-chart .k0 { stroke: #3fb950; } .s-eco-strategies .s-es-chart .f0 { fill: #3fb950; }
    .s-eco-strategies .s-es-chart .k1 { stroke: #4493f8; } .s-eco-strategies .s-es-chart .f1 { fill: #4493f8; }
    .s-eco-strategies .s-es-chart .k2 { stroke: #e3b341; } .s-eco-strategies .s-es-chart .f2 { fill: #e3b341; }
    .s-eco-strategies .s-es-chart .d1 { stroke-dasharray: 10 6; } .s-eco-strategies .s-es-chart .d2 { stroke-dasharray: 3 5; }
    .s-eco-strategies .s-es-chart .lbl { paint-order: stroke; stroke: #0d1117; stroke-width: 6px; }
  `,
  build: (k) => {
    const { h, s, town, tags, button, slide } = k;
    const BUDGET = 300, DAY = 20, MAX_DAYS = 14;
    const ISSUES = [
      "Export button does nothing on Safari", "Crash when the CSV has an empty row", "Dark mode loses the focus ring",
      "Timezone shown as UTC in receipts", "Search ignores accents", "Pagination skips the last page",
      "Avatar upload rejects PNG files", "Date picker opens off screen", "Settings page forgets the language",
      "Tooltip covers the save button", "Invoice total rounds the wrong way", "Sort by name is case sensitive",
    ].map((title, i) => ({ id: `i${i + 1}`, number: 31 + i, title, state: "open", labels: [] }));
    const PEOPLE = [["dev01", "mona", "Ada"], ["dev02", "ducky", "Bo"], ["dev03", "mona", "Cy"]]
      .map(([id, avatar, label]) => ({ id, avatar, label, script: "idle" }));
    const DEVS = PEOPLE.map(p => p.id);
    const FACTORIES = ["Daily fixer A", "Daily fixer B", "Daily fixer C"].map((name, i) => ({
      id: `a-fix${i + 1}`, name, engine: "copilot", status: "idle",
      workflow: { on: "schedule", tools: ["github", "edit"], outputs: ["create-pull-request"],
        prompt: "Find one small bug in the repository and open a pull request that fixes it." } }));
    // Identical repository, residents, seed and budget; a strategy only chooses playbooks and agent factories.
    const STRATS = [
      { key: "code", label: "Hand-code", shape: "circle", books: ["town.code", "town.review"], agents: [],
        hint: "town.code + town.review: residents code and review" },
      { key: "delegate", label: "Delegate", shape: "square", books: ["town.delegate", "town.review"], agents: [],
        hint: "town.delegate + town.review: Copilot sessions code" },
      { key: "automate", label: "Automate", shape: "triangle", books: ["town.review"], agents: FACTORIES,
        hint: "3 daily workflows open PRs; town.review only" },
    ];
    const configOf = st => ({
      data: {
        name: "demo/backlog-12",
        branch: { name: "main", status: "success" },
        issues: ISSUES,
        people: PEOPLE,
        agents: st.agents,
      },
      game: { game: "town", seed: "eco-strategies", closedIssueRetentionDays: 0, economy: { budget: BUDGET } },
      playbooks: st.books.map(manifest => ({ manifest, developers: DEVS })),
    });
    for (const st of STRATS) st.town = town({ title: st.label, config: configOf(st), flags: ["cityTime"], hint: st.hint });

    // ----- Readout -----
    const blank = () => ({ merged: 0, issues: 0, coins: 0, tokens: 0, aic: 0, wallet: BUDGET, value: 0, rejected: 0, series: [0] });
    let stats = STRATS.map(blank), days = 0;
    const rows = h("tbody");
    const table = h("table", { "aria-label": "Simulated outcomes per strategy after the same game time" },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Simulated"), STRATS.map(st => h("th", { scope: "col" }, st.label)))), rows);
    const line = (name, f, key) => h("tr", key ? { class: "s-es-key" } : {}, h("td", {}, name), stats.map(st => h("td", {}, f(st))));
    function render() {
      rows.replaceChildren(
        line("Merged PRs", st => String(st.merged), true),
        line("Issues addressed", st => `${st.issues} / ${ISSUES.length}`, true),
        line("Payroll coins paid", st => String(st.coins)),
        line("Agent tokens (norm.)", st => (st.tokens ? `${Math.round(st.tokens / 1000)}k` : "0")),
        line("AIC spent · left", st => `${st.aic.toFixed(0)} · ${st.wallet.toFixed(0)}`),
        line("Value ◆ (workflows)", st => `◆ ${st.value}`),
        line("PRs closed unmerged", st => String(st.rejected)));
      drawChart();
    }

    // ----- Chart: merged PRs per day, one line per strategy with its own marker and dash, directly labelled -----
    const W = 540, L = 40, R = 150, T = 34, B = 34, H = 236;
    const chart = s("svg", { class: "s-es-chart", viewBox: `0 0 ${W} ${H}`, role: "img" });
    const marker = (shape, x, y, cls) => shape === "circle" ? s("circle", { class: cls, cx: x, cy: y, r: 6 })
      : shape === "square" ? s("rect", { class: cls, x: x - 6, y: y - 6, width: 12, height: 12 })
        : s("path", { class: cls, d: `M${x} ${y - 8}L${x + 7} ${y + 5}L${x - 7} ${y + 5}Z` });
    function drawChart() {
      const span = Math.max(7, days), top = Math.max(12, ...stats.flatMap(st => st.series));
      const x = d => L + (d / span) * (W - L - R), y = v => H - B - (v / top) * (H - B - T);
      const ticks = [0, Math.round(top / 2), top];
      // Direct labels at the line ends, stacked upwards from the axis so equal values never overlap.
      const ends = stats.map((st, i) => ({ i, y: y(st.series.at(-1)) })).sort((a, b) => b.y - a.y || a.i - b.i);
      for (let j = 1; j < ends.length; j++) if (ends[j - 1].y - ends[j].y < 22) ends[j].y = ends[j - 1].y - 22;
      const labelY = Object.fromEntries(ends.map(e => [e.i, e.y]));
      chart.setAttribute("aria-label", `Merged pull requests by day, simulated. ${stats.map((st, i) =>
        `${STRATS[i].label} (${STRATS[i].shape}): ${st.series.join(", ")}`).join(". ")}.`);
      chart.replaceChildren(...[
        s("text", { x: 0, y: 18 }, "Merged PRs by day (simulated)"),
        ticks.map(v => [s("line", { class: "grid", x1: L, y1: y(v), x2: W - R, y2: y(v) }),
          s("text", { class: "mu", x: L - 8, y: y(v) + 6, "text-anchor": "end" }, String(v))]),
        s("line", { class: "ax", x1: L, y1: H - B, x2: W - R, y2: H - B }),
        Array.from({ length: span + 1 }, (_, d) => d).filter(d => d % (span > 7 ? 2 : 1) === 0)
          .map(d => s("text", { class: "mu", x: x(d), y: H - B + 24, "text-anchor": "middle" }, String(d))),
        s("text", { class: "mu", x: W - R + 34, y: H - B + 24 }, "day"),
        stats.map((st, i) => [
          s("polyline", { class: `ln k${i} d${i}`, points: st.series.map((v, d) => `${x(d)},${y(v)}`).join(" ") }),
          st.series.map((v, d) => marker(STRATS[i].shape, x(d), y(v), `f${i}`)),
          s("text", { class: "lbl", x: x(st.series.length - 1) + 12, y: labelY[i] + 6 }, `${STRATS[i].label} ${st.series.at(-1)}`),
        ]),
      ].flat(3));
    }

    // ----- Driving all three towns with the same game time -----
    const say = h("p", { class: "s-es-say", "aria-live": "polite" }, "Loading three towns…");
    let gen = 0, busy = false;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const still = () => window.CracktroDeck.reducedMotion?.() || matchMedia("(prefers-reduced-motion: reduce)").matches;
    const all = () => Promise.all(STRATS.map(st => st.town.run((v, w) => ({ v, w }))));
    function read({ v }, i) {
      const world = v.world, board = world.playbooks.snapshot(), e = world.economy();
      const pulls = world.model.entities.filter(o => o.kind === "pull");
      const merged = pulls.filter(p => p.state === "merged");
      Object.assign(stats[i], { merged: merged.length, issues: new Set(merged.map(p => p.closes).filter(Boolean)).size,
        coins: board?.payroll.paid ?? 0, tokens: board?.stats.tokenCost ?? 0,
        aic: e.spent, wallet: e.wallet, value: e.value, rejected: pulls.filter(p => p.state === "closed").length });
    }
    async function run(n) {
      if (busy || days >= MAX_DAYS) return;
      busy = true; sync();
      const g = gen;
      try {
        const live = await all();
        if (g !== gen) return;
        for (let d = 0; d < n && days < MAX_DAYS && g === gen; d++) {
          for (const [i, l] of live.entries()) {
            for (let q = 0; q < 4; q++) l.w.RepoTown.advanceTime("town", { game: DAY / 4 });
            read(l, i);
            stats[i].series.push(stats[i].merged);
          }
          days++;
          say.textContent = `Day ${days}: ${STRATS.map((st, i) => `${st.label} ${stats[i].merged} merged`).join(", ")}.`;
          render();
          if (!still()) await sleep(120);
        }
        if (g !== gen) return;
        const top = key => {
          const best = Math.max(...stats.map(st => st[key]));
          return STRATS.filter((_, i) => stats[i][key] === best).map(st => st.label).join(" & ");
        };
        const auto = stats[2];
        say.textContent = `Day ${days}: most merges ${top("merged")}; most issues addressed ${top("issues")}. Automate: ${auto.aic.toFixed(0)} AIC spent` +
          (auto.wallet <= 0 ? ", budget dry, factories broken until next month." : `, ${auto.wallet.toFixed(0)} left.`);
      } finally { busy = false; sync(); }
    }
    const day = button("Run 1 day", "play", { "aria-label": "Advance all three towns by one game day", onclick: () => run(1) });
    const week = button("Run 1 week", "play", { class: "rt-btn rt-primary", "aria-label": "Advance all three towns by one game week, day by day", onclick: () => run(7) });
    const again = button("Reset all", "reset", { "aria-label": "Reload all three towns from the same starting configuration and clear the results",
      onclick: () => { for (const st of STRATS) st.town.reset(); start(); } });
    function sync() { day.disabled = week.disabled = busy || days >= MAX_DAYS; }

    function start() {
      const g = ++gen;
      busy = false; days = 0;
      stats = STRATS.map(blank); render(); sync();
      say.textContent = "Loading three towns…";
      all().then(live => {
        if (g !== gen) return;
        live.forEach(read);
        render();
        say.textContent = "Monday 09:00 in all three: 12 open issues, 3 residents, 300 AIC, one seed. Run a week.";
      });
    }

    const stage = h("div", { class: "s-es-wrap", style: "display: contents" },
      h("div", { class: "s-es-towns" }, STRATS.map(st => st.town.el)),
      h("div", { class: "s-es-low" },
        h("div", { class: "s-es-ctl" },
          tags("implemented", "simulated"),
          h("div", { class: "s-es-btns", role: "group", "aria-label": "Advance all three towns equally" }, day, week, again),
          say,
          h("p", { class: "s-es-take" }, "Player decisions, not luck, shape the town's economy.")),
        table, chart));

    const out = slide({
      group: "economy",
      kicker: "Metrics, currencies and the economy",
      title: "Same backlog, same seed: the strategy you pick decides what a week buys",
      lede: "Same 12 issues, 3 residents, seed and budget; only playbooks and workflows differ.",
      layout: "wide",
      stage,
      towns: STRATS.map(st => st.town),
      enter: start,
      leave: () => { gen++; },
      notes: "Three synthetic towns, all demo/backlog-12 with the same twelve open issues, the same three residents (Ada, Bo, Cy), the same seed and a 300 AIC monthly budget. Only the strategy differs. Hand-code binds every resident to the town.code and town.review starter playbooks: they implement issues themselves and review each other, paid from the weekly payroll in coins. Delegate binds them to town.delegate and town.review: each resident briefs and supervises simulated Copilot agent sessions, which cost normalized agent tokens rather than coins, then verifies and reviews. Automate adds three scheduled agentic workflows that open a pull request each game day, charged in AI Credits from the town budget, while residents only review. The buttons advance all three paused clocks by the same game time, one day is 20 game seconds, and the table reads each town's playbook board and economy. Issues addressed counts merged pull requests that close an issue; scheduled workflows have no issue target, so their PRs address none. Value counts adopted workflow outputs only. All outcomes are simulated by RepoTown's models, not measurements of real teams, and a reload can give slightly different numbers; the point is that the player's choices shape the town's economy.",
    });
    out.el.classList.add("s-eco-strategies");
    return out;
  },
});
