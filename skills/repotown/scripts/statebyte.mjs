import { globSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import schema from "./statebyte.schema.json" with { type: "json" };

const ID = new RegExp(schema.definitions.id.pattern), MAX_STATES = 10_000;
const child = (path, key) => `${path}/${key.replaceAll("~", "~0").replaceAll("/", "~1")}`;

function trace(node) {
  const steps = [];
  for (; node; node = node.parent) {
    const { pointer, event, input, config } = node;
    steps.push({ pointer, event, ...(input === undefined ? {} : { input }), config });
  }
  return steps.reverse();
}

class MachineError extends Error {
  constructor(pointer, message, node = null, example = undefined) {
    super(message);
    this.pointer = pointer;
    this.trace = node && trace(node);
    this.example = example;
  }
}

function object(input, path, shape = null) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new MachineError(path, "Expected an object");
  if (!shape) return;
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(shape.properties, key))
      throw new MachineError(child(path, key), `Unknown field '${key}'; allowed: ${Object.keys(shape.properties).join(", ")}`);
  }
  for (const key of shape.required ?? []) {
    if (!Object.hasOwn(input, key)) throw new MachineError(path, `Missing '${key}'`);
  }
}

function id(value, path) {
  if (typeof value !== "string" || !ID.test(value)) throw new MachineError(path, `Expected a name matching ${ID}`);
}

const integers = { min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER };

function integer(value, path, domain) {
  if (!Number.isSafeInteger(value)) throw new MachineError(path, "Expected a safe integer");
  if (value < domain.min || value > domain.max)
    throw new MachineError(path, `Outside domain [${domain.min}..${domain.max}]`);
}

function interval(value, path, domain = integers) {
  object(value, path, schema.definitions.interval);
  const { min = domain.min, max = domain.max } = value;
  integer(min, `${path}/min`, domain);
  integer(max, `${path}/max`, domain);
  if (min > max) throw new MachineError(path, "Empty interval: min exceeds max");
  return { min, max };
}

// Within a cell all tests have the same truth value, including property-only tests.
function observe(register, value, path) {
  let min = value, max = value;
  if (typeof value === "object") {
    ({ min, max } = interval(value, path, register));
    if (!Object.keys(value).length) throw new MachineError(path, "Expected min or max");
  } else integer(value, path, register);
  register.cuts.add(min);
  if (max < register.max) register.cuts.add(max + 1);
}

