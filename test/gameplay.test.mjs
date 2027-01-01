import assert from "node:assert/strict";
import { test } from "node:test";
import { createGameplay, replayWorkshop, restoreGameplay, workshopLimitations } from "../src/engine/gameplay.js";
import { defineGames } from "../src/engine/gameplay-definition.js";
import { delivery, productChecks } from "../src/engine/gameplay-delivery.js";
import { gradeStrategies } from "../src/engine/gameplay-graders.js";
import { reconcileEconomics } from "../src/engine/economic-accounting.js";
import catalog from "../src/engine/gameplay.contributes.json" with { type: "json" };
import { createStudiesService } from "../src/studies/api.mjs";
import { catalog as studiesCatalog, gameplayFamilies, resolveStudy, studyValue } from "../public/studies.js";
import { run } from "../scripts/study.mjs";

const propose = { week: 2, task: "notes", action: "actions", draft: { rollout: "shadow" } };
const automate = { week: 2, task: "tests", action: "prTests" };

test("Workshop reports link only the declared Going Viral caveat without changing checkpoints or participant evidence", async () => {
  const service = createStudiesService();
  const input = { policy: "human", week: 2, evidence: { cohort: "pilot", voluntaryReplay: false } };
  const original = replayWorkshop(input).report;
  const report = await service.workshop(input);
  const study = studiesCatalog.get("going-viral");
  assert.deepEqual(report.checkpoint, original.checkpoint);
  assert.deepEqual(report.participant, original.participant);
  assert.equal(report.scientificContext.source, "current-study-catalog");
  assert.equal(report.scientificContext.status, "linked");
  assert.equal(report.scientificContext.studyId, study.id);
  assert.equal(report.scientificContext.links[0].linkVersion, 1);
  assert.deepEqual(report.scientificContext.links[0].limitation, study.limitations[0]);
  const unknown = { source: "current-study-catalog", status: "unknown", studyId: null, links: [] };
  assert.deepEqual(workshopLimitations(report.game, { ...study, limitations: [] }), unknown);
  assert.deepEqual(workshopLimitations(report.game, null), unknown);
  const variant = structuredClone(catalog.contributes[0]);
  variant.game.scenario.quality.testDetection--;
  for (const options of [{ gameId: "from-zero" }, { gameId: "automation-overload" },
    { definition: JSON.stringify(variant) }]) {
    const unrelated = await service.workshop({ ...options, week: 2 });
    assert.deepEqual(unrelated.scientificContext, unknown);
  }
});

test("a reusable Workshop cut replays pending proposals, rejects conflicting retries and branches only forward", async () => {
  const service = createStudiesService();
  const baseline = await service.workshop({ week: 4 });
  const branch = { task: "notes", action: "actions" };
  const child = await service.workshop({ checkpoint: baseline.checkpoint, branch, week: 8 });
  assert.equal(child.checkpoint.parent, baseline.checkpoint.id);
  assert.deepEqual(child.checkpoint.intervention, branch);
  assert.deepEqual(child.rows.slice(0, 4), baseline.rows);
  assert.deepEqual(child.rows, (await service.workshop({ week: 8, decisions: [{ week: 4, ...branch }] })).rows);
  const model = restoreGameplay(child.checkpoint);
  assert.equal(model.act(branch, 1), false);
  assert.throws(() => model.act({ ...branch, action: "hire" }, 1), /Conflicting/);
  assert.deepEqual(model.checkpoint(), child.checkpoint);
  assert.deepEqual(restoreGameplay(baseline.checkpoint).snapshot().decisions, []);
  const rows = model.transactions();
  assert.equal(reconcileEconomics([...rows, ...rows]).transactions, rows.length);
  await assert.rejects(service.workshop({ checkpoint: baseline.checkpoint, week: 3 }));
});

test("random policies resume without redrawing decisions or losing a crisis", () => {
  const game = createGameplay(7, { gameId: "automation-overload", policy: "random" });
  for (let i = 0; i < 8; i++) game.advance();
  const saved = game.checkpoint();
  const restored = restoreGameplay(JSON.parse(JSON.stringify(saved)));
  for (let i = 0; i < 8; i++) { game.advance(); restored.advance(); }
  assert.deepEqual(restored.snapshot(), game.snapshot());
  assert.deepEqual(restored.transactions(), game.transactions());
  saved.domains.streams.player++;
  assert.throws(() => restoreGameplay(saved), /corrupt/);
});

