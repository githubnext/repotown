// Exploratory designs only. Generating a design does not run or archive it.
import assert from "node:assert/strict";
import { recoveryPolicies } from "../src/engine/playbooks/recovery.js";
import { policies as splits } from "../src/engine/playbooks/objective.js";

export const extensions = ["integration", "overlap", "routing", "assignment", "recipe", "explanation", "capacity", "recovery-policy", "decomposition"];
export const extensionSeeds = experiment => Array.from({ length: 32 }, (_, i) => `extensions-v1-${experiment}-${i}`);
export const horizon = { start: 9 * 3600, seconds: 5 * 86400, step: .25 };
export const defaults = { weeklyCoins: 400, reviewCoins: 1, bonusCoins: 0, requiredReviewers: 1 };
export const timedCI = [{ id: "ci", workflow: { on: ["pull_request", "merge_group", "push"], jobs: ["build", "test"] } }];

export function extensionDesign(experiment) {
  assert(extensions.includes(experiment), "Unknown study experiment");
  const policies = {}, references = {};
  const add = (name, options, reference = null) => {
    policies[name] = { experiment, reviewPriority: 12, ...defaults, ...options };
    if (reference) references[name] = reference;
  };
  let reference;
  if (experiment === "decomposition") {
    reference = "deadline-monolith";
    for (const design of ["deadline", "compute"]) {
      for (const policy of splits) add(`${design}-${policy}`, { design, policy },
        policy === "monolith" ? null : `${design}-monolith`);
      for (const granularity of [2, 3, 4, 5])
        add(`${design}-g${granularity}`, { design, policy: "module", granularity }, `${design}-monolith`);
      for (const [name, change] of Object.entries({ sequential: { concurrency: 1 },
        specialist: { concurrency: 1, specialist: true }, routed: { routing: true },
        validated: { validate: true }, equal: { equal: true }, finisher: { finisher: true }, expertise: { expertise: true } }))
        add(`${design}-${name}`, { design, policy: "module", ...change }, `${design}-${name === "specialist" ? "sequential" : "module"}`);
    }
  } else if (experiment === "recovery-policy") {
    reference = "normal-4-fail-fast";
    for (const [profile, flakePercent, incidentPercent, classifierPercent, sessions, humans, unsafePercent] of [
      ["normal", 15, 10, 95, 1, 10, 0], ["storm", 35, 60, 65, 4, 5, 30],
    ]) for (const runnerSlots of [1, 2, 4]) for (const policy of recoveryPolicies) {
      const prefix = `${profile}-${runnerSlots}`;
      add(`${prefix}-${policy}`, { profile, sessions, humans, triage: true, runnerSlots, buildMinutes: 20, flakePercent,
        recovery: { policy, provenance: "synthetic:recovery-policy-v1", incidentPercent, classifierPercent, unsafePercent,
          duplicatePercent: 50, durationSeconds: 1800, backoffSeconds: 1200, budget: 5 },
      }, policy === "fail-fast" ? null : `${prefix}-fail-fast`);
    }
  } else if (experiment === "capacity") {
    reference = "0.5x-baseline-2-unbounded-human";
    for (const intensity of [.5, 1, 2, 4]) for (const capacity of ["low", "baseline", "high"])
      for (const runnerSlots of [1, 2, 4]) for (const dispatch of ["unbounded", "fixed", "adaptive"])
        for (const agentReviewRoute of ["human", "mixed"]) {
          const prefix = `${intensity}x-${capacity}-${runnerSlots}`;
          const base = dispatch !== "unbounded" ? `${prefix}-unbounded-${agentReviewRoute}` :
            agentReviewRoute === "mixed" ? `${prefix}-unbounded-human` :
            intensity > .5 ? `${intensity / 2}x-${capacity}-${runnerSlots}-unbounded-human` :
            runnerSlots !== 2 ? `0.5x-${capacity}-2-unbounded-human` :
            capacity !== "baseline" ? "0.5x-baseline-2-unbounded-human" : null;
          add(`${prefix}-${dispatch}-${agentReviewRoute}`, {
            intensity, capacity, runnerSlots, dispatch, agentReviewRoute, buildMinutes: 30, flakePercent: 2,
            mergeQueue: { autoEnter: true, buildConcurrency: 2, timeoutMinutes: 480 },
          }, base);
        }
  } else if (experiment === "integration") {
    reference = "fifo1";
    const queue = (buildConcurrency, overrides = {}) => ({ autoEnter: true, buildConcurrency, ...overrides });
    add("direct", {});
    add("direct2", { runnerSlots: 2 }, "direct");
    for (const credits of [1, 4]) add(`fifo${credits}`, { runnerSlots: 2, mergeQueue: queue(credits) });
    for (const slots of [1, 4, 8]) add(`slots${slots}`, { runnerSlots: slots, mergeQueue: queue(4) }, "fifo4");
    add("batch", { runnerSlots: 2, mergeQueue: queue(4, { minMerge: 2, maxMerge: 4, fillMinutes: 10 }) }, "fifo4");
    for (const agingMinutes of [30, 120]) add(`risk${agingMinutes}`, {
      runnerSlots: 2, mergeQueue: queue(4, { order: "risk", agingMinutes }),
    }, "fifo4");
    add("rerun", { runnerSlots: 2, mergeQueue: queue(4), triage: true }, "fifo4");
    add("simultaneous", { simultaneous: true, weeklyCoins: 0 });
    for (const runnerSlots of [1, 2, 4, 8]) add(`simultaneous${runnerSlots}`,
      { simultaneous: true, weeklyCoins: 0, runnerSlots }, "simultaneous");
  } else if (experiment === "overlap") {
    reference = "isolated";
    const pair = { conflictModel: "pair", ageStrengthPercent: 50, pairStrengthPercent: 0 };
    for (const layout of ["live", "shared", "disjoint"]) {
      const fixed = layout === "live" ? {} : { layout, weeklyCoins: 0 };
      add(`${layout}Region`, { ...fixed, conflictModel: "region", ageStrengthPercent: 0, pairStrengthPercent: 0 });
      for (const strength of [0, 50, 100]) add(`${layout}Age${strength}`,
        { ...fixed, ...pair, ageStrengthPercent: strength }, strength ? `${layout}Age0` : `${layout}Region`);
      for (const strength of [50, 100]) add(`${layout}Pair${strength}`,
        { ...fixed, ...pair, ageStrengthPercent: 0, pairStrengthPercent: strength }, `${layout}Age0`);
    }
    add("isolated", { ...pair, sharingPercent: 0, briefPercent: 0 });
    add("coordinated", { ...pair, sharingPercent: 100, briefPercent: 100 });
  } else if (experiment === "routing") {
    reference = "human0";
    for (const requiredReviewers of [0, 1, 2]) for (const agentReviewRoute of ["human", "bot", "mixed", "none"]) {
      const arm = `${agentReviewRoute}${requiredReviewers}`;
      const policy = { agentReviewRoute, requiredReviewers };
      add(arm, { ...policy, botReadSeconds: 60 }, agentReviewRoute === "human" ? null : `human${requiredReviewers}`);
      if (["bot", "mixed"].includes(agentReviewRoute)) for (const botReadSeconds of [0, 300])
        add(`${arm}Read${botReadSeconds}`, { ...policy, botReadSeconds }, arm);
    }
  } else if (experiment === "assignment") {
    reference = "expert";
    for (const [suffix, settings] of Object.entries({ "": {}, Priority: { reviewPriority: 5 },
      Pay: { reviewCoins: 5 }, Turnover: { turnover: true } })) {
      for (const reviewerPolicy of ["board", "expert", "load", "balanced"])
        add(reviewerPolicy + suffix, { ...settings, reviewerPolicy },
          reviewerPolicy === "expert" ? null : `expert${suffix}`);
    }
  } else if (experiment === "recipe") {
    reference = "referenceMedian";
    for (const timing of ["reference", "offers"]) {
      add(`${timing}Pooled`, { timing, mapping: "pooled", distribution: "median" }, `${timing}Median`);
      add(`${timing}Median`, { timing, distribution: "median" });
      add(`${timing}Human`, { timing, distribution: "human" }, `${timing}Median`);
      for (const tailCap of [1, 2, 4]) add(`${timing}Mix${tailCap}`, { timing, tailCap },
        tailCap === 2 ? `${timing}Median` : `${timing}Mix2`);
    }
  } else {
    reference = "off";
    for (const burst of [false, true]) {
      const suffix = burst ? "Burst" : "";
      add(`off${suffix}`, { burst });
      add(`on${suffix}`, { burst, explain: true }, `off${suffix}`);
      add(`slow${suffix}`, { burst, explain: true, slowWatch: true }, `off${suffix}`);
    }
  }
  return { policies, reference, references, seeds: extensionSeeds(experiment) };
}

