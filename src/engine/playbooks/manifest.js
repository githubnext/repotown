// Portable playbooks describe observations and permitted work, never people or money.
import { fail, isObject, oneOf, random } from "../util.js";
import { AVATARS, CHECKS, ENGINES, MAX_PEOPLE } from "../catalog.js";
import { decideTarget, OFFER, offerTrigger, queryTrigger, repairTrigger } from "./townbyte.js";
import { ARTIFACTS, DEVELOPMENT, SPEC_ACTIONS } from "./specification.js";
import { validateApproach } from "../software/graph.js";

export const MAX_BOOKS = 32, MAX_BYTES = 32768;
export const FOCUS_TESTS = Object.freeze(["always", "sufficient", "concentrating", "inFlow", "recovering",
  "interruptible", "retained", "suspended", "boundary", "urgent", "related", "reviewWindow"]);
export const FOCUS_ACTIONS = Object.freeze(["concentrate", "checkpoint", "suspend", "resume", "accept", "defer"]);
export const FOCUS_WORK = Object.freeze(["code", "repair", "review", "delegate"]);
const protect = [{ when: "urgent", do: "accept" }, { when: "related", do: "accept" },
  { when: "boundary", do: "accept" }, { when: "always", do: "defer" }];
export const focusPlan = (requests = protect) => [
  { when: "suspended", do: "resume" }, { when: "always", do: "concentrate" },
  { when: "inFlow", do: "checkpoint" }, ...requests,
];

export function validateFocus(rows, at) {
  if (!Array.isArray(rows) || rows.length > 12) fail(`${at} needs up to 12 focus decisions`);
  for (const row of rows) {
    fields(row, ["when", "do"], at);
    oneOf(row.when, FOCUS_TESTS, `${at}.when`);
    oneOf(row.do, FOCUS_ACTIONS, `${at}.do`);
  }
}
export const ACTIONS = Object.freeze({
  investigate: "Investigate failing PRs", review: "Review open PRs", repair: "Repair findings",
  code: "Code an open issue", delegate: "Delegate an issue to Copilot",
  createIssue: "Plan a new issue", createEpic: "Plan an epic with child issues", assign: "Assign issues to developers",
  place: "Place backlog issues in town", closeEpic: "Close epics whose child issues are done",
  meeting: "Attend a meeting", standup: "Attend team standup",
  chat: "Post a message in chat",
  ready: "Mark draft PRs ready for review",
  specify: "Write a behavior specification", clarify: "Clarify a requirement",
  reviewSpec: "Review specification intent", writeTests: "Write requirement-linked tests",
  checkBehavior: "Run behavior assertions", explore: "Explore intended behavior",
  commitPush: "Commit & push local edits",
  stabilizeTests: "Improve test stability",
});
export const CHAT_DEFAULT = "greeting";
export const CHAT_TEMPLATES = Object.freeze({
  greeting: "Hello from Town Hall!",
  issues: "Open issues: {count} ({items}).",
  pulls: "Open pull requests: {count} ({items}).",
  failing: "Open PRs with failing checks: {count} ({items}).",
  list: "/list",
  help: "/help",
  controls: "/controls",
  skills: "/skills",
});
export const validateChat = template => oneOf(template, Object.keys(CHAT_TEMPLATES), "Chat template");
export const DOMAINS = ["ui", "api", "db", "ops", "ci", "test", "a11y", "release"];
export const STRATEGIES = ["standard", "rapid", "refactor"];
export const REVIEW_ROUTES = Object.freeze(["human", "bot", "mixed", "none"]);
export const AUTHOR_KINDS = Object.freeze(["human", "agent", "unknown"]);
const authorKind = e => ENGINES.includes(e.author) ? "agent" : AVATARS.includes(e.author) || e.work?.authorId ? "human" : "unknown";
export const REPAIR_POLICIES = Object.freeze(["adaptive", "immediate", "deferred", "batched", "senior", "agent", "rewrite"]);
// These observations depend on the resident and clock, not just the repository ID set.
const flags = ["pending", "blocking", "assigned", "codingFlow", "reviewFlow", "currentCodingFlow", "currentReviewFlow", "urgent", "boundary", "related",
  "budgetExceeded", "iterationExceeded", "escalationEligible", "agentEligible", "readyForReview"];