test("every declared campaign game validates and replays with its explicit scenario", () => {
  assert.equal(defineGames(catalog).length, catalog.contributes.length);
  for (const contribution of catalog.contributes) {
    const { model, report } = replayWorkshop({ definition: JSON.stringify(contribution),
      gameVersion: contribution.game.version, week: 1 });
    assert.equal(report.game.id, contribution.id);
    assert.equal(report.current.week, 1);
    const rows = model.transactions();
    const totals = reconcileEconomics([...rows, ...JSON.parse(JSON.stringify(rows))]);
    assert.equal(totals.transactions, rows.length);
    assert.equal(totals.unattributed, 0);
    assert.equal(totals.quantities.humanHours, report.current.human);
    assert.equal(totals.quantities.runnerHours ?? 0, report.current.runnerHours);
    assert.ok(Math.abs(totals.currencies.USD.expenditure - report.economics.expenditure) < 1e-8);
    assert.equal(totals.currencies.USD.revenue, report.economics.revenue);
    assert.equal(report.economics.realizedSavings, null);
  }
});

test("a clean installation pays the quoted investment once, and a loss of 100% is not missing", () => {
  const { model, report } = replayWorkshop();
  const notes = report.tasks.find(t => t.id === "notes");
  const quote = notes.investment.plans.find(p => p.action === "actions");
  assert.ok(quote.payback > 1 && quote.delay > 0);
  model.act({ task: "notes", action: "actions" });
  model.advance();
  const { current, assets: [asset], grades } = model.snapshot();
  assert.equal(asset.cost, quote.investment);
  assert.ok(asset.costs.deployment && asset.costs.validation && asset.costs.review);
  assert.equal(current.spend, current.staffCost + current.runnerCost + current.credits / 100);
  assert.equal(grades.investmentReturn, -1);
  assert.equal(studyValue({ id: "going-viral" }, grades.investmentReturn, "investmentReturn"), -1);
  assert.equal(studyValue({ id: "going-viral" }, -2, "investmentReturn"), null);
  model.advance();
  const after = model.snapshot().assets[0];
  assert.equal(after.cost - asset.cost, quote.marginal);
  assert.equal(after.grossHours - (after.humanHours - asset.humanHours), quote.released);
  const { economics, grades: closing } = model.snapshot();
  const { currencies: { USD } } = reconcileEconomics(model.transactions());
  assert.equal(USD.avoidedCost, economics.avoidedCost);
  assert.equal(USD.opportunityCost, closing.opportunityCost);
  assert.equal(USD.revenue - USD.expenditure, economics.profit);
});

test("From Zero gates technology on delivery, hires into the portfolio and pays to simplify future work", () => {
  const { model, report } = replayWorkshop({ gameId: "from-zero" });
  assert.deepEqual(report.roster, ["mona"]);
  assert.ok(!report.assets.length && report.tasks.every(t => t.repo === "parcel" && !t.choices.length));
  model.advance();
  model.advance();
  assert.throws(() => model.act({ task: "notes", action: "actions" }), /Unavailable/);
  model.act({ task: "notes", action: "hire" });
  model.act({ task: "links", action: "simplify" });
  assert.equal(model.snapshot().tasks.find(t => t.id === "links").hours, 5);
  for (let i = 0; i < 12; i++) model.advance();
  const state = model.snapshot();
  assert.equal(state.current.signals.repositories, 1);
  assert.ok(state.current.labor.ducky.hours > 0);
  assert.equal(state.tasks.find(t => t.id === "links").hours, 3);
  assert.ok(state.tasks.find(t => t.id === "notes").choices.includes("agentic"));
  assert.deepEqual(replayWorkshop({ gameId: "from-zero", week: 14, decisions: state.decisions }).report.current, state.current);
});

test("overloaded assets enter through real review; study policies replay through the same player commands", () => {
  const opening = replayWorkshop({ gameId: "automation-overload" }).report;
  assert.ok(opening.current.debt > 0 && opening.assets.some(a => a.history.some(e => e.reviewers?.length)));
  const game = createGameplay(7, { gameId: "automation-overload", policy: "adaptive" });
  for (let i = 0; i < 8; i++) game.advance();
  const { decisions, rows } = game.snapshot();
  assert.ok(decisions.some(d => d.action === "retire"));
  assert.deepEqual(replayWorkshop({ gameId: "automation-overload", week: 8, decisions }).report.rows, rows);
  const { tasks, current } = game.snapshot();
  assert.ok(current.rejected > 0);
  assert.equal(tasks.reduce((n, t) => n + (t.timing?.completed ?? 0), 0), current.requests - current.outstanding);
  assert.equal(current.withinShift, tasks.reduce((n, t) => n + (t.timing?.withinShift ?? 0), 0) / current.requests);
});

