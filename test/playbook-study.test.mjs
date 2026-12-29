import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import RepoTown from "../src/engine/index.js";
import { contrast, run, scorecard, studyWorkload } from "../scripts/playbook-study.mjs";
import { frontier } from "../scripts/tune-playbooks.mjs";
import { load, pack, replay, show, simulate, unpack } from "../src/studies/legacy-archive.mjs";
import { enterpriseComparisons, enterprisePairs } from "../scripts/enterprise-aw-study.mjs";
import { checkApprovals } from "../scripts/check-approvals.mjs";
import { deliveryScreen, extensionDesign, extensions, horizon } from "../scripts/extension-design.mjs";
import { checkCut, cohort, runExtension } from "../scripts/extension-study.mjs";
import { fixture, recipeWorkload } from "../scripts/extension-recipe-study.mjs";
import { capacityInputs } from "../scripts/extension-capacity-study.mjs";
import { mergeInterval, recipe } from "../scripts/explore-delegation.mjs";
import { behaviorPlan, behaviorReport } from "../scripts/explore-behaviors.mjs";
import flow from "../spec/experiments/2026-12-14-flow.json" with { type: "json" };

test("capacity crosses five factors and changes only one per paired reference", () => {
  const { policies, references, seeds } = extensionDesign("capacity");
  assert.equal(seeds.length, 32);
  assert.equal(Object.keys(policies).length, 216);
  const factors = ["intensity", "capacity", "runnerSlots", "dispatch", "agentReviewRoute"];
  assert.equal(new Set(Object.values(policies).map(p => factors.map(k => p[k]).join("/"))).size, 216);
  for (const [arm, base] of Object.entries(references))
    assert.equal(factors.filter(k => policies[arm][k] !== policies[base][k]).length, 1);
});

test("capacity replays two matched towns, retaining upstream delay and censored review demand", () => {
  const design = extensionDesign("capacity");
  const seeds = ["capacity-fixture-a", "capacity-fixture-b"];
  const policies = Object.fromEntries(["unbounded", "fixed", "adaptive"].map(dispatch =>
    [dispatch, design.policies[`4x-low-2-${dispatch}-mixed`]]));
  const recipe = { seeds, policies, reference: "unbounded", id: flow.id, question: flow.question, commit: flow.commit, node: flow.node };
  const rows = simulate(recipe);
  replay(pack(recipe, rows));
  for (const [i, seed] of seeds.entries()) {
    const { incoming } = capacityInputs(seed);
    for (const group of Object.values(rows)) {
      const m = group[i].metrics;
      assert.equal(m.submissions + m.unsubmitted, incoming.length);
      assert.equal(m.agentCost - m.botSeconds, incoming.slice(0, m.submissions).reduce((s, t) => s + t.seconds, 0));
      assert.equal(m.arrivals, m.merges + m.open + m.abandonedPulls);
      assert.equal(m.requestsForReview, m.reviews + m.backlog + m.inReview + m.withdrawn);
      assert.equal(m.delivered, m.merges - m.defectiveMerges);
      assert.equal(m.totalCost, m.agentCost + m.reviewCost + m.busySeconds);
      assert(m.botPosts > 0 && m.reviewSeconds > 0 && m.reviewSeconds <= m.availableSeconds);
    }
    assert(rows.adaptive[i].metrics.dispatchWait > rows.unbounded[i].metrics.dispatchWait);
  }
});

test("changing runner capacity preserves unrelated opening-head CI tickets", () => {
  const { policies } = extensionDesign("capacity");
  function checks(slots) {
    const trace = [];
    run("capacity-isolation", policies[`2x-baseline-${slots}-unbounded-human`], trace);
    const first = new Map();
    for (const e of trace) if (e.type === "playbook:checks" && e.checks !== "pending" && !first.has(e.target))
      first.set(e.target, [e.checks, e.findings]);
    assert.equal(first.size, 26);
    return first;
  }
  assert.deepEqual(checks(1), checks(4));
});