const ranges = {
  workload: [1000000, "min"], findings: [1000000, ""], size: [1000000, "lines"], observedQuality: [100, "%"],
  iterations: [1000000, ""], ageMinutes: [1000000, "min"], estimateMinutes: [1000000, "min"], familiarity: [100, "%"],
};
export const REPAIR_CONDITIONS = freeze(Object.fromEntries([
  ...flags.map(fact => [fact, { fact, op: "is" }]),
  ...Object.entries(ranges).flatMap(([fact, [max, unit]]) => ["min", "max"].map(op =>
    [op + fact[0].toUpperCase() + fact.slice(1), { fact, op, min: 0, max, unit }])),
]));
export const INVESTIGATION_OUTCOMES = ["investigated", "inconclusive", "blocked", "rerun"];
export const ACTION_TARGETS = { investigate: "pull", review: "pull", repair: "pull", ready: "pull", code: "issue", delegate: "issue",
  createIssue: "hall", createEpic: "hall", assign: "issue", place: "issue", closeEpic: "issue", meeting: "hall", standup: "hall", chat: "hall",
  ...Object.fromEntries(SPEC_ACTIONS.map(id => [id, "work"])) };
export const acceptsTarget = (action, kind) => ACTION_TARGETS[action] === kind || ACTION_TARGETS[action] === "work" && ["issue", "pull"].includes(kind);
// Recorded goals also include transitions not offered in a simulation.
const transitions = {
  closeIssue: { kind: "issue", from: "open", to: "closed" },
  reopenIssue: { kind: "issue", from: "closed", to: "open" },
  ready: { kind: "pull", from: "draft", to: "open" },
  merge: { kind: "pull", from: "open", to: "merged" },
};
export function replayTransition(kind, from, to) {
  return Object.entries(transitions).find(([, t]) => t.kind === kind && t.from === from && t.to === to)?.[0];
}
export const PM_ACTIONS = ["createIssue", "createEpic", "assign", "place", "closeEpic"];
export const isMeeting = action => action === "meeting" || action === "standup";
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri"];
export const meetingDays = m => m.days ? m.days.map(day => weekdays[day]).join(", ") : "Weekdays";
export function validateRoom(meetings) {
  const last = new Map();
  for (const m of meetings) for (const day of m.days ?? [0, 1, 2, 3, 4]) {
    const previous = last.get(day);
    if (previous && m.start < previous.start + previous.minutes)
      fail(`Meetings overlap: ${previous.id ?? previous.start} and ${m.id ?? m.start}`);
    last.set(day, m);
  }
}
export const meetingDefaults = action => ({
  start: action === "standup" ? 540 : 660, minutes: action === "standup" ? 30 : 20,
  mandatory: true, sharingPercent: action === "standup" ? 100 : 0,
});
export function validateMeeting(input, at) {
  if ("days" in input && (!Array.isArray(input.days) || !input.days.length || input.days.length > 5 ||
      new Set(input.days).size !== input.days.length || input.days.some(day => !Number.isInteger(day) || day < 0 || day > 4)))
    fail(`${at}.days must contain distinct weekdays (Monday 0 through Friday 4)`);
  whole(input.start, 540, 1019, `${at} start minute`);
  whole(input.minutes, 1, 1020 - input.start, `${at} minutes`);
  if ("mandatory" in input && typeof input.mandatory !== "boolean") fail(`${at}.mandatory must be a boolean`);
  if ("sharingPercent" in input) whole(input.sharingPercent, 0, 100, `${at}.sharingPercent`);
}
const points = { "simulation.queries": "query", "simulation.metrics": "metric", "simulation.rules": "rule" };
const identifier = (id, at) => {
  if (typeof id !== "string" || !/^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/.test(id)) fail(`${at} needs an identifier of up to 64 characters`);
};
export function fields(input, keys, at) {
  if (!isObject(input)) fail(`${at} must be an object`);
  for (const key of Object.keys(input)) if (!keys.includes(key)) fail(`${at}.${key} is not supported`);
}
export function whole(n, lo, hi, at) {
  if (!Number.isSafeInteger(n) || n < lo || n > hi) fail(`${at} must be an integer from ${lo} to ${hi}`);
  return n;
}
export function freeze(value) {
  if (value && typeof value === "object") {
    for (const v of Object.values(value)) freeze(v);
    Object.freeze(value);
  }
  return value;
}
export const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

