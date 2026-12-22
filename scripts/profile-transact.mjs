// Attribute server `transact` CPU samples in test/bench.mjs. Run `node scripts/build.mjs` first.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** @type {Record<string, [string, string]>} */
const callees = {
  applyOps: ["applyOps", "/net/store.js"],
  dataOf: ["dataOf", "/net/store.js"],
  overlay: ["overlay", "/net/store.js"],
  update: ["update", "/world.js"],
  normalize: ["normalize", "/model.js"],
  layout: ["layout", "/layout.js"],
  commit: ["commit", "/net/server.js"],
  syncLots: ["syncLots", "/net/server.js"],
};
const matches = (node, [name, path]) =>
  node.callFrame.functionName === name && node.callFrame.url.endsWith(path);
const summarize = values => {
  const [min, median, max] = values.toSorted((a, b) => a - b);
  return `${median.toFixed(1)}% (spread ${median ? ((max - min) / median * 100).toFixed(1) + "%" : "n/a"})`;
};

function attribute(profile) {
  const nodes = new Map(profile.nodes.map(node => [node.id, node]));
  const parents = new Map();
  for (const node of profile.nodes) for (const child of node.children || []) parents.set(child, node.id);
  const counts = Object.fromEntries(Object.keys(callees).map(name => [name, [0, 0]]));
  let total = 0;
  for (const id of profile.samples) {
    const stack = [];
    for (let current = id; nodes.has(current); current = parents.get(current)) stack.push(nodes.get(current));
    if (!stack.some(node => matches(node, ["transact", "/net/server.js"]))) continue;
    total++;
    for (const [name, target] of Object.entries(callees)) {
      if (stack.some(node => matches(node, target))) counts[name][0]++;
      if (matches(stack[0], target)) counts[name][1]++;
    }
  }
  return { total, counts };
}

function report(repos, runs) {
  const lines = [`repos=${repos} transact samples=${runs.map(run => run.total).join("/")}`];
  for (const name of Object.keys(callees)) {
    const values = index => runs.map(run => run.counts[name][index] / run.total * 100);
    lines.push(`${name}: inclusive ${summarize(values(0))}; self ${summarize(values(1))}`);
  }
  return lines.join("\n");
}

if (import.meta.main) {
  const root = mkdtempSync(join(tmpdir(), "transact-profile-"));
  console.log(`profiles=${root}`);
  for (const repos of [1, 8, 32]) {
    const runs = [];
    for (let run = 1; run <= 3; run++) {
      const dir = join(root, `${repos}-${run}`);
      mkdirSync(dir);
      const output = execFileSync(process.execPath, ["--cpu-prof", `--cpu-prof-dir=${dir}`,
        `--test-name-pattern=^City replication with ${repos} active `, "test/bench.mjs"], { encoding: "utf8" });
      writeFileSync(join(dir, "bench.txt"), output);
      const files = readdirSync(dir).filter(name => name.endsWith(".cpuprofile"));
      if (files.length !== 1) throw new Error(`Expected one profile in ${dir}`);
      const result = attribute(JSON.parse(readFileSync(join(dir, files[0]), "utf8")));
      if (!result.total) throw new Error(`No transact samples in ${dir}`);
      runs.push(result);
    }
    console.log(report(repos, runs));
  }
}
