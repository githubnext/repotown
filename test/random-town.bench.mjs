// Opt in with npm run --silent perf. Keep stdout to one JSON report.
import assert from "node:assert/strict";
import { mock } from "node:test";
import { parseArgs } from "node:util";
import City from "../public/engine/city.js";
import { randomWorld } from "../public/random-world.js";

const { values } = parseArgs({ options: {
  seed: { type: "string", default: "42" },
  repos: { type: "string", default: "10" },
  clients: { type: "string", default: "2" },
  rounds: { type: "string" },
  month: { type: "boolean" },
} });
function integer(key, min, max) {
  const value = values[key], n = Number(value);
  assert.ok(/^\d+$/.test(value) && Number.isSafeInteger(n) && n >= min && n <= max,
    `--${key} must be an integer from ${min} to ${max}`);
  return n;
}

const month = values.month;
assert.ok(!month || values.rounds === undefined, "--month and --rounds are mutually exclusive");
const repos = integer("repos", 1, 1000), clients = integer("clients", 1, 16);
const rounds = month ? City.economy.days : values.rounds === undefined ? 100 : integer("rounds", 1, 10000);
const warmup = month ? 0 : 10;
const recipe = { seed: integer("seed", 0, 0xffffffff), repos, size: repos * 10, affinity: 50, experience: 50, workload: 2 };
const step = 1 / 30, ticks = month ? City.economy.dayLength / step : 3;
const roundMs = ticks * step * 1000;
let frame = 0;
const clock = () => frame * step * 1000;
const round3 = value => Number(value.toFixed(3));

function traffic() {
  return { frames: 0, bytes: 0, receiveMs: 0 };
}

// Time actual RPC handlers, not time waiting for other ports on this thread.
function probe(port, counters) {
  const endpoint = City.portEndpoint(port);
  return { ...endpoint, listen: receive => endpoint.listen(raw => {
    counters.frames++;
    counters.bytes += Buffer.byteLength(raw);
    const start = performance.now();
    receive(raw);
    counters.receiveMs += performance.now() - start;
  }) };
}

function summary(samples) {
  const sorted = samples.toSorted((a, b) => a - b);
  const at = p => round3(sorted[Math.ceil(p * sorted.length) - 1]);
  return { p50: at(.5), p95: at(.95), max: at(1) };
}

async function benchmark() {
  const servers = [], replicas = [], ports = [], samples = [];
  const upstream = traffic(), downstream = traffic();
  // Advance deferred Watch credit without sleeping. Leave performance.now real.
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    while (servers.length < repos) {
      const town = randomWorld(recipe, servers.length + 1);
      for (const { data, game } of [town, ...town.neighbors]) {
        // Replicated worlds don't run the local playbooks that drive these idle residents.
        for (const person of data.people) person.script = "wander";
        const server = City.createServer(data, { ...game, step }, { rate: 10 });
        servers.push(server);
        for (let i = 0; i < clients; i++) {
          const { port1, port2 } = new MessageChannel();
          ports.push(port1, port2);
          server.serve(probe(port2, upstream));
          const client = City.connect(probe(port1, downstream), { id: `writer-${i}`, clock });
          replicas.push({ server, client, issue: data.issues[i].id });
        }
      }
    }
    assert.equal(servers.length, repos);
    assert.equal(new Set(servers.map(s => s.model.name)).size, repos);
    await Promise.all(replicas.map(r => r.client.ready));
    let started;
    for (let round = 1; round <= warmup + rounds; round++) {
      watchdog.refresh();
      if (round === warmup + 1) started = performance.now();
      Object.assign(upstream, traffic());
      Object.assign(downstream, traffic());
      const title = `Update ${round}`;
      const start = performance.now();
      // Each port returns credit before its next write. Awaiting all writes is
      // also a FIFO barrier for all the previous round's acknowledgements.
      mock.timers.tick(roundMs);
      const predicting = performance.now();
      const writes = replicas.map(({ client, issue }) =>
        client.transact([{ op: "merge", key: `issues/${issue}`, value: { title } }]));
      const predicted = performance.now();
      await Promise.all(writes);
      const committed = performance.now();
      const delivered = replicas.map(({ client }) => new Promise(resolve => {
        const off = client.on("model:changed", () => { off(); resolve(undefined); });
      }));
      let serverStepMs = 0, clientAdvanceMs = 0;
      for (let i = 0; i < ticks; i++) {
        frame++;
        const stepping = performance.now();
        for (const server of servers) server.step();
        const advancing = performance.now();
        for (const { client } of replicas) client.advance();
        serverStepMs += advancing - stepping;
        clientAdvanceMs += performance.now() - advancing;
      }
      const flushing = performance.now();
      for (const server of servers) server.flush();
      const flushed = performance.now();
      await Promise.all(delivered);
      const end = performance.now();
      if (round > warmup) samples.push({
        roundMs: end - start, clientPredictMs: predicted - predicting, commitWaitMs: committed - predicted,
        serverReceiveMs: upstream.receiveMs, serverStepMs, serverFlushMs: flushed - flushing,
        deliveryMs: end - flushed, clientReceiveMs: downstream.receiveMs, clientAdvanceMs,
        upstreamFrames: upstream.frames, upstreamBytes: upstream.bytes,
        downstreamFrames: downstream.frames, downstreamBytes: downstream.bytes,
      });
      for (const { server, client, issue } of replicas) {
        assert.equal(client.frame, frame);
        assert.equal(client.revision, server.revision);
        assert.equal(client.pending, 0);
        assert.equal(client.model.byId.get(issue).label, title);
      }
    }
    const wallMs = performance.now() - started;
    for (const server of servers) {
      assert.equal(server.watchers, clients);
      assert.equal(server.world.frame, frame);
      if (month) assert.equal(server.world.economy().day, City.economy.days);
      assert.deepEqual(server.world.errors, []);
    }
    for (const { server, client } of replicas) {
      assert.deepEqual(client.errors, []);
      assert.deepEqual(client.data(), server.data());
      assert.deepEqual(client.economy(), server.world.economy());
    }
    const simulatedMs = rounds * roundMs;
    return {
      scenario: month ? "random-town-month" : "random-town", commit: City.commit, node: process.version,
      recipe, clientsPerRepo: clients, replicas: replicas.length, peakRssKiB: process.resourceUsage().maxRSS,
      warmup, rounds, ticksPerRound: ticks, simulatedMs, wallMs: round3(wallMs), speedup: round3(simulatedMs / wallMs),
      transactions: rounds * replicas.length,
      probes: Object.fromEntries(Object.keys(samples[0]).map(key => [key, summary(samples.map(s => s[key]))])),
    };
  } finally {
    mock.timers.reset();
    for (const { client } of replicas) client.close();
    for (const server of servers) server.close();
    for (const port of ports) port.close();
  }
}

const watchdog = setTimeout(() => { throw new Error(`Replication stalled at frame ${frame}`); }, 60000);
try {
  console.log(JSON.stringify(await benchmark()));
} finally {
  clearTimeout(watchdog);
}
