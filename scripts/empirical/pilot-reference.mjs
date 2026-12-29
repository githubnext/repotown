// Potential-outcome fixtures. No imports, runtime replay, fitted parameters or
// access to predictions. Queue service is limited by the slowest station.
export const scenarios = ["benefit", "harm", "negligible", "heterogeneous", "delayed", "maintenance",
  "bottleneck", "spillover", "partial", "concurrent", "confounded", "pretrend", "carryover"];

export function referenceUnits(count, width, scenario, metrics, baseline) {
  return Array.from({ length: count * width }, (_, i) => {
    const b = Math.floor(i / width);
    const id = `cluster-${i}`;
    const levels = { product: 24 + b % 4, effort: 4, arrivals: 2, reviews: 7, lead: 12, throughput: 28,
      value: 240, security: 2, rework: 3, failed: 1, debtMinutes: 50, interruptions: 4, workload: 18,
      runnerHours: 16, credits: 20, automated: 8 };
    const before = Object.fromEntries(metrics.map(k => [k, Array.from({ length: baseline }, (_, t) =>
      levels[k] + (k === "product" ? t * (scenario === "pretrend" && i % width === 0 ? 4 : 1) : 0))]));
    return { id, block: `group-${b}`, stratum: b % 2 ? "busy" : "steady", before,
      reviewers: [id], runners: [scenario === "spillover" ? `pool-${b}` : id], dependencies: [], communication: [] };
  });
}

function stations(capacity, scenario, stratum, lag, dose) {
  const acceleration = scenario === "delayed" && lag < 2 ? 0 : 6 * dose;
  const upkeep = scenario === "maintenance" && lag >= 2 ? 9 * dose : dose;
  const demand = capacity + (scenario === "negligible" ? 0 : 8);
  const implementation = capacity + acceleration;
  const reviewers = capacity + (scenario === "bottleneck" ? 1 - 4 * dose : 8);
  const runners = capacity + 4 - (scenario === "harm" || scenario === "heterogeneous" && stratum === "busy" ? 8 * dose : 0);
  const product = Math.min(demand, implementation, reviewers, runners, capacity + 5 - upkeep);
  return { product, upkeep, automated: acceleration, reviews: implementation - product };
}

export function referenceOutcomes(s, assignment, scenario, seed, generator = "constant") {
  if (!scenarios.includes(scenario) || !["constant", "queues"].includes(generator)) throw Error("Unknown reference");
  // The fixture covers manual delivery and two routing policies only. A
  // second required approval limits automation to a quarter of eligible work.
  const policies = [s.control, ...s.alternatives];
  if (s.model !== "portfolio" || s.control.routing !== 0 || s.control.approvals !== 1 ||
      policies.some(p => p.policy !== "current") ||
      s.alternatives.some(p => p.routing !== 1 || ![1, 2].includes(p.approvals)))
    throw Error("Unsupported reference policy");
  let state = seed;
  const random = () => (state = state * 48271 % 2147483647) / 2147483647;
  const flags = { concurrent: ["staffing change at onset"], confounded: ["selection by expected backlog"],
    carryover: ["residual queue after washout"] }[scenario] ?? [];
  const links = scenario === "spillover" ? assignment.flatMap(a => {
    const peer = assignment.find(b => b.block === a.block && b.id !== a.id && b.sequence.some(Boolean));
    return peer && a.sequence.some(v => !v) ? [{ from: peer.id, to: a.id, channel: "runners" }] : [];
  }) : [];
  const truth = [];
  const rows = assignment.map(({ id, sequence, block, stratum }) => {
    const { before } = s.units.find(u => u.id === id);
    const adoption = [], values = Object.fromEntries(Object.keys(before).map(k => [k, []]));
    let lag = -1, shock = 0;
    for (const [t, arm] of sequence.entries()) {
      lag = arm ? lag + 1 : -1;
      const dose = arm ? scenario === "partial" ? Number(Number(block.split("-").at(-1)) % 2 === 0) : 1 : 0;
      adoption.push(dose);
      const effect = { benefit: 4, harm: -4, negligible: 0, heterogeneous: stratum === "busy" ? -2 : 6,
        delayed: lag < 2 ? 0 : 5, maintenance: lag < 2 ? 3 : -5, bottleneck: -3,
        spillover: 2, partial: 4, concurrent: 1, confounded: -1, pretrend: 0, carryover: 2 }[scenario];
      const capacity = before.product.at(-1) + t + 1;
      const doubleReview = policies[arm].approvals === 2;
      const service = stations(capacity, scenario, stratum, lag, dose * (doubleReview ? .25 : 1));
      const delta = generator === "queues" ? service.product - capacity : dose * (doubleReview ? 1 : effect);
      if (arm && assignment.some(a => a.block === block && !a.sequence[t]) &&
          (s.design !== "switchback" || t >= s.washout &&
            (t < Math.floor(s.post / 2) || t >= Math.floor(s.post / 2) + s.washout)))
        truth.push({ id, block, t, stratum, arm, delta });
      const contamination = scenario === "spillover" && !arm ? -3 :
        (scenario === "concurrent" || scenario === "confounded") && arm ? 6 :
          scenario === "carryover" && !arm && sequence[t - 1] ? 4 : 0;
      if (generator === "queues") shock = .65 * shock + random() - .5;
      const product = delta + contamination + shock;
      const changes = { product: t + 1 + product, value: 10 * product, throughput: product, lead: -delta,
        automated: service.automated, reviews: service.reviews,
        effort: service.upkeep, credits: dose * 3,
        runnerHours: dose * 2, interruptions: dose, workload: 2 * dose, debtMinutes: -dose * 5,
        failed: -dose, security: dose, rework: -dose };
      for (const k of Object.keys(before)) values[k].push(before[k].at(-1) + (changes[k] ?? 0));
    }
    return { id, adoption, values };
  });
  return { rows, flags, links, truth };
}
