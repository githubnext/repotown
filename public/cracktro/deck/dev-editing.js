window.CracktroDeck.slide({
  id: "dev-editing",
  css: `
    .rt.s-dev-editing .rt-body { grid-template-columns: 760px 1fr; gap: 28px; }
    .s-dev-editing .rt-side { gap: 6px; }
    .s-dev-editing .s-de-steps { display: grid; grid-template-columns: auto 1fr; gap: 2px 12px; margin: 0; padding: 0; list-style: none; align-items: center; }
    .s-dev-editing .s-de-steps li { display: contents; }
    .s-dev-editing .s-de-steps .rt-btn { font-size: 18px; min-height: 38px; padding-block: 3px; justify-content: flex-start; white-space: nowrap; }
    .s-dev-editing .s-de-steps span { color: var(--rt-muted); font: 400 18px/1.25 var(--sans); }
    .s-dev-editing .s-de-steps b { color: var(--rt-fg); font-weight: 600; }
    .s-dev-editing .s-de-box { display: grid; gap: 6px; margin: 0; padding: 4px 12px; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); }
    .s-dev-editing .s-de-box h3 { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; margin: 0; font: 600 18px/1.25 var(--mono); color: var(--rt-fg); }
    .s-dev-editing .s-de-row { display: flex; flex-wrap: wrap; gap: 8px 10px; align-items: center; }
    .s-dev-editing .s-de-row .rt-btn { font-size: 18px; }
    .s-dev-editing select { padding: 4px 6px; border: 2px solid var(--rt-line); border-radius: 8px; background: var(--rt-panel-2); color: var(--rt-fg); font: 500 18px/1.2 var(--mono); }
    .s-dev-editing select:focus-visible { outline: 3px solid var(--rt-blue); outline-offset: 2px; }
    .s-dev-editing .s-de-out { margin: 0; font: 400 18px/1.3 var(--mono); color: var(--rt-fg); white-space: pre-wrap; overflow-wrap: anywhere; min-height: 2.6em; }
    .s-dev-editing .s-de-box .s-de-out { min-height: 1.3em; }
    .s-dev-editing .s-de-out .no { color: var(--rt-orange); } .s-dev-editing .s-de-out .ok { color: var(--rt-green); }
    .s-dev-editing .s-de-mirror { display: grid; grid-template-columns: 7.2em 1fr; gap: 2px 10px; margin: 0; font: 400 18px/1.3 var(--mono); }
    .s-dev-editing .s-de-mirror dt { color: var(--rt-muted); }
    .s-dev-editing .s-de-mirror dd { margin: 0; color: var(--rt-fg); overflow-wrap: anywhere; }
    .s-dev-editing .s-de-mirror .no { color: var(--rt-orange); }
    .s-dev-editing .s-de-take { margin: 0; color: var(--rt-fg); font: 500 19px/1.3 var(--sans); }
  `,
  build: (k) => {
    const { h, town, slide, tag, tags, button } = k;

    const data = {
      name: "demo/editing",
      branch: { name: "main", status: "success" },
      issues: [
        { id: "i1", number: 1, title: "Document the export command", state: "open", work: { domain: "ui" } },
        { id: "i2", number: 2, title: "Speed up the orders query", state: "open", work: { domain: "db" } },
      ],
      pulls: [
        { id: "p1", number: 11, title: "Fix login timeout", state: "open", author: "copilot", checks: "failure", work: { domain: "api" } },
        { id: "p2", number: 12, title: "Retry flaky uploads", state: "open", author: "copilot", checks: "failure", work: { domain: "api" } },
        { id: "p3", number: 13, title: "Cache search results", state: "open", author: "copilot", checks: "success", work: { domain: "api" } },
        { id: "p4", number: 14, title: "Raise header contrast", state: "open", author: "copilot", checks: "success", work: { domain: "ui" } },
        { id: "p5", number: 15, title: "Tidy the settings page", state: "open", author: "copilot", checks: "success", work: { domain: "ui" } },
      ],
      people: [
        { id: "ducky", avatar: "ducky", label: "Ducky", script: "idle" },
        { id: "mona", avatar: "mona", label: "Mona", script: "idle" },
      ],
    };
    const simulation = { meetings: [], developers: { ducky: { skills: { ui: 85, api: 80 } }, mona: { skills: { api: 85, db: 80 } } } };
    const editable = { data, game: { game: "town", seed: "dev-editing", simulation }, view: { motion: false, sound: false, minimap: false } };
    const locked = { ...editable, game: { ...editable.game, features: { npcEditor: false } } };

    const t = town({ title: "demo/editing", flags: ["cityTime"],
      variants: [{ label: "Editable", config: editable, flags: ["cityTime"] },
        { label: "Locked · npcEditor off", config: locked, flags: ["cityTime"] }],
      hint: "Clock paused, no playbook assigned. Buttons open the real editors; press Play or click in to edit.",
      onVariant: i => say(i ? "Locked town: game.features.npcEditor is false." : "Editable town: npcEditor is on by default.") });

    // A file to import through the editor's own Import control.
    const docs = { version: 1, id: "team.docs", contributes: [
      { id: "open", point: "simulation.queries", query: { kind: "issue", state: "open", domain: "ui" } },
      { id: "write", point: "simulation.rules", rule: { action: { id: "code", targets: "open" }, priority: 4, cooldownMinutes: 0 } },
    ] };

    const out = h("p", { class: "s-de-out", role: "status" }, "Pick a step. Each one drives the town's own editor.");
    const say = (...parts) => out.replaceChildren(...parts);
    const pb = w => w.document.querySelector("[data-table=playbooks]");
    const ctl = (w, name) => pb(w)?.querySelector(`[data-control="playbooks.${name}"]`);
    const fire = (w, el, value) => { el.value = value; el.dispatchEvent(new w.Event("input", { bubbles: true })); };
    function open(v, ref) {
      if (v.editPlaybooks(ref)) return true;
      say(h("span", { class: "no" }, `✗ viewer.editPlaybooks("${ref}") → false`),
        "\nThis town locks NPC behavior (npcEditor off): no tables, no grids.");
      return false;
    }
    function template(v, w, book) {
      if (!open(v, "playbook:+")) return false;
      pb(w).querySelector(`[data-template="${book}"]`).click();
      return true;
    }
    const tab = (w, i) => ctl(w, i ? "code" : "blocks").click();

    const STEPS = [
      { label: "+ table", text: [h("b", {}, "Empty table:"), " start from scratch or a starter."],
        run: v => open(v, "playbook:+") && say("Templates: Start from scratch + five starters. Nothing is created yet.") },
      { label: "Template", text: [h("b", {}, "Starter:"), " Investigate failing PRs as my.triage."],
        run: (v, w) => template(v, w, "town.triage") && say("Draft my.triage: a copy with a new ID. town.triage is unchanged.") },
      { label: "Blocks", text: [h("b", {}, "Blocks:"), " set When to more than 40%."],
        run: (v, w) => {
          if (!template(v, w, "town.triage")) return;
          tab(w, 0);
          fire(w, pb(w).querySelector('[aria-label="investigate threshold (%)"]'), "40");
          say("Blocks edited the draft: abovePercent 25 → 40 in the live JSON below.");
        } },
      { label: "Code", text: [h("b", {}, "Code:"), " the same draft as declarative JSON."],
        run: (v, w) => {
          if (!pb(w)?.querySelector("textarea")?.value && !template(v, w, "town.triage")) return;
          if (pb(w).hidden && !template(v, w, "town.triage")) return;
          tab(w, 1);
          say("Code tab: same draft. Edit here; Blocks reopens with your change.");
        } },
      { label: "New ID", text: [h("b", {}, "Copy:"), " rename the town.triage tile to team.triage."],
        run: (v, w) => {
          if (!open(v, "playbook:town.triage")) return;
          tab(w, 0);
          fire(w, pb(w).querySelector('input[aria-label="Playbook ID"]'), "team.triage");
          say("A different ID creates an unassigned copy, never a rename: the button says Create playbook.");
        } },
      { label: "Import", text: [h("b", {}, "Import:"), " load team.docs.json as a draft."],
        run: async (v, w) => {
          if (!open(v, "playbook:+")) return;
          const file = pb(w).querySelector("input[type=file]"), dt = new w.DataTransfer();
          dt.items.add(new w.File([JSON.stringify(docs, null, 2)], "team.docs.json", { type: "application/json" }));
          file.files = dt.files;
          file.dispatchEvent(new w.Event("change"));
          await new Promise(r => setTimeout(r, 300));
          const tile = v.model.byId.get("playbook:team.docs");
          const pinned = v.world.playbooks.entries().some(e => e.manifest.id === "team.docs");
          say(`Imported: tile ${tile ? `"${tile.state}"` : "missing"} · pinned ${pinned ? "yes" : "no"} · nobody assigned.\nInert until saved and assigned. Export writes team.docs.json.`);
        } },
      { label: "Grid", text: [h("b", {}, "Resident:"), " Ducky's personal crafting grid."],
        run: v => { v.select("ducky"); open(v, "ducky") && say("Ducky's grid: place books from Inventory, set priorities, Apply changes."); } },
    ];
    const steps = h("ol", { class: "s-de-steps", "aria-label": "Editor steps; each opens the real in-game editor" },
      STEPS.map((s, i) => h("li", {},
        button(`${i + 1} ${s.label}`, null, { class: "rt-btn", "aria-label": `Step ${i + 1}: ${s.label}. ${s.text.map(x => x.textContent ?? x).join("")}`,
          onclick: () => t.run((v, w) => s.run(v, w)) }),
        h("span", {}, ...s.text))));

    // Broken declarations, each one edit away from the triage starter.
    const BROKEN = [
      ["ID starts with a digit", b => { b.id = "1st.triage"; }],
      ["Unknown field", b => { b.contributes[3].rule.reward = 5; }],
      ["Priority out of range", b => { b.contributes[3].rule.priority = 250; }],
      ["Expression instead of data", b => { b.contributes[3].rule.when = "risk > 40"; }],
      ["Reference cycle", b => { b.contributes[0].query = { from: "red" }; }],
      ["No rule", b => { b.contributes = b.contributes.slice(0, 3); }],
    ];
    const pick = h("select", { "aria-label": "Broken manifest to validate" }, BROKEN.map(([label], i) => h("option", { value: i }, label)));
    const vout = h("p", { class: "s-de-out", role: "status" }, "Choose a broken manifest, then check it.");
    function broken(w) {
      const b = JSON.parse(JSON.stringify(w.RepoTown.playbooks.find(x => x.id === "town.triage")));
      b.id = "team.triage";
      BROKEN[pick.value][1](b);
      return b;
    }
    const check = () => t.run((v, w) => {
      const b = broken(w);
      try {
        const ok = w.RepoTown.definePlaybook(w.JSON.parse(JSON.stringify(b)));
        vout.replaceChildren(h("span", { class: "ok" }, `✓ accepted ${ok.id}`));
      } catch (e) {
        vout.replaceChildren(h("span", { class: "no" }, `✗ ${e.message}`));
      }
    });
    const paste = () => t.run((v, w) => {
      if (!template(v, w, "town.triage")) return;
      tab(w, 1);
      fire(w, pb(w).querySelector("textarea"), JSON.stringify(broken(w), null, 2));
      say("Pasted into Code: the game shows the same error and disables Create and Export.");
    });

    // Live read of the in-game editor: proves Blocks and Code share one draft.
    const m = { editor: h("dd"), draft: h("dd"), rule: h("dd"), check: h("dd"), save: h("dd") };
    const mirror = h("dl", { class: "s-de-mirror", "aria-label": "Live read of the in-game playbook editor" },
      h("dt", {}, "editor"), m.editor, h("dt", {}, "draft id"), m.draft, h("dt", {}, "rule"), m.rule, h("dt", {}, "in-game"), m.check, h("dt", {}, "button"), m.save);
    const set = (el, text, cls = "") => { if (el.textContent !== text) el.textContent = text; el.className = cls; };
    function read() {
      let w;
      try { w = t.win(); if (!w?.town?.viewer) throw 0; } catch { set(m.editor, "town loading…"); return; }
      const el = pb(w);
      const other = [...w.document.querySelectorAll("[data-table]:not([data-table=playbooks])")].find(x => !x.hidden);
      if (!el || el.hidden) {
        set(m.editor, other ? `${other.dataset.table} table open (personal grid)` : el ? "closed" : "absent: npcEditor off");
        for (const k2 of ["draft", "rule", "check", "save"]) set(m[k2], "–");
        return;
      }
      const sel = el.querySelector("[role=tab][aria-selected=true]");
      const heading = el.querySelector("h2, [id$=-title]")?.textContent ?? "";
      const templatesShown = !el.querySelector("[data-template]")?.parentElement.hidden;
      set(m.editor, `${heading || "playbook"} · ${templatesShown ? "Templates" : `${sel?.textContent ?? "?"} tab`}`);
      const text = el.querySelector("textarea")?.value ?? "";
      let json = null;
      try { json = templatesShown ? null : JSON.parse(text); } catch { /* invalid draft */ }
      const rule = json?.contributes?.find?.(c => c?.rule)?.rule;
      set(m.draft, templatesShown ? "–" : json ? `${json.id} · ${new Blob([text]).size} bytes` : "invalid JSON", json || templatesShown ? "" : "no");
      set(m.rule, rule ? `${rule.action?.id} ${rule.action?.targets}${rule.when ? ` when ${rule.when.metric} > ${rule.when.abovePercent}%` : ""} · priority ${rule.priority}` : "–");
      const alert = el.querySelector("p[role=alert]")?.textContent;
      set(m.check, templatesShown ? "–" : alert ? `✗ ${alert}` : "✓ valid", alert ? "no" : "");
      const primary = ctl(w, "save");
      set(m.save, primary && !primary.hidden ? `${primary.textContent.trim()}${primary.disabled ? " (disabled)" : ""}` : "–");
    }
    let poll = 0;

    const sl = slide({
      group: "developers",
      kicker: "Programming the developers · editing playbooks",
      title: "Edit playbooks as blocks or JSON in the town; the engine checks every draft",
      lede: "Blocks and Code share one draft; copies and imports stay inert until assigned.",
      layout: "narrow",
      side: [
        steps,
        out,
        h("section", { class: "s-de-box", "aria-label": "Live draft" },
          h("h3", {}, "Live draft, read from the game", tag("implemented")), mirror),
        h("section", { class: "s-de-box", "aria-label": "Validation" },
          h("h3", {}, "Validation: RepoTown.definePlaybook"),
          h("div", { class: "s-de-row" }, pick,
            button("Check", "play", { class: "rt-btn rt-primary", "aria-label": "Validate the broken manifest with RepoTown.definePlaybook", onclick: check }),
            button("Paste into Code", null, { class: "rt-btn", "aria-label": "Paste the broken manifest into the in-game Code tab", onclick: paste })),
          vout),
        h("p", { class: "s-de-take" }, "Takeaway: a playbook is a portable, validated program for residents. ", tags("implemented", "simulated")),
      ],
      towns: [t],
      enter: () => { clearInterval(poll); poll = setInterval(read, 400); read(); },
      leave: () => { clearInterval(poll); },
      notes: "Synthetic town demo/editing on a paused clock, with Ducky and Mona as residents, two issues and five pull requests, two with failing checks. No playbook is assigned, so every table is an inert starter. The steps call the viewer's own editPlaybooks and click the editor's controls: the empty plus table shows Start from scratch and the five starters; choosing Investigate failing PRs opens a draft named my.triage, a copy with a new ID. Raising When from 25 to 40 percent in Blocks changes the same draft that the Code tab shows as JSON, which the live panel reads from the game. Renaming the town.triage tile to team.triage turns Save into Create playbook: a different ID creates an unassigned copy, never a rename. Import loads team.docs.json through the editor's own file input; it becomes a disabled tile, not pinned, with nobody assigned, until it is saved and assigned. Export downloads only the declaration. The validation box passes a broken manifest to RepoTown.definePlaybook and shows the engine's real error; pasting it into the Code tab shows the same error inside the game and disables Create and Export. Ducky's personal crafting grid binds books to one resident with personal priorities. The Locked variant sets game.features.npcEditor to false: editPlaybooks returns false and no table or grid opens. Playbooks are a first-class programming mechanism: portable JSON, edited visually or as code, validated by the engine. All work is simulated.",
    });
    sl.el.classList.add("s-dev-editing");
    return sl;
  },
});
