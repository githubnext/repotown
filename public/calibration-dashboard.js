import { elements } from "./engine/modules/dom.js";
import example from "./calibration-example.json" with { type: "json" };
import recovery from "./calibration-recovery.json" with { type: "json" };
import rollout from "./calibration-rollout.json" with { type: "json" };
import reviews from "./calibration-reviews.json" with { type: "json" };
import reconstruction from "./calibration-reconstruction.json" with { type: "json" };
import github from "./calibration-public.json" with { type: "json" };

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

function rolloutReport(r) {
  if (r.source !== "synthetic" || !r.results?.length || r.results.some(row => row.study) ||
      r.cutoff !== 336 || r.end !== 504 || r.blocks !== 64)
    throw new Error("Choose a synthetic weekly rollout exported with --score and --aggregate.");
  const labels = { zero: "No change", default: "Default town", one: "7 days", two: "14 days",
    oneUpkeep: "7 days + upkeep", twoUpkeep: "14 days + upkeep" };
  const arms = m => m && `${value(m.without)} → ${value(m.with)}`;
  return h("div", {},
    h("div", { class: "heading" }, h("h2", {}, "Week three · synthetic runner rollout")),
    h("p", {}, `At hour ${r.cutoff}, set owned runners to ${r.increaseTo} or leave capacity unchanged. `,
      `Each case compares deliveries over the next seven days on ${r.blocks} independent pairs. `,
      "Both forecasts were frozen before the rollout."),
    section("Does a second week of history help?",
      ["Case", "Observed effect (95%)", "7-day forecast", "14-day forecast", "CRPS gain (95%)"],
      r.results.map(({ id, observed, methods, fits, comparisons }) => {
        const gain = comparisons["one-two"];
        return [id, `${value(observed.effect)} (${value(observed.interval)})`,
          methods.one?.predicted ?? fits.one.status, methods.two?.predicted ?? fits.two.status,
          gain.status ?? `${value(gain.reduction)} (${value(gain.interval95)})`];
      })),
    h("p", { class: "hint" }, "Positive CRPS gain favors 14 days. Intervals resample whole rollout pairs, not fitted models. ",
      "A correct effect can hide incorrect delivery counts."),
    section("Weekly deliveries", ["Case", "Observed", "7-day fit", "14-day fit", "Default town"],
      r.results.map(({ id, observed, methods }) => [id, arms(observed), arms(methods.one), arms(methods.two), arms(methods.default)])),
    h("p", { class: "hint" }, "Mean deliveries with unchanged capacity → with five owned runners. ",
      "Slow cases start with one runner and four-hour jobs. Mixed cases start with three runners and two-hour jobs. ",
      "Auto cases automate routine tasks."),
    h("details", {}, h("summary", {}, "Forecasts, baselines and upkeep comparisons"),
      section("Effect scores", ["Case", "Method", "Predicted", "90% range", "Coverage", "CRPS", "Brier"],
        r.results.flatMap(({ id, methods }) => entries(methods).map(([k, m]) =>
          [id, labels[k], m.predicted, m.interval, m.coverage, m.crps, m.brier]))),
      h("p", { class: "hint" }, "Lower scores are better. Brier scores concern at least one extra delivery. ",
        "Upkeep adds maintenance work to the frozen draws without refitting."),
      section("Pairs with no deliveries in either arm", ["Case", "Observed", "7-day fit", "14-day fit", "Default town"],
        r.results.map(({ id, observed, methods }) =>
          [id, observed.bothZero, methods.one?.bothZero, methods.two?.bothZero, methods.default.bothZero])),
      section("Paired differences", ["Case", "Baseline", "Alternative", "CRPS gain", "95% interval"],
        r.results.flatMap(({ id, comparisons }) => entries(comparisons).map(([key, c]) =>
          [id, ...key.split("-").map(k => labels[k]), c.status ?? c.reduction, c.interval95])))),
    h("details", {}, h("summary", {}, "Provenance and limitations"), h("p", {}, r.limitations.join(". ")),
      h("code", {}, `Frozen forecasts ${r.fingerprint} · Simulator ${r.revision}`)));
}

