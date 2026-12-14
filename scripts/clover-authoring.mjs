import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { after } from "node:test";
import { findChrome } from "../src/runtime/browser.mjs";
import { exercise, labTasks } from "../test/clover-lab.mjs";

const memory = "/tmp/gh-aw/repo-memory/default/tasks.json";
const previous = existsSync(memory) ? JSON.parse(await readFile(memory, "utf8")) : {
  history: [],
  next: [
    { subject: "merged PRs", format: "trend", label: "Shipped" },
    { subject: "closed issues", format: "search", label: "Resolved" },
    { subject: "running builds", format: "text", label: "Busy" },
  ],
};
const tasks = labTasks(previous);
if (process.argv.includes("--check-memory")) {
  if (!existsSync(memory)) throw new Error("Missing Clover task memory");
  const results = JSON.parse(await readFile("/tmp/gh-aw/clover-results.json", "utf8"));
  assert.equal(results.length, 3);
  assert.deepEqual(previous.history.slice(-3), results, "Append the three unchanged observations to history");
  process.exit(0);
}
const env = {
  PATH: process.env.PATH,
  COPILOT_GITHUB_TOKEN: process.env.COPILOT_GITHUB_TOKEN,
  REPOTOWN_CLOVER_MODEL: process.env.REPOTOWN_CLOVER_MODEL,
};
delete process.env.COPILOT_GITHUB_TOKEN;
if (!env.COPILOT_GITHUB_TOKEN) throw new Error("Clover requires the Actions job token in COPILOT_GITHUB_TOKEN.");
if (!findChrome()) throw new Error("Chrome is required for the Clover experiment.");
const observations = [];
for (const task of tasks) exercise(task, env, true, observations);
after(async () => {
  await writeFile("/tmp/gh-aw/clover-results.json", JSON.stringify(observations));
});
