import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import RepoTown from "../src/engine/index.js";
import { emptyCity, saveOf } from "../src/engine/picker.js";
import { discoverPlaybooks } from "../src/server/playbooks.mjs";
import { actions, index, QUANTUM, schema } from "../src/engine/playbooks/decision.js";
import { infer, preference } from "../src/engine/playbooks/inference.js";
import { createAnalytics } from "../src/engine/ui/analytics.js";
import { validate } from "../src/engine/ui/manifest.js";
import { policyDashboards } from "../src/engine/ui/policy.js";
import { currentCatalogDigest, policyCatalog } from "../scripts/policy/catalog.mjs";
import { challengeDesign, template, validateDesign } from "../scripts/policy/design.mjs";
import { spsa } from "../scripts/policy/campaign.mjs";
import { attainment, byAttainment } from "../scripts/policy/evolution.mjs";
import { fitPlaybooks, jointSearch } from "../scripts/policy/fit.mjs";
import { predictNpc } from "../scripts/policy/npc-policy.mjs";
import { historyTargets } from "../scripts/policy/history.mjs";
import { auditReport, challengeContext } from "../scripts/policy/governance.mjs";
import { acquire, counterfactual, replayFailure, replayLog, scenario, simulate } from "../scripts/policy/simulator.mjs";
import { coverage, decisions, digest, partition, splitDataset, validateDataset } from "../scripts/policy/data.mjs";
import { bootstrap, bootstrapBlocks, coefficientOfVariation, describe, distance, holm, mean, nearestRank, paired, planSamples, spearman } from "../scripts/policy/statistics.mjs";
import { calibration, evaluate, inCohort, loggedValue, predict, rankingMetrics } from "../scripts/policy/metrics.mjs";
import { baselinePolicies, crossValidate, firstFit, search } from "../scripts/policy/selection.mjs";
import { train } from "../scripts/policy/train.mjs";
import { distributions, drift, mine, monitor, shadowStudy, targetConditions } from "../scripts/policy/monitor.mjs";
import { replayStudy, scoreTrajectories, trajectories } from "../scripts/policy/studies.mjs";
import { equivalence } from "../scripts/policy/benchmark.mjs";
import { registry, transition } from "../scripts/policy/registry.mjs";
import { deploy, reproduce, run } from "../scripts/policy/lifecycle.mjs";
import { dashboardReport } from "../scripts/policy/dashboard.mjs";
import { fitSnapshot, serveFit, serveStudy, snapshot, studyProgress } from "../scripts/policy/live-study.mjs";
import { cli } from "../scripts/policy.mjs";

function pilot(prefix = "policy-test") {
  const d = template(prefix);
  d.seeds.data.length = 6;
  d.seeds.simulation.length = 2;
  d.populations = [6];
  d.workloads = ["standard"];
  d.simulation.horizons = [2, 6];
  d.training.epochs = 3;
  d.training.configurations = 2;
  return d;
}

function searchLifecycle(input) {
  // Isolate lifecycle tests from stochastic safety margins; attainment tests cover guardrails.
  input.guardrails = validateDesign(input).guardrails.map(guard => ({ ...guard, margin: 100 }));
  return input;
}

const history = {
  split: "2026-02-01T00:00:00Z", asOf: "2026-03-01T00:00:00Z",
  pulls: [
    { number: 1, createdAt: "2026-01-01T00:00:00Z", reviews: [
      { state: "COMMENTED", submittedAt: "2026-01-01T01:00:00Z" },
      { state: "APPROVED", submittedAt: "2026-01-02T12:00:00Z" },
      { state: "CHANGES_REQUESTED", submittedAt: "2026-01-01T08:00:00Z" },
    ] },
    { number: 2, createdAt: "2026-01-02T00:00:00Z", reviews: [] },
    { number: 3, createdAt: "2026-01-31T00:00:00Z", reviews: [] },
    { number: 4, createdAt: "2026-02-01T00:00:00Z", reviews: [{ state: "PENDING" }] },
    { number: 5, createdAt: "2026-02-28T00:00:00Z", reviews: [] },
  ],
};

test("review fitting counts the first decisive review, retains nonresponses and excludes overlapping windows", () => {
  const reviewTargets = data => historyTargets(data, RepoTown.playbooks.find(b => b.id === "town.review").contributes.at(-1).rule);
  assert.deepEqual(reviewTargets(history), {
    development: { count: 2, rates: [0, .5, .5] }, holdout: { count: 1, rates: [0, 0, 0] }, censored: 2,
  });
  assert.throws(() => reviewTargets({ ...history, pulls: [...history.pulls, history.pulls[0]] }), /unique pulls/);
  assert.throws(() => reviewTargets({ ...history, pulls: history.pulls.slice(0, 3) }), /fully observed/);
  const invalid = structuredClone(history);
  invalid.pulls[0].reviews[1].submittedAt = "2025-01-01T00:00:00Z";
  assert.throws(() => reviewTargets(invalid), /predates/);
});

const fitOptions = { developmentSeeds: 2, holdoutSeeds: 2 };

