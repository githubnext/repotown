import { test } from "node:test";
import assert from "node:assert/strict";
import C from "../public/engine/city.js";
import { saveOf } from "../src/engine/picker.js";

const json = value => JSON.parse(JSON.stringify(value));
const ticks = (world, n) => { for (let i = 0; i < n; i++) world.step(); };

test("a human coding task retains attention, effort and payroll through a mid-work save", () => {
  const options = { step: 1 / 72, seed: "human-task-persistence", simulation: {
    setupMinutes: 0, manualMinutes: 0, meetings: [], focusMinutes: 12, flakePercent: 0,
  } };
  const input = { ...C.emptyCity("sample/human-persistence"), issues: [{ id: "i" }] };
  const book = structuredClone(C.playbooks.find(b => b.id === "town.code"));
  const rule = book.contributes.at(-1).rule;
  rule.model = { version: 1, preferenceOffset: [[-1, 50], [1, 50]], startDelayMinutes: [[0, 50], [1, 50]],
    workMinutes: [[90, 50], [91, 50]], ...(rule.model.outcome && { outcome: rule.model.outcome }) };
  const world = C.createWorld(input, options);
  world.playbooks.enable(book, ["ducky"]);
  ticks(world, 100);

  const board = world.playbooks, saved = json(saveOf(world));
  const [, job] = saved.playbooks.jobs.find(([, j]) => j.action === "code");
  assert.ok(job.productiveSeconds > 0 && job.units > 0, "save after productive work, before completion");
  assert.equal(board.status("ducky").doing.flow, true);
  assert.ok(saved.playbooks.payroll.reserved > 0);
  const restored = C.createWorld(saved.data, options, { lots: saved.lots, playbookState: saved.playbooks });
  assert.deepEqual(json(restored.playbooks.save()), saved.playbooks);
  assert.deepEqual(json(restored.playbooks.flow("ducky")), json(board.flow("ducky")));

  ticks(world, 25);
  ticks(restored, 25);
  const continued = board.save().jobs.find(([, j]) => j.action === "code")[1];
  assert.ok(continued.units < job.units);
  assert.ok(continued.productiveSeconds > job.productiveSeconds);
  assert.deepEqual(json(restored.playbooks.save()), json(board.save()));
  assert.deepEqual(json(restored.playbooks.flow("ducky")), json(board.flow("ducky")));

  ticks(world, 175);
  ticks(restored, 175);
  const completed = board.save();
  assert.deepEqual(json(restored.playbooks.save()), json(completed));
  assert.deepEqual(json(C.toState(restored.model)), json(C.toState(world.model)));
  assert.equal(completed.jobs.length, 0);
  const pull = completed.items.find(([, item]) => item.implementationSeconds > 0)?.[1];
  assert.ok(pull);
  assert.ok(pull.implementationSeconds > job.productiveSeconds);
  assert.ok(completed.stats.flowSeconds >= pull.implementationSeconds);
  assert.equal(completed.payroll.paid, saved.playbooks.payroll.reserved);
  assert.equal(completed.payroll.reserved, 0);
  assert.equal(completed.payroll.issued, completed.payroll.available + completed.payroll.paid + completed.payroll.expired);
  assert.deepEqual(world.errors, []);
  assert.deepEqual(restored.errors, []);
});
