import { globSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import schema from "./fsm.schema.json" with { type: "json" };

const ID = new RegExp(schema.definitions.id.pattern), MAX_STATES = 10_000;
const child = (path, key) => `${path}/${key.replaceAll("~", "~0").replaceAll("/", "~1")}`;

function trace(node) {
  const steps = [];
  for (; node; node = node.parent) {
    const { pointer, event, config } = node;
    steps.push({ pointer, event, config });
  }
  return steps.reverse();
}

class MachineError extends Error {
  constructor(pointer, message, node = null) {
    super(message);
    this.pointer = pointer;
    this.trace = node && trace(node);
  }
}

function object(input, path, shape = null) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new MachineError(path, "Expected an object");
  if (!shape) return;
  for (const key of shape.required) {
    if (!Object.hasOwn(input, key)) throw new MachineError(path, `Missing '${key}'`);
  }
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(shape.properties, key)) throw new MachineError(child(path, key), "Unknown field");
  }
}

function id(value, path) {
  if (typeof value !== "string" || !ID.test(value)) throw new MachineError(path, `Expected a name matching ${ID}`);
}

function validate(model) {
  object(model, "", schema);
  const { name, start, end = [], vars = {}, transitions, never = [], reach = [] } = model;
  id(name, "/name");
  if ("$schema" in model && typeof model.$schema !== "string") throw new MachineError("/$schema", "Expected a string");
  for (const [key, list] of Object.entries({ end, transitions, never, reach })) {
    if (!Array.isArray(list)) throw new MachineError(`/${key}`, "Expected an array");
  }
  end.forEach((state, i) => id(state, `/end/${i}`));
  const ends = new Set(end), outgoing = new Map();
  if (ends.size !== end.length) throw new MachineError("/end", "Duplicate end state");
  object(vars, "/vars");
  for (const [key, domain] of Object.entries(vars)) {
    const path = child("/vars", key);
    id(key, path);
    if (key === "state") throw new MachineError(path, "'state' is reserved for the control state");
    if (!Array.isArray(domain) || !domain.length || new Set(domain).size !== domain.length)
      throw new MachineError(path, "Expected a nonempty array of distinct values, initial value first");
    for (const [i, value] of domain.entries()) {
      if (typeof value === "string") id(value, `${path}/${i}`);
      else if (typeof value !== "boolean" && !Number.isSafeInteger(value))
        throw new MachineError(`${path}/${i}`, "Expected a name, boolean or safe integer");
    }
  }

  function known(state, path) {
    id(state, path);
    if (!ends.has(state) && !outgoing.has(state))
      throw new MachineError(path, `Unknown state '${state}'; give it a transition or list it in end`);
  }
  function bindings(input, path, pattern = false) {
    object(input, path);
    if (pattern && !Object.keys(input).length) throw new MachineError(path, "Expected a nonempty pattern");
    for (const [key, value] of Object.entries(input)) {
      const at = child(path, key);
      if (pattern && key === "state") known(value, at);
      else if (!Object.hasOwn(vars, key)) throw new MachineError(at, `Unknown variable '${key}'`);
      else if (!vars[key].includes(value)) throw new MachineError(at, `Expected one of ${JSON.stringify(vars[key])}`);
    }
  }
  for (const [i, rule] of transitions.entries()) {
    const pointer = `/transitions/${i}`;
    object(rule, pointer, schema.definitions.transition);
    id(rule.from, `${pointer}/from`);
    id(rule.on, `${pointer}/on`);
    if (ends.has(rule.from)) throw new MachineError(pointer, `End state '${rule.from}' cannot have transitions`);
    if ("when" in rule) bindings(rule.when, `${pointer}/when`);
    if ("set" in rule) bindings(rule.set, `${pointer}/set`);
    if (!outgoing.has(rule.from)) outgoing.set(rule.from, []);
    outgoing.get(rule.from).push({ ...rule, pointer });
  }
  known(start, "/start");
  transitions.forEach((rule, i) => known(rule.to, `/transitions/${i}/to`));
  never.forEach((goal, i) => bindings(goal, `/never/${i}`, true));
  reach.forEach((goal, i) => bindings(goal, `/reach/${i}`, true));
  const initial = { state: start, ...Object.fromEntries(Object.entries(vars).map(([k, domain]) => [k, domain[0]])) };
  return { initial, outgoing, never, reach };
}

