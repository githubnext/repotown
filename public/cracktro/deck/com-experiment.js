window.CracktroDeck.slide({
  id: "com-experiment",
  css: `
    .rt.s-com-experiment .rt-head p { margin-top: 8px; }
    .rt.s-com-experiment .rt-body { grid-template-columns: 720px 1fr; gap: 24px; }
    .s-com-experiment .rt-side { gap: 8px; }
    .s-com-experiment .s-cx-form { display: grid; grid-template-columns: 178px 128px 62px 1fr; gap: 0 10px; align-items: center; margin: 0; padding: 0; border: 0; }
    .s-com-experiment .s-cx-form label { font: 500 18px/1.2 var(--sans); color: var(--rt-fg); }
    .s-com-experiment .s-cx-form output { font: 700 18px/1.2 var(--mono); color: var(--rt-fg); font-variant-numeric: tabular-nums; text-align: right; }
    .s-com-experiment .s-cx-form code { font: 400 18px/1.2 var(--mono); color: var(--rt-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .s-com-experiment .s-cx-form input[type=range] { width: 100%; accent-color: #4493f8; height: 26px; margin: 0; }
    .s-com-experiment .s-cx-form input[type=range]:focus-visible, .s-com-experiment .s-cx-form input[type=number]:focus-visible { outline: 3px solid var(--rt-fg); outline-offset: 2px; }
    .s-com-experiment .s-cx-form input[type=number] { width: 100%; box-sizing: border-box; padding: 0 6px; border: 2px solid var(--rt-line); border-radius: 8px;
      background: var(--rt-panel-2); color: var(--rt-fg); font: 600 18px/1.3 var(--mono); }
    .s-com-experiment .s-cx-group { grid-column: 1 / -1; margin-top: 3px; color: var(--rt-muted); font: 600 18px/1.25 var(--mono); letter-spacing: .06em; text-transform: uppercase;
      display: flex; gap: 10px; align-items: center; border-bottom: 1px solid var(--rt-line); }
    .s-com-experiment .s-cx-group .rt-tag { font-size: 18px; padding: 0 8px; letter-spacing: 0; text-transform: none; border-width: 1.5px; }
    .s-com-experiment .s-cx-legend { margin: 0; color: var(--rt-muted); font: 400 18px/1.3 var(--mono); }
    .s-com-experiment .s-cx-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-com-experiment .rt-btn { font-size: 18px; padding: 6px 12px; }
    .s-com-experiment .s-cx-dirty { color: var(--rt-fg); font: 600 18px/1.2 var(--mono); }
    .s-com-experiment .s-cx-stage { display: grid; grid-template-rows: 1fr auto 318px; gap: 10px; min-height: 0; min-width: 0; }
    .s-com-experiment .s-cx-out { display: grid; grid-template-columns: 1fr 400px; gap: 14px; min-height: 0; }
    .s-com-experiment .s-cx-runrow { display: grid; grid-template-columns: auto 1fr; gap: 12px; align-items: center; }
        .s-com-experiment .s-cx-say { margin: 0; color: var(--rt-fg); font: 400 18px/1.3 var(--mono); min-height: 2.6em; }
    .s-com-experiment .s-cx-seed { display: inline-flex; gap: 8px; align-items: center; font: 500 18px/1.2 var(--sans); }
    .s-com-experiment .s-cx-seed input { width: 90px; padding: 2px 6px; border: 2px solid var(--rt-line); border-radius: 8px; background: var(--rt-panel-2); color: var(--rt-fg); font: 600 18px/1.3 var(--mono); }
    .s-com-experiment .s-cx-seed input:focus-visible { outline: 3px solid var(--rt-fg); outline-offset: 2px; }
    .s-com-experiment .s-cx-seed code { color: var(--rt-muted); font: 400 18px/1.2 var(--mono); }
    .s-com-experiment .s-cx-cfg { display: grid; grid-template-rows: auto 1fr; gap: 4px; min-height: 0; }
    .s-com-experiment .s-cx-cfg h3 { margin: 0; font: 600 18px/1.3 var(--mono); color: var(--rt-fg); }
    .s-com-experiment .s-cx-cfg .rt-code { padding: 6px 10px; font-size: 18px; line-height: 1.3; white-space: pre-wrap; overflow-wrap: anywhere; }
    .s-com-experiment .s-cx-chart { width: 100%; height: 100%; min-height: 0; display: block; }
    .s-com-experiment .s-cx-chart text { fill: var(--rt-fg); font: 400 18px var(--mono); }
    .s-com-experiment .s-cx-chart .mu { fill: #9198a1; }
    .s-com-experiment .s-cx-chart .ax { stroke: #9198a1; stroke-width: 1.5; }
    .s-com-experiment .s-cx-chart .grid { stroke: rgba(255,255,255,.14); stroke-width: 1; }
  `,
  build: (k) => {
    const { h, s, town, slide, tag, tags, code, button } = k;

    // ----- Controls: every one writes one real RepoTown config field -----
    const C = [
      { group: "Population" },
      { key: "n", label: "Developers", min: 4, max: 64, step: 4, value: 16, field: "data.people[]" },
      { key: "coders", label: "Coders share", min: 0, max: 10, step: 1, value: 4, field: "pb[code,repair]", mix: true },
      { key: "reviewers", label: "Reviewers share", min: 0, max: 10, step: 1, value: 3, field: "pb[review]", mix: true },
      { key: "generalists", label: "Generalists share", min: 0, max: 10, step: 1, value: 2, field: "pb[code,review,repair]", mix: true },
      { key: "delegators", label: "Delegators share", min: 0, max: 10, step: 1, value: 1, field: "pb[delegate,review]", mix: true },
      { key: "specialists", label: "Specialists", min: 0, max: 100, step: 10, value: 50, unit: "%", field: "dev.skills (1 domain)" },
      { group: "Behavior" },
      { key: "reviewPriority", label: "Review priority", min: 0, max: 30, step: 1, value: 5, field: "pb[review][].priority" },
      { key: "codePriority", label: "Coding priority", min: 0, max: 30, step: 1, value: 7, field: "pb[code,delegate][].priority" },
      { key: "risk", label: "Risk aversion", min: 0, max: 10, step: 1, value: 1, field: "dev.riskAversion" },
      { group: "Work arrival", gap: true },
      { key: "issues", label: "Backlog issues", min: 0, max: 150, step: 10, value: 60, field: "data.issues[]" },
      { key: "pulls", label: "Open PRs", min: 0, max: 40, step: 2, value: 12, field: "data.pulls[]" },
      { group: "Resources · review policy · incentives" },
      { key: "weeklyCoins", label: "Weekly coins", min: 0, max: 2000, step: 50, value: 400, field: "sim.weeklyCoins" },
      { key: "aic", label: "AIC budget", min: 100, max: 4000, step: 100, value: 2000, field: "game.economy.budget" },
      { key: "sessionLimit", label: "Session limit", min: 0, max: 8, step: 1, value: 2, field: "dev.sessionLimit" },
      { key: "requiredReviewers", label: "Required reviews", min: 1, max: 3, step: 1, value: 1, field: "sim.requiredReviewers" },
      { key: "reviewCoins", label: "Review coins", min: 0, max: 20, step: 1, value: 2, field: "sim.reviewCoins" },
      { key: "codeCoins", label: "Code coins", min: 0, max: 20, step: 1, value: 5, field: "sim.codeCoins" },
      { key: "seed", label: "Seed", min: 1, max: 9999, step: 1, value: 1, field: "game.seed", number: true },
    ];
    const CTRL = C.filter(c => c.key);
    const DEFAULTS = Object.fromEntries(CTRL.map(c => [c.key, c.value]));
    const inputs = {}, outs = {};
    let applied = { ...DEFAULTS };

    // ----- Seeded population generator (same idea as the population slide, driven by the controls) -----
    const DOMAINS = ["ui", "api", "db", "ops", "test", "a11y"];
    const DW = [30, 25, 12, 10, 13, 10];
    const TEAM = { ui: "web", a11y: "web", api: "platform", db: "platform", ops: "quality", test: "quality" };
    const NAMES = ("Ada Bo Cy Dee Eli Fay Gus Hal Ida Jo Kai Lu Max Nia Oz Pia Quin Rae Sol Tia Uma Vic Wen Xan Yui Zed " +
      "Abe Bea Cal Dot Eve Fin Gia Hu Ivo Jun Kit Lev Mei Ned Ola Pat Ren Sam Teo Ulf Val Wes Xia Yan Zoe Ari Ben Cleo Dax " +
      "Emi Flo Gil Hana Ike Jan Kim").split(" ");
    const AREA = { ui: ["Dialog", "Sidebar", "Search box", "Dark theme", "Date picker"], api: ["Webhook", "Pagination", "Rate limit", "Auth token", "Export"],
      db: ["Migration", "Index", "Backup", "Query plan", "Schema"], ops: ["Deploy", "Alert", "Cache", "Log rotation", "Autoscale"],
      test: ["Flaky test", "Fixture", "Snapshot", "Coverage", "E2E suite"], a11y: ["Focus ring", "Screen reader", "Contrast", "Keyboard trap", "Alt text"] };
    const WHAT = ["breaks on retry", "is slow", "needs docs", "drops data", "times out", "fails on mobile", "misreports", "needs cleanup"];
    const ARCH = [
      { key: "coders", label: "coders", books: ["code", "repair"] },
      { key: "reviewers", label: "reviewers", books: ["review"] },
      { key: "generalists", label: "generalists", books: ["code", "review", "repair"] },
      { key: "delegators", label: "delegators", books: ["delegate", "review"] },
    ];
    // Largest-remainder split of n developers by the four share weights.
    function split(v) {
      const w = ARCH.map(a => v[a.key]), total = w.reduce((a, b) => a + b, 0) || 1;
      const raw = w.map(x => v.n * x / total), out = raw.map(Math.floor);
      let left = v.n - out.reduce((a, b) => a + b, 0);
      const order = raw.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0]);
      for (const [, i] of order) if (left > 0 && w[i] > 0) { out[i]++; left--; }
      if (left > 0) out[1] += left;
      return out;
    }

    function build(v) {
      let seed = (v.seed * 2654435761) >>> 0 || 1;
      const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
      const pick = (list, w) => { let r = rnd() * w.reduce((a, b) => a + b, 0); return list[w.findIndex(x => (r -= x) < 0)] ?? list[0]; };
      const counts = split(v), people = [], developers = {}, members = ARCH.map(() => []);
      const special = Math.round(v.n * v.specialists / 100);
      const order = Array.from({ length: v.n }, (_, i) => i).sort(() => rnd() - 0.5);
      const isSpecial = new Set(order.slice(0, special));
      let i = 0;
      for (const [ai, a] of ARCH.entries()) {
        for (let j = 0; j < counts[ai]; j++, i++) {
          const id = `d${String(i + 1).padStart(2, "0")}`, main = DOMAINS[i % DOMAINS.length];
          people.push({ id, avatar: i % 2 ? "ducky" : "mona", label: NAMES[i], script: "idle" });
          developers[id] = {
            ...(isSpecial.has(i) && { skills: { [main]: 70 + Math.floor(rnd() * 26) } }),
            team: TEAM[main], riskAversion: v.risk, sessionLimit: v.sessionLimit,
            proficiency: pick(["learning", "practiced", "experienced"], [1, 3, 2]),
          };
          members[ai].push(id);
        }
      }
      const issues = Array.from({ length: v.issues }, (_, n) => {
        const domain = pick(DOMAINS, DW), pr = rnd();
        return { id: `i${n + 1}`, number: 200 + n, title: `${AREA[domain][n % 5]} ${WHAT[Math.floor(rnd() * WHAT.length)]}`, state: "open",
          labels: [pr < 0.08 ? "security" : pr < 0.33 ? "ux" : "bug"], work: { domain, priority: pr < 0.08 ? "security" : pr < 0.33 ? "ux" : "maintenance" } };
      });
      const pulls = Array.from({ length: v.pulls }, (_, n) => {
        const domain = pick(DOMAINS, DW);
        return { id: `p${n + 1}`, number: 120 + n, title: `${AREA[domain][(n + 2) % 5]} fix`, state: "open",
          author: n % 3 ? "copilot" : n % 2 ? "ducky" : "mona", checks: rnd() < 0.2 ? "failure" : "success",
          size: [40, 160, 420][Math.floor(rnd() * 3)], work: { domain } };
      });
      const prio = { review: v.reviewPriority, code: v.codePriority, delegate: v.codePriority };
      const playbooks = ["code", "repair", "review", "delegate"].map(book => {
        const ids = ARCH.flatMap((a, ai) => a.books.includes(book) ? members[ai] : []);
        return ids.length ? { manifest: `town.${book}`, developers: ids.map(id => book in prio ? { id, priority: prio[book] } : id) } : null;
      }).filter(Boolean);
      return {
        counts, ids: people.map(p => p.id),
        config: {
          data: { name: `demo/experiment-${v.seed}`, branch: { name: "main", status: "success" }, issues, pulls, people },
          game: { game: "town", seed: `experiment-${v.seed}`, economy: { budget: v.aic },
            simulation: { weeklyCoins: v.weeklyCoins, reviewCoins: v.reviewCoins, codeCoins: v.codeCoins, requiredReviewers: v.requiredReviewers, developers } },
          playbooks,
          view: { sound: false, minimap: false },
        },
      };
    }
    // Short values stay on one line so the config reads at a glance.
    function compact(v, ind = "") {
      const one = JSON.stringify(v);
      if (one.length + ind.length <= 36 || v === null || typeof v !== "object") return one.replace(/":/g, '": ').replace(/,"/g, ', "');
      const inner = ind + "  ", arr = Array.isArray(v);
      const parts = arr ? v.map(x => inner + compact(x, inner)) : Object.entries(v).map(([key, x]) => `${inner}${JSON.stringify(key)}: ${compact(x, inner)}`);
      return `${arr ? "[" : "{"}\n${parts.join(",\n")}\n${ind}${arr ? "]" : "}"}`;
    }
    // What the viewer sees: the real config with long arrays abbreviated.
    function summary(cfg) {
      const more = (list, n = 1) => list.length > n ? [...list.slice(0, n), `… ${list.length - n} more`] : list;
      const devs = Object.entries(cfg.game.simulation.developers);
      return {
        data: { name: cfg.data.name, people: `${cfg.data.people.length} residents`, issues: `${cfg.data.issues.length} open`, pulls: `${cfg.data.pulls.length} open` },
        game: { ...cfg.game, simulation: { ...cfg.game.simulation,
          developers: Object.fromEntries([...devs.slice(0, 1), ...(devs.length > 1 ? [["…", `${devs.length - 1} more`]] : [])]) } },
        playbooks: cfg.playbooks.map(p => ({ manifest: p.manifest, developers: more(p.developers) })),
      };
    }

    let exp = build(applied);
    const t = town({ title: "demo/experiment · paused clock", config: exp.config, flags: ["cityTime"],
      hint: "Apply rebuilds this town from the config shown below. Clock paused at Monday 09:00." });

    // ----- Form -----
    const fmt = c => c.mix ? null : `${inputs[c.key].value}${c.unit ?? ""}`;
    function mixText() {
      const v = read(), counts = split(v);
      for (const [i, a] of ARCH.entries()) {
        outs[a.key].textContent = String(counts[i]);
        inputs[a.key].setAttribute("aria-valuetext", `weight ${v[a.key]}, ${counts[i]} ${a.label}`);
      }
    }
    const read = () => Object.fromEntries(CTRL.map(c => [c.key, Math.min(c.max, Math.max(c.min, Math.round(Number(inputs[c.key].value) || c.min)))]));
    const dirty = h("span", { class: "s-cx-dirty" });
    function changed() {
      for (const c of CTRL) if (!c.mix) outs[c.key].textContent = fmt(c);
      mixText();
      const v = read(), diff = CTRL.filter(c => v[c.key] !== applied[c.key]).length;
      dirty.textContent = diff ? ` · ${diff} change${diff > 1 ? "s" : ""}` : "";
    }
    let seedBox = null;
    const form = h("form", { class: "s-cx-form", "aria-label": "Experiment settings; each maps to a RepoTown config field", onsubmit: e => { e.preventDefault(); apply(); } },
      C.flatMap(c => {
        if (c.group) return [h("div", { class: "s-cx-group", role: "heading", "aria-level": "3" }, c.group, c.gap && tag("gap"),
          c.gap && h("span", { class: "s-cx-gapnote" }, "fixed backlog, no arrival rate"))];
        const id = `s-cx-${c.key}`;
        if (c.number) {
          inputs[c.key] = h("input", { id, type: "number", min: c.min, max: c.max, step: c.step, value: c.value, "aria-describedby": `${id}-f`, oninput: changed });
          outs[c.key] = h("output", { hidden: true });
          seedBox = h("span", { class: "s-cx-seed" }, h("label", { for: id }, c.label), inputs[c.key], h("code", { id: `${id}-f` }, c.field));
          return [];
        }
        inputs[c.key] = h("input", { id, type: c.number ? "number" : "range", min: c.min, max: c.max, step: c.step, value: c.value,
          "aria-describedby": `${id}-f`, oninput: changed, onchange: changed });
        outs[c.key] = h("output", { for: id }, c.mix ? "" : `${c.value}${c.unit ?? ""}`);
        return [h("label", { for: id }, c.label), inputs[c.key], outs[c.key], h("code", { id: `${id}-f`, title: c.field }, c.field)];
      }));
    const legend = h("p", { class: "s-cx-legend" }, "sim=game.simulation · dev=sim.developers[id] · pb[x]=playbooks[town.x].developers");

    // ----- Sampling every 2 simulated hours on shift -----
    const STEP = 7200 / 4320; // two simulated hours in game seconds (1 day = 20 game seconds)
    const MAX = 40;           // ten working days
    const blank = () => ({ series: [], started: new Set(), seen: new Set(), merged: 0, lastMerged: 0 });
    let st = blank(), gen = 0, busy = false;
    const pad = n => String(n).padStart(2, "0");
    const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const clock = sec => `Wk ${Math.floor(sec / 604800) + 1} ${DAYS[Math.floor(sec / 86400) % 7]} ${pad(Math.floor(sec % 86400 / 3600))}:${pad(Math.floor(sec % 3600 / 60))}`;

    function sample(v, w) {
      const snap = v.world.playbooks.snapshot();
      for (const e of snap.trace) {
        const key = JSON.stringify([e.type, e.time, e.owner, e.target, e.action]);
        if (st.seen.has(key)) continue;
        st.seen.add(key);
        if (e.type === "claimed" && (e.action === "code" || e.action === "delegate")) st.started.add(e.target);
      }
      let idle = 0;
      for (const id of exp.ids) {
        const now = v.world.playbooks.status(id);
        if (!now || (!now.paused && !now.doing && !now.sessions?.length && !now.awaitingCI)) idle++;
      }
      const merged = snap.stats.merges;
      const row = { at: snap.now, throughput: merged - st.lastMerged, backlog: applied.issues - st.started.size,
        wip: w.RepoTown.query("town", "state").vitals?.openPulls ?? 0, idle };
      st.lastMerged = merged; st.merged = merged;
      return { snap, row };
    }
    function tick(v, w) {
      const snap = v.world.playbooks.snapshot(), now = snap.now, day = Math.floor(now / 86400), tod = now % 86400;
      // Last step of the day stops at 16:59 so the sample still sees residents on shift.
      const close = day * 86400 + 17 * 3600 - 60;
      if (snap.onDuty && now < close - 600) {
        w.RepoTown.advanceTime("town", { game: Math.min(STEP, (close - now) / 4320) });
        st.series.push(sample(v, w).row);
        return;
      }
      let next = tod < 9 * 3600 ? day * 86400 + 9 * 3600 : (day + 1) * 86400 + 9 * 3600;
      while (Math.floor(next / 86400) % 7 >= 5) next += 86400;
      w.RepoTown.advanceTime("town", { game: (next - now) / 4320 });
    }

    // ----- Chart: four small multiples, monochrome lines, distinct markers, direct value labels -----
    const M = [
      { key: "throughput", label: "Throughput (merged/2h)", mark: "circle" },
      { key: "backlog", label: "Backlog (not started)", mark: "square" },
      { key: "wip", label: "WIP (open PRs)", mark: "tri" },
      { key: "idle", label: "Idle residents", mark: "diamond" },
    ];
    const CW = 640, CH = 318, PW = 310, PH = 159, PL = 44, PR = 56, PT = 30, PB = 26;
    const chart = s("svg", { class: "s-cx-chart", viewBox: `0 0 ${CW} ${CH}`, preserveAspectRatio: "xMinYMin meet", role: "img" });
    const marker = (m, cx, cy) => m === "circle" ? s("circle", { cx, cy, r: 5, fill: "#e6edf3" })
      : m === "square" ? s("rect", { x: cx - 5, y: cy - 5, width: 10, height: 10, fill: "#0d1117", stroke: "#e6edf3", "stroke-width": 2.5 })
        : m === "tri" ? s("path", { d: `M${cx} ${cy - 6}L${cx + 6} ${cy + 5}L${cx - 6} ${cy + 5}Z`, fill: "#e6edf3" })
          : s("path", { d: `M${cx} ${cy - 6}L${cx + 6} ${cy}L${cx} ${cy + 6}L${cx - 6} ${cy}Z`, fill: "#0d1117", stroke: "#e6edf3", "stroke-width": 2.5 });
    function draw() {
      const n = st.series.length, span = Math.max(8, n), body = [];
      for (const [i, m] of M.entries()) {
        const ox = (i % 2) * (PW + 20), oy = Math.floor(i / 2) * PH;
        const vals = st.series.map(r => r[m.key]);
        const top = Math.max(m.key === "idle" ? applied.n : m.key === "backlog" ? Math.max(1, applied.issues) : 4, ...vals);
        const x0 = ox + PL, x1 = ox + PW - PR, y0 = oy + PT, y1 = oy + PH - PB;
        const x = j => x0 + (x1 - x0) * (j + 1) / span, y = val => y1 - (y1 - y0) * val / top;
        body.push(s("text", { x: ox, y: oy + 20 }, m.label),
          s("text", { class: "mu", x: x0 - 6, y: y0 + 12, "text-anchor": "end" }, String(top)),
          s("text", { class: "mu", x: x0 - 6, y: y1, "text-anchor": "end" }, "0"),
          s("line", { class: "ax", x1: x0, y1: y0, x2: x0, y2: y1 }), s("line", { class: "ax", x1: x0, y1, x2: x1, y2: y1 }));
        for (let d = 4; d < span; d += 4) body.push(s("line", { class: "grid", x1: x(d - 1) + (x1 - x0) / span / 2, y1: y0, x2: x(d - 1) + (x1 - x0) / span / 2, y2: y1 }));
        if (i >= 2) body.push(s("text", { class: "mu", x: x0, y: y1 + 20 }, n ? `${Math.ceil(n / 4)} day${n > 4 ? "s" : ""}` : "day 1"));
        if (!n) { if (i === 0) body.push(s("text", { class: "mu", x: x0 + 8, y: y0 + 40 }, "Press Run")); continue; }
        body.push(s("path", { d: vals.map((val, j) => `${j ? "L" : "M"}${x(j).toFixed(1)} ${y(val).toFixed(1)}`).join(""),
          fill: "none", stroke: "#e6edf3", "stroke-width": 2.5 }));
        if (n <= 12) vals.forEach((val, j) => body.push(marker(m.mark, x(j), y(val))));
        else body.push(marker(m.mark, x(n - 1), y(vals[n - 1])));
        body.push(s("text", { x: x1 + 8, y: Math.min(y1, Math.max(y0 + 12, y(vals[n - 1]) + 6)) }, String(vals[n - 1])));
      }
      chart.replaceChildren(...body);
      const r = st.series[n - 1];
      chart.setAttribute("aria-label", r ? `Simulated metrics at ${clock(r.at)}, sampled every 2 hours on shift: ${M.map(m => `${m.label} ${r[m.key]}`).join("; ")}.`
        : "Simulated metrics chart: throughput, backlog, work in progress and idle residents. No samples yet; press Run.");
    }

    // ----- Readout, config view, buttons -----
    const say = h("p", { class: "s-cx-say", "aria-live": "polite" }, "Loading the town…");
    const cfgBox = h("div", { class: "s-cx-cfg" }, h("h3", {}, "Applied config (arrays abbreviated)"));
    let pre = null;
    function showConfig() {
      const next = code(compact(summary(exp.config)), { "aria-label": "Applied RepoTown configuration, arrays abbreviated" });
      if (pre) pre.replaceWith(next); else cfgBox.append(next);
      pre = next;
    }
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    function describe() {
      const c = exp.counts;
      return `${applied.n} residents (${ARCH.map((a, i) => `${c[i]} ${a.label}`).join(", ")}), ${applied.issues} issues, ${applied.pulls} PRs, seed ${applied.seed}.`;
    }
    function start() {
      const g = ++gen;
      busy = false; st = blank(); draw(); sync();
      say.textContent = "Loading the town…";
      t.run((v, w) => ({ v, w })).then(live => {
        if (g !== gen || !live) return;
        sample(live.v, live.w);
        say.textContent = `Ready: ${describe()} Press Run.`;
        sync();
      });
    }
    function apply() {
      applied = read();
      for (const c of CTRL) inputs[c.key].value = applied[c.key];
      exp = build(applied);
      showConfig(); changed();
      t.setVariant({ config: exp.config, flags: ["cityTime"] });
      start();
    }
    async function run(days) {
      if (busy || st.series.length >= MAX) return;
      busy = true; sync();
      const g = gen;
      try {
        const live = await t.run((v, w) => ({ v, w }));
        if (g !== gen || !live) return;
        const goal = Math.min(MAX, st.series.length + days * 4);
        let guard = 0;
        while (st.series.length < goal && g === gen && guard++ < 200) {
          tick(live.v, live.w);
          draw();
          say.textContent = `Running… ${clock(live.v.world.playbooks.snapshot().now)} (simulated)`;
          await sleep(0);
        }
        if (g !== gen) return;
        const r = st.series[st.series.length - 1], merged = st.series.reduce((a, b) => a + b.throughput, 0);
        say.textContent = `${clock(r.at)}: ${merged} PRs merged so far, backlog ${r.backlog}, ${r.wip} open PRs, ${r.idle} of ${applied.n} idle. Simulated.`;
      } finally { busy = false; sync(); }
    }
    const applyB = button("Apply", "play", { class: "rt-btn rt-primary", title: "Rebuild the config from the settings and reload the town", onclick: apply });
    applyB.append(dirty);
    const resetB = button("Reset", "reset", { "aria-label": "Reset: restore every setting to its default and reload the town",
      onclick: () => { for (const c of CTRL) inputs[c.key].value = DEFAULTS[c.key]; apply(); } });
    const run1 = button("Run 1 day", "play", { "aria-label": "Run 1 day: advance one simulated working day, sampling every 2 hours", onclick: () => run(1) });
    const run3 = button("Run 3 days", "play", { "aria-label": "Run 3 days: advance three simulated working days, sampling every 2 hours", onclick: () => run(3) });
    function sync() { for (const b of [run1, run3]) b.disabled = busy || st.series.length >= MAX; applyB.disabled = busy; resetB.disabled = busy; }

    exp = build(applied);
    showConfig(); changed(); draw();

    const stage = h("div", { class: "s-cx-stage" }, t.el,
      h("div", { class: "s-cx-runrow" }, h("div", { class: "s-cx-row" }, run1, run3, tags("simulated")), say),
      h("div", { class: "s-cx-out" }, chart, cfgBox));
    const out = slide({
      group: "communities",
      kicker: "Modeling developer communities · experiment builder",
      title: "Turn a community question into a seeded, repeatable experiment",
      lede: "Set population, behavior, work, resources and policy; every knob is a real config field.",
      side: [h("div", { class: "s-cx-row" }, seedBox, applyB, resetB, tags("implemented")), form, legend,
        h("p", { class: "s-cx-legend" }, tag("gap"), " The AIC budget pays Actions factories; Delegate sessions are not charged to it.")],
      stage,
      enter: () => { t.enter(); start(); },
      leave: () => { gen++; t.leave(); },
      notes: "An experiment builder for a synthetic town. On the left, every setting writes one real RepoTown configuration field, shown next to it: the number of developers becomes the resident list; four share weights split them into coders with the Code and Repair playbooks, reviewers with Review, generalists with Code, Review and Repair, and delegators with Delegate and Review; the specialist share gives that fraction a single-domain skill map; personal priorities for review and coding go on each playbook binding; risk aversion and the agent-session limit go on each developer profile; backlog issues and open pull requests set the starting work; weekly coins, required reviewers, and review and code coins are simulation settings; the AI Credit budget is the town economy's monthly budget, which pays for Actions factories; the seed drives both the generator and the engine. Apply rebuilds the configuration, shows it abbreviated, and reloads the town from it. Run advances the paused clock in two-hour steps on shift and plots throughput, backlog, open pull requests and idle residents. Work arrival is the one missing piece: the backlog is fixed, so there is no arrival-rate generator yet. All outcomes are simulated by RepoTown's models.",
    });
    out.el.classList.add("s-com-experiment");
    return out;
  },
});
