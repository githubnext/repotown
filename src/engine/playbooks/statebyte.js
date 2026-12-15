import { fail } from "../util.js";

const contains = ({ min, max }, value) => Number.isSafeInteger(value) &&
  (min === undefined || value >= min) && (max === undefined || value <= max);

// Run a built-in, build-checked machine on a playbook job. Only guard inputs
// survive between events; observations used solely by never/reach stay in the checker.
export function machine({ name, start, end = [], vars = {}, inputs = {}, transitions }) {
  const live = new Set(transitions.flatMap(row => Object.keys(row.when ?? {})));
  const initial = Object.fromEntries([...live].map(key => [key, Array.isArray(vars[key]) ? vars[key][0] : vars[key].initial]));
  const phases = new Set(transitions.map(row => row.from));
  const rules = transitions.map(({ from, on, to, range, when = {}, set = {} }) => ({
    from, on, to, range, guard: Object.entries(when), writes: Object.entries(set).filter(([key]) => live.has(key)),
  }));

  function step(job, event, { from = job.phase, input = undefined } = {}) {
    if (Object.hasOwn(inputs, event) ? !contains(inputs[event], input) : input !== undefined)
      fail(`${name}: invalid input for '${event}'`);
    const enabled = rules.filter(row => row.from === from && row.on === event && (!row.range || contains(row.range, input)) &&
      row.guard.every(([key, value]) => typeof value === "object" ? contains(value, job[key]) : job[key] === value));
    if (enabled.length !== 1) fail(`${name}: ${enabled.length ? "ambiguous" : "missing"} '${event}' transition from '${from}'`);
    const [{ to, writes }] = enabled;
    for (const [key, value] of writes) job[key] = value === "$input" ? input : value;
    if (end.includes(to)) return to;
    job.phase = to;
  }
  return { start, initial, phases, step };
}
