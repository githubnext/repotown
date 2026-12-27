import assert from "node:assert/strict";
import test from "node:test";
import { generatePortfolio, importPortfolio } from "../src/engine/portfolio-generator.js";

function checkPortfolio({ organizations, teams, actors, repositories, work, objectives }) {
  const rows = [...organizations, ...teams, ...actors, ...repositories, ...work, ...objectives];
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
  const people = new Map(actors.map(actor => [actor.id, actor]));
  const orgs = new Map(organizations.map(org => [org.id, new Set(org.members)]));
  const repos = new Map(repositories.map(repo => [repo.id, repo.org]));
  const parents = new Map(), writers = new Map();
  for (const org of organizations) {
    assert.ok(org.owners.length && org.owners.every(id => orgs.get(org.id).has(id)));
    assert.ok(org.members.every(id => people.has(id)));
  }
  for (const team of teams) {
    if (team.parent) assert.equal(parents.get(team.parent), team.org);
    parents.set(team.id, team.org);
    assert.ok(team.members.every(id => orgs.get(team.org).has(id)));
    for (const [repo, role] of Object.entries(team.grants)) {
      assert.equal(repos.get(repo), team.org);
      if (role === "write") writers.set(repo, team.members);
    }
  }
  const seen = new Set();
  for (const item of work) {
    assert.ok(item.needs?.every(id => seen.has(id)) ?? true);
    assert.ok([item.actor, ...item.candidates].every(id => writers.get(item.repo).includes(id)));
    assert.ok(item.candidates.some(id => people.get(id).skills.includes(item.skill)));
    assert.ok([item.at, item.ci, item.effort].every(n => Number.isInteger(n) && n >= 0 && n < 16));
    seen.add(item.id);
  }
  assert.deepEqual(new Set(objectives.flatMap(o => o.needs)), seen);
}

test("all archetypes replay without shared state and generate executable dependency graphs", () => {
  for (const archetype of ["startup", "product", "enterprise", "foundation", "platform", "federated", "ai"]) {
    const options = { seed: 0, archetype };
    const portfolio = generatePortfolio(options);
    checkPortfolio(portfolio);
    if (archetype === "startup") {
      assert.equal(portfolio.repositories.length, 5);
      assert.equal(portfolio.teams.length, 1);
    }
    if (archetype === "enterprise") assert.ok(portfolio.teams.length >= 200);
    assert.notDeepEqual(portfolio.work, generatePortfolio({ ...options, seed: 1 }).work);
    assert.deepEqual(portfolio, generatePortfolio(options));
  }
  checkPortfolio(generatePortfolio({ archetype: "federated", repositories: 1, developers: 1 }));
});

test("federation links organizations through dependency edges, not implicit access", () => {
  const { organizations, repositories, teams, work } = generatePortfolio({ archetype: "federated", seed: 7 });
  assert.ok(organizations.length > 1);
  const orgs = new Map(repositories.map(r => [r.id, r.org]));
  const origins = new Map(work.map(w => [w.id, orgs.get(w.repo)]));
  assert.ok(work.some(w => w.needs?.some(id => origins.get(id) !== origins.get(w.id))));
  assert.ok(teams.some(t => t.parent));
  const memberships = teams.flatMap(t => t.members);
  assert.ok(new Set(memberships).size < memberships.length);
});

test("varying automation keeps the same federation, arrivals and dependency graph", () => {
  const generate = automation => generatePortfolio({ seed: 13, archetype: "federated", automation });
  const manual = generate(0), automated = generate(100);
  assert.deepEqual(manual.teams, automated.teams);
  const arrivals = p => p.work.map(({ repo, actor, at, needs }) => ({ repo, actor, at, needs }));
  assert.deepEqual(arrivals(manual), arrivals(automated));
  assert.ok(automated.work.every((item, i) => item.effort <= manual.work[i].effort));
});

test("import regenerates anonymous work from bounded aggregates only", () => {
  const summary = { repositories: 8, developers: 4, automation: 100, coupling: 100 };
  const result = importPortfolio({ ...summary, url: "private", actors: [{ name: "private" }] }, { seed: 3 });
  assert.deepEqual(result, importPortfolio(summary, { seed: 3 }));
  assert.equal(result.provenance.source, "aggregate");
  assert.ok(result.work.every(w => w.ci > 0));
  assert.ok(result.work.some(w => w.needs?.length));
  const manual = importPortfolio({ ...summary, automation: 0, coupling: 0 });
  assert.ok(manual.work.every(w => !w.ci && !w.needs));
  assert.throws(() => importPortfolio({ ...summary, coupling: 101 }), /coupling/);
  assert.throws(() => generatePortfolio({ repositories: 50001 }), /repositories/);
  assert.throws(() => generatePortfolio({ developers: 0 }), /developers/);
  assert.throws(() => generatePortfolio({ archetype: "constructor" }), /archetype/);
  assert.throws(() => generatePortfolio({ seed: NaN }), /seed/);
});

test("large portfolios retain sparse grants and bounded work queues", () => {
  const { actors, repositories, teams, work } = generatePortfolio({ repositories: 50000, developers: 10000 });
  assert.equal(actors.length, 10000);
  assert.equal(repositories.length, 50000);
  assert.equal(teams.reduce((n, team) => n + Object.keys(team.grants).length, 0), repositories.length);
  assert.ok(work.length >= repositories.length && work.length <= 5 * repositories.length);
  assert.ok(work.every(w => w.candidates.length <= 11));
});
