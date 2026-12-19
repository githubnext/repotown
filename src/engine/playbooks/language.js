import { CHECKS, PLAYBOOK_ICONS } from "../catalog.js";
import { ACTIONS, ACTION_TARGETS, definePlaybook, DOMAINS, FOCUS_ACTIONS, FOCUS_TESTS, FOCUS_WORK, freeze, INVESTIGATION_OUTCOMES, isMeeting,
  AUTHOR_KINDS, REPAIR_CONDITIONS, REPAIR_POLICIES, REVIEW_ROUTES, STARTERS, STRATEGIES } from "./manifest.js";
import { ARTIFACTS, DEVELOPMENT } from "./specification.js";

const integer = (min, max, unit = "") => ({ min, max, unit });
const priority = integer(-100, 100), minutes = integer(0, 10080, "min");
const weighted = value => ({ value, choices: [2, 8], weight: integer(1, 100, "%"), total: 100 });
const duration = min => weighted({ Hours: integer(min, 168, "h"), Minutes: integer(min, 10080, "min") });
const entity = kind => kind === "pull" ? "PullRequest" : kind === "hall" ? "TownHall" : kind === "work" ? "WorkItem" : "Issue";
const tile = (id, label, icon, inputs, output, parameters, help) => ({ id, label, icon, inputs, output, parameters, help });
const filter = (id, label, icon, parameters, help, type = "T") =>
  tile(id, label, icon, [`Query<${type}>`], `Filter<${type}>`, parameters, help);
const policies = {
  adaptive: ["Adaptive", "Pause coding or review for urgent or related repairs. Otherwise wait."],
  immediate: ["Immediate", "Pause eligible coding or review for a blocking repair."],
  deferred: ["Deferred", "Finish the current task before taking a blocking repair."],
  batched: ["Batched", "At a task boundary, also accept nonblocking findings."],
  senior: ["Senior", "For expensive repairs, require domain competency of at least 80 and pay for transfer."],
  agent: ["Agent-assisted", "Use a session slot for known work. Brief and verify the agent."],
  rewrite: ["Rewrite", "Replace a linked open issue’s PR only when remaining work exceeds replacement. Otherwise repair."],
};
const observations = {
  pending: ["Repair pending", "There is a blocking request or an unresolved finding."],
  blocking: ["Blocking repair", "Approval or merge requires a repair."],
  assigned: ["Assigned to me", "The resident is responsible for this pending repair."],
  codingFlow: ["Related coding flow", "The resident is focused on coding related to this PR."],
  reviewFlow: ["Related review flow", "The resident is focused on a review related to this PR."],
  currentCodingFlow: ["In coding flow", "The resident is focused on coding, even if unrelated."],
  currentReviewFlow: ["In review flow", "The resident is focused on review, even if unrelated."],
  urgent: ["Urgent repair", "Blocking security or high-severity feedback."],
  boundary: ["At task boundary", "No personal task or agent needs the resident’s attention."],
  related: ["Related work", "The current task shares the linked issue or a component."],
  budgetExceeded: ["Effort budget reached", "Active repair minutes have reached the town budget."],
  iterationExceeded: ["Iteration budget reached", "Repair submissions have reached the town budget."],
  escalationEligible: ["Can escalate", "An expensive repair and a qualified senior resident."],
  agentEligible: ["Can use agent", "Known work, agent coverage and a free session slot are available."],
  readyForReview: ["Ready for re-review", "A revised head is clear of blockers and needs review."],
  workload: ["known workload", "Minutes remaining across observed findings."],
  findings: ["findings", "Number of unresolved observed findings."],
  size: ["PR size", "Current pull request size in lines."],
  observedQuality: ["observed quality", "Quality estimated from reported findings, not hidden defects."],
  iterations: ["iterations", "Repair submissions so far."],
  ageMinutes: ["age", "Minutes since the request, or since the head opened."],
  estimateMinutes: ["estimate", "Estimated remaining repair minutes including conflict work."],
  familiarity: ["familiarity", "The resident’s familiarity with this pull request."],
};

