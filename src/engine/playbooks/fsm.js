import { fail } from "../util.js";

// Run a built-in, build-checked machine on a playbook job. Only guard inputs
// survive between events; observations used solely by never/reach stay in the checker.
export function machine({ name, start, end = [], vars = {}, transitions }) {
  const live = new Set(transitions.flatMap(row => Object.keys(row.when ?? {})));
  const initial = Object.fromEntries([...live].map(key => [key, vars[key][0]]));
  const phases = new Set(transitions.map(row => row.from));
  const rules = transitions.map(({ from, on, to, when = {}, set = {} }) => ({
    from, on, to, guard: Object.entries(when), writes: Object.entries(set).filter(([key]) => live.has(key)),
  }));

  function step(job, event, from = job.phase) {
    const enabled = rules.filter(row => row.from === from && row.on === event &&
      row.guard.every(([key, value]) => job[key] === value));
    if (enabled.length !== 1) fail(`${name}: ${enabled.length ? "ambiguous" : "missing"} '${event}' transition from '${from}'`);
    const [{ to, writes }] = enabled;
    for (const [key, value] of writes) job[key] = value;
    if (end.includes(to)) return to;
    job.phase = to;
  }
  return { start, initial, phases, step };
}
