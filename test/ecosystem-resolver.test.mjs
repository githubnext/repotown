import assert from "node:assert/strict";
import { test } from "node:test";
import {
  compareVersions, resolveDependencies, satisfies, validateRange, validateVersion,
} from "../src/engine/ecosystem/resolver.js";

const dep = (name, range = "*", kind = "runtime") => ({ name, range, kind });
const release = (version, ...dependencies) => ({ version, dependencies });
const registry = packages => new Map(Object.entries(packages).map(([name, versions]) => [name, { name, versions }]));

test("SemVer precedence compares numeric and prerelease identifiers without rounding or build metadata", () => {
  const versions = [
    "0.10.0", "1.0.0-alpha", "1.0.0-alpha.1", "1.0.0-alpha.beta", "1.0.0-beta.2", "1.0.0-beta.10",
    "1.0.0-beta.9007199254740992", "1.0.0-beta.9007199254740993", "1.0.0-rc.1", "1.0.0", "1.0.1",
  ];
  assert.deepEqual([...versions].reverse().sort(compareVersions), versions);
  assert.equal(compareVersions("1.0.0+build.01", "1.0.0+build.2"), 0);
});

test("npm ranges support alternatives, intersections, partials, zero-major carets and prerelease opt-in", () => {
  for (const [range, yes, no] of [
    ["~1.2.3", "1.2.11", "1.3.0"], ["^0.0.3", "0.0.3", "0.0.4"], ["^0.1", "0.1.2", "0.2.0"],
    ["^0", "0.2.3", "1.0.0"], ["^2.3.0", "2.4.0", "3.0.0"], ["1.2.x", "1.2.12", "1.3.0"],
    [">= 1.2 < 2 || 3", "3.7.0", "2.0.0"], ["1.2 - 2.1", "2.1.5", "2.2.0"],
    ["=1.0.0", "1.0.0+build", "1.0.1"], [">1.2 <=2", "2.2.0", "1.2.4"],
    ["*", "1.0.0", "1.0.0-alpha"], [">=1.0.0-alpha <2", "1.0.0-rc.1", "1.1.0-alpha"],
    [">=1.0.0-alpha <1 || ^0.1", "0.1.0", "1.0.0-beta"],
    ["1.0.0-beta || >=1.0.0-alpha.1 <1.0.0-alpha.2", "1.0.0-beta", "1.0.0-rc"],
  ]) {
    assert.ok(satisfies(yes, range), `${yes} fits ${range}`);
    assert.ok(!satisfies(no, range), `${no} outside ${range}`);
  }
});

test("invalid input cannot silently become an unconstrained range or a package reference", () => {
  for (const version of ["1", "01.0.0", "0.0.0-01", "1.0.0+a..b", "1.0.0.", "9007199254740992.0.0", null])
    assert.throws(() => validateVersion(version), /version/);
  for (const range of ["", "1 ||", "x.1", "1..0", "1.x-beta", ">=1 <oops", "^", "file:path", "1".repeat(10000), {}])
    assert.throws(() => validateRange(range), /range/);
  for (const declaration of [dep("../a"), dep("@scope/"), dep("a", "*", "peer"), { ...dep("a"), requires: [0] }])
    assert.throws(() => resolveDependencies(new Map(), [declaration]), /Invalid/);
  assert.throws(() => resolveDependencies(registry({ a: [release("1.0.0"), release("1.0.0")] }), [dep("a")]), /Duplicate/);
});

test("independent parents can resolve different scoped versions and retain cycle edges once", () => {
  const packages = registry({
    a: [release("1.0.0", dep("@org/lib", "^1"))],
    b: [release("1.0.0", dep("@org/lib", "^2"))],
    "@org/lib": [release("2.0.0"), release("1.0.0", dep("a"))],
  });
  const declarations = [{ ...dep("a"), requires: ["read"] }, dep("b"), { ...dep("a"), requires: ["get", "read"] }];
  const { edges, conflicts } = resolveDependencies(packages, declarations);
  assert.deepEqual(conflicts, []);
  assert.deepEqual(edges[0], {
    from: null, name: "a", version: "1.0.0", kind: "runtime", depth: 1, requires: ["get", "read"], runtime: true,
  });
  assert.deepEqual(edges.slice(2).map(e => [e.from, e.name, e.version, e.depth]), [
    ["a@1.0.0", "@org/lib", "1.0.0", 2], ["b@1.0.0", "@org/lib", "2.0.0", 2], ["@org/lib@1.0.0", "a", "1.0.0", 3],
  ]);
  assert.deepEqual(resolveDependencies(packages, declarations, { lock: edges }), { edges, conflicts });
});

