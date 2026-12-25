import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { runTrials, study } from "../scripts/study.mjs";
import { analyze, balanceWarnings, grade } from "../scripts/gameplay-balance.mjs";
import { catalog, dashboard, resolveStudy, shareLink } from "../public/studies.js";

const recipe = fileURLToPath(new URL("../public/cracktro/studies/dummy.json", import.meta.url));

test("registered study IDs list and run the same ordered trials as local recipes", async () => {
  const cli = (...args) => execFileSync(process.execPath, ["scripts/study.mjs", ...args], { encoding: "utf8" });
  assert.deepEqual(cli("list").trim().split("\n").map(line => line.split("\t")[0]), [...catalog.keys()]);
  for (const id of catalog.keys()) {
    const { seeds } = JSON.parse(cli("show", id));
    const sample = await resolveStudy({ id: "sample", template: id, seeds: [seeds[0]] });
    const rows = await runTrials(sample.design, sample.url, 2);
    assert.equal(dashboard(sample, rows).length, Object.keys(sample.design.arms).length);
    assert.throws(() => dashboard(sample, rows.slice(1)), /Incomplete/);
  }
  assert.deepEqual(cli("run", "dummy", "--jobs", "2").trim().split("\n").map(line => JSON.parse(line)), await study(recipe, 1));
});

test("gameplay grading pairs the same demand, keeps missed deliveries and rejects broken panels", async () => {
  const { design, url } = await resolveStudy({ id: "handoff", template: "gameplay-balance", seeds: [101, 116] });
  const rows = await runTrials(design, url, 3);
  assert.deepEqual(await runTrials(design, url, 1), rows);
  const { Manual, Delegated, Automated } = analyze(rows, design);
  assert.ok(Manual.metrics.completed.distribution.min > 0);
  assert.ok(Delegated.metrics.operationsPerDelivery.difference.mean < 0);
  assert.ok(Automated.metrics.operationsPerDelivery.ci95[1] < 0);
  assert.ok(Automated.metrics.spent.distribution.min > 0);
  assert.ok(Automated.metrics.remaining.distribution.max > 0);
  assert.equal(Automated.wins, 2);
  assert.equal(Manual.metrics.automationReliability.distribution.count, 0);
  assert.throws(() => analyze(rows.slice(1), design), /Missing trial/);
  assert.throws(() => analyze([...rows, rows[0]], design), /Duplicate trial/);
  rows.at(-1).state.workload = "different";
  assert.throws(() => analyze(rows, design), /Unmatched demand/);
});

test("gameplay warnings flag stalling, unpaid automation, failed recovery and redundant intervention", () => {
  const base = { completed: 4, interventions: 8 };
  const idle = { completed: 0, interventions: 0 };
  assert.equal(grade(idle).operationsPerDelivery, null);
  assert.deepEqual(balanceWarnings(base, idle), ["no delivery", "delivery regression"]);
  assert.deepEqual(balanceWarnings(base, { ...base, runs: 5, spent: 0, failures: 2, recovered: 0 }),
    ["unpriced automation", "no player leverage", "no observed recovery"]);
});

test("portable entries select only bounded, matched trials of trusted models", async () => {
  const spec = { id: "short", template: "dummy", steps: 3, seeds: [0, 7], arms: ["Two reviews per day"] };
  const shared = JSON.parse(decodeURIComponent(new URL(shareLink(spec)).hash.slice(1)));
  assert.deepEqual(shared, spec);
  const sample = await resolveStudy(shared);
  assert.deepEqual(sample.runs.map(({ seed, steps, config }) => [seed, steps, config.capacity]), [[0, 3, 2], [7, 3, 2]]);
  for (const override of [{ id: "dummy" }, { model: "./other.js" }, { template: "../test" }, { steps: 11 },
    { seeds: [1, 1] }, { seeds: [-1] }, { arms: ["unknown"] }, { arms: [] }]) {
    await assert.rejects(resolveStudy({ ...spec, ...override }));
  }
});

test("the CLI persists portable studies in the working project without replacing existing entries", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "study-registry-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const script = fileURLToPath(new URL("../scripts/study.mjs", import.meta.url));
  const cli = (...args) => execFileSync(process.execPath, [script, ...args], { cwd, encoding: "utf8", stdio: "pipe" });
  const spec = { id: "capacity", template: "dummy", seeds: [7] };
  await writeFile(join(cwd, "entry.json"), JSON.stringify(spec));
  cli("register", "entry.json");
  assert.match(cli("list"), /^capacity\tReview capacity \(local\)$/m);
  assert.throws(() => cli("register", "entry.json"), /EEXIST/);
  assert.equal(cli("share", "capacity").trim(), shareLink(spec));
  assert.equal(cli("run", "capacity"), cli("run", "entry.json"));
});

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
