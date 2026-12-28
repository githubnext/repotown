// Pure, deterministic parts of Actions. Repository text is data, never JavaScript or shell.
import { fail, isObject } from "./util.js";

const MAX_TEXT = 65535, MAX_MATRIX = 256;
const lower = value => String(value ?? "").toLowerCase();
const text = value => {
  if (value != null && typeof value === "object") fail("Actions expression expected a scalar");
  const s = String(value ?? "");
  if (s.length > MAX_TEXT) fail("Actions expression result is too large");
  return s;
};

function property(value, key) {
  if (!value || typeof value !== "object") return "";
  const name = text(key);
  const own = Object.hasOwn(value, name) ? name : Object.keys(value).find(k => lower(k) === lower(name));
  if (own === undefined || typeof value[own] === "function") return "";
  return value[own];
}

// GitHub compares strings case-insensitively, and coerces unlike scalar types to numbers.
function compare(a, op, b) {
  if (typeof a === "string" && typeof b === "string") {
    a = lower(a); b = lower(b);
  } else if (typeof a !== typeof b || (a === null) !== (b === null)) {
    const number = v => v != null && typeof v === "object" ? NaN : Number(v);
    a = number(a); b = number(b);
  }
  if (op === "==") return a === b;
  if (op === "!=") return a !== b;
  if (a && typeof a === "object") return false;
  if (op === "<") return a < b;
  if (op === ">") return a > b;
  return op === "<=" ? a <= b : a >= b;
}

function format([template, ...args]) {
  let remaining = MAX_TEXT;
  return text(text(template).replace(/\{\{|\}\}|\{(\d+)\}/g, (match, i) => {
    const replacement = i ? text(args[i]) : match[0];
    remaining -= replacement.length;
    if (remaining < 0) fail("Actions expression result is too large");
    return replacement;
  }));
}

function join([values, separator = ","]) {
  if (!Array.isArray(values)) return text(values);
  let out = "";
  for (const [i, value] of values.entries()) out = text(out + (i ? text(separator) : "") + text(value));
  return out;
}

const FUNCTIONS = {
  always: () => true,
  success: (_, status) => status === "success",
  failure: (_, status) => status === "failure",
  cancelled: (_, status) => status === "cancelled",
  contains: ([a, b]) => Array.isArray(a) ? a.some(v => compare(v, "==", b)) : lower(text(a)).includes(lower(text(b))),
  startswith: ([a, b]) => lower(text(a)).startsWith(lower(text(b))),
  endswith: ([a, b]) => lower(text(a)).endsWith(lower(text(b))),
  fromjson: ([a]) => JSON.parse(text(a)),
  tojson: ([a]) => text(JSON.stringify(a, null, 2)),
  join, format,
};
const PRIORITY = { "||": 1, "&&": 2, "==": 3, "!=": 3, "<": 4, ">": 4, "<=": 4, ">=": 4 };
const IDENTIFIER = /^[A-Za-z_][\w-]*$/;

// Precedence climbing; parse short-circuited operands too, but never evaluate them.
export function evaluate(expression, context = {}) {
  if (typeof expression !== "string") return expression;
  if (expression.length > 4096) fail("Invalid Actions expression length");
  const source = expression.trim().replace(/^\$\{\{([\s\S]*)\}\}$/, "$1").trim();
  if (!source) fail("Empty Actions expression");
  const token = /\s*('(?:''|[^'])*'|0[xX][\da-fA-F]+|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|[A-Za-z_][\w-]*|&&|\|\||[=!<>]=|[!<>()[\].,*])/y;
  const tokens = [];
  while (token.lastIndex < source.length) {
    const match = token.exec(source);
    if (!match || tokens.length >= 512) fail("Invalid or oversized Actions expression");
    tokens.push(match[1]);
  }
  let i = 0;
  const take = t => tokens[i] === t && ++i;
  const expect = t => { if (!take(t)) fail(`Actions expression expected ${t}`); };
  function parse(min, depth, active) {
    if (depth > 32) fail("Actions expression is too deeply nested");
    const t = tokens[i++], name = lower(t);
    let value;
    if (t === "!") value = !parse(5, depth + 1, active);
    else if (t === "(") {
      value = parse(1, depth + 1, active);
      expect(")");
    } else if (t?.startsWith("'")) value = t.slice(1, -1).replace(/''/g, "'");
    else if (t && Number.isFinite(Number(t))) value = Number(t);
    else if (!t || !IDENTIFIER.test(t)) fail("Actions expression expected a value");
    else if (take("(")) {
      if (!Object.hasOwn(FUNCTIONS, name)) fail(`Unsupported Actions expression function ${t}`);
      const args = [];
      if (!take(")")) {
        do { args.push(parse(1, depth + 1, active)); } while (take(","));
        expect(")");
      }
      if (active) value = FUNCTIONS[name](args, context.status ?? "success");
    } else if (name === "true" || name === "false") value = name === "true";
    else if (name === "null") value = null;
    else if (active) value = property(context, t);
    let project = false;
    while (tokens[i] === "." || tokens[i] === "[") {
      const dot = tokens[i++] === ".", wildcard = take("*");
      const key = wildcard ? null : dot ? tokens[i++] : parse(1, depth + 1, active);
      if (dot && !wildcard && (!key || !IDENTIFIER.test(key))) fail("Invalid Actions expression property");
      if (!dot) expect("]");
      if (!active) continue;
      if (wildcard) {
        value = value && typeof value === "object" ? Object.values(value) : [];
        if (value.length > 1024) fail("Actions expression projection is too large");
        project = true;
      } else value = project ? value.map(v => property(v, key)) : property(value, key);
    }
    while (Object.hasOwn(PRIORITY, tokens[i]) && PRIORITY[tokens[i]] >= min) {
      const op = tokens[i++], skip = (op === "&&" && !value) || (op === "||" && value);
      const right = parse(PRIORITY[op] + 1, depth + 1, active && !skip);
      if (active && !skip) value = op === "&&" || op === "||" ? right : compare(value, op, right);
    }
    return value;
  }
  const result = parse(1, 0, true);
  if (i !== tokens.length) fail("Unexpected token in Actions expression");
  return typeof result === "string" ? text(result) : result;
}

