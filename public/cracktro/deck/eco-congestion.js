window.CracktroDeck.slide({
  id: "eco-congestion",
  css: `
    .s-eco-congestion .rt-side { gap: 12px; }
    .s-eco-congestion .s-ec-ctl { display: flex; flex-wrap: wrap; gap: 10px; }
    .s-eco-congestion .s-ec-say { margin: 0; min-height: 2.7em; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); }
    .s-eco-congestion table { width: 100%; border-collapse: collapse; font: 400 19px/1.3 var(--mono); color: var(--rt-fg); }
    .s-eco-congestion th, .s-eco-congestion td { padding: 3px 8px; text-align: right; border-bottom: 1px solid rgba(255,255,255,.12); white-space: nowrap; }
    .s-eco-congestion th:first-child, .s-eco-congestion td:first-child { text-align: left; }
    .s-eco-congestion th { color: var(--rt-muted); font-weight: 600; }
    .s-eco-congestion tr.s-ec-key td { font-weight: 700; }
    .s-eco-congestion .s-ec-chart { width: 100%; height: auto; display: block; }
    .s-eco-congestion .s-ec-chart text { fill: var(--rt-fg); font: 400 17px var(--mono); }
    .s-eco-congestion .s-ec-chart .mu { fill: #9198a1; }
    .s-eco-congestion .s-ec-chart .ax { stroke: #9198a1; stroke-width: 1.5; }
    .s-eco-congestion .s-ec-chart .grid { stroke: rgba(255,255,255,.12); stroke-width: 1; }
    .s-eco-congestion .s-ec-chart .cap { stroke: #9198a1; stroke-width: 1.5; stroke-dasharray: 3 5; }
    .s-eco-congestion .s-ec-chart .l0 { fill: none; stroke: #f0883e; stroke-width: 3.5; }
    .s-eco-congestion .s-ec-chart .l1 { fill: none; stroke: #3fb950; stroke-width: 3.5; stroke-dasharray: 10 6; }
    .s-eco-congestion .s-ec-chart .m0 { fill: #f0883e; }
    .s-eco-congestion .s-ec-chart .m1 { fill: #0d1117; stroke: #3fb950; stroke-width: 3; }
    .s-eco-congestion .s-ec-chart .val { paint-order: stroke; stroke: #0d1117; stroke-width: 6px; }
    .s-eco-congestion .s-ec-note { margin: 0; color: var(--rt-muted); font-size: 18px; line-height: 1.35; }
    .s-eco-congestion .s-ec-note b { color: var(--rt-fg); font-weight: 600; }
  `,
  build: (k) => {
    const { h, s, town, slide, tags, button } = k;
    // Engine facts (workflow.js): each factory runs one job at a time and holds at most 3 pending runs; a trigger that
    // finds the queue full is refused (dropped). A run lasts 2 + 1.2 × tools game seconds. 20 game seconds = 1 day.
    const MAX_QUEUE = 3, BURST = 9, DAY = 20;
    const FACTORIES = ["f-a", "f-b", "f-c"];
    const ISSUES = [
      "Export button does nothing on Safari", "Crash when the CSV has an empty row", "Dark mode loses the focus ring",
      "Timezone shown as UTC in receipts", "Search ignores accents", "Avatar upload rejects PNG",
      "Settings page flickers on load", "Typo in the onboarding email", "Pagination skips page 2",
    ].map((title, i) => ({ id: `i${i + 1}`, number: 40 + i, title, state: "open", labels: [] }));
    const workflow = { on: "workflow_dispatch", tools: ["github"], outputs: ["add-labels"],
      prompt: "Label the target issue as bug, docs or enhancement." };
    const config = {
      data: {
        name: "demo/queue-yard",
        branch: { name: "main", status: "success" },
        issues: ISSUES,
        agents: FACTORIES.map((id, i) => ({ id, name: `Issue triage ${"ABC"[i]}`, engine: "copilot", status: "idle", workflow })),
      },
      game: { game: "town", seed: "eco-congestion", economy: { budget: 2000, maxAic: 100, maxDailyAic: 200 } },
      view: { select: "f-a" },
    };
    const t = town({ title: "demo/queue-yard", config, flags: ["cityTime"],
      hint: "Three identical Issue triage factories (manual dispatch, 1 tool) · clock paused, the slide steps it" });

    const EXP = [
      { label: "1 factory", factories: ["f-a"] },
      { label: "3 factories", factories: FACTORIES },
    ];
    let results = [null, null];

    // ----- Readout -----
    const rows = h("tbody");
    const table = h("table", { "aria-label": "Simulated outcomes of a burst of 9 manual runs" },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Simulated, 9 at once"), EXP.map(e => h("th", { scope: "col" }, e.label)))), rows);
    const hours = sec => `${(sec * 24 / DAY).toFixed(1)} h`;
    function render() {
      const line = (name, f, key) => h("tr", key ? { class: "s-ec-key" } : {}, h("td", {}, name),
        results.map(r => h("td", {}, r ? f(r) : "–")));
      rows.replaceChildren(
        line("Accepted", r => String(r.accepted)),
        line("Dropped (queue full)", r => String(r.dropped), true),
        line("Runs finished", r => String(r.finished)),
        line("Time to drain", r => hours(r.drain)),
        line("Throughput", r => `${(r.finished / r.drain * DAY).toFixed(1)} runs/day`, true));
      drawChart();
    }

    // ----- Chart: waiting runs over game time, one step line per experiment, shape + dash + direct labels -----
    const W = 700, H = 250, L = 54, R = 20, T = 40, B = 52, YMAX = 9;
    const chart = s("svg", { class: "s-ec-chart", viewBox: `0 0 ${W} ${H}`, role: "img" });
    function drawChart() {
      const tmax = Math.max(12, ...results.filter(Boolean).map(r => r.drain + 1));
      const x = v => L + v / tmax * (W - L - R), y = v => T + (1 - v / YMAX) * (H - T - B);
      const nodes = [
        s("text", { x: 0, y: 22 }, "Runs waiting in factory queues (simulated)"),
        [0, 3, 6, 9].map(v => [s("line", { class: "grid", x1: L, y1: y(v), x2: W - R, y2: y(v) }),
          s("text", { class: "mu", x: L - 10, y: y(v) + 6, "text-anchor": "end" }, String(v))]),
        s("line", { class: "cap", x1: L, y1: y(MAX_QUEUE), x2: W - R, y2: y(MAX_QUEUE) }),
        s("text", { class: "mu val", x: W - R, y: y(MAX_QUEUE) - 8, "text-anchor": "end" }, "limit per factory: 3"),
        s("line", { class: "ax", x1: L, y1: y(0), x2: W - R, y2: y(0) }),
        [0, 0.25, 0.5, 0.75, 1].map(f => s("text", { class: "mu", x: x(f * tmax), y: H - 22, "text-anchor": f === 0 ? "start" : f === 1 ? "end" : "middle" }, hours(f * tmax))),
        s("text", { class: "mu", x: (L + W - R) / 2, y: H - 2, "text-anchor": "middle" }, "game time after the burst"),
      ];
      const desc = [];
      results.forEach((r, i) => {
        if (!r) return;
        let d = "";
        r.series.forEach(([tt, q], j) => { d += j ? `H${x(tt)}V${y(q)}` : `M${x(tt)} ${y(q)}`; });
        nodes.push(s("path", { class: `l${i}`, d }));
        // Markers only where the queue length changes, so the two lines stay distinguishable without color.
        r.series.forEach(([tt, q], j) => {
          if (j && q === r.series[j - 1][1]) return;
          nodes.push(i ? s("rect", { class: "m1", x: x(tt) - 6, y: y(q) - 6, width: 12, height: 12 })
            : s("circle", { class: "m0", cx: x(tt), cy: y(q), r: 7 }));
        });
        // Direct labels as a key in the empty top-right corner: line sample, marker, experiment and dropped count.
        const ky = T + 20 + i * 28, kx = W - R - 330;
        nodes.push(s("path", { class: `l${i}`, d: `M${kx} ${ky - 6}H${kx + 44}` }),
          i ? s("rect", { class: "m1", x: kx + 16, y: ky - 12, width: 12, height: 12 }) : s("circle", { class: "m0", cx: kx + 22, cy: ky - 6, r: 7 }),
          s("text", { class: "val", x: kx + 56, y: ky }, `${EXP[i].label}: ${r.dropped} dropped`));
        desc.push(`${EXP[i].label}: ${r.accepted} accepted, ${r.dropped} dropped, waiting ${r.series.filter((p, j) => !j || p[1] !== r.series[j - 1][1]).map(p => `${p[1]} at ${hours(p[0])}`).join(", ")}, drained after ${hours(r.drain)}`);
      });
      if (!desc.length) nodes.push(s("text", { class: "mu", x: (L + W - R) / 2, y: y(4.5), "text-anchor": "middle" }, "Run a burst to plot the queue"));
      chart.setAttribute("aria-label", `Line chart of runs waiting in factory queues over game time. Dotted line: queue limit of 3 per factory. ${desc.join(". ") || "No data yet."}`);
      chart.replaceChildren(...nodes.flat(2));
    }

    const say = h("p", { class: "s-ec-say", "aria-live": "polite" }, "Loading the town…");
    let gen = 0, busy = false, fresh = false;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const still = () => window.CracktroDeck.reducedMotion?.() || matchMedia("(prefers-reduced-motion: reduce)").matches;

    async function ready(g) {
      if (!fresh) t.reset();
      fresh = false;
      return t.run((v, w) => {
        if (g === gen && !w.RepoTown.query("town", "state").time) w.RepoTown.advanceTime("town", { game: 1 });
        return { v, w };
      });
    }

    // Reload the town, fire 9 manual runs at once (round-robin over the chosen factories), then step the paused clock
    // in quarter game seconds, sampling the queues, until every factory is idle again.
    async function experiment(i) {
      if (busy) return;
      busy = true;
      const g = ++gen, exp = EXP[i];
      ctl.forEach(b => { b.disabled = true; });
      try {
        say.textContent = "Reloading the town from its starting configuration…";
        const { v, w } = await ready(g);
        if (g !== gen) return;
        let finished = 0;
        const off = v.world.on("workflow:completed", d => { if (FACTORIES.includes(d.id)) finished++; });
        let accepted = 0;
        ISSUES.slice(0, BURST).forEach((issue, n) => { if (v.world.dispatch(exp.factories[n % exp.factories.length], issue.id)) accepted++; });
        v.select(exp.factories[0]);
        const waiting = () => exp.factories.reduce((n, id) => n + v.world.workflowStatus(id).queued, 0);
        const busyNow = () => exp.factories.some(id => { const st = v.world.workflowStatus(id); return st.running || st.queued; });
        const series = [[0, waiting()]];
        let tt = 0;
        say.textContent = `${exp.label}: ${accepted} of ${BURST} runs accepted, ${BURST - accepted} refused. Stepping the clock…`;
        for (let n = 0; n < 400 && g === gen && busyNow(); n++) {
          w.RepoTown.advanceTime("town", { game: 0.25 });
          tt += 0.25;
          series.push([tt, waiting()]);
          results[i] = { accepted, dropped: BURST - accepted, peak: Math.max(...series.map(p => p[1])), finished, drain: tt, series };
          if (!still() && n % 2 === 1) { render(); await sleep(30); }
        }
        off();
        if (g !== gen) return;
        results[i] = { accepted, dropped: BURST - accepted, peak: Math.max(...series.map(p => p[1])), finished, drain: tt, series };
        render();
        say.textContent = i
          ? `3 factories: all ${accepted} runs accepted and finished in ${hours(tt)} of game time.`
          : `1 factory: only ${accepted} runs fit its queue of ${MAX_QUEUE}; ${BURST - accepted} were dropped, not delayed.`;
      } finally { busy = false; ctl.forEach(b => { b.disabled = false; }); }
    }

    const ctl = [
      button("Burst: 9 runs on 1 factory", "play", { class: "rt-btn rt-primary",
        "aria-label": "Create congestion: reload the town and dispatch 9 runs at once to Issue triage A only, then step the clock until it is idle",
        onclick: () => experiment(0) }),
      button("Spread: 9 runs over 3 factories", "play", { class: "rt-btn",
        "aria-label": "Resolve congestion: reload the town and dispatch the same 9 runs round-robin over Issue triage A, B and C, then step the clock until they are idle",
        onclick: () => experiment(1) }),
    ];

    function start() {
      const g = ++gen;
      busy = false; fresh = true;
      results = [null, null];
      ctl.forEach(b => { b.disabled = false; });
      render();
      say.textContent = "Loading the town…";
      t.run((v, w) => {
        if (g !== gen) return;
        if (!w.RepoTown.query("town", "state").time) w.RepoTown.advanceTime("town", { game: 1 });
        say.textContent = "Three idle triage factories, nine open issues. Fire a burst.";
      });
    }

    const out = slide({
      group: "economy",
      kicker: "Metrics, currencies and the economy",
      title: "One factory drops a burst; three factories absorb it",
      lede: "A factory runs one job at a time and queues 3; extra triggers are dropped.",
      layout: "narrow",
      side: [
        tags("implemented", "simulated", "gap"),
        h("div", { class: "s-ec-ctl", role: "group", "aria-label": "Congestion experiments" }, ...ctl),
        table,
        say,
        chart,
        h("p", { class: "s-ec-note" }, h("b", {}, "Gap: "),
          "queue size and concurrency are fixed; an event burst fires every listening factory, so extra factories cannot share it."),
      ],
      towns: [t],
      enter: start,
      leave: () => { gen++; },
      notes: "A synthetic town, demo/queue-yard, with nine open issues and three identical Issue triage factories that run on manual dispatch with one tool. The first button reloads the town and dispatches nine runs at once to factory A only: RepoTown lets a factory run one job and hold at most three pending runs, so three are accepted and six are refused, the same as a dropped trigger. The second button reloads the same town and sends the same nine runs round-robin to A, B and C: each queue takes three, nothing is dropped, and the three factories drain the burst in about the same game time it took one factory to drain three. The slide steps the paused clock a quarter game second at a time and plots how many runs wait in the queues; each run lasts 2 plus 1.2 game seconds per tool, and 20 game seconds are one day. All outcomes are simulated. The queue limit and one-run concurrency are fixed, and event triggers fire every factory that listens, so adding factories only shares manual dispatches or work-queue crates, not an event burst.",
    });
    out.el.classList.add("s-eco-congestion");
    return out;
  },
});