// Reject the incomplete tail of the uint32 ticket space, rather than biasing the first bins.
export function ticket(n, rng) {
  const limit = Math.floor(4294967296 / n) * n;
  let word;
  do word = Math.floor(rng() * 4294967296); while (word >= limit);
  return word % n;
}
export const draw = (n, ...key) => ticket(n, random(JSON.stringify(["playbooks", 1, ...key])));
export function quantile(rows, value) {
  for (const [x, weight] of rows) if ((value -= weight) < 0) return x;
  fail("Invalid playbook distribution");
}
export const sample = (rows, ...key) => quantile(rows, draw(100, ...key));
export const minutes = (model, field) => model[`${field}Minutes`] ?? model[`${field}Hours`].map(([x, w]) => [60 * x, w]);
export const expected = rows => rows.reduce((sum, [x, w]) => sum + x * w, 0); // hundredths of a minute

function distribution(rows, at, check, minimum = 2) {
  if (!Array.isArray(rows) || rows.length < minimum || rows.length > 8) fail(`${at} needs ${minimum} to 8 weighted choices`);
  const seen = new Set();
  let total = 0;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2) fail(`${at} expects [value, weight] pairs`);
    const [x, weight] = row;
    check(x);
    if (seen.has(x)) fail(`${at} has a duplicate choice`);
    seen.add(x);
    total += whole(weight, 1, 100, `${at} weight`);
  }
  if (total !== 100) fail(`${at} weights must total 100`);
}

function validateRepair(input, at) {
  fields(input, Object.keys(REPAIR_CONDITIONS), at);
  if (!Object.keys(input).length) fail(`${at} needs a repair condition`);
  for (const [key, value] of Object.entries(input)) {
    const { op, min, max } = REPAIR_CONDITIONS[key];
    if (op === "is") {
      if (typeof value !== "boolean") fail(`${at}.${key} must be a boolean`);
    } else {
      whole(value, min, max, `${at}.${key}`);
      if (op === "min" && value > input[`max${key.slice(3)}`]) fail(`${at}.${key} exceeds its maximum`);
    }
  }
}

function profile(action, input, at) {
  const investigating = action === "investigate", agent = action === "delegate", planning = PM_ACTIONS.includes(action);
  if (input === undefined) input = {
    version: 1, preferenceOffset: [[-3, 20], [0, 60], [3, 20]],
    ...(action === "chat" || action === "ready" || SPEC_ACTIONS.includes(action) ? { startDelayMinutes: [[0, 80], [1, 20]], workMinutes: [[1, 80], [2, 20]] } :
      agent || planning ? { startDelayMinutes: [[0, 80], [2, 20]], workMinutes: action === "place" || action === "closeEpic" ? [[5, 50], [10, 50]] : [[30, 25], [60, 50], [120, 25]] } :
      { startDelayHours: [[0, 50], [2, 35], [8, 15]], workHours: action === "review" ? [[2, 50], [3, 35], [7, 15]] : [[3, 50], [6, 35], [18, 15]] }),
    ...(investigating && { outcome: [["investigated", 80], ["inconclusive", 15], ["blocked", 5]] }),
  };
  fields(input, ["version", "preferenceOffset", "startDelayHours", "startDelayMinutes", "workHours", "workMinutes",
    ...(investigating ? ["outcome"] : [])], at);
  if (input.version !== 1) fail(`${at}.version must be 1`);
  distribution(input.preferenceOffset, `${at}.preferenceOffset`, x => whole(x, -100, 100, `${at}.preferenceOffset`));
  for (const name of ["startDelay", "work"]) {
    const hours = `${name}Hours`, mins = `${name}Minutes`;
    if (Object.hasOwn(input, hours) === Object.hasOwn(input, mins)) fail(`${at} needs exactly one of ${hours}, ${mins}`);
    const key = Object.hasOwn(input, hours) ? hours : mins;
    // A fixed review replay has a point mass, not a second, unrequested duration.
    distribution(input[key], `${at}.${key}`, x => whole(x, name === "work" ? 1 : 0, key === hours ? 168 : 10080, `${at}.${key}`),
      action === "review" ? 1 : 2);
  }
  if (investigating) distribution(input.outcome, `${at}.outcome`, x => oneOf(x, INVESTIGATION_OUTCOMES, `${at}.outcome`));
  return input;
}

