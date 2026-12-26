/* global CracktroSim */
// Real campaign adapter; illustrative players. A worker step is one simulated day.
const metrics = ["arrived","qualified","remaining","spent","operations","offers","applied","won","competence",
  "fit","progression","learning","stability","recoveryDays","oscillation","frequency","novelty","diversity",
  "leverage","sustainable","irrecoverable"];
// All matched trials share the browser's study results quota. Keep the full replay, not just the winning score.
async function snapshot(trial) {
  const { trace, ...state } = trial.state();
  const compressed = new Blob([trace]).stream().pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
  return { ...state, traceGzip: bytes.toBase64() };
}
CracktroSim.simulator({
  service: "repotown.study.v1.AdaptiveDirector", model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: { policy: [1, "string"] },
    State: { ...Object.fromEntries(metrics.map((key,i) => [key, [i+1, "double"]])),
      player: [22, "string"], workload: [23, "string"], traceGzip: [24, "string"], measurementVersion: [25, "uint32"] },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const [{ default: town }, { directorTown, startDirectorPolicy }] = await Promise.all([
      import("../../engine/modules/index.js"), import("./director-town.js"),
    ]);
    const { data, game } = directorTown(seed);
    const world = town.createWorld(data, game);
    const trial = startDirectorPolicy(world, config);
    return { world, trial, state: await snapshot(trial) };
  },
  async step(run, { time }) {
    const { world } = run;
    for (let i = 0; i < 600; i++) world.step();
    if (world.frame !== (time + 1) * 600) throw new Error("Missed director cutoff");
    if (world.errors.length) throw new Error(world.errors[0].message);
    const board = world.playbooks.snapshot();
    if (board?.error) throw new Error(board.error);
    run.state = await snapshot(run.trial);
  },
  publicState: ({ state }) => state,
});