const matches = (config, pattern) => Object.entries(pattern).every(([k, v]) => config[k] === v);

/** Check one JSON machine without executing any application code. */
export function checkMachine(model) {
  const { initial, outgoing, never, reach } = validate(model);
  const queue = [{ config: initial, event: null, pointer: "/start", parent: null }];
  const seen = new Set([JSON.stringify(initial)]), used = new Set(), reached = new Map();
  let transitions = 0;
  // Breadth first: the first parent gives a shortest trace, including through cycles.
  for (const node of queue) {
    const { config } = node;
    for (const [i, bad] of never.entries()) {
      if (matches(config, bad)) throw new MachineError(`/never/${i}`, `Forbidden ${JSON.stringify(bad)}`, node);
    }
    for (const [i, goal] of reach.entries()) {
      if (!reached.has(i) && matches(config, goal)) reached.set(i, node);
    }
    const rules = outgoing.get(config.state);
    if (!rules) continue; // Only declared end states have no outgoing rules.
    const enabled = new Map();
    for (const { on, to, when, set, pointer } of rules) {
      if (when && !matches(config, when)) continue;
      if (enabled.has(on)) throw new MachineError(pointer, `Ambiguous '${on}'; ${enabled.get(on)} also applies`, node);
      enabled.set(on, pointer);
      used.add(pointer);
      transitions++;
      // All keys already exist, so updates preserve the initial key order.
      const next = { ...config, state: to, ...set }, key = JSON.stringify(next);
      if (seen.has(key)) continue;
      if (seen.size === MAX_STATES) throw new MachineError(pointer, `Exceeded ${MAX_STATES} configurations; check incomplete`, node);
      seen.add(key);
      queue.push({ config: next, event: on, pointer, parent: node });
    }
    if (!enabled.size) throw new MachineError(node.pointer, `Deadlock in '${config.state}'`, node);
  }
  const witnesses = reach.map((goal, i) => {
    const pointer = `/reach/${i}`;
    if (!reached.has(i)) throw new MachineError(pointer, `Unreachable goal ${JSON.stringify(goal)}`);
    return { pointer, goal, trace: trace(reached.get(i)) };
  });
  for (const [i, rule] of model.transitions.entries()) {
    if (!used.has(`/transitions/${i}`)) throw new MachineError(`/transitions/${i}`, `Unreachable '${rule.on}' from '${rule.from}'`);
  }
  return { name: model.name, configurations: seen.size, transitions, witnesses };
}

const fields = values => Object.entries(values).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(", ");
function pathText(steps) {
  const path = steps.map(({ event, config }) => `${event ? ` --${event}--> ` : ""}${config.state}`).join("");
  const { state: _state, ...vars } = steps.at(-1).config;
  return Object.keys(vars).length ? `${path} (${fields(vars)})` : path;
}

function mermaid({ name, start, end = [], transitions }) {
  const states = new Set([start, ...transitions.map(rule => rule.from), ...end]);
  const ids = new Map([...states].map((state, i) => [state, `s${i}`]));
  return ["```mermaid", "stateDiagram-v2", `    %% ${name}`,
    ...[...ids].map(([state, id]) => `    state "${state}" as ${id}`),
    `    [*] --> ${ids.get(start)}`,
    ...transitions.map(({ from, on, to, when, set }) =>
      `    ${ids.get(from)} --> ${ids.get(to)} : ${on}${when ? ` when ${fields(when)}` : ""}${set ? ` set ${fields(set)}` : ""}`),
    ...end.map(state => `    ${ids.get(state)} --> [*]`), "```"].join("\n");
}

