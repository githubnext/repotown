import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { readFile } from "node:fs/promises";
import { isMain } from "../src/is-main.mjs";
import { bootstrap, mean, ratio } from "./policy/statistics.mjs";
import { runTrials } from "./study.mjs";
import { assertMeasurement } from "./measurement.mjs";
import recipe from "../public/cracktro/studies/organizational-leverage.json" with { type: "json" };

const url = new URL("../public/cracktro/studies/organizational-leverage.json", import.meta.url);
const conditions = {
  reference: {}, busy: { load: 2 }, scarce: { attentionScale: 2 },
  lean: { load: 2, team: 2 }, large: { load: 2, team: 8 },
  unattended: { supervise: false }, constrained: { budget: 30 }, sustained: { weeks: 4 },
};

export function panel(condition) {
  if (!Object.hasOwn(conditions, condition)) throw new Error(`Unknown condition: ${condition}`);
  const { attentionScale = 1, ...settings } = conditions[condition];
  return { ...recipe, steps: (settings.weeks ?? 2) * 7,
    arms: Object.fromEntries(Object.entries(recipe.arms).map(([name, arm]) =>
      [name, { ...arm, ...settings, attention: arm.attention * attentionScale }])) };
}

// Operation-equivalent savings at the observed workload, never a conversion from credits to time.
export function gradeOrganization(s, manual) {
  const days = typeof s.history === "string" ? JSON.parse(s.history) : s.history;
  const active = s.completed > 0, delivery = ratio(s.completed, s.arrived);
  const unit = ratio(manual.interventions, manual.completed);
  const paid = !s.runs || s.spent > s.capital;
  const healthy = active && delivery >= 0.8 && paid && !s.stalledDays && s.wallet > 0;
  const savings = healthy && unit !== null ? unit * s.completed - s.interventions : null;
  const leverage = savings > 0 && s.completed >= manual.completed && s.qualified >= manual.qualified;
  // First productive day after the last deficit, not a projection from the terminal average.
  let breakEven = null;
  if (leverage && s.automated) {
    for (const d of days) {
      if (!d.automated || d.interventions > unit * d.completed) breakEven = null;
      else breakEven ??= d.completed;
    }
  }
  const growing = (d, i) => d.remaining > days[i - 1].remaining;
  const runaway = days.some((d, i) => i >= 3 && d.remaining >= 4 &&
    growing(d, i) && growing(days[i - 1], i - 1) && growing(days[i - 2], i - 2));
  const spiral = days.some((d, i) => i >= 3 && d.completed === days[i - 3].completed &&
    d.remaining > days[i - 3].remaining && (d.wallet <= 0 || d.stalledDays > days[i - 3].stalledDays));
  return {
    delivery, operationsPerCompletion: ratio(s.interventions, s.completed),
    creditsPerCompletion: ratio(s.spent, s.completed), effortPerCompletion: ratio(s.residentSeconds, s.completed),
    delegatedRate: ratio(s.delegated, s.arrived), automatedRate: ratio(s.automated, s.arrived),
    savings, breakEven, leverage,
    effectiveness: s.runs && paid ? ratio(s.workflowCompleted, s.arrived) : null,
    technicalRecovery: ratio(s.verifiedRepairs, s.failures),
    sustainability: healthy, recoverability: ratio(s.recovered, s.failures),
    backlogStable: active && s.remaining <= days[0].remaining && !runaway,
    autonomy: healthy && s.autonomousDays >= 2, governance: healthy && s.automated > 0 && s.qualified / s.completed >= 0.8 &&
      !s.unresolved && s.failures === s.recovered && !s.red && !s.incompleteIntake,
    runaway, spiral,
  };
}

// Compare viable profiles on the same workload without arbitrary exchange rates.
export function strategyGrades(arms) {
  const eligible = Object.keys(arms).filter(id => arms[id].delivery >= 0.8 && arms[id].sustainability >= 0.5);
  const vector = s => [s.completed, s.qualified, -s.interventions, -s.spent, -s.residentSeconds];
  const dominates = (a, b) => {
    const x = vector(arms[a]), y = vector(arms[b]);
    return x.every((v, i) => v >= y[i]) && x.some((v, i) => v > y[i]);
  };
  const frontier = eligible.filter(a => !eligible.some(b => dominates(b, a)));
  return { frontier, diversity: new Set(frontier.map(id => JSON.stringify(vector(arms[id])))).size,
    dominant: eligible.length > 1 ? eligible.find(a => eligible.every(b => a === b || dominates(a, b))) ?? null : null };
}

function interval(values) {
  const valid = values.filter(x => x !== null);
  return { n: valid.length, mean: mean(valid), ci95: bootstrap(valid, "organization-v1", 2000) };
}

