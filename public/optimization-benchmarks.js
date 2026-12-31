import { fields } from "./engine/modules/playbooks/manifest.js";
import { fail } from "./engine/modules/util.js";
import { directorConfig } from "./gameplay-director.js";
import { defineGame, goingViralDefinition } from "./engine/modules/gameplay-definition.js";
import director from "./cracktro/studies/optimize-director.json" with { type: "json" };
import rollout from "./cracktro/studies/optimize-rollout.json" with { type: "json" };
import observability from "./cracktro/studies/optimize-observability.json" with { type: "json" };
import change from "./cracktro/studies/optimize-change.json" with { type: "json" };
import automation from "./cracktro/studies/optimize-automation.json" with { type: "json" };
import viral from "./cracktro/studies/optimize-going-viral.json" with { type: "json" };
import centralization from "./cracktro/studies/optimize-centralization.json" with { type: "json" };
import deliberation from "./cracktro/studies/optimize-deliberation.json" with { type: "json" };
import testingAllocation from "./cracktro/studies/optimize-testing-allocation.json" with { type: "json" };
import robust from "./cracktro/studies/robust.json" with { type: "json" };
import online from "./cracktro/studies/online.json" with { type: "json" };

// Expand the additive recipes before hashing/checkpointing so exports stand alone.
function extend(base, recipe) {
  const { scenarios, parameters, ...settings } = recipe;
  return { ...base, ...settings, inputs: { ...base.inputs, scenarios: { ...base.inputs.scenarios, ...scenarios } },
    parameters: Object.fromEntries(Object.entries(parameters).map(([key, value]) => {
      const { initial } = base.parameters[key];
      return [key, { distribution: "choice", initial, values: [initial, value] }];
    })), constraints: [], search: { algorithm: "grid", evaluations: 3, restarts: 1 } };
}

const gameplay = { ...viral, inputs: { ...viral.inputs, scenarios: Object.fromEntries(
  Object.entries(viral.inputs.scenarios).map(([name, scenario]) => [name, { definition: goingViralDefinition, ...scenario }])) } };
export const benchmarks = new Map(Object.entries({ director, rollout, observability, change, deliberation, automation, centralization, "going-viral": gameplay,
  "testing-allocation": testingAllocation,
  "robust-director": extend(director, robust.director), "robust-rollout": extend(rollout, robust.rollout) }));