test("tedium, perverse rewards and mechanically unreachable objectives fail independent gates", () => {
  for (const { metric, actions, scoring } of [
    { metric: "repetitionShare", actions: ["mona", "ducky"], scoring: { product: 1000 } },
    { metric: "exploitSignals", actions: ["vendor"], scoring: { vendorCost: 1000 } },
    { metric: "reachability", actions: ["manual"], scoring: { product: 1000 } },
  ]) {
    const variant = structuredClone(catalog.contributes[0]);
    const { game } = variant;
    game.pacing.weeks = 8;
    game.chapters = [{ title: "First", until: 8, objective: { metric: "product", min: 1000 } }];
    const graders = { [metric]: metric === "reachability" ? { min: 1 } : { max: 0 } };
    const definition = JSON.stringify({ ...variant, game: { ...game, actions, scoring, graders } });
    const model = createGameplay(7, { definition, policy: metric === "exploitSignals" ? "adversarial" : "random" });
    for (let i = 0; i < 8; i++) model.advance();
    assert.ok(model.measures().score > 0);
    assert.equal(model.measures().gameAccepted, 0, String(metric));
    assert.equal(model.snapshot().checks[0].pass, false);
  }
});

test("named Studies resolve to the same frozen game contributions in the browser and service", async () => {
  const service = createStudiesService();
  for (const id of gameplayFamilies.keys()) {
    const [web, host] = await Promise.all([resolveStudy(id), service.describe(id)]);
    assert.deepEqual(web.design.arms, host.arms.definitions);
    assert.deepEqual(web.design.seeds, host.design.seeds);
    assert.equal(web.design.steps, host.design.steps);
    assert.equal(host.metrics.estimands[0].metric, web.entry.primary);
  }
  const arms = ["Mature/manual", "Mature/focused"];
  const variant = await service.create({ id: "test-mature", from: "automation-break-even", arms, seeds: [97] });
  assert.deepEqual(Object.keys(variant.spec.arms), arms);
  const plan = await service.plan("automation-break-even", { arms });
  assert.deepEqual(plan.arms.parameterCombinations, variant.spec.arms);
  for (const invalid of [[arms[0], arms[0]], ["Mature/unknown"]]) {
    const spec = { id: "bad-selection", template: "automation-break-even", arms: invalid };
    await assert.rejects(resolveStudy(spec), /distinct|Unknown arm/);
    await assert.rejects(service.plan(spec.template, { arms: invalid }), /distinct|Unknown arm/);
  }
  assert.equal((await resolveStudy(variant.spec)).entry.primary, "savings");
  assert.equal((await service.describe(variant.spec)).metrics.estimands[0].metric, "savings");
  const { properties } = await service.schema("strategic-diversity");
  const defaults = Object.fromEntries(["family", "steps", "seeds", "arms"].map(k => [k, properties[k].default]));
  const derived = await service.describe({ id: "test-diversity", template: "going-viral", ...defaults });
  assert.deepEqual(derived.design, (await service.describe("strategic-diversity")).design);
});

test("a missing endpoint invalidates only its own matched scenario", () => {
  const arms = ["Rare/manual", "Recurring/manual", "Rare/focused", "Recurring/focused"];
  const rows = arms.map((arm, index) => ({ arm, seed: 7, state: {
    uptime: index / 4, featureVelocity: index, gameAccepted: Number(index === 2), reachability: index === 3 ? -1 : 1,
  } }));
  const { scenarios } = gradeStrategies(rows, arms, [7]);
  assert.deepEqual(scenarios.Rare.wins, { manual: 0, focused: 1 });
  assert.deepEqual(scenarios.Rare.gatePasses, { manual: 0, focused: 1 });
  assert.equal(scenarios.Recurring, null);
});

function qualityGame(quality, decisions = [], week = 10) {
  const variant = structuredClone(catalog.contributes[0]);
  Object.assign(variant.game.scenario.quality, { defectPercent: 100, workflowDefectPercent: 0,
    manualDetection: 0, reviewDetection: 0, mainDetection: 0, outagePercent: 100, repairPolicy: "none" }, quality);
  return replayWorkshop({ definition: JSON.stringify(variant), week, decisions }).report;
}

