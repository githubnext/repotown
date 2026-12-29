import assert from "./assert.js";
import RepoTown from "../index.js";
import { ENGINES } from "../catalog.js";
import { DAY as GAME_DAY } from "../economy.js";
import { saveOf } from "../picker.js";
import { eligible, seat } from "../playbooks/board.js";
import { compare } from "../playbooks/manifest.js";
import { runs } from "../playbooks/runners.js";
import { DAY, developer } from "../playbooks/settings.js";
import { toState } from "../workflow.js";
import { checkApprovals } from "./check-approvals.js";
import { defaults, horizon, timedCI } from "./extension-design.js";
import { recipeWorkload } from "./extension-recipe-study.js";
import { capacityStudy } from "./extension-capacity-study.js";
import { decompositionStudy } from "./extension-decomposition-study.js";
import { mean, nearestRank, sum } from "../experiment-statistics.js";

const ticks = GAME_DAY / horizon.step;
const book = name => RepoTown.playbooks.find(b => b.id === `town.${name}`);
const json = x => JSON.parse(JSON.stringify(x));
// A restored diagnostic log may number observations differently. Compare
// authoritative work and choices, not references into the observation ring.
const authoritative = x => JSON.parse(JSON.stringify(x, (key, value) => key === "cause" ? undefined : value));

export function cohort(ids, times, stillOpen, end) {
  const served = ids.filter(id => times.has(id)).map(id => times.get(id) - horizon.start).sort((a, b) => a - b);
  const waiting = ids.filter(id => !times.has(id) && stillOpen.has(id)).length;
  const unserved = ids.length - served.length, age = end - horizon.start;
  const capped = served.concat(Array(unserved).fill(age));
  return { served: served.length, unserved, waiting, abandoned: unserved - waiting, waitingAge: waiting ? age : null,
    cappedSeconds: mean(capped), cappedP90: nearestRank(capped, .9),
    servedP50: nearestRank(served, .5), servedP90: nearestRank(served, .9) };
}

export function checkCut(saved, snapshot) {
  const { payroll, ledger, integration, now } = saved;
  assert.equal(snapshot.error, null);
  assert.equal(payroll.issued, payroll.available + payroll.reserved + payroll.paid + payroll.expired);
  assert.equal(payroll.reserved, sum(saved.jobs.map(([, j]) => j.pay)));
  for (const row of Object.values(ledger)) {
    assert.equal(row.initial + row.regressions, row.removed + row.escaped + row.pending);
    assert.equal(row.test + row.review, row.removed + row.knownPending + row.knownEscaped);
    assert(row.knownEscaped <= row.escaped && row.knownPending <= row.pending &&
      row.knownWithdrawn <= row.withdrawn && row.withdrawn <= row.pending);
  }
  if (integration) {
    const { stats, requests, queue } = integration;
    assert.equal(stats.requested, requests.length + queue.length + stats.removed + stats.landed);
  }
  const live = runs({ ...saved, items: new Map(saved.items), jobs: new Map(saved.jobs), branchRuns: new Map(saved.branchRuns) });
  if (saved.config?.runnerSlots) assert(live.filter(r => r.start != null).length <= saved.config.runnerSlots);
  assert.equal(new Set(live.map(r => r.serial)).size, live.length);
  for (const [kind, count] of Object.entries(snapshot.runners)) {
    const active = live.filter(r => r.kind === kind && r.start != null);
    assert.equal(count.running, active.length);
    assert.equal(count.queued, live.filter(r => r.kind === kind && r.start == null).length);
    assert.equal(count.requested, count.queued + count.running + count.completed + count.cancelled);
    assert.equal(count.seconds, count.service + count.wasted + sum(active.map(r => now - r.start)));
  }
}