function validate(model) {
  object(model, "", schema);
  const { name, start, end = [], vars = {}, inputs = {}, transitions, never = [], reach = [] } = model;
  id(name, "/name");
  if ("$schema" in model && typeof model.$schema !== "string") throw new MachineError("/$schema", "Expected a string");
  for (const [key, list] of Object.entries({ end, transitions, never, reach })) {
    if (!Array.isArray(list)) {
      const item = { end: "state names", transitions: "rows with from, on and to", never: "patterns", reach: "patterns" }[key];
      throw new MachineError(`/${key}`, `Expected an array of ${item}, even for one item`);
    }
  }
  end.forEach((state, i) => id(state, `/end/${i}`));
  const ends = new Set(end), outgoing = new Map();
  if (ends.size !== end.length) throw new MachineError("/end", "Duplicate end state");
  object(inputs, "/inputs");
  const domains = new Map();
  for (const [event, value] of Object.entries(inputs)) {
    const path = child("/inputs", event);
    id(event, path);
    domains.set(event, interval(value, path));
  }
  object(vars, "/vars");
  const initial = { state: start }, registers = new Map();
  for (const [key, domain] of Object.entries(vars)) {
    const path = child("/vars", key);
    id(key, path);
    if (key === "state") throw new MachineError(path, "'state' is reserved for the control state");
    if (!Array.isArray(domain)) {
      object(domain, path, schema.definitions.register);
      const { initial: value, ...bounds } = domain;
      const limits = interval(bounds, path);
      integer(value, `${path}/initial`, limits);
      registers.set(key, { ...limits, cuts: new Set([limits.min]) });
      initial[key] = value;
      continue;
    }
    if (!domain.length || new Set(domain).size !== domain.length)
      throw new MachineError(path, "Expected a nonempty array of distinct values, initial value first");
    for (const [i, value] of domain.entries()) {
      if (typeof value === "string") id(value, `${path}/${i}`);
      else if (typeof value !== "boolean" && !Number.isSafeInteger(value))
        throw new MachineError(`${path}/${i}`, "Expected a name, boolean or safe integer");
    }
    initial[key] = domain[0];
  }

  function known(state, path) {
    id(state, path);
    if (!ends.has(state) && !outgoing.has(state))
      throw new MachineError(path, `Unknown state '${state}'; give it a transition or list it in end`);
  }
  function bindings(input, path, kind, range = undefined) {
    object(input, path);
    if (kind === "pattern" && !Object.keys(input).length) throw new MachineError(path, "Expected a nonempty pattern");
    for (const [key, value] of Object.entries(input)) {
      const at = child(path, key);
      if (kind === "pattern" && key === "state") {
        known(value, at);
        continue;
      }
      if (key === "state") throw new MachineError(at, `Use '${kind === "set" ? "to" : "from"}' for the control state`);
      if (!Object.hasOwn(vars, key)) throw new MachineError(at, `Unknown variable '${key}'; declare it in vars`);
      if (value === "$input" && kind !== "set")
        throw new MachineError(at, "Use $input only in set; range tests the input and when tests stored values");
      const register = registers.get(key);
      if (kind === "set" && value === "$input") {
        if (!register) throw new MachineError(at, "Only an integer register can store $input");
        if (!range) throw new MachineError(at, "$input requires an event declared in inputs");
        if (range.min < register.min || range.max > register.max)
          throw new MachineError(at, `Input range [${range.min}..${range.max}] exceeds register domain [${register.min}..${register.max}]`);
      } else if (!register) {
        if (value && typeof value === "object" && kind !== "set")
          throw new MachineError(at, "Enumerations require equality; declare an integer register with initial for range tests");
        if (!vars[key].includes(value)) throw new MachineError(at, `Expected one of ${JSON.stringify(vars[key])}`);
      } else if (kind === "set") integer(value, at, register);
      else observe(register, value, at);
    }
  }
  for (const [i, rule] of transitions.entries()) {
    const pointer = `/transitions/${i}`;
    object(rule, pointer, schema.definitions.transition);
    id(rule.from, `${pointer}/from`);
    id(rule.on, `${pointer}/on`);
    if (ends.has(rule.from)) throw new MachineError(pointer, `End state '${rule.from}' cannot have transitions`);
    const domain = domains.get(rule.on);
    if ("range" in rule && !domain) throw new MachineError(`${pointer}/range`, `Declare '${rule.on}' in inputs`);
    const range = "range" in rule ? interval(rule.range, `${pointer}/range`, domain) : domain;
    if ("when" in rule) bindings(rule.when, `${pointer}/when`, "when");
    if ("set" in rule) bindings(rule.set, `${pointer}/set`, "set", range);
    if (!outgoing.has(rule.from)) outgoing.set(rule.from, []);
    outgoing.get(rule.from).push({ ...rule, index: i, pointer, range, writes: Object.entries(rule.set ?? {}) });
  }
  for (const event of domains.keys()) {
    if (!transitions.some(rule => rule.on === event)) throw new MachineError(`/inputs/${event}`, `Unused input '${event}'`);
  }
  known(start, "/start");
  transitions.forEach((rule, i) => known(rule.to, `/transitions/${i}/to`));
  never.forEach((goal, i) => bindings(goal, `/never/${i}`, "pattern"));
  reach.forEach((goal, i) => bindings(goal, `/reach/${i}`, "pattern"));
  const cells = new Map();
  for (const [key, { cuts }] of registers) cells.set(key, [...cuts].sort((a, b) => a - b));
  return { initial, outgoing, domains, cells, never, reach };
}

const accepts = (value, test) => typeof test === "object"
  ? value >= (test.min ?? integers.min) && value <= (test.max ?? integers.max) : value === test;
const matches = (config, pattern) => Object.entries(pattern).every(([k, v]) => accepts(config[k], v));

function cell(starts, value) {
  let lo = 0, hi = starts.length;
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (starts[mid] <= value) lo = mid;
    else hi = mid;
  }
  return lo;
}

