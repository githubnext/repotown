import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { centralization } from "../../src/engine/centralization.js";
import { mean } from "../../src/engine/experiment-statistics.js";
import { calibrate } from "./calibration.mjs";
import { observeAutomation } from "./automation.mjs";

// A profile is one aligned enterprise window. Omit any series without
// complete coverage. Missing run history does not mean all runs passed.
export function ownershipTargets({ repositories = undefined, versions = [], upgradeLatency = [], repairHours = [], support = undefined }) {
  const result = {};
  if (repositories) {
    assert(repositories.length && new Set(repositories.map(r => r.repository)).size === repositories.length,
      "Expected distinct repository exports");
    const rows = repositories.map(r => observeAutomation(r).observed);
    if (repositories.every(r => Array.isArray(r.commits)))
      result.modifications = rows.flatMap(r => r.history).filter(e => e.action === "modify").length;
    const attempts = rows.flatMap(r => r.attempts).filter(r => ["success", "failure"].includes(r.conclusion));
    if (repositories.every(r => Array.isArray(r.runs)) && attempts.length)
      result.failureRate = mean(attempts.map(r => Number(r.conclusion === "failure")));
  }
  if (versions?.length) {
    for (const { current, latest } of versions)
      assert(Number.isSafeInteger(current) && current > 0 && Number.isSafeInteger(latest) && current <= latest);
    result.skewRate = mean(versions.map(v => Number(v.current < v.latest)));
    result.multiVersionLag = mean(versions.map(v => Number(v.latest - v.current >= 2)));
  }
  for (const [key, values] of Object.entries({ upgradeLatency, repairEffort: repairHours })) {
    if (!values?.length) continue;
    assert(values.every(n => Number.isFinite(n) && n >= 0), `Invalid ${key}`);
    result[key] = mean(values);
  }
  if (support != null) {
    assert(Number.isSafeInteger(support) && support >= 0, "Invalid support count");
    result.support = support;
  }
  assert(Object.keys(result).length, "No observed ownership targets");
  return result;
}

export function fitOwnership({ observations, settings, months, seeds, bounds, trials }) {
  const targets = ownershipTargets(observations);
  assert(Number.isInteger(months) && months >= 1 && months <= 36);
  assert(seeds.length && new Set(seeds).size === seeds.length);
  if (observations.repositories) assert.equal(observations.repositories.length, settings.repositories);
  const fit = calibrate({ bounds, trials, seed: "ownership", evaluate(parameters) {
    const simulations = seeds.map(seed => {
      const sim = centralization(seed, { ...settings, ...parameters });
      for (let i = 0; i < months; i++) sim.step();
      const row = sim.read(), versions = sim.inspect().graph.filter(a => a.version);
      return { ...row, failureRate: row.attempts ? row.jobFailures / row.attempts : null,
        skewRate: versions.length ? mean(versions.map(a => Number(a.version < a.latest))) : null,
        multiVersionLag: versions.length ? mean(versions.map(a => Number(a.latest - a.version >= 2))) : null };
    });
    return Object.fromEntries(Object.entries(targets).map(([key, observed]) => {
      const values = simulations.map(row => row[key]);
      // An unobservable conditional mean cannot match an observed one.
      const loss = values.some(n => n == null || n < 0) ? 1 :
        Math.abs(mean(values) - observed) / Math.max(1, observed, mean(values));
      return [key, loss];
    }));
  } });
  return { targets, fit, profile: { ...settings, ...fit.parameters } };
}

if (import.meta.main) console.log(JSON.stringify(fitOwnership(JSON.parse(readFileSync(process.argv[2], "utf8"))), null, 2));
