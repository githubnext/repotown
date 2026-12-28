import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { binaryContrast, binaryDesign } from "../src/engine/experiment-statistics.js";
import { survival, dispatchTrace, replayConstraints } from "../src/engine/temporal-analysis.js";
import { demand, simulate, policies } from "../public/cracktro/studies/friday-followup-model.js";
import { distribution, panel, results } from "../scripts/friday-results.mjs";
import { enterprises, readArchive, vector } from "../scripts/friday-followup.mjs";
import { runTrials } from "../scripts/study.mjs";
import { resolveStudy } from "../public/studies.js";

test("restricted survival keeps tied censors at risk and withholds unsupported tails", () => {
  const sample = [{ time: 2, event: false }, { time: 2, event: true }, { time: 5, event: true }];
  const fit = survival(sample, 4);
  assert.equal(fit.curve[0].remaining, 3);
  assert.ok(Math.abs(fit.rmst - 10 / 3) < 1e-10);
  assert.equal(survival(sample.slice(0, 2), 4).rmst, null);
  assert.equal(survival(sample, 10).rmst, 4);
  assert.equal(survival([], 1).rmst, null);
  assert.equal(distribution(Array(99).fill(2)).cvar95, null);
  assert.equal(distribution(Array(100).fill(2)).p99, null);
  assert.equal(distribution([...Array(999).fill(2), null]).censored, 1);
});

test("matched factorial separates interactions and fails closed on incomplete blocks", () => {
  const names = ["staff", "cache", "traffic"];
  const rows = binaryDesign(names);
  const read = r => 2 * r.staff + 3 * r.cache - 4 * r.staff * r.cache + 9 * r.traffic;
  assert.equal(binaryContrast(rows, names, "staff", "cache", read), -4);
  assert.equal(binaryContrast(rows, names, "staff", "staff", read), 0);
  assert.throws(() => binaryContrast(rows.slice(1), names, "staff", "cache", read));
  assert.throws(() => panel([{ seed: 1, policy: "a" }, { seed: 1, policy: "a" }], [1], ["a", "b"]));
});

test("cohort shares the fixed prefix, distinguishes prevention and keeps late activations", () => {
  const tape = demand(42);
  const release = tape.rows.find(c => c.id === "case-11-0");
  const rows = [{ ...release, at: 12 * 168 - 1, advisory: null },
    { ...release, id: "preventable", at: 2, advisory: 18 }];
  const input = { ...tape, rows: rows.reverse() };
  const run = closed => simulate(input, policies.monitor, { closed }).finish();
  const cohort = run(true), stream = run(false);
  assert.deepEqual(cohort.cuts.slice(0, 12), stream.cuts.slice(0, 12));
  assert.equal(cohort.cuts[11].dormant, 1);
  assert.equal(cohort.cuts[11].prevented, 1);
  assert.ok(cohort.cases[1].onset >= 12 * 168);
  assert.ok(cohort.cuts.at(-1).exposure > cohort.cuts[11].exposure);
  assert.equal(cohort.cuts.at(-1).unresolved, 0);
});

test("missing or expired evidence precludes delegated holds and forces manual verification", () => {
  const tape = demand(42);
  const p = { ...policies.call, autonomous: true };
  const clear = simulate(tape, p).finish(), blind = simulate(tape, { ...p, ingestion: 8, retention: 6 }).finish();
  assert.ok(clear.cases.some(c => c.delegated));
  assert.ok(blind.cases.every(c => !c.delegated && !c.attributed));
  assert.ok(blind.cases.some(c => c.manual && c.recoveredAt >= c.deployed + 4));
  assert.equal(clear.cases.find(c => !c.release).onset, blind.cases.find(c => !c.release).onset);
  assert.ok(blind.cuts.at(-1).exposure > clear.cuts.at(-1).exposure);
  const withRest = blind.cuts.at(-1);
  assert.ok(withRest.rest > 0 && withRest.checks > 0);
  assert.equal(withRest.rest + withRest.debt, withRest.overtime);
});

test("binding ties count once and queue replays preserve dependencies and displace other work", () => {
  const tape = demand(42), trace = "case-3-1";
  const run = (input, remove) => simulate(input, policies.desk, { trace, remove }).finish();
  const { baseline, changes } = replayConstraints(tape, run, [["authority"], ["authority", "calendar"]]);
  const incident = baseline.cases.find(c => c.id === trace);
  const evidence = dispatchTrace(trace, incident.at, incident.spans);
  assert.equal(Object.values(evidence.joint).reduce((a, b) => a + b), incident.recoveredAt - incident.at);
  assert.ok(evidence.joint["authority + calendar"] > 0);
  assert.ok(evidence.path.some(p => p.ties.length && p.stage === "authorization"));
  assert.ok(changes[0].delayed > 0 && changes[0].saved > 0);
  for (const { run } of changes) {
    const c = run.cases.find(c => c.id === trace);
    assert.equal(c.onset, incident.onset);
    assert.ok(c.onset < c.detected && c.detected < c.contained && c.contained < c.deployed && c.deployed < c.recoveredAt);
  }
});

test("registered extension replays on both worker counts and all archived panels reduce exactly", async () => {
  const { design, url } = await resolveStudy({ id: "example", template: "friday-followup", seeds: [701], arms: ["Local", "Friday cutoff"] });
  const rows = await runTrials(design, url, 1);
  assert.deepEqual(await runTrials(design, url, 2), rows);
  const file = new URL("../spec/empirical/friday-followup-registered.jsonl", import.meta.url);
  const archive = readFileSync(file, "utf8").trim().split("\n").map(line => JSON.parse(line));
  for (const row of rows) assert.deepEqual(row, archive.find(r => r.arm === row.arm && r.seed === row.seed));
  const held = readArchive("forecast");
  assert.deepEqual(vector(enterprises("stress")[0], held.arms.selected), held.stress[0].rows.selected);
  const reduced = JSON.parse(JSON.stringify(results(), (_, v) => typeof v === "number" ? Number(v.toFixed(6)) : v));
  assert.deepEqual(reduced, readArchive("results"));
});