export const sameInputs = (a, b) => a.experiment === b.experiment &&
  (a.experiment !== "decomposition" || a.design === b.design && JSON.stringify(a.factors) === JSON.stringify(b.factors)) &&
  (a.experiment !== "recovery-policy" || a.profile === b.profile && a.runnerSlots === b.runnerSlots) &&
  ["layout", "simultaneous", "burst", "turnover", "timing"].every(key => a[key] === b[key]);

export function deliveryScreen(experiment, comparison) {
  const primary = { integration: "cappedSeconds", overlap: "collisionPerHead",
    routing: "secondsPerAgent", assignment: "concentration" }[experiment];
  if (!primary || !comparison?.[primary]) return null;
  const { ci95 } = comparison[primary];
  const { served, cappedP90, escapesPer100 } = comparison;
  if (!ci95 || [served, cappedP90, escapesPer100].some(effect => effect?.delta == null)) return "inconclusive";
  if (ci95[0] > 0) return "opposite effect";
  if (ci95[1] >= 0) return "inconclusive";
  if (served.delta < 0 || cappedP90.delta > 0 || escapesPer100.delta > 0 ||
    comparison.unreviewedPaths?.delta > 0 || (comparison.verdict_unserved?.delta > 0 && experiment === "assignment")) return "trade-off";
  return "passes exploratory screen";
}
