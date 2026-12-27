import assert from "node:assert/strict";
import test from "node:test";
import { governance } from "../src/engine/portfolio-governance.js";
import { createPortfolio } from "../src/engine/portfolio.js";

const organizations = [{ id: "town", owners: ["mayor"], members: ["resident"], baseRole: "read" }];
const teams = [
  { id: "engine", org: "town", parent: "product", members: ["dev"], grants: { city: "maintain" } },
  { id: "product", org: "town", members: ["lead"], grants: { city: "write", sdk: "write" } },
  { id: "layout", org: "town", parent: "engine", members: ["dev", "designer"] },
];
const repositories = [
  { id: "city", org: "town", grants: { dev: "triage", guest: "write" } },
  { id: "sdk", org: "town" },
];

test("children inherit parent access, not vice versa; outsiders have only explicit or public access", () => {
  const g = governance({ organizations, teams, repositories: [...repositories, { id: "docs", visibility: "public" }] });
  assert.deepEqual(g.members("product").sort(), ["designer", "dev", "lead"]);
  assert.equal(g.role("designer", "sdk"), "write");
  assert.equal(g.role("dev", "city"), "maintain");
  assert.equal(g.role("lead", "city"), "write");
  assert.equal(g.role("resident", "city"), "read");
  assert.equal(g.role("mayor", "sdk"), "admin");
  assert.equal(g.canManage("mayor", "town"), true);
  assert.equal(g.canManage("dev", "town"), false);
  assert.equal(g.canWrite("guest", "city"), true);
  assert.equal(g.role("guest", "sdk"), "none");
  assert.equal(g.role("guest", "docs"), "read");
  assert.equal(g.role("constructor", "city"), "none");
});

test("overlapping rules require unique eligible reviews, the matching owner and actual checks", () => {
  const g = governance({
    organizations: [{ ...organizations[0], rulesets: [{ branch: "main", approvals: 2, checks: ["ci"] }] }],
    teams,
    repositories: [{
      ...repositories[0], owners: ["product"], approvals: 1,
      codeOwners: [{ prefix: "src/", owners: ["engine"] }, { prefix: "src/ui/", owners: ["layout"] }],
      rulesets: [{ branch: "main", checks: ["lint"] }],
    }, repositories[1]],
  });
  const pr = { repo: "city", actor: "dev", path: "src/ui/main.js", passedChecks: ["lint"] };
  assert.equal(g.required(pr), 2);
  assert.equal(g.canMerge("mayor", pr, ["designer", "lead"]), false);
  pr.passedChecks.push("ci");
  assert.equal(g.canMerge("mayor", pr, ["lead", "guest"]), false);
  assert.equal(g.canMerge("mayor", pr, ["designer", "designer", "dev", "resident"]), false);
  assert.equal(g.canMerge("resident", pr, ["designer", "lead"]), false);
  assert.equal(g.canMerge("dev", pr, ["designer", "lead"]), true);
  assert.equal(g.canMerge("dev", { ...pr, path: "README" }, ["lead", "guest"]), true);
  const release = { ...pr, branch: "release", passedChecks: [] };
  assert.equal(g.required(release), 1);
  assert.equal(g.canMerge("lead", release, ["designer"]), true);
});

test("ruleset bypass is scoped to the targeted repositories and does not grant write", () => {
  const g = governance({
    organizations: [{ ...organizations[0], rulesets: [
      { repositories: ["city"], approvals: 2, checks: ["ci"], bypass: ["guest", "resident"], bypassTeams: ["engine"] },
      { approvals: 1 },
    ] }],
    teams, repositories,
  });

  const pr = { repo: "city", actor: "lead" };
  assert.equal(g.required(pr), 2);
  assert.equal(g.required({ ...pr, repo: "sdk" }), 1);
  assert.equal(g.canMerge("mayor", pr, ["guest", "dev"]), false);
  assert.equal(g.canMerge("resident", pr, ["dev"]), false);
  assert.equal(g.canMerge("guest", pr), false);
  assert.equal(g.canMerge("guest", pr, ["dev"]), true);
  assert.equal(g.canMerge("designer", pr, ["guest"]), true);
});

test("only a completed CI job satisfies a required ci check at runtime", () => {
  const sim = createPortfolio({
    actors: [{ id: "author" }],
    repositories: [{ id: "app", grants: { author: "write" }, rulesets: [{ checks: ["ci"] }] }],
    work: [0, 2].map(ci => ({ id: `job-${ci}`, actor: "author", repo: "app", effort: 1, ci })),
  });
  sim.run(8);
  const [skipped, checked] = sim.snapshot().work;
  assert.equal(skipped.phase, "review");
  assert.deepEqual(checked.passedChecks, ["ci"]);
  assert.equal(checked.phase, "done");
});

test("app installations never inherit human authority or satisfy reviews", () => {
  const g = governance({
    organizations, teams,
    repositories: [repositories[0], { ...repositories[1], grants: { bot: "admin" } }],
    actors: [{ id: "bot", kind: "app", installations: { city: "write" } }],
  });
  const work = { repo: "city", actor: "guest" };
  assert.equal(g.canMerge("bot", work), true);
  assert.equal(g.canApprove("bot", work), false);
  assert.equal(g.role("bot", "sdk"), "none");
  assert.equal(g.canManage("bot", "town"), false);
});

test("agent write grants and sponsor authority cannot supply independent approval", () => {
  const g = governance({
    organizations: [{ ...organizations[0], owners: ["mayor", "guest"], approvals: 1 }],
    teams, repositories, actors: [{ id: "guest", kind: "agent" }],
  });
  const work = { repo: "city", actor: "dev", execution: { owner: "lead" } };
  assert.equal(g.canWrite("guest", "city"), true);
  assert.equal(g.canManage("guest", "town"), false);
  assert.equal(g.canMerge("dev", work, ["lead", "guest"]), false);
  assert.equal(g.canMerge("dev", work, ["designer"]), true);
});

test("invalid hierarchy, cross-organization access and invalid approval counts fail closed", () => {
  const invalid = team => governance({ organizations, repositories, teams: [...teams, team] });
  assert.throws(() => invalid({ id: "loop", org: "town", parent: "loop" }), /cycle/);
  assert.throws(() => governance({
    organizations: [...organizations, { id: "other" }], repositories,
    teams: [...teams, { id: "vendor", org: "other", parent: "engine" }],
  }), /parent/);
  assert.throws(() => invalid({ id: "vendor", org: "town", grants: { missing: "admin" } }), /grant/);
  assert.throws(() => governance({ repositories: [{ id: "x", approvals: -1 }] }), /approval/);
  assert.equal(governance().canWrite("guest", "missing"), false);
});
