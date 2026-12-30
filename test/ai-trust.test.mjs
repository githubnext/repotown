import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import town from "../public/engine/city.js";
import { saveOf } from "../src/engine/picker.js";
import { aiTerms, createTrust, learn, belief, trustSettings } from "../src/engine/playbooks/ai-trust.js";
import { adoption, reliance } from "../src/engine/playbooks/ai-metrics.js";
import { DAY } from "../src/engine/playbooks/settings.js";
import { study } from "../scripts/study.mjs";
import { matched } from "../scripts/ai-trust-study.mjs";
import { advanceTrust, aiTrustTown } from "../public/cracktro/studies/ai-trust-town.js";
import { checkMachine } from "../skills/repotown/scripts/statebyte.mjs";
import contract from "../spec/AITrust.sb.json" with { type: "json" };

const prior = { preset: "professional", initialDistrust: .9, initialTrust: .9, usefulness: 1 };
const report = { agent: "copilot", task: "api", work: "regression", revision: 1, outcome: "benchmarkFail",
  attribution: 1, severity: 1, credibility: 1 };
const event = { ...report, observer: "d", direct: true, at: 10 };

test("independent-performance confidence changes delegation preference separately from agent trust", () => {
  const config = trustSettings({});
  const person = createTrust(config, "ada", 1);
  const lowConfidence = aiTerms(person, config, "api", 0, 1, 1, false, false, 0.2);
  const highConfidence = aiTerms(person, config, "api", 0, 1, 1, false, false, 0.8);

  assert.ok(lowConfidence.independentConfidence > highConfidence.independentConfidence);
  assert.equal(lowConfidence.trust, highConfidence.trust);
  assert.equal(lowConfidence.distrust, highConfidence.distrust);
});

test("bounded, asymmetric learning is local, deduplicated and based on elapsed time", () => {
  const config = trustSettings({ disposition: prior, spread: 0, halfLifeDays: 1 });
  const person = createTrust(config, "d", 1);
  const read = (now, task = "api") => belief(person, config, "copilot", task, now);
  assert.equal(learn(person, config, event, 9), false);
  assert.equal(learn(person, config, { ...event, observer: "b" }, 10), false);
  assert.equal(person.beliefs.length, 0);
  assert.equal(learn(person, config, event, 10), true);
  assert.equal(learn(person, config, { ...event, at: 20, direct: false }, 20), false);
  const failed = read(10);
  assert.ok(failed.trust < .9 && failed.distrust > .9);
  assert.ok(failed.verification > person.disposition.verification);
  assert.equal(failed.reliability, 1 / 3);
  assert.equal(read(20, "test").trust, .9);
  const tomorrow = read(10 + DAY);
  for (let t = 11; t < DAY; t += 31) read(t);
  assert.deepEqual(read(10 + DAY), tomorrow);
  assert.equal(tomorrow.trust, .9 + (failed.trust - .9) / 2);
  for (let i = 0; i < 200; i++) {
    learn(person, config, { ...event, work: String(i), outcome: i < 100 ? "benchmarkFail" : "benchmarkPass", at: 11 + i }, 11 + i);
    const { trust, distrust } = read(11 + i);
    assert.ok(trust >= 0 && trust <= 1 && distrust >= 0 && distrust <= 1);
  }
  assert.ok(read(211).trust > failed.trust);
  assert.equal(person.history.failures, 101);
});

test("zero rates freeze expectations, not objective evidence; transfer stops at related domains", () => {
  const config = trustSettings({ disposition: prior, spread: 0,
    rates: { alphaSuccess: 0, alphaFailure: 0, betaFailure: 0, betaRecovery: 0 } });
  const person = createTrust(config, "d", 1);
  learn(person, config, event, 10);
  const [b] = person.beliefs;
  assert.deepEqual([b.trust, b.distrust, b.reliability], [.9, .9, 1 / 3]);
  const transfer = trustSettings({ disposition: prior, spread: 0, transfer: .5 });
  learn(person, transfer, { ...event, work: "second" }, 10);
  assert.deepEqual(person.beliefs.map(b => b.task), ["api", "db"]);
  assert.ok(person.beliefs[0].trust < person.beliefs[1].trust && person.beliefs[1].trust < .9);
  assert.equal(person.beliefs[1].reliability, .5);
  assert.throws(() => trustSettings({ rates: { betaRecovery: -1 } }), /rates/);
  assert.throws(() => trustSettings({ disposition: { initialTrust: NaN } }), /initialTrust/);
});

