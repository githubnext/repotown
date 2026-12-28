import assert from "node:assert/strict";
import { test } from "node:test";
import { cronMatches, evaluate, expandMatrix, interpolate, matchEvent } from "../src/engine/action-language.js";
import { defineActions, toYaml, validateWorkflowSuite, workflowCI } from "../src/engine/actions.js";
import { ACTIONS } from "../src/engine/actions-table.js";
import { parseSource, renderSource } from "../src/engine/source.js";

test("Actions expressions resolve data, status and short-circuit without running code", () => {
  const context = { github: { ref: "refs/heads/Main" }, status: "failure", matrix: { os: "linux" }, inputs: { build: true },
    needs: { test: { result: "failure", outputs: { count: "2" } } }, steps: { publish: { outcome: "success" } } };
  assert.equal(evaluate("${{ failure() && !cancelled() && contains(needs.*.result, 'FAILURE') }}", context), true);
  assert.equal(evaluate("success() || always() && needs['test'].outputs.count >= 2 && inputs.build", context), true);
  assert.equal(evaluate("startsWith(github.ref, 'refs/heads/main') && endsWith(steps.publish.outcome, 'ess')", context), true);
  assert.equal(evaluate("true || fromJSON('invalid')", context), true);
  assert.equal(evaluate("fromJSON('[0,1]')[1] == true", context), true);
  assert.equal(interpolate("ci-${{ matrix.os }}-${{ inputs.missing || 'it''s }} ok' }}", context), "ci-linux-it's }} ok");
  assert.equal(evaluate("github.constructor", context), "");
  assert.throws(() => evaluate("github.ref.toLowerCase()", context), /expression/);
  assert.throws(() => evaluate("run('anything')"), /Unsupported/);
  assert.throws(() => evaluate("!".repeat(50) + "true"), /deeply/);
  assert.throws(() => interpolate("${{ inputs.build", context), /Unclosed/);
});

test("matrix include patches original combinations, not standalone additions", () => {
  const matrix = { os: ["linux", "mac"], node: [20, 22], exclude: [{ os: "mac", node: 20 }],
    include: [{ test: true }, { os: "mac", test: false }, { os: "win" }, { os: "win", test: true }] };
  assert.deepEqual(expandMatrix(matrix), [
    { os: "linux", node: 20, test: true }, { os: "linux", node: 22, test: true },
    { os: "mac", node: 22, test: false }, { os: "win" }, { os: "win", test: true },
  ]);
  assert.deepEqual(expandMatrix({ include: [{ os: "linux" }, { os: "mac" }] }), [{ os: "linux" }, { os: "mac" }]);
  assert.deepEqual(expandMatrix(), [{}]);
  assert.throws(() => expandMatrix({ a: Array(17).fill(1), b: Array(16).fill(2) }), /256/);
});

test("branch, tag and path filters honor ordering, ref kind, and the changed-file window", () => {
  const spec = defineActions({ on: {
    push: { branches: ["release/**", "!release/**-beta", "release/v1-beta"], tags: ["v[0-9]+"], paths: ["src/**/*.js", "!**/vendor/**"] },
    pull_request: { branches: ["main"], "paths-ignore": ["docs/**"] },
    merge_group: { "branches-ignore": ["canary"] },
  } });
  const push = (ref, changedFiles) => matchEvent(spec, { type: "push", ref, changedFiles }).decision;
  assert.equal(push("refs/heads/release/v1-beta", ["src/app.js"]), "matched");
  assert.equal(push("refs/heads/release/v2-beta", ["src/app.js"]), "filtered");
  assert.equal(push("refs/heads/release/v2", ["src/vendor/test.js"]), "filtered");
  assert.equal(push("refs/heads/release/v2", [...Array(300).fill("readme"), "src/lib/util.js"]), "filtered");
  assert.equal(push("refs/tags/v12", []), "matched");
  assert.equal(push("refs/tags/v1beta", ["src/app.js"]), "filtered");
  const pr = { type: "pull_request", branch: "side", base: "main", activity: "synchronize" };
  assert.equal(matchEvent(spec, { ...pr, changedFiles: ["docs/x"] }).decision, "filtered");
  assert.equal(matchEvent(spec, { ...pr, changedFiles: ["docs/x", "README"] }).decision, "matched");
  assert.equal(matchEvent(spec, { type: "merge_group", activity: "checks_requested", base: "canary" }).decision, "filtered");
  assert.throws(() => defineActions({ on: { push: { paths: ["src/**"], "paths-ignore": ["vendor/**"] } } }), /conflicts/);
  assert.throws(() => defineActions({ on: ["push"], branches: { push: ["!main"] } }), /positive/);
});

