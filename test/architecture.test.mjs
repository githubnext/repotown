import { test } from "node:test";
import assert from "node:assert/strict";
import { architectureSettings, createArchitecture, indexOfGraph, validateOperations } from "../src/engine/software/graph.js";
import { changeImpact, fitness } from "../src/engine/software/impact.js";
import { planChange, total } from "../src/engine/software/planning.js";
import { economicMetrics, landChange } from "../src/engine/software/evolution.js";
import { exposure } from "../src/engine/software/exposure.js";
import { architectureGate, restoreArchitecture, submitArchitecture } from "../src/engine/playbooks/architecture.js";

const edge = (from, to, fields = {}) => ({ from, to, kind: "interface", ...fields });
const op = (type, component = "id", fields = {}) => ({ component, type, ...fields });
const schema = op("schema", "id", { output: "text" });
const actor = { id: "ada", agent: false, team: "core" };
function fixture(overrides = {}) {
  const config = architectureSettings({ version: 1, components: [
    { id: "id", kind: "library", capabilities: ["parse"], size: 100, complexity: 4, contract: { output: "number" } },
    { id: "api", team: "core", size: 120 }, { id: "cli", team: "clients", size: 50 },
    { id: "web", team: "clients", size: 30 }, { id: "tests", kind: "test" }, { id: "manual", kind: "documentation" },
  ], structural: [edge("api", "id", { output: "number", range: "^1.0.0", propagate: true, requires: ["parse"] }),
    edge("cli", "id", { private: true }), edge("web", "api", { range: "^1.0.0" }),
    edge("tests", "api", { kind: "test" }), edge("manual", "api", { kind: "documentation" })],
  ...overrides });
  const graph = createArchitecture(config);
  function plan(operations, options = {}, who = actor) {
    return planChange(graph, config, { target: "issue", operations: validateOperations(operations), activities: ["analysis"],
      ...options }, who, graph.revision, 60, 100 * graph.revision);
  }
  function land(plan) {
    const head = `push:${graph.revision + 1}`;
    landChange(graph, plan, { head, pull: head, at: 100 * graph.revision + 80 });
    return graph.history.at(-1);
  }
  return { graph, config, plan, land, get: id => indexOfGraph(graph).components.get(id) };
}

test("versioned contracts absorb compatible changes; private access and re-exports carry distinct obligations", () => {
  const { graph, plan, land, get } = fixture();
  assert.deepEqual(changeImpact(graph, [op("implementation")]).required, ["cli"]);
  assert.deepEqual(changeImpact(graph, [op("interface", "id", { version: "1.1.0" })]).required, ["cli"]);
  const change = plan([schema]);
  assert.deepEqual(change.required, ["api", "cli", "web"]);
  assert.deepEqual(change.tests, ["tests"]);
  assert.deepEqual(change.documentation, ["manual"]);
  assert.deepEqual(change.causes.filter(e => e.required).map(e => e.distance), [1, 1, 2]);
  assert.equal(get("id").touches, 0);
  const hidden = plan([schema], { approach: "encapsulate" });
  assert.deepEqual(hidden.required, ["cli"]);
  assert(total(hidden.cost) < total(change.cost));
  land(hidden);
  assert.equal(get("id").contract.output, "number");
  assert.equal(get("id").contract.representation, "text");
  assert.equal(get("web").touches, 0);
  assert.equal(graph.structural.find(e => e.from === "cli").private, false);
  assert.deepEqual(plan([schema]).required, []);
  assert.equal(graph.evolution.length, 2);
});

test("removing a capability respects independent version pins without charging flexible clients", () => {
  const { graph, plan, land } = fixture({ structural: [
    edge("api", "id", { requires: ["print"], range: "^1.0.0" }),
    edge("cli", "id", { requires: ["parse"] }), edge("web", "id", { requires: ["print"] }),
  ] });
  land(plan([op("addCapability", "id", { capability: "print" })]));
  const remove = op("removeCapability", "id", { capability: "parse" });
  assert.deepEqual(plan([{ ...remove, version: "1.1.0" }]).required, ["cli"]);
  const change = land(plan([remove]));
  assert.deepEqual(change.required, ["api", "cli"]);
  assert.deepEqual(change.adapted, change.required);
  assert.equal(graph.structural.find(e => e.from === "api").range, "^2.0.0");
  assert(!change.touched.includes("web"));
});

