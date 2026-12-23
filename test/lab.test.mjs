import assert from "node:assert/strict";
import { test } from "node:test";
import { labDesign, readLabReply, runLabSwarm, scenarioConfig } from "../src/engine/lab.js";

const swarm = { kind: "swarm", id: "clockwork", title: "Station upgrade", tasks: [
  { id: "api", title: "Repair the clock" },
  { id: "ui", title: "Update the board", after: ["api"] },
] };

test("Lab runs deterministic objective work through dependency, CI and merge gates", () => {
  const firstDay = runLabSwarm({ ...swarm, days: 1, tasks: [{ ...swarm.tasks[0], minutes: 480 }, swarm.tasks[1]] });
  assert.equal(firstDay.lead, null);
  assert.equal(firstDay.tasks.find(task => task.id === "api").state, "In progress");
  assert.equal(firstDay.tasks.find(task => task.id === "ui").state, "Not started");
  const report = runLabSwarm(swarm);
  assert.ok(report.lead > 0 && report.lead <= 3 * 86400);
  assert.deepEqual(report.criticalPath, ["api", "ui"]);
  assert.deepEqual(report.tasks.map(task => task.state), ["Merged", "Merged"]);
  assert.deepEqual(runLabSwarm(swarm), report);
  const reserved = runLabSwarm({ ...swarm, days: 1, tasks: [{ id: "branch", title: "Update branch docs" }, { id: "ci", title: "Add CI labels" }] });
  assert.deepEqual(reserved.tasks.map(task => task.id), ["branch", "ci"]);
});

test("Lab refuses cyclic plans and drafts that try to supply a target or executable code", () => {
  assert.throws(() => labDesign({ ...swarm, tasks: [
    { ...swarm.tasks[0], after: ["ui"] }, swarm.tasks[1],
  ] }), /dependency cycle/);
  assert.throws(() => labDesign({ ...swarm, tasks: [
    { ...swarm.tasks[0], after: ["missing"] }, swarm.tasks[1],
  ] }), /known tasks/);
  assert.throws(() => labDesign({ ...swarm, days: 15 }), /Days/);
  assert.throws(() => labDesign({ ...swarm, repo: "octo/real" }), /repo is not supported/);
  const block = "```repotown-lab\n" + JSON.stringify(swarm) + "\n```";
  assert.throws(() => readLabReply(`${block}\n${block}`), /exactly one/);
  assert.throws(() => readLabReply("```repotown-lab\n{"), /complete Lab draft/);
  assert.equal(readLabReply("No draft."), null);
  assert.deepEqual(readLabReply(`A draft for you.\n${block}`), { text: "A draft for you.", design: labDesign(swarm) });
});

test("Lab scenarios compile to a synthetic starting town with unique references", () => {
  const scenario = labDesign({ kind: "scenario", id: "checks", title: "Check results",
    residents: 1, issues: ["Add docs"], pulls: [{ title: "Fix build", checks: "failure" }] });
  assert.equal(scenario.kind, "scenario");
  const { data } = scenarioConfig(scenario);
  assert.equal(data.host, false);
  assert.equal(data.people.length, 1);
  assert.deepEqual([...data.issues, ...data.pulls].map(row => row.number), [1, 2]);
  assert.equal(data.pulls[0].checks, "failure");
});
