import { elements } from "./engine/modules/dom.js";
import example from "./calibration-example.json" with { type: "json" };
import recovery from "./calibration-recovery.json" with { type: "json" };

const h = elements(document);
const format = new Intl.NumberFormat("en", { maximumFractionDigits: 3 }).format;
const value = n => n == null ? "Not estimable" : Array.isArray(n) ? n.map(value).join(" to ") :
  typeof n === "number" ? format(n) : String(n);
const entries = data => Object.entries(data ?? {});
const pairs = obj => entries(obj).map(([k, n]) => `${k}: ${value(n)}`).join(", ") || "None";

function section(title, headings, rows) {
  return h("section", {}, h("div", { class: "heading" }, h("h2", {}, title)),
    rows.length ? h("div", { class: "scroll" }, h("table", { "aria-label": title },
      h("thead", {}, h("tr", {}, headings.map(t => h("th", { scope: "col" }, t)))),
      h("tbody", {}, rows.map(row => h("tr", {}, row.map(v => h("td", {}, value(v)))))))) :
      h("p", { class: "hint" }, "No supported observations."));
}

function recoveryReport(r) {
  const s = r.summary;
  if (r.rows || r.source !== "synthetic" || !s?.trials ||
      !["scored", "conditional on completion", "unsupported"].includes(s.status))
    throw new Error("Choose a synthetic recovery summary exported with --sbc N --aggregate.");
  const rows = entries(s.measures).flatMap(([name, m]) => {
    const result = (method, score, ranks, gain) => [name, method, score.crps, score.truthMass,
      score.coverage, score.width, gain?.interval95, ranks.outsideBand ? "Outside" : "Inside"];
    return [result("ABC", m.raw, m.ranks, m.priorMinusRaw),
      ...(m.averaged ? [result("Split average", m.averaged, m.splitRanks, m.rawMinusAveraged)] : [])];
  });
  return h("div", {},
    h("div", { class: "heading" }, h("h2", {}, "Synthetic parameter recovery")),
    h("p", {}, `${s.completed} of ${s.trials} fits completed. Each simulated enterprise supplied ${r.windows} independent `,
      `${r.trainingHours}-hour windows. No held-out outcomes were used.`),
    h("p", {}, `Outcomes: ${pairs(s.outcomes)}. `,
      s.completed !== s.trials ? "Scores describe completed fits only. Failures prevent an unconditional conclusion." : ""),
    section("Recovery on known configurations",
      ["Parameter", "Method", "CRPS", "Mass on truth", "90% coverage", "Width", "CRPS gain (95%)", "Rank band"], rows),
    s.completed ? h("p", { class: "hint" }, "Positive gains favor ABC over the prior, or split averaging over ABC. ",
      "Split averaging preserves total capacity and service time while weighting ownership by its prior. ",
      `The simultaneous 95% rank band has radius ${value(s.simultaneous95Radius)}. Staying inside does not prove calibration.`) : null,
    section("Fit outcomes by runner capacity", ["Total runners", "Outcomes"],
      entries(s.byCapacity).map(([capacity, outcomes]) => [capacity, pairs(outcomes)])),
    h("p", { class: "hint" }, "This tests inference under a known simulator, not predictive or causal validity."),
    h("code", {}, `Simulator ${r.revision}`));
}

