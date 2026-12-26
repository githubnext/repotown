import { mean, sum } from "./engine/modules/experiment-statistics.js";
import { algorithms } from "./engine/modules/online-policy.js";
import { fields, whole } from "./engine/modules/playbooks/manifest.js";
import { fail, oneOf } from "./engine/modules/util.js";
import { risk } from "./optimization-robust.js";
import { searchCandidates } from "./optimization-search.js";

export function validateLearning({ learning, robust, search, grader, inputs }) {
  fields(learning, ["algorithm", "budget", "window", "shift", "reference", "global"], "learning");
  oneOf(learning.algorithm, algorithms, "algorithm");
  whole(learning.window, 1, 256, "window");
  whole(learning.budget, 0, 13, "budget");
  whole(learning.shift, 2, 11, "first shifted decision");
  for (const key of ["reference", "global"]) whole(learning[key], 1, search.evaluations, key);
  oneOf(grader, ["adaptive-director", "progressive-deployment"], "online grader");
  if (robust || search.algorithm !== "grid" || search.evaluations > 16 ||
      grader === "progressive-deployment" && (inputs.base.steps !== 192 ||
        [...Object.values(inputs.scenarios), ...Object.values(inputs.populations)].some(s =>
          s.steps !== undefined && s.steps !== 192))) fail("Expected a fixed online benchmark grid and horizon");
}

// Evaluate proxy rewards only on shared observation support. The oracle is
// the best complete fixed trajectory in hindsight, not a per-step splice.
export function diagnostics(trace, controls, shift) {
  const shared = trace.map((row, i) => Number.isFinite(row.reward) &&
    controls.every(c => Number.isFinite(c[i]?.reward)));
  const total = rows => sum(rows.filter((_, i) => shared[i]).map(r => r.reward));
  const post = trace.slice(shift - 1);
  const lag = post.findIndex((r, i) => r.reward >= controls[0][shift - 1 + i]?.reward &&
    post[i + 1]?.reward >= controls[0][shift + i]?.reward);
  const low = post.findIndex(r => r.reward < .4);
  const recovery = low < 0 ? -1 : post.findIndex((r, i) => i > low && r.reward >= .4);
  return {
    regret: shared.some(Boolean) ? Math.max(...controls.map(total)) - total(trace) : null,
    matched: shared.filter(Boolean).length,
    adaptation: lag < 0 ? null : lag + 2,
    efficiency: mean(trace.slice(0, 4).flatMap(r => r.update ? [r.reward] : [])),
    stability: mean(trace.slice(1).map((r, i) => Number(r.action === trace[i].action))),
    recovery: recovery < 0 ? null : recovery - low, distressed: low >= 0,
    explorations: trace.filter(r => r.explored).length,
  };
}

export async function learn(identity, space, cells, measure, trials, compare) {
  const { spec } = identity;
  const { reference, global, shift, ...config } = spec.learning;
  const { history } = await searchCandidates(spec, space, { id: 0, parameters: space.baseline, score: 0 },
    (parameters, { id }) => ({ id, parameters, score: 0 }));
  if (!history[reference] || !history[global]) fail("Missing frozen comparator");
  const options = { ...config, seed: spec.seeds.search };
  const vectors = [];
  function add(name, settings, extra) {
    const id = vectors.length;
    vectors.push({ id, name, parameters: { settings, online: { ...options, ...extra } } });
    return id;
  }
  const fixed = (name, index) => add(name, history[index].parameters, { control: `fixed-${index}`, frozen: true });
  fixed("Default", 0);
  fixed("Static", reference);
  if (global !== reference) fixed("Robust", global);
  else vectors[1].name = "Static = robust";
  const training = add("Training", space.baseline, {});
  const run = (split, id) => measure(split, vectors[id].parameters, id);
  await run("development", 0);
  const trained = await run("development", training);
  // Pool independent training traces in recipe order, never worker completion order.
  const prior = trained.flatMap(r => r.policyTrace).filter(d => d.update?.learned)
    .sort((a, b) => a.update.at - b.update.at)
    .map(({ action, context, reward }) => ({ action, context, reward })).slice(-config.window);
  if (!prior.length) fail("No training feedback");
  const frozen = add("Frozen", space.baseline, { prior, frozen: true });
  const online = add("Online", space.baseline, { prior, frozen: false });
  const panels = {};
  for (const split of ["validation", "heldOut"]) {
    const rows = [], panel = panels[split] = [];
    const evaluation = vectors.filter(v => v.id !== training);
    for (const { id } of evaluation) rows[id] = await run(split, id);
    for (const { id, name } of evaluation) {
      const measures = rows[id].map((r, i) =>
        diagnostics(r.policyTrace, rows.slice(0, training).map(c => c[i].policyTrace), shift));
      const downside = risk(rows[id].map((r, i) => ({ weight: 1, stratum: cells[split][i].scenario,
        delta: r.score - rows[0][i].score })), { tail: .25, tolerance: 0 });
      const grades = Object.fromEntries(Object.keys(measures[0]).map(k =>
        [k, mean(measures.flatMap(row => row[k] === null ? [] : [Number(row[k])]))]));
      grades.recovered = measures.filter(m => m.recovery !== null).length;
      grades.adapted = measures.filter(m => m.adaptation !== null).length;
      const comparison = compare(spec, cells[split], rows[0], rows[id]);
      panel.push({ id, name, comparison, grades, downside });
    }
    for (const entry of panel) {
      entry.vsOnline = compare(spec, cells[split], rows[entry.id], rows[online]).metrics.score;
    }
  }
  const generalization = panels.heldOut.map((p, i) => ({ name: p.name,
    gap: p.comparison.metrics.score.delta - panels.validation[i].comparison.metrics.score.delta }));
  return { ...identity, vectors, trials, proposal: { status: "review only", frozen, online, panels, generalization } };
}
