import { readFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { Worker } from "node:worker_threads";
import "../public/cracktro/sim.js";
import { advance, trials } from "../public/cracktro/studies/study.js";
import { isMain } from "../src/is-main.mjs";
import { serve } from "../src/runtime/browser.mjs";

function nodeWorker(model) {
  const thread = new Worker(new URL("./study-worker.mjs", import.meta.url), { workerData: model });
  const events = new EventTarget();
  const exited = new Promise(resolve => thread.once("exit", resolve));
  thread.on("message", data => events.dispatchEvent(new MessageEvent("message", { data })));
  thread.on("error", error => events.dispatchEvent(Object.assign(new Event("error"), { error })));
  thread.on("messageerror", () => events.dispatchEvent(new Event("messageerror")));
  return Object.assign(events, {
    exited,
    postMessage: message => thread.postMessage(message),
    terminate: () => thread.terminate(),
  });
}

async function run({ model, arm, seed, config, steps }) {
  if (!model.startsWith("file:")) throw new Error("Study models must be local files");
  const worker = nodeWorker(model);
  const sim = globalThis.CracktroSim.create({ worker: () => worker, config, seed });
  try {
    await sim.ready;
    const { position, state } = await advance(sim, steps);
    return { arm, seed, config, position, state };
  } catch (error) {
    throw new Error(`${arm} (seed ${seed}): ${error.message}`, { cause: error });
  } finally {
    await sim.close();
    // Browser terminate() is synchronous; Node must finish exiting before reusing this slot.
    await worker.exited;
  }
}

export async function study(file, jobs = availableParallelism()) {
  const recipe = pathToFileURL(file);
  return runTrials(null, recipe, jobs);
}

export async function runTrials(input, recipe, jobs) {
  if (!Number.isSafeInteger(jobs) || jobs < 1) throw new Error("--jobs must be a positive integer");
  const runs = trials(input ?? JSON.parse(await readFile(recipe, "utf8")), recipe);
  const results = [];
  const queue = runs.entries();
  let failure;
  async function consume() {
    for (const [index, trial] of queue) {
      if (failure) return;
      try { results[index] = await run(trial); }
      catch (error) { failure ??= error; return; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(jobs, runs.length) }, consume));
  if (failure) throw failure;
  return results;
}

if (isMain(import.meta.url)) {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    jobs: { type: "string" }, preview: { type: "boolean" },
  } });
  if (values.preview && !positionals.length && values.jobs === undefined) {
    const server = await serve(fileURLToPath(new URL("../public/cracktro/", import.meta.url)));
    console.log(`http://127.0.0.1:${server.address().port}/studies/dummy.html`);
  } else if (!values.preview && positionals.length === 1) {
    const rows = await study(positionals[0], values.jobs === undefined ? undefined : Number(values.jobs));
    for (const row of rows) console.log(JSON.stringify(row));
  } else {
    throw new Error("Usage: npm run study -- recipe.json [--jobs N] | --preview");
  }
}
