/* global CracktroSim */
// Illustrative: a fixed PR burst, synthetic failures and a shared review team.
CracktroSim.simulator({
  service: "repotown.study.v1.GreenStorm",
  model: "fixed-step",
  capabilities: { deterministic: true },
  dt: 1,
  types: {
    Config: { town: [1, "string"], policy: [2, "string"], runnerSlots: [3, "uint32", "optional"] },
    State: {
      completed: [1, "uint32"], first: [2, "uint32"], green: [3, "uint32"], attempts: [4, "uint32"],
      runnerWait: [5, "uint32"], execution: [6, "uint32"], investigation: [7, "uint32"], reviews: [8, "uint32"],
      flakes: [9, "uint32"], code: [10, "uint32"], incidents: [11, "string", "repeated"],
      quarantined: [12, "uint32"], escalated: [13, "uint32"], remaining: [14, "uint32"],
    },
  },
  config: "Config",
  state: "State",
  async init(config, { seed }) {
    const [{ default: town }, { greenStormTown }] = await Promise.all([
      import("../../engine/modules/index.js"), import("./green-storm-town.js"),
    ]);
    const { data, game, playbooks } = greenStormTown(seed, config);
    const world = town.createWorld(data, game);
    for (const { manifest, developers } of playbooks) {
      world.playbooks.enable(typeof manifest === "string" ? town.playbooks.find(book => book.id === manifest) : manifest, developers);
    }
    return world;
  },
  step(world, { time, dt }) {
    for (let tick = 0; tick < dt * 10; tick++) world.step();
    if (world.playbooks.room().now !== (9 + time + dt) * 3600) throw new Error("Missed Green Storm cutoff");
  },
  publicState(world) {
    const { recovery, stats } = world.playbooks.snapshot();
    const { episodes, metrics, remaining } = recovery;
    const { attempts, runnerWait, execution, investigation, quarantined } = metrics;
    const count = predicate => episodes.filter(predicate).length;
    // Count only initial diagnoses: repeated failures on a single PR are not a shared outage.
    return {
      completed: count(e => e.first !== null), first: count(e => e.first === "success"),
      green: count(e => e.eventual === "success"), attempts, runnerWait, execution, investigation, reviews: stats.reviews,
      flakes: count(e => e.attempts[0].failureClass === "flake"),
      code: count(e => e.attempts[0].failureClass === "code"),
      incidents: episodes.flatMap(e => e.attempts[0].incident ? [e.attempts[0].incident.id] : []),
      quarantined, escalated: count(e => e.action === "escalate"), remaining,
    };
  },
});