const tick = (world, n) => { for (let i = 0; i < n; i++) world.step(); };
function fixture({ detection = 300, density = 100, ai = {}, simulation = {}, review = true, reviewers = ["r"], sessionLimit = 1 } = {}) {
  const coverage = Object.fromEntries(["perf", "security", "correctness", "ux", "config"].map(k => [k, { reach: 0, assertion: 0 }]));
  const w = town.createWorld({ name: "demo/trust", host: false,
    people: ["d", ...reviewers].map(id => ({ id, avatar: "mona", script: "idle" })), issues: [{ id: "i" }], runs: [{ id: "ci", status: "success" }] },
  { seed: 7, step: .25, quality: { copilot: { mean: 5, spread: 0 } }, simulation: {
    developers: { d: { sessionLimit } }, coverage, repair: { defectDensity: density, thoroughness: detection, blockingPercent: 100 },
    aiTrust: { disposition: prior, spread: 0, verificationMinutes: 60, ...ai },
    flakePercent: 0, meetings: [], requiredReviewers: 0, agentReviewRoute: "none", ...simulation } });
  for (const name of review ? ["review", "delegate", "code"] : ["delegate", "code"]) {
    w.playbooks.enable(town.playbooks.find(b => b.id === `town.${name}`),
      name === "review" ? reviewers : [{ id: "d", priority: name === "delegate" ? 30 : 7 }]);
  }
  return w;
}

test("a distrustful sponsor chooses paid review; undiscovered defects never change the decision or teach failure", () => {
  const found = fixture(), missed = fixture({ detection: 0 }), clean = fixture({ detection: 0, density: 0 });
  for (const w of [found, missed, clean]) tick(w, 160);
  const [a, b, c] = [found, missed, clean].map(w => w.playbooks.aiTrust());
  assert.deepEqual(a.residents[0].decisions, b.residents[0].decisions);
  assert.deepEqual(b.residents[0], c.residents[0]);
  const sponsor = a.residents[0];
  assert.equal(sponsor.decisions[0].selected.reviews, 1);
  assert.deepEqual(sponsor.decisions[0].offers.map(o => o.action).sort(), ["code", "delegate", "delegate"]);
  assert.equal(sponsor.verified, 1);
  assert.ok(sponsor.trust < .9 && sponsor.distrust > .9 && sponsor.history.failures > 0);
  assert.ok(a.economy.verificationPayroll > 0 && found.playbooks.snapshot().stats.reviewSeconds > 0);
  assert.equal(found.playbooks.snapshot().stats.merges, 0);
  assert.equal(a.reliance.rejectedIncorrect, 1);
  assert.equal(b.reliance.acceptedIncorrect, 1);
  assert.equal(c.reliance.acceptedCorrect, 1);
  assert.equal(b.reliance.relativeAI, null);
  assert.ok(b.economy.debt > c.economy.debt);
});

test("requesting a second independent vote preserves the mixed route's bot comment", () => {
  const world = fixture({ reviewers: ["r", "s"], density: 0, ai: { weights: { reviewCost: 0 } },
    simulation: { agentReviewRoute: "mixed", botDelayMinutes: 1 } });
  tick(world, 240);
  assert.equal(world.playbooks.aiTrust().residents[0].decisions[0].selected.reviews, 2);
  const { stats } = world.playbooks.snapshot();
  assert.equal(stats.reviews, 2);
  assert.equal(stats.botPosts, 1);
  assert.equal(stats.merges, 1);
});

test("ineligible delegations are not opportunities; missing review capacity cannot waive protection", () => {
  for (const options of [{ sessionLimit: 0 }, { ai: { domains: ["test"] } }, { ai: { draftOnly: true } }]) {
    const w = fixture(options);
    tick(w, 2);
    assert.equal(w.playbooks.aiTrust().residents[0].opportunities, 0);
  }
  for (const review of [false, true]) {
    const w = fixture({ review, simulation: { weeklyCoins: 0, requiredReviewers: 1 } });
    tick(w, 160);
    const { stats, payroll } = w.playbooks.snapshot();
    assert.equal(stats.merges + stats.reviews + payroll.paid, 0);
    assert.equal(w.playbooks.aiTrust().residents[0].verified, 0);
    assert.equal(w.playbooks.aiTrust().reliance.missing, 1);
  }
});

