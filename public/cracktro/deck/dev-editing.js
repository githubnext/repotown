window.CracktroDeck.slide({
  id: "dev-editing",
  css: `
    .s-dev-editing .rt-side { gap: 14px; }
    .s-dev-editing .s-de-steps { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; margin: 0; padding: 4px; list-style: none; align-items: center; }
    .s-dev-editing .s-de-steps li { display: contents; }
    .s-dev-editing .s-de-steps .rt-btn { font-size: 19px; min-height: 42px; padding-block: 4px; justify-content: flex-start; white-space: nowrap; }
    .s-dev-editing .s-de-steps span, .s-dev-editing .s-de-keys { color: var(--rt-muted); font: 400 20px/1.3 var(--sans); }
    .s-dev-editing .s-de-live { display: grid; gap: 6px; padding: 12px 16px; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); }
    .s-dev-editing .s-de-live h3 { display: flex; gap: 10px; align-items: center; margin: 0; font: 600 20px/1.3 var(--sans); color: var(--rt-fg); }
    .s-dev-editing .s-de-live p { color: var(--rt-fg); font: 400 18px/1.4 var(--mono); white-space: pre-line; overflow-wrap: anywhere; }
    .s-dev-editing .s-de-live .s-de-error { color: var(--rt-orange); }
  `,
  build: ({ h, town, slide, tags, button }) => {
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
    const t = town({
      title: data.name,
      variants: [{ label: "Editable", config: editable, flags: ["cityTime"] },
        { label: "Locked", config: locked, flags: ["cityTime"] }],
      hint: "Each example opens a fresh draft. Play focuses the paused town. Shift+Esc returns to the slides.",
    });

    const editor = w => w.document.querySelector("[data-table=playbooks]");
    const control = (el, name) => el.querySelector(`[data-control="playbooks.${name}"]`);
    const field = (el, name) => el.querySelector(`[aria-label="${name}"]`);
    function edit(w, input, value) {
      input.value = value;
      input.dispatchEvent(new w.Event("input", { bubbles: true }));
    }
    function importCopy(el, w) {
      const starter = w.RepoTown.playbooks.find(book => book.id === "town.triage");
      const copy = { ...starter, id: "team.triage" };
      const file = el.querySelector("input[type=file]");
      const dt = new w.DataTransfer();
      dt.items.add(new w.File([JSON.stringify(copy, null, 2)], "team.triage.json", { type: "application/json" }));
      file.files = dt.files;
      file.dispatchEvent(new w.Event("change"));
    }

    const examples = [
      { label: "Templates", text: "Start from scratch, pick a starter or browse the tile catalog.", empty: true },
      { label: "Queries", text: "Copy Investigate failing PRs. Filter @open by failing checks to define @red." },
      { label: "Metrics", text: "Count @red ÷ @open. Both queries must count the same kind of item.", tab: "metrics" },
      { label: "Rules", text: "Raise Above from 25% to 40%. Two failures out of five no longer trigger an offer.", tab: "rules",
        run: (el, w) => edit(w, field(el, "investigate threshold (%)"), 40) },
      { label: "+ Choice", text: "In Statistical model, split the largest work duration weight between two choices.", tab: "rules",
        run(el) {
          el.querySelector("[data-model=investigate]").open = true;
          field(el, "Add investigate Work duration choice").click();
          field(el, "investigate Work duration").scrollIntoView({ block: "center" });
        } },
      { label: "Validate", text: "Try outcome weights of 70, 15 and 5%. Change 15 to 25 or use Undo to restore a valid total.", tab: "rules",
        run(el, w) {
          el.querySelector("[data-model=investigate]").open = true;
          edit(w, field(el, "investigate Investigation outcome 1 weight"), 70);
          field(el, "investigate Investigation outcome").scrollIntoView({ block: "center" });
        } },
      { label: "Preview", text: "Open the starter at 25%. Change Assignees to predict their picks before you enable it.", starter: true, tab: "rules",
        run: el => el.querySelector("[data-preview]").scrollIntoView({ block: "center" }) },
      { label: "Import JSON", text: "Load team.triage.json as a draft. Export saves the declaration without assignees.", empty: true, run: importCopy },
    ];
    function show(example) {
      t.run((v, w) => {
        if (!v.editPlaybooks(example.starter ? "playbook:town.triage" : "playbook:+")) return;
        const el = editor(w);
        if (!example.empty && !example.starter) el.querySelector('[data-template="town.triage"]').click();
        if (example.tab) control(el, example.tab).click();
        example.run?.(el, w);
        read();
      });
    }
    const steps = h("ol", { class: "s-de-steps", "aria-label": "Playbook editor examples" },
      examples.map(({ label, text }, i) => h("li", {},
        button(label, null, { "aria-label": `${label}: ${text}`, onclick: () => show(examples[i]) }),
        h("span", {}, text))));
    const live = h("p", { role: "status" });
    function report(text, error = false) {
      if (live.textContent !== text) live.textContent = text;
      live.classList.toggle("s-de-error", error);
    }
    function read() {
      const w = t.win();
      if (!w?.town?.viewer) return report("Loading the town…");
      if (t.index) return report("Locked: npcEditor is off. Switch to Editable to open playbook tables and resident grids.");
      const el = editor(w);
      if (!el || el.hidden) return report("Choose an example or open a playbook in town.");
      if (!el.querySelector("[data-template]").parentElement.hidden) return report("New playbook · Choose a template to make an unassigned copy.");
      const id = field(el, "Playbook ID").value;
      const tab = el.querySelector("[role=tab][aria-selected=true]").textContent;
      const action = ["save", "enable"].map(name => control(el, name)).find(btn => !btn.hidden);
      const error = el.querySelector("p[role=alert]").textContent;
      const state = `${id} · ${tab} · ${action.textContent.trim()}${action.disabled ? " (disabled)" : ""}`;
      const preview = [...el.querySelector("[data-preview]").children].slice(1, 4).map(row => row.textContent);
      report([state, ...error ? [error] : preview].join("\n"), !!error);
    }
    let poll;
    const sl = slide({
      group: "developers",
      kicker: "Programming the developers · editing playbooks",
      title: "Build a playbook from typed tiles and preview who takes the work",
      lede: "Two of five pull requests have failing checks. When should residents investigate?",
      layout: "narrow",
      side: [
        steps,
        h("section", { class: "s-de-live", "aria-label": "Live editor feedback" },
          h("h3", {}, "From the editor", tags("implemented", "simulated")), live),
        h("p", { class: "s-de-keys" }, h("b", {}, "Keyboard: "), "Tab to a control, ← → to switch tabs, Space to open the model. Esc discards edits."),
      ],
      towns: [t],
      enter() { read(); poll = setInterval(read, 400); show(examples[1]); },
      leave() { clearInterval(poll); },
      notes: "The synthetic town starts paused with five open pull requests and no assignments. At the + table, start from scratch, choose one of nine starters (five developer and four planning) or browse the gallery. Copy Investigate failing PRs as my.triage. Queries filter open pull requests to those with failing checks; Metrics divides the two counts. Rules offers investigation only above the threshold, at priority 10 with a 100-minute cooldown. The simulated failure rate equals 40%, so a threshold of 40% stops the offer. Statistical model lets you change preference, start delay, work duration and investigation outcomes. Each set of weights must total 100%; a bad total blocks creation and export. Undo restores a valid draft. Preview opens town.triage with suggested assignees at 25%; it predicts work without reserving it. Create a copy first, then reopen it and choose Assignees and Enable playbook. Import and Export exchange JSON declarations, not assignments. Locked turns off the editor and personal grids.",
    });
    sl.el.classList.add("s-dev-editing");
    return sl;
  },
});