test("reusing capabilities preserves earlier pins, requirements and re-exports on the merge base", () => {
  const { graph, config, plan, land } = fixture();
  const use = capability => op("addCapability", "api", { capability, other: "id" });
  land(plan(["read", "print", "write"].map(capability => op("addCapability", "id", { capability }))));
  const pending = plan([use("print"), use("write")], { approach: "reuse" });
  land(plan([use("read")], { approach: "reuse" }));
  land(pending);
  assert.deepEqual(graph.structural.find(e => e.from === "api"), edge("api", "id", {
    requires: ["parse", "read", "print", "write"], range: "^1.0.0", output: "number", propagate: true,
  }));
  assert.deepEqual(plan([op("removeCapability", "id", { capability: "parse" })]).required, ["api", "web"]);
  assert.deepEqual(restoreArchitecture(structuredClone(graph), config, graph.history.map(h => ({ id: h.head }))), graph);
});

test("an adapter preserves an old assumption until migration; retiring it is not a free consumer edit", () => {
  const { graph, plan, land, get } = fixture();
  land(plan([schema], { approach: "adapter" }));
  assert.equal(get("id").contract.output, "text");
  assert.equal(get("id").compatibility[0].output, "number");
  assert.deepEqual(plan([schema]).required, ["cli"]);
  const remove = plan([op("repay", "id", { debt: "obsolete" })], { adapt: "none" });
  assert(remove.required.includes("web"));
  land(remove);
  assert.equal(get("api").touches, 0);
  assert.equal(get("id").compatibility.length, 0);
  assert(graph.faults.some(f => f.component === "web"));
  const repair = land(plan([op("adapt", "api", { other: "id" })]));
  assert.equal(graph.faults.find(f => f.component === "api").fixed, repair.revision);
  assert(!graph.faults.find(f => f.component === "web").fixed);
});

test("a stronger path through a diamond reopens a cycle once; exact budgets do not invent truncation", () => {
  const { graph, plan } = fixture({ structural: [edge("api", "id"), edge("cli", "id", { propagate: true }),
    edge("api", "cli", { propagate: true }), edge("cli", "api", { propagate: true }), edge("web", "api")] });
  const result = changeImpact(graph, [schema]);
  assert.deepEqual(result.required, ["api", "cli", "web"]);
  assert.equal(plan([schema]).adapted.length, 3);
  assert(!changeImpact(graph, [schema], { limit: result.causes.length }).truncated);
  assert.deepEqual(changeImpact(graph, [schema], { limit: 2 }).diagnostics, ["edges"]);
  assert.deepEqual(changeImpact(graph, [schema], { depth: 1 }).diagnostics, ["depth"]);
  assert(!changeImpact(graph, [schema], { depth: 1 }).required.includes("web"));
});

test("a simultaneous implementation edit does not satisfy a contract; paid cycles bind the final versions", () => {
  const uses = (from, to) => edge(from, to, { range: "^1.0.0", propagate: true });
  const { graph, get, plan, land } = fixture({ structural: [uses("api", "id"), uses("cli", "id"),
    uses("cli", "api"), uses("api", "cli"), uses("web", "api"), uses("web", "cli")] });
  const edits = [schema, op("implementation", "cli")];
  const unpaid = plan(edits, { adapt: "none" });
  assert(unpaid.missed.includes("cli"));
  const change = land(plan(edits));
  assert.deepEqual(change.adapted, ["api", "cli", "web"]);
  assert.equal(get("web").touches, 1);
  for (const e of graph.structural) assert.equal(e.range, `^${get(e.to).contract.version}`);
  assert(graph.structural.every(e => e.range === "^2.0.0"));
});

test("an in-flight consumer is stale only if its immediate provider actually re-exported the change", () => {
  for (const adapt of ["known", "none"]) {
    const { graph, plan, land } = fixture();
    const web = plan([op("implementation", "web")]);
    const change = land(plan([schema], { adapt }));
    assert(change.required.includes("web"));
    submitArchitecture({ architecture: graph }, {}, web);
    if (adapt === "known") assert.partialDeepStrictEqual(web, { stale: change.revision, invalidated: ["web"] });
    else assert(!("stale" in web || "invalidated" in web));
  }
});

