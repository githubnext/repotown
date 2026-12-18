window.CracktroDeck.slide({
  id: "ext-map",
  css: `
    .rt.rt-narrow.s-ext-map .rt-body { grid-template-columns: 600px 1fr; }
    .s-ext-map .rt-side { gap: 12px; min-height: 0; }
    /* The steps drive this town, so its Play/Reset/Open toolbar is removed; clicking the town still plays it. */
    .s-ext-map .rt-town > .rt-bar { display: none; }
    .s-ext-map .rt-town.rt-has-hint { grid-template-rows: minmax(0, 1fr) auto; }
    .s-ext-map [hidden] { display: none !important; }
    .s-ext-map .s-xm-head { display: flex; align-items: center; gap: 10px; margin: 0; color: var(--rt-muted); font: 600 18px/1.2 var(--sans); }
    .s-ext-map .rt-tag.illustrative { color: var(--rt-yellow); text-transform: uppercase; font: 700 15px/1.2 var(--mono); padding: 3px 10px; }
    .s-ext-map .s-xm-path { list-style: none; margin: 0; padding: 0; display: grid; gap: 0; }
    .s-ext-map .s-xm-node { display: grid; grid-template-columns: 76px 1fr auto; align-items: center; gap: 10px; padding: 7px 12px;
      border: 2px solid var(--rt-line); border-radius: 10px; background: var(--rt-panel); transition: opacity .3s, border-color .3s; }
    .s-ext-map .s-xm-node b { font: 700 20px/1.1 var(--mono); color: var(--rt-fg); }
    .s-ext-map .s-xm-node span { font: 400 19px/1.2 var(--sans); color: var(--rt-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .s-ext-map .s-xm-node em { font: 600 16px/1.2 var(--mono); font-style: normal; color: var(--rt-muted); white-space: nowrap; }
    .s-ext-map .s-xm-node.fail { border-color: var(--rt-red); }
    .s-ext-map .s-xm-node.fail em { color: var(--rt-red); }
    .s-ext-map .s-xm-node.goal { border-style: dashed; }
    .s-ext-map .s-xm-node.blocker em { color: var(--rt-yellow); }
    .s-ext-map .s-xm-path[data-step]:not([data-step="0"]) .s-xm-node:not(.on) { opacity: .5; }
    .s-ext-map .s-xm-node.on { border-color: var(--rt-accent, var(--rt-purple)); box-shadow: inset 6px 0 0 var(--rt-accent, var(--rt-purple)); }
    .s-ext-map .s-xm-node.on.fail { border-color: var(--rt-red); box-shadow: inset 6px 0 0 var(--rt-red); }
    .s-ext-map .s-xm-link { margin: 0 0 0 34px; padding: 2px 0 2px 18px; border-left: 3px dashed var(--rt-yellow); color: var(--rt-muted); font: 500 16px/1.2 var(--mono); }
    .s-ext-map .s-xm-why { margin: 6px 0 0; min-height: 36px; padding: 6px 10px; border-left: 4px solid var(--rt-red); color: var(--rt-fg); font: 600 18px/1.3 var(--sans); }
    .s-ext-map .s-xm-steps { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
    .s-ext-map .s-xm-steps .rt-card { padding: 8px 10px; text-align: left; font: inherit; color: var(--rt-fg); }
    .s-ext-map .s-xm-steps .rt-card b { font: 700 18px/1.15 var(--sans); }
    .s-ext-map .s-xm-steps .rt-card small { font: 400 15px/1.2 var(--mono); color: var(--rt-muted); }
    .s-ext-map .s-xm-out { margin: 0; min-height: 2.6em; padding: 8px 10px; border-radius: 8px; background: var(--rt-panel); border-left: 4px solid var(--rt-muted);
      color: var(--rt-fg); font: 400 18px/1.35 var(--sans); overflow-wrap: anywhere; white-space: pre-line; }
    .s-ext-map .s-xm-out.ok { border-left-color: var(--rt-green); }
    .s-ext-map .s-xm-out.bad { border-left-color: var(--rt-red); }
    .s-ext-map details { color: var(--rt-muted); font: 400 18px/1.35 var(--sans); }
    .s-ext-map details summary { cursor: pointer; font-weight: 600; }
    .s-ext-map .rt-side { position: relative; }
    /* The optional detail opens over the side column, so it never pushes the path off the stage. */
    .s-ext-map details[open] { position: absolute; inset: 0; z-index: 2; display: grid; grid-template-rows: auto auto minmax(0, 1fr); gap: 10px;
      padding: 12px; border: 2px solid var(--rt-line); border-radius: 10px; background: var(--rt-panel); }
    .s-ext-map details .rt-code { min-height: 0; margin: 0; overflow: auto; font-size: 15px; }
    .s-ext-map .s-xm-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .s-ext-map .s-xm-row .rt-btn { padding: 5px 10px; }
    .s-ext-map pre.rt-code { margin: 0; font-size: 16px; line-height: 1.25; max-height: 220px; overflow: auto; }
    .still .s-ext-map .s-xm-node, .motion-off .s-ext-map .s-xm-node { transition: none !important; }
    @media (prefers-reduced-motion: reduce) { .s-ext-map .s-xm-node { transition: none !important; } }
  `,
  build: (k) => {
    const { h, town, slide, tag, button, json } = k;
    const clone = x => JSON.parse(JSON.stringify(x));

    // ---------- Synthetic release train ----------
    const base = {
      name: "demo/release-train",
      branch: { name: "main", status: "success" },
      issues: [
        { id: "i1", number: 1, title: "Ship v2.0", state: "open", labels: ["epic"] },
        { id: "i2", number: 2, title: "Move settings to the new store", state: "open", related: [{ relation: "parent", ref: "#1" }] },
        { id: "i3", number: 3, title: "Sync offline edits", state: "open", related: [{ relation: "parent", ref: "#1" }, { relation: "blockedBy", ref: "#2" }] },
        { id: "i4", number: 4, title: "Write the v2.0 upgrade guide", state: "open", related: [{ relation: "parent", ref: "#1" }, { relation: "blockedBy", ref: "#3" }] },
        { id: "i5", number: 5, title: "Footer typo", state: "open", labels: ["docs"] },
      ],
      pulls: [
        { id: "p6", number: 6, title: "Settings store adapter", state: "open", closes: "i2", checks: "failure", review: "pending", health: 42, size: 620, author: "copilot" },
        { id: "p7", number: 7, title: "Offline edit queue", state: "open", closes: "i3", checks: "success", review: "changes", health: 68, size: 340, author: "claude" },
        { id: "p8", number: 8, title: "Upgrade guide draft", state: "draft", closes: "i4", checks: "running", review: "pending", health: 81, size: 90, author: "mona" },
        { id: "p9", number: 9, title: "Fix footer typo", state: "open", closes: "i5", checks: "success", review: "approved", health: 93, size: 4, author: "codex" },
        { id: "p10", number: 10, title: "Release scaffolding", state: "merged", checks: "success", review: "approved", health: 88, size: 210, author: "mona" },
      ],
      runs: [{ id: "r1", number: 31, name: "CI", status: "failure", for: "p6" }],
      agents: [{ id: "a1", number: 2, name: "Release notes writer", engine: "copilot", status: "running", for: "i4" }],
      releases: [{ id: "rel", tag: "v2.0.0-rc.1", name: "Release candidate", state: "prerelease", assets: 2 }],
      dependencies: [{ id: "dep", name: "demo/storage-kit", version: "3.1.0", latest: "4.0.0", state: "outdated" }],
      people: [
        { id: "dev01", avatar: "mona", label: "Ada", script: "idle" },
        { id: "dev02", avatar: "ducky", label: "Bo", script: "idle" },
      ],
    };

    const MANIFESTS = {
      layers: { version: 1, id: "demo.release-map", contributes: [
        { id: "review", point: "minimap.layers", layer: {
          name: "Review state", hint: "Open and draft PRs by review decision", list: true,
          query: "SELECT title, review AS status FROM pulls WHERE state IN ('open', 'draft')",
          tones: { approved: "ok", changes: "fail", pending: "warn" },
          legend: "Brightest: approved · medium: changes requested · faint: pending",
          town: { levels: { approved: 1, changes: 0.6, pending: 0.3 }, tint: 0.5 }, empty: "No open pull requests" } },
        { id: "size", point: "minimap.layers", layer: {
          name: "PR size", hint: "Lines changed per open PR", list: true,
          query: "SELECT title, size AS value FROM pulls WHERE state IN ('open', 'draft')",
          palette: { name: "cividis", min: 0, max: 800 },
          legend: "Lines changed, 0 to 800: lighter means bigger", town: { tint: 0.5 }, empty: "No open pull requests" } },
      ] },
      attention: { version: 1, id: "demo.release-triage", contributes: [
        { id: "rules", point: "minimap.attention", view: { rules: [
          { when: "failing", kind: "pull", tone: "fail", reason: "Checks failed: fix before the release" },
          { when: "failing", kind: "run", tone: "fail", reason: "Release pipeline failed: read the logs" },
          { when: "poorHealth", kind: "pull", tone: "warn", reason: "Health {health}: repair before merging" },
          { when: "outdated", tone: "info", reason: "Outdated: upgrade after the release" },
        ] } },
      ] },
      streets: { version: 1, id: "demo.release-paths", contributes: [
        { id: "path", point: "city.layers", layer: { name: "Release path", tone: "warn", enabled: true, relations: ["blocks", "parent"] } },
        { id: "shipping", point: "city.layers", layer: { name: "Shipping PRs", tone: "ok", enabled: true, relations: ["closes"] } },
        { id: "candidate", point: "city.layers", layer: { name: "Bound for v2.0.0", tone: "info", enabled: false,
          connections: [{ from: "#9", to: "rel" }, { from: "#10", to: "rel" }] } },
        { id: "agents", point: "city.layers", layer: { name: "Agent work", tone: "agent", enabled: false, relations: ["for"] } },
      ] },
      bars: { version: 1, id: "demo.review-load", contributes: [
        { id: "size", point: "city.bars", view: {
          query: "SELECT size AS value FROM pulls WHERE state IN ('open', 'draft')", max: 400,
          bands: [{ min: 0, tone: "ok" }, { min: 50, tone: "warn" }, { min: 100, tone: "fail" }] } },
        { id: "done", point: "city.bars", view: { query: "SELECT id FROM pulls WHERE state = 'merged'", bands: [] } },
      ] },
      lots: { version: 1, id: "demo.release-lots", contributes: [
        { id: "plan", point: "lots.actions", view: { kind: "issue", order: 1, label: "Plan release work", aboutLabel: "Plan release work on {label}",
          icon: "rocket", hint: "File an issue for the v2.0 milestone" } },
        { id: "ask", point: "lots.actions", view: { kind: "task", order: 2, label: "Ask Copilot to help ship", icon: "copilot",
          hint: "Start a simulated agent session on this lot" } },
        { id: "automate", point: "lots.actions", view: { kind: "agent", order: 3, label: "Automate a release chore", icon: "workflow",
          hint: "Build an agentic workflow for the release" } },
      ] },
    };

    // The Release path in the data: the epic's sub-issues ordered along their blockers, and the open PR that closes the first one.
    function releasePath(s) {
      const find = ref => s.issues.find(i => i.id === ref || `#${i.number}` === ref || i.ref === ref);
      const links = (i, rel) => (i.related ?? []).filter(r => r.relation === rel).map(r => find(r.ref ?? r.id)).filter(Boolean);
      const epic = s.issues.find(i => i.labels?.includes("epic"));
      const kids = s.issues.filter(i => i.state === "open" && links(i, "parent").includes(epic));
      const chain = [];
      let next = kids.find(i => !links(i, "blockedBy").some(b => kids.includes(b)));
      while (next && !chain.includes(next)) { chain.push(next); next = kids.find(i => links(i, "blockedBy").includes(chain.at(-1))); }
      const pull = chain[0] && s.pulls.find(p => p.closes === chain[0].id && p.state !== "merged");
      return { epic, chain, pull, release: s.releases?.[0] };
    }

    const MAIN = [MANIFESTS.streets, MANIFESTS.attention];
    const game = { game: "town", seed: "ext-map" };
    const view = { motion: false, sound: false, minimap: { open: false } };
    const withVariant = { label: "With extensions", config: { data: clone(base), game, view, extensions: [...MAIN, MANIFESTS.layers, MANIFESTS.bars, MANIFESTS.lots] } };
    const plainVariant = { label: "Without", config: { data: clone(base), game, view } };
    const variants = [withVariant];
    const plain = () => variants[0] === plainVariant;

    const out = h("p", { class: "s-xm-out", role: "status", "aria-live": "polite" }, "");
    function say(text, kind) { out.className = `s-xm-out ${kind || ""}`; out.textContent = text; }

    // ---------- The path diagram: drawn from the data before the town loads, refreshed from the running town ----------
    const path = h("div", { class: "s-xm-path", role: "list", "data-step": "0", "aria-label": "Release path from the v2.0 epic down to what holds it" });
    const why = h("p", { class: "s-xm-why", style: { visibility: "hidden" } });
    const nodes = {};
    let current = base, drawn = "";
    function node(id, label, title, status, cls) {
      const li = h("div", { class: `s-xm-node ${cls}`, role: "listitem", "data-id": id }, h("b", {}, label), h("span", {}, title), h("em", {}, status));
      nodes[id] = li;
      return li;
    }
    const link = text => h("div", { class: "s-xm-link", "aria-hidden": "true" }, text);
    function drawPath(s) {
      current = s;
      const { epic, chain, pull, release } = releasePath(s);
      const key = JSON.stringify([epic, chain, pull, release].flat().map(x => x && [x.id, x.title, x.checks, x.tag]));
      if (key === drawn) return mark(Number(path.dataset.step));
      drawn = key;
      // Read from the release down to its cause; each row is revealed at the step that reaches it.
      const items = [];
      const at = (el, n) => (el.dataset.reveal = String(n), el);
      if (epic) items.push(at(node(epic.id, `#${epic.number}`, epic.title, release ? release.tag : "release", "goal"), 0));
      [...chain].reverse().forEach((i, n, all) => {
        items.push(at(link(n ? "blocked by ↓" : "waits on ↓"), 1));
        items.push(at(node(i.id, `#${i.number}`, i.title, n < all.length - 1 ? `blocked by #${all[n + 1].number}` : "first blocker", n < all.length - 1 ? "" : "blocker"), 1));
      });
      if (pull) items.push(at(link(`PR to close #${chain[0]?.number} ↓`), 3), at(node(pull.id, `PR #${pull.number}`, pull.title,
        pull.checks === "failure" ? "✗ checks failed" : `checks ${pull.checks}`, pull.checks === "failure" ? "fail" : ""), 3));
      const step = path.dataset.step;
      path.replaceChildren(...items);
      mark(Number(step));
    }

    // ---------- Four steps that follow the path in the running town ----------
    const t = town({ edit: true, title: "demo/release-train", variants, hint: "demo/release-train · Click the town to play; Shift+Esc returns to the slides." });
    const wireBox = (w, id) => w.document.querySelector(`input[data-layer="demo.release-paths:${id}"]`);
    function setWires(w, on) {
      for (const id of ["path", "shipping", "candidate", "agents"]) {
        const box = wireBox(w, id), want = on.includes(id);
        if (box && box.checked !== want) { box.checked = want; box.dispatchEvent(new w.Event("change")); }
      }
    }
    const wires = (w, id) => wireBox(w, id)?.parentElement?.lastElementChild?.textContent || "0";
    const state = (v, w) => w.RepoTown.toState(v.world.model);
    const after = ms => new Promise(r => setTimeout(r, ms));

    // The reason the release Attention manifest authors for a pull request, read from the same rules the town runs.
    function authored(pull) {
      const when = pull && { failing: pull.checks === "failure", poorHealth: pull.health < 50 };
      const rule = when && MANIFESTS.attention.contributes[0].view.rules.find(r => r.kind === "pull" && when[r.when]);
      return rule?.reason.replace(/\{(\w+)\}/g, (_, k) => pull[k] ?? "");
    }
    let step = 0;
    function mark(n) {
      path.dataset.step = String(n);
      const { epic, chain, pull } = releasePath(current);
      const on = [[], [epic, ...chain], [chain[0]], [pull, chain[0]], [pull]][n] ?? [];
      for (const [id, li] of Object.entries(nodes)) li.classList.toggle("on", on.some(x => x?.id === id));
      // #2 earns its "first blocker" label only when the walk reaches it.
      const first = chain[0] && nodes[chain[0].id]?.querySelector("em");
      if (first) first.textContent = n >= 2 ? "first blocker" : "open";
      if (chain[0]) nodes[chain[0].id]?.classList.toggle("blocker", n >= 2);
      // Unreached rows keep their space, so the diagram grows downward without moving the steps.
      for (const el of path.children) el.style.visibility = Number(el.dataset.reveal) <= n ? "visible" : "hidden";
      // Reserve the line so the step cards never jump when the reason appears.
      why.style.visibility = n === 4 && why.textContent ? "visible" : "hidden";
    }
    // What the data already says, shown at once (before the town loads); the running town then adds its own reading.
    function preview(n) {
      const { epic, chain, pull } = releasePath(current);
      const first = chain[0];
      return [
        `${epic.title} (#${epic.number}) is waiting on something, but the built-in streets don't say what. Press Next to light the manifest's Release path.`,
        `Epic #${epic.number} waits on ${[...chain].reverse().map(i => `#${i.number}`).join(" ← ")}. Lighting its Release path wires…`,
        `#${first.number} is first in the chain: it blocks #${chain[1]?.number ?? epic.number}, so nothing downstream can finish first.`,
        pull ? `PR #${pull.number} would close #${first.number} when merged. In the data: checks ${pull.checks === "failure" ? "failing" : pull.checks}, review ${pull.review}.` : `No open pull request would close #${first.number}.`,
        authored(pull) ? `The release Attention manifest's rule for PR #${pull.number}: "${authored(pull)}". Opening the Map to read it from the town…`
          : "No authored Attention rule matches that pull request.",
      ][n];
    }
    async function apply(n) {
      step = n;
      mark(n);
      if (plain()) { variants[0] = withVariant; compare.setAttribute("aria-pressed", "false"); t.reset(); }
      if (n === 4 && !why.textContent) { const r = authored(releasePath(current).pull); why.textContent = r ? `Attention rule: ${r}` : ""; mark(4); }
      say(preview(n), n === 3 && releasePath(current).pull?.checks === "failure" ? "bad" : "ok");
      // An invisible, finite animation keeps the step unsettled while the town answers, so captures show its reading.
      const pulse = out.animate?.({ outlineColor: ["transparent", "transparent"] }, { duration: 8000 });
      try { await reading(n); } finally { pulse?.cancel(); }
    }
    function reading(n) {
      return t.run(async (v, w) => {
        if (step !== n) return;
        const s = state(v, w);
        drawPath(s);
        const { epic, chain, pull } = releasePath(s);
        setWires(w, n === 0 ? [] : n >= 3 ? ["path", "shipping"] : ["path"]);
        v.closeIssue?.();
        if (n !== 4) v.minimap(false);
        if (n === 0) { v.select(null); v.fitEntities([epic, ...chain, pull].filter(Boolean).map(x => x.id)); return say(preview(0), "ok"); }
        if (n === 1) {
          v.select(epic.id); v.fitEntities([epic, ...chain].map(x => x.id));
          await after(400);
          if (step !== n) return;
          return say(`Release path on, epic #${epic.number} selected: ${wires(w, "path")} wires join ${chain.map(i => `#${i.number}`).join(", ")} to it. Unrelated wires dim.`, "ok");
        }
        if (n === 2) {
          const [first, second] = chain;
          v.select(first.id); v.focus(first.id);
          return say(`#${first.number} has no open blocker of its own, but ${second ? `it blocks #${second.number}, and the chain runs on to the epic` : "it holds the epic"}. Nothing downstream can finish first.`, "ok");
        }
        if (n === 3) {
          if (!pull) return say(`No open pull request would close #${chain[0].number}.`, "bad");
          v.select(pull.id); v.focus(pull.id);
          await after(400);
          if (step !== n) return;
          return say(`PR #${pull.number} would close #${chain[0].number} (Shipping PRs wire). In the running town: checks ${pull.checks === "failure" ? "failing" : pull.checks}, review ${pull.review}.`, pull.checks === "failure" ? "bad" : "ok");
        }
        if (n === 4) {
          v.select(pull.id);
          v.minimap(true); v.minimapLayer("attention");
          const map = w.document.querySelector(".ccity-minimap canvas");
          map?.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter" }));
          await after(200);
          if (step !== n) return;
          const items = [...w.document.querySelectorAll(".ccity-map-data li")].map(li => li.textContent.trim());
          const reason = items.find(x => x.includes(pull.title));
          why.textContent = reason ? `Attention: ${reason.replace(pull.title, "").replace(/^[\s:·—-]+/, "")}` : "Attention: no reason shown for this pull request";
          mark(4);
          return say(reason ? `The Map's Attention layer flags PR #${pull.number} with the release rule's reason, in words.` : "Attention has no reading for that pull request.", reason ? "ok" : "bad");
        }
      });
    }
    const STEPS = [
      ["Light the path", "epic #1", "Select epic #1 and light the Release path"],
      ["Find the blocker", "first in chain", "Select the first blocker on the Release path"],
      ["See what holds it", "closing PR", "Select the pull request that would close the first blocker"],
      ["Read the reason", "Attention", "Open the Map's Attention layer and read why the pull request blocks the release"],
    ];
    const cards = STEPS.map(([name, sub, label], i) => h("button", { type: "button", class: "rt-card", "aria-pressed": "false",
      "aria-label": `${name}: ${label}`, onclick: () => apply(i + 1) }, h("b", {}, name), h("small", {}, sub)));

    // ---------- Optional detail: the manifests and the other map points ----------
    const MAPPED = [
      ["Review state", "Map layer from SQL, with a legend", (v) => { v.minimap(true); v.minimapLayer("review"); }],
      ["PR size", "Cividis Map layer, colour-blind safe", (v) => { v.minimap(true); v.minimapLayer("size"); }],
      ["Build menu", "lots.actions relabels empty-lot choices", (v) => { v.minimap(false); v.select(null); v.buildMenu(); }],
    ];
    const compare = button("Compare without extensions", null, { "aria-pressed": "false",
      "aria-label": "Compare without extensions: reload the same data and seed with built-in layers only", onclick: () => {
        variants[0] = plain() ? withVariant : plainVariant;
        compare.setAttribute("aria-pressed", String(plain()));
        t.reset();
        say(plain() ? "Without: same data and seed, built-in streets only. No Release path is drawn until a player enables layers." : "With extensions: Release path restored.", "ok");
      } });
    // Build the disclosure body only while it is open, so a closed disclosure adds no hidden overflow.
    const row = h("div", { class: "s-xm-row", role: "group", "aria-label": "More map points" }, compare,
      ...MAPPED.map(([name, hint, fn]) => button(name, null, { "aria-label": `${name}: ${hint}`, onclick: () => {
        if (plain()) return say("Press Compare again to restore the extensions first.", "bad");
        t.run(v => { fn(v); say(`${name}: ${hint}.`, "ok"); });
      } })));
    const source = () => json(MAIN, { "aria-label": "The two manifests: city.layers street layers and minimap.attention rules" });
    const summary = h("summary", {}, "The two manifests, and three more map points");
    const more = h("details", { ontoggle: () => more.replaceChildren(summary, ...(more.open ? [row, source()] : [])) }, summary);

    drawPath(base);
    const sl = slide({
      group: "extend",
      kicker: "Extending RepoTown",
      title: "Map layers expose what's holding up v2.0",
      lede: "Same synthetic town, extensions added: start at the v2.0 epic and follow its Release path down to what holds it.",
      layout: "narrow",
      side: [
        h("p", { class: "s-xm-head" }, tag("illustrative"), "Release path in demo/release-train"),
        path, why,
        h("div", { class: "s-xm-steps", role: "group", "aria-label": "Follow the release path" }, ...cards),
        out, more,
      ],
      towns: [t],
      restoreOverview: () => apply(0),
      enter: () => {
        variants[0] = withVariant;
        compare.setAttribute("aria-pressed", "false");
        why.textContent = "";
        drawPath(base);
        apply(0);
      },
      notes: [
        "What: A street-layer manifest adds a Release path (blockers plus sub-issues) and a second manifest adds release-specific Attention reasons to the synthetic demo/release-train town; the steps follow that path from epic #1 to the first blocker, #2, and to PR #6, whose checks failed.",
        "Why: The same data and seed already contain the chain; the extension only decides what the town draws and how it explains it, so the player can see which work blocks the release and why, in words.",
        "When: Use it to show that map and street contributions change reading, not outcomes: checks stay red until someone fixes them. All data is illustrative; the manifests and other map points are under the disclosure.",
      ].join("\n"),
    });
    sl.el.classList.add("s-ext-map");
    return sl;
  },
});
