import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { generatePortfolio } from "../src/engine/portfolio-generator.js";
import { createPortfolio } from "../src/engine/portfolio.js";

const sizes = [[5, 10], [50, 100], [500, 1000], [5000, 5000], [50000, 10000]];
const slots = 16;
if (process.argv.length === 2) {
  for (const [repositories, developers] of sizes) {
    const measure = mode => JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url),
      String(repositories), String(developers), mode], { encoding: "utf8" }));
    const reference = measure("operational"), aggregate = measure("aggregate");
    console.log(JSON.stringify({ repositories, developers, slots, reference, aggregate,
      absoluteValueError: Math.abs(aggregate.value - reference.value) }));
  }
} else {
  const [, , repos, people, fidelity] = process.argv;
  const config = generatePortfolio({ seed: 42, repositories: Number(repos), developers: Number(people), archetype: "enterprise" });
  for (const r of config.repositories) Object.assign(r, { fidelity, meanEffort: 2, meanCI: 3 });
  const start = performance.now();
  const simulation = createPortfolio(config);
  simulation.run(slots);
  const ms = performance.now() - start;
  const { events, value } = simulation.report();
  console.log(JSON.stringify({ ms: Math.round(ms), peakKiB: process.resourceUsage().maxRSS,
    events, perSecond: Math.round(1000 * events / ms), value }));
}
