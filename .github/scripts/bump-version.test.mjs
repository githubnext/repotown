import assert from "node:assert/strict";
import { test } from "node:test";
import { bumpVersion } from "./bump-version.mjs";

test("starts at 0.0.0 and applies each requested increment", () => {
  assert.equal(bumpVersion([], "patch"), "v0.0.1");
  assert.equal(bumpVersion([], "minor"), "v0.1.0");
  assert.equal(bumpVersion([], "major"), "v1.0.0");
});

test("increments the highest stable semantic version, not the lexicographically last tag", () => {
  assert.equal(bumpVersion(["v1.9.9", "v1.10.0", "v2.0.0-rc.1", "release"], "patch"), "v1.10.1");
});

test("resets lower-order components when incrementing minor or major", () => {
  assert.equal(bumpVersion(["v2.4.8"], "minor"), "v2.5.0");
  assert.equal(bumpVersion(["v2.4.8"], "major"), "v3.0.0");
});

test("rejects unsupported increments and versions beyond safe integer arithmetic", () => {
  assert.throws(() => bumpVersion([], "prerelease"), /Unknown version increment/);
  assert.throws(() => bumpVersion(["v0.0.9007199254740991"], "patch"), /safe integer range/);
});
