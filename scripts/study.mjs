import { glob, mkdir, readFile, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { Worker } from "node:worker_threads";
import CracktroSim from "../public/cracktro/sim.js";
import { observeTrial, trials } from "../public/cracktro/studies/study.js";
import { catalog, resolveStudy, shareLink, studyId } from "../public/studies.js";
import { isMain } from "../src/is-main.mjs";
import { serve } from "../src/runtime/browser.mjs";

function nodeWorker(model) {
  const thread = new Worker(new URL("./study-worker.mjs", import.meta.url), { workerData: model, execArgv: [] });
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

export async function run({ model, arm, seed, config, steps, batchSteps = steps, trajectory = false }) {
  if (!model.startsWith("file:")) throw new Error("Study models must be local files");
  const worker = nodeWorker(model);
  const sim = CracktroSim.create({ worker: () => worker, config, seed, timeout: 60000 });
  try {
    await sim.ready;
    const { position, state, states } = await observeTrial(sim, steps, batchSteps, trajectory);
    return { arm, seed, config, position, state, ...(trajectory && { states }) };
  } catch (error) {
    throw new Error(`${arm} (seed ${seed}): ${error.message}`, { cause: error });
  } finally {
    await sim.close();
    // Browser terminate() is synchronous; Node must finish exiting before reusing this slot.
    await worker.exited;
  }
}

export async function study(file, jobs = availableParallelism()) {
  if (catalog.has(file)) {
    const { design, url } = await resolveStudy(file);
    return runTrials(design, url, jobs);
  }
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

const registry = ".repotown/studies";
const readEntry = async file => JSON.parse(await readFile(file, "utf8"));

async function lookup(id) {
  if (id.endsWith(".json")) return resolveStudy(await readEntry(id));
  if (catalog.has(id)) return resolveStudy(id);
  if (!studyId.test(id)) throw new Error(`Invalid study ID: ${id}`);
  const file = `${registry}/${id}.json`;
  const spec = await readEntry(file).catch(error => {
    if (error.code === "ENOENT") throw new Error(`Unknown study: ${id}`);
    throw error;
  });
  if (spec.id !== id) throw new Error(`Expected study ID ${id} in ${file}`);
  return resolveStudy(spec);
}

async function main() {
  if (process.argv[2] === "twin") {
    const { twinCLI } = await import("./empirical/twin-cli.mjs");
    return twinCLI(process.argv.slice(3));
  }
  if (process.argv[2] === "research") {
    const { researchCLI } = await import("./empirical/research.mjs");
    return researchCLI(process.argv.slice(3), run);
  }
  if (process.argv[2] === "pilot") {
    const { pilotCLI } = await import("./empirical/pilot.mjs");
    return pilotCLI(process.argv.slice(3));
  }
  if (process.argv[2] === "predictive") {
    const { predictiveCLI } = await import("./empirical/predictive.mjs");
    return predictiveCLI(process.argv.slice(3));
  }
  if (process.argv[2] === "adequacy") {
    const { adequacyCLI } = await import("./empirical/adequacy.mjs");
    return adequacyCLI(process.argv.slice(3));
  }
  if (process.argv[2] === "reconstruct") {
    const { continuationCLI } = await import("./empirical/continuation.mjs");
    return continuationCLI(process.argv.slice(3));
  }
  if (process.argv[2] === "intervene") {
    const { interveneCLI } = await import("./empirical/policy-rollout.mjs");
    return interveneCLI(process.argv.slice(3));
  }
  if (process.argv[2] === "calibrate") {
    const { calibrateCLI } = await import("./empirical/enterprise.mjs");
    return calibrateCLI(process.argv.slice(3));
  }
  if (process.argv[2] === "forecast") {
    const { forecastCLI } = await import("./forecast.mjs");
    return forecastCLI(process.argv.slice(3), run);
  }
  if (process.argv[2] === "optimize") {
    const { optimizeCLI } = await import("./optimize.mjs");
    return optimizeCLI(process.argv.slice(3), run);
  }
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    jobs: { type: "string" }, preview: { type: "boolean" },
  } });
  const [command, id] = positionals;
  const jobs = values.jobs === undefined ? availableParallelism() : Number(values.jobs);
  if (!values.preview && command === "run" && positionals.length === 2) {
    const { design, url } = await lookup(id);
    for (const row of await runTrials(design, url, jobs)) console.log(JSON.stringify(row));
    return;
  }
  if (!values.preview && positionals.length === 1 && command !== "list") {
    for (const row of await study(command, jobs)) console.log(JSON.stringify(row));
    return;
  }
  if (values.jobs !== undefined) throw new Error("--jobs is only available when running trials");
  if (values.preview && positionals.length <= 1) {
    const hash = command ? new URL(shareLink((await lookup(command)).spec)).hash : "";
    const server = await serve(fileURLToPath(new URL("../public/", import.meta.url)));
    console.log(`http://127.0.0.1:${server.address().port}/studies.html${hash}`);
  } else if (!values.preview && command === "list" && positionals.length === 1) {
    for (const entry of catalog.values()) console.log(`${entry.id}\t${entry.title}`);
    const ids = [];
    for await (const file of glob("*.json", { cwd: registry })) ids.push(file.slice(0, -5));
    for (const name of ids.sort()) {
      if (catalog.has(name)) throw new Error(`Duplicate study: ${name}`);
      const { entry } = await lookup(name);
      console.log(`${name}\t${entry.title} (local)`);
    }
  } else if (!values.preview && command === "register" && positionals.length === 2) {
    const { spec } = await resolveStudy(await readEntry(id));
    if (catalog.has(spec.id)) throw new Error(`Duplicate study: ${spec.id}`);
    await mkdir(registry, { recursive: true });
    const file = `${registry}/${spec.id}.json`;
    await writeFile(file, JSON.stringify(spec, null, 2) + "\n", { flag: "wx" });
    console.log(file);
  } else if (!values.preview && ["show", "share"].includes(command) && positionals.length === 2) {
    const { entry, spec, design } = await lookup(id);
    console.log(command === "share" ? shareLink(spec) : JSON.stringify({ ...entry, ...spec, ...design }, null, 2));
  } else {
    throw new Error("Usage: npm run study -- list | register entry.json | show ID | share ID | run ID|entry.json [--jobs N] | calibrate calibrated-enterprise|benchmark|weekly-rollout|input.json [--aggregate|--forecast|--grower|--sbc N [--jobs N]|--score FILE] [--out FILE] | intervene reviews [--score frozen.json [--aggregate]] --out FILE | intervene fit.json plan.json --out FILE | intervene --score frozen.json outcomes.json --out FILE | forecast NAME|spec.json [--jobs N] [--checkpoint FILE] [--resume] [--optimize] | optimize director|rollout|observability|change|deliberation|automation|robust-director|robust-rollout|online-director|online-rollout|spec.json [--jobs N] [--checkpoint FILE] [--resume] | optimize --replay proposal.json [--case INDEX] | recipe.json [--jobs N] | --preview [ID]");
  }
}

if (isMain(import.meta.url)) await main();
