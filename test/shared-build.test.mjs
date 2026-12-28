import assert from "node:assert/strict";
import { test } from "node:test";
import { createActionRuntime } from "../src/engine/action-runtime.js";
import { buildImpact, buildLineage } from "../src/engine/build-lineage.js";
import { sharedBuild, sharedDesk } from "../src/engine/ecosystem/shared-build.js";
import { traceProvenance } from "../src/engine/provenance.js";
import { resolveStudy } from "../public/studies.js";
import { run } from "../scripts/study.mjs";

function bench(faults) {
  const lineage = buildLineage(faults);
  const runtime = createActionRuntime({ pools: ["main", "audit"].map(id => ({ id, group: id, capacity: 1 })) },
    null, { lineage });
  function build(extra = {}, lane = "main") {
    const event = { type: "push", repository: "org/a", sha: "rev", revision: "v1",
      build: { store: `store:${lane}`, signer: `signer:${lane}`, resources: [], ...extra } };
    const run = runtime.submit(event, lane, { jobs: [{ id: "build", group: lane, steps: ["build"] }] });
    runtime.advance(runtime.now + 1);
    return lineage.artifacts.get(`artifact:${run.jobs[0].key}`);
  }
  return { build, lineage, runtime };
}

test("one source and environment, distinct execution, cache, signature and deployment integrity", () => {
  const { build, lineage } = bench([
    { origin: "burst", resource: "pool:main", start: 0, end: 1 },
    { origin: "metadata", resource: "signer:main", start: 3, end: 4 },
    { origin: "delivery", resource: "pipeline", start: 5 },
  ]);
  const a = build({ caches: ["deps"] });
  const b = build({ caches: ["deps"] });
  lineage.invalidate(2, "deps");
  const c = build({ caches: ["deps"] });
  assert.ok(a.sourceIntegrity && !a.executionIntegrity && a.valid);
  assert.ok(b.executionIntegrity && b.valid && !c.valid);
  assert.deepEqual(b.origins, ["burst"]);
  assert.deepEqual(c.origins, []);
  const d = build({ inputs: [a.name] });
  assert.deepEqual(d.origins, ["burst"]);
  lineage.deploy(4, d.name, "old", []);
  assert.deepEqual(buildImpact(lineage, 2, a.environment).colocated, [a.name, b.name]);
  assert.equal(buildImpact(lineage, 3).remaining.length, 0);
  assert.deepEqual(buildImpact(lineage, 4).remaining.map(r => r.service), ["old"]);
  const clean = build();
  const live = lineage.deploy(5, clean.name, "new", ["pipeline"]);
  assert.deepEqual(live.origins, ["delivery"]);
  assert.ok(!traceProvenance(lineage.events(), live.id).some(e => e.id === a.id));
  assert.deepEqual(buildImpact(lineage, 5).common.burst, [a.name, b.name, d.name]);
});

test("only a matching, disjoint rebuild establishes evidence; old deployments stay exposed", () => {
  const { build, lineage } = bench([{ origin: "incident", resource: "pool:main", start: 0, end: 1 }]);
  const a = build();
  lineage.deploy(1, a.name, "api", []);
  const b = build();
  build({ verify: b.name });
  build({ verify: a.name }, "audit");
  assert.deepEqual(buildImpact(lineage, 4).rebuild, [a.name]);
  build({ verify: b.name }, "audit");
  assert.deepEqual(buildImpact(lineage, 5).rebuild, []);
  assert.equal(buildImpact(lineage, 5).remaining.length, 1);
  lineage.deploy(6, b.name, "api", []);
  assert.equal(buildImpact(lineage, 6).remaining.length, 0);
});

test("invalidation fences a late cache publisher, and a common signer cannot verify itself", () => {
  const { build, lineage, runtime } = bench([]);
  const run = runtime.submit({ type: "push", repository: "org/a", sha: "rev",
    build: { resources: [], store: "store:main", signer: "signer:main", caches: ["deps"] } },
  "main", { jobs: [{ id: "build", group: "main", steps: ["build"] }] }, { durations: { build: 2 } });
  runtime.advance(1);
  lineage.invalidate(1, "deps");
  runtime.advance(2);
  assert.equal(run.conclusion, "success");
  const clean = build({ caches: ["deps"] });
  assert.deepEqual(clean.restored, []);
  build({ verify: clean.name, signer: "signer:main" }, "audit");
  assert.equal(lineage.verifications[0].match, true);
  assert.equal(lineage.verifications[0].independent, false);
});

test("investigator cannot retrieve private facts or change a decision; scoped work changes the future", () => {
  const desk = sharedDesk(6, { pools: 1 }, 14);
  const before = desk.view();
  assert.ok(before.possible.length > 1);
  assert.doesNotMatch(JSON.stringify(before), /origins|executionIntegrity|confirmed|fleet/);
  assert.throws(() => desk.reveal(7200), /Commit/);
  assert.throws(() => desk.compare(), /Commit/);
  assert.throws(() => desk.commit("selective", "unobserved"), /observed path/);
  desk.commit("selective", "north/atlas");
  assert.deepEqual(desk.view(7200).receipts, before.receipts);
  assert.throws(() => desk.commit("passive"), /No open/);
  const [passive, selective, broad, witness, chosen] = desk.compare();
  assert.equal(chosen.quarantines, 1);
  assert.ok(chosen.customerMinutes > selective.customerMinutes && selective.customerMinutes < passive.customerMinutes);
  assert.ok(broad.outageMinutes > 0 && broad.failed > 0 && broad.patchMinutes > passive.patchMinutes);
  assert.ok(witness.verified > 0 && witness.queueMinutes > selective.queueMinutes && witness.recoveryMinutes > 0);
  assert.equal(desk.reveal(7200).verified.length, 0);
});

test("matched controls distinguish failures, outages, displaced capacity and telemetry gaps", async () => {
  const { runs } = await resolveStudy("shared-build");
  function replay(config) {
    const trial = sharedBuild(6, config);
    for (let step = 0; step < 14; step++) trial.advance();
    return trial;
  }
  const shared = replay({}), equal = replay({ pools: 2, capacity: 5 });
  assert.deepEqual((await run(runs[0])).state, shared.measures());
  assert.equal(shared.measures().infrastructureDollars, equal.measures().infrastructureDollars);
  assert.ok(shared.measures().organizations > 1 && shared.measures().commonCauses > 0);
  const outage = replay({ scenario: "outage" });
  assert.ok(outage.measures().failed && outage.lineage.attempts.some(a => a.previous));
  assert.equal(outage.measures().customerMinutes, 0);
  const clean = replay({ scenario: "benign" });
  assert.equal(clean.measures().unnecessaryRebuilds, clean.measures().quarantines);
  assert.deepEqual(clean.view(7200), shared.view(7200));
  assert.equal(replay({ coverage: 0 }).measures().quarantines, 0);
  const ephemeral = replay({ ephemeral: true });
  const environments = ephemeral.lineage.attempts.map(a => a.environment);
  assert.equal(new Set(environments).size, environments.length);
});
