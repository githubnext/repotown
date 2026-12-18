window.CracktroDeck.slide({
  id: "world-industry",
  scope: true,
  css: `
    .s-world-industry {
      --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #b1bac4);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-green: light-dark(#116329, #7ee787);
      --rt-blue: light-dark(#0969da, #79c0ff); --wi-wait: light-dark(#9a6700, #e3b341);
      --rt-accent: var(--rt-green);
      background: var(--rt-panel-2);
    }
    .s-world-industry .cr-head h2, .s-world-industry .cr-head .cr-lede { color: var(--rt-fg); }
    .s-world-industry .cr-head .kicker { color: var(--rt-green); }
    .s-world-industry .rt-body { grid-template-columns: 620px minmax(0, 1fr); gap: 30px; }
    .s-world-industry .rt-side { gap: 14px; padding: 5px; font-size: 24px; }
    .s-world-industry .wi-log { display: grid; gap: 12px; }
    .s-world-industry .wi-label { margin: 0; color: var(--rt-muted); font: 600 18px/1.2 var(--mono); text-transform: uppercase; }
    .s-world-industry .wi-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 0; }
    .s-world-industry .wi-channel { background: var(--rt-panel); border: 2px solid var(--rt-line); border-radius: 12px; padding: 12px 14px; }
    .s-world-industry .wi-channel dd { margin: 4px 0 0; font: 700 30px/1.15 var(--sans); color: var(--rt-fg); }
    .s-world-industry .wi-channel[data-tone="good"] dd { color: var(--rt-green); }
    .s-world-industry .wi-channel[data-tone="wait"] { border-style: dashed; border-color: var(--wi-wait); }
    .s-world-industry .wi-event { min-height: 128px; display: grid; align-content: start; gap: 6px; }
    .s-world-industry .wi-event h3, .s-world-industry .wi-record h3 { margin: 0; font: 700 32px/1.15 var(--sans); color: var(--rt-fg); }
    .s-world-industry .wi-event p { margin: 0; font: 400 24px/1.28 var(--sans); color: var(--rt-fg); }
    .s-world-industry .wi-lanes { display: grid; gap: 8px; margin: 0; }
    .s-world-industry .wi-lane { display: grid; grid-template-columns: 96px 1fr; gap: 12px; align-items: center; }
    .s-world-industry .wi-lane > span { font: 600 18px/1.2 var(--mono); color: var(--rt-muted); text-transform: uppercase; }
    .s-world-industry .wi-rail { position: relative; height: 34px; border-radius: 6px; background: var(--rt-panel); border: 1px solid var(--rt-line); }
    .s-world-industry .wi-rail > b { position: absolute; top: 3px; bottom: 3px; border-radius: 4px; display: grid; place-items: center;
      font: 700 18px/1 var(--mono); white-space: nowrap; overflow: hidden; }
    .s-world-industry .wi-rail > b[hidden] { display: none; }
    .s-world-industry .wi-tick { width: 30px; margin-left: -15px; background: var(--rt-green); color: var(--rt-panel-2); }
    .s-world-industry .wi-walk { background: color-mix(in srgb, var(--wi-wait) 30%, transparent); border: 2px dashed var(--wi-wait); color: var(--rt-fg); }
    .s-world-industry .wi-two { background: var(--rt-line); color: var(--rt-fg); }
    .s-world-industry .wi-three { background: var(--rt-green); color: var(--rt-panel-2); }
    .s-world-industry .wi-axis { display: flex; justify-content: space-between; gap: 12px; margin-left: 108px; white-space: nowrap;
      font: 600 16px/1.2 var(--mono); color: var(--rt-muted); }
    .s-world-industry .wi-next { justify-content: center; min-width: 160px; }
    .s-world-industry .wi-next[aria-disabled="true"] { color: var(--rt-muted); cursor: wait; }
    .s-world-industry .wi-stage { display: grid; min-width: 0; min-height: 0; }
    .s-world-industry .wi-stage { position: relative; }
    .s-world-industry .wi-stage > * { grid-area: 1 / 1; }
    .s-world-industry .wi-overlay { position: absolute; z-index: 2; pointer-events: none; overflow: visible; }
    .s-world-industry .wi-overlay[hidden] { display: none; }
    .s-world-industry .wi-overlay text { font: 700 22px/1 var(--sans); fill: #f0f6fc; }
    .s-world-industry .wi-overlay .wi-big { font-size: 30px; fill: #e3b341; }
    .s-world-industry .wi-overlay .wi-pill { fill: rgba(13, 17, 23, 0.88); stroke: #3d444d; stroke-width: 1.5px; }
    .s-world-industry .wi-record { padding: 36px; border: 2px solid var(--rt-line); border-radius: 18px;
      background: var(--rt-panel-2); display: grid; align-content: center; gap: 26px; color: var(--rt-fg); }
    .s-world-industry .wi-record[hidden], .s-world-industry .wi-controls[hidden], .s-world-industry .rt-town[hidden] { display: none; }
    .s-world-industry .wi-route { display: grid; grid-template-columns: auto 1fr auto 1fr auto; align-items: center; gap: 14px;
      border-block: 2px solid var(--rt-line); padding: 30px 0; }
    .s-world-industry .wi-stop { display: grid; gap: 6px; text-align: center; }
    .s-world-industry .wi-stop b { font: 700 34px/1.15 var(--sans); }
    .s-world-industry .wi-stop span { font: 600 20px/1.2 var(--mono); color: var(--rt-muted); }
    .s-world-industry .wi-leg { height: 0; border-top: 4px dashed var(--rt-muted); position: relative; }
    .s-world-industry .wi-parcel { justify-self: center; padding: 12px 16px; border: 2px solid var(--rt-green); border-radius: 12px;
      font: 700 24px/1.2 var(--mono); text-align: center; }
    .s-world-industry .wi-record p { margin: 0; font-size: 26px; }
    .s-world-industry .wi-leg[data-gap]::after { content: attr(data-gap); position: absolute; inset: 14px 0 auto; text-align: center;
      font: 700 22px/1.2 var(--mono); color: var(--wi-wait); }
  `,
  build: ({ h, town, slide, button }) => {
    const FARM = "ag-farm", OUTPUT = "create-issue", ANCHOR = "i-bug";
    const config = {
      data: {
        name: "demo/industrial-district",
        branch: { name: "main", status: "success" },
        issues: [
          { id: "i-bug", number: 4, title: "Login page times out on slow networks", state: "open", labels: ["bug"] },
          { id: "i-docs", number: 5, title: "Document the export command", state: "open", labels: ["docs"] },
        ],
        runs: [
          { id: "r-ci", number: 41, name: "CI", status: "running", for: "branch" },
          { id: "r-fail", number: 43, name: "Lint", status: "failure", for: "branch" },
        ],
        agents: [
          { id: "ag-triage", name: "Issue triage", engine: "copilot", status: "idle", dispatchRole: "worker",
            workflow: { on: "issues", tools: ["github"], outputs: ["add-labels", "enqueue"], prompt: "Label new issues and queue follow-up work." } },
          { id: FARM, name: "Daily docs scout", engine: "claude", status: "idle",
            workflow: { on: "schedule", tools: ["github"], outputs: [OUTPUT], prompt: "File one issue for a gap in the docs." } },
          { id: "ag-scribe", name: "Changelog scribe", engine: "codex", status: "success", for: "i-docs", memory: 3,
            workflow: { on: "push", tools: ["github", "edit", "repo-memory"], outputs: ["add-comment", "add-labels"], prompt: "Note what changed and remember it." } },
          { id: "ag-release", name: "Release conductor", engine: "claude", status: "idle", dispatchRole: "orchestrator",
            workflow: { on: "workflow_dispatch", tools: ["github"], outputs: ["add-comment"], prompt: "Hand release chores to workers." } },
          { id: "lab-1", name: "Keyboard shortcut for search", engine: "copilot", lab: true, status: "running",
            sessionPrompt: "Add a / shortcut that focuses the search box." },
        ],
        memories: [
          { id: "memory/default", files: [{ path: "ag-scribe.md", content: "# Changelog scribe\n- v1.2: export command\n" }] },
        ],
        queues: [
          { id: "q-inbox", name: "Triage inbox", agent: "ag-triage", items: [
            { id: "job-1", title: "Reproduce the timeout", target: "i-bug" },
            { id: "job-2", title: "Draft the export docs", target: "i-docs" },
          ] },
        ],
        flows: [{ from: "ag-release", to: "ag-triage", label: "dispatch-workflow", active: false }],
        events: [{ text: "Industrial district opened" }],
      },
      game: { game: "town", seed: "industry" },
      view: { select: FARM, focus: FARM, motion: false, sound: false },
    };
    const t = town({
      title: config.data.name, config, flags: ["cityTime"],
      hint: "Clock paused; Step advances it. Play focuses the town; Shift+Esc returns.",
    });

    const captions = ["The farm before its harvest", "The run finishes; nothing has landed",
      "The courier is on the street", "The issue opens on arrival", "Run log and issue list, side by side"];
    const last = captions.length - 1;
    const SPAN = 2.4;
    const rail = () => h("div", { class: "wi-rail" });
    const lanes = { run: rail(), walk: rail(), issues: rail(), from: h("span"), to: h("span") };
    lanes.tick = h("b", { class: "wi-tick" }, "✓");
    lanes.bar = h("b", { class: "wi-walk" });
    lanes.two = h("b", { class: "wi-two" });
    lanes.three = h("b", { class: "wi-three" });
    lanes.run.append(lanes.tick); lanes.walk.append(lanes.bar); lanes.issues.append(lanes.two, lanes.three);
    lanes.el = h("div", { class: "wi-lanes", role: "img" },
      h("div", { class: "wi-lane" }, h("span", {}, "Run"), lanes.run),
      h("div", { class: "wi-lane" }, h("span", {}, "Courier"), lanes.walk),
      h("div", { class: "wi-lane" }, h("span", {}, "Issues"), lanes.issues),
      h("div", { class: "wi-axis" }, lanes.from, h("span", {}, "synthetic, not GitHub latency"), lanes.to));
    let lane = null;
    // One game-second axis: the run tick, the courier's walk and the issue count share it, so the gap reads as a length.
    function plot(now) {
      const L = lane, on = L?.run != null;
      for (const el of [lanes.tick, lanes.bar, lanes.two, lanes.three]) el.hidden = !on;
      if (!on) {
        lanes.from.textContent = ""; lanes.to.textContent = "";
        lanes.el.ariaLabel = "Timeline: the farm has not run yet.";
        return;
      }
      const t0 = L.run - 0.4, x = s => Math.max(0, Math.min(100, (s - t0) / SPAN * 100));
      const end = L.arrive ?? now, landed = L.arrive != null;
      lanes.from.textContent = `${fmt(t0)} s`; lanes.to.textContent = `${fmt(t0 + SPAN)} game s`;
      lanes.tick.style.left = `${x(L.run)}%`;
      Object.assign(lanes.bar.style, { left: `${x(L.run)}%`, width: `${Math.max(0, x(end) - x(L.run))}%` });
      lanes.bar.textContent = landed ? `${fmt(L.arrive - L.run)} s` : "";
      Object.assign(lanes.two.style, { left: "0%", width: `${x(end)}%` });
      lanes.two.textContent = String(L.before);
      lanes.three.hidden = !landed;
      Object.assign(lanes.three.style, { left: `${x(end)}%`, right: "0%" });
      lanes.three.textContent = String(L.after);
      lanes.el.ariaLabel = landed
        ? `Timeline: run green at ${fmt(L.run)}, courier walks ${fmt(L.arrive - L.run)} game seconds, issues ${L.before} to ${L.after} at ${fmt(L.arrive)}.`
        : `Timeline: run green at ${fmt(L.run)}; courier still walking; issues still ${L.before}.`;
    }
    const log = h("div", { class: "wi-log", role: "status", "aria-atomic": "true" });
    const next = button("Step", null, { class: "rt-btn rt-primary wi-next", onclick: () => {
      if (busy) return;
      if (failed || index === last) restart(0);
      else seek(index + 1);
    } });
    const inspect = button("Inspect", null, { onclick: () => {
      if (!busy && !failed && focusId) t.run(v => { if (v.model.byId.has(focusId)) v.inspect(focusId); });
    } });
    const controls = h("div", { class: "rt-seg wi-controls" }, next, inspect);
    const fmt = s => (Math.round(s * 10) / 10).toFixed(1);
    // Recorded from this slide's replay (seed "industry", 0.05 s ticks); the live run recomputes every value.
    const RECORD = { failed: 2, run: 60.4, arrive: 62.0, issue: "Daily docs scout: report" };
    const record = h("section", { class: "wi-record", "aria-label": "Recorded synthetic delivery" },
      h("span", { class: "wi-label" }, "Synthetic · recorded run · game seconds"),
      h("h3", {}, "Green run first; the issue opens 1.6 game s later, on arrival."),
      h("div", { class: "wi-route", role: "group", "aria-label": "Farm to new issue" },
        h("div", { class: "wi-stop" }, h("span", {}, `${fmt(RECORD.run)} s`), h("b", {}, "Farm run ✓"), h("span", {}, "open issues: 2")),
        h("div", { class: "wi-leg" }),
        h("div", { class: "wi-parcel" }, "courier", h("br"), OUTPUT),
        h("div", { class: "wi-leg", "data-gap": `${fmt(RECORD.arrive - RECORD.run)} game s on the street` }),
        h("div", { class: "wi-stop" }, h("span", {}, `${fmt(RECORD.arrive)} s`), h("b", {}, "Issue opened"), h("span", {}, "open issues: 3"))),
      h("p", {}, `Run 3 shipped “${RECORD.issue}”; runs 1–${RECORD.failed} failed and sent nothing. In that gap anything listing issues still sees 2. Check where outputs land.`));
    const SVG = "http://www.w3.org/2000/svg";
    const svg = (tag, attrs = {}, text) => {
      const el = document.createElementNS(SVG, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      if (text != null) el.textContent = text;
      return el;
    };
    const overlay = svg("svg", { class: "wi-overlay", "aria-hidden": "true", hidden: "" });
    const stage = h("div", { class: "wi-stage" }, t.el, record, overlay);
    let index = 0, loadIndex = 0, busy = false, failed = false, generation = 0, timer, focusId = FARM;
    let trip = null, mode = -1, paintId = 0;

    function channel(label, value, tone) {
      return h("div", { class: "wi-channel", ...(tone && { "data-tone": tone }) }, h("dt", { class: "wi-label" }, label), h("dd", {}, value));
    }
    function board({ progress, run, issues, wait, title, detail, timeline = null, now }) {
      log.replaceChildren(
        h("p", { class: "wi-label" }, progress),
        h("dl", { class: "wi-pair" },
          channel("Farm · last run", run, run === "Success" ? "good" : ""),
          channel("Repository · open issues", String(issues), wait ? "wait" : "")),
        h("div", { class: "wi-event" }, h("h3", {}, title), h("p", {}, detail)),
        lanes.el);
      lane = timeline;
      plot(now);
    }
    function archived() {
      board({ progress: "Recorded run · step 5 of 5", run: "Success", issues: 3, title: "Finished ≠ landed",
        detail: "For 1.6 game s anything listing issues still saw 2. Check where outputs land.",
        timeline: { run: RECORD.run, arrive: RECORD.arrive, before: 2, after: 3 } });
      record.hidden = false;
      t.el.hidden = true;
    }

    function stopWaiting() {
      clearTimeout(timer);
      cancelFrame?.();
      busy = false;
      next.ariaDisabled = "false";
    }
    function waiting(label) {
      const token = ++generation;
      clearTimeout(timer);
      cancelFrame?.();
      busy = true;
      failed = false;
      next.textContent = label;
      next.ariaDisabled = inspect.ariaDisabled = "true";
      timer = setTimeout(() => failure(token, "The town did not reach the checkpoint."), 30000);
      return token;
    }
    function failure(token, message) {
      if (token !== generation) return;
      generation++;
      stopWaiting();
      stopPaint();
      failed = true;
      next.textContent = "Retry";
      log.replaceChildren(h("p", {}, `${message} Retry starts a fresh run.`));
    }
    function restart(target) {
      loadIndex = target;
      stopPaint();
      const token = waiting("Loading town…");
      t.el.hidden = false;
      record.hidden = true;
      void t.reset().catch(error => failure(token, error.message));
    }

    let cancelFrame;
    const frame = () => new Promise(resolve => {
      const id = requestAnimationFrame(() => { cancelFrame = undefined; resolve(); });
      cancelFrame = () => { cancelAnimationFrame(id); cancelFrame = undefined; resolve(); };
    });
    const reduced = () => window.CracktroDeck.reducedMotion() || matchMedia("(prefers-reduced-motion: reduce)").matches;
    const openIssues = v => v.world.model.entities.filter(e => e.kind === "issue" && e.state === "open").length;
    const courierOf = v => v.world.npcs.find(c => c.carrying?.agent === FARM && c.carrying.output === OUTPUT) ?? null;
    const clock = w => w.RepoTown.query("town", "state").time;

    // Every motion mode advances the same game ticks; `every` only sets how often a frame is painted between them.
    async function advance(v, w, live, dt, until, limit, every) {
      for (let n = 0; n < limit; n++) {
        if (!live()) return false;
        if (until()) return true;
        const before = v.model.byId.get(FARM)?.state;
        w.RepoTown.advanceTime("town", { game: dt });
        const after = v.model.byId.get(FARM)?.state;
        if (after !== before && after === "failure") trip.failed++;
        if (after !== before && after === "success" && trip.run == null) trip.run = clock(w);
        if (v.world.errors?.length) throw new Error("The simulation stopped.");
        const c = courierOf(v);
        if (c) (trip.path ??= []).push({ x: c.x, z: c.z });
        if (n % every === every - 1) await frame();
      }
      return until();
    }
    const CHECKPOINTS = [
      null,
      async (v, w, live) => {
        if (!await advance(v, w, live, 0.05, () => !!courierOf(v), 2400, 100)) throw new Error("No courier left the farm.");
        const c = courierOf(v);
        trip.courier = c.id; trip.target = c.carrying.target; trip.depart = clock(w); trip.before = openIssues(v);
        trip.run ??= trip.depart;
      },
      async (v, w, live) => {
        if (!await advance(v, w, live, 0.025, () => !courierOf(v) || clock(w) - trip.depart >= 0.8, 80, reduced() ? 16 : 1) || !courierOf(v))
          throw new Error("The courier was not on the street.");
        if (openIssues(v) !== trip.before) throw new Error("The issue count changed before arrival.");
      },
      async (v, w, live) => {
        if (!await advance(v, w, live, 0.025, () => !courierOf(v), 400, reduced() ? 16 : 1)) throw new Error("The courier did not arrive.");
        const e = v.model.byId.get(trip.target);
        if (e?.kind !== "issue" || e.state !== "open") throw new Error("No issue opened at the courier's stop.");
        trip.arrive = clock(w); trip.after = openIssues(v);
        trip.issue = e.label; trip.number = e.number;
      },
      async () => {},
    ];

    // Couriers are not selectable entities. One fixed frame holds the farm and the issue block where the courier's
    // reserved lot sits, so the whole route stays in view while the real courier walks it.
    function aim(v) {
      try { v.fitEntities([FARM, ANCHOR]); } catch { v.focus(FARM); }
    }
    // The overlay redraws from the viewer's own camera and the courier's simulated position every frame; it adds
    // annotation only and never moves the courier or changes the count.
    function projector(v, w) {
      const canvas = w.document.querySelector("canvas.ccity-gl") ?? w.document.querySelector("canvas");
      const cam = v.camera(), W = canvas.clientWidth, H = canvas.clientHeight, k = cam.zoom;
      const yaw = cam.yaw * Math.PI / 180, pitch = cam.pitch * Math.PI / 180, cp = Math.cos(pitch), sp = Math.sin(pitch);
      const back = [Math.sin(yaw) * cp, sp, Math.cos(yaw) * cp], f = back.map(n => -n), r = [Math.cos(yaw), 0, -Math.sin(yaw)];
      const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      const eye = [cam.x + back[0] * 100, back[1] * 100, cam.z + back[2] * 100];
      const dot = (d, n) => d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
      const at = (x, y, z) => { const d = [x - eye[0], y - eye[1], z - eye[2]]; return [W / 2 + dot(d, r) * k, H / 2 - dot(d, u) * k]; };
      return { at, W, H, canvas };
    }
    function label(g, W, x, y, text, cls) {
      const el = svg("text", { x: 0, y, "text-anchor": "middle", ...(cls && { class: cls }) }, text);
      g.append(el);
      const box = el.getBBox(), half = box.width / 2 + 10;
      const cx = Math.min(W - half - 6, Math.max(half + 6, x));
      el.setAttribute("x", cx);
      el.before(svg("rect", { class: "wi-pill", x: cx - half, y: box.y - 6, width: half * 2, height: box.height + 12, rx: 8 }));
    }
    function paint() {
      paintId = 0;
      if (mode < 0 || t.el.hidden) { overlay.toggleAttribute("hidden", true); return; }
      paintId = requestAnimationFrame(paint);
      const w = t.win(), v = w?.town?.viewer ?? null;
      try { if (v) draw(v, w); else overlay.toggleAttribute("hidden", true); } catch { overlay.toggleAttribute("hidden", true); }
    }
    function startPaint() { if (!paintId) paintId = requestAnimationFrame(paint); }
    function stopPaint() { mode = -1; cancelAnimationFrame(paintId); paintId = 0; overlay.toggleAttribute("hidden", true); }
    function draw(v, w) {
      if (lane && lane.arrive == null) plot(clock(w));
      const { at, W, H, canvas } = projector(v, w);
      const frameEl = w.frameElement, sr = stage.getBoundingClientRect(), fr = frameEl.getBoundingClientRect();
      const scale = sr.width / stage.offsetWidth || 1, cr = canvas.getBoundingClientRect();
      Object.assign(overlay.style, { left: `${(fr.left - sr.left) / scale + frameEl.clientLeft + cr.left}px`,
        top: `${(fr.top - sr.top) / scale + frameEl.clientTop + cr.top}px`, width: `${W}px`, height: `${H}px` });
      overlay.setAttribute("viewBox", `0 0 ${W} ${H}`);
      const g = svg("g");
      overlay.replaceChildren(g);
      overlay.toggleAttribute("hidden", false);
      const lots = v.world.plan?.lots, farm = lots?.get(FARM), to = trip.target && lots?.get(trip.target);
      const path = trip.path ?? [], c = trip.target && courierOf(v), alpha = v.world.alpha ?? 1;
      const pts = path.map(p => at(p.x, 0.3, p.z));
      if (c) pts.push(at(c.px + (c.x - c.px) * alpha, 0.3, c.pz + (c.z - c.pz) * alpha));
      const line = (ps, attrs, into = g) => ps.length > 1 && into.append(svg("polyline", { points: ps.map(p => p.join(",")).join(" "), fill: "none",
        "stroke-linecap": "round", "stroke-linejoin": "round", ...attrs }));
      const spot = v.locate(FARM);
      if (mode > 0) {
        const mask = svg("mask", { id: "wi-mask", maskUnits: "userSpaceOnUse", x: 0, y: 0, width: W, height: H });
        mask.append(svg("rect", { width: W, height: H, fill: "#fff" }));
        const hole = (x, y, r) => mask.append(svg("circle", { cx: x, cy: y, r, fill: "#000" }));
        if (spot) hole(spot.x, spot.y, 90);
        if (to) { const [x, y] = at(to.x, 0, to.z); hole(x, y, 80); }
        line(pts, { stroke: "#000", "stroke-width": 70 }, mask);
        if (pts.length) hole(...pts.at(-1), 60);
        g.append(svg("defs"), svg("rect", { width: W, height: H, fill: `rgba(13,17,23,${mode === 4 ? 0.72 : 0.62})`, mask: "url(#wi-mask)" }));
        g.firstChild.append(mask);
      }
      if (to) {
        const corners = [[-0.4, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.4, 0.4]].map(([dx, dz]) => at(to.x + dx, 0, to.z + dz));
        const landed = mode >= 3;
        g.append(svg("polygon", { points: corners.map(p => p.join(",")).join(" "), fill: landed ? "rgba(126,231,135,0.18)" : "none",
          stroke: landed ? "#7ee787" : "#e3b341", "stroke-width": 4, ...(!landed && { "stroke-dasharray": "10 8" }) }));
        const low = corners.reduce((m, p) => p[1] > m[1] ? p : m);
        label(g, W, low[0], low[1] + 36, landed ? `Issue opens · ${fmt(trip.arrive)} game s` : "Empty lot · waiting");
      }
      line(pts, { stroke: "#7ee787", "stroke-width": 6 });
      if (c && pts.length) {
        const [x, y] = pts.at(-1);
        g.append(svg("circle", { cx: x, cy: y, r: 24, fill: "none", stroke: "#e3b341", "stroke-width": 4 }));
        label(g, W, x - 190, y + 8, `Courier · ${OUTPUT}`);
      }
      if (farm && spot) {
        label(g, W, spot.x, Math.min(H - 20, spot.y + 110), mode === 0 ? "Farm · scheduled" : `Farm · run green · ${fmt(trip.run)} game s`);
      }
      if (mode === 4 && pts.length > 1) {
        const [mx, my] = pts[Math.floor(pts.length / 2)];
        g.append(svg("line", { x1: mx, y1: my, x2: mx + 40, y2: my + 66, stroke: "#e3b341", "stroke-width": 3 }));
        label(g, W, mx + 40, my + 96, `${fmt(trip.arrive - trip.run)} game s on the street`, "wi-big");
      }
    }
    function show(v, target, w = t.win()) {
      const farm = v.model.byId.get(FARM);
      const run = farm?.state ? farm.state[0].toUpperCase() + farm.state.slice(1) : "—";
      const progress = `Step ${target + 1} of ${last + 1}`;
      const failedRuns = trip.failed ? `Runs 1${trip.failed > 1 ? `–${trip.failed}` : ""} failed and sent nothing. ` : "";
      const ref = trip.number ? `#${trip.number}` : "the new issue";
      // The spotlight greys everything but the selection; lift it once the unselectable courier is part of the story.
      v.setSpotlight(target === 0, !reduced());
      focusId = target >= 3 ? trip.target : FARM;
      v.select(focusId);
      aim(v);
      mode = target;
      startPaint();
      if (target === 0) {
        board({ progress, run: "Not run yet", issues: openIssues(v), title: "A farm grows issues on a schedule",
          detail: "Daily docs scout is a scheduled agentic workflow with one safe output: create-issue." });
      } else if (target === 1) {
        board({ progress, run, issues: openIssues(v), wait: true, title: "Green run, no new issue",
          detail: `${failedRuns}Run ${trip.failed + 1} finished. Its issue leaves as a crate on a courier.`,
          timeline: { run: trip.run, before: trip.before }, now: clock(w) });
      } else if (target === 2) {
        board({ progress, run, issues: openIssues(v), wait: true, title: "The output is on the street",
          detail: "The courier carries create-issue toward an empty lot. The count hasn't moved.",
          timeline: { run: trip.run, before: trip.before }, now: clock(w) });
      } else if (target === 3) {
        board({ progress, run, issues: trip.after, title: "The issue opens where the courier stops",
          detail: `“${trip.issue}” is open. The count went from ${trip.before} to ${trip.after} on arrival.`,
          timeline: { run: trip.run, arrive: trip.arrive, before: trip.before, after: trip.after } });
      } else {
        board({ progress, run, issues: trip.after, title: "Finished ≠ landed",
          detail: `Green ${fmt(trip.arrive - trip.run)} game s before ${ref} existed. For those seconds anything listing issues still sees ${trip.before}. Check where outputs land.`,
          timeline: { run: trip.run, arrive: trip.arrive, before: trip.before, after: trip.after } });
      }
    }
    function seek(target, loading = false) {
      if (target < index && !loading) { restart(target); return; }
      const token = waiting(loading ? "Loading checkpoint…" : "Advancing…");
      void t.run(async (v, w) => {
        const live = () => token === generation && w === t.win();
        if (!live()) return;
        v.closeInspector?.();
        if (loading) trip = { failed: 0 };
        for (let i = loading ? 1 : index + 1; i <= target; i++) {
          await CHECKPOINTS[i](v, w, live);
          if (!live()) return;
        }
        index = target;
        show(v, target);
        next.textContent = index === last ? "Replay" : "Step";
        inspect.ariaDisabled = "false";
        stopWaiting();
      }).catch(error => failure(token, error.message));
    }
    t.el.addEventListener("load", event => {
      const w = event.target.contentWindow;
      if (!w || w !== t.win() || w.location.href === "about:blank" || t.el.hidden) return;
      const target = loadIndex;
      loadIndex = 0;
      seek(target, true);
    }, true);

    archived();
    const out = slide({
      group: "world",
      kicker: "The world of RepoTown · synthetic",
      title: "A green run is the start; the issue opens on arrival",
      lede: "Follow the farm's courier: the open-issue count moves only when its crate lands.",
      towns: [t],
      stage,
      side: [log, controls],
      enter() {
        loadIndex = index = 0;
        log.replaceChildren(h("p", {}, "Loading the synthetic district…"));
        waiting("Loading town…");
        record.hidden = true;
        stopPaint();
        controls.hidden = t.el.hidden = false;
      },
      leave() { generation++; stopWaiting(); stopPaint(); },
      extra: {
        stepNav: true,
        steps: () => [index, last],
        describe: i => captions[i],
        remaining: () => busy ? 1 : 0,
        onNext() {
          if (failed || index === last) return false;
          if (!busy) seek(index + 1);
          return true;
        },
        onPrev() {
          if (failed || index === 0) return false;
          if (!busy) restart(index - 1);
          return true;
        },
        still() {
          generation++;
          stopWaiting();
          index = last;
          stopPaint();
          archived();
          controls.hidden = true;
        },
      },
      notes: "What: A scheduled farm workflow finishes its run, then a courier carries its create-issue output to an empty lot.\nWhy: A green run says the job ran; the repository changes only when the output is applied. Check where the output lands.\nWhen: Step from the farm to the courier's stop and compare the run log with the open-issue count.",
    });
    out.el.classList.add("s-world-industry");
    return out;
  },
});
