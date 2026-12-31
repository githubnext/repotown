import assert from "node:assert/strict";
import { test } from "node:test";
import town from "../src/engine/index.js";
import { reconcileEconomics } from "../src/engine/economic-accounting.js";

const find = (rows, id) => rows.find(row => row.id === id);
const json = value => JSON.parse(JSON.stringify(value));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
function run(input, slots = 32) {
  const sim = town.createPortfolio(input);
  sim.run(slots);
  return sim.snapshot();
}

function assertEnterpriseAccounting(state) {
  const { centers, profiles } = state.enterprise;
  const periods = centers.flatMap(c => [...c.periods, c]);
  const sum = rows => rows.reduce((a, b) => a + b, 0);
  for (const period of periods) close(period.actual, sum(Object.values(period.costs)));
  for (const center of centers) close(center.remaining, center.funding - center.actual - center.committed);
  const ai = sum(periods.map(p => p.costs.ai ?? 0));
  close(ai, sum(profiles.map(p => p.spent)));
  close(ai, sum(state.pools.map(p => p.spent)));
  close(ai, sum(state.work.map(w => w.execution?.credits ?? 0)));
}

test("the same global actors can switch occupations, not duplicate their service across islands", () => {
  const input = town.enterprisePortfolio();
  const sim = town.createPortfolio(input);
  sim.run(5);
  const checkpoint = json(sim.snapshot());
  assert.equal(find(checkpoint.enterprise.decisions, "fund").status, "deliberating");
  const copy = town.restorePortfolio(checkpoint);
  copy.run(27);
  sim.run(27);
  const state = sim.snapshot();
  assertEnterpriseAccounting(checkpoint);
  assertEnterpriseAccounting(state);
  const { quantities, currencies } = reconcileEconomics([...sim.transactions(), ...copy.transactions()]);
  const totals = currencies["portfolio-unit"];
  close(totals.expenditure, sim.report().enterprise.actual);
  close(totals.revenue, sim.report().enterprise.revenue);
  assert.equal(totals.laborValue, state.pools.reduce((sum, p) => sum + p.payroll, 0));
  close(quantities.credits, state.pools.reduce((sum, p) => sum + p.spent, 0));
  assert.equal(quantities.humanHours, sim.humanLabor().spent);
  assert.deepEqual(copy.snapshot(), state);
  assert.deepEqual(town.replayPortfolio(json(state)).snapshot(), state);
  const { work, enterprise, events } = state;
  assert.deepEqual(state.delivered, ["renewal"]);
  assert.equal(find(work, "feature").execution.method, "delegate");
  assert.equal(find(work, "feature").actor, "alex");
  assert.ok(events.some(e => e.type === "work" && e.work === "feature" && e.actor === "copilot"));
  assert.ok(events.some(e => e.type === "verify" && e.work === "feature" && e.actor === "alex"));
  assert.ok(events.some(e => e.type === "advice" && e.actor === "river" && e.target === "alex"));
  assert.ok(events.some(e => e.type === "submit-pr" && e.actor === "bea" && e.activity === "evidence"));
  assert.ok(events.some(e => e.type === "read" && e.actor === "kim" && e.channel === "assurance" && e.from === "platform"));
  assert.ok(events.some(e => e.type === "submit-pr" && e.actor === "lee" && e.repo === "platform"));
  assert.equal(find(work, "assessment").phase, "done");
  assert.equal(find(work, "assessment").approvals.length, 0);
  assert.equal(find(work, "roadmap").phase, "done");
  assert.equal(find(work, "roadmap").actor, "sam");
  assert.ok(state.actors.every(a => a.spent <= state.time));
  const usage = events.filter(e => ["work", "approve", "reconstruct", "onboard"].includes(e.type))
    .map(e => JSON.stringify([e.time, e.actor]));
  assert.equal(new Set(usage).size, usage.length);
  assert.deepEqual(find(enterprise.profiles, "lee").reportsTo, ["devon", "sam"]);
  assert.deepEqual(find(enterprise.houses, "quality").residents, ["jo"]);
  assert.ok(find(enterprise.profiles, "lee").objectives.includes("renewal"));
  const metrics = town.portfolioMetrics(state).enterprise;
  assert.ok(find(metrics.workforce, "alex").concentration < 1);
  assert.equal(metrics.actual, sim.report().enterprise.actual);
  assert.equal(metrics.revenue, 90);
  const withoutTools = town.enterprisePortfolio(42, false);
  assert.deepEqual(input.work, withoutTools.work);
  const manual = run(withoutTools);
  assert.equal(find(work, "dependencies").execution.method, "delegate");
  assert.equal(find(manual.work, "dependencies").execution.method, "direct");
  assert.equal(find(manual.work, "feature").execution.method, "collaborate");
  assert.equal(manual.pools[0].spent, 0);
  assert.ok(manual.events.find(e => e.contract === "cloud").missed.includes("feature"));
});

