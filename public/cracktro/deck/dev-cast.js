window.CracktroDeck.slide({
  id: "dev-cast",
  css: `
    .rt.rt-narrow.s-dev-cast .rt-body { grid-template-columns: 760px 1fr; }
    .s-dev-cast .rt-side { gap: 10px; min-height: 0; }
    .s-dev-cast [hidden] { display: none !important; }
    .s-dev-cast .s-dc-tabs { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-dev-cast .s-dc-tabs .rt-btn { padding: 5px 12px; }
    .s-dev-cast .s-dc-tabs .rt-btn[aria-pressed="true"] { color: #0d1117; }
    .s-dev-cast .s-dc-pane { display: grid; gap: 10px; align-content: start; min-height: 0; }
    .s-dev-cast .rt-cards { gap: 6px; overflow: visible; }
    .s-dev-cast .rt-card { padding: 5px 10px; gap: 0 8px; grid-template-columns: auto 1fr; align-content: start; }
    .s-dev-cast .rt-card .rt-glyph { grid-row: span 2; font: 700 19px/1.3 var(--mono); }
    .s-dev-cast .rt-card b { font-size: 20px; line-height: 1.2; }
    .s-dev-cast .rt-card small { font-size: 18px; line-height: 1.25; }
    .s-dev-cast .s-dc-live { margin: 0; padding: 8px 12px; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel);
      display: grid; grid-template-columns: max-content 1fr; gap: 2px 14px; font-size: 18px; line-height: 1.3; align-content: start; min-height: 8.2em; }
    .s-dev-cast .s-dc-live dt { color: var(--rt-muted); font: 600 18px/1.35 var(--mono); }
    .s-dev-cast .s-dc-live dd { margin: 0; color: var(--rt-fg); font-family: var(--mono); overflow-wrap: anywhere; }
    .s-dev-cast .s-dc-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-dev-cast .s-dc-row .rt-btn { padding: 4px 10px; }
    .s-dev-cast .s-dc-clock { margin: 0; color: var(--rt-fg); font: 600 18px/1.3 var(--mono); }
    .s-dev-cast .rt-table { font-size: 18px; }
    .s-dev-cast .rt-table th, .s-dev-cast .rt-table td { padding: 5px 8px; line-height: 1.28; }
    .s-dev-cast .rt-table tbody th { font: 700 18px/1.28 var(--mono); color: var(--rt-fg); text-transform: none; letter-spacing: 0; white-space: nowrap; }
    .s-dev-cast .rt-table td code { font: 500 18px/1.2 var(--mono); color: #79c0ff; }
    .s-dev-cast .s-dc-starter { white-space: nowrap; }
    .s-dev-cast .s-dc-note { margin: 0; color: var(--rt-muted); font: 400 18px/1.35 var(--sans); }
    .s-dev-cast .s-dc-note b, .s-dev-cast .s-dc-note code { color: var(--rt-fg); }
    .s-dev-cast .s-dc-note code { font: 500 18px/1.2 var(--mono); }
  `,
  build: (k) => {
    const { h, town, slide, tags, tag, inventory, button, table } = k;

    const security = {
      version: 1, id: "team.security",
      contributes: [
        { id: "open", point: "simulation.queries", query: { kind: "issue", state: "open" } },
        { id: "urgent", point: "simulation.queries", query: { from: "open", priority: "security" } },
        { id: "harden", point: "simulation.rules", rule: {
          action: { id: "code", targets: "urgent", strategy: "refactor" }, priority: 30, cooldownMinutes: 0 } },
      ],
    };
    // Resident profiles: the scenario owns skills, team and attention; playbooks own behavior.
    const developers = {
      dev01: { skills: { ui: 90, api: 70 }, affinity: { ui: 3 }, team: "web", buddies: ["dev02"], proficiency: "experienced" },
      dev02: { skills: { ui: 80, a11y: 85, test: 70 }, team: "web", buddies: ["dev01"], riskAversion: 3 },
      dev03: { skills: { api: 85, db: 80 }, team: "platform", sessionLimit: 3, proficiency: "experienced" },
      dev04: { skills: { ci: 90, test: 80, a11y: 60 }, team: "platform", sessionLimit: 0 },
      dev05: { skills: { api: 88, db: 75, ui: 65 }, team: "platform", switchCost: 10 },
      dev06: { skills: { ops: 90, api: 70 }, team: "platform", minimumScore: 5, proficiency: "learning" },
    };
    const issue = (n, title, domain, extra = {}) => ({ id: `i${n}`, number: n, title, state: "open", labels: [extra.label ?? "enhancement"],
      work: { domain, ...(extra.priority && { priority: extra.priority }) } });
    const config = {
      data: {
        name: "demo/cast",
        branch: { name: "main", status: "success" },
        issues: [
          issue(1, "Search ignores accented letters", "ui", { label: "bug" }),
          issue(2, "Add a dark theme", "ui"),
          issue(3, "Paginate the users API", "api"),
          issue(4, "Index the orders table", "db"),
          issue(5, "Rotate the deploy token", "ops", { label: "security", priority: "security" }),
          issue(6, "Cache dependencies in CI", "ci"),
          issue(7, "Export orders as CSV", "api"),
          issue(8, "Archive expired sessions", "db"),
          issue(9, "Validate webhook payloads", "api", { label: "bug" }),
        ],
        pulls: [
          { id: "p1", number: 11, title: "Cache search results", state: "open", checks: "success", review: "pending", author: "mona", size: 60,
            work: { domain: "ui", authorId: "dev01", head: "h1", regions: ["cache"] } },
          { id: "p2", number: 12, title: "Rate-limit the login API", state: "open", checks: "failure", review: "pending", author: "ducky", size: 140,
            work: { domain: "api", authorId: "dev05", head: "h2", regions: ["login"] } },
          { id: "p3", number: 13, title: "Fix the flaky checkout test", state: "open", checks: "success", review: "pending", author: "copilot", size: 40,
            work: { domain: "test", sponsor: "dev03", head: "h3", regions: ["checkout"] } },
          { id: "p4", number: 14, title: "Raise header contrast", state: "open", checks: "failure", review: "pending", author: "mona", size: 30,
            work: { domain: "a11y", head: "h4", regions: ["header"] } },
        ],
        people: [
          { id: "dev01", avatar: "mona", label: "Ada", script: "idle" },
          { id: "dev02", avatar: "ducky", label: "Bo", script: "idle" },
          { id: "dev03", avatar: "mona", label: "Cy", script: "idle" },
          { id: "dev04", avatar: "ducky", label: "Dee", script: "idle" },
          { id: "dev05", avatar: "mona", label: "Eli", script: "idle" },
          { id: "dev06", avatar: "ducky", label: "Fay", script: "idle" },
          { id: "dev07", avatar: "ducky", label: "Gus", script: "reviewer" },
        ],
      },
      game: { game: "town", seed: "dev-cast", simulation: { meetings: [], developers } },
      playbooks: [
        { manifest: "town.code", developers: ["dev01"] },
        { manifest: "town.review", developers: [{ id: "dev02", priority: 12 }, "dev05"] },
        { manifest: "town.delegate", developers: ["dev03"] },
        { manifest: "town.triage", developers: ["dev04"] },
        { manifest: "town.repair", developers: ["dev05"] },
        { manifest: security, developers: ["dev06"] },
      ],
      view: { sound: false, minimap: false },
    };
    const t = town({ title: "demo/cast", config, flags: ["cityTime"],
      hint: "Clock paused at Monday 11:00. Pick a resident on the left to open its inspector." });

    const START = 2 * 20 / 24; // two simulated hours: Monday 09:00 → 11:00
    const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    let current = "dev01", poll = 0;
    const out = { who: h("dd", {}, "…"), profile: h("dd", {}, "…"), books: h("dd", {}, "…"), doing: h("dd", {}, "…"), next: h("dd", {}, "…") };
    const live = h("dl", { class: "s-dc-live", "aria-live": "polite", "aria-label": "Selected resident: profile and live playbook status" },
      ...[["who", "who"], ["profile", "profile"], ["playbooks", "books"], ["doing", "doing"], ["to do", "next"]]
        .flatMap(([label, key]) => [h("dt", {}, label), out[key]]));
    const clock = h("p", { class: "s-dc-clock", "aria-live": "polite" }, "Mon 09:00 · paused");
    const profileText = id => {
      const p = developers[id];
      if (!p) return "no scenario profile · not a playbook resident";
      const skills = Object.entries(p.skills).map(([d, v]) => `${d} ${v}`).join(", ");
      const extra = [p.team && `team ${p.team}`, `sessions ${p.sessionLimit ?? 2}`, p.proficiency ?? "practiced",
        p.riskAversion != null && `risk ×${p.riskAversion}`, p.minimumScore != null && `min score ${p.minimumScore}`,
        p.switchCost != null && `switch ${p.switchCost}`].filter(Boolean).join(" · ");
      return `${skills} · ${extra}`;
    };
    const read = () => t.run((v, w) => {
      const board = v.world.playbooks, model = v.model;
      const ref = id => { const e = id && model.byId.get(id); return !e ? id : e.ref || e.label; };
      const now = w.RepoTown.query("town", "state").playbooks?.now ?? 0, m = Math.floor(now / 60);
      clock.textContent = `${DAYS[Math.floor(m / 1440) % 7]} ${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")} · paused`;
      const person = model.byId.get(current), npc = v.world.npc(current);
      out.who.textContent = `${person?.label} · ${person?.avatar} · script ${npc?.script ?? "—"}`;
      out.profile.textContent = profileText(current);
      const books = board.entries().filter(e => e.enabled !== false && e.developers.some(d => d.id === current))
        .map(e => { const d = e.developers.find(x => x.id === current), id = e.manifest.id;
          return d.priority != null ? `${id} (priority ${d.priority})` : id; });
      out.books.textContent = books.join(", ") || "none · runs its script only";
      const st = board.status(current);
      if (!st) { out.doing.textContent = npc?.script === "reviewer" ? "scripted: walks to open PRs and approves green ones" : "—"; out.next.textContent = "—"; return; }
      const job = st.doing;
      out.doing.textContent = [st.paused, job ? `${job.action} ${ref(job.target)} (${job.phase})` : "idle",
        ...st.sessions.map(s => `agent session ${ref(s.target)}: ${s.phase}`)].filter(Boolean).join(" · ");
      out.next.textContent = st.todo.length ? st.todo.slice(0, 3).map(j => `${j.action} ${ref(j.target)}`).join(", ") : st.reason || "nothing eligible";
    });
    const advance = game => t.run((v, w) => { w.RepoTown.advanceTime("town", { game }); return read(); });
    const start = () => t.run((v, w) => {
      if (!w.__devCastStarted) { w.__devCastStarted = true; w.RepoTown.advanceTime("town", { game: START }); }
      return read();
    });

    const cast = inventory(t, [
      { name: "Ada · coder", glyph: "◆", text: "town.code · ui 90, buddy of Bo", id: "dev01" },
      { name: "Bo · reviewer", glyph: "◆", text: "town.review at priority 12", id: "dev02" },
      { name: "Cy · supervisor", glyph: "◆", text: "town.delegate · 3 agent sessions", id: "dev03" },
      { name: "Dee · triager", glyph: "◆", text: "town.triage · ci 90, no sessions", id: "dev04" },
      { name: "Eli · fixer", glyph: "◆", text: "town.repair + town.review", id: "dev05" },
      { name: "Fay · security", glyph: "◆", text: "custom team.security playbook", id: "dev06" },
      { name: "Gus · scripted", glyph: "●", text: "reviewer script, no playbook", id: "dev07" },
    ], { cols: 2, action: (v, id) => {
      current = id; v.select(id); v.focus(id);
      v.inspect(id);
      return read();
    } });

    const starter = (id, p) => h("span", { class: "s-dc-starter" }, h("code", {}, id), ` · ${p}`);
    const verbs = table(["verb", "target → result", "starter", "pay"], [
      ["code", "open issue → own PR", starter("town.code", 7), "5"],
      ["review", "PR → approve or request changes", starter("town.review", 5), "2, +1 after 12 h"],
      ["repair", "finding, change request, conflict → new head", starter("town.repair", 7), "4"],
      ["delegate", "open issue → Copilot session, verified PR", starter("town.delegate", 7), "0"],
      ["investigate", "red PR → investigated, inconclusive, blocked", starter("town.triage", 10), "0"],
    ]);
    const attrs = table(["field", "range · default", "changes"], [
      ["skills", "domain → 0–100", "who is eligible, how good"],
      ["affinity", "−100…100", "willingness, not skill"],
      ["team · buddies", "ids", "+2 teammate, +4 buddy review"],
      ["sessionLimit", "0–8 · 2", "agent sessions to supervise"],
      ["proficiency", "learning…experienced", "brief, steer, verify time"],
      ["riskAversion", "0–10 · 1", "penalty on big, conflicted PRs"],
      ["minimumScore", "−100…100 · 0", "below it: stay idle"],
      ["switchCost", "0–100 · 0", "penalty for delegating while busy"],
    ]);

    const panes = {
      cast: h("div", { class: "s-dc-pane", id: "s-dc-cast", role: "tabpanel", "aria-label": "Cast" },
        cast,
        live,
        h("div", { class: "s-dc-row", role: "group", "aria-label": "Advance the town clock" },
          button("+1 hour", null, { "aria-label": "Advance the town by one simulated hour", onclick: () => advance(20 / 24) }),
          button("+4 hours", null, { "aria-label": "Advance the town by four simulated hours", onclick: () => advance(80 / 24) }),
          clock)),
      verbs: h("div", { class: "s-dc-pane", id: "s-dc-verbs", role: "tabpanel", "aria-label": "Verbs", hidden: "" },
        verbs,
        h("p", { class: "s-dc-note" }, "Starter · base priority; pay in coins. Reviews wait for required checks to pass. A rule picks one ", h("b", {}, "verb"), " and a ", h("b", {}, "query"),
          " of targets (", h("code", {}, "domain"), ", ", h("code", {}, "priority"), ", ", h("code", {}, "checks"), ", debt), with an optional ",
          h("code", {}, "when"), " metric and a cooldown. Code and delegate also pick a ", h("code", {}, "strategy"), ": standard, rapid or refactor."),
        h("p", { class: "s-dc-note" }, h("b", {}, "Phases"), " preparing → traveling → working → validating; delegation runs brief → autonomous (→ redirect) → ci → verify.")),
      attrs: h("div", { class: "s-dc-pane", id: "s-dc-attrs", role: "tabpanel", "aria-label": "Resident fields", hidden: "" },
        attrs,
        h("p", { class: "s-dc-note" }, "Set per resident under ", h("code", {}, "game.simulation.developers"), ". People bring ",
          h("code", {}, "avatar"), " (Mona or Ducky), ", h("code", {}, "label"), " and a ", h("code", {}, "script"),
          ": patrol, wander, idle, reviewer, greeter, developer or guide. Omit ",
          h("code", {}, "skills"), " for stable 60–95 in every domain; in a map, a missing domain is ineligible. Agents wear their engine and never hold playbooks.")),
    };
    const order = ["cast", "verbs", "attrs"], labels = { cast: "Cast", verbs: "Verbs", attrs: "Resident fields" };
    let pane = 0;
    const tabBtns = order.map((key, i) => button(labels[key], null, { "aria-pressed": String(!i), "aria-controls": `s-dc-${key}`,
      "aria-label": `Show ${labels[key].toLowerCase()}`, onclick: () => show(i) }));
    function show(i) {
      pane = i;
      order.forEach((key, j) => { panes[key].hidden = j !== i; tabBtns[j].setAttribute("aria-pressed", String(j === i)); });
    }

    const sl = slide({
      group: "developers",
      kicker: "Programming the developers · the cast",
      title: "Each resident is a profile plus the playbooks it holds",
      lede: "The scenario sets skills, team and attention. Developers here use five playbook verbs.",
      layout: "narrow",
      side: [
        tags("implemented", "simulated"),
        h("div", { class: "s-dc-tabs", role: "group", "aria-label": "Slide sections" }, ...tabBtns),
        panes.cast, panes.verbs, panes.attrs,
      ],
      towns: [t],
      enter: () => {
        show(0); current = "dev01";
        start().then(() => t.run(v => { v.select("dev01"); v.fitEntities(config.data.people.map(p => p.id)); return read(); }));
        poll = setInterval(() => t.win()?.town?.viewer && start(), 1000);
      },
      leave: () => { clearInterval(poll); poll = 0; },
      notes: "Synthetic town demo/cast, clock paused at Monday 11:00 after two simulated hours. Six residents carry different scenario profiles from game.simulation.developers and are bound to different playbooks: Ada codes, Bo reviews at a personal priority of 12, Cy delegates issues to Copilot and can supervise three sessions, Dee investigates failing pull requests, Eli repairs and reviews, and Fay holds a custom team.security playbook that codes only security issues with the refactor strategy. Gus runs the scripted reviewer instead of a playbook. Selecting a card opens that resident's inspector; the readout combines the scenario profile with the live board status. The Verbs and Resident fields tabs list this example's five developer actions with their starters and pay, and the profile fields with ranges and defaults. All work and outcomes are simulated.",
      extra: {
        onNext: () => { if (pane >= order.length - 1) return false; show(pane + 1); return true; },
        onPrev: () => { if (pane <= 0) return false; show(pane - 1); return true; },
        stepNav: true,
      },
    });
    sl.el.classList.add("s-dev-cast");
    return sl;
  },
});