// Resolve forward references independently of registration order, without reordering the editable file.
function graph(rows, replay = false) {
  const all = new Map(rows.map(row => [row.id, row])), sorted = [], visiting = new Set(), kindsById = new Map();
  function ref(id, kind, at) {
    const row = all.get(id);
    if (!row?.[kind]) fail(`${at} must reference a ${kind} in this playbook`);
    if (!kindsById.has(id)) visit(row);
    return kindsById.get(id);
  }
  function visit({ id, query, metric, rule }) {
    if (visiting.has(id)) fail(`playbook cycle at ${id}`);
    if (kindsById.has(id)) return;
    visiting.add(id);
    let kind;
    if (query) {
      fields(query, ["kind", "from", "state", "checks", "authorKind", "domain", "priority", "minDebt", "minForecast"], id);
      if (("from" in query) === ("kind" in query)) fail(`${id} needs either kind or from`);
      kind = "from" in query ? ref(query.from, "query", `${id}.from`) : oneOf(query.kind, ["pull", "issue", "hall"], `${id}.kind`);
      if (kind === "hall" && Object.keys(query).some(key => key !== "kind" && key !== "from"))
        fail(`${id}: town hall queries do not support work filters`);
      if ("state" in query) oneOf(query.state, kind === "pull" ? ["open", "draft"] : replay ? ["open", "closed"] : ["open"], `${id}.state`);
      if ("checks" in query) oneOf(query.checks, kind === "pull" ? CHECKS : [], `${id}.checks`);
      if ("authorKind" in query) oneOf(query.authorKind, kind === "pull" ? AUTHOR_KINDS : [], `${id}.authorKind`);
      if ("domain" in query) oneOf(query.domain, DOMAINS, `${id}.domain`);
      if ("priority" in query) oneOf(query.priority, ["security", "maintenance", "ux"], `${id}.priority`);
      for (const key of ["minDebt", "minForecast"]) if (key in query) whole(query[key], 1, 1000000, `${id}.${key}`);
      sorted.push({ id, query });
    } else if (metric) {
      fields(metric, ["ratioOfCounts"], id);
      const pair = metric.ratioOfCounts;
      if (!Array.isArray(pair) || pair.length !== 2) fail(`${id}.ratioOfCounts needs two queries`);
      if (ref(pair[0], "query", id) !== ref(pair[1], "query", id)) fail(`${id} needs two queries of the same kind`);
    } else {
      fields(rule, ["when", "action", "priority", "cooldownMinutes", "model", "repair", "townbyte", "fit", "stewardship"], id);
      fields(rule.action, ["id", "targets", "strategy", "reviewRoute", "draft", "meeting", "template", "policy", "focus", "assignment", "development", "artifact", "architecture"], `${id}.action`);
      const action = oneOf(rule.action.id, Object.keys(replay ? transitions : ACTIONS), `${id}.action.id`);
      if ("draft" in rule.action && (!["code", "delegate"].includes(action) || typeof rule.action.draft !== "boolean"))
        fail(`${id}.action.draft requires a boolean on code or delegate`);
      if ("focus" in rule.action) {
        if (!FOCUS_WORK.includes(action)) fail(`${id}: focus requires developer work`);
        validateFocus(rule.action.focus, `${id}.action.focus`);
      }
      if ("assignment" in rule.action) oneOf(rule.action.assignment, action === "assign" ? ["available", "load", "apprentice", "reputation"] : [], `${id}.action.assignment`);
      if ("stewardship" in rule) {
        fields(rule.stewardship, ["action", "everyDays", "prefer"], `${id}.stewardship`);
        const { action: intervention, everyDays = 7, prefer } = rule.stewardship;
        if (!intervention && !prefer) fail(`${id}.stewardship needs an action or preference`);
        if (intervention === "request-expert" && !["code", "delegate"].includes(action))
          fail(`${id}.stewardship.request-expert requires code or delegate`);
        if (intervention !== undefined) oneOf(intervention, ["mentor", "read", "ai-onboard", "document", "investigate", "request-expert",
          "invite", "reengage", "promote", "succession", "transfer", "documentation", "onboarding", "support",
          "infrastructure", "features", "reliability", "balanced", "rapid", "conservative"], `${id}.stewardship.action`);
        if (prefer !== undefined) oneOf(prefer, ["unanswered", "expert", "apprentice", "reputation"], `${id}.stewardship.prefer`);
        whole(everyDays, 1, 365, `${id}.stewardship.everyDays`);
      }
      if ("policy" in rule.action) oneOf(rule.action.policy, action === "repair" ? REPAIR_POLICIES : [], `${id}.action.policy`);
      if ("development" in rule.action) oneOf(rule.action.development, ["code", "delegate"].includes(action) ? DEVELOPMENT : [], `${id}.action.development`);
      if ("architecture" in rule.action) {
        if (action === "review") {
          fields(rule.action.architecture, ["rejectViolations"], `${id}.architecture`);
          if (typeof rule.action.architecture.rejectViolations !== "boolean") fail(`${id}.rejectViolations requires a boolean`);
        } else {
          if (!["code", "delegate"].includes(action)) fail(`${id}.architecture requires code, delegate or review`);
          validateApproach(rule.action.architecture);
        }
      }
      if ("artifact" in rule.action) oneOf(rule.action.artifact, action === "repair" ? ARTIFACTS : [], `${id}.action.artifact`);
      if ("repair" in rule) {
        if (action !== "repair" && action !== "review") fail(`${id}.repair requires a repair or review action`);
        validateRepair(rule.repair, `${id}.repair`);
      }
      if (action === "chat") validateChat(rule.action.template);
      else if ("template" in rule.action) fail(`${id}.action.template requires a chat action`);
      if (isMeeting(action)) {
        fields(rule.action.meeting, ["start", "minutes", "mandatory", "sharingPercent", "days"], `${id}.action.meeting`);
        validateMeeting(rule.action.meeting, `${id}.action.meeting`);
        if (action === "standup") {
          whole(rule.action.meeting.minutes, 30, 1020 - rule.action.meeting.start, `${id}.action.meeting minutes`);
          if (rule.action.meeting.mandatory === false) fail(`${id}: standup meetings are mandatory`);
        }
      } else if ("meeting" in rule.action) fail(`${id}.action.meeting requires a meeting action`);
      if ("strategy" in rule.action) oneOf(rule.action.strategy, ["code", "delegate"].includes(action) ? STRATEGIES : [], `${id}.action.strategy`);
      if ("reviewRoute" in rule.action) oneOf(rule.action.reviewRoute, ["code", "delegate"].includes(action) ? REVIEW_ROUTES : [], `${id}.action.reviewRoute`);
      const target = replay ? transitions[action].kind : ACTION_TARGETS[action];
      const kind = ref(rule.action.targets, "query", `${id}.action.targets`);
      if (replay ? kind !== target : !acceptsTarget(action, kind)) fail(`${id} needs ${target} targets`);
      if ("when" in rule) {
        fields(rule.when, ["metric", "abovePercent"], `${id}.when`);
        ref(rule.when.metric, "metric", `${id}.when.metric`);
        whole(rule.when.abovePercent, 0, 100, `${id}.when.abovePercent`);
      }
      whole(rule.priority, -100, 100, `${id}.priority`);
      whole(rule.cooldownMinutes, 0, 10080, `${id}.cooldownMinutes`);
    }
    visiting.delete(id);
    kindsById.set(id, kind);
  }
  rows.forEach(visit);
  return sorted;
}

