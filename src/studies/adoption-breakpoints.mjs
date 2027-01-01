import { adoptionSeries } from "../engine/adoption-factorial.js";
import { mean } from "../engine/experiment-statistics.js";
import { draws, pairedDifference } from "../engine/paired-difference.js";
import { random } from "../engine/util.js";
import { hazards, holdout, minutes } from "./adoption-calibration.mjs";

const historical = ["B-A", "F-E", "E-A", "F-B", "D-B", "H-F", "(F-E)-(B-A)"];
const byKey = (keys, read) => Object.fromEntries(keys.map(k => [k, read(k)]));

// A run of exact ties is not a sign reversal unless opposite signs flank it.
function crossings(values) {
  const brackets = [];
  let previous;
  for (const [i, value] of values.entries()) {
    if (!value) continue;
    if (previous !== undefined && Math.sign(values[previous]) !== Math.sign(value))
      brackets.push([hazards[previous], hazards[i]]);
    previous = i;
  }
  return brackets;
}

function estimate(values, key) {
  const { nPairs, delta, ci95 } = pairedDifference(values, holdout.map(() => 0), 0, key);
  return { nPairs, delta, ci95 };
}

export function adoptionBreakpoints(rows, { includeFixed = false } = {}) {
  const contrasts = includeFixed ? [...historical, "D-C", "H-G"] : historical;
  const metrics = ["cleanMerges", "submissions", "reviewWaitingHours"];
  if (rows.length !== holdout.length * 8 * minutes.length * hazards.length ||
      rows.some(r => metrics.some(k => !Number.isFinite(r.values[k]))))
    throw new Error("Incomplete adoption breakpoint measurements");
  const rng = random("adoption-breakpoints/v1");
  const samples = Array.from({ length: draws }, () => holdout.map(() => Math.floor(rng() * holdout.length)));
  return minutes.map(quote => {
    const grid = hazards.map(agentHazard => {
      const block = rows.filter(r => r.resolved.agentHazard === agentHazard && r.resolved.minutes === quote);
      return adoptionSeries(block.map(({ seed, arm, values }) =>
        ({ seed, arm, values: byKey(metrics, k => values[k]) })), holdout);
    });
    const warning = (point, indices) => {
      const change = k => mean(indices.map(i => point[k]["B-A"][i]));
      return change("submissions") > 0 && change("reviewWaitingHours") > 0 && change("cleanMerges") <= 0;
    };
    const points = grid.map((point, i) => {
      const key = `${quote}:${hazards[i]}`;
      return { agentHazard: hazards[i],
        cleanMerges: byKey(contrasts, k => estimate(point.cleanMerges[k], `${key}:${k}`)),
        submissions: estimate(point.submissions["B-A"], `${key}:submissions`),
        waiting: estimate(point.reviewWaitingHours["B-A"], `${key}:waiting`),
        congestionWarning: warning(point, holdout.map((_, j) => j)),
        warningShare: samples.filter(indices => warning(point, indices)).length / draws };
    });
    const reversals = byKey(contrasts, k => {
      const series = grid.map(point => point.cleanMerges[k]);
      const brackets = new Map();
      let noReversal = 0;
      for (const indices of samples) {
        const changes = crossings(series.map(values => mean(indices.map(i => values[i]))));
        if (!changes.length) noReversal++;
        for (const interval of changes) {
          const key = interval.join(":");
          if (!brackets.has(key)) brackets.set(key, { interval, count: 0 });
          brackets.get(key).count++;
        }
      }
      return { observed: crossings(series.map(xs => mean(xs))), draws, noReversal,
        bootstrapBrackets: [...brackets.values()].sort((a, b) => a.interval[0] - b.interval[0] || a.interval[1] - b.interval[1]) };
    });
    return { minutes: quote, points, reversals };
  });
}
