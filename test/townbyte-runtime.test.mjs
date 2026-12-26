import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createTownByteHost } from "../src/engine/townbyte/host.js";
import { compileTrigger, createMachine } from "../src/engine/townbyte/runtime.js";

const draft = readFileSync(new URL("../skills/repotown/references/townbyte-spec.md", import.meta.url), "utf8");
const [paddle, catches, chase] = [...draft.matchAll(/```text\n([\s\S]*?)```/g)].map(m => m[1]);

test("triggers finish at EOF, reset after faults and never expose the game console", () => {
  const compile = source => compileTrigger(source, ["event_count"], ["offer"], "test");
  const run = compile("offer = event_count\nwhile offer < 130:\n    offer = offer + 1");
  assert.deepEqual(run({ event_count: 1 }), [130]);
  assert.throws(() => run({ event_count: -3000 }), { code: "LIMIT", file: "playbook.tb" });
  assert.deepEqual(run({ event_count: 150 }), [150]);
  assert.deepEqual(run({ event_count: 1.5 }), [130.5]);
  assert.deepEqual(compile("offer = event_count / 2")({ event_count: 4294967297 }), [2147483648.5]);
  assert.throws(() => run({ event_count: "1.5" }), { code: "INPUT" });
  for (const stmt of ["flip()", "clear(0)", "rect(0, 0, 1, 1, 1)", "number(1, 2, 3, 4)",
    "offer = held(0)", "offer = pressed(1)", "offer = A"])
    assert.throws(() => compile(`offer = 1\nif 0:\n    ${stmt}`), { code: "CONSOLE" });
  assert.throws(() => compile("event_count = 1\noffer = event_count"), { code: "READ_ONLY" });
  assert.throws(() => compile("if event_count:\n    offer = 1"), /set offer/);
  assert.throws(() => compile("offer = event_unknown"), /event_unknown/);
});

test("trigger traces contain only inputs actually read, including short-circuit branches", () => {
  const run = compileTrigger("offer = event_available and event_answer\npriority = event_priority",
    ["event_available", "event_answer", "event_priority"], ["offer", "priority"], "test");
  assert.deepEqual(run.trace({ event_available: 0, event_answer: 1, event_priority: 7 }), {
    values: [0, 7], reads: ["event_available", "event_priority"],
  });
  assert.deepEqual(run.trace({ event_available: 1, event_answer: 1, event_priority: 7 }), {
    values: [1, 7], reads: ["event_available", "event_answer", "event_priority"],
  });
  assert.deepEqual(run({ event_available: 0, event_answer: 1, event_priority: 7 }), [0, 7]);
});

test("a stalled viewer catches up to the latest complete picture without retransmitting identical frames", () => {
  const host = createTownByteHost(), frames = [];
  const port = { postMessage(data, transfer) { frames.push(structuredClone(data, { transfer })); } };
  const ack = () => port.onmessage({ data: { type: "ack", seq: frames.at(-1).seq } });
  host.subscribe({ repo: "town/byte", revision: "r1", source: "clear(7)\nflip()\nclear(3)\nflip()\nwhile 1:\n    flip()" }, port);
  host.tick(); host.tick();
  assert.equal(frames.length, 1);
  ack();
  assert.equal(frames.length, 2);
  assert.equal(frames[1].frame, 2);
  assert.equal(frames[1].pixels[0], 0x33);
  ack();
  host.tick();
  assert.equal(frames.length, 2);
  port.onmessage({ data: { type: "pause", generation: frames[1].generation, seq: 1 } });
  assert.equal(frames[2].state, "Paused");
  assert.equal(frames[2].pixels, null);
  ack();
  port.onmessage({ data: { type: "resume", generation: frames[2].generation, seq: 1 } });
  port.onmessage({ data: { type: "restart", generation: frames[2].generation - 1, seq: 2 } });
  assert.equal(frames.length, 3);
  port.onmessage({ data: { type: "resume", generation: frames[2].generation, seq: 2 } });
  assert.equal(frames[3].state, "Playing");
});

test("TownByte stepping and playing latch input and publish only on flip", () => {
  const a = createMachine(paddle), b = createMachine(paddle);
  a.input(2); b.input(2); b.tick();
  a.step(); a.input(0);
  for (let i = 1; i < 8; i++) a.step();
  assert.equal(a.inspect().variables.x, 77);
  assert.ok(a.pixels.every(x => x === 255));
  a.step();
  assert.deepEqual(a.inspect(), b.inspect());
  assert.equal(a.inspect().line, 3);
  assert.deepEqual(a.pixels, b.pixels);
  assert.equal(a.pixels[108 * 80 + 38], 0xf7);
  a.tick();
  assert.equal(a.inspect().variables.x, 77);
});

test("TownByte game listings: catch three drops, replay, sprint and catch a beacon", () => {
  const game = createMachine(catches);
  for (let f = 1; f <= 315; f++) {
    game.input(f >= 106 && f <= 131 ? 2 : f >= 211 && f <= 262 ? 1 : 0);
    game.tick();
    assert.equal(game.frame, f);
    assert.equal(game.inspect().variables.streak, Math.floor(f / 105));
  }
  assert.equal(game.pixels[50 * 80 + 36], 0x55);
  game.input(16); game.input(0); game.tick();
  assert.deepEqual(game.inspect().variables, { x: 76, dx: 78, y: 0, streak: 0 });
  const beacon = createMachine(chase);
  beacon.input(34); beacon.tick(); beacon.tick();
  assert.deepEqual(beacon.inspect().variables, { x: 16, y: 8, tx: 136, ty: 108, score: 1, step: 4 });
  beacon.input(18); beacon.tick(); beacon.tick();
  assert.equal(beacon.inspect().variables.x, 10);
});

