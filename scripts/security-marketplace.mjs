import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { bootstrap, group, mean } from "../src/engine/experiment-statistics.js";
import { dashboard, resolveStudy } from "../public/studies.js";
import recipe from "../public/cracktro/studies/security-marketplace.json" with { type: "json" };

export async function summarize(rows) {
  const study = await resolveStudy("security-marketplace");
  assert.equal(rows.length, study.runs.length, "Wrong panel size");
  const byKey = new Map(rows.map(row => [`${row.arm}:${row.seed}`, row]));
  const ordered = study.runs.map(({ arm, seed, config, steps }) => {
    const row = byKey.get(`${arm}:${seed}`);
    assert(row && row.position.step === steps && row.state.day === steps && isDeepStrictEqual(row.config, config),
      `Missing or mismatched ${arm} / ${seed}`);
    return row;
  });
  dashboard(study, ordered);
  const panels = group(ordered, row => row.arm, rows => rows);
  const measures = ["reports", "peakPending", "pending", "verified", "unseen", "customerDays", "exposure",
    "upstreamEffort", "upstreamUnseen", "sponsorBenefit", "freeRiderBenefit", "backlog", "spent", "cost"];
  const observations = Object.fromEntries(Object.entries(panels).map(([arm, group]) => [arm,
    Object.fromEntries(measures.map(k => [k, group.map(row => row.state[k])]))]));
  const pairs = Object.keys(panels).filter(a => a !== recipe.reference).map(arm => [arm, recipe.reference]);
  pairs.push(["Shared", "Hybrid"], ["Double", "Fixed"]);
  const effects = pairs.map(([arm, reference]) => {
    const metrics = Object.fromEntries(["customerDays", "verified", "reports", "cost"].map(key => {
      const differences = observations[arm][key].map((x, i) => x - observations[reference][key][i]);
      return [key, { delta: mean(differences), ci95: bootstrap(differences, 7129, 2000) }];
    }));
    return { arm, reference, metrics };
  });
  return { id: recipe.id, days: recipe.steps, seeds: recipe.seeds, observations, effects };
}

if (import.meta.main) {
  const rows = readFileSync(0, "utf8").trim().split("\n").map(line => JSON.parse(line));
  console.log(JSON.stringify(await summarize(rows), null, 2).replace(/\[\n(?: +[-\d.e]+,?\n)+ +\]/g,
    series => series.replace(/\s/g, "")));
}