export function interpolate(template, context) {
  const source = text(template);
  let out = "", start = 0;
  for (let i = source.indexOf("${{"); i >= 0; i = source.indexOf("${{", start)) {
    let end = i + 3, quoted = false;
    for (; end < source.length; end++) {
      if (source[end] === "'") quoted = !quoted;
      if (!quoted && source.startsWith("}}", end)) break;
    }
    if (end === source.length) fail("Unclosed Actions expression");
    out = text(out + source.slice(start, i) + text(evaluate(source.slice(i + 3, end), context)));
    start = end + 2;
  }
  return text(out + source.slice(start));
}

/** Expand original rows first. Include entries may overwrite earlier additions, never original axis values. */
export function expandMatrix(matrix) {
  if (matrix == null) return [{}];
  if (!isObject(matrix)) fail("Actions matrix must be an object");
  const { include = [], exclude = [], ...axes } = matrix;
  for (const items of [include, exclude]) {
    if (!Array.isArray(items) || items.length > MAX_MATRIX || !items.every(isObject))
      fail("Actions matrix include and exclude must be arrays of up to 256 objects");
  }
  const keys = Object.keys(axes);
  if (keys.length > 32) fail("Too many Actions matrix axes");
  let rows = keys.length ? [{}] : [];
  for (const key of keys) {
    const values = axes[key];
    if (!Array.isArray(values) || !values.length) fail(`Actions matrix ${key} must be a non-empty array`);
    if (rows.length * values.length > MAX_MATRIX) fail("Actions matrix exceeds 256 jobs");
    rows = rows.flatMap(row => values.map(v => ({ ...row, [key]: v })));
  }
  const equal = (a, b) => a === b || (isObject(a) && isObject(b) && JSON.stringify(a) === JSON.stringify(b));
  rows = rows.filter(row => !exclude.some(e => Object.keys(e).every(k => equal(row[k], e[k]))));
  const result = rows.map(row => ({ ...row }));
  for (const item of include) {
    let matched = false;
    rows.forEach((row, i) => {
      if (keys.some(k => Object.hasOwn(item, k) && !equal(item[k], row[k]))) return;
      result[i] = { ...result[i], ...item };
      matched = true;
    });
    if (!matched) result.push({ ...item });
    if (result.length > MAX_MATRIX) fail("Actions matrix exceeds 256 jobs");
  }
  return result;
}

