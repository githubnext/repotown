import { constraints, demand, policies, simulate } from "./cracktro/studies/friday-followup-model.js";
import { replayConstraints } from "./engine/modules/temporal-analysis.js";
import { seedFor } from "./forecast/sampling.js";
import { percentile } from "./engine/modules/experiment-statistics.js";
import { tail } from "./forecast/statistics.js";

function replay({ seed, base, subject, lever }) {
  const initial = policies[base];
  const remove = lever.startsWith("remove:") ? lever.slice(7).split(",") : [];
  if (remove.some(k => !constraints.includes(k))) throw new Error("Unknown constraint");
  const change = { coverage: .65, retention: 6, ingestion: 8, budget: 1 };
  const policy = remove.length ? initial : { ...initial, [lever]: change[lever] ?? !initial[lever] };
  const pair = [initial, policy];
  const dispatch = (tape, removed) => {
    const current = removed.size ? policy : initial;
    const options = { trace: subject, remove: remove.length ? removed : new Set() };
    const { cuts, cases, completed, at, target } = simulate(tape, current, options).finish();
    const cohort = simulate(tape, current, { ...options, closed: true }).finish().cuts;
    return { cuts, completed, at, target, cohort, incident: cases.find(c => c.id === subject) };
  };
  const { baseline, changes: [comparison] } = replayConstraints(demand(seed), dispatch, [remove.length ? remove : [lever]]);
  self.postMessage({ type: "pair", baseline, comparison });

  // Separate exploratory blocks, never reuse development or test enterprises.
  const losses = pair.map(() => Array.from({ length: 26 }, () => []));
  for (let i = 0; i < 100; i++) {
    const tape = demand(seedFor("friday-calendar", seed, i));
    pair.forEach((p, j) => {
      const result = simulate(tape, p, { remove: new Set(j ? remove : []) }).finish();
      result.cuts.forEach((cut, k) => losses[j][k].push(cut.exposure));
    });
  }
  self.postMessage({ type: "risk", risk: losses.map(weeks => weeks.map(values => {
    values.sort((a, b) => a - b);
    return [percentile(values, .5), percentile(values, .95), tail(values, .95, "min").shortfall];
  })) });
}

self.onmessage = ({ data }) => replay(data);
