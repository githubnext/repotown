window.CracktroDeck.slide({
  id: "world-airport",
  css: `
    .s-world-airport .rt-side { gap: 16px; font-size: 22px; }
    .s-world-airport .rt-seg { gap: 8px; padding: 6px; }
    .s-world-airport .rt-seg button { padding: 10px; font-size: 19px; }
    .s-world-airport .rt-seg button[aria-disabled="true"] { color: var(--rt-muted); cursor: wait; }
    .s-world-airport .wa-log { display: grid; gap: 16px; }
    .s-world-airport .wa-log h3 { margin: 0; font: 700 26px/1.25 var(--sans); }
    .s-world-airport .wa-log .rt-facts { font-size: 21px; gap: 6px 16px; }
    .s-world-airport .wa-log .rt-facts dt { font-size: 18px; }
    .s-world-airport .wa-budget { padding: 14px 16px; border: 2px solid var(--rt-line);
      background: var(--rt-panel); border-radius: 12px; font-size: 20px; }
    .s-world-airport .wa-budget b { display: block; margin-bottom: 6px; font-size: 23px; }
  `,
  build: ({ h, town, slide, tags, facts, button }) => {
    const config = {
      data: {
        name: "demo/airfield",
        deployments: [{ id: "airport", environment: "production", status: "success" }],
        people: [{ id: "Aria", avatar: "mona", label: "Aria" }, { id: "Ben", avatar: "ducky", label: "Ben" }],
      },
      game: {
        game: "town", seed: 546, step: 20 / 96,
        production: { order: ["Aria", "Ben"], weather: "storm", baseline: 0.002 },
      },
      view: { select: "airport", focus: "airport", motion: false, sound: false },
    };
    const t = town({
      title: config.data.name, config, flags: ["cityTime"],
      hint: "Tower lights show the deployment result. A crossed runway means an outage. A pause mark on a gate means a release freeze.",
    });
    const log = h("div", { class: "wa-log", "aria-live": "polite", "aria-atomic": "true" });
    const action = (label, run, style = "rt-btn") => button(label, null, {
      class: style, onclick: e => { if (e.currentTarget.getAttribute("aria-disabled") !== "true") run(); },
    });
    const next = action("Next event", () => advance(), "rt-btn rt-primary");
    const inspect = action("Inspect airport", () => t.run(v => v.inspect("airport")));
    const owner = action("Inspect owner", () => t.run(v => v.inspect(v.world.production.owner)));
    const controls = h("div", { class: "rt-seg" }, next, inspect, owner);
    const busy = value => {
      for (const item of controls.children) item.setAttribute("aria-disabled", String(value));
    };
    const number = n => n.toLocaleString("en-US");
    const percent = n => `${Math.round(100 * n)}%`;

    function describe(p) {
      if (p.incident) {
        if (p.health === "healthy") return "Traffic has recovered. The responder still sees the previous batch of failed requests.";
        if (p.incident.stage === "detected") return "The failed batch reaches the on-call developer. A critical page freezes ordinary deployments.";
        if (p.incident.stage === "acknowledged") return "The outgoing developer acknowledges the page with just 15 minutes left on call.";
        if (p.incident.stage === "investigating") return "The weekly shift changes. The incoming developer inherits the same open incident.";
        return "An emergency fix can ship during a freeze. Check the runway: deploying a fix doesn’t guarantee recovery.";
      }
      if (p.health === "unavailable") return "Requests time out, but the deployment still says success. The page lags traffic by 15 minutes.";
      if (p.freeze) return "The incident is resolved. Ordinary deployments still need four consecutive healthy observations.";
      if (p.incidents.length) return "The freeze has lifted. This policy pauses releases for critical pages, not for an exhausted budget.";
      return "One hour until the weekly handoff. Step forward to see what happens when a storm interrupts service.";
    }

    function render(v, p) {
      const { telemetry: batch, metrics, observation, incident } = p;
      log.replaceChildren(
        h("h3", {}, `Hour ${p.at} · ${p.owner} on call`),
        h("p", {}, describe(p)),
        facts([
          ["Deployment", `${v.model.byId.get("airport").state} · serving ${p.version.id}`],
          ["Service", `${p.health} · ${p.weather}`],
          ["Incident", incident ? `#${incident.id} · ${incident.severity} · ${incident.stage}` : p.incidents.length ? "Resolved" : "None"],
          ["Freeze", p.freeze?.reasons.join(", ") ?? "None"],
          ["Last 15 min", `${number(batch.failed)} of ${number(batch.requests)} requests failed`],
          ["Throughput", `${batch.throughput} served/s · ${number(batch.backlog)} retries queued`],
          ["Since start", `${number(metrics.failed)} failures · ${metrics.fixes} ${metrics.fixes === 1 ? "fix" : "fixes"} · ${metrics.frozenHours} h frozen`],
        ]),
        h("div", { class: "wa-budget" },
          h("b", {}, `Error budget spent · ${percent(p.budget)}`),
          `A ${percent(p.config.slo)} availability target allows ${percent(1 - p.config.slo)} failures. Over the last week, ${number(observation.failed)} of ${number(observation.requests)} observed requests failed. Observations lag by 15 minutes.`),
      );
    }

    // This seed puts a critical incident across the first weekly rotation.
    const checkpoints = [167, 167.25, 167.5, 167.75, 168, 168.5, 169.5, 169.75, 170.5];
    let cancelWait;
    function advance(start = false) {
      cancelWait?.();
      busy(true);
      if (start) log.textContent = "Advancing to the last hour of the first shift…";
      t.run(async (v, w) => {
        const from = v.world.production?.at ?? 0;
        const target = checkpoints.find(hour => hour > from);
        if (!target) return t.reset();
        v.closeInspector();
        w.RepoTown.advanceTime("town", { game: (target - from) * 20 / 24 });
        // The production worker finishes after the manual clock returns.
        while (w === t.win() && (v.world.production?.at ?? 0) < target) {
          if (v.world.errors.length) {
            log.textContent = "The simulation stopped. Choose Reset to reload the airport.";
            return;
          }
          const ready = await new Promise(resolve => {
            const frame = requestAnimationFrame(() => { cancelWait = undefined; resolve(true); });
            cancelWait = () => { cancelAnimationFrame(frame); cancelWait = undefined; resolve(false); };
          });
          if (!ready) return;
        }
        if (w !== t.win()) return;
        v.select("airport");
        if (start) v.fitEntities(["airport"]);
        else v.focus("airport");
        const { production } = w.RepoTown.query("town", "production");
        render(v, production);
        const after = checkpoints.find(hour => hour > production.at);
        next.textContent = after ? `Step +${(after - production.at) * 60} min` : "Replay";
        busy(false);
      });
    }
    t.el.addEventListener("load", event => {
      const w = event.target.contentWindow;
      if (w && w === t.win() && w.location.href !== "about:blank") advance(true);
    }, true);

    const out = slide({
      group: "world",
      kicker: "The world of RepoTown",
      title: "Follow an outage through an on-call handoff",
      lede: "The airport’s tower reports a successful deployment. Can users reach the service?",
      side: [
        tags("implemented", "experimental", "simulated"),
        controls,
        log,
      ],
      towns: [t],
      stateButtons: () => [inspect, owner],
      restoreOverview: () => t.run(v => v.closeInspector()),
      enter() { busy(true); log.textContent = "Loading the airport…"; },
      leave() { cancelWait?.(); },
      notes: "The deployment airport is implemented. Production and on-call coverage are experimental. This synthetic town starts with a successful deployment and two developers in a weekly rotation. Seed 546 and fixed storm weather put a simulated outage just before the first handoff. Step through detection, acknowledgement, transfer, emergency fix and verified recovery. The error budget uses delayed observations, not cumulative metrics. Reset repeats the run.",
    });
    out.el.classList.add("s-world-airport");
    return out;
  },
});
