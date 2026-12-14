import { datasetCard, modelCard } from "./cards.mjs";
import { group, mean } from "./statistics.mjs";

// Export only bounded, aggregate research results. No weights, raw decisions or local paths go to a viewer.
export function dashboardReport(store, study) {
  const rows = [], artifacts = {}, panels = new Map();
  const limit = panel => panel === "correlations" ? 999 : 499;
  function add(panel, label, value, detail = "", low = null, high = null, step = null) {
    const count = (panels.get(panel) ?? 0) + 1;
    panels.set(panel, count);
    if (count <= limit(panel)) rows.push({ panel, label, value: value ?? null, detail, low, high, step });
  }
  const read = op => study.last(op) ? study.load(op) : null;
  const quality = read("validate"), analysis = read("analyze"), split = read("split"), learning = read("learning-curve");
  const training = read("train"), tuning = read("tune"), best = tuning?.winner?.best?.checkpoint ?? training;
  const simulation = read("simulate"), stress = read("stress-test"), benchmark = read("benchmark"), drift = read("drift");
  for (const entry of study.entries) {
    const value = store.get(entry.artifact);
    add("progress", `${entry.phase}: ${entry.operation}`, entry.sequence, value.failure ?? value.error ??
      (value.failures?.length ? `${entry.state}: ${value.failures.join("; ")}` : entry.state));
    if (entry.timing) for (const t of store.get(entry.timing).timings) {
      if (t.backend) add("performance", `${t.name}: ${t.backend}`, t.durationMs, `${t.count} vectors; batch ${t.batch ?? "native"}; ms`);
      if (t.inferenceMs) add("performance", "Shadow latency", t.inferenceMs.p95, "p95 ms per decision");
    }
  }
  if (quality) {
    for (const key of ["decisions", "candidates", "unresolved"]) add("quality", key, quality[key]);
    for (const issue of [...quality.errors ?? [], ...quality.warnings ?? []])
      add("quality", issue.code, issue.count ?? issue.rate, issue.at ?? issue.name ?? issue.role ?? issue.family ?? issue.action ?? "");
    if (split) artifacts.dataset = datasetCard(study);
  }
  for (const [axis, levels] of Object.entries(read("coverage")?.matrix ?? {}))
    for (const [level, v] of Object.entries(levels)) add("coverage", axis, v.count, `${level}; weighted ${v.weighted}`);
  for (const gap of read("coverage")?.gaps ?? []) add("gaps", gap.axis, gap.count, gap.value);
  for (const [axis, levels] of Object.entries(analysis?.conditional ?? {}))
    for (const [level, group] of Object.entries(levels)) add("groups", `${axis}: ${level}`, group.actions.count,
      `${group.unresolved} unresolved; ${JSON.stringify(group.actions.frequencies)}`);
  for (const [name, stats] of Object.entries(analysis?.features ?? {})) {
    add("distributions", name, stats.median, `${stats.count} observed; ${stats.missing} missing`, stats.q1, stats.q3);
    stats.histogram.counts.forEach((count, i) => add("histograms", name, count, i < stats.histogram.edges.length ?
      `Bin ${i + 1}, up to ${stats.histogram.edges[i]}` : `Bin ${i + 1}, upper tail`, null, null, i + 1));
  }
  for (const c of analysis?.correlations?.toSorted((a, b) => Number(b.suspicious) - Number(a.suspicious)) ?? []) add("correlations", `${c.x} / ${c.y}`, c.r,
    `${c.suspicious ? "Check redundancy. " : ""}Rank: ${c.rho ?? "undefined"}`);
  if (best?.model) artifacts.model = modelCard(study, best, study.state, !!study.model);
  for (const h of best?.history ?? []) {
    add("loss", `Epoch ${h.epoch}`, h.trainingLoss, "Training", null, null, h.epoch);
    add("loss", `Epoch ${h.epoch}`, h.validationLoss, "Validation", null, null, h.epoch);
    add("optimization", `Epoch ${h.epoch}`, h.gap, `Gap; ${h.deadReLU.join("/") || 0} dead units`, h.gradients.min, h.gradients.max);
  }
  for (const p of learning?.curves ?? []) add("curves", `${p.hidden.join(" x ") || "linear"} / ${p.seed}`, p.score,
    p.error ?? `${p.fraction * 100}%; ${p.samples} decisions`, null, null, p.fraction * 100);
  const curves = group(learning?.curves ?? [], p => p.hidden.join(" x ") || "linear", rows => group(rows, p => p.fraction, points =>
    mean(points.map(p => p.score).filter(Number.isFinite))));
  for (const [name, points] of Object.entries(curves).slice(0, 64))
    for (const [fraction, score] of Object.entries(points)) add("capacity", name, score, "Seed mean", null, null, Number(fraction) * 100);
  for (const a of tuning?.attempts ?? []) add("search", `Trial ${a.i}, round ${a.round}`, a.score, a.error ?? `${a.seed}; ${JSON.stringify(a.params)}`);
  for (const [name, m] of Object.entries(read("baselines")?.metrics ?? {})) add("baselines", name, m.alternatives.top1, "Validation agreement with alternatives");
  for (const r of simulation?.comparisons ?? []) add("intervals", `${r.baselinePolicy}: ${r.metric}`, r.delta,
    `${r.n} blocks; ${r.pass ? "passed" : "not passed"}`, r.interval?.[0], r.interval?.[1]);
  for (const [name, metrics] of Object.entries(simulation?.scores ?? {}))
    for (const [key, value] of Object.entries(metrics)) add("frontier", name, value, `${key}; ${simulation.frontier.includes(name) ? "frontier" : "not on frontier"}`);
  for (const row of stress?.cases ?? []) add("stress", row.family, row.perturbations.change.max,
    `Peak sensitivity; ${row.exposed} decisions in scope; ${row.metrics.outstanding} outstanding`);
  for (const r of benchmark?.records ?? []) add("equivalence", `${r.name} ${r.precision} / ${r.batch}`, r.maxAbsolute,
    `Final arbitration disagreement ${r.arbitrationRate} (raw ${r.raw?.arbitrationRate}); CPU fallback ${r.fallbackRate}; ` +
    `${r.passed ? "passed" : "not passed"}`);
  const shadow = read("shadow");
  if (shadow) for (const field of ["count", "disagreement", "contentionChanges", "saturation", "bytes"])
    add("shadow", field, shadow[field], "No decision authority");
  for (const [i, w] of (drift?.results ?? []).entries()) for (const [key, change] of Object.entries(w.changes))
    add("drift", `${i + 1}: ${key}`, change.js, !change.sufficient ? "Too few samples" : change.interventionAssociated ?
      "Intervention-associated shift" : change.exceeds ? `Shift for ${change.consecutive} windows` : "Within threshold");
  for (const g of read("ablate")?.ablation ?? []) add("ablation", g.name, g.improvement, `${g.parameters} parameters without group`);
  for (const f of read("ablate")?.importance ?? []) add("importance", f.name, f.permutationLoss, `Peak local change ${f.local.max ?? "undefined"}`);
  for (const [panel, n] of panels) if (n > limit(panel)) rows.push({ panel: "progress", label: `Additional ${panel} rows in registry`, value: n - limit(panel),
    detail: "Display limit", low: null, high: null, step: null });
  if (study.last("qualify")) artifacts.qualification = read("qualify");
  artifacts.history = study.entries.map(({ sequence, phase, operation, state, artifact }) => ({ sequence, phase, operation, state, artifact }));
  return { version: 1, experiment: study.id, state: study.state, model: study.model, artifacts, rows };
}
