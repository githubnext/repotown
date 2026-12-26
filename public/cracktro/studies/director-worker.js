import town from "../../engine/modules/index.js";
import { directorTown } from "./director-town.js";

// All matched trials share the browser's results quota. Keep the full replay, not just the winning score.
async function snapshot(trial) {
  const { trace, ...state } = trial.state();
  const compressed = new Blob([trace]).stream().pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
  return { ...state, traceGzip: bytes.toBase64() };
}

export async function start(seed, config, policy) {
  const { data, game } = directorTown(seed);
  const slots = config.experiment && JSON.parse(config.experiment).runnerSlots;
  if (slots) game.simulation = { ...game.simulation, runnerSlots: slots };
  const world = town.createWorld(data, game);
  const trial = policy(world, config);
  return {
    state: await snapshot(trial),
    async advance(time) {
      for (let i = 0; i < 600; i++) world.step();
      if (world.frame !== (time + 1) * 600) throw new Error("Missed director cutoff");
      if (world.errors.length) throw new Error(world.errors[0].message);
      const board = world.playbooks.snapshot();
      if (board?.error) throw new Error(board.error);
      this.state = await snapshot(trial);
    },
  };
}