export function definePlaybook(input) {
  return compilePlaybook(input, false);
}

// Repository observations are offline metadata, never triggers or assignments.
function fitProfile({ action: { id, draft, meeting }, model, fit }, at) {
  const events = {
    investigate: "investigations", review: "reviews", repair: "repairs",
    code: draft ? "draftPulls" : "pulls", delegate: draft ? "draftDelegations" : "delegations",
    createIssue: "issues", createEpic: "epics", assign: "assignments", place: "placements",
    closeEpic: "closures", meeting: "meetings", standup: "standups", chat: "messages", ready: "readyForReview",
    ...Object.fromEntries(SPEC_ACTIONS.map(id => [id, id])),
  };
  const defaults = {
    events: events[id], timestamp: "createdAt", horizons: isMeeting(id) ? [1, 3, 6] : [8, 24, 48],
    opportunity: { investigate: "failing", ready: "draft", place: "backlog", closeEpic: "epic" }[id] ?? "standard",
    ...(id === "review" && { timestamp: "submittedAt", states: ["APPROVED", "CHANGES_REQUESTED"],
      ignored: ["COMMENTED", "DISMISSED"], pending: "PENDING" }),
    ...(isMeeting(id) ? { starts: [...new Set([meeting.start, 600, 840])].filter(n => n + meeting.minutes <= 1020) } :
      { preferences: [0, -4, 4], priorityOffsets: [0, -5, 5, -10, 15], timings: {
        standard: {},
        quick: "workMinutes" in model ? { startDelayMinutes: [[0, 80], [1, 20]], workMinutes: [[1, 80], [2, 20]] } :
          { startDelayHours: [[0, 80], [1, 20]], workHours: [[1, 80], [2, 20]] },
        delayed: { startDelayHours: [[8, 50], [24, 50]] },
      } }),
  };
  if (fit === undefined) return defaults;
  fields(fit, ["events", "timestamp", "states", "ignored", "pending", "horizons", "opportunity",
    ...(isMeeting(id) ? ["starts"] : ["preferences", "priorityOffsets", "timings"])], at);
  const result = { ...defaults, ...fit };
  const opportunities = { pull: ["draft", "failing"], issue: ["backlog", "epic"], hall: [], work: [] };
  oneOf(result.opportunity, ["standard", ...opportunities[ACTION_TARGETS[id]]], `${at}.opportunity`);
  for (const key of ["events", "timestamp", "pending"]) if (key in result) identifier(result[key], `${at}.${key}`);
  function choices(key, validate) {
    const values = result[key];
    if (!Array.isArray(values) || !values.length || values.length > 12 || new Set(values).size !== values.length)
      fail(`${at}.${key} needs 1 to 12 distinct choices`);
    values.forEach((value, i) => validate(value, `${at}.${key}`, i));
  }
  choices("horizons", (h, name, i) => whole(h, i ? result.horizons[i - 1] + 1 : 1, 168, name));
  for (const key of ["states", "ignored"]) if (key in result) choices(key, identifier);
  const states = [...(result.states ?? []), ...(result.ignored ?? []), ...("pending" in result ? [result.pending] : [])];
  if (new Set(states).size !== states.length) fail(`${at} has overlapping event states`);
  if (isMeeting(id)) choices("starts", (n, name) => whole(n, 540, 1020 - meeting.minutes, name));
  else {
    choices("preferences", (n, name) => whole(n, -4, 4, name));
    choices("priorityOffsets", (n, name) => whole(n, -200, 200, name));
    if (!isObject(result.timings) || !Object.keys(result.timings).length || Object.keys(result.timings).length > 6)
      fail(`${at}.timings needs 1 to 6 timing profiles`);
    for (const [name, timing] of Object.entries(result.timings)) {
      identifier(name, `${at}.timings`);
      fields(timing, ["startDelayMinutes", "startDelayHours", "workMinutes", "workHours"], `${at}.timings.${name}`);
      profile(id, withTiming(model, timing), `${at}.timings.${name}`);
    }
  }
  return result;
}

