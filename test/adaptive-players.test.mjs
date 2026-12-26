import assert from "node:assert/strict";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { resolveStudy } from "../public/studies.js";
import { learner, population, validateProfile } from "../public/cracktro/studies/population.js";
import profiles from "../public/cracktro/studies/player-profiles.json" with { type: "json" };
import { analyzePopulation, evaluatePopulation, replayPlayer } from "../scripts/adaptive-players.mjs";
import { runTrials } from "../scripts/study.mjs";

test("population draws are stratified and independent of catalog ordering", () => {
  const first = population(53);
  assert.deepEqual(population(53, Object.fromEntries(Object.entries(profiles).reverse())).reverse(), first);
  assert.notDeepEqual(population(54)[0].initial, first[0].initial);
  assert.notEqual(first[0].attention, first[1].attention);
  const p = profiles.Explorer;
  for (const invalid of [{ attention: 0 }, { rates: {} }, { initial: { ...p.initial, automation: 1.1 } },
    { persistence: NaN }, { risk: -1 }, { hidden: true }])
    assert.throws(() => validateProfile({ ...p, ...invalid }));
});

test("only personal successes teach execution, assistance discounts it and static controls stay frozen", () => {
  const [p] = population(53);
  const independent = learner(p, true), assisted = learner(p, true), frozen = learner(p, false);
  const event = { tick: 2, skill: "code-review", dimension: "execution", actor: "player", target: "guide", success: true };
  independent.observe({ ...event, actor: "npc" });
  independent.observe({ ...event, success: false });
  assert.equal(independent.gain, 0);
  independent.observe(event);
  assisted.observe({ ...event, assistance: "hint" });
  assert.ok(independent.gain > assisted.gain && assisted.gain > 0);
  assert.equal(independent.latent.automation, p.initial.automation);
  frozen.observe(event);
  frozen.feedback(false);
  assert.deepEqual(frozen.latent, p.initial);
  assert.equal(frozen.trust, p.trust);
});

test("matched players replay independently of jobs, learn through handoffs and keep latent state out of decisions", async () => {
  const { design, url } = await resolveStudy({ id: "paired", template: "adaptive-players", seeds: [101],
    arms: ["Explorer static", "Explorer learning", "Explorer static adaptive", "Explorer learning adaptive"] });
  const rows = await runTrials(design, url, 2);
  assert.deepEqual(rows, await runTrials(design, url, 1));
  const result = analyzePopulation(rows.toReversed(), design);
  assert.ok(result.contrasts["learning:fixed"].learning.delta > 0);
  assert.equal(result.contrasts["director:static"].qualified.pairs, 1);
  assert.equal(result.contrasts["learning:fixed"].suitability.delta, null);
  const traces = rows.map(row => JSON.parse(gunzipSync(Buffer.from(row.state.traceGzip, "base64")).toString()));
  assert.ok(traces.every(t => t.player.profile === "Explorer"));
  assert.deepEqual(traces[0].player, traces[3].player);
  assert.deepEqual(traces[0].updates, []);
  assert.equal(rows[0].state.switches, 0);
  assert.equal(rows[0].state.adopted, 0);
  assert.equal(rows[1].state.adopted, 1);
  assert.ok(rows[1].state.switches && rows[1].state.recoveries && rows[1].state.dependence > 0);
  assert.notEqual(rows[1].state.trust, rows[0].state.trust);
  assert.deepEqual(new Set(traces[1].updates.map(u => u.source)),
    new Set(["execution", "assisted", "delegation", "automation", "diagnosis", "supervision"]));
  assert.ok(traces[3].director.decisions.length);
  for (const { input } of traces[3].director.decisions) {
    assert.doesNotMatch(JSON.stringify(input), /"(latent|initial|rates|playerSeed|exploration|persistence|updates|strategies)":/);
    for (const skill of Object.values(input.skills))
      assert.deepEqual(Object.keys(skill).sort(), ["assisted", "confidence", "independent", "strength"]);
  }
  assert.throws(() => analyzePopulation([], design), /Missing/);
  assert.throws(() => analyzePopulation([rows[0], rows[0]], design), /Duplicate/);
  assert.throws(() => replayPlayer({ ...rows[1], state: { ...rows[1].state, workload: "wrong" } }), /Unmatched/);
  assert.throws(() => replayPlayer({ ...rows[1], state: { ...rows[1].state, learning: 1 } }), /Mismatched/);
});

test("evaluation crosses a fresh player seed with the same environment and retains objective vectors", async () => {
  const panel = await evaluatePopulation({ playerSeeds: [71], seeds: [203], jobs: 3 });
  assert.equal(panel.rows.length, 12);
  assert.equal(new Set(panel.rows.map(row => row.state.workload)).size, 1);
  assert.ok(panel.rows.every(row => row.config.playerSeed === 71 && row.seed === 203));
  assert.equal(panel.contrasts["learning:adaptive"].qualified.pairs, 3);
  assert.equal(panel.contrasts["learning:adaptive"].qualified.ci95, null);
  assert.equal(panel.objectives["Manager static:71"].learning, 0);
  await assert.rejects(evaluatePopulation({ playerSeeds: [1,1] }), /distinct/);
});
