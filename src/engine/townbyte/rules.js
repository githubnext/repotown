import { BUTTONS, COMMANDS, parseTownByte, PRECEDENCE, QUERIES, RESERVED } from "./parser.js";

const fields = {
  assign: { name: "name", value: "expr" }, if: { test: "expr", body: "block", else: "block" },
  while: { test: "expr", body: "block" }, call: { name: "name", args: "args" },
  binary: { op: "op", left: "expr", right: "expr" }, unary: { op: "op", operand: "expr" },
  literal: { value: "number" }, read: { name: "name" },
};
const statements = ["assign", "if", "while", "call"];
const expressions = ["binary", "unary", "read", "literal", "call"];
const operations = ["replace", "before", "after", "wrap", "fault", "repair"];
const identifier = s => typeof s === "string" && /^[a-zA-Z_]\w*$/.test(s);
const priority = node => node.kind === "binary" ? PRECEDENCE.findIndex(level => level.includes(node.op)) :
  node.kind === "unary" ? PRECEDENCE.length : PRECEDENCE.length + 1;

function reject(code, message, candidates = []) {
  throw Object.assign(new Error(message), { code, candidates });
}
function check(ok, message = "Invalid TownByte rule") {
  if (!ok) reject("INVALID_RULE", message);
}
function keys(obj, allowed) {
  check(obj && typeof obj === "object" && !Array.isArray(obj) && Object.keys(obj).every(k => allowed.includes(k)));
}
function validate(rule) {
  let budget = 16384;
  function json(value, depth) {
    check(depth <= 32 && --budget >= 0, "Rule exceeds 32 levels or 16 KiB");
    if (value === null || typeof value !== "object") {
      check(value === null || ["string", "boolean", "number"].includes(typeof value));
      return;
    }
    check(Array.isArray(value) ? value.length === Object.keys(value).length : Object.getPrototypeOf(value) === Object.prototype);
    for (const child of Object.values(value)) json(child, depth + 1);
  }
  json(rule, 1);
  check(new TextEncoder().encode(JSON.stringify(rule)).length <= 16384, "Rule exceeds 16 KiB");
  keys(rule, ["version", "id", "edits"]);
  check(rule.version === 1 && typeof rule.id === "string" && rule.id.trim() && Array.isArray(rule.edits) &&
    rule.edits.length >= 1 && rule.edits.length <= 16);
  for (const edit of rule.edits) {
    keys(edit, ["match", "within", ...operations]);
    check(operations.filter(k => Object.hasOwn(edit, k)).length === 1);
    if ("fault" in edit || "repair" in edit) check(rule.edits.length === 1);
  }
}

// Patterns can omit fields. Templates must be complete and may splice only bound expressions.
function read(value, type, captures, pattern = false) {
  if (type === "block" || type === "args") {
    check(Array.isArray(value) && (type === "args" || value.length));
    return value.map(v => read(v, type === "args" ? "expr" : "stmt", captures, pattern));
  }
  if (type === "number") {
    check(Number.isFinite(value) && value >= 0 && !Object.is(value, -0));
    return value;
  }
  if (type === "name" || type === "op") {
    check(type === "name" ? identifier(value) : PRECEDENCE.some(level => level.includes(value)));
    return value;
  }
  if (typeof value === "number" && type !== "stmt") {
    const literal = { kind: "literal", value: read(Math.abs(value), "number", captures) };
    return value < 0 || Object.is(value, -0) ? { kind: "unary", op: "-", operand: literal } : literal;
  }
  check(value && typeof value === "object" && !Array.isArray(value));
  if (type === "expr" && pattern && "capture" in value) {
    keys(value, ["capture"]);
    check(identifier(value.capture) && !captures.has(value.capture), "Invalid or repeated capture");
    captures.set(value.capture, null);
    return value;
  }
  if (type === "expr" && !pattern && "use" in value) {
    keys(value, ["use"]);
    check(captures.has(value.use), "Unbound capture");
    return captures.get(value.use);
  }
  const { kind } = value;
  check((type !== "expr" && statements.includes(kind)) || (type !== "stmt" && expressions.includes(kind)));
  const spec = fields[kind];
  keys(value, ["kind", ...Object.keys(spec)]);
  const node = { kind };
  for (const [key, child] of Object.entries(spec)) {
    if (!(key in value)) { check(pattern || key === "else", `Missing ${kind}.${key}`); continue; }
    node[key] = read(value[key], child, captures, pattern);
  }
  if (kind === "unary" && "op" in value) check(value.op === "-");
  if (kind === "call" && value.name) {
    const query = QUERIES.has(value.name);
    check(query ? type !== "stmt" : type !== "expr" && Object.hasOwn(COMMANDS, value.name));
    if (value.args) check(value.args.length === (query ? 1 : COMMANDS[value.name]), "Invalid argument count");
  } else if (value.name) check(!RESERVED.has(value.name), "Reserved variable name");
  return node;
}