test("TownByte resumes bounded slices without resampling or exposing unfinished pixels", () => {
  const game = createMachine(`clear(2)
i = 0
while i < 80:
    i = i + 1
x = pressed(A) + pressed(A)
flip()
y = pressed(A)
flip()`);
  game.input(16); game.tick();
  assert.equal(game.frame, 0);
  assert.equal(game.pixels[0], 255);
  game.tick();
  assert.equal(game.pixels[0], 0x22);
  assert.equal(game.inspect().variables.x, 2);
  game.tick();
  assert.equal(game.inspect().variables.y, 0);
  assert.ok(game.finished);
  const spin = createMachine("while 1:\n    x = 1");
  for (let i = 0; i < 15; i++) spin.tick();
  assert.equal(spin.error, null);
  spin.tick();
  assert.equal(spin.error.code, "NO_FLIP");
  assert.equal(spin.error.line, 2);
});

test("TownByte uses JavaScript numbers, including rounding, signed zero and non-finite results", () => {
  const game = createMachine(`sum = .1 + 0.2
large = 65536 * 65536
rounded = 9007199254740992 + 1
fraction = 1 + 5 / 2 * 3
remainder = -5.5 % 2
zero = -0
negative = 1 / zero
positive = 1e308 * 2
nan = 0 / 0
equal = nan == nan
different = nan != nan
skip = nan and missing
if nan:
    bad = missing
flip()`);
  game.tick();
  assert.equal(game.error, null);
  assert.deepEqual(game.inspect().variables, {
    sum: 0.1 + 0.2, large: 4294967296, rounded: 9007199254740992, fraction: 8.5, remainder: -1.5,
    zero: -0, negative: -Infinity, positive: Infinity, nan: NaN, equal: 0, different: 1, skip: 0,
  });
});

test("TownByte short circuits and reports located runtime failures", () => {
  const game = createMachine("x = -2147483647 - 1\ny = 0 and missing\nz = -2 or missing\nn = (2 and 3) + (x < 1) * 3\nflip()");
  game.tick();
  assert.deepEqual(game.inspect().variables, { x: -2147483648, y: 0, z: 1, n: 4 });
  for (const [line, code, column] of [
    ["clear(16)", "COLOR", 7], ["clear(.5)", "COLOR", 7], ["clear(0/0)", "COLOR", 7], ["x = missing + 1", "UNSET", 5],
    ["x = held(.5)", "BUTTON", 10], ["x = held(0/0)", "BUTTON", 10], ["rect(1/0,0,1,1,1)", "COORDINATE", 6],
    ["rect(0, 0, -.5, 1, 1)", "SIZE", 12], ["rect(0, 0, 1/0, 1, 1)", "SIZE", 12],
    ["x = held(6)", "BUTTON", 10], ["rect(0, 0, -1, 1, 1)", "SIZE", 12],
  ]) {
    const broken = createMachine(`clear(7)\nflip()\nclear(5)\n${line}\nflip()`, "r1");
    broken.tick(); broken.tick(); broken.tick();
    const e = broken.error;
    assert.deepEqual([e.revision, e.phase, e.line, e.column, e.code], ["r1", "runtime", 4, column, code]);
    assert.equal(broken.pixels[0], 0x77);
  }
});

test("fractional movement accumulates between frames and only drawing truncates to pixels", () => {
  const game = createMachine(`x = 0
while 1:
    x = x + .5
    clear(0)
    rect(x, 0.75, 1.9, 1.5, 7)
    number(1.5, .5, 2.75, 9)
    number(1e21, 0, 10, 1)
    number(0/0, 0, 20, 2)
    number(-1/0, 0, 30, 3)
    flip()`);
  game.tick();
  assert.equal(game.inspect().variables.x, .5);
  assert.equal(game.pixels[0], 0x70);
  assert.equal(game.pixels[80], 0);
  assert.equal(game.pixels[8 * 80 + 3], 0x09);
  assert.equal(game.pixels[13 * 80 + 7], 0x11);
  assert.equal(game.pixels[20 * 80], 0x20);
  assert.equal(game.pixels[33 * 80], 0x33);
  game.tick();
  assert.equal(game.pixels[0], 0x07);
});

test("TownByte clips packed pixels, preserves transparent drawing and renders signed scores", () => {
  const game = createMachine(`clear(0)
rect(-2, -1, 5, 2, 7)
rect(1, 0, 1, 1, 3)
rect(0, 0, 10, 10, 0)
rect(159, 119, 2147483647, 2147483647, 5)
number(-1, 0, 1, 9)
flip()
rect(2, 0, 2, 1, 4)
flip()`);
  game.tick();
  assert.equal(game.pixels.length, 9600);
  assert.deepEqual([...game.pixels.slice(0, 3)], [0x73, 0x70, 0]);
  assert.equal(game.pixels.at(-1), 5);
  assert.equal(game.pixels[4 * 80], 0x99);
  assert.equal(game.pixels[80 + 4], 0x90);
  game.tick();
  assert.deepEqual([...game.pixels.slice(0, 2)], [0x73, 0x44]);
});
