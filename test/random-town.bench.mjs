// Opt in with npm run --silent perf. Keep stdout to one JSON report.
// --days switches to the long-horizon probe: compact JSON lines per seed (and a mean) instead of replication timing.
import assert from "node:assert/strict";
import { mock } from "node:test";
import { parseArgs } from "node:util";
import City from "../public/engine/city.js";
import { enableStarters, randomWorld } from "../public/random-world.js";
import { checkApprovals } from "../scripts/check-approvals.mjs";

const policies = {
  standard: { requiredReviewers: 1 },
  paired: { requiredReviewers: 2 },
  "slow-ci": { requiredReviewers: 2, buildMinutes: 20, flakePercent: 50, conflictPercent: 60 },
  manual: { requiredReviewers: 1, meetings: [{ start: 600, minutes: 45 }, { start: 840, minutes: 15 }] },
};
const { values } = parseArgs({ options: {
  seed: { type: "string" },
  repos: { type: "string" },
  clients: { type: "string" },
  playbooks: { type: "string" },
  rounds: { type: "string" },
  month: { type: "boolean" },
  days: { type: "string" },
  ci: { type: "boolean" },
  policy: { type: "string" },
  game: { type: "string" },
  disable: { type: "string" },
  stale: { type: "string" },
  stall: { type: "string" },
  trace: { type: "boolean" },
} });
function integer(key, min, max, value = values[key]) {
  const n = Number(value);
  assert.ok(/^\d+$/.test(value) && Number.isSafeInteger(n) && n >= min && n <= max,
    `--${key} must be an integer from ${min} to ${max}`);
  return n;
}

const probing = values.days !== undefined;
assert.ok(probing || ["ci", "policy", "game", "disable", "stale", "stall", "trace"].every(key => values[key] === undefined),
  "--ci, --policy, --game, --disable, --stale, --stall and --trace need --days");
const seeds = (values.seed ?? (probing ? "1" : "42")).split(",").flatMap(part => {
  const [a, b = a] = part.split("-").map(value => integer("seed", 0, 0xffffffff, value));
  assert.ok(b >= a && b - a < 1000, "--seed ranges are low-high with at most 1000 seeds");
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
});
assert.ok(probing || seeds.length === 1, "--seed lists and ranges need --days");
const mode = values.playbooks, names = Object.keys(policies);
const policyAt = index => mode === "mixed" ? names[index % names.length] : mode;
assert.ok(mode === undefined || mode === "mixed" || Object.hasOwn(policies, mode),
  `--playbooks must be mixed or one of ${names.join(", ")}`);
const month = !probing && (values.month || !!mode);
assert.ok(!month || values.rounds === undefined, "--rounds cannot be used with --month or --playbooks");
const repos = probing && values.repos === undefined ? 1 : integer("repos", 1, 1000, values.repos ?? "10");
const clients = values.clients === undefined ? (mode ? 1 : 2) : integer("clients", 1, mode ? 1 : 16);
const rounds = month ? City.economy.days : values.rounds === undefined ? 100 : integer("rounds", 1, 10000);
const warmup = month ? 0 : 10;
const recipe = { seed: seeds[0], repos, size: repos * (mode ? 5 : 10), affinity: 50, experience: 50, workload: 2 };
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

