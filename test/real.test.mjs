import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:http";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { format } from "node:util";
import { CITY_PREFIX, COMPILE_PREFIX, EPISODE_INTERVAL, LIMITS, ghAwCompiler, TRIGGER_TTL, checksOf, checkWrite, cityTriggers, createRealCity, labelsIn, planAction, toCityData, traced, triggersOf } from "../src/server/real.mjs";
import C from "../public/engine/city.js";
import { tcpAddress } from "./address.mjs";
import { live, readToken } from "../src/engine/real.js";

const REPO = "octo/city";
const fixture = () => ({
  repo: { nameWithOwner: REPO, url: "https://github.com/octo/city", defaultBranchRef: { name: "main" } },
  login: "octocat",
  issues: [
    { number: 1, title: "Fix the parser", state: "OPEN", assignees: [{ login: "octocat" }], labels: [{ name: "bug" }], url: "https://github.com/octo/city/issues/1", createdAt: "2026-01-01T10:00:00Z", updatedAt: "2026-01-02T10:00:00Z" },
    { number: 2, title: "Old idea", state: "CLOSED", assignees: [{ login: "someone" }], labels: [], url: "https://github.com/octo/city/issues/2", createdAt: "2026-01-01T09:00:00Z", updatedAt: "2026-01-03T10:00:00Z" },
    { number: 3, title: "Let Copilot do it", state: "OPEN", assignees: [{ login: "Copilot" }], labels: [], url: "https://github.com/octo/city/issues/3", createdAt: "2026-01-04T09:00:00Z", updatedAt: "2026-01-04T09:00:00Z" },
  ],
  pulls: [
    { number: 4, title: "Parser fix", state: "OPEN", isDraft: false, additions: 10, deletions: 2, author: { login: "someone" }, url: "https://github.com/octo/city/pull/4", headRefName: "fix", reviewDecision: "APPROVED",
      statusCheckRollup: [{ __typename: "CheckRun", status: "COMPLETED", conclusion: "SUCCESS" }], closingIssuesReferences: [{ number: 1 }], updatedAt: "2026-01-05T10:00:00Z" },
    { number: 5, title: "WIP", state: "OPEN", isDraft: true, additions: 1, deletions: 0, author: { login: "octocat" }, url: "https://github.com/octo/city/pull/5", headRefName: "wip", statusCheckRollup: [], updatedAt: "2026-01-05T11:00:00Z" },
    { number: 6, title: "Landed", state: "MERGED", isDraft: false, additions: 3, deletions: 3, author: { login: "octocat" }, url: "https://github.com/octo/city/pull/6", headRefName: "landed", statusCheckRollup: [], mergedAt: "2026-01-03T12:00:00Z", updatedAt: "2026-01-03T12:00:00Z" },
  ],
  runs: [
    { databaseId: 100, workflowName: "CI", workflowDatabaseId: 10, status: "in_progress", conclusion: "", headBranch: "main", event: "push", url: "https://github.com/octo/city/actions/runs/100", createdAt: "2026-01-05T12:00:00Z", updatedAt: "2026-01-05T12:01:00Z" },
    { databaseId: 99, workflowName: "CI", workflowDatabaseId: 10, status: "completed", conclusion: "failure", headBranch: "main", event: "push", url: "https://github.com/octo/city/actions/runs/99", createdAt: "2026-01-04T12:00:00Z", updatedAt: "2026-01-04T12:01:00Z" },
    { databaseId: 98, workflowName: "Triage", workflowDatabaseId: 11, status: "completed", conclusion: "success", headBranch: "main", event: "issues", url: "https://github.com/octo/city/actions/runs/98", createdAt: "2026-01-04T13:00:00Z", updatedAt: "2026-01-04T13:01:00Z" },
  ],
  workflows: [
    { id: 10, name: "CI", path: ".github/workflows/ci.yml", state: "active" },
    { id: 11, name: "Triage", path: ".github/workflows/triage.lock.yml", state: "active" },
  ],
  labels: [{ name: "bug", color: "D73A4A" }, { name: "docs", color: "nothex" }, { name: "" }],
  yaml: { 10: "name: CI\non:\n  push:\n    branches: [main]\n  pull_request:\njobs: {}\n" },
  files: { ".github/workflows/triage.md": "---\non: issues\nsafe-outputs:\n  add-labels:\n---\n\n# Triage\n" },
});
const BLOB = "b".repeat(40), HEAD = "c".repeat(40);