test("review waits respond to clustered offers and variable service at equal nominal work", () => {
  function probe(hours, sizes) {
    const pulls = sizes.map((size, i) => ({ id: `p${i}`, size, checks: "success", author: "copilot",
      work: { domain: "ui", regions: [`r${i}`], responsePlan: { first: "human", seconds: hours[i] * 3600 } } }));
    const world = RepoTown.createWorld({ name: "sample/variability", host: false, pulls,
      people: studyWorkload().people.slice(0, 1) }, { seed: "capacity-queue-fixture", step: horizon.step,
      simulation: { meetings: [], requiredReviewers: 1, repair: { defectDensity: 0 } } });
    const review = structuredClone(RepoTown.playbooks.find(b => b.id === "town.review"));
    review.contributes.find(c => c.rule).rule.model = { version: 1, preferenceOffset: [[0, 50], [1, 50]],
      startDelayMinutes: [[0, 50], [1, 50]], workMinutes: [[30, 50], [31, 50]] };
    world.playbooks.enable(review, [{ id: "ada", priority: 12 }]);
    const waits = [];
    world.on("playbook:claimed", e => waits.push(e.time - horizon.start - hours[Number(e.target.slice(1))] * 3600));
    for (let tick = 0; tick < 80; tick++) world.step();
    assert.deepEqual(world.errors, []);
    assert.equal(waits.length, 3);
    return waits.reduce((a, b) => a + b);
  }
  // Kernel size factors 2+2+2 and 4+1+1. Hold first/last offer times fixed.
  const regular = probe([0, 2, 4], [120, 120, 120]);
  assert(probe([0, 0, 4], [120, 120, 120]) > regular);
  assert(probe([0, 2, 4], [500, 60, 60]) > regular);
});

test("a blocked review cohort stays in the wait metric but has no measured review or escape rate", () => {
  const row = run("blocked", { weeklyCoins: 0 });
  const scores = scorecard([row]);
  assert.equal(scores.unreviewed, 20);
  assert.equal(scores.cappedHours, 120);
  assert.equal(scores.medianHours, null);
  assert.equal(scores.busiestShare, null);
  assert.equal(scores.merges, 0);
  assert.equal(scores.escapesPer100, null);
  assert.equal(scores.exhaustedHours, 0);
  assert(scores.payrollBlocked > 0);
});

test("delayed reviewers join after day one; tracing preserves choices and counts first reviews only once", () => {
  const options = { delayedReviewers: true, requiredReviewers: 2, repair: { defectDensity: 0 } };
  const trace = [];
  const row = run("review-0", options, trace);
  assert.deepEqual(row, run(row.seed, options));
  assert("reviews" in row.metrics);
  const reviews = trace.filter(e => e.type === "playbook:completed" && e.action === "review");
  assert.equal(reviews.length, row.metrics.reviews);
  const joined = trace.findLast(e => e.type === "playbook:enabled" && e.id === "town.review");
  const resumed = reviews.find(e => e.owner !== "ada");
  assert(resumed.time >= joined.time);
  assert(Math.abs(row.metrics.recoveryHours - (resumed.time - joined.time) / 3600) < 1e-9);
  const initial = reviews.filter(e => /^p\d+$/.test(e.target));
  const served = new Set(initial.map(e => e.target));
  assert(initial.length > served.size);
  assert.equal(row.metrics.unreviewed, 20 - served.size);
  assert(trace.some(e => e.type === "playbook:claimed" && e.parts && e.alternatives.length && e.rejected.length));
});

test("Waypoint only places backlog issues and never joins the developer roster", () => {
  for (const placement of ["preplaced", "backlog"]) {
    const trace = [];
    const { metrics } = run("review-0", { placement }, trace);
    assert("firstDaySubmissions" in metrics);
    const claims = trace.filter(e => e.type === "playbook:claimed" && e.owner === "pm");
    assert(claims.every(e => e.action === "place"));
    assert.equal(new Set(claims.map(e => e.target)).size, placement === "backlog" ? 24 : 0);
    assert(metrics.firstDaySubmissions > 0 && metrics.firstDaySubmissions <= metrics.submissions);
  }
});