test("fit lists Creative's resident assignments and jointly fits its four distinct playbooks", async t => {
  const args = ["fit", "--town", "creative"];
  const { npcs, events } = await cli(args);
  assert.deepEqual(npcs.map(n => [n.id, ...n.playbooks.map(b => b.id)]), [
    ["ducky-1", "town.codeDraft", "town.ready"], ["ducky-2", "town.delegateDraft", "town.ready"], ["mona", "town.review"],
  ]);
  assert.deepEqual(events, ["issues[].draftPulls", "issues[].draftDelegations", "pulls[].readyForReview", "pulls[].reviews"]);
  await assert.rejects(cli([...args, "town.code"]), /instead of explicit playbook/);
  const root = mkdtempSync(join(tmpdir(), "fit-creative-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const apply = [...args, "--apply", join(root, ".repotown", "playbooks")];
  assert.match(await cli([...apply, "--human"]), /ducky-2: town.delegateDraft, town.ready/);
  assert.deepEqual((await discoverPlaybooks(root)).manifests, []);
  const file = join(root, "history.json"), options = join(root, "options.json");
  writeFileSync(options, JSON.stringify({ ...fitOptions, budget: 2 }));
  writeFileSync(file, JSON.stringify({ ...history, pulls: history.pulls.map(p => ({ ...p, readyForReview: [] })),
    issues: history.pulls.map(({ number, createdAt }) => ({ number, createdAt, draftPulls: [], draftDelegations: [] })) }));
  const report = await cli([...apply, file, "--options", options, "--per-npc"]);
  assert.deepEqual(Object.keys(report.objectives).sort(), ["code", "delegate", "ready", "review"]);
  assert.equal((await discoverPlaybooks(root)).manifests.length, 4);
  const { npcSelectors, townSelector, development, npcBooks, hybridBooks, ensembleBooks } = report;
  assert.deepEqual(npcSelectors.map(s => s.id), npcs.map(n => n.id));
  assert.ok(npcSelectors[0].examples && npcSelectors[1].examples);
  assert.notDeepEqual(npcSelectors[0].model.weights, npcSelectors[1].model.weights);
  assert.equal(npcSelectors[2].model, null, "Mona has one playbook, not a choice among playbooks");
  assert.equal(townSelector.examples, npcSelectors[0].examples + npcSelectors[1].examples);
  assert.notDeepEqual(townSelector.model.weights, npcSelectors[0].model.weights);
  const proposals = search => search.trials.map(t => digest(t.settings)).sort();
  for (const [name, books] of Object.entries({ npc: npcBooks, hybrid: hybridBooks, ensemble: ensembleBooks })) {
    assert.deepEqual(proposals(development[name]), proposals(development.books));
    for (const book of books) {
      const { rule } = book.contributes.at(-1);
      assert.equal(rule.priority, development[name].trials[0].settings[rule.action.id].priority);
    }
  }
  const view = fitSnapshot(report);
  assert.deepEqual(view.selectors, { trained: 2, total: 3 });
  assert.deepEqual(view.rules[0].series.slice(-3), [report.holdout.npc.rates.code, report.holdout.hybrid.rates.code,
    report.holdout.ensemble.rates.code]);
  assert.throws(() => fitSnapshot({ ...report, holdout: { ...report.holdout, hybrid: null } }), /complete JSON report/);
  assert.throws(() => fitSnapshot({ ...report, holdout: { ...report.holdout, ensemble: null } }), /complete JSON report/);
  assert.doesNotMatch(JSON.stringify(view), /weights|ducky-1/);
  const { settings } = report.design;
  const input = scenario("creative-test", "standard", npcs.length, 0, settings);
  const { run } = simulate(input, { playbooks: report.playbooks, horizons: [48] });
  assert.ok(run.decisions.length);
  for (const d of run.decisions) for (const offer of d.offers)
    assert.ok(npcs[d.slot].playbooks.some(b => offer.rule.startsWith(`${b.id}/`)), `unexpected offer ${offer.rule} for slot ${d.slot}`);
});

test("one NPC selector changes the next book without changing its target order", () => {
  const offer = (rule, score, feature) => ({ rule, numerator: score, expectedMinutes100: 100,
    features: [feature], opened: 0, seat: rule });
  const offers = [offer("a/code", 30, 0), offer("b/review", 20, 1), offer("b/repair", 10, 0)];
  const model = { hidden: [], authority: 1, maximum: 1, weights: [0, 1],
    transform: { columns: [0], impute: [0], center: [0], scale: [1], clip: 8 } };
  const selectors = [{ model }, { model: null }];
  const decision = predictNpc(selectors, { slot: 0, offers }, 1);
  assert.deepEqual(decision.ranking, [1, 2, 0]);
  assert.equal(decision.applied[1], decision.applied[2]);
  assert.equal(predictNpc(selectors, { slot: 1, offers }, 1).selected, 0);
  assert.deepEqual(predictNpc(selectors, { slot: 0, offers: offers.slice(1) }, 1).applied, [0, 0]);
  const opposite = { ...model, weights: [0, -1] };
  const combined = predictNpc(selectors, { slot: 0, offers }, 1, opposite);
  assert.deepEqual(combined.applied, [0, 0, 0], "opposing town and personal scores cancel");
  assert.equal(combined.selected, 0);
  assert.deepEqual(predictNpc(selectors, { slot: 0, offers }, 1, model), decision, "agreement does not double authority");
  assert.deepEqual(predictNpc(selectors, { slot: 1, offers }, 1, model), decision, "no personal history uses the town alone");
  const ensemble = predictNpc(selectors, { slot: 0, offers }, 1, model, opposite);
  assert.equal(ensemble.applied[1], Math.round(Math.tanh(1) * QUANTUM / 3));
  assert.deepEqual(ensemble.ranking, [2, 1, 0], "only the shared offer score distinguishes the two targets");
  assert.deepEqual(predictNpc(selectors, { slot: 1, offers }, 1, model, opposite).applied,
    [0, 0, Math.round(Math.tanh(1) * QUANTUM / 2)], "without a local selector the two remaining models split the vote");
  assert.equal(predictNpc(selectors, { slot: 0, offers: offers.slice(1) }, 1, model, opposite).selected, 1,
    "the shared model still ranks targets when only one book is eligible");
});

test("fit reads town saves without re-enabling disabled books or dropping unassigned residents", async t => {
  const root = mkdtempSync(join(tmpdir(), "fit-town-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "town.json"), world = RepoTown.createWorld(emptyCity());
  world.playbooks.enable(RepoTown.playbooks.find(b => b.id === "town.review"), [{ id: "mona", priority: 8 }]);
  world.playbooks.enable(RepoTown.playbooks.find(b => b.id === "town.code"), ["ducky"]);
  world.playbooks.disable("town.code");
  writeFileSync(file, JSON.stringify(saveOf(world)));
  const listing = await cli(["fit", "--town", file]);
  assert.deepEqual(listing.npcs, [{ id: "ducky", playbooks: [] }, { id: "mona", playbooks: [{ id: "town.review", priority: 8 }] }]);
  assert.deepEqual(listing.events, ["pulls[].reviews"]);
});

test("fit measures a single exported playbook without neural assistance", async t => {
  const dir = mkdtempSync(join(tmpdir(), "fit-review-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "history.json");
  writeFileSync(file, JSON.stringify(history));
  const options = join(dir, "options.json");
  writeFileSync(options, JSON.stringify({ ...fitOptions, budget: 3 }));
  const report = await cli(["fit", "town.review", "--file", file, "--options", options]);
  const book = RepoTown.definePlaybook(report.playbooks[0]);
  assert.equal(book.contributes.find(c => c.rule).rule.priority, report.development.books.trials[0].settings.review.priority);
  assert.equal(report.policy.preferences.review, report.development.neural.trials[0].settings.review.preference);
  const rows = Array.from({ length: fitOptions.holdoutSeeds }, (_, i) => {
    const input = scenario(`fit-holdout-standard-${i}`, "standard", 10, i);
    return simulate(input, { horizons: report.objectives.review.horizons, playbooks: [book] }).windows;
  });
  for (const [i, rate] of report.holdout.books.rates.review.entries()) {
    const expected = 1 - rows.reduce((s, windows) => s + windows[i].unreviewed, 0) / (20 * rows.length);
    assert.ok(Math.abs(rate - expected) < 1e-12);
  }
});

test("fit matches every rule in a custom book and freezes the winner before holdout", async t => {
  const dir = mkdtempSync(join(tmpdir(), "fit-issues-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const book = structuredClone(RepoTown.playbooks.find(b => b.id === "town.delegate"));
  book.id = "team.work";
  const row = book.contributes.at(-1);
  row.id = "send";
  row.rule.fit = { events: "sessions", timestamp: "startedAt", horizons: [4, 8],
    preferences: [2], priorityOffsets: [-3, 4], timings: { slower: { workHours: [[1, 50], [2, 50]] } } };
  const other = { id: "implement", point: "simulation.rules", rule: { action: { id: "code", targets: "open" },
    priority: 8, cooldownMinutes: 0, fit: { horizons: [4, 8], preferences: [-2], priorityOffsets: [3], timings: { standard: {} } } } };
  book.contributes.push(other);
  const data = { split: history.split, asOf: history.asOf, issues: [
    { number: 1, createdAt: history.pulls[0].createdAt, sessions: [{ startedAt: "2026-01-01T04:00:00Z" }], pulls: [] },
    { number: 2, createdAt: history.split, sessions: [], pulls: [] },
  ] };
  assert.throws(() => fitPlaybooks({ ...data, issues: data.issues.map(i => ({ ...i, pulls: null })) }, [book]), /pulls arrays/);
  const path = join(dir, "work.json"), file = join(dir, "issues.json"), options = join(dir, "options.json");
  writeFileSync(path, JSON.stringify(book));
  writeFileSync(file, JSON.stringify(data));
  writeFileSync(options, JSON.stringify(fitOptions));
  const report = await cli(["fit", path, "--file", file, "--options", options]);
  assert.deepEqual(report.objectives.delegate.targets.development.rates, [0, 1]);
  assert.deepEqual(report.objectives.code.targets.development.rates, [0, 0]);
  assert.deepEqual(report.policy.preferences, { delegate: 2, code: -2 });
  const fitted = report.playbooks[0].contributes.find(c => c.id === "send").rule;
  assert.deepEqual(fitted.model.workHours, row.rule.fit.timings.slower.workHours);
  assert.ok(!("workMinutes" in fitted.model));
  assert.equal(report.playbooks[0].contributes.at(-1).rule.priority, 11);
  const rows = Array.from({ length: fitOptions.holdoutSeeds }, (_, i) => {
    const input = scenario(`fit-holdout-standard-${i}`, "standard", 10, i);
    const { run } = simulate(input, { horizons: report.objectives.delegate.horizons, playbooks: report.playbooks });
    return new Set(run.decisions.filter(d => d.action === "delegate" && d.outcome?.status === "completed" &&
      d.outcome.time < run.end).map(d => d.outcome.target)).size / input.data.issues.length;
  });
  assert.ok(rows.some(n => n > 0));
  assert.equal(report.holdout.books.rates.delegate[1], rows.reduce((a, b) => a + b) / rows.length);
  data.issues[1].sessions.push({ startedAt: history.split });
  const changed = fitPlaybooks(data, [book], fitOptions);
  assert.deepEqual(changed.development, report.development);
  assert.deepEqual(changed.playbooks, report.playbooks);
  assert.notDeepEqual(changed.objectives.delegate.targets.holdout, report.objectives.delegate.targets.holdout);
});

test("scheduled playbooks fit attendance windows without inventing neural offers", () => {
  const book = structuredClone(RepoTown.playbooks.find(b => b.id === "town.meeting"));
  const fit = book.contributes.at(-1).rule.fit;
  fit.horizons = [1, 3];
  fit.starts = [840, 600];
  const windows = [1, 2].map(number => ({ number, createdAt: `2026-0${number}-01T09:00:00Z`,
    meetings: [{ createdAt: `2026-0${number}-01T10:00:00Z` }] }));
  const report = fitPlaybooks({ ...history, windows }, [book], fitOptions);
  assert.equal(report.playbooks[0].contributes.at(-1).rule.action.meeting.start, 600);
  assert.deepEqual(report.holdout.books.rates.meeting, [0, 1]);
  assert.ok(!("policy" in report));
  fit.horizons = [3, 1];
  assert.throws(() => RepoTown.definePlaybook(book), /horizons/);
});

test("joint search minimizes the sorted error vector and retains nondominated trade-offs", () => {
  const axes = [[{ a: 0 }, { a: 1 }], [{ b: 0 }, { b: 1 }]];
  const costs = [[.6, 0], [.4, .4], [.7, .1], [.3, .4]];
  const result = jointSearch(axes, 4, "exact", ({ a, b }) => {
    const [review, code] = costs[2 * a + b];
    return { review, code };
  });
  assert.ok(result.exhaustive);
  assert.equal(result.trials.length, 4);
  assert.deepEqual(result.trials[0].settings, { a: 1, b: 1 });
  assert.deepEqual(result.frontier.map(i => result.trials[i].loss), [[.4, .3], [.6, 0]]);

  const large = Array.from({ length: 60 }, (_, i) => [{ [i]: 0 }, { [i]: 1 }]);
  const sample = () => jointSearch(large, 10, "bounded", () => ({ review: 0, code: 0 }));
  const sampled = sample();
  assert.equal(sampled.exhaustive, false);
  assert.equal(sampled.size, String(2n ** 60n));
  assert.equal(new Set(sampled.trials.map(t => JSON.stringify(t.settings))).size, 10);
  assert.deepEqual(sampled, sample());
});

test("retained settings are rescored once and only nondominated trade-offs survive", () => {
  const scored = [];
  const result = jointSearch([[0, 1, 2, 3].map(a => ({ a }))], 1, "fit", ({ a }) => {
    scored.push(a);
    return [{ x: .2, y: .4 }, { x: .6, y: .1 }, { x: .5, y: .5 }][a];
  }, [{ a: 1 }, { a: 2 }, { a: 0 }]);
  assert.deepEqual(scored, [1, 2, 0]);
  assert.deepEqual(result.frontier.map(i => result.trials[i].settings), [{ a: 0 }, { a: 1 }]);
});

test("fit applies the standalone winner to checkout and keeps both frontiers on a smaller search", async t => {
  const root = mkdtempSync(join(tmpdir(), "fit-apply-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, ".repotown", "playbooks"), file = join(root, "history.json"), options = join(root, "options.json");
  const archive = join(dir, ".fit", "town.review.json");
  const read = path => JSON.parse(readFileSync(path, "utf8"));
  writeFileSync(file, JSON.stringify(history));
  const args = ["fit", "--apply", dir, "--file", file, "town.review", "--options", options];
  writeFileSync(options, JSON.stringify({ ...fitOptions, budget: 3 }));
  const first = await cli(args);
  const { manifests, diagnostics } = await discoverPlaybooks(root);
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(manifests, [{ ...first.playbooks[0], id: "fit.town.review" }]);
  assert.deepEqual(read(archive), first);
  writeFileSync(options, JSON.stringify({ ...fitOptions, budget: 1, searchSeed: "second" }));
  const next = await cli(args);
  for (const model of ["books", "neural"]) {
    const front = search => search.frontier.map(i => search.trials[i]);
    assert.deepEqual(front(next.development[model]), front(first.development[model]));
  }
  assert.deepEqual(read(archive), next);
  const saved = ["fit", "--file", archive, "--apply", dir, "--human"];
  assert.match(await cli(saved), /fit\.town\.review\.json[\s\S]*nondominated/);
  writeFileSync(options, JSON.stringify({ ...fitOptions, seedPrefix: "unmatched" }));
  await assert.rejects(cli(args), /Incompatible fit frontier/);
  const edited = join(dir, "fit.town.review.json");
  writeFileSync(edited, '{"local":true}');
  await assert.rejects(cli(saved), /modified playbook/);
  assert.deepEqual(read(edited), { local: true });
  assert.deepEqual(read(archive), next);
});

test("fit scores competing playbooks in one town and freezes both joint fits before holdout", async t => {
  const dir = mkdtempSync(join(tmpdir(), "fit-books-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const save = (name, value) => {
    const path = join(dir, `${name}.json`);
    writeFileSync(path, JSON.stringify(value));
    return path;
  };
  const books = structuredClone(RepoTown.playbooks.filter(b => ["town.code", "town.delegate"].includes(b.id)));
  for (const book of books) {
    const { fit } = book.contributes.at(-1).rule;
    fit.horizons = book.id === "town.code" ? [4, 8] : [3, 6, 8];
    fit.preferences = [-4, 4];
    fit.priorityOffsets = [-10, 15];
    fit.timings = { quick: fit.timings.quick };
    book.id = `team.${book.contributes.at(-1).rule.action.id}`;
  }
  const issues = [1, 2].map(number => ({ number, createdAt: `2026-0${number}-01T00:00:00Z`, pulls: [], delegations: [] }));
  const data = { split: history.split, asOf: history.asOf, issues };
  const report = await cli(["fit", ...books.map(b => save(b.id, b)),
    "--file", save("history", data), "--options", save("options", fitOptions)]);
  const { development, holdout, playbooks, policy } = report;
  for (const search of [development.books, development.neural]) {
    assert.equal(search.trials.length, 4);
    assert.equal(search.trials[0].loss[0], Math.min(...search.trials.map(t => Math.max(t.errors.code, t.errors.delegate))));
  }
  for (const book of playbooks) {
    const { rule } = RepoTown.definePlaybook(book).contributes.at(-1);
    assert.equal(rule.priority, development.books.trials[0].settings[rule.action.id].priority);
    assert.equal(policy.preferences[rule.action.id], development.neural.trials[0].settings[rule.action.id].preference);
  }
  const trials = development.books.trials.filter(t => t.settings.code.priority === -3);
  assert.notEqual(trials[0].errors.code, trials[1].errors.code, "delegation competes for the same issues");
  const deltas = [0, 1].map(i => {
    const rate = playbooks => {
      const town = scenario(`fit-holdout-standard-${i}`, "standard", 10, i, { manager: false, opportunity: "standard" });
      const { run, events } = simulate(town, { playbooks, horizons: [3, 4, 6, 8] });
      const completed = events.filter(e => e.type === "playbook:completed" && e.action === "delegate" && e.time < run.end);
      assert.ok(completed.length && completed.every(e => e.rule === "team.delegate/delegate"));
      return new Set(completed.map(e => e.target)).size / town.data.issues.length;
    };
    return rate(playbooks) - rate(books);
  });
  const pair = holdout.books.paired.delegate.at(-1);
  assert.equal(pair.delta, (deltas[0] + deltas[1]) / 2);
  assert.ok(Math.abs(pair.mcse - Math.abs(deltas[0] - deltas[1]) / 2) < 1e-12);
  issues[1].pulls.push({ createdAt: history.split });
  const changed = fitPlaybooks(data, books, fitOptions);
  assert.deepEqual(changed.development, development);
  assert.deepEqual(changed.policy, policy);
  assert.deepEqual(changed.playbooks, playbooks);
  assert.notEqual(changed.holdout.books.errors.code, holdout.books.errors.code);
  assert.throws(() => fitPlaybooks(data, books, { budget: 0 }), /budget/);
  assert.throws(() => fitPlaybooks(data, [books[0], { ...books[0], id: "duplicate" }]), /distinct actions/);

  await t.test("study mode exposes fit curves and trade-offs without weights or playbook definitions", async t => {
    const { server, url } = await serveFit(report);
    t.after(() => new Promise(resolve => server.close(resolve)));
    const { historyFit } = await (await fetch(new URL("status", url))).json();
    const rule = historyFit.rules.find(r => r.action === "delegate");
    assert.deepEqual(rule.series, [report.objectives.delegate.targets.holdout.rates, holdout.baseline.rates.delegate,
      holdout.books.rates.delegate, holdout.neural.rates.delegate]);
    assert.deepEqual(historyFit.searches[0].frontier, development.books.frontier);
    assert.equal(historyFit.searches[1].points[0][0].level, policy.preferences.code);
    assert.doesNotMatch(JSON.stringify(historyFit), /"weights"|"contributes"/);
    assert.equal((await fetch(new URL("town", url))).status, 204);
    await assert.rejects(serveFit(data), /complete JSON report/);
    await assert.rejects(serveFit({ ...report, holdout: { ...holdout, books: null } }), /complete JSON report/);
  });
});

test("fit excludes overlapping starts across books and within one book", () => {
  const books = structuredClone(RepoTown.playbooks.filter(b => ["town.meeting", "town.standup"].includes(b.id)));
  for (const book of books) book.contributes.at(-1).rule.fit.starts = [600, 610, 840];
  const windows = [1, 2].map(number => ({ number, createdAt: `2026-0${number}-01T09:00:00Z`, meetings: [], standups: [] }));
  const report = fitPlaybooks({ ...history, windows }, books, fitOptions);
  assert.equal(report.development.books.trials.length, 4);
  assert.equal(Object.hasOwn(report, "policy"), false);
  assert.equal(Object.hasOwn(report.holdout, "neural"), false);
  assert.ok(report.development.books.trials.every(({ settings: s }) => Math.abs(s.meeting.start - s.standup.start) >= 20));

  const book = books.find(b => b.id === "town.meeting");
  book.contributes.push(books.find(b => b.id === "town.standup").contributes.at(-1));
  const together = fitPlaybooks({ ...history, windows }, [book], fitOptions);
  assert.deepEqual(together.development, report.development);
});

test("study server shows matched pairs and towns without providing editing routes", async t => {
  const root = mkdtempSync(join(tmpdir(), "policy-live-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const store = registry(root), study = store.create(pilot());
  const { server, url } = await serveStudy(store, study.id, root);
  t.after(() => new Promise(resolve => server.close(resolve)));
  const read = async path => {
    const response = await fetch(new URL(path, url));
    assert.equal(response.status, 200);
    return response.json();
  };
  assert.equal((await read("status")).live, null);
  assert.equal((await fetch(new URL("town", url))).status, 204);
  let clock = 0;
  const progress = studyProgress(root, study.id, study.design.primary, () => clock);
  const cell = { seed: "s", index: 0, family: "standard", population: 6 };
  progress({ type: "start", total: 4, arms: ["utility", "candidate"] });
  progress({ type: "run", completed: 1, total: 4, arm: "utility", ...cell, metrics: { cappedHours: 5 } });
  assert.deepEqual((await read("status")).live.objectives[0].pairs, []);
  progress({ type: "run", completed: 2, total: 4, arm: "candidate", ...cell, metrics: { cappedHours: 3 } });
  const { live } = await read("status");
  assert.deepEqual([live.completed, live.arms, live.objectives[0].pairs.map(p => [p.candidate, p.utility])],
    [2, { utility: 1, candidate: 1 }, [[3, 5]]]);
  const world = RepoTown.createWorld({ name: "study/town", pulls: [{ id: "p1", state: "open" }] });
  progress({ type: "town", arm: "candidate", ...cell, hour: 1, hours: 6, world });
  progress({ type: "town", arm: "candidate", ...cell, hour: 2, hours: 6, world: null });
  const view = await read("town");
  assert.deepEqual([view.hour, view.data.name, view.data.pulls.length], [1, "study/town", 1]);
  const pageRes = await fetch(url);
  assert.equal(pageRes.status, 200);
  assert.doesNotMatch(pageRes.headers.get("content-security-policy") ?? "", /script-src[^;]*unsafe-inline/);
  const pageHtml = await pageRes.text();
  assert.match(pageHtml, /id="summary-card"/);
  assert.match(pageHtml, /id="tooltip"[^>]*role="tooltip"/);
  assert.match(pageHtml, /\.city \.ccity-bar \{ display:none !important \}/);
  assert.match(pageHtml, /<script type="module" src="\/live-study\.js"><\/script>/);
  assert.doesNotMatch(pageHtml, /async function poll/);
  const scriptRes = await fetch(new URL("live-study.js", url));
  assert.equal(scriptRes.status, 200);
  const scriptJs = await scriptRes.text();
  assert.match(scriptJs, /navigationButtons: false/);
  assert.doesNotMatch(scriptJs, /node:fs|createServer|readFileSync/);
  assert.doesNotMatch(scriptJs, /policy\.mjs run /);
  assert.equal((await fetch(new URL("status", url), { method: "POST" })).status, 405);
  assert.equal((await fetch(new URL("play.js", url))).status, 404);
  assert.equal((await fetch(new URL("engine/city.js", url))).status, 200);
  assert.equal(store.open(study.id).entries.length, 1);
  study.record("validate", { version: 1, passed: false, errors: [{ code: "missing_seed" }] });
  study.record("qualify", { version: 1, passed: false, failures: ["Exploratory results cannot qualify a model"], details: { exploratory: false } });
  const sealed = await read("status");
  assert.deepEqual(sealed.phases.find(p => p.operation === "validate"),
    { phase: "V2", operation: "validate", state: "Rejected", passed: false, reasons: ["missing_seed"] });
  assert.deepEqual(sealed.qualification,
    { passed: false, failures: ["Exploratory results cannot qualify a model"], details: { exploratory: false } });
});

const design = validateDesign(pilot());
const data = acquire(design, { engine: digest("test"), experiment: digest(design) });
const split = splitDataset(data, design.split), sets = partition(data, split);
const training = decisions(sets.training), validation = decisions(sets.validation);

test("study mode replaces provisional epochs with the frozen fit and replays only a validation decision", async t => {
  const root = mkdtempSync(join(tmpdir(), "policy-fitting-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const store = registry(root), study = store.create(pilot());
  const read = () => snapshot(store, study.id, root);
  assert.equal(read().fit, null);
  const progress = studyProgress(root, study.id, study.design.primary);
  const updates = [];
  await run(store, study, "train", { progress(step) {
    progress(step);
    if (!updates.length) updates.push(read().fit);
  } });
  const [first] = updates;
  assert.equal(first.provisional, true);
  assert.equal(first.history.length, 1);
  assert.equal(read().fit.provisional, false);
  const { winner } = await run(store, study, "tune", { progress });
  const { fit, prediction } = read(), checkpoint = winner.best.checkpoint;
  assert.equal(prediction, null);
  assert.equal(fit.operation, "tune");
  assert.equal(fit.bestEpoch, checkpoint.bestEpoch);
  assert.equal(fit.history.length, checkpoint.history.length);
  assert.equal(fit.history[fit.bestEpoch - 1].validationLoss, checkpoint.bestLoss);
  const rows = decisions(partition(study.load("acquire"), study.load("split")).validation);
  const row = rows.find(d => d.offers.length > 1 && inCohort(d, study.design.cohort));
  const { ranking, applied } = predict(checkpoint.model, row, 1, study.design.cohort);
  const sample = fit.history[fit.bestEpoch - 1].inference;
  assert.ok(sample.offers.some(o => o.recorded));
  for (const offer of sample.offers) {
    const i = ranking[offer.rank - 1];
    assert.deepEqual([offer.action, offer.target, offer.recorded, offer.adjustment],
      [row.offers[i].action, row.offers[i].target, row.selected === i, applied[i] / QUANTUM]);
  }
  assert.doesNotMatch(JSON.stringify(fit), /"weights"|"features"/);
  assert.match((await run(store, study, "model-card")).markdown, /SARAH/);
});

test("policy declarations resolve typed forward references and reproduce from the frozen V0 snapshot", async t => {
  const root = mkdtempSync(join(tmpdir(), "policy-catalog-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const manifest = join(root, "study.json"), file = join(root, "catalog.json");
  const extension = { version: 1, contributes: [
    { id: "local", point: "policy.workloads", extends: "base", workload: { coins: 48 } },
    { id: "base", point: "policy.workloads", extends: "manual", workload: { reviewers: 2 } },
    { id: "crew", point: "policy.cohorts", extends: "developers", cohort: { owners: ["slot-0"] } },
    { id: "narrow", point: "policy.architectures", architecture: { hidden: [3, 2] } },
    { id: "earlier", point: "policy.objectives", extends: "first-review", objective: { minimum: 1 } },
    { id: "gentle", point: "policy.ladders", ladder: { levels: [0, .05, .2] } },
    { id: "patient", point: "policy.alerts", extends: "persistent", alert: { persistence: 3 } },
  ] };
  const input = pilot("local");
  Object.assign(input, { workloads: ["local"], cohort: "crew", architectures: ["narrow"], primary: ["earlier"], authority: "gentle" });
  input.thresholds.drift = "patient";
  writeFileSync(manifest, JSON.stringify(input));
  writeFileSync(file, JSON.stringify(extension));
  const { experiment, catalog } = await cli(["experiment", "create", manifest, "--catalog", file, "--registry", root]);
  const store = registry(root), study = store.open(experiment);
  assert.equal(catalog, study.design.catalog.digest);
  assert.ok(Object.isFrozen(study.design.catalog.contributes));
  assert.deepEqual(study.design.conditions.local, { coins: 48, agents: false, reviewers: 2 });
  assert.deepEqual(study.design.cohort, { roles: ["developer"], owners: ["slot-0"] });
  assert.deepEqual(study.design.architectures, [[3, 2]]);
  assert.equal(study.design.primary[0].minimum, 1);
  assert.deepEqual(study.design.authority, [0, .05, .2]);
  assert.equal(study.design.thresholds.drift.persistence, 3);
  const dataset = await run(store, study, "acquire");
  assert.ok(dataset.runs.every(r => r.family === "local"));
  extension.contributes[0].workload.coins = 70;
  writeFileSync(file, JSON.stringify(extension));
  assert.notEqual(currentCatalogDigest(study.design, extension), catalog);
  const replay = await cli(["experiment", "reproduce", experiment, "--registry", root]);
  assert.equal(replay.matched[0].artifact, study.last("acquire").artifact);
  assert.equal(store.open(experiment).entries.length, 2);
  const audit = await cli(["audit", experiment, "--catalog", file, "--registry", root]);
  assert.deepEqual(audit.changed, ["catalog"]);
  assert.equal(audit.passed, false);
  assert.equal(audit.expired[0].evidence, study.last("acquire").artifact);
  const expired = store.open(experiment);
  assert.equal(expired.state, "Requalify");
  await assert.rejects(run(store, expired, "evaluate"), /fresh experiment/);
  assert.deepEqual((await reproduce(store, expired)).matched, replay.matched);
});

test("policy contributions cannot replace engine gates or introduce unknown, cyclic or incompatible definitions", () => {
  const workload = (id, parent) => ({ id, point: "policy.workloads", extends: parent, workload: {} });
  const check = (...contributes) => policyCatalog({ version: 1, contributes });
  assert.throws(() => policyCatalog({ version: 2, contributes: [] }), /version/);
  assert.throws(() => check(workload("manual", "standard")), /duplicate/);
  assert.throws(() => check(workload("a", "missing")), /reference/);
  assert.throws(() => check(workload("a", "small")), /incompatible/);
  assert.throws(() => check(workload("a", "b"), workload("b", "a")), /cycle/);
  assert.throws(() => check({ id: "skip", point: "policy.invariants", invariants: [] }), /Unsupported/);
  assert.throws(() => check({ id: "skip", point: "policy.objectives", extends: "first-review", objective: { required: false } }), /required/);
  assert.throws(() => check({ id: "skip", point: "policy.ladders", ladder: { levels: [0, 2] } }), /ladder/);
  assert.throws(() => validateDesign({ ...pilot(), architectures: ["developers"] }), /incompatible/);
  assert.throws(() => validateDesign({ ...pilot(), comparisons: ["random"] }), /baseline/);
});

test("quality distinguishes censored observations from invalid, leaked or conflicting labels", () => {
  const initial = digest(data), quality = validateDataset(data, design);
  assert.equal(quality.valid, true);
  assert.ok(quality.unresolved && quality.warnings.some(w => w.code === "delayed-outcomes"));
  assert.equal(digest(data), initial);
  function corrupt(change, code) {
    const copy = structuredClone(data), rows = copy.runs[0].decisions;
    change(rows[0], rows, copy);
    const report = validateDataset(copy, design);
    assert.equal(report.valid, false);
    assert.ok(report.errors.some(e => e.code === code), JSON.stringify(report.errors.slice(0, 3)));
  }
  corrupt(d => d.offers[0].observedAt++, "temporal-leakage");
  corrupt(d => d.offers[0].features[index.skill] = NaN, "feature-vector");
  corrupt(d => d.offers[0].features[index.available] = null, "feature-vector");
  corrupt(d => d.offers[0].features[index.riskAversion] = 11, "feature-vector");
  corrupt(d => d.offers[0].features[0] = 1 - d.offers[0].features[0], "action-encoding");
  corrupt(d => d.offers.push(d.offers[0]), "duplicate-offer");
  corrupt((d, rows) => rows.push({ ...d, selected: d.selected + 1 }), "conflicting-label");
  corrupt((_d, rows) => rows.pop(), "incomplete-trajectory");
  corrupt(d => d.probabilities.fill(0), "propensities");
  corrupt(d => d.outcome = { decision: "wrong" }, "outcome-attribution");
  corrupt(d => d.offers[0].features[index.base]++, "changed-decision-cut");
  corrupt((_d, _rows, copy) => copy.schema.features[1].name = "eventualResult", "schema");
  corrupt((_d, _rows, copy) => copy.runs[0].seed = "unknown", "undeclared-scenario");
  assert.throws(() => loggedValue(training, "utility", () => 1), /exploration support/);
});

test("validation checks each decision cut and rejects extra runs and forged gate metadata", () => {
  const input = structuredClone(data);
  input.runs.push(simulate(scenario("extra", "standard", 6, 6), { policy: design.logging, horizons: design.simulation.horizons }).run);
  const [first, second, third] = input.runs[0].decisions;
  first.offers[0].features[index.skill] = null;
  first.cut = second.cut = "bad";
  third.intervention = third.selected;
  const { errors } = validateDataset(input, design);
  assert.deepEqual(errors.filter(e => e.code === "changed-decision-cut").map(e => e.at), [first.id, second.id]);
  assert.ok(errors.some(e => e.code === "logging-policy-mismatch" && e.at === third.id));
  assert.ok(errors.some(e => e.code === "undeclared-scenario" && e.at === input.runs.at(-1).id));
  for (const metadata of [{ required: false }, { kind: "guardrail" }, { baselinePolicy: "random" }, { adjustedP: 0 }]) {
    const d = pilot();
    Object.assign(d.primary[0], metadata);
    assert.throws(() => validateDesign(d), /objective/);
  }
});

test("grouping joins transitive branches, isolates OOD and oversampling, and freezes the independent set", () => {
  const runs = Array.from({ length: 15 }, (_, i) => ({ id: String(i), ordinal: i, group: String(i), seed: `s${i}`,
    family: i % 2 ? "maintenance" : "lean", population: i, decisions: [{ personality: i % 2 ? "focused" : "balanced" }],
    sampling: { source: i === 14 ? "ood" : i === 13 ? "targeted" : "natural", weight: 1 } }));
  runs[1].seed = runs[0].seed;
  Object.assign(runs[2], { parent: "1" });
  const input = { runs }, grouped = splitDataset(input, { method: "kfold", folds: 3 });
  assert.ok(Object.isFrozen(grouped.folds[0].training));
  assert.deepEqual(grouped.ood, ["14"]);
  assert.deepEqual(grouped, splitDataset(input, { method: "kfold", folds: 3 }));
  for (let i = 0; i < 3; i++) {
    const parts = partition(input, grouped, i);
    assert.ok(parts.training.some(r => r.id === "13"));
    assert.ok(Object.values(parts).some(part => ["0", "1", "2"].every(id => part.some(r => r.id === id))));
    assert.deepEqual(parts.test.map(r => r.id).sort(), [...grouped.test].sort());
  }
  const changed = structuredClone(grouped);
  changed.folds[0].training.push(changed.test[0]);
  assert.throws(() => partition(input, changed), /leakage/);
  assert.throws(() => partition({ runs: runs.slice(1) }, grouped), /Stale/);
  const natural = { runs: runs.slice(0, 13) };
  for (const method of ["chronological", "forward"]) {
    const plan = splitDataset(natural, { method, folds: 3 });
    plan.folds.forEach((_, i) => {
      const parts = partition(natural, plan, i);
      assert.ok(parts.training.at(-1).ordinal < parts.validation[0].ordinal);
      assert.ok(parts.validation.at(-1).ordinal < parts.test[0].ordinal);
    });
  }
  for (const [method, holdout] of [["personality", "focused"], ["family", "maintenance"], ["population", [4, 8]]]) {
    const parts = partition(natural, splitDataset(natural, { method, holdout }));
    assert.ok(parts.training.every(r => method === "population" ? r.population < 4 || r.population > 8 : r.population % 2 === 0));
  }
});

test("coverage finds gaps between well represented marginals and proposes targeted runs", () => {
  const run = structuredClone(sets.training[0]);
  run.decisions.forEach((row, i) => {
    row.available = i % 2 ? 140 : 10;
    row.offers[row.selected].features[index.principal] = i % 2 ? 100 : 0;
  });
  const report = coverage([run]), gap = report.gaps.find(g => g.axis === "debt+payroll" && g.value === "high|low");
  assert.ok(report.matrix.payroll.low.count > 2 && report.matrix.debt.high.count > 2);
  assert.equal(gap.count, 0);
  assert.deepEqual(targetConditions(gap), { debt: true, coins: 10 });
});

test("matched endpoints reuse identical bootstrap blocks and preserve archive ranks", () => {
  const values = [1, 3, 8, 21], seed = "matched";
  const interval = bootstrapBlocks(values, seed, 100, .1);
  assert.deepEqual(interval(mean), bootstrap(values, seed, 100, .1));
  assert.deepEqual(interval(xs => 2 * mean(xs)), interval(mean).map(x => 2 * x));
  assert.equal(interval(xs => xs.includes(1) ? null : mean(xs)), null);
  assert.equal(bootstrapBlocks([1], seed)(mean), null);
  assert.equal(nearestRank(values, .5), 3);
  assert.equal(nearestRank([], .9), null);
  assert.equal(coefficientOfVariation([1, 3]), .5);
  assert.equal(coefficientOfVariation([0, 0]), null);
});

test("statistics use independent seed blocks, handle ties and missing exposure and control comparisons", () => {
  const summary = describe([1, 3, null, 5, 7]);
  assert.equal(summary.median, 4);
  assert.equal(summary.iqr, 3);
  assert.equal(summary.missingRate, .2);
  assert.equal(spearman([1, 1, 2], [3, 3, 1]), -1);
  assert.equal(spearman([1, 1], [3, 1]), null);
  assert.deepEqual(bootstrap([4, 4, 4], "a"), [4, 4]);
  assert.deepEqual(holm([.04, .01, .03]), [.06, .03, .06]);
  const dist = distance([0, 1], [1, 2]);
  assert.ok("ks" in dist && dist.ks === .5 && dist.wasserstein === 1);
  const baseline = ["a", "b", "c"].flatMap(seed => ["x", "y"].map(family => ({ seed, family, metrics: { paid: 3 } })));
  const candidate = baseline.map(r => ({ ...r, metrics: { paid: 2 } }));
  const comparison = paired(baseline, candidate, "paid", { direction: "min", minimum: 1 });
  assert.equal(comparison.n, 3);
  assert.equal(comparison.families, 2);
  assert.equal(comparison.p, .25);
  assert.equal(comparison.practical, true);
  assert.equal(paired(baseline, candidate, "missing").interval, null);
  assert.throws(() => paired(baseline, candidate.map(r => ({ ...r, schedule: "other" })), "paid"), /Mismatched/);
  assert.throws(() => paired(baseline, candidate.reverse(), "paid"), /Mismatched/);
  assert.ok(planSamples(2, .5, 2).required > planSamples(1, .5, 2).required);
  assert.equal(calibration([{ probability: .75, actual: 1 }]).brier, .0625);
  assert.throws(() => calibration([{ adjustment: .75, actual: 1 }]), /probabilities/);
  const reversed = rankingMetrics([3, 2, 1], [1, 2, 3], [2, 1, 0]);
  assert.equal(reversed.kendall, -1);
  assert.equal(reversed.regret, 2);
});

test("recursive descent refreshes the full gradient and carries same-batch differences across steps", () => {
  // Identical centered inputs leave just the output bias. Different durations
  // cancel in each gradient difference, so the exact iterate is known.
  const row = training[0];
  const rows = [0, 1, 2].map(hours => ({ ...row, selected: 0, offers: [row.offers[0]],
    outcome: { status: "completed", time: row.time + 3600 * hours } }));
  const config = { optimizer: "sarah", hidden: [], loss: "outcome", learningRate: .1, batchSize: 1, epochs: 2, decay: 0 };
  const fit = train(rows, null, config, "recursive");
  const target = -(Math.log(2) + Math.log(3)) / 3;
  assert.ok(Math.abs(fit.model.weights[0] - target * (1 - .8 ** 6)) < 1e-12);
  assert.equal(fit.gradientExamples, 14);
  assert.ok(fit.history[1].trainingLoss < fit.history[0].trainingLoss);
  assert.notDeepEqual(fit.model.weights, train(rows, null, { ...config, optimizer: "sgd" }, "recursive").model.weights);
  assert.throws(() => train(rows, null, { ...config, optimizer: "unknown" }, "recursive"), /configuration/);
  const weighted = rows.map((d, i) => ({ ...d, weight: i === 2 ? .5 : 1 }));
  const full = train(weighted, null, { ...config, epochs: 1, batchSize: 3 }, "recursive");
  assert.ok(Math.abs(full.model.weights[0] + .2 * (Math.log(2) + .5 * Math.log(3)) / 2.5) < 1e-12);
});

test("evolution registers distinct validation towns, bounded NPC genes and the full rollout budget", () => {
  const d = template("hybrid", true);
  const exposed = { ...d.seeds, evolution: d.seeds.simulation };
  assert.throws(() => validateDesign({ ...d, seeds: exposed }), /seed reuse/);
  assert.throws(() => validateDesign({ ...d, simulation: { ...d.simulation, budget: 300 } }), /exceed budget/);
  d.training.evolution.preferences.review.push(5);
  assert.throws(() => validateDesign(d), /configuration/);
});

test("SPSA estimates a nonlinear descent direction and Adam stays bounded after missing probes", () => {
  const fit = () => {
    const steps = [], points = [];
    spsa([.5, .5], 40, "nonlinear", ([x, y], i) => {
      assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1);
      points.push([x, y]);
      return i === 1 ? null : (x - .23) ** 2 + (y - .7) ** 4;
    }, row => steps.push(row));
    assert.equal(steps[1].skipped, true);
    assert.equal(points.length, 120);
    assert.ok(points[3].every((x, j) => Math.abs(x + points[4][j] - 1) < 1e-12));
    assert.ok(steps.at(-1).center < steps[0].center / 10);
    return steps;
  };
  assert.deepEqual(fit(), fit());
});

test("campaign registration reserves every probe and rejects leaky or invalid search ranges", async () => {
  const d = await cli(["experiment", "template", "bounds", "--campaign"]);
  const withGrid = grid => validateDesign({ ...d, training: { ...d.training, grid } });
  assert.throws(() => withGrid({ epochs: [1, 2] }), /SPSA/);
  assert.throws(() => withGrid({ decay: [0, .1] }), /SPSA/);
  assert.throws(() => withGrid({ maximum: [1, 9] }), /configuration/);
  assert.throws(() => validateDesign({ ...d, seeds: { ...d.seeds, evolution: d.seeds.simulation } }), /seed reuse/);
  assert.throws(() => validateDesign({ ...d, simulation: { ...d.simulation, budget: 350 } }), /exceed budget/);
  assert.throws(() => validateDesign({ ...d, training: { ...d.training, configurations: 6 } }), /SPSA/);
});

test("campaign tracks matched development probes, freezes one winner and resumes through qualification", async t => {
  const root = mkdtempSync(join(tmpdir(), "policy-campaign-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const input = searchLifecycle(await cli(["experiment", "template", "review-campaign", "--campaign"]));
  // Give the matched towns time to merge after repair and re-review.
  input.simulation.horizons = [6, 24, 120];
  input.workloads = ["standard"];
  input.populations = [6];
  input.training.configurations = 7;
  input.training.epochs = 3;
  const store = registry(root), study = store.create(input), d = study.design;
  const publish = studyProgress(root, study.id, d.primary);
  const live = [];
  const tuning = await run(store, study, "tune", { progress: step => {
    publish(step);
    if (step.type === "campaign" && step.current?.i === 4) live.push(snapshot(store, study.id, root).campaign);
  } });
  assert.equal(live[0].sealed, false);
  assert.equal(live[0].history.at(-1).step, 1);
  assert.equal(study.last("evaluate"), undefined);
  const { campaign, attempts, cost, winner } = tuning;
  assert.equal(tuning.passed, true);
  assert.equal(cost.fits, d.training.configurations * d.seeds.training.length);
  assert.equal(cost.towns, (cost.fits + 1) * d.seeds.evolution.length);
  for (const a of attempts) {
    assert.deepEqual(a.runs.map(r => r.seed), d.seeds.evolution);
    for (const [key, [lo, hi]] of Object.entries(d.training.grid)) assert.ok(a.params[key] >= lo && a.params[key] <= hi);
  }
  assert.equal(campaign.history.at(-1).leader.i, winner.i);
  assert.equal(campaign.history.at(-1).leader.eligible, true);
  assert.deepEqual(snapshot(store, study.id, root).campaign.history, campaign.history);
  assert.equal((await reproduce(store, study)).matched.at(-1).artifact, study.last("tune").artifact);
  const command = () => cli(["campaign", study.id, "--registry", root]);
  const result = await command(), sealed = store.open(study.id);
  assert.equal(result.passed, false);
  assert.ok(result.qualification.failures.includes("Exploratory results cannot qualify a model"));
  assert.equal(sealed.load("evaluate").selection, result.selection);
  assert.equal(sealed.load("qualify").model, digest(winner.best.checkpoint.model));
  assert.deepEqual(await command(), result);
  assert.equal(store.open(study.id).entries.length, sealed.entries.length);
  assert.equal(store.routing().serving, null);
});

test("campaign with missing development outcomes stops before independent testing", async t => {
  const root = mkdtempSync(join(tmpdir(), "policy-campaign-stop-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const input = await cli(["experiment", "template", "campaign-preview", "--campaign"]);
  input.workloads = ["standard"];
  input.populations = [6];
  input.training.configurations = 4;
  input.simulation.horizons = [6, 24];
  const file = join(root, "campaign.json");
  writeFileSync(file, JSON.stringify(input));
  const result = await cli(["campaign", file, "--registry", root]);
  assert.equal(result.passed, false);
  assert.equal(result.qualification, null);
  assert.equal(result.history.at(-1).skipped, true);
  const store = registry(root), study = store.open(result.experiment);
  assert.equal(study.last("evaluate"), undefined);
  assert.equal(snapshot(store, study.id, root).campaign.sealed, true);
});

test("climb compares frozen trials on one development panel without opening any holdouts", async t => {
  const root = mkdtempSync(join(tmpdir(), "policy-climb-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const store = registry(root);
  function recipe(prefix) {
    const d = searchLifecycle(template(prefix, false, true));
    d.simulation.horizons = [6, 24, 120];
    d.populations = [6];
    d.workloads = ["standard"];
    d.training.configurations = 4;
    d.training.epochs = 3;
    return d;
  }
  const panel = store.create(recipe("review-panel")), first = store.create(recipe("review-campaign"));
  const next = recipe("new-prior");
  next.training.base.preferences = { review: 1 };
  const second = store.create(next);
  const compare = (...studies) => cli(["climb", panel.id, ...studies.map(s => s.id), "--registry", root]);
  const repeat = recipe("repeat");
  repeat.training.base.preferences = { review: 0 };
  await assert.rejects(compare(first, store.create(repeat)), /Repeated campaign/);
  const changed = recipe("different-goal");
  changed.primary[0].minimum *= 2;
  await assert.rejects(compare(first, store.create(changed)), /match the panel/);
  assert.equal(store.open(first.id).entries.length, 1);
  const { server, url } = await serveStudy(store, panel.id, root);
  t.after(() => new Promise(resolve => server.close(resolve)));
  // Synchronous climbs can block the server's event loop past the idle socket deadline.
  const status = async (suffix = "") => {
    const response = await fetch(new URL(`status${suffix}`, url), { headers: { Connection: "close" } });
    return response.json();
  };
  assert.equal((await status()).id, panel.id);
  const initial = await cli(["climb", panel.id, first.id, "--registry", root, "--reason", "Starting policy"]);
  assert.equal((await status()).id, first.id);
  const result = await compare(first, second);
  assert.deepEqual(result.history[0], initial.history[0]);
  assert.equal(result.history[0].leader, first.id);
  assert.equal(result.history[0].fitness.missed, 0);
  assert.equal(result.winner, result.history.at(-1).improved ? second.id : first.id);
  assert.deepEqual(await compare(first, second), result);
  await assert.rejects(compare(second, first), /ordered campaign history/);
  await assert.rejects(compare(first), /ordered campaign history/);
  const latest = await status();
  assert.equal(latest.id, second.id);
  assert.deepEqual(latest.climb.history.map(row => row.result), result.history);
  assert.equal(latest.climb.history[0].reason, "Starting policy");
  const earlier = await status(`?trial=${first.id}`);
  assert.equal(earlier.id, first.id);
  assert.deepEqual(earlier.campaign.history, store.open(first.id).load("tune").campaign.history);
  assert.deepEqual(earlier.climb, latest.climb);
  for (const path of ["status", "town"])
    assert.equal((await fetch(new URL(`${path}?trial=${panel.id}`, url))).status, 404);
  assert.equal(store.open(panel.id).entries.length, 1);
  for (const item of [first, second]) assert.equal(store.open(item.id).last("evaluate"), undefined);
  await run(store, store.open(first.id), "evaluate");
  await assert.rejects(compare(first, second), /unexposed/);
  await assert.rejects(cli(["climb", first.id, second.id, "--registry", root]), /unused/);
});

test("goal attainment respects direction, family scope, missing evidence and guardrail margins", () => {
  const plan = { primary: [{ metric: "reviews", direction: "max", minimum: 2, family: "manual" },
    { metric: "cappedHours", direction: "min", minimum: 1 }], guardrails: [{ metric: "paid", direction: "min", margin: 1 }] };
  const row = (family, reviews, cappedHours, paid) => ({ family, seed: "dev", population: 6,
    metrics: { reviews, cappedHours, paid }, violations: [], exposed: true });
  const base = [row("manual", 1, 4, 5), row("standard", 10, 3, 5)];
  const score = (reviews, paid) => attainment(plan, base, [row("manual", reviews, 2, paid), row("standard", 0, 3, paid)]);
  assert.deepEqual(score(3, 6).primary, [2, 1]);
  assert.ok(byAttainment(score(3, 6), score(5, 7)) < 0);
  assert.ok(byAttainment(score(3, 6), score(2, 6)) < 0);
  assert.equal(score(null, 5), null);
  assert.equal(attainment(plan, base, base.toReversed()), null);
});

test("evolution mutates earlier leaders and freezes a goal winner rather than the most accurate imitation", async t => {
  const root = mkdtempSync(join(tmpdir(), "policy-evolution-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const input = searchLifecycle(await cli(["experiment", "template", "hybrid", "--evolve"]));
  input.simulation.horizons = [6, 24, 120];
  // Fixed seeds where a more accurate imitation misses a goal the winner meets.
  input.seeds.evolution = ["repair-tradeoff-6", "repair-tradeoff-7"];
  const store = registry(root), study = store.create(input), d = study.design;
  const result = await run(store, study, "tune", { progress: studyProgress(root, study.id, d.primary) });
  const { attempts, evolution, winner, cost } = result;
  assert.equal(study.last("evaluate"), undefined);
  assert.equal(cost.towns, evolution.reference.length * (1 + d.training.configurations * d.seeds.training.length));
  assert.deepEqual([...new Set(evolution.reference.map(r => r.seed))], d.seeds.evolution);
  assert.equal(new Set(attempts.map(a => a.i)).size, d.training.configurations);
  for (const trial of attempts) {
    assert.deepEqual(trial.runs.map(r => [r.seed, r.family, r.population]), evolution.reference.map(r => [r.seed, r.family, r.population]));
    if (!trial.round) continue;
    const parent = attempts.find(a => a.i === trial.parent);
    assert.ok(parent.round < trial.round);
    const changes = Object.keys(parent.params.preferences).filter(k => parent.params.preferences[k] !== trial.params.preferences[k]);
    assert.deepEqual(changes, trial.mutation === "network" ? [] : [trial.mutation]);
  }
  assert.ok(attempts.some(a => a.score > winner.best.score && a.fitness.met < winner.fitness.met));
  assert.equal(winner.fitness.missed, 0);
  assert.equal(winner.fitness.met, d.primary.length);
  assert.deepEqual(winner.best.checkpoint.model.preferences, winner.config.preferences);
  const status = snapshot(store, study.id, root);
  assert.equal(status.evolution.generations.at(-1).leader, winner.i);
  assert.deepEqual(status.fit.preferences, winner.config.preferences);
  assert.equal(store.routing().serving, null);
});

test("selection uses only development groups, restores a reproducible checkpoint and reports every attempt", () => {
  const fit = train(training, validation, { epochs: 8, learningRate: .2, patience: 2 }, "fit");
  assert.equal(fit.bestLoss, Math.min(...fit.history.map(h => h.validationLoss)));
  assert.deepEqual(fit.model, train(training, validation, { ...fit.config, epochs: fit.bestEpoch }, "fit").model);
  assert.throws(() => train(training, training, {}, "fit"), /leakage/);
  const shifted = structuredClone(validation);
  for (const row of shifted) for (const o of row.offers) o.features[index.skill] = 100;
  assert.deepEqual(train(training, shifted, { epochs: 1 }, "fit").model.transform, fit.model.transform);
  for (const method of ["grid", "random", "halving"]) {
    const config = structuredClone(design);
    config.training.search = method;
    const first = search(training, validation, config);
    assert.equal(first.cost.fits, method === "halving" ? 6 : 4);
    assert.equal(first.winner.best.score, evaluate(validation, first.winner.best.checkpoint.model).alternatives.top1);
    assert.ok(first.cost.steps > first.winner.best.steps);
  }
  const nested = crossValidate([...sets.training, ...sets.validation], design, true);
  assert.ok(nested.outer.every(f => f.heldOut.every(id => !split.test.includes(id))));
  assert.equal(nested.scores.count, 2);
});

test("nested forward folds exclude future mining groups and cannot resuscitate eliminated trials", () => {
  const d = pilot();
  d.split.method = "chronological";
  // Fixed initializations where the inner folds disagree on the finalist.
  d.seeds.training = ["nested-0", "nested-1"];
  Object.assign(d.training, { search: "halving", configurations: 4, epochs: 2, grid: { learningRate: [.01, .4] } });
  const runs = data.runs.map(r => ({ ...r, ordinal: 2 * r.ordinal }));
  for (const ordinal of [5, 11]) {
    const seed = `extra-${ordinal}`;
    runs.push({ ...runs[0], id: seed, group: seed, seed, ordinal, stateHash: digest(seed), sampling: { source: "targeted", weight: .5 } });
  }
  const report = crossValidate(runs.toReversed(), d, true);
  const order = ids => ids.map(id => runs.find(r => r.id === id).ordinal);
  for (const outer of report.outer) {
    assert.ok("inner" in outer);
    for (const f of [outer, ...outer.inner]) {
      assert.ok(Math.max(...order(f.training)) < Math.min(...order(f.heldOut)));
      assert.ok(f.heldOut.every(id => !id.startsWith("extra-")));
    }
    assert.ok(outer.training.includes("extra-5"));
    assert.deepEqual(outer.excluded, ["extra-11"]);
    assert.ok(outer.inner.every(f => f.training.every(id => outer.training.includes(id))));
  }
  const first = report.outer[0];
  assert.ok("inner" in first && "error" in first);
  assert.ok(first.inner.every(f => f.excluded.includes("extra-5")));
  assert.equal(new Set(first.inner.map(f => f.winner.i)).size, 2);
  assert.equal(first.score, null);
  assert.match(first.error, /final budget/);
  const source = { runs }, split = splitDataset(source, d.split);
  const parts = partition(source, split);
  assert.ok(parts.training.some(r => r.id === "extra-5"));
  assert.deepEqual(split.folds[0].excluded, ["extra-11"]);
  const changed = structuredClone(split);
  changed.folds[0].training.shift();
  changed.folds[0].excluded.push("extra-11");
  assert.throws(() => partition(source, changed), /Duplicate excluded/);
});

test("a forward fold with no decisions is inconclusive without discarding other scores", () => {
  const d = pilot();
  d.split.method = "chronological";
  d.training.configurations = 1;
  const empty = simulate(scenario("no-pay", "standard", 6, 4, { coins: 0, agents: false }), { horizons: d.simulation.horizons }).run;
  const { outer } = crossValidate([...data.runs.slice(0, 4), empty], d, true);
  assert.ok(Number.isFinite(outer[0].score));
  assert.equal(outer[1].score, null);
  assert.ok("error" in outer[1] && outer[1].error.includes("No decisions"));
});

test("an unusable first loss is recorded, not substituted for a successful fit or repeated in selection", () => {
  const d = pilot(), timings = [];
  d.training.search = "halving";
  d.training.grid = { learningRate: [.01], loss: ["mse", "choice"] };
  const unranked = training.map(row => ({ ...row, reference: null }));
  const initial = firstFit(unranked, validation, d, timings);
  assert.ok(initial.passed && "history" in initial);
  assert.equal(initial.history.length, 1);
  const selection = search(unranked, validation, d, timings, initial);
  assert.equal(selection.winner.config.loss, "choice");
  assert.equal(selection.attempts.filter(a => a.error === "No usable mse labels").length, 2);
  assert.equal(selection.cost.epochs, timings.length);
  assert.equal(selection.cost.steps, timings.reduce((sum, t) => sum + t.steps, 0));
});

test("shadow, event-sourced counterfactual forks, authority bounds and applied-adjustment replay use actual offers", () => {
  const input = scenario("branch-0", "standard", 6, 0), horizons = [2, 6];
  const model = train(training, validation, { epochs: 2 }, "model").model;
  const ordinary = simulate(input, { horizons }), shadow = simulate(input, { horizons, policy: model, shadow: true });
  assert.equal(ordinary.state, shadow.state);
  assert.ok(shadow.run.decisions.every(d => d.shadow && d.baselineRanking[0] === d.selected));
  const active = simulate(input, { policy: model, authority: .1, horizons });
  assert.ok(active.run.decisions.every(d => d.applied.every(a => Math.abs(a) <= .1 * model.maximum * QUANTUM)));
  assert.equal(simulate(input, { horizons, replay: replayLog(active.run) }).state, active.state);
  const wrong = replayLog(active.run);
  wrong[0].cut = "different";
  assert.throws(() => simulate(input, { horizons, replay: wrong }), /replay diverged/);
  const branch = counterfactual(input, { horizons });
  assert.notDeepEqual(branch.immediate[0].offer, branch.immediate[1].offer);
  assert.equal(branch.effects.length, 2);
  assert.deepEqual(branch.violations, []);
  assert.throws(() => counterfactual(input, { horizons, cohort: { roles: ["pm"] } }), /No branchable decision/);
  const masked = predict(model, training[0], 1, { owners: ["not-in-town"] });
  assert.ok(masked.applied.every(n => n === 0));
  const d = training.find(row => row.offers.length > 1);
  const restricted = predict("random", { ...d, offers: d.offers.with(1, { ...d.offers[1], repository: `${d.town}-1` }) },
    1, { repositories: ["neighbor-1"] });
  assert.equal(restricted.selected, 1);
  assert.equal(restricted.probabilities[1], 1);
  const invalid = structuredClone(model);
  invalid.weights[0] = NaN;
  const failed = simulate(input, { policy: invalid, horizons });
  assert.ok(failed.quarantined && failed.violations.length);
  assert.equal(failed.state, ordinary.state);
  assert.ok(Number.isFinite(infer(model, training[0].offers[0].features)));
  const nonActionOnes = Array.from({ length: schema.features.length }, (_, i) => i < actions.length ? 0 : 1);
  assert.equal(preference({ preferences: { [actions[0]]: 4 } }, nonActionOnes), 0);
  assert.equal(preference({ preferences: { [actions[1]]: -2 } }, nonActionOnes.with(1, 1)), -.5);
  assert.equal(ordinary.metrics.exposure, 0);
  assert.equal(ordinary.metrics.escapesPer100, null);
  const empty = simulate(scenario("empty", "empty", 0, 0), { horizons, policy: model });
  assert.equal(empty.metrics.escapesPer100, null);
  assert.equal(empty.run.decisions.length, 0);
});

test("GPU outputs near a rounding boundary fall back to float64; raw disagreement stays visible", () => {
  const group = [{ numerator: 0, expectedMinutes100: 10000 }, { numerator: -1, expectedMinutes100: 10000 }];
  const edge = .5 / QUANTUM, model = { authority: 1, maximum: 1 }, far = Array.from({ length: 18 }, (_, i) => (i + .25) / QUANTUM);
  const test = { offers: [{ group, start: 0, source: "boundary" }], mined: 20 };
  const guarded = equivalence(model, test, [0, edge - 1e-9, ...far], [0, edge + 1e-9, ...far], design.thresholds);
  assert.equal(guarded.raw.arbitrationRate, 1);
  assert.equal(guarded.raw.bySource.boundary.arbitrationChanges, 1);
  assert.equal(guarded.arbitrationRate, 0);
  assert.equal(guarded.fallbacks, 1);
  assert.equal(guarded.fallbackRate, .05);
  assert.ok(guarded.passed);
  // Errors beyond the declared band are neither caught by the guard nor tolerated.
  const wide = 2 * design.thresholds.absoluteError;
  const unguarded = equivalence(model, test, [0, edge - wide, ...far], [0, edge + wide, ...far], design.thresholds);
  assert.equal(unguarded.fallbacks, 0);
  assert.deepEqual(unguarded.failures, ["absolute error", "quantization disagreement", "ranking disagreement", "arbitration disagreement"]);
  const busy = equivalence(model, { ...test, mined: 2 }, [0, edge - 1e-9, ...far], [0, edge + 1e-9, ...far], design.thresholds);
  assert.deepEqual(busy.failures, ["CPU fallback frequency"]);
});

test("rollback counts only exposed decisions and switches to utility if both residuals fault", () => {
  const model = train(training, validation, { epochs: 1 }, "rollback").model;
  const invalid = structuredClone(model);
  invalid.weights[0] = NaN;
  const input = scenario("restricted", "standard", 6, 0);
  const cohort = { owners: ["slot-3"] }, scoped = { ...design, cohort };
  const trial = simulate(input, { horizons: design.simulation.horizons, policy: model, cohort, faultAt: 1, incumbent: invalid });
  const exposed = trial.run.decisions.filter(d => d.slot === 3);
  assert.equal(trial.violations[0].at, exposed[1].id);
  assert.equal(trial.violations[1].fallback, true);
  assert.ok(exposed.slice(1).every(d => d.applied.every(tick => tick === 0)));
  const replay = replayFailure(input, trial, scoped);
  assert.equal(replay.lastSafe.id, exposed[0].id);
  assert.equal(replay.passed, true);
  const report = monitor(scoped, invalid, .25, distributions(trial.run.decisions, null, 1, cohort), "utility");
  assert.equal(report.quarantined, true);
  assert.equal(report.replay.actual, report.replay.state);
  assert.equal(report.seeds.length, 1);
});

test("drift needs repeated, sufficiently sampled, unexpected shifts; shadow cannot claim downstream effects", () => {
  const reference = { selected: ["code", "review", "review"] };
  const shifted = { series: { selected: ["delegate", "delegate", "delegate"] }, intervention: "none" };
  const report = drift(reference, [shifted, { ...shifted, intervention: "redirect" }, shifted, shifted, shifted],
    { ...design.thresholds.drift, minimum: 3 });
  assert.deepEqual(report.alerts.map(a => a.window), [3]);
  assert.ok(report.results[1].changes.selected.interventionAssociated);
  const candidate = train(training, validation, { epochs: 1 }, "shadow").model;
  const shadow = shadowStudy(design, candidate, reference);
  assert.ok(shadow.runs.every(r => r.baseline === r.state));
  assert.equal(shadow.authority, 0);
  assert.equal(Object.hasOwn(shadow, "merges"), false);
  assert.ok(!("settlement" in distributions(validation, candidate, .1)));
  const scoped = { ...design, cohort: { owners: ["slot-0"] }, simulation: { ...design.simulation, auditEvery: design.seeds.monitor.length } };
  const policies = baselinePolicies(training, validation, design, null);
  const result = trajectories(scoped, policies, candidate, .1), runs = [];
  // Observing a run reads every town state but must not change sealed evidence.
  const observed = trajectories(scoped, policies, candidate, .1, null, [], 1, step => {
    if (step.type === "town") RepoTown.toState(step.world.model);
    else if (step.type === "run") runs.push(step);
  });
  assert.equal(digest(observed), digest(result));
  const arms = Object.keys(result.arms);
  assert.deepEqual(runs.slice(0, arms.length).map(step => [step.arm, step.index]), arms.map(arm => [arm, 0]));
  const { reference: ref } = result;
  const sampled = scoped.seeds.simulation.flatMap((seed, i) => simulate(scenario(seed, "standard", 6, i), {
    policy: candidate, cohort: scoped.cohort, authority: .1, horizons: scoped.simulation.horizons,
  }).run.decisions.filter(d => d.slot === 0));
  assert.ok(sampled.length);
  assert.deepEqual(ref.selected, sampled.map(d => d.action));
  assert.deepEqual(ref.settlement, sampled.map(d => d.outcome?.status ?? "unresolved"));
  const first = monitor(scoped, candidate, .1, ref, "utility", [], null, true);
  const continued = monitor(scoped, candidate, .1, ref, "utility", [], first);
  assert.equal(first.complete, false);
  assert.equal(continued.complete, true);
  assert.deepEqual(continued, monitor(scoped, candidate, .1, ref, "utility"));
  assert.throws(() => drift({ selected: [] }, [], design.thresholds.drift, first), /reference/);
});

test("a mining fork scopes the proposal without altering the recorded logging policy", () => {
  const d = pilot();
  d.workloads = ["mixed"];
  d.cohort.repositories = ["home"];
  d.seeds.mining = ["fork-1"];
  d.simulation.miningPairs = 1;
  const checkpoint = search(training, validation, design).winner.best.checkpoint;
  const { targeted, fork } = mine(validateDesign(d), sets.training, sets.validation, checkpoint, { utility: "utility" });
  const row = targeted[0].decisions.find(r => r.id === fork.decision);
  assert.equal(fork.cut, row.cut);
  assert.equal(fork.candidateSelected, predict(checkpoint.model, row, 1, d.cohort).selected);
  assert.deepEqual(fork.prefix, targeted[0].decisions.slice(0, targeted[0].decisions.indexOf(row))
    .map(({ cut, applied, selected, intervention }) => ({ cut, applied, selected, intervention })));
  assert.deepEqual(fork.immediate[0].offer, row.offers[row.selected]);
});

test("matched mining selects only on validation groups and retrains a child without inherited authority", async t => {
  const root = mkdtempSync(join(tmpdir(), "policy-mining-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const input = pilot("mining-check");
  input.populations = [4];
  input.seeds.data.push("group-6", "group-7");
  input.training.configurations = 1;
  const store = registry(root), study = store.create(input);
  const report = await run(store, study, "mine");
  const { targeted, uniform } = report.comparison;
  const matched = runs => runs.map(({ seed, family, population }) => [seed, family, population]);
  assert.deepEqual(matched(report.targeted), matched(report.uniform));
  assert.equal(targeted.simulations, uniform.simulations);
  assert.equal(targeted.simulations, input.simulation.miningPairs);
  assert.ok(report.validation.unchosen > 0 && report.validation.byRole.developer.unresolved > 0);
  const fold = study.load("split").folds[0];
  for (const arm of [targeted, uniform]) {
    assert.deepEqual(arm.scores.flatMap(r => r.runs).sort(), fold.validation.toSorted());
    assert.equal(arm.exposure.decisions, arm.exposure.completed + arm.exposure.cancelled + arm.exposure.unresolved);
  }
  for (const baseline of [...input.baselines, "uniform"]) {
    const row = report.comparisons.find(r => r.arm === "targeted" && r.baselinePolicy === baseline);
    assert.equal(row.n, fold.validation.length);
    assert.equal(row.interval.length, 2);
    if (row.interval[0] <= 0) assert.ok(row.reason);
  }
  const before = study.state, result = await run(store, study, "retrain"), child = store.open(result.experiment);
  assert.equal(study.state, before);
  assert.equal(study.last("evaluate"), undefined);
  assert.equal(child.design.parent.mining, study.last("mine").artifact);
  assert.equal(child.design.parent.source, targeted.validationScore > uniform.validationScore ? "targeted" : "uniform");
  const mined = child.load("acquire").runs.filter(r => r.sampling.source !== "natural");
  assert.equal(mined.length, targeted.simulations);
  assert.ok(mined.every(r => r.sampling.source === report.winner && child.load("split").folds[0].training.includes(r.id)));
  assert.equal(child.last("evaluate"), undefined);
  await assert.rejects(run(store, child, "activate", { authority: .1 }), /qualified/);
});

test("qualification needs practical paired benefits over simpler policies and complete guardrail exposure", () => {
  const d = pilot(), rows = Array.from({ length: 12 }, (_, i) => ({ seed: `seed-${i}`, family: "standard", violations: [],
    metrics: { cappedHours: 10, diversity: 1, concentration: .1, escapesPer100: 0, merges: 5 } }));
  const arms = Object.fromEntries(d.baselines.map(name => [name, rows]));
  const candidate = rows.map(r => ({ ...r, metrics: { ...r.metrics, merges: 50 } }));
  assert.equal(scoreTrajectories({ ...arms, candidate }, d).passed, false);
  for (const row of candidate) row.metrics.cappedHours = 8;
  assert.equal(scoreTrajectories({ ...arms, candidate }, d).passed, true);
  assert.equal(scoreTrajectories({ ...arms, candidate, linear: candidate }, d).passed, false);
  candidate[0].metrics.escapesPer100 = null;
  assert.equal(scoreTrajectories({ ...arms, candidate }, d).passed, false);
  assert.throws(() => validateDesign({ ...d, primary: [{ ...d.primary[0], metric: "merges" }] }), /non-productivity/);
  assert.throws(() => validateDesign({ ...d, seeds: { ...d.seeds, simulation: d.seeds.data } }), /seed reuse/);
  assert.throws(() => validateDesign({ ...d, kind: "confirmatory", prior: digest("prior") }), /underpowered/);
  assert.throws(() => transition("Trained", "qualify", true, "confirmatory"), /Cannot/);
  assert.equal(transition("Numerical qualification passed", "qualify", true, "exploratory"), "Rejected");
  const rejected = transition("Simulation passed", "stress-test", false, "confirmatory");
  assert.equal(transition(rejected, "activate", true, "confirmatory"), "Rejected");
  assert.equal(transition("Active", "drift", false, "confirmatory"), "Quarantined");
  const events = ["validate", "train", "tune", "evaluate", "simulate", "stress-test", "benchmark", "qualify", "shadow", "activate"];
  const advance = (state, op) => transition(state, op, true, "confirmatory");
  const active = events.reduce(advance, "Draft");
  assert.equal(active, "Active");
  assert.equal(transition(active, "retrain", false, "confirmatory"), active);
  assert.equal(advance(advance(active, "deprecate"), "retire"), "Retired");
  for (const op of events) {
    const attempt = events.reduce((state, step) => transition(state, step, step !== op, "confirmatory"), "Draft");
    assert.ok(["Rejected", "Quarantined"].includes(attempt), op);
  }
});

test("retirement preserves exposed holdouts and synthesis pins failed and inconclusive evidence", async t => {
  const root = mkdtempSync(join(tmpdir(), "policy-history-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const store = registry(root), study = store.create(pilot("retiring")), other = store.create(pilot("draft"));
  const command = (...words) => cli([...words, "--registry", root]);
  await assert.rejects(command("challenge", other.id), /independently qualified/);
  await assert.rejects(command("incident", other.id), /serving revision/);
  await run(store, study, "simulate");
  assert.equal(study.state, "Rejected");
  const stopped = store.create(pilot("stopped"));
  stopped.record("retrain", { version: 1, passed: false, failures: ["No eligible checkpoint"] });
  await run(store, stopped, "quarantine", { reason: "Operator stop" });
  const synthesis = await command("synthesize", other.id);
  assert.equal(synthesis.kind, "exploratory");
  const attempts = synthesis.studies.find(s => s.experiment === stopped.id).failures;
  assert.deepEqual(attempts.map(f => f.reasons), [["No eligible checkpoint"], ["Operator stop"]]);
  const failed = synthesis.studies.find(s => s.experiment === study.id);
  assert.ok(failed.failures.some(f => f.artifact === study.last("simulate").artifact));
  assert.ok(failed.comparisons.some(c => c.missing && c.delta === null));
  assert.ok(synthesis.hypotheses.length && synthesis.targets.length);
  assert.equal(synthesis.studies.find(s => s.experiment === other.id).test, null);
  assert.equal(store.open(other.id).state, "Draft");
  assert.equal((await command("serving")).authority, 0);
  const retirement = await command("retire", study.id, "--reason", "Exposed results");
  assert.equal(retirement.reason, "Exposed results");
  assert.deepEqual(retirement.holdout.runs, study.load("split").test);
  assert.equal(retirement.evaluated, study.last("evaluate").artifact);
  assert.equal(store.open(study.id).state, "Retired");
  const reused = pilot("fresh");
  reused.seeds.data[0] = study.load("acquire").runs.find(r => retirement.holdout.runs.includes(r.id)).seed;
  assert.throws(() => store.create(reused), /Reserved seed/);
  reused.seeds.data[0] = study.design.challengeSeeds[0][0];
  assert.throws(() => store.create(reused), /Reserved seed/);
  store.create(pilot("later"));
  const replay = await command("experiment", "reproduce", other.id);
  assert.equal(replay.matched[0].artifact, store.open(other.id).last("synthesize").artifact);
});

// Treat upstream gate outcomes as fixture inputs to governance, not as scientific evidence:
// the comparator pays one extra coin in each block and the numerical backend is a test double.
function pairedFixture(study, plan) {
  const model = study.load("tune").winner.best.checkpoint.model;
  const result = trajectories({ ...plan, baselines: [], comparisons: [] }, {}, model, plan.authority.at(-1));
  const controls = result.arms.candidate.map(row => ({ ...row, metrics: { ...row.metrics, paid: row.metrics.paid + 1 } }));
  for (const name of plan.baselines) result.arms[name] = controls;
  return { ...result, ...scoreTrajectories(result.arms, plan) };
}

async function qualifiedFixture(store, prior, name, settings = {}) {
  const input = pilot(name);
  input.kind = "confirmatory";
  input.hypothesis = prior.design.hypothesis;
  input.prior = prior.id;
  input.populations = [4];
  input.simulation.horizons = [4];
  input.training.configurations = 1;
  input.training.epochs = 2;
  input.training.objective = "ndcg";
  input.seeds.data.length = 5;
  input.seeds.simulation = Array.from({ length: 8 }, (_, i) => `${name}-simulation-${i}`);
  input.authority = [0, .25];
  input.primary = [{ metric: "paid", direction: "min", minimum: 1, expectedSD: .5 }];
  input.guardrails = [{ metric: "outstanding", direction: "min", margin: 0 }];
  const study = store.create({ ...input, ...settings });
  await run(store, study, "evaluate");
  assert.equal(study.state, "Independent test passed");
  const paired = pairedFixture(study, study.design);
  study.record("simulate", { ...paired, branch: await run(store, study, "counterfactual") });
  await run(store, study, "stress-test");
  const replay = replayStudy(study.design, paired);
  const records = [1, 16, 128].map(batch => ({ name: "candidate", precision: "f32", batch, mined: 1,
    passed: true, maxAbsolute: 0, maxRelative: null, fallbackRate: 0, raw: {}, quantizationRate: 0, rankingRate: 0, arbitrationRate: 0 }));
  study.record("benchmark", { version: 1, passed: true, adapter: { architecture: "test-double" }, softwareAdapter: true,
    replay, records, fallbackFrequency: 0 });
  await run(store, study, "qualify");
  assert.equal(study.state, "Qualified");
  return study;
}

test("champion replacement requires a current win, and a replayed fault only restores an approved fallback", async t => {
  const dir = mkdtempSync(join(tmpdir(), "policy-routing-")), root = join(dir, "registry");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  function snapshot(name) {
    const dest = join(dir, name);
    cpSync(root, dest, { recursive: true });
    return registry(dest);
  }
  const store = registry(root), prior = store.create({ ...pilot("governance"), hypothesis: "Lower payroll without increasing outstanding work." });
  const a = await qualifiedFixture(store, prior, "champion", { authority: [0, .1, .25], cohort: "crew",
    contributes: [{ point: "policy.cohorts", id: "crew", extends: "developers", cohort: {} }] });
  const b = await qualifiedFixture(store, prior, "challenger");
  await run(store, a, "shadow");
  assert.equal(store.routing().serving, null);
  await assert.rejects(run(store, a, "activate", { authority: .25 }), /next registered/);
  await run(store, a, "activate", { authority: .1 });
  const first = store.routing().serving;
  assert.equal(first.experiment, a.id);
  const restricted = await qualifiedFixture(store, prior, "restricted", { cohort: { repositories: ["home"] } });
  await assert.rejects(run(store, restricted, "shadow"), /same cohort/);
  assert.equal(store.open(restricted.id).state, "Qualified");
  await run(store, b, "shadow");
  assert.deepEqual(b.load("shadow").incumbent, first);
  await assert.rejects(run(store, b, "activate", { authority: .25 }), /win/);

  const loss = snapshot("measured-comparison");
  const measured = await run(loss, loss.open(b.id), "challenge");
  assert.equal(measured.passed, false);
  assert.deepEqual(measured.arms.champion.map(r => r.seed), b.design.challengeSeeds[0]);
  assert.deepEqual(loss.routing().serving, first);
  assert.equal(loss.open(b.id).state, "Rejected");

  const expired = snapshot("expired");
  await assert.rejects(run(expired, expired.open(a.id), "audit", { catalog: { version: 1, contributes: [] }, replacement: prior.id }),
    /independently qualified replacement/);
  assert.equal(expired.routing().serving, null);
  const audit = await run(expired, expired.open(a.id), "audit", { replacement: b.id });
  assert.deepEqual(audit.changed, ["catalog"]);
  assert.equal(audit.replacement.qualification, b.last("qualify").artifact);
  assert.equal(expired.routing().serving, null);
  assert.equal(expired.open(b.id).state, "Shadow");

  function win() {
    const { serving, latest } = store.routing();
    const context = challengeContext(b, { incumbent: serving, incumbentHead: digest(latest) });
    return { ...pairedFixture(b, challengeDesign(b.design, context.round)), ...context };
  }
  const evidence = win(), stale = store.open(b.id);
  assert.throws(() => b.record("challenge", { ...evidence, incumbent: { ...first, authority: 1 } }), /current serving/);
  assert.throws(() => b.record("challenge", { ...evidence, comparisons: [] }), /evidence/);
  b.record("challenge", evidence);
  assert.throws(() => stale.record("challenge", evidence), /Stale experiment/);
  assert.equal(b.state, "Shadow");
  assert.deepEqual(store.routing().serving, first);
  await run(store, a, "activate", { authority: .25 });
  const incumbent = store.routing().serving;
  await assert.rejects(run(store, b, "activate", { authority: .25 }), /current serving/);
  b.record("challenge", win());
  assert.throws(win, /challenge budget exhausted/);
  await run(store, b, "activate", { authority: .25 });
  assert.equal(store.open(a.id).state, "Deprecated");
  const route = store.routing();
  assert.equal(route.serving.experiment, b.id);
  assert.deepEqual(route.fallback, incumbent);
  const { authority: _authority, ...extra } = b.load("activate");
  assert.throws(() => b.record("activate", { ...extra, incumbent: route.serving, incumbentHead: digest(route.latest) }), /unauthorized/);
  await deploy(store, b.id);
  const active = store.open(b.id);
  const withdrawn = snapshot("retired-fallback");
  await assert.rejects(deploy(withdrawn, a.id), /active, qualified/);
  await assert.rejects(run(withdrawn, withdrawn.open(b.id), "quarantine", { reason: " " }), /requires a reason/);
  assert.equal(withdrawn.open(b.id).state, "Active");
  await run(withdrawn, withdrawn.open(a.id), "retire");
  await run(withdrawn, withdrawn.open(b.id), "quarantine", { reason: "Operator stop" });
  assert.equal(withdrawn.routing().serving, null);
  const stopped = withdrawn.open(b.id).load("incident");
  assert.equal(stopped.trigger, "Operator stop");
  assert.deepEqual(stopped.lastSafe, active.load("drift").lastSafe);
  await run(store, active, "drift");
  assert.deepEqual(active.entries.filter(e => e.operation === "audit").map(e => store.get(e.artifact).windows), [1, 2, 3]);
  assert.throws(() => deploy(store, b.id), /budget exhausted/);
  assert.deepEqual(auditReport(active, { ...active.engine, engine: digest("changed"), schema: digest("schema") }).changed, ["engine", "schema"]);
  const fault = await run(store, active, "incident");
  assert.equal(fault.replay.actual, fault.replay.state);
  assert.ok(fault.lastSafe.cut);
  assert.equal(fault.resultingAuthority, .25);
  assert.equal(store.open(b.id).state, "Quarantined");
  assert.deepEqual(store.routing().serving, incumbent);
  assert.throws(() => deploy(store, b.id), /qualified/);
  await assert.rejects(run(store, store.open(a.id), "retire"), /serving/);
  await deploy(store, a.id);
  const disabled = await run(store, store.open(a.id), "incident");
  assert.equal(disabled.resultingAuthority, 0);
  assert.equal(store.routing().serving, null);
});

test("the local registry seals selection before test, reproduces immutable evidence, and refuses checkpoint deployment", async t => {
  const root = mkdtempSync(join(tmpdir(), "policy-registry-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "experiment.json");
  writeFileSync(file, JSON.stringify(design));
  const command = (...words) => cli([...words, "--registry", root, "--json"]);
  const registration = await command("experiment", "create", file);
  const store = registry(root), study = store.open(registration.experiment);
  assert.equal(store.create(design).id, study.id);
  assert.throws(() => store.create({ ...design, behavior: "Changed after registration" }), /Reserved seed/);
  assert.throws(() => study.record("validate", { version: 1, passed: true }), /evidence/);
  assert.equal(store.open(study.id).state, "Draft");
  await run(store, study, "train");
  assert.equal(study.state, "Trained");
  const exposed = await command("dataset", "acquire", study.id, "--full");
  assert.equal(exposed.partition, "training");
  assert.deepEqual(exposed.runs.map(r => r.id).sort(), [...study.load("split").folds[0].training].sort());
  assert.equal(study.load("validate").profile.decisions, decisions(exposed.runs).length);
  assert.throws(() => deploy(store, study.id), /qualified/);
  await assert.rejects(run(store, study, "activate", { authority: 1 }), /requires a qualified/);
  await run(store, study, "evaluate");
  assert.equal(study.load("evaluate").selection, study.last("tune").artifact);
  assert.ok(study.load("evaluate").unseen.share === 1);
  const before = study.entries.length;
  await run(store, study, "evaluate");
  assert.equal(study.entries.length, before);
  const verification = await reproduce(store, store.open(study.id));
  assert.ok(verification.matched.some(m => m.phase === "V8"));
  const report = dashboardReport(store, study);
  assert.ok(report.artifacts.model.markdown.includes(study.model));
  const worker = createAnalytics(), dashboards = validate(policyDashboards(), new Set()).dashboards;
  worker.dispatch({ op: "loadPolicyReport", report });
  worker.dispatch({ op: "replaceExtension", extension: "policy.lab", dashboards });
  worker.dispatch({ op: "state", simulation: "demo", revision: 1, time: 0, tables: {} });
  const snapshot = worker.dispatch({ op: "dashboardSnapshot", dashboard: "policy.lab:learning" });
  assert.deepEqual(snapshot["panelsById"].trend.series.map(s => s.label), ["Training", "Validation"]);
  assert.equal(worker.dispatch({ op: "policyReport", ref: "model" })["artifact"].revision, study.model);
  assert.throws(() => worker.dispatch({ op: "loadPolicyReport", report: { ...report, artifacts: { ...report.artifacts,
    model: { ...report.artifacts.model, weights: [1, 2] } } } }), /model card/);
  assert.throws(() => worker.dispatch({ op: "policyReport", ref: "weights" }), /Unknown policy artifact/);
  const artifact = study.last("tune").artifact, changed = structuredClone(store.get(artifact));
  changed.winner.best.checkpoint.model.transform.center[0]++;
  writeFileSync(join(root, "objects", `${artifact}.json`), JSON.stringify(changed));
  assert.throws(() => store.open(study.id), /hash mismatch/);
});
