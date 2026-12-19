// A paired synthetic workload, not a target or a calibration of real developers.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import RepoTown from "../src/engine/index.js";
import { DAY } from "../src/engine/economy.js";
import { HOUR } from "../src/engine/playbooks/settings.js";
import { seat } from "../src/engine/playbooks/board.js";
import { random } from "../src/engine/util.js";
import { burst, intensity } from "../src/engine/playbooks/quality.js";
import defects from "../src/engine/playbooks/defects.json" with { type: "json" };
import { summarize } from "./production-study.mjs";
import { checkApprovals } from "./check-approvals.mjs";
import { extensions } from "./extension-design.mjs";
import { runExtension } from "./extension-study.mjs";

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
const waypoint = { id: "pm", avatar: "waypoint", script: "idle" };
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

const books = new Map(RepoTown.playbooks.map(book => [book.id, book]));
const initial = new Set(pulls.map(p => p.id));

export function studyWorkload(fixed = false, issueCount = 24) {
  const issues = Array.from({ length: issueCount }, (_, i) => {
    const work = scope(i + pulls.length);
    return { id: `i${i}`, work: fixed ? work : { ...work, alternatives: [work.regions.map(r => `${r}-${i % 4}`)] } };
  });
  return structuredClone({ developers, people, pulls, issues });
}

