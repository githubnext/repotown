window.CracktroDeck.slide({
  id: "world-people",
  css: `
    .s-world-people .rt-side { gap: 12px; }
    .s-world-people .rt-cards { gap: 6px; overflow: visible; }
    .s-world-people .rt-card { padding: 6px 10px; gap: 0 8px; grid-template-columns: auto 1fr; align-content: start; }
    .s-world-people .rt-card .rt-glyph { grid-row: span 2; font: 700 19px/1.3 var(--mono); }
    .s-world-people .rt-card b { font-size: 20px; line-height: 1.2; }
    .s-world-people .rt-card small { font-size: 18px; line-height: 1.25; }
    .s-world-people .s-wp-live { margin: 0; padding: 10px 14px; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel);
      display: grid; grid-template-columns: max-content 1fr; gap: 2px 14px; font-size: 19px; line-height: 1.3; min-height: 7.2em; align-content: start; }
    .s-world-people .s-wp-live dt { color: var(--rt-muted); font: 600 18px/1.4 var(--mono); }
    .s-world-people .s-wp-live dd { margin: 0; color: var(--rt-fg); font-family: var(--mono); overflow-wrap: anywhere; }
    .s-world-people .s-wp-label { margin: 0; color: var(--rt-muted); font: 600 18px/1.2 var(--mono); letter-spacing: .06em; text-transform: uppercase; }
    .s-world-people .s-wp-kinds { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font-size: 19px; line-height: 1.3; color: var(--rt-muted); }
    .s-world-people .s-wp-kinds b { color: var(--rt-fg); }
    .s-world-people .s-wp-kinds code { font: 18px var(--mono); color: var(--rt-fg); }
  `,
  build: (k) => {
    const { h, town, slide, tags, tag, inventory } = k;
    const domain = d => ({ domain: d });
    const config = {
      data: {
        name: "demo/people",
        branch: { name: "main", status: "success" },
        issues: [
          { id: "i1", number: 1, title: "Search ignores accents", state: "open", labels: ["bug"], work: domain("ui") },
          { id: "i2", number: 2, title: "Add a dark theme", state: "open", labels: ["enhancement"], work: domain("ui") },
          { id: "i3", number: 3, title: "Docs: explain the config file", state: "open", assignee: "copilot", labels: ["documentation"], work: domain("ui") },
          { id: "i4", number: 4, title: "Remember the last search", state: "open", labels: ["enhancement"], work: domain("ui") },
        ],
        pulls: [
          { id: "p1", number: 11, title: "Cache search results", state: "open", checks: "success", review: "pending", author: "mona", size: 60,
            work: { domain: "ui", authorId: "dev03", head: "h1", regions: ["cache"] } },
          { id: "p2", number: 12, title: "Rewrite the tokenizer", state: "open", checks: "failure", review: "pending", author: "ducky", size: 140,
            work: { domain: "ui", head: "h2", regions: ["tokenizer"] } },
          { id: "p3", number: 13, title: "Fuzzy matching spike", state: "draft", checks: "pending", author: "claude", size: 80,
            work: { domain: "ui", head: "h3", regions: ["fuzzy"] } },
          { id: "p4", number: 14, title: "Keyboard shortcut for search", state: "open", checks: "success", review: "pending", author: "copilot", size: 40,
            work: { domain: "ui", sponsor: "dev04", head: "h4", regions: ["keys"] } },
        ],
        people: [
          { id: "dev01", avatar: "mona", label: "Ada", script: "reviewer" },
          { id: "dev02", avatar: "ducky", visits: ["i1", "p2"] },
          { id: "dev03", avatar: "mona", label: "Cy", script: "idle" },
          { id: "dev04", avatar: "ducky", label: "Dee", script: "idle" },
          { id: "ag1", avatar: "copilot", visits: ["i3"], script: "agent" },
          { id: "ag2", avatar: "claude", visits: ["p3"], script: "agent" },
        ],
      },
      game: { game: "town", seed: "world-people", simulation: {
        developers: { dev03: { team: "search", buddies: ["dev04"] }, dev04: { team: "search", buddies: ["dev03"] } } } },
      playbooks: [
        { manifest: "town.code", developers: ["dev03"] },
        { manifest: "town.review", developers: ["dev03", "dev04"] },
      ],
      view: { sound: false, editor: false },
    };
    const t = town({ title: "demo/people", config,
      hint: "Pick a card to follow someone live. Hover over or select a working resident to see the action and target." });

    let current = "dev01", poll = 0;
    const out = { name: h("dd", {}, "…"), state: h("dd", {}, "…"), says: h("dd", {}, "…"), work: h("dd", {}, "…"), clock: h("dd", {}, "…") };
    const live = h("dl", { class: "s-wp-live", "aria-live": "polite", "aria-label": "Live activity of the selected inhabitant" },
      ...[["who", "name"], ["now", "state"], ["says", "says"], ["playbook", "work"], ["clock", "clock"]]
        .flatMap(([label, key]) => [h("dt", {}, label), out[key]]));
    const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const read = () => t.run((v, w) => {
      const q = w.RepoTown.query, model = v.model;
      const name = id => { const e = id && model.byId.get(id); return !e ? id : e.kind === "hall" ? "Town Hall" : e.ref || (e.label.length > 26 ? `${e.label.slice(0, 25)}…` : e.label); };
      let n;
      try { n = q("town", { what: "npc", ref: current }); } catch { out.state.textContent = "left the town"; return; }
      const person = model.byId.get(current);
      out.name.textContent = `${n.label} · ${person?.avatar ?? n.avatar} · script ${n.script || "—"}`;
      out.state.textContent = n.error ? `error: ${n.error}` : n.walking ? `walking → ${name(n.target)}`
        : n.seated ? `seated on ${name(n.seated)}` : `standing at ${name(n.lot) || "the plaza"}`;
      out.says.textContent = n.speech ? `“${n.speech}”` : "—";
      const pb = n.playbook;
      out.work.textContent = !pb ? "none (script only)"
        : [pb.paused, pb.doing ? `${pb.doing.action} ${name(pb.doing.target)} (${pb.doing.phase})` : "idle", !pb.doing && pb.todo?.length ? `next ${pb.todo[0]}` : ""]
          .filter(Boolean).join(" · ");
      const now = q("town", "state").playbooks?.now, m = Math.floor((now ?? 0) / 60);
      out.clock.textContent = now == null ? "—" :
        `${DAYS[Math.floor(m / 1440) % 7]} ${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")} · shifts Mon–Fri 09–17`;
    });

    const cards = inventory(t, [
      { name: "Ada · scripted reviewer", glyph: "●", text: "Mona · walks to open PRs, approves green", id: "dev01" },
      { name: "Contributor · patrol", glyph: "●", text: "Ducky, unnamed · loops #1 and #12", id: "dev02" },
      { name: "Cy · playbook coder", glyph: "◆", text: "Mona · codes, reviews; wrote #11", id: "dev03" },
      { name: "Dee · playbook reviewer", glyph: "◆", text: "Ducky · reviews; Cy's buddy", id: "dev04" },
      { name: "Copilot agent · seated", glyph: "▲", text: "engine avatar · sits on issue #3", id: "ag1" },
      { name: "Claude agent · standing", glyph: "▲", text: "stands by its draft PR #13", id: "ag2" },
    ], { cols: 2, action: (v, id) => { current = id; v.select(id); v.focus(id); return read(); } });

    const sl = slide({
      group: "world",
      kicker: "The world of RepoTown · people",
      title: "Every inhabitant is a script or a playbook you can watch live",
      lede: "At rest: a clock for idle or paused, an action icon for work. Only parcel and error badges travel with residents.",
      layout: "narrow",
      side: [
        tags("implemented", "simulated"),
        cards,
        h("p", { class: "s-wp-label" }, "Live readout · RepoTown.query npc"),
        live,
        h("ul", { class: "s-wp-kinds", "aria-label": "Inhabitant kinds" },
          h("li", {}, h("b", {}, "Playbook phases"), " preparing → traveling → working → validating, or paused: off shift, in a meeting."),
          h("li", {}, h("b", {}, "Also"), " ", h("code", {}, "coder"), " agents summoned by assigning an engine; room players ", tag("live"))),
      ],
      towns: [t],
      clearCard: () => { current = "dev01"; read(); },
      enter: () => {
        current = "dev01";
        t.run(v => { v.select("dev01"); return read(); });
        poll = setInterval(() => { if (t.win()?.town?.viewer) read(); }, 600);
      },
      leave: () => { clearInterval(poll); poll = 0; },
      notes: "Synthetic town demo/people isolates six inhabitants. Ada (Mona avatar) runs the built-in reviewer script and walks to open pull requests. An unlabeled Ducky gets the default Contributor name and patrols its visits. Cy and Dee are residents bound to the town.code and town.review starter playbooks, teammates and buddies, so the readout shows playbook phases and off-shift or stand-up pauses. A Copilot coding agent sits on its assigned issue and a Claude agent stands by its draft pull request. Residents walk without destination announcements or routine activity hints. Once they stop, hover over or select a worker to see the action and target. Alt-click a resident for playbook activity. The readout polls RepoTown.query for the selected person while the slide is shown. All activity is simulated.",
    });
    sl.el.classList.add("s-world-people");
    return sl;
  },
});
