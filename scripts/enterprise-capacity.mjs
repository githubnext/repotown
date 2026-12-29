import recipe from "../public/cracktro/studies/enterprise-capacity.json" with { type: "json" };
import { POLICIES, REGIMES } from "../public/cracktro/studies/enterprise-workload.js";
import { frontier, group, mean } from "../src/engine/experiment-statistics.js";
import { inference } from "../public/forecast/statistics.js";
import { runTrials } from "./study.mjs";

// Paired enterprise panel: every policy sees the same seeded offers and disturbances within a regime.
const url = new URL("../public/cracktro/studies/enterprise-capacity.json", import.meta.url);
const seeds = [151, 152, 153, 154, 155, 156];
const jobs = Number(process.env.JOBS ?? 2);
const harm = .1;
const panels = {}, paired = {};
const policies = { ...POLICIES, expanded: { capacity: 16 } };
for (const regime of Object.keys(REGIMES)) {
  const arms = Object.fromEntries(Object.entries(policies).map(([name, config]) => [name,
    { regime, ...config, ...(name === "expanded" ? { capacity: 2 * (REGIMES[regime].capacity ?? 8) } : {}) }]));
  const rows = await runTrials({ ...recipe, seeds, arms }, url, jobs);
  const runs = group(rows, row => row.arm, trials => trials.sort((a, b) => a.seed - b.seed).map(r => ({
    ...r.state, organizations: JSON.parse(r.state.organizations) })));
  const metrics = Object.keys(rows[0].state).filter(k => typeof rows[0].state[k] === "number");
  const means = Object.fromEntries(Object.entries(runs).map(([arm, trials]) => [arm, Object.fromEntries(
    metrics.map(k => [k, mean(trials.map(r => r[k]))]))]));
  const orgs = Object.fromEntries(Object.entries(runs).map(([arm, trials]) => [arm, Object.fromEntries(
    trials[0].organizations.map(o => [o.id, ["ratio", "billed", "charged", "wait", "interference", "gpuWait"].reduce(
      (acc, k) => ({ ...acc, [k]: mean(trials.map(t => t.organizations.find(x => x.id === o.id)[k])) }), {})]))]));
  const differences = Object.fromEntries(Object.keys(arms).filter(a => a !== "shared").map(arm => [arm,
    Object.fromEntries(metrics.map(k => [k, inference(runs[arm].map((r, i) => r[k] - runs.shared[i][k]))]))]));
  // Policies that raise enterprise value while some organization loses ratio relative to shared.
  const disproportionate = Object.keys(arms).filter(a => a !== "shared").flatMap(arm => {
    const gain = differences[arm].value.estimate;
    const losers = Object.entries(orgs[arm]).filter(([id, o]) => o.ratio < orgs.shared[id].ratio - harm)
      .map(([id, o]) => ({ id, loss: orgs.shared[id].ratio - o.ratio }));
    return gain > 0 && losers.length ? [{ arm, gain, losers }] : [];
  });
  const pareto = frontier(Object.keys(arms), arm => {
    const r = means[arm];
    return [r.costPerAccepted, -r.value, -r.worst, r.criticalMisses];
  });
  panels[regime] = { config: REGIMES[regime], means, organizations: orgs, differences, disproportionate, pareto };
  paired[regime] = runs;
}

const d = (regime, arm, k) => panels[regime].differences[arm][k];
const m = (regime, arm, k) => panels[regime].means[arm][k];
const across = (a, b, arm, k) => inference(paired[a][arm].map((r, i) => r[k] - paired[b][arm][i][k]));
const supported = (ci, sign) => ci ? (sign > 0 ? ci[0] > 0 : ci[1] < 0) ? "supported" :
  (sign > 0 ? ci[1] < 0 : ci[0] > 0) ? "contradicted" : "inconclusive" : "inconclusive";
