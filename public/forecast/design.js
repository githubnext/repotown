import { fields, freeze, whole } from "../engine/modules/playbooks/manifest.js";
import { fail, isObject, oneOf } from "../engine/modules/util.js";
import { marginal, scenarioGenerator, streams } from "./sampling.js";

const finite = Number.isFinite;
const scalar = v => finite(v) || typeof v === "string" || typeof v === "boolean";
const named = v => typeof v === "string" && v.trim();
const probability = p => finite(p) && p > 0 && p < 1;

function record(obj, check = scalar) {
  if (!isObject(obj) || !Object.entries(obj).every(([k, v]) =>
    /^[a-zA-Z][a-zA-Z0-9_]*$/.test(k) && !Object.hasOwn(Object.prototype, k) && check(v)))
    fail("Expected named forecast inputs");
}

function checkControl(c, value) {
  if (c.values ? !c.values.includes(value) : !finite(value) || value < c.min || value > c.max ||
      c.integer && !Number.isSafeInteger(value)) fail(`Intervention outside domain: ${value}`);
}

function validate(s) {
  fields(s, ["version", "study", "arm", "origin", "kind", "calibration", "initial", "horizons", "fixed",
    "controls", "factors", "correlation", "mixture", "stress", "streamBindings", "outcomes", "sampling",
    "sensitivities", "risk", "reference", "constraints", "optimization"], "forecast");
  if (s.version !== 1 || !named(s.origin) || !s.study || !named(s.arm)) fail("Expected v1 study, arm and forecast origin");
  oneOf(s.kind, ["projection", "calibrated", "stress"], "forecast kind");
  if (s.kind === "calibrated" && !named(s.calibration)) fail("Missing calibration provenance");
  if (!Array.isArray(s.horizons) || !s.horizons.length ||
      !s.horizons.every((n, i) => Number.isSafeInteger(n) && n > (s.horizons[i - 1] ?? 0) && n <= 10000))
    fail("Expected increasing positive horizons");
  const a = s.sampling;
  fields(a, ["method", "blocks", "points", "inner", "seed", "draws", "maxTrials", "looks", "precision"], "sampling");
  oneOf(a.method, ["mc", "stratified", "lhs", "halton"], "sampling method");
  whole(a.seed, 0, 0xffffffff, "sampling seed");
  whole(a.blocks, 2, 1000000, "blocks");
  whole(a.points ?? 1, 1, 100000, "points");
  whole(a.inner ?? 1, 1, 100000, "inner");
  whole(a.draws ?? 500, 100, 100000, "bootstrap draws");
  whole(a.maxTrials, 2, 10000000, "maxTrials");
  if (a.looks && (!Array.isArray(a.looks) || a.looks.at(-1) !== a.blocks ||
      !a.looks.every((n, i) => Number.isInteger(n) && n > (a.looks[i - 1] ?? 1)))) fail("Invalid precision looks");
  if (a.precision) {
    fields(a.precision, ["outcome", "range", "halfWidth"], "precision");
    const { outcome, range, halfWidth } = a.precision;
    if (!Object.hasOwn(s.outcomes, outcome) || !finite(halfWidth) || halfWidth <= 0 ||
        !Array.isArray(range) || range.length !== 2 || !range.every(finite) || range[1] <= range[0])
      fail("Expected a bounded mean precision target");
  }
  for (const v of [s.initial, s.fixed, s.reference, s.streamBindings]) if (v !== undefined) record(v);
  for (const stream of Object.values(s.streamBindings ?? {})) oneOf(stream, streams, "stream binding");
  record(s.controls, isObject);
  record(s.factors, isObject);
  whole(Object.keys(s.factors).length, 0, 64, "factor count");
  const keys = [s.initial, s.fixed, s.controls, s.factors, s.streamBindings].flatMap(v => Object.keys(v ?? {}));
  if (new Set(keys).size !== keys.length) fail("Conflicting forecast input bindings");
  for (const c of Object.values(s.controls)) {
    fields(c, ["value", "values", "min", "max", "integer", "cost"], "control");
    if (c.values ? !Array.isArray(c.values) || !c.values.every(scalar) || new Set(c.values).size !== c.values.length :
      !finite(c.min) || !finite(c.max) || c.min > c.max) fail("Invalid control domain");
    if (c.integer !== undefined && typeof c.integer !== "boolean") fail("Expected boolean integer flag");
    if (c.cost !== undefined && (!finite(c.cost) || c.cost <= 0)) fail("Expected positive unit cost");
    checkControl(c, c.value);
  }
  for (const [key, v] of Object.entries(s.reference ?? {})) {
    if (!Object.hasOwn(s.controls, key)) fail("Reference may change only controls");
    checkControl(s.controls[key], v);
  }
  for (const f of Object.values(s.factors)) {
    fields(f, f.kind === "empirical" ? ["kind", "uncertainty", "values", "weights"] :
      ["kind", "uncertainty", "mean", "scale", "integer"], "factor");
    oneOf(f.uncertainty, ["parameter", "aleatory", "structural"], "uncertainty");
    if (f.integer !== undefined && typeof f.integer !== "boolean") fail("Expected boolean integer flag");
    if (f.kind === "empirical" && (!Array.isArray(f.values) || !f.values.every(scalar))) fail("Invalid empirical values");
  }
  for (const [name, cases] of [["mixture", s.mixture], ["stress", s.stress]]) {
    if (!cases) continue;
    if (!Array.isArray(cases) || new Set(cases.map(m => m.id)).size !== cases.length) fail(`Invalid ${name}`);
    for (const m of cases) {
      fields(m, ["id", "config", name === "stress" ? "seed" : "weight"], name);
      if (!named(m.id)) fail(`Missing ${name} id`);
      record(m.config);
      if (name === "stress") {
        whole(m.seed, 0, 0xffffffff, "stress seed");
        if (!Object.keys(s.factors).every(k => Object.hasOwn(m.config, k))) fail("Stress must specify every factor");
      } else if (Object.keys(m.config).some(k => keys.includes(k))) fail("Conflicting mixture binding");
    }
  }
  record(s.outcomes, isObject);
  if (!Object.keys(s.outcomes).length) fail("Missing outcomes");
  for (const o of Object.values(s.outcomes)) {
    fields(o, ["metric", "weights", "op", "threshold", "direction", "unacceptable"], "outcome");
    oneOf(o.direction, ["min", "max"], "direction");
    oneOf(o.op, ["terminal", "sum", "min", "max", "crossing", "time", "recovery", "duration"], "path objective");
    if (o.weights) record(o.weights, finite);
    if (!!named(o.metric) === !!Object.keys(o.weights ?? {}).length ||
        ["crossing", "time", "recovery", "duration"].includes(o.op) && !finite(o.threshold) ||
        o.unacceptable !== undefined && !finite(o.unacceptable)) fail("Invalid outcome measurement or threshold");
  }
  fields(s.risk, ["level", "quantiles"], "risk");
  if (!probability(s.risk.level) || !Array.isArray(s.risk.quantiles) || !s.risk.quantiles.every(probability))
    fail("Invalid risk probabilities");
  for (const constraint of s.constraints ?? []) {
    fields(constraint, ["outcome", "maxProbability"], "constraint");
    if (!finite(s.outcomes[constraint.outcome]?.unacceptable) || !finite(constraint.maxProbability) ||
        constraint.maxProbability < 0 || constraint.maxProbability > 1) fail("Invalid risk constraint");
  }
}