export function withTiming(model, timing) {
  const next = { ...model };
  for (const key of ["startDelay", "work"]) {
    if (`${key}Minutes` in timing) delete next[`${key}Hours`];
    if (`${key}Hours` in timing) delete next[`${key}Minutes`];
  }
  return { ...next, ...timing };
}

function compilePlaybook(input, replay) {
  fields(input, ["version", "id", "contributes"], "playbook");
  if (input.version !== 1) fail("playbook.version must be 1");
  identifier(input.id, "playbook.id");
  if (!Array.isArray(input.contributes) || !input.contributes.length || input.contributes.length > 32)
    fail("playbook.contributes needs 1 to 32 contributions");
  const ids = new Set();
  const rows = input.contributes.map((row, i) => {
    const at = `playbook.contributes[${i}]`;
    const kind = points[oneOf(row?.point, Object.keys(points), `${at}.point`)];
    fields(row, ["id", "point", kind], at);
    identifier(row.id, `${at}.id`);
    if (ids.has(row.id)) fail(`${at}: duplicate id ${row.id}`);
    ids.add(row.id);
    if (!isObject(row[kind])) fail(`${at}.${kind} must be an object`);
    return { ...row, [kind]: { ...row[kind] } };
  });
  graph(rows, replay);
  if (!rows.some(row => row.rule)) fail("A playbook needs at least one rule");
  for (const { id, rule } of rows) if (rule) {
    rule.model = profile(rule.action.id, rule.model, `${id}.model`);
    if (!replay) rule.fit = fitProfile(rule, `${id}.fit`);
    if (!("townbyte" in rule)) rule.townbyte = OFFER;
    offerTrigger(rule.townbyte, `${input.id}/${id}`);
  }
  const result = { version: 1, id: input.id, contributes: rows };
  if (new TextEncoder().encode(JSON.stringify(result)).length > MAX_BYTES) fail("Playbook exceeds 32 KiB");
  return freeze(structuredClone(result));
}

