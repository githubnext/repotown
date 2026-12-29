import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { archive, load, measure, replay, saveExperiment, unpack } from "../src/studies/legacy-archive.mjs";
import { pairedSeeds, policies, workloads } from "./explore-delegation.mjs";
import { contrast, scorecard } from "./playbook-study.mjs";

const behaviors = {
  coding75: { codingThreshold: 75 },
  checkpoint0: { checkpointPercent: 0 },
  bonus4: { bonusAfterHours: 4 },
  code3: { codeCoins: 3 },
  repair8: { repairCoins: 8 },
};

const cells = Object.keys(workloads).flatMap(workload => Object.entries(behaviors).map(([behavior, change]) => {
  const { developers, mixed } = policies(workload, 12);
  return { key: `${workload}-${behavior}`, workload, behavior, change,
    policies: { developers, mixed, changedDevelopers: { ...developers, ...change }, changedMixed: { ...mixed, ...change } } };
}));

export function behaviorPlan(records, attempts) {
  assert(Array.isArray(attempts), "Invalid NPC attempt history");
  const seen = new Set();
  for (const { key, id, interaction } of attempts) {
    assert(cells.some(c => c.key === key) && !seen.has(key), "Unknown or duplicate NPC attempt");
    assert.match(id, /^\d{4}-\d\d-\d\d-behavior-[a-z0-9-]+$/);
    assert(id.endsWith(`-behavior-${key}`) && (interaction === undefined || Number.isFinite(interaction)));
    seen.add(key);
  }
  for (const record of records) {
    const cell = cells.find(c => isDeepStrictEqual(c.policies, record.policies));
    if (cell) seen.add(cell.key);
  }
  const tried = cells.filter(c => seen.has(c.key));
  const remaining = cells.filter(c => !seen.has(c.key));
  // Balance coverage of both dimensions without looking at the effects.
  const cost = cell => tried.filter(c => c.workload === cell.workload || c.behavior === cell.behavior).length;
  const minimum = Math.min(...remaining.map(cost));
  return { covered: seen.size, total: cells.length, attempts, choices: remaining.filter(c => cost(c) === minimum) };
}

const format = value => value == null ? "n/a" : value.toFixed(2);
const interval = ({ delta, ci95 }) => `${format(delta)} [${ci95?.map(format).join(", ") ?? "n/a"}]`;

export function behaviorReport(record) {
  const rows = unpack(record);
  const { developers, changedDevelopers, mixed, changedMixed } = rows;
  assert([...developers, ...changedDevelopers].every(r => r.metrics.calls === 0), "Unexpected agent call");
  const solo = contrast(developers, changedDevelopers), team = contrast(mixed, changedMixed);
  const effect = contrast(mixed, changedMixed, developers, changedDevelopers);
  const finding = `Change in weekly merges: developers ${interval(solo.merges)}, mixed ${interval(team.merges)}, ` +
    `mixed effect minus developer effect ${interval(effect.merges)} (exploratory paired 95% intervals).`;
  const lines = [record.id, record.question, `${record.seeds.length} paired seed blocks at ${record.commit}`, finding,
    "Arm | Merges | Open | Capped hours | Calls | Pending | Total escapes/merges"];
  for (const [arm, runs] of Object.entries(rows)) {
    const means = scorecard(runs);
    const total = metric => runs.reduce((sum, r) => sum + r.metrics[metric], 0);
    lines.push([arm, ...["merges", "open", "cappedHours", "calls", "pending"].map(k => format(means[k])),
      `${total("escaped")}/${total("merges")}`].join(" | "));
  }
  lines.push("Metric | Changed - usual (developers) | Changed - usual (mixed) | Mixed effect - developer effect");
  for (const key of ["merges", "unsubmitted", "open", "cappedHours", "calls", "paid", "pending", "escapesPer100"]) {
    lines.push([key, interval(solo[key]), interval(team[key]), interval(effect[key])].join(" | "));
  }
  return { finding, interaction: effect.merges.delta, report: lines.join("\n") };
}

export async function explore(args, memory) {
  const [command, key] = args;
  const attempts = existsSync(memory) ? JSON.parse(readFileSync(memory, "utf8")) : [];
  const plan = behaviorPlan(archive(), attempts);
  if (command === "plan" && args.length === 1) {
    return JSON.stringify({ ...plan, choices: plan.choices.map(({ key, change }) => ({ key, change })) });
  }
  assert(command === "run" && args.length === 2, "Expected plan or run KEY");
  const cell = plan.choices.find(c => c.key === key);
  assert(cell, "Select an untried key from the current plan");
  const id = `${new Date().toISOString().slice(0, 10)}-behavior-${key}`;
  const attempt = { key, id };
  attempts.push(attempt);
  const remember = () => writeFileSync(memory, `${JSON.stringify(attempts, null, 2)}\n`);
  remember();
  const record = measure({ id, seeds: pairedSeeds(id), reference: "developers", policies: cell.policies,
    question: `How does ${JSON.stringify(cell.change)} affect developers with and without delegation (${cell.workload})?` });
  const { finding, interaction, report } = behaviorReport(record);
  saveExperiment({ ...record, finding });
  attempt.interaction = interaction;
  remember();
  await replay(load(id));
  return `${report}\nReproduced ${id}`;
}

if (import.meta.main) console.log(await explore(process.argv.slice(2), "/tmp/gh-aw/repo-memory/default/attempts.json"));