// Advance a set of matching offsets, rather than backtracking through user-provided wildcards.
function glob(pattern, value) {
  if (pattern.length > 256 || value.length > 4096) return false;
  if (!/[*?+[\\]/.test(pattern)) return pattern === value;
  let before = new Uint8Array(value.length + 1);
  before[0] = 1;
  for (let i = 0; i < pattern.length; i++) {
    let c = pattern[i];
    const after = new Uint8Array(before.length);
    if (c === "*") {
      const deep = pattern[i + 1] === "*";
      if (deep) i++;
      const directory = deep && pattern[i + 1] === "/";
      if (directory) i++;
      let open = false;
      for (let j = 0; j < before.length; j++) {
        open = !!before[j] || (open && (deep || value[j - 1] !== "/"));
        after[j] = before[j] || Number(open && (!directory || value[j - 1] === "/"));
      }
    } else {
      let matches;
      if (c === "[" && pattern.indexOf("]", i + 1) !== -1) {
        const end = pattern.indexOf("]", i + 1), set = pattern.slice(i + 1, end);
        matches = char => {
          for (let k = 0; k < set.length; k++) {
            if (set[k + 1] === "-" && set[k + 2]) {
              if (char >= set[k] && char <= set[k + 2]) return true;
              k += 2;
            } else if (char === set[k]) return true;
          }
          return false;
        };
        i = end;
      } else {
        if (c === "\\") c = pattern[++i];
        matches = char => char === c;
      }
      const optional = pattern[i + 1] === "?", repeat = pattern[i + 1] === "+";
      if (optional || repeat) i++;
      if (optional) after.set(before);
      for (let j = 0; j < value.length; j++) {
        if ((before[j] || (repeat && after[j])) && matches(value[j])) after[j + 1] = 1;
      }
    }
    before = after;
  }
  return !!before[value.length];
}

export function matchesPatterns(patterns, value) {
  if (!patterns) return true;
  let included = false;
  for (const pattern of patterns) {
    const exclude = pattern.startsWith("!");
    if (glob(exclude ? pattern.slice(1) : pattern, value)) included = !exclude;
  }
  return included;
}

/** @type {[number, number, string?][]} */
const FIELDS = [
  [0, 59], [0, 23], [1, 31], [1, 12, "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC"],
  [0, 6, "SUN MON TUE WED THU FRI SAT"],
];

/** Five-field POSIX cron, UTC. Test the minute; the caller owns the last minute already delivered. */
export function cronMatches(cron, epochSecondsUTC) {
  const date = new Date(epochSecondsUTC * 1000);
  const fields = typeof cron === "string" ? cron.trim().toUpperCase().split(/\s+/) : [];
  if (fields.length !== 5 || cron.length > 256 || !Number.isFinite(date.getTime())) fail("Invalid Actions cron or time");
  const values = [date.getUTCMinutes(), date.getUTCHours(), date.getUTCDate(), date.getUTCMonth() + 1, date.getUTCDay()];
  const matches = fields.map((field, i) => {
    const [min, max, names] = FIELDS[i];
    const number = s => /^\d+$/.test(s) ? Number(s) : names ? names.split(" ").indexOf(s) + min : NaN;
    let matched = false;
    for (const entry of field.split(",")) {
      const m = /^(\*|[A-Z]{3}|\d+)(?:-([A-Z]{3}|\d+))?(?:\/(\d+))?$/.exec(entry);
      if (!m || (m[1] === "*" && m[2])) fail(`Invalid Actions cron field ${field}`);
      const from = m[1] === "*" ? min : number(m[1]);
      const to = m[2] ? number(m[2]) : m[1] === "*" || m[3] ? max : from, step = Number(m[3] ?? 1);
      if (!(from >= min && from <= to && to <= max && step >= 1 && step <= max - min + 1))
        fail(`Invalid Actions cron field ${field}`);
      matched ||= values[i] >= from && values[i] <= to && (values[i] - from) % step === 0;
    }
    return matched;
  });
  const day = fields[2].startsWith("*") || fields[4].startsWith("*") ? matches[2] && matches[4] : matches[2] || matches[4];
  return matches[0] && matches[1] && day && matches[3];
}

const PULL = ["opened", "synchronize", "reopened"];
const DEFAULT_REVISION = new Set(["issues", "issue_comment", "pull_request_target", "workflow_run", "schedule",
  "repository_dispatch", "check_run", "check_suite", "status", "delete", "discussion", "discussion_comment", "label",
  "milestone", "branch_protection_rule", "watch", "public", "gollum", "page_build"]);

export function workflowRevision(event) {
  return DEFAULT_REVISION.has(event.type) || (event.type === "push" && event.deleted)
    ? event.defaultSha ?? event.defaultBranch : event.sha ?? event.ref ?? event.branch ?? event.defaultSha;
}

export function activityTypes(spec, type) {
  let types = spec.types?.[type] ?? spec.filters?.[type]?.types;
  if (type === "pull_request" || type === "pull_request_target") {
    types ??= spec.on.includes(type) ? PULL : [];
    if (type === "pull_request" && spec.on.includes("ready_for_review") && !types.includes("ready_for_review"))
      return [...types, "ready_for_review"];
  }
  if (type === "merge_group") return types ?? ["checks_requested"];
  return types;
}

function dispatchInputs(declarations = {}, provided = {}) {
  if (!isObject(provided)) return { decision: "rejected", reason: "inputs must be an object" };
  const unknown = Object.keys(provided).find(name => !Object.hasOwn(declarations, name));
  if (unknown !== undefined) return { decision: "rejected", reason: `unknown input: ${unknown}` };
  const inputs = {};
  for (const [name, declaration] of Object.entries(declarations)) {
    const { type = "string", required, options } = declaration;
    let v = Object.hasOwn(provided, name) ? provided[name] : declaration.default;
    if (required && (v == null || v === "")) return { decision: "rejected", reason: `missing required input: ${name}` };
    v ??= type === "boolean" ? false : type === "number" ? 0 : type === "choice" ? options[0] : "";
    if (type === "boolean" && (v === "true" || v === "false")) v = v === "true";
    if (type === "number" && typeof v === "string" && v.trim()) v = Number(v);
    if (!(type === "boolean" ? typeof v === "boolean" : type === "number" ? Number.isFinite(v)
      : typeof v === "string" && (type !== "choice" || options.includes(v))))
      return { decision: "rejected", reason: `invalid ${type} input: ${name}` };
    inputs[name] = v;
  }
  return { inputs };
}

/** Match one normalized event. The kernel owns delivery, recording decisions and waiting for approval. */
export function matchEvent(spec, event) {
  const type = event.type === "ready_for_review" ? "pull_request" : event.type;
  const activity = event.type === "ready_for_review" ? event.type : event.activity ??
    (type === "pull_request" || type === "pull_request_target" ? "opened" : type === "merge_group" ? "checks_requested" : undefined);
  const filtered = reason => ({ decision: "filtered", reason });
  const suppressed = reason => ({ decision: "suppressed", reason });
  if (!spec.on.includes(type) && !(type === "pull_request" && spec.on.includes("ready_for_review")))
    return filtered("event not configured");
  if (spec.enabled === false) return suppressed("workflow disabled");
  if ((DEFAULT_REVISION.has(type) || type === "workflow_dispatch") &&
      (event.onDefaultBranch === false || spec.onDefaultBranch === false))
    return filtered("workflow not on default branch");
  if ((type === "check_run" || type === "check_suite") && event.fromActions)
    return suppressed("Actions check recursion");
  if (type === "workflow_run") {
    if (event.depth > 3) return suppressed("workflow_run depth exceeds three levels");
    const workflows = spec.workflows ?? spec.filters?.workflow_run?.workflows;
    if (workflows && !workflows.includes(event.workflow)) return filtered("upstream workflow");
    if (activity === "requested" && event.attempt > 1) return filtered("requested is not emitted on rerun");
  }
  const approval = event.token === "GITHUB_TOKEN" && type === "pull_request" && PULL.includes(activity);
  if (event.token === "GITHUB_TOKEN" && !approval && type !== "workflow_dispatch" && type !== "repository_dispatch")
    return suppressed("GITHUB_TOKEN recursion");
  const types = activityTypes(spec, type);
  if (types && !types.includes(activity)) return filtered("activity type");
  if (type === "pull_request" && event.conflict) return filtered("merge conflict");
  if (type === "deployment_status" && event.state === "inactive") return filtered("inactive deployment");
  const tag = type === "push" && event.ref?.startsWith("refs/tags/");
  const target = ["pull_request", "pull_request_target", "merge_group"].includes(type) ? event.base : undefined;
  const branch = (target ?? event.branch ?? event.ref ?? "").replace(/^refs\/heads\//, "");
  const filter = key => spec[key]?.[type] ?? spec.filters?.[type]?.[key];
  const has = key => !!(filter(key) || filter(`${key}Ignore`));
  const accepts = (key, value) => {
    const ignore = filter(`${key}Ignore`);
    return matchesPatterns(filter(key), value) && (!ignore || !matchesPatterns(ignore, value));
  };
  if (type === "push" && (tag ? !has("tags") && has("branches") : !has("branches") && has("tags")))
    return filtered("ref type");
  if (tag ? !accepts("tags", event.ref.slice(10)) : !accepts("branches", branch))
    return filtered(tag ? "tag" : "branch");
  // GitHub evaluates the first 300 changed files only; unavailable diffs and >1000 commits run unconditionally.
  if (!tag && has("paths") && event.changedFiles && !(event.commits > 1000 || event.diffTimeout) &&
      !event.changedFiles.slice(0, 300).some(path => accepts("paths", path))) return filtered("paths");
  const revision = workflowRevision(event);
  const result = { decision: "matched", reason: approval ? "GITHUB_TOKEN pull request requires approval" : "trigger matched",
    ...(revision !== undefined && { revision }), ...(approval && { approval }) };
  if (type === "workflow_dispatch" || type === "workflow_call") {
    const declarations = spec.filters?.[type]?.inputs ?? (type === "workflow_call" ? spec.callInputs ?? spec.inputs : spec.inputs);
    return { ...result, ...dispatchInputs(declarations, event.inputs) };
  }
  return result;
}