export function bindings(input) {
  if (!Array.isArray(input) || !input.length || input.length > MAX_PEOPLE) fail("Select one or more developers");
  const seen = new Set();
  return input.map(value => {
    const entry = typeof value === "string" ? { id: value } : value;
    fields(entry, ["id", "priority"], "developer");
    if (typeof entry.id !== "string" || !entry.id || entry.id.length > 120 || seen.has(entry.id)) fail("Expected distinct developer IDs");
    if ("priority" in entry) whole(entry.priority, -100, 100, `${entry.id}.priority`);
    seen.add(entry.id);
    return { ...entry };
  }).sort((a, b) => compare(a.id, b.id));
}

function starter(action, draft = false) {
  const triage = action === "investigate", planning = ACTION_TARGETS[action] === "hall";
  const state = action === "ready" ? "draft" : "open";
  return definePlaybook({ version: 1, id: triage ? "town.triage" : `town.${action}${draft ? "Draft" : ""}`, contributes: [
    { id: state, point: "simulation.queries", query: { kind: ACTION_TARGETS[action] === "work" ? "issue" : ACTION_TARGETS[action], ...(!planning && { state }) } },
    ...(triage ? [
      { id: "red", point: "simulation.queries", query: { from: "open", checks: "failure" } },
      { id: "risk", point: "simulation.metrics", metric: { ratioOfCounts: ["red", "open"] } },
    ] : []),
    { id: action, point: "simulation.rules", rule: {
      ...(triage && { when: { metric: "risk", abovePercent: 25 } }),
      action: { id: action, targets: triage ? "red" : state, ...(draft && { draft }), ...(isMeeting(action) && { meeting: meetingDefaults(action) }),
        ...(FOCUS_WORK.includes(action) && { focus: focusPlan() }), ...(action === "assign" && { assignment: "available" }),
        ...(action === "chat" && { template: CHAT_DEFAULT }) },
      priority: action === "place" ? 20 : triage || action === "assign" ? 10 : action === "review" ? 5 : 7,
      cooldownMinutes: triage ? 100 : planning ? 1440 : 0,
    } },
  ] });
}
export const STARTERS = Object.freeze([...Object.keys(ACTIONS).map(action => starter(action)), starter("code", true), starter("delegate", true)]);

