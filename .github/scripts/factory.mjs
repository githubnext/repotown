export const researchers = [
  "daily-city-playtest",
  "daily-city-accessibility",
  "daily-city-performance",
  "daily-city-backend",
  "factory-dreamer",
];

/**
 * @typedef {{number: number, updated_at: string, state: string,
 * labels: {name: string}[], pull_request?: object}} Issue
 * @typedef {{number: number, state: string, draft: boolean, updated_at: string,
 * head: {sha: string, repo: {full_name: string} | null},
 * base: {repo: {full_name: string}}, labels: {name: string}[]}} Pull
 * @typedef {{graph_id: string, node_key: string, pool: string, priority: number,
 * fairness_key: string, worker_profile: string, payload: Record<string, unknown>}} Node
 */

/** @param {{labels: {name: string}[]}} item @param {string} name */
const labelled = (item, name) => item.labels.some(label => label.name === name);

/** @param {Pull} pr @param {string} repository */
export function eligiblePull(pr, repository) {
  return pr.state === "open" && !pr.draft &&
    pr.head.repo?.full_name === repository && pr.base.repo.full_name === repository &&
    !labelled(pr, "factory:pause");
}

/**
 * @param {{repository: string, revision: string, now: Date, issues: Issue[],
 * pulls: Pull[]}} input
 */
export function planFactory({ repository, revision, now, issues, pulls }) {
  /** @type {Node[]} */
  const nodes = [];
  const day = now.toISOString().slice(0, 10);
  /** @param {string} key @param {string} pool @param {string} profile
   * @param {Record<string, unknown>} payload @param {number} priority */
  function add(key, pool, profile, payload, priority) {
    nodes.push({
      graph_id: `repotown:${key}`, node_key: "root", pool, priority,
      fairness_key: profile, worker_profile: profile,
      payload: { ...payload, repository, revision },
    });
  }
  for (const profile of researchers) {
    add(`research:${day}:${profile}`, "research", profile, { kind: "research", day }, 3);
  }
  // New coding is weekday-only; reviews and handoffs continue every day.
  if (now.getUTCDay() !== 0 && now.getUTCDay() !== 6) {
    for (const issue of issues.filter(issue => !issue.pull_request &&
      issue.state === "open" && labelled(issue, "factory:approved") &&
      !labelled(issue, "factory:pause")).slice(0, 10)) {
      add(`issue:${issue.number}`, "coding", "factory-code",
        { kind: "code", issue: issue.number }, 2);
    }
  }
  for (const pr of pulls.filter(pr => eligiblePull(pr, repository)).slice(0, 5)) {
    add(`review:${pr.number}:${pr.head.sha}`, "review", "factory-review",
      { kind: "review", pr: pr.number, head: pr.head.sha }, 2);
    if (labelled(pr, "factory:help") &&
      now.getTime() - Date.parse(pr.updated_at) >= 10 * 60 * 1000) {
      add(`finish:${pr.number}:${pr.head.sha}`, "review", "factory-sous-chef",
        { kind: "finish", pr: pr.number, head: pr.head.sha }, 1);
    }
  }
  return nodes;
}

/**
 * @typedef {{kind: string, repository: string, revision: string, issue?: number,
 * pr?: number, head?: string}} Task
 * @typedef {(route: string, parameters?: Record<string, unknown>) => Promise<unknown>} ReadAPI
 */

/**
 * Verify maintainer authorization, never trust an issue label alone.
 * @param {ReadAPI} read @param {string} repository @param {number} issue
 */
export async function approvedIssue(read, repository, issue) {
  const [owner, repo] = repository.split("/");
  const item = /** @type {Issue} */ (await read("GET /repos/{owner}/{repo}/issues/{issue_number}",
    { owner, repo, issue_number: issue }));
  if (item.state !== "open" || item.pull_request || !labelled(item, "factory:approved") ||
    labelled(item, "factory:pause")) return false;
  const events = /** @type {{event: string, label?: {name: string}, actor: {login: string}}[]} */ (
    await read("GET /repos/{owner}/{repo}/issues/{issue_number}/events",
      { owner, repo, issue_number: issue, per_page: 100 }));
  // A full page may omit a later unlabel/relabel. Require an unambiguous history.
  if (events.length === 100) return false;
  const approval = events.filter(event => event.label?.name === "factory:approved").at(-1);
  if (approval?.event !== "labeled") return false;
  const permission = /** @type {{permission: string}} */ (
    await read("GET /repos/{owner}/{repo}/collaborators/{username}/permission",
      { owner, repo, username: approval.actor.login }));
  return ["admin", "maintain", "write"].includes(permission.permission);
}