// A gh stand-in that answers the reads from the fixture and records every write.
function fakeGh(raw = fixture()) {
  const calls = [];
  const run = async args => {
    calls.push(args);
    if (args[0] === "api" && args[1] === "rate_limit") return JSON.stringify({ resources: raw.resources });
    const [a, b] = args;
    if (a === "api" && b.startsWith(`repos/${REPO}/deployments`)) return "[]";
    if (a === "api" && b.startsWith(`repos/${REPO}/releases?`)) return JSON.stringify(raw.releases ?? []);
    if (a === "api" && b === `repos/${REPO}/pages`) throw new Error("HTTP 404");
    if (a === "api" && b.startsWith(`repos/${REPO}/code-scanning/alerts?`)) {
      if (!raw.codeScanning) throw new Error("HTTP 403: Resource not accessible by integration");
      return JSON.stringify(raw.codeScanning);
    }
    if (a === "api" && b.startsWith(`repos/${REPO}/actions/secrets?`) && raw.secrets) return JSON.stringify(raw.secrets);
    if (a === "api" && b.startsWith(`repos/${REPO}/actions/variables?`) && raw.variables) return JSON.stringify(raw.variables);
    if (a === "api" && /\/contents\//.test(b)) {
      const path = b.split("/contents/")[1].split("?")[0];
      return JSON.stringify(path in raw.files ? { type: "file", sha: BLOB, content: Buffer.from(raw.files[path]).toString("base64") } : {});
    }
    if (a === "api" && /\/git\/ref\/heads\//.test(b)) return JSON.stringify({ object: { sha: HEAD } });
    if (a === "api" && !b.startsWith("--method=")) return `${raw.login}\n`;
    if (a === "api") return "{}";
    if (a === "pr" && b === "create") return "https://github.com/octo/city/pull/8\n";
    if (a === "repo") return JSON.stringify(raw.repo);
    if (b === "list") return JSON.stringify({ issue: raw.issues, pr: raw.pulls, run: raw.runs, workflow: raw.workflows, label: raw.labels }[a]);
    if (a === "workflow" && b === "view") return raw.yaml[args[2]] ?? "";
    if (a === "issue" && b === "create") return "https://github.com/octo/city/issues/7\n";
    return "";
  };
  return { run, calls, writes: () => calls.filter(c => !((c[0] === "api" && !c[1].startsWith("--method=")) || c[0] === "repo" || c[1] === "list" || c[1] === "view")) };
}

test("live town batches issue relationships and keeps cross-repo closures distinct from local flags", async () => {
  const raw = fixture(), gh = fakeGh(raw);
  Object.assign(raw.issues[0], { id: "node1" });
  Object.assign(raw.pulls[0], { closingIssuesReferences: [{ number: 1, repository: { owner: { login: "other" }, name: "city" } }, { number: 3 }],
    body: "Closes #3, see #2", reviewRequests: [{ login: raw.login }, { slug: "team-name" }] });
  const city = createRealCity({ repo: REPO, run: async args => {
    if (args[1] !== "graphql") return gh.run(args);
    assert.ok(args.includes("ids[]=node1"));
    return JSON.stringify({ data: { nodes: [{ id: "node1", parent: { number: 2 }, blockedBy: { nodes: [{ number: 3 }] },
      closedByPullRequestsReferences: { nodes: [{ number: 88 }] } }] } });
  } });
  await city.poll();
  const { byId } = C.normalize(city.state().data);
  assert.deepEqual(byId.get("issue-1").related.map(r => r.id || r.url), ["issue-2", "issue-3", "https://github.com/octo/city/pull/88"]);
  assert.ok(byId.get("issue-2").related.some(r => r.relation === "subIssue"));
  const pull = byId.get("pull-4");
  assert.equal(pull.closes, "issue-3");
  assert.deepEqual(pull.related.map(r => [r.relation, r.ref]), [["closes", "#3"], ["closes", "other/city#1"], ["mentions", "#2"]]);
  assert.deepEqual(pull.reviewers, ["mona", "team"]);
});

test("either low API budget throttles polls; exhaustion preserves the snapshot until reset", async () => {
  let t = 0;
  const raw = fixture(), gh = fakeGh(raw);
  const city = createRealCity({ repo: REPO, run: gh.run, interval: 1000, now: () => t });
  const core = { limit: 100, remaining: 10, reset: 60 };
  const graphql = { limit: 5000, remaining: 501, reset: 20 };
  raw.resources = { core, graphql };
  await city.poll();
  const first = city.state(), calls = gh.calls.length;
  assert.deepEqual(first.rateLimits, { rest: { ...core, low: true }, graphql: { ...graphql, low: false } });
  assert.ok(first.data);
  t = 3999; await city.poll();
  assert.equal(gh.calls.length, calls);
  core.remaining = 90; graphql.remaining = 499;
  t = 4000; await city.poll();
  assert.equal(city.state().rateLimits.graphql.low, true);
  assert.equal(city.state().version, first.version);
  const second = gh.calls.length;
  t = 5000; await city.poll();
  assert.equal(gh.calls.length, second);
  graphql.remaining = 0;
  t = 8000; await city.poll();
  assert.equal(gh.calls.length, second + 1, "only the budget probe runs");
  assert.equal(city.state().rateLimits.graphql.remaining, 0);
  assert.match(city.state().error, /paused/);
  assert.equal(city.state().updated, new Date(4000).toISOString());
  assert.deepEqual(city.state().data, first.data);
  t = 19999; await city.poll();
  assert.equal(gh.calls.length, second + 1);
  graphql.remaining = 5000; graphql.reset = 80;
  t = 20000; await city.poll();
  assert.equal(city.state().error, "");
  assert.equal(city.state().rateLimits.graphql.low, false);
  t += 1000; await city.poll();
  assert.equal(city.state().updated, new Date(t).toISOString());
});

test("live deployments link to the environment, not its REST endpoint, and optional reads do not block the city", async () => {
  const gh = fakeGh();
  let allowed = true;
  const run = async args => {
    if (args[0] === "api" && args[1].startsWith(`repos/${REPO}/deployments`)) {
      if (!allowed) throw new Error("HTTP 403");
      if (args[1].startsWith(`repos/${REPO}/deployments/42/statuses?`)) return JSON.stringify([{ state: "success", environment_url: "https://city.example.org/" }]);
      return JSON.stringify([{ id: 42, environment: "github-pages", url: "https://api.github.com/repos/octo/city/deployments/42" }]);
    }
    return gh.run(args);
  };
  const city = createRealCity({ repo: REPO, run });
  await city.poll();
  assert.equal(city.state().data.deployments[0].url, "https://city.example.org/");
  allowed = false;
  await city.poll();
  assert.equal(city.state().error, "");
  assert.deepEqual(city.state().data.deployments, []);
  assert.ok(city.state().data.issues.length);
});

test("live Shipyard shows published previews but not drafts, download URLs or unbounded notes", async () => {
  const gh = fakeGh({ ...fixture(), releases: [
    { id: 8, tag_name: "v2", draft: true, body: "Unpublished" },
    { id: 7, tag_name: "v2-rc", prerelease: true, body: "x".repeat(5000), assets: [{ url: "https://example.org/bundle" }] },
  ] });
  const city = createRealCity({ repo: REPO, run: gh.run });
  await city.poll();
  const { releases } = city.state().data;
  assert.equal(releases.length, 1);
  assert.equal(releases[0].state, "prerelease");
  assert.equal(releases[0].id, "release-7");
  assert.equal(releases[0].notes.length, 4000);
  assert.equal(releases[0].assets, 1);
  assert.doesNotMatch(JSON.stringify(releases), /Unpublished|example\.org/);
});

test("personal notifications stay outside the town, respect rooms and survive a failed read", async () => {
  let t = 0, room = false, reads = 0;
  const gh = fakeGh();
  const city = createRealCity({ repo: REPO, now: () => t, room: () => room, run: async args => {
    if (args[1] !== `repos/${REPO}/notifications?all=false&per_page=50`) return gh.run(args);
    if (++reads > 1) throw new Error("HTTP 403");
    const thread = { id: "23", unread: true, reason: "review_requested", updated_at: "2026-02-01T12:00:00Z",
      subject: { type: "PullRequest", title: "Parser fix", url: `https://api.github.com/repos/${REPO}/pulls/4`, latest_comment_url: "private" } };
    return JSON.stringify([thread, { ...thread, unread: false }, { ...thread, id: "bad" }]);
  } });
  await city.poll();
  const first = city.state();
  assert.equal("notifications" in first.data, false);
  assert.deepEqual(first.notifications.items, [{ id: "23", updated: "2026-02-01T12:00:00Z", reason: "review_requested",
    type: "PullRequest", title: "Parser fix", target: "pull-4" }]);
  await city.poll();
  room = true;
  t += 60000;
  await city.poll();
  assert.equal("notifications" in city.state(), false);
  assert.equal(reads, 1);
  room = false;
  await city.poll();
  assert.deepEqual(city.state().notifications, { ...first.notifications, unavailable: true });
  assert.equal(city.state().error, "");
  assert.equal(city.state().version, first.version);
});

test("live Actions secrets and variables fill the bank by name, and towns without admin access show none", async () => {
  const gh = fakeGh({ ...fixture(),
    secrets: { total_count: 2, secrets: [{ name: "NPM_TOKEN", updated_at: "2026-01-02T00:00:00Z" }, { name: "bad name" }] },
    variables: { total_count: 1, variables: [{ name: "REGION", value: "eu-west", updated_at: "2026-01-03T00:00:00Z" }] } });
  const city = createRealCity({ repo: REPO, run: gh.run });
  await city.poll();
  assert.deepEqual([city.state().data.secrets, city.state().data.variables], [
    [{ name: "NPM_TOKEN", updatedAt: "2026-01-02T00:00:00Z" }], [{ name: "REGION", value: "eu-west", updatedAt: "2026-01-03T00:00:00Z" }]]);
  assert.equal(C.createWorld(city.state().data, { seed: 1 }).model.byId.get("actions:secrets").secrets.length, 1);
  const denied = createRealCity({ repo: REPO, run: fakeGh().run });
  await denied.poll();
  assert.deepEqual([denied.state().data.secrets, denied.state().data.variables], [undefined, undefined]);
});

test("live code scanning alerts become hazard plots, and towns without access show none", async () => {
  const gh = fakeGh({ ...fixture(), codeScanning: [
    { number: 4, state: "open", html_url: "https://github.com/octo/city/security/code-scanning/4", tool: { name: "CodeQL" },
      rule: { id: "js/xss", description: "Reflected cross-site scripting", severity: "error", security_severity_level: "high" },
      most_recent_instance: { location: { path: "src/app.js", start_line: 9 }, message: { text: "User input reaches HTML." } } },
    { number: 2, state: "dismissed", rule: { id: "js/unused", severity: "unknown" } },
    { number: -1, state: "open" },
  ] });
  const city = createRealCity({ repo: REPO, run: gh.run });
  await city.poll();
  assert.deepEqual(city.state().data.codeScanning, [
    { id: "scan-4", number: 4, title: "Reflected cross-site scripting", state: "open", severity: "high", rule: "js/xss", tool: "CodeQL",
      path: "src/app.js", line: 9, message: "User input reaches HTML.", url: "https://github.com/octo/city/security/code-scanning/4" },
    { id: "scan-2", number: 2, title: "js/unused", state: "dismissed", rule: "js/unused" },
  ]);
  const denied = createRealCity({ repo: REPO, run: fakeGh().run });
  await denied.poll();
  assert.equal(denied.state().data.codeScanning, undefined);
  assert.ok(denied.state().data.issues.length);
});

test("live stars come from the existing repository metadata request", async () => {
  const raw = fixture(), gh = fakeGh(raw);
  raw.repo.stargazerCount = 0;
  const city = createRealCity({ repo: REPO, run: gh.run });
  await city.poll();
  const views = gh.calls.filter(c => c[0] === "repo" && c[1] === "view");
  assert.equal(views.length, 1);
  assert.ok(views[0].at(-1).split(",").includes("stargazerCount"));
  assert.equal(city.state().data.stars, 0);
});

test("star and unstar use the signed-in account and refresh its state without sharing it", async () => {
  const raw = fixture(), gh = fakeGh(raw);
  Object.assign(raw.repo, { stargazerCount: 7, viewerHasStarred: true });
  const run = async args => {
    if (args[0] === "api" && args[2] === `user/starred/${REPO}`) {
      raw.repo.viewerHasStarred = args[1] === "--method=PUT";
      raw.repo.stargazerCount += raw.repo.viewerHasStarred ? 1 : -1;
    }
    return gh.run(args);
  };
  const city = createRealCity({ mode: "write", repo: REPO, run });
  await city.poll();
  assert.ok(gh.calls.find(c => c[0] === "repo").at(-1).split(",").includes("viewerHasStarred"));
  assert.equal(city.state().starred, true);
  assert.equal("starred" in city.state().data, false);
  await assert.rejects(city.act({ type: "repo.star", starred: "false" }), { status: 400 });
  for (const starred of [false, true]) {
    const { state } = await city.act({ type: "repo.star", starred });
    assert.equal(state.starred, starred);
    assert.equal(state.data.stars, starred ? 7 : 6);
  }
  assert.deepEqual(gh.writes(), [["api", "--method=DELETE", "user/starred/octo/city"], ["api", "--method=PUT", "user/starred/octo/city"]]);
});

test("live links use GH_HOST before polling and when gh omits the repository URL", async () => {
  const raw = fixture();
  delete raw.repo.url;
  const city = createRealCity({ repo: REPO, run: fakeGh(raw).run, env: { GH_HOST: "git.example.org" } });
  assert.equal(city.state().url, `https://git.example.org/${REPO}`);
  await city.poll();
  assert.equal(city.state().data.branch.url, `https://git.example.org/${REPO}/tree/main`);
});

test("toCityData maps GitHub state to valid city data that links every building to github.com", () => {
  const { data, dispatch, branch } = toCityData(fixture());
  const model = C.normalize(data);
  assert.equal(branch, "main");
  assert.equal(data.branch.status, "running");
  assert.deepEqual(data.issues.map(i => [i.id, i.state, i.assignee ?? ""]), [["issue-1", "open", "mona"], ["issue-2", "closed", "ducky"], ["issue-3", "open", "copilot"]]);
  assert.deepEqual(data.pulls.map(p => [p.id, p.state, p.checks ?? "", p.author ?? "", p.closes ?? ""]),
    [["pull-4", "open", "success", "ducky", "issue-1"], ["pull-5", "draft", "", "mona", ""], ["pull-6", "merged", "success", "mona", ""]]);
  assert.deepEqual(data.runs.map(r => [r.id, r.status]), [["run-100", "running"]]);
  assert.deepEqual(data.agents.map(a => [a.id, a.status]), [["agent-11", "success"]]);
  assert.deepEqual(dispatch.get("agent-11"), { workflow: 11, name: "Triage", source: ".github/workflows/triage.md" });
  assert.equal(dispatch.get("run-100").source, ".github/workflows/ci.yml");
  for (const e of [...data.issues, ...data.pulls, ...data.runs, ...data.agents]) assert.match(e.url, /^https:\/\/github\.com\/octo\/city\//);
  assert.equal(data.branch.url, "https://github.com/octo/city/tree/main");
  assert.ok(!JSON.stringify(data).includes("octocat") && !JSON.stringify(data).includes("someone"), "logins never reach the data");
  assert.equal(model.byId.get("pull-4").closes, "issue-1");
  assert.equal(model.byId.get("pull-4").branch, "fix");
});

test("live CI keeps the default branch result separate from newer PR runs", () => {
  const raw = fixture();
  raw.runs[0].headBranch = "fix";
  const { data } = toCityData(raw);
  assert.equal(data.branch.status, "failure");
  assert.equal(data.runs[0].for, "pull-4");
});

test("triggersOf reads a workflow's on: triggers in every YAML form, and cityTriggers maps them to the city's", () => {
  assert.deepEqual(triggersOf("name: CI\non: push\n"), ["push"]);
  assert.deepEqual(triggersOf("on: [push, 'workflow_dispatch'] # manual too\n"), ["push", "workflow_dispatch"]);
  assert.deepEqual(triggersOf("on:\n  pull_request:\n    types:\n      - ready_for_review\n"), ["ready_for_review"]);
  assert.deepEqual(triggersOf("on: {pull_request: {types: [ready_for_review]}, push: {}}"), ["ready_for_review", "push"]);
  assert.deepEqual(triggersOf('on: {"pull_request":{branches: [main], types: [opened, ready_for_review]}}'), ["pull_request", "ready_for_review"]);
  assert.deepEqual(triggersOf("on:\n  pull_request:\n    types: [opened, ready_for_review]\n  push:\n"), ["pull_request", "ready_for_review", "push"]);
  assert.deepEqual(triggersOf('"on": {push: {branches: [a, b]}, schedule: [{cron: "0 0 * * *"}]}'), ["push", "schedule"]);
  assert.deepEqual(triggersOf("true:\n  - Push\n  # - issues\n  - pull_request_target\njobs:\n  build:\n"), ["push", "pull_request_target"]);
  assert.deepEqual(triggersOf("on:\n  workflow_dispatch:\n    inputs:\n      tag:\n        required: true\n\n  schedule:\n    - cron: '0 0 * * *'\npermissions: {}\n"), ["workflow_dispatch", "schedule"]);
  assert.equal(triggersOf("jobs:\n  on: push\n"), null, "only a top-level on: counts");
  assert.equal(triggersOf(""), null);
  assert.deepEqual(cityTriggers(["push", "workflow_dispatch"]), ["push", "workflow_dispatch"]);
  const supported = ["pull_request_target", "issue_comment", "gollum", "watch"];
  assert.deepEqual(cityTriggers([...supported, "unknown", "unlisted"]), [...supported, "workflow_call"]);
  assert.equal(cityTriggers(null), null);
  assert.equal(cityTriggers([]), null);
});

test("Actions runs carry their real triggers, and Run workflow plans only for workflow_dispatch", () => {
  const raw = { ...fixture(), triggers: { 10: ["push", "pull_request_target"] } };
  const { data, dispatch } = toCityData(raw);
  assert.deepEqual(data.runs[0].workflow, { on: ["push", "pull_request_target"] });
  assert.equal(dispatch.get("run-100").dispatchable, false);
  assert.deepEqual(C.normalize(data).byId.get("run-100").workflow.on, ["push", "pull_request_target"]);
  assert.throws(() => planAction({ type: "workflow.dispatch", id: "run-100" }, { repo: REPO, snapshot: snapshotOf(raw) }),
    { status: 409, message: /CI has no workflow_dispatch trigger/ });
  const manual = { ...fixture(), triggers: { 10: ["workflow_dispatch"] } };
  assert.deepEqual(planAction({ type: "workflow.dispatch", id: "run-100" }, { repo: REPO, snapshot: snapshotOf(manual) }), [["workflow", "run", "10", "--repo=octo/city", "--ref=main"]]);
  assert.equal(toCityData({ ...fixture(), triggers: { 10: null } }).data.runs[0].workflow, undefined, "unknown triggers keep the default");
});

test("dispatch links group factories by file id, preserve cycles and never dispatch work", async () => {
  const raw = fixture();
  for (const [i, stem] of ["a", "b", "c", "d", "review", "router"].entries()) {
    raw.workflows.push({ id: 12 + i, name: `Factory ${i}`, path: `.github/workflows/${stem}.lock.yml`, state: "active" });
  }
  raw.files[".github/workflows/triage.md"] = `---
on:
  workflow_dispatch:
    inputs:
      task: { type: string }
safe-outputs:
  dispatch-workflow:
    workflows:
      - review
      - 'review.lock.yml'
      - missing
      - triage
      - router
---
Private prompt`;
  raw.files[".github/workflows/router.md"] = "---\nsafe-outputs:\n  dispatch-workflow:\n    workflows: [triage, review.md]\n---";
  raw.files[".github/workflows/review.md"] = "---\non:\n  workflow_dispatch:\n---";
  const gh = fakeGh(raw), city = createRealCity({ mode: "read", repo: REPO, run: gh.run });
  await city.poll();
  const { data } = city.state(), model = C.normalize(data), plan = C.layout(model);
  assert.deepEqual(data.flows.map(f => [f.from, f.to]), [
    ["agent-11", "agent-16"], ["agent-11", "agent-17"], ["agent-17", "agent-11"], ["agent-17", "agent-16"],
  ]);
  assert.equal(model.byId.get("agent-11").dispatchRole, "orchestrator");
  assert.equal(model.byId.get("agent-16").dispatchRole, "worker");
  assert.equal(model.byId.get("agent-12").dispatchRole, undefined);
  assert.ok(!JSON.stringify(data).includes("Private prompt"));
  const block = id => { const { bx, bz } = plan.lots.get(id); return [bx, bz]; };
  // A block holds two 2x1 factories, so the three-factory component fills one block and continues next door.
  assert.deepEqual(block("agent-11"), block("agent-16"));
  const [[ax, az], [cx, cz]] = [block("agent-11"), block("agent-17")];
  assert.equal(Math.abs(ax - cx) + Math.abs(az - cz), 1);
  assert.deepEqual(C.toState(model).flows, data.flows);
  await city.poll();
  assert.equal(gh.calls.filter(c => c[1]?.includes("/contents/")).length, 7, "source metadata is cached");
  assert.deepEqual(gh.writes(), []);
});

test("the poller reads each shown run's workflow triggers with gh and caches them", async () => {
  let t = 0;
  const gh = fakeGh(), city = createRealCity({ mode: "read", repo: REPO, run: gh.run, now: () => t });
  const views = () => gh.calls.filter(c => c[0] === "workflow" && c[1] === "view");
  await city.poll();
  assert.deepEqual(views(), [["workflow", "view", "10", "--repo=octo/city", "--yaml"]], "agent factories use Markdown, not compiled YAML");
  assert.deepEqual(city.state().data.runs[0].workflow.on, ["push", "pull_request"]);
  t += TRIGGER_TTL - 1; await city.poll();
  assert.equal(views().length, 1, "cached");
  t += 1; await city.poll();
  assert.equal(views().length, 2, "read again after TTL");
  const failing = fakeGh(), run = async args => { if (args[0] === "workflow" && args[1] === "view") throw new Error("HTTP 404"); return failing.run(args); };
  const blind = createRealCity({ mode: "read", repo: REPO, run });
  await blind.poll();
  assert.equal(blind.state().error, "", "a workflow gh cannot read does not fail the poll");
  assert.equal(blind.state().data.runs[0].workflow, undefined);
});

test("checksOf and labelsIn summarize GitHub values safely", () => {
  assert.equal(checksOf([]), "");
  assert.equal(checksOf([{ __typename: "CheckRun", status: "IN_PROGRESS" }, { __typename: "CheckRun", status: "COMPLETED", conclusion: "FAILURE" }]), "failure");
  assert.deepEqual(labelsIn(fixture().labels), [{ name: "bug", color: "#d73a4a" }, { name: "docs", color: "" }]);
  assert.deepEqual(labelsIn(null), []);
});

test("planAction turns city writes into gh arguments and rejects the rest", async () => {
  const gh = fakeGh(), city = createRealCity({ mode: "write", repo: REPO, run: gh.run, token: "t".repeat(32) });
  await city.poll();
  // planAction takes the server snapshot; reach it through a write that only plans.
  const plan = action => planAction(action, { repo: REPO, snapshot: snapshotOf(fixture()) });
  assert.deepEqual(plan({ type: "issue.create", title: " New ", body: "Hi", labels: ["bug"], assignee: "copilot" }),
    [["issue", "create", "--repo=octo/city", "--title=New", "--body=Hi", "--label=bug", "--assignee=@copilot"]]);
  assert.deepEqual(plan({ type: "issue.edit", id: "issue-1", labels: [], assignee: "", state: "closed" }),
    [["issue", "edit", "1", "--repo=octo/city", "--remove-label=bug", "--remove-assignee=@me"], ["issue", "close", "1", "--repo=octo/city"]]);
  assert.deepEqual(plan({ type: "issue.edit", id: "issue-1", title: "Fix the parser" }), []);
  assert.deepEqual(plan({ type: "issue.edit", id: "issue-1", state: "closed", closeReason: "not planned" }),
    [["issue", "close", "1", "--repo=octo/city", "--reason=not planned"]]);
  assert.deepEqual(plan({ type: "workflow.dispatch", id: "run-100" }), [["workflow", "run", "10", "--repo=octo/city", "--ref=main"]]);
  assert.deepEqual(plan({ type: "pull.merge", id: "pull-4" }), [["pr", "merge", "4", "--repo=octo/city", "--squash"]]);
  for (const [action, status, message] of [
    [{ type: "issue.create", title: "x", labels: ["nope"] }, 400, /label "nope" does not exist/],
    [{ type: "issue.create", title: "x", assignee: "ducky" }, 400, /Ducky stands for other contributors/],
    [{ type: "issue.create", title: "two\nlines" }, 400, /one line/],
    [{ type: "issue.edit", id: "issue-9" }, 404, /not in the city/],
    [{ type: "issue.comment", id: "issue-9", body: "Hello" }, 404, /not in the city/],
    [{ type: "issue.comment", id: "issue-1", body: "  \n" }, 400, /comment is required/],
    [{ type: "issue.comment", id: "issue-1", body: "x".repeat(LIMITS.body + 1) }, 400, /body must be text/],
    [{ type: "issue.edit", id: "issue-1", state: "closed", closeReason: "unknown" }, 400, /closeReason/],
    [{ type: "issue.edit", id: "issue-2", state: "open", closeReason: "completed" }, 400, /closeReason/],
    [{ type: "pull.merge", id: "pull-5" }, 409, /not open and ready/],
    [{ type: "pull.merge", id: "pull-4", method: "force" }, 400, /method/],
    [{ type: "workflow.dispatch", id: "issue-1" }, 404, /dispatch/],
    [{ type: "repo.delete" }, 400, /type must be/],
  ]) assert.throws(() => plan(action), { status, message }, JSON.stringify(action));
});

// The same snapshot createRealCity keeps, built from the fixture for planAction.
function snapshotOf(raw) {
  const out = toCityData(raw);
  return { ...out, labels: labelsIn(raw.labels),
    issues: new Map(raw.issues.map(i => [i.number, { title: i.title, state: i.state === "CLOSED" ? "closed" : "open", labels: i.labels.map(l => l.name),
      logins: i.assignees.map(a => (a.login === raw.login ? "@me" : a.login)), assignee: out.data.issues.find(x => x.number === i.number).assignee ?? "" }])),
    pulls: new Map(raw.pulls.map(p => [p.number, { state: p.state, isDraft: p.isDraft }])) };
}

test("closing as not planned keeps GitHub's reason in the refreshed city", async () => {
  const raw = fixture(), gh = fakeGh(raw);
  const writer = createRealCity({ mode: "write", repo: REPO, run: async args => {
    if (args[0] === "issue" && args[1] === "close" && args.includes("--reason=not planned"))
      Object.assign(raw.issues[0], { state: "CLOSED", stateReason: "NOT_PLANNED" });
    return gh.run(args);
  } });
  const out = await writer.act({ type: "issue.edit", id: "issue-1", state: "closed", closeReason: "not planned" });
  const list = gh.calls.findLast(args => args[0] === "issue" && args[1] === "list");
  assert.ok(list.some(arg => arg.startsWith("--json=") && arg.includes("stateReason")));
  assert.equal(C.normalize(out.state.data).byId.get("issue-1").closeReason, "not planned");
});

test("act runs writes through gh in write mode only and returns fresh state", async () => {
  const gh = fakeGh();
  const reader = createRealCity({ mode: "read", repo: REPO, run: gh.run });
  await assert.rejects(reader.act({ type: "issue.create", title: "x" }), { status: 403 });
  assert.deepEqual(gh.writes(), []);

  const writer = createRealCity({ mode: "write", repo: REPO, run: gh.run });
  const out = await writer.act({ type: "issue.create", title: "Hello" });
  assert.equal(out.id, "issue-7");
  assert.equal(out.url, "https://github.com/octo/city/issues/7");
  assert.equal(out.state.data.name, REPO);
  assert.deepEqual(out.state.labels.map(l => l.name), ["bug", "docs"]);
  await writer.act({ type: "pull.merge", number: 4 });
  assert.deepEqual(gh.writes().map(c => c.slice(0, 2)), [["issue", "create"], ["pr", "merge"]]);
  assert.throws(() => createRealCity({ repo: "not a repo", run: gh.run }), /owner\/name/);
  assert.throws(() => createRealCity({ mode: "admin", repo: REPO, run: gh.run }), /read or write/);
});

test("writes refuse while a room runs and re-check their invariants right before gh", async () => {
  const quiet = console.error;
  console.error = () => {};
  try {
    assert.throws(() => createRealCity({ mode: "write", repo: REPO, run: fakeGh().run, room: () => true }), /single player/);
    let room = false;
    const gh = fakeGh(), city = createRealCity({ mode: "write", repo: REPO, run: gh.run, room: () => room });
    await city.poll();
    room = true;
    await assert.rejects(city.act({ type: "pull.merge", id: "pull-4" }), { status: 403, message: /room mode/ });
    room = false;
    const waiting = city.act({ type: "pull.merge", id: "pull-4" });
    room = true; // the room starts while the write waits in the queue
    await assert.rejects(waiting, { invariant: true, message: /room/ });
    assert.deepEqual(gh.writes(), [], "no write reached gh");
    // @ts-expect-error Exercise the runtime guard against a non-boolean host response.
    room = "yes";
    await assert.rejects(city.act({ type: "pull.merge", id: "pull-4" }), /true or false/);

    const snapshot = { data: {}, issues: new Map(), pulls: new Map() }, R = `--repo=${REPO}`;
    const ok = { mode: "write", room: false, repo: REPO, snapshot };
    checkWrite({ ...ok, steps: [["issue", "create", R, "--title=t", "--body=two\nlines", "--label=bug", "--assignee=@me"], ["pr", "merge", "4", R, "--squash"]] });
    for (const [bad, message] of [
      [{ steps: [["api", "--method=DELETE", "user/starred/other/repo"]] }, /POST or PUT/],
      [{ steps: [["api", "--method=PUT", `user/starred/${REPO}`, "--raw-field=extra=x"]] }, /without fields/],
      [{ steps: [["api", "--method=POST", `user/starred/${REPO}`]] }, /PUT or DELETE/],
      [{ mode: "read" }, /read mode/],
      [{ room: true }, /room/],
      [{ snapshot: null }, /loaded/],
      [{ steps: [["repo", "delete", REPO, R]] }, /not a city write/],
      [{ steps: [["pr", "merge", "--admin", R]] }, /needs a number/],
      [{ steps: [["pr", "merge", "4", "--repo=evil/repo"]] }, /exactly once/],
      [{ steps: [["pr", "merge", "4", R, R]] }, /exactly once/],
      [{ steps: [["issue", "edit", "1", R, "-t", "x"]] }, /--flag/],
      [{ steps: [["issue", "edit", "1", R, "--title=a\nb"]] }, /one line/],
    ]) assert.throws(() => checkWrite({ steps: [], ...ok, ...bad }), { invariant: true, message }, JSON.stringify(bad));
  } finally {
    console.error = quiet;
  }
});

test("traced logs every gh command with its outcome and summarizes bodies", async () => {
  const lines = [], log = (...args) => lines.push(args);
  const run = traced(async args => { if (args[1] === "merge") throw Object.assign(new Error("not mergeable"), { status: 502 }); return "out"; }, log);
  assert.equal(await run(["issue", "create", "--title=Hi", "--body=secret plan"]), "out");
  await assert.rejects(run(["pr", "merge", "4"]), /not mergeable/);
  const text = lines.map(args => format(...args)).join("\n");
  assert.match(text, /gh issue create --title=Hi --body=<11 chars>/);
  assert.doesNotMatch(text, /secret plan/);
  assert.match(text, /ok in \d+ ms, 3 bytes/);
  assert.match(text, /failed in \d+ ms \(status 502\): not mergeable/);
});

async function serve(city) {
  const server = createServer((req, res) => city.handle(req, res));
  await new Promise(r => server.listen(0, "127.0.0.1", () => r()));
  const base = `http://127.0.0.1:${tcpAddress(server).port}${CITY_PREFIX}`;
  return { base, close: () => new Promise(r => server.close(r)) };
}

test("live readers share one poll and receive Git, issue and PR changes through city row operations", async t => {
  const raw = fixture(), gh = fakeGh(raw);
  let head = HEAD, active = 0, peak = 0, now = 0;
  const interval = 1000;
  const city = createRealCity({ repo: REPO, interval, now: () => now, run: async args => {
    peak = Math.max(++active, peak);
    try {
      await Promise.resolve();
      if (args[1]?.includes("/git/ref/heads/")) return JSON.stringify({ object: { sha: head } });
      return await gh.run(args);
    } finally { active--; }
  } });
  const { base, close } = await serve(city);
  const packets = [];
  const clients = [0, 1].map(() => live({ base: new URL(base).origin, token: city.token, fetch: async (url, init) => {
    const response = await fetch(url, init);
    if (url.includes("?since=")) packets.push(await response.clone().json());
    return response;
  } }));
  t.after(() => { for (const client of clients) client.stop(); return close(); });
  await Promise.all(clients.map(client => client.start().ready));
  assert.equal(clients[0].data.branch.head, HEAD);
  head = "d".repeat(40);
  raw.issues[0].title = "Updated parser";
  raw.pulls[0].state = "MERGED";
  for (const client of clients) {
    const off = client.on(() => {
      if (client.version !== 2) return;
      off();
      client.stop();
    });
  }
  now += interval;
  await t.waitFor(() => assert.ok(clients.every(c => c.version === 2)), { timeout: 5000 });
  for (const client of clients) {
    const model = C.normalize(client.data);
    assert.equal(C.toState(model).branch.head, head);
    assert.equal(model.byId.get("issue-1").label, "Updated parser");
    assert.equal(model.byId.get("pull-4").state, "merged");
  }
  assert.equal(gh.calls.filter(args => args[1] === "rate_limit").length, 2);
  assert.ok(peak <= 4);
  assert.equal(packets.length, 2);
  for (const packet of packets) {
    assert.equal(packet.data, undefined);
    assert.ok(packet.delta.ops.some(op => op.key === "branch"));
  }
  now += interval;
  await delay(interval + 100);
  assert.equal(gh.calls.filter(args => args[1] === "rate_limit").length, 2, "no scheduled poll without a reader");
  raw.issues.pop();
  await city.poll();
  raw.issues[0].title = "Latest parser";
  await city.poll();
  const returning = clients[0].start();
  await t.waitFor(() => assert.equal(returning.version, 4));
  assert.equal(packets.at(-1).data.issues.length, 2, "a reader missing multiple versions gets a snapshot");
  assert.equal(returning.data.issues[0].title, "Latest parser");
});

test("poll settings require authorization, respect Retry-After and keep the last good document", async t => {
  let time = 0, limited = false;
  const raw = fixture(), gh = fakeGh(raw);
  const city = createRealCity({ repo: REPO, now: () => time, run: async args => {
    if (limited && args[1]?.includes("/releases?")) {
      assert.ok(args.includes("--include"));
      throw Object.assign(new Error("HTTP 429"), { quota: { status: 429, retryAfter: "90" } });
    }
    return gh.run(args);
  } });
  const { base, close } = await serve(city);
  t.after(close);
  const origin = new URL(base).origin;
  const client = live({ token: city.token, base: origin });
  const denied = await fetch(`${base}polling`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ enabled: false, interval: 5000 }) });
  assert.equal(denied.status, 401);
  await assert.rejects(client.setPolling(true, 4999), /interval/);
  await assert.rejects(client.setPolling(false, 3600001), /interval/);
  assert.equal(gh.calls.length, 0);
  await client.refresh();
  await client.setPolling(false, 5000);
  const calls = gh.calls.length;
  time = 30000;
  await client.refresh();
  assert.equal(gh.calls.length, calls);
  limited = true;
  raw.issues[0].title = "Changed";
  await client.setPolling(true, 5000);
  await client.refresh();
  assert.match(client.error, /paused/);
  assert.equal(client.data.issues[0].title, "Fix the parser");
  const paused = gh.calls.length;
  limited = false;
  time += 89999;
  await client.setPolling(true, 15000);
  await client.refresh();
  assert.equal(gh.calls.length, paused);
  time++;
  await client.refresh();
  assert.equal(client.data.issues[0].title, "Changed");
  assert.equal(client.error, "");
  assert.deepEqual(gh.writes(), []);
});

