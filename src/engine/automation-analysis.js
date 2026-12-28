import { bootstrap, frontier, mean, sum } from "./experiment-statistics.js";
import { fail } from "./util.js";

// Keep teams nested inside their enterprise. Do not bootstrap the flattened
// histogram: all those teams could be competing for the same last credit.
export function pairedTeams(state, base) {
  if (state.teamValues.length !== base.teamValues.length || !state.teamValues.length) fail("Unmatched teams");
  const changes = state.teamValues.map((v, i) => v - base.teamValues[i]).sort((a, b) => a - b);
  if (sum(changes) !== state.value - base.value) fail("Unbalanced team credit");
  return { beneficiaries: changes.filter(x => x > 0).length / changes.length,
    harmed: changes.filter(x => x < 0).length / changes.length,
    bottom: mean(changes.slice(0, Math.ceil(changes.length / 10))) };
}

export function automationReport(runs, reference) {
  const baseline = runs[reference], results = {};
  for (const [arm, rows] of Object.entries(runs)) {
    if (!rows.length || rows.length !== baseline.length || rows.some(({ seed, metrics }, i) =>
      seed !== baseline[i].seed || metrics.budget !== baseline[i].metrics.budget ||
      metrics.teams !== baseline[i].metrics.teams || metrics.hour !== baseline[i].metrics.hour))
      fail("Unmatched enterprise panel");
    const values = key => rows.map(r => r.metrics[key]);
    const deltas = key => values(key).map((x, i) => x - baseline[i].metrics[key]);
    const paired = {};
    for (const key of Object.keys(rows[0].metrics)) {
      if (!values(key).every(Number.isFinite) || !baseline.every(r => Number.isFinite(r.metrics[key]))) continue;
      const differences = deltas(key);
      paired[key] = { mean: mean(values(key)), delta: mean(differences),
        ci95: bootstrap(differences, "automation/enterprise") };
    }
    const accepted = sum(deltas("accepted"));
    const equalSpend = rows.flatMap((r, i) => r.metrics.credits === baseline[i].metrics.credits ?
      [r.metrics.value - baseline[i].metrics.value] : []);
    results[arm] = { paired, displacement: -paired.humanMerges.delta,
      creditsPerIncrementalAcceptance: accepted > 0 ? sum(deltas("credits")) / accepted : null,
      equalSpend: { n: equalSpend.length, delta: mean(equalSpend) } };
  }
  const pareto = frontier(Object.keys(results), arm => {
    const p = results[arm].paired;
    return [-p.value.mean, p.escaped.mean, p.credits.mean, p.runnerHours.mean, p.reviewHours.mean, -p.bottom.mean];
  });
  return { reference, results, pareto };
}
