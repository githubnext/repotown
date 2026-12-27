import assert from "node:assert/strict";
import { generateEcosystem } from "../src/engine/ecosystem/network.js";
import { createEcosystem } from "../src/engine/ecosystem/simulation.js";

for (const size of [10, 100, 1000, 10000]) {
  const start = performance.now();
  const graph = generateEcosystem({ size, seed: 7, distributions: { mode: "automated" } });
  for (const r of graph.repositories) Object.assign(r.policy, { autoMerge: true, autoDeploy: true });
  const e = createEcosystem(graph), ready = performance.now();
  e.publish("pkg-0", { version: "1.0.1", capabilities: ["api"] }, "maintainer");
  e.advanceTo(7 * 1440);
  const end = performance.now();
  const { opened, merged, blocked } = e.metrics();
  assert(opened > 0 && opened <= size && merged === opened && !blocked);
  assert(e.view().history.length <= 2048);
  console.log(JSON.stringify({ size, opened, merged, initMs: Math.round(ready - start),
    weekMs: Math.round(end - ready), rssMiB: Math.round(process.memoryUsage.rss() / 2 ** 20) }));
}