test("authenticated polls mine gh-aw traits in the background, cache complete samples and recover from failure", async t => {
  const raw = fixture(), gh = fakeGh(raw);
  raw.workflows.push({ id: 12, name: "Fix", path: ".github/workflows/fix.lock.yml", state: "active" });
  raw.runs.unshift({ ...raw.runs[2], databaseId: 102 }, { ...raw.runs[2], databaseId: 101, workflowDatabaseId: 12 });
  const edge = { source_run_id: 98, target_run_id: 101, episode_id: "private-id", edge_type: "dispatch_workflow" };
  const report = {
    runs: [98, 100, 101, 102].map(run_id => ({ run_id, repository: REPO, agent: "private" })),
    episodes: [{ episode_id: "private-id", run_ids: [98, 100, 101, 102] }, { episode_id: "other", run_ids: [101] }],
    edges: [edge, edge, { ...edge, target_run_id: 102 }, { ...edge, source_run_id: 100 }, { ...edge, source_run_id: 102, edge_type: "unknown" },
      { ...edge, source_run_id: 102, source_repo: "other/city" }, { ...edge, source_run_id: 102, episode_id: "other" }],
  };
  const calls = [];
  let time = 0;
  let release = () => {};
  const gate = new Promise(resolve => { release = () => resolve(undefined); });
  const city = createRealCity({ repo: REPO, now: () => time, run: async (args, input, cwd) => {
    if (args[0] !== "aw") return gh.run(args);
    calls.push({ args, input, cwd });
    await gate;
    if (calls.length === 2) throw new Error("private log message");
    if (calls.length === 3) return JSON.stringify({ runs: [], episodes: [], edges: [] });
    if (calls.length === 5) return JSON.stringify({ runs: report.runs, episodes: [], edges: [] });
    return JSON.stringify(report);
  } });
  const { base, close } = await serve(city);
  t.after(close);
  const client = live({ token: city.token, base: new URL(base).origin });
  assert.equal((await fetch(`${base}state`)).status, 401);
  assert.equal(calls.length, 0);
  await client.refresh();
  assert.ok(client.data && client.episodes().pending);
  const version = client.version;
  time += EPISODE_INTERVAL;
  await client.refresh();
  release();
  const settle = async () => {
    await t.waitFor(() => assert.ok(!city.state().episodes.pending));
    await client.refresh();
  };
  await settle();
  const graph = client.episodes();
  const link = { from: "agent-11", to: "agent-12", trait: "dispatch_workflow" };
  assert.deepEqual(graph, { runs: 3, traits: [{ ...link, count: 1 }], episodes: [[{ ...link, source: 98, target: 101 }]] });
  assert.ok(Object.isFrozen(graph.traits[0]));
  assert.equal(client.version, version);
  assert.deepEqual(calls[0].args.slice(0, 5), ["aw", "logs", "--stdin", `--repo=${REPO}`, "--artifacts=info,usage"]);
  assert.equal(calls[0].input, "102\n101\n98\n");
  assert.ok(calls[0].cwd && !existsSync(calls[0].cwd));
  await city.poll();
  await client.refresh();
  assert.equal(client.episodes(), graph, "unchanged state preserves the graph reference");
  assert.equal(calls.length, 1);
  raw.runs[0].updatedAt = "2026-01-06T12:00:00Z";
  await city.poll();
  await settle();
  assert.deepEqual(client.episodes(), { ...graph, error: true });
  assert.ok(!existsSync(calls[1].cwd));
  assert.equal(city.state().error, "");
  time += EPISODE_INTERVAL - 1;
  await client.refresh();
  assert.equal(calls.length, 2);
  time++;
  await city.poll();
  await settle();
  assert.deepEqual(client.episodes(), { ...graph, error: true }, "empty artifact recovery must not erase the last graph");
  assert.equal(calls.length, 3);
  time += EPISODE_INTERVAL;
  await city.poll();
  await settle();
  assert.deepEqual(client.episodes(), graph);
  time += EPISODE_INTERVAL;
  raw.runs[0].updatedAt = "2026-01-07T12:00:00Z";
  await city.poll();
  await settle();
  assert.deepEqual(client.episodes(), { runs: 3, traits: [], episodes: [] }, "recovered runs with no edges are a valid sample");
  raw.runs = [];
  await city.poll();
  await client.refresh();
  assert.deepEqual(client.episodes(), { runs: 0, traits: [], episodes: [] });
});