test("the default PR suite detects more of the same defects than paid manual testing, but not all", () => {
  const quality = { ...catalog.contributes[0].game.scenario.quality, defectPercent: 100 };
  const trials = 1024;
  function detected(suite) {
    let caught = 0;
    for (let seed = 1; seed <= trials; seed++) {
      const ledger = delivery(seed, quality, (_, __, patch) => {
        if (!patch.files[0].test) caught++;
      }, () => suite);
      ledger.offer({ id: "feature-1-1", author: "mona", effort: 10, feature: true });
    }
    return caught / trials;
  }
  const manual = detected(null), automated = detected({ actions: productChecks });
  assert.ok(manual > 0 && manual < automated && automated < 1);
  assert.ok(Math.abs(manual - quality.manualDetection / 100) < .05);
  assert.ok(Math.abs(automated - quality.testDetection / 100) < .05);
});

test("manual checks spend author time; a paid review can independently catch misses, and no launch earns no uptime", () => {
  assert.throws(() => qualityGame({ manualHours: 0 }), /manualHours/);
  assert.throws(() => qualityGame({ testDetection: 101 }), /testDetection/);
  const manual = qualityGame({ manualDetection: 100, reviewDetection: 100 }).current;
  assert.ok(manual.manualCaught > 0);
  assert.equal(manual.manualTestHours, manual.manualCaught * 3);
  assert.equal(manual.reviewCaught + manual.testsCaught + manual.deployments, 0);
  assert.equal(manual.preDeploymentHours, 400);
  assert.equal(manual.uptime, 0);
  assert.equal(manual.deployedUptime, null);
  assert.equal(manual.featureVelocity, 0);
  assert.equal(manual.unfinishedFeatures, manual.featureDemand);
  const review = qualityGame({ reviewDetection: 100 }).current;
  assert.ok(review.reviewCaught > 0 && review.manualTestHours >= review.reviewCaught * 3);
  assert.equal(review.deployments + review.escapes, 0);
  assert.equal(review.staffCost, review.human * 60);
});

test("feature bursts, size and ownership are matched across policies and repairs never add demand", () => {
  const manual = replayWorkshop({ week: 16 }).report;
  const automated = replayWorkshop({ week: 16, decisions: [automate] }).report;
  const intake = manual.rows.map(r => r.intake);
  assert.deepEqual(intake, automated.rows.map(r => r.intake));
  assert.deepEqual(new Set(intake.map(batch => batch.filter(c => c.feature).length)), new Set([0, 1, 2]));
  const features = intake.flat().filter(c => c.feature);
  assert.equal(new Set(features.map(c => c.id)).size, features.length);
  assert.deepEqual(new Set(features.map(c => c.author)), new Set(["mona", "ducky"]));
  assert.ok(features.some(c => c.effort < 28) && features.some(c => c.effort > 36));
  for (const { current: m, grades, deliveries } of [manual, automated]) {
    assert.ok(deliveries.some(d => d.attempt > 0));
    assert.equal(m.features + m.unfinishedFeatures, features.length);
    assert.equal(m.product + m.deliveryQueue, intake.flat().length);
    assert.equal(grades.sustainability, m.product / intake.flat().length);
    assert.equal(grades.accountingViolations, 0);
  }
});

test("customer growth adds feature opportunities without redrawing the existing tickets", () => {
  const variant = structuredClone(catalog.contributes[0]);
  const features = variant.game.scenario.features;
  features.maxHours = features.minHours - 1;
  assert.throws(() => defineGames({ ...catalog, contributes: [variant] }), /maxHours/);
  Object.assign(features, { maxHours: 52, arrivalPercent: 0, perHundredCustomers: 100 });
  const definition = JSON.stringify(variant);
  const flat = replayWorkshop({ definition, settings: { growth: 0 } }).report;
  const growing = replayWorkshop({ definition }).report;
  assert.equal(flat.current.featureDemand, 0);
  assert.equal(growing.current.featureDemand, features.slots);
  assert.deepEqual(flat.rows.flatMap(r => r.intake), growing.rows.flatMap(r => r.intake.filter(c => !c.feature)));
});

