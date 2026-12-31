import { parseTownByte } from "./parser.js";
import { createScreen } from "./screen.js";
import { checkpoint, openCheckpoint } from "../checkpoint.js";
import { fail } from "../util.js";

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

/** Compile once. A trigger has no console, continuation or state between events. */
export function compileTrigger(source, inputs, outputs, revision = null) {
  const program = parseTownByte(source, revision, true);
  const referenced = new Set();
  function check(node, defined) {
    if (node.kind === "read" && !defined.has(node.name))
      throw new SyntaxError(`${revision}: ${node.name} is not an event input or assigned on every path.`);
    if (node.kind === "read" && inputs.includes(node.name)) referenced.add(node.name);
    if (node.left) { check(node.left, defined); check(node.right, defined); }
    if (node.operand) check(node.operand, defined);
  }
  function validate(body, defined) {
    for (const node of body) {
      if (node.test) {
        check(node.test, defined);
        const yes = validate(node.body, new Set(defined));
        if (node.else) {
          const no = validate(node.else, new Set(defined));
          for (const name of yes) if (no.has(name)) defined.add(name);
        }
      } else {
        check(node.value, defined);
        defined.add(node.name);
      }
    }
    return defined;
  }
  const defined = validate(program.body, new Set(inputs));
  for (const name of outputs) if (!defined.has(name))
    throw new SyntaxError(`${revision}: set ${name} on every path.`);
  const { trigger } = runner(program, revision, null);
  const execute = event => trigger(event, outputs);
  execute.inputs = referenced;
  execute.trace = event => {
    const reads = new Set(), values = trigger(event, outputs, reads);
    return { values, reads: [...reads] };
  };
  return execute;
}

/** One run of a pinned main.tb. The worker owns the clock and copies published frames for delivery. */
export function createMachine(source, revision = null, saved = null) {
  return runner(parseTownByte(source, revision), revision, createScreen(), saved).game;
}

function runner(program, revision, screen, saved = null) {
  const start = link(program.body), variables = new Map();
  let pc = start, frame = 0, work = 0, error = null, inputs, inputReads;
  let down = 0, edges = 0, held = 0, pressed = 0;

  function fault({ start, end, name }, code, message) {
    const prefix = program.source.slice(0, start);
    throw Object.assign(new RangeError(message), { revision, file: screen ? "main.tb" : "playbook.tb", phase: "runtime", code, start, end,
      line: prefix.split("\n").length, column: start - prefix.lastIndexOf("\n"),
      ...(code === "UNSET" && { variable: name }) });
  }
  function evaluate(node) {
    if (node.kind === "literal") return node.value;
    if (node.kind === "read") {
      if (!screen && node.name.startsWith("event_")) {
        inputReads?.add(node.name);
        const n = inputs[node.name];
        if (typeof n !== "number") fault(node, "INPUT", `Expected a number for ${node.name}.`);
        return n;
      }
      if (!variables.has(node.name)) fault(node, "UNSET", `Set ${node.name} before reading it.`);
      return variables.get(node.name);
    }
    if (node.kind === "call") {
      const button = evaluate(node.args[0]);
      if (!Number.isInteger(button) || button < 0 || button > 5) fault(node.args[0], "BUTTON", "Use a button from 0 to 5.");
      return ((node.name === "held" ? held : pressed) >> button) & 1;
    }
    if (node.kind === "unary") return -evaluate(node.operand);
    const a = evaluate(node.left);
    if (node.op === "and") return Number(!!a && !!evaluate(node.right));
    if (node.op === "or") return Number(!!a || !!evaluate(node.right));
    const b = evaluate(node.right);
    switch (node.op) {
      case "+": return a + b;
      case "-": return a - b;
      case "*": return a * b;
      case "/": return a / b;
      case "%": return a % b;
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
    if (!Number.isInteger(color) || color < 0 || color > 15) fault(node.args.at(-1), "COLOR", "Use a palette index from 0 to 15.");
    function coordinate(i) {
      if (!Number.isFinite(args[i])) fault(node.args[i], "COORDINATE", "Use a finite pixel coordinate.");
      return Math.trunc(args[i]);
    }
    if (node.name === "clear") screen.clear(color);
    else if (node.name === "number") screen.number(args[0], coordinate(1), coordinate(2), color);
    else {
      for (const i of [2, 3]) {
        if (!Number.isFinite(args[i]) || args[i] < 0) fault(node.args[i], "SIZE", "Use a finite, nonnegative rectangle size.");
      }
      screen.rect(coordinate(0), coordinate(1), Math.trunc(args[2]), Math.trunc(args[3]), color);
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
        if (++work === 2048 && pc) {
          if (!screen) fault(node, "LIMIT", "TownByte trigger exceeded 2048 statements.");
          fault(node, "NO_FLIP", "Game did not reach flip().");
        }
      }
    } catch (err) {
      if (err.phase !== "runtime") throw err;
      error = err;
    }
  }
  function trigger(event, outputs, reads = null) {
    variables.clear();
    inputs = event;
    inputReads = reads;
    pc = start; work = 0; error = null;
    run(2048);
    inputs = null;
    inputReads = null;
    if (error) throw error;
    return outputs.map(name => variables.get(name));
  }
  if (!screen) return { trigger };
  const config = { source: program.source, revision };
  if (saved !== null) {
    const cut = openCheckpoint(saved, "townbyte/1", config, ["machine", "front", "back"]);
    const { machine, front, back } = cut.domains;
    const instructions = new Set(start ? [start] : []);
    for (const op of instructions) {
      if (op.yes) instructions.add(op.yes);
      if (op.next) instructions.add(op.next);
    }
    pc = machine.pc === null ? null : [...instructions].find(op => op.node.start === machine.pc);
    if (pc === undefined || !Number.isInteger(machine.work) || machine.work < 0 || machine.work > 2048 ||
        ![front, back].every(bytes => Array.isArray(bytes) && bytes.length === screen.front.length &&
          bytes.every(n => Number.isInteger(n) && n >= 0 && n <= 255))) fail("Invalid TownByte checkpoint");
    frame = cut.clock.position;
    ({ work, down, edges, held, pressed } = machine);
    for (const [name, value] of machine.variables) variables.set(name, value);
    screen.front.set(front); screen.back.set(back);
  }
  return { game: {
    checkpoint() {
      if (error) fail("Cannot continue a faulted TownByte program");
      return checkpoint("townbyte/1", config, { unit: "frame", position: frame }, {
        machine: { pc: pc?.node.start ?? null, variables: [...variables], work, down, edges, held, pressed },
        front: [...screen.front], back: [...screen.back],
      });
    },
    tick: () => run(128), step: () => run(1),
    input(mask) { edges |= mask & ~down; down = mask; },
    release() { down = edges = 0; },
    inspect: () => ({ line: pc ? program.source.slice(0, pc.node.start).split("\n").length : null,
      variables: Object.fromEntries(variables) }),
    pixels: screen.front,
    get frame() { return frame; },
    get error() { return error; },
    get finished() { return !pc && !error; },
  } };
}
