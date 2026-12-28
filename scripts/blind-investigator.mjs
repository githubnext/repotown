import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { forecastDesign } from "../public/forecast/design.js";
import { scenarios } from "../public/forecast/engine.js";
import { mean } from "../src/engine/experiment-statistics.js";

// Compare only portfolios actually evaluated in every matched block. The
// optimizer may legitimately find no feasible member of this finite set.
export function economics(report, recall = .4, contained = .6) {
  for (const target of [recall, contained]) assert(Number.isFinite(target) && target >= 0 && target <= 1, "Invalid objective");
  const { spec } = report.identity;
  assert.equal(spec.study, "blind-investigator");
  const design = forecastDesign(spec);
  assert.equal(report.blocks.length, spec.sampling.blocks);
  const samples = report.blocks.map((block, i) => {
    assert.equal(block.index, i);
    const [expected] = scenarios(design, i);
    assert.equal(block.rows.length, 1);
    const [row] = block.rows;
    assert.deepEqual(row.seeds, expected.seeds);
    assert.deepEqual(row.arms.map(a => a.config), expected.arms.map(a => a.config));
    return row.arms;
  });
  const portfolios = samples[0].map(({ config }, i) => {
    const values = Object.keys(spec.outcomes).map(k => {
      const sample = samples.map(arms => arms[i].path[k][design.steps - 1]);
      assert(sample.every(Number.isFinite), `Missing terminal ${k}`);
      return [k, mean(sample)];
    });
    return { config, ...Object.fromEntries(values) };
  });
  const feasible = portfolios.filter(p => p.recall >= recall && p.contained >= contained);
  const slope = (x, outcome = "recall") => report.greeks.find(g => g.kind === "delta" && g.x === x && g.outcome === outcome).estimate;
  const price = slope("coverage", "telemetry");
  return { objectives: { recall, contained }, tested: portfolios.length, feasible: feasible.length,
    minimum: feasible.sort((a, b) => a.cost - b.cost)[0] ?? null,
    marginalRecall: { telemetryDollar: price > 0 ? slope("coverage") / price : null,
      retainedDay: slope("days"), instrumentedService: slope("services"), analystHour: slope("hours") },
    interactions: report.interactions.map(({ x, y, outcome, estimate, ci95 }) => ({ x, y, outcome, estimate, ci95 })) };
}

if (import.meta.main) {
  const [path, ...targets] = process.argv.slice(2);
  if (!path || targets.length > 2) throw new Error("Usage: blind-investigator.mjs forecast.json [minimumRecall [minimumContainment]]");
  console.log(JSON.stringify(economics(JSON.parse(readFileSync(path, "utf8")), ...targets.map(Number)), null, 2));
}
