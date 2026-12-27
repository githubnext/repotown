/* global CracktroSim */
CracktroSim.simulator({
  service: "repotown.study.v1.ReviewGates",
  model: "fixed-step",
  capabilities: { deterministic: true },
  dt: 8,
  types: {
    Config: { requiredReviewers: [1, "uint32"], staff: [2, "uint32", "optional"], demand: [3, "uint32", "optional"] },
    State: {
      merged: [1, "uint32"], open: [2, "uint32"], reviews: [3, "uint32"],
      reviewSeconds: [4, "uint32"], defectiveMerges: [5, "uint32"],
      latencyHours: [6, "double"],
    },
  },
  config: "Config",
  state: "State",
  async init({ requiredReviewers, ...config }, { seed }) {
    if (![1, 2].includes(requiredReviewers)) throw new Error("Expected one or two required approvals");
    const [{ default: town }, { reviewTown }] = await Promise.all([
      import("../../engine/modules/index.js"), import("./review-town.js"),
    ]);
    const { data, game, playbooks } = reviewTown(seed, requiredReviewers, config);
    const world = town.createWorld(data, game);
    for (const { manifest, developers } of playbooks) {
      world.playbooks.enable(town.playbooks.find(book => book.id === manifest), developers);
    }
    const first = new Map();
    world.on("pull:reviewed", ({ id }) => {
      if (!first.has(id)) first.set(id, world.playbooks.room().now / 3600 - 9);
    });
    return { world, first, demand: data.pulls.length };
  },
  step({ world }, { time, dt }) {
    for (let tick = 0; tick < dt * 10; tick++) world.step();
    if (world.playbooks.room().now !== (9 + time + dt) * 3600) throw new Error("Missed review cutoff");
  },
  publicState({ world, first, demand }) {
    const { merges, reviews, reviewSeconds, defectiveMerges } = world.playbooks.snapshot().stats;
    const open = world.model.entities.filter(e => e.kind === "pull" && e.state === "open").length;
    if (open + merges !== demand) throw new Error("Unaccounted pull requests");
    const cutoff = world.playbooks.room().now / 3600 - 9;
    const latencyHours = ([...first.values()].reduce((s, v) => s + v, 0) + (demand - first.size) * cutoff) / demand;
    return { merged: merges, open, reviews, reviewSeconds, defectiveMerges, latencyHours };
  },
});
