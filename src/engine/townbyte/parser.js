export const BUTTONS = ["LEFT", "RIGHT", "UP", "DOWN", "A", "B"];
export const COMMANDS = { clear: 1, rect: 5, number: 4, flip: 0 };
export const QUERIES = new Set(["held", "pressed"]);
export const RESERVED = new Set(["if", "else", "while", "and", "or", "True", "False", "def", "return",
  ...BUTTONS, ...Object.keys(COMMANDS), ...QUERIES]);
const COMPARISONS = ["==", "!=", "<", "<=", ">", ">="];
export const PRECEDENCE = [["or"], ["and"], COMPARISONS, ["+", "-"], ["*"]];
const MAX_SOURCE = 4000, MAX_BLOCKS = 16, MAX_LEVELS = 32, MAX_NODES = 64, MAX_NAMES = 128;

// Keep the printable stream separate from logical line ends, including the implicit one at EOF.
export function tokenize(source) {
  const tokens = [], code = [];
  function endLine() {
    const last = code.at(-1);
    if (last && last.kind !== "eol") code.push({ kind: "eol", text: "", start: last.end, end: last.end });
  }
  for (const { 0: text, index: start } of source.matchAll(/ +|#[^\n\t]*|\n|[A-Za-z_]\w*|\d+|[!=<>]=|./gsu)) {
    const kind = text[0] === " " ? "space" : text[0] === "#" ? "comment" : text === "\n" ? "newline"
      : /^\d/.test(text) ? "integer" : /^[A-Za-z_]/.test(text) ? "name" : "symbol";
    const token = { kind, text, start, end: start + text.length };
    tokens.push(token);
    if (kind === "newline") endLine();
    else if (kind !== "space" && kind !== "comment") code.push(token);
  }
  endLine();
  code.push({ kind: "eof", text: "", start: source.length, end: source.length });
  return { tokens, code };
}

/**
 * Parse main.tb without executing it. All spans index the returned LF-normalized source.
 * Throws a SyntaxError with the first located diagnostic.
 * @param {string} source
 * @param {string | null} [revision]
 * @param {boolean} [trigger]
 */
export function parseTownByte(source, revision = null, trigger = false) {
  if (typeof source !== "string") throw new TypeError("TownByte source must be a string.");
  source = source.replace(/\r\n?/g, "\n");
  function fail({ start, end }, code, message) {
    const prefix = source.slice(0, start);
    throw Object.assign(new SyntaxError(message), {
      revision, file: trigger ? "playbook.tb" : "main.tb", phase: "syntax", code, start, end,
      line: prefix.split("\n").length, column: start - prefix.lastIndexOf("\n"),
    });
  }
  if (source.length > MAX_SOURCE) {
    fail({ start: MAX_SOURCE, end: MAX_SOURCE + 1 }, "LIMIT", `Use at most ${MAX_SOURCE} UTF-16 code units.`);
  }

  const { tokens, code } = tokenize(source);
  const names = new Set(), heights = new Map();
  let pos = 0;
  function peek() {
    const token = code[pos];
    if (token.text === "\t") fail(token, "INDENT", "Use spaces instead of tabs.");
    return token;
  }
  const take = () => code[pos++];
  function expect(text) {
    if (peek().text !== text) fail(peek(), "SYNTAX", `Expected '${text}'.`);
    return take();
  }
  function endLine() {
    if (peek().kind !== "eol") fail(peek(), "SYNTAX", "Expected the end of the line.");
    return take().end;
  }
  function variable(token) {
    const name = token.text;
    if (token.kind !== "name") fail(token, "NAME", "Expected a variable name.");
    if (RESERVED.has(name)) fail(token, "NAME", `${name} is reserved.`);
    if (peek().text === "(") fail(token, "CALL", `Unknown built-in '${name}'.`);
    names.add(name);
    if (names.size > MAX_NAMES) fail(token, "LIMIT", `Use at most ${MAX_NAMES} variable names.`);
    return name;
  }

  function call(token, arity, level) {
    if (trigger) fail(token, "CONSOLE", `${token.text}() is not available in a TownByte trigger.`);
    const name = token.text, args = [];
    expect("(");
    if (peek().text !== ")") {
      args.push(expression(0, level));
      while (peek().text === ",") {
        take();
        args.push(expression(0, level));
      }
    }
    const { end } = expect(")");
    if (args.length !== arity) fail(token, "ARITY", `${name} expects ${arity} argument${arity === 1 ? "" : "s"}.`);
    return { kind: "call", name, args, start: token.start, end };
  }

  function record(node, height, token) {
    heights.set(node, height);
    if (heights.size > MAX_NODES) fail(token, "LIMIT", `Use at most ${MAX_NODES} expression nodes per statement.`);
  }

  // Bound recursion on entry and tree height on construction (including left-associative chains).
  function expression(min = 0, level = 1) {
    const token = peek(), { text, start, end } = token;
    if (level > MAX_LEVELS) fail(token, "LIMIT", `Use at most ${MAX_LEVELS} expression levels.`);
    take();
    let left, height = 1;
    if (text === "(") {
      left = expression(0, level + 1);
      left.start = start;
      left.end = expect(")").end;
      height += heights.get(left);
    } else if (text === "-") {
      const operand = expression(PRECEDENCE.length, level + 1);
      left = { kind: "unary", op: text, operand, start, end: operand.end };
      height += heights.get(operand);
    } else if (QUERIES.has(text)) {
      left = call(token, 1, level + 1);
      height += heights.get(left.args[0]);
    } else if (token.kind === "integer") {
      if (/^0\d/.test(text) || Number(text) > 2147483647) {
        fail(token, "INTEGER", "Use an integer from 0 to 2147483647 without leading zeros.");
      }
      left = { kind: "literal", value: Number(text), start, end };
    } else if (BUTTONS.includes(text)) {
      if (trigger) fail(token, "CONSOLE", `${text} is not available in a TownByte trigger.`);
      left = { kind: "literal", value: BUTTONS.indexOf(text), start, end };
    } else if (token.kind === "name") {
      left = { kind: "read", name: variable(token), start, end };
    } else {
      fail(token, "SYNTAX", "Expected an integer expression.");
    }
    record(left, height, token);

    let compared = false;
    for (;;) {
      const op = peek(), precedence = PRECEDENCE.findIndex(ops => ops.includes(op.text));
      if (precedence < min) return left;
      if (PRECEDENCE[precedence] === COMPARISONS) {
        if (compared) fail(op, "COMPARISON", "Comparisons cannot be chained.");
        compared = true;
      }
      take();
      const right = expression(precedence + 1, level + 1);
      height = 1 + Math.max(height, heights.get(right));
      if (height + level - 1 > MAX_LEVELS) fail(op, "LIMIT", `Use at most ${MAX_LEVELS} expression levels.`);
      left = { kind: "binary", op: op.text, left, right, start, end: right.end };
      record(left, height, op);
    }
  }

  const indent = () => peek().start - source.lastIndexOf("\n", peek().start - 1) - 1;
  function suite(depth) {
    if (peek().text !== ":") {
      const at = code[pos - 1].end;
      fail({ start: at, end: at }, "MISSING_COLON", "Expected ':' after the condition.");
    }
    take();
    endLine();
    if (depth === MAX_BLOCKS) fail(peek(), "LIMIT", `Nest at most ${MAX_BLOCKS} blocks.`);
    if (peek().kind === "eof" || indent() !== (depth + 1) * 4) {
      fail(peek(), "INDENT", "Indent this line by four spaces.");
    }
    return block(depth + 1);
  }
  function block(depth) {
    const body = [];
    while (peek().kind !== "eof" && indent() >= depth * 4) {
      if (indent() !== depth * 4) fail(peek(), "INDENT", "Unexpected indentation.");
      heights.clear();
      const token = take(), { start, text } = token;
      if (text === "while" || text === "if") {
        const test = expression(), statements = suite(depth);
        const node = { kind: text, test, body: statements, start, end: statements.at(-1).end };
        if (text === "if" && peek().text === "else" && indent() === depth * 4) {
          take();
          node.else = suite(depth);
          node.end = node.else.at(-1).end;
        }
        body.push(node);
      } else if (Object.hasOwn(COMMANDS, text)) {
        body.push(call(token, COMMANDS[text], 1));
        endLine();
      } else {
        const name = variable(token);
        if (trigger && name.startsWith("event_")) fail(token, "READ_ONLY", `${name} is read-only.`);
        expect("=");
        const value = expression();
        body.push({ kind: "assign", name, value, start, end: endLine() });
      }
    }
    return body;
  }
  return { kind: "program", source, tokens, body: block(0), start: 0, end: source.length };
}
