// A paired synthetic workload, not a target or a calibration of real developers.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { random } from "../src/engine/util.js";
import defects from "../src/engine/playbooks/defects.json" with { type: "json" };
import { bootstrap, describe, nearestRank } from "./policy/statistics.mjs";
import { extensions } from "./extension-design.mjs";
import { run } from "../src/engine/studies/playbook-study.js";
export { run, studyWorkload } from "../src/engine/studies/playbook-study.js";

const coverage = Object.fromEntries(Object.keys(defects.profiles).map(type => [type, { reach: 90, assertion: 90 }]));
const cases = {
  baseline: {}, higherPay: { reviewCoins: 5 }, higherPriority: { reviewPriority: 12 },
  largerBudget: { weeklyCoins: 350 }, bothHigher: { weeklyCoins: 350, reviewCoins: 5 },
  twoReviewers: { requiredReviewers: 2 }, strongerTests: { coverage },
  noDelegation: { agents: false }, noSharing: { sharingPercent: 0 }, fasterFocus: { focusMinutes: 6 },
  fixedScope: { fixed: true }, fixedNoAgentBriefing: { fixed: true, briefPercent: 0 },
  noBudget: { weeklyCoins: 0 }, delayedReviewers: { delayedReviewers: true },
  waypointPreplaced: { placement: "preplaced" }, waypointBacklog: { placement: "backlog" },
};

/** @type {Record<string, [string, string, number]>} */
const extensionRates = {
  escapesPer100: ["escaped", "managedMerges", 100], affectedPer100: ["defectiveMerges", "managedMerges", 100],
  botPercent: ["botSamples", "responseSamples", 100], fallbackPercent: ["fallbackSamples", "startingPulls", 100],
  censoredPercent: ["fixtureCensored", "fixturePulls", 100], utilization: ["busySeconds", "slotSeconds", 1],
  meanExpertise: ["expertiseSum", "reviewClaims", 1], thinShare: ["thinPaths", "startingPaths", 1],
  bytesPerSample: ["bytes", "samples", 1], secondsPerAgent: ["agentSeconds", "startingAgents", 1],
  collisionPerHead: ["collisionSeconds", "startingPulls", 1],
  humanUtilization: ["reviewSeconds", "availableSeconds", 1], offeredLoad: ["demandSeconds", "availableSeconds", 1],
  substantiveCoverage: ["substantivePulls", "arrivals", 1], silentShare: ["silentApprovals", "approvals", 1],
  meanReviewWait: ["reviewWaitSeconds", "requestsForReview", 1], meanCIWait: ["runnerWait", "ciRequests", 1],
  meanQueueWait: ["queueSeconds", "queueRequests", 1],
};

function ratesFor(metrics, experiment) {
  if (["rollout-policy", "silent-dependency", "trusted-maintainer", "phishing-epidemic", "blind-investigator", "shared-build"].includes(experiment)) return {};
  const per100 = (count, exposure) => exposure ? 100 * count / exposure : null;
  if (extensions.includes(experiment)) {
    return Object.fromEntries(Object.entries(extensionRates)
      .filter(([, [count, exposure]]) => count in metrics && exposure in metrics)
      .map(([key, [count, exposure, scale]]) => [key, sum => sum(exposure) ? scale * sum(count) / sum(exposure) : null]));
  }
  return {
    escapesPer100: sum => per100(sum("escaped"), sum("merges")),
    ...("qualityPoints" in metrics && {
      meanQuality: sum => sum("behaviors") ? sum("qualityPoints") / sum("behaviors") : null,
      initialPer100: sum => per100(sum("initial"), sum("behaviors")),
      defectivePercent: sum => per100(sum("defectiveMerges"), sum("merges")),
      prFlakePercent: sum => per100(sum("prFlakes"), sum("prTests") - sum("prTestBreaks")),
      prRedPercent: sum => per100(sum("prFlakes") + sum("prTestBreaks") + sum("prFindingRuns"), sum("prTests")),
      mainRedPercent: sum => per100(sum("mainFlakes") + sum("mainTestBreaks"), sum("mainTests")),
    }),
  };
}

export function scorecard(rows) {
  const means = Object.fromEntries(Object.keys(rows[0].metrics).map(key =>
    [key, describe(rows.map(row => row.metrics[key])).mean]));
  for (const [key, rate] of Object.entries(ratesFor(means, rows[0].experiment))) means[key] = rate(field => means[field]);
  return means;
}

