import assert from "node:assert/strict";
import test from "node:test";
import { dependence } from "../src/engine/dependence.js";
import { monoculture } from "../src/engine/monoculture.js";
import { concentration, independence, technologyAt, technologyGraph, verificationPanel } from "../src/engine/technology.js";
import { validateDependence } from "../scripts/monoculture.mjs";
import { resolveStudy } from "../public/studies.js";
import { run } from "../scripts/study.mjs";
import report from "../spec/empirical/monoculture-results.json" with { type: "json" };

test("hierarchical marginals, joint probabilities and correlation matrices meet the registered targets", () => {
  for (const model of ["independent", "gaussian", "shock"]) {
    const { p, marginal } = validateDependence(model);
    for (const value of marginal) assert(Math.abs(value - p) < .01);
  }
  const draw = dependence(3);
  const before = draw("run:1", { common: 1 });
  draw("other", { unrelated: .8 });
  assert.equal(before, draw("run:2", { common: 1 }));
  assert.throws(() => draw("bad", { a: .4, b: .7 }), /share/);
  assert.throws(() => draw("bad", { a: NaN }), /share/);
});

test("immutable deployments retain transitive ancestors when a single copy migrates", () => {
  const graph = technologyGraph();
  const bill = { version: "1", model: "A", provider: "west", evidence: "data", connector: "api", mcp: "mirror" };
  const site = { repo: "a/work", org: "a", criticality: 3 };
  graph.deploy(1, site, "build", bill, 5);
  graph.deploy(1, { ...site, repo: "b/work", org: "b" }, "review", bill, 5);
  graph.deploy(2, site, "build", { ...bill, version: "2", model: "B" }, 7);
  const rows = graph.events(), [a, b] = technologyAt(rows, 1), [c] = technologyAt(rows, 2);
  assert(independence(a, b).deployment && !independence(a, b).implementation);
  assert(independence(c, b).implementation && !independence(c, b).operational);
  assert(independence(c, b).common.includes("mcp:mirror"));
  assert(a.ancestors.includes("version:1") && !c.ancestors.includes("version:1"));
  assert.equal(concentration([a, b], r => r.org).diversity, 2);
  assert.equal(concentration([a, b], r => r.org, r => r.org === "a" ? 3 : 1).hhi, .625);
});

test("perfect copies add no detection benefit; independent binary votes are worth two", () => {
  const panel = verificationPanel(2);
  panel.add([true, true]);
  panel.add([false, false]);
  assert.equal(panel.read().effective, 1);
  assert.deepEqual(panel.read().marginal, [.5, 0]);
  panel.add([true, false]);
  panel.add([false, true]);
  assert.equal(panel.read().effective, 2);
  assert.equal(panel.read().joint, .25);
  assert.equal(panel.read().conditional, .5);
  assert.deepEqual(panel.read().marginal, [.5, .25]);
});

test("matched public workers reproduce the archived evidence intervention without exposing shocks", async () => {
  const { runs } = await resolveStudy({ id: "trace", template: "monoculture", seeds: [7],
    arms: ["Shared evidence", "Independent stacks"] });
  for (const trial of runs) {
    const { state } = await run({ ...trial, config: { ...trial.config, inspectAt: trial.steps } });
    const { evidence, ...publicState } = state;
    const sim = monoculture(7, trial.config);
    for (let i = 0; i < trial.steps; i++) sim.step();
    assert.deepEqual(publicState, sim.read());
    assert.deepEqual(report.columns.map(k => +state[k].toFixed(6)), report.observations[trial.arm].bySeed[0]);
    const data = JSON.parse(evidence);
    assert.equal(data.observations.length, 288);
    assert.equal(data.monthly.at(-1).pending, state.escaped - state.recovered);
    assert(!evidence.includes("latent") && !evidence.includes("factors"));
    assert(Math.abs(state.evidenceHHI - (trial.arm === "Shared evidence" ? 1 : .1)) < 1e-9);
  }
});

test("critical verification separates from production; insufficient budget displaces work", () => {
  const sim = monoculture(7, { policy: "risk", limit: 30, budget: 100 }, true);
  sim.step();
  const rows = technologyAt(sim.inspect().events, 1).filter(r => r.repo === "market/r1");
  const dev = rows.find(r => r.role === "development");
  const panel = rows.filter(r => r.role.startsWith("review-"));
  assert(panel.every(b => independence(dev, b).implementation && independence(dev, b).evidence));
  assert(concentration(panel, b => b.ancestors.find(k => k.startsWith("model:"))).exposure <= .3);
  const row = sim.read();
  assert(row.displaced > 0 && row.cost <= 100);
  assert.equal(row.delivered + row.escaped + row.displaced, 12);
});
