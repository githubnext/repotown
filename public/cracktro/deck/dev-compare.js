window.CracktroDeck.slide({
  id: "dev-compare",
  css: `
    .s-dev-compare .rt-body { grid-template-columns: 1fr; grid-template-rows: minmax(0, 1fr) auto; gap: 14px; }
    .s-dev-compare .s-dcm-towns { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; min-height: 0; }
    .s-dev-compare .s-dcm-towns .rt-town { min-height: 0; }
    .s-dev-compare .s-dcm-low { display: grid; grid-template-columns: 380px 1fr 560px; gap: 22px; align-items: start; }
    .s-dev-compare .s-dcm-ctl { display: flex; flex-direction: column; gap: 8px; }
    .s-dev-compare .s-dcm-ctl .rt-tags, .s-dev-compare .s-dcm-btns { display: flex; flex-wrap: wrap; gap: 8px; }
    .s-dev-compare .s-dcm-say { margin: 0; min-height: 4em; max-height: 8em; overflow: hidden; color: var(--rt-fg); font: 400 18px/1.33 var(--mono); }
    .s-dev-compare table { width: 100%; border-collapse: collapse; font: 400 18px/1.15 var(--mono); color: var(--rt-fg); }
    .s-dev-compare th, .s-dev-compare td { padding: 2px 8px; text-align: right; border-bottom: 1px solid rgba(255,255,255,.12); white-space: nowrap; }
    .s-dev-compare th:first-child, .s-dev-compare td:first-child { text-align: left; }
    .s-dev-compare thead th { color: var(--rt-muted); font-weight: 600; }
    .s-dev-compare tr.s-dcm-key td { font-weight: 700; }
    .s-dev-compare .s-dcm-chart { width: 100%; height: auto; display: block; }
    .s-dev-compare .s-dcm-chart text { fill: var(--rt-fg); font: 400 18px var(--mono); }
    .s-dev-compare .s-dcm-chart .mu { fill: #9198a1; }
    .s-dev-compare .s-dcm-chart .seg { stroke: #e6edf3; stroke-width: 1.5; }
    .s-dev-compare .s-dcm-chart .in { paint-order: stroke; stroke: #0d1117; stroke-width: 5px; font-weight: 700; }
  `,
  build: (k) => {
    const { h, s, town, tags, button, slide } = k;
    const DAY = 20, STEP = 0.5, MAX_DAYS = 14;
    const ISSUES = [
      ["Export button does nothing on Safari", "ui"], ["Crash when the CSV has an empty row", "api"],
      ["Dark mode loses the focus ring", "ui"], ["Timezone shown as UTC in receipts", "api"],
      ["Search ignores accents", "api"], ["Pagination skips the last page", "ui"],
      ["Avatar upload rejects PNG files", "api"], ["Date picker opens off screen", "ui"],
      ["Settings page forgets the language", "ui"], ["Invoice total rounds the wrong way", "api"],
    ].map(([title, domain], i) => ({ id: `i${i + 1}`, number: 41 + i, title, state: "open", labels: ["bug"], work: { domain } }));
    const PEOPLE = [["ada", "mona", "Ada"], ["bo", "ducky", "Bo"], ["cy", "mona", "Cy"], ["dee", "ducky", "Dee"]]
      .map(([id, avatar, label]) => ({ id, avatar, label, script: "idle" }));
    const IDS = PEOPLE.map(p => p.id), NAME = Object.fromEntries(PEOPLE.map(p => [p.id, p.label]));
    const developers = Object.fromEntries(IDS.map(id => [id, { skills: { ui: 80, api: 80 }, team: "web" }]));
    const ALL = ["code", "review", "repair"];
    // Identical data, profiles and seed; a team only changes which starter playbooks each resident holds.
    const TEAMS = [
      { label: "Generalists", roles: { ada: ALL, bo: ALL, cy: ALL, dee: ALL }, desc: "all 4 code, review and repair" },
      { label: "Specialists", roles: { ada: ["code", "repair"], bo: ["code", "repair"], cy: ["review"], dee: ["review"] },
        desc: "Ada, Bo code + repair · Cy, Dee review" },
      { label: "One reviewer", roles: { ada: ["code", "repair"], bo: ["code", "repair"], cy: ["code", "repair"], dee: ["review"] },
        desc: "Ada, Bo, Cy code + repair · Dee reviews" },
    ];
    const configOf = team => ({
      data: { name: "demo/team-10", branch: { name: "main", status: "success" }, issues: ISSUES, people: PEOPLE },
      game: { game: "town", seed: "dev-compare", simulation: { meetings: [], requiredReviewers: 1, developers } },
      playbooks: ALL.map(verb => ({ manifest: `town.${verb}`, developers: IDS.filter(id => team.roles[id].includes(verb)) }))
        .filter(b => b.developers.length),
      view: { sound: false, minimap: false },
    });
    for (const team of TEAMS) team.town = town({ title: team.label, config: configOf(team), flags: ["cityTime"], hint: team.desc });

    // ----- Readout -----
    const KINDS = ["code", "review", "repair", "idle"];
    const blank = () => ({ claims: { code: 0, review: 0, repair: 0 }, opened: 0, reviews: 0, changes: 0, merged: 0, coins: 0,
      time: { code: 0, review: 0, repair: 0, idle: 0 }, seen: new Set() });
    let stats = TEAMS.map(blank), days = 0;
    const pct = (st, kind) => { const all = KINDS.reduce((n, x) => n + st.time[x], 0); return all ? Math.round(100 * st.time[kind] / all) : 0; };
    const rows = h("tbody");
    const table = h("table", { "aria-label": "Simulated outcomes per team after the same game time" },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Simulated"), TEAMS.map(t => h("th", { scope: "col" }, t.label)))), rows);
    const line = (name, f, key) => h("tr", key ? { class: "s-dcm-key" } : {}, h("td", {}, name), stats.map(st => h("td", {}, f(st))));
    function render() {
      rows.replaceChildren(
        line("Claims code · review · repair", st => `${st.claims.code} · ${st.claims.review} · ${st.claims.repair}`),
        line("PRs opened", st => String(st.opened)),
        line("Reviews (changes asked)", st => `${st.reviews} (${st.changes})`),
        line("PRs merged", st => `${st.merged} / ${ISSUES.length}`, true),
        line("Payroll coins paid", st => String(st.coins)),
        line("Idle on shift", st => `${pct(st, "idle")}%`, true));
      drawChart();
    }

    // ----- Chart: share of on-shift resident time, one stacked bar per team; patterns + in-bar labels, not color -----
    const W = 560, L = 150, R = 10, T = 30, BAR = 38, GAP = 18, LEG = 40;
    const H = T + TEAMS.length * (BAR + GAP) + LEG;
    const FILL = { code: "url(#s-dcm-solid)", review: "url(#s-dcm-hatch)", repair: "url(#s-dcm-dots)", idle: "#0d1117" };
    const NAMES = { code: "coding", review: "reviewing", repair: "repairing", idle: "idle" };
    const defs = () => s("defs", {},
      s("pattern", { id: "s-dcm-solid", width: 8, height: 8, patternUnits: "userSpaceOnUse" }, s("rect", { width: 8, height: 8, fill: "#4493f8" })),
      s("pattern", { id: "s-dcm-hatch", width: 10, height: 10, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
        s("rect", { width: 10, height: 10, fill: "#1a3a2a" }), s("rect", { width: 4, height: 10, fill: "#3fb950" })),
      s("pattern", { id: "s-dcm-dots", width: 10, height: 10, patternUnits: "userSpaceOnUse" },
        s("rect", { width: 10, height: 10, fill: "#3a2f12" }), s("circle", { cx: 5, cy: 5, r: 2.6, fill: "#e3b341" })));
    const chart = s("svg", { class: "s-dcm-chart", viewBox: `0 0 ${W} ${H}`, role: "img" });
    function drawChart() {
      const span = W - L - R;
      chart.setAttribute("aria-label", `Share of on-shift resident time, simulated. ${stats.map((st, i) =>
        `${TEAMS[i].label}: ${KINDS.map(x => `${NAMES[x]} ${pct(st, x)}%`).join(", ")}`).join(". ")}.`);
      const bars = stats.map((st, i) => {
        const y = T + i * (BAR + GAP);
        let x = L;
        return [s("text", { x: 0, y: y + BAR / 2 + 6 }, TEAMS[i].label),
          KINDS.map(kind => {
            const p = pct(st, kind), w = span * p / 100, x0 = x;
            x += w;
            if (!w) return [];
            return [s("rect", { class: "seg", x: x0, y, width: w, height: BAR, fill: FILL[kind] }),
              w >= 34 ? s("text", { class: "in", x: x0 + w / 2, y: y + BAR / 2 + 6, "text-anchor": "middle" }, `${p}`) : []];
          })];
      });
      const ly = H - 12;
      const legend = KINDS.map((kind, i) => {
        const x = i * 140;
        return [s("rect", { class: "seg", x, y: ly - 16, width: 20, height: 20, fill: FILL[kind] }),
          s("text", { x: x + 26, y: ly }, NAMES[kind])];
      });
      chart.replaceChildren(...[defs(), s("text", { x: 0, y: 18 }, "On-shift time, % (simulated)"),
        days ? bars : s("text", { class: "mu", x: L, y: T + BAR }, "Run a day to fill the bars"), legend].flat(4));
    }

    // ----- Drive all three towns by the same game time and sample each resident's activity -----
    const say = h("p", { class: "s-dcm-say", "aria-live": "polite" }, "Loading three towns…");
    let gen = 0, busy = false;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const still = () => window.CracktroDeck.reducedMotion?.() || matchMedia("(prefers-reduced-motion: reduce)").matches;
    const all = () => Promise.all(TEAMS.map(t => t.town.run((v, w) => ({ v, w }))));
    function sample({ v }, i) {
      const board = v.world.playbooks, snap = board.snapshot(), st = stats[i];
      if (!snap) return;
      for (const e of snap.trace) {
        const key = JSON.stringify([e.type, e.time, e.owner, e.target, e.action, e.result]);
        if (st.seen.has(key)) continue;
        st.seen.add(key);
        if (e.type === "claimed" && e.action in st.claims) st.claims[e.action]++;
        if (e.type === "completed" && e.action === "review" && e.result === "Changes requested") st.changes++;
      }
      Object.assign(st, { opened: snap.stats.submissions, reviews: snap.stats.reviews, merged: snap.stats.merges, coins: snap.payroll.paid });
      if (!snap.onDuty) return;
      for (const id of IDS) {
        const now = board.status(id);
        if (!now || now.paused) continue;
        const act = now.doing?.action;
        st.time[act in st.time ? act : "idle"]++;
      }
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
            for (let q = 0; q < DAY / STEP; q++) { l.w.RepoTown.advanceTime("town", { game: STEP }); sample(l, i); }
          }
          days++;
          say.textContent = `Day ${days}: ${TEAMS.map((t, i) => `${t.label} ${stats[i].merged} merged`).join(", ")}.`;
          render();
          if (!still()) await sleep(120);
        }
        if (g !== gen) return;
        const best = key => TEAMS[stats.map((st, i) => [key(st), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1])[0][1]].label;
        say.textContent = `Day ${days}: most merged ${best(st => st.merged)}; most idle ${best(st => pct(st, "idle"))}; ` +
          `open PRs waiting ${stats.map((st, i) => `${TEAMS[i].label} ${st.opened - st.merged}`).join(", ")}.`;
      } finally { busy = false; sync(); }
    }
    const day = button("Run 1 day", "play", { "aria-label": "Advance all three towns by one game day", onclick: () => run(1) });
    const week = button("Run 1 week", "play", { class: "rt-btn rt-primary", "aria-label": "Advance all three towns by one game week, day by day", onclick: () => run(7) });
    const again = button("Reset all", "reset", { "aria-label": "Reload all three towns from the same starting configuration and clear the results",
      onclick: () => { for (const t of TEAMS) t.town.reset(); start(); } });
    function sync() { day.disabled = week.disabled = busy || days >= MAX_DAYS; }

    function start() {
      const g = ++gen;
      busy = false; days = 0;
      stats = TEAMS.map(blank); render(); sync();
      say.textContent = "Loading three towns…";
      all().then(live => {
        if (g !== gen) return;
        live.forEach(sample);
        render();
        say.textContent = "Monday 09:00 in all three: 10 open bugs, 4 equally skilled residents, one seed. Run a week.";
      });
    }

    const stage = h("div", { style: "display: contents" },
      h("div", { class: "s-dcm-towns" }, TEAMS.map(t => t.town.el)),
      h("div", { class: "s-dcm-low" },
        h("div", { class: "s-dcm-ctl" },
          tags("implemented", "simulated"),
          h("div", { class: "s-dcm-btns", role: "group", "aria-label": "Advance all three towns equally" }, day, week, again),
          say),
        table, chart));

    const out = slide({
      group: "developers",
      kicker: "Programming the developers · compare policies",
      title: "Same four people, different roles: compare what each team ships",
      lede: "Identical data, skills and seed. Only the playbooks each resident holds differ.",
      layout: "wide",
      stage,
      towns: TEAMS.map(t => t.town),
      enter: start,
      leave: () => { gen++; },
      notes: "Three synthetic towns, all demo/team-10 with the same ten open bugs, the same four residents (Ada, Bo, Cy, Dee) with identical skills and team, and the same seed. The only difference is policy: which starter playbooks each resident holds. Generalists: everyone holds town.code, town.review and town.repair. Specialists: Ada and Bo code and repair, Cy and Dee only review. One reviewer: Ada, Bo and Cy code and repair, Dee is the only reviewer. The buttons advance all three paused clocks by the same game time, one day is 20 game seconds. The table reads each town's playbook board: claims by kind, pull requests opened, reviews and requested changes, merges and payroll coins paid. The chart samples every resident every 36 simulated minutes during working hours and shows how on-shift time splits between coding, reviewing, repairing and idle, including waiting for CI. All outcomes are simulated by RepoTown's models, not measurements of real teams; the point is that a resident's responsibilities are a policy you can program and compare.",
    });
    out.el.classList.add("s-dev-compare");
    return out;
  },
});