function matches(node, pattern, captures) {
  if (pattern == null || typeof pattern !== "object") return node === pattern;
  if (!node || typeof node !== "object") return false;
  if (Array.isArray(pattern)) return pattern.length === node.length && pattern.every((p, i) => matches(node[i], p, captures));
  if (pattern.capture) { captures.set(pattern.capture, node); return true; }
  return Object.keys(pattern).every(key => key === "start" || key === "end" || matches(node[key], pattern[key], captures));
}

function entries(body) {
  const all = [];
  function visit(node, parent, key, block = null) {
    const entry = { node, parent, key, block };
    all.push(entry);
    for (const [field, type] of Object.entries(fields[node.kind])) {
      const child = node[field];
      if (type === "expr") visit(child, node, field);
      if (type === "args") child.forEach((v, i) => visit(v, child, i));
      if (type === "block" && child) child.forEach(v => visit(v, node, field, child));
    }
  }
  for (const node of body) visit(node, null, "", body);
  return all;
}

function select(all, value, captures, type = "node") {
  const pattern = read(value, type, captures, true);
  const hits = all.filter(entry => matches(entry.node, pattern, new Map()));
  if (hits.length !== 1) reject(hits.length ? "AMBIGUOUS" : "NO_MATCH", `Expected one match, got ${hits.length}`,
    hits.map(({ node }) => ({ start: node.start, end: node.end })));
  matches(hits[0].node, pattern, captures);
  return hits[0];
}

function minimum(parent, key) {
  if (parent?.kind === "unary") return PRECEDENCE.length;
  if (parent?.kind !== "binary") return 0;
  const p = priority(parent);
  return p + Number(key === "right" || p === 2);
}

function printer(source) {
  function expr(node, min = 0) {
    let text;
    if (node.start != null) text = source.slice(node.start, node.end);
    else if (node.kind === "binary") {
      text = `${expr(node.left, minimum(node, "left"))} ${node.op} ${expr(node.right, minimum(node, "right"))}`;
    } else if (node.kind === "unary") text = `-${expr(node.operand, PRECEDENCE.length)}`;
    else if (node.kind === "call") {
      const button = node.name === "held" || node.name === "pressed";
      const args = node.args.map(arg => button && arg.start == null && BUTTONS[arg.value] || expr(arg));
      text = `${node.name}(${args.join(", ")})`;
    }
    else text = node.kind === "read" ? node.name : String(node.value);
    return priority(node) < min ? `(${text})` : text;
  }
  function block(body, indent) {
    return body.map(node => {
      if (node.kind === "assign") return `${indent}${node.name} = ${expr(node.value)}`;
      if (node.kind === "call") return indent + expr(node);
      let text = `${indent}${node.kind} ${expr(node.test)}:\n${block(node.body, indent + "    ")}`;
      if (node.else) text += `\n${indent}else:\n${block(node.else, indent + "    ")}`;
      return text;
    }).join("\n");
  }
  return { expr, block };
}

