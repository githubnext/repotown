import { createPolicy } from "./engine/modules/online-policy.js";
import { estimate } from "./gameplay-director.js";

const unit = n => Math.min(1, Math.max(0, n));
const pacing = {
  coach: { rate: .04, budget: 2, weights: { alignment: 6, learning: 5 } },
  stretch: { rate: .24, weights: { impact: 6, novelty: 4 } },
};

export function directorPolicy(options) {
  const policy = createPolicy(options);
  let previous, choice, pending;
  return {
    choose(day, current, outcome) {
      const { competence, capacity, pressure } = estimate(current);
      const { qualified, automated, remaining } = current;
      const recent = Number(outcome === "won") - Number(outcome === "missed");
      if (choice) {
        const progress = qualified - previous.qualified + automated - previous.automated;
        const reward = unit(.45 + .1 * (progress + recent) +
          .8 * (competence - previous.competence) - .05 * (remaining - previous.remaining) - .1 * pressure);
        // Accepted work first appears the next morning. Include that day's
        // progress before updating the offer, not just the day of acceptance.
        if (pending) policy.feedback(pending.id, day, (pending.reward + reward) / 2);
        pending = { id: choice.id, reward };
        if (day === 14) policy.feedback(choice.id, day, reward);
      }
      if (day === 14) { choice = null; return; }
      previous = { qualified, automated, remaining, competence };
      const eligible = options.control ? [options.control] : ["default", "coach"];
      if (!options.control && pressure < .55 && capacity > .2 && recent >= 0) eligible.push("stretch");
      choice = policy.decide(day, [1, competence, capacity, pressure, recent], eligible, eligible[0]);
      return pacing[choice.action];
    },
    mentoring: () => choice?.action === "coach",
    trace: () => policy.save().trace,
  };
}

const releases = {
  default: { stages: [], window: 4, rollbackRate: null },
  watch: { stages: [.1], window: 2, rollbackRate: null },
  guard: { stages: [.05, .25], window: 4, rollbackRate: .05 },
  rollback: { stages: [], window: 4, rollbackRate: .05 },
};

export function deploymentPolicy(options) {
  const policy = createPolicy(options);
  let choice, requests = 0, errors = 0, incident = false, backlog = 0, lastCost = 0;
  return {
    choose(tick, busy, compatible) {
      const rate = requests ? errors / requests : 0;
      const uncertainty = 1 / Math.sqrt(1 + requests);
      const eligible = options.control ? [options.control] : busy ? ["continue"] : ["default"];
      if (!options.control && !busy && requests) {
        eligible.push("watch");
        if (compatible && requests >= 100) eligible.push("guard");
        if (compatible && (incident || rate > .02)) eligible.push("rollback");
      }
      choice = policy.decide(tick, [1, unit(requests / 9600), rate, uncertainty, Number(incident), unit(backlog / 8)],
        eligible, eligible[0]);
      requests = errors = 0;
      return options.control || busy ? null : releases[choice.action];
    },
    observe(tick, seen, open, queue, hours, rework) {
      // Only charge a delivered sample to the interval that generated it.
      if (seen && seen.at * 4 > choice.at) {
        requests += seen.requests;
        errors += seen.failed;
      }
      incident = open;
      backlog = queue;
      if (tick % 16) return;
      const cost = hours + rework;
      if (requests) policy.feedback(choice.id, tick, unit(1 - 4 * errors / requests -
        .08 * queue - .1 * Number(open) - .04 * (cost - lastCost)));
      lastCost = cost;
    },
    trace: () => policy.save().trace,
  };
}