test("matched weekend intake accumulates CI and review demand without replacing human approvals", () => {
  const continuous = town.weekendPortfolio(), limited = town.weekendPortfolio(42, { mode: "window" });
  assert.deepEqual(continuous.work, limited.work);
  assert.deepEqual(continuous.organizations, limited.organizations);
  const sim = town.createPortfolio(continuous);
  sim.run(65);
  const monday = sim.snapshot(), business = run(limited, 65);
  const reviews = s => s.work.filter(w => w.phase === "review" && !w.incident);
  assert.ok(reviews(monday).length > reviews(business).length);
  assert.ok(monday.pools[0].wait > 0 && monday.pools[0].spent > business.pools[0].spent);
  assert.ok(monday.work.some(w => w.phase === "failed"));
  assert.ok(monday.work.some(w => w.activity === "discover" && w.phase === "ready"));
  assert.ok(!monday.events.some(e => e.type === "approve"));
  assert.ok(find(monday.actors, "sam").compensatoryDue > 0);
  const copy = town.restorePortfolio(json(monday));
  for (let i = 0; i < 35; i++) copy.step();
  sim.run(35);
  assert.deepEqual(sim.snapshot(), copy.snapshot());
  assert.ok(sim.snapshot().events.some(e => e.type === "approve" && e.time >= 65));
});

test("a hybrid engineer allocates finite attention to discovery and code, not unassigned analysis", () => {
  const input = town.enterprisePortfolio();
  find(input.actors, "sam").profile.responsibilities = { discover: .25, implement: .75 };
  const work = ["discover", "implement", "analyze"].map(activity =>
    ({ id: activity, activity, actor: "sam", house: "founders", repo: "application", effort: 50 }));
  const enterprise = { ...input.enterprise, proposals: [], contracts: [] };
  const s = run({ ...input, enterprise, work, objectives: [] }, 20);
  assert.deepEqual(find(s.enterprise.profiles, "sam").attention, { discover: 5, implement: 15 });
  assert.equal(find(s.actors, "sam").spent, 20);
});

test("enterprise management and onboarding share residents' calendars and resume after the weekend", () => {
  const input = json(town.enterprisePortfolio());
  input.startSecond = 4 * 86400 + 16 * 3600;
  for (const actor of input.actors) if (actor.profile) actor.workCalendar = {};
  const sim = town.createPortfolio(input);
  sim.run(10);
  const checkpoint = json(sim.snapshot());
  assert.ok(checkpoint.events.some(e => e.type === "report" && e.time > 0));
  assert.ok(!checkpoint.events.some(e => e.type === "request" && e.time > 0));
  const resumed = town.restorePortfolio(checkpoint);
  sim.run(80);
  resumed.run(80);
  const state = sim.snapshot();
  assert.deepEqual(resumed.snapshot(), state);
  assert.deepEqual(town.replayPortfolio(json(state)).snapshot(), state);
  const human = new Set(input.actors.filter(a => a.profile).map(a => a.id));
  const service = state.events.filter(e => human.has(e.actor) &&
    ["work", "approve", "reconstruct", "onboard", "town-service"].includes(e.type));
  assert.ok(service.some(e => e.time === 0));
  assert.ok(service.some(e => e.time >= 65));
  assert.ok(service.every(e => e.time === 0 || e.time >= 65 && (e.time - 65) % 24 < 8));
  assert.ok(state.events.some(e => e.type === "onboard" && e.time >= 65));
  assert.ok(state.actors.filter(a => human.has(a.id)).every(a => a.spent <= 17));
});

