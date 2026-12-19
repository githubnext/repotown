import assert from "node:assert/strict";
import RepoTown from "../src/engine/index.js";
import { DAY as GAME_DAY } from "../src/engine/economy.js";
import { draw } from "../src/engine/playbooks/manifest.js";
import { scheduledSeconds } from "../src/engine/playbooks/repairs.js";
import { runs } from "../src/engine/playbooks/runners.js";
import { DAY, sizeOf } from "../src/engine/playbooks/settings.js";
import { horizon, timedCI } from "./extension-design.mjs";

const ticks = GAME_DAY / horizon.step;
const step = DAY / ticks;
const sum = rows => rows.reduce((a, b) => a + b, 0);
function variation(rows) {
  const mean = sum(rows) / rows.length;
  return rows.length > 1 && mean ? Math.sqrt(sum(rows.map(x => (x - mean) ** 2)) / rows.length) / mean : null;
}
const reviewMinutes = [[15, 20], [120, 60], [240, 20]];
const meanSeconds = sum(reviewMinutes.map(([m, weight]) => m * 60 * weight / 100));

// External teams offer a daily batch. Tickets never depend on dispatch order,
// reviewer choices, CI completions or how many prior offers were accepted.
export function capacityInputs(seed) {
  function task(id, at) {
    const complexity = 1 + draw(3, seed, "complexity", id);
    const size = draw(100, seed, "review-demand", id) < 35 ? 120 : 60;
    const work = { domain: "ui", sponsor: "dev", priority: "maintenance",
      regions: Array.from({ length: complexity }, (_, i) => `${id}-${i}`) };
    return { at, seconds: complexity * step, value: complexity,
      pull: { id, author: "copilot", health: 60 + draw(36, seed, "agent-outcome", id), size, work } };
  }
  const initial = Array.from({ length: 6 }, (_, i) => task(`p${i}`, horizon.start));
  const incoming = Array.from({ length: 5 }, (_, day) => {
    const at = horizon.start + day * DAY + draw(7, seed, "arrivals", day, "time") * DAY / ticks;
    return Array.from({ length: 6 + draw(5, seed, "arrivals", day, "count") }, (_, i) => task(`a${day}-${i}`, at));
  }).flat();
  return { initial, incoming };
}

