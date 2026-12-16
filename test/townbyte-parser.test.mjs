import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseTownByte } from "../src/engine/townbyte/parser.js";

const spec = readFileSync(new URL("../skills/repotown/references/townbyte-spec.md", import.meta.url), "utf8");
function listing(heading) {
  const section = spec.split(heading)[1];
  return section.split("```text\n")[1].split("```")[0];
}

test("both complete games parse with the reset, play and drawing branches intact", () => {
  for (const [title, lastVariable, draw] of [
    ["Three in a Row", "streak", ["clear", "rect", "rect", "if", "if", "flip"]],
    ["Beacon Chase", "score", ["clear", "number", "rect", "rect", "flip"]],
  ]) {
    const source = listing(`### ${title}\n`);
    const { body } = parseTownByte(source);
    assert.equal(body.at(-2).name, lastVariable);
    const loop = body.at(-1);
    assert.equal(loop.kind, "while");
    assert.equal(loop.test.value, 1);
    const [reset, ...drawing] = loop.body;
    assert.equal(reset.kind, "if");
    assert.equal(reset.test.name, "pressed");
    assert.equal(reset.test.args[0].value, 4);
    assert.equal(reset.body.at(-1).name, lastVariable);
    assert.ok(reset.else.some(node => node.kind === "if"));
    assert.deepEqual(drawing.map(node => node.name ?? node.kind), draw);
    assert.equal(source.slice(loop.start, loop.end), source.slice(source.indexOf("while")).trimEnd());
  }
});

test("source and token spans preserve trivia, UTF-16 offsets, button spelling and final newline", () => {
  const text = "# 🚦 speed = 3\r\n\r  # skip\r\nspeed = 1  # pixels per frame\rx = held(LEFT)   ";
  for (const ending of ["", "\r\n"]) {
    const { source, tokens, body, end } = parseTownByte(text + ending);
    assert.equal(source, "# 🚦 speed = 3\n\n  # skip\nspeed = 1  # pixels per frame\nx = held(LEFT)   " + (ending ? "\n" : ""));
    assert.equal(end, source.length);
    assert.equal(tokens.map(t => t.text).join(""), source);
    for (const token of tokens) assert.equal(source.slice(token.start, token.end), token.text);
    assert.deepEqual(tokens.filter(t => t.kind === "comment").map(t => t.text),
      ["# 🚦 speed = 3", "# skip", "# pixels per frame"]);
    assert.equal(body.length, 2);
    const [speed, x] = body;
    const start = source.indexOf("1");
    assert.deepEqual(speed.value, { kind: "literal", value: 1, start, end: start + 1 });
    assert.equal(source.slice(speed.start, speed.end), "speed = 1");
    const button = x.value.args[0];
    assert.equal(source.slice(button.start, button.end), "LEFT");
    assert.equal(button.value, 0);
  }
  assert.deepEqual(parseTownByte("").body, []);
  assert.deepEqual(parseTownByte("   # 'string' [1] ;\n  \n").body, []);
});

test("precedence, left association and grouping are structural, not evaluated", () => {
  const { source, body } = parseTownByte("n = 1 or missing and 2 < 8 - 3 - -4 * (a + b)");
  const or = body[0].value, and = or.right, comparison = and.right, sum = comparison.right;
  assert.equal(or.op, "or");
  assert.equal(and.op, "and");
  assert.equal(and.left.name, "missing");
  assert.equal(comparison.op, "<");
  assert.equal(sum.op, "-");
  assert.equal(sum.left.op, "-");
  assert.equal(sum.left.right.value, 3);
  assert.equal(sum.right.op, "*");
  assert.equal(sum.right.left.kind, "unary");
  assert.equal(sum.right.left.operand.value, 4);
  const group = sum.right.right;
  assert.equal(group.op, "+");
  assert.equal(source.slice(group.start, group.end), "(a + b)");
  assert.equal(source.slice(group.left.start, group.left.end), "a");
  assert.equal(parseTownByte("x = (a == b) != (c >= d)").body[0].value.op, "!=");
});

test("decimal and exponent literals retain their spelling and spans", () => {
  const literals = [".5", "1.", "0.125", "1e3", "2.5E-7", "1e+21", "9007199254740993"];
  const { source, tokens, body } = parseTownByte(literals.map(n => `x = ${n}`).join("\n"));
  assert.deepEqual(tokens.filter(t => t.kind === "number").map(t => t.text), literals);
  assert.deepEqual(body.map(({ value }) => source.slice(value.start, value.end)), literals);
  assert.deepEqual(body.map(({ value }) => value.value), literals.map(Number));
});