// Long-horizon probe of seeded towns with all starter playbooks. It exits 1 on exceptions, errors or non-finite
// numbers. Stalls and stale pull requests are findings to explain: a red check with no rerun policy stays red.
function probeTowns() {
  const days = integer("days", 1, 10000), stall = integer("stall", 1, 10000, values.stall ?? "10");
  const staleDays = integer("stale", 1, 10000, values.stale ?? "2"), overrides = JSON.parse(values.policy ?? "{}");
  assert.ok(overrides && typeof overrides === "object" && !Array.isArray(overrides), "--policy must be a JSON object of simulation settings");
  const disabled = values.disable?.split(",").filter(Boolean) ?? [];
  // Game options such as {"production":{},"debt":true,"weather":true}; production adds a deployment airport.
  const extra = JSON.parse(values.game ?? "{}");
  assert.ok(extra && typeof extra === "object" && !Array.isArray(extra), "--game must be a JSON object of game options");
  const perDay = Math.round(City.economy.dayLength / step), hour = Math.max(1, Math.round(perDay / 24));
  const label = reason => String(reason ?? "?").replace(/\b[\w-]*?\d+\b/g, "N");
  const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  const top = map => [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 2)
    .map(([key, n]) => `${key} (${n})`).join(", ") || null;
  const nonFinite = (value, path, out) => {
    if (typeof value === "number" && !Number.isFinite(value)) out.push(path);
    else if (value && typeof value === "object" && out.length < 3) for (const [k, v] of Object.entries(value)) nonFinite(v, `${path}.${k}`, out);
    return out;
  };
  function probe(seed) {
    const towns = [], idle = [];
    let repairs = 0, ownRepairs = 0, busy = 0, waiting = 0, lastIdle = 0, maxTickMs = 0, exception = null;
    while (towns.length < repos) {
      const town = randomWorld({ seed, repos, size: repos * 6, affinity: 50, experience: 50, workload: 2 }, towns.length + 1);
      for (const { data, game } of [town, ...town.neighbors]) {
        const policy = policyAt(towns.length);
        if (values.ci) data.runs = [{ id: "ci", status: "success" }];
        Object.assign(game.simulation, policies[policy], overrides);
        Object.assign(game, extra);
        if (extra.production && !data.deployments?.length) data.deployments = [{ id: "production", environment: "production", status: "success" }];
        if (policy === "manual") for (const d of Object.values(game.simulation.developers)) d.sessionLimit = 0;
        const world = City.createWorld(data, { ...game, step });
        enableStarters(world);
        for (const id of disabled) world.playbooks.disable(id);
        world.on("playbook:claimed", e => {
          if (e.action !== "repair") return;
          const work = world.model.byId.get(e.target)?.work;
          repairs++;
          if (e.owner === work?.authorId || e.owner === work?.sponsor) ownRepairs++;
        });
        towns.push({ world, merges: 0, lastMerge: 0, changed: new Map() });
      }
    }
    const started = performance.now();
    try {
      for (let day = 1; day <= days; day++) {
        const reasons = new Map();
        for (let t = 1; t <= perDay; t++) {
          for (const { world } of towns) {
            const t0 = performance.now();
            world.step();
            maxTickMs = Math.max(maxTickMs, performance.now() - t0);
          }
          if (t % hour) continue;
          let on = 0, idleNow = 0;
          for (const { world } of towns) for (const id of world.playbooks.roster()) {
            const status = world.playbooks.status(id), reason = status?.paused ?? status?.reason;
            if (!status || reason === "Off shift") continue;
            on++;
            if (status.doing || status.sessions.length) busy++;
            else { idleNow++; count(reasons, label(reason)); }
          }
          waiting += idleNow;
          if (on) lastIdle = idleNow;
        }
        idle.push(reasons);
        for (const town of towns) {
          const items = town.world.model.entities, merges = items.filter(e => e.kind === "pull" && e.state === "merged").length;
          if (merges > town.merges) town.lastMerge = day;
          town.merges = merges;
          for (const e of items) if (e.kind === "pull" && e.state === "open") {
            const key = JSON.stringify([e.checks, e.review, e.size, e.work?.head]);
            if (town.changed.get(e.id)?.key !== key) town.changed.set(e.id, { key, day });
          }
        }
        if (values.trace) console.log(JSON.stringify({ seed, day, merges: towns.reduce((n, t) => n + t.merges, 0),
          openPulls: towns.reduce((n, t) => n + t.world.model.entities.filter(e => e.kind === "pull" && e.state === "open").length, 0),
          idle: lastIdle, idleTop: top(reasons) }));
      }
    } catch (error) {
      exception = String(error?.stack ?? error).split("\n").slice(0, 2).join(" ").slice(0, 200);
    }
    const waits = new Map(), recent = new Map(), errors = [], nan = [], stats = { merges: 0, reviews: 0, submissions: 0 };
    let entities = 0, openIssues = 0, openPulls = 0, red = 0, stale = 0, coins = 0, npcs = 0;
    const authors = new Map(), community = { arrivals: 0, contributors: 0, oneTime: 0, returning: 0, merged: 0, closed: 0,
      abandoned: 0, unanswered: 0, responded: 0, responseHours: 0 };
    let communal = false;
    const organizations = [], populations = [];
    const ops = { deployments: 0, incidents: 0, requests: 0, failed: 0, frozenHours: 0, debt: 0 };
    let operated = false;
    for (const { world, changed } of towns) {
      const items = world.model.entities, board = world.playbooks.snapshot();
      const open = items.filter(e => e.kind === "pull" && e.state === "open");
      entities += items.length;
      openIssues += items.filter(e => e.kind === "issue" && e.state === "open").length;
      openPulls += open.length;
      red += open.filter(e => e.checks === "failure").length;
      stale += open.filter(e => days - (changed.get(e.id)?.day ?? days) >= staleDays).length;
      for (const e of open) count(waits, label(world.playbooks.inspect(e.id)?.reason));
      for (const key of Object.keys(stats)) stats[key] += board.stats[key] ?? 0;
      for (const e of items) if (e.kind === "pull" && e.state === "merged") count(authors, e.work?.authorId ?? e.work?.sponsor ?? e.author);
      const c = board.community;
      if (board.adoption) populations.push(board.adoption.metrics);
      if (board.organization) {
        const { active, coverage, redundancy, churn, truckFactor, density } = board.organization.metrics;
        organizations.push({ active, coverage, redundancy, churn, truckFactor, density, invested: board.organization.invested });
      }
      if (c) {
        communal = true;
        community.arrivals += c.arrivals.issue + c.arrivals.pull;
        for (const key of ["contributors", "oneTime", "returning"]) community[key] += c[key];
        for (const key of ["merged", "closed", "abandoned", "unanswered"]) community[key] += c.outcomes[key];
        community.responded += c.firstResponseHours.responded;
        community.responseHours += (c.firstResponseHours.median ?? 0) * c.firstResponseHours.responded;
      }
      const p = world.production;
      if (p) {
        operated = true;
        ops.deployments += p.metrics.deployments;
        ops.incidents += p.incidents.length;
        const { metrics } = world.productionTruth();
        ops.requests += metrics.requests;
        ops.failed += metrics.failed;
        ops.frozenHours += p.metrics.frozenHours;
      }
      ops.debt += world.model.debt?.principal ?? 0;
      coins += board.payroll.available;
      npcs += world.playbooks.roster().length;
      errors.push(...world.errors.map(String), ...(board.error ? [String(board.error)] : []));
      nonFinite(City.toState(world.model), "data", nan);
      nonFinite(board, "board", nan);
    }
    for (const day of idle.slice(-stall)) for (const [key, n] of day) recent.set(key, (recent.get(key) ?? 0) + n);
    const stalled = days >= stall ? towns.filter(t => days - t.lastMerge >= stall).length : 0;
    // Share of merged pull requests by the most prolific fifth of their authors (residents and outside contributors).
    const merged = [...authors.values()].sort((a, b) => b - a), all = merged.reduce((n, k) => n + k, 0);
    const heroShare = all ? round3(merged.slice(0, Math.ceil(merged.length / 5)).reduce((n, k) => n + k, 0) / all) : 0;
    const settled = community.merged + community.closed + community.abandoned;
    return {
      seed, repos, days, ci: !!values.ci, ...(mode && { policy: mode }), wallMs: Math.round(performance.now() - started),
      maxTickMs: Number(maxTickMs.toFixed(1)), entities, openIssues, openPulls, red, stale, ...stats,
      repairs, ownRepairShare: repairs ? round3(ownRepairs / repairs) : 0, utilization: busy + waiting ? round3(busy / (busy + waiting)) : 0,
      coins, npcs, heroShare, ...(populations.length && { populations }), ...(organizations.length && { organizations }), ...(communal && { community: community.arrivals, contributors: community.contributors,
        oneTimeShare: community.contributors ? round3(community.oneTime / community.contributors) : 0,
        returning: community.returning, outsideMerged: community.merged,
        abandonShare: settled ? round3(community.abandoned / settled) : 0, unanswered: community.unanswered,
        responseHours: community.responded ? round3(community.responseHours / community.responded) : 0 }),
      ...(operated && { deployments: ops.deployments, incidents: ops.incidents, frozenHours: ops.frozenHours,
        uptime: ops.requests ? round3(1 - ops.failed / ops.requests) : 1 }), ...(ops.debt && { debt: ops.debt }),
      idle: lastIdle, idleTop: top(recent), waitTop: top(waits), stalled,
      errors: errors.length, ...(errors.length && { error: errors[0].slice(0, 160) }), nan: nan.length, ...(nan.length && { nanAt: nan[0] }),
      ...(exception && { exception }),
    };
  }
  let failed = false;
  const rows = [];
  mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  try {
    for (const seed of seeds) {
      const row = probe(seed);
      failed ||= !!row.exception || row.errors > 0 || row.nan > 0;
      rows.push(row);
      console.log(JSON.stringify(row));
    }
  } finally {
    mock.timers.reset();
  }
  if (rows.length > 1) console.log(JSON.stringify({ mean: Object.fromEntries(Object.entries(rows[0])
    .filter(([key, value]) => typeof value === "number" && !["seed", "repos", "days"].includes(key))
    .map(([key]) => [key, round3(rows.reduce((n, row) => n + Number(row[key] ?? 0), 0) / rows.length)])) }));
  return failed ? 1 : 0;
}

let watchdog;
if (probing) process.exitCode = probeTowns();
else {
  watchdog = setTimeout(() => { throw new Error(`Replication stalled at frame ${frame}`); }, 60000);
  try {
    console.log(JSON.stringify(await benchmark()));
  } finally {
    clearTimeout(watchdog);
  }
}