test("episode mining waits for completion and discards obsolete work when the factory sample disappears", async t => {
  const raw = fixture(), gh = fakeGh(raw);
  raw.workflows.push({ id: 12, name: "Fix", path: ".github/workflows/fix.lock.yml", state: "active" });
  raw.runs[0].workflowDatabaseId = 12;
  let room = false;
  const city = createRealCity({ repo: REPO, room: () => room, run: async args => {
    if (args[0] !== "aw") return gh.run(args);
    raw.runs = [];
    await city.poll();
    return JSON.stringify({ runs: [{ run_id: 98 }, { run_id: 100 }], episodes: [{ episode_id: "group", run_ids: [98, 100] }],
      edges: [{ episode_id: "group", source_run_id: 98, target_run_id: 100, edge_type: "workflow_call" }] });
  } });
  await city.poll();
  assert.equal(city.state().episodes.pending, undefined);
  raw.runs[0].status = "completed";
  room = true;
  await city.poll();
  assert.equal(city.state().episodes, undefined);
  room = false;
  await city.poll();
  assert.equal(city.state().episodes.pending, true);
  await t.waitFor(() => assert.ok(!city.state().episodes.pending));
  assert.deepEqual(city.state().episodes, { runs: 0, traits: [], episodes: [] });
});

test("episode mining bounds recent factory runs and declines reads under API pressure", async t => {
  const raw = fixture(), gh = fakeGh(raw);
  raw.runs = Array.from({ length: 25 }, (_, i) => ({ ...raw.runs[2], databaseId: 125 - i }));
  raw.workflows.push({ id: 12, name: "Fix", path: ".github/workflows/fix.lock.yml", state: "active" });
  raw.runs[1].workflowDatabaseId = 12;
  let time = 0;
  const selected = [];
  const city = createRealCity({ repo: REPO, now: () => time, run: async (args, input) => {
    if (args[0] !== "aw") return gh.run(args);
    selected.push(...input.trim().split("\n").map(Number));
    return JSON.stringify({ runs: [{ run_id: 125 }], episodes: [], edges: [] });
  } });
  await city.poll();
  await t.waitFor(() => assert.ok(!city.state().episodes.pending));
  assert.deepEqual(city.state().episodes, { runs: 1, traits: [], episodes: [] });
  assert.deepEqual(selected, raw.runs.slice(0, 20).map(r => r.databaseId));
  time += EPISODE_INTERVAL;
  raw.resources = { core: { limit: 1000, remaining: 10, reset: Math.floor(Date.now() / 1000) + 600 } };
  await city.poll();
  assert.deepEqual(city.state().episodes, { runs: 1, traits: [], episodes: [] });
  assert.equal(selected.length, 20);
  time += EPISODE_INTERVAL;
  raw.resources.core.remaining = 900;
  await city.poll();
  await t.waitFor(() => assert.ok(!city.state().episodes.pending));
  assert.equal(selected.length, 40, "retry a partial sample once budget recovers");
});

