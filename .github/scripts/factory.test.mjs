import assert from "node:assert/strict";
import { test } from "node:test";
import { approvedIssue, effectsMatch, eligiblePull, factoryTarget, planFactory, publicationReady } from "./factory.mjs";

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

test("direct dispatch selects one approved issue and one ready head even on weekends", async () => {
  const input = { repository, revision, issues: [issue], pulls: [pull], recent: new Set() };
  for (const day of ["2026-12-12", "2026-12-13", "2026-12-14"]) {
    assert.deepEqual(await planFactory({ ...input, now: new Date(`${day}T12:00:00Z`) }, api()), [
      { workflow: "factory-code", inputs: { issue: 7 } },
      { workflow: "factory-review", inputs: { pr: 12, head: revision } },
    ]);
  }
});

test("recent dispatches are skipped but an opted-in handoff can follow review", async () => {
  const recent = new Set(["factory-code:7", `factory-review:12:${revision}`]);
  const input = { repository, revision, now, issues: [issue], pulls: [pull], recent };
  assert.deepEqual(await planFactory(input, api()), []);
  const help = { ...pull, labels: [{ name: "factory:help" }] };
  assert.deepEqual(await planFactory({ ...input, pulls: [help] }, api({
    "GET /repos/{owner}/{repo}/pulls/{pull_number}": help,
  })), [{ workflow: "factory-sous-chef", inputs: { pr: 12, head: revision } }]);
});

test("worker identity fixes the task kind and invalid dispatch inputs fail closed", () => {
  const source = { repository, revision };
  assert.deepEqual(factoryTarget("daily-city-backend", {}, source), { ...source, kind: "research" });
  assert.deepEqual(factoryTarget("daily-city-playtest", {}, { ...source, dayNumber: 20808 }),
    { ...source, kind: "research", dayNumber: 20808 });
  assert.throws(() => factoryTarget("daily-city-playtest", {}, source), /day number/);
  assert.throws(() => factoryTarget("daily-city-playtest", {}, { ...source, dayNumber: -1 }), /day number/);
  assert.deepEqual(factoryTarget("factory-code", { issue: "7" }, source), task);
  assert.throws(() => factoryTarget("factory-code", { pr: "12" }, source), /number/);
  assert.throws(() => factoryTarget("factory-review", { pr: "12", head: "main" }, source), /PR target/);
  assert.throws(() => factoryTarget("unknown", { pr: "12", head: revision }, source), /PR target/);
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

test("publication rechecks authorization and open coding capacity every day", async () => {
  assert.equal(await publicationReady(task, context, api()), true);
  assert.equal(await publicationReady({ ...task, repository: "someone/else" }, context, api()), false);
  for (const day of ["2026-12-12", "2026-12-13"]) {
    const weekend = { ...context, now: new Date(`${day}T12:00:00Z`) };
    assert.equal(await publicationReady(task, weekend, api()), true);
    assert.equal(await publicationReady(task, weekend, api({
      "GET /repos/{owner}/{repo}/issues/{issue_number}/events": [],
    })), false);
  }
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

test("publication rejects wrong targets and PRs missing capacity markers", () => {
  const review = { kind: "review", repository, revision, pr: pull.number, head: revision };
  assert.equal(effectsMatch(review, [{ type: "add_comment", item_number: 12 }]), true);
  assert.equal(effectsMatch(review, [{ type: "add_comment", item_number: 13 }]), false);
  assert.equal(effectsMatch(review, [{ type: "add_comment", item_number: 12, reply_to_id: 1 }]), false);
  assert.equal(effectsMatch(review, [{ type: "create_issue", body: "Wrong effect" }]), false);
  assert.equal(effectsMatch(review, [{ type: "noop", repo: "someone/else" }]), false);
  const research = { kind: "research", repository, revision };
  assert.equal(effectsMatch(research, [{ type: "create_code_scanning_alert" }]), true);
  assert.equal(effectsMatch(review, [{ type: "create_code_scanning_alert" }]), false);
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