test("event admission distinguishes token suppression, approval, activity defaults and revision choice", () => {
  const spec = defineActions({ on: ["push", "pull_request", "pull_request_target", "workflow_dispatch", "repository_dispatch",
    "workflow_run", "check_run", "check_suite", "issues", "schedule"], workflows: ["CI"] });
  const event = (type, fields = {}) => matchEvent(spec, { type, sha: "topic", defaultSha: "trunk", ...fields });
  const token = "GITHUB_TOKEN";
  assert.equal(event("push", { token }).decision, "suppressed");
  assert.equal(event("push", { token: "app" }).revision, "topic");
  for (const activity of ["opened", "synchronize", "reopened"]) {
    assert.equal(event("pull_request", { token, activity }).approval, true);
    assert.equal(event("pull_request", { token: "app", activity }).approval, undefined);
  }
  assert.equal(event("pull_request", { activity: "labeled", token }).decision, "suppressed");
  assert.equal(event("pull_request", { activity: "ready_for_review" }).decision, "filtered");
  assert.equal(event("pull_request_target", { activity: "opened" }).revision, "trunk");
  assert.equal(event("workflow_dispatch", { token }).revision, "topic");
  assert.equal(event("workflow_dispatch", { onDefaultBranch: false }).decision, "filtered");
  assert.equal(event("repository_dispatch", { token }).revision, "trunk");
  assert.equal(event("schedule").revision, "trunk");
  assert.equal(event("issues", { activity: "closed" }).revision, "trunk");
  for (const type of ["check_run", "check_suite"]) assert.equal(event(type, { fromActions: true }).decision, "suppressed");
  assert.equal(event("workflow_run", { workflow: "Other" }).decision, "filtered");
  assert.equal(event("workflow_run", { workflow: "CI", depth: 3 }).revision, "trunk");
  assert.equal(event("workflow_run", { workflow: "CI", depth: 4 }).decision, "suppressed");
});

test("dispatch inputs preserve typed defaults and reject invalid requests", () => {
  const spec = defineActions({ on: { workflow_dispatch: { inputs: {
    deploy: { type: "boolean", default: false }, count: { type: "number" },
    stage: { type: "choice", options: ["test", "prod"], required: true },
  } } } });
  const dispatch = inputs => matchEvent(spec, { type: "workflow_dispatch", inputs });
  assert.deepEqual(dispatch({ stage: "prod", count: "3" }).inputs, { stage: "prod", count: 3, deploy: false });
  for (const inputs of [{}, { stage: "bad" }, { stage: "prod", deploy: "bad" }, { stage: "test", extra: true }])
    assert.equal(dispatch(inputs).decision, "rejected");
});

test("UTC cron supports steps, names, ranges, lists, and day-of-week OR day-of-month", () => {
  const monday = Date.UTC(2024, 0, 1, 6, 15) / 1000;
  assert.ok(cronMatches("*/15 6,9 * JAN MON-FRI", monday));
  assert.ok(cronMatches("0/15 6 10 * mon", monday));
  assert.ok(!cronMatches("0 6 * * *", monday));
  assert.ok(!cronMatches("*/5 * * * SUN", monday));
  assert.throws(() => defineActions({ cron: "0 25 * * *" }), /cron/);
  assert.throws(() => defineActions({ cron: "*/0 * * * *" }), /cron/);
});

test("workflow normalization, CI projection and YAML retain job options and event semantics", () => {
  const spec = defineActions({
    on: { push: { paths: ["src/**"] }, pull_request: { types: ["synchronize"] }, workflow_dispatch: {} },
    concurrency: { group: "ci-${{ github.ref }}", queue: "max" },
    jobs: {
      test: { "runs-on": ["self-hosted", "${{ matrix.os }}"], group: "build",
        concurrency: { group: "tests-${{ matrix.os }}", "cancel-in-progress": "github.ref != 'refs/heads/main'", queue: "single" },
        strategy: { matrix: { os: ["linux", "mac"] }, "max-parallel": 1, "fail-fast": false },
        steps: ["checkout", { step: "test", id: "probe", seconds: 3, outputs: { ok: true }, if: "success()" }],
        outputs: { ok: "${{ steps.probe.outputs.ok }}" } },
      call: { needs: "test", uses: "./.github/workflows/publish.yml", with: { publish: "${{ needs.test.outputs.ok }}" } },
    },
  });
  assert.deepEqual(defineActions(JSON.parse(JSON.stringify(spec))), spec);
  assert.ok(Object.isFrozen(spec.jobs[0].stepOptions[1].outputs));
  const { concurrency, cancelInProgress, queue, strategy, stepOptions } = spec.jobs[0];
  assert.deepEqual({ concurrency, cancelInProgress, queue }, { concurrency: "tests-${{ matrix.os }}",
    cancelInProgress: "github.ref != 'refs/heads/main'", queue: "single" });
  assert.deepEqual(strategy, { matrix: { os: ["linux", "mac"] }, maxParallel: 1, failFast: false });
  assert.deepEqual(stepOptions, [{}, { id: "probe", seconds: 3, outputs: { ok: true }, if: "success()" }]);
  const model = { entities: [{ id: "ci", kind: "run", workflow: spec }] };
  assert.equal(workflowCI(model, "pull_request", "main", { activity: "opened" }), null);
  const suite = workflowCI(model, "pull_request", "main", { activity: "synchronize" });
  assert.ok(validateWorkflowSuite(suite));
  assert.deepEqual(suite.workflows[0].jobs[0].steps, ["checkout", "test"]);
  assert.deepEqual(suite.workflows[0].spec, spec);
  const yaml = toYaml({ workflow: spec });
  assert.match(yaml, /types: \[synchronize\]/);
  assert.match(yaml, /max-parallel: 1/);
  assert.match(yaml, /id: probe/);
  assert.match(yaml, /queue: max/);
  assert.doesNotMatch(yaml, /seconds:|stepOptions:|call:\n[^]*runs-on:/);
  const parsed = parseSource(yaml, "run");
  assert.equal(renderSource(parsed, parsed.spec), yaml);
  const patch = ACTIONS.stations.find(s => s.id === "steps").write(["step:test", "step:checkout"], spec, "test");
  assert.equal(patch.jobs[0].stepOptions[0].id, "probe");
  assert.throws(() => defineActions({ jobs: [{ id: "unsafe", steps: [{ run: "arbitrary command" }] }] }), /simulated step/);
});