test("a scoped late repair follows only the extracted capability and leaves other obligations open", () => {
  const { graph, plan, land } = fixture({ structural: [edge("api", "id", { requires: ["parse", "print"] }),
    edge("api", "cli", { range: "^1.0.0" })] });
  land(plan([op("addCapability", "id", { capability: "print" })]));
  land(plan([op("extract", "id", { node: { id: "parser" }, capability: "parse" }),
    op("schema", "cli")], { adapt: "none" }));
  assert.deepEqual(graph.faults.map(f => f.provider), ["id", "cli"]);
  const fix = land(plan([op("adapt", "api", { other: "id" })]));
  const consumers = new Map(graph.structural.filter(e => e.from === "api").map(e => [e.to, e]));
  assert.deepEqual(consumers.get("id").requires, ["print"]);
  assert.deepEqual(consumers.get("parser").requires, ["parse"]);
  assert.equal(consumers.get("cli").range, "^1.0.0");
  assert.equal(graph.faults[0].fixed, fix.revision);
  assert(!graph.faults[1].fixed);
});

test("two extractions from one binding retain both destinations in CI, settlement and late repairs", () => {
  const rules = [{ id: "boundary", kind: "forbid", from: "api", to: "parser", mode: "required" }];
  for (const adapt of ["known", "none"]) {
    const { graph, plan, land } = fixture({ rules, structural: [edge("api", "id", { requires: ["parse", "print"] })],
      behavioral: [edge("api", "id", { kind: "request", probability: 1 })] });
    land(plan([op("addCapability", "id", { capability: "print" })]));
    const moves = ["parse", "print"].map(capability => op("extract", "id", { capability, node: { id: `${capability}r` } }));
    const split = plan([schema, ...moves], { adapt });
    assert.deepEqual(split.required, ["api"]);
    assert.equal(split.violations.length, Number(adapt === "known"));
    land(split);
    if (adapt === "none") {
      assert.deepEqual(graph.faults.map(f => f.destination), [undefined, "parser", "printr"]);
      const repair = plan([op("adapt", "api", { other: "id" })]);
      assert.equal(repair.violations[0].rule, "boundary");
      land(repair);
      assert(graph.faults.every(f => f.fixed));
    }
    assert.deepEqual(graph.structural.filter(e => e.from === "api").map(e => [e.to, e.requires]),
      [["parser", ["parse"]], ["printr", ["print"]]]);
    assert.deepEqual(graph.behavioral.map(e => e.to), ["parser", "printr"]);
  }
});

test("implicit assumptions are seeded, with forecast error rather than privileged certainty", () => {
  const { graph } = fixture({ structural: [edge("cli", "id", { implicit: true })] });
  const results = Array.from({ length: 1000 }, (_, seed) => {
    const ops = [op("implementation")], options = { uncertainty: .25, seed };
    const actual = changeImpact(graph, ops, options);
    assert.deepEqual(changeImpact(graph, ops, options), actual);
    assert.deepEqual(changeImpact(graph, ops, { ...options, visible: () => false }).required, []);
    return actual.required.length;
  });
  const n = results.filter(Boolean).length;
  assert(n > 190 && n < 310);
});

test("co-change search can suggest unnecessary paid work, without becoming a runtime path", () => {
  const { graph, plan, land } = fixture({ structural: [], evolution: [{ from: "id", to: "api", count: 5 }] });
  const base = plan([schema], { activities: [] });
  const patch = plan([schema], { activities: ["history"], adapt: "predicted" });
  assert.deepEqual(patch.required, []);
  assert.deepEqual(patch.adapted, ["api"]);
  assert(patch.cost.implementation > base.cost.implementation && patch.cost.comprehension > base.cost.comprehension);
  land(patch);
  assert.equal(graph.totals.unnecessary, 1);
  assert.equal(graph.behavioral.length, 0);
});

