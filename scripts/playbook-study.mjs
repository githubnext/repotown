// A paired synthetic workload, not a target or a calibration of real developers.
import assert from "node:assert/strict";
import RepoTown from "../src/engine/index.js";
import { DAY } from "../src/engine/economy.js";
import defects from "../src/engine/playbooks/defects.json" with { type: "json" };

const developers = {
  ada: { team: "app", skills: { ui: 90, a11y: 86 }, affinity: { ui: 4 }, buddies: ["bea"], proficiency: "experienced" },
  bea: { team: "app", skills: { ui: 76, test: 84 }, buddies: ["ada"], riskAversion: 2 },
  cam: { team: "app", skills: { ui: 83, api: 65 }, affinity: { api: -4 }, sessionLimit: 0 },
  dev: { team: "core", skills: { api: 93, db: 84 }, affinity: { db: 4 }, minimumScore: 7 },
  eli: { team: "core", skills: { api: 76, db: 90 }, proficiency: "learning", switchCost: 3 },
  fin: { team: "core", skills: { api: 70, ops: 84 }, riskAversion: 2, buddies: ["hal"] },
  gia: { team: "tools", skills: { ci: 87, test: 85 }, sessionLimit: 1 },
  hal: { team: "tools", skills: { ops: 93, release: 86 }, proficiency: "experienced", buddies: ["fin"] },
  ivy: { team: "tools", skills: { ci: 74, release: 78 }, affinity: { release: 3 }, proficiency: "learning" },
  jay: { team: "app", skills: { ui: 77, test: 72, api: 70 }, minimumScore: 8, sessionLimit: 0 },
};
const people = Object.keys(developers).map((id, i) => ({ id, avatar: i % 2 ? "mona" : "ducky", script: "idle" }));
const domains = ["ui", "api", "ui", "db", "ops", "api", "a11y", "test", "ci", "release"];
function scope(i) {
  const domain = domains[i % domains.length], priority = ["security", "maintenance", "ux"][i % 3];
  const regions = ["shared", "form", "state", "edge"].slice(0, i % 6 === 0 ? 4 : i % 3 === 1 ? 2 : 1);
  return { domain, priority, regions };
}
const authors = ["ada", "dev", "bea", "eli"];
const pulls = Array.from({ length: 20 }, (_, i) => {
  const work = scope(i);
  return { id: `p${i}`, checks: "success", size: 40 * work.regions.length ** 2,
    ...(i < authors.length ? { work: { ...work, authorId: authors[i] } } :
      { work, ...(i < 18 && { author: "copilot", health: 55 + i * 7 % 36 }) }) };
});

function run(seed, options) {
  const { fixed, agents = true, reviewPriority, ...policy } = options;
  const issues = Array.from({ length: 24 }, (_, i) => {
    const work = scope(i + pulls.length);
    return { id: `i${i}`, work: fixed ? work : { ...work, alternatives: [work.regions.map(r => `${r}-${i % 4}`)] } };
  });
  const world = RepoTown.createWorld({ name: "sample/review", host: false, people, pulls, issues, runs: [{ id: "ci", status: "success" }] }, {
    seed, step: 0.25, simulation: { developers, weeklyCoins: 140, reviewCoins: 1, meetings: [{ start: 540, minutes: 20 }], ...policy },
  });
  const board = world.playbooks;
  for (const book of RepoTown.playbooks.slice(1)) {
    if (!agents && book.id === "town.delegate") continue;
    board.enable(book, book.id === "town.review" && reviewPriority != null ?
      board.roster().map(id => ({ id, priority: reviewPriority })) : board.roster());
  }
  // Monday 09:00 through Saturday 09:00, including unattended work at night.
  const day = DAY / world.game.step;
  for (let i = 0; i < day; i++) world.step();
  const firstDayReviews = board.snapshot().stats.reviews;
  for (let i = day; i < 5 * day; i++) world.step();
  assert.deepEqual(world.errors, []);
  const { stats, payroll, ledger } = board.snapshot();
  const { issued, available, reserved, paid, expired } = payroll;
  assert.equal(issued, available + reserved + paid + expired);
  assert.equal(reserved, board.save().jobs.reduce((n, [, j]) => n + j.pay, 0));
  for (const row of Object.values(ledger)) {
    assert.equal(row.initial + row.regressions, row.removed + row.escaped + row.pending);
    assert.equal(row.test + row.review, row.removed + row.knownPending + row.knownEscaped);
  }
  const open = world.model.entities.filter(e => e.kind === "pull" && e.state === "open").length;
  const { reviews, repairs, submissions, merges, collisions, rerouted, calls } = stats;
  assert.equal(merges + open, pulls.length + submissions);
  const total = key => Object.values(ledger).reduce((n, row) => n + row[key], 0);
  return { firstDayReviews, reviews, repairs, submissions, merges, open, unsubmitted: issues.length - submissions,
    paid, collisions, rerouted, calls,
    detected: total("test") + total("review"), removed: total("removed"), pending: total("pending"), escaped: total("escaped") };
}

const coverage = Object.fromEntries(Object.keys(defects.profiles).map(type => [type, { reach: 90, assertion: 90 }]));
const cases = {
  baseline: {}, higherPay: { reviewCoins: 5 }, higherPriority: { reviewPriority: 12 },
  largerBudget: { weeklyCoins: 350 }, bothHigher: { weeklyCoins: 350, reviewCoins: 5 },
  twoReviewers: { requiredReviewers: 2 }, strongerTests: { coverage },
  noDelegation: { agents: false }, noSharing: { sharingPercent: 0 }, noFlowBonus: { flowPercent: 100 },
  fixedScope: { fixed: true }, fixedNoAgentBriefing: { fixed: true, briefPercent: 0 },
};
const seeds = Array.from({ length: 16 }, (_, i) => `review-${i}`);
const results = Object.fromEntries(Object.entries(cases).map(([name, options]) => [name, seeds.map(seed => run(seed, options))]));
assert.deepEqual(results.fixedScope, results.fixedNoAgentBriefing);
const means = Object.fromEntries(Object.entries(results).map(([name, runs]) => [name,
  Object.fromEntries(Object.keys(runs[0]).map(key => [key, runs.reduce((sum, row) => sum + row[key], 0) / seeds.length]))]));
console.log(JSON.stringify({ seeds: seeds.length, means }, null, 2));
