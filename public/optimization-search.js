import { frontier } from "./engine/modules/experiment-statistics.js";
import { fields, whole } from "./engine/modules/playbooks/manifest.js";
import { clamp, fail, oneOf, random } from "./engine/modules/util.js";

const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const index = (values, value) => values.findIndex(v => equal(v, value));
export const algorithms = ["grid", "random", "sensitivity", "coordinate", "hill", "pareto"];

function dimension(p, name) {
  const { distribution, initial, values, weights, min, max, levels = 3 } = p;
  oneOf(distribution, ["choice", "uniform", "logUniform"], name);
  if (distribution === "choice") {
    fields(p, ["distribution", "initial", "values", "weights"], name);
    if (!Array.isArray(values) || !values.length || index(values, initial) < 0 ||
        new Set(values.map(v => JSON.stringify(v))).size !== values.length) fail(`Invalid choices for ${name}`);
    const mass = weights ?? values.map(() => 1);
    if (!Array.isArray(mass) || mass.length !== values.length ||
        !mass.every(w => Number.isFinite(w) && w > 0)) fail(`Invalid weights for ${name}`);
    const total = mass.reduce((a, b) => a + b);
    if (!Number.isFinite(total)) fail(`Invalid mass for ${name}`);
    return { name, initial, grid: values, sample(rng) {
      let draw = rng() * total;
      for (let i = 0; i < values.length; i++) if ((draw -= mass[i]) < 0) return values[i];
      return values.at(-1);
    }, move(value, sign) {
      return values[clamp(index(values, value) + sign, 0, values.length - 1)];
    } };
  }
  fields(p, ["distribution", "initial", "min", "max", "levels"], name);
  const log = distribution === "logUniform";
  if (![min, max, initial, max - min].every(Number.isFinite) || min >= max ||
      initial < min || initial > max || log && min <= 0) fail(`Invalid range for ${name}`);
  whole(levels, 2, 1000, "levels");
  const lo = log ? Math.log(min) : min, span = (log ? Math.log(max) : max) - lo;
  // Math.exp/log may differ by an ulp between the browser and Node.
  const at = x => x <= 0 ? min : x >= 1 ? max :
    clamp(log ? Number(Math.exp(lo + x * span).toPrecision(12)) : min + x * span, min, max);
  return { name, initial, grid: Array.from({ length: levels }, (_, i) => at(i / (levels - 1))),
    sample: rng => at(rng()), move: (value, sign, step) => at(((log ? Math.log(value) : value) - lo) / span + sign * step) };
}

export function searchSpace({ parameters, constraints, search }) {
  const axes = Object.entries(parameters).map(([name, p]) => dimension(p, name));
  whole(axes.length, 1, 64, "parameter count");
  const baseline = Object.fromEntries(axes.map(p => [p.name, p.initial]));
  if (!Array.isArray(constraints)) fail("Expected constraints");
  for (const rule of constraints) {
    fields(rule, ["left", "op", "right", "when"], "constraint");
    oneOf(rule.op, ["<", "<=", "=", "!="], "constraint");
    if (rule.when !== undefined) {
      fields(rule.when, ["name", "value"], "when");
      if (!Object.hasOwn(rule.when, "value")) fail("Missing condition value");
    }
    if (!Object.hasOwn(baseline, rule.left) || !Object.hasOwn(rule, "right") ||
        rule.when && !Object.hasOwn(baseline, rule.when.name) ||
        typeof rule.right === "object" && rule.right !== null && !Array.isArray(rule.right) &&
        !Object.hasOwn(baseline, rule.right.parameter)) fail("Unknown constraint parameter");
  }
  const valid = point => constraints.every(({ left, op, right, when }) => {
    if (when && !equal(point[when.name], when.value)) return true;
    const a = point[left], b = right?.parameter ? point[right.parameter] : right;
    return op === "<" ? a < b : op === "<=" ? a <= b : op === "=" ? equal(a, b) : !equal(a, b);
  });
  if (!valid(baseline)) fail("Infeasible baseline");
  fields(search, ["algorithm", "evaluations", "restarts", "patience", "target", "step", "probes"], "search");
  const { algorithm, evaluations, restarts, step = .25, probes = 0, patience = evaluations, target = 0 } = search;
  oneOf(algorithm, algorithms, "algorithm");
  whole(evaluations, 1, 10000, "evaluations");
  whole(restarts, 1, evaluations, "restarts");
  whole(patience, 1, 10000, "patience");
  whole(probes, 0, Math.ceil(evaluations / restarts) - 1, "probes");
  if (!Number.isFinite(target) || !(Number.isFinite(step) && step > 0 && step <= 1) ||
      restarts > 1 && ["grid", "sensitivity"].includes(algorithm)) fail("Invalid stopping or restart settings");
  return { axes, baseline, valid };
}