test("AI tools never lend the sponsor installation rights, legal authority, money or approvals", () => {
  const input = town.enterprisePortfolio();
  find(input.work, "feature").methods = ["delegate"];
  for (const deny of [
    c => { c.teams[0].members = ["sam", "bea", "lee"]; },
    c => { find(c.actors, "copilot").installations.application = "read"; },
    c => { find(c.actors, "alex").profile.budget = 0; },
    c => { find(c.actors, "alex").profile.rights = []; },
    c => { c.organizations[0].credits = 0; },
    c => { c.organizations[0].agents = 0; },
    c => { find(c.work, "feature").access = "private"; find(c.actors, "alex").profile.access = ["private"]; },
  ]) {
    const attempt = structuredClone(input);
    deny(attempt);
    const s = run(attempt);
    assert.equal(find(s.work, "feature").phase, "ready");
    assert.equal(find(s.enterprise.profiles, "alex").spent, 0);
    assert.equal(s.delivered.length, 0);
  }
  find(input.actors, "kim").profile.rights = ["ai"];
  find(input.work, "assessment").methods = ["assisted"];
  find(input.work, "feature").reviewers = ["alex", "copilot"];
  const s = run(input);
  assert.equal(find(s.work, "assessment").phase, "ready");
  assert.equal(find(s.work, "feature").phase, "review");
  assert.deepEqual(find(s.work, "feature").approvals, []);
});

test("a technical PM sponsors a native Copilot pull; a different resident reviews it and the town runs CI", () => {
  const input = json(town.enterprisePortfolio());
  input.repositories.push({ id: "lib", org: "harbor", grants: { alex: "write", sam: "write" },
    fidelity: "detailed", reserved: 1, approvals: 1, town: { residents: ["alex", "sam"], simulation: {
      developers: { alex: { role: "pm", responsibilities: ["engineering", "planning"] } },
      meetings: [], flakePercent: 0, conflictPercent: 0,
    } } });
  find(input.enterprise.houses, "studio").repositories.push("lib");
  find(input.actors, "copilot").installations.lib = "write";
  input.work.push({ id: "native", house: "studio", activity: "implement", actor: "alex", repo: "lib",
    methods: ["delegate"], agent: "copilot", reviewers: ["sam"], effort: 2 });
  const s = run(input, 120);
  assertEnterpriseAccounting(s);
  const pull = s.towns[0].data.pulls[0];
  assert.equal(pull.author, "copilot");
  assert.equal(pull.work.sponsor, "alex");
  assert.equal(pull.state, "merged");
  assert.ok(s.events.some(e => e.type === "town-check" && e.completed && !e.failed));
  assert.deepEqual(find(s.work, "native").approvals, ["sam"]);
  assert.ok(find(s.work, "native").execution.credits > 0);
  input.organizations[0].agents = 0;
  const blocked = run(input, 24);
  assertEnterpriseAccounting(blocked);
  assert.equal(blocked.towns[0].data.pulls.length, 0);
  assert.equal(find(blocked.work, "native").paid, false);
  input.actors.push({ id: "another-app", kind: "app", installations: { lib: "write" } });
  find(input.work, "native").agent = "another-app";
  assert.throws(() => town.definePortfolio(input), /Invalid enterprise work: native/);
});