test("read-only inspectors fetch descriptions just for the requested town item", async t => {
  const gh = fakeGh(fixture()), token = "s".repeat(32);
  const city = createRealCity({ mode: "read", repo: REPO, token, run: args => {
    if (args[0] === "api" && args[1] === `repos/${REPO}/pulls/4`) {
      return Promise.resolve(JSON.stringify({ base: { ref: "release" }, body: "Fixes #1", user: { login: "someone" } }));
    }
    return gh.run(args);
  } });
  const { base, close } = await serve(city);
  t.after(close);
  const client = live({ token, base: new URL(base).origin });
  await client.refresh();
  assert.equal((await fetch(`${base}description?id=pull-4`)).status, 401);
  assert.deepEqual(await client.description("pull-4"), { base: "release", body: "Fixes #1", author: "ducky", created: "" });
  await assert.rejects(client.description("issue-4"), /not in the city/);
  assert.equal(client.data.pulls[0].body, undefined);
});

test("the live issue editor reads details on demand, comments and edits the description separately", async t => {
  const raw = fixture(), gh = fakeGh(raw), token = "s".repeat(32);
  const original = "## Steps\n\n    check the gears\n";
  const details = { ...raw.issues[0], body: original, comments: [{ createdAt: "2026-01-02T10:00:00Z", body: "A comment" }] };
  let room = false;
  const city = createRealCity({ mode: "write", repo: REPO, token, room: () => room,
    run: args => args[0] === "issue" && args[1] === "view" ? Promise.resolve(JSON.stringify(details)) : gh.run(args) });
  const { base, close } = await serve(city);
  t.after(close);
  const client = live({ token, base: new URL(base).origin, room: () => room });
  await client.refresh();
  assert.equal(client.data.issues[0].body, undefined, "descriptions are not part of the polling snapshot");
  assert.equal((await fetch(`${base}issue?id=issue-1`)).status, 401);
  const issue = await client.issue("issue-1");
  assert.equal(issue.body, original);
  assert.deepEqual(issue.timeline.map(e => e.text), ["Issue opened", "Comment: A comment"]);
  await assert.rejects(client.issue("issue-99"), /not in the city/);
  const comment = { type: "issue.comment", id: "issue-1", body: "## Review\r\n\r\n--looks-like-a-flag" };
  assert.equal((await client.act(comment)).changed, true);
  assert.deepEqual(gh.writes(), [["issue", "comment", "1", `--repo=${REPO}`, "--body=## Review\n\n--looks-like-a-flag"]]);
  for (const body of ["A new description\n\n- Step one", ""]) {
    assert.equal((await client.act({ type: "issue.edit", id: "issue-1", body })).changed, true);
    assert.deepEqual(gh.writes().at(-1), ["issue", "edit", "1", `--repo=${REPO}`, `--body=${body}`]);
  }
  await assert.rejects(client.act({ type: "issue.edit", id: "issue-1", body: "x".repeat(LIMITS.body + 1) }), /body must be text/);
  room = true;
  await assert.rejects(client.act(comment), /not allowed in room mode/);
  const refused = await fetch(`${base}issue?id=issue-1`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(refused.status, 403);
});

test("room labs launch only cloud work on free lots, show session logs and hand the lot to a draft PR", async t => {
  const raw = fixture(), gh = fakeGh(raw), writes = [];
  let state = "queued", room = true;
  const run = async (args, input) => {
    if (args[0] === "agent-task") {
      assert.deepEqual(args, ["agent-task", "view", `session-${writes.length}`, "--repo=octo/city", "--log", "--follow=false"]);
      return writes.length === 1 ? [
        "Checking the parser.", "View parser.js\nparse(input)", "Thought", "An empty input needs a test.",
        "Bash: Run tests\n$ npm test\nPassed", "Call to verify", "Input:", '{"file":"parser.js"}', "Parsed the input",
      ].join("\n\n") : "Added tests";
    }
    if (!input && args[1] === `agents/repos/octo/city/tasks/task-${writes.length}`) return JSON.stringify({
      id: `task-${writes.length}`, state, sessions: [{ id: `session-${writes.length}`, head_ref: "copilot/parser", base_ref: "main" }],
    });
    if (!input) return gh.run(args);
    assert.deepEqual(args.slice(-4), ["--method", "POST", "--input", "-"]);
    writes.push([args[1], JSON.parse(input)]);
    if (args[1] === "repos/octo/city/pulls") {
      raw.pulls.unshift({ ...raw.pulls[1], number: 8, headRefName: "copilot/parser", url: "https://github.com/octo/city/pull/8" });
      return '{"number":8}';
    }
    return JSON.stringify({ id: `task-${writes.length}`, state });
  };
  const city = createRealCity({ repo: REPO, tasks: true, room: () => room, run });
  const { base, close } = await serve(city);
  t.after(close);
  const client = live({ token: city.token, base: new URL(base).origin, room: () => true });
  await client.refresh();
  const world = C.createWorld(client.data, {}, { live: true, lots: client.lots });
  client.on(() => world.update(client.data, client.lots));
  const { minBx: bx, minBz: bz } = world.plan.bounds, lot = { bx, bz, slot: 0 };
  const start = { type: "start", lot, prompt: "Fix parser" };
  await assert.rejects(client.task({ ...start, lot: client.lots["pull-4"] }), /empty lot/);
  await assert.rejects(client.task({ ...start, prompt: " " }), /prompt/);
  const { id } = await client.task(start);
  assert.deepEqual(writes, [["agents/repos/octo/city/tasks", { prompt: start.prompt, create_pull_request: false }]]);
  assert.deepEqual(client.lots[id], lot);
  assert.equal(world.model.byId.get(id).lab, true);
  await assert.rejects(client.task(start), /empty lot/);
  await assert.rejects(client.task({ type: "conversation", id: "other" }), /Unknown/);
  state = "in_progress";
  const chat = await client.task({ type: "conversation", id });
  assert.deepEqual(chat.messages, [{ prompt: start.prompt, output: "Parsed the input",
    reasoning: "Checking the parser.\n\nAn empty input needs a test.",
    toolCalls: ["View parser.js\nparse(input)", "Bash: Run tests\n$ npm test\nPassed", 'Call to verify\nInput:\n{"file":"parser.js"}'] }]);
  assert.match(world.model.byId.get(id).label, /reasoning/);
  assert.doesNotMatch(JSON.stringify(city.state()), /Parsed the input|Fix parser|Checking the parser|Run tests/);
  await assert.rejects(client.task({ type: "pull", id }), /Wait/);
  state = "idle";
  await city.poll(); await client.refresh();
  assert.equal(world.model.byId.get(id).state, "idle");
  await client.task({ type: "reply", id, prompt: "Add tests", head_ref: "other" });
  assert.deepEqual(writes[1][1], { prompt: "Add tests", head_ref: "copilot/parser", base_ref: "main", create_pull_request: false });
  assert.deepEqual((await client.task({ type: "conversation", id })).messages, [...chat.messages, { prompt: "Add tests", output: "Added tests" }]);
  room = false;
  await assert.rejects(client.task({ type: "pull", id }), /presenter/);
  room = true;
  await client.task({ type: "pull", id, head: "other" });
  assert.partialDeepStrictEqual(writes[2][1], { draft: true, title: "Fix parser", head: "copilot/parser" });
  assert.equal(world.model.byId.has(id), false);
  assert.deepEqual(client.lots["pull-8"], lot);
  assert.equal(world.plan.lots.get("pull-8").bx, bx);
  assert.equal(world.model.byId.get("pull-8").state, "draft");
});

test("handle needs the token, same-origin JSON writes and serves state", async () => {
  const gh = fakeGh(), token = "s".repeat(32);
  const city = createRealCity({ mode: "write", repo: REPO, run: gh.run, token });
  const { base, close } = await serve(city);
  try {
    const auth = { authorization: `Bearer ${token}` };
    assert.equal((await fetch(`${base}state`)).status, 401);
    assert.equal((await fetch(`${base}state`, { headers: { authorization: "Bearer wrong" } })).status, 401);
    const ok = await fetch(`${base}state`, { headers: auth });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("cache-control"), "no-store");
    const state = await ok.json();
    assert.equal(state.mode, "write");
    assert.equal(state.data.issues.length, 3);
    const post = (headers, body = "{}") => fetch(`${base}action`, { method: "POST", headers: { ...auth, origin: new URL(base).origin, ...headers }, body });
    assert.equal((await fetch(`${base}action`, { method: "POST", headers: auth })).status, 403);
    assert.equal((await post({ "content-type": "text/plain" })).status, 415);
    assert.equal((await post({ "content-type": "application/json", origin: "https://evil.example" })).status, 403);
    assert.equal((await post({ "content-type": "application/json", "sec-fetch-site": "cross-site" })).status, 403);
    assert.equal((await post({ "content-type": "application/json" }, "{")).status, 400);
    assert.equal((await post({ "content-type": "application/json" }, "x".repeat(LIMITS.bytes + 1))).status, 413);
    const merged = await post({ "content-type": "application/json" }, JSON.stringify({ type: "pull.merge", id: "pull-4" }));
    assert.equal(merged.status, 200);
    assert.equal((await merged.json()).changed, true);
    assert.equal((await fetch(`${base}state`, { method: "DELETE", headers: auth })).status, 405);
    assert.equal((await fetch(`${base}other`, { headers: auth })).status, 404);
    const file = await fetch(`${base}workflow?id=agent-11`, { headers: auth });
    assert.equal(file.status, 200);
    assert.equal((await file.json()).path, ".github/workflows/triage.md");
    assert.equal((await fetch(`${base}workflow?id=issue-1`, { headers: auth })).status, 404);
    assert.equal((await fetch(`${base}workflow?id=agent-11`)).status, 401);
    assert.equal((await fetch(`${base}contents`)).status, 401);
    const preview = await fetch(`${base}contents?path=.github%2Fworkflows%2Ftriage.md`, { headers: auth });
    assert.deepEqual(await preview.json(), { content: fixture().files[".github/workflows/triage.md"] });
    assert.equal((await fetch(`${base}contents?path=..%2Fother`, { headers: auth })).status, 400);
  } finally {
    await close();
  }
});

