window.CracktroDeck.slide({
  id: "dev-meetings",
  css: `
    .rt.rt-narrow.s-dev-meetings .rt-body { grid-template-columns: 930px 1fr; gap: 28px; }
    .s-dev-meetings .rt-side { gap: 10px; }
    .s-dev-meetings .s-dm-row { display: flex; flex-wrap: wrap; gap: 8px 10px; align-items: center; }
    .s-dev-meetings .rt-btn { font-size: 18px; padding: 6px 12px; }
    .s-dev-meetings .s-dm-h { margin: 0; color: var(--rt-muted); font: 600 18px/1.3 var(--mono); }
    .s-dev-meetings .s-dm-clock { color: var(--rt-fg); font: 600 18px/1.3 var(--mono); }
    .s-dev-meetings .s-dm-live { display: grid; grid-template-columns: max-content 1fr; gap: 2px 14px; margin: 0; padding: 6px 12px;
      border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); font: 400 18px/1.3 var(--sans); }
    .s-dev-meetings .s-dm-live dt { color: var(--rt-muted); font: 600 18px/1.3 var(--mono); white-space: nowrap; }
    .s-dev-meetings .s-dm-live dd { margin: 0; color: var(--rt-fg); }
    .s-dev-meetings .rt-code { padding: 6px 12px; font: 500 18px/1.3 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; }
    .s-dev-meetings .s-dm-room { min-height: 3.9em; }
    .s-dev-meetings .rt-table { font-size: 18px; }
    .s-dev-meetings .rt-table th, .s-dev-meetings .rt-table td { padding: 3px 8px; line-height: 1.28; white-space: nowrap; }
    .s-dev-meetings .rt-table thead th { text-transform: none; letter-spacing: 0; }
    .s-dev-meetings .rt-table tbody th { color: var(--rt-fg); font: 600 18px/1.28 var(--sans); text-transform: none; letter-spacing: 0; }
    .s-dev-meetings .rt-table td { font-family: var(--mono); text-align: right; }
    .s-dev-meetings .rt-table tr[aria-current="true"] th, .s-dev-meetings .rt-table tr[aria-current="true"] td { background: var(--rt-panel); }
    .s-dev-meetings .s-dm-note { margin: 0; color: var(--rt-muted); font: 400 18px/1.35 var(--sans); }
    .s-dev-meetings .s-dm-note b { color: var(--rt-fg); }
  `,
  build: (k) => {
    const { h, town, slide, tags, button, table } = k;

    const SEED = "dev-meetings";
    const DAY = 86400, HOUR = 3600, GAME = DAY / 20, MON9 = 9 * HOUR, FRI17 = 4 * DAY + 17 * HOUR;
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
    // Two regions per domain so overlapping pull requests are possible and briefings can steer around them.
    const ISSUES = TITLES.map((title, i) => {
      const [a, b] = i % 4 < 2 ? ["form", "sidebar"] : ["sidebar", "form"];
      return { id: `i${i + 1}`, number: 21 + i, title, state: "open", labels: ["bug"],
        work: { domain: i % 2 ? "api" : "ui", regions: [a], alternatives: [[b]] } };
    });
    const developers = Object.fromEntries(IDS.map(id => [id, { skills: { ui: 80, api: 80 }, team: "web" }]));
    const VERBS = ["code", "review", "repair"];
    const SCHEDULES = [
      { key: "default", label: "Default · 10:00, 20 min", short: "Default", meetings: undefined },
      { key: "twice", label: "Twice daily · 45 min", short: "Twice daily, 45 min",
        meetings: [{ start: 600, minutes: 45 }, { start: 900, minutes: 45 }] },
      { key: "none", label: "None", short: "None (control)", meetings: [] },
    ];
    const gameOf = s => ({ game: "town", seed: SEED, simulation: { requiredReviewers: 1, developers, ...(s.meetings && { meetings: s.meetings }) } });
    const DATA = { name: "demo/meetings", branch: { name: "main", status: "success" }, issues: ISSUES, people: PEOPLE };
    const configOf = s => ({
      data: DATA, game: gameOf(s),
      playbooks: VERBS.map(v => ({ manifest: `town.${v}`, developers: IDS })),
      view: { sound: false, minimap: false, motion: false },
    });
    const LIVE = SCHEDULES.slice(0, 2);
    const t = town({
      title: "demo/meetings", flags: ["cityTime"],
      variants: LIVE.map(s => ({ label: s.label, flags: ["cityTime"], config: configOf(s) })),
      hint: "Paused clock, Monday 09:00. Six residents hold Code, Review and Repair. Same seed in both variants.",
      onVariant: i => { variant = i; stage = -1; renderConfig(); renderTable(); setTimeout(() => init(), 0); },
    });
    let variant = 0, stage = -1, busy = false;

    const pad = n => String(n).padStart(2, "0");
    const clock = s => `${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][Math.floor(s / DAY) % 7]} ${pad(Math.floor(s % DAY / HOUR))}:${pad(Math.floor(s % HOUR / 60))}`;
    const names = ids => ids.map(id => NAME[id] ?? id).join(", ") || "nobody";
    const ph = s => (s / HOUR).toFixed(1);
    // Person-seconds on duty (weekdays 09:00-17:00) from Monday 09:00 until now.
    const onDuty = now => {
      let total = 0;
      for (let d = 0; d * DAY < now; d++) if (d % 7 < 5) total += Math.max(0, Math.min(now, d * DAY + 17 * HOUR) - (d * DAY + 9 * HOUR));
      return total * IDS.length;
    };

    // ----- Briefing steps (times from the first briefing of the live schedule) -----
    const STEPS = [
      { label: "Advance to the briefing", at: (m, walk) => 60 * m.start + walk / 2, say: "first quarter: walking to the room" },
      { label: "During", at: m => 60 * m.start + 30 * m.minutes, say: "at the table" },
      { label: "Walking back", at: (m, walk) => 60 * (m.start + m.minutes) - walk / 2, say: "last quarter: walking back" },
      { label: "After", at: m => 60 * (m.start + m.minutes) + 120, say: "briefing over" },
    ];
    const first = () => (LIVE[variant].meetings ?? [{ start: 600, minutes: 20 }])[0];
    const target = i => { const m = first(), walk = Math.floor(60 * m.minutes / 4); return STEPS[i].at(m, walk); };
    const stepBtns = STEPS.map((s, i) => button(s.label, null, { "aria-pressed": "false", onclick: () => go(i) }));
    const labelSteps = () => stepBtns.forEach((b, i) => {
      b.setAttribute("aria-label", `${STEPS[i].label}: advance the paused clock to ${clock(target(i))}, ${STEPS[i].say}, and inspect the meeting room`);
      b.setAttribute("aria-pressed", String(i === stage));
    });

    const clockEl = h("span", { class: "s-dm-clock", "aria-live": "polite" }, "Loading…");
    const live = h("dl", { class: "s-dm-live", "aria-live": "polite", "aria-label": "Meeting room status" });
    const roomCode = h("pre", { class: "rt-code s-dm-room", tabindex: "0", "aria-label": "board.room() readout" });
    const timeEl = h("p", { class: "s-dm-note", "aria-live": "polite" });
    const configCode = h("pre", { class: "rt-code", tabindex: "0", "aria-label": "Meetings configuration of the live town" });

    function renderConfig() {
      const s = LIVE[variant];
      configCode.textContent = s.meetings
        ? `"game": { "simulation": { "meetings": ${JSON.stringify(s.meetings).replaceAll(",", ", ").replaceAll(":", ": ")} } }`
        : `"game": { "simulation": { } }   // meetings omitted → default [{ "start": 600, "minutes": 20 }]`;
      labelSteps();
    }

    function read(v) {
      const board = v.world.playbooks, room = board.room(), stats = board.snapshot()?.stats ?? {};
      const where = Object.fromEntries(v.world.npcs.map(n => [n.id, n.lot]));
      const present = room.session?.present ?? [];
      const walking = IDS.filter(id => where[id] == null), table = IDS.filter(id => where[id] === "meeting:room");
      const elsewhere = IDS.filter(id => where[id] != null && where[id] !== "meeting:room");
      clockEl.textContent = `${clock(room.now)} · seed “${SEED}”`;
      const sched = room.meetings.map(m => `Weekdays ${pad(Math.floor(m.start / 60))}:${pad(m.start % 60)}, ${m.minutes} min`).join("; ");
      live.replaceChildren(...[
        ["Schedule", sched || "No meetings"],
        ["Now", room.session ? `Briefing until ${clock(room.session.end)}` : "Free"],
        ["In the room", room.session ? names(present.filter(id => table.includes(id))) : "nobody"],
        ["Walking", names(walking)],
        ["Elsewhere", names(elsewhere)],
      ].flatMap(([a, b]) => [h("dt", {}, a), h("dd", {}, b)]));
      roomCode.textContent = `board.room() → ${JSON.stringify(room)}`;
      const duty = onDuty(room.now);
      timeEl.replaceChildren(h("b", {}, "Since Mon 09:00 "), `(person-hours): on duty ${ph(duty)} · in briefings ${ph(stats.meetingSeconds ?? 0)}`,
        ` · in flow ${ph(stats.flowSeconds ?? 0)} · flow breaks ${stats.flowBreaks ?? 0}`);
    }

    let details = true;
    const detailsBtn = button("Room details", null, { "aria-pressed": "true",
      "aria-label": "Room details: open the meeting room's details in the town after each step; turn off to watch the residents at the table",
      onclick: () => { details = !details; detailsBtn.setAttribute("aria-pressed", String(details)); t.run(v => inspectRoom(v)); } });
    function inspectRoom(v) {
      if (!v.model.byId.get("meeting:room")) return;
      v.select("meeting:room"); v.focus("meeting:room");
      if (details) v.inspect("meeting:room"); else v.closeInspector?.();
    }
    function init() {
      return t.run(v => { inspectRoom(v); v.zoom?.(1.5); read(v); labelSteps(); });
    }
    async function go(i) {
      if (busy) return;
      busy = true;
      try {
        const goal = target(i);
        let now = await t.run(v => v.world.playbooks.room().now);
        if (now > goal) { t.reset(); now = await t.run(v => v.world.playbooks.room().now); }
        await t.run((v, w) => {
          let left = (goal - v.world.playbooks.room().now) / GAME;
          while (left > 1e-6) { const d = Math.min(left, 3600); w.RepoTown.advanceTime("town", { game: d }); left -= d; }
          inspectRoom(v); read(v);
        });
        stage = i; labelSteps();
      } finally { busy = false; }
    }

    // ----- Same seed, same workload, Monday to Friday: headless engine runs inside the town's page -----
    const results = new Map();
    const thead = ["Schedule", "Briefings", "Flow", "Breaks", "Rerouted", "Merged", "Collisions"];
    const tableWrap = h("div", {});
    const status = h("p", { class: "s-dm-note", role: "status" }, "");
    function renderTable() {
      const rows = SCHEDULES.map(s => {
        const r = results.get(s.key);
        const cells = r ? [`${ph(r.meetingSeconds)} h`, `${ph(r.flowSeconds)} h`, r.flowBreaks, r.rerouted, r.merges, r.collisions] : ["…", "…", "…", "…", "…", "…"];
        return [LIVE[variant] === s ? `▶ ${s.short}` : s.short, ...cells];
      });
      const tb = table(thead, rows);
      tb.setAttribute("aria-label", "Monday 09:00 to Friday 17:00, same seed and workload; person-hours in briefings and in flow, flow breaks, plans rerouted around reported changes, pull requests merged and reconciliation collisions");
      [...tb.tBodies[0].rows].forEach((tr, i) => tr.setAttribute("aria-current", String(LIVE[variant] === SCHEDULES[i])));
      tableWrap.replaceChildren(tb);
    }
    async function compare() {
      if (results.size === SCHEDULES.length) return;
      status.textContent = "Running Monday to Friday for each schedule on the same seed…";
      for (const s of SCHEDULES) {
        if (results.has(s.key)) continue;
        await new Promise(r => setTimeout(r, 30));
        const r = await t.run((v, w) => {
          const J = x => w.JSON.parse(JSON.stringify(x));
          const world = w.RepoTown.createWorld(J(DATA), J(gameOf(s)));
          for (const verb of VERBS) world.playbooks.enable(w.RepoTown.playbooks.find(b => b.id === `town.${verb}`), J(IDS));
          let n = 0;
          while (world.playbooks.snapshot().now < FRI17 && n++ < 20000) world.step();
          return JSON.parse(JSON.stringify(world.playbooks.snapshot().stats));
        });
        results.set(s.key, r);
        renderTable();
      }
      status.textContent = "Mon 09:00 → Fri 17:00 · 6 residents · 20 issues · person-hours. Same seed; only the meetings list differs.";
    }

    renderConfig(); renderTable();
    const sl = slide({
      group: "developers",
      kicker: "Programming the developers · meetings",
      title: "Briefings share what everyone is changing, and cost the focus time they take",
      lede: "Step a paused clock through a briefing, then compare schedules on the same seed.",
      layout: "narrow",
      side: [
        h("div", { class: "s-dm-row" }, tags("implemented", "simulated"), clockEl),
        h("div", { class: "s-dm-row", role: "group", "aria-label": "Step through the first briefing" }, ...stepBtns, detailsBtn),
        live, roomCode, timeEl, configCode,
        h("p", { class: "s-dm-h" }, "Same seed, Mon–Fri · person-hours · ▶ = live variant"),
        tableWrap, status,
        h("p", { class: "s-dm-note" }, h("b", {}, "Walks"), " fill the first and last quarter of a briefing, so they never delay work. ",
          h("b", {}, "Rerouted"), " counts plans changed to avoid footprints reported at a briefing."),
      ],
      towns: [t],
      enter: () => { stage = -1; renderConfig(); init().then(() => compare()); },
      leave: () => { busy = false; },
      notes: "Synthetic town demo/meetings with a paused clock on Monday at 09:00. Six residents on one team hold the Code, Review and Repair starter playbooks; twenty open issues alternate between the ui and api domains and touch either a form or a sidebar region, with the other region as an equal-size alternative. Because the meetings list is not empty, the Playbooks district has a Meeting room lot. The step buttons advance the clock to the first briefing and open the room's details. While residents walk in, the details say Briefing until 10:20; during the briefing all six stand at the table; in the last quarter they walk back to their previous lots, and afterwards the room is Free again. The walks happen inside the briefing, so they never delay work. The readout shows board.room() with the schedule, the current time and the session's attendees and who is present, plus person-hours on duty, in briefings and in flow. The second variant uses two 45-minute briefings a day. The table runs the same seed and workload from Monday to Friday for the default schedule, the twice-daily schedule and no meetings: briefings take person-hours and break flow, so the twice-daily team merges fewer pull requests; briefings also share pull request footprints that residents can use to avoid overlaps. All values are simulated.",
    });
    sl.el.classList.add("s-dev-meetings");
    return sl;
  },
});
