import assert from "node:assert/strict";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import RepoTown from "../public/engine/city.js";
import manifest from "../src/engine/growing-organization.json" with { type: "json" };
import { challengeRegistry, challenges, difficulty } from "../public/difficulty.js";
import { decide, directorConfig, estimate, initialPace, preference } from "../public/gameplay-director.js";
import { startGrowing } from "../public/growing.js";
import { startRound } from "../public/orchestrator.js";
import { createLevels, levels, playLevel } from "../public/levels.js";
import { balanceConfig } from "../public/cracktro/studies/balance-town.js";
import { directorTown, startDirectorPolicy } from "../public/cracktro/studies/director-town.js";
import { resolveStudy } from "../public/studies.js";
import { runTrials } from "../scripts/study.mjs";
import { analyzeDirector, replayDirector } from "../scripts/adaptive-director.mjs";

const campaign = levels.find(l => l.id === "growing-organization");

function town(mode = "adaptive", seed = 101, pacing = {}) {
  const { data, game } = directorTown(seed);
  const world = RepoTown.createWorld(data, game);
  const round = startGrowing(world, { ...campaign.challenge.config, mode, pacing });
  const until = frame => {
    while (world.frame < frame) world.step();
    assert.deepEqual(world.errors, []);
  };
  return { world, round, until };
}

test("composed difficulty supports explicit zeros and rejects unknown, ambiguous and unsafe profiles", () => {
  const profiles = { basic: { demand: 2 }, team: { extends: ["basic"], coordination: 2 },
    burst: { extends: ["team","basic"], demand: 3 } };
  const result = difficulty(profiles, "burst", { coordination: 0 });
  assert.equal(result.demand, 3);
  assert.equal(result.coordination, 0);
  for (const bad of [{ demand: -1 }, { trust: 4 }, { novelty: 0.5 }, { flakePercent: 20 }])
    assert.throws(() => difficulty(profiles, "burst", bad));
  assert.throws(() => difficulty({ a: { extends: ["a"] } }, "a"), /cyclic/);
  const invalid = structuredClone(manifest);
  invalid.challenges[0].next.push("invented");
  assert.throws(() => challengeRegistry(invalid), /follow-up/);
  assert.throws(() => directorConfig({ high: 0.1 }), /thresholds/);
  assert.throws(() => preference("custom", 120), /target/);
});

function baseline(mode) {
  const { data, game } = directorTown(101);
  const world = RepoTown.createWorld(data, game);
  const round = mode === "original" ? startRound(world, balanceConfig) : startGrowing(world, { ...balanceConfig, mode });
  world.editIssue("welcome", { labels: ["documentation"] }, "You");
  world.approve("guide-fix", "You");
  world.merge("guide-fix", "You");
  while (world.frame < 30) world.step();
  for (const [id, people] of [["review", ["pip","patch"]], ["repair", ["beacon","howl"]]])
    world.playbooks.enable(RepoTown.playbooks.find(b => b.id === `town.${id}`), people);
  world.addActions(null, { by: "You" });
  world.addWorkflow({ on: "issues", outputs: ["add-labels","add-comment"] });
  while (world.frame < 8400) world.step();
  assert.deepEqual(world.errors, []);
  round.end();
  const snapshot = round.snapshot();
  if (mode === "shadow") assert.ok("director" in snapshot && snapshot.director.decisions.some(d => d.selected));
  return { world: world.snapshot(), board: world.playbooks.save(), economy: world.economy(), org: round.organization.snapshot() };
}

test("fixed, off, shadow and advisory are observationally identical to the original scripted arrivals", () => {
  const original = baseline("original");
  for (const mode of ["fixed","off","shadow","advisory","adaptive"]) assert.deepEqual(baseline(mode), original);
});

test("only a playable, local simulation may run the adaptive campaign", () => {
  const { data, game } = directorTown(101);
  for (const options of [{ live: true }, { replay: true }, { history: true }, { replicated: true }]) {
    const world = RepoTown.createWorld(data, game, options);
    assert.throws(() => startGrowing(world, { ...balanceConfig, mode: "adaptive" }), /synthetic/);
  }
  for (const change of [{ arrivals: [1] }, { mode: "unlocked" }, { replyDay: 1 }]) {
    const invalid = structuredClone(campaign);
    Object.assign(invalid.challenge.config, change);
    assert.throws(() => createLevels([invalid], { localStorage: { getItem: () => null, setItem() {} } }), /Growing Organization|replyDay/);
  }
});

