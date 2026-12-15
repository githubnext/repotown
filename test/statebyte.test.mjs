import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkMachine } from "../skills/repotown/scripts/statebyte.mjs";
import gate from "../spec/ReviewGate.sb.json" with { type: "json" };
import agentCoding from "../src/engine/playbooks/agent-coding.sb.json" with { type: "json" };
import { advanceCoding } from "../src/engine/playbooks/coding.js";
import { machine } from "../src/engine/playbooks/statebyte.js";

const run = (args, input = "") => spawnSync(process.execPath, ["skills/repotown/scripts/statebyte.mjs", ...args],
  { cwd: new URL("../", import.meta.url), encoding: "utf8", input });

test("checked-in specs require a green review path and all three developer check profiles", () => {
  const { status, stdout, stderr } = run(["--json"]);
  assert.equal(status, 0, stderr || stdout);
  const reports = JSON.parse(stdout);
  const merge = reports.find(r => r.name === "ReviewGate").witnesses.find(w => w.goal.state === "merged");
  assert.deepEqual(merge.trace.map(step => step.event), [null, "pass", "approve", "merge"]);
  const developer = reports.find(r => r.name === "DeveloperCoding");
  for (const [profile, checks] of Object.entries({ test: ["test"], use: ["use"], both: ["test", "use"] })) {
    const { trace } = developer.witnesses.find(w => w.goal.localChecks === profile && !w.goal.retry);
    assert.deepEqual(trace.map(s => s.config.state), ["select", "think", "edit", "build", ...checks, "complete"]);
  }
});

test("two failed builds end local agent work after one timed repair, with the second file still broken", () => {
  const { trace } = checkMachine(agentCoding).witnesses.find(w => w.goal.retry);
  const attempt = ["think", "edit", "writeTests", "build"];
  assert.deepEqual(trace.map(step => step.config.state), [...attempt, "debug", ...attempt, "complete"]);
  const job = { action: "delegate", phase: "think", retry: false, localChecks: "test", key: ["witness"], effort: 120, left: 60,
    files: ["ui:a", "ui:b"].map(path => ({ path, build: false, test: true, use: true })) };
  const durations = [];
  for (const step of trace.slice(1)) {
    durations.push(job.left);
    job.left = 0;
    assert.equal(advanceCoding(job, 7) ?? job.phase, step.config.state);
  }
  assert.deepEqual(durations, [60, 120, 60, 67, 60, 60, 60, 60, 67]);
  assert.deepEqual(job.files.map(f => f.build), [true, false]);
});

test("the agent contract rejects completing on the first failed test even after a successful build", () => {
  const bypass = structuredClone(agentCoding);
  bypass.transitions.find(t => t.from === "test" && t.on === "fail" && !t.when.retry).to = "complete";
  assert.throws(() => checkMachine(bypass), /Forbidden .*"tested":false/);
});

test("playbook events reject missing or competing guards before mutating the job", () => {
  const run = machine(gate), job = { phase: run.start, ...run.initial };
  run.step(job, "pass");
  const approve = gate.transitions.find(t => t.on === "approve");
  const ambiguous = machine({ ...gate, transitions: [...gate.transitions, approve] });
  assert.throws(() => ambiguous.step(job, "approve"), /ambiguous.*approve/);
  assert.deepEqual(job, { phase: "green", approved: false });
  run.step(job, "approve");
  run.step(job, "push");
  run.step(job, "pass");
  assert.throws(() => run.step(job, "merge"), /missing.*merge/);
  assert.deepEqual(job, { phase: "green", approved: false });
  run.step(job, "approve");
  assert.equal(run.step(job, "merge"), "merged");
});

test("an omitted approval reset has a shortest counterexample with source pointers", () => {
  const stale = structuredClone(gate);
  delete stale.transitions.find(t => t.from === "green" && t.on === "push").set;
  const result = run(["--json", "-"], JSON.stringify(stale));
  assert.equal(result.status, 1);
  const [failure] = JSON.parse(result.stdout);
  assert.equal(failure.pointer, "/never/0");
  assert.deepEqual(failure.trace.map(s => s.event), [null, "pass", "approve", "push"]);
  assert.deepEqual(failure.trace.at(-1), { pointer: "/transitions/4", event: "push", config: { state: "pending", approved: true } });
});

test("search includes the initial configuration, revisits a state with different data and terminates on cycles", () => {
  const machine = {
    name: "Path", start: "open", end: ["done"], vars: { attempts: [0, 1], paid: [false, true] },
    transitions: [
      { from: "open", on: "slow", to: "waiting" },
      { from: "waiting", on: "return", to: "open", set: { attempts: 1, paid: true } },
      { from: "open", on: "fast", to: "open", set: { paid: true, attempts: 1 } },
      { from: "open", on: "finish", to: "done", when: { attempts: 1, paid: true } },
    ],
    reach: [{ state: "open" }, { state: "done", paid: true }],
  };
  const { configurations, witnesses } = checkMachine(machine);
  assert.equal(configurations, 5);
  assert.equal(witnesses[0].trace.length, 1);
  assert.deepEqual(witnesses[1].trace.map(s => s.event), [null, "fast", "finish"]);
  assert.throws(() => checkMachine({ ...machine, never: [{ paid: false }] }), { pointer: "/never/0" });
});

