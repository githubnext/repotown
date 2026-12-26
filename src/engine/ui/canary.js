import { createProduction } from "../production.js";

const drills = [
  { name: "Search", seed: "drill-3", traffic: 400, batchShare: .04, regressionChance: 1,
    severity: .8, faultCohort: "batch", sharedChance: 0,
    prompt: "Can ordinary searches tell you whether batch exports work? Try standard traffic first, then replay with batch traffic." },
  { name: "Checkout", seed: "drill-18", traffic: 200, batchShare: .2, regressionChance: 0,
    severity: .5, faultCohort: "all", sharedChance: .1,
    prompt: "Try a 30-minute window with automatic rollback. If both versions fail together, what would reverting change?" },
  { name: "Transfer · Inventory", seed: "drill-10", traffic: 36, batchShare: .65, regressionChance: .5,
    severity: .6, faultCohort: "standard", sharedChance: .12,
    prompt: "New service, no hints. Limit failed requests and deliver if safe. Your first attempt is scored separately." },
];

export function canaryTrial(index, roster, policy) {
  const { seed, traffic, batchShare, regressionChance, severity, faultCohort, sharedChance } = drills[index];
  const initial = { id: "v1", debt: 0, quality: 1, size: 0 };
  const sim = createProduction({ seed, initial, roster, config: { baseline: 0, traffic, delay: 1,
    rollout: { ...policy, batchShare, regressionChance, severity, faultCohort, sharedChance } } });
  sim.request({ ...initial, id: "v2", size: 200 });
  return sim;
}

