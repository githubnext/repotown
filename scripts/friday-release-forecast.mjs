import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { forecast } from "../public/forecast/engine.js";
import spec from "../public/cracktro/studies/friday-release-forecast.json" with { type: "json" };
import { fridayPolicies } from "../public/cracktro/studies/friday-release-model.js";
import { revision } from "./optimize.mjs";
import { run } from "./study.mjs";
import { isMain } from "../src/is-main.mjs";

const model = new URL("../public/cracktro/studies/friday-release.js", import.meta.url).href;
const metrics = ["customerMinutes", "pending", "humanHours", "deskMinutes", "unrecovered"];

function sourceRevision() {
  const hash = createHash("sha256").update(revision());
  for (const file of ["../public/cracktro/studies/friday-release.js", "./friday-release-forecast.mjs"])
    hash.update(file).update("\0").update(readFileSync(new URL(file, import.meta.url))).update("\0");
  return `Friday Release forecast · ${process.version} · sha256:${hash.digest("hex")}`;
}

export async function forecastFriday(design = spec, options = {}) {
  const evaluate = async ({ config, seeds, steps }) => {
    if (Object.keys(config).length !== 1 || !Object.hasOwn(fridayPolicies, config.policy))
      throw new Error("Invalid Friday forecast policy");
    const result = await run({ model, arm: config.policy, seed: seeds.exogenous, config, steps, trajectory: true });
    if (result.position.step !== steps || result.states.length !== steps)
      throw new Error("Incomplete Friday forecast trajectory");
    return result.states.map(state => Object.fromEntries(metrics.map(metric => [metric, state[metric]])));
  };
  return forecast(design, evaluate, options);
}

if (isMain(import.meta.url)) {
  const { values, positionals } = parseArgs({ options: { jobs: { type: "string" } } });
  const jobs = Number(values.jobs ?? 1);
  if (positionals.length || !Number.isSafeInteger(jobs) || jobs < 1 || jobs > 64)
    throw new Error("Usage: node scripts/friday-release-forecast.mjs [--jobs N]");
  const progress = (done, total) => process.stderr.write(`Friday forecast: ${done}/${total} matched blocks\n`);
  console.log(JSON.stringify(await forecastFriday(spec, { source: sourceRevision(), jobs, progress }), null, 2));
}