test("the browser client reads the token from the fragment and acts only in write mode", async () => {
  const store = new Map(), storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  let replaced = "";
  const token = "abcdefghijklmnop1234";
  assert.equal(readToken({ hash: `#lot=2&city=${token}`, pathname: "/town/", search: "" }, { replaceState: (_, __, url) => { replaced = String(url); } }, storage), token);
  assert.equal(replaced, "/town/#lot=2");
  assert.equal(readToken({ hash: "", pathname: "/", search: "" }, { replaceState() {} }, storage), token, "the tab keeps its token");
  store.clear();
  assert.equal(readToken({ hash: "#city=short", pathname: "/", search: "" }, { replaceState() {} }, storage), null);
  assert.equal(live({ token: null }), null);

  const requests = [];
  const state = { mode: "read", repo: REPO, url: "https://github.com/octo/city", version: 1, updated: "2026-01-05T12:00:00Z", interval: 30000, error: "", labels: [], data: toCityData(fixture()).data };
  const fake = async (url, init = {}) => { requests.push([url, init]); return { ok: true, status: 200, json: async () => state }; };
  const client = live({ token, fetch: fake, timer: { setTimeout: () => 0, clearTimeout() {} } });
  client.refresh();
  await client.ready;
  assert.equal(client.mode, "read");
  assert.equal(client.data.name, REPO);
  assert.equal(requests[0][1].headers.Authorization, `Bearer ${token}`);
  await assert.rejects(client.act({ type: "pull.merge", id: "pull-4" }), /read only|read-only/);
  assert.equal(requests.length, 1, "a read-only client never posts");
  let changes = 0;
  client.on(() => changes++);
  state.rateLimits = { rest: { remaining: 4, limit: 100, reset: 1000, low: true } };
  await client.refresh();
  assert.deepEqual(client.rateLimits, state.rateLimits);
  assert.equal(changes, 1, "quota changes reach the HUD without a repository change");

  // A writing server, but a room runs in this window: the client reads only and never posts.
  let status = "live";
  state.mode = "write";
  const writer = live({ token, fetch: async (url, init = {}) => { requests.push([url, init]); return { ok: true, status: 200, json: async () => (init.method === "POST" ? { ok: true, id: "pull-4", changed: true, compiled: ".github/workflows/triage.lock.yml", state } : state) }; }, timer: { setTimeout: () => 0, clearTimeout() {} }, room: { status: () => status } });
  await writer.refresh();
  assert.equal(writer.mode, "read");
  assert.equal(writer.room, true);
  status = "offline";
  await assert.rejects(writer.act({ type: "pull.merge", id: "pull-4" }), /room mode/);
  assert.equal(requests.filter(([, init]) => init.method === "POST").length, 0, "no write leaves while a room runs");
  status = "off";
  assert.equal(writer.mode, "write");
  assert.deepEqual(await writer.act({ type: "pull.merge", id: "pull-4" }), { id: "pull-4", url: "", changed: true, compiled: ".github/workflows/triage.lock.yml" });
  assert.equal(requests.filter(([, init]) => init.method === "POST").length, 1);
  const reader = live({ token, timer: { setTimeout: () => 0, clearTimeout() {} }, fetch: async url => { requests.push([url, {}]); return { ok: true, status: 200, json: async () => ({ id: "agent-11", path: ".github/workflows/triage.md", content: "on: issues\n" }) }; } });
  assert.equal((await reader.source("agent-11")).path, ".github/workflows/triage.md");
  assert.match(requests.at(-1)[0], /\/\.repotown\/city\/api\/workflow\?id=agent-11$/);
  await assert.rejects(reader.source(""), /needs an agent factory/);
});

