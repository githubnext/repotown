import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DAY } from "../../src/engine/economy.js";
import { loadOf } from "../../src/engine/picker.js";
import { defineGame } from "../../src/engine/world.js";
import { randomWorld } from "../../public/random-world.js";

const { config, data, game: worldGame } = randomWorld({ seed: 71, size: 4, repos: 1, affinity: 50, experience: 50, workload: 1 });
const url = `http://127.0.0.1:4329/?config=${encodeURIComponent(JSON.stringify({ world: config }))}&debug`;
const memory = "/tmp/gh-aw/repo-memory/default/town.json";
const input = ".playwright-cli/town-input.json";
const output = ".playwright-cli/town-output.json";
const EPS = 1e-6;

function browser(...args) {
  const result = execFileSync("playwright-cli", ["-s=growth", ...args], { encoding: "utf8", timeout: 60000 });
  if (result.includes("### Error")) throw Error(result);
}

export function readSave(file, expectedName = data.name) {
  const save = loadOf(JSON.parse(readFileSync(file, "utf8")));
  if (!save || save.data.name !== expectedName || save.data.host !== false || !save.lots || !save.playbooks ||
      !Array.isArray(save.data.issues) || !Array.isArray(save.data.pulls)) throw Error(`Invalid town: ${file}`);
  return save;
}

function pairsMap(rows, label) {
  if (!Array.isArray(rows)) throw Error(`Invalid ${label}`);
  const map = new Map();
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2 || typeof row[0] !== "string" || !row[0] ||
        !Number.isFinite(row[1]) || map.has(row[0])) throw Error(`Invalid ${label}`);
    map.set(row[0], row[1]);
  }
  return map;
}

function clockElapsed(before, after, step) {
  if ((before.continuation || before.execution) && (!after.continuation || !after.execution)) {
    throw Error("Lost town continuation during play or restore");
  }
  if (!Number.isFinite(before.playbooks?.now) || !Number.isFinite(after.playbooks?.now) ||
      after.playbooks.now < before.playbooks.now) throw Error("NPC clock moved backwards");
  const beforeTimeline = before.playbooks?.work?.timeline;
  const afterTimeline = after.playbooks?.work?.timeline;
  if (!Number.isSafeInteger(beforeTimeline) || !Number.isSafeInteger(afterTimeline) ||
      afterTimeline < beforeTimeline) throw Error("Town timeline moved backwards");
  const beforeSerial = before.playbooks?.work?.serial;
  const afterSerial = after.playbooks?.work?.serial;
  if (!Number.isSafeInteger(beforeSerial) || !Number.isSafeInteger(afterSerial) ||
      afterSerial < beforeSerial) throw Error("Town serial moved backwards");
  const beforeClock = before.continuation?.clock;
  const afterClock = after.continuation?.clock;
  if (beforeClock && afterClock) {
    if (!Number.isSafeInteger(beforeClock.position) || !Number.isSafeInteger(afterClock.position) ||
        afterClock.position < beforeClock.position) throw Error("Town clock position moved backwards");
    if (!Number.isFinite(beforeClock.time) || !Number.isFinite(afterClock.time) ||
        afterClock.time < beforeClock.time) throw Error("Town clock moved backwards");
    if (afterTimeline - beforeTimeline !== afterClock.position - beforeClock.position) {
      throw Error("Town timeline diverged from continuation clock");
    }
    return { beforeTime: beforeClock.time, afterTime: afterClock.time, elapsed: afterClock.time - beforeClock.time };
  }
  return {
    beforeTime: null,
    afterTime: Number.isFinite(afterClock?.time) ? afterClock.time : null,
    elapsed: (afterTimeline - beforeTimeline) * step,
  };
}

function checkHistory(before, after) {
  if (before.playbooks?.epochs) {
    const beforeEpochs = pairsMap(before.playbooks.epochs, "before epochs");
    const afterEpochs = pairsMap(after.playbooks?.epochs, "after epochs");
    for (const [id, epoch] of beforeEpochs) {
      const nextEpoch = afterEpochs.get(id);
      if (nextEpoch === undefined || nextEpoch < epoch) throw Error("Lost playbook history during play or restore");
    }
  }
  if (before.execution?.expiredIssues && after.execution) {
    const beforeExpired = pairsMap(before.execution.expiredIssues, "before expiredIssues");
    const afterExpired = pairsMap(after.execution.expiredIssues ?? [], "after expiredIssues");
    for (const [id, at] of beforeExpired) {
      const nextAt = afterExpired.get(id);
      if (nextAt === undefined || Math.abs(nextAt - at) > EPS) {
        throw Error("Lost expired issue history during play or restore");
      }
    }
  }
}