function blocks(markdown) {
  const lines = markdown.split(/\r\n?|\n/), found = [];
  let fence;
  for (const [i, line] of lines.entries()) {
    if (!fence) {
      const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      // A backtick fence cannot have a backtick in its info string (GFM 4.5).
      if (match && !(match[1][0] === "`" && match[2].includes("`")))
        fence = { marker: match[1], fsm: match[2].trim() === "json fsm", start: i + 1 };
    } else if (/^ {0,3}(`+|~+)\s*$/.test(line) && line.trim().startsWith(fence.marker)) {
      if (fence.fsm) found.push({ source: lines.slice(fence.start, i).join("\n"), line: fence.start + 1 });
      fence = null;
    }
  }
  if (fence?.fsm) found.push({ line: fence.start, error: "Unclosed json fsm fence" });
  return found;
}

export function readModel(source) {
  const model = JSON.parse(source);
  // JSON.parse can silently overwrite a guard or round a fraction to an integer.
  const objects = [];
  const tokens = /"(?:[^"\\]|\\.)*"\s*:?|[{}]|-?(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?/g;
  for (const [token, whole, fraction = "", exponent = "0"] of source.matchAll(tokens)) {
    if (token === "{") objects.push(new Set());
    else if (token === "}") objects.pop();
    else if (token.endsWith(":")) {
      const key = JSON.parse(token.slice(0, -1)), keys = objects.at(-1);
      if (keys.has(key)) throw new MachineError("", `Duplicate JSON key '${key}'`);
      keys.add(key);
    } else if (whole && Number.isSafeInteger(Number(token))) {
      const places = fraction.length - Number(exponent);
      if (places > 0 && /[1-9]/.test((whole + fraction).slice(-places)))
        throw new MachineError("", `Expected an exact integer; ${token} would round to ${Number(token)}`);
    }
  }
  return model;
}

const help = `Usage: node skills/repotown/scripts/fsm.mjs [--json | --mermaid] [FILE ...]
Check JSON files or fenced 'json fsm' blocks in Markdown.
Default: *.fsm.json under spec/ and src/engine/, and Markdown under spec/.
Use - to read one JSON machine from stdin.
--json     Print results with JSON pointers and full shortest traces.
--mermaid  Print fenced control-state diagrams for checked machines.`;

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    json: { type: "boolean" }, mermaid: { type: "boolean" }, help: { type: "boolean", short: "h" },
  } });
  if (values.help) return console.log(help);
  if (values.json && values.mermaid) {
    process.exitCode = 1;
    return console.error("Choose either --json or --mermaid");
  }
  const results = [];
  function failure(file, line, error) {
    process.exitCode = 1;
    const { pointer, trace } = error instanceof MachineError ? error : { pointer: "", trace: null };
    results.push({ file, line, ok: false, pointer, error: error.message, trace });
    if (!values.json) {
      console.error(`${file}:${line}${pointer ? ` ${pointer}` : ""}: ${error.message}`);
      if (trace) console.error(`  ${pathText(trace)}`);
    }
  }
  const files = positionals.length ? positionals : globSync(["spec/**/*.{fsm.json,md}", "src/engine/**/*.fsm.json"]).sort();
  for (const file of files) {
    let inputs;
    try {
      const source = readFileSync(file === "-" ? 0 : file, "utf8");
      inputs = file.endsWith(".md") ? blocks(source) : [{ source, line: 1 }];
      if (!inputs.length && positionals.length) throw new MachineError("", "No json fsm blocks found");
    } catch (error) {
      if (!(error instanceof MachineError) && !error.code) throw error;
      failure(file, 1, error);
      continue;
    }
    for (const { source, line, error } of inputs) {
      if (error) {
        failure(file, line, new MachineError("", error));
        continue;
      }
      try {
        const model = readModel(source), result = checkMachine(model);
        results.push({ file, line, ok: true, ...result });
        if (values.mermaid) console.log(mermaid(model));
        else if (!values.json) {
          console.log(`${file}:${line} ${result.name}: ${result.configurations} configurations, ${result.transitions} transitions`);
          for (const w of result.witnesses) console.log(`  reach ${JSON.stringify(w.goal)}: ${pathText(w.trace)}`);
        }
      } catch (error) {
        if (!(error instanceof MachineError || error instanceof SyntaxError)) throw error;
        failure(file, line, error);
      }
    }
  }
  if (!results.length) failure("spec", 1, new MachineError("", "No machines found"));
  if (values.json) console.log(JSON.stringify(results));
}

// Node 24.0 and 24.1 do not expose import.meta.main.
if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  try {
    main();
  } catch (error) {
    if (!error.code?.startsWith("ERR_PARSE_ARGS_")) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}
