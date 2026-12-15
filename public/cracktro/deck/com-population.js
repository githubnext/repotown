window.CracktroDeck.slide({
  id: "com-population",
  css: `
    .rt.s-com-population .rt-body { grid-template-columns: 800px 1fr; gap: 28px; }
    .s-com-population .rt-side { gap: 10px; }
    .s-com-population .s-cp-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-com-population .rt-btn { font-size: 18px; padding: 6px 12px; }
    .s-com-population .s-cp-mix { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    .s-com-population .s-cp-mix button { display: flex; flex-direction: column; align-items: flex-start; gap: 0; padding: 4px 10px; text-align: left;
      border: 2px solid var(--rt-line); border-radius: 10px; background: var(--rt-panel); color: var(--rt-fg); font: 600 18px/1.25 var(--sans); cursor: pointer; }
    .s-com-population .s-cp-mix button small { color: var(--rt-muted); font: 400 18px/1.25 var(--mono); }
    .s-com-population .s-cp-mix button[aria-pressed="true"] { border-color: var(--rt-fg); }
    .s-com-population .s-cp-mix button:focus-visible { outline: 3px solid var(--rt-fg); outline-offset: 2px; }
    .s-com-population .s-cp-run { color: var(--rt-muted); font: 600 18px/1.3 var(--mono); }
    .s-com-population .s-cp-say { margin: 0; min-height: 2.7em; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); }
    .s-com-population .s-cp-read { display: grid; grid-template-columns: repeat(5, auto); gap: 0 18px; margin: 0; font: 400 18px/1.3 var(--sans); }
    .s-com-population .s-cp-read dt { color: var(--rt-muted); }
    .s-com-population .s-cp-read dd { grid-row: 2; margin: 0; color: var(--rt-fg); font: 700 18px/1.3 var(--mono); font-variant-numeric: tabular-nums; }
    .s-com-population .s-cp-chart { width: 100%; height: auto; display: block; }
    .s-com-population .s-cp-chart text { fill: var(--rt-fg); font: 400 18px var(--mono); }
    .s-com-population .s-cp-chart .mu { fill: #9198a1; }
    .s-com-population .s-cp-chart .ax { stroke: #9198a1; stroke-width: 1.5; }
    .s-com-population .s-cp-chart .grid { stroke: rgba(255,255,255,.14); stroke-width: 1; }
    .s-com-population .s-cp-chart .band { stroke: #0d1117; stroke-width: 1.5; }
    .s-com-population .s-cp-chart .in { paint-order: stroke; stroke: #0d1117; stroke-width: 5px; font-weight: 700; }
    .s-com-population .s-cp-perf { margin: 0; color: var(--rt-muted); font: 400 18px/1.3 var(--mono); }
  `,
  build: (k) => {
    const { h, s, town, slide, tags, button } = k;

    // ----- One seeded generator: 64 residents (RepoTown's cap) with mixed playbooks, skills and habits -----
    let seed = 20261214;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    const pick = (list, w) => { let r = rnd() * w.reduce((a, b) => a + b, 0); return list[w.findIndex(x => (r -= x) < 0)] ?? list[0]; };
    const DOMAINS = ["ui", "api", "db", "ops", "test", "a11y"];
    const TEAM = { ui: "web", a11y: "web", api: "platform", db: "platform", ops: "quality", test: "quality" };
    const NAMES = ("Ada Bo Cy Dee Eli Fay Gus Hal Ida Jo Kai Lu Max Nia Oz Pia Quin Rae Sol Tia Uma Vic Wen Xan Yui Zed " +
      "Abe Bea Cal Dot Eve Fin Gia Hu Ivo Jun Kit Lev Mei Ned Ola Pat Ren Sam Teo Ulf Val Wes Xia Yan Zoe Ari Ben Cleo Dax " +
      "Emi Flo Gil Hana Ike Jan Kim").split(" ");
    const ARCH = [
      { key: "builders", label: "Builders", books: ["code", "repair"], n: 18 },
      { key: "reviewers", label: "Reviewers", books: ["review"], n: 12 },
      { key: "generalists", label: "Generalists", books: ["code", "review", "repair"], n: 12 },
      { key: "supervisors", label: "Agent supervisors", books: ["delegate", "review"], n: 10 },
      { key: "triagers", label: "Triagers", books: ["triage", "repair"], n: 6 },
      { key: "newcomers", label: "Newcomers", books: ["code"], n: 6 },
    ];
    const PEOPLE = [], developers = {}, MEMBERS = {};
    for (const a of ARCH) {
      MEMBERS[a.key] = [];
      for (let j = 0; j < a.n; j++) {
        const i = PEOPLE.length, id = `r${String(i + 1).padStart(2, "0")}`, main = DOMAINS[i % DOMAINS.length];
        const skills = { [main]: 70 + Math.floor(rnd() * 26) };
        const extra = a.key === "generalists" ? 3 : a.key === "newcomers" ? 0 : rnd() < 0.6 ? 1 + (rnd() < 0.4) : 0;
        for (let x = 0; x < extra; x++) skills[DOMAINS[Math.floor(rnd() * DOMAINS.length)]] ??= 45 + Math.floor(rnd() * 30);
        PEOPLE.push({ id, avatar: i % 2 ? "ducky" : "mona", label: NAMES[i], script: "idle" });
        developers[id] = {
          skills, team: TEAM[main],
          proficiency: a.key === "newcomers" ? "learning" : pick(["learning", "practiced", "experienced"], [1, 3, 2]),
          riskAversion: Math.floor(rnd() * 4),
          ...(a.key === "supervisors" && { sessionLimit: 2 + (rnd() < 0.5) }),
          ...(rnd() < 0.3 && { affinity: { [main]: 2 + Math.floor(rnd() * 4) } }),
        };
        MEMBERS[a.key].push(id);
      }
    }
    const IDS = PEOPLE.map(p => p.id);
    const AREA = { ui: ["Dialog", "Sidebar", "Search box", "Dark theme", "Date picker"], api: ["Webhook", "Pagination", "Rate limit", "Auth token", "Export"],
      db: ["Migration", "Index", "Backup", "Query plan", "Schema"], ops: ["Deploy", "Alert", "Cache", "Log rotation", "Autoscale"],
      test: ["Flaky test", "Fixture", "Snapshot", "Coverage", "E2E suite"], a11y: ["Focus ring", "Screen reader", "Contrast", "Keyboard trap", "Alt text"] };
    const WHAT = ["breaks on retry", "is slow", "needs docs", "drops data", "times out", "fails on mobile", "misreports", "needs cleanup"];
    const DW = [30, 25, 12, 10, 13, 10];
    const ISSUES = Array.from({ length: 90 }, (_, i) => {
      const domain = pick(DOMAINS, DW), pr = rnd();
      return { id: `i${i + 1}`, number: 200 + i, title: `${AREA[domain][i % 5]} ${WHAT[Math.floor(rnd() * WHAT.length)]}`, state: "open",
        labels: [pr < 0.08 ? "security" : pr < 0.33 ? "ux" : "bug"],
        work: { domain, priority: pr < 0.08 ? "security" : pr < 0.33 ? "ux" : "maintenance" } };
    });
    const PULLS = Array.from({ length: 12 }, (_, i) => {
      const domain = pick(DOMAINS, DW), c = rnd();
      return { id: `p${i + 1}`, number: 120 + i, title: `${AREA[domain][(i + 2) % 5]} fix`, state: "open",
        author: i % 3 ? "copilot" : i % 2 ? "ducky" : "mona", checks: c < 0.25 ? "failure" : "success",
        size: [40, 160, 420, 640][Math.floor(rnd() * 4)], work: { domain } };
    });
    const VERB = { code: "town.code", review: "town.review", repair: "town.repair", delegate: "town.delegate", triage: "town.triage" };
    const config = {
      data: { name: "demo/commons", branch: { name: "main", status: "success" }, issues: ISSUES, pulls: PULLS, people: PEOPLE },
      game: { game: "town", seed: "com-population", simulation: { weeklyCoins: 4000, requiredReviewers: 1, meetings: [{ start: 585, minutes: 30 }], developers } },
      playbooks: Object.keys(VERB).map(v => ({ manifest: VERB[v], developers: ARCH.filter(a => a.books.includes(v)).flatMap(a => MEMBERS[a.key]) })),
      view: { sound: false, minimap: false },
    };
    const t = town({ title: "demo/commons · 64 residents", config, flags: ["cityTime"],
      hint: "Paused clock, Monday 09:00. 64 residents on six playbook mixes, 90 open issues, 12 open PRs. One seed." });

    // ----- Sampling: each resident's activity every 30 simulated minutes on shift -----
    const ACTIVITY_BANDS = [
      { key: "code", label: "coding" }, { key: "review", label: "reviewing" }, { key: "fix", label: "fix/triage" },
      { key: "steer", label: "steering" }, { key: "wait", label: "CI/agent wait" }, { key: "meet", label: "meeting" },
      { key: "idle", label: "idle" },
    ];
    const ACT = { code: "code", review: "review", repair: "fix", investigate: "fix", delegate: "steer" };
    const HALF = 1800 / 4320; // 30 simulated minutes in game seconds (1 day = 20 game seconds)
    const BUDGET = 12000;      // wall-time cap per button press (ms)
    const MAX_H = 160;         // two working weeks of half-hour steps
    const blank = () => ({ peak: 0, steps: 0, series: [], claims: 0, started: new Set(), seen: new Set(), opened: 0, merged: 0, open: 0, ms: [], frame: null });
    let st = blank(), gen = 0, busy = false;

    const pad = n => String(n).padStart(2, "0");
    const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const clock = sec => `Wk ${Math.floor(sec / 604800) + 1} ${DAYS[Math.floor(sec / 86400) % 7]} ${pad(Math.floor(sec % 86400 / 3600))}:${pad(Math.floor(sec % 3600 / 60))}`;

    function counters(v, w) {
      const snap = v.world.playbooks.snapshot();
      if (!snap) return null;
      for (const e of snap.trace) {
        const key = JSON.stringify([e.type, e.time, e.owner, e.target, e.action]);
        if (st.seen.has(key)) continue;
        st.seen.add(key);
        if (e.type === "claimed") { st.claims++; if (e.action === "code" || e.action === "delegate") st.started.add(e.target); }
      }
      st.opened = snap.stats.submissions; st.merged = snap.stats.merges;
      st.open = w.RepoTown.query("town", "state").vitals?.openPulls ?? 0;
      return snap;
    }
    function census(v) {
      const board = v.world.playbooks, row = Object.fromEntries(ACTIVITY_BANDS.map(b => [b.key, 0])), why = {};
      for (const id of IDS) {
        const now = board.status(id);
        const band = !now ? "idle" : now.paused === "In a meeting" ? "meet" : now.doing ? ACT[now.doing.action] ?? "idle"
          : now.sessions?.length || now.awaitingCI ? "wait" : "idle";
        row[band]++;
        if (band === "idle" && now?.reason) why[now.reason] = (why[now.reason] ?? 0) + 1;
      }
      st.why = Object.entries(why).sort((a, b) => b[1] - a[1])[0] ?? null;
      return row;
    }
    // Advance the paused clock: half-hour steps on shift (sampled), one jump across nights and weekends.
    function tick(v, w) {
      const snap = v.world.playbooks.snapshot(), now = snap.now, day = Math.floor(now / 86400), tod = now % 86400;
      const t0 = performance.now();
      if (snap.onDuty) {
        w.RepoTown.advanceTime("town", { game: HALF });
        st.peak = Math.max(st.peak, performance.now() - t0);
        const after = counters(v, w);
        st.steps++;
        if (after.onDuty) st.series.push({ at: after.now, ...census(v), opened: st.opened, merged: st.merged, open: st.open });
        st.ms.push(performance.now() - t0);
        return true;
      }
      let next = tod < 9 * 3600 ? day * 86400 + 9 * 3600 : (day + 1) * 86400 + 9 * 3600;
      while (Math.floor(next / 86400) % 7 >= 5) next += 86400;
      // Cross nights and weekends in one-hour chunks so no single call blocks for long.
      const t1 = performance.now();
      w.RepoTown.advanceTime("town", { game: Math.min(next - now, 3600) / 4320 });
      st.peak = Math.max(st.peak, performance.now() - t1);
      counters(v, w);
      return false;
    }

    // ----- Charts: stacked area by activity (patterns + direct labels) and output lines (dash + markers) -----
    const PAT = {
      code: ["solid", "#4493f8"], review: ["hatch", "#3fb950"], fix: ["dots", "#e3b341"], steer: ["cross", "#ab7df8"],
      wait: ["vert", "#9198a1"], meet: ["horiz", "#f778ba"], idle: ["none", "#30363d"],
    };
    const defs = () => s("defs", {}, Object.entries(PAT).map(([key, [kind, c]]) => {
      const id = `s-cp-${key}`, base = s("rect", { width: 10, height: 10, fill: kind === "solid" ? c : "#0d1117" });
      const mark = {
        hatch: s("path", { d: "M0 10L10 0M-2 2L2 -2M8 12L12 8", stroke: c, "stroke-width": 3 }),
        dots: s("circle", { cx: 5, cy: 5, r: 2.4, fill: c }),
        cross: s("path", { d: "M0 0L10 10M10 0L0 10", stroke: c, "stroke-width": 2 }),
        vert: s("rect", { x: 3, width: 3, height: 10, fill: c }),
        horiz: s("rect", { y: 3, width: 10, height: 3, fill: c }),
        none: s("rect", { width: 10, height: 10, fill: c }),
      }[kind];
      return s("pattern", { id, width: 10, height: 10, patternUnits: "userSpaceOnUse" }, base, mark ?? []);
    }));
    // Nudge sorted label baselines (top to bottom) at least 21px apart, within [lo, hi].
    const spread = (ys, lo, hi, gap = 21) => {
      const out = [...ys];
      for (let i = 0; i < out.length; i++) out[i] = Math.max(out[i], i ? out[i - 1] + gap : lo);
      for (let i = out.length - 1; i >= 0; i--) out[i] = Math.min(out[i], i < out.length - 1 ? out[i + 1] - gap : hi);
      return out;
    };
    const W = 800, AL = 44, AR = 200, AT = 44, AH = 150, AB = 28;
    const area = s("svg", { class: "s-cp-chart", viewBox: `0 0 ${W} ${AT + AH + AB}`, role: "img" });
    const LH = 80, LT = 44, LB = 28;
    const lines = s("svg", { class: "s-cp-chart", viewBox: `0 0 ${W} ${LT + LH + LB}`, role: "img" });
    const span = () => Math.max(15, st.series.length);
    const xOf = i => AL + (W - AL - AR) * i / span();
    function xAxis(y0, h0) {
      const out = [s("line", { class: "ax", x1: AL, y1: y0 + h0, x2: W - AR, y2: y0 + h0 })];
      for (let d = 0; d * 15 <= span(); d++) {
        const x = xOf(d * 15);
        out.push(s("line", { class: "grid", x1: x, y1: y0, x2: x, y2: y0 + h0 }));
        if (d * 15 < span()) out.push(s("text", { class: "mu", x: x + 4, y: y0 + h0 + 22 }, span() > 48 ? "MTWTF"[d % 5] : DAYS[d % 5]));
      }
      return out;
    }
    function drawArea() {
      const n = st.series.length, y = v => AT + AH - AH * v / IDS.length;
      const body = [defs(), s("text", { x: 0, y: 20 }, "Residents by activity, every 30 min on shift (simulated)"),
        s("text", { class: "mu", x: AL - 8, y: AT + 6, "text-anchor": "end" }, "64"), s("text", { class: "mu", x: AL - 8, y: AT + AH, "text-anchor": "end" }, "0"),
        s("line", { class: "ax", x1: AL, y1: AT, x2: AL, y2: AT + AH }), xAxis(AT, AH)];
      if (!n) body.push(s("text", { class: "mu", x: AL + 16, y: AT + AH / 2 }, "Advance the clock to sample the town"));
      const lo = new Array(n).fill(0), last = {};
      for (const b of ACTIVITY_BANDS) {
        const hi = st.series.map((r, i) => lo[i] + r[b.key]);
        if (n) {
          const pts = n === 1 ? [[AL, hi[0]], [xOf(1), hi[0]]] : hi.map((v, i) => [xOf(i + 1), v]);
          const base = n === 1 ? [[xOf(1), lo[0]], [AL, lo[0]]] : lo.map((v, i) => [xOf(i + 1), v]).reverse();
          if (n > 1) { pts.unshift([AL, hi[0]]); base.push([AL, lo[0]]); }
          const d = [...pts, ...base].map(([x, v], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y(v).toFixed(1)}`).join("") + "Z";
          body.push(s("path", { class: "band", d, fill: `url(#s-cp-${b.key})` }));
        }
        last[b.key] = [n ? lo[n - 1] : 0, n ? hi[n - 1] : 0];
        hi.forEach((v, i) => { lo[i] = v; });
      }
      // Direct labels at the right edge, nudged apart so none overlap.
      const ys = spread(ACTIVITY_BANDS.map(b => y((last[b.key][0] + last[b.key][1]) / 2) + 6).reverse(), AT + 12, AT + AH + 6).reverse();
      for (const [i, b] of ACTIVITY_BANDS.entries()) {
        const [a, z] = last[b.key], mid = ys[i];
        body.push(s("rect", { class: "band", x: W - AR + 8, y: mid - 15, width: 18, height: 18, fill: `url(#s-cp-${b.key})` }),
          s("text", { x: W - AR + 32, y: mid }, `${b.label} ${n ? z - a : ""}`.trim()));
      }
      area.replaceChildren(...body.flat(3));
      const r = st.series[n - 1];
      area.setAttribute("aria-label", n ? `Residents by activity at ${clock(r.at)}, simulated: ${ACTIVITY_BANDS.map(b => `${b.label} ${r[b.key]}`).join(", ")} of 64.`
        : "Residents by activity chart, no samples yet.");
    }
    const LINES = [
      { key: "opened", label: "PRs opened", dash: "", mark: "circle" },
      { key: "merged", label: "PRs merged", dash: "10 6", mark: "square" },
      { key: "open", label: "PRs open", dash: "3 5", mark: "tri" },
    ];
    function drawLines() {
      const n = st.series.length, top = Math.max(20, ...st.series.flatMap(r => [r.opened, r.merged, r.open]));
      const yMax = Math.ceil(top / 10) * 10, y = v => LT + LH - LH * v / yMax;
      const x = i => AL + (W - AL - AR) * (i + 1) / span();
      const marker = (m, cx, cy) => m === "circle" ? s("circle", { cx, cy, r: 6, fill: "#e6edf3" })
        : m === "square" ? s("rect", { x: cx - 6, y: cy - 6, width: 12, height: 12, fill: "#0d1117", stroke: "#e6edf3", "stroke-width": 2.5 })
          : s("path", { d: `M${cx} ${cy - 7}L${cx + 7} ${cy + 6}L${cx - 7} ${cy + 6}Z`, fill: "#e6edf3" });
      const body = [s("text", { x: 0, y: 20 }, "PRs: opened by residents, merged, open (simulated)"),
        s("text", { class: "mu", x: AL - 8, y: LT + 6, "text-anchor": "end" }, String(yMax)), s("text", { class: "mu", x: AL - 8, y: LT + LH, "text-anchor": "end" }, "0"),
        s("line", { class: "ax", x1: AL, y1: LT, x2: AL, y2: LT + LH }), xAxis(LT, LH)];
      const ends = [];
      for (const l of LINES) {
        if (!n) continue;
        const d = st.series.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(r[l.key]).toFixed(1)}`).join("");
        body.push(s("path", { d, fill: "none", stroke: "#e6edf3", "stroke-width": 3, "stroke-dasharray": l.dash }));
        const v = st.series[n - 1][l.key];
        body.push(marker(l.mark, x(n - 1), y(v)));
        ends.push([y(v) + 6, l, v]);
      }
      ends.sort((a, b) => a[0] - b[0]);
      spread(ends.map(e => e[0]), LT + 12, LT + LH + 6).forEach((v, i) => { ends[i][0] = v; });
      for (const [yy, l, v] of ends) body.push(marker(l.mark, W - AR + 16, yy - 6), s("text", { x: W - AR + 32, y: yy }, `${l.label} ${v}`));
      if (!n) LINES.forEach((l, i) => body.push(marker(l.mark, W - AR + 16, LT + 14 + i * 26), s("text", { x: W - AR + 32, y: LT + 20 + i * 26 }, l.label)));
      lines.replaceChildren(...body.flat(3));
      const r = st.series[n - 1];
      lines.setAttribute("aria-label", n ? `Pull requests at ${clock(r.at)}, simulated: ${LINES.map(l => `${l.label} ${r[l.key]}`).join(", ")}.` : "Pull request chart, no samples yet.");
    }

    // ----- Readout and controls -----
    const cells = {};
    const read = h("dl", { class: "s-cp-read", "aria-label": "Live aggregate readout, simulated" },
      [["clock", "Simulated time"], ["claims", "Claims"], ["started", "Issues started"], ["backlog", "Not started"], ["idle", "Idle now"]]
        .map(([key, label]) => [h("dt", {}, label), cells[key] = h("dd", {}, "–")]));
    const say = h("p", { class: "s-cp-say", "aria-live": "polite" }, "Loading 64 residents…");
    const perf = h("p", { class: "s-cp-perf", title: "Median wall time to advance 30 simulated minutes and census 64 residents; median frame time of the town" }, "Step –");
    const median = a => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
    function render(now) {
      const last = st.series[st.series.length - 1];
      cells.clock.textContent = now == null ? "–" : clock(now);
      cells.claims.textContent = String(st.claims);
      cells.started.textContent = String(st.started.size);
      cells.backlog.textContent = `${ISSUES.length - st.started.size} / ${ISSUES.length}`;
      cells.idle.textContent = last ? `${last.idle} / 64` : "–";
      const ms = median(st.ms);
      perf.textContent = `Step ${ms == null ? "–" : `${ms.toFixed(0)} ms`} · peak ${st.peak ? `${st.peak.toFixed(0)} ms` : "–"} · frame ${st.frame ? `${st.frame.toFixed(0)} ms` : "–"}`;
      perf.setAttribute("aria-label", `Median wall time to advance 30 simulated minutes and census 64 residents: ${ms == null ? "not measured yet" : `${ms.toFixed(0)} milliseconds`}. Longest single engine call: ${st.peak ? `${st.peak.toFixed(0)} milliseconds` : "not measured yet"}. Median frame time: ${st.frame ? `${st.frame.toFixed(0)} milliseconds` : "not measured yet"}.`);
      drawArea(); drawLines();
    }
    const pendingSamples = new Set();
    const cancelFrameTime = () => { for (const cancel of pendingSamples) cancel(); };
    const frameTime = w => new Promise(resolve => {
      const times = [];
      const cancelAnimationFrame = w.cancelAnimationFrame.bind(w);
      let frame = w.requestAnimationFrame(sample);
      const cancel = () => {
        cancelAnimationFrame(frame);
        pendingSamples.delete(cancel);
        resolve(null);
      };
      pendingSamples.add(cancel);
      function sample(ts) {
        times.push(ts);
        if (times.length < 31) frame = w.requestAnimationFrame(sample);
        else {
          pendingSamples.delete(cancel);
          resolve(median(times.slice(1).map((x, i) => x - times[i])));
        }
      }
    });
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const still = () => window.CracktroDeck.reducedMotion?.() || matchMedia("(prefers-reduced-motion: reduce)").matches;

    async function run(hours) {
      if (busy || st.steps >= MAX_H) return;
      busy = true; sync();
      const g = gen;
      try {
        const live = await t.run((v, w) => ({ v, w }));
        if (g !== gen || !live) return;
        const goal = Math.min(MAX_H, st.steps + hours * 2);
        // Yield after every step and stop after a wall-time budget so the deck stays responsive.
        const until = performance.now() + BUDGET;
        let guard = 0, cut = false;
        while (st.steps < goal && g === gen && guard++ < 1000) {
          if (performance.now() > until) { cut = true; break; }
          const sampled = tick(live.v, live.w);
          if (sampled && st.steps % 4 === 0) render(live.v.world.playbooks.snapshot().now);
          await sleep(still() ? 0 : 16);
        }
        if (g !== gen) return;
        const now = live.v.world.playbooks.snapshot().now;
        const frame = await frameTime(live.w);
        if (g !== gen) return;
        st.frame = frame;
        render(now);
        const r = st.series[st.series.length - 1];
        const busiest = ACTIVITY_BANDS.filter(b => b.key !== "idle").sort((a, b) => r[b.key] - r[a.key])[0];
        say.textContent = `${clock(now)}: ${st.opened} PRs opened, ${st.merged} merged; busiest: ${busiest.label} (${r[busiest.key]}).` +
          (cut ? " Paused to keep the deck responsive; press again to continue." : st.why ? ` Top idle reason: “${st.why[0]}” (${st.why[1]}).` : "");
      } finally {
        if (g === gen) { busy = false; sync(); }
      }
    }
    const b2 = button("2 hours", "play", { "aria-label": "Advance the paused clock by two simulated working hours, sampling every 30 minutes", onclick: () => run(2) });
    const bd = button("1 day", "play", { "aria-label": "Advance the paused clock by one simulated working day, sampling every 30 minutes", onclick: () => run(8) });
    const bw = button("1 week", "play", { class: "rt-btn rt-primary", "aria-label": "Advance the paused clock by one simulated working week, sampling every 30 minutes", onclick: () => run(40) });
    const reset = button("Reset", "reset", { "aria-label": "Reload the town from its starting configuration and clear the charts", onclick: () => { t.reset(); start(); } });
    function sync() { for (const b of [b2, bd, bw]) b.disabled = busy || st.steps >= MAX_H; }

    const mix = h("div", { class: "s-cp-mix", role: "group", "aria-label": "Playbook mixes; select one to show a member in the town" },
      ARCH.map(a => h("button", { type: "button", "data-town-card": "", "aria-pressed": "false",
          "aria-label": `${a.n} ${a.label}, playbooks ${a.books.join(" and ")}: show ${NAMES[IDS.indexOf(MEMBERS[a.key][0])]} in the town`,
          onclick: () => t.run(v => { v.select(MEMBERS[a.key][0]); v.focus(MEMBERS[a.key][0]); }) },
        `${a.n} ${a.label}`, h("small", {}, a.books.join("·")))));

    function start() {
      const g = ++gen;
      cancelFrameTime();
      busy = false; st = blank(); render(null); sync();
      say.textContent = "Loading 64 residents…";
      t.run((v, w) => ({ v, w })).then(async live => {
        if (g !== gen || !live) return;
        counters(live.v, live.w);
        st.series.length = 0;
        const frame = await frameTime(live.w);
        if (g !== gen) return;
        st.frame = frame;
        render(live.v.world.playbooks.snapshot().now);
        say.textContent = "Monday 09:00, nobody has claimed work yet. Advance the clock.";
      });
    }

    const out = slide({
      group: "communities",
      kicker: "Modeling developer communities · a population",
      title: "Give 64 residents their own playbooks and watch community-level patterns emerge",
      lede: "A game and a lab: program each developer, then observe what the population does.",
      side: [
        mix,
        h("div", { class: "s-cp-row" }, h("div", { class: "s-cp-row", role: "group", "aria-label": "Advance the paused clock" },
          h("span", { class: "s-cp-run", "aria-hidden": "true" }, "Run"), b2, bd, bw, reset)),
        h("div", { class: "s-cp-row" }, tags("implemented", "simulated"), perf),
        say, read, area, lines,
      ],
      towns: [t],
      enter: start,
      leave() { gen++; cancelFrameTime(); },
      notes: "One synthetic town, demo/commons, with 64 residents, the most a RepoTown town accepts. A seeded generator gives them six playbook mixes: 18 builders hold the starter Code and Repair playbooks, 12 reviewers only Review, 12 generalists Code, Review and Repair, 10 agent supervisors Delegate and Review, 6 triagers Triage and Repair, and 6 newcomers only Code with learning proficiency. Each resident also gets their own skills across six domains, a team, risk aversion and sometimes an affinity. The backlog is 90 open issues and 12 open pull requests, a quarter of them with failing checks. The clock is paused; the buttons advance it in 30-minute steps during working hours and skip nights and weekends. After every step the slide asks the playbook board what each resident is doing and stacks the counts: coding, reviewing, repair or triage, steering agents, waiting on CI or an agent session, in the daily briefing, or idle. The second chart follows pull requests opened, merged and still open. The bottom line measures how long the engine takes per simulated half hour and the frame time with 64 residents on screen. Everything here is simulated by RepoTown's models; it is an environment for asking questions about programmable developer communities, not a measurement of a real community.",
    });
    out.el.classList.add("s-com-population");
    return out;
  },
});