test("bootstrap pairs seeds, recomputes pooled rates, and subtracts the low-budget effect", () => {
  const rows = (a, b) => [a, b].map((merges, seed) => ({ seed, metrics: { merges, escaped: seed } }));
  const low = rows(1, 9), high = rows(3, 11);
  const effect = contrast(low, high);
  assert.deepEqual(effect.merges.ci95, [2, 2]);
  assert.equal(scorecard(low).escapesPer100, 10);
  assert.equal(effect.escapesPer100.delta, 100 / 14 - 10);
  assert.deepEqual(effect.escapesPer100.ci95, [100 / 14 - 10, 0]);
  assert.equal(contrast(high, rows(8, 16), low, high).merges.delta, 3);
  assert.equal(contrast(low, rows(0, 0)).escapesPer100.delta, null);
  assert.throws(() => contrast(low, high.toReversed()), assert.AssertionError);
});

test("the quality study separates test exposure, debt and surviving defects", () => {
  const row = run("quality-control-1", { experiment: "quality", debt: false, flakePercent: 0 });
  const m = row.metrics;
  assert.equal(m.principal + m.interest + m.retries + m.prFlakes + m.mainFlakes, 0);
  assert.ok(m.prTests > 0 && m.mainTests > 0 && m.qualityPoints > 0);
  assert.ok(m.prFindingRuns > 0 && m.prFindingRuns + m.prTestBreaks <= m.prTests);
  assert.equal(m.initial + m.regressions, m.removed + m.escaped + m.pending);
  assert.ok(m.defectiveMerges <= m.escaped && m.defectiveMerges <= m.merges);
  const blocked = run("quality-control", { experiment: "quality", weeklyCoins: 0, agents: false, runs: [] });
  const scores = scorecard([blocked]);
  assert.equal(scores.defectivePercent, null);
  assert.equal(scores.prFlakePercent, null);
  assert.equal(scores.prRedPercent, null);
  assert.equal(scores.mainRedPercent, null);
});

test("quality rates pool attempts and behaviors, not weekly percentages", () => {
  const rows = [1, 9].map((n, seed) => ({ seed, metrics: {
    behaviors: n, qualityPoints: seed ? 900 : 50, initial: 1 - seed, merges: n, escaped: 2 * seed, defectiveMerges: seed,
    prTests: n + 1, prTestBreaks: 1, prFindingRuns: 1, prFlakes: seed, mainTests: n, mainTestBreaks: seed, mainFlakes: 1,
  } }));
  const scores = scorecard(rows);
  assert.equal(scores.meanQuality, 95);
  assert.equal(scores.initialPer100, 10);
  assert.equal(scores.defectivePercent, 10);
  assert.equal(scores.escapesPer100, 20);
  assert.equal(scores.prFlakePercent, 10);
  assert.equal(scores.prRedPercent, 500 / 12);
  assert.equal(scores.mainRedPercent, 30);
  const clean = rows.map(({ seed, metrics }) => ({ seed, metrics: { ...metrics, mainFlakes: 0 } }));
  const effect = contrast(clean, rows);
  assert.equal(effect.mainRedPercent.delta, 20);
  assert.deepEqual(effect.mainRedPercent.ci95, [100 / 9, 100]);
});

test("Pareto selection keeps cost and quality trade-offs without rewarding missing exposure", () => {
  const base = { merges: 5, paid: 10, cappedHours: 32, escapesPer100: 2 };
  assert.deepEqual(frontier({
    base, faster: { ...base, merges: 6, paid: 12 }, safer: { ...base, escapesPer100: 0, cappedHours: 40 },
    slower: { ...base, cappedHours: 35 }, missing: { ...base, paid: 0, escapesPer100: null },
  }), ["base", "faster", "safer"]);
});

test("archiving preserves paired samples, including unobserved waits, without mixing seed orders", () => {
  const { measurements, ...metadata } = flow;
  const runs = unpack(flow);
  assert.deepEqual(pack(metadata, runs).measurements, measurements);
  assert.deepEqual(scorecard(runs.reference).recoveryHours, null);
  assert.throws(() => pack(metadata, { ...runs, treatment: runs.treatment.toReversed() }), /seed order/);
});