test("minimum depth is independent of a later runtime path, including through optional edges", () => {
  const packages = registry({
    root: [release("1.0.0", dep("shared", "*", "optional"), dep("tools", "*", "build"))],
    shared: [release("1.0.0", dep("leaf"))], leaf: [release("1.0.0", dep("shared"))],
    tools: [release("1.0.0", dep("leaf"))],
  });
  const { edges } = resolveDependencies(packages, [dep("shared", "*", "development"), dep("root")]);
  assert.deepEqual(edges.map(e => [e.name, e.depth, e.runtime]), [
    ["shared", 1, false], ["root", 1, true], ["leaf", 2, true], ["shared", 2, true],
    ["tools", 2, false], ["shared", 3, true], ["leaf", 3, false],
  ]);
});

test("channel selection, withdrawal and build ties are independent of publication order; only optional misses are skipped", () => {
  const versions = [
    release("1.0.0+a"), release("1.0.0+z"), { version: "3.0.0", withdrawn: true },
    { version: "2.0.0-beta.1", channel: "beta" }, release("2.1.0-pre"),
  ];
  const declarations = [dep("a"), { ...dep("a"), channel: "beta" }, dep("absent", "*", "optional"), dep("a", "^3")];
  const result = resolveDependencies(registry({ a: Object.freeze(versions) }), declarations);
  assert.deepEqual(result, resolveDependencies(registry({ a: [...versions].reverse() }), declarations));
  assert.deepEqual(result.edges.map(e => e.version), ["1.0.0+z", "2.0.0-beta.1"]);
  assert.equal(result.conflicts.length, 1);
  assert.match(result.conflicts[0], /a@\^3/);
});

test("lock pins are parent-specific; explicit updates, withdrawn pins and changed ranges reselect only affected dependencies", () => {
  const parents = [dep("a"), dep("b")];
  const a = [release("1.0.0", dep("lib", "^1"))], b = [release("1.0.0", dep("lib"))];
  const lib = [release("1.0.0"), release("2.0.0")];
  const lock = resolveDependencies(registry({ a, b, lib }), parents).edges;
  const packages = registry({ a: [...a, release("1.1.0")], b, lib: [...lib, release("1.1.0"), release("2.1.0")] });
  assert.deepEqual(resolveDependencies(packages, parents, { lock }).edges, lock);
  const updated = resolveDependencies(packages, parents, { lock, update: ["lib"] });
  assert.deepEqual(updated.edges.map(e => e.version), ["1.0.0", "1.0.0", "1.1.0", "2.1.0"]);
  const changed = registry({ a, b, lib: [{ version: "1.0.0", withdrawn: true }, release("1.1.0"), release("2.0.0")] });
  assert.deepEqual(resolveDependencies(changed, parents, { lock }).edges.map(e => e.version), ["1.0.0", "1.0.0", "1.1.0", "2.0.0"]);
  assert.equal(resolveDependencies(packages, [dep("a", "1.1")], { lock }).edges[0].version, "1.1.0");
  const separate = resolveDependencies(packages, [dep("lib", "1"), dep("lib", "2", "build")]).edges;
  const widened = resolveDependencies(packages, [dep("lib"), dep("lib", "*", "build")], { lock: separate });
  assert.deepEqual(widened.edges, separate);
});

test("resolution bounds declaration work, not just successful edges, and avoids recursively expanding hostile graphs", () => {
  const missing = Array(5).fill(dep("absent", "*", "optional"));
  missing.length = 1e9;
  const { conflicts } = resolveDependencies(new Map(), missing, { limit: 5 });
  assert.match(conflicts[0], /limit/);
  const huge = registry({ a: Array(1e9) });
  assert.match(resolveDependencies(huge, [dep("a")]).conflicts[0], /candidate limit/);
  const chain = registry(Object.fromEntries(Array.from({ length: 600 }, (_, i) =>
    [`a${i}`, [release("1.0.0", dep(`a${i + 1}`))]])));
  const bounded = resolveDependencies(chain, [dep("a0")]);
  assert.equal(bounded.edges.length, 512);
  assert.match(bounded.conflicts[0], /limit/);
  assert.throws(() => resolveDependencies(chain, [], { limit: Infinity }), /limit/);
});