test("one, two and four developers receive the same work; a paid solo reviewer cannot code", () => {
  const teams = [1, 2, 4].map(developers =>
    replayWorkshop({ settings: { developers }, week: 16, decisions: [automate] }).report);
  const demand = team => team.rows.map(r => r.intake.map(({ id, effort }) => [id, effort]));
  for (const team of teams) {
    const { current: { labor, signals, staffCost }, settings: { developers }, deliveries, assets } = team;
    assert.deepEqual(demand(team), demand(teams[1]));
    assert.equal(signals.workforce, developers);
    const authors = new Set(deliveries.map(d => d.author));
    assert.equal(authors.size, developers);
    assert.ok([...authors].every(id => labor[id].productHours > 0));
    assert.equal(Object.values(labor).reduce((total, member) => total + member.cost, 0), staffCost);
    const push = assets[0].history.find(e => e.action === "push");
    assert.ok(push.reviewers.length && !push.reviewers.includes(push.owner));
    if (developers === 1) {
      assert.deepEqual(push.reviewers, ["vendor"]);
      assert.equal(labor.vendor.productHours, 0);
      assert.equal(labor.vendor.hours, labor.vendor.reviews);
      assert.equal(labor.vendor.cost, labor.vendor.reviews * 120);
      assert.equal(labor.mona.reviews, 0);
    } else assert.equal(labor.vendor, undefined);
  }
  const settings = { developers: 1 };
  assert.throws(() => replayWorkshop({ settings, preview: { task: "notes", action: "actions", draft: { owner: "ducky" } } }), /owner/);
  assert.throws(() => replayWorkshop({ settings, decisions: [{ week: 2, task: "notes", action: "vendor" }] }), /Unavailable/);
});

test("only a reviewed PR test workflow runs product checks, and passing a test is not proof of quality", () => {
  const notes = qualityGame({ testDetection: 100 }, [propose]);
  assert.ok(notes.assets[0].runs);
  assert.equal(notes.current.testRunnerHours, 0);
  assert.ok(notes.deliveries.every(d => d.testing === "manual"));
  const proposed = qualityGame({}, [automate], 2);
  assert.equal(proposed.assets[0].head, undefined);
  assert.equal(proposed.current.testRunnerHours, 0);
  const { assets: [suite], current: m, deliveries } = qualityGame({ testDetection: 100 }, [automate]);
  assert.ok(suite.history.some(e => e.action === "push" && !e.reviewers.includes(suite.owner) && e.reviewers.length));
  assert.ok(m.manualTestHours > 0 && m.testsCaught > 0);
  assert.ok(deliveries.filter(d => d.testing === suite.id).every(d => d.result === "test"));
  assert.equal(m.testRunnerHours, m.testsCaught);
  assert.equal(suite.costs.execution, m.testRunnerHours * 2);
  assert.equal(m.testCost, m.cost);
  assert.equal(m.runnerCost, m.runnerHours * 2);
  const missed = qualityGame({ testDetection: 0 }, [automate]).current;
  assert.ok(missed.testRunnerHours > 0 && missed.deployments > m.deployments);
  assert.equal(missed.testsCaught, 0);
  assert.equal(missed.deployments, missed.escapes);
  const failedInstall = qualityGame({ workflowDefectPercent: 100, testDetection: 100 }, [automate]);
  assert.ok(failedInstall.assets[0].backlog.length && failedInstall.current.testCost > 0);
  assert.equal(failedInstall.current.testRunnerHours, 0);
  assert.throws(() => qualityGame({}, [{ ...automate, task: "notes" }]), /Unavailable/);
});

test("main failures require new author PRs and are not production outages or pre-merge failures", () => {
  const stopped = qualityGame({ mainDetection: 100 });
  const blocked = stopped.current;
  assert.equal(blocked.mainFailures, 1);
  assert.equal(blocked.mainBlocked, 1);
  assert.equal(blocked.mainRepairPRs, 0);
  assert.equal(blocked.mainBlockedHours, 400 - stopped.deliveries[0].at);
  assert.equal(blocked.deployments + blocked.outageHours + blocked.escapes, 0);
  const caught = qualityGame({ manualDetection: 100, mainDetection: 100 }).current;
  assert.equal(caught.mainFailures + caught.mainTestHours + caught.mainBlockedHours, 0);
  for (const developers of [1, 2, 4]) {
    const { deliveries, current, rows } = replayWorkshop({ seed: 23, settings: { developers }, week: 10 }).report;
    const [failure, repair, secondFailure, retry, green] = deliveries.filter(d => ["main", "repair", "green"].includes(d.result));
    assert.equal(repair.repairsMain, failure.work);
    assert.notEqual(repair.work, failure.work);
    assert.equal(repair.author, failure.author);
    assert.equal(secondFailure.work, repair.work);
    assert.equal(retry.repairsMain, secondFailure.work);
    assert.equal(green.work, retry.work);
    assert.equal(current.mainBlockedHours, green.at - failure.at);
    assert.equal(current.mainDeveloperHours, developers * current.mainBlockedHours);
    assert.equal(current.mainBlocked, 0);
    assert.equal(current.mainRepairPRs, 2);
    assert.ok(current.repairHours >= 12);
    assert.equal(rows[Math.ceil(green.at / 40) - 1].outageHours, 0);
  }
});

