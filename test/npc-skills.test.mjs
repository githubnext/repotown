import assert from "node:assert/strict";
import { before, test } from "node:test";
import RepoTown from "../src/engine/index.js";
import { index, QUANTUM } from "../src/engine/playbooks/decision.js";
import { contracts, priors, project, validatePrior } from "../src/engine/playbooks/skill-priors.js";
import { loadSkills } from "../src/engine/playbooks/skills.js";
import { digest } from "../scripts/policy/data.mjs";
import { demonstrations, fitSkills, perturb, qualifySkills } from "../scripts/policy/skills.mjs";
import { replayLog, scenario, simulate } from "../scripts/policy/simulator.mjs";

const horizons = [96];
const town = i => scenario(`option-${i}`, "mixed", 6, i);
const names = ["oldest", "mentor", "release", "responsibility"];
let frozen, policies, runs;
before(async () => {
  runs = [0, 1].map(i => simulate(town(i), { horizons, skillSignals: true }).run);
  policies = fitSkills(demonstrations("study", runs), priors.filter(p => names.includes(p.id)));
  frozen = await qualifySkills(policies, [town(2), town(3)], horizons);
});

test("declarative projections reject privileged inputs, missing context, contradictions and unsupported ranges", () => {
  const offer = runs[0].decisions.flatMap(d => d.offers).find(o => o.action === "review");
  for (const p of priors) {
    const policy = { prior: p, model: { gain: 1, offset: 0 } };
    const o = { ...offer, action: p.requires[0], features: [...offer.features],
      signals: { ...offer.signals, pressure: .5, agentTrust: .7 } };
    o.features[index.sessionLimit] = 1;
    assert.deepEqual(perturb(policy, o), p.irrelevant);
  }
  const oldest = priors.find(p => p.id === "oldest");
  assert.throws(() => validatePrior({ ...oldest, terms: [{ ...oldest.terms[0], name: "bugs" }] }), /projection/);
  assert.throws(() => validatePrior({ ...oldest, irrelevant: ["ageHours"] }), /invariance/);
  assert.throws(() => validatePrior({ ...oldest, script: "untrusted" }), /not supported/);
  assert.equal(project(oldest, { ...offer, action: "delegate" }).rejected, "capability");
  const features = [...offer.features];
  features[index.ageHours] = 337;
  assert.equal(project(oldest, { ...offer, features }).rejected, "range:ageHours");
  const capacity = priors.find(p => p.id === "capacity");
  features[index.sessionLimit] = 0;
  assert.equal(project(capacity, { ...offer, features, action: "delegate" }).rejected, "denominator:sessionLimit");
});

test("qualification requires separate trajectories and binds the policy, prior, and evidence by content", async () => {
  await assert.rejects(qualifySkills(policies, [town(0)], horizons), /leakage/);
  const copy = structuredClone(frozen.library);
  const v = copy.variants.find(v => v.policy.prior);
  v.policy.model.gain = .4;
  await assert.rejects(loadSkills(copy, frozen.address), /Incompatible/);
  await assert.rejects(loadSkills(copy, digest(copy)), /provenance/);
  assert.ok(Object.isFrozen(frozen.library.variants[0].policy.model));
});

test("a shared library binds actual offers and switches prior with the actor's own preferences", () => {
  const d = runs.flatMap(r => r.decisions).find(d => d.offers.some(o => o.action === "review"));
  const review = d.offers.find(o => o.action === "review");
  const make = (target, age, relationship) => {
    const features = [...review.features];
    features[index.ageHours] = age;
    features[index.relationship] = relationship;
    features[index.skill] = 80;
    return { ...review, features, numerator: 1, expectedMinutes100: 1, target, seat: `pull:${target}` };
  };
  const offers = [make("old", 48, 4), make("new", 6, 0)];
  for (const [owner, preferred, target] of [["one", "oldest", "old"], ["one", "mentor", "new"], ["two", "oldest", "old"]]) {
    const runtime = frozen.controller({ town: names, residents: { [owner]: { preferences: { [preferred]: 1 } } } });
    const result = runtime.rank({ owner, time: 100, offers });
    const event = runtime.commit(result, result.selected);
    assert.equal(event.target, target);
    assert.equal(event.variant, preferred);
    assert.ok(event.applied.every(n => Math.abs(n) <= 8 * QUANTUM));
    assert.equal(runtime.inspect(owner).active.length, 1);
    runtime.event("completed", { ...event, time: 101, result: "Approved" });
    assert.equal(runtime.inspect(owner).experience[preferred], 1);
  }
  const unavailable = frozen.controller({ organization: [], town: names });
  const fallback = unavailable.rank({ owner: "one", time: 0, offers });
  assert.deepEqual(fallback.applied, [0, 0]);
  assert.equal(unavailable.commit(fallback, 0).phase, "fallback");
});

