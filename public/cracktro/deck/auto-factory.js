window.CracktroDeck.slide({
  id: "auto-factory",
  scope: true,
  css: `
    .s-auto-factory {
      --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #b1bac4);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-green: light-dark(#116329, #7ee787);
      --af-wait: light-dark(#9a6700, #e3b341);
      --af-dim: light-dark(rgba(255, 255, 255, 0.74), rgba(13, 17, 23, 0.74));
      --rt-accent: var(--rt-green);
      background: var(--rt-panel-2);
    }
    .s-auto-factory .cr-head h2, .s-auto-factory .cr-head .cr-lede { color: var(--rt-fg); }
    .s-auto-factory .cr-head .kicker { color: var(--rt-green); }
    .s-auto-factory .rt-body { grid-template-columns: 640px minmax(0, 1fr); gap: 30px; }
    .s-auto-factory .rt-side { gap: 14px; padding: 5px; font-size: 24px; }
    .s-auto-factory .af-log { display: grid; gap: 12px; }
    .s-auto-factory .af-label { margin: 0; color: var(--rt-muted); font: 600 18px/1.2 var(--mono); text-transform: uppercase; }
    .s-auto-factory .af-event { margin-top: 16px; min-height: 118px; display: grid; align-content: start; gap: 6px; }
    .s-auto-factory .af-event h3, .s-auto-factory .af-record h3 { margin: 0; font: 700 32px/1.15 var(--sans); color: var(--rt-fg); }
    .s-auto-factory .af-event p { margin: 0; font: 400 24px/1.28 var(--sans); color: var(--rt-fg); }
    .s-auto-factory .af-ledger { width: 100%; border-collapse: separate; border-spacing: 0 8px; color: var(--rt-fg); }
    .s-auto-factory .af-ledger caption { text-align: left; caption-side: top; }
    .s-auto-factory .af-ledger th, .s-auto-factory .af-ledger td { padding: 10px 12px; background: var(--rt-panel); text-align: left;
      border-block: 2px solid var(--rt-line); vertical-align: top; }
    .s-auto-factory .af-ledger th[scope="row"] { border-left: 2px solid var(--rt-line); border-radius: 10px 0 0 10px; font: 700 24px/1.2 var(--sans); width: 30%; }
    .s-auto-factory .af-ledger td:last-child { border-right: 2px solid var(--rt-line); border-radius: 0 10px 10px 0; }
    .s-auto-factory .af-ledger thead th { background: none; border: 0; padding: 0 12px; font: 600 16px/1.2 var(--mono); color: var(--rt-muted); text-transform: uppercase; }
    .s-auto-factory .af-ledger td b { display: block; font: 700 26px/1.15 var(--sans); }
    .s-auto-factory .af-ledger td small { display: block; margin-top: 2px; font: 400 18px/1.25 var(--sans); color: var(--rt-muted); }
    .s-auto-factory .af-ledger tr[data-tone="changed"] > * { border-color: var(--rt-green); }
    .s-auto-factory .af-ledger tr[data-tone="changed"] td:last-child b { color: var(--rt-green); }
    .s-auto-factory .af-ledger tr[data-tone="wait"] > * { border-color: var(--af-wait); border-block-style: dashed; }
    .s-auto-factory .af-ledger tr[data-tone="wait"] th[scope="row"] { border-left: 2px dashed var(--af-wait); }
    .s-auto-factory .af-ledger tr[data-tone="wait"] td:last-child { border-right: 2px dashed var(--af-wait); }
    .s-auto-factory .af-ledger tr[data-tone="peak"] > * { border-color: var(--rt-green); border-block-style: dashed; border-block-width: 3px; }
    .s-auto-factory .af-ledger tr[data-tone="peak"] th[scope="row"] { border-left: 3px dashed var(--rt-green); }
    .s-auto-factory .af-ledger tr[data-tone="peak"] td:last-child { border-right: 3px dashed var(--rt-green); }
    .s-auto-factory .af-ledger tr[data-tone="peak"] td:last-child b { color: var(--rt-green); }
    .s-auto-factory .af-next { justify-content: center; min-width: 260px; }
    .s-auto-factory .af-next[aria-disabled="true"] { color: var(--rt-muted); cursor: wait; }
    .s-auto-factory .af-stage { display: grid; min-width: 0; min-height: 0; position: relative; }
    .s-auto-factory .af-overlay { position: absolute; z-index: 2; pointer-events: none; overflow: visible; }
    .s-auto-factory .af-overlay[hidden] { display: none; }
    .s-auto-factory .af-overlay .af-dim { fill: var(--af-dim); }
    .s-auto-factory .af-overlay text { font: 700 20px/1 var(--sans); fill: var(--rt-fg); }
    .s-auto-factory .af-overlay text.af-big { font-size: 24px; }
    .s-auto-factory .af-overlay text.af-quiet { font-weight: 600; font-size: 16px; fill: var(--rt-muted); }
    .s-auto-factory .af-overlay .af-pill { fill: var(--rt-panel-2); fill-opacity: 0.92; stroke: var(--rt-line); stroke-width: 1.5px; }
    .s-auto-factory .af-overlay .af-go { stroke: var(--rt-green); fill: none; }
    .s-auto-factory .af-overlay .af-wait { stroke: var(--af-wait); fill: none; }
    .s-auto-factory .af-overlay .af-quiet-line { stroke: var(--rt-muted); fill: none; }
    .s-auto-factory .af-overlay .af-halo { stroke: light-dark(#ffffff, #0d1117); fill: none; }
    .s-auto-factory .af-overlay .af-leader { stroke: var(--rt-fg); stroke-width: 1.5px; fill: none; }
    .s-auto-factory .af-stage > * { grid-area: 1 / 1; }
    .s-auto-factory .af-record { padding: 36px; border: 2px solid var(--rt-line); border-radius: 18px;
      background: var(--rt-panel-2); display: grid; align-content: center; gap: 26px; color: var(--rt-fg); }
    .s-auto-factory .af-record[hidden], .s-auto-factory .af-controls[hidden], .s-auto-factory .rt-town[hidden] { display: none; }
    .s-auto-factory .af-lanes { display: grid; gap: 14px; margin: 0; padding: 0; list-style: none; border-block: 2px solid var(--rt-line); padding-block: 24px; }
    .s-auto-factory .af-lanes li { display: grid; grid-template-columns: 110px 1fr; gap: 16px; align-items: baseline; }
    .s-auto-factory .af-lanes time { font: 700 24px/1.2 var(--mono); color: var(--rt-muted); text-align: right; }
    .s-auto-factory .af-lanes span { font: 400 26px/1.3 var(--sans); }
    .s-auto-factory .af-lanes li[data-tone="changed"] span { font-weight: 700; color: var(--rt-green); }
    .s-auto-factory .af-record p { margin: 0; font-size: 26px; }
    .s-auto-factory .af-outputs { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    .s-auto-factory .af-outputs div { display: grid; gap: 6px; padding: 16px 18px; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); }
    .s-auto-factory .af-outputs b { font: 700 24px/1.2 var(--sans); }
    .s-auto-factory .af-outputs code { font: 600 22px/1.25 var(--mono); color: var(--rt-green); }
    .s-auto-factory .af-outputs small { font: 400 18px/1.25 var(--sans); color: var(--rt-muted); }
  `,
  build: ({ h, town, slide, button }) => {
    const PULL = "search", CHECKS = "checks", REVIEW = "review", OUTPUT = "add-comment";
    const config = {
      data: {
        name: "demo/shortcuts",
        pulls: [{ id: PULL, number: 18, title: "Add a keyboard shortcut for search", checks: "success" }],
        runs: [{
          id: CHECKS, name: "Shortcut checks", number: 42, status: "success", for: PULL,
          workflow: {
            on: ["pull_request", "workflow_dispatch"], runsOn: "ubuntu-latest",
            jobs: ["lint", { id: "test", needs: ["lint"] }],
            permissions: ["contents:read"], timeoutMinutes: 10,
          },
        }],
        agents: [{
          id: REVIEW, name: "Keyboard review", engine: "copilot", status: "idle", for: PULL,
          workflow: {
            on: "pull_request", prompt: "Check for shortcut conflicts. Comment with a keyboard test for the reviewer.",
            tools: ["github", "repo-memory"], outputs: [OUTPUT], memoryBranch: "memory/shortcuts",
            permissions: ["pull-requests", "contents"], timeoutMinutes: 5,
          },
        }],
      },
      game: { game: "town", seed: "shortcuts" },
      view: { select: PULL, focus: PULL, motion: false, sound: false },
    };
    const t = town({
      title: "demo/shortcuts · Pull request #18", config, flags: ["cityTime"],
      hint: "Clock paused; Run dispatches the workflow once. Play focuses the town; Shift+Esc returns.",
    });

    const captions = ["PR #18 is already green", "Run dispatches Keyboard review", "The run finishes; its comment is on the street",
      "One comment lands on PR #18", "A green check and a comment still leave the approval empty"];
    const last = captions.length - 1;
    const fmt = s => (Math.round(s * 10) / 10).toFixed(1);
    // Recorded from this slide's replay (seed "shortcuts", paused clock, 0.05 s ticks after dispatch); the live run recomputes them.
    const RECORD = { running: 0.0, output: 4.5, comment: 6.1 };

    function row(name, before, now, tone) {
      return h("tr", { ...(tone && { "data-tone": tone }) },
        h("th", { scope: "row" }, name),
        h("td", {}, h("b", {}, before[0]), before[1] && h("small", {}, before[1])),
        h("td", {}, h("b", {}, now[0]), now[1] && h("small", {}, now[1])));
    }
    function ledger({ check, review, comments, waiting, peak }) {
      const changed = comments > 0 && !peak;
      return h("table", { class: "af-ledger" },
        h("caption", { class: "af-label" }, "Pull request #18 · what changed"),
        h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", { scope: "col" }, "Before Run"), h("th", { scope: "col" }, "Now"))),
        h("tbody", {},
          row("Check", ["✓ Success", "green at load; not run here"], [check === "success" ? "✓ Success" : check, "unchanged"]),
          row("Comments", ["0", "from workflows"], [String(comments), comments > 0 ? "+1 from Keyboard review · text not simulated" : waiting ? "add-comment in transit" : "unchanged"],
            changed ? "changed" : waiting ? "wait" : ""),
          // The approval row is the Peak: it appears only once the comment has landed and the run is over.
          peak && row("Approval", ["Empty", "no review"], [review ? review : "Still empty", "waits for a reviewer"], "peak")));
    }
    const log = h("div", { class: "af-log", role: "status", "aria-atomic": "true" });
    function board({ progress, title, detail, ...state }) {
      log.replaceChildren(h("p", { class: "af-label" }, progress), ledger(state),
        h("div", { class: "af-event" }, h("h3", {}, title), h("p", {}, detail)));
    }

    const next = button("Run Keyboard review", null, { class: "rt-btn rt-primary af-next", onclick: () => {
      if (busy) return;
      if (failed || index === last) restart(0);
      else seek(index + 1);
    } });
    const inspect = button("Inspect", null, { onclick: () => {
      if (!busy && !failed && focusId) t.run(v => { if (v.model.byId.has(focusId)) v.inspect(focusId); });
    } });
    const controls = h("div", { class: "rt-seg af-controls" }, next, inspect);

    const record = h("section", { class: "af-record", "aria-label": "Recorded synthetic run" },
      h("span", { class: "af-label" }, "Recorded synthetic run · game seconds after dispatch"),
      h("ol", { class: "af-lanes" },
        h("li", {}, h("time", {}, `${fmt(RECORD.running)} s`), h("span", {}, "Keyboard review is dispatched once and starts running")),
        h("li", {}, h("time", {}, `${fmt(RECORD.output)} s`), h("span", {}, `Run succeeds; couriers leave: ${OUTPUT} → PR #18, repo-memory → memory/shortcuts`)),
        h("li", { "data-tone": "changed" }, h("time", {}, `${fmt(RECORD.comment)} s`), h("span", {}, "One comment lands on PR #18"))),
      h("span", { class: "af-label" }, "What each can write to PR #18"),
      h("div", { class: "af-outputs" },
        h("div", {}, h("b", {}, "Shortcut checks"), h("code", {}, "pass | fail")),
        h("div", {}, h("b", {}, "Keyboard review"), h("code", {}, OUTPUT))));
    const SVG = "http://www.w3.org/2000/svg";
    const svg = (tag, attrs = {}, text) => {
      const el = document.createElementNS(SVG, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      if (text != null) el.textContent = text;
      return el;
    };
    const overlay = svg("svg", { class: "af-overlay", "aria-hidden": "true", hidden: "" });
    const stage = h("div", { class: "af-stage" }, t.el, record, overlay);

    let index = 0, loadIndex = 0, busy = false, failed = false, generation = 0, timer, focusId = PULL, trip = null, mode = -1, paintId = 0;

    const FINAL = { title: "A green check and a Copilot comment still leave the approval empty",
      detail: `${OUTPUT} is its only write to PR #18; its notes go to memory/shortcuts. Choosing outputs comes next.` };
    function archived() {
      stopPaint();
      board({ progress: "Recorded run · step 5 of 5", check: "success", review: "", comments: 1, peak: true, ...FINAL });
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
    const carrier = (v, output) => v.world.npcs.find(c => c.carrying?.agent === REVIEW && c.carrying.output === output) ?? null;
    const courier = v => carrier(v, OUTPUT);
    const track = v => { const c = courier(v); if (c) (trip.path ??= []).push({ x: c.x, z: c.z }); };
    const since = v => v.world.time - trip.start;

    // Both motion modes advance the same game ticks; `every` only sets how often a frame is painted between them.
    async function advance(v, w, live, dt, until, limit, every) {
      for (let n = 0; n < limit; n++) {
        if (!live()) return false;
        if (until()) return true;
        w.RepoTown.advanceTime("town", { game: dt });
        if (v.world.errors?.length) throw new Error("The simulation stopped.");
        if (n % every === every - 1) await frame();
      }
      return until();
    }
    const state = v => v.model.byId.get(REVIEW)?.state;
    const CHECKPOINTS = [
      null,
      async (v, w, live) => {
        trip.start = v.world.time;
        // The one explicit dispatch: the slide never runs the workflow on load or navigation alone.
        if (!v.world.dispatch(REVIEW, PULL)) throw new Error("Keyboard review did not accept the dispatch.");
        if (!await advance(v, w, live, 0.05, () => state(v) === "running", 40, 1)) throw new Error("Keyboard review did not start.");
        trip.running = since(v);
      },
      async (v, w, live) => {
        if (!await advance(v, w, live, 0.05, () => !!courier(v), 400, reduced() ? 20 : 2)) throw new Error("No add-comment output left the factory.");
        trip.output = since(v);
        track(v);
        if (trip.comments) throw new Error("A comment landed before its courier arrived.");
      },
      async (v, w, live) => {
        if (!await advance(v, w, live, 0.025, () => { track(v); return trip.comments > 0; }, 400, reduced() ? 16 : 1)) throw new Error("The comment did not land.");
        trip.comment = since(v);
      },
      async () => {},
    ];

    // The overlay redraws from the viewer's camera and the couriers' simulated positions every frame. It annotates
    // only: it never moves a courier or changes a count.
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
    function label(g, W, H, x, y, text, cls) {
      const el = svg("text", { x: 0, y: Math.min(H - 14, Math.max(30, y)), "text-anchor": "middle", ...(cls && { class: cls }) }, text);
      g.append(el);
      const box = el.getBBox(), half = box.width / 2 + 10;
      const cx = Math.min(W - half - 6, Math.max(half + 6, x));
      el.setAttribute("x", cx);
      el.before(svg("rect", { class: "af-pill", x: cx - half, y: box.y - 6, width: half * 2, height: box.height + 12, rx: 8 }));
    }
    function callout(g, W, H, [x, y], dx, dy, text, cls) {
      if (x < 0 || y < 0 || x > W || y > H) return;
      const ex = Math.min(W - 40, Math.max(40, x + dx)), ey = Math.min(H - 30, Math.max(30, y + dy));
      g.append(svg("line", { x1: x, y1: y, x2: ex, y2: ey, class: "af-leader" }));
      label(g, W, H, ex, ey + 7, text, cls);
    }
    function paint() {
      paintId = 0;
      if (mode < 1 || t.el.hidden) { overlay.toggleAttribute("hidden", true); return; }
      paintId = requestAnimationFrame(paint);
      const w = t.win(), v = w?.town?.viewer ?? null;
      try { if (v && trip) draw(v, w); else overlay.toggleAttribute("hidden", true); } catch { overlay.toggleAttribute("hidden", true); }
    }
    function startPaint() { if (!paintId) paintId = requestAnimationFrame(paint); }
    function stopPaint() { mode = -1; cancelAnimationFrame(paintId); paintId = 0; overlay.toggleAttribute("hidden", true); }
    function draw(v, w) {
      const { at, W, H, canvas } = projector(v, w);
      const frameEl = w.frameElement, sr = stage.getBoundingClientRect(), fr = frameEl.getBoundingClientRect();
      const scale = sr.width / stage.offsetWidth || 1, cr = canvas.getBoundingClientRect();
      Object.assign(overlay.style, { left: `${(fr.left - sr.left) / scale + frameEl.clientLeft + cr.left}px`,
        top: `${(fr.top - sr.top) / scale + frameEl.clientTop + cr.top}px`, width: `${W}px`, height: `${H}px` });
      overlay.setAttribute("viewBox", `0 0 ${W} ${H}`);
      const g = svg("g");
      overlay.replaceChildren(g);
      overlay.toggleAttribute("hidden", false);
      const alpha = v.world.alpha ?? 1, pos = c => at(c.px + (c.x - c.px) * alpha, 0.3, c.pz + (c.z - c.pz) * alpha);
      const parcel = courier(v), memo = mode < last ? carrier(v, "repo-memory") : null;
      const factory = v.locate(REVIEW), pull = v.locate(PULL), checks = mode === last ? v.locate(CHECKS) : null;
      const route = (trip.path ?? []).map(p => at(p.x, 0.3, p.z));
      if (parcel) route.push(pos(parcel));
      const landed = trip.comments > 0;
      const mask = svg("mask", { id: "af-mask", maskUnits: "userSpaceOnUse", x: 0, y: 0, width: W, height: H });
      mask.append(svg("rect", { width: W, height: H, fill: "#fff" }));
      const hole = (p, r) => p && mask.append(svg("circle", { cx: p.x ?? p[0], cy: p.y ?? p[1], r, fill: "#000" }));
      const line = (ps, attrs, into = g) => ps.length > 1 && into.append(svg("polyline", { points: ps.map(p => p.join(",")).join(" "),
        "stroke-linecap": "round", "stroke-linejoin": "round", fill: "none", ...attrs }));
      hole(factory, 80); hole(pull, 90); hole(checks, 70);
      line(route, { stroke: "#000", "stroke-width": 30 }, mask);
      if (parcel) hole(pos(parcel), 46);
      g.append(svg("defs", {}), svg("rect", { class: "af-dim", width: W, height: H, mask: "url(#af-mask)" }));
      g.firstChild.append(mask);
      line(route, { class: "af-halo", "stroke-width": 13 });
      line(route, { class: landed ? "af-go" : "af-wait", "stroke-width": 6, ...(!landed && { "stroke-dasharray": "12 9" }) });
      if (memo && (([x, y]) => x >= 0 && y >= 0 && x <= W && y <= H)(pos(memo))) {
        const [x, y] = pos(memo);
        g.append(svg("circle", { cx: x, cy: y, r: 14, class: "af-quiet-line", "stroke-width": 2, "stroke-dasharray": "4 4" }));
        callout(g, W, H, [x, y], -40, 150, "repo-memory → memory/shortcuts, not #18", "af-quiet");
      }
      if (parcel) {
        const [x, y] = pos(parcel);
        g.append(svg("circle", { cx: x, cy: y, r: 27, class: "af-halo", "stroke-width": 9 }), svg("circle", { cx: x, cy: y, r: 24, class: "af-wait", "stroke-width": 4 }));
        if (landed) label(g, W, H, x, y + 52, `${OUTPUT} → PR #18`);
        else callout(g, W, H, [x, y], 170, 70, `${OUTPUT} → PR #18`);
      }
      if (factory) label(g, W, H, factory.x, factory.y - 110, mode === 1 ? "Keyboard review · running" : "Keyboard review · run green");
      if (checks) label(g, W, H, checks.x, checks.y + 90, "Shortcut checks · green since load");
      if (pull) {
        g.append(svg("circle", { cx: pull.x, cy: pull.y, r: 70, class: landed ? "af-go" : "af-wait", "stroke-width": 4,
          ...(!landed && { "stroke-dasharray": "10 8" }) }));
        const text = mode === last ? "PR #18 · Approval still empty" : landed ? "PR #18 · Comments 0 → 1" : "PR #18 · Comments 0";
        label(g, W, H, pull.x, pull.y + 104, text, "af-big");
      }
    }
    function show(v, target) {
      const pull = v.model.byId.get(PULL), run = v.model.byId.get(CHECKS);
      const progress = `Step ${target + 1} of ${last + 1}`;
      const base = { check: run?.state ?? "—", review: pull?.review ?? "", comments: trip.comments };
      v.setSpotlight(false, !reduced());
      focusId = target === 0 || target >= 3 ? PULL : REVIEW;
      v.select(focusId);
      // During the run the frame holds only the factory and PR #18, so the courier's route crosses the view.
      const framed = target === 0 || target === last ? [REVIEW, PULL, CHECKS] : [REVIEW, PULL];
      try { v.fitEntities(framed); } catch { v.focus(focusId); }
      mode = target;
      if (target > 0) startPaint(); else stopPaint();
      if (target === 0) {
        board({ progress, ...base, title: "The check starts green",
          detail: "Shortcut checks is green from the start. Keyboard review sits idle: Copilot, a shortcut-conflict prompt, one way to write to the PR." });
      } else if (target === 1) {
        board({ progress, ...base, title: "Run: Keyboard review is working",
          detail: `Dispatched by hand at ${fmt(trip.running)} game s. Its tools read the PR; its only write to PR #18 is ${OUTPUT}.` });
      } else if (target === 2) {
        board({ progress, ...base, waiting: true, title: "Run succeeded; nothing on #18 yet",
          detail: `At ${fmt(trip.output)} s the run is green. Its comment rides a courier toward #18; a repo-memory note heads elsewhere.` });
      } else if (target === 3) {
        board({ progress, ...base, title: "One comment lands on #18",
          detail: `At ${fmt(trip.comment)} s the courier reaches #18 and Comments turns to 1. The green check didn't move.` });
      } else {
        board({ progress, ...base, peak: true, ...FINAL });
      }
    }
    function seek(target, loading = false) {
      if (target < index && !loading) { restart(target); return; }
      const token = waiting(loading ? "Loading checkpoint…" : "Running…");
      void t.run(async (v, w) => {
        const live = () => token === generation && w === t.win();
        if (!live()) return;
        v.closeInspector?.();
        if (loading) {
          trip = { comments: 0 };
          const counted = trip;
          v.world.on("comment:added", e => { if (e.agent === REVIEW && e.target === PULL) counted.comments++; });
        }
        for (let i = loading ? 1 : index + 1; i <= target; i++) {
          await CHECKPOINTS[i](v, w, live);
          if (!live()) return;
        }
        index = target;
        show(v, target);
        next.textContent = index === 0 ? "Run Keyboard review" : index === last ? "Replay" : "Step";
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

    function settle() {
      lede(LEDE.still);
      generation++;
      stopWaiting();
      index = last;
      archived();
      controls.hidden = true;
    }
    // Exports (PDF, capture, video) take the recorded ledger at once instead of waiting on a cold town.
    addEventListener("cracktro:slide", e => { if (e.detail.id === "auto-factory" && e.detail.exporting) settle(); });

    // Static exports have no Run control, so their lede follows the recorded run instead.
    const LEDE = { live: "PR #18's check is green from the start. Run Keyboard review and watch which row of the pull request changes.",
      still: "PR #18's check is green from the start. Follow the recorded run to see which row of the pull request changes." };
    const lede = text => { const el = out?.el.querySelector(".cr-lede"); if (el) el.textContent = text; };
    let out;
    archived();
    out = slide({
      group: "automation",
      kicker: "Programming automation · synthetic",
      title: "The check starts green; Copilot adds one comment, not an approval",
      lede: LEDE.live,
      towns: [t],
      stage,
      side: [log, controls],
      enter() {
        loadIndex = index = 0;
        lede(LEDE.live);
        log.replaceChildren(h("p", {}, "Loading the synthetic pull request…"));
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
        still: settle,
      },
      notes: "What: Pull request #18's check is preset green and never runs; Run dispatches the Keyboard review agentic workflow once, and add-comment, its only write to the pull request, lands one comment event there (no text simulated). Its repo-memory notes go to the memory/shortcuts branch instead.\nWhy: A green check and a workflow comment event are different outcomes. The agent's allowed outputs decide what it can change, and neither outcome approves the pull request.\nWhen: Press Run, follow the comment until it lands, then compare the Check, Comments and Review rows.",
    });
    out.el.classList.add("s-auto-factory");
    return out;
  },
});