test("shortcuts save once, charge only on contact and earn payback only after actual later maintenance", () => {
  const { graph, plan, land } = fixture({ structural: [] });
  const before = plan([op("implementation")]);
  const after = land(plan([op("dependency", "id", { edge: edge("id", "cli", { private: true }), debt: "bypass" })]));
  const [debt] = graph.debt;
  assert.equal(debt.saved, before.cost.implementation - after.cost.implementation);
  assert.equal(debt.interest, 0);
  land(plan([op("implementation", "web")]));
  assert.equal(debt.interest, 0);
  const hit = land(plan([op("implementation")]));
  assert.equal(debt.interest, hit.interest);
  assert(debt.interest > 0);
  const fix = land(plan([op("repay")]));
  assert(fix.cost.remediation >= debt.principal);
  assert.equal(graph.structural[0].private, false);
  assert.equal(economicMetrics(graph).roi, -1);
  for (let i = 0; i < 40; i++) land(plan([op("implementation")]));
  assert(economicMetrics(graph).roi > 0);
  assert(graph.investments[0].payback > 0);
  assert.equal(graph.totals.interest, debt.interest);
});

test("failed interventions do not repay principal, create successors or commit dependent operations", () => {
  const { graph, plan, land } = fixture({ profiles: { agent: { refactoring: 0 } },
    debt: [{ kind: "mixed", components: ["id", "api"], principal: 90 }] });
  const failed = land(plan([op("split", "id", { node: { id: "new" } }), op("implementation", "new"),
    op("repay")], {}, { ...actor, agent: true }));
  assert.deepEqual(failed.outcomes, ["incomplete", "unavailable", "incomplete"]);
  assert(failed.predicted.includes("cli"));
  assert.deepEqual(failed.touched, []);
  assert.equal(graph.components.length, 6);
  assert.equal(graph.totals.principal, 90);
  assert(failed.cost.remediation > 0);
  land(plan([op("repay")]));
  assert.deepEqual(graph.debt[0].outstanding, ["api"]);
  const again = plan([op("repay")]);
  assert.deepEqual(again.payments, []);
  land(plan([op("repay", "api")]));
  assert.equal(graph.totals.principal, 0);
});

test("a conflicting extraction cannot redirect a caller to a different branch's component", () => {
  const { graph, get, plan, land } = fixture();
  const pending = plan([op("extract", "id", { node: { id: "part" }, capability: "parse" }),
    op("implementation", "part", { added: 100 })]);
  land(plan([op("add", "part", { node: { id: "part", kind: "test", size: 42 } })]));
  const change = land(pending);
  assert.deepEqual(change.outcomes, ["unavailable", "unavailable"]);
  assert.deepEqual(change.touched, []);
  assert.deepEqual(change.required, []);
  assert.equal(get("part").size, 42);
  assert.equal(get("api").touches, 0);
  assert.equal(graph.structural[0].to, "id");
  assert(!graph.faults.length);
});

test("a paid follow-up can migrate a missed caller after the original provider retired", () => {
  const { graph, plan, land } = fixture();
  land(plan([op("replace", "id", { node: { id: "next" }, compatible: true })]));
  land(plan([op("retire")], { adapt: "none" }));
  const fix = land(plan([op("adapt", "api", { other: "id" })]));
  assert.equal(graph.faults.find(f => f.component === "api").fixed, fix.revision);
  assert.equal(graph.structural.find(e => e.from === "api").to, "next");
  assert(!graph.faults.find(f => f.component === "cli").fixed);
});

test("an evolved snapshot can exceed initial size and surface bounds without relaxing intake validation", () => {
  const original = { id: "id", size: 1e9, complexity: 1e9, capabilities: Array.from({ length: 4096 }, (_, i) => `f${i}`) };
  const { graph, plan, land, config } = fixture({ components: [original], structural: [] });
  const capability = "g".repeat(128);
  land(plan([op("addCapability", "id", { capability, added: 4 }), op("deprecate", "id", { capability })]));
  assert.deepEqual(restoreArchitecture(structuredClone(graph), config, [{ id: "push:1" }]), graph);
  assert.throws(() => architectureSettings({ version: 1, components: [{ ...original, size: 1e9 + 4 }] }), /size/);
});

