window.CracktroDeck.slide({
  id: "eco-debt",
  css: `
    .rt.rt-wide.s-eco-debt .rt-body { grid-template-columns: minmax(0, 1fr) 560px; grid-template-rows: minmax(0, 1fr); gap: 22px; }
    .s-eco-debt .s-ed-left { display: grid; grid-template-rows: minmax(0, 1fr) auto; gap: 8px; min-height: 0; }
    .s-eco-debt .s-ed-towns { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; min-height: 0; }
    .s-eco-debt .s-ed-towns .rt-town { min-height: 0; }
    .s-eco-debt .s-ed-cfg { display: grid; grid-template-columns: auto 1fr; gap: 20px; align-items: start; }
    .s-eco-debt .s-ed-cfg pre { margin: 0; font-size: 18px; line-height: 1.2; padding-block: 10px; }
    .s-eco-debt .s-ed-cfg p { margin: 0 0 8px; color: var(--rt-muted); font-size: 18px; line-height: 1.35; }
    .s-eco-debt .s-ed-cfg b { color: var(--rt-fg); font-weight: 600; }
    .s-eco-debt .s-ed-cfg a { color: #4493f8; }
    .s-eco-debt .s-ed-right { display: flex; flex-direction: column; gap: 10px; min-height: 0; }
    .s-eco-debt .s-ed-right .rt-tags, .s-eco-debt .s-ed-btns { display: flex; flex-wrap: wrap; gap: 8px; }
    .s-eco-debt .s-ed-pick { display: flex; align-items: center; gap: 8px; color: var(--rt-fg); font: 400 18px var(--sans); }
    .s-eco-debt .s-ed-pick select { flex: 1; min-width: 0; font: 400 18px var(--mono); background: #161b22; color: var(--rt-fg); border: 1px solid #3d444d; border-radius: 6px; padding: 4px 6px; }
    .s-eco-debt .s-ed-say { margin: 0; min-height: 4em; max-height: 4em; overflow: hidden; color: var(--rt-fg); font: 400 18px/1.33 var(--mono); }
    .s-eco-debt table { width: 100%; border-collapse: collapse; font: 400 18px/1.15 var(--mono); color: var(--rt-fg); }
    .s-eco-debt th, .s-eco-debt td { padding: 3px 8px; text-align: right; border-bottom: 1px solid rgba(255,255,255,.12); white-space: nowrap; }
    .s-eco-debt th:first-child, .s-eco-debt td:first-child { text-align: left; }
    .s-eco-debt thead th { color: var(--rt-muted); font-weight: 600; }
    .s-eco-debt tr.s-ed-key td { font-weight: 700; }
    .s-eco-debt .s-ed-chart { width: 100%; height: auto; display: block; }
    .s-eco-debt .s-ed-chart text { fill: var(--rt-fg); font: 400 18px var(--mono); }
    .s-eco-debt .s-ed-chart .mu { fill: #9198a1; }
    .s-eco-debt .s-ed-chart .ax { stroke: #9198a1; stroke-width: 1.5; }
    .s-eco-debt .s-ed-chart .grid { stroke: rgba(255,255,255,.12); stroke-width: 1; }
    .s-eco-debt .s-ed-chart .ln { fill: none; stroke-width: 3; }
    .s-eco-debt .s-ed-chart .k0 { stroke: #e3b341; } .s-eco-debt .s-ed-chart .f0 { fill: #e3b341; }
    .s-eco-debt .s-ed-chart .k1 { stroke: #4493f8; stroke-dasharray: 10 6; } .s-eco-debt .s-ed-chart .f1 { fill: #4493f8; }
    .s-eco-debt .s-ed-chart .lbl { paint-order: stroke; stroke: #0d1117; stroke-width: 6px; }
  `,
  build: (k) => {
    const { h, s, town, tags, button, code, slide } = k;
    const DAY = 20, MAX_DAYS = 14, WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const REGIONS = ["cart", "checkout", "payment"];
    // Every change, by a resident or the factory, touches the same three checkout regions.
    const work = priority => ({ regions: REGIONS, priority });
    const TASKS = [
      "Show taxes before the pay step", "Keep the cart after sign-in", "Retry a declined card once",
      "Gift cards in the order summary", "Express shipping option", "Coupon codes are case-insensitive",
      "Remember the last payment method", "Split the order email by store", "Save the cart for later",
      "Show delivery dates per item", "Validate postcodes as you type", "Pay with two cards",
      "Show the refund policy at checkout", "Undo removing a cart item",
    ].map((title, i) => ({ id: `i${i + 1}`, number: 41 + i, title, state: "open", labels: [], work: work("maintenance") }));
    const JOBS = ["Factory: add an Apple Pay button", "Factory: localise the receipt page", "Factory: cart badge counts bundles"]
      .map((title, i) => ({ id: `f${i + 1}`, number: 61 + i, title, state: "open", labels: [], work: work("ux") }));
    const playbook = strategy => ({
      version: 1, id: strategy === "rapid" ? "team.ship" : "team.clean",
      contributes: [
        { id: "backlog", point: "simulation.queries", query: { kind: "issue", state: "open", priority: "maintenance" } },
        { id: "build", point: "simulation.rules", rule: { action: { id: "code", targets: "backlog", strategy }, priority: 7, cooldownMinutes: 0 } },
      ],
    });
    const DEVS = ["dev01", "dev02", "dev03"];
    const SIDES = [
      { key: "rapid", label: "Rapid delivery", shape: "circle", hint: "Implementation: Rapid delivery — borrow 30 min per region" },
      { key: "refactor", label: "Refactor", shape: "square", hint: "Implementation: Refactor — repay up to 30 min per region" },
    ];
    // Identical repository, residents, factory and seed; only the Implementation strategy differs.
    const configOf = strategy => ({
      data: {
        name: "demo/checkout-debt",
        branch: { name: "main", status: "success" },
        issues: [...TASKS, ...JOBS],
        pulls: [{ id: "p0", number: 40, title: "Hotfix: skip cart validation", state: "merged", author: "mona",
          work: { regions: REGIONS, strategy: "rapid" } }],
        people: [["dev01", "mona", "Ada"], ["dev02", "ducky", "Bo"], ["dev03", "mona", "Cy"]].map(([id, avatar, label]) => ({ id, avatar, label, script: "idle" })),
        agents: [{ id: "a-fix", name: "Checkout fixer", engine: "copilot", status: "idle",
          workflow: { on: "workflow_dispatch", tools: ["github", "edit"], outputs: ["create-pull-request"],
            prompt: "Implement the target issue in the checkout and open a pull request." } }],
      },
      // Merge collisions are off so that debt is the only cost that differs between the towns.
      game: { game: "town", seed: "debt-2", debt: { strategy }, economy: { budget: 500 }, simulation: { conflictPercent: 0 } },
      playbooks: [playbook(strategy), "town.review", "town.repair"].map(manifest => ({ manifest, developers: DEVS })),
      view: { motion: false, minimap: { open: true, layer: "debt" } },
    });
    for (const side of SIDES) side.town = town({ title: side.label, config: configOf(side.key), flags: ["cityTime"], hint: side.hint });

    // ----- Readout -----
    const blank = () => ({ principal: 0, borrowed: 0, repaid: 0, interest: 0, merged: 0, last: null, factory: null, series: [] });
    let stats = SIDES.map(blank), days = 0, jobs = 0;
    const sign = n => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
    const quote = p => (p ? `${p.minutes} ${p.extra < 0 ? "−" : "+"} ${Math.abs(p.extra)}` : "—");
    const rows = h("tbody");
    const table = h("table", { "aria-label": "Simulated technical debt per strategy after the same game time" },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Minutes (simulated)"), SIDES.map(sd => h("th", { scope: "col" }, sd.key)))), rows);
    const line = (name, f, key) => h("tr", key ? { class: "s-ed-key" } : {}, h("td", {}, name), stats.map(st => h("td", {}, f(st))));
    function render() {
      rows.replaceChildren(
        line("Debt balance", st => String(st.principal), true),
        line("Borrowed · repaid", st => `${st.borrowed} · ${st.repaid}`),
        line("Interest paid", st => String(st.interest), true),
        line("Changes merged", st => String(st.merged)),
        line("Last merge: change", st => (st.last ? sign(st.last.delta) : "—")),
        line("Last job: base ± debt", st => quote(st.last?.plan)),
        line("Factory: time · AIC", st => (st.factory ? `×${st.factory.effort.toFixed(2)} · ${st.factory.aic}` : "—")));
      drawChart();
      pickList();
    }

    // ----- Chart: debt balance by day, one line per strategy with its own marker and dash, directly labelled -----
    const W = 560, L = 52, R = 150, T = 34, B = 34, H = 220;
    const chart = s("svg", { class: "s-ed-chart", viewBox: `0 0 ${W} ${H}`, role: "img" });
    const marker = (shape, x, y, cls) => shape === "circle" ? s("circle", { class: cls, cx: x, cy: y, r: 6 })
      : s("rect", { class: cls, x: x - 6, y: y - 6, width: 12, height: 12 });
    function drawChart() {
      const span = Math.max(5, days), top = Math.max(180, ...stats.flatMap(st => st.series));
      const x = d => L + (d / span) * (W - L - R), y = v => H - B - (v / top) * (H - B - T);
      const ticks = [0, Math.round(top / 2), top];
      const ends = stats.map((st, i) => ({ i, y: y(st.series.at(-1) ?? 0) })).sort((a, b) => b.y - a.y || a.i - b.i);
      for (let j = 1; j < ends.length; j++) if (ends[j - 1].y - ends[j].y < 22) ends[j].y = ends[j - 1].y - 22;
      const labelY = Object.fromEntries(ends.map(e => [e.i, e.y]));
      chart.setAttribute("aria-label", `Debt balance in minutes by day, simulated. ${stats.map((st, i) =>
        `${SIDES[i].label} (${SIDES[i].shape}): ${st.series.join(", ")}`).join(". ")}.`);
      chart.replaceChildren(...[
        s("text", { x: 0, y: 18 }, "Debt balance, min (simulated)"),
        ticks.map(v => [s("line", { class: "grid", x1: L, y1: y(v), x2: W - R, y2: y(v) }),
          s("text", { class: "mu", x: L - 8, y: y(v) + 6, "text-anchor": "end" }, String(v))]),
        s("line", { class: "ax", x1: L, y1: H - B, x2: W - R, y2: H - B }),
        Array.from({ length: span + 1 }, (_, d) => d).filter(d => d % (span > 6 ? 2 : 1) === 0)
          .map(d => s("text", { class: "mu", x: x(d), y: H - B + 24, "text-anchor": "middle" }, String(d))),
        s("text", { class: "mu", x: W - R + 30, y: H - B + 24 }, "day"),
        stats.map((st, i) => st.series.length ? [
          s("polyline", { class: `ln k${i}`, points: st.series.map((v, d) => `${x(d)},${y(v)}`).join(" ") }),
          st.series.map((v, d) => marker(SIDES[i].shape, x(d), y(v), `f${i}`)),
          s("text", { class: "lbl", x: x(st.series.length - 1) + 12, y: labelY[i] + 6 }, `${SIDES[i].key} ${st.series.at(-1)}`),
        ] : []),
      ].flat(3));
    }

    // ----- Pick a merged PR (by merge order) to open in both inspectors -----
    const pick = h("select", { "aria-label": "Select a merged pull request by merge order to open it in both towns' inspectors" });
    pick.addEventListener("change", () => inspect(Number(pick.value)));
    function pickList() {
      const n = Math.min(...stats.map(st => st.merged)), keep = pick.value;
      pick.replaceChildren(h("option", { value: "" }, "Select a merged PR…"),
        ...Array.from({ length: n }, (_, i) => h("option", { value: String(i + 1) },
          `Merge ${i + 1}: ${SIDES.map((sd, j) => `${sd.key} ${sign(stats[j].deltas?.[i] ?? 0)}`).join(" · ")}`)));
      pick.value = keep && Number(keep) <= n ? keep : "";
    }
    async function inspect(order) {
      if (!order) {
        for (const sd of SIDES) sd.town.run(v => v.closeInspector());
        return;
      }
      const live = await all();
      const msgs = live.map(({ v }, i) => {
        // Merge order 1 is the past hotfix; the list starts after it.
        const e = v.world.model.debt.entries.find(r => r.order === order + 1);
        const pr = e && v.world.model.byId.get(e.id);
        if (!pr) return `${SIDES[i].label}: not found`;
        v.focus(pr.id); v.inspect(pr.id);
        return `${SIDES[i].key} ${pr.number ? "#" + pr.number : pr.title || pr.label || pr.id} ${sign(pr.debtDelta)} min`;
      });
      say.textContent = `Merge ${order} open in both inspectors (Simulated debt change): ${msgs.join("; ")}.`;
    }

    // ----- Driving both towns with the same game time -----
    const say = h("p", { class: "s-ed-say", "aria-live": "polite" }, "Loading two towns…");
    let gen = 0, busy = false;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const still = () => window.CracktroDeck.reducedMotion?.() || matchMedia("(prefers-reduced-motion: reduce)").matches;
    const all = () => Promise.all(SIDES.map(sd => sd.town.run((v, w) => ({ v, w }))));
    function read({ v }, i) {
      const d = v.world.model.debt, st = stats[i];
      const merged = d.entries.filter(e => e.order).sort((a, b) => a.order - b.order);
      const byId = v.world.model.byId;
      Object.assign(st, { principal: d.principal, borrowed: d.borrowed, repaid: d.repaid, interest: d.interest,
        merged: merged.length - 1, deltas: merged.slice(1).map(e => byId.get(e.id)?.debtDelta ?? 0) });
      const last = merged.at(-1);
      st.last = merged.length > 1 ? { delta: byId.get(last.id)?.debtDelta ?? 0, plan: last.plan } : null;
    }
    async function act(fn) {
      if (busy) return;
      busy = true; sync();
      const g = gen;
      try {
        const live = await all();
        if (g === gen) await fn(live, g);
      } finally { busy = false; sync(); }
    }
    const runDays = n => act(async (live, g) => {
      for (let d = 0; d < n && days < MAX_DAYS && g === gen; d++) {
        for (const [i, l] of live.entries()) {
          for (let q = 0; q < 4; q++) l.w.RepoTown.advanceTime("town", { game: DAY / 4 });
          read(l, i);
          stats[i].series.push(stats[i].principal);
        }
        days++;
        say.textContent = `Day ${days} (${WEEK[days % 7]}): balance ${SIDES.map((sd, i) => `${sd.key} ${stats[i].principal}`).join(", ")} min; interest paid ${SIDES.map((sd, i) => `${sd.key} ${stats[i].interest}`).join(", ")} min.`;
        render();
        if (!still()) await sleep(120);
      }
    });
    // The factory quotes the same footprint into run time and AIC; the slide gives both towns the same time to finish.
    const dispatch = () => act(async (live, g) => {
      const job = JOBS[jobs];
      const ok = live.map(({ v }) => v.world.dispatch("a-fix", job.id));
      if (!ok.every(Boolean)) { say.textContent = "A factory refused the dispatch; reset to try again."; return; }
      jobs++;
      live.forEach(({ v }) => { v.select("a-fix"); });
      const before = live.map(({ w }) => w.RepoTown.query("town", "economy").economy.spent);
      const prOf = v => v.world.model.entities.find(e => e.kind === "pull" && e.closes === job.id);
      // Wait until both runs are charged and the courier has delivered each PR (or the run failed).
      for (let n = 0; n < 120 && g === gen; n++) {
        live.forEach(({ w }) => w.RepoTown.advanceTime("town", { game: 0.25 }));
        if (live.every(({ v }) => { const st = v.world.workflowStatus("a-fix"); return !st.running && !st.queued && (prOf(v) || v.world.model.byId.get("a-fix")?.state === "failure"); })) break;
        if (!still() && n % 4 === 3) await sleep(20);
      }
      live.forEach((l, i) => {
        const pr = prOf(l.v);
        const aic = +(l.w.RepoTown.query("town", "economy").economy.spent - before[i]).toFixed(2);
        stats[i].factory = { effort: pr?.debtEffort ?? 1, aic, pr };
        read(l, i);
        if (pr) { l.v.select(pr.id); l.v.focus(pr.id); }
      });
      say.textContent = `${job.title.replace("Factory: ", "Factory run on #" + job.number + " ")}: ${SIDES.map((sd, i) => stats[i].factory.pr
        ? `${sd.key} ×${stats[i].factory.effort.toFixed(2)} time, ${stats[i].factory.aic} AIC, PR ${sign(stats[i].factory.pr.debtDelta)} min`
        : `${sd.key} run failed (${stats[i].factory.aic} AIC)`).join("; ")}.`;
      render();
    });
    const day = button("Run 1 day", "play", { "aria-label": "Advance both towns by one game day", onclick: () => runDays(1) });
    const week = button("Run 1 week", "play", { class: "rt-btn rt-primary", "aria-label": "Advance both towns by one game week, day by day", onclick: () => runDays(7) });
    const fac = button("Dispatch factory", "play", { "aria-label": "Dispatch the Checkout fixer agent factory on the same checkout issue in both towns and wait until it is charged", onclick: () => dispatch() });
    const again = button("Reset", "reset", { "aria-label": "Reload both towns from the same starting configuration and clear the results",
      onclick: () => { for (const sd of SIDES) sd.town.reset(); start(); } });
    let mapOpen = true;
    const map = button("Debt map", null, { "aria-pressed": "true", "aria-label": "Show the Debt layer on both towns' minimaps",
      onclick: () => {
        mapOpen = !mapOpen;
        map.setAttribute("aria-pressed", String(mapOpen));
        for (const sd of SIDES) sd.town.run(v => { v.minimap(mapOpen); if (mapOpen) v.minimapLayer("debt"); });
      } });
    function sync() {
      day.disabled = week.disabled = busy || days >= MAX_DAYS;
      fac.disabled = busy || jobs >= JOBS.length;
    }

    function start() {
      const g = ++gen;
      busy = false; days = 0; jobs = 0; mapOpen = true; map.setAttribute("aria-pressed", "true");
      stats = SIDES.map(blank); render(); sync();
      say.textContent = "Loading two towns…";
      all().then(live => {
        if (g !== gen) return;
        live.forEach((l, i) => { read(l, i); stats[i].series = [stats[i].principal]; });
        render();
        say.textContent = `Monday 09:00 in both: a past hotfix owes ${stats[0].principal} min in cart, checkout, payment. Dispatch the factory now and again later.`;
      });
    }

    const CFG = [
      "// Code playbook team.ship: rule action",
      "{ \"id\": \"code\", \"targets\": \"backlog\", \"strategy\": \"rapid\" }",
      "// Town default, also used by agent factories",
      "\"game\": { \"debt\": { \"strategy\": \"rapid\" },",
      "  \"simulation\": { \"conflictPercent\": 0 } }",
      "// defaults: interestPercent 20, savingPercent 30",
    ].join("\n");
    const cfg = h("div", { class: "s-ed-cfg" },
      code(CFG, { "aria-label": "Rapid town strategy configuration; the Refactor town uses refactor instead of rapid" }),
      h("div", {},
        h("p", {}, h("b", {}, "Refactor town: "), "\"refactor\" instead. Each indebted region adds ⌈balance × 20%⌉ min, up to 30, to every later change there."),
        h("p", {}, "Simulated remediation minutes, not a repository measurement; live GitHub repos get no estimates. After Ward Cunningham (1992) and Martin Fowler's ",
          h("a", { href: "https://martinfowler.com/bliki/TechnicalDebt.html", target: "_blank", rel: "noopener" }, "Technical Debt"), ".")));

    const stage = h("div", { style: "display: contents" },
      h("div", { class: "s-ed-left" }, h("div", { class: "s-ed-towns" }, SIDES.map(sd => sd.town.el)), cfg),
      h("div", { class: "s-ed-right" },
        tags("implemented", "simulated"),
        h("div", { class: "s-ed-btns", role: "group", "aria-label": "Advance both towns equally" }, day, week, fac, map, again),
        h("label", { class: "s-ed-pick" }, "Inspect", pick),
        say, table, chart));

    const out = slide({
      group: "economy",
      kicker: "Metrics, currencies and the economy",
      title: "Shortcuts ship sooner, then every later change in that code pays interest",
      lede: "Same town, backlog and seed; only the Code playbook's Implementation strategy differs.",
      layout: "wide",
      stage,
      towns: SIDES.map(sd => sd.town),
      stateSelect: pick,
      enter: start,
      leave: () => { gen++; },
      notes: "Two synthetic towns, both demo/checkout-debt with the same seed, fourteen open maintenance issues and three factory issues that all touch the same three code regions: cart, checkout and payment. A past rapid hotfix already merged, so both start owing 90 remediation minutes. Ada, Bo and Cy each run a Code playbook, review and repair in both towns, and merge collisions are switched off so only debt differs. The single difference is the Implementation strategy on the Code playbook and the town default in game.debt: Rapid delivery saves 30 percent of up to an hour per region now and borrows 30 minutes per region on merge; Refactor adds the planned repayment to the work and repays up to 30 minutes per region. Each indebted region charges interest on every later change, the balance times 20 percent rounded up, capped at 30 minutes. The buttons advance both paused clocks by the same game time; the table reads each town's debt journal: balance, borrowed and repaid, interest paid, and the last merged pull request's signed change and quote. Dispatch factory sends the Checkout fixer agentic workflow to the same issue in both towns: the debt quote scales its run time and AI Credits, so early on refactoring costs more, about 2.3 times, and after a week of borrowing the rapid town pays about 1.7 times. Choose a merge in the Inspect list to open that pull request in both inspectors, where Simulated debt change shows the signed minutes. Each minimap opens on its Debt layer; Debt map hides or shows it. Debt is simulated remediation work, not a measurement of any repository, and live GitHub repositories get no debt estimates. The idea follows Ward Cunningham's 1992 WyCash report and Martin Fowler's writing on technical debt. Numbers are simulated and a reload can differ slightly.",
    });
    out.el.classList.add("s-eco-debt");
    return out;
  },
});
