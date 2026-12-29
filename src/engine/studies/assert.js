// Trial invariants run in both hosts. Snapshot comparisons use only plain data.
function check(condition, message = "Study invariant failed") {
  if (!condition) throw new Error(message);
}

function same(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && same(a[key], b[key]));
}

export default globalThis.process?.versions?.node
  ? (await import("node:assert/strict")).default
  : Object.assign(check, {
    equal: (a, b, message = `Expected ${b}, got ${a}`) => check(Object.is(a, b), message),
    deepEqual: (a, b, message = "Study snapshots differ") => check(same(a, b), message),
  });
