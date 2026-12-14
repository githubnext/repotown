window.CracktroDeck.slide({
  id: "ext-inspect",
  css: `
    .rt.rt-narrow.s-ext-inspect .rt-body { grid-template-columns: 720px 1fr; }
    .s-ext-inspect .rt-side { gap: 10px; min-height: 0; }
    .s-ext-inspect [hidden] { display: none !important; }
    .s-ext-inspect .s-xi-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-ext-inspect .s-xi-row .rt-btn { padding: 5px 10px; }
    .s-ext-inspect .s-xi-tabs .rt-btn { font: 600 18px/1.2 var(--mono); }
    .s-ext-inspect .s-xi-pane { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; align-content: start; min-height: 0; min-width: 0; }
    .s-ext-inspect .s-xi-note { margin: 0; color: var(--rt-muted); font: 400 19px/1.38 var(--sans); }
    .s-ext-inspect .s-xi-note b, .s-ext-inspect .s-xi-note code { color: var(--rt-fg); }
    .s-ext-inspect code { font: 500 18px/1.3 var(--mono); }
    .s-ext-inspect pre.rt-code { margin: 0; font-size: 18px; line-height: 1.25; max-height: 226px; overflow: auto; }
    .s-ext-inspect .s-xi-lbl { font: 600 18px/1.2 var(--sans); color: var(--rt-muted); margin-right: 2px; }
    .s-ext-inspect .s-xi-out { margin: 0; min-height: 2.8em; max-height: 132px; overflow: auto; padding: 8px 10px; border-radius: 8px; background: rgba(255,255,255,.05); border-left: 4px solid #9198a1; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); overflow-wrap: anywhere; white-space: pre-line; }
    .s-ext-inspect .s-xi-out.ok { border-left-color: #3fb950; }
    .s-ext-inspect .s-xi-out.bad { border-left-color: #f85149; }
  `,
  build: (k) => {
    const { h, town, slide, tag, button, json } = k;
    const clone = x => JSON.parse(JSON.stringify(x));

    // ---------- Synthetic triage desk, identical in both variants ----------
    const base = {
      name: "demo/triage-desk",
      branch: { name: "main", status: "success" },
      issues: [
        { id: "i1", number: 4, title: "Login fails on Safari 17", state: "open", labels: ["bug"], assignee: "mona",
          body: "Signing in loops back to the login page on Safari 17." },
        { id: "i2", number: 5, title: "Export results as CSV", state: "open", labels: ["enhancement"], assignee: "copilot" },
        { id: "i3", number: 6, title: "Document keyboard shortcuts", state: "open", labels: ["documentation"] },
      ],
      pulls: [
        { id: "p1", number: 11, title: "Fix Safari cookie flag", state: "open", branch: "fix/safari-cookie", closes: "i1",
          checks: "failure", review: "pending", health: 48, size: 120, author: "copilot" },
        { id: "p2", number: 12, title: "CSV export button", state: "open", branch: "feat/csv-export", closes: "i2",
          checks: "success", review: "pending", health: 82, size: 260, author: "claude" },
        { id: "p3", number: 13, title: "Shortcut cheat sheet", state: "open", branch: "docs/shortcuts", closes: "i3",
          checks: "success", review: "approved", health: 91, size: 40, author: "mona" },
        { id: "p4", number: 14, title: "Faster result paging", state: "draft", branch: "perf/paging",
          checks: "running", review: "pending", health: 70, size: 480, author: "codex" },
      ],
      releases: [{ id: "rel", tag: "v1.4.0-rc.1", name: "Release candidate", state: "prerelease", assets: 3 }],
      dependencies: [
        { id: "dep1", name: "demo/session-kit", ecosystem: "npm", version: "2.3.0", latest: "2.3.4", severity: "high" },
        { id: "dep2", name: "demo/csv-writer", ecosystem: "npm", version: "1.0.0", latest: "1.2.0" },
      ],
      people: [
        { id: "dev01", avatar: "mona", label: "Ada", script: "idle" },
        { id: "dev02", avatar: "ducky", label: "Bo", script: "idle" },
      ],
    };
    let world = clone(base);
    const ACTIONS = {
      approve: s => { const p = s.pulls.find(x => x.state === "open" && x.review === "pending"); if (!p) return null; p.review = "approved"; return `Approved PR #${p.number}.`; },
      failChecks: s => { const p = s.pulls.find(x => x.state === "open" && x.checks !== "failure"); if (!p) return null; p.checks = "failure"; return `Checks failed on PR #${p.number}.`; },
      fixChecks: s => { const ps = s.pulls.filter(x => x.checks === "failure"); if (!ps.length) return null; for (const p of ps) p.checks = "success"; return `Fixed checks on ${ps.map(p => `#${p.number}`).join(", ")}.`; },
      publish: s => { const r = s.releases[0]; if (r.state !== "prerelease") return null; r.state = "published"; r.tag = "v1.4.0"; r.name = "v1.4.0"; return "Published the release as v1.4.0."; },
      patch: s => { const d = s.dependencies.find(x => x.severity); if (!d) return null; d.version = d.latest; delete d.severity; d.state = "healthy"; return `Upgraded ${d.name} to ${d.version}: alert cleared.`; },
    };

    // ---------- One manifest per tab ----------
    const MANIFESTS = {
      search: { version: 1, id: "demo.review-search", contributes: [
        { id: "needs-review", point: "picker.views", view: {
          heading: "Needs a reviewer", aliases: ["review queue", "awaiting review"],
          filter: { kind: "pull", state: "open", review: "pending" },
          secondary: { template: "{itemAuthor} · checks {itemChecks}" } } },
        { id: "risky-deps", point: "picker.views", view: {
          heading: "High-risk dependencies", aliases: ["security", "vulnerable"],
          filter: { kind: "dependency", severity: ["high", "critical"] }, secondary: "severity" } },
      ] },
      nav: { version: 1, id: "demo.review-nav", contributes: [
        { id: "prs", point: "navigation.groups", view: { kind: "pull", heading: "Review queue", order: 1,
          row: "{itemRef} {itemLabel} · checks {itemChecks} · review {itemReview}" } },
        { id: "issues", point: "navigation.groups", view: { kind: "issue", heading: "Triage", order: 2,
          row: "{itemRef} {itemLabel} · owner {itemAssignee}" } },
        { id: "deps", point: "navigation.groups", view: { kind: "dependency", heading: "Packages", order: 3,
          row: "{itemLabel} {itemVersion} → {itemLatest}" } },
      ] },
      tips: { version: 1, id: "demo.review-tips", contributes: [
        { id: "branch", point: "tooltip.fields", widget: { type: "field", target: "pull", label: "Branch", value: { field: "itemBranch" } } },
        { id: "next", point: "tooltip.fields", widget: { type: "field", target: "pull", label: "Next step",
          value: { when: { field: "itemChecks", equals: "failure" }, then: "Fix failing checks", else: "Review {itemSize}" } } },
        { id: "fixed-by", point: "tooltip.fields", widget: { type: "field", target: "issue", label: "Fixed by", value: { field: "itemRelatedPRs" } } },
      ] },
      inspector: { version: 1, id: "demo.review-notes", contributes: [
        { id: "failing-prs", point: "picker.views", view: { heading: "Failing pull requests", filter: { kind: "pull", state: "open", checks: "failure" } } },
        { id: "owner", point: "inspector.sections", widget: { type: "field", label: "Triage owner",
          visible: { field: "itemKind", equals: "issue" },
          value: { when: { field: "itemAssignee" }, then: "{itemAssignee}", else: "Unassigned: pick an owner" } } },
        { id: "hold", point: "inspector.sections", widget: { type: "section", label: "Hold the review",
          visible: { itemInPicker: "failing-prs" },
          value: { template: "Checks are failing on {itemRef}. Ask {itemAuthor} to fix them before anyone reviews." } } },
      ] },
      dialogs: { version: 1, id: "demo.ship-notes", contributes: [
        { id: "release", point: "dialog.views", view: { target: "release", rows: [
          { type: "field", label: "Ship check", value: { when: { field: "itemState", equals: "prerelease" }, then: "Not shipped: prerelease", else: "Shipped" } },
          { type: "section", label: "Before shipping", visible: { field: "itemState", equals: "prerelease" },
            value: { template: "Check the {itemAssets} assets against the release notes, then publish." } },
        ] } },
        { id: "dependency", point: "dialog.views", view: { target: "dependency", rows: [
          { type: "section", label: "Upgrade plan", visible: { field: "itemState", equals: "alert" },
            value: { template: "Bump {itemLabel} from {itemVersion} to {itemLatest}, then rerun CI on open PRs." } },
        ] } },
      ] },
      issue: { version: 1, id: "demo.issue-form", contributes: [
        { id: "goal", point: "dialog.fields", dialog: { target: "issue", control: "title", order: 10,
          label: "Goal", placeholder: "What should change?", guidance: "Name the affected feature." } },
        { id: "done", point: "dialog.fields", dialog: { target: "issue", control: "description", order: 20,
          label: "Done when", placeholder: "- [ ] Observable result" } },
        { id: "owner", point: "dialog.users", dialog: { target: "issue", control: "assignee", order: 12 } },
        { id: "tags", point: "dialog.labels", dialog: { target: "issue", control: "labels", order: 14 } },
        { id: "history", point: "dialog.timeline", dialog: { target: "issue", control: "timeline", order: 45 } },
        { id: "save-first", point: "dialog.actions", dialog: { target: "issue", control: "submit", order: 5 } },
      ] },
    };

    const game = { game: "town", seed: "ext-inspect" };
    const variants = [
      { label: "Without", config: { data: world, game } },
      { label: "With extension", config: { data: world, game, extensions: [MANIFESTS.search] } },
    ];
    let current = "search";
    function configure() {
      for (const v of variants) { v.config.data = clone(world); v.config.view = { motion: false, sound: false, minimap: { open: false } }; }
      variants[1].config.extensions = [MANIFESTS[current]];
    }
    configure();

    const out = h("p", { class: "s-xi-out", role: "status", "aria-live": "polite" }, "");
    function say(text, kind) { out.className = `s-xi-out ${kind || ""}`; out.textContent = text; }
    const withExt = () => t.index === 1;
    const t = town({ title: "demo/triage-desk", variants, initial: 1, hint: "",
      onVariant: i => {
        for (const v of variants) v.config.data = clone(world);
        say(i ? `With ${MANIFESTS[current].id}: same data and seed, one manifest added.` : "Without: built-in lists, tooltips, inspector and issue form only; same data and seed.", "ok");
      } });
    const hintEl = t.el.querySelector(".rt-hint");

    let refresh = null;
    async function act(name) {
      const msg = ACTIONS[name](world);
      if (!msg) return say("Nothing to change for that action.", "bad");
      for (const v of variants) v.config.data = clone(world);
      await t.run((v, w) => {
        const s = w.RepoTown.toState(v.world.model);
        ACTIONS[name](s);
        v.world.update(w.JSON.parse(JSON.stringify(s)));
      });
      say(`${msg} ${withExt() ? "Watch the contribution follow." : "Switch to With extension to compare."}`, "ok");
      if (refresh) setTimeout(refresh, 400);
    }
    function resetWorld() {
      world = clone(base);
      for (const v of variants) v.config.data = clone(world);
      refresh = null; t.reset();
      say("World reset: 4 PRs (1 failing checks, 2 awaiting review, 1 draft), 3 issues, a release candidate, a high-severity dependency.", "ok");
    }
    const worldBtn = (label, name, aria) => button(label, null, { "aria-label": aria, onclick: () => act(name) });
    const pane = (...children) => h("div", { class: "s-xi-pane", hidden: true }, ...children);
    const row = (label, ...children) => h("div", { class: "s-xi-row", role: "group", "aria-label": label },
      h("span", { class: "s-xi-lbl", "aria-hidden": "true" }, `${label}:`), ...children,
      label === "World" ? button("Reset", "reset", { "aria-label": "Reset the synthetic town data to its starting state", onclick: resetWorld }) : null);
    const note = (...c) => h("p", { class: "s-xi-note" }, ...c);
    const text = el => (el?.textContent || "").replace(/\s+/g, " ").trim();

    // ---------- picker.views ----------
    const readPick = (v, w, id, name) => {
      const head = text(w.document.querySelector(".ccity-pick .ccity-build-head"));
      const items = [...w.document.querySelectorAll(".ccity-pick button[data-id], .ccity-pick li button")].map(b => `• ${[...b.children].map(text).filter(Boolean).join(" — ") || text(b)}`);
      say(`${head || name}: ${items.length} result${items.length === 1 ? "" : "s"}\n${items.join("\n")}`, "ok");
    };
    const openSearch = (id, name) => t.run((v, w) => {
      v.closeInspector(); v.closeIssue();
      if (!v.guideActions().some(a => a.id === `list:${id}`)) return say(`No "${name}" search in this town: press With extension.`, "bad");
      v.guide(`list:${id}`);
      w.setTimeout(() => (v.pickingVital() === id ? readPick(v, w, id, name) : say(`${name}: no matches right now. The search stays findable in Clover.`, "ok")), 200);
      refresh = () => openSearch(id, name);
    });
    const cloverSearches = () => t.run(v => {
      const lists = v.guideActions().filter(a => a.id.startsWith("list:"));
      const mine = MANIFESTS.search.contributes.filter(c => lists.some(a => a.id === `list:${c.id}`));
      say(`Clover → Browse offers ${lists.length - mine.length} built-in searches${mine.length ? ", plus:" : " and none from an extension."}\n${mine.map(c => `• Search ${c.view.heading.toLowerCase()} (aliases: ${c.view.aliases.join(", ")})`).join("\n")}`, "ok");
    });
    const searchPane = pane(
      note(tag("implemented"), " ", h("b", {}, "Saved searches"), " join Clover → Browse with aliases. ", h("b", {}, "Needs a reviewer"),
        " shows author and checks beside each PR; ", h("b", {}, "High-risk dependencies"), " shows severity."),
      json(MANIFESTS.search, { "aria-label": "picker.views manifest" }),
      row("Search", button("Needs a reviewer", null, { "data-town-step": "", "aria-label": "Open the Needs a reviewer saved search in the town", onclick: () => openSearch("needs-review", "Needs a reviewer") }),
        button("High-risk dependencies", null, { "data-town-step": "", "aria-label": "Open the High-risk dependencies saved search in the town", onclick: () => openSearch("risky-deps", "High-risk dependencies") }),
        button("List in Clover", null, { "data-town-step": "", "aria-label": "List the searches Clover offers in this town", onclick: cloverSearches })),
      row("World", worldBtn("Approve a PR", "approve", "Approve the next open pull request awaiting review"),
        worldBtn("Patch the dependency", "patch", "Upgrade the vulnerable dependency to its latest version")));

    // ---------- navigation.groups ----------
    // The Buildings list is the town's keyboard list; it shows while focused. Pin it open for the audience.
    const PIN = ".ccity-sr[role=group]{z-index:5;inset:auto 10px 10px;width:calc(100% - 20px);height:auto;max-height:55%;overflow:auto;clip-path:none;white-space:normal;padding:6px;background:var(--_cc-bg);border:1px solid var(--_cc-line);border-radius:12px}";
    const navList = w => w.document.querySelector(".ccity-sr[role=group]");
    const showNav = () => t.run((v, w) => {
      v.closeInspector(); v.closeVital(); v.closeIssue();
      if (!w.document.getElementById("s-xi-pin")) w.document.head.append(Object.assign(w.document.createElement("style"), { id: "s-xi-pin", textContent: PIN }));
      const heads = [...(navList(w)?.querySelectorAll("h3") ?? [])].map(n => {
        let c = 0; for (let x = n.nextElementSibling; x && x.tagName !== "H3"; x = x.nextElementSibling) c++;
        return `${text(n)} (${c})`;
      });
      const first = navList(w)?.querySelector("button[data-id]");
      say(`Buildings list pinned at the bottom of the town. Headings in order:\n${heads.join(" · ")}\nFirst row: ${first ? text(first.firstChild) : "—"}`, "ok");
      refresh = showNav;
    });
    const hideNav = () => t.run((v, w) => { w.document.getElementById("s-xi-pin")?.remove(); refresh = null; say("Buildings list unpinned: it reappears when the town's keyboard focus reaches it.", "ok"); });
    const navPane = pane(
      note(tag("implemented"), " The keyboard ", h("b", {}, "Buildings list"), " gets new headings, order and row text built from item facts. ",
        "Screen readers still hear the original description after the custom row."),
      json(MANIFESTS.nav, { "aria-label": "navigation.groups manifest" }),
      row("List", button("Show Buildings list", null, { "data-town-step": "", "aria-label": "Pin the town's Buildings list open and read it", onclick: showNav }),
        button("Hide", null, { "aria-label": "Unpin the town's Buildings list", onclick: hideNav })),
      row("World", worldBtn("Approve a PR", "approve", "Approve the next open pull request awaiting review"),
        worldBtn("Fail checks", "failChecks", "Make checks fail on the next open pull request")));

    // ---------- tooltip.fields ----------
    const hover = (id, name) => t.run((v, w) => {
      v.closeInspector(); v.closeVital(); v.closeIssue();
      v.focus(id);
      w.setTimeout(() => {
        const canvas = w.document.querySelector(".ccity-gl");
        const at = v.locate(id), r = canvas?.getBoundingClientRect();
        if (!at || !r) return say(`${name} is not on screen.`, "bad");
        const sx = r.width / (canvas.clientWidth || r.width), sy = r.height / (canvas.clientHeight || r.height);
        canvas.dispatchEvent(new w.PointerEvent("pointermove", { bubbles: true, pointerId: 77, pointerType: "mouse",
          clientX: r.left + at.x * sx, clientY: r.top + at.y * sy }));
        const tip = w.document.querySelector(".ccity-tip:not([hidden])");
        const ours = new Set(MANIFESTS.tips.contributes.map(c => c.widget.label));
        const rows = [...(tip?.querySelectorAll("dt") ?? [])].map(dt => [text(dt), text(dt.nextElementSibling)]);
        const added = rows.filter(([l]) => ours.has(l)).map(([l, x]) => `+ ${l}: ${x}`);
        say(tip ? `Tooltip on ${text(tip.querySelector("strong"))}: ${rows.length - added.length} built-in facts${added.length ? ", plus:\n" + added.join("\n") : " and no extension facts."}` : `No tooltip for ${name}.`, tip ? "ok" : "bad");
      }, 700);
      refresh = () => hover(id, name);
    });
    const tipsPane = pane(
      note(tag("implemented"), " Up to three ", h("b", {}, "tooltip facts"), " join the built-in ones on hover or keyboard focus, scoped by kind. ",
        "Text only, read from the hovered item; the inspector is unchanged."),
      json(MANIFESTS.tips, { "aria-label": "tooltip.fields manifest" }),
      row("Hover", button("PR #11", null, { "data-town-step": "", "aria-label": "Hover pull request #11 and read its tooltip", onclick: () => hover("p1", "PR #11") }),
        button("PR #12", null, { "data-town-step": "", "aria-label": "Hover pull request #12 and read its tooltip", onclick: () => hover("p2", "PR #12") }),
        button("Issue #5", null, { "data-town-step": "", "aria-label": "Hover issue #5 and read its tooltip", onclick: () => hover("i2", "Issue #5") })),
      row("World", worldBtn("Fix checks", "fixChecks", "Make all failing checks pass")));

    // ---------- inspector.sections / dialog.views ----------
    const inspect = (id, name) => t.run((v, w) => {
      v.closeVital(); v.closeIssue();
      v.select(id); v.focus(id);
      if (!v.inspect(id)) return say(`${name} not found.`, "bad");
      w.setTimeout(() => {
        const d = w.document.querySelector("dialog[open], .ccity-details:not([hidden])");
        const ours = new Set(Object.values(MANIFESTS).flatMap(m => m.contributes)
          .flatMap(c => c.point === "inspector.sections" ? [c.widget.label] : c.point === "dialog.views" ? c.view.rows.map(r => r.label) : []));
        const facts = [...(d?.querySelectorAll("dt") ?? [])].map(dt => [text(dt), text(dt.nextElementSibling)]);
        const secs = [...(d?.querySelectorAll(".ccity-inspector > *") ?? [])].map(n => [text(n.firstElementChild), text(n.lastElementChild)]);
        const added = [...facts, ...secs].filter(([l]) => ours.has(l)).map(([l, x]) => `+ ${l}: ${x}`);
        // Bring the first extension section into view inside the dialog (never scroll the deck).
        const sec = [...(d?.querySelectorAll(".ccity-inspector > *") ?? [])].find(n => ours.has(text(n.firstElementChild)));
        for (let box = sec?.parentElement; sec && box && box !== d.parentElement; box = box.parentElement) {
          if (box.scrollHeight > box.clientHeight + 4) { box.scrollTop += sec.getBoundingClientRect().top - box.getBoundingClientRect().top - 60; break; }
        }
        say(`Inspector, ${name}: ${facts.length + secs.length - added.length} built-in row${facts.length + secs.length - added.length === 1 ? "" : "s"}${added.length ? ", plus:\n" + added.join("\n") : " and no extension rows."}`, d ? "ok" : "bad");
      }, 250);
      refresh = () => inspect(id, name);
    });
    const inspectBtn = (id, name) => button(name, null, { "data-town-step": "", "aria-label": `Inspect ${name} in the town`, onclick: () => inspect(id, name) });
    const inspectorPane = pane(
      note(tag("implemented"), " ", h("b", {}, "Inspector sections"), " add facts and advice to any inspected item. ",
        h("b", {}, "Hold the review"), " appears only while the PR is in the extension's ", h("b", {}, "Failing pull requests"), " search."),
      json(MANIFESTS.inspector, { "aria-label": "inspector.sections manifest" }),
      row("Inspect", inspectBtn("p1", "PR #11"), inspectBtn("p2", "PR #12"), inspectBtn("i3", "Issue #6")),
      row("World", worldBtn("Fail checks", "failChecks", "Make checks fail on the next open pull request"),
        worldBtn("Fix checks", "fixChecks", "Make all failing checks pass")));
    const dialogsPane = pane(
      note(tag("implemented"), " ", h("b", {}, "Details dialogs"), " per building kind: ordered rows for one target. ",
        "Advice shows only while the release is a prerelease or the dependency has an alert."),
      json(MANIFESTS.dialogs, { "aria-label": "dialog.views manifest" }),
      row("Inspect", inspectBtn("rel", "Release"), inspectBtn("dep1", "demo/session-kit")),
      row("World", worldBtn("Publish release", "publish", "Publish the release candidate"),
        worldBtn("Patch the dependency", "patch", "Upgrade the vulnerable dependency to its latest version")));

    // ---------- dialog.fields, .users, .labels, .timeline, .actions ----------
    const readForm = (v, w, what) => {
      const form = w.document.querySelector(".ccity-is:not([hidden]) form.ccity-is-form");
      if (!form) return say("The issue form did not open.", "bad");
      const order = [], hints = [];
      let buttons = "";
      for (const n of form.children) {
        if (n.hidden) continue;
        if (n.tagName === "LABEL") {
          const input = w.document.getElementById(n.htmlFor);
          order.push(text(n));
          if (input?.placeholder) hints.push(`${text(n)} placeholder: “${input.placeholder}”`);
        } else if (n.matches("small")) { if (text(n)) hints.push(`hint: ${text(n)}`); }
        else if (n.classList.contains("ccity-is-fields")) order.push(text(n.querySelector("label")));
        else if (n.classList.contains("ccity-is-actions")) buttons = [...n.querySelectorAll("button, a")].filter(b => !b.closest("[hidden]") && text(b)).map(text).join(" · ");
        else if (/timeline/.test(n.className)) order.push("Timeline");
        else if (n.getAttribute("aria-label")) order.push(n.getAttribute("aria-label"));
      }
      say(`${what}: ${order.filter(Boolean).join(" → ")}\nButtons: ${buttons}${hints.length ? `\n${hints.join("; ")}` : ""}`, "ok");
    };
    const openForm = (edit) => t.run((v, w) => {
      v.closeInspector(); v.closeVital(); v.closeIssue();
      const ok = edit ? v.editIssue("i1") : v.newIssue();
      if (!ok) return say("Issue form unavailable in this town.", "bad");
      w.setTimeout(() => readForm(v, w, edit ? "Editing issue #4" : "New issue"), 400);
      refresh = null;
    });
    const issuePane = pane(
      note(tag("implemented"), " Five points arrange the ", h("b", {}, "issue form"), ": rename title and description with guidance (",
        h("code", {}, "dialog.fields"), "), lift assignee (", h("code", {}, "dialog.users"), ") and labels (", h("code", {}, "dialog.labels"),
        "), move the timeline (", h("code", {}, "dialog.timeline"), ") and the save button (", h("code", {}, "dialog.actions"), "). Controls and rules stay RepoTown's."),
      json(MANIFESTS.issue, { "aria-label": "dialog.fields, dialog.users, dialog.labels, dialog.timeline and dialog.actions manifest" }),
      row("Form", button("New issue", null, { "data-town-step": "", "aria-label": "Open the new issue form in the town and read its layout", onclick: () => openForm(false) }),
        button("Edit issue #4", null, { "data-town-step": "", "aria-label": "Open issue #4 in the issue form and read its layout", onclick: () => openForm(true) }),
        button("Close", null, { "aria-label": "Close the issue form", onclick: () => t.run(v => { v.closeIssue(); say("Issue form closed.", "ok"); }) })));

    const PANES = [
      ["search", "picker.views", searchPane, "Open a saved search: Without has none; With lists only matching items, with the extension's extra text."],
      ["nav", "navigation.groups", navPane, "Show the Buildings list: compare headings, order and row text (bottom of the town)."],
      ["tips", "tooltip.fields", tipsPane, "Hover a building: With adds Branch and Next step to PR tooltips and Fixed by to issues."],
      ["inspector", "inspector.sections", inspectorPane, "Inspect a PR or issue: With adds a triage owner and a review hold for failing PRs."],
      ["dialogs", "dialog.views", dialogsPane, "Inspect the release or dependency: With adds a ship check and shipping or upgrade advice."],
      ["issue", "dialog.fields +4", issuePane, "Open the issue form: compare field names, hints and the order of controls and buttons."],
    ];
    const tabs = PANES.map(([key, point], i) => button(point, null, { "aria-pressed": String(i === 0), "aria-label": `Show the ${point.replace("+4", "and four more dialog")} contribution`, onclick: () => showTab(key) }));
    function showTab(key, reload = true) {
      current = key; refresh = null;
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
      title: "Search, tooltip and inspector extensions surface the facts your team triages by",
      lede: "Ten points, six tabs: each adds one manifest to the same triage town. Compare Without and With, then change the world.",
      layout: "narrow",
      side: [
        h("div", { class: "s-xi-row s-xi-tabs", role: "group", "aria-label": "Contribution point" }, ...tabs),
        searchPane, navPane, tipsPane, inspectorPane, dialogsPane, issuePane,
        out,
      ],
      towns: [t],
      stateTabs: tabs, statePanels: PANES.map(p => p[2]),
      enter: () => { world = clone(base); showTab(current, false); say("Pick a tab, then compare Without and With extension or change the world."); },
      leave: () => { refresh = null; },
      notes: "Synthetic town demo/triage-desk: three open issues (one bug assigned to an avatar, one assigned to Copilot, one unassigned), four pull requests that close them (one failing checks, two awaiting review, one draft), a release candidate with three assets, a dependency with a high-severity alert and an outdated one. Two variants share data and seed; With extension adds one manifest chosen by the tab. picker.views adds two saved searches with aliases and extra text per result, listed by Clover. navigation.groups renames, reorders and rewrites rows of the keyboard Buildings list. tooltip.fields adds a branch and a next step to pull request tooltips and the fixing pull request to issue tooltips. inspector.sections adds a triage owner to issues and a review hold shown only while a pull request is in the extension's failing search. dialog.views adds a ship check and shipping advice to the release and an upgrade plan to the alerting dependency. dialog.fields, dialog.users, dialog.labels, dialog.timeline and dialog.actions rename the issue title and description with guidance, move assignee and labels up, move the timeline down and put the save button first. World buttons approve, fail or fix checks, publish the release and patch the dependency so each contribution follows the change. All values are synthetic.",
    });
    sl.el.classList.add("s-ext-inspect");
    return sl;
  },
});
