import { createProvenance, temporalBetween, temporalCriticalPath } from "./provenance.js";

// Product limit with administrative censoring. Do not extrapolate a
// nonzero survival curve beyond the last observation.
export function survival(sample, limit) {
  if (!(Number.isFinite(limit) && limit > 0)) throw new Error("Invalid restricted horizon");
  const counts = new Map();
  for (const { time, event } of sample) {
    if (!Number.isFinite(time) || time < 0 || typeof event !== "boolean") throw new Error("Invalid survival record");
    if (!counts.has(time)) counts.set(time, { events: 0, censored: 0 });
    counts.get(time)[event ? "events" : "censored"]++;
  }
  let remaining = sample.length, probability = 1, area = 0, last = 0;
  const curve = [];
  for (const [time, { events, censored }] of [...counts].sort(([a], [b]) => a - b)) {
    area += probability * (Math.min(limit, time) - Math.min(limit, last));
    probability *= (remaining - events) / remaining;
    curve.push({ time, remaining, events, censored, probability });
    remaining -= events + censored;
    last = time;
  }
  return { curve, rmst: last >= limit || probability === 0 ? area : null };
}

// Simultaneous blockers are parallel prerequisites of the same dispatch.
// Preserve ties in Episodes; the union, not the sum of branches, is elapsed time.
export function dispatchTrace(subject, start, spans) {
  const log = createProvenance();
  const first = log.append({ subject, at: start, type: "arrival" });
  let parents = [first], at = start;
  for (const span of spans) {
    if (span.start !== at || !span.reasons.length) throw new Error("Discontinuous dispatch trace");
    at = span.end;
    parents = [...new Set(span.reasons)].map(category => log.append({
      subject, at, parents, type: span.stage, stage: span.stage, actor: span.actor,
      temporal: { start: span.start, end: at, category }, reason: span.decision,
    }));
  }
  const last = log.append({ subject, at, parents, type: "observation-cutoff" });
  const episodes = log.events();
  const chain = temporalCriticalPath(episodes, first, last);
  // The join records ties among its parents, not among its own blockers.
  const path = chain.slice(1, -1).map((p, i) => ({ ...p, ties: chain[i + 2].ties }));
  const activity = temporalBetween(episodes, first, last);
  const joint = {};
  for (const { start, end, categories } of activity.intervals) {
    const key = categories.join(" + ");
    joint[key] = (joint[key] ?? 0) + end - start;
  }
  return { episodes, path, joint, elapsed: activity.elapsed };
}

// The adapter dispatches a fresh world, not a subtraction from the old
// schedule. Completion differences are restricted at the common cutoff.
export function replayConstraints(tape, dispatch, groups) {
  const baseline = dispatch(tape, new Set());
  const { at, completed, target } = baseline;
  const changes = groups.map(remove => {
    const run = dispatch(tape, new Set(remove));
    if (run.at !== at) throw new Error("Mismatched replay horizon");
    let delayed = 0, advanced = 0, displaced = 0;
    for (const id of new Set([...completed.keys(), ...run.completed.keys()])) {
      const delta = (run.completed.get(id) ?? at) - (completed.get(id) ?? at);
      delayed += Math.max(delta, 0);
      advanced += Math.max(-delta, 0);
      displaced += Number(completed.has(id)) - Number(run.completed.has(id));
    }
    return { remove, saved: (target ?? at) - (run.target ?? at), censored: target == null || run.target == null,
      delayed, advanced, displaced, run };
  });
  return { baseline, changes };
}