test("fiscal budgets and month-end renewals follow separate UTC anchors through leap day and replay", () => {
  const input = json(town.enterprisePortfolio());
  input.startDate = "2028-01-24T20:30:00Z";
  input.enterprise.period = { months: 1, startMonth: 2 };
  const due = 7 * 24 + 1;
  input.enterprise.contracts[0] = { ...input.enterprise.contracts[0], due, needs: ["need"], risk: 0 };
  const sim = town.createPortfolio(input);
  sim.run(due + 4);
  const checkpoint = json(sim.snapshot());
  const fiscal = town.fiscalPeriod(checkpoint.enterprise.nextPeriod, 2);
  assert.deepEqual([fiscal.year, fiscal.quarter, fiscal.month], [2028, 1, 2]);
  const copy = town.restorePortfolio(checkpoint);
  sim.run(60 * 24);
  copy.run(60 * 24);
  const state = sim.snapshot();
  assert.deepEqual(copy.snapshot(), state);
  assert.deepEqual(state.enterprise.centers[0].periods.map(p => p.until), [due + 3, due + 3 + 29 * 24, due + 3 + 60 * 24]);
  assert.deepEqual(state.events.filter(e => e.type === "renew").map(e => e.time), [due, due + 29 * 24, due + 60 * 24]);
  input.enterprise.period.months = 5;
  assert.throws(() => town.definePortfolio(input), /fiscal period/);
});

test("a funded investment is committed until service; paid onboarding competes with other tasks", () => {
  const sim = town.createPortfolio(town.enterprisePortfolio());
  sim.run(6);
  const { enterprise } = sim.snapshot(), c = enterprise.centers[0];
  assert.equal(c.committed, 18);
  assert.equal(c.remaining, c.funding - c.actual - c.committed);
  assert.equal(c.staff - c.available, 1);
  assert.equal(find(enterprise.profiles, "jo").onboarding, 3);
  sim.run(26);
  const end = sim.snapshot().enterprise.centers[0];
  assert.equal(end.periods[0].costs.investment, 18);
  assert.equal(end.periods[0].costs.hire, 8);
  assert.equal(end.periods[0].costs.employment, end.costs.employment);
  assert.equal(end.committed, 0);
  const constrained = town.enterprisePortfolio();
  constrained.organizations[0].payroll = 0;
  const idle = run(constrained);
  assert.ok(idle.actors.every(a => !a.spent));
  assert.equal(find(idle.config.actors, "jo").employed, false);
  const tight = town.enterprisePortfolio();
  tight.enterprise.centers[0].funding = 40;
  const blocked = run(tight);
  assert.equal(find(blocked.enterprise.decisions, "fund").reason, "funding");
  assert.equal(find(blocked.work, "feature").paid, false);
});

test("delegated managers see only delayed demand and can move a team but cannot edit repository grants", async () => {
  const input = json(town.enterprisePortfolio());
  input.enterprise.proposals = input.enterprise.proposals.filter(r => r.id !== "specialize");
  input.enterprise.delegations = [{ by: "devon", to: "sam", right: "staff" }];
  input.enterprise.proposals.push({ id: "lab", by: "sam", kind: "split", house: "founders", to: "quality",
    members: ["sam"], transition: 2, benefit: 10 });
  find(input.enterprise.houses, "quality").lead = "sam";
  find(input.work, "adoption").effort = 12;
  const sim = town.createPortfolio(input), manager = town.portfolioManager({ by: "sam", org: "harbor" });
  assert.equal(await manager.decide(sim), false);
  sim.run(3);
  assert.throws(() => sim.command({ kind: "repository", id: "application", org: "harbor", by: "sam", patch: { approvals: 0 } }), /Unauthorized/);
  assert.equal(await manager.decide(sim), true);
  const before = sim.snapshot();
  sim.step();
  const after = sim.snapshot(), p = find(after.enterprise.profiles, "sam");
  assert.equal(p.home, "quality");
  assert.equal(p.onboarding, 2);
  assert.equal(p.history.at(-1).previous, "founders");
  assert.equal(find(after.work, "adoption").house, "quality");
  assert.equal(find(after.work, "adoption").remaining, find(before.work, "adoption").remaining + 2);
  assert.deepEqual(after.config.teams, before.config.teams);
  assert.deepEqual(town.replayPortfolio(after).snapshot(), after);
});

test("a contested plan can lose despite the sponsor's forecast, and reports can omit demand", () => {
  const input = town.enterprisePortfolio();
  for (const id of ["sam", "alex"]) find(input.actors, id).profile.beliefs = { fund: 0 };
  find(input.enterprise.houses, "founders").reporting = 0;
  const s = run(input);
  assert.equal(find(s.enterprise.decisions, "fund").status, "rejected");
  assert.equal(find(s.enterprise.decisions, "staffing"), undefined);
  assert.equal(find(s.work, "feature").paid, false);
  assert.ok(town.portfolioMetrics(s).enterprise.dissent);
});

