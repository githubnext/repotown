window.CracktroDeck.slide({
  id: "eco-engines",
  css: `
    .s-eco-engines .rt-side { gap: 12px; }
    .s-eco-engines .s-ee-ctl { display: flex; flex-wrap: wrap; gap: 10px; }
    .s-eco-engines .s-ee-say { margin: 0; min-height: 2.7em; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); }
    .s-eco-engines table { width: 100%; border-collapse: collapse; font: 400 19px/1.3 var(--mono); color: var(--rt-fg); }
    .s-eco-engines th, .s-eco-engines td { padding: 3px 8px; text-align: right; border-bottom: 1px solid rgba(255,255,255,.12); white-space: nowrap; }
    .s-eco-engines th:first-child, .s-eco-engines td:first-child { text-align: left; }
    .s-eco-engines th { color: var(--rt-muted); font-weight: 600; }
    .s-eco-engines tr.s-ee-key td { font-weight: 700; }
    .s-eco-engines .s-ee-chart { width: 100%; height: auto; display: block; }
    .s-eco-engines .s-ee-chart text { fill: var(--rt-fg); font: 400 17px var(--mono); }
    .s-eco-engines .s-ee-chart .val { paint-order: stroke; stroke: #0d1117; stroke-width: 6px; }
    .s-eco-engines .s-ee-chart .mu { fill: #9198a1; }
    .s-eco-engines .s-ee-chart .ax { stroke: #9198a1; stroke-width: 1.5; }
    .s-eco-engines .s-ee-chart .grid { stroke: rgba(255,255,255,.12); stroke-width: 1; }
    .s-eco-engines .s-ee-chart .cap { stroke: #9198a1; stroke-width: 1.5; stroke-dasharray: 6 5; }
    .s-eco-engines .s-ee-chart .bar { stroke: #9198a1; stroke-width: 4; stroke-linecap: round; }
    .s-eco-engines .s-ee-chart .med { fill: #0d1117; stroke: #e3b341; stroke-width: 3; }
    .s-eco-engines .s-ee-chart .cfg { fill: #e3b341; stroke: #e3b341; stroke-width: 3; }
    .s-eco-engines .s-ee-note { margin: 0; color: var(--rt-muted); font-size: 18px; line-height: 1.35; }
    .s-eco-engines .s-ee-note b { color: var(--rt-fg); font-weight: 600; }
  `,
  build: (k) => {
    const { h, s, town, slide, tags, button } = k;
    // RepoTown's cost model (economy.js): engine medians in AIC, ×e^0.15 per tool, run-to-run log spread 0.9 for a
    // manual dispatch, hard cap 250 AIC per run and max-ai-credits 100 by default.
    const MEDIAN = { pi: 1.95, copilot: 4.0, agy: 4.0, codex: 4.1, claude: 9.0 };
    const TOOL = 0.15, SIGMA = 0.9, Z90 = 1.2816, MAX_AIC = 100, HARD = 250;
    const NAMES = { pi: "Pi", copilot: "Copilot", agy: "Antigravity", codex: "Codex", claude: "Claude" };
    const SIDES = [
      { key: "lean", label: "Lean", engine: "pi", tools: ["github"] },
      { key: "heavy", label: "Heavy", engine: "claude", tools: ["github", "edit", "bash", "web-fetch", "web-search"] },
    ];
    const ISSUES = [
      "Export button does nothing on Safari", "Crash when the CSV has an empty row", "Dark mode loses the focus ring",
      "Timezone shown as UTC in receipts", "Search ignores accents",
    ].map((title, i) => ({ id: `i${i + 1}`, number: 21 + i, title, state: "open", labels: [] }));
    const OUTPUTS = ["add-labels", "add-comment"];
    // Identical repository, seed and factory id in both towns: only the engine and the tool list differ.
    const configOf = side => ({
      data: {
        name: "demo/triage-bench",
        branch: { name: "main", status: "success" },
        issues: ISSUES,
        agents: [{ id: "a-triage", name: "Issue triage", engine: side.engine, status: "idle",
          workflow: { on: "workflow_dispatch", tools: side.tools, outputs: OUTPUTS,
            prompt: "Label the target issue as bug, docs or enhancement and comment with a one-line summary." } }],
        people: [{ id: "dev01", avatar: "mona", label: "Ada", script: "idle" }],
      },
      game: { game: "town", seed: "eco-engines", economy: { budget: 1000, maxAic: MAX_AIC, maxDailyAic: 60 } },
      view: { select: "a-triage" },
    });
    const median = side => MEDIAN[side.engine] * Math.exp(TOOL * side.tools.length);
    for (const side of SIDES) {
      side.title = side.label;
      side.config = `${NAMES[side.engine]}, ${side.tools.length} tool${side.tools.length === 1 ? "" : "s"}`;
      side.town = town({ title: side.title, config: configOf(side), flags: ["cityTime"],
        hint: `${side.config} · model median ≈ ${median(side).toFixed(1)} AIC/run · all else identical` });
    }

    // ----- Readout: one row per metric, one column per town -----
    const rows = h("tbody");
    const table = h("table", { "aria-label": "Simulated outcomes of the same workload in both towns" },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Simulated"), SIDES.map(sd => h("th", { scope: "col" }, `${sd.label}: ${sd.config}`)))), rows);
    const blank = () => ({ spent: 0, runs: 0, failures: 0, value: 0, time: 0 });
    let stats = SIDES.map(blank);
    function render() {
      const ratio = st => (st.spent ? (st.value / st.spent).toFixed(2) : "–");
      const line = (name, f, key) => h("tr", key ? { class: "s-ee-key" } : {}, h("td", {}, name), stats.map(st => h("td", {}, f(st))));
      rows.replaceChildren(
        line("Runs", st => String(st.runs)),
        line("Failures", st => String(st.failures)),
        line("AIC spent", st => st.spent.toFixed(2), true),
        line("Value earned", st => `◆ ${st.value}`),
        line("Value / AIC", ratio, true),
        line("Game time", st => `${st.time.toFixed(1)} s`));
    }

    // ----- Chart: the cost model, log axis, p10–p90 bars and median markers, directly labelled -----
    const W = 700, L = 186, R = 70, T = 34, ROW = 25, LO = 0.5, HI = 250;
    const lines = [
      ...Object.keys(MEDIAN).map(e => ({ name: NAMES[e], m: MEDIAN[e], cfg: false })),
      ...SIDES.map(sd => ({ name: `${NAMES[sd.engine]} +${sd.tools.length} tool${sd.tools.length === 1 ? "" : "s"}`, m: median(sd), cfg: true })),
    ];
    const H = T + lines.length * ROW + 46;
    const x = v => L + (Math.log(v / LO) / Math.log(HI / LO)) * (W - L - R);
    const yOf = i => T + i * ROW + ROW / 2 + (i >= 5 ? 10 : 0);
    const chart = s("svg", { class: "s-ee-chart", viewBox: `0 0 ${W} ${H}`, role: "img",
      "aria-label": "Cost model fitted to measured gh-aw runs, AI Credits per manual run on a log scale. Median per engine: " +
        lines.map(l => `${l.name} ${l.m.toFixed(2)}`).join(", ") +
        `. Bars span the 10th to 90th percentile of runs. Dashed line: max-ai-credits ${MAX_AIC} per run.` });
    const diamond = (cx, cy, cls) => s("path", { class: cls, d: `M${cx} ${cy - 9}L${cx + 9} ${cy}L${cx} ${cy + 9}L${cx - 9} ${cy}Z` });
    chart.append(...[
      s("text", { x: 0, y: 20 }, "Model: AIC per run, fitted to measured gh-aw runs"),
      [1, 3, 10, 30, 100].map(v => [s("line", { class: "grid", x1: x(v), y1: T, x2: x(v), y2: H - 36 }),
        s("text", { class: "mu", x: x(v), y: H - 12, "text-anchor": "middle" }, String(v))]),
      s("line", { class: "cap", x1: x(MAX_AIC), y1: T - 4, x2: x(MAX_AIC), y2: H - 36 }),
      s("text", { class: "mu", x: W, y: H - 12, "text-anchor": "end" }, "AIC"),
      s("line", { class: "ax", x1: L, y1: H - 36, x2: W - R, y2: H - 36 }),
      lines.map((l, i) => {
        const y = yOf(i), lo = l.m * Math.exp(-Z90 * SIGMA), hi = Math.min(HARD, l.m * Math.exp(Z90 * SIGMA));
        return [s("text", { x: L - 14, y: y + 6, "text-anchor": "end" }, l.name),
          s("line", { class: "bar", x1: x(lo), y1: y, x2: x(hi), y2: y }),
          diamond(x(l.m), y, l.cfg ? "cfg" : "med"),
          s("text", { class: "val", x: x(hi) + 10, y: y + 6 }, l.m < 10 ? l.m.toFixed(2) : l.m.toFixed(1))];
      }),
    ].flat(3));

    const say = h("p", { class: "s-ee-say", "aria-live": "polite" }, "Loading both towns…");
    let gen = 0, busy = false, round = 0;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const still = () => window.CracktroDeck.reducedMotion?.() || matchMedia("(prefers-reduced-motion: reduce)").matches;
    const both = () => Promise.all(SIDES.map(sd => sd.town.run((v, w) => ({ v, w }))));

    // One run at a time in each town, advancing both clocks by the same game time until both runs are charged and
    // their outputs delivered, so both towns draw their costs and failures from the same seeded sequence.
    async function runFive() {
      if (busy) return;
      busy = true;
      const g = gen;
      go.disabled = true;
      try {
        const live = await both();
        if (g !== gen) return;
        const e0 = live.map(({ w }) => w.RepoTown.query("town", "economy").economy);
        for (let n = 0; n < 5 && g === gen; n++) {
          const issue = ISSUES[(round * 5 + n) % ISSUES.length].id;
          say.textContent = `Run ${n + 1} of 5: both towns triage #${ISSUES.find(i => i.id === issue).number}…`;
          const track = live.map(({ v }) => {
            const t = { charged: false, failed: false, delivered: 0 };
            t.off = [v.world.on("economy:charged", d => { if (d.id === "a-triage") { t.charged = true; t.failed = d.failed; } }),
              v.world.on("economy:value", d => { if (d.id === "a-triage") t.delivered++; })];
            return t;
          });
          const ok = live.map(({ v }) => v.world.dispatch("a-triage", issue));
          if (ok.some(o => !o)) { say.textContent = "Refused: a town could not start the run (budget or queue)."; track.forEach(t => t.off.forEach(f => f())); break; }
          live.forEach(({ v }) => v.select("a-triage"));
          const done = t => t.charged && (t.failed || t.delivered >= OUTPUTS.length);
          for (let s2 = 0; s2 < 400 && g === gen && !track.every(done); s2++) {
            for (const [i, { w }] of live.entries()) { w.RepoTown.advanceTime("town", { game: 0.2 }); stats[i].time += 0.2; }
            if (!still() && s2 % 4 === 3) await sleep(16);
          }
          track.forEach(t => t.off.forEach(f => f()));
          if (g !== gen) return;
          live.forEach(({ w }, i) => {
            const e = w.RepoTown.query("town", "economy").economy;
            Object.assign(stats[i], { spent: e.spent, runs: e.runs, failures: e.failures, value: e.value });
          });
          render();
        }
        if (g !== gen) return;
        round++;
        const d = live.map(({ w }, i) => +(w.RepoTown.query("town", "economy").economy.spent - e0[i].spent).toFixed(2));
        say.textContent = `5 runs each: Lean spent ${d[0]} AIC, Heavy ${d[1]} AIC (${d[0] ? (d[1] / d[0]).toFixed(1) : "–"}×) ${stats[0].value === stats[1].value ? "for the same value, drawn with the same luck." : `; value ◆ ${stats[0].value} vs ◆ ${stats[1].value} (a capped heavy run fails).`}`;
      } finally { busy = false; go.disabled = false; }
    }
    const go = button("Run 5 workflow runs in both", "play", { class: "rt-btn rt-primary",
      "aria-label": "Dispatch five Issue triage runs in both towns, one issue at a time, and advance both clocks equally", onclick: runFive });
    const again = button("Reset both", "reset", { "aria-label": "Reload both towns from their starting configuration and clear the readout",
      onclick: () => { for (const sd of SIDES) sd.town.reset(); start(); } });

    function start() {
      const g = ++gen;
      round = 0; busy = false; go.disabled = false;
      stats = SIDES.map(blank); render();
      say.textContent = "Loading both towns…";
      both().then(live => {
        if (g !== gen) return;
        for (const { w } of live) if (!w.RepoTown.query("town", "state").time) w.RepoTown.advanceTime("town", { game: 1 });
        say.textContent = "Same repo, seed and workflow; only engine and tools differ. Run the workload in both.";
      });
    }

    const out = slide({
      group: "economy",
      kicker: "Metrics, currencies and the economy",
      title: "The same workload costs about 8× more on a heavy engine with five tools",
      lede: "Twin towns run one triage workflow: Pi with one tool vs Claude with five tools.",
      layout: "narrow",
      side: [
        tags("implemented", "simulated"),
        h("div", { class: "s-ee-ctl", role: "group", "aria-label": "Run the same workload in both towns" }, go, again),
        table,
        say,
        chart,
        h("p", { class: "s-ee-note" }, h("b", {}, "Model: "),
          "median × e^0.15 per tool; bars: 80% of manual runs; ◇ engine median, ◆ the two towns. Over max-ai-credits (dashed, 100) a run stops and fails."),
      ],
      towns: SIDES.map(sd => sd.town),
      enter: start,
      leave: () => { gen++; },
      notes: "Two synthetic towns, both demo/triage-bench with the same five open issues, the same seed and the same Issue triage factory id; the only difference is the factory's engine and tools: Lean uses Pi with the github tool, Heavy uses Claude with github, edit, bash, web-fetch and web-search. The button dispatches five manual runs in both towns, one issue at a time, and advances both paused clocks by the same game time until each run is charged and its label and comment are delivered. Because both towns share the seed, they draw the same luck: the same failures and adoptions, so value earned matches and only the AI Credits differ. Costs come from RepoTown's log-normal model fitted to measured gh-aw runs: engine medians Copilot 4, Claude 9, Codex 4.1, Pi 1.95, Antigravity 4 AIC, times e^0.15 per tool, so Pi with one tool has a median near 2.3 and Claude with five near 19. The chart is the model, not measurements of these towns; all outcomes are simulated. In this model the engine changes cost, not the adoption odds of labels and comments.",
    });
    out.el.classList.add("s-eco-engines");
    return out;
  },
});