test("a live world walks people but simulates nothing and refuses simulated writes", () => {
  const world = C.createWorld(toCityData(fixture()).data, { seed: 1 }, { live: true });
  assert.equal(world.live, true);
  const people = world.model.people.length;
  for (let i = 0; i < 200; i++) world.step();
  assert.equal(world.model.people.length, people, "assigning Copilot summons no coding agent");
  assert.throws(() => world.fileIssue({ title: "x" }), /live city/);
});

test("a live world reports real run status and refuses simulated Actions changes", () => {
  const status = triggers => C.createWorld(toCityData({ ...fixture(), triggers: { 10: triggers } }).data, { seed: 1 }, { live: true }).runStatus("run-100");
  assert.deepEqual(status(["push"]), { state: "running", running: true, queued: false, dispatchable: false, reason: "trigger", until: null, failed: null, jobs: [] });
  assert.deepEqual(status(["workflow_dispatch"]), { state: "running", running: true, queued: false, dispatchable: true, reason: "", until: null, failed: null, jobs: [] },
    "GitHub queues a dispatch behind a running run");
  const world = C.createWorld(toCityData(fixture()).data, { seed: 1 }, { live: true });
  assert.throws(() => world.dispatchRun("run-100"), /dispatchRun: a live city/);
  assert.throws(() => world.setActions("run-100", { on: ["push"] }), /setActions: a live city/);
  assert.equal(world.runStatus("issue-1"), null);
});

test("workflow.edit reads a workflow file, then proposes the edited file on a city/ branch as a pull request", async () => {
  // A gh aw compile stand-in that leaves its output where ghAwCompiler would.
  const compiles = [], dirs = [];
  const compile = async (path, text) => {
    compiles.push([path, text]);
    const dir = await mkdtemp(COMPILE_PREFIX), file = join(dir, "lock.b64");
    dirs.push(dir);
    await writeFile(file, Buffer.from("name: Triage\n").toString("base64"));
    return { lock: "name: Triage\n", file, dispose: () => rm(dir, { recursive: true, force: true }) };
  };
  const gh = fakeGh(), city = createRealCity({ mode: "write", repo: REPO, run: gh.run, compile, now: () => 1e12 });
  const file = await city.source("agent-11");
  assert.deepEqual(file, { id: "agent-11", kind: "agent", path: ".github/workflows/triage.md", sha: BLOB, head: HEAD, branch: "main", content: fixture().files[".github/workflows/triage.md"] });
  await assert.rejects(city.source("issue-1"), { status: 404 });
  await assert.rejects(city.source("run-100"), { status: 502 }, "a file GitHub does not return");
  const content = `${file.content}Label it.\n`, branch = `city/triage-${(1e12).toString(36)}`;
  const out = await city.act({ type: "workflow.edit", id: "agent-11", sha: file.sha, head: file.head, content });
  assert.equal(out.id, "pull-8");
  assert.equal(out.compiled, ".github/workflows/triage.lock.yml");
  assert.deepEqual(compiles, [[".github/workflows/triage.md", content]], "the edited file is what gets compiled");
  assert.ok(gh.calls.some(c => c[1] === `repos/octo/city/contents/.github/workflows/triage.lock.yml?ref=${HEAD}`), "reads the lock file's sha at the edit's head");
  assert.equal(existsSync(dirs[0]), false, "the compile folder is removed");
  const [ref, put, lockPut, pr] = gh.writes();
  assert.deepEqual(ref, ["api", "--method=POST", "repos/octo/city/git/refs", `--raw-field=ref=refs/heads/${branch}`, `--raw-field=sha=${HEAD}`]);
  assert.deepEqual(put, ["api", "--method=PUT", "repos/octo/city/contents/.github/workflows/triage.md", "--raw-field=message=Edit triage.md in the city",
    `--raw-field=content=${Buffer.from(content).toString("base64")}`, `--raw-field=sha=${BLOB}`, `--raw-field=branch=${branch}`]);
  assert.deepEqual(lockPut, ["api", "--method=PUT", "repos/octo/city/contents/.github/workflows/triage.lock.yml", "--raw-field=message=Compile triage.md in the city",
    `--field=content=@${join(dirs[0], "lock.b64")}`, `--raw-field=branch=${branch}`], "a new lock file is created without a sha");
  assert.deepEqual(pr.slice(0, 6), ["pr", "create", "--repo=octo/city", "--base=main", `--head=${branch}`, "--title=Edit the Triage workflow"]);
  assert.match(pr[6], /ran `gh aw compile` and committed the updated `triage\.lock\.yml`/);

  // A workflow that does not compile on the server (imports, or no gh aw) is still proposed, and the pull request says why.
  const failing = fakeGh(), broken = createRealCity({ mode: "write", repo: REPO, run: failing.run, now: () => 1e12,
    compile: async () => { throw new Error("imports: shared/tools.md not found"); } });
  const unbuilt = await broken.act({ type: "workflow.edit", id: "agent-11", sha: BLOB, head: HEAD, content });
  assert.equal(unbuilt.compiled, undefined);
  const steps = failing.writes();
  assert.deepEqual(steps.map(c => c.slice(0, 2)), [["api", "--method=POST"], ["api", "--method=PUT"], ["pr", "create"]]);
  assert.match(steps[2][6], /run `gh aw compile` on this branch[\s\S]*could not compile it: imports: shared\/tools\.md not found/);

  const plan = action => planAction(action, { repo: REPO, snapshot: snapshotOf(fixture()) });
  const edit = { type: "workflow.edit", id: "run-100", sha: BLOB, head: HEAD, content: "on: push\n" };
  assert.equal(plan(edit)[1][2], "repos/octo/city/contents/.github/workflows/ci.yml");
  for (const [action, status, message] of [
    [{ ...edit, id: "issue-1" }, 404, /can be edited/],
    [{ ...edit, sha: "main" }, 400, /sha must be/],
    [{ ...edit, content: "" }, 400, /content must be/],
    [{ ...edit, content: "x".repeat(LIMITS.source + 1) }, 400, /content must be/],
  ]) assert.throws(() => plan(action), { status, message }, JSON.stringify(action).slice(0, 80));
  const dynamic = { ...fixture(), workflows: [{ id: 10, name: "CI", path: "dynamic/copilot", state: "active" }] };
  assert.equal(toCityData(dynamic).dispatch.get("run-100").source, undefined, "only files in .github/workflows");
});