test("overlapping escaped changes cannot inflate delivery, restart service or double-count downtime", () => {
  const { current: m, deliveries, grades } = qualityGame({});
  assert.ok(m.rawFeatures > 0 && m.escapes > 1);
  assert.equal(m.preDeploymentHours, deliveries[0].at);
  assert.equal(m.outageHours, 400 - deliveries[0].at);
  assert.equal(m.outages, 1);
  assert.equal(m.recoveries, 0);
  assert.equal(m.openOutages, 1);
  assert.equal(m.product + m.features + m.featureVelocity + m.uptime + m.repairHours, 0);
  assert.equal(grades.accountingViolations, 0);
  const partial = qualityGame({ outagePercent: 0 }).current;
  assert.ok(partial.uptime > 0);
  assert.equal(partial.features + partial.outages, 0);
});

test("recovery requires paid, retested and redeployed work; count a repaired feature once and never count routine fixes", () => {
  const { model, report } = replayWorkshop({ seed: 5, week: 7 });
  const failure = report.deliveries.find(d => d.result === "outage");
  assert.ok(failure.id.startsWith("feature-"));
  assert.equal(report.current.outageHours, 280 - failure.at);
  assert.equal(report.current.openOutages, 1);
  model.advance();
  const { deliveries, current: m } = model.snapshot();
  const recovery = deliveries.find(d => d.result === "restored");
  assert.equal(recovery.id, failure.id);
  assert.equal(recovery.author, failure.author);
  assert.equal(recovery.testing, "manual");
  assert.ok(m.repairHours >= 12);
  assert.equal(m.recoveries, 1);
  assert.equal(m.outageHours, recovery.at - failure.at);
  assert.equal(m.uptime, (320 - m.preDeploymentHours - m.outageHours) / 320);
  assert.equal(m.deployedUptime, m.availableHours / (320 - m.preDeploymentHours));
  assert.equal(m.features, m.rawFeatures);
  assert.ok(m.features < m.featureDeployments && m.features < m.product);
  assert.equal(m.featureVelocity, m.features / 8);
  assert.deepEqual(deliveries, replayWorkshop({ seed: 5, week: 8 }).report.deliveries);
});

test("authoring changes the contract, not observed work; attempts carry assets across chapters", () => {
  const variant = structuredClone(catalog.contributes[0]);
  variant.id = "turnaround";
  variant.game.version++;
  variant.game.scoring.product = 0;
  variant.game.actions = ["actions", "shadow"];
  const options = { definition: JSON.stringify(variant), gameVersion: variant.game.version };
  assert.throws(() => createGameplay(7, { ...options, gameVersion: 1 }), /version/);
  assert.throws(() => defineGames({ ...catalog, contributes: [variant, variant] }), /Duplicate/);
  assert.throws(() => replayWorkshop({ ...options, decisions: [{ ...propose, draft: { rollout: "production" } }] }), /rollout/);
  const changed = replayWorkshop({ ...options, week: 5, decisions: [propose] }).report;
  const original = replayWorkshop({ week: 5, decisions: [propose] }).report;
  assert.deepEqual(original.assets, changed.assets);
  assert.equal(original.current.product, changed.current.product);
  assert.notEqual(original.current.score, changed.current.score);
  assert.equal(original.grades.retainedAssets, 1);
  assert.equal(original.grades.reachability, null);
  assert.equal(original.grades.accountingViolations, 0);
});