export function pareto(candidates, objectives) {
  return frontier(candidates, row => objectives.map(o => row.means[o.metric] * (o.direction === "max" ? -1 : 1)));
}

function* grid(axes, point, i = 0) {
  if (i === axes.length) yield point;
  else for (const v of axes[i].grid) yield* grid(axes, { ...point, [axes[i].name]: v }, i + 1);
}

function* probes(axes, baseline) {
  const changes = axes.map(p => p.grid.filter(v => !equal(v, p.initial)));
  for (let i = 0; i < Math.max(...changes.map(row => row.length)); i++) {
    for (const [j, row] of changes.entries()) if (i < row.length) yield { ...baseline, [axes[j].name]: row[i] };
  }
}

// Restart-local state is reconstructed from ordered observations on resume.
export async function searchCandidates(spec, space, reference, evaluate) {
  const { axes, baseline, valid } = space;
  const { algorithm, evaluations, restarts, patience = evaluations, target, step = .25, probes: count = 0 } = spec.search;
  const history = [reference], seen = new Map([[JSON.stringify(baseline), reference]]);
  const stops = [], paths = [];
  for (let restart = 0; restart < restarts; restart++) {
    const rng = random(JSON.stringify([spec.seeds.search, restart]));
    const sample = () => Object.fromEntries(axes.map(p => [p.name, p.sample(rng)]));
    const sweep = algorithm === "grid" ? grid(axes, baseline) : probes(axes, baseline);
    const local = [reference];
    const visited = new Set([reference]);
    const path = [];
    paths.push(path);
    const limit = Math.floor(evaluations / restarts) + Number(restart < evaluations % restarts);
    let current = reference, scale = step, missed = 0, stale = 0, cursor = 0, reason = "budget";
    let attempts = 0, started = restart === 0;
    while (local.length <= limit) {
      if (++attempts > 100 * limit + 100) { reason = "proposal limit"; break; }
      let point, move = algorithm;
      if (["grid", "sensitivity"].includes(algorithm) || !restart && local.length <= count) {
        point = sweep.next().value;
        if (!point && ["grid", "sensitivity"].includes(algorithm)) { reason = "exhausted"; break; }
        if (point && algorithm !== "grid") move = "sensitivity";
      }
      if (!point) {
        if (!started || algorithm === "random" || algorithm === "pareto" && rng() < .5) {
          point = sample();
          move = "random";
        } else {
          let parent = current;
          if (algorithm === "pareto") {
            const pool = pareto(local, spec.objectives);
            parent = pool[Math.floor(rng() * pool.length)];
          }
          const axis = algorithm === "coordinate" ? axes[Math.floor(cursor / 2) % axes.length] :
            axes[Math.floor(rng() * axes.length)];
          const sign = algorithm === "coordinate" ? (cursor++ % 2 ? 1 : -1) : (rng() < .5 ? -1 : 1);
          const value = algorithm === "pareto" ? axis.sample(rng) : axis.move(parent.parameters[axis.name], sign, scale);
          point = { ...parent.parameters, [axis.name]: value };
        }
      }
      const key = JSON.stringify(point);
      const cached = seen.get(key);
      if (valid(point) && !visited.has(cached)) {
        const row = cached ?? await evaluate(point, { restart, move, step: scale, id: history.length });
        if (!cached) {
          seen.set(key, row);
          history.push(row);
        }
        local.push(row);
        visited.add(row);
        path.push(row.id);
        if (target !== undefined && row.score >= target) return { history, paths, stops: [...stops, "target"] };
        if (!started || row.score > current.score) {
          current = row;
          stale = missed = 0;
          if (started && algorithm === "hill") scale = Math.min(.5, scale * 1.5);
          started = true;
          if (algorithm === "coordinate") cursor = 0;
          continue;
        }
        if (++stale >= patience) { reason = "patience"; break; }
      }
      if (move !== "sensitivity" && started && ["coordinate", "hill"].includes(algorithm) && ++missed >= 2 * axes.length) {
        if (algorithm === "coordinate" || scale <= .001) { reason = "converged"; break; }
        scale /= 2;
        missed = 0;
      }
    }
    stops.push(reason);
  }
  return { history, paths, stops };
}