test("the experiment reader rejects incompatible formats and incomplete series", () => {
  assert.throws(() => unpack({ ...flow, version: 2 }), /Unsupported experiment/);
  assert.throws(() => unpack({ ...flow, seeds: [...flow.seeds, flow.seeds[0]] }), /distinct seed/);
  const broken = structuredClone(flow);
  broken.measurements.treatment.merges.pop();
  assert.throws(() => unpack(broken), /treatment.merges/);
});

test("enterprise replay matches intake before dispatch and keeps failed runs out of the PR count", () => {
  const record = load("2026-12-23-enterprise-aw");
  const pair = enterprisePairs(record);
  const { manual, aw, ranked, combined } = pair(0);
  assert.equal(manual.metrics.runs + ranked.metrics.runs, 0);
  for (const { metrics: m } of [aw, combined]) {
    assert(m.awMerges > 0 && m.failed > 0);
    assert.equal(m.runs, m.failed + m.awPRs);
    assert.equal(m.awPRs, m.awMerges + m.awClosed + m.awPending);
    assert.equal(m.merges + m.open + m.unsubmitted, 50);
  }
  record.inputHashes[1] = record.inputHashes[0];
  assert.throws(() => pair(1), /Changed sprint input/);
});

test("enterprise comparisons pool defects and apply limits to the paired interval, not just the estimate", () => {
  const design = { seeds: { statistics: "enterprise-test" }, gates: { minimumHoursSaved: 2, minimumExtraMerges: 0,
    maxExtraEscapesPer100: 1, maxExtraInitialReviewHours: 3, maxMeanAicPerGroup: 100 } };
  const panel = (aw, ranked) => Array.from({ length: 20 }, (_, i) => ({
    seed: `pair-${i}`, metrics: { merges: (i % 2 ? 39 : 9) + Number(aw), escaped: Number(aw && ranked && i < 4),
      cappedHours: aw ? 97 : 100, initialReviewHours: 10, aic: aw ? 50 : 0 },
  }));
  const rows = { manual: panel(false, false), ranked: panel(false, true), aw: panel(true, false), combined: panel(true, true) };
  const { aw, combined, combinedVsAW } = enterpriseComparisons(rows, design);
  assert(aw.passed);
  assert.equal(aw.extraMerges.delta, 20);
  assert.equal(combined.escapesPer100.delta, 100 * 4 / 500);
  assert(combined.escapesPer100.ci95[1] > 1);
  assert.deepEqual(combined.failures, ["escapes per 100"]);
  assert.equal(combinedVsAW.cappedHours.delta, 0);
  rows.aw.reverse();
  assert.throws(() => enterpriseComparisons(rows, design), /Unmatched aw sprint/);
});

test("study approval evidence follows the event head and current goal, including zero", () => {
  const handlers = {};
  checkApprovals({ on: (type, handler) => { handlers[type] = handler; } });
  const pin = { id: "p", H: ["opening", "first"], humanGoal: 1 };
  const approve = by => handlers["pull:reviewed"]({ ...pin, verdict: "approved", by });
  const merge = changes => handlers["pull:merged"]({ ...pin, ...changes });
  approve("a");
  approve("a");
  assert.throws(() => merge({ humanGoal: 2 }), /without required reviews/);
  assert.throws(() => merge({ H: ["opening", "repair"] }), /without required reviews/);
  assert.throws(() => merge({ H: ["reopened", "first"] }), /without required reviews/);
  approve("b");
  merge({ humanGoal: 2 });
  merge({ H: ["other", ""], humanGoal: 0 });
  assert.throws(() => merge({ H: undefined }), /missing review head/);
});

