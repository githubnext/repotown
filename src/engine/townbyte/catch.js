// Authored issue data, separate from NPC scheduling and the player's issue text.
const read = name => ({ kind: "read", name });
const set = (name, value) => ({ kind: "assign", name, value });
const op = (left, operator, right) => ({ kind: "binary", op: operator, left, right });
const call = (name, ...args) => ({ kind: "call", name, args });
const when = (test, ...body) => ({ kind: "if", test, body });
const loop = { kind: "while", test: 1 };
const init = (...before) => ({ match: loop, before });
const update = (...before) => ({ within: loop, match: call("clear", 15), before });
const draw = (...before) => ({ within: loop, match: call("flip"), before });
const rule = (id, ...edits) => ({ version: 1, id, edits });
const x = read("x"), dx = read("dx"), y = read("y"), streak = read("streak");
const left = op(call("held", 0), "and", op(x, ">=", 2));
const arrival = { kind: "if", test: op(y, "==", 105) };
const hit = op(op(dx, "<", op(x, "+", 8)), "and", op(op(dx, "+", 4), ">", x));
const increment = set("streak", op(streak, "+", 1));
const playing = op(streak, "<", 3);

export const catchStarter = "while 1:\n    clear(15)\n    flip()\n";
export const catchIssues = [
  [rule("G1", init(set("x", 76)), draw(call("rect", x, 108, 8, 4, 7)))],
  [rule("G2", update(when(left, set("x", op(x, "-", 2))),
    when(op(call("held", 1), "and", op(x, "<=", 150)), set("x", op(x, "+", 2)))))],
  [rule("G3", init(set("dx", 78), set("y", 0)), draw(call("rect", dx, y, 4, 4, 3)))],
  [rule("G4", update(set("y", op(y, "+", 1)), when(arrival.test,
    set("y", 0), set("dx", op(dx, "+", 52)), when(op(dx, ">", 130), set("dx", 26)))))],
  [rule("G5", init(set("streak", 0)), { within: arrival, match: set("y", 0),
    before: [{ ...when(hit, when(playing, increment)), else: [set("streak", 0)] }] },
  draw(when(op(streak, ">", 0), call("rect", 2, 2, op(streak, "*", 12), 3, 5))))],
  [
    rule("G6.1", { match: { kind: "if", test: hit }, replace: { body: [increment] } }),
    rule("G6.2", { match: { kind: "if", test: left }, wrap: { test: playing, through: arrival } }),
    rule("G6.3", { match: { kind: "if", test: playing }, wrap: { test: call("pressed", 4),
      then: [set("x", 76), set("dx", 78), set("y", 0), set("streak", 0)] } },
    draw(when(op(streak, "==", 3), call("rect", 72, 50, 16, 16, 5), call("number", streak, 78, 54, 15)))),
  ],
].map((rules, i) => ({ id: `G${i + 1}`, predecessor: i ? `G${i}` : "starter", rules }));
