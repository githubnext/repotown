window.CracktroDeck.slide({
  id: "eco-aic",
  css: `
    .s-eco-aic .rt-side { gap: 12px; }
    .s-eco-aic .s-ea-ctl { display: flex; flex-wrap: wrap; gap: 10px; }
    .s-eco-aic .s-ea-hud { margin: 0; display: flex; flex-wrap: wrap; gap: 6px 18px; color: var(--rt-fg); font: 600 20px/1.3 var(--mono); }
    .s-eco-aic .s-ea-hud span { color: var(--rt-muted); font-weight: 400; }
    .s-eco-aic .s-ea-say { margin: 0; min-height: 1.35em; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); }
    .s-eco-aic table { width: 100%; border-collapse: collapse; font: 400 18px/1.3 var(--mono); color: var(--rt-fg); }
    .s-eco-aic th, .s-eco-aic td { padding: 3px 8px; text-align: right; border-bottom: 1px solid rgba(255,255,255,.12); white-space: nowrap; }
    .s-eco-aic th:first-child, .s-eco-aic td:first-child { text-align: left; }
    .s-eco-aic th { color: var(--rt-muted); font-weight: 600; }
    .s-eco-aic .s-ea-chart { width: 100%; height: auto; display: block; }
    .s-eco-aic .s-ea-chart text { fill: var(--rt-fg); font: 400 17px var(--mono); }
    .s-eco-aic .s-ea-chart .ax { stroke: #9198a1; stroke-width: 1.5; }
    .s-eco-aic .s-ea-chart .cap { stroke: #9198a1; stroke-width: 1.5; stroke-dasharray: 6 5; }
    .s-eco-aic .s-ea-chart .ln { stroke: #e3b341; stroke-width: 3; fill: none; }
    .s-eco-aic .s-ea-chart .pt { fill: #0d1117; stroke: #e3b341; stroke-width: 3; }
    .s-eco-aic .s-ea-chart .mu { fill: #9198a1; }
    .s-eco-aic .s-ea-note { margin: 0; color: var(--rt-muted); font-size: 18px; line-height: 1.35; }
    .s-eco-aic .s-ea-note b { color: var(--rt-fg); font-weight: 600; }
  `,
  build: (k) => {
    const { h, s, town, slide, tags, button } = k;
    const BUDGET = 80;
    const AGENTS = [
      { id: "a-triage", name: "Issue triage", engine: "copilot", status: "idle",
        workflow: { on: "issues", tools: ["github"], outputs: ["add-labels"], maxDailyAic: 10,
          prompt: "Label each new issue as bug, docs or enhancement." } },
      { id: "a-fixer", name: "Bug fixer", engine: "claude", status: "idle",
        workflow: { on: "workflow_dispatch", tools: ["github", "edit", "bash"], outputs: ["create-pull-request"], maxAic: 30,
          prompt: "Reproduce the bug in the target issue and open a pull request that fixes it." } },
      { id: "a-scout", name: "Daily docs scout", engine: "pi", status: "idle",
        workflow: { on: "schedule", tools: ["github"], outputs: ["create-issue"],
          prompt: "Find one gap in the docs and file an issue about it." } },
    ];
    const config = {
      data: {
        name: "demo/credit-desk",
        branch: { name: "main", status: "success" },
        issues: [
          { id: "i1", number: 3, title: "Export button does nothing on Safari", state: "open", labels: ["bug"] },
          { id: "i2", number: 4, title: "Document the CSV import format", state: "open", labels: [] },
        ],
        agents: AGENTS,
        people: [{ id: "dev01", avatar: "mona", label: "Ada", script: "idle" }],
      },
      game: { game: "town", seed: "eco-aic", economy: { budget: BUDGET, maxAic: 100, maxDailyAic: 60 } },
      view: { select: "a-fixer" },
    };
    const t = town({ title: "demo/credit-desk", config, flags: ["cityTime"],
      hint: "Clock paused: only the buttons spend credits. The HUD's sparkle counter shows AI Credits left / monthly budget." });

    const NAMES = Object.fromEntries(AGENTS.map(a => [a.id, a]));
    const hud = h("p", { class: "s-ea-hud", "aria-live": "polite" });
    const say = h("p", { class: "s-ea-say", "aria-live": "polite" }, "Loading the town…");
    const rows = h("tbody");
    const ledger = h("table", { "aria-label": "Spend per agent factory (simulated)" },
      h("thead", {}, h("tr", {}, ["Factory", "Last run / cap", "Today / cap", "Month", "Runs"].map(c => h("th", { scope: "col" }, c)))), rows);

    const W = 700, H = 200, L = 58, R = 20, T = 34, B = 36;
    const chart = s("svg", { class: "s-ea-chart", viewBox: `0 0 ${W} ${H}`, role: "img" });
    let points = [], gen = 0, busy = false;

    function draw() {
      const n = Math.max(points.length, 2), x = i => L + (i * (W - L - R)) / (n - 1), y = v => T + (1 - v / BUDGET) * (H - T - B);
      const last = points.at(-1);
      chart.setAttribute("aria-label", `Simulated AI Credits left after each step: ${points.map(p => `${p.label} ${Math.round(p.wallet)}`).join(", ")} of ${BUDGET}.`);
      const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.wallet).toFixed(1)}`).join(" ");
      const show = points.length <= 12 ? points.map((p, i) => i) : [0, ...points.map((p, i) => i).slice(-10)];
      chart.replaceChildren(...[
        s("line", { class: "ax", x1: L, y1: T, x2: L, y2: H - B }), s("line", { class: "ax", x1: L, y1: H - B, x2: W - R, y2: H - B }),
        s("line", { class: "cap", x1: L, y1: y(BUDGET), x2: W - R, y2: y(BUDGET) }),
        s("text", { x: L - 14, y: y(BUDGET) + 6, "text-anchor": "end" }, String(BUDGET)),
        s("text", { x: L - 14, y: H - B + 6, "text-anchor": "end" }, "0"),
        s("text", { x: W - R, y: T - 14, "text-anchor": "end" }, "dashed line: monthly budget"),
        s("text", { x: L, y: T - 14 }, "AIC left · simulated"),
        points.length > 1 ? s("path", { class: "ln", d: path }) : null,
        points.map((p, i) => s("circle", { class: "pt", cx: x(i), cy: y(p.wallet), r: 6 })),
        show.map(i => s("text", { x: x(i), y: H - B + 26, "text-anchor": "middle" }, points[i].label)),
        last && points.length > 1 ? s("text", { x: Math.min(x(points.length - 1), W - R - 30), y: Math.max(T + 18, y(last.wallet) - 12), "text-anchor": "middle" },
          String(Math.round(last.wallet))) : null].flat().filter(Boolean));
    }

    function read(w) {
      const e = w.RepoTown.query("town", "economy").economy;
      if (!e) return null;
      hud.replaceChildren(
        h("b", {}, `✦ ${Math.floor(e.wallet)}/${e.budget} AIC`), " ",
        h("span", {}, `spent ${e.spent} · runs ${e.runs} · failed ${e.failures} · day ${e.day}/${e.days}${e.broken ? " · ! BROKEN" : ""}`));
      rows.replaceChildren(...AGENTS.map(a => {
        const f = e.factories[a.id] ?? {};
        return h("tr", {}, h("td", {}, `${a.name} (${a.engine})`), h("td", {}, `${f.lastAic ?? "–"} / ${f.maxAic ?? "–"}`),
          h("td", {}, `${f.today ?? 0} / ${f.maxDailyAic ?? "–"}${f.stalled ? " stalled" : ""}`), h("td", {}, String(f.spent ?? 0)), h("td", {}, String(f.runs ?? 0)));
      }));
      return e;
    }
    const record = (w, label) => { const e = read(w); if (e) { points.push({ label, wallet: e.wallet }); draw(); } return e; };
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const still = () => window.CracktroDeck.reducedMotion?.() || matchMedia("(prefers-reduced-motion: reduce)").matches;
    const idle = v => AGENTS.every(a => { const st = v.world.workflowStatus(a.id); return !st.running && !st.queued; });

    async function act(label, fn) {
      if (busy) return;
      busy = true;
      const g = gen;
      for (const b of ctl.querySelectorAll("button")) b.disabled = true;
      try {
        await t.run(async (v, w) => {
          const step = dt => w.RepoTown.advanceTime("town", { game: dt });
          const msg = await fn(v, w, step, g);
          if (g !== gen) return;
          const e = record(w, label);
          say.textContent = msg ?? "";
          if (e?.broken) say.textContent += " Budget empty: every factory is broken until next month.";
        });
      } finally { busy = false; for (const b of ctl.querySelectorAll("button")) b.disabled = false; }
    }
    // A manual dispatch, then simulated time until the run is charged.
    const run = (id, target) => act(id === "a-fixer" ? "Fix" : "Tri", async (v, w, step, g) => {
      const before = w.RepoTown.query("town", "economy").economy;
      if (!v.world.dispatch(id, target)) return before?.broken ? `Refused: ${NAMES[id].name} cannot run.` : `Refused: ${NAMES[id].name}'s queue is full.`;
      v.select(id); v.focus(id);
      for (let n = 0; n < 100 && g === gen; n++) {
        step(0.2);
        const st = v.world.workflowStatus(id);
        if (!st.running && !st.queued) break;
        if (!still()) await sleep(20);
      }
      const e = w.RepoTown.query("town", "economy").economy, f = e.factories[id], other = +(e.spent - before.spent - f.lastAic).toFixed(2);
      return `${NAMES[id].name} (manual dispatch) charged ${f.lastAic} AIC${v.world.model.byId.get(id)?.state === "failure" ? ", and the run failed" : ""}${other > 0 ? `; triggered runs spent ${other} more meanwhile` : ""}.`;
    });
    const day = () => act("+1d", async (v, w, step, g) => {
      const e0 = w.RepoTown.query("town", "economy").economy;
      for (let n = 0; n < 40 && g === gen; n++) { step(0.5); if (!still() && n % 4 === 3) await sleep(20); }
      for (let n = 0; n < 60 && g === gen && !idle(v); n++) step(0.2);
      const e = w.RepoTown.query("town", "economy").economy;
      return `One game day: ${e.runs - e0.runs} triggered run${e.runs - e0.runs === 1 ? "" : "s"} spent ${(e.spent - e0.spent).toFixed(2)} AIC (schedule, then issues).`;
    });

    const ctl = h("div", { class: "s-ea-ctl", role: "group", "aria-label": "Spend AI Credits in the town" },
      button("Run Bug fixer", "play", { class: "rt-btn rt-primary", "aria-label": "Dispatch the Bug fixer workflow (Claude, three tools) on issue #3", onclick: () => run("a-fixer", "i1") }),
      button("Run Issue triage", "play", { "aria-label": "Dispatch the Issue triage workflow (Copilot, one tool) on issue #4", onclick: () => run("a-triage", "i2") }),
      button("+1 day", null, { "aria-label": "Advance the town by one simulated game day", onclick: day }));

    function start() {
      const g = ++gen;
      points = []; draw(); hud.replaceChildren(); rows.replaceChildren(); say.textContent = "Loading the town…";
      t.run((v, w) => {
        if (g !== gen) return;
        if (!w.RepoTown.query("town", "state").time) w.RepoTown.advanceTime("town", { game: 1 });
        record(w, "start");
        say.textContent = `Fresh month: ${BUDGET} AIC. Dispatch a run or advance a day.`;
      });
    }

    const out = slide({
      group: "economy",
      kicker: "Metrics, currencies and the economy",
      title: "Every agentic workflow run spends AI Credits from one monthly town budget",
      lede: "1 AIC = $0.01 of model inference, the unit gh-aw meters. Dispatch a run or let a day pass, and watch the town's wallet fall.",
      layout: "narrow",
      side: [
        tags("implemented", "simulated"),
        ctl,
        hud,
        ledger,
        chart,
        say,
        h("p", { class: "s-ea-note" }, h("b", {}, "Guardrails: "), "max-ai-credits stops one run at its cap (it fails); max-daily-ai-credits stalls event runs until tomorrow (manual dispatch skips it); an empty budget breaks every factory until the month refills."),
      ],
      towns: [t],
      enter: start,
      leave: () => { gen++; },
      notes: "Synthetic town demo/credit-desk on a paused clock with an 80 AIC monthly budget and three agent factories: a Claude bug fixer with three tools and a 30 AIC per-run cap, a Copilot issue triage on issues with a 10 AIC daily cap, and a Pi daily docs scout on schedule. Run buttons manually dispatch a real simulated run and advance time until it is charged; +1 day advances 20 game seconds so the scheduled scout files an issue, which triggers triage. Costs are sampled from RepoTown's log-normal model fitted to gh-aw runs (median 3.8 AIC); they are simulated, not GitHub billing. The readout is RepoTown.query(\"town\", \"economy\") and the chart plots credits left after each step.",
    });
    out.el.classList.add("s-eco-aic");
    return out;
  },
});