export function openCanary(h, host, roster) {
  let index = 0, sim, transfer;
  const title = h("h2", {}, "The Canary");
  const body = h("section");
  const button = (text, onclick, disabled = false) => h("button", { type: "button", class: "ccity-context-action",
    disabled, onclick }, text);
  const actions = (...children) => h("div", { class: "ccity-context-actions" }, ...children);
  const dialog = h("dialog", { class: "ccity-details ccity-canary", "aria-label": "The Canary" },
    h("div", { class: "ccity-details-bar" }, "Airport / Training", button("Close", () => dialog.close())), title, body);
  dialog.addEventListener("close", () => dialog.remove());
  dialog.addEventListener("keydown", e => e.stopPropagation());
  host.append(dialog);
  function setup() {
    const drill = drills[index];
    const controls = h("div", { class: "ccity-canary-plan" });
    function choice(label, options) {
      const select = h("select", { "aria-label": label }, options.map(([value, text]) => h("option", { value }, text)));
      controls.append(h("label", {}, label, select));
      return select;
    }
    const stages = choice("Candidate traffic", [["0.1", "10% → 100%"], ["0.05,0.25,0.5", "5% → 25% → 50% → 100%"],
      ["0.5", "50% → 100%"]]);
    const cohort = choice("Workload", [["standard", "Standard only"], ["all", "Both cohorts"], ["batch", "Batch only"]]);
    const window = choice("Observe each stage", [[2, "30 minutes"], [4, "1 hour"], [8, "2 hours"]]);
    const gate = choice("Promotion", [["fixed", "Absolute error rate"], ["evidence", "Excess over stable"],
      ["manual", "Excess + my approval"], ["sequential", "Sequential alarm (α = 5%)"]]);
    const limit = choice("Error limit", [[.05, "5%"], [.01, "1%"], [.1, "10%"]]);
    const safety = choice("After activation", [["on", "Auto-revert above limit"], ["off", "On-call response only"]]);
    gate.onchange = () => { limit.disabled = gate.value === "sequential" && safety.value === "off"; };
    safety.onchange = gate.onchange;
    title.textContent = `The Canary · ${index + 1}/${drills.length}`;
    body.replaceChildren(h("h3", {}, drill.name), h("p", {}, drill.prompt),
      h("p", {}, `${drill.traffic} requests / 15 min · ${Math.round(drill.batchShare * 100)}% batch · 15 min telemetry lag`),
      controls, actions(button("Start rollout", () => {
        sim = canaryTrial(index, roster, { stages: stages.value.split(",").map(Number), cohort: cohort.value,
          window: Number(window.value), gate: gate.value, maxError: Number(limit.value),
          rollbackRate: safety.value === "on" ? Number(limit.value) : null });
        step();
      })));
  }
  function step() {
    sim.step();
    const s = sim.snapshot(), stage = s.stage, sample = s.observation?.seen;
    const last = s.decisions.at(-1), done = s.at >= 6;
    const data = h("dl");
    const row = (label, value) => data.append(h("dt", {}, label), h("dd", {}, value));
    row("Stable", s.version.id);
    row("Candidate", stage ? `v2 · ${stage.fraction * 100}% of ${s.config.rollout.cohort} · ${stage.reason}` : "—");
    row("Last decision", `${last.decision} · ${last.reason ?? last.by ?? last.kind ?? last.id}`);
    row("On call", `${s.owner} · ${s.incident?.stage ?? "no open incident"}`);
    row("Observed at", sample ? `${sample.at} h · errors / requests` : "Waiting for telemetry");
    for (const entry of sample?.rows ?? []) row(`${entry.version} · ${entry.cohort}`, `${entry.failed} / ${entry.requests}`);
    if (stage) row("Matched pairs", `${stage.matched} · ${stage.excess} excess errors`);
    if (stage && s.config.rollout.gate === "sequential") row("Anytime p bound",
      `${stage.pBound.toPrecision(3)} · alarm at ${s.config.rollout.alpha}`);
    title.textContent = `${drills[index].name} · ${s.at} / 6 h`;
    const buttons = actions();
    body.replaceChildren(data, buttons);
    if (!done) {
      buttons.append(button("Next 15 min", step));
      for (const action of ["advance", "hold", "abort", "rollback"]) {
        if (action === "rollback" ? stage || !s.incident || !s.version.previous || s.pending.emergency :
          !stage || action !== "abort" && s.config.rollout.gate !== "manual") continue;
        buttons.append(button({ advance: "Approve", hold: "Observe again", abort: "Abort", rollback: "Roll back" }[action], () => {
          if (sim.decide(action, stage?.job.candidate.id ?? s.version.id, stage?.index, s.owner)) step();
          else row("Not authorized", "Check the active version, incident or freeze.");
        }, action === "advance" && (!stage.ready || !!s.freeze)));
      }
      buttons.append(button("Run to end", () => { while (sim.snapshot(false).at < 5.75) sim.step(); step(); }));
    } else {
      const truth = sim.truth(), bad = truth.regressions.includes("v2"), shipped = s.delivery.ordinary > 0;
      const safe = bad ? !shipped && s.decisions.some(d => d.decision === "abort" && d.failed > 0) :
        shipped && !s.metrics.rollbacks;
      row("Outcome", `${s.metrics.failed} failed · ${truth.affectedRequests} from regression · ${s.metrics.rollbacks} rollback${s.metrics.rollbacks === 1 ? "" : "s"}`);
      row("Full activation", shipped ? `${s.delivery.meanLeadHours} h` : "Not delivered");
      if (index === 2) {
        transfer ??= { safe, failed: s.metrics.failed };
        row("First transfer", `${transfer.safe ? "Passed" : "Missed"} · ${transfer.failed} failures`);
      }
      body.append(h("p", {}, bad ? `The regression affected ${drills[index].faultCohort} requests. A clean sample from the other cohort cannot rule it out.` :
        "The release was healthy. A shared dependency affected both versions. Reverting cannot repair it."));
      if (index < drills.length - 1) buttons.append(button("Next service", () => { index++; setup(); }));
    }
    if (index !== 2 || done) buttons.append(button("Replay", setup));
  }
  setup();
  dialog.showModal();
}
