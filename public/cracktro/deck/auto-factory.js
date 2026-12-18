window.CracktroDeck.slide({
  id: "auto-factory",
  scope: true,
  css: `
    .s-auto-factory {
      --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #b1bac4);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-green: light-dark(#116329, #7ee787);
      --af-wait: light-dark(#9a6700, #e3b341);
      --rt-accent: var(--rt-green);
      background: var(--rt-panel-2);
    }
    .s-auto-factory .cr-head h2, .s-auto-factory .cr-head .cr-lede { color: var(--rt-fg); }
    .s-auto-factory .cr-head .kicker { color: var(--rt-green); }
    .s-auto-factory .rt-body { grid-template-columns: 640px minmax(0, 1fr); gap: 30px; }
    .s-auto-factory .rt-side { gap: 14px; padding: 5px; font-size: 24px; }
    .s-auto-factory .af-log { display: grid; gap: 12px; }
    .s-auto-factory .af-label { margin: 0; color: var(--rt-muted); font: 600 18px/1.2 var(--mono); text-transform: uppercase; }
    .s-auto-factory .af-event { margin-top: 16px; min-height: 118px; display: grid; align-content: start; gap: 6px; }
    .s-auto-factory .af-event h3, .s-auto-factory .af-record h3 { margin: 0; font: 700 32px/1.15 var(--sans); color: var(--rt-fg); }
    .s-auto-factory .af-event p { margin: 0; font: 400 24px/1.28 var(--sans); color: var(--rt-fg); }
    .s-auto-factory .af-ledger { width: 100%; border-collapse: separate; border-spacing: 0 8px; color: var(--rt-fg); }
    .s-auto-factory .af-ledger caption { text-align: left; caption-side: top; }
    .s-auto-factory .af-ledger th, .s-auto-factory .af-ledger td { padding: 10px 12px; background: var(--rt-panel); text-align: left;
      border-block: 2px solid var(--rt-line); vertical-align: top; }
    .s-auto-factory .af-ledger th[scope="row"] { border-left: 2px solid var(--rt-line); border-radius: 10px 0 0 10px; font: 700 24px/1.2 var(--sans); width: 30%; }
    .s-auto-factory .af-ledger td:last-child { border-right: 2px solid var(--rt-line); border-radius: 0 10px 10px 0; }
    .s-auto-factory .af-ledger thead th { background: none; border: 0; padding: 0 12px; font: 600 16px/1.2 var(--mono); color: var(--rt-muted); text-transform: uppercase; }
    .s-auto-factory .af-ledger td b { display: block; font: 700 26px/1.15 var(--sans); }
    .s-auto-factory .af-ledger td small { display: block; margin-top: 2px; font: 400 18px/1.25 var(--sans); color: var(--rt-muted); }
    .s-auto-factory .af-ledger tr[data-tone="changed"] > * { border-color: var(--rt-green); }
    .s-auto-factory .af-ledger tr[data-tone="changed"] td:last-child b { color: var(--rt-green); }
    .s-auto-factory .af-ledger tr[data-tone="wait"] > * { border-color: var(--af-wait); border-block-style: dashed; }
    .s-auto-factory .af-ledger tr[data-tone="wait"] th[scope="row"] { border-left: 2px dashed var(--af-wait); }
    .s-auto-factory .af-ledger tr[data-tone="wait"] td:last-child { border-right: 2px dashed var(--af-wait); }
    .s-auto-factory .af-ledger tr[data-tone="peak"] > * { border-color: var(--rt-green); border-block-style: dashed; border-block-width: 3px; }
    .s-auto-factory .af-ledger tr[data-tone="peak"] th[scope="row"] { border-left: 3px dashed var(--rt-green); }
    .s-auto-factory .af-ledger tr[data-tone="peak"] td:last-child { border-right: 3px dashed var(--rt-green); }
    .s-auto-factory .af-ledger tr[data-tone="peak"] td:last-child b { color: var(--rt-green); }
    .s-auto-factory .af-next { justify-content: center; min-width: 260px; }
    .s-auto-factory .af-next[aria-disabled="true"] { color: var(--rt-muted); cursor: wait; }
    .s-auto-factory .af-stage { display: grid; min-width: 0; min-height: 0; }
    .s-auto-factory .af-stage > * { grid-area: 1 / 1; }
    .s-auto-factory .af-record { padding: 36px; border: 2px solid var(--rt-line); border-radius: 18px;
      background: var(--rt-panel-2); display: grid; align-content: center; gap: 26px; color: var(--rt-fg); }
    .s-auto-factory .af-record[hidden], .s-auto-factory .af-controls[hidden], .s-auto-factory .rt-town[hidden] { display: none; }
    .s-auto-factory .af-lanes { display: grid; gap: 14px; margin: 0; padding: 0; list-style: none; border-block: 2px solid var(--rt-line); padding-block: 24px; }
    .s-auto-factory .af-lanes li { display: grid; grid-template-columns: 110px 1fr; gap: 16px; align-items: baseline; }
    .s-auto-factory .af-lanes time { font: 700 24px/1.2 var(--mono); color: var(--rt-muted); text-align: right; }
    .s-auto-factory .af-lanes span { font: 400 26px/1.3 var(--sans); }
    .s-auto-factory .af-lanes li[data-tone="changed"] span { font-weight: 700; color: var(--rt-green); }
    .s-auto-factory .af-record p { margin: 0; font-size: 26px; }
    .s-auto-factory .af-outputs { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    .s-auto-factory .af-outputs div { display: grid; gap: 6px; padding: 16px 18px; border: 2px solid var(--rt-line); border-radius: 12px; background: var(--rt-panel); }
    .s-auto-factory .af-outputs b { font: 700 24px/1.2 var(--sans); }
    .s-auto-factory .af-outputs code { font: 600 22px/1.25 var(--mono); color: var(--rt-green); }
  `,
  build: ({ h, town, slide, button }) => {
    const PULL = "search", CHECKS = "checks", REVIEW = "review", OUTPUT = "add-comment";
    const config = {
      data: {
        name: "demo/shortcuts",
        pulls: [{ id: PULL, number: 18, title: "Add a keyboard shortcut for search", checks: "success" }],
        runs: [{
          id: CHECKS, name: "Shortcut checks", number: 42, status: "success", for: PULL,
          workflow: {
            on: ["pull_request", "workflow_dispatch"], runsOn: "ubuntu-latest",
            jobs: ["lint", { id: "test", needs: ["lint"] }],
            permissions: ["contents:read"], timeoutMinutes: 10,
          },
        }],
        agents: [{
          id: REVIEW, name: "Keyboard review", engine: "copilot", status: "idle", for: PULL,
          workflow: {
            on: "pull_request", prompt: "Check for shortcut conflicts. Comment with a keyboard test for the reviewer.",
            tools: ["github", "repo-memory"], outputs: [OUTPUT], memoryBranch: "memory/shortcuts",
            permissions: ["pull-requests", "contents"], timeoutMinutes: 5,
          },
        }],
      },
      game: { game: "town", seed: "shortcuts" },
      view: { select: PULL, focus: PULL, motion: false, sound: false },
    };
    const t = town({
      title: "demo/shortcuts · Pull request #18", config, flags: ["cityTime"],
      hint: "Clock paused; Run dispatches the workflow once. Play focuses the town; Shift+Esc returns.",
    });

    const captions = ["PR #18 is already green", "Run dispatches Keyboard review", "The run finishes; its comment is on the street",
      "One comment lands on PR #18", "Check, comment and review side by side"];
    const last = captions.length - 1;
    const fmt = s => (Math.round(s * 10) / 10).toFixed(1);
    // Recorded from this slide's replay (seed "shortcuts", paused clock, 0.05 s ticks after dispatch); the live run recomputes them.
    const RECORD = { running: 0.0, output: 4.5, comment: 6.1 };

    function row(name, before, now, tone) {
      return h("tr", { ...(tone && { "data-tone": tone }) },
        h("th", { scope: "row" }, name),
        h("td", {}, h("b", {}, before[0]), before[1] && h("small", {}, before[1])),
        h("td", {}, h("b", {}, now[0]), now[1] && h("small", {}, now[1])));
    }
    function ledger({ check, review, comments, waiting, peak }) {
      const changed = comments > 0 && !peak;
      return h("table", { class: "af-ledger" },
        h("caption", { class: "af-label" }, "Pull request #18 · what changed"),
        h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", { scope: "col" }, "Before Run"), h("th", { scope: "col" }, "Now"))),
        h("tbody", {},
          row("Check", ["✓ Success", "green at load; not run here"], [check === "success" ? "✓ Success" : check, "unchanged"]),
          row("Comments", ["0", "from workflows"], [String(comments), comments > 0 ? "+1 from Keyboard review · text not simulated" : waiting ? "add-comment in transit" : "unchanged"],
            changed ? "changed" : waiting ? "wait" : ""),
          // The approval row is the Peak: it appears only once the comment has landed and the run is over.
          peak && row("Approval", ["Empty", "no review"], [review ? review : "Still empty", "waits for a reviewer"], "peak")));
    }
    const log = h("div", { class: "af-log", role: "status", "aria-atomic": "true" });
    function board({ progress, title, detail, ...state }) {
      log.replaceChildren(h("p", { class: "af-label" }, progress), ledger(state),
        h("div", { class: "af-event" }, h("h3", {}, title), h("p", {}, detail)));
    }

    const next = button("Run Keyboard review", null, { class: "rt-btn rt-primary af-next", onclick: () => {
      if (busy) return;
      if (failed || index === last) restart(0);
      else seek(index + 1);
    } });
    const inspect = button("Inspect", null, { onclick: () => {
      if (!busy && !failed && focusId) t.run(v => { if (v.model.byId.has(focusId)) v.inspect(focusId); });
    } });
    const controls = h("div", { class: "rt-seg af-controls" }, next, inspect);

    const record = h("section", { class: "af-record", "aria-label": "Recorded synthetic run" },
      h("span", { class: "af-label" }, "Synthetic · recorded run · game seconds after Run"),
      h("ol", { class: "af-lanes" },
        h("li", {}, h("time", {}, "before"), h("span", {}, "Shortcut checks: success, set at load (not run in this demo)")),
        h("li", {}, h("time", {}, `${fmt(RECORD.running)} s`), h("span", {}, "Run dispatches Keyboard review; it starts running")),
        h("li", {}, h("time", {}, `${fmt(RECORD.output)} s`), h("span", {}, `Run succeeds; a courier leaves carrying ${OUTPUT}`)),
        h("li", { "data-tone": "changed" }, h("time", {}, `${fmt(RECORD.comment)} s`), h("span", {}, "One comment lands on PR #18 (event only; no text simulated)"))),
      h("span", { class: "af-label" }, "Allowed outputs"),
      h("div", { class: "af-outputs" },
        h("div", {}, h("b", {}, "Shortcut checks"), h("code", {}, "pass | fail")),
        h("div", {}, h("b", {}, "Keyboard review"), h("code", {}, OUTPUT))));
    const stage = h("div", { class: "af-stage" }, t.el, record);

    let index = 0, loadIndex = 0, busy = false, failed = false, generation = 0, timer, focusId = PULL, trip = null;

    const FINAL = { title: "It wrote only what it was allowed",
      detail: `Its safe outputs list ${OUTPUT} and nothing else. Choosing that list comes next.` };
    function archived() {
      board({ progress: "Recorded run · step 5 of 5", check: "success", review: "", comments: 1, peak: true, ...FINAL });
      record.hidden = false;
      t.el.hidden = true;
    }
    function stopWaiting() {
      clearTimeout(timer);
      cancelFrame?.();
      busy = false;
      next.ariaDisabled = "false";
    }
    function waiting(label) {
      const token = ++generation;
      clearTimeout(timer);
      cancelFrame?.();
      busy = true;
      failed = false;
      next.textContent = label;
      next.ariaDisabled = inspect.ariaDisabled = "true";
      timer = setTimeout(() => failure(token, "The town did not reach the checkpoint."), 30000);
      return token;
    }
    function failure(token, message) {
      if (token !== generation) return;
      generation++;
      stopWaiting();
      failed = true;
      next.textContent = "Retry";
      log.replaceChildren(h("p", {}, `${message} Retry starts a fresh run.`));
    }
    function restart(target) {
      loadIndex = target;
      const token = waiting("Loading town…");
      t.el.hidden = false;
      record.hidden = true;
      void t.reset().catch(error => failure(token, error.message));
    }

    let cancelFrame;
    const frame = () => new Promise(resolve => {
      const id = requestAnimationFrame(() => { cancelFrame = undefined; resolve(); });
      cancelFrame = () => { cancelAnimationFrame(id); cancelFrame = undefined; resolve(); };
    });
    const reduced = () => window.CracktroDeck.reducedMotion() || matchMedia("(prefers-reduced-motion: reduce)").matches;
    const courier = v => v.world.npcs.find(c => c.carrying?.agent === REVIEW && c.carrying.output === OUTPUT) ?? null;
    const since = v => v.world.time - trip.start;

    // Both motion modes advance the same game ticks; `every` only sets how often a frame is painted between them.
    async function advance(v, w, live, dt, until, limit, every) {
      for (let n = 0; n < limit; n++) {
        if (!live()) return false;
        if (until()) return true;
        w.RepoTown.advanceTime("town", { game: dt });
        if (v.world.errors?.length) throw new Error("The simulation stopped.");
        if (n % every === every - 1) await frame();
      }
      return until();
    }
    const state = v => v.model.byId.get(REVIEW)?.state;
    const CHECKPOINTS = [
      null,
      async (v, w, live) => {
        trip.start = v.world.time;
        // The one explicit dispatch: the slide never runs the workflow on load or navigation alone.
        if (!v.world.dispatch(REVIEW, PULL)) throw new Error("Keyboard review did not accept the dispatch.");
        if (!await advance(v, w, live, 0.05, () => state(v) === "running", 40, 1)) throw new Error("Keyboard review did not start.");
        trip.running = since(v);
      },
      async (v, w, live) => {
        if (!await advance(v, w, live, 0.05, () => !!courier(v), 400, reduced() ? 20 : 2)) throw new Error("No add-comment output left the factory.");
        trip.output = since(v);
        if (trip.comments) throw new Error("A comment landed before its courier arrived.");
      },
      async (v, w, live) => {
        if (!await advance(v, w, live, 0.025, () => trip.comments > 0, 400, reduced() ? 16 : 1)) throw new Error("The comment did not land.");
        trip.comment = since(v);
      },
      async () => {},
    ];

    function show(v, target) {
      const pull = v.model.byId.get(PULL), run = v.model.byId.get(CHECKS);
      const progress = `Step ${target + 1} of ${last + 1}`;
      const base = { check: run?.state ?? "—", review: pull?.review ?? "", comments: trip.comments };
      v.setSpotlight(false, !reduced());
      focusId = target === 0 || target >= 3 ? PULL : REVIEW;
      v.select(focusId);
      try { v.fitEntities([REVIEW, PULL, CHECKS]); } catch { v.focus(focusId); }
      if (target === 0) {
        board({ progress, ...base, title: "The tests already passed",
          detail: "Shortcut checks is green from the start. Keyboard review sits idle: Copilot, a shortcut-conflict prompt, one allowed output." });
      } else if (target === 1) {
        board({ progress, ...base, title: "Run: Keyboard review is working",
          detail: `Dispatched by hand at ${fmt(trip.running)} game s. Its tools read the PR; its only way to write to this PR is ${OUTPUT}.` });
      } else if (target === 2) {
        board({ progress, ...base, waiting: true, title: "Run succeeded; nothing on #18 yet",
          detail: `At ${fmt(trip.output)} s the run is green. Its comment is a parcel on a courier, still on the street.` });
      } else if (target === 3) {
        board({ progress, ...base, title: "One comment lands on #18",
          detail: `At ${fmt(trip.comment)} s the comment arrives. The green check didn't move.` });
      } else {
        board({ progress, ...base, peak: true, ...FINAL });
      }
    }
    function seek(target, loading = false) {
      if (target < index && !loading) { restart(target); return; }
      const token = waiting(loading ? "Loading checkpoint…" : "Running…");
      void t.run(async (v, w) => {
        const live = () => token === generation && w === t.win();
        if (!live()) return;
        v.closeInspector?.();
        if (loading) {
          trip = { comments: 0 };
          const counted = trip;
          v.world.on("comment:added", e => { if (e.agent === REVIEW && e.target === PULL) counted.comments++; });
        }
        for (let i = loading ? 1 : index + 1; i <= target; i++) {
          await CHECKPOINTS[i](v, w, live);
          if (!live()) return;
        }
        index = target;
        show(v, target);
        next.textContent = index === 0 ? "Run Keyboard review" : index === last ? "Replay" : "Step";
        inspect.ariaDisabled = "false";
        stopWaiting();
      }).catch(error => failure(token, error.message));
    }
    t.el.addEventListener("load", event => {
      const w = event.target.contentWindow;
      if (!w || w !== t.win() || w.location.href === "about:blank" || t.el.hidden) return;
      const target = loadIndex;
      loadIndex = 0;
      seek(target, true);
    }, true);

    function settle() {
      generation++;
      stopWaiting();
      index = last;
      archived();
      controls.hidden = true;
    }
    // Exports (PDF, capture, video) take the recorded ledger at once instead of waiting on a cold town.
    addEventListener("cracktro:slide", e => { if (e.detail.id === "auto-factory" && e.detail.exporting) settle(); });

    archived();
    const out = slide({
      group: "automation",
      kicker: "Programming automation · synthetic",
      title: "The tests passed; the agent can add a comment, not an approval",
      lede: "PR #18 is already green. Run Keyboard review and watch which row of the pull request changes.",
      towns: [t],
      stage,
      side: [log, controls],
      enter() {
        loadIndex = index = 0;
        log.replaceChildren(h("p", {}, "Loading the synthetic pull request…"));
        waiting("Loading town…");
        record.hidden = true;
        controls.hidden = t.el.hidden = false;
      },
      leave() { generation++; stopWaiting(); },
      extra: {
        stepNav: true,
        steps: () => [index, last],
        describe: i => captions[i],
        remaining: () => busy ? 1 : 0,
        onNext() {
          if (failed || index === last) return false;
          if (!busy) seek(index + 1);
          return true;
        },
        onPrev() {
          if (failed || index === 0) return false;
          if (!busy) restart(index - 1);
          return true;
        },
        still: settle,
      },
      notes: "What: Pull request #18 already has a green check; Run dispatches the Keyboard review agentic workflow once, and its single add-comment output lands on the pull request.\nWhy: A passing check and a workflow comment are different outcomes. The agent's allowed outputs decide what it can change, and neither outcome approves the pull request.\nWhen: Press Run, follow the comment until it lands, then compare the Check, Comments and Review rows.",
    });
    out.el.classList.add("s-auto-factory");
    return out;
  },
});
