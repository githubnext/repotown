import { parseTownByte } from "./parser.js";
import { createScreen } from "./screen.js";

// Link statement successors once. A loop always jumps back to its charged test.
function link(body, next = null) {
  for (let i = body.length - 1; i >= 0; i--) {
    const node = body[i], instruction = { node, next, yes: null };
    if (node.kind === "while") instruction.yes = link(node.body, instruction);
    if (node.kind === "if") {
      instruction.yes = link(node.body, next);
      if (node.else) instruction.next = link(node.else, next);
    }
    next = instruction;
  }
  return next;
}

/** One run of a pinned main.tb. The worker owns the clock and copies published frames for delivery. */
export function createMachine(source, revision = null) {
  const program = parseTownByte(source, revision), screen = createScreen(), variables = new Map();
  let pc = link(program.body), frame = 0, work = 0, error = null;
  let down = 0, edges = 0, held = 0, pressed = 0;

  function fault({ start, end }, code, message) {
    const prefix = program.source.slice(0, start);
    throw Object.assign(new RangeError(message), { revision, file: "main.tb", phase: "runtime", code, start, end,
      line: prefix.split("\n").length, column: start - prefix.lastIndexOf("\n") });
  }
  function integer(node, value) {
    if (value < -2147483648 || value > 2147483647) fault(node, "OVERFLOW", "Result exceeds the signed 32-bit integer range.");
    return value || 0;
  }
  function evaluate(node) {
    if (node.kind === "literal") return node.value;
    if (node.kind === "read") {
      if (!variables.has(node.name)) fault(node, "UNSET", `Set ${node.name} before reading it.`);
      return variables.get(node.name);
    }
    if (node.kind === "call") {
      const button = evaluate(node.args[0]);
      if (button < 0 || button > 5) fault(node.args[0], "BUTTON", "Use a button from 0 to 5.");
      return ((node.name === "held" ? held : pressed) >> button) & 1;
    }
    if (node.kind === "unary") return integer(node, -evaluate(node.operand));
    const a = evaluate(node.left);
    if (node.op === "and") return Number(!!a && !!evaluate(node.right));
    if (node.op === "or") return Number(!!a || !!evaluate(node.right));
    const b = evaluate(node.right);
    switch (node.op) {
      case "+": return integer(node, a + b);
      case "-": return integer(node, a - b);
      case "*": return integer(node, a * b);
      case "==": return Number(a === b);
      case "!=": return Number(a !== b);
      case "<": return Number(a < b);
      case ">": return Number(a > b);
      case "<=": return Number(a <= b);
      case ">=": return Number(a >= b);
      default: throw new Error(`Unknown TownByte operator ${node.op}`);
    }
  }
  function draw(node) {
    const args = node.args.map(evaluate), color = args.at(-1);
    if (color < 0 || color > 15) fault(node.args.at(-1), "COLOR", "Use a palette index from 0 to 15.");
    if (node.name === "clear") screen.clear(color);
    else if (node.name === "number") screen.number(args[0], args[1], args[2], color);
    else {
      for (const i of [2, 3]) if (args[i] < 0) fault(node.args[i], "SIZE", "Use a nonnegative rectangle size.");
      screen.rect(args[0], args[1], args[2], args[3], color);
    }
  }
  function run(limit) {
    if (!pc || error) return;
    if (!work) { held = down; pressed = edges; edges = 0; }
    try {
      for (let i = 0; i < limit && pc; i++) {
        const { node, yes, next } = pc;
        if (node.test) pc = evaluate(node.test) ? yes : next;
        else {
          if (node.kind === "assign") variables.set(node.name, evaluate(node.value));
          else if (node.name === "flip") {
            screen.flip();
            frame++; work = 0; pc = next;
            return;
          } else draw(node);
          pc = next;
        }
        if (++work === 2048 && pc) fault(node, "NO_FLIP", "Game did not reach flip().");
      }
    } catch (err) {
      if (err.phase !== "runtime") throw err;
      error = err;
    }
  }
  return {
    tick: () => run(128), step: () => run(1),
    input(mask) { edges |= mask & ~down; down = mask; },
    release() { down = edges = 0; },
    inspect: () => ({ line: pc ? program.source.slice(0, pc.node.start).split("\n").length : null,
      variables: Object.fromEntries(variables) }),
    pixels: screen.front,
    get frame() { return frame; },
    get error() { return error; },
    get finished() { return !pc && !error; },
  };
}