function checkPublicCut(pipeline, saved, snapshot, production) {
  const { stock } = pipeline, { payroll, integration, jobs } = saved;
  const pulls = saved.items.map(([, item]) => item).filter(p => p.kind === "pull");
  const runners = Object.values(snapshot.runners);
  const expected = {
    open: pulls.length,
    humanSeats: sum(pulls.filter(p => p.managed).map(p => Math.max(0, p.humanGoal - p.votes.length))),
    humanClaims: jobs.filter(([, job]) => job.action === "review").length,
    ciQueued: sum(runners.map(row => row.queued)), ciRunning: sum(runners.map(row => row.running)),
    requests: integration?.requests.length ?? null, entries: integration?.queue.length ?? null,
    deployRequests: production?.pending.ordinary ?? null, emergency: production?.pending.emergency ?? null,
    deployBatches: production ? Number(production.pending.ordinary > 0) : null,
    available: payroll.available, reserved: payroll.reserved, paid: payroll.paid, expired: payroll.expired,
  };
  for (const [key, value] of Object.entries(expected)) assert.equal(stock[key], value, `Wrong public ${key} at ${saved.now}`);
}

function integrationMetrics(saved, snapshot, highRisk) {
  const { integration, now } = saved, { runners } = snapshot;
  const counts = Object.values(runners);
  const busy = sum(counts.map(c => c.seconds)), slots = saved.config.runnerSlots;
  const waiting = integration?.requests ?? [];
  const metrics = {
    busySeconds: busy, slotSeconds: slots ? slots * horizon.seconds : null,
    utilization: slots ? busy / (slots * horizon.seconds) : null,
    runnerWait: sum(counts.map(c => c.wait)), wastedSeconds: sum(counts.map(c => c.wasted)),
    groupWaste: runners.group.wasted, rebuilds: integration?.stats.rebuilds ?? 0,
    timeouts: integration?.stats.evictions.timeout ?? 0, pushes: runners.push.requested,
    oldestRequest: waiting.length ? now - Math.min(...waiting.map(e => e.requestedAt)) : null,
    requests: integration?.stats.requested ?? 0, waitingRequests: waiting.length,
    admitted: integration?.queue.length ?? 0, removedRequests: integration?.stats.removed ?? 0,
    landed: integration?.stats.landed ?? 0,
    highRiskRequests: highRisk.length,
    highRiskP90: nearestRank(highRisk.map(({ landed, at }) => (landed ?? now) - at).sort((a, b) => a - b), .9),
  };
  for (const [kind, row] of Object.entries(runners))
    for (const [name, value] of Object.entries(row)) metrics[`${kind}_${name}`] = value;
  return metrics;
}

function overlapMetrics({ stats, overlaps, items }, startingPulls) {
  const metrics = { collisionSeconds: stats.collisionSeconds, collisionPerHead: stats.collisionSeconds / startingPulls,
    meetingSeconds: stats.meetingSeconds, rerouted: stats.rerouted, collisions: stats.collisions,
    openWithBurstHistory: items.filter(([, p]) => p.kind === "pull" && p.history.length).length };
  const entries = Object.entries(overlaps);
  for (const { index, name, values } of [{ index: 0, name: "pair", values: [-1, -.5, 0, .5, 1] },
    { index: 2, name: "age", values: [0, 1, 2] }]) {
    for (const value of values) {
      const rows = entries.filter(([key]) => Number(key.split(":")[index]) === value);
      for (const field of ["exposed", "hits", "seconds"]) metrics[`${name}${value}_${field}`] = sum(rows.map(([, r]) => r[field]));
    }
  }
  assert.equal(sum(entries.map(([, row]) => row.seconds)), stats.collisionSeconds);
  assert.equal(sum(entries.map(([, row]) => row.hits)), stats.collisions);
  return metrics;
}

function reviewerMetrics(receipts) {
  const reviewers = new Map();
  for (const { owner } of receipts)
    reviewers.set(owner, (reviewers.get(owner) ?? 0) + 1);
  return { reviewers: reviewers.size,
    concentration: receipts.length ? sum([...reviewers.values()].map(n => (n / receipts.length) ** 2)) : null };
}

