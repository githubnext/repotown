/* global CracktroSim */
import { trustConfig } from "./developer-schema.js";

CracktroSim.simulator({
  service: "repotown.study.v1.AITrust",
  model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: trustConfig,
    State: { delegations: [1, "uint32"], verified: [2, "uint32"], trust: [3, "uint32"], distrust: [4, "uint32"],
      failures: [5, "uint32"], merges: [6, "uint32"], debt: [7, "uint32"], value: [8, "double"],
      backlog: [9, "uint32"], metrics: [10, "string"], net: [11, "double"],
      cognitiveParticipation: [12, "double"] },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const [{ default: town }, scenario] = await Promise.all([
      import("../../engine/modules/index.js"), import("./ai-trust-town.js"),
    ]);
    const { data, game, playbooks } = scenario.aiTrustTown(seed, config);
    const world = town.createWorld(data, game);
    for (const { manifest, developers } of playbooks)
      world.playbooks.enable(town.playbooks.find(b => b.id === manifest), developers);
    return { town, world, seed, config, scenario };
  },
  step({ town, world, seed, config, scenario }, { time }) {
    scenario.advanceTrust(town, world, seed, config, time);
  },
  publicState({ world, scenario }) { return scenario.trustObservation(world); },
});
