window.CracktroDeck.slide({
  id: "dev-rules",
  css: `
    .rt.rt-narrow.s-dev-rules .rt-body { grid-template-columns: 1000px 1fr; gap: 28px; }
    .s-dev-rules .rt-side { gap: 10px; }
    .s-dev-rules .s-dr-stage { grid-template-rows: minmax(0, 1fr) auto; gap: 12px; }
    .s-dev-rules .s-dr-h { margin: 0; color: var(--rt-muted); font: 600 18px/1.3 var(--mono); }
    .s-dev-rules .s-dr-row { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }
    .s-dev-rules fieldset { margin: 0; padding: 6px 12px 10px; border: 2px solid var(--rt-line); border-radius: 12px; display: grid; gap: 6px 14px; }
    .s-dev-rules fieldset.m { grid-template-columns: repeat(4, 1fr); }
    .s-dev-rules fieldset.c { grid-template-columns: auto auto; justify-content: start; gap: 6px 28px; }
    .s-dev-rules fieldset.c label:not(.ck) { display: flex; gap: 10px; align-items: center; }
    .s-dev-rules legend { padding: 0 6px; color: var(--rt-fg); font: 600 18px/1.2 var(--mono); }
    .s-dev-rules label { display: grid; gap: 2px; color: var(--rt-muted); font: 500 18px/1.2 var(--mono); }
    .s-dev-rules label.ck { display: flex; gap: 8px; align-items: center; color: var(--rt-fg); }
    .s-dev-rules select { padding: 4px 6px; border: 2px solid var(--rt-line); border-radius: 8px; background: var(--rt-panel-2); color: var(--rt-fg); font: 500 18px/1.2 var(--mono); }
    .s-dev-rules select:focus-visible, .s-dev-rules input:focus-visible { outline: 3px solid var(--rt-blue); outline-offset: 2px; }
    .s-dev-rules input[type=checkbox] { width: 22px; height: 22px; accent-color: var(--rt-blue); }
    .s-dev-rules table { width: 100%; border-collapse: collapse; font: 400 18px/1.25 var(--sans); color: var(--rt-fg); }
    .s-dev-rules th { text-align: left; color: var(--rt-muted); font: 600 18px/1.2 var(--mono); padding: 2px 8px; border-bottom: 2px solid var(--rt-line); }
    .s-dev-rules td { padding: 3px 8px; border-bottom: 1px solid var(--rt-line); vertical-align: top; }
    .s-dev-rules td button { padding: 0; border: 0; background: none; color: var(--rt-fg); font: inherit; text-align: left; cursor: pointer; text-decoration: underline dotted; }
    .s-dev-rules td button:focus-visible { outline: 3px solid var(--rt-blue); outline-offset: 2px; }
    .s-dev-rules td.m { color: var(--rt-muted); font-family: var(--mono); white-space: nowrap; }
    .s-dev-rules td.v { font-family: var(--mono); }
    .s-dev-rules .ok { color: var(--rt-green); } .s-dev-rules .no { color: var(--rt-orange); } .s-dev-rules .out { color: var(--rt-muted); }
    .s-dev-rules .ch { color: var(--rt-yellow); font-weight: 700; }
    .s-dev-rules .s-dr-log { margin: 0; color: var(--rt-fg); font: 500 18px/1.3 var(--mono); flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .s-dev-rules .s-dr-diff { margin: 0; padding: 8px 12px; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel-2);
      font: 400 18px/1.35 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; color: var(--rt-muted); max-height: 330px; overflow: auto; }
    .s-dev-rules .s-dr-diff .add, .s-dev-rules .s-dr-diff ins { color: var(--rt-green); } .s-dev-rules .s-dr-diff ins { text-decoration: underline 2px; }
    .s-dev-rules .s-dr-diff .del, .s-dev-rules .s-dr-diff del { color: var(--rt-red); text-decoration: line-through 2px; }
    .s-dev-rules .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    .s-dev-rules .s-dr-gram { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 0; padding: 8px 12px;
      border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); font: 400 18px/1.3 var(--sans); color: var(--rt-fg); }
    .s-dev-rules .s-dr-gram dt { color: var(--rt-muted); font: 600 18px/1.3 var(--mono); white-space: nowrap; }
    .s-dev-rules .s-dr-gram dd { margin: 0; }
    .s-dev-rules .s-dr-gram code { font: 500 18px/1.2 var(--mono); color: var(--rt-fg); }
    .s-dev-rules .s-dr-gram .rt-tag { vertical-align: middle; font-size: 18px; padding: 0 8px; }
  `,
  build: (k) => {
    const { h, town, slide, tags, tag, button } = k;

    const SEED = "dev-rules";
    const issues = [
      { id: "i1", number: 1, title: "Stop logging session tokens", state: "open", work: { domain: "api", priority: "security" } },
      { id: "i2", number: 2, title: "Add a dark theme", state: "open", work: { domain: "ui", priority: "ux" } },
      { id: "i3", number: 3, title: "Speed up the orders query", state: "open", work: { domain: "db" } },
      { id: "i4", number: 4, title: "Fix date picker focus", state: "open", assignee: "mona", work: { domain: "ui" } },
      { id: "i5", number: 5, title: "Validate webhook payloads", state: "open", work: { domain: "api", priority: "security" } },
      { id: "i6", number: 6, title: "Rotate deploy keys", state: "open", work: { domain: "ops", priority: "security" } },
    ];
    const data = {
      name: "demo/rules",
      branch: { name: "main", status: "success" },
      issues,
      pulls: [{ id: "p1", number: 11, title: "Validate webhook payloads", state: "open", checks: "pending", review: "pending",
        author: "copilot", closes: "i5", size: 80, work: { domain: "api", head: "h1" } }],
      people: [
        { id: "ducky", avatar: "ducky", label: "Ducky", script: "idle" },
        { id: "mona", avatar: "mona", label: "Mona", script: "idle" },
      ],
    };
    const BASE = { domain: "", priority: "", action: "code", gate: "", sessionLimit: 2, db: false };
    const state = { ...BASE };

    function manifest(st) {
      const query = { kind: "issue", state: "open", ...(st.domain && { domain: st.domain }), ...(st.priority && { priority: st.priority }) };
      return { version: 1, id: "team.pick", contributes: [
        { id: "open", point: "simulation.queries", query },
        ...(st.gate ? [
          { id: "sec", point: "simulation.queries", query: { from: "open", priority: "security" } },
          { id: "share", point: "simulation.metrics", metric: { ratioOfCounts: ["sec", "open"] } },
        ] : []),
        { id: "pick", point: "simulation.rules", rule: {
          ...(st.gate && { when: { metric: "share", abovePercent: Number(st.gate) } }),
          action: { id: st.action, targets: "open" }, priority: 7, cooldownMinutes: 0 } },
      ] };
    }
    function config() {
      return {
        data,
        game: { game: "town", seed: SEED, simulation: { meetings: [], developers: {
          ducky: { skills: { ui: 85, api: 80, ...(state.db && { db: 70 }) }, team: "web", sessionLimit: state.sessionLimit },
          mona: { skills: { ui: 80, db: 85 }, team: "web" },
        } } },
        playbooks: [{ manifest: manifest(state), developers: ["ducky"] }],
        view: { sound: false, minimap: false, motion: false },
      };
    }

    const t = town({ title: "demo/rules", flags: ["cityTime"], config: config(),
      hint: `Seed "${SEED}". Each control rebuilds the team.pick manifest, reloads the town paused at Monday 09:00 and reads board.status("ducky").` });

    // Manifest diff: one line per contribution, keyed by contribution id.
    const lines = st => manifest(st).contributes.map(c => [c.id, JSON.stringify(c)]);
    const diffEl = h("pre", { class: "s-dr-diff", tabindex: "0", "aria-label": "Manifest diff against the starting playbook" });
    function diff() {
      const before = new Map(lines(BASE)), after = lines(state), afterIds = new Set(after.map(([id]) => id));
      const out = [h("span", { class: "s-dr-h" }, "config.playbooks[0].manifest, before → after\n"), h("span", {}, `{ "version": 1, "id": "team.pick", "contributes": [\n`)];
      let changes = 0;
      const row = (cls, mark, text) => out.push(h("span", { class: cls }, `${mark} ${text}\n`));
      for (const [id, text] of before) if (!afterIds.has(id)) { row("del", "-", text); changes++; }
      for (const [id, text] of after) {
        const old = before.get(id);
        if (old === text) row("", " ", changes || after.some(([i2, x]) => before.get(i2) !== x) ? `{"id":"${id}", …}` : text);
        else if (!old) { row("add", "+", text); changes++; }
        else {
          // Inline word diff: common prefix and suffix, then the removed and inserted middles.
          let a = 0, b = 0;
          while (a < old.length && old[a] === text[a]) a++;
          while (b < old.length - a && b < text.length - a && old.at(-1 - b) === text.at(-1 - b)) b++;
          if (old.length - a - b > 0) {
            while (a > 0 && /[\w.-]/.test(text[a - 1])) a--;
            while (b > 0 && /[\w.-]/.test(text.at(-b))) b--;
          }
          out.push(h("span", {}, "~ ", text.slice(0, a), h("del", {}, old.slice(a, old.length - b)), h("ins", {}, text.slice(a, text.length - b)), text.slice(text.length - b), "\n"));
          changes++;
        }
      }
      out.push(h("span", {}, "]}"));
      const scen = [state.sessionLimit !== BASE.sessionLimit && `sessionLimit ${BASE.sessionLimit} → ${state.sessionLimit}`, state.db && "skills.db + 70"].filter(Boolean);
      if (scen.length) out.push(h("span", { class: "add" }, `\nscenario (not in the manifest): ${scen.join(", ")}`));
      diffEl.replaceChildren(...out);
      diffEl.setAttribute("aria-label", changes ? `Manifest diff: ${changes} changed contribution${changes > 1 ? "s" : ""}; plus lines were added, tilde lines changed with struck-out old text and underlined new text` :
        "Manifest diff: unchanged from the starting playbook");
    }

    const logEl = h("p", { class: "s-dr-log", role: "status" }, "Loading…");
    const log = text => { logEl.textContent = text; };
    const sel = (key, text, options) => {
      const s = h("select", { "aria-label": text }, ...options.map(([v, l]) => h("option", { value: v }, l)));
      s.value = String(state[key]);
      s.addEventListener("change", () => { state[key] = key === "sessionLimit" ? Number(s.value) : s.value; schedule(); });
      return h("label", {}, text, s);
    };
    const db = h("input", { type: "checkbox" });
    db.addEventListener("change", () => { state.db = db.checked; schedule(); });
    const controls = [
      h("fieldset", { class: "m" }, h("legend", {}, "Manifest: team.pick"),
        sel("domain", "query.domain", [["", "any"], ["ui", "ui"], ["api", "api"], ["db", "db"], ["ops", "ops"]]),
        sel("priority", "query.priority", [["", "any"], ["security", "security"], ["maintenance", "maintenance"], ["ux", "ux"]]),
        sel("action", "rule.action.id", [["code", "code"], ["delegate", "delegate"]]),
        sel("gate", "rule.when", [["", "off"], ["25", "security share > 25%"], ["50", "security share > 50%"]])),
      h("fieldset", { class: "c" }, h("legend", {}, "Scenario: game.simulation.developers.ducky"),
        sel("sessionLimit", "sessionLimit (agent sessions)", [["0", "0"], ["1", "1"], ["2", "2 (default)"]]),
        h("label", { class: "ck" }, db, "skills.db: 70 (qualify for db)")),
    ];

    let timer = 0;
    function schedule() {
      clearTimeout(timer);
      diff();
      log("Rebuilding config and reloading…");
      timer = setTimeout(() => { t.setVariant({ config: config() }); read(); }, 400);
    }

    const tbody = h("tbody");
    const table = h("table", { "aria-label": "Which issues Ducky's playbook can act on, with the engine's reasons" },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Issue"), h("th", { scope: "col" }, "work"), h("th", { scope: "col" }, "Engine verdict for Ducky (◆ changed)"))), tbody);
    let last = null;
    function render(st) {
      const prev = last;
      last = {};
      const offers = new Map((st?.todo ?? []).map((o, i) => [o.target, [o, i]]));
      const refused = new Map((st?.rejected ?? []).filter(r => r.target).map(r => [r.target, r.reason]));
      const gate = (st?.rejected ?? []).find(r => !r.target)?.reason;
      const fmt = n => (Math.round(n * 10) / 10).toString();
      tbody.replaceChildren(...issues.map(i => {
        let cls, text;
        if (st?.doing?.target === i.id) [cls, text] = ["ok", `✓ doing: ${st.doing.action} (${st.doing.phase})`];
        else if (offers.has(i.id)) {
          const [o, n] = offers.get(i.id);
          [cls, text] = ["ok", `✓ eligible · offer ${n + 1} · ${o.action} · score ${fmt(o.score)}`];
        } else if (refused.has(i.id)) [cls, text] = ["no", `✗ ${refused.get(i.id)}`];
        else if (gate) [cls, text] = ["out", `– gated: ${gate}`];
        else [cls, text] = ["out", "– not a target: query open filters it out"];
        last[i.id] = text;
        const changed = prev && prev[i.id] !== text;
        return h("tr", {},
          h("td", {}, h("button", { type: "button", "aria-label": `Show issue #${i.number} ${i.title} in the town`,
            onclick: () => t.run(v => { v.select(i.id); v.focus(i.id); }) }, `#${i.number} ${i.title}`)),
          h("td", { class: "m" }, `${i.work.domain} · ${i.work.priority ?? "maintenance"}`),
          h("td", { class: `v ${cls}` }, text, changed ? h("span", { class: "ch", title: "changed by the last edit" }, " ◆", h("span", { class: "sr" }, " changed")) : null));
      }));
      return gate;
    }
    function read() {
      return t.run((v, w) => {
        const err = w.RepoTown.query("town", "errors");
        const st = v.world.playbooks.status("ducky");
        const gate = render(st);
        const pick = st?.todo?.[0];
        log(st?.doing ? `Ducky is doing: ${st.doing.action} ${st.doing.target}` :
          pick && !st.reason ? `board.status("ducky") → would ${pick.action} ${pick.target} first` :
          `board.status("ducky").reason → ${st?.reason ?? gate ?? (Array.isArray(err) && err.length ? JSON.stringify(err[0]) : "no status")}`);
        v.select("ducky");
      });
    }
    const claim = () => t.run((v, w) => { w.RepoTown.advanceTime("town", { game: 1 }); }).then(read);

    const grammar = h("dl", { class: "s-dr-gram", "aria-label": "Rule grammar inventory" },
      h("dt", {}, "query"), h("dd", {}, h("code", {}, "kind | from"), ", ", h("code", {}, "state: open"), ", ", h("code", {}, "domain"),
        " (8), ", h("code", {}, "priority"), ", PR ", h("code", {}, "checks"), ", ", h("code", {}, "minDebt"), ", ", h("code", {}, "minForecast")),
      h("dt", {}, "metric"), h("dd", {}, h("code", {}, "ratioOfCounts: [subset, set]"), " feeds a rule's ", h("code", {}, "when")),
      h("dt", {}, "rule"), h("dd", {}, h("code", {}, "when {metric, abovePercent}"), ", ", h("code", {}, "action {id, targets, strategy}"), ", ",
        h("code", {}, "priority"), ", ", h("code", {}, "cooldownMinutes"), ", ", h("code", {}, "model")),
      h("dt", {}, "scenario"), h("dd", {}, h("code", {}, "skills"), " = qualification, ", h("code", {}, "sessionLimit"), " 0–8, ",
        h("code", {}, "minimumScore"), ", team, buddies"),
      h("dt", {}, "engine"), h("dd", {}, "one claim per issue or PR seat, one foreground task, weekdays 09:00–17:00, no self-review"),
      h("dt", {}, "missing"), h("dd", {}, "label filter, per-resident schedule, per-rule WIP cap ", tag("gap")));

    const stage = h("div", { class: "rt-stage s-dr-stage" }, t.el, diffEl);
    diff();
    render(null);

    const sl = slide({
      group: "developers",
      kicker: "Programming the developers · rules and eligibility",
      title: "A playbook's queries decide what a resident may take; the engine says why it won't",
      lede: "Edit Ducky's playbook; the same-seed town shows the engine's verdict on every issue.",
      layout: "narrow",
      side: [
        ...controls,
        table,
        h("div", { class: "s-dr-row" }, button("Let Ducky claim (+1 h)", "play",
          { "aria-label": "Advance the town one simulated hour so Ducky claims its first eligible issue", onclick: claim }), logEl, tags("implemented", "simulated")),
        grammar,
      ],
      towns: [t],
      stateButtons: () => tbody.querySelectorAll("button"),
      restoreOverview: () => t.run(v => { v.select("ducky"); v.focus("ducky"); }),
      stage,
      enter: () => { last = null; read(); },
      leave: () => { clearTimeout(timer); },
      notes: "Synthetic town demo/rules with seed dev-rules and a paused clock at Monday 09:00. Ducky, skilled in ui and api, holds one custom playbook, team.pick: a query of open issues and a rule that codes them. Six issues test the rules: a security API fix, a UX dark theme, a database query Ducky is not qualified for, a UI fix already assigned to Mona, an API fix that already has a pull request, and an ops key rotation. The controls edit the manifest, adding a domain or priority filter to the query, switching the action between code and delegate, or adding a when gate on the share of security issues, and two scenario settings: Ducky's agent session limit and a database skill. Each change rebuilds the URL configuration, reloads with the same seed and reads board.status for Ducky. Issues filtered out by the query are not targets at all; targets the engine refuses carry its own reason, such as Not qualified for db, Already assigned, Already has a pull request or Session limit reached; a when gate reports, for example, 50% is not above 50% (3/6). The diff shows exactly which contribution lines changed. Labels, per-resident schedules and per-rule work-in-progress caps cannot be expressed in a playbook today. All outcomes are simulated.",
    });
    sl.el.classList.add("s-dev-rules");
    return sl;
  },
});