function expiredNormally(item, timing, retention, caches) {
  if (retention <= 0) return false;
  if (caches.afterClosures.has(item.id) || caches.afterExpires?.has(item.id)) return false;
  const expiredAt = caches.afterExpired?.get(item.id);
  if (caches.hasAfterExecution) {
    if (expiredAt === undefined) return false;
    if (timing.beforeTime !== null && expiredAt < timing.beforeTime - EPS) return false;
    if (timing.afterTime !== null && expiredAt > timing.afterTime + EPS) return false;
  }
  if (item.state === "closed") {
    const remaining = caches.beforeClosures.get(item.id);
    if (remaining === undefined || remaining <= 0 || remaining > retention + EPS) return false;
    if (timing.elapsed + EPS < remaining) return false;
    if (caches.beforeExpires) {
      const deadline = caches.beforeExpires.get(item.id);
      if (deadline === undefined) return false;
      if (timing.afterTime !== null && timing.afterTime + EPS < deadline) return false;
      if (expiredAt !== undefined && expiredAt + EPS < deadline) return false;
    } else if (expiredAt !== undefined && timing.beforeTime === null && expiredAt + EPS < remaining) {
      return false;
    }
    return true;
  }
  if (timing.elapsed + EPS < retention || expiredAt === undefined) return false;
  const minExpiry = (timing.beforeTime ?? 0) + retention;
  return expiredAt + EPS >= minExpiry;
}

export function checkProgress(before, after, gameInput = worldGame) {
  const resolved = defineGame(gameInput);
  const retention = resolved.closedIssueRetentionDays * DAY;
  const timing = clockElapsed(before, after, resolved.step);
  checkHistory(before, after);

  const afterPullIds = new Set(after.data.pulls.map(item => item.id));
  if (before.data.pulls.some(item => !afterPullIds.has(item.id))) throw Error("Lost pulls during play or restore");

  const afterIssueIds = new Set(after.data.issues.map(item => item.id));
  const missingIssues = before.data.issues.filter(item => !afterIssueIds.has(item.id));
  if (missingIssues.length) {
    const caches = {
      beforeClosures: pairsMap(before.playbooks?.work?.closures ?? [], "before closures"),
      afterClosures: pairsMap(after.playbooks?.work?.closures ?? [], "after closures"),
      beforeExpires: before.execution?.expires ? pairsMap(before.execution.expires, "before expires") : null,
      afterExpires: after.execution?.expires ? pairsMap(after.execution.expires, "after expires") : null,
      hasAfterExecution: Boolean(after.execution),
      afterExpired: after.execution ? pairsMap(after.execution.expiredIssues ?? [], "after expiredIssues") : null,
    };
    if (missingIssues.some(item => !expiredNormally(item, timing, retention, caches))) {
      throw Error("Lost issues during play or restore");
    }
  }
}

export function checkNewIssue(prior, next, baseline = null, gameInput = worldGame) {
  const knownIds = new Set(prior.issues.map(item => item.id));
  if (baseline) {
    for (const [id] of baseline.playbooks?.epochs ?? []) knownIds.add(id);
    for (const [id] of baseline.execution?.expiredIssues ?? []) knownIds.add(id);
    const beforeSerial = baseline.playbooks?.work?.serial;
    const afterSerial = next.playbooks?.work?.serial;
    if (!Number.isSafeInteger(beforeSerial) || !Number.isSafeInteger(afterSerial) || afterSerial <= beforeSerial) {
      throw Error("File a new issue before saving");
    }
  }
  if (next.data.issues.some(item => !knownIds.has(item.id))) return;
  if (next.execution?.expiredIssues) {
    const resolved = defineGame(gameInput);
    const retention = resolved.closedIssueRetentionDays * DAY;
    if (retention > 0) {
      const expired = pairsMap(next.execution.expiredIssues, "after expiredIssues");
      const minAt = (baseline?.continuation?.clock?.time ?? 0) + retention - EPS;
      const maxAt = (Number.isFinite(next.continuation?.clock?.time) ? next.continuation.clock.time : Infinity) + EPS;
      for (const [id, at] of expired) {
        if (!knownIds.has(id) && at >= minAt && at <= maxAt) return;
      }
    }
  }
  throw Error("File a new issue before saving");
}

function writeAtomic(file, content) {
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  mkdirSync(dirname(file), { recursive: true });
  try {
    writeFileSync(tmp, content);
    renameSync(tmp, file);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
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

export function saveTown({
  memoryFile = memory,
  expectedName = data.name,
  priorData = data,
  gameInput = worldGame,
  takeSnapshot = snapshot,
  verifyResume = resume,
} = {}) {
  const baseline = existsSync(memoryFile) ? readSave(memoryFile, expectedName) : null;
  const next = takeSnapshot();
  if (baseline) checkProgress(baseline, next, gameInput);
  checkNewIssue(baseline?.data ?? priorData, next, baseline, gameInput);
  const json = JSON.stringify(next, null, 2) + "\n";
  if (Buffer.byteLength(json) > 4 * 1024 * 1024) throw Error("Town exceeds repo-memory limit");
  verifyResume(next);
  writeAtomic(memoryFile, json);
  return next;
}

export { config as townConfig, data as townData, worldGame as townGame };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const baseline = existsSync(memory) ? readSave(memory) : null;
  const command = process.argv[2];
  if (command === "resume") resume(baseline);
  else if (command === "save") saveTown();
  else throw Error("Expected resume or save");
}
