/* global CracktroSim */
// Illustrative: weekly synthetic intake, assumed costs and common-cause variance.
const controls = ["strategy", "rollout", "size", "stacks", "models", "siblings", "harness", "instructions",
  "evidence", "infrastructure", "local", "memory", "intensity", "evidenceShare", "adoption", "turnover",
  "reserve", "budget", "pace", "hhi", "limit", "minChecks", "heldOut"];
const metrics = ["week", "offered", "delivered", "spent", "operating", "hours", "efficiency", "backlog", "open",
  "loss", "peakLoss", "affected", "peakRecovery", "saturated", "threshold", "shortfall", "lossHHI",
  "hhi", "diversity", "evidenceHHI", "nominal", "effective", "overlap", "agreement", "joint", "cofailure",
  "automated", "escaped", "mistakes", "caught", "integration", "conflicts", "closed", "switches", "upgrades",
  "rollbacks", "migrationCost", "timeToDiversity", "rebuildCost", "reserveUses", "reserveCost", "adopted",
  "maintenance", "learningQueue", "held", "concurrent"];
CracktroSim.simulator({
  service: "repotown.study.v1.Monoculture", model: "fixed-step", dt: 1, capabilities: { deterministic: true },
  types: {
    Config: Object.fromEntries(controls.map((k, i) => [k, [i + 1, i < 2 ? "string" : "uint32", "optional"]])),
    State: Object.fromEntries(metrics.map((k, i) => [k, [i + 1, "double"]])),
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { monoculture } = await import("../../engine/modules/ecosystem/monoculture.js");
    return monoculture(seed, config);
  },
  step(model) { model.advance(); },
  publicState(model) {
    const row = model.measures();
    return Object.fromEntries(metrics.map(k => [k, row[k]]));
  },
});
