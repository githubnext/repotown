import assert from "node:assert/strict";
import town from "../public/engine/city.js";
import { advanceChange, changeTown, costMeasures } from "../public/cracktro/studies/change-town.js";
import { bootstrap, mean } from "../src/engine/experiment-statistics.js";

const seeds = Array.from({ length: 8 }, (_, i) => 31001 + i);
const estimate = values => ({ mean: mean(values), ci95: bootstrap(values, "cost-of-change-v1:probes", 2000) });
const summarize = rows => Object.fromEntries(Object.keys(rows[0]).map(key => [key, mean(rows.map(r => r[key]))]));

function start({ data, game, playbooks }) {
  const world = town.createWorld(data, game);
  for (const { manifest, developers } of playbooks) world.playbooks.enable(manifest, developers);
  return world;
}

function burst(seed, topology, authors) {
  const scenario = changeTown(seed, { topology });
  const { data, game, playbooks } = scenario;
  const { developers, organization, architecture } = game.simulation;
  const writers = ["ada"];
  for (let i = 1; i < authors; i++) {
    const id = `writer-${i}`;
    writers.push(id);
    data.people.push({ ...data.people[0], id });
    developers[id] = { ...developers.ada };
  }
  organization.maintainers = [...organization.maintainers, ...writers.slice(1)];
  for (const book of playbooks) if (book.manifest.id !== "town.review") book.developers = writers;
  architecture.changes = [];
  const issues = Array.from({ length: 24 }, (_, i) => ({
    id: `format-${i}`, title: `Accept ID format ${i}`, work: { domain: "api", regions: ["serializer"],
      operations: [{ type: "schema", component: "serializer", output: `format-${i}`, added: 8, removed: 4 }] },
  }));
  const world = start({ data: { ...data, issues }, game, playbooks });
  for (let i = 0; i < 4 * 80; i++) world.step();
  assert.deepEqual(world.errors, []);
  const { stats, error } = world.playbooks.snapshot();
  assert.equal(error, null);
  assert.equal(world.playbooks.room().now, 32400 + 4 * 86400);
  const { submissions, reviews, merges } = stats;
  return { submissions, reviews, merges };
}

function staffing(topology) {
  const rows = [1, 2, 4].map(n => seeds.map(seed => burst(seed, topology, n)));
  const [one, two, four] = rows;
  const marginal = seeds.map((_, i) => (four[i].merges - two[i].merges) / 2 - (two[i].merges - one[i].merges));
  return { topology, means: rows.map(summarize), marginal: estimate(marginal), rows };
}

function generation() {
  const tapes = new Map();
  const cells = [1, 3].map(speed => {
    function run(seed, growth) {
      const config = { author: "agent", regime: "feature", growth };
      const scenario = changeTown(seed, config);
      scenario.game.simulation.architecture.profiles.agent.speed = speed;
      const trial = { town, world: start(scenario), seed, config, months: 0, tape: [], series: [] };
      for (let month = 1; month <= 24; month++) advanceChange(trial, month);
      const { tape, demand, delivered, open, cost, maintenance, verification, implementation, added, removed,
        lifetimeGeneratedCost, failed, escaped } = costMeasures(trial);
      assert.equal(demand, 47);
      if (!tapes.has(seed)) tapes.set(seed, tape);
      assert.equal(tape, tapes.get(seed));
      return { delivered, open, cost, maintenance, verification, implementation, netLines: added - removed,
        capabilities: trial.world.playbooks.architectureReport().capabilities, lifetimeGeneratedCost, failed, escaped };
    }
    const simplify = seeds.map(seed => run(seed, "simplify")), expand = seeds.map(seed => run(seed, "expand"));
    const delta = expand.map((row, i) => row.cost - simplify[i].cost);
    return { speed, means: { simplify: summarize(simplify), expand: summarize(expand) },
      cost: estimate(delta), delta, simplify, expand };
  });
  return { cells, interaction: estimate(cells[1].delta.map((value, i) => value - cells[0].delta[i])) };
}

console.log(JSON.stringify({ source: { commit: town.commit, node: process.version }, seeds,
  staffing: ["modular", "coupled"].map(staffing), generation: generation() }));