test("all extension selectors retain raw observations and pool only managed delivery", () => {
  for (const experiment of extensions) {
    const { seeds, policies, reference } = extensionDesign(experiment);
    const arm = (counts, escaped) => counts.map((managedMerges, i) =>
      ({ seed: seeds[i], metrics: { merges: 10, managedMerges, escaped: escaped[i], defectiveMerges: escaped[i], wait: i ? null : 5 } }));
    const record = pack({ id: flow.id, question: flow.question, commit: flow.commit, node: flow.node, seeds: seeds.slice(0, 2),
      policies: { a: policies[reference], b: policies[reference] }, reference: "a" },
    { a: arm([1, 9], [1, 0]), b: arm([2, 3], [0, 1]) });
    const { means, comparisons } = show(record);
    assert.equal(means.a.escapesPer100, 10);
    assert.equal(means.b.affectedPer100, 20);
    assert.equal(comparisons.b.escapesPer100.delta, 10);
    assert.deepEqual(comparisons.b.escapesPer100.denominators, [10, 5]);
    assert.deepEqual(comparisons.b.wait, { n: 1, delta: 0, ci95: null });
    assert.deepEqual(pack(record, unpack(record)), record);
    record.measurements.b.managedMerges[0] = 11;
    assert.throws(() => unpack(record), /managedMerges/);
  }
});

test("capped cohorts keep abandoned work but do not count it as still waiting", () => {
  const stats = cohort(["a", "b", "c"], new Map([["a", horizon.start + 5]]), new Set(["b"]), horizon.start + 20);
  assert.deepEqual(stats, { served: 1, unserved: 2, waiting: 1, abandoned: 1, waitingAge: 20,
    cappedSeconds: 15, cappedP90: 20, servedP50: 5, servedP90: 5 });
  const comparison = { cappedSeconds: { ci95: [-5, -1] }, served: { delta: 0 },
    cappedP90: { delta: 0 }, escapesPer100: { delta: null } };
  assert.equal(deliveryScreen("integration", comparison), "inconclusive");
  assert.equal(deliveryScreen("integration", { ...comparison, escapesPer100: { delta: 1 } }), "trade-off");
});

test("cut accounting includes partially served runners, removals and outstanding reservations", () => {
  const saved = { payroll: { issued: 5, available: 0, paid: 3, reserved: 2, expired: 0 }, ledger: {}, now: 15,
    items: [["p", { ci: { serial: 1, start: 12, kind: "pr" } }]], jobs: [["a", { pay: 2 }]],
    integration: { requests: [{}], queue: [], groups: [], stats: { requested: 3, removed: 1, landed: 1 } } };
  const pr = { requested: 3, completed: 1, cancelled: 1, running: 1, queued: 0, service: 10, wasted: 4, seconds: 17 };
  const cut = () => checkCut(saved, { error: null, runners: { pr } });
  cut();
  pr.seconds--;
  assert.throws(cut, assert.AssertionError);
  pr.seconds++;
  saved.integration.stats.landed++;
  assert.throws(cut, assert.AssertionError);
});

test("synthetic recipe uses pooled event quantiles and repeats size tickets across offer arms", () => {
  const { responses, observed } = fixture();
  assert.equal(observed.sampled, 108);
  assert.equal(responses.all.n, 102);
  assert.equal(responses.all.p50, 4320);
  assert.equal(observed.bands.small.merge.p90, null);
  const reference = recipeWorkload("recipe", studyWorkload, {});
  const offers = recipeWorkload("recipe", studyWorkload, { timing: "offers" });
  assert.deepEqual(reference.metrics, offers.metrics);
  assert.equal(reference.pulls.length, 16);
  assert.deepEqual(offers.pulls.map(p => [p.id, p.size]), reference.pulls.map(p => [p.id, p.size]));
  assert(offers.pulls.every(p => p.work.responsePlan) && reference.pulls.every(p => !p.work.responsePlan));
});

test("extension replay reproduces a paired smoke run and rejects changed cells", () => {
  const { policies: { simultaneous, simultaneous2 } } = extensionDesign("integration");
  const metadata = { id: flow.id, question: flow.question, commit: flow.commit, node: flow.node,
    policies: { simultaneous, simultaneous2 }, reference: "simultaneous", seeds: ["smoke"] };
  const record = pack(metadata, simulate(metadata));
  assert.equal(show(record).means.simultaneous.escapesPer100, null);
  assert(show(record).comparisons.simultaneous2.runnerWait.delta > 0);
  replay(record);
  record.measurements.simultaneous2.runnerWait[0]++;
  assert.throws(() => replay(record), /simultaneous2 \/ smoke changed/);
});

