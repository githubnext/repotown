// Opt in with npm run --silent perf. Keep stdout to one JSON report.
import assert from "node:assert/strict";
import { mock } from "node:test";
import { parseArgs } from "node:util";
import City from "../public/engine/city.js";
import { enableStarters, randomWorld } from "../public/random-world.js";

const policies = {
  standard: { requiredReviewers: 1 },
  paired: { requiredReviewers: 2 },
  "slow-ci": { requiredReviewers: 2, buildMinutes: 20, flakePercent: 50, conflictPercent: 60 },
  manual: { requiredReviewers: 1, meetings: [{ start: 600, minutes: 45 }, { start: 840, minutes: 15 }] },
};
const { values } = parseArgs({ options: {
  seed: { type: "string", default: "42" },
  repos: { type: "string", default: "10" },
  clients: { type: "string" },
  playbooks: { type: "string" },
  rounds: { type: "string" },
  month: { type: "boolean" },
} });
function integer(key, min, max) {
  const value = values[key], n = Number(value);
  assert.ok(/^\d+$/.test(value) && Number.isSafeInteger(n) && n >= min && n <= max,
    `--${key} must be an integer from ${min} to ${max}`);
  return n;
}

const mode = values.playbooks, names = Object.keys(policies);
const policyAt = index => mode === "mixed" ? names[index % names.length] : mode;
assert.ok(mode === undefined || mode === "mixed" || Object.hasOwn(policies, mode),
  `--playbooks must be mixed or one of ${names.join(", ")}`);
const month = values.month || !!mode;
assert.ok(!month || values.rounds === undefined, "--rounds cannot be used with --month or --playbooks");
const repos = integer("repos", 1, 1000);
const clients = values.clients === undefined ? (mode ? 1 : 2) : integer("clients", 1, mode ? 1 : 16);
const rounds = month ? City.economy.days : values.rounds === undefined ? 100 : integer("rounds", 1, 10000);
const warmup = month ? 0 : 10;
const recipe = { seed: integer("seed", 0, 0xffffffff), repos, size: repos * (mode ? 5 : 10), affinity: 50, experience: 50, workload: 2 };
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

function checkApprovals(world) {
  const votes = new Map();
  world.on("pull:reviewed", ({ id, by, verdict }) => {
    if (verdict !== "approved") return;
    if (!votes.has(id)) votes.set(id, new Set());
    votes.get(id).add(by);
  });
  world.on("pull:repaired", ({ id }) => votes.delete(id));
  world.on("pull:merged", ({ id }) => {
    assert.ok(votes.get(id)?.size >= world.game.simulation.requiredReviewers, `${id} merged without required reviews`);
    votes.delete(id);
  });
}

function playbookResults(servers) {
  const results = {};
  for (const [i, { world }] of servers.entries()) {
    const policy = policyAt(i);
    const group = results[policy] ??= { overrides: policies[policy], repos: 0, npcs: 0, issues: 0, openPulls: 0, stats: {} };
    const { stats, error, payroll } = world.playbooks.snapshot();
    assert.equal(error, null);
    assert.equal(payroll.issued, payroll.available + payroll.reserved + payroll.paid + payroll.expired);
    const pulls = world.model.entities.filter(e => e.kind === "pull");
    assert.equal(pulls.length, stats.submissions);
    assert.ok(pulls.every(p => world.model.byId.get(p.closes)?.kind === "issue"));
    assert.equal(new Set(pulls.map(p => p.closes)).size, pulls.length);
    assert.equal(pulls.filter(e => e.state === "merged").length, stats.merges);
    assert.ok(stats.reviews >= stats.merges * world.game.simulation.requiredReviewers);
    group.repos++;
    group.npcs += world.playbooks.roster().length;
    group.issues += world.model.entities.filter(e => e.kind === "issue").length;
    group.openPulls += pulls.filter(e => e.state === "open").length;
    for (const [key, n] of Object.entries(stats)) group.stats[key] = (group.stats[key] ?? 0) + n;
  }
  return results;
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
        const policy = policyAt(servers.length);
        if (policy) {
          data.runs = [{ id: "ci", status: "success" }];
          // Keep the full month's issue-to-PR links for the submission audit.
          game.closedIssueRetentionDays = 0;
          Object.assign(game.simulation, policies[policy]);
          if (policy === "manual") for (const d of Object.values(game.simulation.developers)) d.sessionLimit = 0;
        } else {
          for (const person of data.people) person.script = "wander";
        }
        const server = City.createServer(data, { ...game, step }, { rate: 10, playbooks: !!mode });
        servers.push(server);
        if (policy) {
          enableStarters(server.world);
          checkApprovals(server.world);
          if (servers.length > 1) continue;
        }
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
      const writes = replicas.map(({ client, issue }) => client.transact(mode
        ? [{ op: "emit", type: "daily:check", detail: { day: round } }]
        : [{ op: "merge", key: `issues/${issue}`, value: { title } }]));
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
        if (!mode) assert.equal(client.model.byId.get(issue).label, title);
      }
    }
    const wallMs = performance.now() - started;
    for (const server of servers) {
      assert.equal(server.watchers, mode && server !== servers[0] ? 0 : clients);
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
      scenario: mode ? "random-town-playbooks" : month ? "random-town-month" : "random-town", commit: City.commit, node: process.version,
      recipe, ...(mode ? { mode, policies: playbookResults(servers) } : { clientsPerRepo: clients }),
      replicas: replicas.length, peakRssKiB: process.resourceUsage().maxRSS,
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