function representatives({ range, writes }, cells) {
  if (!range) return [undefined];
  const values = new Set([range.min]);
  // All captures share one input. Split at the union of their cuts, not a product.
  for (const [key, value] of writes) {
    if (value !== "$input") continue;
    const starts = cells.get(key);
    for (let i = cell(starts, range.min) + 1; i < starts.length && starts[i] <= range.max; i++) values.add(starts[i]);
  }
  return [...values].sort((a, b) => a - b);
}

function partition(event, rows, domain, node) {
  if (!domain) {
    if (rows.length > 1) throw new MachineError(rows[1].pointer, `Ambiguous '${event}'; ${rows[0].pointer} also applies`, node);
    return;
  }
  let previous;
  function gap(input, following = undefined) {
    const left = previous ? `${previous.pointer} ends at ${previous.range.max}` : `domain starts at ${domain.min}`;
    const right = following ? `${following.pointer} starts at ${following.range.min}` : `domain ends at ${domain.max}`;
    throw new MachineError(`/inputs/${event}`, `No '${event}' row for input ${input} in '${node.config.state}'; ${left}, ${right}`, node, { event, input });
  }
  for (const row of rows.toSorted((a, b) => a.range.min - b.range.min)) {
    const input = row.range.min;
    if (previous && input <= previous.range.max)
      throw new MachineError(row.pointer, `Ambiguous '${event}' for input ${input}; ${previous.pointer} ends at ${previous.range.max}, ${row.pointer} starts at ${input}`, node, { event, input });
    const next = previous ? previous.range.max + 1 : domain.min;
    if (input > next) gap(next, row);
    previous = row;
  }
  if (previous.range.max < domain.max) gap(previous.range.max + 1);
}