// Resample whole seed blocks. For an interaction subtract the second paired
// effect from the first; rates always use the exposure in the resampled block.
export function contrast(...groups) {
  assert(groups.length === 2 || groups.length === 4);
  const seeds = groups[0].map(row => row.seed);
  assert.equal(new Set(seeds).size, seeds.length);
  for (const rows of groups) assert.deepEqual(rows.map(row => row.seed), seeds);
  const indices = seeds.map((_, i) => i);
  const { metrics, experiment } = groups[0][0], rates = ratesFor(metrics, experiment);
  assert(groups.every(rows => rows.every(row => row.experiment === experiment)), "Incompatible experiment selectors");
  return Object.fromEntries([...new Set([...Object.keys(metrics), ...Object.keys(rates)])].map(key => {
    const rate = Object.hasOwn(rates, key) ? rates[key] : null;
    const exposure = rate && extensions.includes(experiment) ? extensionRates[key][1] : null;
    const complete = indices.map(i => exposure ? groups.every(rows => rows[i].metrics[exposure] != null) &&
      groups.some(rows => rows[i].metrics[exposure] > 0) : !!rate || groups.every(rows => rows[i].metrics[key] != null));
    const n = complete.filter(Boolean).length;
    function effect(block) {
      const paired = block.filter(i => complete[i]);
      if (!paired.length) return null;
      const values = groups.map(rows => {
        const sum = field => paired.reduce((s, i) => s + rows[i].metrics[field], 0);
        return rate ? rate(sum) : sum(key) / paired.length;
      });
      if (values.includes(null)) return null;
      return (values[1] - values[0]) - (groups.length === 4 ? values[3] - values[2] : 0);
    }
    const delta = effect(indices);
    const ci95 = n > 1 && delta != null ? bootstrap(indices, "review-bootstrap", 1000, .05, effect, nearestRank) : null;
    const denominators = exposure ? groups.map(rows => rows.every(row => row.metrics[exposure] == null) ? null :
      rows.reduce((total, row) => total + (row.metrics[exposure] ?? 0), 0)) : null;
    return [key, { n, delta, ci95, ...(denominators && { denominators }) }];
  }));
}

export function study(count = 16) {
  const seeds = Array.from({ length: count }, (_, i) => `review-${i}`);
  const runs = Object.fromEntries(Object.entries(cases).map(([name, options]) => [name, seeds.map(seed => run(seed, options))]));
  assert.deepEqual(runs.fixedScope, runs.fixedNoAgentBriefing);
  const means = Object.fromEntries(Object.entries(runs).map(([name, rows]) => [name, scorecard(rows)]));
  const comparisons = Object.fromEntries(Object.keys(cases).filter(name => name !== "baseline")
    .map(name => [name, contrast(runs.baseline, runs[name])]));
  const interaction = contrast(runs.largerBudget, runs.bothHigher, runs.baseline, runs.higherPay);
  return { seeds: count, cases, means, comparisons, interaction, runs };
}

export function report(data) {
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: import.meta.dirname, encoding: "utf8" }).trim();
  console.log(JSON.stringify({ commit, node: process.version, ...data }));
}

function burstStudy() {
  const seeds = Array.from({ length: 16 }, (_, i) => `review-${i}`);
  const rng = random("burst-bootstrap");
  const mean = rows => rows.reduce((sum, x) => sum + x, 0) / rows.length;
  function paired(rows, control) {
    return Object.fromEntries(Object.keys(rows[0].metrics).map(key => {
      const differences = rows.flatMap(({ metrics }, i) => {
        const a = metrics[key], b = control[i].metrics[key];
        return a == null || b == null ? [] : [a - b];
      });
      if (!differences.length) return [key, null];
      const draws = Array.from({ length: 1000 }, () =>
        mean(differences.map(() => differences[Math.floor(rng() * differences.length)]))).sort((a, b) => a - b);
      return [key, { pairs: differences.length, delta: mean(differences), interval95: [draws[24], draws[974]] }];
    }));
  }
  const results = {};
  for (const experiment of ["scheduled", "live"]) {
    const arms = { control: { burstStrengthPercent: 0 }, half: { burstStrengthPercent: 50 }, full: { burstStrengthPercent: 100 },
      distributedControl: { distributed: true, burstStrengthPercent: 0 }, distributed: { distributed: true }, strongerTests: { coverage } };
    const runs = Object.fromEntries(Object.entries(arms).map(([name, options]) => [name, seeds.map(seed =>
      run(seed, { experiment, fixed: true, burstStrengthPercent: 100, ...options }))]));
    if (experiment === "scheduled") {
      const samples = row => row.samples;
      assert.deepEqual(runs.full.map(samples), runs.strongerTests.map(samples));
      // Region names key the fault draws, so compare each layout to its own control.
      assert.deepEqual(runs.distributedControl, runs.distributed);
    }
    results[experiment] = Object.fromEntries(Object.entries(runs).map(([name, rows]) => {
      const reference = name === "strongerTests" ? "full" : name === "distributed" ? "distributedControl" : "control";
      return [name, { reference, paired: paired(rows, runs[reference]), rows }];
    }));
  }
  console.log(JSON.stringify({ seeds, results }));
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { bursts: { type: "boolean" }, trace: { type: "string" }, case: { type: "string" } } });
  if (values.bursts) {
    assert(values.trace === undefined && values.case === undefined, "--bursts cannot be combined with --trace or --case");
    burstStudy();
  } else if (values.trace !== undefined) {
    const name = values.case ?? "baseline", trace = [];
    assert(values.trace && Object.hasOwn(cases, name), "Expected --trace SEED and a known --case");
    report({ name, options: cases[name], ...run(values.trace, cases[name], trace), trace });
  } else {
    assert(values.case === undefined, "--case requires --trace SEED");
    report(study());
  }
}
