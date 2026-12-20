import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { study } from "../scripts/study.mjs";

const recipe = fileURLToPath(new URL("../public/cracktro/studies/dummy.json", import.meta.url));

test("each trial gets a fresh thread and the job limit includes worker teardown", async t => {
  const ids = new Set();
  let active = 0, peak = 0;
  function started(worker) {
    ids.add(worker.threadId);
    peak = Math.max(peak, ++active);
    worker.once("exit", () => active--);
  }
  process.on("worker", started);
  t.after(() => process.off("worker", started));
  const rows = await study(recipe, 2);
  assert.equal(ids.size, rows.length);
  assert.equal(peak, 2);
  assert.equal(active, 0);
});

test("parallel CLI preserves paired demand, observation horizon and serial ordering", async () => {
  const output = execFileSync(process.execPath, ["scripts/study.mjs", recipe, "--jobs", "2"], { encoding: "utf8" });
  const rows = output.trim().split("\n").map(line => JSON.parse(line));
  assert.deepEqual(rows, await study(recipe, 1));
  assert.deepEqual(rows.map(row => row.seed), [7, 19, 42, 7, 19, 42]);
  for (const [i, row] of rows.entries()) {
    assert.equal(row.position.step, 10);
    assert.equal(row.state.arrived, rows[i % 3].state.arrived);
    assert.equal(row.state.waiting, row.state.arrived - row.state.reviewed);
    assert.ok(row.state.reviewed <= row.config.capacity * 10);
  }
  assert.ok(rows[3].state.waiting < rows[0].state.waiting);
});

test("reject invalid study inputs and surface failures from the model with the trial identity", async t => {
  const dir = await mkdtemp(join(tmpdir(), "study-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "study.json");
  const model = new URL("../public/cracktro/studies/dummy.js", import.meta.url).href;
  const input = { model, steps: 1, arms: { missing: {} }, seeds: [42] };
  await assert.rejects(study(path, 0), /--jobs/);
  await writeFile(path, JSON.stringify({ ...input, seeds: [-1] }));
  await assert.rejects(study(path), /seeds/);
  await writeFile(path, JSON.stringify(input));
  await assert.rejects(study(path), /missing \(seed 42\).*positive review capacity/);
});
