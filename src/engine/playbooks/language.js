import { CHECKS, PLAYBOOK_ICONS } from "../catalog.js";
import { ACTIONS, ACTION_TARGETS, definePlaybook, DOMAINS, freeze, STARTERS, STRATEGIES } from "./manifest.js";

const integer = (min, max, unit = "") => ({ min, max, unit });
const priority = integer(-100, 100), minutes = integer(0, 10080, "min");
const weighted = value => ({ value, choices: [2, 8], weight: integer(1, 100, "%"), total: 100 });
const duration = min => weighted({ Hours: integer(min, 168, "h"), Minutes: integer(min, 10080, "min") });
const entity = kind => kind === "pull" ? "PullRequest" : "Issue";
const tile = (id, label, icon, inputs, output, parameters, help) => ({ id, label, icon, inputs, output, parameters, help });
const filter = (id, label, icon, parameters, help, type = "T") =>
  tile(id, label, icon, [`Query<${type}>`], `Filter<${type}>`, parameters, help);

export const TILES = freeze([
  tile("issue", "Issue", "issue-opened", [], "Query<Issue>", {}, "Start with all issues."),
  tile("pull", "Pull request", "git-pull-request", [], "Query<PullRequest>", {}, "Start with all pull requests."),
  tile("from", "Query reference", "git-branch", ["Query<T>"], "Query<T>", { ref: "query" }, "Reuse a named set without copying its filters."),
  filter("state", "Open", "issue-opened", { values: ["open"] }, "Keep open items only."),
  filter("checks", "Check status", "check-circle", { values: [...CHECKS] }, "Match the PR's check status.", "PullRequest"),
  filter("domain", "Domain", "tag", { values: [...DOMAINS] }, "Match the work domain."),
  filter("priority", "Work priority", "shield", { values: ["security", "maintenance", "ux"] }, "Match the item's priority, not the rule score."),
  filter("minDebt", "Minimum technical debt", "credit-card", integer(1, 1000000, "min"), "Require at least this much technical debt."),
  filter("minForecast", "Minimum forecast interest", "clock", integer(1, 1000000, "min"), "Require at least this much forecast interest."),
  tile("ratioOfCounts", "Ratio of counts", "stack", ["Query<T>", "Query<T>"], "Metric<T>", { refs: 2 }, "Divide the first count by the second."),
  tile("metric", "Metric reference", "workflow", ["Metric<T>"], "Metric<T>", { ref: "metric" }, "Read a named ratio."),
  tile("abovePercent", "Above", "eye", ["Metric<T>", "Percent"], "Condition", integer(0, 100, "%"), "Strictly greater; an empty denominator never matches."),
  ...Object.keys(ACTIONS).map(id => {
    const type = entity(ACTION_TARGETS[id]);
    return tile(id, `Offer: ${id}`, PLAYBOOK_ICONS[id], [`Query<${type}>`, ...(type === "Issue" ? ["Strategy?"] : [])],
      `Action<${type}>`, { targets: "query" }, `${ACTIONS[id]} if eligible and selected.`);
  }),
  tile("rule", "Rule", "book", ["Condition?", "Action<T>", "Priority", "Duration", "Model?"], "Rule", {}, "An independent offer, not an instruction."),
  tile("score", "Priority", "star-fill", [], "Priority", priority, "Base score before personal overrides."),
  tile("cooldownMinutes", "Cooldown", "hourglass", [], "Duration", minutes, "Minimum wait in minutes."),
  ...STRATEGIES.map((id, i) => tile(id, ["Standard", "Rapid", "Refactor"][i], ["gear", "zap", "sync"][i], [], "Strategy",
    { value: id }, ["Use ordinary delivery.", "Deliver rapidly and borrow.", "Spend time repaying debt."][i])),
  tile("preferenceOffset", "Preference", "smiley", [], "Distribution<Priority>", weighted(priority), "Weighted preference offsets."),
  tile("startDelay", "Start delay", "clock", [], "Distribution<Delay>", duration(0), "Weighted waits before starting."),
  tile("work", "Work duration", "calendar", [], "Distribution<Work>", duration(1), "Weighted base effort."),
  tile("outcome", "Investigation outcome", "comment", [], "Distribution<Outcome>",
    weighted({ values: ["investigated", "inconclusive", "blocked"] }), "Weighted reports for investigations only."),
]);
export const specs = new Map(TILES.map(t => [t.id, t]));
const defaults = new Map(STARTERS.map(book => {
  const { action, model } = book.contributes.find(c => c.rule).rule;
  return [action.id, model];
}));
export const modelOf = rule => rule.model ?? defaults.get(rule.action.id);
export const distributionId = key => key.replace(/Hours$|Minutes$/, "");

function describeQuery(query) {
  const source = query.from ? `items from "${query.from}"` : query.kind === "pull" ? "pull requests" : "issues";
  const checks = { failure: "failing", success: "passing", running: "running", pending: "pending" };
  const filters = [
    query.checks && `${checks[query.checks]} checks`, query.domain && `the ${query.domain} domain`,
    query.priority && `${query.priority} priority`, query.minDebt && `at least ${query.minDebt} min of debt`,
    query.minForecast && `at least ${query.minForecast} min of forecast interest`,
  ].filter(Boolean);
  return `${query.state ? "open " : ""}${source}${filters.length ? ` with ${filters.join(" and ")}` : ""}`;
}

export function describePlaybook(book) {
  const simple = book.contributes.length === 2;
  const verbs = { code: "Code", review: "Review", investigate: "Investigate", repair: "Repair findings on", delegate: "Delegate" };
  return book.contributes.map(({ id, query, metric, rule }) => {
    if (query) return simple ? "" : `Select ${describeQuery(query)} as "${id}".`;
    if (metric) {
      const [a, b] = metric.ratioOfCounts;
      return `Calculate "${id}" by dividing the count of "${a}" by the count of "${b}".`;
    }
    const { action, when, priority, cooldownMinutes, model } = rule;
    const target = simple ? describeQuery(book.contributes.find(c => c.query).query) : `items in "${action.targets}"`;
    const condition = when ? ` when "${when.metric}" exceeds ${when.abovePercent}%` : "";
    const strategy = action.strategy ? ` using the ${action.strategy} strategy` : "";
    const custom = Object.entries(model).filter(([key, rows]) =>
      key !== "version" && JSON.stringify(rows) !== JSON.stringify(defaults.get(action.id)[key]));
    const details = custom.map(([key, rows]) => {
      const unit = key.endsWith("Hours") ? " h" : key.endsWith("Minutes") ? " min" : "";
      return `${specs.get(distributionId(key)).label}: ${rows.map(([x, w]) => `${x}${unit} (${w}%)`).join(", ")}.`;
    });
    const offer = `${verbs[action.id]} ${target}${action.id === "delegate" ? " to Copilot" : ""}`;
    return [`${simple ? "" : `${id}: `}${offer}${strategy}${condition}. Priority ${priority}, cooldown ${cooldownMinutes} min.`,
      ...details].join(" ");
  }).filter(Boolean).join("\n");
}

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
    if (row.query) return row.query.checks && descendants.has(candidate);
    if (row.metric) return descendants.has(first) !== descendants.has(second);
    return descendants.has(first);
  });
  return {
    roots: fixed ? [node.kind] : ["issue", "pull"],
    queries: nodes.filter(n => n.row.query && !descendants.has(n) && (!fixed || n.kind === node.kind)),
  };
}
