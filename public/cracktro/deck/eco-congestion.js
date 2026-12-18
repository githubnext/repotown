window.CracktroDeck.slide({
  id: "eco-congestion",
  scope: true,
  css: `
    .rt-side { gap: 12px; }
    .s-ec-stage { grid-template-rows: auto minmax(0, 1fr); gap: 14px; }
    .s-ec-board { padding: 14px 18px; border: 2px solid var(--rt-line); border-radius: 18px; background: var(--rt-panel-2); }
    .s-ec-board h3 { margin: 0 0 8px; font: 700 25px/1.2 var(--sans); }
    .s-ec-board h3 small { margin-left: 12px; color: var(--rt-muted); font: 600 16px/1.2 var(--mono); }
    .s-ec-dispatch { display: grid; grid-template-columns: 262px minmax(0, 1fr); grid-template-rows: 56px 56px; align-items: center; column-gap: 12px; }
    .s-ec-lanes { position: relative; height: 112px; grid-area: 1 / 2 / span 2; }
    .s-ec-lanes svg { position: relative; z-index: 1; display: block; width: 100%; height: 100%; }
    .s-ec-lanes canvas { z-index: 0; }
    .s-ec-lanes:has(canvas) .s-ec-unit rect { fill: transparent; }
    @media (forced-colors: active) { .s-ec-lanes canvas { display: none; } }
    .s-ec-lane { color: var(--rt-fg); font: 700 21px/1.15 var(--sans); }
    .s-ec-lane small { display: block; margin-top: 3px; color: var(--rt-muted); font: 400 15px/1.2 var(--mono); white-space: nowrap; }
    .s-ec-legend { color: var(--rt-muted); font: 500 17px/1.3 var(--sans); }
    .s-ec-rail { stroke: var(--rt-line); stroke-width: 2; }
    .s-ec-unit { color: var(--rt-muted); }
    .s-ec-unit[data-state="queued"], .s-ec-unit[data-state="running"], .s-ec-unit[data-state="finished"] { color: var(--rt-green); }
    .s-ec-unit[data-state="refused"] { color: var(--rt-orange); }
    .s-ec-unit rect { fill: var(--rt-panel-2); stroke: currentColor; stroke-width: 2.5; }
    .s-ec-unit path { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; }
    .s-eco-congestion .s-ec-ctl { display: flex; flex-wrap: wrap; gap: 10px; }
    .s-eco-congestion .s-ec-ctl [aria-disabled="true"] { opacity: .6; cursor: progress; }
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
    const { h, s, town, slide, button } = k;
    // Engine facts (workflow.js): each factory runs one job at a time and holds at most 3 pending runs; a trigger that
    // finds the queue full is refused (dropped). A run lasts 2 + 1.2 × tools game seconds. 20 game seconds = 1 day.
    const MAX_QUEUE = 3, BURST = 9, DAY = 20;
    const STEP_SECONDS = 1 / 30, FRAME_MS = 1000 / 30, MAX_STEPS = 3000;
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

    // Group the spread row by its actual dispatch destination.
    const STATES = ["ready", "queued", "running", "finished", "refused"];
    const GLYPHS = [
      "M0 -3v6", "M-9 0H9", "M-6 -9l15 9-15 9z", "M-11 0l7 7 15-15", "M-8 -8L8 8M8 -8L-8 8",
    ];
    const layout = EXP.map(({ factories }) => factories.flatMap(factory => ISSUES
      .map((issue, i) => ({ issue, factory: factories[i % factories.length] }))
      .filter(run => run.factory === factory)));
    const units = layout.map((runs, i) => runs.map((run, j) => {
      const mark = s("path", { d: GLYPHS[0] });
      const tile = s("g", { class: "s-ec-unit", transform: `translate(${50 + j * 100} ${28 + i * 56})`, "data-state": "ready" },
        s("rect", { x: -40, y: -19, width: 80, height: 38, rx: 5 }), mark);
      return { ...run, tile, mark };
    }));
    const picture = s("svg", { viewBox: "0 0 900 112", preserveAspectRatio: "none", "aria-hidden": "true" },
      [28, 84].map(y => s("path", { class: "s-ec-rail", d: `M0 ${y}H900` })),
      [300, 600].map(x => s("path", { class: "s-ec-rail", d: `M${x} 61V107` })),
      units.flat().map(({ tile }) => tile));
    const lanes = h("div", { class: "s-ec-lanes", "aria-hidden": "true" }, picture);
    const laneLabels = EXP.map(() => h("small"));
    const board = h("div", { class: "s-ec-board" },
      h("h3", {}, "Dispatch board", h("small", {}, "Simulated · one tile per manual trigger")),
      h("div", { class: "s-ec-dispatch" },
        h("div", { class: "s-ec-lane" }, "All to A", laneLabels[0]),
        h("div", { class: "s-ec-lane" }, "Split across A–C", laneLabels[1]), lanes),
      h("p", { class: "s-ec-legend" }, "— Queued · ▷ Running · ✓ Finished · × Refused"));

    const reduceMotion = () => window.CracktroDeck.reducedMotion();
    // Cracktro's built-in shader layer (shaders.js) paints assets/shaders/factory-burst.frag behind the SVG tiles.
    // The tiles, glyphs and lane labels still carry every state without WebGL, color or motion.
    const SHADER_PACE = 0.5;
    let layer = null, load = null, loading = null, colors = null, drawn = "", uniforms = {}, moving = false;
    const rgb = value => {
      const v = value.trim(), hex = /^#([0-9a-f]{6})$/i.exec(v)?.[1];
      if (hex) return hex.match(/../g).map(pair => parseInt(pair, 16) / 255);
      const m = /rgba?\(([^)]+)\)/.exec(v);
      return m ? m[1].split(/[ ,/]+/).slice(0, 3).map(n => Number(n) / 255) : [0.5, 0.5, 0.5];
    };
    function readColors() {
      const style = getComputedStyle(lanes);
      colors = { u_base: rgb(style.getPropertyValue("--rt-panel-2")), u_accept: rgb(style.getPropertyValue("--rt-green")),
        u_refuse: rgb(style.getPropertyValue("--rt-orange")) };
      drawn = "";
    }
    function paint(t = 0) {
      if (!layer || !colors) return;
      const animate = moving && !reduceMotion();
      const key = JSON.stringify(uniforms);
      if (!animate && key === drawn) return;
      drawn = key;
      layer.draw(animate ? t / 1000 * SHADER_PACE : 0, { ...colors, ...uniforms });
    }
    function release() {
      load?.abort();
      load = null;
      loading = null;
      layer?.dispose();
      layer = null;
      colors = null;
      drawn = "";
    }
    function startShader() {
      const entry = (load = new AbortController());
      loading = (async () => {
        try {
          const { loadShaderLayer } = await import("../shaders.js");
          if (entry.signal.aborted) return;
          const next = await loadShaderLayer(lanes, "./assets/shaders/factory-burst.frag", { signal: entry.signal });
          if (entry.signal.aborted) return next?.dispose();
          layer = next;
          readColors();
          paint(window.CracktroDeck.now());
        } catch (error) {
          if (!entry.signal.aborted) {
            release();
            console.warn("Factory burst shader unavailable; showing the SVG board.", error);
          }
        }
      })();
    }

    function drawLanes() {
      moving = false;
      units.forEach((lane, i) => {
        const result = results[i];
        let running = 0;
        const codes = lane.map(({ issue, tile, mark }) => {
          const state = result?.states.get(issue.id) ?? "ready";
          tile.dataset.state = state;
          mark.setAttribute("d", GLYPHS[STATES.indexOf(state)]);
          if (state === "running") running++;
          return STATES.indexOf(state);
        });
        for (let g = 0; g < BURST; g += MAX_QUEUE) uniforms[`u_lane${i}${g / MAX_QUEUE}`] = codes.slice(g, g + MAX_QUEUE);
        if (codes.some(c => c === 1 || c === 2)) moving = true;
        const waiting = result?.series.at(-1)[1];
        laneLabels[i].textContent = !result ? "9 ready to send" : running || waiting
          ? `${waiting} queued · ${running} running · ${result.dropped} refused`
          : `${result.finished} finished · ${result.dropped} refused`;
      });
    }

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
        line("Time to drain", r => r.done ? hours(r.drain) : "–"),
        line("Throughput", r => r.done && r.drain > 0 ? `${(r.finished / r.drain * DAY).toFixed(1)} runs/day` : "–", true));
      drawChart();
      drawLanes();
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
        desc.push(`${EXP[i].label}: ${r.accepted} accepted, ${r.dropped} dropped, waiting ${r.series.filter((p, j) => !j || p[1] !== r.series[j - 1][1]).map(p => `${p[1]} at ${hours(p[0])}`).join(", ")}${r.done ? `, drained after ${hours(r.drain)}` : ""}`);
      });
      if (!desc.length) nodes.push(s("text", { class: "mu", x: (L + W - R) / 2, y: y(4.5), "text-anchor": "middle" }, "Run a burst to plot the queue"));
      chart.setAttribute("aria-label", `Line chart of runs waiting in factory queues over game time. Dotted line: queue limit of 3 per factory. ${desc.join(". ") || "No data yet."}`);
      chart.replaceChildren(...nodes.flat(2));
    }

    const say = h("p", { class: "s-ec-say", "aria-live": "polite" }, "Loading the town…");
    let gen = 0, busy = false, fresh = false;
    const sleep = ms => new Promise(r => setTimeout(r, ms));

    async function ready(g) {
      if (!fresh) t.reset();
      fresh = false;
      return t.run((v, w) => {
        if (g === gen && !w.RepoTown.query("town", "state").time) w.RepoTown.advanceTime("town", { game: 1 });
        return { v, w };
      });
    }

    // Reload the town, fire 9 manual runs at once (round-robin over the chosen factories), then step the paused clock
    // at the engine's 30 Hz game tick so moving work stays visible until every factory is idle again.
    async function experiment(i) {
      if (busy) return;
      busy = true;
      const g = ++gen, exp = EXP[i];
      choose(i);
      lock(true);
      let off;
      try {
        say.textContent = "Reloading the town from its starting configuration…";
        const run = await ready(g);
        if (g !== gen || !run) return;
        const { v, w } = run;
        const dispatches = ISSUES.map((issue, n) => {
          const factory = exp.factories[n % exp.factories.length];
          return { id: issue.id, factory, accepted: v.world.dispatch(factory, issue.id) };
        });
        const accepted = dispatches.filter(d => d.accepted).length, dropped = BURST - accepted;
        const completed = new Set();
        off = v.world.on("workflow:completed", d => {
          if (exp.factories.includes(d.id)) completed.add(d.target);
        });
        v.select(exp.factories[0]);
        const series = [];
        let tt = 0;
        function sample() {
          const statuses = new Map(exp.factories.map(id => [id, v.world.workflowStatus(id)]));
          const waiting = [...statuses.values()].reduce((n, state) => n + state.queued, 0);
          series.push([tt, waiting]);
          const states = new Map(dispatches.map(d => {
            const s = statuses.get(d.factory);
            return [d.id, !d.accepted ? "refused" : completed.has(d.id) ? "finished"
              : s.running && s.target === d.id ? "running" : "queued"];
          }));
          const idle = !waiting && ![...statuses.values()].some(s => s.running);
          const done = idle && completed.size === accepted;
          results[i] = { accepted, dropped, finished: completed.size, drain: tt, done, series, states };
          return done;
        }
        let done = sample();
        say.textContent = `${exp.label}: ${accepted} of ${BURST} runs accepted, ${dropped} refused. Stepping the clock…`;
        if (!reduceMotion()) { render(); await sleep(600); }
        for (let n = 0; n < MAX_STEPS && g === gen && !done; n++) {
          w.RepoTown.advanceTime("town", { game: STEP_SECONDS });
          tt += STEP_SECONDS;
          done = sample();
          if (!reduceMotion() && !done) { render(); await sleep(FRAME_MS); }
        }
        if (g !== gen) return;
        if (!done) throw new Error("The queue did not drain within 100 game seconds");
        render();
        say.textContent = dropped
          ? `${exp.label}: ${completed.size} finished in ${hours(tt)}; ${dropped} were refused, not delayed.`
          : `${exp.label}: all ${completed.size} accepted and finished in ${hours(tt)}.`;
      } catch (error) {
        if (g === gen) {
          say.textContent = "The experiment could not finish. Try the burst again.";
          console.error("Factory burst experiment failed", error);
        }
      } finally {
        off?.();
        if (g === gen) {
          busy = false;
          lock(false);
        }
      }
    }

    const ctl = [
      button("Burst: 9 runs on 1 factory", "play", { class: "rt-btn", "aria-pressed": "false",
        "aria-label": "Create congestion: reload the town and dispatch 9 runs at once to Issue triage A only, then step the clock until it is idle",
        onclick: () => experiment(0) }),
      button("Spread: 9 runs over 3 factories", "play", { class: "rt-btn", "aria-pressed": "false",
        "aria-label": "Resolve congestion: reload the town and dispatch the same 9 runs round-robin over Issue triage A, B and C, then step the clock until they are idle",
        onclick: () => experiment(1) }),
    ];
    // Show the chosen experiment as pressed; aria-disabled (not disabled) keeps focus on the clicked button while it runs.
    function choose(i) {
      ctl.forEach((b, n) => {
        b.classList.toggle("rt-primary", n === i);
        b.setAttribute("aria-pressed", String(n === i));
      });
    }
    function lock(on) { ctl.forEach(b => { b.setAttribute("aria-disabled", String(on)); }); }

    function start() {
      const g = ++gen;
      busy = false; fresh = true;
      results = [null, null];
      choose(0);
      lock(false);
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
      lede: "Send nine manual triggers before the first run starts. Only three fit in each factory’s queue.",
      layout: "narrow",
      side: [
        h("div", { class: "s-ec-ctl", role: "group", "aria-label": "Congestion experiments" }, ...ctl),
        table,
        say,
        chart,
        h("p", { class: "s-ec-note" }, h("b", {}, "Gap: "),
          "queue size and concurrency are fixed; an event burst fires every listening factory, so extra factories cannot share it."),
      ],
      towns: [t],
      stage: h("div", { class: "rt-stage s-ec-stage" }, board, t.el),
      enter() { release(); start(); startShader(); },
      leave: () => { gen++; release(); },
      extra: {
        tick(t) { paint(t); },
        async still() {
          const entry = load;
          await loading;
          if (entry === load) paint();
        },
      },
      notes: "What: Send nine manual dispatches to factory A, then repeat with the same nine split round-robin across A, B and C in the same simulated town.\nWhy: Admission happens before any run starts. Each queue holds three, so the first burst admits three and refuses six, while the split admits all nine and drains in the same game time.\nWhen: Point to the nine tiles before reading the time chart. The queue and concurrency are fixed; an event burst fires every listener instead of sharing the work.",
    });
    out.el.classList.add("s-eco-congestion");
    return out;
  },
});