function plan(program, rule) {
  const { source, tokens, body } = program, all = entries(body), edits = [], changes = [];
  const print = printer(source);
  const lineStart = at => source.lastIndexOf("\n", at - 1) + 1;
  const lineEnd = at => source.indexOf("\n", at) < 0 ? source.length : source.indexOf("\n", at);
  const indent = node => source.slice(lineStart(node.start), node.start);
  function add(start, end, replacement, keepComments = false) {
    const expected = source.slice(start, end);
    if (expected.includes("#") && !keepComments) reject("COMMENT", "Replacement would discard a comment");
    edits.push({ start, end, expected, replacement });
  }
  for (const edit of rule.edits) {
    const captures = new Map();
    let scope = all;
    if ("within" in edit) {
      const { node } = select(all, edit.within, captures, "stmt");
      check(node.body, "within needs a block owner");
      scope = all.filter(e => e.node.start > node.start && e.node.end <= node.end);
    }
    const { node, parent, key, block } = select(scope, edit.match, captures);
    if ("fault" in edit) {
      check(edit.fault === "drop-colon" && node.test);
      const colon = tokens.find(t => t.start >= node.test.end && t.text === ":");
      add(colon.start, colon.end, "");
    } else if ("replace" in edit) {
      const spec = fields[node.kind];
      keys(edit.replace, Object.keys(spec));
      check(Object.keys(edit.replace).length);
      const update = {};
      for (const [field, value] of Object.entries(edit.replace)) {
        const old = node[field], type = spec[field];
        check(old != null, `No ${field} to replace`);
        const next = read(value, type, captures);
        update[field] = next;
        if ("op" in edit.replace) continue;
        if (type === "expr") add(old.start, old.end, print.expr(next, minimum(node, field)));
        else if (type === "block") {
          const pad = indent(old[0]);
          add(old[0].start, old.at(-1).end, print.block(next, pad).slice(pad.length));
        } else if (type === "args") {
          const open = source.indexOf("(", source.indexOf(node.name, node.start) + node.name.length);
          add(open + 1, source.indexOf(")", old.at(-1)?.end ?? open), next.map(arg => print.expr(arg)).join(", "));
        } else {
          const token = tokens.find(t => t.start >= node.start && t.kind !== "space" && t.text !== "(");
          add(token.start, token.end, String(next));
        }
      }
      if ("op" in edit.replace) add(node.start, node.end, print.expr({ ...node, ...update, start: null }, minimum(parent, key)));
      changes.push(() => Object.assign(node, update));
    } else {
      check(block, "Expected a statement");
      const pad = indent(node);
      if ("wrap" in edit) {
        keys(edit.wrap, ["test", "through", "then"]);
        const last = "through" in edit.wrap ? select(scope, edit.wrap.through, captures, "stmt") : { node, block };
        check(last.block === block && last.node.start >= node.start, "Range must be in one block");
        const test = read(edit.wrap.test, "expr", captures);
        const then = "then" in edit.wrap ? read(edit.wrap.then, "block", captures) : null;
        const start = lineStart(node.start), end = lineEnd(last.node.end);
        const nested = source.slice(start, end).replace(/^(?=.)/gm, "    ");
        const prefix = then ? `${print.block(then, pad + "    ")}\n${pad}else:\n` : "";
        add(start, end, `${pad}if ${print.expr(test)}:\n${prefix}${nested}`, true);
        changes.push(() => {
          const first = block.indexOf(node), range = block.slice(first, block.indexOf(last.node) + 1);
          block.splice(first, range.length, { kind: "if", test, body: then ?? range, ...(then && { else: range }) });
        });
      } else {
        const after = "after" in edit;
        const items = read(after ? edit.after : edit.before, "block", captures);
        const text = print.block(items, pad);
        const at = after ? Math.min(source.length, lineEnd(node.end) + 1) : lineStart(node.start);
        add(at, at, after && at === source.length && !source.endsWith("\n") ? `\n${text}` : `${text}\n`);
        changes.unshift(() => block.splice(block.indexOf(node) + Number(after), 0, ...items));
      }
    }
  }
  edits.sort((a, b) => a.start - b.start || a.end - b.end);
  for (let i = 1; i < edits.length; i++) {
    const a = edits[i - 1], b = edits[i];
    if (a.end > b.start || a.start === b.start && a.end === b.end) reject("OVERLAP", "Competing TownByte edits");
  }
  for (const change of changes) change();
  return edits;
}

