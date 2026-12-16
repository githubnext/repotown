window.CracktroDeck.slide({
  id: "review-quality",
  scope: true,
  css: `
    .rt-body { grid-template-columns: 330px 1fr; gap: 28px; }
    .rt-side { gap: 14px; }
    .s-rq-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .rt-btn { font-size: 18px; padding: 6px 12px; }
    .s-rq-flow { display: grid; gap: 10px; margin: 0; }
    .s-rq-flow > div { display: grid; grid-template-columns: 26px 1fr; gap: 6px; align-items: start; }
    .s-rq-flow dt { color: var(--rt-muted); font: 700 20px/30px var(--mono); }
    .s-rq-flow .b dt { color: var(--rt-green); }
    .s-rq-flow dd { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 5px; }
    .s-rq-chip { padding: 2px 8px; border: 2px solid var(--rt-line); border-radius: 999px; color: var(--rt-muted); font: 600 16px/1.25 var(--sans); white-space: nowrap; }
    .s-rq-chip.wf { border-color: var(--rt-green); color: var(--rt-fg); }
    .s-rq-arrow { color: var(--rt-muted); font: 400 16px/1 var(--sans); }
    .s-rq-say { margin: 0; min-height: 2.7em; color: var(--rt-muted); font: 400 16px/1.35 var(--mono); }
    .s-rq-assume { margin: 0; padding: 4px 10px; border-left: 4px solid var(--rt-line); color: var(--rt-fg); font: 400 17px/1.35 var(--sans); }
    .s-rq-more { color: var(--rt-muted); font: 400 16px/1.35 var(--sans); }
    .s-rq-more summary { cursor: pointer; color: var(--rt-fg); font-weight: 600; }
    .s-rq-more summary:focus-visible { outline: 4px solid var(--rt-blue); outline-offset: 2px; }
    .s-rq-more table { margin-top: 6px; border-collapse: collapse; font: 400 16px/1.3 var(--mono); font-variant-numeric: tabular-nums; }
    .s-rq-more th, .s-rq-more td { padding: 2px 8px; text-align: right; border-bottom: 1px solid var(--rt-line); }
    .s-rq-more tbody th { text-align: left; font-family: var(--sans); font-weight: 400; }
    .s-rq-more p { margin: 6px 0 0; }
    .s-rq-stage { display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 14px; min-height: 0; min-width: 0; }
    .s-rq-towns { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; min-height: 0; }
    .s-rq-town { position: relative; display: grid; min-height: 0; min-width: 0; }
    .s-rq-town .rt-town { grid-template-rows: 1fr; }
    .s-rq-town .rt-bar, .s-rq-town .rt-hint { display: none; }
    .s-rq-tag { position: absolute; z-index: 2; top: 8px; left: 8px; padding: 2px 9px; border-radius: 999px; background: var(--rt-panel); border: 2px solid var(--rt-line); color: var(--rt-muted); font: 700 16px/1.2 var(--sans); pointer-events: none; }
    .s-rq-tag.b { border-color: var(--rt-green); color: var(--rt-fg); }
    .s-rq-chart { display: grid; gap: 8px; padding: 14px 20px 14px; border: 2px solid var(--rt-line); border-radius: 18px; background: var(--rt-panel); }
    .s-rq-cap { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .s-rq-cap h3 { margin: 0; color: var(--rt-fg); font: 700 30px/1.2 var(--sans); font-variant-numeric: tabular-nums; }
    .s-rq-cap h3 small { display: block; margin-top: 2px; color: var(--rt-muted); font: 400 18px/1.3 var(--sans); }
    .s-rq-cap > span { flex-shrink: 0; color: var(--rt-muted); font: 700 16px/1.3 var(--mono); letter-spacing: .08em; }
    .s-rq-grid { display: grid; grid-template-columns: 190px 1fr 150px; column-gap: 18px; align-items: end; }
    .s-rq-who { align-self: center; color: var(--rt-muted); font: 700 24px/1.2 var(--sans); }
    .s-rq-b .s-rq-who { color: var(--rt-fg); }
    .s-rq-who small { display: block; color: var(--rt-muted); font: 400 17px/1.3 var(--sans); }
    .s-rq-track { position: relative; height: 118px; border-bottom: 2px solid var(--rt-line); }
    .s-rq-ref { position: absolute; top: -6px; bottom: -2px; border-left: 3px dashed var(--rt-fg); opacity: .7; }
    .s-rq-dot { position: absolute; width: 13px; height: 13px; margin-left: -6.5px; border-radius: 50%; background: var(--rt-muted); }
    .s-rq-b .s-rq-dot { background: var(--rt-green); }
    .s-rq-dot.weak { background: transparent; box-shadow: inset 0 0 0 3px var(--rt-muted); }
    .s-rq-b .s-rq-dot.weak { background: transparent; box-shadow: inset 0 0 0 3px var(--rt-green); }
    .s-rq-mean { position: absolute; top: 0; bottom: -2px; width: 0; border-left: 4px solid var(--rt-muted); transition: left .4s ease; }
    .s-rq-b .s-rq-mean { border-color: var(--rt-green); }
    .s-rq-mean b { position: absolute; top: -2px; left: 7px; padding: 0 4px; background: var(--rt-panel); color: var(--rt-muted); font: 700 26px/1 var(--mono); white-space: nowrap; }
    .s-rq-b .s-rq-mean b { color: var(--rt-fg); }
    .s-rq-count { align-self: center; color: var(--rt-muted); font: 400 17px/1.3 var(--sans); }
    .s-rq-count b { display: block; color: var(--rt-muted); font: 700 42px/1 var(--mono); font-variant-numeric: tabular-nums; }
    .s-rq-b .s-rq-count b { color: var(--rt-green); }
    .s-rq-axis { position: relative; height: 24px; color: var(--rt-muted); font: 400 19px/24px var(--mono); }
    .s-rq-axis span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
    .s-rq-axis span.end { transform: translateX(-100%); }
    .s-rq-axis span.ref { color: var(--rt-fg); font-weight: 700; }
    .s-rq-key { display: flex; flex-wrap: wrap; gap: 4px 18px; color: var(--rt-muted); font: 400 17px/1.3 var(--sans); }
    .s-rq-key i { display: inline-block; width: 12px; height: 12px; margin-right: 6px; border-radius: 50%; vertical-align: -1px; background: var(--rt-muted); }
    .s-rq-key i.weak { background: transparent; box-shadow: inset 0 0 0 3px var(--rt-muted); }
    .s-rq-key i.bar { width: 0; height: 16px; border-radius: 0; border-left: 4px solid var(--rt-muted); background: none; }
    .s-rq-key i.ref { width: 0; height: 16px; border-radius: 0; border-left: 3px dashed var(--rt-fg); background: none; }
    @media (prefers-reduced-motion: reduce) { .s-rq-mean { transition: none; } }
    .still .s-rq-mean, .motion-off .s-rq-mean { transition: none; }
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
      a: town({ title: "A · Human review only", config: config(false), flags: ["cityTime"], zen: true }),
      b: town({ title: "B · + 2 review workflows", config: config(true), flags: ["cityTime"], zen: true }),
    };

    // ----- Shared schedule in game seconds; both towns advance by the same step and run the same script -----
    const FILE_EVERY = 5, DRAFT_AT = 1, REVIEW_AT = 22, STEP = 0.25, RATE = 3.5;
    const END = (N - 1) * FILE_EVERY + REVIEW_AT;
    const blank = () => ({ items: [], filed: 0, merged: [], drafts: [], comments: 0, repairs: 0, waits: 0, failed: 0, reruns: [], errors: [] });
    let st = { a: blank(), b: blank() }, live = null, sim = 0, gen = 0, last = null, done = false, paused = false;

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

    // ----- Metrics: computed only from each town's own world, drawn on one shared quality axis -----
    const avg = list => list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
    const fmt = x => x == null ? "–" : x.toFixed(1);
    const weak = m => m.merged.filter(x => x < THRESHOLD).length;
    const LO = 40, HI = 100, pos = x => `${(Math.min(HI, Math.max(LO, x)) - LO) / (HI - LO) * 100}%`;
    const row = (side, who, path) => {
      const track = h("div", { class: "s-rq-track", "aria-hidden": "true" }, h("div", { class: "s-rq-ref", style: `left:${pos(THRESHOLD)}` }));
      const mean = h("div", { class: "s-rq-mean", hidden: "" }, h("b", {}));
      track.append(mean);
      const num = h("b", {}, "–"), merged = h("span", {}, `0/${N} merged`);
      const el = h("div", { class: `s-rq-grid s-rq-${side}`, role: "group" },
        h("div", { class: "s-rq-who" }, who, h("small", {}, path)), track,
        h("div", { class: "s-rq-count" }, num, `below ${THRESHOLD} · `, merged));
      return { el, track, mean, num, merged, dots: [], who };
    };
    const R = { a: row("a", "A · human only", "author → human"), b: row("b", "B · + 2 workflows", "author → 2 comments → human") };
    const axis = h("div", { class: "s-rq-axis", "aria-hidden": "true" },
      [40, 60, 80, 100].map(x => h("span", { class: x === HI ? "end" : "", style: `left:${pos(x)}` }, String(x))),
      h("span", { class: "ref", style: `left:${pos(THRESHOLD)}` }, String(THRESHOLD)));
    const TITLE = "Do two workflow reviews mean fewer weak merges?";
    let title = null;
    const RUNNING = "Merged pull request quality, live";
    const verdict = h("h3", { "aria-live": "polite" }, RUNNING);
    const chart = h("div", { class: "s-rq-chart" },
      h("div", { class: "s-rq-cap" }, verdict, h("span", {}, "ILLUSTRATIVE · ONE SEED")),
      R.a.el, R.b.el,
      h("div", { class: "s-rq-grid" }, h("span", {}), axis, h("span", {})),
      h("div", { class: "s-rq-key", "aria-hidden": "true" },
        h("span", {}, h("i"), "one merged PR"), h("span", {}, h("i", { class: "weak" }), `below ${THRESHOLD}`),
        h("span", {}, h("i", { class: "bar" }), "average"), h("span", {}, h("i", { class: "ref" }), `${THRESHOLD} line`),
        h("span", {}, "quality 0–100")));
    // Secondary disclosure: details that explain the run but are not the comparison.
    const DETAILS = [
      { label: "Issues filed", get: m => m.filed, show: String },
      { label: "First-draft quality", get: m => avg(m.drafts), show: fmt },
      { label: "Workflow comments", get: m => m.comments, show: String, onlyB: true },
      { label: "Failed runs re-run", get: m => m.failed, show: String, onlyB: true },
    ];
    const cells = DETAILS.map(() => ({ a: h("td"), b: h("td") }));
    const more = h("details", { class: "s-rq-more" }, h("summary", {}, "Run details"),
      h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", { scope: "col" }, "A"), h("th", { scope: "col" }, "B"))),
        h("tbody", {}, DETAILS.map((r, i) => h("tr", {}, h("th", { scope: "row" }, r.label), cells[i].a, cells[i].b)))),
      h("p", {}, `Same ${N} residents and issues. Below ${THRESHOLD} the human asks for one repair; failed runs are re-run. Repairs shift later draws, so first drafts differ.`));
    const say = h("p", { class: "s-rq-say", "aria-live": "polite" }, "Loading both towns…");
    function drawRow(side) {
      const r = R[side], m = st[side], mu = avg(m.merged);
      if (m.merged.length < r.dots.length) { r.dots.forEach(d => d.el.remove()); r.dots = []; }
      // Stack merged PRs with the same rounded health so every one stays countable.
      for (let i = r.dots.length; i < m.merged.length; i++) {
        const x = Math.round(m.merged[i]), k = r.dots.filter(d => d.x === x).length;
        const el = h("div", { class: `s-rq-dot${x < THRESHOLD ? " weak" : ""}`, style: `left:${pos(x)};bottom:${3 + k * 14}px` });
        r.dots.push({ x, el });
        r.track.append(el);
      }
      r.mean.hidden = mu == null;
      if (mu != null) { r.mean.style.left = pos(mu); r.mean.firstChild.textContent = fmt(mu); }
      r.num.textContent = m.merged.length ? String(weak(m)) : "–";
      r.merged.textContent = `${m.merged.length}/${N} merged`;
      r.el.setAttribute("aria-label", `${r.who}: ${m.merged.length} of ${N} merged, average quality ${fmt(mu)}, ${weak(m)} below ${THRESHOLD}`);
    }
    function render() {
      const end = done && st.a.merged.length === N && st.b.merged.length === N;
      drawRow("a"); drawRow("b");
      DETAILS.forEach((r, i) => {
        cells[i].a.textContent = r.onlyB ? "–" : r.show(r.get(st.a));
        cells[i].b.textContent = r.show(r.get(st.b));
      });
      const errs = [...st.a.errors, ...st.b.errors];
      control();
      if (end) {
        const a = avg(st.a.merged), b = avg(st.b.merged), wa = weak(st.a), wb = weak(st.b);
        const cmp = wb < wa ? "fewer" : wb > wa ? "more" : "as many";
        if (title) title.textContent = `Two workflow reviews, ${cmp} weak merges in this simulated run`;
        verdict.replaceChildren(`B ${wb} vs A ${wa} merged below ${THRESHOLD} · average ${fmt(b)} vs ${fmt(a)}`,
          h("small", {}, "Observed in this run: one simulated seed, not real teams."));
      } else if (verdict.textContent !== RUNNING) { if (title) title.textContent = TITLE; verdict.textContent = RUNNING; }
      if (errs.length) say.textContent = `Simulation error: ${errs[0]}`;
      else if (!live) return;
      else if (end) say.textContent = `Done at ${Math.round(sim)} game s.`;
      else say.textContent = `${Math.round(sim)} of ${Math.round(END)} game s · filed ${st.a.filed} · merged A ${st.a.merged.length}, B ${st.b.merged.length}`;
    }

    // ----- Lifecycle: load both, then advance both by the same game time each frame -----
    const handle = side => T[side].run((v, w) => ({ v, w }));
    function start() {
      const g = ++gen;
      st = { a: blank(), b: blank() }; live = null; sim = 0; last = null; done = false; paused = false;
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
      if (done || paused) return;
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
    // One shared control: Pause and Play while both towns run, Restart once the matched run ends.
    const ctl = h("button", { type: "button", class: "rt-btn rt-primary", onclick: () => {
      if (done) restart();
      else { paused = !paused; render(); }
    } });
    let shown = "";
    function control() {
      const mode = done ? "reset" : paused ? "play" : "pause";
      if (mode === shown) return;
      shown = mode;
      const [label, help] = { reset: ["Restart", "reload both towns from the shared seed and replay the same schedule"],
        play: ["Play", "resume both towns on the shared clock"], pause: ["Pause", "pause both towns on the shared clock"] }[mode];
      ctl.replaceChildren(...button(label, mode).childNodes);
      ctl.setAttribute("aria-description", `${label}: ${help}`);
    }
    control();

    const chip = (text, cls = "") => h("span", { class: `s-rq-chip ${cls}` }, text);
    const arrow = () => h("span", { class: "s-rq-arrow", "aria-hidden": "true" }, "→");
    const stage = h("div", { class: "s-rq-stage" }, chart, h("div", { class: "s-rq-towns" },
      h("div", { class: "s-rq-town" }, h("span", { class: "s-rq-tag" }, "A · human only"), T.a.el),
      h("div", { class: "s-rq-town" }, h("span", { class: "s-rq-tag b" }, "B · + 2 workflows"), T.b.el)));
    const view = slide({
      group: "automation",
      kicker: "Programming automation · Review workflows",
      title: TITLE,
      lede: `Same ${N} issues, residents and clock; only Town B adds two review workflows.`,
      side: [
        h("dl", { class: "s-rq-flow", "aria-label": "The one difference between the towns" },
          h("div", {}, h("dt", {}, "A"), h("dd", {}, chip("Author"), arrow(), chip("Human approval"))),
          h("div", { class: "b" }, h("dt", {}, "B"), h("dd", {}, chip("Author"), arrow(), chip("Code review", "wf"), arrow(), chip("Tests review", "wf"), arrow(), chip("Human approval")))),
        h("p", { class: "s-rq-assume" }, h("b", {}, "Assumption: "),
          `a comment on a PR below ${THRESHOLD} prompts one author repair. Comments never approve.`),
        h("div", { class: "s-rq-row" }, ctl, tags("implemented", "simulated")),
        say,
        more,
      ],
      towns: [T.a, T.b],
      stage,
      enter: () => { acc = 0; start(); },
      leave: () => { gen++; live?.off?.(); live = null; },
      notes: "What: Two matched synthetic towns, 32 Mona and Ducky residents in eight teams, file and merge the same 32 issues on one shared clock; Town B adds Code review and Tests review workflows.\nWhy: Each B pull request gets two real workflow review comments before its human approval; a failed run posts nothing until the reviewer re-runs it. The chart puts every merged PR on one quality axis with the 85 line and each town's average.\nWhen: Say it is illustrative: author repairs after a comment are a modeling assumption, a workflow comment is never an approval, and first drafts differ because repairs shift later random draws: one seed, not a measured effect. Once both towns finish, the title states this run's observed result.",
      extra: { tick },
    });
    title = view.el.querySelector("header h2");
    return view;
  },
});