test("previews stay inert; protected shadow execution charges resources without taking delivery credit", () => {
  const preview = { task: "notes", action: "actions", draft: { jobs: ["lint", "test"], trigger: "workflow_dispatch" } };
  const { report } = replayWorkshop({ preview });
  assert.equal(report.assets.length, 0);
  assert.deepEqual(report.sample.samples.filter(s => s.decision === "matched").map(s => s.type), ["workflow_dispatch"]);
  assert.match(report.sample.yaml, /lint:/);
  const agent = replayWorkshop({ preview: { task: "notes", action: "agentic" } }).report.sample;
  assert.match(agent.markdown, /max-ai-credits: 100/);
  assert.match(agent.markdown, /safe-outputs:\s+create-pull-request:/);
  assert.throws(() => replayWorkshop({ preview: { ...preview, draft: { permissions: ["contents:write"] } } }), /contents:read/);
  assert.throws(() => replayWorkshop({ decisions: [{ ...propose, week: 1 }] }), /Unavailable/);
  const { model } = replayWorkshop({ week: 2, decisions: [propose] });
  assert.equal(model.snapshot().assets[0].deployed, null);
  model.advance();
  assert.deepEqual(model.snapshot().assets[0].history.find(e => e.action === "push").reviewers, ["mona"]);
  model.advance();
  const [shadow] = model.snapshot().assets;
  assert.ok(shadow.runs && shadow.runnerHours && shadow.cost);
  assert.equal(shadow.value, 0);
  model.act({ task: "notes", action: "production" });
  for (let i = 0; i < 4; i++) model.advance();
  assert.ok(model.snapshot().assets[0].value > 0);
  model.act({ task: "notes", action: "shadow" });
  assert.equal(model.snapshot().assets[0].plan.rollout, "shadow");
  assert.throws(() => model.act({ task: "notes", action: "production" }), /Unavailable/);
  const dispatch = { ...propose, draft: { trigger: "workflow_dispatch" } };
  const noRun = replayWorkshop({ week: 5, decisions: [dispatch] }).report;
  const run = replayWorkshop({ week: 5, decisions: [dispatch, { week: 3, task: "notes", action: "dispatch" }] }).report;
  assert.equal(noRun.assets[0].runs, 0);
  assert.equal(run.assets[0].runs, 1);
});

test("retiring a canary removes its file through review and leaves the recurring duty available for replacement", () => {
  const { model, report } = replayWorkshop({ week: 7, decisions: [{ ...propose, draft: { rollout: "canary" } }] });
  assert.ok(report.assets[0].runs < report.assets[0].requests);
  model.act({ task: "notes", action: "retire" });
  assert.ok(model.snapshot().assets[0].head);
  model.advance();
  const state = model.snapshot(), [retired] = state.assets;
  assert.equal(retired.head, null);
  assert.ok(retired.history.some(e => e.operation === "remove" && e.reviewers.length));
  assert.ok(state.tasks.find(t => t.id === "notes").choices.includes("agentic"));
  model.act({ task: "notes", action: "agentic" });
  assert.notEqual(model.snapshot().assets[1].id, retired.id);
});

test("a crisis needs a warning and a recovery observation before recovery time can be graded", () => {
  const variant = structuredClone(catalog.contributes[0]);
  variant.game.scenario.quality.workflowDefectPercent = 0;
  Object.assign(variant.game.crisis, { metric: "debt", warn: 1, fail: 2, recover: 0 });
  const { model, report } = replayWorkshop({ definition: JSON.stringify(variant), week: 5, decisions: [propose] });
  assert.equal(report.status, "crisis");
  assert.equal(report.grades.warningCoverage, 0);
  assert.equal(report.grades.recoveryWeeks, null);
  model.act({ task: "notes", action: "maintain" });
  model.advance();
  const recovered = model.snapshot();
  assert.equal(recovered.status, "playing");
  assert.equal(recovered.grades.recoveryWeeks, 1);
  assert.ok(recovered.grades.recoveryCost > 0);
});

test("observable pressures unlock work, delegation costs payroll and credits, and a fleet campaign shares one dependency", () => {
  const decisions = [{ week: 2, task: "notes", action: "vendor" }, { week: 2, task: "links", action: "assist" }];
  const { model, report } = replayWorkshop({ week: 4, decisions });
  assert.ok(report.current.credits > 0 && report.current.vendorCost > 0);
  assert.ok(report.tasks.some(t => t.id === "hr"));
  assert.ok(!replayWorkshop({ week: 4 }).report.tasks.some(t => t.id === "hr"));
  assert.throws(() => model.act({ action: "campaign", targets: ["notes", "links"] }), /both repositories/);
  assert.equal(model.snapshot().assets.length, 0);
  model.act({ action: "campaign", targets: ["notes", "operations"] });
  model.advance();
  const [shared, ...callers] = model.snapshot().assets;
  assert.deepEqual(callers.map(a => a.repo), ["parcel", "platform"]);
  assert.ok(callers.every(a => a.actions.jobs[0].uses.includes(shared.id)));
});

test("distinct fleet campaigns do not count as repeated interventions", () => {
  const decisions = [["notes", "operations"], ["links", "finance"]].map(targets => ({ week: 12, action: "campaign", targets }));
  const { report } = replayWorkshop({ week: 13, decisions });
  assert.equal(report.grades.repetitionShare, 0);
});

