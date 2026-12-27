import assert from "node:assert/strict";
import { test } from "node:test";
import { runCostStudy } from "../scripts/cost-of-change.mjs";

// Terminal observations only. The adapter trades one early delivery for lower maintenance.
const outcomes = {
  direct: { early: 10, end: 20, maintenance: 10 },
  adapter: { early: 9, end: 20, maintenance: 4 },
  encapsulate: { early: 8, end: 19, maintenance: 12 },
};
function fixture(reverseHoldout = false) {
  const seen = new Set();
  let confirming = false;
  return async ({ arms, seeds, steps }, _url, jobs) => {
    const rows = Object.entries(arms).flatMap(([arm, c]) => seeds.map(seed => {
      const key = JSON.stringify([steps, seed, c]);
      assert(!seen.has(key), `Repeated worker trial: ${key}`);
      seen.add(key);
      const heldOut = ["core", "plugin"].includes(c.topology);
      assert(!confirming || heldOut, "Training resumed after confirmation");
      confirming = heldOut;
      const { early, end, maintenance } = outcomes[c.approach];
      const delivered = steps <= 6 ? early : end;
      const shift = { feature: -3, churn: -1, shocks: 1, repair: 3 }[c.regime];
      const interaction = (c.deployment === "distributed" ? 4 : 0) + (c.layout === "multi" ? 2 : 0) +
        (c.alignment === "misaligned" ? 2 : 0);
      const state = {
        months: steps, tape: `${c.regime}:${seed}:${steps}`, demand: 30, delivered, open: 30 - delivered,
        merges: delivered, cost: 100, principal: c.repayment === "planned" ? 2 : 4, interest: 1, verification: 0,
        coordination: 10 + (c.topology === "coupled" ? interaction + shift + (seed % 2 ? 1 : -1) : 0),
        comprehension: 0, maintenance: heldOut && reverseHoldout && c.approach === "adapter" ? 40 : maintenance,
        added: 0, removed: 0, missed: c.analysis === "manual" ? 10 * (c.awareness ?? 0.5) : 0,
        escaped: 0, failed: 0, requests: 100, reviews: 0, amplification: 1, propagationCost: 0.5, tokenCost: 1,
        implementation: 1, generated: 0, generatedMaintenance: 0, localEscapes: 0,
        dependencyGrowth: 0, cyclicCore: 0, violations: 0, unnecessary: 0, crossTeam: 0, duplicated: 0,
      };
      return { arm, config: { ...c }, seed, state, position: { step: steps } };
    }));
    return jobs > 1 ? rows.reverse() : rows;
  };
}

test("structural contrasts marginalize over the other axes and bootstrap whole matched seeds", async () => {
  const { contrasts, sensitivity, trials } = await runCostStudy({ seeds: 2, jobs: 3 }, fixture());
  const { arms } = trials.development.end;
  assert.equal(Object.keys(contrasts).length, 16);
  for (const [factor, contrast] of Object.entries(contrasts)) {
    for (const { left, right } of contrast.pairs) {
      assert.deepEqual([arms[left][factor], arms[right][factor]], contrast.levels);
      assert.deepEqual({ ...arms[left], [factor]: arms[right][factor] }, arms[right]);
      if (factor === "ai" || factor === "review") assert.equal(arms[left].author, "agent");
    }
  }
  const { topology } = contrasts;
  assert.equal(topology.pairs.length, 4 * 8);
  assert.equal(topology.n, 2);
  assert.deepEqual(topology.effects.coordination, { left: 10, right: 14, delta: 4, ci95: [3, 5] });
  assert.equal(topology.byRegime.feature.effects.coordination.delta, 1);
  assert.equal(topology.byRegime.repair.effects.coordination.delta, 7);
  assert.deepEqual(sensitivity.map(s => s.effects.missed.delta), [2, 8]);
});

test("a frozen development trade-off can lose on both unseen architectures without changing selection", async () => {
  const args = { quick: true, months: 24 };
  const first = await runCostStudy({ ...args, jobs: 1 }, fixture());
  const shuffled = await runCostStudy({ ...args, jobs: 4 }, fixture());
  assert.deepEqual(shuffled, first);
  const { optimization, trials } = await runCostStudy(args, fixture(true));
  const { history, frontier, frozen, development, heldOut } = optimization;
  assert.deepEqual(history, first.optimization.history);
  assert.deepEqual(frozen, first.optimization.frozen);
  assert.deepEqual(frozen.parameters, { approach: "adapter", repayment: "planned" });
  assert.deepEqual(frontier.pooled.map(id => history[id].parameters.approach), ["direct", "adapter"]);
  assert.equal(development.effects.earlyDelivered.delta, -1);
  assert.equal(development.effects.delivered.delta, 0);
  assert.equal(development.effects.score.ci95, null);
  assert(development.effects.score.delta > 0 && heldOut.effects.score.delta < 0);
  assert.deepEqual(Object.keys(heldOut.byTopology), ["core", "plugin"]);
  assert(!trials.development.end.seeds.some(seed => trials.heldOut.end.seeds.includes(seed)));
  for (const c of Object.values(trials.heldOut.end.arms))
    assert(c.approach === "direct" && c.repayment === "opportunistic" ||
      c.approach === "adapter" && c.repayment === "planned");
});

test("incomplete or unmatched panels fail instead of producing partial estimates", async () => {
  async function reject(change, error) {
    const run = async (...args) => {
      const rows = await fixture()(...args);
      change(rows);
      return rows;
    };
    await assert.rejects(runCostStudy({ quick: true }, run), error);
  }
  await reject(rows => rows.push(rows[0]), /Duplicate trial/);
  await reject(rows => rows.pop(), /Missing trial/);
  await reject(rows => rows[0].config.layout = "invalid", /Wrong config/);
  await reject(rows => rows[0].position.step--, /Wrong cutoff/);
  await reject(rows => rows[0].state.tape += "changed", /Unmatched demand/);
  await reject(rows => rows[0].state.demand++, /Unmatched demand/);
  await reject(rows => rows[0].state.principal = NaN, /Invalid observation/);
});
