// The recipe is trusted alongside its model. Resolve it relative to the recipe, not the page or cwd.
export function trials({ model, steps, batchSteps = steps, seeds, arms }, recipeURL) {
  if (typeof model !== "string" || !model.endsWith(".js")) throw new Error("Expected a .js model");
  const uint = n => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
  if (!uint(steps) || !steps) throw new Error("Expected a positive uint32 step count");
  if (!uint(batchSteps) || !batchSteps) throw new Error("Expected a positive uint32 batch size");
  if (!Array.isArray(seeds) || !seeds.length || !seeds.every(uint)) throw new Error("Expected uint32 seeds");
  if (!arms || typeof arms !== "object" || Array.isArray(arms) || !Object.keys(arms).length) {
    throw new Error("Expected named study arms");
  }
  return Object.entries(arms).flatMap(([arm, config]) => {
    if (!arm.trim() || !config || typeof config !== "object" || Array.isArray(config)) {
      throw new Error("Expected an arm name and config object");
    }
    return seeds.map(seed => ({ model: new URL(model, recipeURL).href, arm, config, seed, steps, batchSteps }));
  });
}

// WatchState may arrive after the Step response. Never report an earlier frame.
export async function advance(sim, count, batchSteps = count) {
  let step = sim.position.step;
  const target = step + count;
  // Each worker request has its own deadline. Track acknowledgements, not potentially stale snapshots.
  while (step < target) {
    const batch = Math.min(batchSteps, target - step);
    const { position } = await sim.step(batch);
    step += batch;
    if (position.step !== step) throw new Error(`Stopped at step ${position.step}, expected ${step}`);
  }
  return waitForSnapshot(sim, target);
}

// Reset and Step acknowledgements can both precede their WatchState snapshot.
export async function waitForSnapshot(sim, target) {
  /** @type {(() => void) | undefined} */
  let off;
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`Missing snapshot at step ${target}`)), 5000);
      off = sim.subscribe(snapshot => {
        if (snapshot.runId === sim.runId && snapshot.position.step === target) resolve(snapshot);
      });
    });
  } finally { off?.(); clearTimeout(timer); }
}

export async function observeTrial(sim, steps, batchSteps, trajectory) {
  if (!trajectory) return advance(sim, steps, batchSteps);
  const states = [];
  let frame;
  for (let i = 0; i < steps; i++) {
    frame = await advance(sim, 1);
    states.push(frame.state);
  }
  return { ...frame, states };
}
