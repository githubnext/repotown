window.CracktroDeck.slide({
  id: "play-big",
  scope: true,
  css: `
    .s-play-big {
      --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #b1bac4);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-green: light-dark(#116329, #3fb950); --rt-blue: light-dark(#0969da, #4493f8);
      background: light-dark(#fff, transparent);
    }
    .s-play-big > header h2 { color: var(--rt-fg); }
    .s-play-big > header > p { color: var(--rt-muted); }
    .s-play-big .rt-side { gap: 14px; }
    .s-play-big .s-pb-sizes { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; color: var(--rt-muted); font: 600 18px/1.2 var(--mono); }
    .s-play-big .s-pb-sizes .rt-btn { padding: 6px 12px; font-size: 18px; }
    .s-play-big .s-pb-town { margin: 0; color: var(--rt-muted); font-size: 18px; line-height: 1.35; }
    .s-play-big .s-pb-town b { color: var(--rt-fg); font-weight: 600; }
    .s-play-big .s-pb-axis { display: block; width: 100%; height: auto; }
    .s-play-big .s-pb-axis text { font-family: var(--sans); fill: var(--rt-muted); font-size: 17px; }
    .s-play-big .s-pb-axis .tick { font-family: var(--mono); font-size: 15px; }
    .s-play-big .s-pb-axis .line { stroke: var(--rt-line); stroke-width: 3; }
    .s-play-big .s-pb-axis .mark circle { fill: var(--rt-panel-2); stroke: var(--rt-muted); stroke-width: 3; }
    .s-play-big .s-pb-axis .mark.done circle { fill: var(--rt-muted); }
    .s-play-big .s-pb-axis .mark.now circle { fill: var(--rt-green); stroke: var(--rt-green); }
    .s-play-big .s-pb-axis .mark.now text, .s-play-big .s-pb-axis .mark.done text { fill: var(--rt-fg); }
    .s-play-big .s-pb-axis .mark.now text { font-weight: 700; }
    .s-play-big .s-pb-axis .clock { stroke: var(--rt-green); stroke-width: 3; stroke-dasharray: 4 4; }
    .s-play-big .s-pb-beat { display: grid; gap: 6px; padding: 12px 16px; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); }
    .s-play-big .s-pb-beat h3 { margin: 0; color: var(--rt-fg); font: 700 22px/1.25 var(--sans); }
    .s-play-big .s-pb-beat p { color: var(--rt-muted); font-size: 19px; line-height: 1.35; }
    .s-play-big .s-pb-beat b { color: var(--rt-fg); }
    .s-play-big .s-pb-pr[hidden] { display: none; }
    .s-play-big .s-pb-pr { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 4px 14px; }
    .s-play-big .s-pb-pr dt { color: var(--rt-muted); font: 400 18px/1.3 var(--sans); }
    .s-play-big .s-pb-pr dd { margin: 0; color: var(--rt-fg); font: 600 18px/1.3 var(--mono); font-variant-numeric: tabular-nums; }
    .s-play-big .s-pb-same { margin: 0; color: var(--rt-muted); font-size: 18px; line-height: 1.35; }
    .s-play-big .s-pb-same b { color: var(--rt-fg); }
    .s-play-big .s-pb-same[hidden] { display: none; }
    .s-play-big.s-pb-static .s-pb-ctl, .s-play-big.s-pb-static .s-pb-sizes { display: none; }
    .s-play-big .s-pb-ctl { display: flex; flex-wrap: wrap; gap: 10px; }
    .s-play-big .s-pb-ctl .rt-btn[disabled] { opacity: .5; cursor: default; }
    .s-play-big .s-pb-stage { position: relative; display: grid; min-height: 0; min-width: 0; }
    .s-play-big .s-pb-stage > .rt-town { min-height: 0; }
    .s-play-big .s-pb-stage > .rt-town[hidden], .s-play-big .s-pb-rec[hidden] { display: none; }
    .s-play-big .s-pb-stage:has(> .s-pb-rec:not([hidden])) .rt-idle { visibility: hidden; }
    .s-play-big .s-pb-rec { position: absolute; inset: 0; z-index: 0; display: grid; align-content: space-between; padding: 18px 20px;
      border: 2px solid var(--rt-line); border-radius: 18px; background: var(--rt-panel-2); overflow: hidden; }
    .s-play-big .s-pb-rec > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    .s-play-big .s-pb-rec > img[hidden] { display: none; }
    .s-play-big .s-pb-src { position: relative; justify-self: start; padding: 6px 12px; border-radius: 8px; border: 2px solid var(--rt-line);
      background: var(--rt-panel-2); color: var(--rt-fg); font: 600 18px/1.3 var(--mono); letter-spacing: .04em; text-transform: uppercase; }
    .s-play-big .s-pb-snap { position: relative; align-self: center; justify-self: center; max-width: 80%; color: var(--rt-muted); font: 500 24px/1.4 var(--sans); text-align: center; }
    .s-play-big .s-pb-snap[hidden] { display: none; }
    .s-play-big .s-pb-mute { position: absolute; z-index: 0; pointer-events: none; border-radius: 16px; background: rgb(1 4 9 / .68);
      -webkit-mask-image: radial-gradient(circle at var(--x) var(--y), transparent 0 110px, #000 190px);
      mask-image: radial-gradient(circle at var(--x) var(--y), transparent 0 110px, #000 190px); }
    .s-play-big .s-pb-mute[hidden] { display: none; }
    .s-play-big .s-pb-pin { position: absolute; z-index: 0; left: 0; top: 0; width: 0; height: 0; pointer-events: none; }
    .s-play-big .s-pb-pin[hidden] { display: none; }
    .s-play-big .s-pb-pin::before { content: ""; position: absolute; left: -42px; top: -42px; width: 74px; height: 74px; border: 5px solid #3fb950; border-radius: 50%;
      box-shadow: 0 0 0 3px #0d1117, 0 0 0 6px #f0f6fc, 0 0 0 9px #0d1117; }
    .s-play-big .s-pb-pin::after { content: ""; position: absolute; left: -3px; top: -104px; width: 6px; height: 56px; background: #3fb950; box-shadow: 0 0 0 3px #0d1117; }
    .s-play-big .s-pb-pin span { position: absolute; left: 0; bottom: 104px; transform: translateX(-50%); padding: 6px 14px; border-radius: 8px; white-space: nowrap;
      border: 3px solid #3fb950; outline: 3px solid #0d1117; background: #0d1117; color: #f0f6fc; font: 700 24px/1.2 var(--sans); }
    .s-play-big .s-pb-pin.who::before { left: -24px; top: -24px; width: 40px; height: 40px; border: 4px solid #f0f6fc; box-shadow: 0 0 0 3px #0d1117; }
    .s-play-big .s-pb-pin.who::after { display: none; }
    .s-play-big .s-pb-whotag { position: absolute; z-index: 0; left: 0; top: 0; pointer-events: none; transform-origin: 0 0; }
    .s-play-big .s-pb-whotag[hidden], .s-play-big .s-pb-lines[hidden] { display: none; }
    .s-play-big .s-pb-whotag span { position: absolute; left: 0; top: 0; transform: translate(-50%, -50%); padding: 5px 12px; border-radius: 8px; white-space: nowrap;
      border: 3px dashed #f0f6fc; outline: 3px solid #0d1117; background: #0d1117; color: #f0f6fc; font: 700 20px/1.2 var(--sans); }
    .s-play-big .s-pb-lines { position: absolute; z-index: 0; inset: 0; pointer-events: none; }
    .s-play-big .s-pb-lines svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .s-play-big .s-pb-lines line { stroke-linecap: round; }
  `,
  build: (k) => {
    const { h, s, town, slide, tags, button } = k;
    const ISSUE = ["dark-theme", "accents", "config-docs", "leap-day", "csv-export", "map-pins", "cold-start",
      "focus-trap", "uploads", "flaky-test", "rate-limit", "offline"];
    const PULL = ["cache-search", "theme-tokens", "paging", "db-index", "focus-fix", "sync-test", "tiles"];
    const BOOKS = ["town.review", "town.code", "town.review", "town.delegate", "town.triage", "town.repair"];
    // One generator and one seed. The resident count, the backlog and the agent options all grow with size.
    // Untitled items show their id, so ids double as short titles.
    const slug = (pool, i) => `${pool[i % pool.length]}${i >= pool.length ? `-${Math.floor(i / pool.length) + 1}` : ""}`;
    const gen = n => {
      const ids = Array.from({ length: n }, (_, i) => `d${i + 1}`);
      const people = ids.map((id, i) => ({ id, avatar: i % 2 ? "ducky" : "mona" }));
      const issues = Array.from({ length: 2 + Math.round(n / 2) }, (_, i) => ({ id: slug(ISSUE, i), ...(i % 7 === 6 && { state: "closed" }) }));
      const pulls = Array.from({ length: 1 + Math.round(n / 3) }, (_, i) => ({ id: slug(PULL, i),
        checks: i % 4 === 1 ? "failure" : "success",
        ...(i % 3 === 2 && { author: "copilot" }), ...(i % 5 === 4 && { state: "merged" }) }));
      const big = n >= 20;
      return {
        data: {
          name: "demo/metro",
          branch: { status: "running" },
          issues, pulls,
          runs: [
            { id: "r1", name: "CI", status: "running", for: "branch" },
            { id: "r2", name: "CI", status: "failure", for: PULL[1] },
          ],
          agents: [
            { id: "issue-scout", engine: "copilot", workflow: { on: "schedule", outputs: ["create-issue"] } },
            { id: "labeler", engine: "copilot", status: "running", workflow: { on: "issues", outputs: ["add-labels"] } },
            ...(big ? [{ id: "test-gardener", engine: "copilot", workflow: { on: "schedule", outputs: ["create-pull-request"] } }] : []),
            { id: "search-shortcut", engine: "copilot", lab: true, status: "running" },
            ...(big ? [{ id: "offline-mode", engine: "copilot", lab: true, status: "pending", sessionPrompt: "Work offline" }] : []),
          ],
          deployments: [{ id: "github-pages", status: "success" }, { id: "staging", status: "running" }],
          releases: [{ id: "v1", tag: "v1.4.0" }, { id: "v2", tag: "v1.5.0-rc.1", state: "prerelease", assets: 2 }],
          people,
        },
        game: { game: "town", seed: "play-big" },
        playbooks: [...new Set(BOOKS)].map(manifest => ({ manifest, developers: ids.filter((_, i) => BOOKS[i % BOOKS.length] === manifest) })),
      };
    };
    const SIZES = [6, 20, 48], NAMES = ["Small", "Medium", "Large"], LARGE = 2;
    const CONFIGS = SIZES.map(gen);
    const variant = i => ({ label: `${NAMES[i]} · ${SIZES[i]}`, flags: ["cityTime"], config: CONFIGS[i] });
    let size = LARGE;
    const backlog = i => {
      const { issues, pulls } = CONFIGS[i].data;
      return `${issues.filter(x => x.state !== "closed").length} open issues · ${pulls.filter(x => x.state !== "merged").length} open PRs`;
    };
    // Recorded with this slide's fixed clock slices (7.2 simulated minutes each; loopback preview, full motion, Chrome).
    // Columns: residents, reviewer (pull:reviewed by), reviewer at paging, review received (approved) and merged.
    // Times are the first step boundary at which the event was observed, not exact event times.
    const SAME = [["6", "d3", "10:40", "14:02"], ["20", "d3", "10:40", "14:02"], ["48", "d27", "10:40", "14:02"]];
    const PR = "paging";

    // One town whose scenario the size buttons swap, so the town's own toolbar stays Play, Reset and Open.
    const t = town({ title: "demo/metro", ...variant(LARGE), minimal: true,
      hint: "Steps run the paused clock. Play focuses the town; Shift+Esc returns." });

    // ----- Beats -----
    const BEATS = [
      { title: "09:00 · pin paging before the crowd",
        what: () => ["No one is out yet. Select ", h("b", {}, "paging"), ", a pull request Copilot opened with passing checks; the town selects it and a ring pins it."] },
      { title: "10:40 · find it in the crowd",
        what: n => [`${SIZES[n]} residents are out and talking. The ring and leader line still point at `, h("b", {}, "paging"),
          "; a second pin marks the resident who walked over to review it."] },
      { title: "14:02 · still pinned when the review lands",
        what: () => stillMode
          ? ["The pin held ", h("b", {}, "paging"), " at every step from 09:00: its review was received, approved, and it merged."]
          : ["The pin held ", h("b", {}, "paging"), " at every step from 09:00: its review was received, approved, and it merged. Switch size to walk it again."] },
    ];
    const TOTAL = BEATS.length - 1;
    const LEDE = "One synthetic town on a paused clock. Each step runs time until the pinned pull request's next moment.";
    const STILL_LEDE = "Recorded in one synthetic town on a paused clock: three moments of one pinned pull request.";

    // ----- Time axis: 09:00 to 15:00, positions proportional to simulated minutes -----
    const X0 = 24, X1 = 496, M0 = 540, M1 = 900;
    const xOf = m => X0 + (Math.min(Math.max(m, M0), M1) - M0) / (M1 - M0) * (X1 - X0);
    const MARKS = [{ beat: 0, at: 540, label: "select", anchor: "start", dx: -8 }, { beat: 1, at: 640, label: "reviewer at paging", anchor: "start", dx: -8 },
      { beat: 2, at: 842, label: "review received", anchor: "middle", dx: 0 }];
    const marks = MARKS.map(m => {
      const c = s("circle", { cx: 0, cy: 70, r: 9 }), label = s("text", { x: 0, y: 48, "text-anchor": m.anchor }, m.label);
      const time = s("text", { class: "tick", x: 0, y: 104, "text-anchor": "middle" });
      const g = s("g", { class: "mark" }, c, label, time);
      return { ...m, g, c, label, time };
    });
    const clockLine = s("line", { class: "clock", x1: X0, x2: X0, y1: 56, y2: 84 });
    const axis = s("svg", { class: "s-pb-axis", viewBox: "0 0 520 116", role: "img" },
      s("line", { class: "line", x1: X0, x2: X1, y1: 70, y2: 70 }),
      s("text", { class: "tick", x: X0, y: 20, "text-anchor": "start" }, "Mon 09:00"),
      s("text", { class: "tick", x: X1, y: 20, "text-anchor": "end" }, "15:00"),
      clockLine, marks.map(m => m.g));
    const hm = m => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.floor(m) % 60).padStart(2, "0")}`;
    function placeMark(m, at) {
      m.at = at;
      const x = xOf(at);
      m.c.setAttribute("cx", x); m.label.setAttribute("x", m.anchor === "middle" ? Math.min(x, 420) : x + m.dx); m.time.setAttribute("x", x);
      m.time.textContent = hm(at);
    }
    marks.forEach(m => placeMark(m, m.at));

    // ----- Side -----
    const sizeBtns = SIZES.map((n, i) => button(`${n}`, null, { "aria-pressed": String(i === LARGE),
      "aria-label": `Load the ${NAMES[i].toLowerCase()} town with ${n} residents`, onclick: () => chooseSize(i) }));
    const townLine = h("p", { class: "s-pb-town" });
    const beat = h("div", { class: "s-pb-beat" });
    const dd = () => h("dd", {}, "–");
    const pr = { review: dd(), state: dd(), clock: dd() };
    const prCard = h("dl", { class: "s-pb-pr", "aria-label": "Live state of pull request paging, simulated", "aria-live": "polite" },
      [["Review", pr.review], ["State", pr.state], ["Clock", pr.clock]].map(([k, v]) => [h("dt", {}, k), v]));
    const same = h("p", { class: "s-pb-same", hidden: "" },
      "6 and 20 residents: reviewer ", h("b", {}, SAME[0][1]), ", same first-observed times (", SAME[0][2], ", ", h("b", {}, SAME[0][3]),
      "). One run each, not a throughput result.");
    const prev = button("Back", null, { "aria-label": "Back one beat (replays the town from 09:00)", onclick: () => onPrev() });
    const next = button("Next", "play", { class: "rt-btn rt-primary", "aria-label": "Advance to the next beat for pull request paging", onclick: () => onNext() });

    // ----- Stage: the live town with a labelled recorded frame until it is live -----
    // Real frames captured from this slide's live 48-resident town (1140×670, dark, full motion) at three beats.
    const FRAMES = [["play-big-start.webp", "09:00 · paging selected"], ["play-big-review.webp", "10:40 · reviewer at paging"],
      ["play-big-merged.webp", "14:02 · review received, paging merged"]];
    const frameFor = i => FRAMES[i];
    const img = h("img", { alt: "", width: "1140", height: "670", decoding: "async" });
    const src = h("span", { class: "s-pb-src" });
    const snap = h("p", { class: "s-pb-snap" });
    const recorded = h("div", { class: "s-pb-rec", role: "img" }, img, src, snap);
    // Slide-owned pins track the town's own projection of paging and its reviewer.
    const pinLabel = h("span", {}), whoLabel = h("span", {});
    const pin = h("div", { class: "s-pb-pin", hidden: "", "aria-hidden": "true" }, pinLabel);
    const who = h("div", { class: "s-pb-pin who", hidden: "", "aria-hidden": "true" });
    // The reviewer gets its own leader line and label, pushed away from paging so the two marks never share a cluster.
    const whoTag = h("div", { class: "s-pb-whotag", hidden: "", "aria-hidden": "true" }, whoLabel);
    const leadUnder = s("line", { stroke: "#0d1117", "stroke-width": 9 }), lead = s("line", { stroke: "#f0f6fc", "stroke-width": 4, "stroke-dasharray": "10 7" });
    const lines = h("div", { class: "s-pb-lines", hidden: "", "aria-hidden": "true" }, s("svg", {}, leadUnder, lead));
    // Highlight-and-mute: a slide-owned scrim dims the crowd around the selected pull request.
    const mute = h("div", { class: "s-pb-mute", hidden: "", "aria-hidden": "true" });
    const stage = h("div", { class: "s-pb-stage" }, t.el, recorded, mute, lines, pin, who, whoTag);
    const muteAt = (left, top, width, height, x, y) => {
      Object.assign(mute.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
      mute.style.setProperty("--x", `${x}px`);
      mute.style.setProperty("--y", `${y}px`);
      mute.hidden = false;
    };


    let target = 0, shown = 0, gen_ = 0, busy = null, on = false, stillMode = false, live = false, reviewer = "";
    function paintRecorded() {
      const large = size === LARGE || stillMode;
      const [file, what] = frameFor(target);
      img.hidden = !large;
      snap.hidden = large;
      if (large) {
        const href = new URL(`assets/${file}`, document.baseURI).href;
        if (img.src !== href) img.src = href;
      }
      src.textContent = !large ? `Loading · ${SIZES[size]} residents` : stillMode ? `Final recorded beat · 48 residents · ${what}` : `Recorded frame · 48 residents · ${what}`;
      snap.textContent = large ? "" : `The live ${NAMES[size].toLowerCase()} town is starting at 09:00 with ${backlog(size)}.`;
      recorded.setAttribute("aria-label", large
        ? `Recorded frame from this slide's live 48-resident town: ${what}. Simulated.`
        : `The ${SIZES[size]}-resident town is loading. Simulated.`);
    }
    let lastLive = null;
    function setLive(x) {
      live = x && !stillMode;
      recorded.hidden = live;
      if (!live) { pin.hidden = who.hidden = mute.hidden = whoTag.hidden = lines.hidden = true; paintRecorded(); paintCard(); }
      else if (lastLive) paintPr(...lastLive);
    }
    // The card always describes what the stage shows: the recorded run's beat, a loading town, or the live town.
    function paintCard() {
      if (live) return;
      prCard.setAttribute("aria-label", size === LARGE || stillMode ? "Recorded state of pull request paging, simulated" : "Pull request paging, town loading");
      if (size === LARGE || stillMode) return recordedPr();
      for (const k of Object.keys(pr)) pr[k].textContent = "…";
      pr.clock.textContent = "replaying from 09:00";
      clockLine.setAttribute("x1", xOf(M0)); clockLine.setAttribute("x2", xOf(M0));
    }
    function render() {
      const b = BEATS[target];
      beat.replaceChildren(h("h3", {}, stillMode ? `Final recorded beat · ${b.title}` : `▶ ${target + 1}/${BEATS.length} ${b.title}`),
        h("p", {}, ...b.what(stillMode ? LARGE : size)));
      marks.forEach(m => m.g.setAttribute("class", `mark${m.beat === target ? " now" : m.beat < target ? " done" : ""}`));
      axis.setAttribute("aria-label", `Simulated clock window from Monday 09:00 to 15:00, times first observed at 7.2-minute steps: select paging at ${hm(marks[0].at)}, reviewer at paging ${hm(marks[1].at)}, review received ${hm(marks[2].at)}. Now: ${b.title}.`);
      same.hidden = target < TOTAL;
      prev.disabled = target === 0;
      next.disabled = target === TOTAL;
      const i = stillMode ? LARGE : size;
      townLine.replaceChildren(h("b", {}, `${SIZES[i]} residents`), ` · ${backlog(i)} at 09:00`);
      paintRecorded();
      if (!live) paintCard();
    }
    function paintPr(p, now) {
      pr.review.textContent = p ? (p.review === "approved" ? `✓ approved${reviewer ? ` by ${reviewer}` : ""}` : reviewer ? `in review by ${reviewer}` : "none yet") : "–";
      pr.state.textContent = p?.state ?? "–";
      pr.clock.textContent = now == null ? "–" : `Mon ${hm(now / 60)}`;
      clockLine.setAttribute("x1", xOf(now == null ? M0 : now / 60)); clockLine.setAttribute("x2", xOf(now == null ? M0 : now / 60));
    }
    function recordedPr() {
      const by = SAME[LARGE][1], keep = reviewer;
      reviewer = target >= 1 ? by : "";
      paintPr({ author: "copilot", checks: "success", review: target >= TOTAL ? "approved" : "", state: target >= TOTAL ? "merged" : "open" },
        MARKS[target].at * 60);
      reviewer = keep;
    }

    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const events = (w, type) => w.RepoTown.query("town", { what: "events", type, limit: 500 }).items;
    const pull = v => v.world.model.entities.find(e => e.id === PR) ?? null;
    const now = w => w.RepoTown.query("town", "state").playbooks?.now ?? null;
    const arrival = w => events(w, "npc:arrived").find(e => e.lot === PR && /^d\d+$/.test(e.id));
    const received = w => events(w, "pull:reviewed").find(e => e.id === PR);
    const REACHED = [() => true, (v, w) => !!arrival(w), (v, w) => !!received(w)];
    function readout(v, w) {
      const a = arrival(w), r = received(w);
      if (a) reviewer = a.id;
      if (r?.by) reviewer = r.by;
      const n = now(w);
      if (a && !marks[1].fixed) { marks[1].fixed = true; placeMark(marks[1], n / 60); }
      lastLive = [pull(v), n];
      if (live) paintPr(...lastLive);
    }
    // A replaced or unloaded town page has no live city: stop quietly, a new page restarts the replay.
    const alive = (g, w) => g === gen_ && on && !stillMode && t.win() === w;
    async function reach(i, g, fast) {
      await t.run(async (v, w) => {
        if (!alive(g, w)) return;
        for (let n = 0; n < 600 && alive(g, w) && !REACHED[i](v, w); n++) {
          w.RepoTown.advanceTime("town", { game: 0.1 });
          if (i === 1 && arrival(w) && !marks[1].fixed) { marks[1].fixed = true; placeMark(marks[1], now(w) / 60); }
          if (i === 2 && received(w)) placeMark(marks[2], now(w) / 60);
          if (!fast) { readout(v, w); running(true); await sleep(40); }
        }
        if (alive(g, w)) readout(v, w);
        running(false);
      });
    }
    // While the live clock runs toward a beat, the heading says so instead of claiming the beat's time.
    function running(on) {
      const hd = beat.querySelector("h3");
      if (hd) hd.textContent = on && live ? `▶ ${target + 1}/${BEATS.length} clock running to ${BEATS[target].title.slice(0, 5)}…` : stillMode
        ? `Final recorded beat · ${BEATS[target].title}` : `▶ ${target + 1}/${BEATS.length} ${BEATS[target].title}`;
    }
    // Camera framing only: the town's own selection follows paging.
    const frame = () => t.el.querySelector("iframe");
    // Pressing Play (or any town control) after a beat started is the player's choice: keep that focus.
    let userAt = 0;
    for (const type of ["pointerdown", "keydown"]) t.el.addEventListener(type, () => { userAt = performance.now(); }, true);
    const keep = (before, at) => {
      if (userAt > at || before === frame() || document.activeElement !== frame()) return;
      before?.isConnected && before !== document.body ? before.focus() : frame().blur();
    };
    const PINS = ["paging · pinned", "paging · found", "paging · approved · merged"];
    function track() {
      if (!live) { pin.hidden = who.hidden = mute.hidden = whoTag.hidden = lines.hidden = true; return; }
      const f = frame(), v = t.win()?.town?.viewer;
      if (!f || !v) { mute.hidden = true; return; }
      const fr = f.getBoundingClientRect(), sr = stage.getBoundingClientRect(), scale = sr.width / stage.offsetWidth || 1;
      const place = (el, ref) => {
        let p = null;
        try { p = ref && v.locate(ref); } catch { p = null; }
        const inside = p && p.x >= 0 && p.y >= 0 && p.x <= f.clientWidth && p.y <= f.clientHeight;
        el.hidden = !inside;
        if (inside) el.style.transform = `translate(${(fr.left - sr.left) / scale + p.x}px, ${(fr.top - sr.top) / scale + p.y}px)`;
      };
      place(pin, PR);
      if (pin.hidden) mute.hidden = true;
      else {
        const ox = (fr.left - sr.left) / scale, oy = (fr.top - sr.top) / scale;
        const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(pin.style.transform);
        muteAt(ox, oy, f.clientWidth, f.clientHeight, +m[1] - ox, +m[2] - oy);
      }
      place(who, shown >= 1 ? reviewer : "");
      whoTag.hidden = lines.hidden = who.hidden || pin.hidden;
      if (!who.hidden && !pin.hidden) {
        const xy = el => /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(el.style.transform).slice(1).map(Number);
        const [px, py] = xy(pin), [rx, ry] = xy(who);
        // Away from paging, biased down so it never meets paging's label above its ring.
        let dx = rx - px, dy = ry - py;
        const len = Math.hypot(dx, dy) || 1;
        dx = dx / len - 0.35; dy = dy / len + 1;
        const n = Math.hypot(dx, dy) || 1, D = 150;
        const ox = (fr.left - sr.left) / scale, oy = (fr.top - sr.top) / scale;
        const tx = Math.min(Math.max(rx + dx / n * D, ox + 110), ox + f.clientWidth - 110);
        const ty = Math.min(Math.max(ry + dy / n * D, oy + 30), oy + f.clientHeight - 30);
        whoTag.style.transform = `translate(${tx}px, ${ty}px)`;
        for (const l of [leadUnder, lead]) { l.setAttribute("x1", rx); l.setAttribute("y1", ry); l.setAttribute("x2", tx); l.setAttribute("y2", ty); }
      }
    }
    async function frameBeat(g, before = document.activeElement) {
      const at = performance.now();
      await t.run((v, w) => {
        if (!alive(g, w)) return;
        const i = shown;
        v.select(PR);
        // Beat 0 frames the whole town; 10:40 frames paging in the crowd; 14:02 closes in on paging and its reviewer.
        if (i === 0) v.fitEntities([...v.world.plan.lots.keys()].slice(0, 500));
        else if (i === 1) { v.fitEntities([PR, ...(reviewer ? [reviewer] : [])]); v.zoom(0.5); }
        else { v.fitEntities([PR, ...(reviewer ? [reviewer] : [])]); v.zoom(0.8); }
        readout(v, w);
        pinLabel.textContent = PINS[i];
        whoLabel.textContent = `${reviewer} · reviewer`;
      });
      if (g !== gen_ || !on || stillMode) return;
      setLive(true);
      track();
      keep(before, at); setTimeout(() => keep(before, at), 300);
    }
    function work() {
      if (busy || !on || stillMode) return busy;
      const g = gen_, before = document.activeElement;
      busy = (async () => {
        try {
          await t.viewer();
          while (g === gen_ && shown !== target) {
            const fast = !live;
            if (target > shown) { await reach(shown + 1, g, fast); if (g !== gen_) break; shown++; }
            else { t.reset(); return; }
            if (!fast || shown === target) await frameBeat(g, before);
          }
          if (g === gen_) await frameBeat(g, before);
        } catch (error) {
          if (g === gen_) throw error;
        } finally { if (g === gen_) busy = null; }
      })();
      return busy;
    }
    // Any new town page (size switch, Back, toolbar Reset) starts at 09:00: show the recorded frame, then replay to the beat.
    function restart() {
      gen_++; busy = null; shown = 0; reviewer = ""; lastLive = null;
      marks[1].fixed = false; placeMark(marks[1], 640); placeMark(marks[2], 842);
      setLive(false);
      work();
    }
    new MutationObserver(records => {
      if (on && records.some(r => [...r.addedNodes].some(n => n.nodeName === "IFRAME"))) restart();
    }).observe(t.el, { childList: true, subtree: true });
    function chooseSize(i) {
      const changed = i !== size;
      size = i;
      if (changed) target = 0;
      sizeBtns.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
      render();
      if (changed) t.setVariant(variant(i));
    }
    function go(n) {
      if (n < 0 || n > TOTAL) return false;
      const back = n < shown;
      target = n; render();
      if (back) { gen_++; busy = null; setLive(false); t.reset(); } else work();
      return true;
    }
    const onNext = () => go(target + 1);
    const onPrev = () => go(target - 1);

    const sl = slide({
      group: "play",
      kicker: "A game to play GitHub",
      title: "Pin one pull request and a 48-resident crowd becomes one story you can follow",
      lede: LEDE,
      side: [
        tags("implemented", "simulated"),
        h("div", { class: "s-pb-sizes", role: "group", "aria-label": "Town size" }, "Residents", ...sizeBtns),
        townLine,
        axis,
        beat,
        prCard,
        same,
        h("div", { class: "s-pb-ctl", role: "group", "aria-label": "Step through the review" }, prev, next),
      ],
      stage,
      towns: [t],
      enter(dir) {
        on = true; stillMode = false; t.el.hidden = false;
        sl.el.classList.remove("s-pb-static");
        lede.textContent = LEDE;
        target = dir < 0 ? TOTAL : 0;
        if (size !== LARGE) chooseSize(LARGE);
        render(); restart();
      },
      leave: () => { on = false; gen_++; busy = null; },
      notes: "What: Synthetic town demo/metro, one generator and seed at 6, 20 or 48 residents, on a paused clock. Before the day starts, select paging, a pull request Copilot opened with passing checks; a ring pins it.\nWhy: In a crowd you find things by choosing what to follow. At 10:40 everyone is out talking and the ring and leader line still find paging, with a second pin on the resident who came to review it.\nWhen: At the 14:02 step paging is still pinned when its review is received, approved. The 6- and 20-resident runs showed the same first-observed times: one seeded run each, not a throughput result. Next: the field guide to everything else on screen.",
      extra: {
        stepNav: true,
        steps: () => [target, TOTAL],
        onNext, onPrev,
        describe: n => `${BEATS[n ?? target].title}.`,
        tick: () => track(),
        async still() {
          stillMode = true; gen_++; busy = null;
          sl.el.classList.add("s-pb-static");
          target = TOTAL; t.el.hidden = true;
          live = false; recorded.hidden = false; pin.hidden = who.hidden = mute.hidden = whoTag.hidden = lines.hidden = true;
          placeMark(marks[1], 640); placeMark(marks[2], 842);
          lede.textContent = STILL_LEDE;
          render(); paintRecorded();
          try { await img.decode(); } catch { /* the label still names the recorded frame */ }
        },
      },
    });
    sl.el.classList.add("s-play-big");
    const lede = sl.el.querySelector(":scope > header > p");
    render();
    return sl;
  },
});
