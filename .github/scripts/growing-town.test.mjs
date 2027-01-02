import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DAY } from "../../src/engine/economy.js";
import { checkpointOf, loadOf, saveOf } from "../../src/engine/picker.js";
import { canonical, hash } from "../../src/engine/util.js";
import { createWorld } from "../../src/engine/world.js";
import { openWorld, randomWorld } from "../../public/random-world.js";
import { checkNewIssue, checkProgress, readSave, saveTown, townConfig, townData, townGame } from "./growing-town.mjs";

const clone = value => JSON.parse(JSON.stringify(value));
const digest = text => (hash(text) * 4294967296).toString(16).padStart(8, "0");

function resignCut(cut) {
  const { id: _id, ...body } = cut;
  return { ...body, id: `${body.model}:${digest(canonical(body))}` };
}

function resignSave(save) {
  const cut = resignCut(checkpointOf(save));
  const { domains, ...continuation } = cut;
  return { version: save.version, saved: save.saved, format: save.format, continuation, ...domains };
}

async function createStartedWorld() {
  const town = randomWorld(townConfig);
  const world = createWorld(clone(townData), townGame);
  const host = await openWorld(town, true);
  host.start(world);
  return world;
}

function stepSeconds(world, seconds) {
  const frames = Math.round(seconds / world.game.step);
  for (let i = 0; i < frames; i++) world.step();
}

function reloadAndVerify(save, advanceSeconds = 0.5) {
  const loaded = loadOf(clone(save));
  assert.ok(loaded);
  const restoredWorld = createWorld(null, townGame, { checkpoint: checkpointOf(loaded) });
  stepSeconds(restoredWorld, advanceSeconds);
  const restored = clone(saveOf(restoredWorld));
  checkProgress(save, restored);
  return { restoredWorld, restored };
}

async function buildBaselineWithExpiringClosures() {
  const world = await createStartedWorld();
  stepSeconds(world, 2);
  const firstThree = world.model.entities.filter(e => e.kind === "issue" && e.state === "open").slice(0, 3);
  assert.equal(firstThree.length, 3, "expected at least three open issues in synthetic baseline");
  world.editIssue(firstThree[0].id, { state: "closed" });
  stepSeconds(world, 0.4);
  world.editIssue(firstThree[1].id, { state: "closed" });
  stepSeconds(world, 0.4);
  world.editIssue(firstThree[2].id, { state: "closed" });
  // Advance so the closed issues have ~3.5s..4.3s remaining, matching the daily-growing-town baseline.
  stepSeconds(world, DAY - 4.3);
  const baseline = clone(saveOf(world));
  // Strip expiredIssues and re-sign to mirror pre-fix repotown-city-save/3 checkpoints already in repo-memory.
  delete baseline.execution.expiredIssues;
  return { baseline: resignSave(baseline), expiringIds: firstThree.map(item => item.id) };
}

