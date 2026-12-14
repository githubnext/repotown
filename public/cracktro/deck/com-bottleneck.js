window.CracktroDeck.slide({
  id: "com-bottleneck",
  css: `
    .rt.s-com-bottleneck .rt-body { grid-template-columns: 820px 1fr; gap: 28px; }
    .s-com-bottleneck .rt-side { gap: 8px; }
    .s-com-bottleneck .s-cb-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-com-bottleneck .rt-btn { font-size: 18px; padding: 6px 12px; }
    .s-com-bottleneck .s-cb-mix { margin: 0; color: var(--rt-fg); font: 400 18px/1.35 var(--sans); }
    .s-com-bottleneck .s-cb-mix b { font-weight: 700; }
    .s-com-bottleneck .s-cb-say { margin: 0; min-height: 2.7em; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); }
    .s-com-bottleneck .s-cb-chart { width: 100%; height: auto; display: block; }
    .s-com-bottleneck .s-cb-chart text { fill: var(--rt-fg); font: 400 18px var(--mono); }
    .s-com-bottleneck .s-cb-chart .mu { fill: #9198a1; }
    .s-com-bottleneck .s-cb-chart .ax { stroke: #9198a1; stroke-width: 1.5; }
    .s-com-bottleneck .s-cb-chart .grid { stroke: rgba(255,255,255,.14); stroke-width: 1; }
    .s-com-bottleneck .s-cb-chart .in { paint-order: stroke; stroke: #0d1117; stroke-width: 5px; font-weight: 700; }
    .s-com-bottleneck .s-cb-law { width: 100%; border-collapse: collapse; font: 400 18px/1.25 var(--mono); font-variant-numeric: tabular-nums; }
    .s-com-bottleneck .s-cb-law caption { text-align: left; padding-bottom: 4px; color: var(--rt-fg); font: 400 18px/1.3 var(--mono); }
    .s-com-bottleneck .s-cb-law th, .s-com-bottleneck .s-cb-law td { padding: 3px 8px; border-bottom: 2px solid var(--rt-line); text-align: right; }
    .s-com-bottleneck .s-cb-law th:first-child, .s-com-bottleneck .s-cb-law td:first-child { text-align: left; }
    .s-com-bottleneck .s-cb-law thead th { color: var(--rt-muted); font-weight: 600; }
    .s-com-bottleneck .s-cb-law tbody th { font-weight: 700; }
    .s-com-bottleneck .s-cb-foot { margin: 0; color: var(--rt-muted); font: 400 18px/1.3 var(--sans); }
  `,
  build: (k) => {
    const { h, s, town, slide, tags, button } = k;

    // ----- One synthetic population: 44 residents, one team, all qualified in every domain -----
    let seed = 20261215;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    const DOMAINS = ["ui", "api", "db", "ops"];
    const NAMES = ("Ada Bo Cy Dee Eli Fay Gus Hal Ida Jo Kai Lu Max Nia Oz Pia Quin Rae Sol Tia Uma Vic Wen Xan Yui Zed " +
      "Abe Bea Cal Dot Eve Fin Gia Hu Ivo Jun Kit Lev Mei Ned Ola Pat Ren Sam").split(" ");
    const N = 44, REQUIRED = 2;
    const PEOPLE = [], developers = {};
    for (let i = 0; i < N; i++) {
      const id = `r${String(i + 1).padStart(2, "0")}`, main = DOMAINS[i % DOMAINS.length];
      PEOPLE.push({ id, avatar: i % 2 ? "ducky" : "mona", label: NAMES[i], script: "idle" });
      developers[id] = { skills: Object.fromEntries(DOMAINS.map(d => [d, d === main ? 75 + Math.floor(rnd() * 16) : 55 + Math.floor(rnd() * 16)])),
        team: "core", proficiency: "practiced", riskAversion: 1 };
    }
    const IDS = PEOPLE.map(p => p.id);
    const AREA = { ui: ["Dialog", "Sidebar", "Search box", "Dark theme", "Date picker"], api: ["Webhook", "Pagination", "Rate limit", "Auth token", "Export"],
      db: ["Migration", "Index", "Backup", "Query plan", "Schema"], ops: ["Deploy", "Alert", "Cache", "Log rotation", "Autoscale"] };
    const WHAT = ["breaks on retry", "is slow", "needs docs", "drops data", "times out", "fails on mobile", "misreports", "needs cleanup"];
    const ISSUES = Array.from({ length: 180 }, (_, i) => {
      const domain = DOMAINS[Math.floor(rnd() * DOMAINS.length)];
      return { id: `i${i + 1}`, number: 300 + i, title: `${AREA[domain][i % 5]} ${WHAT[Math.floor(rnd() * WHAT.length)]}`, state: "open",
        labels: ["bug"], work: { domain, priority: "maintenance" } };
    });

    // ----- The town-level signature: a Map layer that paints PRs still waiting for review -----
    const LAYER = { version: 1, id: "demo.review-queue", contributes: [{ id: "queue", point: "minimap.layers", layer: {
      name: "Review queue", hint: "Open PRs not yet approved, and merged PRs", list: true,
      query: "SELECT title, state AS status FROM pulls WHERE state = 'open' AND review != 'approved' " +
        "UNION SELECT title, state AS status FROM pulls WHERE state = 'merged'",
      tones: { open: "warn", merged: "done" },
      legend: "Brightest: open PR waiting for review · faint: merged",
      town: { levels: { open: 1, merged: 0.3 }, tint: 0.6 }, empty: "No pull requests yet" } }] };

    // ----- Three staffings of the same 44 people, same seed, same 180 issues, 2 required reviews -----
    const DAY = 86400, HOUR = 3600, G = 4320; // 20 game seconds per simulated day
    const SWITCH_AT = 2 * DAY + 9 * HOUR;     // Wk 1 Wed 09:00
    const STAFF = {
      bottleneck: { code: IDS.slice(0, 38), review: IDS.slice(38) },
      balanced: { code: IDS.slice(0, 14), review: IDS.slice(14) },
    };
    const MOVE = IDS.slice(14, 38);
    const VARIANTS = [
      { key: "bottleneck", label: "Bottlenecked", staff: "bottleneck", mark: "circle", dash: "" },
      { key: "balanced", label: "Balanced", staff: "balanced", mark: "square", dash: "12 6" },
      { key: "recovered", label: "Recovered", staff: "bottleneck", mark: "tri", dash: "3 5", move: true },
    ];
    const configOf = v => {
      const st = STAFF[v.staff];
      return {
        data: { name: "demo/review-jam", branch: { name: "main", status: "success" }, issues: ISSUES, pulls: [], people: PEOPLE },
        game: { game: "town", seed: "com-bottleneck", simulation: { weeklyCoins: 4000, requiredReviewers: REQUIRED, meetings: [], developers } },
        playbooks: [{ manifest: "town.code", developers: st.code }, { manifest: "town.repair", developers: st.code },
          { manifest: "town.review", developers: st.review }],
        extensions: [LAYER],
        view: { sound: false, minimap: { open: true, layer: "queue" } },
      };
    };
    let cur = VARIANTS[0];
    const t = town({ title: "demo/review-jam · 44 residents", flags: ["cityTime"],
      variants: VARIANTS.map(v => ({ label: v.label, config: configOf(v), flags: ["cityTime"] })),
      hint: "Paused clock, Monday 09:00, 180 open issues, no PRs yet. Map: Review queue, applied to the town.",
      onVariant: i => { cur = VARIANTS[i]; gen++; busy = false; res[cur.key] = blank(); render(); sync(); say.textContent = "Loading the town…"; setTimeout(paintSoon); } });

    // ----- Sampling: every simulated working hour (8 per day, 10 working days) -----
    const HOURS = 80;
    const blank = () => ({ series: [], first: new Map(), done: new Set(), waits: [], viewer: null, switched: null, busy: 0, staff: 0 });
    const res = Object.fromEntries(VARIANTS.map(v => [v.key, blank()]));
    let gen = 0, busy = false;
    const pad = n => String(n).padStart(2, "0");
    const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const clock = sec => `Wk ${Math.floor(sec / (7 * DAY)) + 1} ${DAYS[Math.floor(sec / DAY) % 7]} ${pad(Math.floor(sec % DAY / HOUR))}:${pad(Math.floor(sec % HOUR / 60))}`;
    // Sample i (1..80) is taken at the end of working hour i: day d = (i-1)/8, calendar day skips the weekend.
    const timeOf = i => { const d = Math.floor((i - 1) / 8), cal = d < 5 ? d : d + 2; return cal * DAY + 9 * HOUR + ((i - 1) % 8 + 1) * HOUR; };

    function sample(r, v, i) {
      const pulls = v.world.model.entities.filter(e => e.kind === "pull");
      let open = 0, merged = 0;
      for (const p of pulls) {
        if (p.state === "open" || p.state === "draft") { open++; if (!r.first.has(p.id)) r.first.set(p.id, i); }
        if (p.state === "merged") {
          merged++;
          if (!r.done.has(p.id)) { r.done.add(p.id); if (!r.first.has(p.id)) r.first.set(p.id, i); r.waits.push(i - r.first.get(p.id)); }
        }
      }
      const board = v.world.playbooks, staff = board.entries().find(b => b.manifest.id === "town.review")?.developers.map(d => d.id) ?? [];
      r.staff = staff.length;
      r.busy = staff.filter(id => board.status(id)?.doing?.action === "review").length;
      r.series.push({ i, at: board.snapshot().now, open, opened: pulls.length, merged });
    }
    function advanceTo(v, w, target) {
      let guard = 0;
      while (guard++ < 200) {
        const now = v.world.playbooks.snapshot().now, left = (target - now) / G;
        if (left <= 1e-3) return;
        w.RepoTown.advanceTime("town", { game: Math.min(3600, left) });
      }
    }
    function recover(v, w, r) {
      const review = JSON.parse(JSON.stringify(w.RepoTown.playbooks.find(b => b.id === "town.review")));
      for (const id of MOVE) v.world.playbooks.setAssignments(id, [{ manifest: review }]);
      r.switched = r.series.length;
    }

    // ----- Charts -----
    const W = 820, L = 52, R = 218;
    const xOf = i => L + (W - L - R) * i / HOURS;
    const spread = (ys, lo, hi, gap = 21) => {
      const out = [...ys];
      for (let i = 0; i < out.length; i++) out[i] = Math.max(out[i], i ? out[i - 1] + gap : lo);
      for (let i = out.length - 1; i >= 0; i--) out[i] = Math.min(out[i], i < out.length - 1 ? out[i + 1] - gap : hi);
      return out;
    };
    const marker = (m, cx, cy, fill = "#e6edf3") => m === "circle" ? s("circle", { cx, cy, r: 6, fill })
      : m === "square" ? s("rect", { x: cx - 6, y: cy - 6, width: 12, height: 12, fill: "#0d1117", stroke: fill, "stroke-width": 2.5 })
        : s("path", { d: `M${cx} ${cy - 7}L${cx + 7} ${cy + 6}L${cx - 7} ${cy + 6}Z`, fill });
    function dayAxis(top, hgt) {
      const out = [s("line", { class: "ax", x1: L, y1: top + hgt, x2: W - R, y2: top + hgt })];
      for (let d = 0; d <= 10; d++) {
        const x = xOf(d * 8);
        out.push(s("line", { class: d === 5 ? "ax" : "grid", x1: x, y1: top, x2: x, y2: top + hgt }));
        if (d < 10) out.push(s("text", { class: "mu", x: x + 4, y: top + hgt + 22 }, "MTWTF"[d % 5]));
      }
      return out;
    }
    const AT = 34, AH = 140, AB = 28;
    const wip = s("svg", { class: "s-cb-chart", viewBox: `0 0 ${W} ${AT + AH + AB}`, role: "img" });
    function drawWip() {
      const all = VARIANTS.filter(v => res[v.key].series.length);
      const top = Math.max(20, ...all.flatMap(v => res[v.key].series.map(p => p.open)));
      const yMax = Math.ceil(top / 20) * 20, y = n => AT + AH - AH * n / yMax;
      const body = [s("text", { x: 0, y: 20 }, "Open PRs waiting in review (WIP), hourly on shift"),
        s("text", { class: "mu", x: L - 8, y: AT + 6, "text-anchor": "end" }, String(yMax)),
        s("text", { class: "mu", x: L - 8, y: AT + AH, "text-anchor": "end" }, "0"),
        s("line", { class: "ax", x1: L, y1: AT, x2: L, y2: AT + AH }), dayAxis(AT, AH)];
      const rec = res.recovered;
      if (rec.switched != null) {
        const x = xOf(16);
        body.push(s("line", { x1: x, y1: AT, x2: x, y2: AT + AH, stroke: "#e6edf3", "stroke-width": 2, "stroke-dasharray": "2 4" }),
          s("text", { class: "in", x: x + 6, y: AT + 18 }, "Recovered: 24 coders → Review"));
      }
      if (!all.length) body.push(s("text", { class: "mu", x: L + 16, y: AT + AH / 2 }, "Run the clock to sample the town"));
      const ends = [];
      for (const v of all) {
        const ser = res[v.key].series, mine = v === cur;
        const d = `M${xOf(0)} ${y(0)}` + ser.map(p => `L${xOf(p.i).toFixed(1)} ${y(p.open).toFixed(1)}`).join("");
        body.push(s("path", { d, fill: "none", stroke: "#e6edf3", "stroke-width": mine ? 4 : 2.5, "stroke-dasharray": v.dash, opacity: mine ? 1 : 0.75 }));
        for (const p of ser) if (p.i % 8 === 0) body.push(marker(v.mark, xOf(p.i), y(p.open)));
        const last = ser[ser.length - 1];
        ends.push([y(last.open) + 6, v, last.open]);
      }
      ends.sort((a, b) => a[0] - b[0]);
      spread(ends.map(e => e[0]), AT + 12, AT + AH + 6).forEach((yy, i) => { ends[i][0] = yy; });
      for (const [yy, v, n] of ends) body.push(marker(v.mark, W - R + 16, yy - 6), s("text", { x: W - R + 30, y: yy }, `${v.label} ${n}`));
      wip.replaceChildren(...body.flat(3));
      wip.setAttribute("aria-label", all.length ? `Open pull requests waiting in review, simulated, by working hour over two weeks: ${all.map(v => {
        const ser = res[v.key].series, by = d => ser.find(p => p.i === d * 8)?.open;
        return `${v.label}: ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(by).filter(n => n != null).join(", ")} at the end of each working day`;
      }).join("; ")}.` : "Open pull requests chart, no samples yet.");
    }

    const BT = 34, BH = 84, BB = 28;
    const flow = s("svg", { class: "s-cb-chart", viewBox: `0 0 ${W} ${BT + BH + BB}`, role: "img" });
    const daily = r => {
      const out = [];
      for (let d = 1; d <= 10; d++) {
        const end = r.series.find(p => p.i === d * 8), start = d === 1 ? { opened: 0, merged: 0 } : r.series.find(p => p.i === (d - 1) * 8);
        if (!end || !start) break;
        out.push({ d, opened: end.opened - start.opened, merged: end.merged - start.merged });
      }
      return out;
    };
    function drawFlow() {
      const r = res[cur.key], rows = daily(r);
      const yMax = Math.max(10, Math.ceil(Math.max(0, ...rows.map(x => x.opened)) / 10) * 10), y = n => BT + BH - BH * n / yMax;
      const bw = (xOf(8) - xOf(0)) * 0.34;
      const body = [s("defs", {}, s("pattern", { id: "s-cb-hatch", width: 8, height: 8, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
          s("rect", { width: 8, height: 8, fill: "#0d1117" }), s("rect", { width: 3, height: 8, fill: "#9198a1" }))),
        s("text", { x: 0, y: 20 }, `${cur.label}: PRs opened vs merged per working day`),
        s("text", { class: "mu", x: L - 8, y: BT + 6, "text-anchor": "end" }, String(yMax)),
        s("text", { class: "mu", x: L - 8, y: BT + BH, "text-anchor": "end" }, "0"),
        s("line", { class: "ax", x1: L, y1: BT, x2: L, y2: BT + BH }), dayAxis(BT, BH)];
      for (const { d, opened, merged } of rows) {
        const x0 = xOf((d - 1) * 8) + (xOf(8) - xOf(0) - 2 * bw) / 2;
        body.push(s("rect", { x: x0, y: y(opened), width: bw, height: BT + BH - y(opened), fill: "url(#s-cb-hatch)", stroke: "#9198a1", "stroke-width": 1.5 }),
          s("rect", { x: x0 + bw, y: y(merged), width: bw, height: BT + BH - y(merged), fill: "#e6edf3" }),
          s("text", { class: "in", x: x0 + bw * 1.5, y: Math.min(y(merged) - 4, BT + BH - 4), "text-anchor": "middle" }, String(merged)));
      }
      const lx = W - R + 10;
      body.push(s("rect", { x: lx, y: BT + 8, width: 16, height: 16, fill: "url(#s-cb-hatch)", stroke: "#9198a1", "stroke-width": 1.5 }),
        s("text", { x: lx + 24, y: BT + 22 }, "opened"),
        s("rect", { x: lx, y: BT + 40, width: 16, height: 16, fill: "#e6edf3" }),
        s("text", { x: lx + 24, y: BT + 54 }, "merged (n)"));
      if (!rows.length) body.push(s("text", { class: "mu", x: L + 16, y: BT + BH / 2 }, "Complete a working day to see daily flow"));
      flow.replaceChildren(...body.flat(3));
      flow.setAttribute("aria-label", rows.length ? `${cur.label}, simulated, pull requests opened and merged per working day: ${rows.map(x => `day ${x.d} opened ${x.opened}, merged ${x.merged}`).join("; ")}.`
        : `${cur.label}: daily opened and merged chart, no complete day yet.`);
    }

    // ----- Little's law readout, derived from the samples -----
    const lawBody = h("tbody");
    const law = h("table", { class: "s-cb-law" },
      h("caption", {}, "Little's law, derived from the samples (working days of 8 h)"),
      h("thead", {}, h("tr", {}, ["Run", "WIP L", "λ merged/day", "W = L/λ", "mean wait", "still open"].map(x => h("th", { scope: "col" }, x)))),
      lawBody);
    const f1 = n => n == null || !Number.isFinite(n) ? "–" : n.toFixed(1);
    function drawLaw() {
      lawBody.replaceChildren(...VARIANTS.map(v => {
        const r = res[v.key], ser = r.series, n = ser.length;
        if (!n) return h("tr", {}, h("th", { scope: "row" }, v.label), ...Array.from({ length: 5 }, () => h("td", {}, "–")));
        const L0 = ser.reduce((a, p) => a + p.open, 0) / n, lam = ser[n - 1].merged / n * 8, Wd = lam > 0 ? L0 / lam : null;
        const mean = r.waits.length ? r.waits.reduce((a, b) => a + b, 0) / r.waits.length / 8 : null;
        return h("tr", { "aria-current": v === cur ? "true" : null }, h("th", { scope: "row" }, `${v === cur ? "▸ " : ""}${v.label}`),
          h("td", {}, f1(L0)), h("td", {}, f1(lam)), h("td", {}, Wd == null ? "∞" : `${f1(Wd)} d`),
          h("td", {}, mean == null ? "–" : `${f1(mean)} d (n=${r.waits.length})`), h("td", {}, String(ser[n - 1].open)));
      }));
    }

    const say = h("p", { class: "s-cb-say", "aria-live": "polite" }, "Loading the town…");
    function render() { drawWip(); drawFlow(); drawLaw(); }
    function status() {
      const r = res[cur.key], last = r.series[r.series.length - 1];
      if (!last) return "Monday 09:00: 180 open issues, no pull requests yet. Run the clock.";
      const day = Math.ceil(last.i / 8);
      return `${clock(last.at)} (day ${day} of 10): ${last.opened} PRs opened, ${last.merged} merged, ${last.open} waiting. ` +
        `Reviewers reviewing now: ${r.busy} of ${r.staff}.`;
    }

    const sleep = ms => new Promise(res => setTimeout(res, ms));
    async function run(hours) {
      if (busy) return;
      busy = true; sync();
      const g = gen, r = res[cur.key], v0 = cur;
      try {
        const live = await t.run((v, w) => ({ v, w }));
        if (g !== gen || !live) return;
        if (r.viewer && r.viewer !== live.v) Object.assign(r, blank());
        r.viewer = live.v;
        const goal = Math.min(HOURS, r.series.length + hours);
        while (r.series.length < goal && g === gen) {
          const i = r.series.length + 1, target = timeOf(i);
          if (v0.move && r.switched == null && target > SWITCH_AT) {
            advanceTo(live.v, live.w, SWITCH_AT);
            recover(live.v, live.w, r);
          }
          advanceTo(live.v, live.w, target);
          sample(r, live.v, i);
          render();
          say.textContent = status();
          await sleep(0);
        }
      } catch (e) {
        if (g === gen) say.textContent = `The town stopped: ${e.message}`;
      } finally { if (g === gen) { busy = false; sync(); } }
    }
    function pause() { gen++; busy = false; sync(); say.textContent = `${status()} Paused.`; }
    const bDay = button("Run 1 day", "play", { "aria-label": "Advance the paused clock by one simulated working day, sampling every hour", onclick: () => run(8) });
    const bAll = button("Run 2 weeks", "play", { class: "rt-btn rt-primary", "aria-label": "Advance the paused clock to the end of the second simulated working week, sampling every hour", onclick: () => run(HOURS) });
    const bPause = button("Pause", null, { "aria-label": "Pause the run after the current simulated hour", onclick: pause });
    function sync() {
      const full = res[cur.key].series.length >= HOURS;
      bDay.disabled = busy || full; bAll.disabled = busy || full; bPause.disabled = !busy;
    }

    const mix = h("p", { class: "s-cb-mix", "aria-live": "polite" });
    const MIX = {
      bottleneck: [h("b", {}, "Bottlenecked:"), " 38 coders (Code + Repair), 6 reviewers."],
      balanced: [h("b", {}, "Balanced:"), " 14 coders, 30 reviewers."],
      recovered: [h("b", {}, "Recovered:"), " starts bottlenecked; Wed 09:00 the slide moves 24 coders to Review with ", h("code", {}, "setAssignments"), "."],
    };
    const showMix = () => mix.replaceChildren("Same 44 people, seed and 180 issues; every PR needs 2 approvals. ", ...MIX[cur.key]);

    // Show the Review queue layer on the Map and paint it onto the town.
    function paintSoon() {
      const g = gen;
      showMix();
      t.run((v, w) => {
        if (g !== gen) return;
        try { v.minimap(true); v.minimapLayer("queue"); } catch { /* layer missing: the Map still shows Status */ }
        const box = w.document.querySelector(".ccity-town-layer input");
        if (box && !box.checked) box.click();
        if (!res[cur.key].series.length) say.textContent = status();
      });
    }

    const out = slide({
      group: "communities",
      kicker: "Modeling developer communities · emergent bottleneck",
      title: "Too few reviewers and the review queue grows",
      lede: "Nobody programs the jam: it emerges when PRs arrive faster than reviews.",
      side: [
        mix,
        h("div", { class: "s-cb-row", role: "group", "aria-label": "Run the paused clock" }, bDay, bAll, bPause, tags("implemented", "simulated")),
        say, wip, flow, law,
        h("p", { class: "s-cb-foot" }, "With a growing backlog, L/λ is not a steady-state estimate. It can be too high or too low."),
      ],
      towns: [t],
      enter: () => { gen++; busy = false; sync(); render(); paintSoon(); },
      leave: () => { gen++; busy = false; },
      notes: "One synthetic town, demo/review-jam: 44 residents on one team, each qualified in all four domains, 180 open issues, no pull requests at the start, and every pull request needs two approvals. The three variants keep the people, the seed and the backlog; only the staffing changes. Bottlenecked gives 38 residents the starter Code and Repair playbooks and 6 the Review playbook. Balanced gives 14 Code and Repair and 30 Review. Recovered starts like Bottlenecked and, at Wednesday 09:00 of the first week, the slide calls the playbook board's setAssignments to move 24 coders to Review only, which ends with the Balanced staffing. The buttons advance the paused clock one working hour at a time, skipping nights and the weekend, and sample the town: open pull requests, opened and merged counts, and how many reviewers are reviewing. The top chart overlays every run so the three staffings compare on one axis; the bottom chart shows opened against merged per working day for the selected run. The table applies Little's law to the samples: WIP is the mean number of open pull requests, throughput is merges per working day, and W = L/λ is the implied wait, next to the measured mean wait of the pull requests that did merge. These are derived values, and Little's law assumes a steady state that the bottlenecked queue never reaches. The Map's Review queue layer, a declarative extension, paints open pull requests waiting for review brightly on the town so the jam is visible as a district of taped construction sites. All of this is simulated by RepoTown's models; it says nothing about real communities.",
    });
    out.el.classList.add("s-com-bottleneck");
    return out;
  },
});
