import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { loadOf } from "../../src/engine/picker.js";
import { randomWorld } from "../../public/random-world.js";

const { config, data } = randomWorld({ seed: 71, size: 4, repos: 1, affinity: 50, experience: 50, workload: 1 });
const url = `http://127.0.0.1:4329/?config=${encodeURIComponent(JSON.stringify({ world: config }))}&debug`;
const memory = "/tmp/gh-aw/repo-memory/default/town.json";
const input = ".playwright-cli/town-input.json";
const output = ".playwright-cli/town-output.json";

function browser(...args) {
  const result = execFileSync("playwright-cli", ["-s=growth", ...args], { encoding: "utf8", timeout: 60000 });
  if (result.includes("### Error")) throw Error(result);
}

function readSave(file) {
  const save = loadOf(JSON.parse(readFileSync(file, "utf8")));
  if (!save || save.data.name !== data.name || save.data.host !== false || !save.lots || !save.playbooks ||
      !Array.isArray(save.data.issues) || !Array.isArray(save.data.pulls)) throw Error(`Invalid town: ${file}`);
  return save;
}

// Transfer only the native save as JSON, never a browser profile or executable text.
function resume(save) {
  mkdirSync(".playwright-cli", { recursive: true });
  writeFileSync(input, JSON.stringify(save));
  browser("run-code", `async page => {
    await page.goto("http://127.0.0.1:4329/?practice");
    await page.route("**/checkpoint", route => route.fulfill({ path: "${input}" }), { times: 1 });
    await page.evaluate(async () => {
      const { dbName, openSaved } = await import("/engine/modules/saved.js");
      const store = await openSaved(JSON.stringify(${JSON.stringify(config)}), { database: dbName() + ":worlds" });
      const save = await (await fetch("/checkpoint")).json();
      if (save) await store.put("${data.name}", save);
      else await store.delete("${data.name}");
      store.close();
    });
    await page.goto("${url}");
    await page.waitForFunction(() => window.town?.viewer?.world?.model);
  }`);
  const restored = snapshot();
  if (save) checkProgress(save, restored);
  console.log(`${restored.data.name}: ${restored.data.issues.length} issues, ${restored.data.pulls.length} pulls`);
}

function snapshot() {
  rmSync(output, { force: true });
  browser("eval", `async () => {
    const world = window.town.viewer.world;
    if (location.href !== "${url}" || world.live) throw Error("Expected the local synthetic town");
    const { saveOf } = await import("/engine/modules/picker.js");
    return JSON.parse(JSON.stringify(saveOf(world)));
  }`, `--filename=${output}`);
  return readSave(output);
}

function checkProgress(before, after) {
  for (const kind of ["issues", "pulls"]) {
    const ids = new Set(after.data[kind].map(item => item.id));
    if (before.data[kind].some(item => !ids.has(item.id))) throw Error(`Lost ${kind} during play or restore`);
  }
  if (after.playbooks.now < before.playbooks.now) throw Error("NPC clock moved backwards");
}

const baseline = existsSync(memory) ? readSave(memory) : null;
const command = process.argv[2];
if (command === "resume") resume(baseline);
else if (command === "save") {
  const next = snapshot();
  if (baseline) checkProgress(baseline, next);
  const prior = baseline?.data ?? data;
  if (next.data.issues.length <= prior.issues.length) throw Error("File a new issue before saving");
  const json = JSON.stringify(next, null, 2) + "\n";
  if (Buffer.byteLength(json) > 4 * 1024 * 1024) throw Error("Town exceeds repo-memory limit");
  resume(next);
  writeFileSync(memory, json);
} else throw Error("Expected resume or save");
