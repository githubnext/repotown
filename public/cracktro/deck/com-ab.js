window.CracktroDeck.slide({
  id: "com-ab",
  css: `
    .rt.s-com-ab .rt-head p { margin-top: 8px; }
    .rt.s-com-ab .rt-body { grid-template-columns: 560px 1fr; gap: 24px; }
    .s-com-ab .rt-side { gap: 10px; }
    .s-com-ab .s-ab-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-com-ab .rt-btn { font-size: 18px; padding: 6px 12px; }
    .s-com-ab .s-ab-pick { display: grid; gap: 4px; font: 600 18px/1.3 var(--sans); }
    .s-com-ab .s-ab-pick select { padding: 6px 8px; border: 2px solid var(--rt-line); border-radius: 10px; background: var(--rt-panel-2);
      color: var(--rt-fg); font: 600 18px/1.3 var(--mono); }
    .s-com-ab .s-ab-pick select:focus-visible { outline: 3px solid var(--rt-fg); outline-offset: 2px; }
    .s-com-ab .s-ab-diff { display: grid; grid-template-columns: auto 1fr; gap: 2px 12px; margin: 0; font: 400 18px/1.3 var(--mono); }
    .s-com-ab .s-ab-diff dt { color: var(--rt-fg); font-weight: 700; }
    .s-com-ab .s-ab-diff dd { margin: 0; color: var(--rt-fg); }
    .s-com-ab .s-ab-same { margin: 0; color: var(--rt-muted); font: 400 18px/1.3 var(--sans); }
    .s-com-ab .s-ab-say { margin: 0; min-height: 2.6em; color: var(--rt-fg); font: 400 18px/1.3 var(--mono); }
    .s-com-ab .s-ab-seeds { width: 100%; border-collapse: collapse; font: 400 18px/1.25 var(--mono); font-variant-numeric: tabular-nums; }
    .s-com-ab .s-ab-seeds caption { text-align: left; color: var(--rt-muted); font: 600 18px/1.3 var(--sans); padding-bottom: 2px; }
    .s-com-ab .s-ab-seeds th, .s-com-ab .s-ab-seeds td { padding: 2px 6px; border-bottom: 1px solid var(--rt-line); text-align: right; }
    .s-com-ab .s-ab-seeds th { color: var(--rt-muted); font-weight: 600; }
    .s-com-ab .s-ab-seeds th:first-child, .s-com-ab .s-ab-seeds td:first-child { text-align: left; }
    .s-com-ab .s-ab-seeds tr[aria-current="true"] td { color: var(--rt-fg); font-weight: 700; }
    .s-com-ab .s-ab-note { margin: 0; color: var(--rt-muted); font: 400 18px/1.3 var(--sans); }
    .s-com-ab .s-ab-stage { display: grid; grid-template-rows: 1fr 236px; gap: 10px; min-height: 0; min-width: 0; }
    .s-com-ab .s-ab-towns { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; min-height: 0; }
    .s-com-ab .s-ab-chart { width: 100%; height: 100%; display: block; }
    .s-com-ab .s-ab-chart text { fill: var(--rt-fg); font: 400 18px var(--mono); }
    .s-com-ab .s-ab-chart .mu { fill: #9198a1; }
    .s-com-ab .s-ab-chart .ax { stroke: #9198a1; stroke-width: 1.5; }
    .s-com-ab .s-ab-chart .grid { stroke: rgba(255,255,255,.14); stroke-width: 1; }
    .s-com-ab .s-ab-chart .in { paint-order: stroke; stroke: #0d1117; stroke-width: 5px; font-weight: 700; }
  `,
  build: (k) => {
    const { h, s, town, slide, tags, button } = k;

    // ----- The one parameter that differs between A and B; everything else comes from the same seed -----
    const BASE = { reviewerShare: 20, requiredReviewers: 1, weeklyCoins: 400, sessionLimit: 2 };
    const PARAMS = [
      { key: "requiredReviewers", label: "Required reviewers", field: "game.simulation.requiredReviewers", a: 1, b: 2, fmt: v => String(v), short: v => `${v} required review${v > 1 ? "s" : ""}` },
      { key: "reviewerShare", label: "Reviewer share", field: "playbooks[town.review] (review-only residents)", a: 10, b: 30, fmt: v => `${v}%`, short: v => `${v}% reviewers` },
      { key: "weeklyCoins", label: "Weekly coins", field: "game.simulation.weeklyCoins", a: 40, b: 400, fmt: v => String(v), short: v => `${v} coins/week` },
      { key: "sessionLimit", label: "Agent session limit", field: "developers[id].sessionLimit", a: 0, b: 3, fmt: v => String(v), short: v => `${v} agent sessions` },
    ];
    const N = 28, ISSUES = 60, PULLS = 16;
    const DOMAINS = ["ui", "api", "db", "ops", "test", "a11y"];
    const DW = [30, 25, 12, 10, 13, 10];
    const TEAM = { ui: "web", a11y: "web", api: "platform", db: "platform", ops: "quality", test: "quality" };
    const NAMES = "Ada Bo Cy Dee Eli Fay Gus Hal Ida Jo Kai Lu Max Nia Oz Pia Quin Rae Sol Tia Uma Vic Wen Xan Yui Zed Abe Bea".split(" ");
    const AREA = { ui: ["Dialog", "Sidebar", "Search box", "Dark theme", "Date picker"], api: ["Webhook", "Pagination", "Rate limit", "Auth token", "Export"],
      db: ["Migration", "Index", "Backup", "Query plan", "Schema"], ops: ["Deploy", "Alert", "Cache", "Log rotation", "Autoscale"],
      test: ["Flaky test", "Fixture", "Snapshot", "Coverage", "E2E suite"], a11y: ["Focus ring", "Screen reader", "Contrast", "Keyboard trap", "Alt text"] };
    const WHAT = ["breaks on retry", "is slow", "needs docs", "drops data", "times out", "fails on mobile", "misreports", "needs cleanup"];
    // Non-reviewers cycle through these mixes in a fixed order.
    const MIX = [["code", "repair"], ["code", "review", "repair"], ["code", "repair"], ["delegate", "review"], ["code", "review", "repair"]];

    // Same seed → same residents, skills, backlog and engine seed; only `v` (the varied value) differs.
    function build(seedN, param, side) {
      const v = { ...BASE, [param.key]: param[side] };
      let seed = (seedN * 2654435761) >>> 0 || 1;
      const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
      const pick = (list, w) => { let r = rnd() * w.reduce((a, b) => a + b, 0); return list[w.findIndex(x => (r -= x) < 0)] ?? list[0]; };
      const people = [], developers = {};
      for (let i = 0; i < N; i++) {
        const id = `r${String(i + 1).padStart(2, "0")}`, main = DOMAINS[i % DOMAINS.length];
        const skills = { [main]: 70 + Math.floor(rnd() * 26) };
        if (rnd() < 0.5) skills[DOMAINS[Math.floor(rnd() * DOMAINS.length)]] ??= 45 + Math.floor(rnd() * 30);
        people.push({ id, avatar: i % 2 ? "ducky" : "mona", label: NAMES[i], script: "idle" });
        developers[id] = { skills, team: TEAM[main], riskAversion: Math.floor(rnd() * 3), sessionLimit: v.sessionLimit,
          proficiency: pick(["learning", "practiced", "experienced"], [1, 3, 2]) };
      }
      // A seeded order decides who reviews: the first k residents are review-only.
      const order = people.map((p, i) => [rnd(), i]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
      const reviewers = Math.round(N * v.reviewerShare / 100), books = {};
      order.forEach((i, j) => { books[people[i].id] = j < reviewers ? ["review"] : MIX[(j - reviewers) % MIX.length]; });
      const issues = Array.from({ length: ISSUES }, (_, n) => {
        const domain = pick(DOMAINS, DW), pr = rnd();
        return { id: `i${n + 1}`, number: 300 + n, title: `${AREA[domain][n % 5]} ${WHAT[Math.floor(rnd() * WHAT.length)]}`, state: "open",
          labels: [pr < 0.08 ? "security" : pr < 0.33 ? "ux" : "bug"], work: { domain, priority: pr < 0.08 ? "security" : pr < 0.33 ? "ux" : "maintenance" } };
      });
      const pulls = Array.from({ length: PULLS }, (_, n) => {
        const domain = pick(DOMAINS, DW);
        return { id: `p${n + 1}`, number: 140 + n, title: `${AREA[domain][(n + 2) % 5]} fix`, state: "open",
          author: n % 3 ? "copilot" : n % 2 ? "ducky" : "mona", checks: rnd() < 0.2 ? "failure" : "success",
          size: [40, 160, 420][Math.floor(rnd() * 3)], work: { domain } };
      });
      const playbooks = ["code", "repair", "review", "delegate"].map(b => {
        const ids = people.map(p => p.id).filter(id => books[id].includes(b));
        return ids.length ? { manifest: `town.${b}`, developers: ids } : null;
      }).filter(Boolean);
      return {
        ids: people.map(p => p.id), reviewers,
        config: {
          data: { name: "demo/ab-commons", branch: { name: "main", status: "success" }, issues, pulls, people },
          game: { game: "town", seed: `ab-${seedN}`,
            simulation: { weeklyCoins: v.weeklyCoins, requiredReviewers: v.requiredReviewers, developers } },
          playbooks,
          view: { sound: false, minimap: false },
        },
      };
    }

    let param = PARAMS[0], seedN = 1;
    let exp = { a: build(seedN, param, "a"), b: build(seedN, param, "b") };
    const label = side => `${side.toUpperCase()} · ${param.short(param[side])}`;
    const mk = side => town({ title: `Town ${side.toUpperCase()}`, config: exp[side].config, flags: ["cityTime"],
      hint: `${N} residents · paused clock · shared seed` });
    const T = { a: mk("a"), b: mk("b") };

    // ----- Synchronized clock: both towns advance by the same game time, sampled every 2 h on shift -----
    const STEP = 7200 / 4320; // two simulated hours in game seconds (1 day = 20 game seconds)
    const MAX = 20;           // five working days
    const blank = () => ({ series: [], a: { started: new Set(), seen: new Set() }, b: { started: new Set(), seen: new Set() } });
    let st = blank(), gen = 0, busy = false;
    const pad = n => String(n).padStart(2, "0");
    const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const clock = sec => `${DAYS[Math.floor(sec / 86400) % 7]} ${pad(Math.floor(sec % 86400 / 3600))}:${pad(Math.floor(sec % 3600 / 60))}`;

    function sample(side, v) {
      const snap = v.world.playbooks.snapshot(), m = st[side];
      for (const e of snap.trace) {
        const key = JSON.stringify([e.type, e.time, e.owner, e.target, e.action]);
        if (m.seen.has(key)) continue;
        m.seen.add(key);
        if (e.type === "claimed" && (e.action === "code" || e.action === "delegate")) m.started.add(e.target);
      }
      let idle = 0;
      for (const id of exp[side].ids) {
        const now = v.world.playbooks.status(id);
        if (!now || (!now.paused && !now.doing && !now.sessions?.length && !now.awaitingCI)) idle++;
      }
      return { merged: snap.stats.merges, backlog: ISSUES - m.started.size, idle, now: snap.now };
    }
    // Next delta from town A's clock; applied to both towns so they always share the same game time.
    function delta(v) {
      const snap = v.world.playbooks.snapshot(), now = snap.now, day = Math.floor(now / 86400), tod = now % 86400;
      const close = day * 86400 + 17 * 3600 - 60;
      if (snap.onDuty && now < close - 600) return { dt: Math.min(STEP, (close - now) / 4320), sample: true };
      let next = tod < 9 * 3600 ? day * 86400 + 9 * 3600 : (day + 1) * 86400 + 9 * 3600;
      while (Math.floor(next / 86400) % 7 >= 5) next += 86400;
      return { dt: (next - now) / 4320, sample: false };
    }

    // ----- Chart: three small multiples; A solid + filled circles, B dashed + hollow squares, direct labels -----
    const M = [
      { key: "merged", label: "Throughput: PRs merged" },
      { key: "backlog", label: "Backlog: not started" },
      { key: "idle", label: "Idle residents" },
    ];
    const SERIES = { a: { dash: "", mark: "circle" }, b: { dash: "9 6", mark: "square" } };
    const CW = 1180, CH = 236, PW = 380, PL = 44, PR = 70, PT = 34, PB = 26;
    const chart = s("svg", { class: "s-ab-chart", viewBox: `0 0 ${CW} ${CH}`, preserveAspectRatio: "xMinYMin meet", role: "img" });
    const marker = (m, cx, cy) => m === "circle" ? s("circle", { cx, cy, r: 5.5, fill: "#e6edf3" })
      : s("rect", { x: cx - 5, y: cy - 5, width: 10, height: 10, fill: "#0d1117", stroke: "#e6edf3", "stroke-width": 2.5 });
    function draw() {
      const n = st.series.length, span = Math.max(8, n), body = [];
      for (const [i, m] of M.entries()) {
        const ox = i * (PW + 20), x0 = ox + PL, x1 = ox + PW - PR, y0 = PT, y1 = CH - PB;
        const vals = st.series.flatMap(r => [r.a[m.key], r.b[m.key]]);
        const top = Math.max(m.key === "idle" ? N : m.key === "backlog" ? ISSUES : 4, ...vals);
        const x = j => x0 + (x1 - x0) * (j + 1) / span, y = val => y1 - (y1 - y0) * val / top;
        body.push(s("text", { x: ox, y: 20 }, m.label),
          s("text", { class: "mu", x: x0 - 6, y: y0 + 12, "text-anchor": "end" }, String(top)),
          s("text", { class: "mu", x: x0 - 6, y: y1, "text-anchor": "end" }, "0"),
          s("line", { class: "ax", x1: x0, y1: y0, x2: x0, y2: y1 }), s("line", { class: "ax", x1: x0, y1, x2: x1, y2: y1 }));
        for (let d = 4; d < span; d += 4) { const gx = x(d - 1) + (x1 - x0) / span / 2; body.push(s("line", { class: "grid", x1: gx, y1: y0, x2: gx, y2: y1 })); }
        body.push(s("text", { class: "mu", x: x0, y: y1 + 23 }, n ? `${Math.ceil(n / 4)} working day${n > 4 ? "s" : ""}` : "day 1"));
        if (!n) { if (i === 0) body.push(s("text", { class: "mu", x: x0 + 8, y: y0 + 50 }, "Press Run")); continue; }
        const ends = [];
        for (const side of ["a", "b"]) {
          const sv = st.series.map(r => r[side][m.key]), cfg = SERIES[side];
          body.push(s("path", { d: sv.map((val, j) => `${j ? "L" : "M"}${x(j).toFixed(1)} ${y(val).toFixed(1)}`).join(""),
            fill: "none", stroke: "#e6edf3", "stroke-width": 2.5, "stroke-dasharray": cfg.dash }));
          if (n <= 8) sv.forEach((val, j) => body.push(marker(cfg.mark, x(j), y(val))));
          else body.push(marker(cfg.mark, x(n - 1), y(sv[n - 1])));
          ends.push([y(sv[n - 1]) + 6, side, sv[n - 1]]);
        }
        // Direct end labels, nudged apart vertically so A and B never overlap.
        ends.sort((p, q) => p[0] - q[0]);
        if (ends[1][0] - ends[0][0] < 20) { const mid = (ends[0][0] + ends[1][0]) / 2; ends[0][0] = mid - 10; ends[1][0] = mid + 10; }
        for (const e of ends) e[0] = Math.min(y1 + 4, Math.max(y0 + 12, e[0]));
        if (ends[1][0] - ends[0][0] < 20) { if (ends[0][0] <= y0 + 12) ends[1][0] = ends[0][0] + 20; else ends[0][0] = ends[1][0] - 20; }
        for (const [yy, side, val] of ends) body.push(s("text", { class: "in", x: x(n - 1) + 12, y: yy }, `${side.toUpperCase()} ${val}`));
      }
      chart.replaceChildren(...body);
      const r = st.series[n - 1];
      chart.setAttribute("aria-label", r
        ? `Simulated comparison at ${clock(r.at)}, A ${param.label} ${param.fmt(param.a)} versus B ${param.fmt(param.b)}: ${M.map(m => `${m.label} A ${r.a[m.key]}, B ${r.b[m.key]}`).join("; ")}.`
        : "Simulated comparison chart: PRs merged, issues not started and idle residents for towns A and B. No samples yet; press Run.");
    }

    // ----- Per-seed results table -----
    const results = new Map();
    const tbody = h("tbody");
    const seeds = h("table", { class: "s-ab-seeds" },
      h("caption", {}, "Results per seed (simulated)"),
      h("thead", {}, h("tr", {}, ["Seed", "Days", "Merged A·B", "Backlog A·B", "Idle A·B"].map(c => h("th", { scope: "col" }, c)))), tbody);
    function record() {
      const r = st.series[st.series.length - 1];
      if (!r) return;
      results.set(seedN, { days: (st.series.length / 4).toFixed(st.series.length % 4 ? 1 : 0), a: r.a, b: r.b });
      renderTable();
    }
    function renderTable() {
      const rows = [...results.entries()].slice(-5);
      tbody.replaceChildren(...(rows.length ? rows.map(([sd, r]) => h("tr", { "aria-current": String(sd === seedN) },
        h("td", {}, String(sd)), h("td", {}, r.days), h("td", {}, `${r.a.merged} · ${r.b.merged}`),
        h("td", {}, `${r.a.backlog} · ${r.b.backlog}`), h("td", {}, `${r.a.idle} · ${r.b.idle}`)))
        : [h("tr", {}, h("td", { colspan: 5 }, "No runs yet"))]));
    }

    // ----- Controls -----
    const say = h("p", { class: "s-ab-say", "aria-live": "polite" }, "Loading both towns…");
    const diff = h("dl", { class: "s-ab-diff", "aria-label": "The one difference between the towns" });
    const same = h("p", { class: "s-ab-same" });
    function describe() {
      diff.replaceChildren(h("dt", {}, "A"), h("dd", {}, `${param.label} ${param.fmt(param.a)}`),
        h("dt", {}, "B"), h("dd", {}, `${param.label} ${param.fmt(param.b)}`));
      const others = PARAMS.filter(p => p !== param).map(p => `${p.label.toLowerCase()} ${p.fmt(BASE[p.key])}`).join(", ");
      same.textContent = `Identical: seed ${seedN}, ${N} residents, ${ISSUES} issues, ${PULLS} PRs, ${others}.`;
      for (const side of ["a", "b"]) T[side].el.querySelector(".rt-name").textContent = label(side);
    }
    const select = h("select", { id: "s-ab-param", onchange: () => {
      param = PARAMS[Number(select.value)]; results.clear(); renderTable(); reload();
    } }, PARAMS.map((p, i) => h("option", { value: String(i) }, `${p.label}: ${p.fmt(p.a)} vs ${p.fmt(p.b)}`)));
    const pickBox = h("div", { class: "s-ab-pick" }, h("label", { for: "s-ab-param" }, "Vary one parameter"), select);

    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const live = side => T[side].run((v, w) => ({ v, w }));
    function start() {
      const g = ++gen;
      busy = false; st = blank(); draw(); describe(); renderTable(); sync();
      say.textContent = "Loading both towns…";
      Promise.all([live("a"), live("b")]).then(([A, B]) => {
        if (g !== gen || !A || !B) return;
        sample("a", A.v); sample("b", B.v);
        say.textContent = `Ready: both towns at ${clock(A.v.world.playbooks.snapshot().now)}, seed ${seedN}. Press Run.`;
        sync();
      });
    }
    function reload() {
      exp = { a: build(seedN, param, "a"), b: build(seedN, param, "b") };
      for (const side of ["a", "b"]) T[side].setVariant({ config: exp[side].config, flags: ["cityTime"] });
      start();
    }
    async function run(days) {
      if (busy || st.series.length >= MAX) return;
      busy = true; sync();
      const g = gen;
      try {
        const [A, B] = await Promise.all([live("a"), live("b")]);
        if (g !== gen || !A || !B) return;
        const goal = Math.min(MAX, st.series.length + days * 4);
        let guard = 0;
        while (st.series.length < goal && g === gen && guard++ < 200) {
          const { dt, sample: take } = delta(A.v);
          A.w.RepoTown.advanceTime("town", { game: dt });
          await sleep(0);
          if (g !== gen) return;
          B.w.RepoTown.advanceTime("town", { game: dt });
          if (take) {
            const a = sample("a", A.v), b = sample("b", B.v);
            st.series.push({ at: a.now, a, b });
            draw();
          }
          say.textContent = `Running both towns… ${clock(A.v.world.playbooks.snapshot().now)} (simulated)`;
          await sleep(0);
        }
        if (g !== gen) return;
        const r = st.series[st.series.length - 1];
        record();
        say.textContent = `${clock(r.at)}, seed ${seedN}: merged A ${r.a.merged} vs B ${r.b.merged}; not started A ${r.a.backlog} vs B ${r.b.backlog}. Simulated.`;
      } finally { if (g === gen) { busy = false; sync(); } }
    }
    const run1 = button("Run 1 day", "play", { "aria-label": "Run 1 day: advance both towns by the same simulated working day, sampling every 2 hours", onclick: () => run(1) });
    const run3 = button("Run 3 days", "play", { class: "rt-btn rt-primary", "aria-label": "Run 3 days: advance both towns by the same three simulated working days", onclick: () => run(3) });
    const next = button("Repeat with seed 2", "reset", { onclick: () => { record(); seedN++; reload(); } });
    const resetB = button("Reset", "reset", { "aria-label": "Reset: seed 1, clear the seed table and reload both towns",
      onclick: () => { seedN = 1; results.clear(); renderTable(); reload(); } });
    function sync() {
      for (const b of [run1, run3]) b.disabled = busy || st.series.length >= MAX;
      next.disabled = busy; select.disabled = busy;
      next.lastChild.textContent = `Repeat with seed ${seedN + 1}`;
      next.setAttribute("aria-label", `Repeat with seed ${seedN + 1}: keep the comparison, change the shared seed and reload both towns`);
    }

    renderTable(); describe(); draw();
    const stage = h("div", { class: "s-ab-stage" }, h("div", { class: "s-ab-towns" }, T.a.el, T.b.el), chart);
    const out = slide({
      group: "communities",
      kicker: "Modeling developer communities · A/B comparison",
      title: "Change one parameter, keep the seed, and compare two communities side by side",
      lede: "Same residents, same backlog, same clock; only the parameter you pick differs.",
      side: [
        pickBox, diff, same,
        h("div", { class: "s-ab-row", role: "group", "aria-label": "Advance both towns together" }, run1, run3),
        h("div", { class: "s-ab-row" }, next, resetB),
        say, seeds,
        h("div", { class: "s-ab-row" }, tags("implemented", "simulated")),
        h("p", { class: "s-ab-note" }, "Simulated observations from RepoTown's models, not evidence about real communities. Chart: A solid line, filled circles; B dashed line, hollow squares."),
      ],
      towns: [T.a, T.b],
      stateSelect: select,
      stage,
      enter: start,
      leave: () => { gen++; busy = false; },
      notes: "An A/B comparison of two synthetic towns. Both are generated from the same seed: the same 28 residents with the same skills, teams, risk aversion and proficiency, the same 60 open issues and 16 open pull requests, and the same engine seed. Exactly one parameter differs, picked from the select: required reviewers 1 versus 2, the share of review-only residents 10 versus 30 percent, weekly coins 40 versus 400, or every resident's agent-session limit 0 versus 3. Everything else stays at the baseline of 20 percent reviewers, one required reviewer, 400 weekly coins and a session limit of 2. Both clocks are paused; Run advances them by exactly the same simulated time in two-hour steps on shift, skipping nights, and the chart plots pull requests merged, issues not yet started and idle residents for both towns, A as a solid line with filled circles, B as a dashed line with hollow squares. Repeat with the next seed keeps the comparison but regenerates both towns from a new shared seed, and the table keeps one row per seed so you can see how much the gap varies. These are simulated observations from RepoTown's models, not evidence about real developer communities.",
    });
    out.el.classList.add("s-com-ab");
    return out;
  },
});
