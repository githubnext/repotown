import assert from "node:assert/strict";
import { test } from "node:test";
import { calibrateEnterpriseCapacity } from "../scripts/empirical/enterprise-capacity.mjs";

const at = seconds => new Date(seconds * 1000).toISOString();
const H = 3600;
const directory = [
  { repository: "alpha/api", organization: "alpha", team: "core" },
  { repository: "alpha/web", organization: "alpha" },
  { repository: "beta/ml", organization: "beta" },
  { repository: "gamma/app", organization: "gamma" },
];
const design = { provenance: "synthetic", cutoff: at(10 * H), pools: ["gpu"], organizations: ["gamma"],
  authorizedLineage: true };

function attempt(id, repo, start, options = {}) {
  const { pool = "linux", event = "push", ...extra } = options;
  return { workflowClass: "build", run: { id, repository: { full_name: repo }, run_attempt: 1, event,
    created_at: at(start), run_started_at: at(start), updated_at: at(start + 100),
    status: "completed", conclusion: "success" }, total_count: 1,
    jobs: [{ id: `${id}-1`, run_id: id, run_attempt: 1, runner_pool: pool, created_at: at(start),
      started_at: at(start + 10), completed_at: at(start + 30), status: "completed", conclusion: "success" }], ...extra };
}

function panel(extra = {}) {
  let id = 0;
  const attempts = [];
  for (let h = 0; h < 12; h++) {
    attempts.push(attempt(++id, "alpha/api", h * H + 60), attempt(++id, "beta/ml", h * H, { event: "schedule" }));
    if (h % 2) attempts.push(attempt(++id, "alpha/web", h * H + 600));
  }
  attempts.push(attempt(++id, "gamma/app", 2 * H), attempt(++id, "gamma/app", 3 * H), attempt(++id, "alpha/api", 4 * H + 5, { pool: "gpu" }));
  return { design, directory, attempts,
    runnerGroups: [{ name: "commons", visibility: "all", runners: ["linux"] },
      { name: "gpu-runners", organization: "beta", visibility: "selected", repositories: ["beta/ml"], runners: ["gpu"] }],
    usage: [
      { date: at(H), organization: "alpha", repository: "alpha/api", sku: "linux", unitType: "minutes", quantity: 40, grossAmount: 40, netAmount: 10 },
      { date: at(H), organization: "beta", repository: "beta/ml", sku: "gpu", unitType: "minutes", quantity: 60, grossAmount: 480, netAmount: 480 },
      { date: at(11 * H), organization: "alpha", repository: "alpha/api", sku: "linux", unitType: "minutes", quantity: 5, grossAmount: 5, netAmount: 5 },
      { date: at(2 * H), organization: "gamma", sku: "linux", unitType: "minutes", quantity: 9, grossAmount: 9, netAmount: 9 },
    ], ...extra };
}

test("holds out whole organizations and future periods while fitting organization workloads", () => {
  const result = calibrateEnterpriseCapacity(panel());
  assert.deepEqual(result.holdout.repositories, ["gamma/app"]);
  assert.deepEqual(Object.keys(result.fit.organizations).sort(), ["alpha", "beta"]);
  assert.deepEqual(Object.keys(result.validation.organizations), ["gamma"]);
  assert.deepEqual(Object.keys(result.validation.later).sort(), ["alpha", "beta"]);
  const { alpha, beta } = result.fit.organizations;
  assert.equal(alpha.runs, 16);
  assert.equal(beta.scheduledShare, 1);
  assert.equal(beta.topOfHourShare, 1);
  assert.equal(alpha.resources.gross, 40);
  assert.equal(alpha.resources.included, 30);
  assert.equal(beta.resources.bySku.gpu.net, 480);
  assert.equal(result.validation.later.alpha.resources.net, 5);
  assert.equal(result.validation.organizations.gamma.resources.net, 9);
  assert.equal(result.runnerCommons.validation.repositories.build.runs, 2);
  assert.ok(result.unobservable.some(s => s.includes("GitHub-hosted")));
  assert.equal(result.sources.usage.provenance, "synthetic");
});

test("projects observable runner group configuration onto the enterprise schema", () => {
  const { configuration } = calibrateEnterpriseCapacity(panel());
  assert.deepEqual(configuration.groups.map(g => [g.id, g.owner, g.organizations, g.repositories]),
    [["commons", "enterprise", "all", "all"], ["gpu-runners", "beta", ["beta"], ["beta/ml"]]]);
  assert.deepEqual(configuration.access.ungrouped, {});
  assert.throws(() => calibrateEnterpriseCapacity(panel({ runnerGroups: [{ name: "x", organization: "beta",
    visibility: "selected", repositories: ["alpha/api"], runners: ["gpu"] }] })), /another organization/);
});

test("rejects inconsistent billing, unknown organizations and unauthorized agent usage", () => {
  const bad = panel();
  bad.usage[0].netAmount = 50;
  assert.throws(() => calibrateEnterpriseCapacity(bad), /Net billing exceeds gross/);
  assert.throws(() => calibrateEnterpriseCapacity(panel({ design: { ...design, organizations: ["delta"] } })), /Unknown held-out/);
  const agent = panel();
  /** @type {any} */ (agent.attempts[0]).agentUsage = { premiumRequests: 2 };
  assert.throws(() => calibrateEnterpriseCapacity(agent), /authorized GH-AW lineage/);
});
