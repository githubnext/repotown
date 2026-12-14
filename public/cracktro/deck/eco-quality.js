window.CracktroDeck.slide({
  id: "eco-quality",
  css: `
    .s-eco-quality .rt-side { gap: 10px; }
    .s-eco-quality .s-eq-ctl { display: flex; flex-wrap: wrap; gap: 10px; }
    .s-eco-quality .s-eq-say { margin: 0; min-height: 2.7em; max-height: 2.7em; overflow: hidden; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); }
    .s-eco-quality table { width: 100%; border-collapse: collapse; font: 400 18px/1.25 var(--mono); color: var(--rt-fg); }
    .s-eco-quality th, .s-eco-quality td { padding: 2px 8px; text-align: right; border-bottom: 1px solid rgba(255,255,255,.12); white-space: nowrap; }
    .s-eco-quality th:first-child, .s-eco-quality td:first-child { text-align: left; }
    .s-eco-quality th { color: var(--rt-muted); font-weight: 600; }
    .s-eco-quality th.on { color: var(--rt-fg); text-decoration: underline; text-underline-offset: 4px; }
    .s-eco-quality tr.key td { font-weight: 700; }
    .s-eco-quality .s-eq-chart { width: 100%; height: auto; display: block; }
    .s-eco-quality .s-eq-chart text { fill: var(--rt-fg); font: 400 17px var(--mono); }
    .s-eco-quality .s-eq-chart .mu { fill: #9198a1; }
    .s-eco-quality .s-eq-chart .ax { stroke: #9198a1; stroke-width: 1.5; }
    .s-eco-quality .s-eq-chart .grid { stroke: rgba(255,255,255,.12); stroke-width: 1; }
    .s-eco-quality .s-eq-chart .wk { fill: url(#s-eq-hatch); }
    .s-eco-quality .s-eq-chart .l0 { fill: none; stroke: #f0883e; stroke-width: 3.5; }
    .s-eco-quality .s-eq-chart .l1 { fill: none; stroke: #e3b341; stroke-width: 3.5; stroke-dasharray: 12 6; }
    .s-eco-quality .s-eq-chart .l2 { fill: none; stroke: #3fb950; stroke-width: 3.5; stroke-dasharray: 3 5; }
    .s-eco-quality .s-eq-chart .m0 { fill: #f0883e; }
    .s-eco-quality .s-eq-chart .m1 { fill: #0d1117; stroke: #e3b341; stroke-width: 3; }
    .s-eco-quality .s-eq-chart .m2 { fill: #0d1117; stroke: #3fb950; stroke-width: 3; }
    .s-eco-quality .s-eq-chart .val { paint-order: stroke; stroke: #0d1117; stroke-width: 6px; }
    .s-eco-quality .s-eq-note { margin: 0; color: var(--rt-muted); font: 400 18px/1.3 var(--mono); }
    .s-eco-quality .s-eq-has { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 4px 10px; align-items: baseline;
      color: var(--rt-fg); font-size: 18px; line-height: 1.3; }
    .s-eco-quality .s-eq-has .rt-tag { justify-self: start; }
  `,
  build: (k) => {
    const { h, s, town, slide, tag, button } = k;
    // Twelve agent PRs whose visible floor health is their hidden quality (playbooks/quality.js: an engine-authored PR
    // with no sponsor starts from its health). Each region of a PR is one behavior that may hide a defect.
    const HEALTH = [72, 48, 81, 55, 66, 38, 77, 61, 84, 52, 70, 45];
    const DOMAINS = ["api", "db", "ui", "api", "ops", "ui", "db", "api", "ui", "ci", "api", "db"];
    const TITLES = ["Rate-limit the search API", "Index the orders table", "Compact invoice view", "Paginate audit log",
      "Rotate deploy keys", "Keyboard shortcuts panel", "Archive old sessions", "Retry webhook delivery",
      "Dark mode for charts", "Cache CI dependencies", "Bulk export endpoint", "Soft-delete projects"];
    const REGIONS = ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"];
    const PULLS = TITLES.map((title, i) => ({
      id: `p${i + 1}`, number: 30 + i, title, state: "open", checks: "success", author: i % 2 ? "pi" : "codex",
      size: 60 + i * 20, health: HEALTH[i],
      work: { domain: DOMAINS[i], head: `h${i + 1}`, regions: REGIONS.slice(0, 5 + i % 4) },
    }));
    const PEOPLE = ["Ada", "Bo", "Cy", "Di"].map((label, i) => ({ id: `dev0${i + 1}`, avatar: i % 2 ? "ducky" : "mona", label, script: "idle" }));
    const CATS = ["perf", "security", "correctness", "ux", "config"];
    const VARIANTS = [
      { label: "Thin tests", short: "Thin", pct: 10 },
      { label: "Default tests", short: "Default", pct: null },
      { label: "Thorough tests", short: "Thorough", pct: 95 },
    ];
    const DAY = 20, DAYS = 14, START = 9 * 3600;
    const config = pct => ({
      data: { name: "demo/quality-yard", branch: { name: "main", status: "success" }, pulls: PULLS, people: PEOPLE },
      game: { game: "town", seed: "quality-4",
        simulation: pct == null ? {} : { coverage: Object.fromEntries(CATS.map(c => [c, { reach: pct, assertion: pct }])) } },
      playbooks: [{ manifest: "town.review", developers: PEOPLE.map(p => p.id) },
        { manifest: "town.repair", developers: PEOPLE.map(p => p.id) }],
    });
    const t = town({
      title: "demo/quality-yard", flags: ["cityTime"],
      variants: VARIANTS.map(v => ({ label: v.label, config: config(v.pct), flags: ["cityTime"] })),
      onVariant: () => { gen++; setTimeout(start); },
      hint: "Clock paused. Same 12 agent PRs and 4 reviewers in every variant; only test coverage changes. Cracked floors have low health.",
    });

    // series[v][day] = ledger totals read from RepoTown.query("town", "state").playbooks at that day.
    let series = VARIANTS.map(() => []), gen = 0, busy = false;
    function totals(pb) {
      const L = Object.values(pb?.ledger ?? {}), sum = f => L.reduce((n, r) => n + r[f], 0);
      return { intro: sum("initial") + sum("regressions"), test: sum("test"), review: sum("review"), removed: sum("removed"),
        escaped: sum("escaped"), pending: sum("pending"), merges: pb?.stats?.merges ?? 0, reviews: pb?.stats?.reviews ?? 0,
        repairs: pb?.stats?.repairs ?? 0 };
    }
    function sample(w) {
      const pb = w.RepoTown.query("town", "state").playbooks;
      if (!pb) return null;
      const day = Math.max(0, Math.round((pb.now - START) / 86400)), row = totals(pb), sv = series[t.index];
      if (day < sv.length - 1) sv.length = 0; // the town was reset
      sv[day] = row;
      return { day, row };
    }

    const ROWS = [
      ["intro", "Defects introduced"], ["test", "Caught by tests"], ["review", "Caught by review"],
      ["removed", "Fixed by repair"], ["escaped", "Shipped (escaped)", "key"], ["pending", "Still in open PRs"],
      ["merges", `PRs merged / ${PULLS.length}`], ["reviews", "Reviews · repairs"],
    ];
    const head = h("tr");
    const body = h("tbody");
    const table = h("table", { "aria-label": "Simulated defect ledger for each test-coverage variant at its latest day" }, h("thead", {}, head), body);
    function renderTable() {
      const last = series.map(sv => sv.length ? sv[sv.length - 1] : null);
      head.replaceChildren(h("th", { scope: "col" }, "Defect ledger"),
        ...VARIANTS.map((v, i) => h("th", { scope: "col", class: i === t.index ? "on" : "" }, `${v.short}${series[i].length ? ` d${series[i].length - 1}` : ""}`)));
      const cell = (r, key) => r ? (key === "reviews" ? `${r.reviews} · ${r.repairs}` : String(r[key])) : "–";
      body.replaceChildren(
        ...ROWS.map(([key, label, cls]) => h("tr", { class: cls ?? "" }, h("td", {}, label), ...last.map(r => h("td", {}, cell(r, key))))));
    }

    const W = 700, H = 145, L = 48, R = 150, T = 28, B = 40;
    const chart = s("svg", { class: "s-eq-chart", viewBox: `0 0 ${W} ${H}`, role: "img" });
    const mark = (i, x, y) => i === 0 ? s("circle", { class: "m0", cx: x, cy: y, r: 6 })
      : i === 1 ? s("rect", { class: "m1", x: x - 6, y: y - 6, width: 12, height: 12 })
        : s("path", { class: "m2", d: `M${x} ${y - 8}L${x + 8} ${y + 6}L${x - 8} ${y + 6}Z` });
    function renderChart() {
      const yMax = Math.max(4, ...series.flat().map(r => r.escaped)) + 1;
      const x = d => L + d / DAYS * (W - L - R), y = v => T + (1 - v / yMax) * (H - T - B);
      const runs = series.map((sv, i) => ({ i, sv })).filter(r => r.sv.length);
      chart.setAttribute("aria-label", `Simulated defects shipped by merged PRs per day: ${runs.length ? runs.map(r =>
        `${VARIANTS[r.i].label} ${r.sv[r.sv.length - 1].escaped} by day ${r.sv.length - 1}`).join("; ") : "no run yet"}.`);
      const ticks = [];
      for (let v = 0; v <= yMax; v += yMax > 4 ? 2 : 1) ticks.push(s("line", { class: "grid", x1: L, x2: W - R, y1: y(v), y2: y(v) }),
        s("text", { class: "mu", x: L - 8, y: y(v) + 6, "text-anchor": "end" }, String(v)));
      const labels = runs.map(({ i, sv }) => ({ i, d: sv.length - 1, v: sv[sv.length - 1].escaped, ly: y(sv[sv.length - 1].escaped) + 6 }))
        .sort((a, b) => a.ly - b.ly);
      for (let n = 1; n < labels.length; n++) labels[n].ly = Math.max(labels[n].ly, labels[n - 1].ly + 20);
      chart.replaceChildren(...[
        s("defs", {}, s("pattern", { id: "s-eq-hatch", width: 8, height: 8, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
          s("line", { x1: 0, y1: 0, x2: 0, y2: 8, stroke: "rgba(255,255,255,.14)", "stroke-width": 3 }))),
        [5, 12].map(d => [s("rect", { class: "wk", x: x(d - 0.5), y: T, width: x(2) - x(0), height: H - T - B }),
        ]),
        ticks,
        s("line", { class: "ax", x1: L, y1: H - B, x2: W - R, y2: H - B }),
        [0, 7, 14].map(d => s("text", { class: "mu", x: x(d), y: H - B + 24, "text-anchor": "middle" }, `${d === 0 ? "Mon" : `day ${d}`}`)),
        s("text", { x: L, y: T - 12 }, "Defects shipped ↑ · simulated · ▨ weekend"),
        runs.length ? null : s("text", { class: "mu", x: (L + W - R) / 2, y: (T + H - B) / 2 + 10, "text-anchor": "middle" }, "Advance the clock to plot"),
        runs.map(({ i, sv }) => [
          s("polyline", { class: `l${i}`, points: sv.map((r, d) => `${x(d)},${y(r.escaped)}`).join(" ") }),
          mark(i, x(sv.length - 1), y(sv[sv.length - 1].escaped))]),
        labels.map(l => s("text", { class: "val", x: x(l.d) + 14, y: l.ly }, `${VARIANTS[l.i].short} ${l.v}`)),
      ].flat(3).filter(Boolean));
    }
    const render = () => { renderTable(); renderChart(); };

    const say = h("p", { class: "s-eq-say", "aria-live": "polite" }, "Loading the town…");
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const still = () => window.CracktroDeck.reducedMotion?.() || matchMedia("(prefers-reduced-motion: reduce)").matches;
    function tell(day, row) {
      const v = VARIANTS[t.index].short;
      say.textContent = `${v} tests, day ${day}: ${row.intro} defects introduced, ${row.test + row.review} caught, ` +
        `${row.escaped} shipped, ${row.merges} of ${PULLS.length} PRs merged.`;
    }
    async function advance(days) {
      if (busy) return;
      busy = true;
      const g = gen;
      ctl.forEach(b => { b.disabled = true; });
      try {
        await t.run(async (v, w) => {
          for (let d = 0; d < days && g === gen; d++) {
            const cur = sample(w);
            if (cur && cur.day >= DAYS) break;
            // One day in 2-game-second steps so residents walk and the ledger is read once per simulated day.
            for (let n = 0; n < DAY / 2 && g === gen; n++) { w.RepoTown.advanceTime("town", { game: 2 }); if (!still()) await sleep(12); }
            if (g !== gen) return;
            const now = sample(w);
            if (now) { render(); tell(now.day, now.row); }
          }
        });
      } finally { busy = false; ctl.forEach(b => { b.disabled = false; }); }
    }
    const ctl = [
      button("Next day", "play", { class: "rt-btn rt-primary", "aria-label": "Advance the paused clock by one simulated day and read the defect ledger", onclick: () => advance(1) }),
      button("Run to day 14", null, { "aria-label": "Advance the paused clock day by day to day 14, reading the defect ledger each day", onclick: () => advance(DAYS) }),
      button("Clear chart", null, { "aria-label": "Clear the recorded runs of all three variants from the table and chart", onclick: () => { series = VARIANTS.map(() => []); t.reset(); start(); } }),
    ];

    function start() {
      const g = ++gen;
      busy = false;
      ctl.forEach(b => { b.disabled = false; });
      series[t.index] = [];
      render();
      say.textContent = "Loading the town…";
      t.run((v, w) => {
        if (g !== gen) return;
        if (!w.RepoTown.query("town", "state").time) w.RepoTown.advanceTime("town", { game: 0.05 });
        sample(w);
        render();
        say.textContent = `${VARIANTS[t.index].label}: 12 open agent PRs, 4 reviewers on the review and repair playbooks. Advance the clock.`;
      });
    }

    const has = h("div", { class: "s-eq-has" },
      tag("implemented"), h("span", {}, "Floor health, checks, failing runs, dependency and scan alerts."),
      tag("simulated"), h("span", {}, "Defect ledger: hidden defects caught, fixed or shipped."),
      tag("simulated"), h("span", {}, "Debt: separate remediation minutes (HUD, next slide)."),
      tag("gap"), h("span", {}, "No staleness, utilization or capacity metric."));

    const out = slide({
      group: "economy",
      kicker: "Metrics, currencies and the economy",
      title: "Weaker tests ship more hidden defects",
      lede: "Same agent PRs and reviewers; only test coverage changes. Advance the clock.",
      layout: "narrow",
      side: [
        h("div", { class: "s-eq-ctl", role: "group", "aria-label": "Advance the clock" }, ...ctl),
        say,
        table,
        chart,
        h("p", { class: "s-eq-note" }, "6 seeds, shipped: Thin 2–5 · Default 1–5 · Thorough 0–2"),
        has,
      ],
      towns: [t],
      enter: start,
      leave: () => { gen++; },
      notes: "Synthetic town demo/quality-yard on a paused clock: twelve open pull requests by the codex and pi agents, each with a visible floor health from 38 to 84 (low-health floors crack), green checks and 5 to 8 code regions, plus four residents bound to the review and repair starter playbooks. For an agent-authored PR the playbook simulation starts its hidden quality from the floor health, and each region independently hides a defect with probability (100 - quality) / 200. Tests catch a defect only when they reach the behavior and assert on it; reviewers catch defects in proportion to their skill; known findings block approval until a repair; merged PRs ship whatever is still hidden as escaped defects. The variant buttons reload the same town with only game.simulation.coverage changed: Thin sets reach and assertion to 10% for every category, Default keeps RepoTown's per-category table, Thorough sets 95%. Next day and Run to day 14 advance the clock and read RepoTown.query(\"town\", \"state\").playbooks ledger and stats each day; residents work weekdays only. In this seeded run (quality-4) Thin tests shipped 5 of 17 defects, Default 3 and Thorough 0; across six seeds Thin shipped 2 to 5, Default 1 to 5 and Thorough 0 to 2, with reviewers catching some of what thin tests miss. Merge speed did not differ consistently. All outcomes are simulated. RepoTown also shows floor health, check states, failing runs and dependency and code scanning alerts. Technical debt is modeled separately as simulated remediation minutes per code region, independent of defects, checks and floor health; it is on by default here but leaves this ledger unchanged (the same seeds with game.debt set to false give identical numbers), and the next slide covers it. Gaps: shipped defects never come back as bugs, and there is no issue age, staleness, utilization or capacity metric.",
    });
    out.el.classList.add("s-eco-quality");
    return out;
  },
});
