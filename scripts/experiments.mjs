// Version 1 stores one column per metric, with the same seed order in every arm.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { contrast, run, scorecard } from "./playbook-study.mjs";
import { runFlow } from "./flow-study.mjs";

const directory = new URL("../spec/experiments/", import.meta.url);
const read = path => JSON.parse(readFileSync(path, "utf8"));
const object = value => value && typeof value === "object" && !Array.isArray(value);
const map = (entries, fn) => Object.fromEntries(Object.entries(entries).map(([key, value]) => [key, fn(value, key)]));

function pathFor(id) {
  assert(typeof id === "string" && /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id), "Expected YYYY-MM-DD-slug");
  return new URL(`${id}.json`, directory);
}

function validateRecipe({ id, question, seeds, policies, reference }) {
  pathFor(id);
  assert(typeof question === "string" && question.trim(), "Missing experiment question");
  assert(Array.isArray(seeds) && seeds.length && seeds.every(s => typeof s === "string" && s.trim()) &&
    new Set(seeds).size === seeds.length, "Expected distinct seed names");
  assert(object(policies) && Object.keys(policies).length >= 2 && Object.values(policies).every(object) &&
    typeof reference === "string" && Object.hasOwn(policies, reference), "Expected policies and a reference policy");
}

export function unpack(record) {
  validateRecipe(record);
  const { version, commit, node, seeds, policies, measurements } = record;
  assert.equal(version, 1, "Unsupported experiment version");
  assert.match(commit, /^[0-9a-f]{40}$/);
  assert.match(node, /^v\d+\.\d+\.\d+/);
  assert.deepEqual(Object.keys(measurements).sort(), Object.keys(policies).sort(), "Missing or unexpected policy");
  const metrics = Object.keys(measurements[record.reference]).sort();
  assert(metrics.includes("merges") && metrics.includes("escaped"), "Missing exposure or defect counts");
  return map(measurements, (columns, arm) => {
    assert.deepEqual(Object.keys(columns).sort(), metrics, `Inconsistent metrics for ${arm}`);
    for (const [key, values] of Object.entries(columns)) {
      assert(Array.isArray(values) && values.length === seeds.length && values.every(v => v === null || Number.isFinite(v)),
        `Invalid ${arm}.${key} column`);
    }
    return seeds.map((seed, i) => {
      const metrics = map(columns, column => column[i]);
      for (const key of ["merges", "escaped"]) assert(Number.isSafeInteger(metrics[key]) && metrics[key] >= 0, `Invalid ${arm}.${key}`);
      return { seed, metrics };
    });
  });
}

export function pack(metadata, runs) {
  const { seeds } = metadata;
  const measurements = map(runs, (rows, arm) => {
    assert.deepEqual(rows.map(row => row.seed), seeds, `Mismatched seed order for ${arm}`);
    const keys = Object.keys(rows[0].metrics).sort();
    for (const row of rows) assert.deepEqual(Object.keys(row.metrics).sort(), keys, `Inconsistent metrics for ${arm}`);
    return map(rows[0].metrics, (_, key) => rows.map(row => row.metrics[key]));
  });
  const record = { version: 1, ...metadata, measurements };
  unpack(record);
  return record;
}

export function saveExperiment(record) {
  unpack(record);
  // Keep each numeric series on a single line for review in Git.
  const text = JSON.stringify(record, null, 2).replace(/\[\n(?: +(?:null|[-+\d.e]+),?\n)+ +\]/g,
    series => series.replace(/\s/g, ""));
  assert.deepEqual(JSON.parse(text), record);
  writeFileSync(pathFor(record.id), `${text}\n`, { flag: "wx" });
}

function simulate({ policies, seeds }) {
  return map(policies, options => seeds.map(seed => {
    const { metrics } = options.experiment === "flow" ? runFlow(seed, options) : run(seed, options);
    // Burst experiments also emit a per-run rate; derive pooled rates from counts instead.
    if ("managedMerges" in metrics) {
      assert.equal(metrics.managedMerges, metrics.merges);
      delete metrics.escapesPer100;
    }
    return { seed, metrics };
  }));
}

function load(id) {
  const record = read(pathFor(id));
  assert.equal(record.id, id);
  return record;
}

export function* archive() {
  for (const name of readdirSync(directory).filter(name => name.endsWith(".json")).sort()) {
    const record = load(name.slice(0, -5));
    unpack(record);
    yield record;
  }
}

export function measure({ id, question, policies, reference, seeds }) {
  const recipe = { id, question, policies, reference, seeds };
  validateRecipe(recipe);
  assert(!existsSync(pathFor(id)), `Experiment ${id} already exists`);
  const git = (...args) => execFileSync("git", args, { cwd: import.meta.dirname, encoding: "utf8" }).trim();
  assert(!git("status", "--porcelain", "--", ".", "../src/engine"), "Commit the study and engine before recording");
  const commit = git("rev-parse", "HEAD");
  return pack({ ...recipe, commit, node: process.version }, simulate(recipe));
}

if (import.meta.main) {
  const [command = "list", arg, ...extra] = process.argv.slice(2);
  assert(!extra.length, "Unexpected arguments");
  if (command === "list") {
    assert(!arg, "list takes no arguments");
    for (const record of archive()) {
      console.log(`${record.id}\t${record.question}\t${record.finding ?? ""}`);
    }
  } else if (command === "record") {
    assert(arg, "record requires a recipe file");
    const record = measure(read(arg));
    saveExperiment(record);
    console.log(`Recorded ${record.id}`);
  } else if (command === "show" || command === "replay") {
    const record = load(arg), rows = unpack(record);
    if (command === "replay") {
      const actual = simulate(record);
      for (const [arm, runs] of Object.entries(rows)) {
        runs.forEach((row, i) => assert.deepEqual(actual[arm][i], row, `${arg}: ${arm} / ${row.seed} changed`));
      }
      console.log(`Reproduced ${arg}`);
    } else {
      const { measurements: _measurements, ...metadata } = record;
      const comparisons = map(rows, (runs, arm) => arm === record.reference ? null : contrast(rows[record.reference], runs));
      console.log(JSON.stringify({ ...metadata, means: map(rows, scorecard), comparisons }, null, 2));
    }
  } else assert.fail("Usage: experiments.mjs list | show ID | replay ID | record RECIPE.json");
}