// A stencil term selects one matched arm and (for Theta) one observation
// time. Multiple outcomes, statistics and step sizes can reuse the same run.
export function forecastDesign(input, maxHorizon = 10000) {
  const spec = freeze(structuredClone(input));
  validate(spec);
  const generator = scenarioGenerator(spec);
  const { controls, factors, sampling } = spec;
  const arms = [{}], ids = new Map();
  function arm(key, variant) {
    const id = JSON.stringify(key);
    if (!ids.has(id)) ids.set(id, arms.push(variant) - 1);
    return ids.get(id);
  }
  const reference = spec.reference && arm(["reference"], { config: spec.reference });
  let steps = spec.horizons.at(-1);
  const stencils = [];
  for (const [index, request] of (spec.sensitivities ?? []).entries()) {
    fields(request, ["kind", "x", "y", "outcome", "steps", "to", "functional", "p", "threshold", "method", "horizon"], "sensitivity");
    const { kind, x, y, outcome, functional = "mean", horizon = spec.horizons.at(-1) } = request;
    oneOf(kind, ["delta", "gamma", "crossGamma", "vega", "theta", "correlation", "elasticity", "contrast"], "Greek");
    oneOf(functional, ["mean", "probability", "quantile", "shortfall"], "functional");
    oneOf(horizon, spec.horizons, "sensitivity horizon");
    if (!Object.hasOwn(spec.outcomes, outcome) || functional === "probability" && !finite(request.threshold) ||
        ["quantile", "shortfall"].includes(functional) && !probability(request.p)) fail("Invalid sensitivity target");
    const pair = kind === "correlation" && generator.pair(x, y);
    const factor = factors[x], control = controls[x];
    if (kind === "vega" && !finite(factor?.scale)) fail("Vega requires a scale distribution");
    if (kind === "contrast" && (!control || request.to === control.value)) fail("Contrast requires a distinct intervention");
    if (kind === "crossGamma" && (y === x || !finite(controls[y]?.value ?? factors[y]?.mean)))
      fail("Expected two distinct numeric inputs");
    const names = Object.keys(factors);
    const center = pair ? spec.correlation?.[names.indexOf(x)][names.indexOf(y)] ?? 0 :
      kind === "theta" ? horizon : kind === "vega" ? factor.scale : control?.value ?? factor?.mean;
    if (kind === "elasticity" && center === 0) fail("Elasticity requires a nonzero input");
    if (!pair && kind !== "contrast" && !finite(center)) fail(`Unknown or nonnumeric sensitivity input: ${x}`);
    const sizes = kind === "contrast" ? [1] : request.steps;
    if (!Array.isArray(sizes) || !sizes.length || new Set(sizes).size !== sizes.length ||
        !sizes.every(h => finite(h) && h > 0)) fail("Expected distinct positive perturbation sizes");
    for (const h of sizes) {
      if (kind !== "contrast" && (center + h === center || center - h === center ||
          ![center + h, center - h, 1 / h ** 2, h ** 2].every(finite))) fail("Unrepresentable perturbation");
      const bounds = c => c ? c.values ?? [c.min, c.max] : [null, null];
      const domain = pair ? pair.domain : kind === "vega" ? [0, null] : kind === "theta" ? [1, maxHorizon] : bounds(control);
      const terms = [];
      const term = (id, weight, at = horizon) => terms.push({ id, weight, at });
      function move(k, d, field = "mean") {
        if (controls[k]) {
          const value = controls[k].value + d;
          checkControl(controls[k], value);
          return { config: { [k]: value } };
        }
        const f = factors[k];
        const transform = marginal({ ...f, [field]: f[field] + d });
        return { transforms: { [k]: transform } };
      }
      if (kind === "contrast") {
        checkControl(control, request.to);
        term(arm([x, request.to], { config: { [x]: request.to } }), 1);
        term(0, -1);
      } else for (const sign of [-1, 1]) {
        const d = sign * h;
        const weight = kind === "gamma" ? 1 / h ** 2 : sign / (2 * h);
        if (kind === "theta") {
          steps = Math.max(steps, whole(horizon + d, 1, maxHorizon, "theta horizon"));
          term(0, weight, horizon + d);
        } else if (pair) {
          if ((factors[x].uncertainty === "aleatory") !== (factors[y].uncertainty === "aleatory"))
            fail("Cannot perturb dependence across sampling levels");
          term(arm([kind, x, y, d, request.method], { bump: pair.bump(d, request.method) }), weight);
        } else if (kind === "crossGamma") {
          for (const t of [-1, 1]) {
            const a = move(x, d), b = move(y, t * h);
            const variant = { config: { ...a.config, ...b.config }, transforms: { ...a.transforms, ...b.transforms } };
            term(arm([kind, x, y, d, t * h], variant), sign * t / (4 * h ** 2));
          }
        } else {
          const key = kind === "vega" ? "scale" : "mean";
          term(arm(control ? [x, center + d] : [x, key, d], move(x, d, key)), weight);
        }
      }
      if (kind === "gamma") term(0, -2 / h ** 2);
      const flags = [];
      const otherDomain = kind === "crossGamma" && bounds(controls[y]);
      if (kind !== "contrast" && (domain.includes(center - h) || domain.includes(center + h) ||
          otherDomain && controls[y] && [controls[y].value - h, controls[y].value + h].some(v => otherDomain.includes(v)))) flags.push("boundary");
      stencils.push({ ...request, index, functional, horizon, center, domain, ...(otherDomain && { otherDomain }), h, terms, flags });
    }
  }
  const trials = sampling.blocks * (sampling.points ?? 1) * (sampling.inner ?? 1) * arms.length + (spec.stress?.length ?? 0);
  if (trials > sampling.maxTrials) fail(`Forecast requires up to ${trials} trials, exceeding maxTrials`);
  const base = { ...spec.initial, ...spec.fixed, ...Object.fromEntries(Object.entries(controls).map(([k, c]) => [k, c.value])) };
  return { spec, generator, arms, base, stencils, reference, steps, trials };
}
