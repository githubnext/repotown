window.CracktroDeck.slide({
  id: "eco-value",
  css: `
    .s-eco-value .rt-side { gap: 12px; }
    .s-eco-value .s-ev-ctl { display: flex; flex-wrap: wrap; gap: 8px; }
    .s-eco-value .s-ev-ctl .rt-btn { padding-left: 12px; padding-right: 12px; }
    .s-eco-value .s-ev-hud { margin: 0; display: flex; flex-wrap: wrap; gap: 6px 18px; color: var(--rt-fg); font: 600 20px/1.3 var(--mono); }
    .s-eco-value .s-ev-hud span { color: var(--rt-muted); font-weight: 400; }
    .s-eco-value .s-ev-say { margin: 0; min-height: 2.7em; max-height: 2.7em; overflow: hidden; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); }
    .s-eco-value table { width: 100%; border-collapse: collapse; font: 400 18px/1.3 var(--mono); color: var(--rt-fg); }
    .s-eco-value th, .s-eco-value td { padding: 3px 6px; text-align: right; border-bottom: 1px solid rgba(255,255,255,.12); white-space: nowrap; }
    .s-eco-value th:first-child, .s-eco-value td:first-child { text-align: left; }
    .s-eco-value th { color: var(--rt-muted); font-weight: 600; }
    .s-eco-value .s-ev-chart { width: 100%; height: auto; display: block; }
    .s-eco-value .s-ev-chart text { fill: var(--rt-fg); font: 400 17px var(--mono); }
    .s-eco-value .s-ev-chart .ax { stroke: #9198a1; stroke-width: 1.5; }
    .s-eco-value .s-ev-chart .mk { fill: #0d1117; stroke: #e3b341; stroke-width: 3; }
    .s-eco-value .s-ev-chart .mu { fill: #9198a1 !important; }
    .s-eco-value .s-ev-target { margin: 0; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); }
    .s-eco-value .s-ev-target span { color: var(--rt-muted); }
    .s-eco-value .s-ev-note { margin: 0; color: var(--rt-muted); font-size: 18px; line-height: 1.35; }
    .s-eco-value .s-ev-note b { color: var(--rt-fg); font-weight: 600; }
  `,
  build: (k) => {
    const { h, s, town, slide, tags, button } = k;
    // Adoption rates (fitted to gh-aw data) and Value weights (game choices), as in RepoTown's economy model.
    const OUT = {
      "add-labels": { adopt: 99, value: 1 },
      "add-comment": { adopt: 97, value: 1 },
      "close-issue": { adopt: 90, value: 3 },
      "create-issue": { adopt: 14, value: 4 },
      "create-pull-request": { adopt: 79, value: 10 },
    };
    const AGENTS = [
      { id: "a-label", name: "Labeler", short: "Lab", shape: "circle", engine: "pi", status: "idle",
        workflow: { on: "workflow_dispatch", tools: ["github"], outputs: ["add-labels"], prompt: "Label the target issue." } },
      { id: "a-close", name: "Dup closer", short: "Dup", shape: "square", engine: "copilot", status: "idle",
        workflow: { on: "workflow_dispatch", tools: ["github"], outputs: ["add-comment", "close-issue"],
          prompt: "Comment with the original issue and close the target issue as a duplicate." } },
      { id: "a-scout", name: "Docs scout", short: "Sct", shape: "triangle", engine: "copilot", status: "idle",
        workflow: { on: "workflow_dispatch", tools: ["github"], outputs: ["create-issue"], prompt: "File one issue about a docs gap." } },
      { id: "a-fixer", name: "Bug fixer", short: "Fix", shape: "diamond", engine: "claude", status: "idle",
        workflow: { on: "workflow_dispatch", tools: ["github", "edit", "bash"], outputs: ["create-pull-request"],
          prompt: "Open a pull request that fixes the target issue." } },
    ];
    const ISSUES = [
      "Export button does nothing on Safari", "Crash when the CSV has an empty row", "Dark mode loses focus ring",
      "Duplicate: Safari export broken", "Timezone shown as UTC in receipts", "Typo on the pricing page",
      "Search ignores accents", "Duplicate: empty CSV row crash",
    ].map((title, i) => ({ id: `i${i + 1}`, number: 11 + i, title, state: "open", labels: i % 3 ? [] : ["bug"] }));
    const config = {
      data: {
        name: "demo/value-desk",
        branch: { name: "main", status: "success" },
        issues: ISSUES,
        agents: AGENTS.map(({ short, shape, ...a }) => a),
        people: [{ id: "dev01", avatar: "mona", label: "Ada", script: "developer" }],
      },
      game: { game: "town", seed: "value-5", economy: { budget: 400, maxAic: 100, maxDailyAic: 60 } },
      view: { select: "a-fixer" },
    };
    const t = town({ title: "demo/value-desk", config, flags: ["cityTime"],
      hint: "Clock paused. The HUD's gem counter is the town's Value; it grows only when an output is adopted." });

    const hud = h("p", { class: "s-ev-hud", "aria-live": "polite" });
    const say = h("p", { class: "s-ev-say", "aria-live": "polite" }, "Loading the town…");
    const rows = h("tbody");
    const table = h("table", { "aria-label": "Value by workflow: fitted adoption rate, game value weight, runs, AI Credits spent and Value earned (simulated)" },
      h("thead", {}, h("tr", {}, ["Workflow → output", "Adopt", "Weight", "Runs", "AIC", "Value"].map(c => h("th", { scope: "col" }, c)))), rows);
    const targets = h("p", { class: "s-ev-target", "aria-live": "polite" });

    const W = 700, H = 176, L = 58, R = 24, T = 30, B = 34;
    const chart = s("svg", { class: "s-ev-chart", viewBox: `0 0 ${W} ${H}`, role: "img" });
    const marker = (shape, x, y) => {
      const r = 8;
      if (shape === "square") return s("rect", { class: "mk", x: x - r, y: y - r, width: 2 * r, height: 2 * r });
      if (shape === "triangle") return s("path", { class: "mk", d: `M${x} ${y - r - 2}L${x + r + 1} ${y + r}L${x - r - 1} ${y + r}Z` });
      if (shape === "diamond") return s("path", { class: "mk", d: `M${x} ${y - r - 3}L${x + r + 3} ${y}L${x} ${y + r + 3}L${x - r - 3} ${y}Z` });
      return s("circle", { class: "mk", cx: x, cy: y, r });
    };
    const ratio = f => (f?.spent ? (f.value / f.spent).toFixed(2) : "–");
    function draw(e) {
      const fs = AGENTS.map(a => ({ a, f: e?.factories?.[a.id] ?? { spent: 0, value: 0 } }));
      const xMax = Math.max(10, ...fs.map(p => p.f.spent)) * 1.1, yMax = Math.max(10, ...fs.map(p => p.f.value)) * 1.15;
      const x = v => L + (v / xMax) * (W - L - R), y = v => T + (1 - v / yMax) * (H - T - B);
      chart.setAttribute("aria-label", `Simulated Value earned against AI Credits spent per workflow: ${fs.map(p =>
        `${p.a.name} ${p.f.value} value for ${p.f.spent} AIC, ${ratio(p.f)} value per AIC`).join("; ")}.`);
      chart.replaceChildren(...[
        s("line", { class: "ax", x1: L, y1: T, x2: L, y2: H - B }), s("line", { class: "ax", x1: L, y1: H - B, x2: W - R, y2: H - B }),
        s("text", { x: L, y: T - 14 }, "Value (gems) ↑ · simulated"),
        s("text", { x: W - R, y: H - B + 24, "text-anchor": "end" }, `AIC spent → ${Math.round(xMax)}`),
        s("text", { x: L - 10, y: H - B + 6, "text-anchor": "end" }, "0"),
        s("text", { x: L - 10, y: T + 6, "text-anchor": "end" }, String(Math.round(yMax))),
        s("text", { x: L, y: H - B + 24, "text-anchor": "middle" }, "0"),
        fs.some(p => p.f.runs) ? null : s("text", { class: "mu", x: (L + W - R) / 2, y: (T + H - B) / 2, "text-anchor": "middle" }, "Run a workflow to plot it"),
        fs.filter(p => p.f.runs).map(p => {
          const px = x(p.f.spent), py = y(p.f.value), right = px < W - 260;
          return [marker(p.a.shape, px, py), s("text", { x: right ? px + 16 : px - 16, y: py + 6, "text-anchor": right ? "start" : "end" },
            `${p.a.name} ${ratio(p.f)}/AIC`)];
        })].flat(2).filter(Boolean));
      // Spread overlapping labels vertically.
      const labels = [...chart.querySelectorAll("text")].slice(5);
      labels.sort((a, b) => +a.getAttribute("y") - +b.getAttribute("y"));
      for (let i = 1; i < labels.length; i++) {
        const p = labels[i - 1], c = labels[i];
        if (+c.getAttribute("y") - +p.getAttribute("y") < 20 && Math.abs(+c.getAttribute("x") - +p.getAttribute("x")) < 300) c.setAttribute("y", +p.getAttribute("y") + 20);
      }
    }

    let gen = 0, busy = false, turn = 0;
    function read(v, w) {
      const e = w.RepoTown.query("town", "economy").economy;
      if (!e) return null;
      hud.replaceChildren(h("b", {}, `◆ ${e.value} value`), " ",
        h("span", {}, `✦ ${Math.floor(e.wallet)}/${e.budget} AIC · ${e.pending} pending · ${(e.value / Math.max(e.spent, 0.01)).toFixed(2)}/AIC`));
      rows.replaceChildren(...AGENTS.map(a => {
        const f = e.factories[a.id] ?? {}, outs = a.workflow.outputs;
        return h("tr", {}, h("td", {}, `${a.name} → ${outs.map(o => o.replace("create-pull-request", "PR").replace("create-issue", "issue").replace("add-", "").replace("close-issue", "close")).join("+")}`),
          h("td", {}, outs.map(o => `${OUT[o].adopt}%`).join("/")), h("td", {}, outs.map(o => OUT[o].value).join("+")),
          h("td", {}, String(f.runs ?? 0)), h("td", {}, String(f.spent ?? 0)), h("td", {}, String(f.value ?? 0)));
      }));
      const by = Object.entries(e.targetValue ?? {}).sort((a, b) => b[1] - a[1]);
      const name = id => { const x = v.world.model.byId.get(id); return x?.kind === "issue" ? (x.number ? `#${x.number}` : "scout issue") : x?.kind === "pull" ? `PR(${x.closes ? `#${v.world.model.byId.get(x.closes)?.number}` : id})` : id.replace(/^a-(\w+)-/, "new $1 "); };
      targets.replaceChildren(h("b", {}, "Value by target: "), by.length ? by.slice(0, 6).map(([id, n]) => `${name(id)} ${n}`).join(" · ") : h("span", {}, "nothing adopted yet"));
      draw(e);
      return e;
    }
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const still = () => window.CracktroDeck.reducedMotion?.() || matchMedia("(prefers-reduced-motion: reduce)").matches;
    const idle = v => AGENTS.every(a => { const st = v.world.workflowStatus(a.id); return !st.running && !st.queued; });

    async function act(fn) {
      if (busy) return;
      busy = true;
      const g = gen;
      for (const b of ctl.querySelectorAll("button")) b.disabled = true;
      try {
        await t.run(async (v, w) => {
          const step = dt => w.RepoTown.advanceTime("town", { game: dt });
          const msg = await fn(v, w, step, g);
          if (g !== gen) return;
          read(v, w);
          say.textContent = msg ?? "";
        });
      } finally { busy = false; for (const b of ctl.querySelectorAll("button")) b.disabled = false; }
    }
    const open = v => ISSUES.map(i => i.id).filter(id => v.world.model.byId.get(id)?.state === "open");
    // Dispatch one or all workflows, then advance until the runs finish and couriers deliver their outputs.
    const dispatch = ids => act(async (v, w, step, g) => {
      const e0 = w.RepoTown.query("town", "economy").economy, pool = open(v), sent = [];
      for (const id of ids) {
        const target = id === "a-scout" ? undefined : pool[turn++ % Math.max(pool.length, 1)];
        if (v.world.dispatch(id, target)) sent.push(AGENTS.find(a => a.id === id).name);
      }
      if (!sent.length) return "Refused: no workflow could run.";
      v.select(ids.at(-1)); v.focus(ids.at(-1));
      for (let n = 0; n < 120 && g === gen && !idle(v); n++) { step(0.2); if (!still() && n % 3 === 2) await sleep(16); }
      const failed = ids.filter(id => v.world.model.byId.get(id)?.state === "failure");
      // Couriers carry the outputs after the run: wait until each created issue or PR is delivered and pending.
      const want = e0.pending + ids.filter(id => (id === "a-scout" || id === "a-fixer") && !failed.includes(id)).length;
      for (let n = 0; n < 15 && g === gen && w.RepoTown.query("town", "economy").economy.pending < want; n++) { step(0.2); if (!still() && n % 3 === 2) await sleep(16); }
      const e = w.RepoTown.query("town", "economy").economy;
      return `${sent.join(", ")} spent ${(e.spent - e0.spent).toFixed(2)} AIC and earned ${e.value - e0.value} value meanwhile` +
        `${failed.length ? ` (${failed.map(id => AGENTS.find(a => a.id === id).name).join(", ")} failed: no output)` : ""}. ` +
        (e.pending ? `${e.pending} created item${e.pending === 1 ? " awaits" : "s await"} a decision: Advance.` : "");
    });
    const advance = () => act(async (v, w, step, g) => {
      const e0 = w.RepoTown.query("town", "economy").economy;
      for (let n = 0; n < 300 && g === gen; n++) {
        step(0.2);
        if (!still() && n % 3 === 2) await sleep(16);
        if (!w.RepoTown.query("town", "economy").economy.pending) break;
      }
      const e = w.RepoTown.query("town", "economy").economy, dt = e.value - e0.value;
      return e0.pending ? `Adoption decided: +${dt} value. ${e.pending ? `${e.pending} still waiting.` : "Ada approved agent PRs, merged ones paid 10; rejected issues and PRs pay 0."}`
        : "Nothing was awaiting adoption; time advanced a little.";
    });

    const ctl = h("div", { class: "s-ev-ctl", role: "group", "aria-label": "Dispatch workflows and advance time" },
      button("Run all", "play", { class: "rt-btn rt-primary", "aria-label": "Dispatch all four workflows once each", onclick: () => dispatch(AGENTS.map(a => a.id)) }),
      AGENTS.map(a => button(a.name, null, { "aria-label": `Dispatch ${a.name} once`, onclick: () => dispatch([a.id]) })),
      button("Advance", null, { "aria-label": "Advance to adoption: simulated time until every pending output is adopted or rejected", onclick: advance }));

    function start() {
      const g = ++gen;
      turn = 0;
      hud.replaceChildren(); rows.replaceChildren(); targets.replaceChildren(); draw(null);
      say.textContent = "Loading the town…";
      t.run((v, w) => {
        if (g !== gen) return;
        if (!w.RepoTown.query("town", "state").time) w.RepoTown.advanceTime("town", { game: 1 });
        read(v, w);
        say.textContent = "No value yet: run the workflows, then advance time until people adopt their outputs.";
      });
    }

    const out = slide({
      group: "economy",
      kicker: "Metrics, currencies and the economy",
      title: "Value is earned only when people adopt an output",
      lede: "Run four workflows, let people decide, then compare value per AI Credit.",
      layout: "narrow",
      side: [
        tags("implemented", "simulated"),
        ctl,
        hud,
        table,
        chart,
        targets,
        say,
        h("p", { class: "s-ev-note" }, h("b", {}, "Data vs design: "),
          "adoption rates (Adopt) are fitted to gh-aw data; gem weights are game choices. A PR pays only after a person approves it."),
      ],
      towns: [t],
      enter: start,
      leave: () => { gen++; },
      notes: "Synthetic town demo/value-desk on a paused clock with eight open issues, one developer resident (Ada) who approves pull requests, and four manually dispatched agent factories: a Pi labeler (add-labels), a Copilot duplicate closer (add-comment plus close-issue), a Copilot docs scout (create-issue) and a Claude bug fixer (create-pull-request). Run buttons dispatch real simulated runs on the next open issue and advance time until their outputs are delivered; labels, comments and closes are adopted on delivery. Advance to adoption steps time until every created issue and pull request is decided: agent issues are completed 14% of the time, agent pull requests merge 79% of the time and only after Ada approves them. The readout is RepoTown.query(\"town\", \"economy\"): value and AIC per factory and targetValue per issue or pull request. The chart plots simulated value against AIC spent per workflow with a distinct shape and a direct label. Adoption rates are fitted to gh-aw data; gem weights are game choices; all outcomes are simulated.",
    });
    out.el.classList.add("s-eco-value");
    return out;
  },
});
