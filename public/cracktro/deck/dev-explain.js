window.CracktroDeck.slide({
  id: "dev-explain",
  css: `
    .rt.rt-narrow.s-dev-explain .rt-body { grid-template-columns: 860px 1fr; gap: 28px; }
    .s-dev-explain .rt-side { gap: 10px; }
    .s-dev-explain .s-dx-row { display: flex; flex-wrap: wrap; gap: 8px 10px; align-items: center; }
    .s-dev-explain .s-dx-h { margin: 0; color: var(--rt-muted); font: 600 18px/1.3 var(--mono); }
    .s-dev-explain .s-dx-clock { color: var(--rt-muted); font: 500 18px/1.2 var(--mono); }
    .s-dev-explain .rt-btn { font-size: 18px; padding: 6px 12px; }
    .s-dev-explain ol.s-dx-tl { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; max-height: 236px; overflow: auto;
      border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel-2); padding: 4px; }
    .s-dev-explain .s-dx-tl button { display: grid; grid-template-columns: 104px 100px 1fr; gap: 8px; width: 100%; padding: 2px 8px; border: 2px solid transparent;
      border-radius: 8px; background: none; color: var(--rt-fg); font: 400 18px/1.3 var(--sans); text-align: left; cursor: pointer; }
    .s-dev-explain .s-dx-tl button:hover { border-color: var(--rt-line); }
    .s-dev-explain .s-dx-tl button[aria-current="step"] { border-color: var(--rt-blue); background: var(--rt-panel); }
    .s-dev-explain .s-dx-tl button:focus-visible { outline: 3px solid var(--rt-blue); outline-offset: 1px; }
    .s-dev-explain .s-dx-tl .t { color: var(--rt-muted); font: 500 18px/1.3 var(--mono); white-space: nowrap; }
    .s-dev-explain .s-dx-tl span:last-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .s-dev-explain .s-dx-tl .k { font: 600 18px/1.3 var(--mono); }
    .s-dev-explain .k.claimed { color: var(--rt-blue); } .s-dev-explain .k.finished { color: var(--rt-green); }
    .s-dev-explain .k.cancelled, .s-dev-explain .k.now { color: var(--rt-orange); }
    .s-dev-explain .s-dx-why { display: grid; grid-template-columns: auto 1fr; gap: 3px 12px; margin: 0; padding: 6px 12px; height: 150px; overflow: auto; align-content: start;
      border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); font: 400 18px/1.3 var(--sans); color: var(--rt-fg); }
    .s-dev-explain .s-dx-why dt { color: var(--rt-muted); font: 600 18px/1.3 var(--mono); white-space: nowrap; }
    .s-dev-explain .s-dx-why dd { margin: 0; }
    .s-dev-explain .s-dx-status { margin: 0; flex: 1 1 100%; color: var(--rt-fg); font: 500 18px/1.3 var(--mono); }
    .s-dev-explain .s-dx-status .ok { color: var(--rt-green); } .s-dev-explain .s-dx-status .no { color: var(--rt-orange); }
    .s-dev-explain .s-dx-gap { margin: 0; color: var(--rt-muted); font: 400 18px/1.35 var(--sans); }
    .s-dev-explain .s-dx-gap .rt-tag { vertical-align: middle; font-size: 18px; padding: 0 8px; }
  `,
  build: (k) => {
    const { h, town, slide, tags, tag, button } = k;

    const SEEDS = ["dev-explain", "dev-explain-2"];
    const DAYS = 3, HOUR = 20 / 24;
    const issue = (n, title, domain, extra = {}) => ({ id: `i${n}`, number: n, title, state: "open", labels: ["bug"], work: { domain, ...extra } });
    const data = {
      name: "demo/explain",
      branch: { name: "main", status: "success" },
      issues: [
        issue(1, "Stop logging session tokens", "api", { priority: "security" }),
        issue(2, "Date picker opens off screen", "ui"),
        issue(3, "Speed up the orders query", "db"),
        issue(4, "Add a dark theme", "ui", { priority: "ux" }),
        issue(5, "Validate webhook payloads", "api"),
        issue(6, "Retry flaky deploy step", "ops"),
      ],
      pulls: [
        { id: "p1", number: 11, title: "Cache search results", state: "open", checks: "success", review: "pending", author: "ducky", size: 60,
          work: { domain: "api", authorId: "bo", head: "h1" } },
        { id: "p2", number: 12, title: "Raise header contrast", state: "open", checks: "success", review: "pending", author: "mona", size: 40,
          work: { domain: "ui", authorId: "ada", head: "h2" } },
      ],
      people: [
        { id: "ada", avatar: "mona", label: "Ada", script: "idle" },
        { id: "bo", avatar: "ducky", label: "Bo", script: "idle" },
        { id: "cy", avatar: "mona", label: "Cy", script: "idle" },
      ],
    };
    const config = seed => ({
      data,
      game: { game: "town", seed, simulation: { meetings: [], developers: {
        ada: { skills: { ui: 90, api: 70 }, team: "web" },
        bo: { skills: { api: 85, db: 75, ui: 60 }, team: "web" },
        cy: { skills: { ui: 80, api: 80, ops: 70 }, team: "web", buddies: ["ada"] },
      } } },
      playbooks: [
        { manifest: "town.code", developers: ["ada", "bo"] },
        { manifest: "town.review", developers: ["cy", "ada", "bo"] },
        { manifest: "town.repair", developers: ["ada", "bo"] },
      ],
      view: { sound: false, minimap: false, motion: false },
    });
    let seed = SEEDS[0];
    const t = town({ title: "demo/explain", flags: ["cityTime"], config: config(seed),
      hint: `Paused clock. On load the deck advances ${DAYS} simulated days, hour by hour, then reads the board's trace.` });

    const RESIDENTS = [
      { id: "ada", name: "Ada", text: "code, review, repair" },
      { id: "bo", name: "Bo", text: "code, review, repair" },
      { id: "cy", name: "Cy", text: "review only" },
    ];
    let current = "cy", step = -1, entries = [], poll = 0, busy = false;
    const runs = new Map(); // seed -> [first signature, number of runs]

    const clockEl = h("span", { class: "s-dx-clock", "aria-live": "polite" }, "Loading…");
    const who = RESIDENTS.map(r => button(`${r.name} · ${r.text}`, null, { "aria-pressed": String(r.id === current),
      "aria-label": `Explain ${r.name}'s decisions: ${r.text}`, onclick: () => pick(r.id) }));
    const list = h("ol", { class: "s-dx-tl", "aria-label": "Decision timeline from the engine trace; choose an entry to show it in the town" });
    const why = h("dl", { class: "s-dx-why", tabindex: "0", "aria-live": "polite", "aria-label": "Why: the selected decision" });
    const pos = h("span", { class: "s-dx-clock" }, "");
    const status = h("p", { class: "s-dx-status", role: "status" }, "");

    const fmt = n => (Math.round(n * 10) / 10).toString().replace("-", "−");
    const clock = s => {
      const m = Math.floor(s / 60);
      return `${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][Math.floor(m / 1440) % 7]} ${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    };
    const sig = e => [e.type, e.time, e.owner ?? "", e.target ?? "", e.action ?? "", e.result ?? ""].join("|");
    const hash = list => {
      let x = 0x811c9dc5;
      for (const c of list.join("\n")) x = Math.imul(x ^ c.charCodeAt(0), 0x01000193) >>> 0;
      return x.toString(16).padStart(8, "0");
    };

    // Reads one frame's board into plain timeline entries for the selected resident.
    function readBoard(v) {
      const model = v.model, board = v.world.playbooks, snap = board.snapshot();
      const ref = id => {
        const e = id && model.byId.get(id);
        if (!e) return id ?? "";
        if (e.kind === "person") return e.label || id;
        return e.ref ? `${e.ref} ${e.label}` : `PR “${e.label}”`;
      };
      const people = id => model.byId.get(id)?.label || id;
      const reason = r => r.replace(/\bby (\w+)$/, (_, id) => `by ${people(id)}`);
      const short = id => { const e = model.byId.get(id); return e?.ref || (e?.kind === "pull" ? `PR “${e.label}”` : ref(id)); };
      const refused = list => {
        const by = new Map();
        for (const r of list) by.set(reason(r.reason), [...(by.get(reason(r.reason)) ?? []), short(r.target)]);
        return [...by].map(([why, ids]) => `${why}: ${ids.join(", ")}`).join("; ") || "nothing";
      };
      const decisions = snap.trace.filter(e => e.owner && ["claimed", "completed", "cancelled"].includes(e.type));
      const mine = decisions.filter(e => e.owner === current).map(e => {
        if (e.type === "claimed") {
          const parts = Object.entries(e.parts).filter(([, n]) => Math.abs(n) > 0.01)
            .map(([key, n]) => `${key === "rewardRate" ? "pay rate" : key} ${fmt(n)}`).join(", ");
          return { time: e.time, kind: "claimed", target: e.target, rule: e.rule,
            text: `${e.action} ${ref(e.target)}`,
            why: [["rule", `${e.rule} · ${e.pay} coins for ~${Math.round(e.expectedMinutes / 6) / 10} h`],
              ["score", `${fmt(e.score)} = ${parts}`],
              ["passed over", e.alternatives.map(a => `${a.action} ${short(a.target)} (score ${fmt(a.score)})`).join("; ") || "no other eligible offer"],
              ["refused", refused(e.rejected)]] };
        }
        const result = String(e.result ?? "").replace(/\b(\S+-pr-\d+)\b/g, id => ref(id));
        return { time: e.time, kind: e.type === "completed" ? "finished" : "cancelled", target: e.target, rule: e.rule,
          text: `${e.action} ${ref(e.target)} → ${result}`,
          why: [["rule", e.rule], ["result", result], ["paid", `${e.pay} coins · ${e.earned} earned so far`]] };
      });
      const st = board.status(current);
      if (st) {
        const target = st.doing?.target ?? st.rejected.find(r => r.reason === st.reason)?.target ?? st.todo[0]?.target ?? null;
        const doing = st.doing ? `${st.doing.action} ${ref(st.doing.target)} (${st.doing.phase})` : "idle";
        mine.push({ time: snap.now, kind: "now", target, rule: st.doing?.rule ?? null,
          text: st.doing ? `doing: ${doing}` : `waiting: ${st.reason ?? "nothing to do"}`,
          why: [["doing", doing],
            ["to do", st.todo.slice(0, 3).map(o => `${o.action} ${ref(o.target)}`).join(", ") || st.reason || "none"],
            ["refused", refused(st.rejected)],
            ["source", `board.status("${current}") at ${clock(snap.now)}`]] });
      }
      return { now: snap.now, entries: mine, signature: decisions.map(sig), decisions, ref };
    }

    function renderList() {
      list.replaceChildren(...entries.map((e, i) => h("li", {}, h("button", { type: "button", "aria-current": i === step ? "step" : "false",
        "aria-label": `${clock(e.time)}, ${e.kind}: ${e.text}. Show it in the town.`, onclick: () => go(i, true) },
        h("span", { class: "t" }, clock(e.time)), h("span", { class: `k ${e.kind}` }, e.kind), h("span", {}, e.text)))));
      list.querySelector('[aria-current="step"]')?.scrollIntoView({ block: "nearest" });
      const e = entries[step];
      pos.textContent = entries.length ? `step ${step + 1} of ${entries.length}` : "no decisions yet";
      why.replaceChildren(...(e ? [["when", `${clock(e.time)} · ${e.kind}`], ...e.why] :
        [["why", "Pick a resident; the trace fills in after the town has run."]]).flatMap(([a, b]) => [h("dt", {}, a), h("dd", {}, b)]));
    }
    function go(i, show) {
      if (!entries.length) return;
      step = Math.max(0, Math.min(entries.length - 1, i));
      renderList();
      const e = entries[step];
      if (show && e.target) t.run(v => { if (v.model.byId.get(e.target)) { v.select(e.target); v.focus(e.target); } });
    }
    function pick(id) {
      current = id;
      for (const [i, b] of who.entries()) b.setAttribute("aria-pressed", String(RESIDENTS[i].id === id));
      return read(true).then(() => t.run(v => { v.select(id); v.focus(id); }));
    }
    function read(reset) {
      return t.run((v, w) => {
        if (!w.__dxReady) return;
        const r = readBoard(v);
        clockEl.textContent = `${clock(r.now)} · seed “${seed}”`;
        entries = r.entries;
        if (reset || step >= entries.length || step < 0) step = Math.max(0, entries.findLastIndex(e => e.kind === "claimed"));
        renderList();
        return r;
      });
    }

    // Each fresh frame (load, Reset, replay, seed change) runs the same hourly schedule once.
    function prime() {
      if (busy) return;
      return t.run((v, w) => {
        if (w.__dxReady || busy) return;
        busy = true;
        for (let i = 0; i < DAYS * 24; i++) w.RepoTown.advanceTime("town", { game: HOUR });
        w.__dxReady = true;
        busy = false;
        return read(false).then(r => { if (r) compare(r); v.select(current); v.focus(current); });
      });
    }
    function compare(r) {
      const fp = hash(r.signature), n = r.signature.length;
      const run = runs.get(seed);
      const line = [];
      if (!run) {
        runs.set(seed, [r.signature, 1]);
        line.push(`Run 1 · “${seed}”: ${n} decisions · ${fp}`);
        const other = [...runs].find(([s]) => s !== seed);
        if (other) {
          const [s, [sigs]] = other, at = r.signature.findIndex((x, i) => x !== sigs[i]);
          if (at >= 0) {
            const d = r.decisions[at];
            line.push(h("span", { class: "no" }, ` ≠ “${s}” from decision ${at + 1}: ${r.ref(d.owner)} ${d.type} ${d.action} ${r.ref(d.target).split(" ")[0]}`));
          } else line.push(` Same sequence as seed “${s}”.`);
        }
      } else {
        run[1]++;
        const at = r.signature.findIndex((x, i) => x !== run[0][i]);
        const same = at < 0 && run[0].length === n;
        line.push(`Replay ${run[1]} · “${seed}”: `,
          same ? h("span", { class: "ok" }, `✓ identical · ${n}/${n} decisions · ${fp}`) :
            h("span", { class: "no" }, `✗ differs from run 1 at decision ${at + 1} · ${fp}`));
      }
      status.replaceChildren(...line);
    }
    function reload(next) {
      status.textContent = next !== seed ? `Loading seed “${next}”…` : `Reloading seed “${seed}” from its URL and replaying ${DAYS} days…`;
      entries = []; renderList();
      if (next !== seed) { seed = next; seedBtn.textContent = seed === SEEDS[0] ? `Try seed “${SEEDS[1]}”` : `Back to seed “${SEEDS[0]}”`; t.setVariant({ config: config(seed) }); }
      else t.reset();
      return prime();
    }

    const open = (label, aria, fn) => button(label, null, { "aria-label": aria, onclick: () => t.run(v => fn(v)) });
    const book = () => {
      const rule = entries[step]?.rule ?? entries.findLast?.(e => e.rule)?.rule ?? "town.review/review";
      return `playbook:${rule.split("/")[0]}`;
    };
    const surfaces = h("div", { class: "s-dx-row", role: "group", "aria-label": "Open the game's own explanation surfaces" },
      open("Resident inspector", "Open the selected resident's inspector: Doing, To do or the reason for waiting, and Last outcome",
        v => v.inspect(current)),
      open("Item inspector", "Open the inspector of the selected step's issue or pull request, including its Playbook reason",
        v => { const id = entries[step]?.target; if (id && v.model.byId.get(id)) v.inspect(id); }),
      open("Playbook activity", "Open the playbook of the selected step at its crafting table: recent activity and Preview",
        v => v.editPlaybooks(book())));
    const stepper = h("div", { class: "s-dx-row", role: "group", "aria-label": "Step through the timeline" },
      h("p", { class: "s-dx-h" }, "Decision timeline · board trace"),
      button("◀ Previous", null, { "aria-label": "Previous decision", onclick: () => list.children[Math.max(0, step - 1)]?.firstElementChild.click() }),
      button("Next ▶", null, { "aria-label": "Next decision", onclick: () => list.children[Math.min(entries.length - 1, step + 1)]?.firstElementChild.click() }), pos);
    const seedBtn = button(`Try seed “${SEEDS[1]}”`, null, { "aria-label": "Reload the town with a different seed and compare the decision sequence",
      onclick: () => reload(seed === SEEDS[0] ? SEEDS[1] : SEEDS[0]) });
    const replay = h("div", { class: "s-dx-row", role: "group", "aria-label": "Determinism" },
      button("Replay with the same seed", "reset", { class: "rt-btn rt-primary",
        "aria-label": "Reload the town from the same URL and seed, replay the same hours and compare every decision", onclick: () => reload(seed) }),
      seedBtn, status);
    const gap = h("p", { class: "s-dx-gap" }, tag("gap"),
      " In game: current choice, last outcome and a book's 3 latest events. Full history and passed-over offers are trace-only; /clover can't answer why.");

    renderList();
    const sl = slide({
      group: "developers",
      kicker: "Programming the developers · explanations",
      title: "Every choice a resident makes can be explained, and replayed exactly",
      lede: "Step through a resident's traced decisions, then open the game's inspectors.",
      layout: "narrow",
      side: [
        h("div", { class: "s-dx-row" }, tags("implemented", "simulated"), clockEl),
        h("div", { class: "s-dx-row", role: "group", "aria-label": "Choose a resident" }, ...who),
        surfaces,
        stepper, list, why, replay, gap,
      ],
      towns: [t],
      stateButtons: () => [...who, ...list.querySelectorAll("button")],
      restoreOverview: () => pick("cy"),
      enter: () => {
        current = "cy"; step = -1;
        for (const [i, b] of who.entries()) b.setAttribute("aria-pressed", String(RESIDENTS[i].id === current));
        Promise.resolve(prime()).then(() => read(true)).then(() => t.run(v => { v.select(current); v.fitEntities(RESIDENTS.map(p => p.id)); }));
        poll = setInterval(() => { const w = t.win(); if (w?.town?.viewer && !w.__dxReady) prime(); }, 1000);
      },
      leave: () => { clearInterval(poll); poll = 0; busy = false; },
      notes: "Synthetic town demo/explain with a paused clock. Three residents hold starter playbooks: Ada and Bo code, review and repair; Cy only reviews and is Ada's buddy. Six open issues span the ui, api, db and ops domains and two pull requests wait for review. On entering, the deck advances three simulated days hour by hour, then reads the playbook board's trace. The timeline lists the selected resident's claims and finished work, and ends with the current status. Each claim records the rule, pay, expected effort, score parts, the offers it passed over with their scores, and the targets it refused with the engine's reason, such as Not qualified for db. Choosing an entry selects the issue or pull request in the town. The three buttons open the game's own surfaces: the resident inspector with Doing, To do or the waiting reason and Last outcome; the item inspector with the playbook reason, for example a database pull request with not enough qualified reviewers; and the playbook's crafting table with its three latest events and a preview. Replay with the same seed reloads the identical URL, runs the same hours and compares every decision: the sequence and fingerprint match. Another seed produces a different sequence. In the game itself a resident shows only its current choice and last outcome; the full history and passed-over offers are only in the trace, and Clover cannot answer why questions. All decisions are simulated.",
    });
    sl.el.classList.add("s-dev-explain");
    return sl;
  },
});