function assignmentMetrics(receipts, paths, expertise, departed) {
  const coverage = new Map([...paths].map(path => [path, new Set()]));
  for (const { owner, paths } of receipts) {
    if (owner !== departed) for (const path of paths) coverage.get(path)?.add(owner);
  }
  const thin = [...coverage.values()].filter(people => people.size < 2).length;
  return { meanExpertise: mean(expertise), expertiseSum: sum(expertise), reviewClaims: expertise.length,
    startingPaths: paths.size, unreviewedPaths: [...coverage.values()].filter(people => !people.size).length,
    thinPaths: thin, thinShare: thin / paths.size, ...reviewerMetrics(receipts) };
}

function observer() {
  let last = 0, peakRows = 0, gaps = 0, bytes = 0, samples = 0, missingRows = 0, previous = null;
  return {
    sample(pipeline) {
      assert(pipeline, "Explanation capture unavailable");
      const text = JSON.stringify(pipeline);
      assert(!/"(?:bugs|quality|ledger|truth|prompt|ticket|files|raw|work)"\s*:/.test(text), "Private pipeline data");
      bytes += new TextEncoder().encode(text).length;
      samples++;
      peakRows = Math.max(peakRows, pipeline.rows.length);
      for (const row of pipeline.rows) {
        if (row.seq <= last) continue;
        if (row.seq !== last + 1) {
          assert(pipeline.evicted || pipeline.omitted.rows, "Unmarked explanation gap");
          gaps++;
          missingRows += row.seq - last - 1;
          previous = null;
        }
        if (previous) assert.deepEqual(row.before, previous, `Stock drift at ${row.seq}`);
        previous = { ...(row.reset ?? row.before) };
        for (const [key, change] of Object.entries(row.delta)) previous[key] += change;
        last = row.seq;
      }
      if (last) assert.deepEqual(previous, pipeline.stock);
    },
    metrics: () => ({ samples, gaps, missingRows, peakRows, bytes, bytesPerSample: samples ? bytes / samples : null }),
  };
}

function prepare(seed, options, workload) {
  const { experiment, layout, simultaneous, turnover: _turnover, slowWatch: _slow, burst,
    timing, mapping, tailCap, distribution, reviewPriority = 12, triage, capacity, intensity, dispatch,
    profile: _profile, sessions, humans, ...policy } = options;
  if (experiment === "capacity") return capacityStudy(seed, workload, { capacity, intensity, dispatch, reviewPriority, ...policy }, book);
  if (experiment === "decomposition") return decompositionStudy(seed, workload, options, book);
  const town = experiment === "recipe" ? recipeWorkload(seed, workload, { timing, mapping, tailCap, distribution }) : workload(false, 24);
  const { people, developers, pulls } = town;
  const fixed = layout === "disjoint" || layout === "shared";
  if (layout) assert(fixed && experiment === "overlap");
  if (simultaneous || fixed) policy.weeklyCoins = 0;
  if (fixed) for (const p of pulls) {
    p.work.domain = "ui";
    p.work.regions = ["a", "b"].map(r => layout === "disjoint" ? `${r}-${p.id}` : r);
    p.size = 160;
  }
  const recovery = experiment === "recovery-policy";
  if (recovery) for (const person of Object.values(developers)) person.sessionLimit = sessions;
  if (experiment === "integration" || recovery) for (const p of pulls) delete p.checks;
  const input = { name: "sample/review", host: false, people, pulls, issues: fixed || simultaneous ? [] : town.issues,
    runs: experiment === "integration" || recovery ? timedCI : [{ id: "ci", status: "success" }],
    ...(burst && { deployments: [{ id: "site" }] }) };
  const game = { seed: town.seed ?? seed, step: horizon.step,
    ...(burst && { production: { weather: "clear", delay: 0, baseline: .02, betaStress: 6, sample: 1 } }),
    simulation: { developers, ...defaults, meetings: [{ start: 540, minutes: 20 }], ...policy } };
  const server = experiment === "explanation" ? RepoTown.createServer(input, game, { playbooks: true }) : null;
  const world = server?.world ?? RepoTown.createWorld(input, game);
  const roster = world.playbooks.roster();
  function enable(board, exclude = null) {
    const remaining = ids => ids.filter(id => id !== exclude).slice(0, humans);
    board.enable(book("review"), remaining(town.reviewers ?? roster).map(id => ({ id, priority: reviewPriority })));
    if (triage) {
      const rerun = structuredClone(book("triage"));
      const rule = rerun.contributes.at(-1).rule;
      delete rule.when;
      rule.model = { version: 1, preferenceOffset: [[-1, 50], [1, 50]], startDelayMinutes: [[0, 50], [1, 50]],
        workMinutes: [[5, 50], [10, 50]], outcome: [["rerun", 95], ["inconclusive", 5]] };
      board.enable(rerun, recovery ? remaining(roster).map(id => ({ id, priority: 60 })) : remaining(roster));
    }
    for (const action of ["repair", "code", "delegate"])
      board.enable(book(action), remaining(action === "delegate" ? town.delegates ?? roster : roster));
  }
  enable(world.playbooks);
  return { world, server, input, game, enable, metrics: town.metrics };
}