function reviewReport(r) {
  const labels = { local: "Local team", pair: "Shared roster" };
  if (r.source !== "synthetic" || r.cutoff !== 168 || r.end !== 336 || r.blocks !== 64 ||
      r.results?.length !== 2 || r.results.some((row, i) => row.observed || row.staff !== ["local", "pair"][i] ||
        row.arms?.length !== 3 || row.arms.some((a, j) => a.required !== j + 1 || a.daily?.length !== 7 ||
          ![a.merges, a.approvals, a.waiting, a.effect, ...a.daily].every(Number.isFinite))))
    throw new Error("Choose a synthetic PR approval report exported with intervene reviews --score and --aggregate.");
  const cards = h("div", { class: "grid", "aria-live": "polite" });
  const gate = h("select", { onchange: update },
    h("option", { value: "2" }, "2 approvals"), h("option", { value: "3" }, "3 approvals"));
  function update() {
    const required = Number(gate.value);
    cards.replaceChildren(...r.results.map(({ staff, arms }) => {
      const base = arms[0], arm = arms[required - 1];
      const peers = staff === "local" ? 2 : 5;
      const difference = base.merges ? ` (${(100 * arm.effect / base.merges).toFixed(1)}%)` : "";
      return h("article", {},
        h("h3", {}, `${labels[staff]} · ${peers} eligible reviewers per PR`),
        h("h2", {}, `${value(base.merges)} → ${value(arm.merges)} merges`),
        h("p", {}, `Change: ${value(arm.effect)}${difference}. 95% interval: ${value(arm.interval)}.`),
        h("strong", {}, `${value(base.waiting)} → ${value(arm.waiting)} PRs awaiting approval`),
        h("p", { class: "hint" }, required > peers ?
          "The author cannot approve their own PR. A third reviewer is unavailable." :
          `Approval actions: ${value(base.approvals)} → ${value(arm.approvals)}.`));
    }));
  }
  update();
  const rows = r.results.flatMap(({ staff, arms }) => arms.slice(1).map(a => [labels[staff], a]));
  return h("div", {},
    h("div", { class: "heading" }, h("h2", {}, "How many PR approvals should be required?"),
      h("label", {}, "Compare 1 approval with ", gate)),
    h("p", {}, `Synthetic week two · ${r.blocks} matched workloads per roster. After seven days with one required approval, `,
      "apply the new rule to open and incoming PRs. Each approval must come from a different non-author."),
    cards,
    h("p", { class: "hint" }, "Weekly means. Waiting counts include PRs that finished CI but lacked votes at cutoff. ",
      "Sharing changes who can write and review. Compare within each roster. This study does not measure code quality."),
    section("Forecast versus observed change in weekly merges",
      ["Roster", "Approvals", "Predicted", "90% prediction range", "Observed", "95% paired interval"],
      rows.map(([name, a]) => [name, `1 → ${a.required}`, a.forecast?.effect, a.forecast?.interval, a.effect, a.interval])),
    h("details", {}, h("summary", {}, "Daily merges and forecast accuracy"),
      section("Merges per day", ["Roster", "Approvals", ...Array.from({ length: 7 }, (_, i) => `Day ${8 + i}`)],
        r.results.flatMap(row => row.arms.map(a => [labels[row.staff], a.required, ...a.daily]))),
      section("Effect CRPS", ["Roster", "Approvals", "Fitted", "Default", "No change"],
        rows.map(([name, a]) => [name, `1 → ${a.required}`, a.forecast?.crps, a.defaultCrps, a.zeroCrps])),
      h("p", { class: "hint" }, "Lower scores are better. Forecasts were frozen before generating the new workloads.")),
    h("details", {}, h("summary", {}, "Fitting evidence and limitations"),
      section("Training on one approval", ["Roster", "Status", "Proposals", "Retained by wave", "Exclusions"],
        r.results.map(row => [labels[row.staff], row.status, row.attempts, row.waves.join(", "), pairs(row.exclusions)])),
      h("p", {}, r.limitations.join(". ")), h("code", {}, `Frozen forecasts ${r.fingerprint} · Simulator ${r.revision}`)));
}

