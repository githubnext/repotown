import { resolveStudy, studyValue } from "../studies.js";
import { forecastDesign } from "./design.js";

export async function studyEvaluator(spec, run) {
  const { entry, runs, design } = await resolveStudy(spec.study);
  const trial = runs.find(r => r.arm === spec.arm);
  if (!trial) throw new Error(`Unknown study arm: ${spec.arm}`);
  const limit = entry.forecastSteps ?? design.steps;
  if (forecastDesign(spec).steps > limit) throw new Error(`Maximum study horizon: ${limit}`);
  async function evaluate({ config, steps, seeds }) {
    const result = await run({ ...trial, config: { ...trial.config, ...config }, seed: seeds.exogenous, steps, trajectory: true });
    if (result.position.step !== steps || result.states.length !== steps) throw new Error("Incomplete study trajectory");
    return result.states.map(state => {
      if (entry.measurementVersion && state.measurementVersion !== entry.measurementVersion)
        throw new Error(`Wrong measurement version for ${entry.id}`);
      return Object.fromEntries(Object.entries(state).map(([k, v]) => [k, studyValue(entry, v, k)]));
    });
  }
  return Object.assign(evaluate, { recipe: { template: entry.id, model: design.model, arm: spec.arm,
    config: trial.config, steps: design.steps, measurementVersion: entry.measurementVersion ?? null } });
}
