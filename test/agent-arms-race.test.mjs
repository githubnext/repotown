import assert from "node:assert/strict";
import { test } from "node:test";
import { agentArmsRace, racePolicy } from "../src/engine/ecosystem/agent-arms-race.js";
import { traceProvenance } from "../src/engine/provenance.js";
import { resolveStudy } from "../public/studies.js";
import recipe from "../public/cracktro/studies/agent-arms-race.json" with { type: "json" };
import results from "../spec/empirical/agent-arms-race-results.json" with { type: "json" };
import { run } from "../scripts/study.mjs";

function replay(config, seed = 7) {
  const sim = agentArmsRace(seed, config);
  const rows = Array.from({ length: 84 }, () => sim.advance());
  return { rows, final: rows.at(-1), events: sim.events() };
}

test("production conserves open conditions and does not move external pressure across policies", () => {
  const human = replay({}), independent = replay(recipe.arms.Independent);
  assert.deepEqual(human.rows.map(m => m.pressure), independent.rows.map(m => m.pressure));
  for (const { rows } of [human, independent]) for (const m of rows) {
    assert.equal(m.stock, m.introduced - m.eliminated);
    assert.equal(m.unseen, m.young + m.middle + m.old);
    assert.ok(m.verified <= m.eliminated && m.unseen <= m.stock);
    assert.ok(m.inference <= 24 * m.day && m.saturation <= 1);
  }
  const benign = replay(recipe.arms.Benign);
  assert.equal(benign.final.exposure, 0);
  assert.ok(benign.final.unnecessary > 0);
  assert.equal(benign.final.unnecessary, benign.final.interventions);
  assert.equal(benign.final.costPerRecovery, -1);
});

test("shared checks cannot authorize autonomous release; diversified sessions trace to delegation and artifacts", () => {
  const shared = replay(recipe.arms.Shared), independent = replay(recipe.arms.Independent);
  assert.ok(shared.final.shared > 0 && shared.final.correlated > 0);
  assert.ok(!shared.events.some(e => e.type === "authorized"));
  assert.equal(independent.final.shared, 0);
  const auth = independent.events.find(e => e.type === "authorized");
  assert.ok(auth);
  const children = traceProvenance(independent.events, auth.id, "forward");
  const check = children.find(e => e.type === "verify");
  assert.ok(check);
  const history = traceProvenance(independent.events, check.id);
  const repair = history.find(e => e.type === "repair");
  assert.equal(check.parentSession, repair.session);
  assert.notEqual(check.dependencies.model, repair.dependencies.model);
  for (const type of ["granted", "delegated", "inspection", "deployed", "artifact"])
    assert.ok(history.some(e => e.type === type), type);
  assert.ok(history.some(e => e.seconds > 0 && e.pool));
});

test("exhaustion, approval and adoption clocks constrain work before deployment", () => {
  assert.throws(() => racePolicy({ reserve: 3 }), /Reservation/);
  assert.throws(() => racePolicy({ autonomy: 6 }), /autonomy/);
  const starved = replay({ ...recipe.arms.Development, budget: 0 });
  assert.equal(starved.final.inference, 0);
  assert.ok(starved.final.blocked > 0);
  assert.equal(replay({ ...recipe.arms.Independent, reviewers: 0 }).final.delivered, 0);
  const delayed = replay(recipe.arms.Delayed), early = replay(recipe.arms.Development);
  assert.deepEqual(delayed.rows.slice(0, 28), early.rows.slice(0, 28));
  const adaptive = replay(recipe.arms.Adaptive);
  const decision = adaptive.events.find(e => e.type === "investment");
  assert.equal(decision.day, 21);
  assert.deepEqual(Object.keys(decision.observed).sort(), ["pending", "rejected", "reports", "waiting"]);
});

test("registered worker, control-room engine and archived matched observation agree", async () => {
  const { runs } = await resolveStudy("agent-arms-race");
  const trial = runs.find(r => r.arm === "Independent" && r.seed === 7);
  const { state } = await run(trial);
  assert.deepEqual(state, replay(trial.config).final);
  const row = results.panel.Independent.rows[results.seeds.indexOf(7)];
  assert.equal(Number(state.exposure.toFixed(5)), row.exposure);
  const train = new Set(results.training.map(e => e.seed));
  for (const holdout of results.holdout) assert.ok(holdout.cohort.every(e => !train.has(e.seed)));
});