function report(r) {
  if (r?.version === 1 && r.study === "The Calibrated Enterprise" && r.status !== "historical" &&
      (!Number.isSafeInteger(r.trainingHours) || r.trainingHours < 168 || !Number.isSafeInteger(r.windows) || r.windows < 1))
    throw new Error("Each calibration window must cover at least 168 consecutive hours.");
  if (r?.version === 1 && r.study === "The Calibrated Enterprise" && r.protocol === "sbc-panel-v1")
    return recoveryReport(r);
  if (r?.version !== 1 || r.study !== "The Calibrated Enterprise" || r.fit || r.design ||
      !["historical", "unsupported", "complete", "empty", "budget exhausted"].includes(r.status))
    throw new Error("Choose a version 1 calibration report exported with --aggregate.");
  const effect = r.intervention, edges = r.process?.transitions ?? [];
  const missing = edges.filter(e => ["missing", "impossible"].includes(e.status));
  return h("div", {},
    h("div", { class: "heading" }, h("h2", {}, `${r.source === "synthetic" ? "Synthetic" : "Local"} study · ${r.status}`)),
    h("p", {}, r.status === "empty" ? "No configuration survived. No thresholds were changed and no posterior was fitted." :
      r.status === "budget exhausted" ? "The last population is incomplete. No independent predictions were made." :
      r.status === "unsupported" ? `Missing support: ${r.missing.join(", ")}` :
      r.status === "historical" ? "Final observed states, not simulated outcomes." :
      `${r.windows} training windows of ${r.trainingHours} hours each. Each particle is a possible enterprise, not a recommendation.`),
    r.states ? section("Historical replay", ["Window", "Object states"], r.states.map((s, i) => [i + 1, pairs(s)])) : null,
    effect ? h("div", { class: "grid" },
      h("article", {}, h("h3", {}, "Predicted change in deliveries"), h("h2", {}, value(effect.predicted)),
        h("p", {}, `95% predictive range: ${value(effect.predictiveInterval)}`)),
      h("article", {}, h("h3", {}, "Withheld change in deliveries"), h("h2", {}, value(effect.observed)),
        h("p", {}, `95% block interval: ${value(effect.interval)}`)),
      h("article", {}, h("h3", {}, "Extra runner hours used"), h("h2", {}, value(effect.extraRunnerHours)),
        h("p", {}, "Mean across paired simulated policies."))) : null,
    effect ? h("p", { class: "hint" }, `${effect.kind === "runners" ? "Runner capacity" : "Required approvals"} · ${effect.status}. `,
      effect.interval && effect.interval[0] <= 0 && effect.interval[1] >= 0 ? "The interval includes no change. " : "",
      "The outcome covers the following 24 hours. Synthetic recovery cannot establish real-world causal validity.") : null,
    r.waves ? section("History matching", ["Wave", "Retained", "Estimated prior share", "Exclusions by pattern"],
      r.waves.map(w => [w.wave + 1, w.retained, w.priorVolume, pairs(w.reasons)])) : null,
    r.diagnostics?.length ? section("ABC populations", ["Round", "Tolerance", "Acceptance", "Effective size", "Distinct towns"],
      r.diagnostics.map((d, i) => [i + 1, d.tolerance, d.acceptance, `${value(d.ess)}${d.lowEffectiveSize ? " (low)" : ""}`, d.distinct])) : null,
    r.predictive ? section("Predictive checks", ["Pattern", "Observed mean", "Prior 90% range", "Posterior 90% range"],
      entries(r.predictive.prior).map(([name, prior]) => {
        const range = x => x?.n ? [x.interval[0], x.interval[2]] : null;
        return [name, r.evidence[name]?.observed, range(prior), range(r.predictive.posterior?.[name])];
      })) : null,
    r.posterior ? section("Posterior parameters", ["Parameter", "95% interval", "Boundary mass", "Values and weights"],
      entries(r.posterior.marginals).map(([k, m]) => [k, m.interval && [m.interval[0], m.interval[2]], m.boundaryMass,
        m.mass.map(x => `${x.value}: ${value(x.weight)}`).join(", ")])) : null,
    r.posterior ? section("Identifiability", ["Parameter", "Paired with", "Weighted correlation"],
      r.posterior.correlations.map(p => [p.a, p.b, p.rho])) : null,
    r.equivalent?.length ? h("p", { class: "hint" }, `${r.equivalent.length} pairs matched the same pre-intervention week. `,
      "On fresh workloads, changing owned capacity exposed differences of up to ",
      `${Math.max(...r.equivalent.map(e => Math.abs(e.availableHourDifference)))} available runner hours and `,
      `${Math.max(...r.equivalent.flatMap(e => [Math.abs(e.minDeliveries), Math.abs(e.maxDeliveries)]))} deliveries.`) : null,
    r.sensitivity ? section("Sensitivity", ["Parameter", "Pattern", "Morris mean absolute effect", "Trajectories", "Prior rank correlation"],
      entries(r.sensitivity).flatMap(([k, row]) => entries(row).map(([name, s]) =>
        [k, name, s.muStar, s.n, r.globalSensitivity[k][name].rank]))) : null,
    r.evidence ? section("Behavioral fingerprints", ["Pattern", "Role", "Observed", "Simulated", "Wasserstein", "Noise floor"],
      entries(r.evidence).map(([k, e]) => [k, e.role, e.observed, e.simulated, e.w1, e.noiseFloor])) : null,
    r.process ? h("div", {},
      section("Missing transitions", ["Object and transition", "Observed", "Simulated", "Evidence"],
        missing.map(e => [JSON.parse(e.key).join(" → "), e.actual, e.predicted, e.status])),
      h("p", { class: "hint" }, `Jensen–Shannon divergence · transitions ${value(r.process.js)} · paths ${value(r.process.variants)}. `,
        "Missing means not sampled. Impossible means outside this model’s event vocabulary.")) : null,
    r.inventory?.length ? h("details", {}, h("summary", {}, "Structural discrepancies and candidate explanations"),
      section("Development inventory", ["Transition", "Status", "Observed mean (95%)", "Noise floor", "Candidate explanation"],
        r.inventory.map(d => [JSON.parse(d.transition).join(" → "), d.status, `${value(d.observed)} (${value(d.interval)})`,
          d.noiseFloor, d.candidate])),
      r.ablation ? h("p", {}, `Adding upkeep changes penalized upkeep error by ${value(r.ablation.netUpkeepError)} hours. `,
        `Paired change in delivery error (95%): ${value(r.ablation.deliveryError95)}. Synthetic ablation only.`) : null) : null,
    r.validation?.summary ? section("Independent predictions", ["Model", "CRPS", "Brier", "90% coverage", "Mean width", "Paired CRPS difference (95%)"],
      entries(r.validation.summary).map(([k, s]) => [k, s.crps, s.brier, s.coverage, s.sharpness, s.difference95])) : null,
    r.validation?.summary ? h("p", { class: "hint" }, `Validation: ${r.validation.status} · ${r.validation.summary.posterior.clusters} blocks. `,
      "Lower CRPS and Brier scores are better. Differences subtract the posterior score within each block.") : null,
    r.validation?.byRole ? section("Transfer and future windows", ["Holdout", "Posterior CRPS", "Default CRPS", "Paired difference (95%)"],
      entries(r.validation.byRole).map(([k, scores]) => [k, scores.posterior.crps, scores.default.crps, scores.default.difference95])) : null,
    r.validation?.status === "unsupported" || r.validation?.unsupported ? h("p", { class: "hint" },
      `Unsupported holdout windows: ${r.validation.unsupported || "no independent score available"}.`) : null,
    h("details", {}, h("summary", {}, "Provenance and limitations"),
      h("p", {}, r.limitations.join(". ")), h("code", {}, `Simulator ${r.revision} · Dataset ${r.dataset}`)));
}

export function calibrationDashboard(main, status, download) {
  const output = h("div", {}, report(example));
  const input = h("input", { type: "file", accept: ".json,application/json", async onchange() {
    const file = input.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      output.replaceChildren(report(data));
      status.textContent = "Showing local evidence. Nothing was uploaded.";
    } catch (error) {
      output.replaceChildren();
      status.textContent = `Cannot display report: ${error.message}`;
    }
  } });
  main.append(h("h1", {}, "The Calibrated Enterprise"),
    h("p", {}, "What does a matching queue tell us about adding runners? ", h("a", { href: "#calibrated-enterprise" }, "Replay the example")),
    h("div", { class: "setup" }, h("p", {}, "Inspect a local ", h("code", {}, "study calibrate --aggregate"), " report. Files stay in this tab."),
      h("div", { class: "actions" }, h("label", {}, "Open report ", input),
        h("button", { onclick() { input.value = ""; output.replaceChildren(report(recovery)); status.textContent = "Showing the synthetic recovery study."; } },
          "Show recovery study"),
        h("button", { onclick() { input.value = ""; output.replaceChildren(report(example)); status.textContent = "Showing the synthetic example."; } },
          "Restore example"), download("Download example", "calibration.json", example)), status), output);
}