test("buttons are numeric literals; variable reads and computed ranges are runtime concerns", () => {
  const { body } = parseTownByte("rect(LEFT, RIGHT, UP, DOWN, A)\nclear(B)\nclear(16)\n_x2 = pressed(missing + 2147483647)");
  const buttons = [...body[0].args, ...body[1].args];
  assert.deepEqual(buttons.map(node => node.value), [0, 1, 2, 3, 4, 5]);
  assert.ok(buttons.every(node => node.kind === "literal"));
  assert.equal(body[2].args[0].value, 16);
  assert.equal(body[3].value.args[0].right.value, 2147483647);
  assert.equal(parseTownByte("__proto__ = constructor").body[0].value.name, "constructor");
});

test("first error uses normalized offsets, one-based positions and the failing revision", () => {
  assert.throws(() => parseTownByte("while 1  # missing\r\n\tbad!", "r17"), {
    name: "SyntaxError", revision: "r17", file: "main.tb", phase: "syntax",
    code: "MISSING_COLON", start: 7, end: 7, line: 1, column: 8, message: "Expected ':' after the condition.",
  });
  assert.throws(() => parseTownByte("while 1:\r\n  flip()"), {
    code: "INDENT", start: 11, end: 15, line: 2, column: 3, message: "Indent this line by four spaces.",
  });
  assert.throws(() => parseTownByte("while 1:\n    if held(A):\n        # Update the paddle\n    flip()"),
    { code: "INDENT", line: 4, column: 5 });
  assert.throws(() => parseTownByte("# 🚦\t"), { code: "INDENT", line: 1, column: 5 });
});

test("rejects unsupported syntax, reserved names, malformed blocks and invalid calls", () => {
  for (const source of [
    "x = '1'", 'x = "1"', "x = True", "False = 0", "def f():\n    flip()", "return 1", "x = [1]", "x = a[0]",
    "x = .", "x = 1e", "x = 01", "x = 01.2", "x = 1.2.3", "x = 1e- ", "x = +1",
    "if = 0", "or = 2", "LEFT = 3", "held = 1", "flip = 2", "x = clear", "x = flip()", "held(A)", "é = 1",
    "foo()", "x = foo(1)", "x = 1 < 2 == 3", "x = (1", "x = 1; y = 2", "x = 1 \\\n + 2", "x =",
    "    flip()", "if 1:\n# empty", "if 1: flip()", "if 1:\n        flip()", "if 1:\n    x = 1\n  flip()",
    "else:\n    x = 0", "while 1:\n    flip()\nelse:\n    flip()", "if 1:\n    flip()\nelse:", "flip(,)",
  ]) assert.throws(() => parseTownByte(source), SyntaxError, source);
  for (const call of ["flip(0)", "clear()", "rect(1,2,3,4)", "number(1,2,3,4,5)", "x = held()", "x = pressed(A,B)"]) {
    assert.throws(() => parseTownByte(`if 0:\n    ${call}`), { code: "ARITY", line: 2 }, call);
  }
});

test("source, block, expression and distinct-name limits accept the boundary and reject the next unit", () => {
  const nested = n => Array.from({ length: n }, (_, i) => "    ".repeat(i) + "if 1:\n").join("") + "    ".repeat(n) + "flip()";
  const sum = n => Array(n).fill("1").join("+");
  const names = Array.from({ length: 128 }, (_, i) => `v${i}=0\n`).join("");
  const comment = "#".repeat(3997) + "🚦\r\n";
  for (const [valid, invalid] of [
    [comment, comment + "x"],
    [nested(16), nested(17)],
    ["x=" + "-".repeat(31) + "1", "x=" + "-".repeat(32) + "1"],
    ["x=" + sum(32), "x=" + sum(33)],
    ["x=" + "(".repeat(31) + "1" + ")".repeat(31), "x=" + "(".repeat(1999)],
    [`number(${sum(16)},${sum(16)},0,0)\nx=1`, `number(${sum(16)},${sum(16)},0,-1)`],
    [names + "v0=v127", names + "v0=other"],
  ]) {
    parseTownByte(valid);
    assert.throws(() => parseTownByte(invalid), { code: "LIMIT" });
  }
});
