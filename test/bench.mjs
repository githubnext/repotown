// Opt-in replication benchmark: node --test test/bench.mjs
// Transaction profiling: skills/repotown/references/city.md#attribute-replication-transactions
import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import C from "../public/engine/city.js";

function repository(t, index) {
  const server = C.createServer({
    name: `synthetic/repo-${index}`,
    issues: Array.from({ length: 40 }, (_, i) => ({ id: `i${i}`, title: `Issue ${i}` })),
    people: Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, avatar: "mona", visits: [`i${i}`, `i${i + 8}`] })),
  }, { seed: index + 1 });
  const { port1, port2 } = new MessageChannel();
  server.serve(port2);
  const client = C.connect(port1, { id: "reader" });
  t.after(() => {
    client.close();
    server.close();
    port1.close();
    port2.close();
  });
  return { server, client };
}

function nextUpdate({ client }) {
  return new Promise(resolve => {
    const off = client.on("model:changed", () => { off(); resolve(); });
  });
}

function summary(samples) {
  samples.sort((a, b) => a - b);
  const ms = p => samples[Math.ceil(samples.length * p) - 1].toFixed(3);
  return `p50=${ms(0.5)}ms p95=${ms(0.95)}ms`;
}

for (const count of [1, 8, 32]) {
  test(`City replication with ${count} active ${count === 1 ? "repository" : "repositories"}`, { timeout: 60000 }, async t => {
    const repos = Array.from({ length: count }, (_, i) => repository(t, i));
    await Promise.all(repos.map(({ client }) => client.ready));
    const serverMs = [], deliveryMs = [], transactMs = [], stepMs = [], flushMs = [];
    for (let seq = 1; seq <= 50; seq++) {
      // Let the replicas return stream credit outside the timed batch.
      await wait(1);
      const delivered = Promise.all(repos.map(nextUpdate));
      let transact = 0, step = 0, flush = 0;
      const start = performance.now();
      let phaseStart = start;
      for (const { server } of repos) {
        server.transact({ clientId: "writer", seq, ops: [
          { op: "merge", key: "issues/i0", value: { title: `Update ${seq}` } },
        ] });
        const transacted = performance.now();
        transact += transacted - phaseStart;
        server.step();
        const stepped = performance.now();
        step += stepped - transacted;
        server.flush();
        const repoFlushed = performance.now();
        flush += repoFlushed - stepped;
        phaseStart = repoFlushed;
      }
      const flushed = performance.now();
      flush += flushed - phaseStart;
      await delivered;
      const end = performance.now();
      if (seq > 10) {
        for (const phase of [transact, step, flush]) assert.ok(Number.isFinite(phase) && phase >= 0);
        assert.ok(Math.abs(transact + step + flush - (flushed - start)) <= 1e-6);
        transactMs.push(transact);
        stepMs.push(step);
        flushMs.push(flush);
        serverMs.push(flushed - start);
        deliveryMs.push(end - flushed);
      }
      for (const { server, client } of repos) {
        assert.equal(client.revision, server.revision);
        assert.equal(client.model.byId.get("i0").label, `Update ${seq}`);
      }
    }
    for (const { server, client } of repos) {
      assert.deepEqual(client.errors, []);
      assert.deepEqual(client.data(), server.data());
    }
    for (const samples of [transactMs, stepMs, flushMs]) assert.equal(samples.length, 40);
    t.diagnostic(`repos=${count} server ${summary(serverMs)} delivery+client ${summary(deliveryMs)}`);
    t.diagnostic(`repos=${count} transact ${summary(transactMs)} step ${summary(stepMs)} flush ${summary(flushMs)}`);
  });
}
