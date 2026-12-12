import assert from "node:assert/strict";
import { test } from "node:test";
import { approvedIssue, effectsMatch, eligiblePull, planFactory, publicationReady } from "./factory.mjs";

const repository = "githubnext/repotown";
const revision = "a".repeat(40);
const now = new Date("2026-12-14T12:00:00Z");
const issue = { number: 7, state: "open", updated_at: "2026-12-14T11:00:00Z",
  labels: [{ name: "factory:approved" }] };
const pull = { number: 12, state: "open", draft: false,
  updated_at: "2026-12-14T11:00:00Z", labels: [],
  head: { sha: revision, repo: { full_name: repository } },
  base: { repo: { full_name: repository } } };
const context = { repository, now };
const task = { kind: "code", repository, revision, issue: issue.number };

/** @param {Record<string, unknown>} overrides */
function api(overrides = {}) {
  const routes = {
    "GET /repos/{owner}/{repo}/issues/{issue_number}": issue,
    "GET /repos/{owner}/{repo}/issues/{issue_number}/events": [
      { event: "labeled", label: { name: "factory:approved" }, actor: { login: "maintainer" } },
    ],
    "GET /repos/{owner}/{repo}/collaborators/{username}/permission": { permission: "write" },
    "GET /repos/{owner}/{repo}/pulls": [],
    "GET /repos/{owner}/{repo}/pulls/{pull_number}": pull,
    "GET /repos/{owner}/{repo}/issues/{issue_number}/comments": [],
    "GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews": [],
    ...overrides,
  };
  /** @param {string} route */
  return async route => {
    assert.ok(Object.hasOwn(routes, route), `Unexpected API route: ${route}`);
    return routes[/** @type {keyof typeof routes} */ (route)];
  };
}

test("factory plans daily research by default and limits coding to UTC weekdays", () => {
  const input = { repository, revision, now, issues: [issue], pulls: [pull] };
  const first = planFactory(input);
  const second = planFactory({ ...input, now: new Date("2026-12-14T18:00:00Z") });
  assert.deepEqual(first, second);
  assert.ok(first.some(node => node.pool === "research"));
  assert.equal(first.filter(node => node.pool === "coding").length, 1);
  const weekend = planFactory({ ...input, now: new Date("2026-12-12T12:00:00Z") });
  assert.ok(weekend.every(node => node.pool !== "coding"));
  assert.ok(weekend.some(node => node.pool === "research"));
  assert.ok(weekend.some(node => node.worker_profile === "factory-review"));
});

test("PR selection rejects forks, drafts, paused and closed PRs", () => {
  assert.equal(eligiblePull(pull, repository), true);
  for (const pr of [
    { ...pull, draft: true }, { ...pull, state: "closed" },
    { ...pull, labels: [{ name: "factory:pause" }] },
    { ...pull, head: { ...pull.head, repo: null } },
    { ...pull, head: { ...pull.head, repo: { full_name: "someone/fork" } } },
  ]) assert.equal(eligiblePull(pr, repository), false);
});

test("issue labels require a current maintainer-authorized approval event", async () => {
  assert.equal(await approvedIssue(api(), repository, issue.number), true);
  assert.equal(await approvedIssue(api({
    "GET /repos/{owner}/{repo}/collaborators/{username}/permission": { permission: "read" },
  }), repository, issue.number), false);
  assert.equal(await approvedIssue(api({
    "GET /repos/{owner}/{repo}/issues/{issue_number}/events": [],
  }), repository, issue.number), false);
  assert.equal(await approvedIssue(api({
    "GET /repos/{owner}/{repo}/issues/{issue_number}/events": Array(100).fill({}),
  }), repository, issue.number), false);
  assert.equal(await approvedIssue(api({
    "GET /repos/{owner}/{repo}/issues/{issue_number}": { ...issue, state: "closed" },
  }), repository, issue.number), false);
});

test("publication rechecks authorization, weekday and open coding capacity", async () => {
  assert.equal(await publicationReady(task, context, api()), true);
  assert.equal(await publicationReady({ ...task, repository: "someone/else" }, context, api()), false);
  assert.equal(await publicationReady(task, {
    ...context, now: new Date("2026-12-12T12:00:00Z"),
  }, api()), false);
  for (const marker of ["<!-- factory-issue:7 -->", "<!-- repotown-factory-code -->"]) {
    assert.equal(await publicationReady(task, context, api({
      "GET /repos/{owner}/{repo}/pulls": [{ body: marker }],
    })), false);
  }
  await assert.rejects(publicationReady(task, context, api({
    "GET /repos/{owner}/{repo}/pulls": Array(100).fill({ body: "" }),
  })), /truncated/);
  await assert.rejects(publicationReady(task, context, async () => {
    throw new Error("API unavailable");
  }), /API unavailable/);
});

test("review publication rejects a changed head after the agent finishes", async () => {
  const review = { kind: "review", repository, revision, pr: pull.number, head: revision };
  assert.equal(await publicationReady(review, context, api()), true);
  assert.equal(await publicationReady(review, context, api({
    "GET /repos/{owner}/{repo}/pulls/{pull_number}": {
      ...pull, head: { ...pull.head, sha: "b".repeat(40) },
    },
  })), false);
});

test("Claim publication rejects wrong targets and PRs missing capacity markers", () => {
  const review = { kind: "review", repository, revision, pr: pull.number, head: revision };
  assert.equal(effectsMatch(review, [{ type: "add_comment", item_number: 12 }]), true);
  assert.equal(effectsMatch(review, [{ type: "add_comment", item_number: 13 }]), false);
  assert.equal(effectsMatch(review, [{ type: "add_comment", item_number: 12, reply_to_id: 1 }]), false);
  assert.equal(effectsMatch(review, [{ type: "create_issue", body: "Wrong effect" }]), false);
  assert.equal(effectsMatch(review, [{ type: "noop", repo: "someone/else" }]), false);
  assert.equal(effectsMatch(task, [{
    type: "create_pull_request",
    body: "<!-- factory-issue:7 -->\n<!-- repotown-factory-code -->",
  }]), true);
  assert.equal(effectsMatch(task, [{ type: "create_pull_request", body: "Missing markers" }]), false);
  assert.equal(effectsMatch(task, [{ type: "noop" }]), true);
  assert.equal(effectsMatch(task, null), false);
});

test("Sous Chef requires inactivity and stops after the same head or two rounds", async () => {
  const finish = { kind: "finish", repository, revision, pr: pull.number, head: revision };
  const help = { ...pull, labels: [{ name: "factory:help" }] };
  const routes = { "GET /repos/{owner}/{repo}/pulls/{pull_number}": help };
  assert.equal(await publicationReady(finish, context, api(routes)), true);
  assert.equal(await publicationReady(finish, context, api({
    ...routes,
    "GET /repos/{owner}/{repo}/issues/{issue_number}/comments": [
      { body: "New feedback", updated_at: "2026-12-14T11:59:00Z" },
    ],
  })), false);
  for (const heads of [[revision], ["b".repeat(40), "c".repeat(40)]]) {
    assert.equal(await publicationReady(finish, context, api({
      ...routes,
      "GET /repos/{owner}/{repo}/issues/{issue_number}/comments": heads.map(head => ({
        body: `<!-- factory-finish:12:${head} -->`, updated_at: "2026-12-14T10:00:00Z",
      })),
    })), false);
  }
});