test("high-risk delay follows frozen requests, including new submissions, through landing or the cutoff", () => {
  const { seeds, policies } = extensionDesign("integration"), trace = [];
  const workload = () => {
    const town = studyWorkload(true, 1);
    town.pulls = town.pulls.slice(0, 1);
    town.issues[0].work.regions = ["new-a", "new-b", "new-c", "new-d"];
    return town;
  };
  const initial = new Set(workload().pulls.map(p => p.id));
  const { metrics } = runExtension(seeds[2], {
    ...policies.risk30, repair: { defectDensity: 0 }, flakePercent: 0,
  }, workload, trace);
  const requests = trace.filter(e => e.type === "merge_queue:requested" && e.risk >= 4);
  assert.ok(requests.some(e => initial.has(e.id)));
  assert.ok(requests.some(e => !initial.has(e.id)));
  const waits = requests.map(r => {
    const end = trace.find(e => ["playbook:merged", "merge_queue:removed"].includes(e.type) &&
      e.H[0] === r.H[0] && e.H[1] === r.H[1] && (e.time ?? e.at) >= r.at);
    return (end?.time ?? horizon.start + horizon.seconds) - r.at;
  }).sort((a, b) => a - b);
  assert.equal(metrics.highRiskRequests, requests.length);
  assert.equal(metrics.highRiskP90, waits[Math.ceil(.9 * waits.length) - 1]);
});

test("an absent assignment feature matches board policy; turnover stops only future bids", () => {
  const { board, boardTurnover } = extensionDesign("assignment").policies;
  const trace = [], turnover = [];
  const control = run("smoke", { experiment: "assignment" }, trace);
  assert.deepEqual(control, run("smoke", board));
  run("smoke", boardTurnover, turnover);
  const cut = horizon.start + 48 * 3600;
  const early = trace.filter(e => e.type === "playbook:completed" && e.action === "review" && e.time < cut);
  const counts = new Map();
  for (const e of early) counts.set(e.owner, 1 + (counts.get(e.owner) ?? 0));
  const [busiest] = [...counts.keys()].sort().sort((a, b) => counts.get(b) - counts.get(a));
  assert.deepEqual(turnover.filter(e => e.time < cut), trace.filter(e => e.time < cut));
  assert(!turnover.some(e => e.type === "playbook:claimed" && e.time >= cut && e.owner === busiest));
});

test("bot routing at zero protection does not count human-authored work as agent review labor", () => {
  const { human0, bot0 } = extensionDesign("routing").policies;
  const { human, bot } = simulate({ policies: { human: human0, bot: bot0 }, seeds: ["smoke"] });
  assert(human[0].metrics.agentSeconds > 0);
  assert.equal(bot[0].metrics.agentSeconds, 0);
  assert(bot[0].metrics.reviewSeconds > 0 && bot[0].metrics.botPosts > 0);
});

test("disjoint paths stay collision-free under the same scripted twenty-head sequence", () => {
  const { disjointAge50, sharedAge50 } = extensionDesign("overlap").policies;
  const { separate, shared } = simulate({ policies: { separate: disjointAge50, shared: sharedAge50 }, seeds: ["smoke"] });
  assert.equal(separate[0].metrics.served, shared[0].metrics.served);
  assert.equal(separate[0].metrics.collisionSeconds, 0);
  assert(shared[0].metrics.collisionSeconds > 0);
});

test("a slow Watch loses marked rows but not authoritative actions", () => {
  const { off, on, slow } = extensionDesign("explanation").policies;
  const rows = simulate({ policies: { off, on, slow }, seeds: ["smoke"] });
  assert.equal(rows.off[0].metrics.samples, 0);
  assert(rows.on[0].metrics.samples > rows.slow[0].metrics.samples);
  assert(rows.slow[0].metrics.missingRows > 0);
});