test("a hiring freeze blocks admission, while a budget revision and a vendor choice affect the same ledger", () => {
  const input = json(town.enterprisePortfolio());
  input.enterprise.centers[0].frozen = true;
  const proposal = { house: "studio", by: "devon", automatic: true, threshold: 0 };
  input.enterprise.proposals.push(
    { ...proposal, kind: "budget", id: "reforecast", funding: 180, headcount: 10 },
    { ...proposal, kind: "procure", id: "tools", bids: [
      { vendor: "a", cost: 5, quality: 6 }, { vendor: "b", cost: 9, quality: 14 },
    ] });
  const s = run(input, 20), c = s.enterprise.centers[0];
  assert.equal(find(s.enterprise.decisions, "staffing").status, "blocked");
  assert.equal(find(s.config.actors, "jo").employed, false);
  assert.equal(c.funding, 180);
  assert.equal(c.vendor, "b");
  assert.equal(c.costs.procure, 9);
  assert.equal(find(s.enterprise.houses, "quality").open, false);
});

test("succession preserves a matrix manager and consolidation keeps a single paid identity", () => {
  const input = json(town.enterprisePortfolio());
  const rule = { by: "devon", automatic: true, threshold: 0 };
  input.enterprise.proposals.push(
    { ...rule, id: "combine", kind: "consolidate", house: "field", to: "founders", benefit: 100 },
    { ...rule, id: "lead", kind: "succession", house: "founders", actor: "lee", benefit: 90 });
  const s = run(input, 18), { houses, profiles } = s.enterprise;
  assert.equal(find(houses, "field").open, false);
  assert.equal(find(houses, "founders").lead, "lee");
  assert.deepEqual(find(profiles, "lee").reportsTo, ["devon"]);
  assert.deepEqual(find(profiles, "sam").reportsTo, ["devon", "lee"]);
  assert.equal(houses.filter(h => h.residents.includes("lee")).length, 1);
  assert.equal(find(s.work, "upstream").house, "founders");
  assert.equal(find(s.work, "upstream").actor, "lee");
  assert.deepEqual(town.replayPortfolio(s).snapshot(), s);
});

test("homes share a neighborhood block, survive a snapshot and move without changing identity", () => {
  const world = town.createWorld({ name: "demo/homes", host: false,
    houses: ["a", "b", "c"].map(id => ({ id: `house:${id}`, name: "Studio", neighborhood: id === "c" ? "Research" : "Product" })),
    people: [{ id: "pat", home: "house:a", avatar: "mona", script: "idle" }] });
  const block = id => {
    const { bx, bz } = world.plan.lots.get(`house:${id}`);
    return [bx, bz];
  };
  assert.deepEqual(block("a"), block("b"));
  assert.notDeepEqual(block("b"), block("c"));
  const pat = world.npc("pat");
  assert.equal(pat.lot, "house:a");
  const data = town.toState(world.model);
  data.people[0].home = "house:c";
  world.update(data);
  assert.equal(world.npc("pat"), pat);
  assert.equal(world.npc("pat").lot, "house:c");
  assert.equal(world.model.people.length, 1);
});

test("invalid reporting, effort allocation and forged execution evidence fail before admission", () => {
  const input = town.enterprisePortfolio();
  const p = find(input.actors, "devon").profile;
  p.reportsTo = ["lee"];
  assert.throws(() => town.definePortfolio(input), /Reporting cycle/);
  p.reportsTo = [];
  p.responsibilities = { implement: .6, analyze: .6 };
  assert.throws(() => town.definePortfolio(input), /profile/);
  p.responsibilities = {};
  const forged = { ...input.work[0], execution: { stage: "submitted" } };
  assert.throws(() => town.definePortfolio({ ...input, work: [forged, ...input.work.slice(1)] }), /Runtime evidence/);
});
