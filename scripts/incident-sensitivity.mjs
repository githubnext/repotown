// Exploratory contrasts only. Read a fresh worker panel, never modify its recipe or archive.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { group, mean } from "../src/engine/experiment-statistics.js";
import { runTrials } from "./study.mjs";
import { resolveStudy } from "../public/studies.js";
import { scenario, trial } from "../public/cracktro/studies/monday-morning-model.js";
import { fridayTrial, policies } from "../public/cracktro/studies/friday-followup-model.js";
import { weekendPortfolio } from "../src/engine/enterprise-example.js";
import { random } from "../src/engine/util.js";
import { createPortfolio } from "../src/engine/portfolio.js";
import * as calendar from "../src/engine/playbooks/calendar.js";

const [, , id, path] = process.argv;
const panels = {
  observability: {
    arms: ["minimal/closed", "targeted/closed", "comprehensive/closed"],
    fields: ["failed", "detected", "diagnosed", "correct", "recovered", "spend"],
    variant: config => ({ ...config, scenario: 2 }),
  },
  "blind-investigator": {
    arms: ["Audit only", "Complete"],
    fields: ["edgeRecall", "contained", "customerMinutes", "unnecessary", "hours", "totalCost"],
    variant: config => ({ ...config, hours: 2 }),
  },
  "friday-release": {
    arms: ["Continuous"],
    fields: ["customerMinutes", "authorizationMinutes", "pending", "followPending", "falseHolds"],
    variant: () => ({ policy: "discretionary" }),
  },
  "monday-morning": {
    arms: ["Sunday incident", "Compensatory rest"],
    fields: ["monday", "merges", "growth", "recovery", "overtime", "humanHours"],
    start(seed, policy, operators) {
      const input = scenario(seed, policy, { weekendPortfolio, random });
      if (operators) for (const repo of input.repositories) repo.deploymentOperators = ["sam", "bea"];
      return trial(createPortfolio(input), calendar);
    },
  },
  "friday-followup": {
    arms: ["Rotating call", "Call without fatigue"],
    fields: ["exposure", "cohortExposure", "cohortPending", "delivered", "cost", "fatigue"],
    start(seed, policy, handoff) {
      return fridayTrial(seed, { ...policies[policy], handoff });
    },
  },
};
assert(Object.hasOwn(panels, id) && path, "Usage: node scripts/incident-sensitivity.mjs STUDY PANEL.jsonl");
const { design, url, runs } = await resolveStudy(id);
const { arms, fields, variant, start } = panels[id];
const rows = (await readFile(path, "utf8")).trim().split("\n").map(line => JSON.parse(line));
assert.deepEqual(rows.map(({ arm, seed, config, position }) => [arm, seed, config, position.step]),
  runs.map(({ arm, seed, config, steps }) => [arm, seed, config, steps]));
const baseline = arms.flatMap(arm => rows.filter(row => row.arm === arm));
assert.equal(baseline.length, arms.length * design.seeds.length);
const changed = [];
if (start) {
  // These switches are not worker inputs. Check direct model parity before changing them.
  for (const { arm, seed, config, state } of baseline) {
    const replay = enabled => {
      const run = start(seed, config.policy, enabled);
      for (let step = 0; step < design.steps; step++) run.step();
      return run.read();
    };
    assert.deepEqual(replay(false), state, `${arm} seed ${seed}`);
    changed.push({ arm, seed, state: replay(true) });
  }
} else {
  const configs = Object.fromEntries(arms.map(arm => [arm, variant(design.arms[arm])]));
  changed.push(...await runTrials({ ...design, arms: configs }, url, 1));
}
assert.deepEqual(changed.map(r => [r.arm, r.seed]), baseline.map(r => [r.arm, r.seed]));
// Undiagnosed trials use -1 for accuracy. Count correct diagnoses over all trials.
const metrics = state => id === "observability" ? { ...state, correct: Number(state.accuracy === 1) } : state;
const pairs = baseline.map(({ arm, state }, i) => ({ arm, before: metrics(state), after: metrics(changed[i].state) }));
console.log(JSON.stringify(group(pairs, p => p.arm, block => Object.fromEntries(fields.map(field => {
  const before = block.map(p => p.before[field]), after = block.map(p => p.after[field]);
  assert([...before, ...after].every(Number.isFinite), field);
  const delta = after.map((x, i) => x - before[i]);
  return [field, { before: mean(before), after: mean(after), delta: mean(delta),
    lower: delta.filter(x => x < 0).length, higher: delta.filter(x => x > 0).length }];
}))), null, 2));