function continuationReport(r) {
  if (!r.origins?.length || !r.summaries || !["synthetic", "public", "local"].includes(r.source) ||
      r.origins.some(o => !Number.isFinite(o.origin) || !Array.isArray(o.rows) || o.forecasts || o.initial))
    throw Error("Expected aggregate rolling-origin evidence.");
  const source = { synthetic: "Synthetic enterprise", public: "Public GitHub cohort", local: "Local study" }[r.source];
  const select = h("select", { "aria-label": "Forecast window" });
  const windows = r.origins.flatMap(o => o.rows.map(row => ({ o, row })));
  windows.forEach(({ o, row }, i) => select.append(h("option", { value: String(i) },
    `Hour ${o.origin} · next ${row.horizon} h`)));
  const detail = h("div");
  const band = (m, interval) => interval ? `${value(m)} (${value(interval)})` : value(m);
  function update() {
    const { o, row } = windows[select.selectedIndex];
    const s = o.state, summary = r.summaries[row.horizon];
    const labels = ["backlog", "reviews", "running", "approvals", "remaining"];
    detail.replaceChildren(h("div", {},
      h("p", {}, `${s.repositories} repositories · ${s.people} observed contributors · ${s.shared} active across repositories. `,
        `Coverage: ${s.classes} event classes (${pairs(s.coverage)}). ${s.conflicts} conflicts and ${s.anomalies} inconsistent events.`),
      h("div", { class: "grid" }, h("article", {}, h("h3", {}, "At the origin"),
        h("p", {}, pairs(s.phases)), h("p", { class: "hint" },
          `Runner pools: ${s.resources} · Pending dependencies: ${s.dependencies} · Review links: ${s.collaboration}.`)),
      h("article", {}, h("h3", {}, "Outstanding work"),
        h("p", {}, `${s.composition.observed} observed items. Remaining time inferred for ${s.composition.inferred}, assumed for ${s.composition.assumed}.`),
        h("p", { class: "hint" }, `${s.composition.unavailable} unknown ages. Outstanding service: ${value(s.serviceSlots)} slots (90% range).`))),
      o.feedback ? h("p", {}, "Caution: this intervention could change the injected workload.") : null,
      row.missing.length || row.conflicts ? h("p", {}, `Missing evaluation coverage: ${row.missing.join(", ") || "None"}. `,
        `Conflicting receipts: ${row.conflicts}.`) : null,
      s.truth ? section("Reconstruction against hidden state", ["Measure", "Reconstructed", "Synthetic truth"],
        labels.map((key, i) => [["Open work", "In review", "Running", "Approvals", "Residual hours"][i], s[key], s.truth[key]])) : null,
      s.truth?.residualScore ? h("p", {}, `Running service CRPS: ${value(s.truth.residualScore.crps)}. `,
        `The actual residual ${s.truth.residualScore.coverage ? "fell inside" : "fell outside"} the 90% interval.`) : null,
      section("Continuation by day", ["Hour", "Delivered", "Conditional (90%)", "Generated (90%)", "Backlog", "Conditional backlog", "Generated backlog"],
        row.trajectory.map(t => [t.hour, t.actual, band(t.conditional, t.conditionalRange), band(t.generated, t.generatedRange),
          t.backlog, t.stock, t.generatedStock])),
      section("Behavioral fidelity", ["Measure", "Observed", "Conditional", "Generated", "Conditional CRPS"],
        entries(row.details).map(([k, m]) => [k, m.actual, m.conditional?.mean, m.generative?.mean, m.conditional?.crps])),
      h("p", {}, `Discrepancies: ${pairs(row.differences)}. `, `Throughput variance: ${pairs(row.variance)}.`),
      h("p", { class: "hint" }, "Lower CRPS and Brier scores are better. Brier measures the probability of at least three deliveries. ",
        "Coverage counts observations inside the central 90% prediction interval. Zero origins means no estimate."),
      section("Rolling prediction skill", ["Model", "Origins", "CRPS", "Brier", "90% coverage"],
        entries(summary.arms).map(([k, a]) => [`${k.length === 1 ? k + " · " : ""}${a.name}`, a.n, a.crps, a.brier, a.coverage])),
      section("Paired changes in throughput CRPS", ["Contrast", "Origins", "Difference", "95% block interval"],
        entries(summary.effects).map(([name, e]) => [name, e.n, e.estimate, e.interval])),
      h("p", { class: "hint" }, `Calibration helped only the cold start at ${summary.compensation} origins. `,
        "Negative differences favor the named change. Contrasts interact; do not add them. Too few origin blocks means no interval.")));
  }
  if (windows.length) { select.onchange = update; update(); }
  return h("div", {}, h("div", { class: "heading" }, h("h2", {}, "The Reconstructed Enterprise"),
    windows.length ? select : null), h("p", {}, `${source} · `, r.source === "public" ?
    "Opening cohort only. Receipt times are assumed. No enterprise-wide inference." :
    "Compare observed intake with generated intake. No future decisions enter the forecast."),
  section("Historical origins", ["Origin (h)", "Fit", "Unsupported horizons (h)", "Observed", "Conditional", "Generated"],
    r.origins.map(o => [o.origin, o.status, o.unsupported.join(", ") || "None", o.rows[0]?.actual,
      o.rows[0]?.predicted.D?.mean, o.rows[0]?.predicted.E?.mean])),
  h("p", { class: "hint" }, "Deliveries in the first supported window. An empty screen or exhausted proposal budget yields no calibrated prediction."),
  detail);
}

function report(r) {
  if (r?.version === 1 && r.kind === "reconstruction-aggregate") return continuationReport(r);
  if (r?.version === 1 && r.protocol === "review-gates-v1") return reviewReport(r);
  if (r?.version === 1 && r.protocol === "week-three-v1") return rolloutReport(r);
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

export function calibrationDashboard(main, status, download, hash = "calibration") {
  const output = h("div", {}, report(hash === "calibration-reconstruction" ? reconstruction :
    hash === "calibration-reviews" ? reviews : example));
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
  const show = (label, data, name) => h("button", { onclick() {
    input.value = "";
    output.replaceChildren(report(data));
    status.textContent = `Showing the ${data.source === "public" ? "public" : "synthetic"} ${name}.`;
  } }, label);
  main.append(h("h1", {}, "The Calibrated Enterprise"),
    h("p", {}, "Compare simulated review rules and runner capacity with withheld outcomes. ", h("a", { href: "#calibrated-enterprise" }, "Replay the runner example")),
    h("div", { class: "setup" }, h("p", {}, "Inspect a local ", h("code", {}, "--aggregate"), " report. Files stay in this tab."),
      h("div", { class: "actions" }, h("label", {}, "Open report ", input),
        show("Reconstruct enterprise", reconstruction, "continuation study"), show("Show GitHub cohort", github, "GitHub study"),
        show("Show PR reviews", reviews, "PR review study"),
        show("Show recovery study", recovery, "recovery study"), show("Show weekly rollout", rollout, "weekly rollout"),
        show("Restore example", example, "example"), download("Download example", "calibration.json", example)), status), output);
}