function busiest(seed, options, workload) {
  const { world } = prepare(seed, { ...options, reviewerPolicy: "board" }, workload);
  for (let i = 0; i < 2 * ticks; i++) world.step();
  const { receipts } = world.playbooks.save();
  assert.equal(world.errors.length, 0, JSON.stringify(world.errors));
  const count = id => receipts.filter(r => r.owner === id).length;
  return world.playbooks.roster().sort((a, b) => count(b) - count(a) || compare(a, b))[0];
}

function scriptedInput(world, options, tick, input) {
  if (options.layout && tick % (ticks / 4) === 1) {
    const data = toState(world.model);
    data.pulls.find(p => p.id === input.pulls[Math.floor(tick * 4 / ticks)].id).state = "merged";
    world.update(data);
  }
  if (!options.burst) return;
  if (tick === 0) for (let i = 0; i < 20; i++) {
    world.playbooks.request(input.people[i % input.people.length].id,
      { source: "question", target: input.pulls[i].id, activity: "help", urgency: "urgent", seconds: 300 });
  }
  if (tick === 1) {
    const data = toState(world.model);
    data.pulls[0].checks = "failure";
    world.update(data);
    world.setWeather("storm");
  }
  if (tick === 8) world.setWeather("clear");
}

export function runExtension(seed, options, workload, trace) {
  const { experiment, turnover, burst, explain, slowWatch, layout } = options;
  const { world, server, game, input, enable, metrics: fixture, study } = prepare(seed, options, workload);
  const board = world.playbooks, { pulls } = input;
  const ids = pulls.map(p => p.id), agents = new Set(pulls.filter(p => ENGINES.includes(p.author)).map(p => p.id));
  const paths = new Set(pulls.flatMap(p => p.work.regions.map(r => JSON.stringify([input.name, p.work.domain, r]))));
  const departed = turnover ? busiest(seed, options, workload) : null;
  const first = new Map(), merged = new Map(), claims = new Map(), expertise = [];
  const highRisk = [], waiting = new Map();
  world.on("merge_queue:requested", e => {
    if (e.risk < 4) return;
    const request = { at: e.at };
    waiting.set(JSON.stringify(e.H), request);
    highRisk.push(request);
  });
  world.on("merge_queue:removed", e => waiting.delete(JSON.stringify(e.H)));
  const watch = observer();
  const subscription = server?.watch({ clientId: "study" }, delta => {
    if (delta.pipeline) watch.sample(delta.pipeline);
  });
  const closures = { scope: 0, process: 0, defect: 0, unknown: 0 };
  let cancellations = 0, votes = 0, agentSeconds = 0, paid = 0;
  checkApprovals(world);
  world.on("playbook:claimed", e => {
    const key = seat(e.action, e.target);
    assert(!claims.has(key), `Double claim on ${key}`);
    claims.set(key, e);
    if (e.action === "review" && e.arbitration) expertise.push(e.arbitration.E);
  });
  function settle(e) {
    const key = seat(e.action, e.target), claim = claims.get(key);
    assert(claim && claim.owner === e.owner, `Invalid settlement on ${key}`);
    claims.delete(key);
    if (e.type === "playbook:cancelled") return cancellations++;
    assert.equal(e.pay, claim.pay);
    paid += e.pay;
    if (e.action !== "review") return;
    if (!first.has(e.target)) first.set(e.target, e.time);
    if (agents.has(e.target)) agentSeconds += e.reviewSeconds;
  }
  world.on("playbook:completed", settle);
  world.on("playbook:cancelled", settle);
  world.on("pull:reviewed", e => { if (e.verdict === "approved") votes++; });
  world.on("playbook:closed", e => closures[e.reason]++);
  world.on("playbook:merged", e => {
    assert(!merged.has(e.target));
    merged.set(e.target, e.time);
    const request = waiting.get(JSON.stringify(e.H));
    if (request) {
      request.landed = e.time;
      waiting.delete(JSON.stringify(e.H));
    }
  });
  let actions = 0;
  if (trace || experiment === "explanation") world.on("*", e => {
    if (/^(playbook:|pull:|merge_group:|merge_queue:|comment:|production:)/.test(e.type)) {
      actions++;
      trace?.push(e);
    }
  });
  const cpu = experiment === "explanation" && globalThis.process?.cpuUsage();
  let shadow, saved, snapshot;
  const days = experiment === "decomposition" ? game.simulation.objective.deadline / DAY : 5;
  for (let tick = 0; tick < days * ticks; tick++) {
    const submit = study?.batch(tick, merged.size, sum(Object.values(closures)));
    // Checkpoint after enrollment and at subsequent daily cuts, including mid-flight work.
    // Production has its own worker state and is replayed from the input log.
    if (!burst && (tick === 1 || tick > 0 && tick % ticks === 0)) {
      const checkpoint = json(saveOf(world));
      shadow = RepoTown.createWorld(checkpoint.data, game, { lots: checkpoint.lots, playbookState: checkpoint.playbooks });
    }
    for (const w of shadow ? [world, shadow] : [world]) {
      if (tick === 2 * ticks && departed) enable(w.playbooks, departed);
      scriptedInput(w, options, tick, input);
      if (submit?.length) {
        const data = toState(w.model);
        data.pulls.push(...structuredClone(submit));
        w.update(data);
      }
      w.step();
    }
    if (subscription) {
      if (!slowWatch || (tick + 1) % 20 === 0) subscription.ack();
      server.flush();
    }
    if ((tick + 1) % ticks) continue;
    snapshot = board.snapshot();
    saved = board.save();
    assert.equal(saved.now, horizon.start + (tick + 1) / ticks * DAY);
    checkCut(saved, snapshot);
    if (explain) checkPublicCut(world.pipeline, saved, snapshot, world.production);
    assert.equal(world.errors.length, 0, JSON.stringify(world.errors));
    if (shadow) {
      assert.equal(shadow.errors.length, 0, JSON.stringify(shadow.errors));
      const resumed = shadow.playbooks.save();
      if (saved.objective) assert.deepEqual(resumed.objective, saved.objective);
      for (const field of ["stats", "payroll", "ledger", "receipts", "items", "jobs", "integration", "pool", "trace"])
        assert.deepEqual(authoritative(resumed[field]), authoritative(saved[field]), `Reload drift in ${field}: ${seed}`);
    }
  }
  const openPulls = world.model.entities.filter(e => e.kind === "pull" && e.state === "open");
  const drafts = world.model.entities.filter(e => e.kind === "pull" && e.state === "draft" && ENGINES.includes(e.author)).length;
  const open = new Set(openPulls.map(p => p.id));
  const ctx = { ...saved, model: world.model };
  const eligibleUnserved = experiment === "routing" && saved.items.filter(([, p]) => p.kind === "pull" && p.managed && p.firstHumanAt == null &&
    board.roster().some(id => !eligible(ctx, developer(saved.config, id), p, "review"))).length;
  const { stats, payroll, flow, ledger, now } = snapshot;
  const principal = world.model.debt?.principal;
  const freezes = world.production?.metrics.freezes ?? 0;
  if (burst) assert(freezes, "Expected a production freeze");
  // Events are delivered one tick late; use only the frozen cut above for stock.
  world.step();
  assert.equal(world.errors.length, 0, JSON.stringify(world.errors));
  if (server) {
    assert.equal(!!watch.metrics().samples, !!explain, "Unexpected explanation availability");
    subscription.close();
    server.close();
  }
  assert.equal(merged.size, stats.merges);
  assert.equal(paid, payroll.paid);
  assert.equal(sum([...claims.values()].map(c => c.pay)), payroll.reserved);
  assert.equal(saved.receipts.length, stats.reviews);
  assert.equal(votes + stats.changes, stats.reviews);
  if (layout === "disjoint") assert.equal(stats.collisions, 0);
  if (trace && experiment === "explanation") trace.push({ stats, payroll, ledger, flow });
  const delivery = cohort(ids, merged, open, now), verdict = cohort(ids, first, open, now);
  const total = field => sum(Object.values(ledger).map(row => row[field]));
  const metrics = {
    startingPulls: ids.length, merges: stats.merges, managedMerges: stats.managedMerges, defectiveMerges: stats.defectiveMerges,
    clean: stats.managedMerges - stats.defectiveMerges, escaped: total("escaped"), pending: total("pending"),
    open: open.size, unsubmitted: input.issues.length - stats.submissions, submissions: stats.submissions,
    repairs: stats.repairs, reviews: stats.reviews, cancelled: cancellations, paid, reserved: payroll.reserved,
    ...delivery, ...Object.fromEntries(Object.entries(verdict).map(([k, v]) => [`verdict_${k}`, v])),
    ...(experiment === "integration" && integrationMetrics(saved, snapshot, highRisk)),
    ...(experiment === "recovery-policy" && { ...snapshot.recovery.metrics, retries: stats.retries,
      reviewSeconds: stats.reviewSeconds, utilization: snapshot.recovery.metrics.execution / (horizon.seconds * options.runnerSlots) }),
    ...(experiment === "overlap" && overlapMetrics(saved, ids.length)),
    ...(experiment === "assignment" && assignmentMetrics(saved.receipts, paths, expertise, departed)),
    ...(experiment === "routing" && {
      votes, changes: stats.changes, reviewSeconds: stats.reviewSeconds, botPosts: stats.botPosts, botReadSeconds: stats.botReadSeconds,
      botUndeliverable: stats.botUndeliverable, botDropped: stats.botDropped, botDeferred: stats.botDeferred, botAccepted: stats.botAccepted,
      startingAgents: agents.size, agentSeconds, secondsPerAgent: agentSeconds / agents.size,
      agentDrafts: drafts, ...Object.fromEntries(Object.entries(closures).map(([k, v]) => [`closed_${k}`, v])),
      eligibleUnserved, closed: stats.closed, replaced: stats.replaced,
      interruptions: sum(flow.map(r => r.interruptions)), recoverySeconds: sum(flow.map(r => r.recoverySeconds)),
    }),
    ...fixture,
    ...(study && { ...study.metrics(saved, snapshot, principal, first.size), concentration: reviewerMetrics(saved.receipts).concentration }),
    ...(experiment === "explanation" && { ...watch.metrics(), freezes, actions,
      peakRetained: saved.explanation?.rows.length ?? 0, evicted: saved.explanation?.evicted ?? 0 }),
  };
  for (const [key, value] of Object.entries(metrics)) assert(value === null || Number.isFinite(value), `Invalid ${key}`);
  if (!cpu) return { seed, experiment, metrics };
  const { user, system } = globalThis.process.cpuUsage(cpu);
  return { seed, experiment, metrics, cpuMicrosPerDay: (user + system) / 5 };
}