test("explicit reports wake a board once; previews, save/restore and repeated peer reports cannot amplify them", () => {
  const e = { ...report, observers: ["d"], hour: 1 };
  const w = fixture({ ai: { model: "M4", sharing: 1, observations: [e, e], mandatoryDays: 1 },
    simulation: { developers: { d: { team: "red", communicationPercent: 100 }, r: { team: "red" } } } });
  tick(w, 3);
  assert.equal(w.playbooks.aiTrust().residents[0].events.length, 0);
  const before = w.playbooks.save();
  w.playbooks.preview(town.playbooks.find(b => b.id === "town.code"), ["d"]);
  assert.deepEqual(w.playbooks.save(), before);
  tick(w, 1);
  const s = w.playbooks.aiTrust();
  assert.deepEqual(s.residents.map(p => p.events.map(e => e.direct)), [[true], [false]]);
  assert.ok(s.residents[0].trust < s.residents[1].trust);
  assert.equal(s.residents[0].voluntary, 0);
  assert.equal(s.residents[0].mandatory, 1);
  const saved = JSON.parse(JSON.stringify(saveOf(w)));
  const restored = town.createWorld(saved.data, w.game, { lots: saved.lots, playbookState: saved.playbooks });
  for (const world of [w, restored]) tick(world, 160);
  assert.deepEqual(JSON.parse(JSON.stringify(w.playbooks.aiTrust())), JSON.parse(JSON.stringify(restored.playbooks.aiTrust())));
});

test("a developer can become a repeat user while losing trust after a visible rollback", () => {
  const config = { policy: "guarded", minutes: 15, failure: true };
  const { data, game, playbooks } = aiTrustTown(7, config);
  const world = town.createWorld(data, game);
  for (const { manifest, developers } of playbooks)
    world.playbooks.enable(town.playbooks.find(b => b.id === manifest), developers);
  const next = day => {
    advanceTrust(town, world, 7, config, day);
    return world.playbooks.aiTrust().residents.find(p => p.id === "ada");
  };
  const before = next(0), after = next(1);
  assert.equal(before.repeated, false);
  assert.ok(after.repeated && after.voluntary > before.voluntary);
  assert.ok(after.trust < before.trust && after.distrust > before.distrust);
  const incident = after.events.find(e => e.outcome === "incident");
  assert.ok(incident.direct && incident.at <= after.decisions.at(-1).at);
  assert.equal(after.decisions.at(-1).selected.action, "delegate");
});

test("adoption is reversible and censored; conditional reliance requires opposing first judgments", () => {
  const choices = ["delegate", "code", "code", "code", "delegate"].map((action, i) => ({ action, at: i * DAY, eligible: true }));
  assert.equal(adoption(choices.slice(0, 4), 0, 3 * DAY, null).discontinued, true);
  const result = adoption(choices, 0, 4 * DAY, DAY);
  assert.deepEqual([result.readoptions, result.recoverySeconds, result.retention[7]], [1, 3 * DAY, null]);
  const cells = reliance([{ accepted: true, correct: true, initialCorrect: false, conflict: true },
    { accepted: false, correct: true }, { accepted: false, correct: false }, { accepted: true, correct: false },
    { accepted: true, correct: null }, { accepted: null }]);
  assert.deepEqual([cells.relativeAI, cells.relativeSelf, cells.overreliance, cells.underreliance, cells.unknown, cells.missing], [1, null, .5, .5, 1, 1]);
});

test("StateByte blocks unauthorized, hidden and double learning paths", () => {
  const { witnesses } = checkMachine(contract);
  assert.ok(witnesses.some(w => w.goal.used));
  const bypass = { ...contract, transitions: [...contract.transitions, { from: "held", on: "peek", to: "learned", set: { used: true } }] };
  assert.throws(() => checkMachine(bypass), /Forbidden/);
});

test("AI study is identical across worker counts and rejects missing or repeated observations", async () => {
  const recipe = fileURLToPath(new URL("../public/cracktro/studies/ai-trust.json", import.meta.url));
  const rows = await study(recipe, 2);
  assert.deepEqual(rows, await study(recipe, 1));
  const trial = { arm: "low", seed: 7, position: { step: 10 }, config: { policy: "low" }, state: rows[0].state };
  assert.throws(() => matched([trial, trial], [7], ["low"]), /Duplicate/);
  assert.throws(() => matched([], [7], ["low"]), /Missing/);
});