function rewrite(source, edits) {
  let result = source, limit = source.length;
  for (let i = edits.length - 1; i >= 0; i--) {
    const { start, end, expected, replacement } = edits[i];
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || end > limit ||
        typeof replacement !== "string" || source.slice(start, end) !== expected) reject("STALE", "Source slice changed");
    result = result.slice(0, start) + replacement + result.slice(end);
    limit = start;
  }
  return result;
}

function missingColon(source, offset) {
  try { parseTownByte(source); }
  catch (err) {
    if (err.code === "MISSING_COLON" && source.slice(err.start, offset).trim() === "" && err.start <= offset) {
      return { line: err.line, column: err.column, text: source.split("\n")[err.line - 1] };
    }
    throw err;
  }
  reject("INVALID_RULE", "Expected a missing colon");
}

function repair(revision, edit) {
  keys(edit, ["repair"]);
  check(edit.repair === true);
  const fault = revision.fault;
  if (!fault || fault.revision !== revision.id || revision.source.split("\n")[fault.line - 1] !== fault.text ||
      fault.inverse?.expected !== "" || fault.inverse.replacement !== ":" || fault.inverse.start !== fault.inverse.end) {
    reject("STALE", "The recorded fault changed");
  }
  const diagnostic = missingColon(revision.source, fault.inverse.start);
  if (diagnostic.line !== fault.line || diagnostic.column !== fault.column) reject("STALE", "Diagnostic changed");
  return [fault.inverse];
}

/** Worker-side, pure proposal. No repository or interpreter is required. */
export function proposePatch(revision, expected, rule) {
  check(typeof revision?.id === "string" && revision.id && typeof revision.source === "string" && !revision.source.includes("\r"),
    "Supply a named, LF-normalized source revision");
  if (revision.id !== expected) reject("STALE", "Source revision changed");
  validate(rule);
  const { source, id } = revision;
  const first = rule.edits[0];
  const tree = first.repair ? null : parseTownByte(source, id);
  const edits = tree ? plan(tree, rule) : repair(revision, first);
  const result = rewrite(source, edits);
  if (first.fault) missingColon(result, edits[0].start);
  else {
    const actual = parseTownByte(result, id);
    if (tree && !matches(actual.body, tree.body, new Map())) reject("INVALID_RULE", "Patch changed the intended syntax tree");
  }
  return { revision: id, ruleId: rule.id, edits, ...(first.fault && { fault: first.fault }) };
}

/** Apply a proposal to an immutable snapshot. The caller owns revision naming and publication. */
export function applyPatch(revision, patch, resultId) {
  const { id, source } = revision;
  const signature = JSON.stringify([patch.revision, patch.ruleId, patch.fault, patch.edits.map(e => [e.start, e.end, e.expected, e.replacement])]);
  if (revision.applied?.signature === signature && revision.applied.id === id && revision.applied.source === source) {
    return { status: "UNCHANGED", revision };
  }
  if (id !== patch.revision) reject("STALE", "Source revision changed");
  const result = rewrite(source, patch.edits);
  if (result === source) return { status: "UNCHANGED", revision };
  check(typeof resultId === "string" && resultId && resultId !== id, "Supply a new revision ID");
  const edit = patch.edits[0];
  let fault;
  if (patch.fault != null) {
    check(patch.fault === "drop-colon" && patch.edits.length === 1 && edit.expected === ":" && edit.replacement === "");
    parseTownByte(source, id);
    const inverse = { start: edit.start, end: edit.start, expected: "", replacement: ":" };
    fault = { ...missingColon(result, edit.start), revision: resultId, inverse };
  } else parseTownByte(result, resultId);
  const applied = { id: resultId, source: result, signature };
  return { status: "APPLIED", revision: { id: resultId, parents: [id], source: result, applied, ...(fault && { fault }) } };
}