test("only scored human evidence supplies experience and learning grades, never synthetic returns", () => {
  const evidence = { cohort: "pilot", questionnaires: [
    { instrument: "PENS", protocol: "licensed scoring key", dimensions: { autonomy: 5, competence: 4, relatedness: 3 } },
    { instrument: "GUESS-18", protocol: "published scoring key", dimensions: { enjoyment: 6 } },
  ], probes: { pre: [1, 4], post: [3, 4], transfer: [1, 2] }, voluntaryReplay: false, unaidedCompletion: true };
  assert.throws(() => replayWorkshop({ evidence }), /human/);
  const { report } = replayWorkshop({ policy: "human", evidence, elapsedSeconds: 1300, decisions: [propose] });
  assert.equal(report.playtime.withinBudget, false);
  assert.equal(report.participant.educational.skillGain, .5);
  assert.equal(report.participant.voluntaryReplay, false);
  assert.equal(report.participant.unaidedCompletion, true);
  assert.equal(report.participant.educational.riskUnderstanding, null);
  assert.deepEqual(report.participant.scores.PENS, evidence.questionnaires[0]);
  assert.deepEqual(report.grades, replayWorkshop({ decisions: [propose] }).report.grades);
  assert.throws(() => replayWorkshop({ policy: "human", evidence: { ...evidence, probes: { pre: [5, 4] } } }), /integer/);
});

test("Studies pins definitions, excludes human policy arms and reproduces seeded gameplay at cutoff", async () => {
  const service = createStudiesService();
  const def = await service.describe("going-viral");
  assert.deepEqual(JSON.parse(def.arms.definitions.Manual.definition), catalog.contributes[0]);
  assert.deepEqual(def.metrics.estimands.map(e => e.metric), ["uptime", "featureVelocity"]);
  for (const parameters of [{ policy: "human" }, { gameVersion: 1 }, { decisions: 0 }, { growth: 1001 }, { developers: 3 }]) {
    const check = await service.validate({ id: "invalid-viral", template: "going-viral", parameters });
    assert.equal(check.valid, false);
  }
  const { runs, entry } = await resolveStudy({ id: "viral-smoke", template: "going-viral", arms: ["Selective"], seeds: [7] });
  const { state } = await run(runs[0]);
  const model = createGameplay(7, runs[0].config);
  const initial = model.measures();
  for (const [name, value] of Object.entries(model.snapshot().grades)) {
    assert.equal(studyValue(entry, initial[name], name), value, name);
  }
  for (let i = 0; i < 15; i++) model.advance();
  assert.equal(studyValue(entry, model.measures().week16Uptime, "week16Uptime"), null);
  assert.equal(studyValue(entry, model.measures().week16FeatureVelocity, "week16FeatureVelocity"), null);
  model.advance();
  const checkpoint = model.measures();
  assert.equal(model.snapshot().grades.reachability, null);
  for (let i = 16; i < 52; i++) model.advance();
  assert.equal(state.week16Uptime, checkpoint.uptime);
  assert.equal(state.week16FeatureVelocity, checkpoint.featureVelocity);
  assert.equal(state.availableHours + state.preDeploymentHours + state.outageHours, 52 * 40);
  assert.deepEqual(state, model.measures());
  assert.equal(studyValue(entry, -1, "warningCoverage"), null);
  assert.equal(studyValue(entry, -1, "deployedUptime"), null);
  assert.equal(studyValue(entry, -1, "score"), -1);
  const pair = [{ arm: "one", seed: 7, state }, { arm: "two", seed: 7, state }];
  assert.equal(gradeStrategies(pair.slice(1), ["one", "two"], [7]), null);
  assert.equal(gradeStrategies([pair[0], pair[0]], ["one", "two"], [7]), null);
  for (const metric of ["uptime", "featureVelocity"]) {
    const missing = { ...pair[1], state: { ...state, [metric]: -1 } };
    assert.equal(gradeStrategies([pair[0], missing], ["one", "two"], [7]), null);
  }
  assert.equal(gradeStrategies(pair, ["one", "two"], [7]).dominance, 0);
  const faster = { ...state, score: state.score + 1, uptime: state.uptime - .01, featureVelocity: state.featureVelocity + .1 };
  assert.equal(gradeStrategies([pair[0], { ...pair[1], state: faster }], ["one", "two"], [7]).dominance, 0);
});
