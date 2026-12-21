window.CracktroDeck.slide({
  id: "eco-instruments",
  css: `
    .s-eco-instruments .rt-body { transition: none; }
    .rt.rt-narrow.s-eco-instruments .rt-body { grid-template-columns: 880px 1fr; }
    .rt.rt-narrow.s-eco-instruments.s-ei-wide .rt-body { grid-template-columns: 1240px 1fr; }
    .s-eco-instruments .rt-side { gap: 10px; }
    .s-eco-instruments .s-ei-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-eco-instruments .s-ei-row .rt-btn { padding: 5px 10px; }
    .s-eco-instruments .s-ei-lbl { color: var(--rt-muted); font: 600 18px/1.2 var(--mono); text-transform: uppercase; letter-spacing: .04em; margin-right: 4px; }
    .s-eco-instruments .rt-cards { gap: 8px; }
    .s-eco-instruments .rt-card { padding: 6px 10px; grid-template-columns: auto 1fr; gap: 0 8px; align-items: baseline; text-align: left; }
    .s-eco-instruments .rt-card b { font-size: 19px; }
    .s-eco-instruments .rt-card small { grid-column: 2; font-size: 18px; }
    .s-eco-instruments table { width: 100%; border-collapse: collapse; color: var(--rt-fg); font: 400 18px/1.25 var(--sans); }
    .s-eco-instruments th, .s-eco-instruments td { padding: 3px 8px; text-align: left; vertical-align: top; border-bottom: 1px solid rgba(255,255,255,.12); }
    .s-eco-instruments thead th { color: var(--rt-muted); font: 600 18px/1.25 var(--mono); }
    .s-eco-instruments tbody th { font-weight: 600; }
    .s-eco-instruments .s-ei-tile td:nth-child(2) { font-variant-numeric: tabular-nums; }
    .s-eco-instruments .s-ei-tile tbody th { white-space: nowrap; }
    .s-eco-instruments .s-ei-tile td:nth-child(3) { color: var(--rt-muted); }
    .s-eco-instruments .s-ei-say { margin: 0; min-height: 2.6em; max-height: 2.6em; overflow: hidden; color: var(--rt-fg); font: 400 18px/1.3 var(--mono); }
    .s-eco-instruments .s-ei-chart { width: 100%; height: auto; display: block; }
    .s-eco-instruments .s-ei-chart text { fill: var(--rt-fg); font: 400 18px var(--mono); }
    .s-eco-instruments .s-ei-chart .mu { fill: #9198a1; }
    .s-eco-instruments .s-ei-chart .bar { fill: url(#s-ei-hatch); stroke: #f0883e; stroke-width: 2; }
    .s-eco-instruments .s-ei-chart .bar.top { fill: #f0883e; }
    .s-eco-instruments .s-ei-lb { display: inline-flex; gap: 6px; align-items: baseline; white-space: nowrap; font: 600 18px/1.2 var(--mono); }
    .s-eco-instruments .s-ei-lb::before { font-weight: 700; }
    .s-eco-instruments .s-ei-lb.measured { color: #3fb950; } .s-eco-instruments .s-ei-lb.measured::before { content: "●"; }
    .s-eco-instruments .s-ei-lb.simulated { color: #4493f8; } .s-eco-instruments .s-ei-lb.simulated::before { content: "≈"; }
    .s-eco-instruments .s-ei-lb.experimental { color: #d29922; } .s-eco-instruments .s-ei-lb.experimental::before { content: "△"; }
    .s-eco-instruments .s-ei-lb.gap { color: #f0883e; } .s-eco-instruments .s-ei-lb.gap::before { content: "!"; }
    .s-eco-instruments .s-ei-inv td, .s-eco-instruments .s-ei-inv tbody th { white-space: nowrap; }
    .s-eco-instruments .s-ei-inv td, .s-eco-instruments .s-ei-inv th { padding-top: 1px; padding-bottom: 1px; line-height: 1.2; }
    .s-eco-instruments .s-ei-note { margin: 0; color: var(--rt-muted); font: 400 18px/1.3 var(--sans); }
    .s-eco-instruments .s-ei-note b { color: var(--rt-fg); }
    .s-eco-instruments [hidden] { display: none !important; }
  `,
  build: (k) => {
    const { h, s, town, slide, tags, button, inventory } = k;
    const config = {
      data: {
        name: "demo/metrics-desk",
        branch: { name: "main", status: "failure" },
        issues: [
          { id: "i1", number: 11, title: "Checkout times out on slow networks", state: "open", labels: ["bug"] },
          { id: "i2", number: 12, title: "Add dark mode to the dashboard", state: "open", labels: ["enhancement"] },
          { id: "i3", number: 13, title: "Document the webhook retry policy", state: "open", labels: ["documentation"] },
          { id: "i4", number: 9, title: "Old login page still reachable", state: "closed", closeReason: "completed" },
        ],
        pulls: [
          { id: "p1", number: 21, title: "Retry checkout requests", state: "open", checks: "failure", review: "changes", author: "copilot", size: 180, health: 38 },
          { id: "p2", number: 22, title: "Cache the price lookup", state: "open", checks: "success", review: "pending", author: "claude", size: 120, health: 64 },
          { id: "p6", number: 25, title: "Batch invoice emails", state: "open", checks: "success", review: "pending", author: "pi", size: 140, health: 46 },
          { id: "p3", number: 23, title: "Dark mode tokens", state: "draft", checks: "running", review: "pending", author: "mona", size: 90, health: 88 },
          { id: "p4", number: 24, title: "Webhook retry docs", state: "open", checks: "success", review: "approved", author: "codex", size: 40, health: 91 },
          { id: "p5", number: 20, title: "Remove legacy login", state: "merged", checks: "success", review: "approved", author: "mona", size: 220, health: 82 },
        ],
        runs: [
          { id: "r1", number: 301, name: "CI", status: "failure", for: "branch" },
          { id: "r2", number: 302, name: "CI", status: "running", for: "p3" },
        ],
        agents: [
          { id: "a1", name: "Daily triage", engine: "copilot", status: "idle",
            workflow: { on: "schedule", tools: ["github"], outputs: ["add-labels"], prompt: "Label every unlabeled open issue." } },
        ],
        dependencies: [
          { id: "d1", name: "left-pad", version: "1.1.0", latest: "1.3.0", ecosystem: "npm", state: "alert", severity: "high" },
          { id: "d2", name: "lodash", version: "4.17.20", latest: "4.17.21", ecosystem: "npm", state: "outdated" },
        ],
        codeScanning: [{ id: "s1", title: "SQL built from user input", rule: "js/sql-injection", tool: "CodeQL", path: "src/db.js", line: 42, severity: "high" }],
        people: [
          { id: "dev01", avatar: "mona", label: "Ada", script: "idle" },
          { id: "dev02", avatar: "ducky", label: "Bo", script: "idle" },
        ],
      },
      game: { game: "town", seed: "eco-instruments" },
      extensions: [{ version: 1, id: "demo.instruments", contributes: [
        { id: "checks", point: "minimap.layers", layer: { name: "PR checks", hint: "Open pull requests by check result", list: true,
          query: "SELECT title, checks AS status FROM pulls WHERE state IN ('open', 'draft')", empty: "No open pull requests" } },
      ] }],
      view: { motion: false, minimap: { open: true, layer: "attention" } },
    };
    const t = town({ title: "demo/metrics-desk", config, flags: ["cityTime"],
      hint: "Clock paused. HUD counters (top) are town-wide; the Map panel (bottom right) colours every tile by the chosen layer." });

    // ---- Instruments pane -------------------------------------------------------------------------------------------
    const LAYERS = [["status", "Status"], ["activity", "Activity"], ["health-map", "Health"], ["attention", "Attention"], ["debt", "Debt"], ["checks", "PR checks"]];
    const layerBtns = LAYERS.map(([id, name]) => button(name, null, {
      "data-layer": id, "aria-pressed": String(id === "attention"), "aria-label": `Show the ${name} layer on the minimap`,
      onclick: () => { showTab(0); t.run(v => { v.minimap(true); v.minimapLayer(id); refresh(); }); } }));
    const paint = button("Paint town", null, { "aria-pressed": "false",
      "aria-label": "Paint town: apply the minimap layer to the town's buildings (the Map panel's Apply layer to town checkbox)",
      onclick: () => t.run((v, w) => {
        v.minimap(true);
        w.document.querySelector(".ccity-town-layer input")?.click();
        refresh();
      }) });

    const cards = inventory(t, [
      { id: "p1", glyph: "⇅", name: "PR #21", text: "health 38, failing" },
      { id: "p4", glyph: "⇅", name: "PR #24", text: "health 91, approved" },
      { id: "r1", glyph: "⚙", name: "CI run", text: "failing on main" },
      { id: "d1", glyph: "⚓", name: "left-pad", text: "Dependabot alert" },
      { id: "s1", glyph: "⚠", name: "Code scan", text: "CodeQL alert" },
      { id: "a1", glyph: "✦", name: "Daily triage", text: "agent factory" },
    ], { cols: 3, action: (v, id) => { v.select(id); v.focus(id); setTimeout(refresh, 50); } });

    const tileHead = h("tr", {}, h("th", { scope: "col" }, "Metric"), h("th", { scope: "col" }, "This tile"), h("th", { scope: "col" }, "Town aggregate (HUD)"));
    const tileBody = h("tbody");
    const tileTable = h("table", { class: "s-ei-tile", "aria-label": "Selected tile's metrics next to the town-wide aggregate" }, h("thead", {}, tileHead), tileBody);

    const say = h("p", { class: "s-ei-say", "aria-live": "polite" }, "Loading the town…");
    const act = button("Repair", null, { "aria-label": "Act on the selected tile", disabled: true, onclick: () => doAct() });
    const day = button("Next day", "play", { class: "rt-btn rt-primary", "aria-label": "Advance the paused clock one simulated day; the scheduled triage factory runs and spends AI Credits",
      onclick: () => t.run(async (v, w) => { for (let i = 0; i < 10; i++) w.RepoTown.advanceTime("town", { game: 2 }); refresh(); }) });

    const W = 700, ROW = 27, chart = s("svg", { class: "s-ei-chart", viewBox: `0 0 ${W} 200`, role: "img",
      "aria-label": "Attention tiles per town block: loading" });

    const instruments = h("div", { class: "s-ei-pane", style: "display:grid;gap:8px" },
      h("div", { class: "s-ei-row", role: "group", "aria-label": "Minimap layer" }, ...layerBtns, paint),
      cards, tileTable,
      h("div", { class: "s-ei-row", role: "group", "aria-label": "Act on the town" }, act, day),
      say, chart);

    // ---- Inventory pane ---------------------------------------------------------------------------------------------
    const lb = kind => h("span", { class: `s-ei-lb ${kind}` }, kind);
    const INV = [
      ["Open issues · PRs · drafts · merged", "repository", "HUD counters; issue trend sparkline", ["measured"]],
      ["Blocked PRs", "pull request", "HUD, barrier tape, Attention layer", ["measured"]],
      ["Builds · failing · CI · agents", "Actions run, agent factory", "HUD, Town Hall CI badge, layers", ["measured"]],
      ["Deployments · releases", "environment · tag", "HUD counters", ["measured"]],
      ["Dependencies · outdated · alerts", "dependency boat", "HUD counters, Attention layer", ["measured"]],
      ["Code scanning alerts", "hazard plot", "HUD counter, Attention layer", ["measured"]],
      ["People · repo memory · stars", "repository", "HUD counters, Town Hall", ["measured"]],
      ["REST · GraphQL quota left", "signed-in session", "HUD (live towns only)", ["measured"]],
      ["Waiting work items · crates", "work queue", "HUD counter", ["experimental"]],
      ["AIC wallet / budget · game day", "town, per month", "HUD counter, day/night chip", ["simulated"]],
      ["Run cost: last run · month · AIC", "agent factory", "tile sign, inspector, picker", ["simulated"]],
      ["Value (gems)", "adopted output · target", "HUD counter, target tile sign", ["experimental"]],
      ["Session AIC", "agent lab", "tile only; not charged to wallet", ["simulated", "gap"]],
      ["Floor health · 0–100", "PR; feature = mean", "tile bar, cracks, Health + Attention", ["simulated"]],
      ["Debt · interest · PR change (min)", "region, feature, solo PR", "HUD + trend, Debt/Interest layers, inspector", ["simulated"]],
      ["Status · Activity · Attention", "tile, person", "minimap layers, View list", ["measured"]],
      ["Coins · token cost · reviews · retries", "resident, playbook", "crafting table, inspector, state query", ["simulated"]],
      ["Defect ledger", "defect category", "state query only", ["experimental"]],
      ["Town health score · staleness", "—", "no aggregate or age metric", ["gap"]],
      ["Failing PR checks", "pull request", "no HUD counter; layer here is an extension", ["gap"]],
      ["Geographic concentration", "block", "computed on this slide only", ["gap"]],
    ];
    const invTable = h("table", { class: "s-ei-inv", "aria-label": "RepoTown metrics inventory" },
      h("thead", {}, h("tr", {}, ["Metric · unit", "Attributed to", "Where shown", "Label"].map(c => h("th", { scope: "col" }, c)))),
      h("tbody", {}, INV.map(([name, per, where, labels]) => h("tr", {}, h("th", { scope: "row" }, name), h("td", {}, per), h("td", {}, where),
        h("td", {}, ...labels.flatMap((l, i) => i ? [" ", lb(l)] : [lb(l)]))))));
    const inventoryPane = h("div", { class: "s-ei-pane", style: "display:grid;gap:10px", hidden: true },
      invTable,
      h("p", { class: "s-ei-note" }, h("b", {}, "Measured"), " = read from GitHub in live towns; every value here is synthetic. ",
        h("b", {}, "Estimated"), ": none; live towns get no debt (gap)."));

    const tabs = [["Instruments", instruments], ["Metrics inventory", inventoryPane]].map(([name, pane], i) =>
      button(name, null, { "aria-pressed": String(i === 0), "aria-label": `Show ${name}`, onclick: () => showTab(i) }));
    let out;
    function showTab(i) {
      tabs.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
      instruments.hidden = i !== 0;
      inventoryPane.hidden = i !== 1;
      out?.el.classList.toggle("s-ei-wide", i === 1);
    }

    // ---- Live readout -----------------------------------------------------------------------------------------------
    const KIND_NAMES = { hall: "Town hall", issue: "Issues", pull: "Pull requests", run: "Actions", agent: "Agents", dependency: "Dependencies",
      scan: "Scans", playbook: "Playbooks", queue: "Queues", deployment: "Deployments", release: "Releases", memory: "Memory", feature: "Features" };
    let selected = null, action = null, poll = 0;
    const fmt = n => {
      const value = Math.round(n * 10) / 10;
      return Number.isFinite(value) ? window.CracktroMeasurements.format({ value }) : "—";
    };

    function rowsFor(e, att, sum, eco, pullRows, deltas) {
      const rows = [];
      const low = pullRows.filter(r => r.health != null && r.health < 75).length;
      if (!e) return [["Selection", "click a card or a building", "every HUD counter is town-wide"]];
      if (att) rows.push(["Attention", `${att.status} · ${att.reason ?? ""}`.replace(/ · $/, ""), `${sum.attention} tiles on the Attention layer`]);
      if (e.kind === "pull") {
        rows.push(["Floor health", `${e.health}/100${e.health < 50 ? " · cracked" : e.health < 75 ? " · stained" : ""}`, `no HUD counter (gap) · ${low} of ${pullRows.length} PRs < 75`]);
        rows.push(["Checks", e.checks, `not in HUD · PR checks layer: ${pullRows.filter(r => r.status === "failure").length} failing`]);
        rows.push(["Review", e.review || "none", `${sum.blocked} blocked PRs · ${sum.openPulls + sum.drafts} PRs`]);
        const d = deltas.get(e.id);
        if (d != null) rows.push(["Debt change", `${d > 0 ? "+" : ""}${d} min on merge`, `${sum.debt ?? 0} min simulated debt (HUD)`]);
      } else if (e.kind === "run") {
        rows.push(["Run state", e.state, `${sum.failing} failing · ${sum.running} builds running`]);
      } else if (e.kind === "dependency") {
        rows.push(["Boat state", `${e.state}${e.severity ? ` · ${e.severity}` : ""}`, `${sum.alerts} Dependabot alerts · ${sum.outdated} outdated`]);
      } else if (e.kind === "scan") {
        rows.push(["Alert", `${e.state} · ${e.severity}`, `${sum.openScans} code scanning alerts`]);
      } else if (e.kind === "agent") {
        const f = eco?.factories?.[e.id];
        rows.push(["Last run", f?.lastAic == null ? "no run yet" : `${fmt(f.lastAic)} AIC`, `${fmt(eco.wallet)} / ${eco.budget} AIC wallet`]);
        rows.push(["This month", `${fmt(f?.spent ?? 0)} AIC · runs: ${f?.runs ?? 0}`, `${fmt(eco.spent)} AIC spent · runs: ${eco.runs}`]);
        rows.push(["Value", `${f?.value ?? 0}`, `${eco.value} value · day ${eco.day}/${eco.days}`]);
      } else {
        rows.push(["State", e.state ?? "—", `${sum.openIssues} open issues · ${sum.openPulls + sum.drafts} PRs`]);
      }
      return rows;
    }

    function renderChart(byBlock, total) {
      const all = [...byBlock.values()].sort((a, b) => b.n - a.n), bars = all.slice(0, 3);
      const max = Math.max(1, ...bars.map(b => b.n)), LX = 260, BX = W - LX - 120;
      const top = bars[0];
      const share = top && total ? Math.round(top.n / total * 100) : 0;
      const more = all.length - bars.length, H = 36 + bars.length * ROW + 4;
      chart.setAttribute("viewBox", `0 0 ${W} ${H}`);
      chart.setAttribute("aria-label", `Attention tiles per town block: ${all.map(b => `${b.name} ${b.n}`).join(", ") || "none"}. ` +
        (top ? `The busiest block holds ${top.n} of ${total} (${share}%).` : ""));
      chart.replaceChildren(...[
        s("defs", {}, s("pattern", { id: "s-ei-hatch", width: 8, height: 8, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
          s("line", { x1: 0, y1: 0, x2: 0, y2: 8, stroke: "#f0883e", "stroke-width": 2.5 }))),
        s("text", { x: 0, y: 22 }, top ? `Attention by block: ${top.name} holds ${top.n} of ${total} (${share}%)` : "Attention by block: all clear"),
        bars.map((b, i) => {
          const y = 34 + i * ROW;
          return [
            s("text", { x: LX - 10, y: y + 18, "text-anchor": "end" }, b.name),
            s("rect", { class: `bar${i === 0 ? " top" : ""}`, x: LX, y: y + 3, width: Math.max(4, b.n / max * BX), height: ROW - 7, rx: 3 }),
            s("text", { x: LX + b.n / max * BX + 10, y: y + 18 }, `${b.n}${i === 0 ? " ◀ top" : ""}${more && i === bars.length - 1 ? ` · +${more} more block${more > 1 ? "s" : ""}` : ""}`),
          ];
        }),
      ].flat(3));
    }

    function refresh() {
      const w = t.win(), v = w?.town?.viewer, R = w?.RepoTown;
      if (!v || !R) return;
      let att, pullRows, deltas, sum, eco, nav;
      try {
        att = v.minimapQuery("SELECT title, kind, attention AS status FROM entities WHERE attention IS NOT NULL");
        pullRows = v.minimapQuery("SELECT title, health, checks AS status FROM pulls WHERE state IN ('open', 'draft')");
        deltas = new Map(v.minimapQuery("SELECT title, debtDelta FROM pulls").map(r => [r.id, r.debtDelta]));
        sum = R.summarize(v.model);
        eco = R.query("town", "economy").economy;
        nav = R.query("town", { what: "navigation", limit: 1 });
      } catch { return; }
      sum.attention = att.length;
      const reasons = new Map(att.map(r => [r.id, r]));
      // Map layer buttons and the paint toggle follow the game, which the viewer can also change in town.
      const layer = v.minimapLayer();
      for (const b of layerBtns) b.setAttribute("aria-pressed", String(v.minimap() && b.dataset.layer === layer));
      paint.setAttribute("aria-pressed", String(!!w.document.querySelector(".ccity-town-layer input")?.checked && v.minimap()));

      // Geographic concentration: attention tiles per town block (layout block = a district block on the map).
      const lots = new Map(R.query("town", { what: "entities", limit: 200 }).items.map(e => [e.id, e.lot]));
      const byBlock = new Map(), seen = new Map();
      for (const r of att) {
        const lot = lots.get(r.id), key = lot ? `${lot.bx},${lot.bz}` : "off";
        if (!byBlock.has(key)) {
          const kind = v.layout.blocks.get(key)?.kind ?? r.kind, base = KIND_NAMES[kind] ?? kind, n = (seen.get(base) ?? 0) + 1;
          seen.set(base, n);
          byBlock.set(key, { name: n > 1 ? `${base} ${n}` : base, n: 0 });
        }
        byBlock.get(key).n++;
      }
      renderChart(byBlock, att.length);

      selected = nav.selected ?? null;
      const e = selected && R.query("town", { what: "entity", ref: selected });
      const a = e && reasons.get(e.id);
      const reason = a && attentionReason(e);
      const rows = rowsFor(e, a && { status: a.status, reason }, sum, eco, pullRows, deltas);
      tileBody.replaceChildren(...rows.map(([m, tile, agg]) => h("tr", {}, h("th", { scope: "row" }, m), h("td", {}, tile), h("td", {}, agg))));
      tileHead.children[1].textContent = e ? `This tile: ${e.ref || e.label}`.slice(0, 32) : "This tile";

      action = e?.kind === "pull" && e.state !== "merged" && e.health < 100 ? { label: `Repair ${e.ref}`, kind: "repair", id: e.id }
        : e?.kind === "dependency" && e.state !== "healthy" ? { label: `Upgrade ${e.label}`, kind: "upgrade", id: e.id } : null;
      act.disabled = !action;
      act.replaceChildren(action ? action.label : "Repair or upgrade");
      act.setAttribute("aria-label", action ? `${action.label}: a simulated developer action on the selected tile` : "Select a pull request or dependency to repair or upgrade it");
    }
    function attentionReason(e) {
      if (e.kind === "pull" && e.checks === "failure") return "checks failed";
      if (e.kind === "run" && e.state === "failure") return "failed";
      if (e.kind === "hall" && e.state === "failure") return "failed";
      if (e.kind === "scan") return "code scanning alert";
      if (e.kind === "dependency") return e.state === "alert" ? "dependency alert" : "outdated";
      if (e.health != null && e.health < 50) return `health ${e.health}/100`;
      if (e.stack?.blocked) return "needs approval";
      if (e.health != null && e.health < 75) return `health ${e.health}/100`;
      return "";
    }
    function doAct() {
      if (!action) return;
      const a = action;
      t.run((v, w) => {
        const before = w.RepoTown.query("town", { what: "entity", ref: a.id });
        if (a.kind === "repair") {
          v.world.repair(a.id, "mona", "dev01");
          // World edits apply on the next tick of the paused clock.
          w.RepoTown.advanceTime("town", { game: 0.05 });
          const after = w.RepoTown.query("town", { what: "entity", ref: a.id });
          say.textContent = `Ada repaired ${before.ref}: tile health ${before.health} → ${after.health}. Watch the Attention count and the block chart.`;
        } else {
          v.world.upgrade(a.id, "dev01");
          w.RepoTown.advanceTime("town", { game: 0.05 });
          say.textContent = `Ada upgraded ${before.label}: the boat is healthy, the HUD alert counter drops and its block empties.`;
        }
        setTimeout(refresh, 60);
      });
    }

    function start() {
      showTab(0);
      say.textContent = "Loading the town…";
      t.run(v => {
        v.minimap(true);
        say.textContent = "Pick a tile to compare its own metrics with the HUD's town-wide counters. Switch map layers to see where problems sit.";
        refresh();
        clearInterval(poll);
        poll = setInterval(refresh, 700);
      });
    }

    out = slide({
      group: "economy",
      kicker: "Metrics, currencies and the economy",
      title: "The HUD sums the town; the map and each tile show where the problems sit",
      lede: "HUD counters are town-wide; health and cost live on tiles; map layers show where trouble clusters.",
      layout: "narrow",
      side: [
        h("div", { class: "s-ei-row", role: "group", "aria-label": "Side panel view" }, ...tabs, tags("implemented", "simulated", "gap")),
        instruments,
        inventoryPane,
      ],
      towns: [t],
      afterCards: [...layerBtns, tabs[1]],
      cardPanel: () => showTab(0),
      cardOverview: () => showTab(0),
      enter: start,
      leave: () => { clearInterval(poll); },
      notes: "Synthetic town demo/metrics-desk on a paused clock: four issues, six pull requests with floor health from 38 to 91 (one failing checks, one with changes requested, one draft with checks running, one merged), a failing and a running CI run, a scheduled Copilot triage factory, a Dependabot alert and an outdated dependency, one CodeQL alert and two residents. The minimap starts open on the Attention layer; the deck buttons also switch to the built-in Status, Activity, Health and Debt layers, and a small extension adds a PR checks layer written as one SQL query. The HUD's counters are town-wide aggregates computed from every building: open issues with a trend, pull requests and drafts, merged, blocked, builds running and failing, agents active, dependencies and alerts, code scanning alerts, people, simulated technical debt in remediation minutes (8 minutes here, borrowed by the merged PR), and in simulations AI Credits, the game calendar and Value. Tile-level metrics live on the building: floor health as a bar and wall damage, check and review states, the signed debt change a pull request would make on merge, the last run and monthly AI Credits of an agent factory. Selecting a card puts the tile's metrics next to the aggregate that contains them. Repair redraws a pull request's health from Mona's quality distribution and keeps the better value; Upgrade clears a dependency alert; Next day lets the scheduled factory spend credits. The bar chart groups Attention tiles by town block: the pull request block holds the largest share. That concentration figure is computed on the slide; RepoTown has no built-in spatial or concentration metric, no town-wide health score, no staleness metric, no HUD counter for failing PR checks, and no API for the Map panel's Apply layer to town checkbox. Every value here is synthetic; health, debt, credits, value and playbook counters are simulated. The Metrics inventory tab lists every metric with its unit, what it is attributed to, where it is shown and whether it is measured from GitHub, simulated or experimental.",
    });
    out.el.classList.add("s-eco-instruments");
    return out;
  },
});
