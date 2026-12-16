window.CracktroDeck.slide({
  id: "review-quality",
  scope: true,
  css: `
    .rt-body { grid-template-columns: 500px 1fr; gap: 24px; }
    .rt-side { gap: 12px; }
    .s-rq-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .rt-btn { font-size: 18px; padding: 6px 12px; }
    .s-rq-same, .s-rq-note { margin: 0; color: var(--rt-muted); font: 400 18px/1.35 var(--sans); }
    .s-rq-diff { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 0; font: 400 18px/1.35 var(--sans); }
    .s-rq-diff dt { color: var(--rt-fg); font-weight: 700; }
    .s-rq-diff dd { margin: 0; color: var(--rt-fg); }
    .s-rq-say { margin: 0; min-height: 2.7em; color: var(--rt-fg); font: 400 18px/1.35 var(--mono); }
    .s-rq-assume { margin: 0; padding: 8px 12px; border-left: 4px solid var(--rt-line); color: var(--rt-fg); font: 400 18px/1.35 var(--sans); }
    .s-rq-stage { display: grid; grid-template-rows: 1fr auto; gap: 12px; min-height: 0; min-width: 0; }
    .s-rq-towns { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; min-height: 0; }
    .s-rq-metrics { width: 100%; border-collapse: collapse; font: 400 20px/1.3 var(--mono); font-variant-numeric: tabular-nums; }
    .s-rq-metrics caption { text-align: left; color: var(--rt-muted); font: 600 18px/1.3 var(--sans); padding-bottom: 4px; }
    .s-rq-metrics th, .s-rq-metrics td { padding: 4px 10px; border-bottom: 1px solid var(--rt-line); text-align: right; }
    .s-rq-metrics thead th { color: var(--rt-muted); font: 600 18px/1.3 var(--sans); }
    .s-rq-metrics tbody th { text-align: left; color: var(--rt-fg); font: 600 18px/1.3 var(--sans); }
    .s-rq-metrics td.lead { color: var(--rt-fg); font-weight: 700; }
    .s-rq-metrics td.err { color: var(--rt-fg); font-weight: 700; }
  `,
  build: (k) => {
    const { h, town, slide, tags, button } = k;

    // ----- One shared synthetic community; only Town B adds two review workflows -----
    const TEAMS = 8, SIZE = 4, N = TEAMS * SIZE, THRESHOLD = 85;
    const NAMES = "Ada Bo Cy Dee Eli Fay Gus Hal Ida Jo Kai Lu Max Nia Oz Pia Quin Rae Sol Tia Uma Vic Wen Xan Yui Zed Abe Bea Cal Dot Eve Fin".split(" ");
    const AREAS = ["Login form", "Search box", "Webhook", "Export", "Dark theme", "Pagination", "Date picker", "Cache"];
    const WHAT = ["drops input", "is slow", "times out", "misreports totals"];
    const people = Array.from({ length: N }, (_, i) => ({
      id: `r${String(i + 1).padStart(2, "0")}`, label: NAMES[i], avatar: i % 2 ? "ducky" : "mona", script: "wander",
    }));
    // Issue k: team k mod 8 files it; members rotate so every resident authors and reviews.
    const WORK = Array.from({ length: N }, (_, n) => {
      const team = n % TEAMS, round = Math.floor(n / TEAMS), base = team * SIZE;
      return {
        title: `${AREAS[team]} ${WHAT[round % WHAT.length]}`,
        reviewer: people[base + round % SIZE], author: people[base + (round + 1) % SIZE],
      };
    });
    const REVIEWERS = [
      { id: "code-review", name: "Code review", prompt: "Review the diff for bugs and leave one review comment." },
      { id: "tests-review", name: "Tests review", prompt: "Check that tests cover the change and leave one review comment." },
    ];
    const config = withWorkflows => ({
      data: {
        name: withWorkflows ? "demo/reviewed" : "demo/baseline", branch: { name: "main", status: "success" }, people,
        ...(withWorkflows && { agents: REVIEWERS.map(r => ({ id: r.id, name: r.name, engine: "pi",
          workflow: { on: "pull_request", tools: ["github"], outputs: ["create-pull-request-review-comment"], prompt: r.prompt } })) }),
      },
      game: { game: "town", seed: "review-quality", simulation: { requiredReviewers: 1, meetings: [], flakePercent: 0 } },
      view: { sound: false, minimap: false },
    });
    const T = {
      a: town({ title: "A · Human review only", config: config(false), flags: ["cityTime"], hint: `${N} residents · paused clock · shared seed` }),
      b: town({ title: "B · + 2 review workflows", config: config(true), flags: ["cityTime"], hint: `${N} residents · paused clock · shared seed` }),
    };

    // ----- Shared schedule in game seconds; both towns advance by the same step and run the same script -----
    const FILE_EVERY = 5, DRAFT_AT = 1, REVIEW_AT = 22, STEP = 0.25, RATE = 3.5;
    const END = (N - 1) * FILE_EVERY + REVIEW_AT;
    const blank = () => ({ items: [], filed: 0, merged: [], drafts: [], comments: 0, repairs: 0, waits: 0, failed: 0, reruns: [], errors: [] });
    let st = { a: blank(), b: blank() }, live = null, sim = 0, gen = 0, last = null, done = false;

    function file(side, v) {
      const m = st[side], n = m.filed, w = WORK[n];
      const id = v.world.fileIssue({ title: w.title, body: `Synthetic issue ${n + 1} of ${N}.` }, w.reviewer.label);
      m.items.push({ n, issue: id, pull: "", at: sim, agents: new Set(), reviewed: false });
      m.filed++;
    }
    function draft(side, v, item) {
      const w = WORK[item.n], world = v.world;
      item.pull = world.code(item.issue, w.author.avatar, w.author.label);
      if (!item.pull) { st[side].errors.push(`issue ${item.n + 1}: no draft`); return; }
      st[side].drafts.push(world.model.byId.get(item.pull).health);
      world.markReady(item.pull, w.author.label);
    }
    // Modeling assumption, disclosed on stage: an author answers each workflow comment on a weak PR with one repair attempt.
    function delivered(side, v, e) {
      if (e.output !== "create-pull-request-review-comment") return;
      const item = st[side].items.find(i => i.pull === e.target);
      if (!item || item.reviewed) return;
      item.agents.add(e.agent);
      st[side].comments++;
      const pr = v.world.model.byId.get(item.pull);
      if (pr?.state === "open" && pr.health < THRESHOLD && v.world.repair(item.pull, WORK[item.n].author.avatar, WORK[item.n].author.label)) st[side].repairs++;
    }
    // A failed run leaves no comment, as on GitHub. The PR's reviewer re-runs that workflow and keeps waiting.
    function failed(side, e) {
      const item = st[side].items.find(i => i.pull === e.target);
      if (!e.failed || !item || item.reviewed) return;
      st[side].failed++;
      st[side].reruns.push({ agent: e.id, pull: item.pull });
    }
    function rerun(side, v) {
      const m = st[side];
      m.reruns = m.reruns.filter(r => !v.world.dispatch(r.agent, r.pull));
    }
    function review(side, v, item) {
      const world = v.world, w = WORK[item.n], m = st[side];
      // Town B's final human review waits for both distinct workflow comments to arrive.
      if (side === "b" && item.agents.size < REVIEWERS.length) { if (!item.waiting) { item.waiting = true; m.waits++; } return false; }
      let pr = world.model.byId.get(item.pull);
      if (pr.health < THRESHOLD) {
        world.requestChanges(item.pull, w.reviewer.label, "Please tighten this before I approve.");
        if (world.repair(item.pull, w.author.avatar, w.author.label)) m.repairs++;
      }
      world.approve(item.pull, w.reviewer.label);
      if (!world.merge(item.pull, w.reviewer.label)) return false;
      pr = world.model.byId.get(item.pull);
      item.reviewed = true;
      m.merged.push(pr.health);
      return true;
    }
    function stepTown(side, v) {
      const m = st[side];
      while (m.filed < N && m.filed * FILE_EVERY <= sim + 1e-9) file(side, v);
      for (const item of m.items) {
        if (!item.pull && sim - item.at >= DRAFT_AT - 1e-9) draft(side, v, item);
        else if (item.pull && !item.reviewed && sim - item.at >= REVIEW_AT - 1e-9) review(side, v, item);
      }
    }

    // ----- Metrics: computed only from each town's own world -----
    const avg = list => list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
    const fmt = x => x == null ? "–" : x.toFixed(1);
    const ROWS = [
      { label: "Average merged quality", get: m => avg(m.merged), show: fmt, better: "high" },
      { label: `Merged below ${THRESHOLD}`, get: m => m.merged.filter(x => x < THRESHOLD).length, show: String, better: "low" },
      { label: "Issues filed", get: m => m.filed, show: String },
      { label: "PRs merged", get: m => m.merged.length, show: String },
      { label: "First-draft quality", get: m => avg(m.drafts), show: fmt },
      { label: "Workflow review comments", get: m => m.comments, show: String, onlyB: true },
      { label: "Failed workflow runs, re-run", get: m => m.failed, show: String, onlyB: true },
    ];
    const cells = ROWS.map(() => ({ a: h("td"), b: h("td") }));
    const metrics = h("table", { class: "s-rq-metrics" },
      h("caption", {}, "Live metrics (simulated, ILLUSTRATIVE)"),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Metric"), h("th", { scope: "col" }, "A · humans"), h("th", { scope: "col" }, "B · + 2 workflows"))),
      h("tbody", {}, ROWS.map((r, i) => h("tr", {}, h("th", { scope: "row" }, r.label), cells[i].a, cells[i].b))));
    const say = h("p", { class: "s-rq-say", "aria-live": "polite" }, "Loading both towns…");
    function render() {
      const end = done && st.a.merged.length === N && st.b.merged.length === N;
      ROWS.forEach((r, i) => {
        const a = r.onlyB ? null : r.get(st.a), b = r.get(st.b);
        for (const side of ["a", "b"]) {
          const c = cells[i][side], val = side === "a" ? a : b, other = side === "a" ? b : a;
          const lead = end && r.better && val != null && other != null && (r.better === "high" ? val > other : val < other);
          c.textContent = val == null ? "–" : `${r.show(val)}${lead ? " ✓ better" : ""}`;
          c.className = lead ? "lead" : "";
        }
      });
      const errs = [...st.a.errors, ...st.b.errors];
      if (errs.length) say.textContent = `Simulation error: ${errs[0]}`;
      else if (!live) return;
      else if (end) say.textContent = `Done at ${Math.round(sim)} game s: average merged quality A ${fmt(avg(st.a.merged))} vs B ${fmt(avg(st.b.merged))}. Simulated.`;
      else say.textContent = `${Math.round(sim)} of ${Math.round(END)} game s · filed ${st.a.filed} · merged A ${st.a.merged.length}, B ${st.b.merged.length}`;
    }

    // ----- Lifecycle: load both, then advance both by the same game time each frame -----
    const handle = side => T[side].run((v, w) => ({ v, w }));
    function start() {
      const g = ++gen;
      st = { a: blank(), b: blank() }; live = null; sim = 0; last = null; done = false;
      say.textContent = "Loading both towns…";
      render();
      Promise.all([handle("a"), handle("b")]).then(([A, B]) => {
        if (g !== gen || !A || !B) return;
        const queue = [], world = B.v.world;
        const offs = ["workflow:delivered", "workflow:completed"].map(type => world.on(type, e => queue.push({ type, e })));
        const off = () => offs.forEach(f => f());
        live = { A, B, queue, off };
        say.textContent = "Both towns ready: same residents, same issues, same clock.";
      });
    }
    function stale() {
      return !live || T.a.win()?.town?.viewer !== live.A.v || T.b.win()?.town?.viewer !== live.B.v;
    }
    function advance(budget) {
      const { A, B, queue } = live;
      for (let i = 0; i < budget && !done; i++) {
        A.w.RepoTown.advanceTime("town", { game: STEP });
        B.w.RepoTown.advanceTime("town", { game: STEP });
        sim += STEP;
        for (const { type, e } of queue.splice(0)) type === "workflow:completed" ? failed("b", e) : delivered("b", B.v, e);
        rerun("b", B.v);
        stepTown("a", A.v);
        stepTown("b", B.v);
        if (st.a.errors.length || st.b.errors.length) { done = true; break; }
        if (sim >= END && st.a.merged.length === N && st.b.merged.length === N) done = true;
        // Town B may still be waiting for a courier; give it a bounded grace period.
        if (sim >= END + 60) {
          done = true;
          for (const side of ["a", "b"]) if (st[side].merged.length < N) st[side].errors.push(`${N - st[side].merged.length} PRs still waiting for review comments`);
        }
      }
      render();
    }
    function tick(t) {
      if (!live) return;
      // A town reloaded on its own: restart both so the pair stays matched.
      if (stale()) { restart(); return; }
      const dt = last == null ? 0 : Math.min(250, Math.max(0, t - last));
      last = t;
      if (done) return;
      acc += dt / 1000 * RATE;
      const steps = Math.min(16, Math.floor(acc / STEP));
      acc -= steps * STEP;
      if (steps) advance(steps);
    }
    let acc = 0;
    function restart() {
      gen++; live?.off?.(); live = null; acc = 0;
      T.a.reset(); T.b.reset();
      start();
    }
    const restartB = button("Restart both", "reset", { class: "rt-btn rt-primary", "aria-label": "Restart both: reload both towns from the shared seed and replay the same schedule", onclick: restart });

    const stage = h("div", { class: "s-rq-stage" }, h("div", { class: "s-rq-towns" }, T.a.el, T.b.el), metrics);
    return slide({
      group: "automation",
      kicker: "Programming automation · Review workflows",
      title: "Two review workflows before human approval: same team, better merged quality",
      lede: "Matched synthetic towns file the same issues on the same clock; only Town B adds workflow review comments.",
      side: [
        h("dl", { class: "s-rq-diff", "aria-label": "The one difference between the towns" },
          h("dt", {}, "A"), h("dd", {}, "An author drafts; a teammate reviews and merges."),
          h("dt", {}, "B"), h("dd", {}, "Same, after a Code review and a Tests review comment. Failed runs are re-run.")),
        h("p", { class: "s-rq-same" }, `Identical: seed, ${TEAMS} teams of ${SIZE} Mona and Ducky residents, ${N} issues and schedule. Below ${THRESHOLD}, the human asks for one repair.`),
        h("p", { class: "s-rq-assume" }, h("b", {}, "Modeling assumption, not measured evidence: "),
          `a workflow comment on a PR below ${THRESHOLD} prompts one author repair. The comment never approves or repairs.`),
        h("div", { class: "s-rq-row" }, restartB),
        say,
        h("div", { class: "s-rq-row" }, tags("implemented", "simulated")),
        h("p", { class: "s-rq-note" }, "ILLUSTRATIVE: simulated quality, not real teams. Repairs shift later draws, so first drafts are shown too."),
      ],
      towns: [T.a, T.b],
      stage,
      enter: () => { acc = 0; start(); },
      leave: () => { gen++; live?.off?.(); live = null; },
      notes: "What: Two matched synthetic towns, 32 Mona and Ducky residents in eight teams, file and merge the same 32 issues on one shared clock; Town B adds Code review and Tests review workflows.\nWhy: Each B pull request gets two real workflow review comments before its human approval; a failed run posts nothing until the reviewer re-runs it. The table compares merged quality, PRs below 85, issues and merges live.\nWhen: Say it is illustrative: author repairs after a comment are a modeling assumption, and a workflow comment is never an approval.",
      extra: { tick },
    });
  },
});
