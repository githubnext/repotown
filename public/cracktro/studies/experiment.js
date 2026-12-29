/* global CracktroSim */
// One step is a complete trial. Each family exposes only its own terminal observations.
const fields = [
  "merges", "open", "unsubmitted", "escaped", "paid", "cappedHours", "reviews", "repairs",
  "submissions", "collisions", "unreviewed", "firstDaySubmissions", "initial", "test", "removed",
  "initialRisk", "managedMerges", "defectiveMerges", "pending", "prTests", "retries", "principal",
  "clean", "flowPct", "interruptions", "recoveryHours", "attempts", "execution", "unresolved",
  "value", "delivered", "children", "compute", "handoffs", "objectives", "exposed", "affected",
  "failed", "cost", "backlog", "cleanMerges", "activeMinutes", "humanMinutes", "agentMinutes",
  "incidents", "deployments", "frozenHours", "operationalHours", "featureHours", "nightPages",
  "debt", "maintenance", "output", "capacity", "cancelled", "reserved", "served", "unserved",
  "cappedSeconds", "botPosts", "botReadSeconds", "reviewSeconds", "arrivals", "samples", "bytes",
  "exposureMinutes", "customerMinutes", "breadth", "observedBreadth", "residual", "merged",
  "reports", "recognized", "contained", "investigatorMinutes", "falseSuspicion",
];

CracktroSim.simulator({
  service: "repotown.study.v1.Experiment", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: { panel: [1, "string"], policy: [2, "string"] },
    State: { townSeed: [1, "string"], ...Object.fromEntries(fields.map((name, i) => [name, [i + 2, "double", "optional"]])) },
  },
  config: "Config", state: "State",
  async init({ panel, policy }, { seed }) {
    if (panel === "production" || panel === "feedback") {
      const { scenarios, run, feedback } = await import("../../engine/modules/studies/production-study.js");
      const townSeed = `production-${seed}`;
      if (panel === "feedback") {
        const match = /^(accumulate|repay)-([1248])$/.exec(policy);
        if (!match) throw new Error(`Unknown feedback arm: ${policy}`);
        return { townSeed, trial: () => feedback(townSeed, Number(match[2]), match[1] === "repay").metrics };
      }
      if (!Object.hasOwn(scenarios, policy)) throw new Error(`Unknown production scenario: ${policy}`);
      return { townSeed, trial: () => run(townSeed, scenarios[policy]).metrics };
    }
    if (panel === "repair") {
      const { arms, run } = await import("../../engine/modules/studies/repair-study.js");
      if (!Object.hasOwn(arms, policy)) throw new Error(`Unknown repair arm: ${policy}`);
      const townSeed = `repair-development-${seed}`;
      return { townSeed, trial: () => run(townSeed, arms[policy]).metrics };
    }
    const { default: inputs } = await import("../../engine/experiment-inputs.json", { with: { type: "json" } });
    if (!Object.hasOwn(inputs, panel) || !Object.hasOwn(inputs[panel].policies, policy))
      throw new Error(`Unknown experiment arm: ${panel}/${policy}`);
    const options = inputs[panel].policies[policy];
    if (options.experiment === "phishing-epidemic") {
      const { epidemicPair } = await import("../../engine/modules/ecosystem/phishing-epidemic.js");
      const { experiment, ...settings } = options;
      const townSeed = String(seed);
      return { townSeed, trial() {
        const pair = epidemicPair(Number(townSeed), settings);
        for (let day = 0; day < 14; day++) pair.advance();
        return pair.measures();
      } };
    }
    const townSeed = inputs[panel].seeds[seed] ?? `${panel}:additional:${seed}`;
    if (options.experiment === "silent-dependency") {
      const { dependencyTrial } = await import("../../engine/modules/ecosystem/silent-dependency.js");
      return { townSeed, trial: () => dependencyTrial(townSeed, options) };
    }
    if (options.experiment === "rollout-policy") {
      const { runRollout } = await import("../../engine/modules/rollout-trial.js");
      return { townSeed, trial: () => runRollout(townSeed, options) };
    }
    if (options.experiment === "flow") {
      const { runFlow } = await import("../../engine/modules/studies/flow-study.js");
      return { townSeed, trial: () => runFlow(townSeed, options).metrics };
    }
    const { run } = await import("../../engine/modules/studies/playbook-study.js");
    return { townSeed, trial: () => run(townSeed, options).metrics };
  },
  step(row) {
    const metrics = row.trial();
    row.state = Object.fromEntries(fields.filter(name => metrics[name] != null).map(name => [name, metrics[name]]));
  },
  publicState: ({ townSeed, state }) => ({ townSeed, ...state }),
});