test("concurrent work retains its priced interest and partial payments conserve an odd principal", () => {
  const { graph, plan, land } = fixture({ structural: [], debt: [
    { kind: "mixed", components: ["id", "api"], principal: 91 },
    { kind: "cycle", components: ["id"], principal: 20 }] });
  const missing = land(plan([op("breakCycle", "id", { edge: edge("id", "cli") })]));
  assert.deepEqual(missing.outcomes, ["unavailable"]);
  assert.equal(graph.totals.principal, 111);
  const pending = plan([op("implementation", "api")]);
  land(plan([op("repay", "id", { debt: "mixed" })]));
  assert.equal(graph.totals.principal, 66);
  land(plan([op("repay", "api")]));
  assert.equal(graph.totals.principal, 20);
  const prior = graph.debt[0].interest;
  land(pending);
  assert.equal(graph.debt[0].interest - prior, pending.interest);
  assert.equal(graph.investments.at(-1).savings, 0);
  assert.equal(graph.totals.interest, graph.debt.reduce((sum, d) => sum + d.interest, 0));
});

test("extraction preserves identity and code volume; consolidation, replacement and staged migration rewire paid clients", () => {
  const { graph, plan, land, get } = fixture({ behavioral: [edge("api", "id", { kind: "request" })] });
  const split = land(plan([op("extract", "id", { node: { id: "parser" }, capability: "parse" })]));
  assert(split.required.includes("api"));
  assert.equal(get("id").size + get("parser").size, 100);
  assert.deepEqual(get("parser").capabilities, ["parse"]);
  assert.equal(get("parser").origin, "id");
  land(plan([op("merge", "parser", { other: "id" })]));
  assert.equal(get("id").size, 100);
  assert(get("parser").retired);
  assert.deepEqual(get("id").capabilities, ["parse"]);
  land(plan([op("replace", "id", { node: { id: "next" }, compatible: true })]));
  assert(get("id").migrating && get("next").migrating);
  assert.deepEqual(plan([op("repay")]).payments, []);
  assert.equal(indexOfGraph(graph).calls.get("api")[0].to, "id");
  land(plan([op("migrate", "api", { other: "next" })]));
  assert.equal(indexOfGraph(graph).calls.get("api")[0].to, "next");
  assert.equal(indexOfGraph(graph).outgoing.get("cli")[0].to, "id");
  land(plan([op("retire")]));
  assert(!get("next").migrating);
  assert.equal(indexOfGraph(graph).outgoing.get("cli")[0].to, "next");
  assert(get("id").retired);
  assert.equal(graph.totals.principal, 0);
});

test("fitness checks proposed dependency directions and scoped, expiring waivers without mutating the graph", () => {
  const { graph, plan } = fixture();
  const rules = [{ id: "dag", kind: "cycles", mode: "required" }, { id: "limit", kind: "depth", mode: "advisory", from: "id", max: 1 },
    { id: "back", kind: "forbid", mode: "required", from: "id", to: "web" }];
  const config = { rules, waivers: [{ rule: "dag", component: "id", until: 9, reason: "migration" }] };
  const propose = plan([op("dependency", "id", { edge: edge("id", "web") })], { adapt: "none" });
  const before = structuredClone(graph.structural);
  const warnings = fitness(graph, propose, config, 8);
  assert.deepEqual(warnings.map(w => w.reason), ["cycle", "depth", "forbid"]);
  assert.equal(warnings[0].waivedUntil, 9);
  assert(!fitness(graph, propose, config, 9).some(w => w.waivedUntil));
  assert.deepEqual(graph.structural, before);
  assert.deepEqual(fitness(graph, plan([op("encapsulate"), schema]), {
    rules: [{ id: "stable", kind: "compatible", mode: "required" }] }, 0), []);
});

test("protected path roots are checked without charging or claiming unchanged ancestors", () => {
  const rules = [{ id: "depth", kind: "depth", mode: "required", max: 1 },
    { id: "acyclic", kind: "cycles", mode: "required", from: "web" }];
  const { graph, plan } = fixture({ rules, structural: [edge("web", "api")] });
  const link = to => op("dependency", "api", { edge: edge("api", to) });
  const patch = plan([link("id")]);
  assert.deepEqual(patch.violations, [{ rule: "depth", component: "web", reason: "depth", mode: "required" }]);
  assert.deepEqual(patch.adapted, []);
  assert.deepEqual(plan([link("web")]).violations.map(v => v.rule), ["acyclic"]);
  assert(fitness(graph, patch, { rules, limit: 1 }, 0).some(v => v.reason === "truncated"));
});

