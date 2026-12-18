window.CracktroDeck.slide({
  id: "com-stats",
  scope: true,
  css: `
    .rt.s-com-stats { gap: 24px; }
    .rt.s-com-stats { --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #9198a1);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23); --rt-panel-2: light-dark(#fff, #0d1117);
      --rt-green: light-dark(#1a7f37, #3fb950); --rt-accent: var(--rt-green); }
    .s-com-stats .rt-head .cr-lede, .s-com-stats .rt-head p { color: var(--rt-fg); font-weight: 500; }
    .s-com-stats .rt-btn[aria-pressed="true"] { color: var(--rt-fg); background: var(--rt-panel-2);
      box-shadow: inset 0 -3px var(--rt-green); font-weight: 700; }
    .s-com-stats .s-st-stage { display: grid; grid-template-columns: 650px minmax(0, 1fr); gap: 24px; min-height: 0; }
    .s-com-stats .s-st-town { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 14px; min-height: 0; }
    .s-com-stats .s-st-controls, .s-com-stats .s-st-row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
    .s-com-stats .s-st-controls .rt-seg { margin: 0; }
    .s-com-stats .s-st-say { margin: 8px 0 0; font: 400 21px/1.3 var(--sans); }
    .s-com-stats .s-st-figure { margin: 0; min-height: 0; padding: 24px; border: 2px solid var(--rt-line); border-radius: 18px;
      background: var(--rt-panel); display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto; gap: 10px; }
    .s-com-stats .s-st-source { font: 600 21px/1.2 var(--mono); }
    .s-com-stats .s-st-stats { margin: 0; font: 700 28px/1.2 var(--sans); }
    .s-com-stats .s-st-chart { width: 100%; height: 100%; display: block; }
    .s-com-stats .s-st-chart text { fill: var(--rt-fg); font: 400 24px var(--sans); }
    .s-com-stats .s-st-chart .s-st-count { font: 500 21px var(--mono); }
    .s-com-stats .s-st-chart .s-st-grid { stroke: var(--rt-line); }
    .s-com-stats .s-st-chart .s-st-axis { stroke: var(--rt-fg); stroke-width: 1.5; }
    .s-com-stats .s-st-chart .s-st-bin { fill: var(--rt-green); }
    .s-com-stats .s-st-chart .s-st-input { fill: var(--rt-fg); }
    .s-com-stats figcaption { font: 400 22px/1.3 var(--sans); }
  `,
  build: (k) => {
    const { h, s, town, slide, button, stepper } = k;

    // Illustrative fixture driven by RepoTown's actual playbook engine.
    const N = 36, REVIEWERS = 22, PULLS = 120, ISSUES = 60;
    const NAMES = "Ada Bo Cy Dee Eli Fay Gus Hal Ida Jo Kai Lu Max Nia Oz Pia Quin Rae Sol Tia Uma Vic Wen Xan Yui Zed Abe Bea Cal Dot Ezra Fin Gia Hu Ivo Jun".split(" ");
    const AREA = ["Dialog", "Sidebar", "Search", "Webhook", "Pagination", "Export", "Theme", "Token", "Picker", "Upload"];
    const WHAT = ["copy fix", "edge case", "tidy", "error text", "retry", "label"];
    function build(seedN) {
      let seed = (seedN * 2654435761) >>> 0 || 1;
      const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
      const people = [], developers = {};
      for (let i = 0; i < N; i++) {
        const id = `r${String(i + 1).padStart(2, "0")}`;
        people.push({ id, avatar: i % 2 ? "ducky" : "mona", label: NAMES[i], script: "idle" });
        developers[id] = { skills: { ui: 60 + Math.floor(rnd() * 36), api: 60 + Math.floor(rnd() * 36) },
          proficiency: ["learning", "practiced", "experienced"][Math.floor(rnd() * 3)] };
      }
      const pulls = Array.from({ length: PULLS }, (_, n) => ({ id: `p${n + 1}`, number: 200 + n,
        title: `${AREA[n % AREA.length]} ${WHAT[n % WHAT.length]}`, state: "open", author: "copilot", checks: "success", size: 40,
        work: { domain: n % 2 ? "api" : "ui", head: `h${n + 1}` } }));
      const issues = Array.from({ length: ISSUES }, (_, n) => ({ id: `i${n + 1}`, number: 400 + n,
        title: `${AREA[(n + 3) % AREA.length]} ${WHAT[(n + 1) % WHAT.length]}`, state: "open", labels: ["bug"], work: { domain: n % 2 ? "ui" : "api" } }));
      const ids = people.map(p => p.id);
      return {
        data: { name: "demo/stats-lab", branch: { name: "main", status: "success" }, issues, pulls, people },
        game: { game: "town", seed: `stats-${seedN}`, simulation: { weeklyCoins: 3000, meetings: [], developers } },
        playbooks: [
          { manifest: "town.review", developers: ids.slice(0, REVIEWERS) },
          { manifest: "town.code", developers: ids.slice(REVIEWERS) },
          { manifest: "town.repair", developers: ids.slice(REVIEWERS) },
        ],
        view: { sound: false, minimap: false },
      };
    }
    const SEEDS = [1, 2, 3];
    const t = town({ title: "demo/stats-lab", slideControls: true,
      variants: SEEDS.map(n => ({ label: `Seed ${n}`, config: build(n), flags: ["cityTime"] })),
      onVariant: n => ready(n) });

    const DAY = 86400, WEEK = 7 * DAY, HOUR = 3600;
    const shift = (a, b) => {
      let sum = 0;
      for (let d = Math.floor(a / DAY); d * DAY < b; d++) {
        if ((d * DAY) % WEEK >= 5 * DAY) continue;
        const lo = Math.max(a, d * DAY + 9 * HOUR), hi = Math.min(b, d * DAY + 17 * HOUR);
        if (hi > lo) sum += hi - lo;
      }
      return sum / HOUR;
    };
    const DAYS = 5, BINS = 24, ASSUMED = [2, 3, 7];
    // Seed 1, generated by this five-working-day replay at 762e627ca91c17618ba70111e83d8cd0cd6be6dd.
    const sample = { seed: 1, bins: [0, 0, 0, 27, 25, 12, 18, 0, 5, 0, 4, 5, 2, 0, 0, 1, 1, 1, 0, 2, 1, 0, 0, 0], median: "5.2" };
    const chart = s("svg", { class: "s-st-chart", viewBox: "0 0 980 475", role: "img" });
    const source = h("span", { class: "s-st-source" });
    const stats = h("p", { class: "s-st-stats" });
    let result, revealed = false, resetNeeded = false, gen = 0;
    function draw() {
      const data = revealed ? result ?? sample : null;
      source.textContent = !data ? "Review model inputs" : `${result ? "Interactive replay" : "Recorded run"} · Seed ${data.seed} · 5 working days`;
      const count = data?.bins.reduce((sum, n) => sum + n, 0);
      const tail = data?.bins.slice(10).reduce((sum, n) => sum + n, 0);
      stats.textContent = !data ? "Three starting work estimates"
        : count ? `${count} reviews finished · Median ${data.median} h` : "No reviews finished";
      const left = 60, right = 948, top = 60, base = 325;
      const x = hour => left + hour * (right - left) / BINS;
      const max = Math.ceil(Math.max(30, ...(data?.bins ?? [])) / 10) * 10;
      const y = n => base - (base - top) * n / max;
      const text = (value, x, y, attrs = {}) => s("text", { x, y, ...attrs }, String(value));
      const line = (x1, y1, x2, y2, cls) => s("line", { x1, y1, x2, y2, class: cls });
      const nodes = [];
      if (data) {
        nodes.push(text("Reviews per one-hour bin", left, 36), text(`${tail} took 10 h or more`, right, 36, { "text-anchor": "end" }));
        for (let tick = 0; tick <= max; tick += 10) {
          nodes.push(text(tick, left - 12, y(tick) + 7, { class: "s-st-count", "text-anchor": "end" }),
            line(left, y(tick), right, y(tick), tick ? "s-st-grid" : "s-st-axis"));
        }
        data.bins.forEach((n, i) => {
          if (n) nodes.push(s("rect", { class: "s-st-bin", x: x(i) + 1, y: y(n), width: x(1) - x(0) - 2, height: base - y(n) },
            s("title", {}, `${i === BINS - 1 ? `${i}+` : `${i} to under ${i + 1}`} h: ${n} completed`)));
        });
        for (let tick = 0; tick < BINS; tick += 4) nodes.push(text(tick, x(tick), 359, { class: "s-st-count", "text-anchor": "middle" }));
        nodes.push(text("23+", x(23.5), 359, { class: "s-st-count", "text-anchor": "middle" }),
          text("On-shift hours from claim to finish", x(13), 392, { "text-anchor": "middle" }));
      } else {
        nodes.push(text("Do reviews finish at those times?", left, 150),
          text("Next: reveal five days of completed reviews.", left, 195));
      }
      const markerY = data ? 405 : 235;
      for (const work of ASSUMED) {
        const px = x(work);
        nodes.push(s("path", { class: "s-st-input", d: `M${px} ${markerY} l-7 11 h14 z` }),
          text(`${work}h`, px, markerY + 39, { class: "s-st-count", "text-anchor": "middle" }));
      }
      nodes.push(text("Starting work estimates", x(8), markerY + 37));
      chart.replaceChildren(...nodes);
      const distribution = data?.bins.flatMap((n, i) => n ? [`${i === BINS - 1 ? `${i} or more` : `${i} to under ${i + 1}`} hours: ${n}`] : []).join("; ");
      chart.setAttribute("aria-label", `${source.textContent}. ${stats.textContent}. Synthetic, not real developer data. Assumed work: 2, 3, or 7 hours.${distribution ? ` Completed reviews by on-shift time from claim to finish: ${distribution}.` : ""}`);
    }

    const say = h("p", { class: "s-st-say", role: "status" });
    const runButton = button("Run 5 days", null, { class: "rt-btn rt-primary", onclick: run });
    function ready(i) {
      gen++;
      result = null;
      resetNeeded = false;
      runButton.disabled = false;
      runButton.textContent = "Run 5 days";
      say.textContent = `Seed ${SEEDS[i]} ready to run. Tab into the town; Shift+Esc returns.`;
      draw();
    }
    function delta(v) {
      const snap = v.world.playbooks.snapshot(), now = snap.now, day = Math.floor(now / DAY), tod = now % DAY;
      const close = day * DAY + 17 * HOUR - 60;
      if (snap.onDuty && now < close - 600) return { dt: Math.min(2 * HOUR, close - now) / 4320, end: false };
      let next = tod < 9 * HOUR ? day * DAY + 9 * HOUR : (day + 1) * DAY + 9 * HOUR;
      while (Math.floor(next / DAY) % 7 >= 5) next += DAY;
      return { dt: (next - now) / 4320, end: true };
    }
    async function run() {
      if (runButton.disabled) return;
      const g = ++gen, seed = SEEDS[t.index];
      runButton.disabled = true;
      say.textContent = `Running Seed ${seed}…`;
      let off = [];
      try {
        if (resetNeeded) await t.reset();
        resetNeeded = true;
        const live = await t.run((v, w) => ({ v, w }));
        if (g !== gen) return;
        if (!live) throw new Error("Stats lab town was not available");
        const open = new Map(), finished = [];
        const key = e => `${e.owner}|${e.target}`;
        off = [
          live.v.world.on("playbook:claimed", e => { if (e.action === "review") open.set(key(e), e.time); }),
          live.v.world.on("playbook:completed", e => {
            if (e.action !== "review") return;
            const at = open.get(key(e));
            if (open.delete(key(e))) finished.push(shift(at, e.time));
          }),
          live.v.world.on("playbook:cancelled", e => { if (e.action === "review") open.delete(key(e)); }),
        ];
        let days = 0;
        for (let ticks = 0; days < DAYS && g === gen && ticks < 80; ticks++) {
          const { dt, end } = delta(live.v);
          live.w.RepoTown.advanceTime("town", { game: dt });
          if (end) {
            days++;
            say.textContent = `Seed ${seed} · ${days} of ${DAYS} working days`;
          }
          await new Promise(resolve => setTimeout(resolve, 0));
        }
        if (g !== gen) return;
        if (days !== DAYS) throw new Error("Stats lab did not reach five working days");
        const bins = Array(BINS).fill(0);
        finished.sort((a, b) => a - b);
        for (const duration of finished) bins[Math.min(BINS - 1, Math.floor(duration))]++;
        const mid = Math.floor(finished.length / 2);
        const median = finished.length ? ((finished[mid] + finished[Math.floor((finished.length - 1) / 2)]) / 2).toFixed(1) : null;
        result = { seed, bins, median };
        if (!steps.onNext()) draw();
        say.textContent = `Seed ${seed}: ${finished.length} reviews finished, ${open.size} still in progress (not counted).`;
        runButton.textContent = "Replay 5 days";
      } catch (error) {
        if (g !== gen) return;
        console.error("Could not run the stats lab.", error);
        say.textContent = "The run stopped early. Try running it again.";
      } finally {
        off.forEach(f => f());
        if (g === gen) runButton.disabled = false;
      }
    }
    const stage = h("div", { class: "s-st-stage" },
      h("div", { class: "s-st-town" },
        h("div", { class: "s-st-controls" }, runButton, t.controls.querySelector(".rt-seg")), t.el, say),
      h("figure", { class: "s-st-figure" }, h("div", { class: "s-st-row" }, h("span", { class: "rt-tag" }, "SYNTHETIC"), source),
        stats, chart, h("figcaption", {}, "Starts at claim, not when the PR joins the queue. Unfinished reviews are excluded.")));
    const steps = stepper(1, { el: stage, onStep: i => { revealed = i > 0; draw(); },
      describe: ["Reveal Seed 1's completed reviews after five simulated working days. The bars spread beyond the three assumed work estimates."] });
    const out = slide({
      group: "communities",
      kicker: "Modeling developer communities · Review times",
      title: "One seed, many review times",
      lede: "The town draws a work estimate for each review. Delays and work pace shape when it finishes.",
      layout: "wide",
      towns: [t],
      stage,
      enter: dir => { ready(t.index); steps.enter(dir); },
      leave: () => { gen++; },
      extra: { steps: steps.steps, onNext: steps.onNext, onPrev: steps.onPrev, still: steps.still, describe: steps.describe },
      notes: "What: Same seed replays the same town; it does not give every review the same work draw.\nWhy: Compare the markers for assumed work with the bars for elapsed on-shift time after claim. The five-day result is synthetic and leaves unfinished jobs out.\nWhen: Reveal the recorded Seed 1 histogram, then optionally replay it or change the seed. Next: what if work arrives faster than the town can review it?",
    });
    out.el.classList.add("s-com-stats");
    return out;
  },
});
