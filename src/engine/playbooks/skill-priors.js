import { index, schema } from "./decision.js";
import { fields, freeze } from "./manifest.js";
import { HOUR } from "./settings.js";

const option = (goal, actions, target, effect, success) => ({
  version: 1, goal, actions, arguments: { target, repository: "repository", actor: "resident" },
  initiation: "actionable playbook offer", effect, success, failure: "cancelled or attempts exhausted",
  interruption: "parked or competing goal", recovery: "rebind eligible work", fallback: "playbook utility",
  timeout: 72 * HOUR, attempts: 3,
});

export const contracts = freeze({
  review: option("review pending changes", ["review"], "pull", "review submitted", "completed"),
  ci: option("restore passing checks", ["investigate", "repair"], "pull", "investigation or repair submitted", "checks:success"),
  delegation: option("hand off work", ["delegate", "assign"], "issue", "assignment or agent submission", "completed"),
});
export const familyOf = action => Object.keys(contracts).find(id => contracts[id].actions.includes(action));

const extra = { pressure: [0, 128], familiarity: [0, 1], agentTrust: [0, 1], requested: [0, 1], dependencies: [0, 256], handoff: [0, 1] };
const ranges = Object.fromEntries(schema.features.map(f => [f.name, [f.min, f.max]]));
Object.assign(ranges, extra);
const categories = ["temporal", "economic", "social", "expertise", "locality", "dependency",
  "operational", "organizational", "cognitive", "risk"];

// A signed scale gives the direction and saturation point, not a learned coefficient.
// A denominator is another observable, never an absolute repository or actor ID.
const designs = {
  review: [
    ["oldest", "temporal", ["ageHours", 72]],
    ["ownership", "expertise", ["skill", 100], ["familiarity", 1], ["requested", 1]],
    ["reciprocity", "social", ["relationship", 4], ["requested", 1]],
    ["breadth", "risk", ["breadth", 8], ["conflicts", 3], ["urgency", 6]],
    ["unblock", "dependency", ["dependencies", 4], ["votes", 2], ["conflicts", 2]],
    ["mentor", "locality", ["skill", 100], ["familiarity", -1], ["relationship", -4]],
  ],
  ci: [
    ["familiar", "expertise", ["familiarity", 1], ["skill", 100], ["checksFailed", 1]],
    ["interruption", "cognitive", ["minutes", -360], ["switchCost", -10]],
    ["runners", "operational", ["pressure", -4], ["is_investigate", -1]],
    ["escalate", "organizational", ["handoff", 1], ["is_repair", 1], ["minutes", 360]],
    ["release", "temporal", ["urgency", 6], ["ageHours", 48]],
  ],
  delegation: [
    ["specialize", "expertise", ["skill", -100], ["affinity", -10]],
    ["capacity", "economic", ["sessions", -1, "sessionLimit"], ["pay", -1, "available"], ["minutes", -360]],
    ["trust", "social", ["agentTrust", 1], ["familiarity", 1]],
    ["responsibility", "organizational", ["manager", 1], ["is_assign", 1], ["urgency", 6]],
    ["apprentice", "cognitive", ["proficiency", -2], ["skill", 100], ["breadth", -8]],
  ],
};

export function validatePrior(p) {
  fields(p, ["version", "schema", "id", "skill", "category", "terms", "requires", "irrelevant", "hypothesis"], "prior");
  const valid = (x, list) => typeof x === "string" && Object.hasOwn(list, x);
  if (p.version !== 1 || p.schema !== schema.version || !valid(p.skill, contracts) || !categories.includes(p.category) ||
      typeof p.id !== "string" || !/^[a-z][a-z-]{0,47}$/.test(p.id) || typeof p.hypothesis !== "string" ||
      !p.hypothesis.trim() || p.hypothesis.length > 240 || !Array.isArray(p.terms) || !p.terms.length || p.terms.length > 8 ||
      !Array.isArray(p.irrelevant) || !Array.isArray(p.requires) || !p.requires.length ||
      p.requires.some(a => !contracts[p.skill].actions.includes(a))) throw new TypeError("Invalid structural prior");
  const used = new Set();
  for (const term of p.terms) {
    fields(term, ["name", "scale", "relativeTo", "min", "max"], "projection");
    const { name, scale, relativeTo, min, max } = term;
    if (!valid(name, ranges) || used.has(name) || !Number.isFinite(scale) || Math.abs(scale) < .001 ||
        Math.abs(scale) > 1e6 || !Number.isFinite(min) || !Number.isFinite(max) || min > max ||
        min < ranges[name][0] || max > ranges[name][1] || relativeTo !== undefined && !valid(relativeTo, ranges))
      throw new TypeError("Invalid prior projection");
    used.add(name);
    if (relativeTo) used.add(relativeTo);
  }
  if (p.irrelevant.length > Object.keys(ranges).length || p.irrelevant.some(k => !valid(k, ranges) || used.has(k)))
    throw new TypeError("Contradictory invariance");
  return p;
}

export const priors = freeze(Object.entries(designs).flatMap(([skill, rows]) => rows.map(([id, category, ...terms]) => {
  const used = terms.flat();
  return validatePrior({ version: 1, schema: schema.version, id, skill, category, requires: contracts[skill].actions,
    hypothesis: `${id} preference transfers across changes to omitted observations at fixed eligibility`,
    irrelevant: Object.keys(ranges).filter(k => !used.includes(k)),
    terms: terms.map(([name, scale, relativeTo]) => ({
      name, scale, ...(relativeTo && { relativeTo }), min: ranges[name][0],
      max: name === "ageHours" ? 336 : name === "pressure" ? 16 : ranges[name][1],
    })) });
})));

export function project(prior, offer) {
  if (!prior.requires.includes(offer.action)) return { rejected: "capability" };
  const read = k => Object.hasOwn(index, k) ? offer.features[index[k]] : offer.signals?.[k];
  const values = {};
  let sum = 0;
  for (const { name, scale, relativeTo, min, max } of prior.terms) {
    const x = read(name);
    if (!Number.isFinite(x)) return { rejected: `missing:${name}` };
    if (x < min || x > max) return { rejected: `range:${name}` };
    values[name] = x;
    let divisor = 1;
    if (relativeTo) {
      divisor = read(relativeTo);
      if (!Number.isFinite(divisor) || divisor <= 0 || divisor > ranges[relativeTo][1])
        return { rejected: `denominator:${relativeTo}` };
      values[relativeTo] = divisor;
    }
    const unit = Math.min(1, Math.max(0, x / divisor / Math.abs(scale)));
    sum += Math.sign(scale) * (2 * unit - 1);
  }
  return { values, coordinate: sum / prior.terms.length };
}