export function capacityStudy(seed, workload, { capacity, intensity, dispatch, reviewPriority, ...policy }, book) {
  const count = { low: 1, baseline: 2, high: 4 }[capacity];
  assert(count && [.5, 1, 2, 4].includes(intensity) && ["unbounded", "fixed", "adaptive"].includes(dispatch));
  const { initial, incoming } = capacityInputs(seed);
  const { people } = workload(false, 0);
  const reviewers = ["ada", "bea", "cam", "eli"].slice(0, count);
  const staff = [...reviewers, "dev"];
  const developers = Object.fromEntries(staff.map(id => [id, { skills: { ui: 85 }, team: "app" }]));
  const input = { name: "sample/capacity", host: false, people: people.filter(p => staff.includes(p.id)),
    pulls: initial.map(t => t.pull), issues: [], runs: timedCI };
  const game = { seed, step: horizon.step, simulation: { developers, meetings: [], ...policy } };
  const world = RepoTown.createWorld(input, game);
  const review = structuredClone(book("review"));
  const model = review.contributes.find(c => c.rule).rule.model;
  delete model.workHours;
  delete model.startDelayHours;
  model.workMinutes = reviewMinutes;
  model.startDelayMinutes = [[0, 80], [5, 20]];
  world.playbooks.enable(review, reviewers.map(id => ({ id, priority: reviewPriority })));
  world.playbooks.enable(book("repair"), ["dev"]);

  const submitted = [...initial], queued = new Map(), waiting = new Map(), active = new Set();
  const sizes = new Map(), posted = new Set(), substantive = new Set(), reviewed = new Set();
  let next = 0, open = initial.length, requestsForReview = 0, demandSeconds = 0, reviewWaitSeconds = 0;
  let queueRequests = 0, queueSeconds = 0, approvals = 0, silentApprovals = 0, productionSeconds = 0;
  let dispatchWait = 0, botSeconds = 0;
  let withdrawn = 0, initialBacklog;
  const arrivals = [], service = [], producing = new Map();
  world.on("playbook:posted", e => {
    posted.add(JSON.stringify(e.H));
    botSeconds += world.playbooks.settings.botDelayMinutes * 60;
  });
  world.on("playbook:checks", e => {
    const size = world.model.byId.get(e.target).size;
    if (e.checks === "pending") return;
    const changed = size - (sizes.get(e.target) ?? 0);
    sizes.set(e.target, size);
    if (e.checks !== "success") return;
    assert(!waiting.has(e.target));
    arrivals.push(e.time);
    demandSeconds += meanSeconds * sizeOf({ size: changed }) + world.playbooks.settings.manualMinutes * 60;
    requestsForReview++;
    waiting.set(e.target, e.time);
  });
  world.on("playbook:claimed", e => {
    if (e.action === "repair" && waiting.has(e.target)) {
      reviewWaitSeconds += e.time - waiting.get(e.target);
      waiting.delete(e.target);
      withdrawn++;
    }
    if (e.action !== "review") return;
    assert(waiting.has(e.target), `Missing request: ${e.target}`);
    reviewWaitSeconds += e.time - waiting.get(e.target);
    waiting.delete(e.target);
    active.add(e.target);
  });
  world.on("playbook:completed", e => {
    if (e.action !== "review") return;
    active.delete(e.target);
    service.push(e.reviewSeconds);
    reviewed.add(e.target);
    const approved = e.result === "Approved";
    if (approved) approvals++;
    if (approved && e.reviewSeconds <= 1800) silentApprovals++;
    else substantive.add(e.target);
  });
  world.on("pull:reviewed", e => {
    if (policy.agentReviewRoute === "mixed") assert(posted.has(JSON.stringify(e.H)), "Human preceded bot");
  });
  world.on("merge_queue:requested", e => {
    queueRequests++;
    queued.set(e.id, e.at);
  });
  function leave(id, at) {
    assert(queued.has(id));
    queueSeconds += at - queued.get(id);
    queued.delete(id);
  }
  world.on("merge_queue:removed", e => leave(e.id, e.at));
  world.on("playbook:merged", e => { open--; leave(e.target, e.time); });
  world.on("playbook:closed", e => { open--; waiting.delete(e.target); });

  function batch(tick) {
    if (tick % ticks !== 8) return producing.get(tick);
    initialBacklog ??= waiting.size;
    const now = horizon.start + tick * step;
    const slots = 2 * intensity;
    const limit = dispatch === "fixed" ? 8 - open : dispatch === "adaptive" ? 2 * count - waiting.size : slots;
    for (let i = 0; i < Math.min(slots, limit) && incoming[next]?.at <= now; i++) {
      const task = incoming[next++];
      dispatchWait += now - task.at;
      productionSeconds += task.seconds;
      submitted.push(task);
      const due = tick + task.seconds / step;
      if (!producing.has(due)) producing.set(due, []);
      producing.get(due).push(task.pull);
      open++;
    }
  }

  function metrics(saved, { stats, now, runners, flow }, principal, concentration) {
    assert.equal(submitted.length, open + stats.closed + stats.merges);
    assert.equal(stats.reviews, approvals + stats.changes);
    assert.equal(requestsForReview, waiting.size + active.size + stats.reviews + withdrawn);
    const ages = [...waiting.values()].map(at => now - at);
    reviewWaitSeconds += sum(ages);
    queueSeconds += sum([...queued.values()].map(at => now - at));
    dispatchWait += sum(incoming.slice(next).map(t => now - t.at));
    const counts = Object.values(runners);
    const busySeconds = sum(counts.map(c => c.seconds));
    const pending = runs({ ...saved, items: new Map(saved.items) }).filter(r => r.start == null);
    const runnerWait = sum(counts.map(c => c.wait)) + sum(pending.map(r => now - r.queuedAt));
    const { reviewSeconds, botReadSeconds, botPosts, changes } = stats;
    const availableSeconds = count * (scheduledSeconds(now) - scheduledSeconds(horizon.start));
    const accepted = new Set(saved.outcomes.filter(r => r.state === "merged" && !r.escaped).map(r => r.id));
    assert.equal(accepted.size, stats.managedMerges - stats.defectiveMerges);
    const delivered = submitted.filter(t => accepted.has(t.pull.id));
    const work = saved.items.map(([, p]) => p).filter(p => p.repair);
    const reworkMinutes = sum(saved.outcomes.map(r => r.activeMinutes)) + sum(work.map(p => p.repair.activeMinutes));
    const revisions = sum(saved.outcomes.map(r => r.revisions)) + sum(work.map(p => p.revision));
    assert.equal(revisions, stats.repairs);
    const agentCost = productionSeconds + botSeconds, reviewCost = reviewSeconds + botReadSeconds;
    return {
      arrivals: submitted.length, submissions: next, offered: incoming.length, unsubmitted: incoming.length - next,
      dispatchWait, deliveredValue: sum(delivered.map(t => t.value)), delivered: accepted.size,
      reworkMinutes, revisions,
      unservedPulls: submitted.length - reviewed.size, abandonedPulls: stats.closed, backlog: waiting.size,
      initialBacklog, backlogGrowth: (waiting.size - initialBacklog) / ((now - horizon.start - 8 * step) / DAY),
      oldestReview: Math.max(0, ...ages), withdrawn, inReview: active.size,
      arrivalCV: variation(arrivals.slice(1).map((t, i) => t - arrivals[i])), serviceCV: variation(service),
      requestsForReview, demandSeconds, availableSeconds, reviewWaitSeconds, reviewSeconds, botSeconds, botPosts, botReadSeconds,
      approvals, silentApprovals, substantivePulls: substantive.size, changes, concentration,
      interruptions: sum(flow.map(r => r.interruptions)), recoverySeconds: sum(flow.map(r => r.recoverySeconds)),
      busySeconds, slotSeconds: policy.runnerSlots * horizon.seconds, ciRequests: sum(counts.map(c => c.requested)),
      runnerWait, queueRequests, queueSeconds, principal, agentCost, reviewCost, totalCost: agentCost + busySeconds + reviewCost,
    };
  }
  return { world, game, input, study: { batch, metrics } };
}
