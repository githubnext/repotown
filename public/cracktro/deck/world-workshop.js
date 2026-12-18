window.CracktroDeck.slide({
  id: "world-workshop",
  scope: true,
  css: `
    .s-world-workshop .rt-side { gap: 14px; }
    /* The runtime's lede colour is not mirrored; keep the paused-clock subtitle readable in light mode. */
    .s-world-workshop .cr-head > .cr-lede { color: light-dark(#424a53, #c9d1d9); }
    /* Stage overlays sit on the town frame, which stays dark in both schemes, so their colours are pinned. */
    .s-world-workshop .s-ww-cover { position: absolute; }
    .s-world-workshop .s-ww-beat { display: grid; gap: 10px; padding: 16px 20px; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); }
    .s-world-workshop .s-ww-beat h3 { margin: 0; color: var(--rt-fg); font: 700 28px/1.25 var(--sans); }
    .s-world-workshop .s-ww-beat p { margin: 0; color: var(--rt-muted); font-size: 23px; line-height: 1.4; }
    .s-world-workshop .s-ww-beat b { color: var(--rt-fg); }
    .s-world-workshop .s-ww-strip { position: absolute; z-index: 0; left: 18px; right: 18px; bottom: 18px; display: grid; gap: 8px; }
    .s-world-workshop .s-ww-strip table { width: 100%; border-collapse: separate; border-spacing: 0;
      padding: 10px 16px; border: 2px solid light-dark(#3d444d, #3d444d); border-radius: 14px; background: light-dark(#0d1117, #0d1117); color: light-dark(#f0f6fc, #f0f6fc); }
    .s-world-workshop .s-ww-strip[hidden] { display: none; }
    .s-world-workshop .s-ww-strip .s-ww-cap { justify-self: start; padding: 2px 8px; border-radius: 6px; background: light-dark(#0d1117, #0d1117); text-align: left; color: light-dark(#9198a1, #9198a1); font: 600 18px/1.2 var(--mono); letter-spacing: .06em; text-transform: uppercase; }
    .s-world-workshop .s-ww-strip th { padding: 3px 12px 3px 0; text-align: left; color: light-dark(#9198a1, #9198a1); font: 400 22px/1.3 var(--sans); white-space: nowrap; }
    .s-world-workshop .s-ww-strip td { padding: 3px 32px 3px 0; font: 600 22px/1.3 var(--mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .s-world-workshop .s-ww-strip td.after { color: light-dark(#9198a1, #9198a1); }
    .s-world-workshop .s-ww-strip td.same { padding-right: 0; text-align: right; font: 700 24px/1.3 var(--sans); color: light-dark(#3fb950, #3fb950); }
    .s-world-workshop .s-ww-strip.lit table { border-color: light-dark(#3fb950, #3fb950); }
    .s-world-workshop .s-ww-strip.lit td.after { color-scheme: dark; color: light-dark(#f0f6fc, #f0f6fc); }
    .s-world-workshop .s-ww-ctl { display: flex; flex-wrap: wrap; gap: 10px; }
    .s-world-workshop .s-ww-ctl .rt-btn[disabled] { opacity: .5; cursor: default; }
    .s-world-workshop.s-ww-static .s-ww-ctl { display: none; }
    .s-world-workshop .s-ww-stage { position: relative; display: grid; min-height: 0; min-width: 0; }
    .s-world-workshop .s-ww-stage > .rt-town { min-height: 0; }
    .s-world-workshop .s-ww-stage .rt-frame { overflow: hidden; }
    .s-world-workshop .s-ww-stage .rt-frame iframe { transform-origin: 0 0; }
    .s-world-workshop .s-ww-stage > .rt-town[hidden], .s-world-workshop .s-ww-rec[hidden] { display: none; }
    .s-world-workshop .s-ww-stage:has(> .s-ww-rec:not([hidden])) .rt-idle { visibility: hidden; }
    .s-world-workshop .s-ww-rec { position: absolute; inset: 0; z-index: 0; display: grid; align-content: end; padding: 16px 18px;
      border: 2px solid var(--rt-line); border-radius: 18px; background: light-dark(#0d1117, #0d1117); overflow: hidden; }
    .s-world-workshop .s-ww-rec > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: top left; }
    .s-world-workshop .s-ww-clip { position: absolute; z-index: 0; inset: 0; overflow: hidden; border-radius: 18px; pointer-events: none; }
    .s-world-workshop .s-ww-clip[hidden], .s-world-workshop .s-ww-ring[hidden] { display: none; }
    .s-world-workshop .s-ww-clip svg { position: absolute; inset: 0; width: 100%; height: 100%; }
    .s-world-workshop .s-ww-clip path { fill: light-dark(rgb(1 4 9 / .6), rgb(1 4 9 / .6)); fill-rule: evenodd; }
    .s-world-workshop .s-ww-ring { position: absolute; left: 0; top: 0; }
    .s-world-workshop .s-ww-ring::after { content: ""; position: absolute; left: 0; right: 0; bottom: -4px; height: 4px; border-radius: 2px; background: light-dark(#3fb950, #3fb950); }
    .s-world-workshop .s-ww-ring span { position: absolute; top: 50%; transform: translateY(-50%); padding: 4px 12px; border-radius: 8px; white-space: nowrap;
      border: 3px solid light-dark(#3fb950, #3fb950); outline: 3px solid light-dark(#0d1117, #0d1117); background: light-dark(#0d1117, #0d1117); color: light-dark(#f0f6fc, #f0f6fc); font: 700 20px/1.2 var(--sans); }
  `,
  build: (k) => {
    const { h, s, town, slide, tags, button } = k;

    const docsBook = { version: 1, id: "team.docs", contributes: [
      { id: "open", point: "simulation.queries", query: { kind: "issue", state: "open" } },
      { id: "code", point: "simulation.rules", rule: { action: { id: "code", targets: "open" }, priority: 4, cooldownMinutes: 0 } },
    ] };
    const config = {
      data: {
        name: "demo/workshop",
        branch: { name: "main", status: "success" },
        issues: [
          { id: "i-docs", number: 1, title: "Document the export command", state: "open", labels: ["documentation"] },
          { id: "i-dark", number: 2, title: "Add a dark mode toggle", state: "open", labels: ["enhancement"] },
        ],
        pulls: [
          { id: "p-login", number: 3, title: "Fix login timeout", state: "open", author: "mona", checks: "failure" },
          { id: "p-cache", number: 4, title: "Cache search results", state: "open", author: "ducky", checks: "success" },
        ],
        agents: [{ id: "ag-triage", name: "Issue triage", engine: "copilot", status: "idle",
          workflow: { on: "issues", tools: ["github"], outputs: ["add-labels"], prompt: "Label new issues by area." } }],
        planetariums: [{ id: "team.triage", name: "Triage Planetarium", summary: "Adds a Triage picker that lists open issues.",
          contributes: [{ id: "triage", point: "picker.views", view: { heading: "Triage", filter: { kind: "issue", state: "open" } } }] }],
        people: [{ id: "dev01", avatar: "mona" }, { id: "dev02", avatar: "ducky" }, { id: "dev03", avatar: "mona" }],
        events: [{ text: "Workshop district opened" }],
      },
      game: { game: "town", seed: "workshop" },
      extensions: [{ version: 1, id: "team.workshop", contributes: [
        { id: "plan", point: "lots.actions", view: { kind: "issue", label: "Plan work", aboutLabel: "Plan work on {label}", icon: "issue-opened", order: 5 } },
        { id: "bench", point: "lots", lot: { district: "playbook", tone: "accent", pattern: "grid", scenes: ["garden"] } },
      ] }],
      playbooks: [
        { manifest: "town.review", developers: ["dev01", "dev02"] },
        { manifest: docsBook, developers: ["dev03"] },
      ],
      view: { motion: false, sound: false },
    };
    const t = town({ edit: true, title: "demo/workshop", config, flags: ["cityTime"], minimal: true,
      hint: "Clock paused. Steps open the real playbook board; Play shows the whole board, Shift+Esc returns." });

    // ----- Beats: one board, three things to read on it. `marks` name the board rows a beat rings. -----
    const BEATS = [
      { title: "Mona would review #4", zoom: true, marks: [["dev01", "prediction, not a claim"]],
        what: () => ["Her best offer. ", h("b", {}, "Nothing is reserved"), " in town."] },
      { title: "Ducky: Work slot occupied", zoom: true, marks: [["dev02", "occupied in the preview only"]],
        what: () => ["Inside the preview, not in town: ", h("b", {}, "nobody has claimed #4"), "."] },
      { title: "Nothing moved", zoom: true,
        marks: [["dev01", "would review"], ["dev02", "occupied in preview only"], ["activity", "1 entry: just Enabled"]],
        what: () => [h("b", {}, "Before = board open."), ...stillMode ? [] : [" Save applies playbook edits."]] },
    ];
    const TOTAL = BEATS.length - 1;
    const LEDE = "One synthetic town on a paused clock. Two residents share the Review open PRs playbook; its board previews their next moves.";
    const STILL_LEDE = "Recorded from one synthetic town on a paused clock: the Review open PRs board previews its two residents' next moves.";

    // Recorded in this slide's live town (loopback preview, full motion, Chrome). Live values replace these once the town is up.
    const REC = {
      matching: "town.review/review: 2 matching targets",
      dev01: "Mona (dev01): review #4 · town.review/review · 2 coins · score 10.08",
      dev02: "Ducky (dev02): Work slot occupied",
      ledger: { clock: "Mon 09:00", activity: "1 · Enabled", pr: "open · no review" },
    };
    const FRAMES = ["world-workshop-mona.webp", "world-workshop-ducky.webp", "world-workshop-same.webp"];

    // ----- The stage strip: what opening the board changed -----
    const LEDGER = [["Clock", "clock"], ["Activity", "activity"], ["PR #4", "pr"]];
    const cells = Object.fromEntries(LEDGER.map(([, key]) => [key, [h("td", {}, "–"), h("td", { class: "after" }, "–"), h("td", { class: "same" }, "")]]));
    const ledgerCap = h("div", { class: "s-ww-cap" });
    const ledger = h("div", { class: "s-ww-strip" }, ledgerCap, h("table", {},
      h("thead", {}, h("tr", {}, h("td", {}), h("th", { scope: "col" }, "before"), h("th", { scope: "col" }, "board open"), h("td", {}))),
      h("tbody", {}, LEDGER.map(([label, key]) => h("tr", {}, h("th", { scope: "row" }, label), ...cells[key])))));
    const beat = h("div", { class: "s-ww-beat" });
    const prev = button("Back", null, { "aria-label": "Back one beat on the playbook board", onclick: () => onPrev() });
    const next = button("Next", "play", { class: "rt-btn rt-primary", "aria-label": "Next beat on the playbook board", onclick: () => onNext() });

    // ----- Stage: the live town, with a labelled recorded frame until it is live -----
    const img = h("img", { alt: "", decoding: "async" });
    const recorded = h("div", { class: "s-ww-rec", role: "img" }, img);
    // Highlight-and-mute: a slide-owned scrim with holes over the board rows being read, each underlined and labelled.
    const scrim = s("path", {});
    const rings = [0, 1, 2].map(() => { const tag = h("span", {}); return { tag, el: h("div", { class: "s-ww-ring", hidden: "" }, tag) }; });
    // Mona's row ends in the raw rule id, coins and score; a cover in the panel's own colour hides that tail (Reading lists it).
    const cover = h("div", { class: "s-ww-cover", hidden: "" });
    const clip = h("div", { class: "s-ww-clip", hidden: "", "aria-hidden": "true" }, cover, s("svg", {}, scrim), rings.map(r => r.el));
    const stage = h("div", { class: "s-ww-stage" }, t.el, recorded, clip, ledger);

    let target = 0, gen = 0, on = false, stillMode = false, live = false, busy = null;
    let lines = null, base = null, now = null;

    function paintRecorded() {
      const href = new URL(`assets/${FRAMES[target]}`, document.baseURI).href;
      if (img.src !== href) img.src = href;
      recorded.setAttribute("aria-label", `Recorded frame from this slide's live town: the Review open PRs board, ${BEATS[target].title}. Simulated.`);
    }
    // Readouts always describe what the stage shows: the recorded frame or the live board.
    function paintSide() {
      const led = live && base && now ? [base, now] : [REC.ledger, REC.ledger];
      // The strip's caption is also the stage's source label.
      ledgerCap.textContent = live ? "Live board · town state · simulated" : `Recorded frame ${target + 1}/${BEATS.length} · town state · simulated`;
      const peak = target === TOTAL;
      for (const [, key] of LEDGER) {
        const [a, b, same] = cells[key];
        a.textContent = led[0][key]; b.textContent = peak ? led[1][key] : "not checked yet";
        same.textContent = !peak ? "" : led[0][key] === led[1][key] ? "= same" : "changed";
      }
      ledger.classList.toggle("lit", peak);
    }
    function render() {
      const b = BEATS[target];
      beat.replaceChildren(h("h3", {}, stillMode ? `Final beat · ${b.title}` : `▶ ${target + 1}/${BEATS.length} ${b.title}`), h("p", {}, ...b.what()));
      prev.disabled = target === 0;
      next.disabled = target === TOTAL;
      paintRecorded();
      paintSide();
    }
    function setLive(x) {
      live = x && !stillMode;
      recorded.hidden = live;
      ledger.hidden = false;
      if (!live) { clip.hidden = true; zoomTo(null); }
      paintSide();
    }

    const hm = sec => `Mon ${String(Math.floor(sec / 3600) % 24).padStart(2, "0")}:${String(Math.floor(sec / 60) % 60).padStart(2, "0")}`;
    function readState(v, w) {
      const st = w.RepoTown.query("town", "state").playbooks ?? {};
      const p = v.world.model.byId.get("p-cache");
      const mine = (st.trace ?? []).filter(e => e?.id === "town.review" || typeof e?.rule === "string" && e.rule.startsWith("town.review/"));
      return { clock: st.now == null ? "–" : hm(st.now),
        activity: `${mine.length} · ${mine.map(e => e.type === "enabled" ? "Enabled" : e.type).join(", ") || "none"}`,
        pr: p ? `${p.state}${p.review ? ` · ${p.review}` : " · no review"}` : "–" };
    }
    const board = w => w.document.querySelector("[data-table=playbook]");
    const rowNode = (el, key) => key === "activity"
      ? el.querySelector(".ccity-is-timeline li:last-child")
      : [...el.querySelector("[data-preview]").children].find(c => key === "matching" ? c.textContent.startsWith("town.review/review:") : c.textContent.includes(`(${key})`));
    const frame = () => t.el.querySelector("iframe");
    // Mona's row is read up to "#4"; `cut` splits it into the part the slide shows and the tail it covers.
    const CUT = { dev01: "#4" };
    function rowRanges(doc, node, key) {
      const whole = doc.createRange(); whole.selectNodeContents(node);
      const marker = CUT[key], text = node.textContent, i = marker ? text.indexOf(marker) : -1;
      if (i < 0) return { shown: whole, tail: null };
      let at = i + marker.length;
      const walk = doc.createTreeWalker(node, 4);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (at <= n.data.length) {
          const shown = doc.createRange(), tail = doc.createRange();
          shown.setStart(node, 0); shown.setEnd(n, at);
          tail.setStart(n, at); tail.setEnd(node, node.childNodes.length);
          return { shown, tail };
        }
        at -= n.data.length;
      }
      return { shown: whole, tail: null };
    }
    const panelColour = (w, n) => {
      for (; n; n = n.parentElement) { const c = w.getComputedStyle(n).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; }
      return "#0d1117";
    };

    // Camera framing only: zoom the slide's view of the frame onto Preview and the board's activity. Play shows the whole board.
    let zoomed = "";
    function zoomTo(view) {
      const f = frame(), css = view ? `translate(${view.tx}px, ${view.ty}px) scale(${view.z})` : "", key = `${css} ${view?.inset ?? ""}`;
      if (f && zoomed !== key) { f.style.transform = css; f.style.clipPath = view ? `inset(${view.inset.map(x => `${x}px`).join(" ")})` : ""; zoomed = key; }
    }
    // Fit the Preview lines and the activity entry above the strip, crop everything else, and leave room for the labels on the right.
    function viewFor(el, f, avail) {
      const range = f.contentDocument.createRange(), box = n => { range.selectNodeContents(n); return range.getBoundingClientRect(); };
      const rs = [...el.querySelector("[data-preview]").children, rowNode(el, "activity")].filter(Boolean).map(box).filter(r => r.width > 0);
      const W = f.clientWidth, H = f.clientHeight, room = 250;
      // Pad less than the panel's own padding, so the crop drops its borders instead of cutting them.
      const left = Math.min(...rs.map(r => r.left)) - 8, right = Math.max(...rs.map(r => r.right)) + 8;
      const top = Math.min(...rs.map(r => r.top)) - 8, bottom = Math.max(...rs.map(r => r.bottom)) + 8;
      const w = right - left, hgt = bottom - top;
      const z = Math.max(1, Math.min(2, (W - 40 - room) / w, avail * 0.94 / hgt));
      return { z, tx: 20 - left * z, ty: (avail - hgt * z) / 2 - top * z, inset: [top, W - right, H - bottom, left].map(x => Math.max(0, Math.round(x))) };
    }
    function track() {
      const f = frame(), w = t.win(), el = live && f && w && board(w);
      const hide = () => { clip.hidden = true; };
      if (!el || !el.querySelector("[data-preview]")) { zoomTo(null); return hide(); }
      const playing = document.activeElement === f;
      // Play hands the whole board to the player: no zoom, scrim or strip.
      ledger.hidden = playing;
      const box = f.parentElement.getBoundingClientRect(), sr = stage.getBoundingClientRect(), scale = sr.width / stage.offsetWidth || 1;
      const ox = (box.left - sr.left) / scale, oy = (box.top - sr.top) / scale, W = f.clientWidth, H = f.clientHeight;
      const view = BEATS[target].zoom && !playing ? viewFor(el, f, Math.min(H, ledger.offsetTop - oy - 10)) : { z: 1, tx: 0, ty: 0 };
      zoomTo(view.z === 1 && !view.tx && !view.ty ? null : view);
      if (playing) return hide();
      const at = r => ({ x: view.tx + r.left * view.z, y: view.ty + r.top * view.z, w: r.width * view.z, h: r.height * view.z });
      const mona = rowNode(el, "dev01"), tail = mona && rowRanges(w.document, mona, "dev01").tail?.getBoundingClientRect();
      cover.hidden = !tail || tail.width <= 0;
      if (!cover.hidden) {
        const c = at(tail);
        Object.assign(cover.style, { left: `${ox + c.x}px`, top: `${oy + c.y - 2}px`, width: `${c.w + 4}px`, height: `${c.h + 4}px`, background: panelColour(w, mona) });
      }
      const holes = [];
      rings.forEach((ring, i) => {
        const [key, label] = BEATS[target].marks[i] ?? [];
        const node = key && rowNode(el, key);
        const r = node && rowRanges(w.document, node, key).shown.getBoundingClientRect();
        const pad = 3, x = r && view.tx + (r.left - pad) * view.z, y = r && view.ty + (r.top - pad) * view.z;
        const width = r && (r.width + 2 * pad) * view.z, height = r && (r.height + 2 * pad) * view.z;
        ring.el.hidden = !r || r.width <= 0 || y < 0 || y + height > H || x < 0;
        if (ring.el.hidden) return;
        Object.assign(ring.el.style, { left: `${ox + x}px`, top: `${oy + y}px`, width: `${width}px`, height: `${height}px` });
        // Each label follows its own row, so it never covers another one.
        ring.tag.textContent = label;
        ring.tag.style.left = `${Math.min(width + 16, W - x - ring.tag.offsetWidth - 12)}px`;
        holes.push(`M${ox + x} ${oy + y}h${width}v${height}h${-width}z`);
      });
      const cw = clip.clientWidth, ch = clip.clientHeight;
      scrim.setAttribute("d", `M0 0H${cw}V${ch}H0z${holes.join("")}`);
      clip.hidden = !holes.length;
    }
    function closeAll(v, w) {
      v.closeEditor(); v.closeIssue();
      for (const d of w.document.querySelectorAll("dialog[open]")) d.close();
    }
    async function showBeat(g) {
      await t.run((v, w) => {
        if (g !== gen || !on || stillMode) return;
        base ??= readState(v, w);
        if (!board(w) || board(w).hidden || !board(w).closest("dialog[open]")) { closeAll(v, w); v.editPlaybooks("playbook:town.review"); }
        const el = board(w)?.querySelector("[data-preview]");
        if (!el) return;
        board(w).querySelector("[role=tab]")?.scrollIntoView({ block: "nearest" });
        board(w).querySelector(".ccity-is-timeline")?.scrollIntoView({ block: "nearest" });
        const all = [...el.children].map(c => c.textContent.trim());
        lines = { matching: all.find(x => x.startsWith("town.review/review:")), dev01: all.find(x => x.includes("(dev01)")),
          dev02: all.find(x => x.includes("(dev02)")) };
        now = readState(v, w);
      });
      if (g !== gen || !on || stillMode || !lines) return;
      setLive(true);
      track();
    }
    function work() {
      if (busy || !on || stillMode) return;
      const g = gen;
      busy = (async () => {
        try { await t.viewer(); await showBeat(g); } finally { if (g === gen) busy = null; }
      })();
    }
    // Any new town page (entry or toolbar Reset) starts again: recorded frame until the board is open in the new town.
    function restart() {
      gen++; busy = null; lines = base = now = null; zoomed = "";
      setLive(false); render();
      work();
    }
    new MutationObserver(records => {
      const swapped = r => [...r.addedNodes, ...r.removedNodes].some(n => n.nodeName === "IFRAME");
      if (on && records.some(swapped)) restart();
    }).observe(t.el, { childList: true, subtree: true });
    function go(n) {
      if (n < 0 || n > TOTAL) return false;
      target = n; render();
      if (live) { gen++; busy = null; work(); }
      return true;
    }
    const onNext = () => go(target + 1);
    const onPrev = () => go(target - 1);

    const sl = slide({
      group: "world",
      kicker: "The world of RepoTown",
      title: "A playbook's Preview shows who would act before anything changes",
      lede: LEDE,
      side: [
        tags("implemented", "simulated"),
        beat,
        h("div", { class: "s-ww-ctl", role: "group", "aria-label": "Step through the playbook board" }, prev, next),
      ],
      stage,
      towns: [t],
      enter(dir) {
        on = true; stillMode = false; t.el.hidden = false;
        sl.el.classList.remove("s-ww-static");
        lede.textContent = LEDE;
        target = dir < 0 ? TOTAL : 0;
        restart();
      },
      leave: () => { on = false; gen++; busy = null; setLive(false); },
      notes: "What: Synthetic town demo/workshop on a paused clock. Mona (dev01) and Ducky (dev02) share the starter playbook Review open PRs; a third resident runs a custom team.docs book. Open its crafting table: the rule matches both open pull requests and Preview gives each assigned resident a row.\nWhy: Preview runs the residents' own arbitration without reserving anything. Mona would review #4 for 2 coins, her best offer; the slide covers the raw rule id, coins and score after #4. Ducky's row reads Work slot occupied, inside the preview only: nothing in town is reserved.\nWhen: Peak: the board's activity still shows one entry, Enabled at 09:00, and the clock and #4 are unchanged. Opening Preview claimed no work, moved no coins and saved no edits; Save applies playbook edits. Play shows the whole board. All work and coins are simulated. Next: every signal in town has a shape.",
      extra: {
        stepNav: true,
        steps: () => [target, TOTAL],
        onNext, onPrev,
        describe: n => `${BEATS[n ?? target].title}.`,
        tick: () => track(),
        async still() {
          stillMode = true; gen++; busy = null;
          sl.el.classList.add("s-ww-static");
          target = TOTAL; t.el.hidden = true;
          live = false; recorded.hidden = false; clip.hidden = true;
          lede.textContent = STILL_LEDE;
          render();
          try { await img.decode(); } catch { /* the label still names the recorded frame */ }
        },
      },
    });
    sl.el.classList.add("s-world-workshop");
    const lede = sl.el.querySelector(":scope > header > p");
    render();
    return sl;
  },
});