test("specialists can expand into verified CI, contributor coordination or audited hands-off service", () => {
  for (const [skill, target] of [["ci-cd", "ci"], ["delegation", "influx"], ["agent-governance", "autonomous"]]) {
    const { world, round, until } = town();
    round.mentor(`difficulty expert ${skill}`);
    world.editIssue("welcome", { labels: ["documentation"] }, "You");
    world.approve("guide-fix", "You");
    world.merge("guide-fix", "You");
    until(1);
    const team = ["pip","patch","beacon","howl"];
    world.playbooks.enable(RepoTown.playbooks.find(b => b.id === "town.review"), target === "autonomous" ? team.slice(0,2) : team);
    world.playbooks.enable(RepoTown.playbooks.find(b => b.id === "town.repair"), team.slice(2));
    world.addActions(null, { by: "You" });
    world.addWorkflow({ on: "issues", outputs: ["add-labels","add-comment"] });
    round.mentor("runner");
    round.mentor("runner");
    for (let day = 2; day <= 14; day++) {
      until((day - 1) * 600);
      const { offer, contracts } = round.snapshot().director;
      if (contracts.some(c => c.day === day)) round.mentor("audit");
      if (!offer) continue;
      if (offer !== target) round.mentor("contracts request");
      round.mentor(round.snapshot().director.offer === target ? "contracts accept" : "contracts decline");
    }
    until(8400);
    round.end();
    const trace = round.snapshot().director;
    replayDirector(trace);
    assert.ok(trace.contracts.some(c => c.id === target && c.status === "won"), target);
    assert.ok(trace.contracts.every(c => c.day < 6 || c.reply));
  }
});

test("consent is one-shot and deferred; changing modes cancels unpublished work, not accepted deliveries", () => {
  for (const response of ["decline","postpone","accept","cancel"]) {
    const { world, round, until } = town();
    until(600);
    assert.match(round.mentor("contracts"), /overwhelmed maintainer/);
    round.mentor(`contracts ${response === "cancel" ? "accept" : response}`);
    if (response === "cancel") round.mentor("director off");
    if (response === "postpone") assert.match(round.mentor("contracts request"), /Wait/);
    until(1199);
    assert.equal(world.model.byId.has("offer-3-0"), false);
    until(1200);
    assert.equal(world.model.byId.has("offer-3-0"), response === "accept");
    round.mentor("director off");
    until(4200);
    const trace = round.snapshot().director;
    if (response === "accept") {
      assert.equal(trace.contracts[0].status, "missed");
      assert.equal(trace.decisions[1].receipt.status, "published");
      assert.equal(world.model.byId.get("proposal-3-0").state, "open");
    } else assert.equal(trace.contracts.length, 0);
  }
  const { round, until } = town("adaptive", 101, { low: 0.1, high: 0.35 });
  until(600);
  round.mentor("contracts accept");
  until(1200);
  assert.equal(round.snapshot().director.decisions[1].receipt.status, "withheld");
  assert.equal(round.organization.counts().arrived, 4);
});

test("campaign observes a tested handoff, pays for the actual batch once and can be won without contracts", () => {
  for (const fixed of [true, false]) {
    const [level] = createLevels(levels.filter(l => l.id === "growing-organization"), {
      localStorage: { getItem: () => null, setItem() {} },
    });
    const world = RepoTown.createWorld(level.config.data, level.config.game);
    const mission = playLevel(level, world, () => {});
    if (fixed) {
      mission.mentor("director fixed");
      assert.match(mission.mentor("director adaptive"), /locked/);
    }
    world.editIssue("welcome", { labels: ["documentation"] }, "You");
    world.approve("guide-fix", "You");
    world.merge("guide-fix", "You");
    world.step();
    world.playbooks.enable(RepoTown.playbooks.find(b => b.id === "town.review"), ["pip","patch"]);
    world.playbooks.enable(RepoTown.playbooks.find(b => b.id === "town.repair"), ["beacon","howl"]);
    world.addActions(null, { by: "You" });
    world.addWorkflow({ on: "issues", outputs: ["add-labels","add-comment"] });
    while (world.frame < 8400) {
      world.step();
      if (world.frame === 600 && !fixed) mission.mentor("contracts accept");
      if (world.frame === 4200) mission.mentor("audit");
    }
    assert.deepEqual(world.errors, []);
    const { director, organization, result } = mission.snapshot();
    assert.equal(result.met, true);
    assert.equal(director.contracts.length, fixed ? 0 : 1);
    if (!fixed) assert.equal(director.contracts[0].status, "won");
    assert.equal(result.score, organization.qualified + (fixed ? 0 : 2));
    const frozen = mission.snapshot();
    mission.mentor("contracts accept");
    assert.deepEqual(mission.snapshot(), frozen);
  }
});

