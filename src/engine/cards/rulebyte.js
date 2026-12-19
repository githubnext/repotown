import { parseTownByte } from "../townbyte/parser.js";
import { compileTrigger } from "../townbyte/runtime.js";

// RuleByte currently exposes scalar, read-only inputs to the TownByte trigger runtime.
export function compileRule(source, inputs, output, revision = null) {
  if (!inputs || typeof inputs !== "object" || Array.isArray(inputs))
    throw new TypeError("RuleByte inputs must be a type map.");
  if (!["number", "boolean", "string"].includes(output))
    throw new TypeError("RuleByte output must be number, boolean or string.");
  const entries = Object.entries(inputs), types = new Map();
  for (const [name, type] of entries) {
    if (!/^event_[A-Za-z0-9_]+$/.test(name) || !["number", "boolean", "string"].includes(type))
      throw new TypeError(`Invalid RuleByte input: ${name}`);
    types.set(name, type);
  }
  const program = parseTownByte(source, revision, true);
  function expression(node, scope) {
    if (node.kind === "literal") {
      if (!Number.isFinite(node.value)) throw new TypeError("RuleByte literals must be finite.");
      return "number";
    }
    if (node.kind === "read") {
      if (!scope.has(node.name)) throw new TypeError(`RuleByte variable ${node.name} is not defined on every path.`);
      return scope.get(node.name);
    }
    if (node.kind === "unary") {
      if (expression(node.operand, scope) !== "number") throw new TypeError("RuleByte negation requires a number.");
      return "number";
    }
    const left = expression(node.left, scope), right = expression(node.right, scope);
    if (["and", "or"].includes(node.op)) {
      if (left !== "boolean" || right !== "boolean") throw new TypeError(`RuleByte ${node.op} requires booleans.`);
      return "boolean";
    }
    if (["==", "!="].includes(node.op)) {
      if (left !== right) throw new TypeError(`RuleByte ${node.op} requires matching types.`);
      return "boolean";
    }
    if (left !== "number" || right !== "number") throw new TypeError(`RuleByte ${node.op} requires numbers.`);
    return ["<", ">", "<=", ">="].includes(node.op) ? "boolean" : "number";
  }
  function check(body, scope) {
    for (const node of body) {
      if (node.kind === "assign") {
        const type = expression(node.value, scope);
        if (scope.has(node.name) && scope.get(node.name) !== type)
          throw new TypeError(`RuleByte variable ${node.name} cannot change type.`);
        scope.set(node.name, type);
      } else {
        if (expression(node.test, scope) !== "boolean") throw new TypeError("RuleByte conditions require a boolean.");
        const yes = check(node.body, new Map(scope));
        if (node.kind === "if" && node.else) {
          const no = check(node.else, new Map(scope));
          for (const [name, type] of yes) if (no.has(name)) {
            if (no.get(name) !== type) throw new TypeError(`RuleByte variable ${name} has conflicting types.`);
            scope.set(name, type);
          }
        }
      }
    }
    return scope;
  }
  const result = check(program.body, types);
  if (result.get("result") !== output) throw new TypeError(`RuleByte result must be ${output} on every path.`);
  const run = compileTrigger(source, entries.map(([name]) => name), ["result"], revision, { finite: true });
  return values => {
    const event = {}, strings = new Map();
    for (const [name, type] of entries) {
      if (!Object.hasOwn(values ?? {}, name) ||
          (type === "number" ? typeof values[name] !== "number" || !Number.isFinite(values[name]) :
            type === "string" ? typeof values[name] !== "string" || values[name].length > 512 : typeof values[name] !== "boolean"))
        throw new TypeError(`RuleByte input ${name} must be ${type}.`);
      if (type === "string") {
        if (!strings.has(values[name])) strings.set(values[name], strings.size + 1);
        event[name] = strings.get(values[name]);
      } else event[name] = type === "boolean" ? Number(values[name]) : values[name];
    }
    const [value] = run(event);
    if (!Number.isFinite(value)) throw new RangeError("RuleByte result must be finite.");
    if (output === "boolean") {
      if (value !== 0 && value !== 1) throw new RangeError("RuleByte boolean result must be 0 or 1.");
      return value === 1;
    }
    if (output === "string") {
      for (const [text, id] of strings) if (id === value) return text;
      throw new RangeError("RuleByte string result must be an input string.");
    }
    return value;
  };
}
