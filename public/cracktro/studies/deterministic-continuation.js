/* global CracktroSim */
const metrics = ["comparisons", "bytes", "residual", "duplicates", "product", "cash"];
CracktroSim.simulator({
  service: "repotown.study.v1.DeterministicContinuation", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: { placement: [1, "string"], action: [2, "string"] },
    State: { ...Object.fromEntries(metrics.map((name, i) => [name, [i + 1, "double"]])), evidence: [7, "string"] },
  },
  config: "Config", state: "State",
  async init({ placement, action }, { seed }) {
    if (!["single", "multiple", "random"].includes(placement) || !["baseline", "hire", "actions", "assist"].includes(action))
      throw new Error("Unknown continuation treatment");
    const { continuationPanel } = await import("./continuation-panel.js");
    return { run: () => continuationPanel(seed, placement, action),
      state: { ...Object.fromEntries(metrics.map(key => [key, 0])), evidence: "" } };
  },
  step(panel) { panel.state = panel.run(); },
  publicState(panel) { return panel.state; },
});