for (const [name, { scenarios, ...settings }] of Object.entries(online)) {
  const { robust: { reference }, inputs, ...base } = benchmarks.get(`robust-${name}`);
  benchmarks.set(`online-${name}`, { ...base, ...settings, maxTrials: 256,
    inputs: { ...inputs, scenarios: { ...inputs.scenarios, ...scenarios } },
    learning: { ...settings.learning, reference, global: name === "director" ? 3 : 1 } });
}
export async function replayCase({ spec, trials, vectors = undefined, history = undefined }, index, grade) {
  const row = trials[index];
  if (!row || !Number.isSafeInteger(index) || !row.id) throw new Error("Expected a non-default trial index");
  const baseline = trials.find(t => !t.id && t.split === row.split && t.replicate === row.replicate &&
    t.population === row.population && t.scenario === row.scenario);
  if (!baseline || baseline.populationSeed !== row.populationSeed || baseline.environmentSeed !== row.environmentSeed)
    throw new Error("Missing matched default");
  for (const { id, metrics, ...cell } of [baseline, row]) {
    const actual = await grade((vectors ?? history)[id].parameters, cell, spec);
    if (spec.learning && JSON.stringify(actual.policyTrace) !== JSON.stringify(metrics.policyTrace))
      throw new Error(`Trial ${index} diverged on policy trace for vector ${id}`);
    for (const { metric } of spec.objectives)
      if (actual[metric] !== metrics[metric]) throw new Error(`Trial ${index} diverged on ${metric} for vector ${id}`);
  }
  return [baseline, row];
}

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
    const policy = parameters.online && { ...parameters.online, seed: `${parameters.online.seed}:${seed}` };
    if (policy) parameters = parameters.settings;
    const model = name => new URL(`./cracktro/studies/${name}.js`, import.meta.url).href;
    if (grader === viral.grader) {
      fields(parameters, Object.keys(viral.parameters), "game pacing");
      fields(settings, ["growth", "developers", "definition"], "game scenario");
      if (!Object.hasOwn(inputs.populations, population)) fail(`Unknown player: ${population}`);
      fields(inputs.populations[population], ["policy"], "player");
      const definition = settings.definition ?? goingViralDefinition;
      const game = defineGame(JSON.parse(definition));
      const config = { gameVersion: game.version, definition, ...inputs.populations[population], ...settings, ...parameters };
      const { state, position } = await run({ model: model(grader), config, arm, seed, steps: game.pacing.weeks });
      if (position.step !== game.pacing.weeks || state.reachability < 0 || state.accountingViolations) fail("Invalid gameplay attempt");
      const { score: gamePoints, ...metrics } = state;
      return { ...metrics, gamePoints };
    }
    if (grader === centralization.grader || grader === "learning-dividend") {
      const learning = grader === "learning-dividend";
      fields(parameters, learning ? ["policy", "staff", "documentAfter", "trainAfter", "automateAfter", "validation",
        "refresh", "specialists", "automate", "improvement", "competing", "retireAfter", "trust"] :
        Object.keys(centralization.parameters), "ownership policy");
      if (!Object.hasOwn(inputs.populations, population)) fail(`Unknown enterprise: ${population}`);
      const config = { start: "migration", estimand: "native", populationSeed,
        ...(learning && { strategy: "CAO" }),
        ...inputs.populations[population], ...settings, ...parameters };
      const { state, position } = await run({ model: model(grader), config, arm, seed, steps: 12, batchSteps: 3 });
      if (position.step !== 12 || state.month !== 12) fail("Incomplete ownership trial");
      return state;
    }
    if (grader === automation.grader) {
      fields(parameters, Object.keys(automation.parameters), "campaign policy");
      if (!Object.hasOwn(inputs.populations, population)) fail(`Unknown enterprise: ${population}`);
      const config = { policy: "evidence", populationSeed, ...inputs.populations[population], ...settings, ...parameters };
      const { state, position } = await run({ model: model(grader), config, arm, seed, steps: 16, batchSteps: 4 });
      if (position.step !== 16 || state.merges + state.unfinished !== state.demand ||
          state.credits + state.reserved > state.budget) fail("Incomplete enterprise trial");
      return state;
    }
    if (grader === observability.grader) {
      fields(parameters, Object.keys(observability.parameters), "collection policy");
      fields(settings, ["scenario"], "incident");
      const config = { policy: "targeted", mode: "closed", ...settings, ...parameters };
      const { state, position } = await run({ model: model(grader), config, arm, seed, steps: 32 });
      if (position.step !== 32) fail("Incomplete observability trial");
      return state;
    }
    if (grader === change.grader || grader === deliberation.grader) {
      fields(parameters, grader === change.grader ? ["approach", "repayment"] : ["protocol"], "architecture policy");
      if (!Object.hasOwn(inputs.populations, population)) fail(`Unknown architecture: ${population}`);
      const config = { ...inputs.populations[population], ...settings, ...parameters };
      const { state, position } = await run({ model: model(grader), config, arm, seed, steps: 24, batchSteps: 1 });
      if (position.step !== 24 || state.months !== 24 || state.delivered + state.open !== state.demand)
        fail("Incomplete architecture trial");
      return Object.fromEntries(Object.entries(state).filter(([, v]) => Number.isFinite(v)));
    }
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
        experiment: JSON.stringify({ pacing: pacing(parameters), scenario, runnerSlots, online: policy }) };
      const { state, position } = await run({ model: model("adaptive-players"), config, arm, seed, steps: 14 });
      if (position.step !== 14 || state.measurementVersion !== 2 || !state.workload ||
          state.offers && !(state.suitability >= 0 && state.suitability <= 1)) fail("Invalid director observation");
      return { ...state, ...(policy && { policyTrace: JSON.parse(state.policyTrace) }),
        suitableOffers: state.offers ? state.offers * state.suitability : 0 };
    }
    if (grader === testingAllocation.grader) {
      fields(parameters, Object.keys(testingAllocation.parameters), "testing allocation policy");
      if (!Object.hasOwn(inputs.populations, population)) fail(`Unknown organization profile: ${population}`);
      const config = { ...inputs.populations[population], ...settings, ...parameters };
      const { state, position } = await run({ model: model(grader), config, arm, seed, steps: 18, batchSteps: 3 });
      if (position.step !== 18) fail("Incomplete testing allocation trial");
      return state;
    }
    if (grader !== rollout.grader) fail(`Unknown grader: ${grader}`);
    if (!Object.hasOwn(inputs.populations, population)) fail(`Unknown build population: ${population}`);
    const workload = { ...inputs.base, ...settings, ...inputs.populations[population] };
    const config = { inputs: JSON.stringify(workload), policy: JSON.stringify(parameters), workloadSeed: populationSeed,
      ...(policy && { online: JSON.stringify(policy) }) };
    const { state, position } = await run({ model: model("rollout"), config, arm, seed, steps: 1 });
    if (position.step !== 1) fail("Incomplete production trial");
    return JSON.parse(state.metrics);
  };
}