const transitionBooks = Object.entries(transitions).filter(([action]) => !Object.hasOwn(ACTIONS, action)).map(([action, { kind, from }]) =>
  compilePlaybook({ version: 1, id: `town.${action}`, contributes: [
    { id: "eligible", point: "simulation.queries", query: { kind, state: from } },
    { id: action, point: "simulation.rules", rule: { action: { id: action, targets: "eligible" }, priority: 7, cooldownMinutes: 0 } },
  ] }, true));
export const REPLAY_BOOKS = Object.freeze([...STARTERS, ...transitionBooks]);

/** Materialized ID sets, not just counts: two PRs can trade states in the same update. */
export function materialize(manifest, model, intelligence = null) {
  const rows = manifest.contributes, queries = graph(rows, transitionBooks.includes(manifest));
  const sets = new Map(queries.map(q => [q.id, new Set()]));
  const filters = queries.map(({ id, query }) => ({ id, query, match: queryTrigger(query, id) }));
  const entities = new Map(), open = new Set(), failed = new Set();
  const metrics = new Map(rows.filter(r => r.metric).map(({ id, metric }) => [id, metric.ratioOfCounts.map(key => sets.get(key))]));
  const rules = rows.filter(r => r.rule).map(({ id, rule }) => {
    const key = `${manifest.id}/${id}`, run = offerTrigger(rule.townbyte, key);
    const targets = sets.get(rule.action.targets);
    const priorities = new Map(), assessments = new Map();
    let dirty = true, error = null, revision;
    function refresh() {
      if (!dirty && revision === intelligence?.revision) return;
      revision = intelligence?.revision;
      dirty = false;
      priorities.clear();
      assessments.clear();
      error = null;
      for (const target of targets) {
        try {
          const entity = entities.get(target);
          const priority = decideTarget(run, rule, entity, open.size, failed.size, intelligence?.read(entity),
            intelligence && ((inputs, offered, score) => { if (inputs.length) assessments.set(target, { inputs, offered, priority: score }); }));
          if (priority != null) priorities.set(target, priority);
        } catch (err) {
          if (!(err instanceof RangeError)) throw err;
          error = `${key} on ${target}: ${err.message}`;
          priorities.clear();
          break;
        }
      }
    }
    return {
      ...rule, id: key, candidates: targets, counts: rule.when && metrics.get(rule.when.metric),
      inputs: new Set([...run.inputs].map(name => name.replace(/_(available|fresh)$/, ""))),
      actorPriority(target, assessments, observe, forecast = null) {
        return decideTarget(run, rule, entities.get(target), open.size, failed.size, { assessments }, observe, forecast);
      },
      checkRepair: rule.repair && repairTrigger(rule.repair, REPAIR_CONDITIONS, key),
      invalidate() { dirty = true; },
      get targets() { refresh(); return priorities; },
      get assessments() { refresh(); return assessments; },
      get error() { refresh(); return error; },
    };
  });
  function update(id, entity) {
    let changed = false;
    if (entity) entities.set(id, entity); else entities.delete(id);
    if (entity?.kind === "pull" && entity.state === "open") open.add(id); else open.delete(id);
    if (open.has(id) && entity.checks === "failure") failed.add(id); else failed.delete(id);
    for (const rule of rules) rule.invalidate();
    const dirty = new Set();
    for (const { id: name, query, match } of filters) {
      if (query.from && !dirty.has(query.from) && Object.keys(query).length === 1) continue;
      const set = sets.get(name);
      const include = !!entity && (query.from ? sets.get(query.from).has(id) : entity.kind === query.kind) && match(entity);
      const selected = include && (!query.authorKind || authorKind(entity) === query.authorKind);
      if (selected === set.has(id)) continue;
      if (selected) set.add(id); else set.delete(id);
      dirty.add(name);
      changed = true;
    }
    return changed;
  }
  for (const e of model.entities) if (["issue", "pull", "hall"].includes(e.kind)) update(e.id, e);
  return { rules, update };
}