test("workflow.create proposes a new agentic or Actions workflow file on a city/ branch as a pull request", async () => {
  const compiles = [], dirs = [];
  const compile = async (path, text) => {
    compiles.push([path, text]);
    const dir = await mkdtemp(COMPILE_PREFIX), file = join(dir, "lock.b64");
    dirs.push(dir);
    await writeFile(file, Buffer.from("name: Greet\n").toString("base64"));
    return { lock: "name: Greet\n", file, dispose: () => rm(dir, { recursive: true, force: true }) };
  };
  const gh = fakeGh(), city = createRealCity({ mode: "write", repo: REPO, run: gh.run, compile, now: () => 1e12 });
  const content = "---\non: issues\n---\n# Greet\n", branch = `city/greet-${(1e12).toString(36)}`;
  const out = await city.act({ type: "workflow.create", path: ".github/workflows/greet.md", content });
  assert.equal(out.id, "pull-8");
  assert.equal(out.compiled, ".github/workflows/greet.lock.yml");
  assert.deepEqual(compiles, [[".github/workflows/greet.md", content]]);
  assert.ok(gh.calls.some(c => c[1] === `repos/octo/city/git/ref/heads/main`), "starts from the default branch's head");
  assert.equal(existsSync(dirs[0]), false);
  const [ref, put, lockPut, pr] = gh.writes();
  assert.deepEqual(ref, ["api", "--method=POST", "repos/octo/city/git/refs", `--raw-field=ref=refs/heads/${branch}`, `--raw-field=sha=${HEAD}`]);
  assert.deepEqual(put, ["api", "--method=PUT", "repos/octo/city/contents/.github/workflows/greet.md", "--raw-field=message=Add greet.md in the city",
    `--raw-field=content=${Buffer.from(content).toString("base64")}`, `--raw-field=branch=${branch}`], "a new file has no sha");
  assert.equal(lockPut[2], "repos/octo/city/contents/.github/workflows/greet.lock.yml");
  assert.deepEqual(pr.slice(0, 6), ["pr", "create", "--repo=octo/city", "--base=main", `--head=${branch}`, "--title=Add the greet.md workflow"]);

  const actions = fakeGh(), plain = createRealCity({ mode: "write", repo: REPO, run: actions.run, compile, now: () => 1e12 });
  assert.equal((await plain.act({ type: "workflow.create", path: ".github/workflows/nightly.yml", content: "on: workflow_dispatch\n" })).id, "pull-8");
  assert.deepEqual(actions.writes().map(c => c.slice(0, 3)), [["api", "--method=POST", "repos/octo/city/git/refs"],
    ["api", "--method=PUT", "repos/octo/city/contents/.github/workflows/nightly.yml"], ["pr", "create", "--repo=octo/city"]], "an Actions workflow needs no compile");
  assert.equal(compiles.length, 1);

  const taken = fakeGh();
  await assert.rejects(createRealCity({ mode: "write", repo: REPO, run: taken.run, compile }).act({ type: "workflow.create", path: ".github/workflows/triage.md", content }),
    { status: 409, message: /already exists/ });
  assert.deepEqual(taken.writes(), [], "an existing file is never replaced");
  await assert.rejects(createRealCity({ mode: "read", repo: REPO, run: fakeGh().run }).act({ type: "workflow.create", path: ".github/workflows/x.yml", content: "on: push\n" }), { status: 403 });

  const plan = action => planAction(action, { repo: REPO, snapshot: snapshotOf(fixture()), now: () => 1 });
  const create = { type: "workflow.create", path: ".github/workflows/x.yml", head: HEAD, content: "on: push\n" };
  checkWrite({ mode: "write", room: false, repo: REPO, snapshot: { data: {}, issues: new Map(), pulls: new Map() }, steps: plan(create) });
  for (const [action, message] of [
    [{ ...create, path: ".github/workflows/x.lock.yml" }, /path must/],
    [{ ...create, path: ".github/workflows/sub/x.yml" }, /path must/],
    [{ ...create, path: "README.md" }, /path must/],
    [{ ...create, head: "main" }, /head must be/],
    [{ ...create, content: " " }, /content must be/],
  ]) assert.throws(() => plan(action), { status: 400, message }, JSON.stringify(action).slice(0, 80));
});

test("ghAwCompiler compiles an edit in place in the checkout, then puts the checkout back as it was", { skip: process.platform === "win32" && "needs a POSIX shell" }, async () => {
  const base = await mkdtemp(join(tmpdir(), "repotown-city-test-")), root = join(base, "checkout"), wf = join(root, ".github", "workflows");
  try {
    await mkdir(join(root, "docs"), { recursive: true });
    await mkdir(join(root, ".github", "aw"), { recursive: true });
    await mkdir(wf, { recursive: true });
    const checkout = { ".github/workflows/triage.md": "---\non: issues\n---\n# Local edit\n", ".github/workflows/triage.lock.yml": "old lock\n",
      ".github/aw/actions-lock.json": "{}\n", ".gitattributes": "* text=auto\n", "docs/guide.md": "# Guide\n" };
    for (const [name, text] of Object.entries(checkout)) await writeFile(join(root, name), text);
    // A gh stand-in for `gh aw compile <id>`: it needs the referenced file from the repository, and writes what gh aw writes.
    const gh = join(base, "gh");
    await writeFile(gh, [
      "#!/bin/sh",
      '[ "$1 $2" = "aw compile" ] || exit 2',
      'test -f docs/guide.md || { echo "error: file not found: docs/guide.md" >&2; exit 1; }',
      '{ pwd; cat ".github/workflows/$3.md"; } > ".github/workflows/$3.lock.yml"',
      'mkdir -p .github/aw && echo changed > .github/aw/actions-lock.json && echo "*.lock.yml linguist-generated" >> .gitattributes',
      ""].join("\n"));
    await chmod(gh, 0o755);
    const edited = "---\non: issues\n---\n# New\n\n{{#runtime-import docs/guide.md}}\n";
    const out = await ghAwCompiler({ gh, root })(".github/workflows/triage.md", edited);
    try {
      const [cwd, ...rest] = out.lock.split("\n");
      assert.equal(await realpath(cwd), await realpath(root), "compiles in the checkout");
      assert.equal(rest.join("\n"), edited, "the edited file is what compiles");
      assert.equal(Buffer.from(await readFile(out.file, "utf8"), "base64").toString(), out.lock);
      assert.ok(!out.file.startsWith(root), "the upload lives outside the checkout");
    } finally { await out.dispose(); }
    assert.equal(existsSync(join(out.file, "..")), false, "the upload folder is removed");
    for (const [name, text] of Object.entries(checkout)) assert.equal(await readFile(join(root, name), "utf8"), text, `${name} is as it was`);

    // Files the checkout did not have are removed again, and a failed compile restores too.
    await rm(join(wf, "triage.lock.yml"));
    await rm(join(root, ".gitattributes"));
    await rm(join(root, ".github", "aw"), { recursive: true });
    await (await ghAwCompiler({ gh, root })(".github/workflows/triage.md", edited)).dispose();
    assert.deepEqual([existsSync(join(wf, "triage.lock.yml")), existsSync(join(root, ".github", "aw")), existsSync(join(root, ".gitattributes"))], [false, false, false]);
    await rm(join(root, "docs", "guide.md"));
    await assert.rejects(ghAwCompiler({ gh, root })(".github/workflows/triage.md", edited), { status: 502, message: /docs\/guide\.md/ });
    assert.equal(await readFile(join(wf, "triage.md"), "utf8"), checkout[".github/workflows/triage.md"], "a failed compile restores the workflow");
    await assert.rejects(ghAwCompiler({ gh })(".github/workflows/triage.md", edited), { status: 502 }, "without a checkout, references do not resolve");
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test("checkWrite lets gh api write only one workflow file on a new city/ branch", () => {
  const quiet = console.error;
  console.error = () => {};
  try {
    const snapshot = { data: {}, issues: new Map(), pulls: new Map() }, ok = { mode: "write", room: false, repo: REPO, snapshot };
    const steps = planAction({ type: "workflow.edit", id: "agent-11", sha: BLOB, head: HEAD, content: "on: issues\n" }, { repo: REPO, snapshot: snapshotOf(fixture()), now: () => 1 });
    checkWrite({ ...ok, steps });
    const [ref, put, pr] = steps, lockPut = ["api", "--method=PUT", "repos/octo/city/contents/.github/workflows/triage.lock.yml", "--raw-field=message=m",
      `--field=content=@${COMPILE_PREFIX}abc123/lock.b64`, `--raw-field=branch=${put[6].slice(19)}`];
    checkWrite({ ...ok, steps: [lockPut] });
    for (const [bad, message] of [
      [[["api", "--method=DELETE", ...ref.slice(2)]], /POST or PUT/],
      [[["api", "--method=POST", "repos/evil/repo/git/refs", ...ref.slice(3)]], /not a city write/],
      [[["api", "--method=PUT", "repos/octo/city/contents/README.md", ...put.slice(3)]], /not a city write/],
      [[["api", "--method=POST", ref[2], "--raw-field=ref=refs/heads/main", ref[4]]], /city\/ branch/],
      [[[...put, "--raw-field=committer=x"]], /fields/],
      [[[...put.slice(0, 4), "--raw-field=content=not base64!", ...put.slice(5)]], /base64/],
      [[["pr", "create", `--repo=${REPO}`, "--head=main", "--title=x"]], /city\/ branch/],
      [[ref, put, lockPut, pr, pr], /four/],
      [[[...lockPut.slice(0, 4), "--field=content=@/etc/passwd", lockPut[5]]], /compiled lock file/],
      [[[...lockPut.slice(0, 4), `--field=content=@${COMPILE_PREFIX}../x/lock.b64`, lockPut[5]]], /compiled lock file/],
      [[["api", "--method=PUT", put[2], ...lockPut.slice(3)]], /only to a \.lock\.yml/],
      [[[...lockPut.slice(0, 4), "--field=message=@/etc/passwd", lockPut[5]]], /fields/],
    ]) assert.throws(() => checkWrite({ ...ok, steps: bad }), { invariant: true, message }, JSON.stringify(bad).slice(0, 80));
  } finally {
    console.error = quiet;
  }
});