const hypotheses = {
  sharedMultiplexing: { claim: "Shared infrastructure improves utilization but increases cross-organization interference.",
    utilization: d("steady", "dedicated", "utilization"), interference: d("steady", "dedicated", "interference"),
    verdict: supported(d("steady", "dedicated", "utilization").ci95, -1) === "supported" &&
      supported(d("steady", "dedicated", "interference").ci95, -1) === "supported" ? "supported" : "inconclusive" },
  dedicatedProtection: { claim: "Dedicated capacity protects critical workloads at higher infrastructure cost.",
    criticalMisses: d("adoption", "dedicated", "criticalMisses"), infrastructure: d("adoption", "dedicated", "infrastructure"),
    reservedMisses: d("adoption", "reserved", "criticalMisses"),
    verdict: supported(d("adoption", "dedicated", "criticalMisses").ci95, -1) === "supported" &&
      supported(d("adoption", "dedicated", "infrastructure").ci95, 1) === "supported" ? "supported" : "inconclusive" },
  correlatedSchedules: { claim: "Correlated AW schedules undermine statistical multiplexing.",
    p95: across("correlated", "steady", "shared", "p95"), misses: across("correlated", "steady", "shared", "misses"),
    verdict: supported(across("correlated", "steady", "shared", "p95").ci95, 1) },
  historicalBudgets: { claim: "Budget allocation based on historical usage disadvantages growing teams.",
    growthRatio: inference(paired.adoption["budget-historical"].map((r, i) =>
      r.growthRatio - paired.adoption["budget-equal"][i].growthRatio)),
    verdict: supported(inference(paired.adoption["budget-historical"].map((r, i) =>
      r.growthRatio - paired.adoption["budget-equal"][i].growthRatio)).ci95, -1) },
  specializedBottleneck: { claim: "Specialized runner pools become enterprise-wide bottlenecks.",
    gpuWait: across("scarce", "steady", "shared", "gpuWait"), gpuStarved: m("scarce", "shared", "gpuStarved"),
    criticalMisses: across("scarce", "steady", "shared", "criticalMisses"),
    verdict: supported(across("scarce", "steady", "shared", "gpuWait").ci95, 1) },
  chargeback: { claim: "Chargeback changes workflow-author and administrator behavior.",
    authorChanges: d("adoption", "chargeback", "authorChanges"), utilization: d("adoption", "chargeback", "utilization"),
    cost: d("adoption", "chargeback", "cost"), rework: d("adoption", "chargeback", "rework"),
    note: "Author responses are an assumed elasticity; administrator responses are not modelled.",
    verdict: supported(d("adoption", "chargeback", "authorChanges").ci95, 1) },
  reviewMigration: { claim: "Enterprise-wide AW adoption migrates bottlenecks from infrastructure toward human review.",
    expansionValue: d("review", "expanded", "value"), expansionReviewQueue: d("review", "expanded", "reviewQueue"),
    steadyExpansionValue: d("steady", "expanded", "value"),
    reviewQueue: { steady: m("steady", "shared", "reviewQueue"), review: m("review", "shared", "reviewQueue") },
    verdict: supported(inference(paired.review.expanded.map((r, i) => (r.value - paired.review.shared[i].value) /
      Math.max(1, paired.review.shared[i].value) - (paired.steady.expanded[i].value - paired.steady.shared[i].value) /
      Math.max(1, paired.steady.shared[i].value))).ci95, -1) },
};
for (const regime of Object.values(panels)) for (const arm of Object.keys(regime.differences))
  for (const k of Object.keys(regime.differences[arm])) {
    const x = regime.differences[arm][k];
    if (!["value", "cost", "costPerAccepted", "utilization", "p95", "criticalMisses", "worst", "growthRatio",
      "interference", "budgetExhausted", "gpuWait", "reviewQueue", "rework", "infrastructure", "authorChanges", "misses"].includes(k))
      delete regime.differences[arm][k];
    else regime.differences[arm][k] = { estimate: x.estimate, ci95: x.ci95 };
  }
console.log(JSON.stringify({ recipe: "enterprise-capacity", seeds, harmThreshold: harm, hypotheses, panels }));
