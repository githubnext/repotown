// A paired synthetic workload, not a target or a calibration of real developers.
import assert from "node:assert/strict";
import RepoTown from "../src/engine/index.js";
import { DAY } from "../src/engine/economy.js";
import { random } from "../src/engine/util.js";
import { burst, faultTickets } from "../src/engine/playbooks/quality.js";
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
  const { fixed, agents = true, reviewPriority, experiment, distributed, ...policy } = options;
  const issues = Array.from({ length: experiment === "scheduled" ? 0 : 24 }, (_, i) => {
    const work = scope(i + pulls.length);
    return { id: `i${i}`, work: fixed ? work : { ...work, alternatives: [work.regions.map(r => `${r}-${i % 4}`)] } };
  });
  const input = { name: "sample/review", host: false, people, pulls: structuredClone(pulls), issues, runs: [{ id: "ci", status: "success" }] };
  const warm = [...new Set(domains)].flatMap(domain => [0, 1].map(i => ({
    id: `warm-${domain}-${i}`, checks: "success", work: { domain, regions: ["shared", "form", "state", "edge"] },
  })));
  const world = RepoTown.createWorld(experiment ? { ...input, pulls: warm, issues: [] } : input, {
    seed, step: 0.25, simulation: { developers, weeklyCoins: 140, reviewCoins: 1, meetings: [{ start: 540, minutes: 20 }], ...policy },
  });
  const board = world.playbooks;
  const day = DAY / world.game.step;
  if (experiment) {
    // Observe identical unmanaged merges half a day before the measurement week.
    board.enable(RepoTown.playbooks[0], board.roster());
    for (let i = 0; i < 6.5 * day; i++) world.step();
    world.update({ ...input, issues: [], pulls: warm.map(p => ({ ...p, state: "merged" })) });
    for (let i = 0; i < 0.5 * day; i++) world.step();
    board.disable("town.triage");
    if (distributed) for (const [i, item] of [...input.pulls, ...issues].entries()) {
      item.work = { ...item.work, regions: item.work.regions.map(r => `${r}-${i}`) };
    }
    world.update(input);
  }
  for (const book of RepoTown.playbooks) {
    if (!["town.review", "town.repair", "town.code", "town.delegate"].includes(book.id)) continue;
    if (!agents && book.id === "town.delegate") continue;
    board.enable(book, book.id === "town.review" && reviewPriority != null ?
      board.roster().map(id => ({ id, priority: reviewPriority })) : board.roster());
  }
  // Monday 09:00 through Saturday 09:00, including unattended work at night.
  const episodes = new Map();
  let version = -1;
  function step() {
    world.step();
    if (!experiment || version === world.version) return;
    version = world.version;
    for (const [, p] of board.save().items) {
      if (p.quality == null || episodes.has(p.key)) continue;
      assert.equal(p.revision, 0);
      const scores = p.history.map(burst);
      const clean = scores.reduce((v, score) => v * (1 - faultTickets(p.quality, score, policy.burstStrengthPercent) / 200), 1);
      episodes.set(p.key, { key: p.key, quality: p.quality, breadth: p.regions.length, scores, predicted: 1 - clean, defects: p.bugs.length });
    }
  }
  step();
  // Force the same external merge schedule before reviewers can change any heads.
  if (experiment === "scheduled") world.update({ ...input, pulls: input.pulls.map(p => ({ ...p, state: "merged" })) });
  for (let i = 1; i < day; i++) step();
  const firstDayReviews = board.snapshot().stats.reviews;
  for (let i = day; i < 5 * day; i++) step();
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
  const { reviews, repairs, submissions, collisions, rerouted, calls, managedMerges, defectiveMerges } = stats;
  const merges = stats.merges - (experiment ? warm.length : 0);
  assert.equal(merges + open, pulls.length + submissions);
  const total = key => Object.values(ledger).reduce((n, row) => n + row[key], 0);
  if (experiment) {
    const samples = [...episodes.values()];
    assert.equal(samples.length, pulls.length + submissions);
    assert.equal(samples.reduce((sum, p) => sum + p.defects, 0), total("initial"));
    const perMerge = n => managedMerges ? n / managedMerges : null;
    return { samples, metrics: {
      initialRisk: samples.filter(p => p.defects).length / samples.length,
      regressionsPerRevision: repairs ? total("regressions") / repairs : null,
      defectiveShare: perMerge(defectiveMerges), escapesPer100: perMerge(100 * total("escaped")),
      reviewsPerMerge: perMerge(reviews), repairsPerMerge: perMerge(repairs),
      merges, managedMerges, defectiveMerges, open, unsubmitted: issues.length - submissions, collisions,
      ...Object.fromEntries(Object.keys(Object.values(ledger)[0]).map(k => [k, total(k)])),
    } };
  }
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
function burstStudy() {
  const rng = random("burst-bootstrap");
  const mean = rows => rows.reduce((sum, x) => sum + x, 0) / rows.length;
  function paired(rows, control) {
    return Object.fromEntries(Object.keys(rows[0].metrics).map(key => {
      const differences = rows.flatMap(({ metrics }, i) => {
        const a = metrics[key], b = control[i].metrics[key];
        return a == null || b == null ? [] : [a - b];
      });
      if (!differences.length) return [key, null];
      const draws = Array.from({ length: 1000 }, () =>
        mean(differences.map(() => differences[Math.floor(rng() * differences.length)]))).sort((a, b) => a - b);
      return [key, { pairs: differences.length, delta: mean(differences), interval95: [draws[24], draws[974]] }];
    }));
  }
  const results = {};
  for (const experiment of ["scheduled", "live"]) {
    const arms = { control: { burstStrengthPercent: 0 }, half: { burstStrengthPercent: 50 }, full: { burstStrengthPercent: 100 },
      distributedControl: { distributed: true, burstStrengthPercent: 0 }, distributed: { distributed: true }, strongerTests: { coverage } };
    const runs = Object.fromEntries(Object.entries(arms).map(([name, options]) => [name, seeds.map(seed =>
      run(seed, { experiment, fixed: true, burstStrengthPercent: 100, ...options }))]));
    if (experiment === "scheduled") {
      assert.deepEqual(runs.full.map(r => r.samples), runs.strongerTests.map(r => r.samples));
      // Region names key the fault draws, so compare each layout to its own control.
      assert.deepEqual(runs.distributedControl, runs.distributed);
    }
    results[experiment] = Object.fromEntries(Object.entries(runs).map(([name, rows]) => {
      const reference = name === "strongerTests" ? "full" : name === "distributed" ? "distributedControl" : "control";
      return [name, { reference, paired: paired(rows, runs[reference]), rows }];
    }));
  }
  console.log(JSON.stringify({ seeds, results }));
}

if (process.argv.includes("--bursts")) burstStudy();
else {
  const results = Object.fromEntries(Object.entries(cases).map(([name, options]) => [name, seeds.map(seed => run(seed, options))]));
  assert.deepEqual(results.fixedScope, results.fixedNoAgentBriefing);
  const means = Object.fromEntries(Object.entries(results).map(([name, runs]) => [name,
    Object.fromEntries(Object.keys(runs[0]).map(key => [key, runs.reduce((sum, row) => sum + row[key], 0) / seeds.length]))]));
  console.log(JSON.stringify({ seeds: seeds.length, means }, null, 2));
}