test("bad references, overlapping events, deadlocks and unreachable goals or rules fail distinctly", () => {
  const go = { from: "ready", on: "go", to: "done" };
  const base = { name: "Job", start: "ready", end: ["done"], vars: { ok: [false, true] }, transitions: [go] };
  for (const [change, message] of /** @type {const} */ ([
    [{ start: "typo" }, /Unknown state/],
    [{ vars: { state: ["ready"] } }, /reserved/],
    [{ vars: { ok: [false, false] } }, /distinct/],
    [{ vars: { count: [0, Number.MAX_SAFE_INTEGER + 1] } }, /safe integer/],
    [{ never: [{}] }, /nonempty pattern/],
    [{ transitions: [{ ...go, to: "dn" }] }, /Unknown state/],
    [{ transitions: [{ ...go, if: { ok: true } }] }, /Unknown field/],
    [{ transitions: [{ ...go, when: { typo: true } }] }, /Unknown variable/],
    [{ transitions: [{ ...go, set: { ok: "true" } }] }, /Expected one of/],
    [{ transitions: [go, { ...go, from: "done" }] }, /End state/],
    [{ transitions: [go, { ...go, when: { ok: false } }] }, /Ambiguous/],
    [{ transitions: [{ ...go, when: { ok: true } }] }, /Deadlock/],
    [{ reach: [{ state: "done", ok: true }] }, /Unreachable goal/],
    [{ transitions: [go, { ...go, when: { ok: true } }] }, /Unreachable 'go'/],
  ])) assert.throws(() => checkMachine({ ...base, ...change }), message);
});

test("exhausting the configuration budget cannot report a successful check", () => {
  const flags = Array.from({ length: 14 }, (_, i) => `flag${i}`);
  const vars = Object.fromEntries(flags.map(key => [key, [false, true]]));
  const transitions = flags.map(on => ({ from: "open", on, to: "open", set: { [on]: true } }));
  assert.throws(() => checkMachine({ name: "Flags", start: "open", vars, transitions }), /check incomplete/);
});

test("Markdown isolates model fences and reports each block's location and escaped pointer", t => {
  const dir = mkdtempSync(join(tmpdir(), "repotown-statebyte-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "spec.md");
  writeFileSync(file, [
    "````md", "```json statebyte", "not a model", "```", "````",
    "~~~json statebyte", JSON.stringify(gate), "~~~",
    "```json statebyte", JSON.stringify({ ...gate, "a~/b": true }), "```",
  ].join("\r\n"));
  const result = run(["--json", file]);
  assert.equal(result.status, 1);
  assert.deepEqual(JSON.parse(result.stdout).map(r => [r.line, r.ok, r.pointer]), [
    [7, true, undefined], [10, false, "/a~0~1b"],
  ]);
  writeFileSync(file, ["```json statebyte", JSON.stringify(gate), "```", "```json statebyte", JSON.stringify(gate)].join("\n"));
  const unclosed = run(["--json", file]);
  assert.equal(unclosed.status, 1);
  const [first, last] = JSON.parse(unclosed.stdout);
  assert.equal(first.ok, true);
  assert.equal(last.line, 4);
  assert.match(last.error, /Unclosed json statebyte fence/);
});

test("a Markdown code span at the start of a line cannot hide a failing model", t => {
  const dir = mkdtempSync(join(tmpdir(), "repotown-statebyte-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "spec.md");
  writeFileSync(file, [
    "```json statebyte", JSON.stringify(gate), "```",
    "```json statebyte``` marks a model.",
    "```json statebyte", JSON.stringify({ ...gate, never: [{ state: "pending" }] }), "```",
  ].join("\n"));
  const result = run(["--json", file]);
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout)[1].pointer, "/never/0");
});

test("a fractional goal cannot round to an integer witness during JSON parsing", () => {
  const spec = n => `{"name":"Count","start":"done","end":["done"],"vars":{"n":[${Number(n)}]},"transitions":[],"reach":[{"n":${n}}]}`;
  for (const n of ["1e-400", "1.00000000000000001"]) {
    const result = run(["--json", "-"], spec(n));
    assert.equal(result.status, 1);
    assert.match(JSON.parse(result.stdout)[0].error, /integer/);
  }
  assert.equal(run(["-"], spec("1.20e1")).status, 0);
});

test("the CLI does not silently overwrite a duplicate escaped guard key", () => {
  const bad = run(["-"], JSON.stringify(gate).replace('"when":{"approved":true}', '"when":{"approved":false,"\\u0061pproved":true}'));
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Duplicate JSON key 'approved'/);
});

test("the Mermaid projection preserves guards and updates", () => {
  const diagram = run(["--mermaid", "spec/ReviewGate.sb.json"]);
  assert.equal(diagram.status, 0, diagram.stderr);
  assert.match(diagram.stdout, /^```mermaid\nstateDiagram-v2/);
  assert.match(diagram.stdout, /merge when approved=true/);
  assert.match(diagram.stdout, /push set approved=false/);
});