/** Check one JSON machine without executing any application code. */
export function checkMachine(model) {
  const { initial, outgoing, domains, cells, never, reach } = validate(model);
  // Abstract only the visited key; retain concrete inputs and values on the path.
  function keyOf(config) {
    if (!cells.size) return JSON.stringify(config);
    const key = { ...config };
    for (const [k, starts] of cells) key[k] = cell(starts, config[k]);
    return JSON.stringify(key);
  }
  const queue = [{ config: initial, event: null, input: undefined, pointer: "/start", parent: null }];
  const seen = new Set([keyOf(initial)]), used = new Set(), reached = new Map();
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
    for (const rule of rules) {
      if (rule.when && !matches(config, rule.when)) continue;
      if (!enabled.has(rule.on)) enabled.set(rule.on, []);
      enabled.get(rule.on).push(rule);
    }
    if (!enabled.size) throw new MachineError(node.pointer, `Deadlock in '${config.state}'`, node);
    for (const [event, rows] of enabled) {
      partition(event, rows, domains.get(event), node);
      for (const row of rows) {
        const { to, pointer, writes } = row;
        used.add(pointer);
        row.samples ??= representatives(row, cells);
        for (const input of row.samples) {
          transitions++;
          const next = { ...config, state: to };
          for (const [key, value] of writes) next[key] = value === "$input" ? input : value;
          const key = keyOf(next);
          if (seen.has(key)) continue;
          if (seen.size === MAX_STATES) throw new MachineError(pointer, `Exceeded ${MAX_STATES} configurations; check incomplete`, node);
          seen.add(key);
          queue.push({ config: next, event, input, pointer, parent: node });
        }
      }
    }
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

const bounds = (range, domain) => `[${range?.min ?? domain?.min ?? ""}..${range?.max ?? domain?.max ?? ""}]`;
const fields = (values, vars = {}) => Object.entries(values).map(([k, v]) => typeof v === "object"
  ? `${k} in ${bounds(v, vars[k])}` : `${k}=${v === "$input" ? v : JSON.stringify(v)}`).join(", ");
function pathText(steps) {
  const path = steps.map(({ event, input, config }) => {
    const label = input === undefined ? event : `${event}(${input})`;
    return `${label ? ` --${label}--> ` : ""}${config.state}`;
  }).join("");
  const { state: _state, ...vars } = steps.at(-1).config;
  return Object.keys(vars).length ? `${path} (${fields(vars)})` : path;
}

function mermaid({ name, start, end = [], inputs = {}, vars = {}, transitions }) {
  const states = new Set([start, ...transitions.map(rule => rule.from), ...end]);
  const ids = new Map([...states].map((state, i) => [state, `s${i}`]));
  function label({ on, range, when, set }) {
    const input = Object.hasOwn(inputs, on) ? ` ${bounds(range, inputs[on])}` : "";
    return `${on}${input}${when ? ` when ${fields(when, vars)}` : ""}${set ? ` set ${fields(set)}` : ""}`;
  }
  return ["```mermaid", "stateDiagram-v2", `    %% ${name}`,
    ...[...ids].map(([state, id]) => `    state "${state}" as ${id}`),
    `    [*] --> ${ids.get(start)}`,
    ...transitions.map(rule => `    ${ids.get(rule.from)} --> ${ids.get(rule.to)} : ${label(rule)}`),
    ...end.map(state => `    ${ids.get(state)} --> [*]`), "```"].join("\n");
}

/** Translate validated rows, not BFS results: TLC can find a violated invariant independently. */
export function toTLA(model) {
  const { initial, outgoing, cells, never, reach } = validate(model);
  const keys = Object.keys(initial);
  const names = new Map(keys.map((key, i) => [key, i ? `v${i}` : "pc"]));
  const variables = [...names.values()].join(", ");
  const lines = ["---- MODULE StateByte ----", `\\* ${model.name}`, "VARIABLES " + variables];
  for (const key of keys) {
    const starts = cells.get(key);
    lines.push(`\\* ${names.get(key)}: ${key}${starts ? ` (cell starts: ${starts.join(", ")})` : ""}`);
  }

  // TLC has bounded integers and cannot compare arbitrary mixed types. Use
  // strings for all values and generated identifiers for user-defined keys.
  function literal(key, value) {
    if (cells.has(key)) return `"cell:${cell(cells.get(key), value)}"`;
    return `"${typeof value}:${value}"`;
  }
  function predicate(pattern) {
    return Object.entries(pattern).map(([key, test]) => {
      const name = names.get(key);
      if (typeof test !== "object") return `${name} = ${literal(key, test)}`;
      const allowed = cells.get(key).filter(n => accepts(n, test)).map(n => literal(key, n));
      return `${name} \\in {${allowed.join(", ")}}`;
    }).join(" /\\ ");
  }
  lines.push("", `Init == ${predicate(initial)}`, "");
  const actions = [];
  for (const rows of outgoing.values()) {
    for (const row of rows) {
      const action = `Step${row.index}`;
      actions.push(action);
      lines.push(`\\* ${row.pointer}: ${row.on}${row.range ? ` ${bounds(row.range, undefined)}` : ""}`,
        `${action} ==`, `    /\\ ${predicate({ state: row.from, ...row.when })}`);
      const unchanged = keys.filter(k => k !== "state" && !Object.hasOwn(row.set ?? {}, k)).map(k => names.get(k));
      if (unchanged.length) lines.push(`    /\\ UNCHANGED <<${unchanged.join(", ")}>>`);
      lines.push(`    /\\ pc' = ${literal("state", row.to)}`);
      if (row.writes.length) {
        const choices = representatives(row, cells).map(input => row.writes.map(([k, v]) =>
          `${names.get(k)}' = ${literal(k, v === "$input" ? input : v)}`).join(" /\\ "));
        lines.push(`    /\\ ((${choices.join(") \\/ (")}))`);
      }
      lines.push("");
    }
  }
  if (model.end?.length) {
    const terminals = model.end.map(s => literal("state", s));
    lines.push(`Terminal == pc \\in {${terminals.join(", ")}} /\\ UNCHANGED <<${variables}>>`, "");
    actions.push("Terminal");
  }
  lines.push(`Next == ${actions.join(" \\/ ")}`, "",
    `Safe == ${never.map(goal => `~(${predicate(goal)})`).join(" /\\ ") || "TRUE"}`);
  reach.forEach((goal, i) => lines.push(`AvoidGoal${i} == ~(${predicate(goal)})`));
  lines.push("====", "");
  return lines.join("\n");
}

function blocks(markdown) {
  const lines = markdown.split(/\r\n?|\n/), found = [];
  let fence;
  for (const [i, line] of lines.entries()) {
    if (!fence) {
      const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      // A backtick fence cannot have a backtick in its info string (GFM 4.5).
      if (match && !(match[1][0] === "`" && match[2].includes("`")))
        fence = { marker: match[1], statebyte: match[2].trim() === "json statebyte", start: i + 1 };
    } else if (/^ {0,3}(`+|~+)\s*$/.test(line) && line.trim().startsWith(fence.marker)) {
      if (fence.statebyte) found.push({ source: lines.slice(fence.start, i).join("\n"), line: fence.start + 1 });
      fence = null;
    }
  }
  if (fence?.statebyte) found.push({ line: fence.start, error: "Unclosed json statebyte fence" });
  return found;
}

export function readModel(source) {
  const model = JSON.parse(source);
  // JSON.parse can silently overwrite a guard or round a fraction to an integer.
  const stack = [];
  let path = "";
  function malformed(index, message) {
    const lineOffset = source.slice(0, index).split(/\r\n?|\n/).length - 1;
    throw Object.assign(new MachineError(path, message), { lineOffset });
  }
  const tokens = /"(?:[^"\\]|\\.)*"\s*:?|[{}[\],]|-?(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?/g;
  for (const match of source.matchAll(tokens)) {
    const [token, whole, fraction = "", exponent = "0"] = match;
    const parent = stack.at(-1);
    if (token === "{") stack.push({ path, keys: new Set() });
    else if (token === "[") {
      stack.push({ path, index: 0 });
      path += "/0";
    } else if (token === "}" || token === "]") path = stack.pop().path;
    else if (token === "," && parent.index !== undefined) path = `${parent.path}/${++parent.index}`;
    else if (token.endsWith(":")) {
      const key = JSON.parse(token.slice(0, -1));
      path = child(parent.path, key);
      if (parent.keys.has(key)) malformed(match.index, `Duplicate JSON key '${key}'`);
      parent.keys.add(key);
    } else if (whole && Number.isSafeInteger(Number(token))) {
      const places = fraction.length - Number(exponent);
      if (places > 0 && /[1-9]/.test((whole + fraction).slice(-places)))
        malformed(match.index, `Expected an exact integer; ${token} would round to ${Number(token)}`);
    }
  }
  return model;
}

const help = `Usage: node skills/repotown/scripts/statebyte.mjs [--json | --mermaid | --tla] [FILE ...]
Check JSON files or fenced 'json statebyte' blocks in Markdown.
Default: *.sb and *.sb.json under spec/ and src/engine/, and Markdown under spec/.
Use - to read one JSON machine from stdin.
--json     Print results with JSON pointers and full shortest traces.
--mermaid  Print fenced control-state diagrams for checked machines.
--tla      Export one structurally valid machine as StateByte.tla (INIT Init, NEXT Next, INVARIANT Safe).`;

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    json: { type: "boolean" }, mermaid: { type: "boolean" }, tla: { type: "boolean" }, help: { type: "boolean", short: "h" },
  } });
  if (values.help) return console.log(help);
  if ([values.json, values.mermaid, values.tla].filter(Boolean).length > 1) {
    process.exitCode = 1;
    return console.error("Choose only one of --json, --mermaid or --tla");
  }
  if (values.tla && positionals.length !== 1) {
    process.exitCode = 1;
    return console.error("--tla requires exactly one file or -");
  }
  const results = [];
  function failure(file, line, error) {
    process.exitCode = 1;
    const { pointer, trace } = error instanceof MachineError ? error : { pointer: "", trace: null };
    const errorLine = error.lineOffset === undefined ? undefined : line + error.lineOffset;
    results.push({ file, line, ok: false, pointer, error: error.message, trace, example: error.example, errorLine });
    if (!values.json) {
      console.error(`${file}:${errorLine ?? line}${pointer ? ` ${pointer}` : ""}: ${error.message}`);
      if (trace) console.error(`  ${pathText(trace)}`);
    }
  }
  const files = positionals.length ? positionals : globSync(["spec/**/*.{sb,sb.json,md}", "src/engine/**/*.{sb,sb.json}"]).sort();
  for (const file of files) {
    let inputs;
    try {
      const source = readFileSync(file === "-" ? 0 : file, "utf8");
      inputs = file.endsWith(".md") ? blocks(source) : [{ source, line: 1 }];
      if (!inputs.length && positionals.length) throw new MachineError("", "No json statebyte blocks found");
      if (values.tla && inputs.length !== 1) throw new MachineError("", "--tla requires exactly one machine");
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
        const model = readModel(source);
        if (values.tla) return process.stdout.write(toTLA(model));
        const result = checkMachine(model);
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