test("delegation exploration changes only access to agents and keeps batches independent", () => {
  const study = recipe("2026-12-14", "a", "slow-ci", 12);
  const { developers, mixed } = study.policies;
  assert.equal(developers.agents, false);
  assert.deepEqual(mixed, { ...developers, agents: true });
  const other = recipe("2026-12-14", "b", "slow-ci", 12);
  assert(!study.seeds.some(seed => other.seeds.includes(seed)));
  assert.throws(() => recipe("2026-12-14", "b", "missing", 12), /Unknown workload/);
});

test("NPC exploration balances workloads and behaviors, remembering even unmerged attempts", () => {
  const [first] = behaviorPlan([], []).choices;
  const previous = { policies: first.policies };
  const attempts = [{ key: first.key, id: `2026-12-14-behavior-${first.key}` }];
  const plan = behaviorPlan([previous, flow], attempts);
  assert.equal(plan.covered, 1);
  assert.deepEqual(plan.choices, behaviorPlan([], attempts).choices);
  assert.deepEqual(plan.choices, behaviorPlan([previous], []).choices);
  assert(plan.choices.every(c => c.behavior !== first.behavior && c.workload !== first.workload));
  assert.throws(() => behaviorPlan([], [...attempts, ...attempts]), /duplicate/);
  for (let i = 1; i < plan.total; i++) {
    const { key, change, policies } = behaviorPlan([], attempts).choices[0];
    const { developers, mixed, changedDevelopers, changedMixed } = policies;
    assert.deepEqual(changedDevelopers, { ...developers, ...change });
    assert.deepEqual(changedMixed, { ...mixed, ...change });
    assert.notDeepEqual(mixed, changedMixed);
    attempts.push({ key, id: `2026-12-14-behavior-${key}`, interaction: 0 });
  }
  assert.deepEqual(behaviorPlan([], attempts).choices, []);
});

test("NPC exploration workflow allows exactly the runner's keys", () => {
  const workflow = readFileSync(new URL("../.github/workflows/npc-exploration.md", import.meta.url), "utf8");
  const allowed = [...workflow.matchAll(/^\s+- "node scripts\/explore-behaviors\.mjs run (\S+)"$/gm)].map(m => m[1]);
  assert.deepEqual(allowed.toSorted(), behaviorPlan([], []).choices.map(c => c.key).toSorted());
});

test("NPC results compare the two changes, not the two final throughputs", () => {
  const { policies } = behaviorPlan([], []).choices[0];
  const seeds = ["a", "b"];
  const arm = merges => seeds.map(seed => ({ seed, metrics: { merges, escaped: 1, calls: 0,
    open: 2, cappedHours: 5, pending: 1, paid: 0, unsubmitted: 1 } }));
  const record = pack({ ...flow, policies, seeds, reference: "developers" }, {
    developers: arm(10), mixed: arm(15), changedDevelopers: arm(12), changedMixed: arm(16),
  });
  const { interaction, report } = behaviorReport(record);
  assert.equal(interaction, -1);
  assert.match(report, /changedMixed .* 2\/32/);
  record.measurements.changedDevelopers.calls[0] = 1;
  assert.throws(() => behaviorReport(record), /Unexpected agent call/);
});

test("delegation intervals use matched differences and ten-comparison critical values", () => {
  const rows = recipe("2026-12-14", "test", "standard", 12).seeds.map((seed, i) =>
    ({ seed, metrics: { merges: i % 4 * 5 } }));
  const mixed = rows.map(({ seed, metrics }, i) => ({ seed, metrics: { merges: metrics.merges + 1 + 2 * (i % 2) } }));
  const { mean, lower, upper } = mergeInterval(rows, mixed);
  assert.equal(mean, 2);
  assert(Math.abs(lower - (2 - 2.85690522 / Math.sqrt(127))) < 1e-8);
  assert.equal(lower + upper, 4);
  assert.deepEqual(mergeInterval(rows, rows), { mean: 0, sd: 0, lower: null, upper: null });
  assert.throws(() => mergeInterval(rows, mixed.toReversed()), assert.AssertionError);
  assert.throws(() => mergeInterval(rows.slice(1), mixed.slice(1)), assert.AssertionError);
});
