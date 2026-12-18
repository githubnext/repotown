window.CracktroDeck.slide({
  id: "play-loop",
  css: `
    .s-play-loop .rt-side { gap: 14px; }
    .s-play-loop .s-pl-loop { display: block; width: 100%; height: auto; }
    .s-play-loop .s-pl-loop text { font-family: var(--sans); fill: var(--rt-fg); }
    .s-play-loop .s-pl-loop .node rect { fill: var(--rt-panel); stroke: var(--rt-line); stroke-width: 2; }
    .s-play-loop .s-pl-loop .node .name { font-size: 22px; font-weight: 600; }
    .s-play-loop .s-pl-loop .node .sub { font-size: 18px; fill: var(--rt-muted); }
    .s-play-loop .s-pl-loop .node.done rect { stroke: var(--rt-muted); stroke-dasharray: 6 5; }
    .s-play-loop .s-pl-loop .node.now rect { fill: #0d2a17; stroke: var(--rt-green); stroke-width: 6; }
    .s-play-loop .s-pl-loop .node.now .name { font-weight: 800; }
    .s-play-loop .s-pl-loop .marker { font: 700 18px/1 var(--mono); fill: var(--rt-green); }
    .s-play-loop .s-pl-loop .edge { stroke: var(--rt-muted); stroke-width: 2.5; fill: none; }
    .s-play-loop .s-pl-loop .back { font-size: 18px; fill: var(--rt-muted); }
    .s-play-loop .s-pl-stage { border: 2px solid var(--rt-line); border-radius: 14px; padding: 14px 18px; background: var(--rt-panel);
      display: grid; gap: 8px; font-size: 20px; line-height: 1.35; }
    .s-play-loop .s-pl-stage h3 { margin: 0; font: 700 22px/1.2 var(--sans); color: var(--rt-fg); }
    .s-play-loop .s-pl-stage p { color: var(--rt-muted); }
    .s-play-loop .s-pl-stage b { color: var(--rt-fg); }
    .s-play-loop .s-pl-state { margin: 0; white-space: pre-line; min-height: 2.8em; color: var(--rt-fg); font: 500 18px/1.4 var(--mono); }
    .s-play-loop .s-pl-ctl { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .s-play-loop .s-pl-ctl .rt-btn[disabled] { opacity: .5; cursor: default; }
    .s-play-loop .s-pl-gap { display: flex; gap: 10px; align-items: baseline; color: var(--rt-muted); font-size: 19px; line-height: 1.35; }
  `,
  build: (k) => {
    const { h, s, town, slide, tags, tag, button } = k;
    const people = [
      { id: "dev01", avatar: "mona", label: "Ada", script: "idle" },
      { id: "dev02", avatar: "ducky", label: "Bo", script: "idle" },
    ];
    const base = playbooks => ({
      // The clock starts paused, so buildings must not wait for an entrance animation.
      view: { motion: false },
      data: {
        name: "demo/lighthouse",
        branch: { name: "main", status: "success" },
        issues: [{ id: "i1", number: 7, title: "Add a dark theme", state: "open", labels: ["enhancement"],
          body: "Offer a dark theme that follows the system setting.", work: { domain: "ui", regions: ["theme"] } }],
        pulls: [],
        people,
      },
      game: { game: "town", seed: "play-loop", simulation: { meetings: [],
        developers: { dev01: { skills: { ui: 85 } }, dev02: { skills: { ui: 80 } } } } },
      playbooks,
    });
    const VARIANTS = [
      { label: "Assign to Copilot", flags: ["cityTime"], config: base([{ manifest: "town.review", developers: ["dev01", "dev02"] }]) },
      { label: "Resident codes", flags: ["cityTime"], config: base([{ manifest: "town.code", developers: ["dev01"] }, { manifest: "town.review", developers: ["dev02"] }]) },
    ];
    let copilot = true;
    const t = town({ edit: true, title: "demo/lighthouse", variants: VARIANTS,
      onVariant: i => { copilot = i === 0; boot(); } });

    const STAGES = [
      { name: "Issue", sub: "zoned plot",
        what: () => "Issue #7 is a zoned plot: planned work, nothing built yet.",
        you: ["File issues: press ", h("b", {}, "I"), ", or click a free lot → ", h("b", {}, "Issue"), "."] },
      { name: "Assign", sub: () => copilot ? "to Copilot" : "to a resident",
        what: () => copilot ? "You set the assignee to Copilot. The coding agent walks to the plot." : "Ada's Code playbook claims the issue. She walks to the plot.",
        you: () => copilot ? ["Click the plot → ", h("b", {}, "Edit issue"), " → Assignee ", h("b", {}, "Copilot"), "."]
          : ["Give a resident ", h("b", {}, "Code an open issue"), " at its playbook crafting table."] },
      { name: "Build", sub: "PR rises",
        what: () => copilot ? "Copilot opens a draft pull request linked to #7. Beams rise on a lot." : "Ada edits simulated files on a branch and opens a pull request linked to #7.",
        you: ["Select the construction to follow it; comment on the issue from its timeline."] },
      { name: "Checks", sub: "passing or absent",
        what: () => "The PR is open for review. By default, checks must pass if present. This town has no PR workflow.",
        you: ["If they fail, enable ", h("b", {}, "Investigate failing PRs"), " or ", h("b", {}, "Repair findings"), " for residents."] },
      { name: "Review", sub: "resident review",
        what: () => copilot ? "A resident arrives at the construction to review Copilot's work." : "Bo arrives at the construction to review Ada's work.",
        you: ["Choose who reviews with ", h("b", {}, "Review open PRs"), "; requested changes go to ", h("b", {}, "Repair findings"), "."] },
      { name: "Merge", sub: "building lit",
        what: () => "A resident approves the PR. It merges, closes #7 and lights up the building.",
        you: ["This town merges automatically after approval with passing or absent checks. The ", h("b", {}, "Merge"), " button is for live repositories."] },
    ];
    const TOTAL = STAGES.length - 1;
    const val = x => typeof x === "function" ? x() : x;

    // Loop diagram: Issue → Assign → Build on top, Checks → Review → Merge underneath (right to left), Merge loops back.
    const POS = [[20, 34], [258, 34], [496, 34], [496, 158], [258, 158], [20, 158]];
    const W = 204, H = 74;
    const nodes = STAGES.map((st, i) => {
      const [x, y] = POS[i];
      const sub = s("text", { class: "sub", x: x + W / 2, y: y + 56, "text-anchor": "middle" });
      const name = s("text", { class: "name", x: x + W / 2, y: y + 30, "text-anchor": "middle" });
      const mark = s("text", { class: "marker", x: x + W / 2, y: i < 3 ? y - 12 : y + H + 26, "text-anchor": "middle" });
      const g = s("g", { class: "node" }, s("rect", { x, y, width: W, height: H, rx: 14 }), name, sub, mark);
      return { g, name, sub, mark };
    });
    const arrow = d => s("path", { class: "edge", d, "marker-end": "url(#s-pl-head)" });
    const loop = s("svg", { class: "s-pl-loop", viewBox: "0 0 720 262", role: "img" },
      s("defs", {}, s("marker", { id: "s-pl-head", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, orient: "auto-start-reverse" },
        s("path", { d: "M0 0 L10 5 L0 10 z", fill: "#9198a1" }))),
      arrow("M224 71 H256"), arrow("M462 71 H494"), arrow("M598 108 V156"), arrow("M496 195 H464"), arrow("M258 195 H226"),
      arrow("M122 156 V110"), s("text", { class: "back", x: 132, y: 139 }, "↺ next issue"),
      nodes.map(n => n.g));

    const stageBox = h("div", { class: "s-pl-stage" });
    const state = h("p", { class: "s-pl-state", "aria-live": "polite" }, "Loading the town…");
    const prev = button("Back", null, { "aria-label": "Back one stage (replays the town from the start)", onclick: () => onPrev() });
    const next = button("Next stage", "play", { class: "rt-btn rt-primary", "aria-label": "Advance simulated time to the next stage", onclick: () => onNext() });
    const restart = button("Restart", "reset", { "aria-label": "Restart the loop from the open issue", onclick: () => { target = 0; work(); render(); } });

    let target = 0, shown = 0, gen = 0, busy = null;
    function render() {
      const cur = STAGES[target];
      nodes.forEach((n, i) => {
        n.g.setAttribute("class", `node${i === target ? " now" : i < target ? " done" : ""}`);
        n.name.textContent = `${i < target ? "✓ " : ""}${STAGES[i].name}`;
        n.sub.textContent = val(STAGES[i].sub);
        n.mark.textContent = i === target ? "▶ now" : "";
      });
      loop.setAttribute("aria-label", `Loop diagram: ${STAGES.map(x => x.name).join(", ")}, then the next issue. Now: stage ${target + 1} of ${STAGES.length}, ${cur.name}.`);
      stageBox.replaceChildren(h("h3", {}, `▶ ${target + 1}/${STAGES.length} ${cur.name}`), h("p", {}, cur.what()),
        h("p", {}, h("b", {}, "Your move: "), ...val(cur.you)));
      prev.disabled = target === 0;
      next.disabled = target === TOTAL;
    }

    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const entity = (w, ref) => { try { return w.RepoTown.query("town", { what: "entity", ref }); } catch { return null; } };
    const events = (w, type) => w.RepoTown.query("town", { what: "events", type, limit: 200 }).items;
    const pullOf = v => v.world.model.entities.find(e => e.kind === "pull" && e.closes === "i1") ?? null;
    // Each stage is reached by running the paused clock in small slices until the town's state matches it.
    const REACHED = [
      () => true,
      (v, w) => copilot ? events(w, "agent:assigned").length > 0 : (entity(w, "i1")?.playbook?.owners?.length ?? 0) > 0,
      v => !!pullOf(v),
      v => {
        const p = pullOf(v);
        return p?.state === "open" && (p.checks === "success" || (!p.requireCI && !p.checks));
      },
      (v, w) => { const p = pullOf(v); return !!p && events(w, "npc:arrived").some(e => e.lot === p.id && /^dev/.test(e.id)); },
      v => pullOf(v)?.state === "merged",
    ];
    const focusOf = (i, v, w) => {
      const p = pullOf(v);
      if (i === 1) return copilot ? events(w, "agent:assigned")[0]?.id : "dev01";
      if (i === 4) return events(w, "npc:arrived").find(e => e.lot === p?.id && /^dev/.test(e.id))?.id;
      return i === 0 ? "i1" : p?.id;
    };
    function readout(v, w) {
      const i = entity(w, "i1"), p = pullOf(v);
      const who = i?.assignee ? `assignee ${i.assignee}` : i?.playbook?.owners?.length ? `claimed by ${i.playbook.owners.map(id => people.find(x => x.id === id)?.label ?? id).join(", ")}` : "unassigned";
      state.textContent = `#7 ${i?.state ?? "?"} · ${who}` + (p ? `\nPR ${p.ref || p.id} ${p.state} · checks ${p.checks || "none"} · review ${p.review || "none"}` : "\nno pull request yet");
    }
    async function reach(i, g, fast) {
      await t.run(async (v, w) => {
        if (i === 1 && copilot) v.world.editIssue("i1", { assignee: "copilot" }, "You");
        for (let n = 0; n < 2400 && g === gen && !REACHED[i](v, w); n++) {
          w.RepoTown.advanceTime("town", { game: 0.05 });
          if (!fast && n % 8 === 7) await sleep(30);
        }
      });
    }
    // The town grabs keyboard focus when it loads or selects; keep it on the slide so ←/→ keep stepping.
    const frame = () => t.el.querySelector("iframe");
    const keep = before => { if (before !== frame() && document.activeElement === frame()) before?.isConnected && before !== document.body ? before.focus() : frame().blur(); };
    async function show(g, before = document.activeElement) {
      await t.run((v, w) => {
        if (g !== gen) return;
        const id = focusOf(shown, v, w);
        if (id) v.select(id);
        v.fitEntities(["branch", "i1", "dev01", "dev02", pullOf(v)?.id, id].filter(Boolean));
        readout(v, w);
      });
      keep(before); setTimeout(() => keep(before), 300);
    }
    function work() {
      if (busy) return busy;
      const g = gen, before = document.activeElement;
      busy = (async () => {
        try {
          while (g === gen && shown !== target) {
            if (target > shown) { state.textContent = `Running the clock to ${STAGES[shown + 1].name}…`; await reach(shown + 1, g, false); if (g !== gen) break; shown++; }
            else {
              state.textContent = "Replaying from the open issue…";
              t.reset(); shown = 0;
              for (let i = 1; i <= target && g === gen; i++) { await reach(i, g, true); shown = i; }
            }
            await show(g, before);
          }
          if (g === gen) await show(g, before);
        } finally { if (g === gen) busy = null; }
      })();
      return busy;
    }
    function boot() {
      gen++; target = shown = 0; busy = null; render();
      state.textContent = "Loading the town…";
      const g = gen;
      queueMicrotask(() => { if (g === gen) show(g); });
    }
    function onNext() { if (target >= TOTAL) return false; target++; render(); work(); return true; }
    function onPrev() { if (target <= 0) return false; target--; render(); work(); return true; }
    function switchRoute(i) {
      t.show(i);
      if (!i) { target = TOTAL; render(); work(); }
      return true;
    }

    const out = slide({
      group: "play",
      kicker: "A game to play GitHub",
      title: "One issue becomes a merged pull request through stages you can watch and steer",
      lede: "One synthetic town on a paused clock: each step runs time to the next stage.",
      layout: "narrow",
      side: [
        tags("implemented", "simulated"),
        loop,
        stageBox,
        state,
        h("div", { class: "s-pl-ctl", role: "group", "aria-label": "Step through the loop" }, prev, next, restart,
          button("Show the form", null, { "aria-label": "Open the Edit issue form for issue 7 in the town", onclick: () => t.run(v => v.editIssue("i1")) })),
        h("p", { class: "s-pl-gap" }, tag("gap"), "Merging closes #7 as completed but ships no release."),
      ],
      towns: [t],
      enter(dir) {
        const route = dir < 0 ? 1 : 0;
        if (route !== t.index) t.show(route);
        else boot();
        if (dir < 0) { target = TOTAL; render(); work(); }
      },
      leave: () => { gen++; busy = null; },
      notes: "Synthetic town demo/lighthouse starts with issue #7 (Add a dark theme) on a paused clock. Copilot opens a draft and marks it ready for review, or Ada edits simulated files on a branch and opens a PR. By default, checks must pass if present. This town has no PR workflow, so a resident can review without waiting for CI. Approval triggers a merge that closes #7 as completed but ships no release. Nothing is sent to GitHub.",
      extra: {
        onNext: () => onNext() || (copilot && switchRoute(1)),
        onPrev: () => onPrev() || (!copilot && switchRoute(0)),
        stepNav: true,
        steps: () => [t.index * STAGES.length + target, VARIANTS.length * STAGES.length - 1],
        describe: () => `${VARIANTS[t.index].label}. Stage ${target + 1} of ${STAGES.length}, ${STAGES[target].name}: ${STAGES[target].what()}`,
      },
    });
    out.el.classList.add("s-play-loop");
    render();
    return out;
  },
});