test("feedback crush: bounded adjustments, pressure hysteresis, transparent gates and deterministic replay", () => {
  const { round } = town();
  const { input } = round.snapshot().director.decisions[0];
  const config = directorConfig({ rate: 0.04, dwell: 2, recoveryDays: 3 });
  let pace = initialPace();
  const visited = new Set();
  for (let day = 1; day <= 360; day++) {
    const high = [6,7,8].includes(day % 18), medium = [5,10].includes(day % 18);
    const sample = { ...input, pace, day, horizon: 365, obligations: high ? 12 : medium ? 7 : 0,
      bottlenecks: { ...input.bottlenecks, reviews: high ? 6 : 1, red: high ? 3 : 0 } };
    const d = decide(sample, config);
    assert.deepEqual(decide(JSON.parse(JSON.stringify(d.input)), d.config), d);
    assert.ok(Math.abs(d.pace.target - pace.target) <= config.rate + 1e-8);
    if (pace.phase !== d.pace.phase) assert.ok(day - pace.since >= (pace.phase === "recovery" ? 3 : 2));
    if (high || ["peak","recovery","reflection","discovery"].includes(d.pace.phase)) assert.equal(d.selected, null);
    assert.ok(d.candidates.every(c => c.id === d.selected || c.rejection));
    visited.add(d.pace.phase);
    pace = d.pace;
  }
  assert.ok(visited.has("peak") && visited.has("recovery") && visited.has("reflection"));
  const ready = { ...input, day: 2, completed: 3, delegated: 1, qualified: 1, automated: 2, debt: 5 };
  const selected = decide(ready, directorConfig(), challenges, t => t.novelty);
  assert.ok(selected.selected);
  for (const extra of [{ contracts: [{ day: 1, id: "review", status: "won" }] },
    { contracts: Array(4).fill({ day: 0, id: "review", status: "won" }) }, { capabilities: [] }])
    assert.equal(decide({ ...ready, ...extra }).selected, null);
});

test("recovery uses current stalls and candidate readiness uses its own observed skill", () => {
  const { round } = town();
  const { input } = round.snapshot().director.decisions[0];
  const base = { ...input, day: 5, horizon: 30, completed: 3, delegated: 1, qualified: 1, automated: 2,
    obligations: 0, lastOutcome: null, stalledDays: 1,
    bottlenecks: { ...input.bottlenecks, red: 0, reviews: 0, runners: 0, stalled: 0 },
    pace: { phase: "recovery", since: 2, target: 0.1 } };
  assert.ok(estimate(base).recovery < directorConfig().low);
  assert.equal(decide(base).pace.phase, "reflection");
  const stalled = { ...base, bottlenecks: { ...base.bottlenecks, stalled: 1 } };
  assert.equal(estimate(stalled).recovery, 1);
  assert.equal(decide(stalled).pace.phase, "recovery");
  const open = { ...base, pace: { phase: "preparation", since: 1, target: 0.5 } };
  const before = decide(open);
  const candidate = before.candidates.find(c => !c.rejection);
  assert.ok(candidate);
  const skill = challenges.find(c => c.id === candidate.id).skill;
  const after = decide({ ...open, skills: { ...open.skills, [skill]: { ...open.skills[skill], strength: 1, confidence: 1 } } });
  const changed = after.candidates.find(c => c.id === candidate.id);
  assert.notEqual(changed.terms.readiness, candidate.terms.readiness);
  for (const other of before.candidates.filter(c => c.terms && challenges.find(item => item.id === c.id).skill !== skill))
    assert.equal(after.candidates.find(c => c.id === other.id).terms.readiness, other.terms.readiness);
});

