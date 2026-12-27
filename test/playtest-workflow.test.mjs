import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(new URL("../.github/workflows/playtest-all-you-can-eat.md", import.meta.url), "utf8");
const configuredPaths = workflow.match(/\x20{4}allowed-files:\n((?:\x20{6}- "[^"]+"\n)+)/)?.[1];
assert.ok(configuredPaths, "workflow must declare create-pull-request allowed-files");
const allowedPaths = [...configuredPaths.matchAll(/^\x20{6}- "([^"]+)"$/gm)].map(([, path]) => path);
const publishInstructions = workflow.slice(workflow.indexOf("## Publish once"));
const publishPaths = [...publishInstructions.matchAll(/^- `([^`]+)`$/gm)].map(([, path]) => path);

test("playtest publication requires an exact safe-output allowlist check", () => {
  assert.deepEqual(publishPaths, allowedPaths);
  assert.match(publishInstructions, /inspect the complete\s+branch, staged and unstaged diff/);
  assert.match(publishInstructions, /If any path outside this list remains, do not call `create_pull_request`/);
  assert.match(publishInstructions, /use `report_incomplete`/);
  assert.match(publishInstructions, /Never widen `allowed-files`\s+or weaken file protection/);
});