export const TILES = freeze([
  tile("issue", "Issue", "issue-opened", [], "Query<Issue>", {}, "Start with all issues."),
  tile("pull", "Pull request", "git-pull-request", [], "Query<PullRequest>", {}, "Start with all pull requests."),
  tile("hall", "Town hall", "git-branch", [], "Query<TownHall>", {}, "Plan new work, even in an empty town."),
  tile("from", "Query reference", "git-branch", ["Query<T>"], "Query<T>", { ref: "query" }, "Reuse a named set without copying its filters."),
  filter("state", "State", "issue-opened", { values: ["open", "draft"] }, "Keep open items or draft pull requests."),
  filter("checks", "Check status", "check-circle", { values: [...CHECKS] }, "Match the PR's check status.", "PullRequest"),
  filter("domain", "Domain", "tag", { values: [...DOMAINS] }, "Match the work domain."),
  filter("priority", "Work priority", "shield", { values: ["security", "maintenance", "ux"] }, "Match the item's priority, not the rule score."),
  filter("minDebt", "Minimum technical debt", "credit-card", integer(1, 1000000, "min"), "Require at least this much technical debt."),
  filter("minForecast", "Minimum forecast interest", "clock", integer(1, 1000000, "min"), "Require at least this much forecast interest."),
  tile("ratioOfCounts", "Ratio of counts", "stack", ["Query<T>", "Query<T>"], "Metric<T>", { refs: 2 }, "Divide the first count by the second."),
  tile("metric", "Metric reference", "workflow", ["Metric<T>"], "Metric<T>", { ref: "metric" }, "Read a named ratio."),
  tile("abovePercent", "Above", "eye", ["Metric<T>", "Percent"], "Condition", integer(0, 100, "%"), "Strictly greater; an empty denominator never matches."),
  tile("focusTest", "Cognitive condition", "eye", [], "FocusTest", { values: FOCUS_TESTS },
    "Check the resident, requested task or review period. Urgent includes emergencies."),
  tile("focusAction", "Focus decision", "sync", ["FocusTest"], "FocusDecision", { values: FOCUS_ACTIONS },
    "Choose context acquisition, checkpointing or the first matching response. No decision can waive a flow threshold."),
  ...Object.entries(REPAIR_CONDITIONS).map(([id, spec]) => {
    const [label, help] = observations[spec.fact];
    const bound = spec.op === "is" ? "" : spec.op === "min" ? "Minimum " : "Maximum ";
    return tile(id, bound + label, "eye", ["PullRequest", "Resident"], "RepairCondition", spec, help);
  }),
  ...REPAIR_POLICIES.map(id => tile(id, policies[id][0], PLAYBOOK_ICONS.repair, [], "RepairPolicy", { value: id }, policies[id][1])),
  ...Object.keys(ACTIONS).map(id => {
    const type = entity(ACTION_TARGETS[id]);
    return tile(id, `${isMeeting(id) ? "Schedule" : "Offer"}: ${id}`, PLAYBOOK_ICONS[id],
      [`Query<${type}>`, ...(FOCUS_WORK.includes(id) ? ["FocusDecision*"] : []), ...(["code", "delegate"].includes(id) ? ["Strategy?", "ReviewRoute?", "Draft?"] : []),
        ...(id === "repair" ? ["RepairPolicy?"] : []), ...(["repair", "review"].includes(id) ? ["RepairCondition*"] : []),
        ...(isMeeting(id) ? ["Meeting"] : []), ...(id === "chat" ? ["ChatTemplate"] : [])],
      `Action<${type}>`, { targets: "query" }, isMeeting(id) ? `${ACTIONS[id]} on the assigned residents' calendar.` : `${ACTIONS[id]} if eligible and selected.`);
  }),
  tile("rule", "Rule", "book", ["Condition?", "Action<T>", "Priority", "Duration", "Model?"], "Rule", {}, "An independent offer, not an instruction."),
  tile("draft", "Draft PR", "git-pull-request-draft", [], "Draft", {}, "Publish a draft. A separate action must mark it ready for review."),
  tile("development", "Development order", "workflow", [], "Development", { values: DEVELOPMENT },
    "Code directly, wait for a specification, or require a relevant failing assertion before implementing."),
  tile("artifact", "Repair artifact", "file-code", [], "Artifact", { values: ARTIFACTS },
    "Repair observed implementation, specification or test findings. No hidden intent is available to the policy."),
  tile("score", "Priority", "star-fill", [], "Priority", priority, "Base score before personal overrides."),
  tile("cooldownMinutes", "Cooldown", "hourglass", [], "Duration", minutes, "Minimum wait in minutes."),
  ...STRATEGIES.map((id, i) => tile(id, ["Standard", "Rapid", "Refactor"][i], ["gear", "zap", "sync"][i], [], "Strategy",
    { value: id }, ["Use ordinary delivery.", "Deliver rapidly and borrow.", "Spend time repaying debt."][i])),
  tile("preferenceOffset", "Preference", "smiley", [], "Distribution<Priority>", weighted(priority), "Weighted preference offsets."),
  tile("startDelay", "Start delay", "clock", [], "Distribution<Delay>", duration(0), "Weighted waits before starting."),
  tile("work", "Work duration", "calendar", [], "Distribution<Work>", duration(1), "Weighted base effort."),
  tile("outcome", "Investigation outcome", "comment", [], "Distribution<Outcome>",
    weighted({ values: INVESTIGATION_OUTCOMES }), "Weighted investigation reports or a request to rerun failed tests."),
  filter("authorKind", "Author kind", "smiley", { values: AUTHOR_KINDS }, "Match human, agent or unknown PR authors.", "PullRequest"),
  tile("reviewRoute", "Review route", "comment-discussion", [], "ReviewRoute", { values: REVIEW_ROUTES },
    "Request human review, a bot comment, both or neither. Required approvals still apply."),
]);
export const specs = new Map(TILES.map(t => [t.id, t]));
const defaults = new Map(STARTERS.map(book => {
  const { action, model } = book.contributes.find(c => c.rule).rule;
  return [action.id, model];
}));
export const modelOf = rule => rule.model ?? defaults.get(rule.action.id);
export const distributionId = key => key.replace(/Hours$|Minutes$/, "");