test("fitness uses default districts on new nodes and checks both owners on a runtime inversion", () => {
  const call = edge("api", "id", { kind: "request" });
  const { plan } = fixture({ components: [{ id: "api", owners: ["ada"] }, { id: "id", owners: ["bea"] }],
    structural: [], behavioral: [call], rules: [
      { id: "storage", kind: "forbid", mode: "required", from: "api", to: "db" },
      { id: "owners", kind: "owners", mode: "required" },
    ] });
  const create = op("add", "storage", { node: { id: "storage", domain: "db" } });
  const link = op("dependency", "api", { edge: edge("api", "storage") });
  assert.deepEqual(plan([create, link]).violations.map(v => v.rule), ["storage"]);
  const invert = op("invert", "api", { edge: call, graph: "behavioral" });
  assert.deepEqual(plan([invert]).violations.map(v => [v.rule, v.component]), [["owners", "id"]]);
});

test("compatibility rules cover paid re-exports, including late repairs, but not forecasts", () => {
  const rules = [{ id: "stable", kind: "compatible", mode: "required", from: "api" }];
  const { graph, plan, land, get } = fixture({ rules });
  const patch = plan([schema]);
  assert.deepEqual(patch.violations.map(v => v.component), ["api"]);
  const unpaid = plan([schema], { adapt: "none" });
  assert(unpaid.predicted.includes("api"));
  assert.deepEqual(unpaid.violations, []);
  land(unpaid);
  const repair = plan([op("adapt", "api", { other: "id" })]);
  assert.deepEqual(repair.violations, patch.violations);
  assert(!graph.faults.some(f => f.fixed));
  assert.equal(get("api").contract.version, "1.0.0");
});

test("a new re-export on the base can block a previously compatible patch without rewriting it", () => {
  const rules = [{ id: "stable", kind: "compatible", mode: "required", from: "api" }];
  const { graph, config, plan, land } = fixture({ rules, structural: [edge("api", "id", { kind: "import", private: true })] });
  const ctx = { architecture: graph, config: { architecture: config }, seed: 1, model: { name: "test" }, now: 100 };
  const head = "branch", patch = { head, architecture: { ...plan([schema]), check: { head, ran: ["stable"], revision: 0 } } };
  assert.equal(architectureGate(ctx, patch), null);
  const before = structuredClone(patch);
  land(plan([op("dependency", "api", { edge: edge("api", "id", { range: "^1.0.0", propagate: true }) })]));
  assert.match(architectureGate(ctx, patch), /incompatible after base change/);
  assert.deepEqual(patch, before);
});

test("architecture checks see new consumer links from extraction, replacement and duplicate repayment", () => {
  const forbid = to => ({ id: "boundary", kind: "forbid", mode: "required", from: "api", to });
  const { graph, plan, land } = fixture({ rules: [forbid("parser")] });
  const move = op("extract", "id", { capability: "parse", node: { id: "parser" } });
  const split = plan([move]);
  assert.deepEqual(split.violations.map(v => v.component), ["api"]);
  assert.deepEqual(fitness(graph, split, { rules: [forbid("id")] }, 0), []);
  const replace = plan([op("replace", "id", { node: { id: "parser" } })]);
  assert.deepEqual(replace.violations, split.violations);
  const skipped = plan([move], { adapt: "none" });
  assert.deepEqual(skipped.violations, []);
  land(skipped);
  assert.deepEqual(plan([op("adapt", "api", { other: "id" })]).violations, split.violations);
  assert(!graph.structural.some(e => e.from === "api" && e.to === "parser"));

  const copy = fixture({ rules: [forbid("id")], structural: [] });
  copy.land(copy.plan([op("duplicate", "api", { other: "id", capability: "parse" })]));
  assert.deepEqual(copy.plan([op("repay", "api")]).violations, split.violations);
});

