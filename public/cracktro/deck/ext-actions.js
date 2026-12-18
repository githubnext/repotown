window.CracktroDeck.slide({
  id: "ext-actions",
  css: `
    .rt.rt-narrow.s-ext-actions .rt-body { grid-template-columns: 740px 1fr; }
    .s-ext-actions .rt-side { gap: 10px; min-height: 0; }
    .s-ext-actions [hidden] { display: none !important; }
    .s-ext-actions .s-xa-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-ext-actions .s-xa-row .rt-btn { padding: 5px 10px; }
    .s-ext-actions .s-xa-tabs .rt-btn { font: 600 18px/1.2 var(--mono); padding: 4px 9px; }
    .s-ext-actions .s-xa-pane { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; align-content: start; min-height: 0; min-width: 0; }
    .s-ext-actions .s-xa-note { margin: 0; color: var(--rt-muted); font: 400 19px/1.38 var(--sans); }
    .s-ext-actions .s-xa-note b, .s-ext-actions .s-xa-note code { color: var(--rt-fg); }
    .s-ext-actions code { font: 500 18px/1.3 var(--mono); }
    .s-ext-actions pre.rt-code { margin: 0; font-size: 18px; line-height: 1.25; max-height: 214px; overflow: auto; }
    .s-ext-actions .s-xa-lbl { font: 600 18px/1.2 var(--sans); color: var(--rt-muted); margin-right: 2px; }
    .s-ext-actions .s-xa-out { margin: 0; min-height: 2.8em; max-height: 170px; overflow: auto; padding: 8px 10px; border-radius: 8px; background: rgba(255,255,255,.05); border-left: 4px solid #9198a1; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); overflow-wrap: anywhere; white-space: pre-line; }
    .s-ext-actions .s-xa-out.ok { border-left-color: #3fb950; }
    .s-ext-actions .s-xa-out.bad { border-left-color: #f85149; }
  `,
  build: (k) => {
    const { h, town, slide, tag, button, json } = k;
    const clone = x => JSON.parse(JSON.stringify(x));
    const wait = ms => new Promise(r => setTimeout(r, ms));

    // ---------- Synthetic ship desk, identical in both variants ----------
    const base = {
      name: "demo/ship-desk",
      branch: { name: "main", status: "success" },
      issues: [
        { id: "i1", number: 4, title: "Login fails on Safari 17", state: "open", labels: ["bug"], assignee: "mona" },
        { id: "i2", number: 5, title: "Export results as CSV", state: "open", labels: ["enhancement"] },
        { id: "i3", number: 6, title: "Flaky upload test", state: "open", labels: ["bug"] },
      ],
      pulls: [
        { id: "p1", number: 11, title: "Fix Safari cookie flag", state: "open", branch: "fix/safari-cookie", closes: "i1",
          checks: "failure", review: "pending", health: 48, size: 120, author: "copilot" },
        { id: "p2", number: 12, title: "CSV export button", state: "open", branch: "feat/csv-export", closes: "i2",
          checks: "success", review: "pending", health: 82, size: 260, author: "claude" },
      ],
      runs: [{ id: "r1", number: 301, name: "CI", status: "failure", for: "p1" }],
      agents: [{ id: "a1", name: "Issue triage", engine: "copilot", status: "idle",
        workflow: { on: "issues", tools: ["github"], outputs: ["add-comment", "enqueue"], prompt: "Triage new issues and queue follow-up work." } }],
      queues: [{ id: "q1", name: "Triage inbox", agent: "a1", items: [
        { id: "job-1", title: "Reproduce the Safari login loop", target: "i1" },
        { id: "job-2", title: "Size the CSV export", target: "i2" },
        { id: "job-3", title: "Tidy stale labels" },
      ] }],
      people: [
        { id: "dev01", avatar: "mona", label: "Ada", script: "idle" },
        { id: "dev02", avatar: "ducky", label: "Bo", script: "idle" },
      ],
    };
    let world = clone(base);
    const ACTIONS = {
      failChecks: s => { const p = s.pulls.find(x => x.state === "open" && x.checks !== "failure"); if (!p) return null; p.checks = "failure"; return `Checks failed on PR #${p.number}.`; },
      fixChecks: s => { const ps = s.pulls.filter(x => x.checks === "failure"); if (!ps.length) return null; for (const p of ps) p.checks = "success"; return `Fixed checks on ${ps.map(p => `#${p.number}`).join(", ")}.`; },
      fixRun: s => { const r = s.runs[0]; if (r.status !== "failure") return null; r.status = "success"; return "CI run #301 passed."; },
      failRun: s => { const r = s.runs[0]; if (r.status === "failure") return null; r.status = "failure"; return "CI run #301 failed."; },
    };

    // ---------- One manifest per tab ----------
    const MANIFESTS = {
      actions: { version: 1, id: "demo.next-steps", contributes: [
        { id: "fixes", point: "actions", action: { title: "Show the issue it fixes", command: "inspect.closes",
          placements: ["inspector", "picker"], when: { field: "itemCloses" } } },
        { id: "diagnose", point: "actions", action: { title: "Diagnose without editing", command: "session.create",
          placements: ["clover", "inspector"], aliases: ["why red", "triage"],
          when: { field: "itemKind", equals: "pull" }, enablement: { field: "itemChecks", equals: "failure" } } },
      ] },
      clicks: { version: 1, id: "demo.calm-clicks", contributes: [
        { id: "clicks", point: "interactions", interaction: { itemClick: "centerOnly", ctrlClick: "inspect" } },
      ] },
      templates: { version: 1, id: "demo.repair-drafts", contributes: [
        { id: "red-run", point: "issue.templates", view: { kind: "run", state: "failure", title: "Repair {label} on main",
          body: "The {label} run failed.\n\nSteps to reproduce:\n1. ", labels: ["bug", "help wanted"], assignee: "copilot" } },
        { id: "weak-pr", point: "issue.templates", view: { kind: "pull", healthBelow: 60, title: "Harden {label}",
          body: "Floor health is low. List the risky files before reworking.", labels: ["question"] } },
        { id: "person", point: "issue.templates", view: { kind: "person", title: "Pair with {label}", assignee: "avatar" } },
      ] },
      session: { version: 1, id: "demo.plan-first", contributes: [
        { id: "plan", point: "actions", action: { title: "Plan a fix before coding", command: "session.create",
          placements: ["inspector"], when: { field: "itemKind", equals: "issue" }, enablement: { field: "itemState", equals: "open" } } },
        { id: "plan-draft", point: "session.prompts", view: { kind: "issue", state: "open", forAction: "plan",
          template: "Investigate {label} in {repo} (#{number}). Propose a plan and wait for my approval before changing files." } },
        { id: "any-issue", point: "session.prompts", view: { kind: "issue",
          template: "Work on {label} (#{number}) in {repo}. Keep the change small." } },
        { id: "limits", point: "session.context", widget: { type: "section", forAction: "plan", label: "Limits",
          value: "Plan only. No files change until you approve." } },
        { id: "fixed-by", point: "session.context", widget: { type: "field", label: "Fixed by", value: { field: "itemRelatedPRs" } } },
        { id: "check", point: "session.review", widget: { type: "section", forAction: "plan", label: "Before approving",
          value: { template: "Compare the plan with {itemRef} (it was {initialState} when you started). Confirm no files changed." } } },
      ] },
      queue: { version: 1, id: "demo.crate-labels", contributes: [
        { id: "cards", point: "queue.cards", view: { subtitle: { when: { field: "crateTarget" },
          then: "{cratePosition} · for {crateTarget}", else: "{cratePosition} · no target: uses the factory default" } } },
        { id: "check", point: "queue.review", widget: { type: "section", label: "Before dispatch", visible: { field: "crateWorkflow" },
          value: { when: { field: "crateTarget" }, then: "Dispatch runs {crateWorkflow} on {crateTarget}, not this title.",
            else: "No target: {crateWorkflow} runs on its own default." } } },
        { id: "pos", point: "queue.review", widget: { type: "field", label: "Position", value: { field: "cratePosition" } } },
      ] },
      craft: { version: 1, id: "demo.team-starters", contributes: [
        { id: "ask", point: "craft.recipes", recipe: { title: "Ask for details", icon: "issue-opened", tone: "open",
          agent: { on: "issues", tools: ["github"], permissions: ["issues"], outputs: ["add-comment"],
            prompt: "Ask for missing reproduction steps on new bug reports." } } },
        { id: "checks", point: "craft.recipes", recipe: { title: "Manual checks",
          actions: { on: ["workflow_dispatch"], permissions: ["contents:read"], jobs: [{ id: "build" }, { id: "test", needs: ["build"] }] } } },
        { id: "book", point: "crafting.tabs", view: { target: "agent", station: "recipes", order: 5, tab: "Team", title: "Team recipes" } },
        { id: "access", point: "crafting.tabs", view: { target: "agent", station: "network", order: 15, tab: "Access", title: "Network access", icon: "globe" } },
      ] },
      clover: { version: 1, id: "demo.dev-review", contributes: [
        { id: "summary", point: "clover.projections", view: { target: "contributes", audience: "developer", detail: "detailed" } },
      ] },
    };

    const game = { game: "town", seed: "ext-actions" };
    const flags = ["cityTime"];
    const variants = [
      { label: "Without", config: { data: world, game }, flags },
      { label: "With extension", config: { data: world, game, extensions: [MANIFESTS.actions] }, flags },
    ];
    let current = "actions";
    function configure() {
      for (const v of variants) { v.config.data = clone(world); v.config.view = { motion: false, sound: false, minimap: { open: false } }; }
      variants[1].config.extensions = [MANIFESTS[current]];
    }
    configure();

    const out = h("p", { class: "s-xa-out", role: "status", "aria-live": "polite" }, "");
    function say(text, kind) { out.className = `s-xa-out ${kind || ""}`; out.textContent = text; }
    const withExt = () => t.index === 1;
    const t = town({ edit: true, title: "demo/ship-desk", variants, initial: 1, hint: "",
      onVariant: i => {
        for (const v of variants) v.config.data = clone(world);
        say(i ? `With ${MANIFESTS[current].id}: same data and seed, one manifest added.` : "Without: RepoTown's built-in actions, clicks, drafts and tables only; same data and seed.", "ok");
      } });
    const hintEl = t.el.querySelector(".rt-hint");

    async function act(name) {
      const msg = ACTIONS[name](world);
      if (!msg) return say("Nothing to change for that action.", "bad");
      for (const v of variants) v.config.data = clone(world);
      await t.run((v, w) => {
        const s = w.RepoTown.toState(v.world.model);
        ACTIONS[name](s);
        v.world.update(w.JSON.parse(JSON.stringify(s)));
      });
      say(`${msg} ${withExt() ? "Try the same step again." : "Switch to With extension to compare."}`, "ok");
    }
    const resetWorld = () => { world = clone(base); for (const v of variants) v.config.data = clone(world); t.reset(); say("World reset.", "ok"); };
    const worldBtn = (label, name, aria) => button(label, null, { "aria-label": aria, onclick: () => act(name) });
    const pane = (...children) => h("div", { class: "s-xa-pane", hidden: true }, ...children);
    const row = (label, ...children) => h("div", { class: "s-xa-row", role: "group", "aria-label": label },
      h("span", { class: "s-xa-lbl", "aria-hidden": "true" }, `${label}:`), ...children,
      label === "World" ? button("Reset", "reset", { "aria-label": "Reset the synthetic town data to its starting state", onclick: resetWorld }) : null);
    const note = (...c) => h("p", { class: "s-xa-note" }, ...c);
    const text = el => (el?.textContent || "").replace(/\s+/g, " ").trim();
    const closeAll = (v, w) => {
      v.closeInspector(); v.closeVital(); v.closeIssue(); v.closeEditor();
      for (const d of w.document.querySelectorAll("dialog[open]")) d.close();
    };
    // The town's keyboard Buildings list: activating a row is the same as choosing the building.
    const listButton = (w, id) => w.document.querySelector(`.ccity-sr[role=group] button[data-id="${id}"]`);

    // ---------- actions ----------
    const ctxButtons = root => [...(root?.querySelectorAll("button.ccity-context-action") ?? [])]
      .map(b => `• ${text(b)}${b.disabled ? " (disabled)" : ""}`);
    const inspectActions = (id, name) => t.run((v, w) => {
      closeAll(v, w); v.select(id); v.focus(id); v.inspect(id);
      setTimeout(() => {
        const d = w.document.querySelector("dialog.ccity-details[open]");
        const rows = ctxButtons(d), session = [...(d?.querySelectorAll("button") ?? [])].some(b => /Create agent session/.test(text(b)));
        say(`Inspector, ${name}: ${rows.length ? `${rows.length} next step${rows.length === 1 ? "" : "s"}\n${rows.join("\n")}` : "no extension next steps"}${session ? "\n• Create agent session (built in)" : ""}`, "ok");
      }, 250);
    });
    const follow = () => t.run((v, w) => {
      const b = w.document.querySelector('dialog.ccity-details[open] button[data-action="demo.next-steps:fixes"]');
      if (!b) return say("Inspect PR #11 With extension first: Show the issue it fixes is not offered here.", "bad");
      b.click();
      setTimeout(() => {
        const d = w.document.querySelector("dialog.ccity-details[open]");
        const back = [...(d?.querySelectorAll("button") ?? [])].find(x => /Back to PR/.test(text(x)));
        say(`Followed the relation: the inspector now shows ${text(d?.querySelector("h2, strong")) || "the issue"}${back ? `, with “${text(back)}”` : ""}. No URL, no new tab.`, "ok");
      }, 250);
    });
    const clover = (query) => t.run((v, w) => {
      closeAll(v, w); v.select("p1"); v.focus("p1"); v.browseActions();
      const d = w.document.querySelector("dialog.ccity-catalog[open]");
      const filter = d?.querySelector("input");
      if (query && filter) { filter.value = query; filter.dispatchEvent(new w.Event("input")); }
      const rows = ctxButtons(d);
      say(`Clover → Actions for PR #11${query ? ` (filter “${query}”)` : ""}:\n${rows.join("\n") || "• none"}`, "ok");
    });
    const pickList = () => t.run((v, w) => {
      closeAll(v, w);
      if (!v.pickVital("pulls")) return say("No pull request list in this town.", "bad");
      setTimeout(() => {
        const rows = ctxButtons(w.document.querySelector(".ccity-pick:not([hidden])"));
        say(`Pull requests list (search results): ${rows.length ? `\n${rows.join("\n")}` : "no extension steps on the rows"}`, "ok");
      }, 200);
    });
    const actionsPane = pane(
      note(tag("implemented"), " ", h("b", {}, "Next steps"), " join Clover, search results and the inspector. ",
        h("code", {}, "inspect.closes"), " follows a real relation; ", h("code", {}, "session.create"),
        " only opens a draft you edit. ", h("code", {}, "when"), " hides, ", h("code", {}, "enablement"), " disables."),
      json(MANIFESTS.actions, { "aria-label": "actions manifest" }),
      row("Inspect", button("PR #11", null, { "data-town-step": "", "aria-label": "Inspect pull request #11, failing checks, and list its next steps", onclick: () => inspectActions("p1", "PR #11 (failing)") }),
        button("PR #12", null, { "data-town-step": "", "aria-label": "Inspect pull request #12, passing checks, and list its next steps", onclick: () => inspectActions("p2", "PR #12 (passing)") }),
        button("Follow “Show the issue”", null, { "aria-label": "Press Show the issue it fixes in the open inspector", onclick: follow })),
      row("Browse", button("Clover on PR #11", null, { "data-town-step": "", "aria-label": "Open Clover's actions for pull request #11", onclick: () => clover("") }),
        button("Filter “why”", null, { "data-town-step": "", "aria-label": "Filter Clover's actions by the alias why", onclick: () => clover("why") }),
        button("PR list", null, { "data-town-step": "", "aria-label": "Open the pull requests list and read the next steps on its rows", onclick: pickList })),
      row("World", worldBtn("Fail checks", "failChecks", "Make checks fail on the next open pull request"),
        worldBtn("Fix checks", "fixChecks", "Make all failing checks pass")));

    // ---------- interactions ----------
    const clickTwice = () => t.run(async (v, w) => {
      closeAll(v, w); v.select(null);
      const b = listButton(w, "p2");
      if (!b) return say("PR #12 is not in the Buildings list yet.", "bad");
      const click = () => b.dispatchEvent(new w.MouseEvent("click", { bubbles: true, detail: 1 }));
      click(); await wait(900); click(); await wait(400);
      const d = w.document.querySelector("dialog[open]");
      say(`Clicked PR #12 twice. First click centres it; second click ${d ? `opened ${d.getAttribute("aria-label") || "its details"}` : "only re-centres it: nothing opens"}.`, "ok");
    });
    const hoverHint = () => t.run((v, w) => {
      closeAll(v, w);
      const b = listButton(w, "p2");
      if (!b) return say("PR #12 is not in the Buildings list yet.", "bad");
      b.dispatchEvent(new w.FocusEvent("focus"));
      setTimeout(() => {
        const tip = w.document.querySelector(".ccity-tip:not([hidden]) .ccity-tip-gh");
        say(`Tooltip on PR #12 tells the player: “${text(tip) || "—"}”`, tip ? "ok" : "bad");
      }, 200);
    });
    const ctrlClick = () => t.run((v, w) => {
      closeAll(v, w);
      const b = listButton(w, "p2");
      if (!b) return say("PR #12 is not in the Buildings list yet.", "bad");
      if (!withExt()) return say("Without: Ctrl+click opens the item's page in a new tab (a fictional page in a synthetic town), so the deck does not press it. Alt+click inspects.", "ok");
      b.dispatchEvent(new w.MouseEvent("click", { bubbles: true, detail: 1, ctrlKey: true }));
      setTimeout(() => {
        const d = w.document.querySelector("dialog.ccity-details[open]");
        say(d ? "Ctrl+click on PR #12 opened its details in the town. No new tab." : "Ctrl+click did nothing.", d ? "ok" : "bad");
      }, 250);
    });
    const clicksPane = pane(
      note(tag("implemented"), " ", h("b", {}, "Clicks"), " pick from host behaviours only: ", h("code", {}, "centerThenOpen"), " or ",
        h("code", {}, "centerOnly"), "; Ctrl+click ", h("code", {}, "openLink"), " or ", h("code", {}, "inspect"),
        ". No URLs or commands. Alt+click always inspects."),
      json(MANIFESTS.clicks, { "aria-label": "interactions manifest" }),
      row("Try", button("Click PR #12 twice", null, { "aria-label": "Click pull request #12 twice and report what opens", onclick: clickTwice }),
        button("Ctrl+click PR #12", null, { "aria-label": "Control-click pull request #12 and report what happens", onclick: ctrlClick }),
        button("Read hint", null, { "aria-label": "Read the click hint in pull request #12's tooltip", onclick: hoverHint })));

    // ---------- issue.templates ----------
    const readDraft = (w, what) => {
      const form = w.document.querySelector(".ccity-is:not([hidden]) form");
      if (!form) return say("The issue form did not open.", "bad");
      const title = form.querySelector("input:not([type=search]):not([type=hidden])");
      const body = form.querySelector("textarea");
      const picked = [...form.querySelectorAll("[aria-pressed=true], [aria-checked=true]")].map(text).filter(x => x && !/^Close as/.test(x));
      say(`${what}\nTitle: ${title?.value || "—"}\nBody: ${(body?.value || "—").replace(/\n+/g, " ⏎ ").slice(0, 120)}\nChosen: ${picked.join(", ") || "none"}\nNothing is filed until you press the form's own button.`, "ok");
    };
    const draftAbout = (id, name) => t.run((v, w) => {
      closeAll(v, w); v.select(id);
      if (!v.newIssue(id)) return say("Issue form unavailable in this town.", "bad");
      setTimeout(() => readDraft(w, `New issue about ${name}:`), 400);
    });
    const templatesPane = pane(
      note(tag("implemented"), " ", h("b", {}, "Issue templates"), " prefill a ", h("i", {}, "draft"),
        " by building kind and state (or PR health, or a person). First match wins; the player edits or discards it; it never submits."),
      json(MANIFESTS.templates, { "aria-label": "issue.templates manifest" }),
      row("Draft", button("About run #301", null, { "aria-label": "Draft a new issue about CI run #301 and read it", onclick: () => draftAbout("r1", "CI run #301") }),
        button("About PR #11", null, { "aria-label": "Draft a new issue about pull request #11 and read it", onclick: () => draftAbout("p1", "PR #11 (health 48)") }),
        button("About Ada", null, { "aria-label": "Draft a new issue about the resident Ada and read it", onclick: () => draftAbout("dev01", "Ada") }),
        button("Close", null, { "aria-label": "Close the issue form", onclick: () => t.run(v => { v.closeIssue(); say("Draft discarded.", "ok"); }) })),
      row("World", worldBtn("Fix the run", "fixRun", "Make CI run #301 pass"), worldBtn("Fail the run", "failRun", "Make CI run #301 fail")));

    // ---------- session.prompts / session.context / session.review ----------
    let lab = null;
    const readSession = w => {
      const d = w.document.querySelector("dialog.ccity-chat[open]");
      if (!d) return null;
      const ctx = d.querySelector(".ccity-task-context:not([hidden])");
      // The goal row also carries a host reminder; keep only the goal and its source.
      const line = n => n.classList.contains("ccity-task-goal") ? [...n.childNodes].slice(0, 3).map(text).join(" ")
        : n.childElementCount ? `${text(n.firstElementChild)}: ${text(n).slice(text(n.firstElementChild).length).replace(/^\s*:?\s*/, "")}` : text(n);
      const lines = ctx ? [...ctx.children].map(line).filter(Boolean) : [];
      return { d, lines, prompt: d.querySelector("textarea")?.value || "" };
    };
    const openDraft = (how) => t.run((v, w) => {
      closeAll(v, w); lab = null;
      v.select("i1"); v.focus("i1"); v.inspect("i1");
      setTimeout(() => {
        const d = w.document.querySelector("dialog.ccity-details[open]");
        const b = how === "plan" ? d?.querySelector('button[data-action="demo.plan-first:plan"]')
          : [...(d?.querySelectorAll("button") ?? [])].find(x => /Create agent session/.test(text(x)));
        if (!b) return say(how === "plan" ? "No “Plan a fix before coding” step here: press With extension." : "Create agent session is unavailable.", "bad");
        b.click();
        setTimeout(() => {
          const s = readSession(w);
          if (!s) return say("The session draft did not open.", "bad");
          say(`Draft for issue #4 (not sent):\n${s.lines.map(l => `▸ ${l}`).join("\n") || "▸ no context rows"}\nMessage: “${s.prompt}”`, "ok");
        }, 300);
      }, 250);
    });
    const startSession = () => t.run(async (v, w) => {
      const s = readSession(w);
      if (!s) return say("Open a draft first. Only the player starts a session.", "bad");
      const before = new Set(v.model.entities.map(e => e.id));
      s.d.querySelector("form button[type=submit]").click();
      await wait(200);
      lab = v.model.entities.find(e => e.sessionPrompt && !before.has(e.id))?.id ?? null;
      if (!lab) return say("The session did not start (no empty lot?).", "bad");
      say(`You started a simulated session with the message above. Nothing goes to GitHub. Lab: ${lab}. Next: let it run.`, "ok");
    });
    const finish = () => t.run(async (v, w) => {
      if (!lab) return say("Start a session first.", "bad");
      for (let i = 0; i < 12 && v.model.byId.get(lab)?.state !== "success"; i++) { w.RepoTown.advanceTime("town", { game: 10 }); await wait(60); }
      const e = v.model.byId.get(lab);
      if (e?.state !== "success") return say(`Session is ${e?.state || "gone"}; try again.`, "bad");
      closeAll(v, w);
      listButton(w, lab)?.click();
      await wait(300);
      const s = readSession(w);
      say(`Session completed (simulated). Review shown in the lab:\n${s?.lines.map(l => `▸ ${l}`).join("\n") || "▸ no review rows"}`, s ? "ok" : "bad");
    });
    const sessionPane = pane(
      note(tag("implemented"), " ", h("code", {}, "session.prompts"), " prefills the editable message, ",
        h("code", {}, "session.context"), " adds rows above it, ", h("code", {}, "session.review"),
        " a checklist when done. You edit and press Start."),
      json(MANIFESTS.session, { "aria-label": "session.prompts, session.context and session.review manifest" }),
      row("Draft", button("Plan a fix (issue #4)", null, { "aria-label": "Open the Plan a fix before coding session draft for issue #4 and read it", onclick: () => openDraft("plan") }),
        button("Create agent session", null, { "aria-label": "Open the built-in Create agent session draft for issue #4 and read it", onclick: () => openDraft("create") })),
      row("You", button("Start session", null, { "aria-label": "Start the simulated session with the drafted message, as the player", onclick: startSession }),
        button("Let it run, then review", null, { "aria-label": "Advance the town clock until the simulated session completes and read its review", onclick: finish })));

    // ---------- queue.cards / queue.review ----------
    const showQueue = (v, w) => {
      closeAll(v, w); v.select("q1");
      return v.editQueue("q1");
    };
    const openQueue = () => t.run((v, w) => {
      if (!showQueue(v, w)) return say("The work queue table is unavailable.", "bad");
      w.setTimeout(() => {
        const cards = [...w.document.querySelectorAll(".ccity-queue:not([hidden]) .ccity-wf-card")].map(c => `• ${text(c.querySelector("strong"))} — ${text(c.querySelector("small"))}`);
        say(`Waiting work (Triage inbox):\n${cards.join("\n")}`, "ok");
      }, 300);
    });
    const reviewCrate = (n) => t.run((v, w) => {
      if (!w.document.querySelector(".ccity-queue:not([hidden])") && !showQueue(v, w))
        return say("The work queue table is unavailable.", "bad");
      const q = w.document.querySelector(".ccity-queue:not([hidden])");
      const c = q?.querySelectorAll(".ccity-wf-card")[n];
      if (!c) return say("Open the queue first.", "bad");
      c.click();
      w.setTimeout(() => {
        const rows = [...q.querySelectorAll(".ccity-wf-table > *")].map(text).filter(Boolean);
        say(`Reviewing crate ${n + 1}:\n${rows.join("\n")}\nDispatch and Cancel stay RepoTown's; nothing was dispatched.`, "ok");
      }, 150);
    });
    const queuePane = pane(
      note(tag("implemented"), " ", h("b", {}, "Waiting work"), ": ", h("code", {}, "queue.cards"), " rewrites each crate's subtitle; ",
        h("code", {}, "queue.review"), " adds plain rows when a crate is selected. The host keeps titles, order, dispatch and cancel."),
      json(MANIFESTS.queue, { "aria-label": "queue.cards and queue.review manifest" }),
      row("Queue", button("Open Triage inbox", null, { "data-town-step": "", "aria-label": "Open the Triage inbox work queue and read its crates", onclick: openQueue }),
        button("Review crate 1", null, { "data-town-step": "", "aria-label": "Select crate 1 and read its review", onclick: () => reviewCrate(0) }),
        button("Review crate 3", null, { "data-town-step": "", "aria-label": "Select crate 3, which has no target, and read its review", onclick: () => reviewCrate(2) })));

    // ---------- craft.recipes / crafting.tabs ----------
    const tabsOf = w => [...w.document.querySelectorAll(".ccity-wf:not([hidden]) [role=tab]")].map(b => text(b.querySelector("span")));
    const openTable = (id) => t.run((v, w) => {
      closeAll(v, w); v.select(id);
      if (!(id === "a1" ? v.editWorkflow(id) : v.editActions(id))) return say("The crafting table is unavailable.", "bad");
      setTimeout(() => say(`${id === "a1" ? "Issue triage agent" : "CI #301 Actions"} crafting table. Stations in order:\n${tabsOf(w).join(" · ")}`, "ok"), 300);
    });
    const recipes = () => t.run((v, w) => {
      const tab = w.document.querySelector('.ccity-wf:not([hidden]) [role=tab][data-tab="recipes"]');
      if (!tab) return say("Open the crafting table first.", "bad");
      tab.click();
      setTimeout(() => {
        const cards = [...w.document.querySelectorAll(".ccity-wf:not([hidden]) .ccity-wf-recipes .ccity-wf-card")];
        const mine = cards.filter(c => /demo\.team-starters/.test(c.getAttribute("aria-label") || ""));
        say(`${text(tab)} station: ${cards.length} recipes${mine.length ? `, including ${mine.map(c => `“${text(c.querySelector("strong"))}”`).join(", ")} from demo.team-starters` : ", all built in"}.`, "ok");
      }, 200);
    });
    const applyRecipe = () => t.run((v, w) => {
      const root = w.document.querySelector(".ccity-wf:not([hidden])");
      const card = [...(root?.querySelectorAll(".ccity-wf-recipes .ccity-wf-card") ?? [])].find(c => /demo\.team-starters/.test(c.getAttribute("aria-label") || ""));
      if (!card) return say("Show the recipes With extension first.", "bad");
      card.click();
      setTimeout(() => {
        const apply = root.querySelector('[data-act="apply-recipe"]');
        apply?.click();
        setTimeout(() => {
          const a = v.model.byId.get("a1");
          say(`Applied “Ask for details” to the factory: on ${a.workflow?.on ?? a.on}, outputs ${(a.workflow?.outputs ?? a.outputs ?? []).join(", ")}. Applying never starts a run; the player can still edit it.`, "ok");
        }, 250);
      }, 200);
    });
    const craftPane = pane(
      note(tag("implemented"), " ", h("b", {}, "Recipes"), " offer agentic or Actions workflow presets, previewed before ",
        h("b", {}, "Apply recipe"), ". ", h("b", {}, "Crafting tabs"), " rename and reorder stations; the host keeps slots and rules."),
      json(MANIFESTS.craft, { "aria-label": "craft.recipes and crafting.tabs manifest" }),
      row("Table", button("Issue triage", null, { "data-town-step": "", "aria-label": "Open the Issue triage agent crafting table and read its stations", onclick: () => openTable("a1") }),
        button("CI #301", null, { "data-town-step": "", "aria-label": "Open the CI run #301 Actions crafting table and read its stations", onclick: () => openTable("r1") }),
        button("Show recipes", null, { "aria-label": "Show the recipe station and list its recipes", onclick: recipes }),
        button("Apply “Ask for details”", null, { "aria-label": "Review and apply the Ask for details recipe", onclick: applyRecipe })));

    // ---------- clover.projections ----------
    const projection = () => t.run(v => {
      const p = v.ui.cloverProjection;
      say(p ? `Clover's reviewer will summarise future extension proposals for a ${p.audience} audience, ${p.detail}.` : "No projection installed: Clover summarises proposals for a player, briefly (the defaults).", "ok");
    });
    const cloverPane = pane(
      note(tag("implemented"), " ", tag("live"), " Sets how Clover's separate, tool-free reviewer summarises an extension proposal: ",
        h("code", {}, "audience"), " player or developer, ", h("code", {}, "detail"), " brief or detailed. The summary itself needs the Copilot SDK, so this deck only reads the setting."),
      json(MANIFESTS.clover, { "aria-label": "clover.projections manifest" }),
      row("Read", button("Clover review style", null, { "aria-label": "Read the review style Clover will use for extension proposals", onclick: projection })));

    const PANES = [
      ["actions", "actions", actionsPane, "Inspect PR #11 and #12 or open Clover: With adds next steps, hidden or disabled by item facts."],
      ["clicks", "interactions", clicksPane, "Click PR #12 twice or Ctrl+click it: With never opens on click, and Ctrl+click inspects."],
      ["templates", "issue.templates", templatesPane, "Draft an issue about the run, PR #11 or Ada: compare title, body, labels and assignee."],
      ["session", "session.* (3)", sessionPane, "Open a session draft for issue #4: compare the goal, context and message, then start it yourself."],
      ["queue", "queue.* (2)", queuePane, "Open the Triage inbox: compare crate subtitles, then select a crate."],
      ["craft", "craft.* (2)", craftPane, "Open a crafting table: compare station names and order, then the recipes."],
      ["clover", "clover.projections", cloverPane, "Read Clover's review style: Without uses the player/brief default, With asks for developer/detailed."],
    ];
    const tabs = PANES.map(([key, point], i) => button(point, null, { "aria-pressed": String(i === 0), "aria-label": `Show the ${point} contribution`, onclick: () => showTab(key) }));
    function showTab(key, reload = true) {
      current = key; lab = null;
      PANES.forEach(([k2, , p, hint], j) => {
        p.hidden = k2 !== key; tabs[j].setAttribute("aria-pressed", String(k2 === key));
        if (k2 === key && hintEl) hintEl.textContent = hint;
      });
      configure();
      if (reload) t.show(t.index);
    }

    const sl = slide({
      group: "extend",
      kicker: "Extending RepoTown",
      title: "Action extensions suggest the next step; the player still decides and sends",
      lede: "Eleven points, seven tabs, one manifest each, on the same synthetic ship desk. Compare Without and With, then act.",
      layout: "narrow",
      side: [
        h("div", { class: "s-xa-row s-xa-tabs", role: "group", "aria-label": "Contribution point" }, ...tabs),
        actionsPane, clicksPane, templatesPane, sessionPane, queuePane, craftPane, cloverPane,
        out,
      ],
      towns: [t],
      stateTabs: tabs, statePanels: PANES.map(p => p[2]),
      enter: () => { world = clone(base); showTab(current, false); say("Pick a tab, then compare Without and With extension."); },
      leave: () => { lab = null; },
      notes: "Synthetic town demo/ship-desk on a paused clock: three open issues, two pull requests that close two of them (one failing checks with low floor health, one passing), a failing CI run, an Issue triage agent factory and a Triage inbox work queue with three crates, two residents. Both variants share data and seed; With extension adds one manifest chosen by the tab. actions adds a Show the issue it fixes step and a Diagnose without editing session draft, hidden or disabled by item facts, in the inspector, search results and Clover. interactions makes clicks centre without opening and Ctrl+click inspect. issue.templates prefills drafts about a failing run, a low-health pull request and a person. session.prompts, session.context and session.review prefill the editable first message, add plain context rows and add a review checklist after a simulated session completes; the player presses Start, nothing is sent to GitHub. queue.cards and queue.review relabel waiting crates and add review rows. craft.recipes and crafting.tabs add workflow presets and rename and reorder crafting stations. clover.projections sets the style of Clover's extension summaries, which need the Copilot SDK. All values are synthetic and all sessions simulated.",
    });
    sl.el.classList.add("s-ext-actions");
    return sl;
  },
});
