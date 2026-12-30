import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(new URL("../.github/workflows/playtest-all-you-can-eat.md", import.meta.url), "utf8");
const lock = readFileSync(new URL("../.github/workflows/playtest-all-you-can-eat.lock.yml", import.meta.url), "utf8");
const configuredPaths = workflow.match(/\x20{4}allowed-files:\n((?:\x20{6}- "[^"]+"\n)+)/)?.[1];
assert.ok(configuredPaths, "workflow must declare create-pull-request allowed-files");
const allowedPaths = [...configuredPaths.matchAll(/^\x20{6}- "([^"]+)"$/gm)].map(([, path]) => path);
const bashTools = workflow.match(/^\x20{2}bash:\n((?:\x20{4}- .*\n)+)/m)?.[1];
assert.ok(bashTools, "workflow must declare its bash allowlist");
const allowedCommands = [...bashTools.matchAll(/^\x20{4}- "([^"]+)"$/gm)].map(([, command]) => command);
const publishInstructions = workflow.slice(workflow.indexOf("## Publish once"));
const publishPaths = [...publishInstructions.matchAll(/^- `([^`]+)`$/gm)].map(([, path]) => path);

test("playtest publication requires an exact safe-output allowlist check", () => {
  assert.deepEqual(publishPaths, allowedPaths);
  assert.match(publishInstructions, /inspect the complete\s+branch, staged and unstaged diff/);
  assert.match(publishInstructions, /If any path outside this list remains, do not call `create_pull_request`/);
  assert.match(publishInstructions, /use `report_incomplete`/);
  assert.match(publishInstructions, /Never widen `allowed-files`\s+or weaken file protection/);
});

test("playtest publication can commit the verified batch for safe-output PR creation", () => {
  assert.ok(allowedCommands.includes("git add:*"));
  assert.ok(allowedCommands.includes("git commit:*"));
  assert.match(workflow, /^\x20{4}patch-format: am$/m);
  assert.match(lock, /patch_format\\":\\"am/);
  assert.match(publishInstructions, /create one\s+local commit[\s\S]*`create_pull_request` requires a\s+commit/i);
  assert.match(publishInstructions, /Do not push/);
  assert.doesNotMatch(workflow, /Don't commit/);
});

test("playtest can run regression suites for city building and UI changes", () => {
  assert.ok(allowedCommands.includes("node --test test/city.build.browser.test.mjs"));
  assert.ok(allowedCommands.includes("node --test test/ui.test.mjs"));
});
