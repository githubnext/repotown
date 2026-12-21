window.CracktroDeck.slide({
  id: "world-airport",
  scope: true,
  css: `
    .s-world-airport {
      --rt-fg: light-dark(#1f2328, #f0f6fc); --rt-muted: light-dark(#424a53, #b1bac4);
      --rt-line: light-dark(#d1d9e0, #3d444d); --rt-panel: light-dark(#f6f8fa, #151b23);
      --rt-panel-2: light-dark(#fff, #0d1117); --rt-green: light-dark(#116329, #7ee787);
      --rt-blue: light-dark(#0969da, #79c0ff); --wa-outage: light-dark(#953800, #ffa657);
      --rt-accent: var(--rt-green);
      background: var(--rt-panel-2);
    }
    .s-world-airport .cr-head h2, .s-world-airport .cr-head .cr-lede { color: var(--rt-fg); }
    .s-world-airport .cr-head .kicker { color: var(--rt-green); }
    .s-world-airport .rt-body { grid-template-columns: 620px minmax(0, 1fr); gap: 30px; }
    .s-world-airport .rt-side { gap: 14px; padding: 5px; font-size: 24px; }
    .s-world-airport .wa-log { display: grid; gap: 12px; }
    .s-world-airport .wa-label { color: var(--rt-muted); font: 600 18px/1.2 var(--mono); text-transform: uppercase; }
    .s-world-airport .wa-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 0; }
    .s-world-airport .wa-channel { background: var(--rt-panel); border: 2px solid var(--rt-line);
      border-radius: 12px; padding: 12px 14px; }
    .s-world-airport .wa-channel dd { margin: 4px 0 0; font: 700 28px/1.15 var(--sans); }
    .s-world-airport .wa-channel[data-tone="good"] dd { color: var(--rt-green); }
    .s-world-airport .wa-channel[data-tone="outage"] dd { color: var(--wa-outage); }
    .s-world-airport .wa-event { min-height: 137px; display: grid; align-content: start; gap: 6px; }
    .s-world-airport .wa-event h3, .s-world-airport .wa-record h3 { margin: 0; font: 700 32px/1.15 var(--sans); }
    .s-world-airport .wa-event p { font: 400 24px/1.28 var(--sans); }
    .s-world-airport .wa-run { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; padding: 0; margin: 0; list-style: none; }
    .s-world-airport .wa-run li { padding: 8px 0 0; border-top: 4px solid var(--rt-line); color: var(--rt-muted);
      font: 600 19px/1.2 var(--sans); }
    .s-world-airport .wa-run li[data-reached] { border-color: var(--rt-green); }
    .s-world-airport .wa-run li[aria-current] { color: var(--rt-fg); font-weight: 800; border-top-style: double; border-width: 6px; padding-top: 6px; }
    .s-world-airport .wa-next { justify-content: center; min-width: 160px; }
    .s-world-airport .wa-next[aria-disabled="true"] { color: var(--rt-muted); cursor: wait; }
    .s-world-airport .wa-stage { display: grid; min-width: 0; min-height: 0; }
    .s-world-airport .wa-stage > * { grid-area: 1 / 1; }
    .s-world-airport .wa-record { padding: 36px; border: 2px solid var(--rt-line); border-radius: 18px;
      background: var(--rt-panel-2); display: grid; align-content: center; gap: 24px; }
    .s-world-airport .wa-record[hidden], .s-world-airport .wa-controls[hidden], .s-world-airport .rt-town[hidden] { display: none; }
    .s-world-airport .wa-transfer { display: flex; align-items: center; justify-content: space-between; gap: 16px;
      border-block: 2px solid var(--rt-line); padding: 28px 0; font: 700 44px/1.15 var(--sans); }
    .s-world-airport .wa-ticket { padding: 12px 18px; border: 2px solid var(--rt-green); border-radius: 12px;
      text-align: center; font: 700 28px/1.2 var(--mono); }
    .s-world-airport .wa-record p { margin: 0; font-size: 25px; }
    .s-world-airport .wa-record-exit { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
    .s-world-airport .wa-record-exit b { display: block; font-size: 25px; }
  `,
  build: ({ h, town, slide, button }) => {
    const config = {
      data: {
        name: "demo/airfield",
        deployments: [{ id: "airport", environment: "production", status: "success" }],
        people: [{ id: "Aria", avatar: "mona", label: "Aria" }, { id: "Ben", avatar: "ducky", label: "Ben" }],
      },
      game: {
        game: "town", seed: 29274, step: 20 / 96,
        production: { order: ["Aria", "Ben"], weather: "storm", baseline: 0.002 },
      },
      view: { select: "airport", focus: "airport", motion: false, sound: false },
    };
    const t = town({
      title: config.data.name, config, flags: ["cityTime"],
      hint: "Tower: deployment result. Runway: request traffic. Play focuses the town; Shift+Esc returns.",
    });
    const checkpoints = [167, 167.25, 167.5, 167.75, 168, 168.5, 169, 169.25, 170];
    const captions = ["Before the storm", "The runway closes", "Aria gets paged", "Aria acknowledges",
      "Ben inherits incident #1", "An emergency fix ships", "Traffic returns", "Incident #1 closes", "Releases resume"];
    const last = checkpoints.length - 1;
    const log = h("div", { class: "wa-log", role: "status", "aria-atomic": "true" });
    const next = button("Step", null, { class: "rt-btn rt-primary wa-next", onclick: () => {
      if (busy) return;
      if (failed || index === last) restart(0);
      else seek(index + 1);
    } });
    const inspect = button("Inspect airport", null, { onclick: () => {
      if (!busy && !failed) t.run(v => v.inspect("airport"));
    } });
    const controls = h("div", { class: "rt-seg wa-controls" }, next, inspect);
    const record = h("section", { class: "wa-record", "aria-label": "Recorded synthetic incident" },
      h("span", { class: "wa-label" }, "Synthetic · recorded run"),
      h("h3", {}, "The shift changes. The incident doesn’t."),
      h("div", { class: "wa-transfer", role: "group", "aria-label": "Aria hands incident 1 to Ben" },
        h("span", {}, "Aria"), h("span", { class: "wa-ticket" }, "Incident #1 →"), h("span", {}, "Ben")),
      h("div", { class: "wa-record-exit" },
        h("p", {}, h("span", { class: "wa-label" }, "Hour 168.5"), h("b", {}, "Emergency fix ships")),
        h("p", {}, h("span", { class: "wa-label" }, "Hour 169"), h("b", {}, "Traffic returns")),
        h("p", {}, h("span", { class: "wa-label" }, "Hour 170"), h("b", {}, "Release freeze lifts"))));
    const stage = h("div", { class: "wa-stage" }, t.el, record);
    let index = 0, loadIndex = 0, busy = false, failed = false, generation = 0, timer, cancelFrame;

    function channel(label, value, tone) {
      return h("div", { class: "wa-channel", "data-tone": tone }, h("dt", { class: "wa-label" }, label), h("dd", {}, value));
    }
    function board({ deployment, health, progress, title, detail, phase, frozen }) {
      log.replaceChildren(
        h("p", { class: "wa-label" }, progress),
        h("dl", { class: "wa-pair" },
          channel("Tower · deployment", deployment, deployment === "Succeeded" ? "good" : ""),
          channel("Runway · service", health, health === "Unavailable" ? "outage" : "")),
        h("div", { class: "wa-event" }, h("h3", {}, title), h("p", {}, detail)),
        h("ol", { class: "wa-run", "aria-label": "Incident timeline" },
          ["Outage", "Handoff", "Recovery", "Release"].map((label, i) => h("li", {
            ...(i <= phase ? { "data-reached": "" } : {}),
            ...(i === phase ? { "aria-current": "step" } : {}),
          }, label))),
        h("p", { class: "wa-label" }, frozen));
    }
    function archived() {
      board({ deployment: "Succeeded", health: "Unavailable", progress: "Recorded handoff · hour 168",
        title: "Aria → Ben · Incident #1", detail: "The runway is closed. Ben takes the same open incident, not a new page.",
        phase: 1, frozen: "At handoff · releases paused" });
      record.hidden = false;
      t.el.hidden = true;
    }

    function formatCount(value) {
      return Number.isFinite(value) ? window.CracktroMeasurements.format({ value }) : "—";
    }
    function describe(p) {
      const { owner, incident, health, freeze, metrics, incidents, telemetry } = p;
      if (!incident && incidents.length) return freeze
        ? [`Incident #${incidents.at(-1).id} resolved`, "The release freeze stays until the policy sees enough healthy readings.", 2]
        : ["Ordinary releases resume", `The freeze lifts after four healthy readings. Total failed requests: ${formatCount(metrics.failed)}.`, 3];
      if (incident && health === "healthy")
        return ["Traffic returns", "Requests are getting through again. The on-call view still shows the previous failed batch.", 2];
      if (incident?.stage === "mitigating")
        return ["The fix ships before recovery", "One emergency fix is serving, but users still can’t reach the service.", 1];
      if (incident?.stage === "investigating") {
        const from = config.game.production.order.find(id => id !== owner);
        return [`${from} → ${owner} · Incident #${incident.id}`, `${owner} inherits the same open incident. Ordinary releases stay paused.`, 1];
      }
      if (incident?.stage === "acknowledged")
        return [`${owner} acknowledges #${incident.id}`, "The incident stays open as the shift nears its end.", 0];
      if (incident)
        return [`${owner} gets paged · Incident #${incident.id}`, "The failed batch reaches on-call 15 minutes later. The critical page pauses ordinary releases.", 0];
      if (health === "unavailable")
        return ["A green deploy, a closed runway", `${formatCount(telemetry.failed)} of ${formatCount(telemetry.requests)} requests failed in the latest 15 minutes. The deployment still says success.`, 0];
      return [`${owner} is on call`, "One hour until the weekly shift change. Step to see what the storm does to traffic.", -1];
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
      timer = setTimeout(() => failure(token, "The town did not reach the checkpoint."), 15000);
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
    function seek(target, loading = false) {
      if (target < index && !loading) { restart(target); return; }
      const token = waiting(loading ? "Loading checkpoint…" : "Advancing…");
      const hour = checkpoints[target];
      void t.run(async (v, w) => {
        if (token !== generation) return;
        const from = v.world.production?.at ?? 0;
        v.closeInspector();
        if (hour > from) w.RepoTown.advanceTime("town", { game: (hour - from) * 20 / 24 });
        while (token === generation && w === t.win() && (v.world.production?.at ?? 0) < hour) {
          if (v.world.errors.length) { failure(token, "The production simulation stopped."); return; }
          await new Promise(resolve => {
            const frame = requestAnimationFrame(() => { cancelFrame = undefined; resolve(); });
            cancelFrame = () => { cancelAnimationFrame(frame); cancelFrame = undefined; resolve(); };
          });
        }
        if (token !== generation || w !== t.win()) return;
        const { production: p } = w.RepoTown.query("town", "production");
        const crew = p.incident?.stage === "investigating" ? config.game.production.order : [p.owner];
        v.select("airport");
        v.fitEntities(["airport", ...crew.filter(id => v.locate(id))]);
        const [title, detail, phase] = describe(p);
        board({ deployment: v.model.byId.get("airport").state === "success" ? "Succeeded" : "Not successful",
          health: p.health[0].toUpperCase() + p.health.slice(1), progress: `Step ${target + 1} of ${checkpoints.length} · hour ${p.at}`,
          title, detail, phase, frozen: p.freeze ? "Ordinary releases · paused" : "Ordinary releases · allowed" });
        index = target;
        next.textContent = index === last ? "Replay" : `Step +${(checkpoints[index + 1] - p.at) * 60} min`;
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

    archived();
    const out = slide({
      group: "world",
      kicker: "The world of RepoTown · synthetic",
      title: "A green deploy can still leave an outage for the next shift",
      lede: "The tower tells you what shipped. The runway tells you if requests get through.",
      towns: [t],
      stage,
      side: [log, controls],
      enter() {
        loadIndex = index = 0;
        log.replaceChildren(h("p", {}, "Loading the synthetic airport…"));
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
        still() {
          generation++;
          stopWaiting();
          index = last;
          archived();
          controls.hidden = true;
        },
      },
      notes: "What: A synthetic storm stops request traffic even though the deployment succeeded.\nWhy: Deployment status records a shipment; service health records what users experience.\nWhen: At the shift change, track incident #1 into the next owner's hands; a fix ships before traffic recovers, and ordinary releases resume only after verification.",
    });
    out.el.classList.add("s-world-airport");
    return out;
  },
});