test("a failed repair is partial progress, not a pass; replan, resume, hand off, cancel, and expire", () => {
  const rows = runs.flatMap(r => r.decisions).flatMap(d => d.offers);
  const runtime = frozen.controller({ town: names });
  function claim(action, owner, target, time) {
    const offer = structuredClone(rows.find(o => o.action === action));
    offer.target = target;
    offer.features[index.ageHours] = 12;
    offer.features[index.urgency] = 2;
    return runtime.commit(runtime.rank({ owner, time, offers: [offer] }), 0);
  }
  const c = claim("repair", "ada", "bug", 1);
  runtime.event("completed", { ...c, time: 2, publishedHead: "h2", result: "Submitted repair" });
  runtime.event("checks", { target: "bug", head: "h2", time: 3, checks: "failure" });
  assert.equal(runtime.inspect("ada").last.phase, "replan");
  const other = claim("review", "ada", "other", 4);
  assert.equal(runtime.inspect("ada").active[0].phase, "suspended");
  runtime.event("cancelled", { ...other, result: "Target replaced", time: 5 });
  assert.equal(runtime.inspect("ada").last.phase, "cancelled");
  const retry = claim("repair", "ada", "bug", 6);
  assert.equal(retry.phase, "resumed");
  assert.equal(retry.steps, 2);
  runtime.event("completed", { ...retry, time: 7, publishedHead: "h3", result: "Submitted repair" });
  runtime.event("checks", { target: "bug", head: "h3", time: 8, checks: "success" });
  assert.equal(runtime.inspect("ada").last.phase, "success");
  assert.equal(runtime.inspect("ada").last.interrupted, true);
  assert.deepEqual(runtime.inspect("ada").last.values, retry.choices[0].selected.values);
  const review = claim("review", "bea", "bug", 9);
  assert.equal(review.handoff.from, "ada");
  const superseded = claim("repair", "ada", "stale", 10);
  runtime.event("completed", { ...superseded, time: 11, publishedHead: "original" });
  runtime.event("checks", { target: "stale", head: "replacement", time: 12, checks: "success" });
  assert.equal(runtime.inspect("ada").last.reason, "superseded head");
  runtime.advance(9 + contracts.review.timeout);
  assert.equal(runtime.inspect("bea").last.phase, "timeout");
  assert.equal(runtime.inspect("bea").active.length, 0);
});

test("closed loop uses only enabled eligible actions; deterministic replay includes skill decisions and settlements", () => {
  const input = town(8);
  const skills = frozen.controller({ town: names });
  const first = simulate(input, { horizons, skills });
  assert.deepEqual(first.violations, []);
  assert.ok(first.events.some(e => e.type === "playbook:claimed" && e.skill?.variant));
  assert.ok(skills.trace().some(e => e.phase === "success"));
  const copy = frozen.controller({ town: names });
  const replay = simulate(input, { horizons, skills: copy, replay: replayLog(first.run) });
  assert.equal(replay.state, first.state);
  assert.deepEqual(copy.trace(), skills.trace());
  const baseline = simulate(input, { horizons });
  assert.ok(baseline.events.every(e => !("skill" in e)));
  assert.ok(baseline.run.decisions.every(d => d.offers.every(o => !("signals" in o))));
  assert.equal(simulate(input, { horizons, skillSignals: true }).state, baseline.state);
  assert.throws(() => RepoTown.createWorld(input.data, input.game, { experimentalSkills: skills, history: true }), /synthetic/);
});

test("observation-only history and model consumptions segment work without manufacturing counterfactual labels", () => {
  const day = n => `2026-01-0${n}T00:00:00Z`;
  const history = demonstrations("history", { start: day(1), development: day(3), split: day(5), asOf: day(7),
    streams: ["pull", "review", "merge", "close"], events: [
      { id: "a", at: day(1), verb: "pull", item: "p" },
      ...[2, 6].map(n => ({ id: `${n}`, at: day(n), verb: "review", item: "p", actor: "ada", actorKind: "human", state: "APPROVED" })),
    ] });
  assert.equal(history[0].rows.length, 1);
  assert.deepEqual(fitSkills(history), []);
  const model = { actorId: "dev", entityId: "p", at: 42, action: "review" };
  assert.equal(demonstrations("model", [model, { ...model, goal: "mentor" }, { ...model, action: "repair" }]).length, 3);
});
