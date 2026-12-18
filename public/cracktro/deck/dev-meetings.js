window.CracktroDeck.slide({
  id: "dev-meetings",
  scope: true,
  css: `
    .s-dev-meetings {
      --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #b1bac4);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-green: light-dark(#116329, #7ee787); --rt-blue: light-dark(#0969da, #4493f8);
      --rt-accent: var(--rt-green);
      background: light-dark(#fff, transparent);
    }
    .s-dev-meetings .cr-head h2 { color: var(--rt-fg); }
    .s-dev-meetings .cr-head .cr-lede { color: var(--rt-muted); }
    .s-dev-meetings .cr-head .kicker { color: var(--rt-green); }
    .s-dev-meetings .rt-btn[aria-pressed="true"] { color: var(--rt-panel-2); }
    .s-dev-meetings .rt-body { grid-template-columns: 1fr; }
    .s-dev-meetings .s-dm-stage { display: grid; grid-template-columns: minmax(0, 1fr) 780px; gap: 32px; min-height: 0; }
    .s-dev-meetings .s-dm-left { position: relative; display: grid; min-height: 0; min-width: 0; }
    .s-dev-meetings .rt-town[hidden], .s-dev-meetings .s-dm-recorded[hidden] { display: none; }
    .s-dev-meetings .s-dm-right { display: flex; flex-direction: column; gap: 14px; min-height: 0; min-width: 0; }
    .s-dev-meetings .s-dm-row { display: flex; flex-wrap: wrap; gap: 8px 10px; align-items: center; }
    .s-dev-meetings .s-dm-clock { color: var(--rt-fg); font: 600 20px/1.3 var(--mono); }
    .s-dev-meetings .rt-btn { font-size: 19px; padding: 6px 12px; }
    .s-dev-meetings .s-dm-room { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 0; padding: 10px 14px;
      border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); font: 400 20px/1.3 var(--sans); }
    .s-dev-meetings .s-dm-room dt { color: var(--rt-muted); font: 600 19px/1.3 var(--mono); white-space: nowrap; }
    .s-dev-meetings .s-dm-room dd { margin: 0; color: var(--rt-fg); }
    .s-dev-meetings .s-dm-room dd b { color: var(--rt-accent, var(--rt-green)); }
    .s-dev-meetings figure { margin: 0; display: grid; gap: 6px; }
    .s-dev-meetings .s-dm-src { color: var(--rt-muted); font: 500 18px/1.3 var(--mono); }
    .s-dev-meetings .s-dm-chart { width: 100%; height: auto; display: block; overflow: visible; }
    .s-dev-meetings .s-dm-chart text { fill: var(--rt-fg); font: 500 19px var(--sans); }
    .s-dev-meetings .s-dm-chart .s-dm-h { font: 700 20px var(--sans); }
    .s-dev-meetings .s-dm-chart .s-dm-tick { fill: var(--rt-muted); font: 500 16px var(--mono); }
    .s-dev-meetings .s-dm-chart .s-dm-val { font: 700 19px var(--mono); }
    .s-dev-meetings .s-dm-chart .s-dm-muted { fill: var(--rt-muted); }
    .s-dev-meetings .s-dm-chart .s-dm-peak { fill: var(--rt-accent, var(--rt-green)); font: 700 20px var(--sans);
      paint-order: stroke; stroke: var(--rt-panel-2); stroke-width: 6px; stroke-linejoin: round; }
    .s-dev-meetings .s-dm-chart .s-dm-grid { stroke: var(--rt-line); stroke-width: 1.5; }
    .s-dev-meetings .s-dm-chart .s-dm-stem { stroke: var(--rt-muted); stroke-width: 5; stroke-linecap: round; }
    .s-dev-meetings .s-dm-chart .s-dm-dot { fill: var(--rt-panel-2); stroke: var(--rt-fg); stroke-width: 4; }
    .s-dev-meetings .s-dm-chart .s-dm-on .s-dm-stem { stroke: var(--rt-accent, var(--rt-green)); }
    .s-dev-meetings .s-dm-chart .s-dm-on .s-dm-dot { fill: var(--rt-accent, var(--rt-green)); stroke: var(--rt-accent, var(--rt-green)); }
    .s-dev-meetings .s-dm-chart .s-dm-bracket { fill: none; stroke: var(--rt-accent, var(--rt-green)); stroke-width: 2.5; }
    .s-dev-meetings .s-dm-chart .s-dm-panel { transition: opacity .4s ease; }
    .s-dev-meetings .s-dm-chart .s-dm-panel[data-off] { opacity: .28; }
    .s-dev-meetings .cr-still .s-dm-panel, .s-dev-meetings.cr-still .s-dm-panel { transition: none; }
    @media (prefers-reduced-motion: reduce) { .s-dev-meetings .s-dm-chart .s-dm-panel { transition: none; } }
    .s-dev-meetings .s-dm-note { margin: 0; color: var(--rt-muted); font: 400 19px/1.35 var(--sans); }
    .s-dev-meetings .s-dm-note b { color: var(--rt-fg); }
    .s-dev-meetings .s-dm-recorded { position: absolute; inset: 58px 2px 38px; z-index: 2; display: grid; align-content: center; justify-items: center; gap: 22px; padding: 28px;
      border: 2px solid var(--rt-line); border-radius: 18px; background: var(--rt-panel-2); }
    .s-dev-meetings .s-dm-left[data-still] .s-dm-recorded { inset: 0; }
    .s-dev-meetings .s-dm-left:has(> .s-dm-recorded:not([hidden])) .rt-idle { visibility: hidden; }
    .s-dev-meetings .s-dm-sign { padding: 8px 18px; border: 2px solid var(--rt-accent, var(--rt-green)); border-radius: 10px;
      color: var(--rt-fg); font: 700 24px/1.2 var(--mono); }
    .s-dev-meetings .s-dm-table { display: grid; grid-template-columns: repeat(3, 150px); gap: 16px 22px; justify-items: center; }
    .s-dev-meetings .s-dm-board { grid-column: 1 / -1; width: 100%; height: 96px; border-radius: 48px; background: var(--rt-panel);
      border: 2px solid var(--rt-line); display: grid; place-content: center; color: var(--rt-muted); font: 600 20px/1 var(--sans); }
    .s-dev-meetings .s-dm-seat { padding: 8px 18px; border: 2px solid var(--rt-fg); border-radius: 999px; color: var(--rt-fg); font: 600 22px/1.2 var(--sans); }
    .s-dev-meetings .s-dm-seat[data-empty] { min-width: 64px; border-style: dashed; border-color: var(--rt-line); color: var(--rt-muted); text-align: center; }
  `,
  build: (k) => {
    const { h, s, town, slide, tags, button, stepper } = k;

    const SEED = "dev-meetings";
    const DAY = 86400, HOUR = 3600, GAME = DAY / 20, MON9 = 9 * HOUR, FRI17 = 4 * DAY + 17 * HOUR;
    const DURING = 10 * HOUR + 10 * 60;
    const PEOPLE = [["ada", "Ada"], ["bo", "Bo"], ["cy", "Cy"], ["dee", "Dee"], ["eli", "Eli"], ["fay", "Fay"]]
      .map(([id, label], i) => ({ id, avatar: i % 2 ? "ducky" : "mona", label, script: "idle" }));
    const IDS = PEOPLE.map(p => p.id), NAME = Object.fromEntries(PEOPLE.map(p => [p.id, p.label]));
    const TITLES = [
      "Form loses input on back", "Paginate the users API", "Sidebar overlaps the footer", "Validate webhook payloads",
      "Date picker opens off screen", "Return 404 for missing orgs", "Collapse the sidebar on mobile", "Rate-limit the login API",
      "Label the search form", "Cache the settings endpoint", "Keyboard focus lost in sidebar", "Add ETags to the feed API",
      "Inline form errors", "Retry idempotent requests", "Sidebar badges misaligned", "Expose a health endpoint",
      "Autosave the profile form", "Sort the members API", "Sidebar scroll jumps", "Trim API error messages",
    ];
    // Two regions per domain so overlapping pull requests are possible and briefing reports can steer plans around them.
    const ISSUES = TITLES.map((title, i) => {
      const [a, b] = i % 4 < 2 ? ["form", "sidebar"] : ["sidebar", "form"];
      return { id: `i${i + 1}`, number: 21 + i, title, state: "open", labels: ["bug"],
        work: { domain: i % 2 ? "api" : "ui", regions: [a], alternatives: [[b]] } };
    });
    const developers = Object.fromEntries(IDS.map(id => [id, { skills: { ui: 80, api: 80 }, team: "web" }]));
    const VERBS = ["code", "review", "repair"];
    const SCHEDULES = [
      { key: "default", label: "Default", sub: "10:00 · 20 min", meetings: undefined },
      { key: "twice", label: "Twice daily", sub: "10:00, 15:00 · 45 min", meetings: [{ start: 600, minutes: 45 }, { start: 900, minutes: 45 }] },
      { key: "none", label: "None", sub: "control", meetings: [] },
    ];
    // Recorded with this slide's engine replay (same seed, Mon 09:00 → Fri 17:00); the live page recomputes and compares.
    const RECORD = {
      default: { meetingSeconds: 36000, merges: 8, flowBreaks: 21, rerouted: 2, collisions: 2 },
      twice: { meetingSeconds: 162000, merges: 8, flowBreaks: 50, rerouted: 2, collisions: 2 },
      none: { meetingSeconds: 0, merges: 7, flowBreaks: 16, rerouted: 0, collisions: 3 },
    };
    const gameOf = sc => ({ game: "town", seed: SEED, simulation: { requiredReviewers: 1, developers, ...(sc.meetings && { meetings: sc.meetings }) } });
    const DATA = { name: "demo/meetings", branch: { name: "main", status: "success" }, issues: ISSUES, people: PEOPLE };
    const t = town({
      title: "demo/meetings · Meeting room", flags: ["cityTime"],
      config: { data: DATA, game: gameOf(SCHEDULES[0]), playbooks: VERBS.map(v => ({ manifest: `town.${v}`, developers: IDS })),
        view: { sound: false, minimap: false, motion: false } },
      hint: "Paused clock from Monday 09:00, default schedule. Play focuses the town; Shift+Esc returns.",
    });

    const pad = n => String(n).padStart(2, "0");
    const clock = sec => `${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][Math.floor(sec / DAY) % 7]} ${pad(Math.floor(sec % DAY / HOUR))}:${pad(Math.floor(sec % HOUR / 60))}`;
    const names = ids => ids.map(id => NAME[id] ?? id).join(", ") || "nobody";

    // ----- Room readout (live town, or the recorded frame in exports) -----
    const clockEl = h("span", { class: "s-dm-clock", "aria-live": "polite" }, "Mon 09:00 · seed “dev-meetings”");
    const room = h("dl", { class: "s-dm-room", "aria-live": "polite", "aria-label": "Meeting room, from board.room()" });
    function readout(now, session, table, recorded = false) {
      clockEl.textContent = `${recorded ? "Recorded · " : ""}${clock(now)} · seed “${SEED}”`;
      room.replaceChildren(...[
        ["Now", session ? `Briefing until ${clock(session.end)}` : "Free · next briefing Mon 10:00"],
        ["At the table", session ? `${recorded ? "recorded: " : ""}${table.length} of 6 · ${names(table)}` : "nobody yet"],
        ["Counted", h("span", {}, "6 × 20 min = ", h("b", {}, "2.0 person-hours"), " a day, walks included")],
      ].flatMap(([a, b]) => [h("dt", {}, a), h("dd", {}, b)]));
    }
    const recordedReadout = want => want ? readout(10 * HOUR + 9 * 60, { end: 10 * HOUR + 20 * 60 }, IDS, true) : readout(MON9, null, [], true);

    // ----- Week chart: aligned lollipops, briefing person-hours then merged pull requests -----
    let results = null, live = false, mismatch = false;
    const chart = s("svg", { class: "s-dm-chart", viewBox: "0 0 780 340", role: "img" });
    const src = h("span", { class: "s-dm-src" });
    const L = 228, R = 640, ROW = 36, TOP = 32;
    function panel(y0, title, scale, ticks, value, fmt, on, extra) {
      const x = v => L + (R - L) * v / scale;
      const g = s("g", { class: "s-dm-panel", ...(!on && { "data-off": "" }) },
        s("text", { class: "s-dm-h", x: 0, y: y0 }, title));
      for (const tk of ticks) g.append(s("line", { class: "s-dm-grid", x1: x(tk), x2: x(tk), y1: y0 + 14, y2: y0 + TOP + 2 * ROW + 12 }),
        s("text", { class: "s-dm-tick", x: x(tk), y: y0 + TOP + 2 * ROW + 34, "text-anchor": "middle" }, String(tk)));
      SCHEDULES.forEach((sc, i) => {
        const y = y0 + TOP + i * ROW, v = on ? value(sc.key) : null;
        const row = s("g", { class: sc.key === "twice" ? "s-dm-on" : "" },
          s("text", { x: 0, y: y + 7 }, sc.label),
          s("text", { class: "s-dm-tick", x: L - 22, y: y + 6, "text-anchor": "end" }, sc.sub.split(" · ")[1] ?? sc.sub));
        if (v != null) row.append(s("line", { class: "s-dm-stem", x1: L, x2: x(v), y1: y, y2: y }),
          s("circle", { class: "s-dm-dot", cx: x(v), cy: y, r: 9 }),
          s("text", { class: `s-dm-val${sc.key === "none" ? " s-dm-muted" : ""}`, x: x(v) + 18, y: y + 7 }, fmt(v)));
        g.append(row);
      });
      if (on && extra) g.append(...extra(x, y0));
      return g;
    }
    function draw(step) {
      const data = results ?? RECORD;
      const hours = key => data[key].meetingSeconds / HOUR, merged = key => data[key].merges;
      const extraHours = hours("twice") - hours("default"), same = merged("twice") === merged("default");
      src.textContent = `SYNTHETIC · one seed · Mon 09:00 → Fri 17:00 · ${live ? mismatch ? "live replay, differs" : "replayed live: matches" : "recorded run"}`;
      const top = panel(20, "Person-hours in briefings", 50, [0, 10, 20, 30, 40, 50], hours, v => `${v.toFixed(1)} h`, step >= 2,
        (x, y0) => [s("path", { class: "s-dm-bracket", d: `M${x(hours("default"))} ${y0 + TOP + 12} V${y0 + TOP + ROW + 10}`, "stroke-dasharray": "5 5" }),
          s("text", { class: "s-dm-peak", x: x(hours("default")) + 14, y: y0 + TOP + ROW + 26 },
            `+${extraHours.toFixed(0)} person-hours`)]);
      const bottom = panel(190, "Pull requests merged", 10, [0, 2, 4, 6, 8, 10], merged, v => String(v), step >= 3,
        (x, y0) => same ? [s("path", { class: "s-dm-bracket", d: `M${R + 46} ${y0 + TOP} h8 V${y0 + TOP + ROW} h-8` }),
          s("text", { class: "s-dm-peak", x: R + 64, y: y0 + TOP + ROW / 2 + 7 }, "same")] : []);
      chart.replaceChildren(top, bottom);
      if (step < 2) src.textContent = "SYNTHETIC · next: replay Mon 09:00 → Fri 17:00 under each schedule";
      const sum = sc => `${sc.label} ${hours(sc.key).toFixed(1)} person-hours in briefings${step >= 3 ? `, ${merged(sc.key)} merged` : ""}`;
      chart.setAttribute("aria-label", `${src.textContent}. ${step < 2 ? "Not yet revealed." : SCHEDULES.map(sum).join("; ")}.`);
    }

    // ----- Live town: Mon 09:00, then the first default briefing -----
    let gen = 0, stillMode = false, liveAt = -1, pending = false, on = false;

    // Claim announcements from 09:00 are still showing at 10:09; a wider frame keeps them above the room's sign.
    function inspectRoom(v) {
      if (!v.model.byId.get("meeting:room")) return;
      v.closeInspector?.();
      try { v.fitEntities(["meeting:room"]); v.zoom(0.45); } catch { v.focus("meeting:room"); }
    }
    function read(v) {
      if (stillMode || liveAt !== want()) return;
      const r = v.world.playbooks.room();
      const where = Object.fromEntries(v.world.npcs.map(n => [n.id, n.lot]));
      const table = (r.session?.present ?? []).filter(id => where[id] === "meeting:room");
      readout(r.now, r.session, table);
    }
    async function goTown(i) {
      const g = ++gen, goal = i === 0 ? MON9 : DURING;
      pending = true;
      const now = await t.run(v => v.world.playbooks.room().now);
      if (g !== gen || now == null) return;
      if (now > goal) { liveAt = -1; t.reset(); await t.viewer(); if (g !== gen) return; }
      await t.run((v, w) => {
        if (g !== gen) return;
        pending = false;
        let left = (goal - v.world.playbooks.room().now) / GAME;
        while (left > 1e-6) { const d = Math.min(left, 3600); w.RepoTown.advanceTime("town", { game: d }); left -= d; }
        inspectRoom(v);
        liveAt = i;
        show();
      });
    }

    // Same seed, same workload, Monday to Friday: headless engine runs inside the town's page.
    async function replayWeek() {
      if (results) return;
      const out = {};
      for (const sc of SCHEDULES) {
        await new Promise(r => setTimeout(r, 30));
        const r = await t.run((v, w) => {
          const J = x => w.JSON.parse(JSON.stringify(x));
          const world = w.RepoTown.createWorld(J(DATA), J(gameOf(sc)));
          for (const verb of VERBS) world.playbooks.enable(w.RepoTown.playbooks.find(b => b.id === `town.${verb}`), J(IDS));
          let n = 0;
          while (world.playbooks.snapshot().now < FRI17 && n++ < 20000) world.step();
          return JSON.parse(JSON.stringify(world.playbooks.snapshot().stats));
        });
        if (!r || stillMode) return;
        out[sc.key] = r;
      }
      results = out;
      live = true;
      mismatch = SCHEDULES.some(sc => ["meetingSeconds", "merges"].some(f => out[sc.key][f] !== RECORD[sc.key][f]));
      draw(steps.current());
    }

    const LABELS = ["Mon 09:00", "Briefing", "Cost", "Merges"];
    const stepBtns = LABELS.slice(1).map((label, i) => button(label, null, { "aria-pressed": "false",
      "aria-label": `${label}: show step ${i + 1} of 3`, onclick: () => jump(i + 1) }));
    function jump(n) {
      while (steps.current() < n && steps.onNext());
      while (steps.current() > n && steps.onPrev());
    }
    const DESCRIBE = [
      "Advance the paused clock to the first briefing (Mon 10:09): all six residents stand at the Meeting room table, briefing until 10:20.",
      "Briefing person-hours over the week: None 0, Default 10, Twice daily 45.",
      "Pull requests merged: None 7, Default 8, Twice daily 8 — 35 more person-hours for the same eight merges.",
    ];
    // Until the live town reaches a step's state (loading, reduced motion or exports), a recorded frame stands in for it.
    const recorded = h("div", { class: "s-dm-recorded", role: "img" });
    function paintRecorded(want) {
      const seat = id => want ? h("span", { class: "s-dm-seat" }, NAME[id]) : h("span", { class: "s-dm-seat", "data-empty": "" }, "·");
      recorded.setAttribute("aria-label", want
        ? "Recorded frame from the live town at Mon 10:09: Ada, Bo, Cy, Dee, Eli and Fay stand at the Meeting room table; briefing until Mon 10:20."
        : "Recorded frame from the live town at Mon 09:00: the Meeting room is free and its table is empty; the six residents are elsewhere.");
      recorded.replaceChildren(
        h("span", { class: "s-dm-src" }, `Recorded from the live town · ${want ? "Mon 10:09" : "Mon 09:00"}`),
        h("div", { class: "s-dm-sign" }, want ? "Meeting room · Briefing until Mon 10:20" : "Meeting room · Free until Mon 10:00"),
        h("div", { class: "s-dm-table" }, ...IDS.slice(0, 3).map(seat),
          h("div", { class: "s-dm-board" }), ...IDS.slice(3).map(seat)));
    }
    let cur = 0;
    const want = () => Math.min(cur, 1);
    // Show the live town only once it shows this step's state; the readout always describes what is on screen.
    function show() {
      const w = want(), isLive = !stillMode && liveAt === w;
      recorded.hidden = isLive;
      if (isLive) t.run(v => read(v));
      else { paintRecorded(w); recordedReadout(w); }
    }
    const left = h("div", { class: "s-dm-left" }, t.el, recorded);
    const right = h("div", { class: "s-dm-right" },
      h("div", { class: "s-dm-row" }, tags("simulated"), clockEl),
      h("div", { class: "s-dm-row", role: "group", "aria-label": "Steps" }, ...stepBtns),
      room,
      h("figure", {}, src, chart),
      h("p", { class: "s-dm-note" }, h("b", {}, "One seed, one week: "), "not a general result. Other metrics are in Reading."));
    const stage = h("div", { class: "s-dm-stage" }, left, right);
    const steps = stepper(3, { el: stage, describe: DESCRIBE, onStep: (i, n, { instant }) => {
      cur = i;
      stepBtns.forEach((b, j) => b.setAttribute("aria-pressed", String(j + 1 === i)));
      draw(i);
      show();
      if (!instant && !stillMode && liveAt !== Math.min(i, 1)) goTown(Math.min(i, 1));
    } });

    function settle() {
      stillMode = true;
      gen++;
      t.el.hidden = true;
      left.dataset.still = "";
      steps.still();
      show();
    }
    addEventListener("cracktro:slide", e => { if (e.detail.id === "dev-meetings" && e.detail.exporting) settle(); });
    // Toolbar Reset or any other reload swaps the iframe: the new world starts at Mon 09:00, so drop the live step
    // and show the recorded room until the new town reaches the selected step again.
    new MutationObserver(records => {
      if (!records.some(r => [...r.addedNodes].some(n => n.nodeName === "IFRAME"))) return;
      const resync = liveAt !== -1 || pending;
      liveAt = -1; pending = false; gen++;
      show();
      if (on && !stillMode && resync) t.viewer().then(() => { if (on && !stillMode && liveAt === -1 && !pending) goTown(want()); });
    }).observe(t.el, { childList: true, subtree: true });

    const out = slide({
      group: "developers",
      kicker: "Programming the developers · meetings",
      title: "Twice-daily briefings cost 35 more person-hours for the same eight merges",
      lede: "Step into one briefing, then compare a synthetic week under three schedules.",
      layout: "wide",
      towns: [t],
      stage,
      enter: dir => {
        stillMode = false; gen++; liveAt = -1; pending = false; on = true;
        t.el.hidden = false;
        delete left.dataset.still;
        steps.enter(dir);
        t.viewer().then(() => replayWeek());
      },
      leave: () => { gen++; on = false; },
      extra: { stepNav: true, steps: steps.steps, onNext: steps.onNext, onPrev: steps.onPrev, describe: steps.describe, still: settle },
      notes: "What: A synthetic town, seed dev-meetings, six residents on Code, Review and Repair. The default schedule has one 20-minute briefing at 10:00; the Meeting room shows all six at the table, and the model counts the whole briefing, walks included, as meeting time.\nWhy: Same seed, Monday 09:00 to Friday 17:00: twice-daily 45-minute briefings spent 45 person-hours against the default's 10, and both merged eight pull requests; with no briefings, seven merged. One seed, one week, all simulated, so it is not a general result.\nWhen: Step to the briefing, reveal the hours, then the merges. Next: build the playbook that decides who takes the work.",
    });
    out.el.classList.add("s-dev-meetings");
    return out;
  },
});
