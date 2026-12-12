import assert from "node:assert/strict";
import { test } from "node:test";
import { createLevels, levels } from "../public/levels.js";

test("levels unlock only after their prerequisites and restore partial progress by id", () => {
  const saved = new Map();
  const host = { localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) } };
  const first = levels[0];
  const definitions = [
    first,
    { ...first, id: "two", requires: [first.id], metric: { ...first.metric, target: 2 } },
    { ...first, id: "three", requires: [first.id, "two"] },
  ];
  const [one, two, three] = createLevels(definitions, host);
  assert.equal(two.blockedBy, one);
  two.record("issuesCreated");
  one.record("issuesEdited");
  assert.equal(one.complete, false);
  one.record("issuesCreated");
  assert.equal(two.blockedBy, undefined);
  assert.equal(two.count, 0);
  two.record("issuesCreated");
  assert.equal(three.blockedBy, two);

  const [a, b, c] = createLevels(definitions, host);
  assert.equal(a.complete, true);
  assert.equal(b.count, 1);
  assert.equal(c.blockedBy, b);
  b.record("issuesCreated");
  b.record("issuesCreated");
  assert.equal(b.count, 2);
  assert.equal(c.blockedBy, undefined);
  assert.equal(c.count, 0);
});

test("misconfigured levels cannot silently share progress or lock themselves", () => {
  const first = levels[0];
  const host = { localStorage: { getItem: () => null, setItem() {} } };
  assert.throws(() => createLevels([first, first], host), /duplicate level/);
  assert.throws(() => createLevels([{ ...first, requires: [first.id] }], host), /earlier level/);
  assert.throws(() => createLevels([{ ...first, metric: { ...first.metric, target: 0 } }], host), /Invalid target/);
});