test("organization distinguishes a current factory stall from past stall days", () => {
  const { world, round } = town();
  const economy = world.economy;
  let current = true;
  world.economy = () => ({ ...economy(), stalledDays: 1, factories: { example: { stalled: current } } });
  assert.equal(round.organization.snapshot().bottlenecks.stalled, 1);
  current = false;
  const snapshot = round.organization.snapshot();
  assert.equal(snapshot.stalledDays, 1);
  assert.equal(snapshot.bottlenecks.stalled, 0);
});

test("frozen decisions retain historical stall and readiness semantics", () => {
  const { round } = town();
  const { input } = round.snapshot().director.decisions[0];
  const queues = { ...input.bottlenecks };
  delete queues.stalled;
  const old = { ...input, day: 5, horizon: 30, completed: 3, delegated: 1, qualified: 1, automated: 2,
    pace: { phase: "preparation", since: 1, target: 0.5 }, bottlenecks: { ...queues, stalledDays: 0 } };
  const decision = decide(old);
  const row = decision.candidates.find(c => c.terms);
  assert.ok(row);
  const candidate = challenges.find(c => c.id === row.id);
  assert.equal(row.terms.alignment, 1 - Math.abs(candidate.mastery - old.skills[candidate.skill].strength));
  assert.equal(row.terms.readiness, Math.max(0, Math.min(1, 1 - Math.abs(candidate.load - decision.estimates.capacity) -
    (candidate.vector.coordination + candidate.vector.concurrency) * decision.estimates.signals.unavailable / 6)));
  assert.equal(estimate({ ...old, bottlenecks: { ...old.bottlenecks, stalledDays: 1 } }).recovery, 1);
});

test("paired workers retain complete policy inputs, separate learners and reject unmatched panels", async () => {
  const { design, url } = await resolveStudy({ id: "director-test", template: "adaptive-director",
    seeds: [101,102], arms: ["Fixed","Adaptive","No learning"] });
  const rows = await runTrials(design, url, 3);
  assert.deepEqual(rows, await runTrials(design, url, 1));
  const result = analyzeDirector(rows, design);
  assert.ok(result["No learning"].results.competence.delta < 0);
  const { evidence } = result.Adaptive;
  assert.equal(evidence.stallSamples, design.seeds.length * design.steps);
  assert.equal(result.Fixed.evidence.stallSamples, 0);
  assert.ok(evidence.unobserved > 0 && evidence.unobserved <= evidence.offers);
  assert.equal(Object.values(evidence.topics).reduce((a, b) => a + b), evidence.offers);
  const solo = analyzeDirector(rows.slice(2,4), { ...design, arms: { Adaptive: design.arms.Adaptive } });
  assert.equal(solo.Adaptive.results.qualified.delta, null);
  const trace = JSON.parse(gunzipSync(Buffer.from(rows[2].state.traceGzip, "base64")).toString());
  for (const { receipt, ...decision } of trace.decisions) {
    assert.deepEqual(decide(decision.input, decision.config), decision);
    if (decision.selected) assert.ok(receipt);
  }
  trace.events = trace.events.filter(e => e.kind !== "accept");
  assert.throws(() => replayDirector(trace), /consent/);
  assert.throws(() => analyzeDirector(rows.slice(1), design), /Missing/);
  assert.throws(() => analyzeDirector([...rows, rows[0]], design), /Duplicate/);
  rows[2].state.workload = "unmatched";
  assert.throws(() => analyzeDirector(rows, design), /Unmatched/);
});

test("maintenance contracts target existing debt and leave repayment to the merge", () => {
  const { data, game } = directorTown(101);
  const world = RepoTown.createWorld(data, game);
  const { round } = startDirectorPolicy(world, { policy: "adaptive" });
  while (world.frame < 2400) world.step();
  const proposal = world.model.byId.get("proposal-5-0");
  assert.equal(proposal.work.strategy, "refactor");
  assert.ok(proposal.debtMetrics.principal > 0);
  assert.equal(world.model.debt.repaid, 0);
  while (world.frame < 8400) world.step();
  assert.deepEqual(world.errors, []);
  assert.ok(world.model.debt.repaid > 0);
  assert.equal(round.snapshot().director.contracts[0].status, "won");
});