// Each edge is a slot in the editable syntax, including both operands of a self-ratio.
export function references({ query, metric, rule }) {
  if (query) return query.from ? [[query, "from"]] : [];
  if (metric) return [0, 1].map(i => [metric.ratioOfCounts, i]);
  return [[rule.action, "targets"], ...(rule.when ? [[rule.when, "metric"]] : [])];
}

export function projectPlaybook(input) {
  definePlaybook(input);
  // Keep source rows, not normalized copies: an absent model is distinct from an explicit one.
  const nodes = structuredClone(input.contributes).map(row => ({
    row, type: row.query ? "Query" : row.metric ? "Metric" : "Rule", uses: 0, dependencies: [], kind: null,
  }));
  const byId = new Map(nodes.map(node => [node.row.id, node]));
  for (const node of nodes) {
    for (const [owner, key] of references(node.row)) {
      const source = byId.get(owner[key]);
      source.uses++;
      node.dependencies.push(source);
    }
  }
  // Validation has already proved acyclicity and equality of both metric operands.
  function resolve(node) {
    return node.kind ??= node.row.query?.kind ?? resolve(node.dependencies[0]);
  }
  nodes.forEach(resolve);
  return { id: input.id, nodes, byId };
}

// Incomplete field edits still need a declaration for validation.
export const declaration = graph => ({ version: 1, id: graph.id, contributes: graph.nodes.map(n => n.row) });

export function toManifest(graph) {
  const input = declaration(graph);
  definePlaybook(input);
  return structuredClone(input);
}

export function rename(graph, node, next) {
  const old = node.row.id;
  if (old !== next && graph.byId.has(next)) throw new Error(`Duplicate contribution ID: ${next}`);
  for (const { row } of graph.nodes) {
    for (const [owner, key] of references(row)) if (owner[key] === old) owner[key] = next;
  }
  graph.byId.delete(old);
  node.row.id = next;
  graph.byId.set(next, node);
}

export function filtersFor({ row: { query }, kind }) {
  if (kind === "hall") return [];
  return TILES.filter(t => t.output.startsWith("Filter<") && !(t.id in query) &&
    (t.output === "Filter<T>" || t.output === `Filter<${entity(kind)}>`));
}

export function sourcesFor({ nodes }, node) {
  const descendants = new Set(nodes.filter(candidate => {
    for (let n = candidate; n?.row.query; n = n.dependencies[0]) if (n === node) return true;
    return false;
  }));
  // Both operands can change dimension together, but a condition never constrains its target.
  const fixed = nodes.some(candidate => {
    const { row, dependencies: [first, second] } = candidate;
    if (row.query) return (row.query.checks || row.query.authorKind || row.query.state === "draft") && descendants.has(candidate);
    if (row.metric) return descendants.has(first) !== descendants.has(second);
    return descendants.has(first);
  });
  return {
    roots: fixed ? [node.kind] : ["issue", "pull", "hall"],
    queries: nodes.filter(n => n.row.query && !descendants.has(n) && (!fixed || n.kind === node.kind)),
  };
}
