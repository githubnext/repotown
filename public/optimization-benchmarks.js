import { fields } from "./engine/modules/playbooks/manifest.js";
import { fail } from "./engine/modules/util.js";
import { directorConfig } from "./gameplay-director.js";
import director from "./cracktro/studies/optimize-director.json" with { type: "json" };
import rollout from "./cracktro/studies/optimize-rollout.json" with { type: "json" };
import robust from "./cracktro/studies/robust.json" with { type: "json" };

// Expand the additive recipes before hashing/checkpointing so exports stand alone.
function extend(base, recipe) {
  const { scenarios, parameters, ...settings } = recipe;
  return { ...base, ...settings, inputs: { ...base.inputs, scenarios: { ...base.inputs.scenarios, ...scenarios } },
    parameters: Object.fromEntries(Object.entries(parameters).map(([key, value]) => {
      const { initial } = base.parameters[key];
      return [key, { distribution: "choice", initial, values: [initial, value] }];
    })), constraints: [], search: { algorithm: "grid", evaluations: 3, restarts: 1 } };
}

export const benchmarks = new Map(Object.entries({ director, rollout,
  "robust-director": extend(director, robust.director), "robust-rollout": extend(rollout, robust.rollout) }));
const defaults = directorConfig();
const tunable = ["rate", "low", "high", "peak", "dwell", "cooldown", "budget", "recoveryDays",
  ...["weights", "pressureWeights"].flatMap(key => Object.keys(defaults[key]).map(name => `${key}.${name}`))];

function pacing(parameters) {
  const result = {};
  for (const [name, value] of Object.entries(parameters)) {
    const [key, subkey] = name.split(".");
    if (subkey) (result[key] ??= {})[subkey] = value;
    else result[key] = value;
  }
  return result;
}

export function benchmarkGrader(run) {
  return async (parameters, cell, { grader, inputs }) => {
    const { population, scenario, populationSeed, environmentSeed: seed } = cell;
    if (!Object.hasOwn(inputs.scenarios, scenario)) fail(`Unknown scenario: ${scenario}`);
    const settings = inputs.scenarios[scenario];
    const arm = `${population}/${scenario}`;
    const model = name => new URL(`./cracktro/studies/${name}.js`, import.meta.url).href;
    if (grader === director.grader) {
      fields(parameters, tunable, "pacing");
      fields(settings, ["arrivals", "replyDay", "runnerSlots"], "scenario");
      const { runnerSlots, ...scenario } = settings;
      if (runnerSlots !== undefined && (!Number.isInteger(runnerSlots) || runnerSlots < 1 || runnerSlots > 8))
        fail("Invalid runner capacity");
      if (settings.arrivals !== undefined && (!Array.isArray(settings.arrivals) || settings.arrivals.length !== 14 ||
          settings.arrivals[0] !== 0 || settings.arrivals.some(n => !Number.isInteger(n) || n < 0 || n > 3)) ||
          settings.replyDay !== undefined && (!Number.isInteger(settings.replyDay) || settings.replyDay < 2 || settings.replyDay > 12))
        fail("Invalid director workload");
      const config = { profile: population, playerSeed: populationSeed, learning: true, director: "adaptive",
        experiment: JSON.stringify({ pacing: pacing(parameters), scenario, runnerSlots }) };
      const { state, position } = await run({ model: model("adaptive-players"), config, arm, seed, steps: 14 });
      if (position.step !== 14 || state.measurementVersion !== 2 || !state.workload ||
          state.offers && !(state.suitability >= 0 && state.suitability <= 1)) fail("Invalid director observation");
      return { ...state, suitableOffers: state.offers ? state.offers * state.suitability : 0 };
    }
    if (grader !== rollout.grader) fail(`Unknown grader: ${grader}`);
    if (!Object.hasOwn(inputs.populations, population)) fail(`Unknown build population: ${population}`);
    const workload = { ...inputs.base, ...settings, ...inputs.populations[population] };
    const config = { inputs: JSON.stringify(workload), policy: JSON.stringify(parameters), workloadSeed: populationSeed };
    const { state, position } = await run({ model: model("rollout"), config, arm, seed, steps: 1 });
    if (position.step !== 1) fail("Incomplete production trial");
    return JSON.parse(state.metrics);
  };
}