export function run(seed, options = {}, trace = null, observe = null) {
  if (extensions.includes(options.experiment)) return runExtension(seed, options, studyWorkload, trace);
  const { fixed, agents = true, reviewPriority, reviewers, delayedReviewers, experiment, distributed, debt, quality,
    runs = [{ id: "ci", status: "success" }], triage, placement, ...policy } = options;
  assert(placement == null || placement === "preplaced" || placement === "backlog", "Unknown issue placement");
  const warmup = experiment === "scheduled" || experiment === "live";
  assert(experiment == null || warmup || experiment === "quality", "Unknown study experiment");
  const { issues, pulls: requests } = studyWorkload(fixed, experiment === "scheduled" ? 0 : 24);
  if (placement === "backlog") for (const issue of issues) issue.work.unplaced = true;
  const input = {
    name: "sample/review", host: false, people: placement ? [...people, waypoint] : people,
    pulls: requests, issues, runs,
  };
  if (experiment === "quality") for (const pull of input.pulls) delete pull.checks;
  const warm = [...new Set(domains)].flatMap(domain => [0, 1].map(i => ({
    id: `warm-${domain}-${i}`, checks: "success", work: { domain, regions: ["shared", "form", "state", "edge"] },
  })));
  const world = RepoTown.createWorld(warmup ? { ...input, pulls: warm, issues: [] } : input, {
    seed, step: 0.25, debt, quality, simulation: {
      developers: placement ? { ...developers, [waypoint.id]: { role: "pm" } } : developers,
      weeklyCoins: 140, reviewCoins: 1, meetings: [{ start: 540, minutes: 20 }], ...policy,
    },
  });
  const board = world.playbooks;
  const roster = board.roster().filter(id => id !== waypoint.id);
  const day = DAY / world.game.step;
  if (warmup) {
    // Observe identical unmanaged merges half a day before the measurement week.
    board.enable(books.get("town.triage"), roster);
    for (let i = 0; i < 6.5 * day; i++) world.step();
    world.update({ ...input, issues: [], pulls: warm.map(p => ({ ...p, state: "merged" })) });
    for (let i = 0; i < 0.5 * day; i++) world.step();
    board.disable("town.triage");
    if (distributed) for (const [i, item] of [...input.pulls, ...issues].entries()) {
      item.work = { ...item.work, regions: item.work.regions.map(r => `${r}-${i}`) };
    }
    world.update(input);
  }
  if (experiment !== "scheduled") checkApprovals(world);
  const enableReviews = ids => board.enable(books.get("town.review"), reviewPriority == null ?
    ids : ids.map(id => ({ id, priority: reviewPriority })));
  if (reviewers !== undefined) assert(Number.isInteger(reviewers) && reviewers > 0 && reviewers <= roster.length);
  enableReviews(delayedReviewers ? ["ada"] : roster.slice(0, reviewers));
  if (triage) board.enable(triage, roster);
  for (const id of ["town.repair", "town.code", ...(agents ? ["town.delegate"] : [])]) board.enable(books.get(id), roster);
  const placed = new Set();
  if (placement) {
    world.on("issue:placed", ({ id, by }) => {
      assert.equal(by, waypoint.id);
      placed.add(id);
    });
    board.enable(books.get("town.place"), [waypoint.id]);
  }
  const start = board.snapshot().now;
  const first = new Map(), byReviewer = new Map(), claims = new Map(), history = new Map();
  let cancelled = 0, revisits = 0, availableCoins = board.settings.weeklyCoins, recoveryHours = null;
  let exhaustedHours = availableCoins ? null : 0;
  // Listen to events instead of sampling the bounded inspector history.
  world.on("playbook:claimed", event => {
    const { owner, target, time, pay, action } = event;
    const key = seat(action, target);
    assert(!claims.has(key), `Duplicate claim on ${key}`);
    claims.set(key, event);
    availableCoins -= pay;
    assert(availableCoins >= 0);
    if (!availableCoins) exhaustedHours ??= (time - start) / HOUR;
    if (action !== "delegate") {
      const recent = history.get(owner) ?? [];
      if (recent[0]?.target === target && recent[1].target !== target && time - recent[0].time <= HOUR) revisits++;
      history.set(owner, [recent[1], event]);
    }
  });
  function settle(event) {
    const key = seat(event.action, event.target), claim = claims.get(key);
    assert.equal(claim.owner, event.owner);
    claims.delete(key);
    if (event.type === "playbook:cancelled") {
      availableCoins += claim.pay;
      cancelled++;
    } else if (event.action === "review") {
      byReviewer.set(event.owner, (byReviewer.get(event.owner) ?? 0) + 1);
      if (initial.has(event.target) && !first.has(event.target)) first.set(event.target, (event.time - start) / HOUR);
      if (delayedReviewers && event.owner !== "ada") recoveryHours ??= (event.time - start) / HOUR - 24;
    }
  }
  world.on("playbook:completed", settle);
  world.on("playbook:cancelled", settle);
  if (trace) world.on("*", event => {
    if (event.type.startsWith("playbook:")) trace.push({ ...event, availableCoins });
  });
  // Monday 09:00 through Saturday 09:00, including unattended work at night.
  const episodes = new Map();
  let version = -1;
  function sampleEpisodes() {
    if (version === world.version) return;
    version = world.version;
    for (const [, p] of board.save().items) {
      if (p.quality == null || episodes.has(p.key)) continue;
      assert.equal(p.revision, 0);
      const scores = p.history.length ? p.history.map(burst) : p.regions.map(() => 0);
      const lambda = intensity(board.settings, p.repair.initialSize, p.quality, p.history);
      const k = board.settings.repair.dispersion;
      const clean = k ? (1 + lambda / k) ** -k : Math.exp(-lambda);
      episodes.set(p.key, { key: p.key, quality: p.quality, breadth: p.regions.length, scores, predicted: 1 - clean, defects: p.bugs.length });
    }
  }
  let firstDayReviews, firstDaySubmissions, idleWithOffers = 0, payrollBlocked = 0;
  let ticks = 0, built = 0, closed = 0, filed = 0;
  const community = board.settings.community;
  if (observe || community) world.on("*", event => {
    if (event.type === "pull:built") built++;
    if (event.type === "pull:closed") closed++;
    if (event.type === "issue:filed") filed++;
    // Delivery is one step behind the action, including the final drain below.
    if (ticks) observe?.(event, (ticks - 1) * 24 / day);
  });
  for (let d = 0; d < 5; d++) {
    for (let i = 0; i < day; i++) {
      world.step();
      ticks++;
      if (experiment) {
        sampleEpisodes();
        // Force the same external merge schedule before reviewers can change any heads.
        if (experiment === "scheduled" && !d && !i) world.update({ ...input, pulls: input.pulls.map(p => ({ ...p, state: "merged" })) });
        continue;
      }
      if (i + 1 !== day / 8) continue;
      // One noon sample per resident per workday, not a count of every rejected offer.
      for (const id of roster) {
        const status = board.status(id);
        if (status.doing || status.paused) continue;
        if (!status.reason && status.todo.length) idleWithOffers++;
        if (status.reason === "Not enough payroll") payrollBlocked++;
      }
    }
    if (!d) {
      ({ reviews: firstDayReviews, submissions: firstDaySubmissions } = board.snapshot().stats);
      if (delayedReviewers) enableReviews(roster);
    }
  }
  const { stats, payroll, ledger, now, error } = board.snapshot();
  assert.equal(error, null);
  const { issued, available, reserved, paid, expired } = payroll;
  assert.equal(issued, available + reserved + paid + expired);
  assert.equal(reserved, board.save().jobs.reduce((n, [, j]) => n + j.pay, 0));
  for (const row of Object.values(ledger)) {
    assert.equal(row.initial + row.regressions, row.removed + row.escaped + row.pending);
    assert.equal(row.test + row.review, row.removed + row.knownPending + row.knownEscaped);
  }
  const open = world.model.entities.filter(e => e.kind === "pull" && e.state === "open").length;
  const { reviews, repairs, submissions, collisions, rerouted, calls, managedMerges, defectiveMerges } = stats;
  const merges = stats.merges - (warmup ? warm.length : 0);
  const { principal, interest } = world.model.debt ?? { principal: 0, interest: 0 };
  // World events are delivered at the start of the following step. Freeze all
  // counters above before draining the final tick's events.
  world.step();
  assert.equal(merges + open + closed, pulls.length + (community ? built : submissions));
  assert.deepEqual(world.errors, []);
  assert.equal(placed.size, placement === "backlog" ? issues.length : 0);
  assert.equal(availableCoins, available);
  assert.equal([...byReviewer.values()].reduce((a, b) => a + b, 0), reviews);
  const total = key => Object.values(ledger).reduce((n, row) => n + row[key], 0);
  if (experiment) {
    const samples = [...episodes.values()];
    assert.equal(samples.length, pulls.length + submissions);
    assert.equal(samples.reduce((sum, p) => sum + p.defects, 0), total("initial"));
    if (experiment === "quality") {
      assert.equal(merges, managedMerges);
      const { prTests, prTestBreaks, prFlakes, prFindingRuns, retries, mainTests, mainTestBreaks, mainFlakes, ciDebtSeconds } = stats;
      return { seed, metrics: {
        behaviors: samples.reduce((sum, p) => sum + p.breadth, 0),
        qualityPoints: samples.reduce((sum, p) => sum + p.quality * p.breadth, 0),
        initial: total("initial"), regressions: total("regressions"), test: total("test"), review: total("review"),
        removed: total("removed"), pending: total("pending"), escaped: total("escaped"),
        merges, defectiveMerges, open, unsubmitted: issues.length - submissions, repairs, principal, interest,
        prTests, prTestBreaks, prFlakes, prFindingRuns, retries, mainTests, mainTestBreaks, mainFlakes, ciDebtSeconds,
      } };
    }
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
  const waits = [...first.values()], served = summarize(waits), unreviewed = pulls.length - first.size;
  const horizon = (now - start) / HOUR;
  return { seed, metrics: { firstDayReviews, reviews, repairs, submissions, merges, open,
    unsubmitted: issues.length + filed - (community ? built : submissions),
    ...(placement && { firstDaySubmissions }),
    paid, reserved, available, exhaustedHours, collisions, rerouted, calls, cancelled, revisits, flowBreaks: stats.flowBreaks,
    reviewers: byReviewer.size, busiestShare: reviews ? Math.max(...byReviewer.values()) / reviews : null, recoveryHours,
    idleWithOffers, payrollBlocked,
    unreviewed, medianHours: served.median ?? null, p95Hours: served.p95 ?? null,
    cappedHours: (waits.reduce((a, b) => a + b, 0) + unreviewed * horizon) / pulls.length,
    detected: total("test") + total("review"), removed: total("removed"), pending: total("pending"), escaped: total("escaped") } };
}

const coverage = Object.fromEntries(Object.keys(defects.profiles).map(type => [type, { reach: 90, assertion: 90 }]));
const cases = {
  baseline: {}, higherPay: { reviewCoins: 5 }, higherPriority: { reviewPriority: 12 },
  largerBudget: { weeklyCoins: 350 }, bothHigher: { weeklyCoins: 350, reviewCoins: 5 },
  twoReviewers: { requiredReviewers: 2 }, strongerTests: { coverage },
  noDelegation: { agents: false }, noSharing: { sharingPercent: 0 }, fasterFocus: { focusMinutes: 6 },
  fixedScope: { fixed: true }, fixedNoAgentBriefing: { fixed: true, briefPercent: 0 },
  noBudget: { weeklyCoins: 0 }, delayedReviewers: { delayedReviewers: true },
  waypointPreplaced: { placement: "preplaced" }, waypointBacklog: { placement: "backlog" },
};

/** @type {Record<string, [string, string, number]>} */
const extensionRates = {
  escapesPer100: ["escaped", "managedMerges", 100], affectedPer100: ["defectiveMerges", "managedMerges", 100],
  botPercent: ["botSamples", "responseSamples", 100], fallbackPercent: ["fallbackSamples", "startingPulls", 100],
  censoredPercent: ["fixtureCensored", "fixturePulls", 100], utilization: ["busySeconds", "slotSeconds", 1],
  meanExpertise: ["expertiseSum", "reviewClaims", 1], thinShare: ["thinPaths", "startingPaths", 1],
  bytesPerSample: ["bytes", "samples", 1], secondsPerAgent: ["agentSeconds", "startingAgents", 1],
  collisionPerHead: ["collisionSeconds", "startingPulls", 1],
  humanUtilization: ["reviewSeconds", "availableSeconds", 1], offeredLoad: ["demandSeconds", "availableSeconds", 1],
  substantiveCoverage: ["substantivePulls", "arrivals", 1], silentShare: ["silentApprovals", "approvals", 1],
  meanReviewWait: ["reviewWaitSeconds", "requestsForReview", 1], meanCIWait: ["runnerWait", "ciRequests", 1],
  meanQueueWait: ["queueSeconds", "queueRequests", 1],
};

function ratesFor(metrics, experiment) {
  const per100 = (count, exposure) => exposure ? 100 * count / exposure : null;
  if (extensions.includes(experiment)) {
    return Object.fromEntries(Object.entries(extensionRates)
      .filter(([, [count, exposure]]) => count in metrics && exposure in metrics)
      .map(([key, [count, exposure, scale]]) => [key, sum => sum(exposure) ? scale * sum(count) / sum(exposure) : null]));
  }
  return {
    escapesPer100: sum => per100(sum("escaped"), sum("merges")),
    ...("qualityPoints" in metrics && {
      meanQuality: sum => sum("behaviors") ? sum("qualityPoints") / sum("behaviors") : null,
      initialPer100: sum => per100(sum("initial"), sum("behaviors")),
      defectivePercent: sum => per100(sum("defectiveMerges"), sum("merges")),
      prFlakePercent: sum => per100(sum("prFlakes"), sum("prTests") - sum("prTestBreaks")),
      prRedPercent: sum => per100(sum("prFlakes") + sum("prTestBreaks") + sum("prFindingRuns"), sum("prTests")),
      mainRedPercent: sum => per100(sum("mainFlakes") + sum("mainTestBreaks"), sum("mainTests")),
    }),
  };
}

export function scorecard(rows) {
  const means = Object.fromEntries(Object.keys(rows[0].metrics).map(key =>
    [key, summarize(rows.map(row => row.metrics[key])).mean ?? null]));
  for (const [key, rate] of Object.entries(ratesFor(means, rows[0].experiment))) means[key] = rate(field => means[field]);
  return means;
}

// Resample whole seed blocks. For an interaction subtract the second paired
// effect from the first; rates always use the exposure in the resampled block.
export function contrast(...groups) {
  assert(groups.length === 2 || groups.length === 4);
  const seeds = groups[0].map(row => row.seed);
  assert.equal(new Set(seeds).size, seeds.length);
  for (const rows of groups) assert.deepEqual(rows.map(row => row.seed), seeds);
  const rng = random("review-bootstrap");
  const indices = seeds.map((_, i) => i);
  const samples = Array.from({ length: 1000 }, () => indices.map(() => Math.floor(rng() * seeds.length)));
  const { metrics, experiment } = groups[0][0], rates = ratesFor(metrics, experiment);
  assert(groups.every(rows => rows.every(row => row.experiment === experiment)), "Incompatible experiment selectors");
  return Object.fromEntries([...new Set([...Object.keys(metrics), ...Object.keys(rates)])].map(key => {
    const rate = Object.hasOwn(rates, key) ? rates[key] : null;
    const exposure = rate && extensions.includes(experiment) ? extensionRates[key][1] : null;
    const complete = indices.map(i => exposure ? groups.every(rows => rows[i].metrics[exposure] != null) &&
      groups.some(rows => rows[i].metrics[exposure] > 0) : !!rate || groups.every(rows => rows[i].metrics[key] != null));
    const n = complete.filter(Boolean).length;
    function effect(block) {
      const paired = block.filter(i => complete[i]);
      if (!paired.length) return null;
      const values = groups.map(rows => {
        const sum = field => paired.reduce((s, i) => s + rows[i].metrics[field], 0);
        return rate ? rate(sum) : sum(key) / paired.length;
      });
      if (values.includes(null)) return null;
      return (values[1] - values[0]) - (groups.length === 4 ? values[3] - values[2] : 0);
    }
    const delta = effect(indices);
    const draws = n > 1 && delta != null ? samples.map(effect).filter(v => v != null).sort((a, b) => a - b) : [];
    const ci95 = draws.length === samples.length ? [.025, .975].map(p => draws[Math.ceil(p * draws.length) - 1]) : null;
    const denominators = exposure ? groups.map(rows => rows.every(row => row.metrics[exposure] == null) ? null :
      rows.reduce((total, row) => total + (row.metrics[exposure] ?? 0), 0)) : null;
    return [key, { n, delta, ci95, ...(denominators && { denominators }) }];
  }));
}

export function study(count = 16) {
  const seeds = Array.from({ length: count }, (_, i) => `review-${i}`);
  const runs = Object.fromEntries(Object.entries(cases).map(([name, options]) => [name, seeds.map(seed => run(seed, options))]));
  assert.deepEqual(runs.fixedScope, runs.fixedNoAgentBriefing);
  const means = Object.fromEntries(Object.entries(runs).map(([name, rows]) => [name, scorecard(rows)]));
  const comparisons = Object.fromEntries(Object.keys(cases).filter(name => name !== "baseline")
    .map(name => [name, contrast(runs.baseline, runs[name])]));
  const interaction = contrast(runs.largerBudget, runs.bothHigher, runs.baseline, runs.higherPay);
  return { seeds: count, cases, means, comparisons, interaction, runs };
}

export function report(data) {
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: import.meta.dirname, encoding: "utf8" }).trim();
  console.log(JSON.stringify({ commit, node: process.version, ...data }));
}

function burstStudy() {
  const seeds = Array.from({ length: 16 }, (_, i) => `review-${i}`);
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
      const samples = row => row.samples;
      assert.deepEqual(runs.full.map(samples), runs.strongerTests.map(samples));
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

if (import.meta.main) {
  const { values } = parseArgs({ options: { bursts: { type: "boolean" }, trace: { type: "string" }, case: { type: "string" } } });
  if (values.bursts) {
    assert(values.trace === undefined && values.case === undefined, "--bursts cannot be combined with --trace or --case");
    burstStudy();
  } else if (values.trace !== undefined) {
    const name = values.case ?? "baseline", trace = [];
    assert(values.trace && Object.hasOwn(cases, name), "Expected --trace SEED and a known --case");
    report({ name, options: cases[name], ...run(values.trace, cases[name], trace), trace });
  } else {
    assert(values.case === undefined, "--case requires --trace SEED");
    report(study());
  }
}