test("valid checkpoint survives closed-issue expiry, lower total count, and reload verification", async t => {
  const dir = mkdtempSync(join(tmpdir(), "growing-town-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const memoryFile = join(dir, "town.json");
  const { baseline, expiringIds } = await buildBaselineWithExpiringClosures();
  writeFileSync(memoryFile, JSON.stringify(baseline, null, 2) + "\n");

  const resumed = createWorld(null, townGame, { checkpoint: checkpointOf(readSave(memoryFile)) });
  const newId = resumed.fileIssue({ title: "Synthetic regression check", body: "Verify expiry-safe save" }, "You");
  assert.ok(newId);
  stepSeconds(resumed, 6);
  const next = clone(saveOf(resumed));

  // Both closed baseline issues expired while 1 new issue was filed, so total issue count decreased.
  for (const id of expiringIds) {
    assert.equal(next.data.issues.some(item => item.id === id), false, `${id} should have expired`);
    assert.equal(next.execution.expiredIssues.some(([expiredId]) => expiredId === id), true, `${id} should be recorded`);
  }
  assert.ok(next.data.issues.some(item => item.id === newId), "newly filed issue should be present");
  assert.ok(next.data.issues.length < baseline.data.issues.length, "issue count should drop below baseline");

  saveTown({
    memoryFile,
    takeSnapshot: () => next,
    verifyResume: save => { reloadAndVerify(save); },
  });

  const persisted = readSave(memoryFile);
  assert.equal(persisted.data.issues.some(item => item.id === newId), true);
  assert.deepEqual(persisted.execution.expiredIssues, next.execution.expiredIssues);
  reloadAndVerify(persisted, 1);
});

test("open issue closed and expired during a longer play session is accepted with expiry proof", async t => {
  const dir = mkdtempSync(join(tmpdir(), "growing-town-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const memoryFile = join(dir, "town.json");
  const initialWorld = await createStartedWorld();
  stepSeconds(initialWorld, 1);
  const baseline = clone(saveOf(initialWorld));
  writeFileSync(memoryFile, JSON.stringify(baseline, null, 2) + "\n");

  const target = baseline.data.issues.find(item => item.state === "open");
  assert.ok(target);
  const resumed = createWorld(null, townGame, { checkpoint: checkpointOf(readSave(memoryFile)) });
  const newId = resumed.fileIssue({ title: "Long session work item" }, "You");
  resumed.editIssue(target.id, { state: "closed" });
  stepSeconds(resumed, DAY + 1);
  const next = clone(saveOf(resumed));

  assert.equal(next.data.issues.some(item => item.id === target.id), false);
  assert.equal(next.execution.expiredIssues.some(([id]) => id === target.id), true);

  saveTown({
    memoryFile,
    takeSnapshot: () => next,
    verifyResume: save => { reloadAndVerify(save); },
  });

  const persisted = readSave(memoryFile);
  assert.equal(persisted.data.issues.some(item => item.id === newId), true);
});

test("closed issue reaching deadline during reload verification is allowed", async () => {
  const world = await createStartedWorld();
  const target = world.model.entities.find(e => e.kind === "issue" && e.state === "open");
  assert.ok(target);
  world.editIssue(target.id, { state: "closed" });
  stepSeconds(world, DAY - 0.2);
  const next = clone(saveOf(world));

  const { restored } = reloadAndVerify(next, 0.5);
  assert.equal(restored.data.issues.some(item => item.id === target.id), false);
});

test("actual issue/pull loss, missing new issue, clock rollback, and reload failures reject without overwriting memory", async t => {
  const dir = mkdtempSync(join(tmpdir(), "growing-town-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const memoryFile = join(dir, "town.json");
  const { baseline, expiringIds } = await buildBaselineWithExpiringClosures();
  const baselineText = JSON.stringify(baseline, null, 2) + "\n";
  writeFileSync(memoryFile, baselineText);

  const openIssue = baseline.data.issues.find(item => item.state === "open");
  assert.ok(openIssue);

  // 1. Open issue dropped before retention elapsed.
  const shortWorld = createWorld(null, townGame, { checkpoint: checkpointOf(clone(baseline)) });
  shortWorld.fileIssue({ title: "New work" }, "You");
  stepSeconds(shortWorld, 1);
  const droppedOpenShort = clone(saveOf(shortWorld));
  droppedOpenShort.data.issues = droppedOpenShort.data.issues.filter(item => item.id !== openIssue.id);
  assert.throws(() => saveTown({ memoryFile, takeSnapshot: () => droppedOpenShort, verifyResume: () => {} }),
    /Lost issues during play or restore/);
  assert.equal(readFileSync(memoryFile, "utf8"), baselineText);

  // 2. Open issue dropped after >= retention elapsed without being recorded as expired.
  const longWorld = createWorld(null, townGame, { checkpoint: checkpointOf(clone(baseline)) });
  longWorld.fileIssue({ title: "Long work" }, "You");
  stepSeconds(longWorld, DAY + 2);
  const longValid = clone(saveOf(longWorld));
  const survivingOpen = longValid.data.issues.find(item =>
    baseline.data.issues.some(prior => prior.id === item.id && prior.state === "open"));
  assert.ok(survivingOpen);
  const droppedOpenLong = clone(longValid);
  droppedOpenLong.data.issues = droppedOpenLong.data.issues.filter(item => item.id !== survivingOpen.id);
  assert.throws(() => saveTown({ memoryFile, takeSnapshot: () => droppedOpenLong, verifyResume: () => {} }),
    /Lost issues during play or restore/);
  assert.equal(readFileSync(memoryFile, "utf8"), baselineText);

  // 3. Closed issue dropped prematurely before its scheduled deadline.
  const prematureClosed = clone(saveOf(shortWorld));
  prematureClosed.data.issues = prematureClosed.data.issues.filter(item => item.id !== expiringIds[0]);
  prematureClosed.playbooks.work.closures = prematureClosed.playbooks.work.closures.filter(([id]) => id !== expiringIds[0]);
  prematureClosed.execution.expires = prematureClosed.execution.expires.filter(([id]) => id !== expiringIds[0]);
  prematureClosed.execution.expiredIssues.push([expiringIds[0], prematureClosed.continuation.clock.time]);
  assert.throws(() => saveTown({ memoryFile, takeSnapshot: () => prematureClosed, verifyResume: () => {} }),
    /Lost issues during play or restore/);
  assert.equal(readFileSync(memoryFile, "utf8"), baselineText);

  // 4. Closed issue missing after deadline without engine expiry record.
  const expiredWorld = createWorld(null, townGame, { checkpoint: checkpointOf(clone(baseline)) });
  expiredWorld.fileIssue({ title: "Post expiry" }, "You");
  stepSeconds(expiredWorld, 6);
  const missingExpiryProof = clone(saveOf(expiredWorld));
  missingExpiryProof.execution.expiredIssues = [];
  assert.throws(() => saveTown({ memoryFile, takeSnapshot: () => missingExpiryProof, verifyResume: () => {} }),
    /Lost issues during play or restore/);
  assert.equal(readFileSync(memoryFile, "utf8"), baselineText);

  // 5. Missing pull request is always rejected.
  const pullSource = clone(saveOf(expiredWorld));
  const baselinePull = baseline.data.pulls[0];
  if (!baselinePull) {
    const pullBaseline = clone(baseline);
    pullBaseline.data.pulls = [{ id: "pr-99", title: "Synthetic PR", state: "open" }];
    assert.throws(() => checkProgress(pullBaseline, pullSource), /Lost pulls during play or restore/);
  } else {
    const droppedPull = clone(pullSource);
    droppedPull.data.pulls = droppedPull.data.pulls.filter(item => item.id !== baselinePull.id);
    assert.throws(() => saveTown({ memoryFile, takeSnapshot: () => droppedPull, verifyResume: () => {} }),
      /Lost pulls during play or restore/);
    assert.equal(readFileSync(memoryFile, "utf8"), baselineText);
  }

  // 6. No new issue filed (both without expiry and when only closed issues expire).
  const noNewIssueWorld = createWorld(null, townGame, { checkpoint: checkpointOf(clone(baseline)) });
  stepSeconds(noNewIssueWorld, 0.5);
  const noNewIssue = clone(saveOf(noNewIssueWorld));
  assert.throws(() => saveTown({ memoryFile, takeSnapshot: () => noNewIssue, verifyResume: () => {} }),
    /File a new issue before saving/);
  assert.equal(readFileSync(memoryFile, "utf8"), baselineText);

  const onlyExpired = clone(saveOf(expiredWorld));
  const baselineIds = new Set(baseline.data.issues.map(item => item.id));
  onlyExpired.data.issues = onlyExpired.data.issues.filter(item => baselineIds.has(item.id));
  onlyExpired.playbooks.work.serial = baseline.playbooks.work.serial;
  assert.throws(() => saveTown({ memoryFile, takeSnapshot: () => onlyExpired, verifyResume: () => {} }),
    /File a new issue before saving/);
  assert.equal(readFileSync(memoryFile, "utf8"), baselineText);

  // 7. Clock rollback is rejected.
  const rolledBack = clone(saveOf(expiredWorld));
  rolledBack.playbooks.now = baseline.playbooks.now - 1;
  assert.throws(() => saveTown({ memoryFile, takeSnapshot: () => rolledBack, verifyResume: () => {} }),
    /NPC clock moved backwards/);
  assert.equal(readFileSync(memoryFile, "utf8"), baselineText);

  const rolledBackClock = clone(saveOf(expiredWorld));
  rolledBackClock.continuation.clock.time = baseline.continuation.clock.time - 0.1;
  assert.throws(() => saveTown({ memoryFile, takeSnapshot: () => rolledBackClock, verifyResume: () => {} }),
    /Town clock moved backwards/);
  assert.equal(readFileSync(memoryFile, "utf8"), baselineText);

  // 8. Reload failure preserves the last good save atomically.
  const validNext = clone(saveOf(expiredWorld));
  assert.throws(() => saveTown({
    memoryFile,
    takeSnapshot: () => validNext,
    verifyResume: () => { throw Error("Simulated reload failure"); },
  }), /Simulated reload failure/);
  assert.equal(readFileSync(memoryFile, "utf8"), baselineText);
  // 9. Downgrading a v3 continuation save to legacy v2 is rejected without overwriting memory.
  const downgraded = {
    version: validNext.version,
    saved: validNext.saved,
    format: "repotown-city-save/2",
    restart: "portal or player in flight",
    data: validNext.data,
    lots: validNext.lots,
    playbooks: validNext.playbooks,
  };
  assert.throws(() => saveTown({ memoryFile, takeSnapshot: () => downgraded, verifyResume: () => {} }),
    /Lost town continuation during play or restore/);
  assert.equal(readFileSync(memoryFile, "utf8"), baselineText);
});

test("legacy repotown-city-save/2 baseline transitions cleanly across closed-issue expiry", async () => {
  const { baseline, expiringIds } = await buildBaselineWithExpiringClosures();
  const legacy = {
    version: baseline.version,
    saved: baseline.saved,
    format: "repotown-city-save/2",
    data: baseline.data,
    lots: baseline.lots,
    playbooks: baseline.playbooks,
  };
  const resumed = createWorld(legacy.data, townGame, { lots: legacy.lots, playbookState: legacy.playbooks });
  resumed.fileIssue({ title: "Legacy upgrade issue" }, "You");
  stepSeconds(resumed, 6);
  const next = clone(saveOf(resumed));

  for (const id of expiringIds) assert.equal(next.data.issues.some(item => item.id === id), false);
  checkProgress(legacy, next);
  checkNewIssue(legacy.data, next, legacy);
});

test("engine rejects corrupt execution.expiredIssues on checkpoint restore", async () => {
  const world = await createStartedWorld();
  stepSeconds(world, 1);
  const openIssue = world.model.entities.find(e => e.kind === "issue" && e.state === "open");
  assert.ok(openIssue);

  const liveOverlap = clone(world.checkpoint());
  liveOverlap.domains.execution.expiredIssues = [[openIssue.id, 0.5]];
  assert.throws(() => createWorld(null, townGame, { checkpoint: resignCut(liveOverlap) }), /Inconsistent town checkpoint/);

  const futureExpiry = clone(world.checkpoint());
  futureExpiry.domains.execution.expiredIssues = [["issue-999", futureExpiry.clock.time + 5]];
  assert.throws(() => createWorld(null, townGame, { checkpoint: resignCut(futureExpiry) }), /Inconsistent town checkpoint/);

  const duplicateExpiry = clone(world.checkpoint());
  duplicateExpiry.domains.execution.expiredIssues = [["issue-999", 0.5], ["issue-999", 0.5]];
  assert.throws(() => createWorld(null, townGame, { checkpoint: resignCut(duplicateExpiry) }), /Inconsistent town checkpoint/);

  const nullExpiry = clone(world.checkpoint());
  nullExpiry.domains.execution.expiredIssues = null;
  assert.throws(() => createWorld(null, townGame, { checkpoint: resignCut(nullExpiry) }), /Inconsistent town checkpoint/);

  // Retention disabled: non-empty expiredIssues is invalid on restore and cannot satisfy checkNewIssue.
  const noRetentionGame = { ...townGame, closedIssueRetentionDays: 0 };
  const noRetentionWorld = createWorld(clone(townData), noRetentionGame);
  const host = await openWorld(randomWorld(townConfig), true);
  host.start(noRetentionWorld);
  stepSeconds(noRetentionWorld, 1);
  const noRetentionCut = clone(noRetentionWorld.checkpoint());
  noRetentionCut.domains.execution.expiredIssues = [["issue-999", 0.5]];
  assert.throws(() => createWorld(null, noRetentionGame, { checkpoint: resignCut(noRetentionCut) }), /Inconsistent town checkpoint/);

  const noRetentionSave = clone(saveOf(noRetentionWorld));
  noRetentionSave.execution.expiredIssues = [["issue-999", 0.5]];
  assert.throws(() => checkNewIssue(noRetentionSave.data, noRetentionSave, null, noRetentionGame), /File a new issue before saving/);

  // Switching repositories clears expiredIssues alongside expires.
  const switchingWorld = await createStartedWorld();
  const target = switchingWorld.model.entities.find(e => e.kind === "issue" && e.state === "open");
  assert.ok(target);
  switchingWorld.editIssue(target.id, { state: "closed" });
  stepSeconds(switchingWorld, DAY + 1);
  assert.equal(switchingWorld.checkpoint().domains.execution.expiredIssues.some(([id]) => id === target.id), true);
  switchingWorld.update({ ...clone(townData), name: "synthetic-71/other-meadow" });
  assert.deepEqual(switchingWorld.checkpoint().domains.execution.expiredIssues, []);
});