test("generation speed changes initial labor, not the persistence of generated maintenance obligations", () => {
  const { graph, plan, land, get, config } = fixture();
  const agent = { ...actor, agent: true }, ops = [op("implementation", "id", { added: 200 })];
  const human = plan(ops);
  assert.deepEqual(plan(ops, {}, agent).cost, human.cost);
  config.profiles = { agent: { speed: 3, maintenance: 2 } };
  const generated = land(plan(ops, {}, agent));
  assert(generated.cost.implementation < human.cost.implementation);
  assert.equal(get("id").generatedLines, 200);
  land(plan([op("implementation", "id", { added: 0 })], {}, agent));
  assert(economicMetrics(graph).lifetimeGeneratedCost > generated.cost.implementation);
  land(plan([op("simplify", "id", { removed: 250 })]));
  assert.equal(get("id").generatedLines, 0);
});

test("new implementations increase the code stock; moving generated code does not count as new work", () => {
  const { graph, plan, land, get } = fixture({ structural: [] });
  const agent = { ...actor, agent: true };
  land(plan([op("add", "util", { node: { id: "util", size: 80 } }),
    op("replace", "id", { node: { id: "next", size: 120 } })], {}, agent));
  land(plan([op("extract", "util", { node: { id: "helper", size: 20 } }), op("retire")]));
  assert.equal(get("next").generatedLines, 120);
  assert.equal(get("helper").generatedLines, 20);
  assert.equal(get("util").generatedLines, 60);
  assert.equal(graph.totals.added, 200);
  assert.equal(graph.totals.removed, 100);
  assert.equal(graph.components.filter(c => !c.retired).reduce((n, c) => n + c.size, 0), 400);
});

test("only behavioral paths expose routed requests, with shared faults counted once and builds isolated from later repairs", () => {
  const { graph, config, plan, land } = fixture({ structural: [edge("api", "id")],
    behavioral: [edge("web", "api", { kind: "request", probability: .5 }), edge("web", "api", { kind: "event", probability: .1 }),
      edge("cli", "api", { kind: "flow" }), edge("api", "web", { kind: "failure" })],
    routes: [{ component: "web", cohort: "standard", share: .8 }, { component: "cli", cohort: "batch" }] });
  land(plan([schema], { adapt: "none" }));
  const build = exposure(graph, config);
  assert.deepEqual(build.batch, []);
  assert.deepEqual(build.standard, [{ fault: 0, share: .4 }]);
  assert(exposure(graph, { ...config, limit: 1 }).truncated);
  land(plan([op("adapt", "api")]));
  assert.deepEqual(exposure(graph, config).standard, []);
  assert.deepEqual(build.standard, [{ fault: 0, share: .4 }]);
});

test("a stronger detour cannot hide a shorter runtime path within the depth budget", () => {
  const links = [edge("cli", "api", { kind: "failure" }), edge("tests", "api", { kind: "flow", probability: .4 }),
    edge("tests", "cli", { kind: "failure" }), edge("web", "tests", { kind: "failure" })];
  for (const behavioral of [links, links.toReversed()]) {
    const { graph, config, plan, land } = fixture({ structural: [edge("api", "id")], behavioral,
      routes: [{ component: "web", cohort: "standard" }], depth: 2 });
    land(plan([schema], { adapt: "none" }));
    const build = exposure(graph, config);
    assert(build.truncated);
    assert.deepEqual(build.standard, [{ fault: 0, share: .4 }]);
    assert.deepEqual(exposure(graph, { ...config, depth: 3 }).standard, [{ fault: 0, share: 1 }]);
  }
});

test("saved histories reject stale heads, invalid fault links, contract lineage and debt balances", () => {
  const { graph, config, plan, land } = fixture();
  land(plan([schema], { approach: "adapter", adapt: "none" }));
  const restore = g => restoreArchitecture(g, config, [{ id: "push:1" }]);
  assert.deepEqual(restore(structuredClone(graph)), graph);
  for (const corrupt of [
    g => { g.history[0].head = "unmerged"; }, g => { g.debt[0].interest = -1; },
    g => { g.faults[0].component = "unobserved"; }, g => { g.components[0].compatibility[0].version = "oops"; },
    g => { g.history[0].causes[0].to = "unobserved"; }, g => { delete g.totals.comprehension; },
  ]) {
    const copy = structuredClone(graph);
    corrupt(copy);
    assert.throws(() => restore(copy));
  }
});
