import { campaignSpace } from "./campaign.mjs";
import { digest } from "./data.mjs";
import { attainment, byAttainment, developmentTowns } from "./evolution.mjs";
import { compatible } from "./governance.mjs";
import { run } from "./lifecycle.mjs";
import { revision } from "./registry.mjs";
import { configuration, defaults } from "./train.mjs";

// Compare resolved scenarios and budgets, not catalog shorthand or seed identities.
function contract(design) {
  const { architectures: _widths, catalog: _catalog, seeds, challengeSeeds: _challenge, training, ...fixed } = design;
  const { base, grid: _ranges, ...budget } = training;
  const counts = Object.fromEntries(Object.entries(seeds).filter(([k, v]) => k !== "evolution" && Array.isArray(v))
    .map(([k, v]) => [k, v.length]));
  return digest({ fixed, budget, counts, authority: base?.authority ?? defaults.authority });
}

export async function climb(store, panel, trials, observer) {
  const source = revision(), d = panel.design;
  if (!trials.length || panel.entries.length !== 1 || d.kind !== "exploratory" || d.training.search !== "spsa" ||
      !compatible(panel, source)) throw new Error("Expected an unused exploratory SPSA panel and at least one trial");
  const cells = d.seeds.evolution.length * d.workloads.length * d.populations.length;
  if ((1 + trials.length) * cells > d.simulation.budget) throw new Error("Development panel budget exceeded");
  const recipes = new Set(), expected = contract(d);
  for (const trial of trials) {
    const design = trial.design;
    if (trial.id === panel.id || !compatible(trial, source) || contract(design) !== expected ||
        design.seeds.evolution.length !== trials[0].design.seeds.evolution.length)
      throw new Error("Campaigns must match the panel goal, environment, gates and budgets");
    if (trial.last("evaluate") || trial.last("qualify") || ["Retired", "Quarantined", "Requalify"].includes(trial.state))
      throw new Error("Use only unexposed development campaigns");
    const config = configuration(campaignSpace(design).fixed);
    config.preferences = Object.fromEntries(Object.entries(config.preferences).filter(([, level]) => level !== 0));
    const recipe = digest({ config, grid: design.training.grid });
    if (recipes.has(recipe)) throw new Error("Repeated campaign recipe");
    recipes.add(recipe);
  }
  observer.start(trials);
  const reference = developmentTowns(d), history = [];
  let leader = null, stalls = 0, towns = cells;
  for (const trial of trials) {
    const tuning = await run(store, trial, "tune", { progress: observer.progress(trial) });
    const failures = [...tuning.failures];
    let fitness = null;
    if (tuning.passed) {
      const runs = developmentTowns(d, tuning.winner.best.checkpoint.model);
      towns += runs.length;
      fitness = attainment(d, reference, runs);
      if (!fitness) failures.push("Incomplete or invalid panel observations");
      else if (fitness.missed) failures.push("Panel guardrail regression");
    }
    const improved = !failures.length && (!leader || byAttainment(fitness, leader.fitness) < 0);
    if (improved) leader = { experiment: trial.id, fitness };
    stalls = improved ? 0 : stalls + 1;
    history.push({ experiment: trial.id, selection: trial.last("tune").artifact, model: trial.model,
      validation: tuning.winner?.score ?? null, cost: tuning.cost, fitness, failures, improved, leader: leader?.experiment ?? null, stalls });
    observer.record(history.at(-1), tuning.winner?.fitness ?? null);
  }
  return { version: 1, panel: panel.id, towns, history, winner: leader?.experiment ?? null,
    goalsMet: leader?.fitness.met === d.primary.length, developmentOnly: true };
}