export function analyzeOrganizations(rows, design) {
  const trials = new Map();
  for (const { arm, config, seed, position, state: s } of rows) {
    const key = `${arm}:${seed}`;
    assert(!trials.has(key), `Duplicate trial ${key}`);
    assert.deepEqual(config, design.arms[arm], `Wrong configuration ${key}`);
    assert.equal(position.step, design.steps, `Wrong cutoff ${key}`);
    assertMeasurement(s, key);
    for (const k of ["setup", "maintenance", "workflowCompleted",
      "runs", "runFailures", "residentSeconds", "automated", "manual", "delegated",
      "autonomousDays", "stalledDays", "obligations", "missingLabels", "missingReplies", "open", "red", "repairSeconds",
      "reviewWaitTicks", "runnerWait", "corrections", "recoveryOps"])
      assert(Number.isSafeInteger(s[k]) && s[k] >= 0, `Invalid ${k} at ${key}`);
    for (const k of ["spent", "capital", "wallet", "recoveryCredits"])
      assert(Number.isFinite(s[k]) && s[k] >= 0, `Invalid ${k} at ${key}`);
    assert(s.arrived && s.operations && s.roles && s.runFailures <= s.runs && s.setup + s.maintenance <= s.interventions &&
      s.obligations === s.open + s.missingLabels + s.missingReplies &&
      s.capital + s.recoveryCredits <= s.spent + 0.001 && Math.abs(s.wallet + s.spent - (config.budget ?? 180)) < 0.001,
    `Inconsistent outcomes ${key}`);
    const history = JSON.parse(s.history);
    for (const d of history) assertMeasurement(d, `${key} day ${d.day}`);
    assert(history.length === design.steps && history.every((d, i) => d.day === i + 1 &&
      d.interventions >= (history[i - 1]?.interventions ?? 0) && d.failures >= (history[i - 1]?.failures ?? 0)) &&
      ["arrived", "completed", "qualified", "interventions", "spent", "remaining", "automated", "workflowCompleted",
        "unresolved", "verifiedRepairs", "recovered", "incompleteIntake"].every(k => s[k] === history.at(-1)[k]),
    `Incomplete history ${key}`);
    trials.set(key, { ...s, history });
  }
  const matched = Object.fromEntries(Object.keys(design.arms).map(arm => [arm, design.seeds.map(seed => {
    const key = `${arm}:${seed}`, s = trials.get(key), base = trials.get(`Manual:${seed}`);
    assert(s && base, `Missing trial ${key} or manual control`);
    assert(s.workload && s.workload === base.workload && s.arrived === base.arrived, `Unmatched demand ${key}`);
    return { ...s, seed, ...gradeOrganization(s, base) };
  })]));
  assert.equal(trials.size, design.seeds.length * Object.keys(design.arms).length, "Unexpected trials");
  const metrics = ["delivery", "completed", "qualified", "remaining", "obligations", "interventions", "setup", "maintenance",
    "residentSeconds", "repairSeconds", "reviewWaitTicks", "runnerWait", "spent", "recoveryOps", "recoveryCredits", "operationsPerCompletion",
    "creditsPerCompletion", "effortPerCompletion", "automatedRate", "delegatedRate", "autonomousDays", "effectiveness",
    "workflowCompleted", "failures", "unresolved", "verifiedRepairs", "incompleteIntake", "recovered", "technicalRecovery",
    "recoverability", "sustainability", "leverage", "backlogStable", "governance", "autonomy", "runaway", "spiral",
    "backlogGrowth", "capital", "corrections", "runFailures"];
  const arms = Object.fromEntries(Object.entries(matched).map(([arm, samples]) => {
    const seeds = fn => samples.filter(fn).map(r => r.seed);
    const values = metrics.map(key => [key, samples.flatMap(s => s[key] === null ? [] : [+s[key]])]);
    const means = Object.fromEntries(values.map(([key, xs]) => [key, mean(xs)]));
    const missing = Object.fromEntries(values.filter(([, xs]) => xs.length < samples.length)
      .map(([key, xs]) => [key, samples.length - xs.length]));
    const paired = Object.fromEntries(["completed", "qualified", "interventions", "spent"].map(k =>
      [k, interval(samples.map((r, i) => r[k] - matched.Manual[i][k]))]));
    return [arm, { ...means, missing, paired, savings: interval(samples.map(s => s.savings)), breakEven: interval(samples.map(s => s.breakEven)),
      failureSeeds: { inactive: seeds(s => !s.completed), unfinished: seeds(s => s.remaining), unpriced: seeds(s => s.runs && s.spent <= s.capital),
        unresolved: seeds(s => s.unresolved), incompleteIntake: seeds(s => s.incompleteIntake),
        unrecovered: seeds(s => s.failures > s.recovered), noPayback: seeds(s => s.runs && s.breakEven === null),
        runaway: seeds(s => s.runaway), spiral: seeds(s => s.spiral) } }];
  }));
  return { arms, ...strategyGrades(arms) };
}

if (isMain(import.meta.url)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    jobs: { type: "string", default: "4" }, condition: { type: "string", default: "reference" }, all: { type: "boolean" },
  } });
  if (positionals.length > 1 || values.all && positionals.length)
    throw new Error("Use --all or [--condition NAME] [results.jsonl]");
  const results = {};
  for (const condition of values.all ? Object.keys(conditions) : [values.condition]) {
    const design = panel(condition);
    const rows = positionals.length ? (await readFile(positionals[0], "utf8")).trim().split("\n").map(line => JSON.parse(line)) :
      await runTrials(design, url, Number(values.jobs));
    results[condition] = analyzeOrganizations(rows, design);
  }
  console.log(JSON.stringify(results, null, 2));
}
