import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import test from "node:test";
import { runRepotownCli } from "../src/cli/repotown.mjs";
import { createStudiesMcpServer } from "../src/mcp/server.mjs";
import { phase2gCohort } from "../src/studies/adoption-cohort.mjs";
import { createStudiesService } from "../src/studies/api.mjs";

test("cohort analysis rejects partial, corrupt, duplicated and incompatible batches", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "adoption-cohort-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = createStudiesService({ cwd });
  const { runId } = await service.run("agent-adoption-verification", { seeds: [810001], jobs: 2 });
  const record = service.inspectRun(runId);
  assert.throws(() => phase2gCohort([record]), /each seed/);
  assert.throws(() => phase2gCohort([record, record]), /each seed/);
  await assert.rejects(() => service.adoptionCohort([runId, runId]), /unique/);
  const incomplete = structuredClone(record);
  incomplete.checkpoints.delete(0);
  assert.throws(() => phase2gCohort([incomplete]), /incomplete design or checkpoints/);
  const stopped = structuredClone(record);
  stopped.state.status = "cancelled";
  assert.throws(() => phase2gCohort([stopped]), /completed adoption run/);
  const changed = structuredClone(record);
  changed.manifest.fingerprints.gitCommit = "a".repeat(40);
  assert.throws(() => phase2gCohort([record, changed]), /incompatible provenance/);
  const corruptPlan = structuredClone(record);
  corruptPlan.manifest.trialsPlan[0].config.mask = 7;
  assert.throws(() => phase2gCohort([corruptPlan]), /seed fingerprint/);
  const wrongCell = structuredClone(record);
  wrongCell.checkpoints.get(0).trial.seed++;
  assert.throws(() => phase2gCohort([wrongCell]), /planned cell/);

  let stdout = "", stderr = "";
  const exit = await runRepotownCli(["studies", "adoption-cohort", runId, "--json"], {
    cwd, stdout: { write: chunk => { stdout += chunk; return true; } },
    stderr: { write: chunk => { stderr += chunk; return true; } },
  });
  assert.notEqual(exit, 0);
  assert.match(stdout + stderr, /each seed/);
});

test("MCP adoption cohort routes the complete report without truncation", async () => {
  const input = new PassThrough(), output = new PassThrough();
  const expected = { analysis: "phase-2g", runIds: ["one", "two"], seeds: [810001], trialCount: 8,
    provenance: {}, protocol: "test", audit: { status: "descriptive", inactive: [] },
    phase2g: { family: { "B-A": { delta: 1 } } } };
  let received;
  const service = createStudiesService();
  service.adoptionCohort = async ids => { received = ids; return expected; };
  const server = createStudiesMcpServer({ service });
  const running = server.serveStdio({ input, output });
  const response = new Promise(resolve => output.once("data", data => resolve(JSON.parse(String(data)))));
  input.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "study_adoption_cohort", arguments: { runIds: ["one", "two"] } } }) + "\n");
  const result = await response;
  assert.deepEqual(received, ["one", "two"]);
  assert.deepEqual(result.result.structuredContent, expected);
  input.end();
  await running;
});
