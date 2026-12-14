window.CracktroDeck.slide({
  id: "com-stats",
  css: `
    .rt.s-com-stats { gap: 20px; }
    .rt.s-com-stats .rt-head h2 { font-size: 54px; }
    .rt.s-com-stats .rt-head p { margin-top: 8px; font-size: 26px; }
    .rt.s-com-stats .rt-body { grid-template-columns: 1fr 640px; gap: 22px; }
    .s-com-stats .rt-side { gap: 0; }
    .s-com-stats .s-st-inv { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px 10px; min-height: 0; }
    .s-com-stats .s-st-col { display: contents; }
    .s-com-stats .s-st-h { margin: 0; color: var(--rt-fg); font: 700 18px/1.2 var(--mono); letter-spacing: .08em; text-transform: uppercase;
      border-bottom: 2px solid var(--rt-line); padding-bottom: 4px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
    .s-com-stats .s-st-h .rt-tags { letter-spacing: 0; text-transform: none; }
    .s-com-stats .s-st-h.impl { grid-column: 1 / 3; grid-row: 1; }
    .s-com-stats .s-st-h.res { grid-column: 3; grid-row: 1; }
    .s-com-stats .s-st-card { margin: 0; padding: 6px 10px 7px; border: 2px solid var(--rt-line); border-radius: 10px; background: var(--rt-panel);
      display: grid; gap: 2px; align-content: start; }
    .s-com-stats .s-st-card.res { border-style: dashed; }
    .s-com-stats .s-st-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .s-com-stats .s-st-top b { font: 700 18px/1.2 var(--sans); color: var(--rt-fg); }
    .s-com-stats .s-st-top .rt-tags { gap: 4px; flex-wrap: nowrap; }
    .s-com-stats .rt-tag { font-size: 18px; padding: 0 7px; gap: 4px; border-width: 1.5px; white-space: nowrap; }
    .s-com-stats .s-st-f { font: 400 18px/1.25 var(--mono); letter-spacing: -.03em; color: var(--rt-fg); }
    .s-com-stats .s-st-t { font: 400 18px/1.25 var(--sans); color: var(--rt-fg); }
    .s-com-stats .s-st-e { font: 400 18px/1.2 var(--sans); color: var(--rt-muted); }
    .s-com-stats .s-st-stage { display: grid; grid-template-rows: 1fr auto 350px; gap: 8px; min-height: 0; min-width: 0; }
    .s-com-stats .s-st-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-com-stats .rt-btn { font-size: 18px; padding: 6px 12px; }
    .s-com-stats .s-st-say { margin: 0; flex: 1; min-width: 260px; color: var(--rt-fg); font: 400 18px/1.25 var(--mono); }
    .s-com-stats .s-st-chart { width: 100%; height: 100%; display: block; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); }
    .s-com-stats .s-st-chart text { fill: #e6edf3; font: 400 18px var(--mono); }
    .s-com-stats .s-st-chart .mu { fill: #9198a1; }
    .s-com-stats .s-st-chart .b { font-weight: 700; }
    .s-com-stats .s-st-chart .ax { stroke: #9198a1; stroke-width: 1.5; }
  `,
  build: (k) => {
    const { h, s, town, slide, tag, tags, button } = k;

    // ----- Inventory: what the engine samples, and what is still research -----
    const IMPL = [
      { name: "Seeded RNG", t: ["implemented"], f: "mulberry32(hash(seed)); keyed draw(n, key)",
        e: "util.js · playbooks/manifest.js" },
      { name: "Delay and work", t: ["implemented"], f: "code {3,6,18} h · review {2,3,7} h ×size; delay {0,2,8} h, 50/35/15",
        e: "playbooks/manifest.js" },
      { name: "CI and flakes", t: ["implemented"], f: "4 min build; P(flake)=0.25 → attempts ~ Geometric(0.75)",
        e: "playbooks/attention.js" },
      { name: "Defects", t: ["implemented"], f: "Q = skill + {−12,0,12}; P(fault)=(100−Q)/200; test = reach×assert",
        e: "playbooks/quality.js" },
      { name: "Floor health", t: ["implemented"], f: "N(μ, σ) clamp 5–100; copilot N(78, 12), mona N(86, 8)",
        e: "quality.js" },
      { name: "AI Credits cost", t: ["implemented"], f: "LogNormal(ln m, σ 0.6–1.2); 14% fail ×0.36; fit to 219 runs",
        e: "economy.js" },
      { name: "Overlap conflicts", t: ["implemented"], f: "P = 1 − (1 − p)^k, p = 0.30; rework {4,8,16} h",
        e: "playbooks/simulation.js" },
      { name: "Task choice", t: ["implemented"], f: "argmax score (exact ratio); preference {−3,0,3} 20/60/20",
        e: "playbooks/board.js" },
      { name: "Productivity", t: ["implemented"], f: "skill 0–100; flow 45% ±15 per 30 min → 1.5×; proficiency",
        e: "playbooks/settings.js · attention.js" },
    ];
    const RES = [
      { name: "Work arrivals", t: ["gap"], x: "No arrival process: the backlog is fixed when the town loads." },
      { name: "Calibration", t: ["proposed"], x: "Only AI Credits and adoption are fitted to GitHub data; durations are assumptions." },
      { name: "WIP and queues", t: ["proposed"], x: "Counters and snapshots only; no queue-length distributions as outputs." },
      { name: "Population variation", t: ["proposed"], x: "Profiles are set per resident; none drawn from a population." },
      { name: "Sensitivity", t: ["proposed"], x: "Docs show a 16-seed paired study; no parameter sweep in town." },
    ];
    const card = (it, res) => h("article", { class: `s-st-card${res ? " res" : ""}`, "aria-label": `${it.name}: ${it.t.join(", ")}` },
      h("div", { class: "s-st-top" }, h("b", {}, it.name), res ? tags(...it.t) : null),
      res ? h("span", { class: "s-st-t" }, it.x) : h("code", { class: "s-st-f" }, it.f),
      res ? null : h("span", { class: "s-st-e" }, it.e));
    const inv = h("div", { class: "s-st-inv", role: "group", "aria-label": "Statistical models: implemented versus research directions" },
      h("h3", { class: "s-st-h impl" }, "Implemented in the engine", tags("implemented", "simulated")),
      h("h3", { class: "s-st-h res" }, "Research directions"),
      ...IMPL.map((it, i) => Object.assign(card(it, false), { style: `grid-column: ${1 + (i % 2)}; grid-row: ${2 + Math.floor(i / 2)}` })),
      ...RES.map((it, i) => Object.assign(card(it, true), { style: `grid-column: 3; grid-row: ${2 + i}` })));

    // ----- Synthetic town: 36 residents, 120 small PRs to review, 60 issues to code -----
    const N = 36, REVIEWERS = 22, PULLS = 120, ISSUES = 60;
    const NAMES = "Ada Bo Cy Dee Eli Fay Gus Hal Ida Jo Kai Lu Max Nia Oz Pia Quin Rae Sol Tia Uma Vic Wen Xan Yui Zed Abe Bea Cal Dot Ezra Fin Gia Hu Ivo Jun".split(" ");
    const AREA = ["Dialog", "Sidebar", "Search", "Webhook", "Pagination", "Export", "Theme", "Token", "Picker", "Upload"];
    const WHAT = ["copy fix", "edge case", "tidy", "error text", "retry", "label"];
    function build(seedN) {
      let seed = (seedN * 2654435761) >>> 0 || 1;
      const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
      const people = [], developers = {};
      for (let i = 0; i < N; i++) {
        const id = `r${String(i + 1).padStart(2, "0")}`;
        people.push({ id, avatar: i % 2 ? "ducky" : "mona", label: NAMES[i], script: "idle" });
        developers[id] = { skills: { ui: 60 + Math.floor(rnd() * 36), api: 60 + Math.floor(rnd() * 36) },
          proficiency: ["learning", "practiced", "experienced"][Math.floor(rnd() * 3)] };
      }
      const pulls = Array.from({ length: PULLS }, (_, n) => ({ id: `p${n + 1}`, number: 200 + n,
        title: `${AREA[n % AREA.length]} ${WHAT[n % WHAT.length]}`, state: "open", author: "copilot", checks: "success", size: 40,
        work: { domain: n % 2 ? "api" : "ui", head: `h${n + 1}` } }));
      const issues = Array.from({ length: ISSUES }, (_, n) => ({ id: `i${n + 1}`, number: 400 + n,
        title: `${AREA[(n + 3) % AREA.length]} ${WHAT[(n + 1) % WHAT.length]}`, state: "open", labels: ["bug"], work: { domain: n % 2 ? "ui" : "api" } }));
      const ids = people.map(p => p.id);
      return {
        data: { name: "demo/stats-lab", branch: { name: "main", status: "success" }, issues, pulls, people },
        game: { game: "town", seed: `stats-${seedN}`, simulation: { weeklyCoins: 3000, meetings: [], developers } },
        playbooks: [
          { manifest: "town.review", developers: ids.slice(0, REVIEWERS) },
          { manifest: "town.code", developers: ids.slice(REVIEWERS) },
          { manifest: "town.repair", developers: ids.slice(REVIEWERS) },
        ],
        view: { sound: false, minimap: false },
      };
    }
    const SEEDS = [1, 2, 3];
    const t = town({ title: "demo/stats-lab", flags: ["cityTime"],
      variants: SEEDS.map(n => ({ label: `Seed ${n}`, config: build(n), flags: ["cityTime"] })),
      hint: `${N} residents · ${PULLS} PRs · ${ISSUES} issues · paused clock`,
      onVariant: () => setTimeout(start) });

    // ----- Sampling: claimed → completed per job, measured in on-shift hours (09:00–17:00, Mon–Fri) -----
    const DAY = 86400, WEEK = 7 * DAY, HOUR = 3600;
    const shift = (a, b) => {
      let sum = 0;
      for (let d = Math.floor(a / DAY); d * DAY < b; d++) {
        if ((d * DAY) % WEEK >= 5 * DAY) continue;
        const lo = Math.max(a, d * DAY + 9 * HOUR), hi = Math.min(b, d * DAY + 17 * HOUR);
        if (hi > lo) sum += hi - lo;
      }
      return sum / HOUR;
    };
    const blank = () => ({ open: new Map(), done: { review: [], code: [] }, cancelled: 0, days: 0 });
    let st = blank(), gen = 0, busy = false, off = null;
    const keyOf = e => `${e.owner}|${e.action}|${e.target}`;
    function listen(v) {
      off?.forEach(f => f());
      off = [
        v.world.on("playbook:claimed", e => { st.open.set(keyOf(e), e.time); }),
        v.world.on("playbook:completed", e => {
          const at = st.open.get(keyOf(e));
          st.open.delete(keyOf(e));
          if (at != null && st.done[e.action]) st.done[e.action].push(shift(at, e.time));
        }),
        v.world.on("playbook:cancelled", e => { if (st.open.delete(keyOf(e))) st.cancelled++; }),
      ];
    }

    // ----- Histogram: two small multiples, 1-hour bins, direct counts, model work values marked -----
    const PANELS = [
      { key: "review", label: "Review jobs", work: [2, 3, 7], fill: "#e6edf3" },
      { key: "code", label: "Code jobs", work: [3, 6, 18], fill: "url(#s-st-hatch)" },
    ];
    const BINS = 24, CW = 636, CH = 350, PL = 46, PR = 16;
    const chart = s("svg", { class: "s-st-chart", viewBox: `0 0 ${CW} ${CH}`, preserveAspectRatio: "xMinYMin meet", role: "img" });
    const q = (xs, p) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : 0; };
    function draw() {
      const body = [s("defs", {}, s("pattern", { id: "s-st-hatch", width: 7, height: 7, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
        s("rect", { width: 7, height: 7, fill: "#0d1117" }), s("line", { x1: 0, y1: 0, x2: 0, y2: 7, stroke: "#e6edf3", "stroke-width": 3.5 })))];
      const desc = [];
      PANELS.forEach((p, i) => {
        const xs = st.done[p.key], top0 = 6 + i * 158, y0 = top0 + 34, y1 = top0 + 118, x0 = PL, x1 = CW - PR, bw = (x1 - x0) / BINS;
        const bins = Array(BINS).fill(0);
        for (const v of xs) bins[Math.min(BINS - 1, Math.floor(v))]++;
        const max = Math.max(4, ...bins);
        const med = q(xs, 0.5), p90 = q(xs, 0.9);
        body.push(s("text", { class: "b", x: 6, y: top0 + 18 }, p.label),
          s("text", { class: "mu", x: 150, y: top0 + 18 }, xs.length ? `n ${xs.length} · median ${med.toFixed(1)} h · p90 ${p90.toFixed(1)} h` : "n 0 · press Run"),
          s("text", { class: "mu", x: x0 - 6, y: y0 + 6, "text-anchor": "end" }, String(max)),
          s("line", { class: "ax", x1: x0, y1: y1, x2: x1, y2: y1 }), s("line", { class: "ax", x1: x0, y1: y0, x2: x0, y2: y1 }));
        bins.forEach((c, b) => {
          if (!c) return;
          const hgt = (y1 - y0) * c / max;
          body.push(s("rect", { x: x0 + b * bw + 1.5, y: y1 - hgt, width: bw - 3, height: hgt, fill: p.fill, stroke: "#e6edf3", "stroke-width": 1.5 }));
        });
        // Model work values (a single draw, before delay, setup and flow) as labelled ticks under the axis.
        for (const w of p.work) {
          const x = x0 + w * bw;
          body.push(s("path", { d: `M${x} ${y1 + 2} l-6 10 h12 z`, fill: "#9198a1" }));
        }
        for (let hh = 0; hh <= BINS; hh += 4) body.push(s("text", { class: "mu", x: x0 + hh * bw, y: y1 + 34, "text-anchor": "middle" }, hh === BINS ? "24+" : String(hh)));
        desc.push(`${p.label}: ${xs.length} completed, median ${med.toFixed(1)} hours, p90 ${p90.toFixed(1)} hours`);
      });
      body.push(s("text", { class: "mu", x: 6, y: CH - 10 }, "x: on-shift hours, claim → done · ▲ model work values"));
      chart.replaceChildren(...body);
      chart.setAttribute("aria-label", `Simulated output, not empirical data. Histogram of on-shift hours from claim to completion per job. ${desc.join(". ")}. ${st.open.size} jobs still open, excluded.`);
    }

    // ----- Controls: advance the paused clock in 2-hour steps on shift, skip nights and weekends -----
    const say = h("p", { class: "s-st-say", "aria-live": "polite" }, "Loading town…");
    const STEP = 7200 / 4320, MAXDAYS = 10;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const pad = n => String(n).padStart(2, "0");
    const DN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const clock = sec => `${DN[Math.floor(sec / DAY) % 7]}${sec >= WEEK ? " wk2" : ""} ${pad(Math.floor(sec % DAY / HOUR))}:${pad(Math.floor(sec % HOUR / 60))}`;
    function delta(v) {
      const snap = v.world.playbooks.snapshot(), now = snap.now, day = Math.floor(now / DAY), tod = now % DAY;
      const close = day * DAY + 17 * HOUR - 60;
      if (snap.onDuty && now < close - 600) return { dt: Math.min(STEP, (close - now) / 4320), end: false };
      let next = tod < 9 * HOUR ? day * DAY + 9 * HOUR : (day + 1) * DAY + 9 * HOUR;
      while (Math.floor(next / DAY) % 7 >= 5) next += DAY;
      return { dt: (next - now) / 4320, end: true };
    }
    function start() {
      const g = ++gen;
      busy = false; st = blank(); draw(); sync();
      say.textContent = "Loading town…";
      t.run(v => {
        if (g !== gen) return;
        listen(v);
        say.textContent = `Ready at ${clock(v.world.playbooks.snapshot().now)}, seed ${SEEDS[t.index]}. Press Run.`;
      });
    }
    async function run(days) {
      if (busy || st.days >= MAXDAYS) return;
      busy = true; sync();
      const g = gen;
      try {
        const live = await t.run((v, w) => ({ v, w }));
        if (g !== gen || !live) return;
        const goal = Math.min(MAXDAYS, st.days + days);
        let guard = 0;
        while (st.days < goal && g === gen && guard++ < 400) {
          const { dt, end } = delta(live.v);
          live.w.RepoTown.advanceTime("town", { game: dt });
          if (end) st.days++;
          draw();
          say.textContent = `Running… ${clock(live.v.world.playbooks.snapshot().now)} (simulated)`;
          await sleep(0);
        }
        if (g !== gen) return;
        say.textContent = `${st.days} working day${st.days > 1 ? "s" : ""}, seed ${SEEDS[t.index]}: ${st.done.review.length + st.done.code.length} jobs done, ${st.open.size} still open (excluded). Simulated.`;
      } finally { if (g === gen) { busy = false; sync(); } }
    }
    const run1 = button("Run 1 day", "play", { "aria-label": "Run 1 day: advance the town by one simulated working day and add finished jobs to the histogram", onclick: () => run(1) });
    const run5 = button("Run 5 days", "play", { class: "rt-btn rt-primary", "aria-label": "Run 5 days: advance the town by five simulated working days and add finished jobs to the histogram", onclick: () => run(5) });
    function sync() { for (const b of [run1, run5]) b.disabled = busy || st.days >= MAXDAYS; }

    draw();
    const stage = h("div", { class: "s-st-stage" }, t.el,
      h("div", { class: "s-st-row" }, run1, run5, tag("simulated"), say), chart);
    const out = slide({
      group: "communities",
      kicker: "Modeling developer communities · Statistical models",
      title: "Every draw is seeded and inspectable; arrivals and calibration are still open",
      lede: "What the engine samples today, what is still research, and a real run's task durations.",
      side: [inv],
      towns: [t],
      stage,
      enter: start,
      leave: () => { gen++; busy = false; off?.forEach(f => f()); off = null; },
      notes: "A two-column inventory of RepoTown's statistical models. Implemented: a seeded mulberry32 generator, with separate world, AI Credits, quality and Actions streams and per-decision keyed draws for playbooks so the same seed replays the same run; discrete weighted distributions for start delay and work (human coding 3, 6 or 18 hours, review 2, 3 or 7 hours, both times a PR-size multiplier, start delay 0, 2 or 8 hours with weights 50, 35 and 15); four-minute builds that flake 25 percent of the time, so attempts are geometric; defect injection at (100 minus quality) over 200 per behavior, with test detection at reach times assertion; normally distributed floor health per producer; log-normal AI Credit costs fitted to 219 gh-aw runs with 14 percent failures; overlap conflicts at 1 minus (1 minus p) to the k with p 0.30; task choice as a deterministic argmax of an exact score ratio with a seeded preference offset as the only noise; and productivity variation through skills, proficiency and 30-minute chances to enter flow at 1.5 times speed. Research directions: there is no arrival process for new work (a gap); only AI Credits and adoption are fitted to observed GitHub data; WIP and queue-length distributions, population-level sampling of profiles and in-town sensitivity sweeps are proposed. The demo is a real synthetic town with 36 residents, 120 small pull requests and 60 issues on a paused clock. Run advances it in two-hour steps on shift and records, for every claimed job, the on-shift hours until it completes, as two histograms for review and code jobs, with the model's work values marked as triangles; peaks sit about an hour to the right of them because setup, travel and validation are added, and delay draws of 2 or 8 hours spread the rest. Long code draws of 18 hours are often still open when a short run ends and are excluded, so the code tail is censored. Seeds 1 to 3 rerun the same town with different draws. This is simulated output of the model, not empirical data about developers.",
    });
    out.el.classList.add("s-com-stats");
    return out;
  },
});