/** @param {Task} task @param {unknown} items */
export function effectsMatch(task, items) {
  if (!Array.isArray(items)) return false;
  return items.every(item => {
    if (!item || typeof item !== "object" || typeof item.type !== "string") return false;
    if (item.repo && item.repo !== task.repository) return false;
    if (["noop", "report_incomplete", "report_missing_data", "report_missing_tool"].includes(item.type))
      return true;
    if (item.type === "add_comment") {
      return ["review", "finish"].includes(task.kind) &&
        item.item_number === task.pr && item.reply_to_id === undefined;
    }
    if (item.type === "create_pull_request") {
      return task.kind === "code" && typeof item.body === "string" &&
        item.body.includes(`<!-- factory-issue:${task.issue} -->`) &&
        item.body.includes("<!-- repotown-factory-code -->");
    }
    if (item.type === "create_issue") return task.kind === "research";
    return item.type === "upload_artifact" && ["research", "code"].includes(task.kind);
  });
}

/**
 * Run in trusted runner jobs before inference and again before publication.
 * @param {Task} task @param {{repository: string, now: Date}} context
 * @param {ReadAPI} read
 */
export async function publicationReady(task, { repository, now }, read) {
  if (task.repository !== repository ||
    !/^[a-f0-9]{40,64}$/.test(task.revision)) return false;
  const [owner, repo] = repository.split("/");
  if (task.kind === "research") return true;
  if (task.kind === "code") {
    if (!Number.isSafeInteger(task.issue) || !task.issue ||
      [0, 6].includes(now.getUTCDay())) return false;
    if (!await approvedIssue(read, repository, task.issue)) return false;
    const prs = /** @type {{body: string | null}[]} */ (
      await read("GET /repos/{owner}/{repo}/pulls", { owner, repo, state: "open", per_page: 100 }));
    if (prs.length >= 100) throw new Error("Open PR capacity scan truncated");
    return !prs.some(pr => pr.body?.includes(`<!-- factory-issue:${task.issue} -->`)) &&
      !prs.some(pr => pr.body?.includes("<!-- repotown-factory-code -->"));
  }
  if (!["review", "finish"].includes(task.kind) || !Number.isSafeInteger(task.pr) ||
    !task.pr) return false;
  const pr = /** @type {Pull} */ (await read("GET /repos/{owner}/{repo}/pulls/{pull_number}",
    { owner, repo, pull_number: task.pr }));
  if (!eligiblePull(pr, repository) || pr.head.sha !== task.head) return false;
  if (task.kind === "review") return true;
  if (!labelled(pr, "factory:help") ||
    now.getTime() - Date.parse(pr.updated_at) < 10 * 60 * 1000) return false;
  const comments = /** @type {{updated_at: string, body: string}[]} */ (
    await read("GET /repos/{owner}/{repo}/issues/{issue_number}/comments",
      { owner, repo, issue_number: task.pr, per_page: 100 }));
  const reviews = /** @type {{submitted_at: string}[]} */ (
    await read("GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews",
      { owner, repo, pull_number: task.pr, per_page: 100 }));
  if (comments.length >= 100 || reviews.length >= 100) return false;
  const priorHandoffs = comments.flatMap(comment =>
    [...comment.body.matchAll(/<!-- factory-finish:(\d+):([a-f0-9]{40,64}) -->/g)]
      .filter(match => Number(match[1]) === task.pr).map(match => match[2]));
  if (new Set(priorHandoffs).size >= 2 || priorHandoffs.includes(task.head ?? "")) return false;
  return [...comments.map(comment => comment.updated_at),
    ...reviews.map(review => review.submitted_at)].every(time =>
    Number.isFinite(Date.parse(time)) && now.getTime() - Date.parse(time) >= 10 * 60 * 1000);
}
