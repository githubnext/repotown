// Offline replay of the frozen company sprint, not a policy installation.
import assert from "node:assert/strict";
import RepoTown from "../src/engine/index.js";
import { DAY } from "../src/engine/economy.js";
import { intake, roster } from "../src/engine/enterprise-workload.js";
import { STUDY } from "../src/engine/playbooks/decision.js";
import { HOUR } from "../src/engine/playbooks/settings.js";
import { checkApprovals } from "./check-approvals.mjs";
import { checkCut } from "./extension-study.mjs";
import { digest } from "./policy/data.mjs";
import { predict } from "./policy/metrics.mjs";
import { bootstrap, holm, mean, permutation, shuffled, sum } from "./policy/statistics.mjs";

const books = ["town.review", "town.code", "town.repair", "town.triage"].map(id => RepoTown.playbooks.find(b => b.id === id));
const series = (length, fn) => Array.from({ length }, (_, i) => fn(i));

function sprint({ g, work, pulls, batches }, seed, { settings, workflow, schedule, routing }, scope, ranker) {
  const byId = new Map(work.map(w => [w.id, w])), people = g.people.map(p => p.id);
  const data = { name: `synthetic/group-${g.index}`, host: false, branch: { name: "main", requireCI: true },
    people: g.people, pulls, issues: batches[0].issues, runs: [{ id: "ci", status: "success" }], agents: scope ? [workflow] : [] };
  const game = { seed, step: DAY / 96, closedIssueRetentionDays: 0, economy: { budget: routing.budgetPerGroup },
    simulation: { ...settings, developers: g.developers } };
  let choices = 0, reranked = 0;
  const world = RepoTown.createWorld(data, game, { [STUDY]: observation => {
    const { applied, selected } = predict(ranker, observation);
    if (observation.offers.length > 1) choices++;
    if (selected !== 0) reranked++;
    return { applied };
  } });
  const board = world.playbooks;
  checkApprovals(world);
  for (const book of books) board.enable(book, people);
  const landed = new Map(), first = new Map(), ownership = new Map();
  const routed = new Set(), dispatched = new Set(), completed = new Set(), delivered = new Set(), failed = new Set();
  const elapsed = seconds => (seconds - 9 * HOUR) / HOUR;
  let sharedClaims = 0, otherTeamClaims = 0, investigations = 0;
  world.on("pull:reviewed", e => assert(people.includes(e.by)));
  world.on("playbook:merged", e => {
    assert.equal(e.humanGoal, 1);
    assert(!landed.has(e.target));
    landed.set(e.target, elapsed(e.time));
  });
  world.on("playbook:completed", e => {
    if (e.action === "review" && !first.has(e.target)) first.set(e.target, elapsed(e.time));
    if (e.action === "investigate") investigations++;
  });
  const change = p => p.closes || p.id;
  world.on("playbook:claimed", e => {
    const w = byId.get(change(world.model.byId.get(e.target))), team = g.developers[e.owner].team;
    assert(w && (w.team === team || w.shared), `Out-of-scope claim: ${e.owner} / ${e.target}`);
    if (!w.shared) return;
    sharedClaims++;
    if (w.team !== team) otherTeamClaims++;
    if (!ownership.has(w.item.repo)) ownership.set(w.item.repo, new Set());
    ownership.get(w.item.repo).add(team);
  });
  world.on("workflow:completed", e => {
    assert.equal(e.id, workflow.id);
    assert(dispatched.has(e.target) && !completed.has(e.target));
    completed.add(e.target);
    if (e.failed) failed.add(e.target);
  });
  world.on("workflow:delivered", e => {
    assert.equal(e.output, "create-pull-request");
    assert(dispatched.has(e.item.closes) && !delivered.has(e.item.closes));
    delivered.add(e.item.closes);
  });

  let next = 1;
  for (let tick = 0; tick < schedule.hours * 4; tick++) {
    if (tick === batches[next]?.at * 4) {
      const { issues } = batches[next++];
      const state = RepoTown.toState(world.model);
      state.issues.push(...issues);
      world.update(state);
      const eligible = issues.filter(({ work }) => scope && work.priority === "maintenance" && work.regions.length <= scope.maintenance);
      for (const ticket of eligible.slice(0, routing.perEvening)) {
        assert(!routed.has(ticket.id));
        routed.add(ticket.id);
        if (world.dispatch(workflow.id, ticket.id)) dispatched.add(ticket.id);
      }
    }
    world.step();
  }
  assert.equal(next, batches.length);
  const snapshot = board.snapshot(), economy = world.economy(), { stats, ledger, runners } = snapshot;
  checkCut(board.save(), snapshot);
  assert.equal(elapsed(snapshot.now), schedule.hours);
  const rows = world.model.entities.filter(p => p.kind === "pull");
  const merged = rows.filter(p => p.state === "merged"), open = rows.filter(p => p.state === "open");
  const automated = rows.filter(p => p.agentWorkflow === workflow.id);
  for (const p of rows) {
    const w = byId.get(change(p));
    assert.equal(p.work.domain, w.item.work.domain);
    assert.deepEqual(p.work.regions, w.item.work.regions);
    if (p.state === "merged") assert(p.requireCI && p.review === "approved" && p.checks === "success");
  }
  assert.equal(merged.length, stats.managedMerges);
  assert.equal(merged.length, stats.merges);
  assert.equal(rows.length, pulls.length + automated.length + stats.submissions);
  const active = new Set([...merged, ...open].map(change));
  assert.equal(active.size, merged.length + open.length);
  const unsubmitted = work.filter(w => !w.opening && !active.has(w.id)).length;
  assert.equal(merged.length + open.length + unsubmitted, work.length);
  if (scope) {
    const status = world.workflowStatus(workflow.id);
    assert(!status.running && !status.queued);
  }
  // A run may finish before its PR arrives. Reconcile at cutoff, not at
  // shift boundaries. Read the last tick's events without scoring another tick.
  world.step();
  assert.deepEqual(world.errors, []);
  assert.equal(completed.size, economy.runs);
  assert.equal(failed.size, economy.failures);
  assert.equal(automated.length, delivered.size);
  for (const id of completed) assert.notEqual(failed.has(id), delivered.has(id));
  assert.equal(automated.length + failed.size, completed.size);
  assert(economy.spent <= routing.budgetPerGroup);
  const dropped = dispatched.size - completed.size;
  assert(!dropped || (dropped === 1 && economy.broken && !economy.wallet));
  const delivery = new Map(merged.map(p => [change(p), landed.get(p.id)]));
  assert.equal(landed.size, merged.length);
  const hours = w => (delivery.get(w.id) ?? schedule.hours) - w.at;
  const count = predicate => work.filter(w => predicate(w) && delivery.has(w.id)).length;
  const tally = key => sum(Object.values(ledger).map(row => row[key]));
  assert.equal(count(w => !w.opening), stats.issuesDelivered);
  return {
    cappedHours: mean(work.map(hours)), initialReviewHours: mean(pulls.map(p => first.get(p.id) ?? schedule.hours)),
    unreviewed: pulls.filter(p => !first.has(p.id)).length, issueHours: mean(work.filter(w => !w.opening).map(hours)),
    sharedHours: mean(work.filter(w => w.shared).map(hours)), exclusiveHours: mean(work.filter(w => !w.shared).map(hours)),
    merges: stats.merges, issuesDelivered: stats.issuesDelivered, sharedMerges: count(w => w.shared),
    exclusiveMerges: count(w => !w.shared), unsubmitted, open: open.length, unfinished: work.length - stats.merges,
    red: open.filter(p => p.checks === "failure").length, defectiveMerges: stats.defectiveMerges, escaped: tally("escaped"),
    pending: tally("pending") - tally("withdrawn"), withdrawn: tally("withdrawn"), reviews: stats.reviews, repairs: stats.repairs,
    investigations, collisions: stats.collisions, ciMinutes: sum(Object.values(runners).map(r => r.seconds)) / 60,
    ciTests: stats.prTests, ciFlakes: stats.prFlakes, meetingHours: stats.meetingSeconds / HOUR, flowHours: stats.flowSeconds / HOUR,
    reviewHours: stats.reviewSeconds / HOUR, sharedClaims, otherTeamClaims,
    jointlyWorkedRepos: [...ownership.values()].filter(teams => teams.size === 2).length,
    proposals: routed.size, refused: routed.size - dispatched.size, dropped, exhausted: Number(economy.broken),
    runs: economy.runs, failed: economy.failures, aic: economy.spent, awPRs: automated.length,
    awMerges: automated.filter(p => p.state === "merged").length, awClosed: automated.filter(p => p.state === "closed").length,
    awPending: automated.filter(p => p.state === "open").length, choices, reranked,
  };
}

export function enterprisePairs({ design, designDigest, ranking, seeds, policies, inputHashes }) {
  assert.equal(digest(design), designDigest, "Changed company design");
  assert.equal(digest(ranking.model), ranking.digest, "Changed frozen ranking");
  const { population, settings, schedule } = design;
  const width = population.teamsPerGroup * population.exclusiveReposPerTeam + population.sharedReposPerGroup;
  const order = shuffled(series(population.inventory, i => `synthetic/r${String(i + 1).padStart(5, "0")}`), design.seeds.topology);
  assert.equal(seeds.length, population.teams / population.teamsPerGroup);
  assert.equal(inputHashes.length, seeds.length);
  return index => {
    const seed = seeds[index];
    assert.equal(seed, `${design.seeds.holdout}/${index}`);
    const g = roster(index, order.slice(index * width, (index + 1) * width), design);
    const { work, pulls, batches } = intake(g, seed, design);
    assert.equal(pulls.length, schedule.startingPullsPerGroup);
    assert.equal(new Set(work.map(w => w.id)).size, pulls.length + schedule.newIssuesPerGroup);
    assert.equal(new Set(work.map(w => w.item.repo)).size, g.repos.length);
    assert.equal(digest({ g, pulls, batches, settings }), inputHashes[index], `Changed sprint input: ${seed}`);
    return Object.fromEntries(Object.entries(policies).map(([arm, policy]) => {
      const input = structuredClone({ g, work, pulls, batches });
      const metrics = sprint(input, seed, design, policy.scope, policy.ranked ? ranking.model : "utility");
      return [arm, { seed, metrics }];
    }));
  };
}

export function enterpriseComparisons(rows, { seeds, gates }) {
  const keys = ["cappedHours", "initialReviewHours", "merges", "escaped", "aic"];
  for (const arm of ["manual", "aw", "ranked", "combined"]) {
    assert(rows[arm]?.length === rows.manual.length && rows[arm].length > 1, `Incomplete ${arm} panel`);
    for (const [i, { seed, metrics }] of rows[arm].entries()) {
      assert.equal(seed, rows.manual[i].seed, `Unmatched ${arm} sprint`);
      assert(keys.every(k => Number.isFinite(metrics[k])) && metrics.merges > 0, `Missing ${arm} outcome: ${seed}`);
    }
  }
  const comparisons = {};
  for (const [base, arm] of [["manual", "aw"], ["manual", "ranked"], ["manual", "combined"], ["aw", "combined"]]) {
    const seed = `${seeds.statistics}:${base}:${arm}`;
    const pairs = rows[base].map(({ metrics }, i) => [metrics, rows[arm][i].metrics]);
    const effect = statistic => ({ delta: statistic(pairs), ci95: bootstrap(pairs, seed, 1000, .05, statistic) });
    const difference = (key, scale = 1) => effect(block => scale * mean(block.map(([a, b]) => b[key] - a[key])));
    const rate = (block, side) => 100 * sum(block.map(pair => pair[side].escaped)) / sum(block.map(pair => pair[side].merges));
    const changes = pairs.map(([a, b]) => b.cappedHours - a.cappedHours);
    comparisons[base === "aw" ? "combinedVsAW" : arm] = {
      base, arm, n: pairs.length, cappedHours: difference("cappedHours"), extraMerges: difference("merges", pairs.length),
      initialReviewHours: difference("initialReviewHours"), escapesPer100: effect(block => rate(block, 1) - rate(block, 0)),
      creditsPerPair: effect(block => mean(block.map(([, b]) => b.aic))),
      fasterPairs: changes.filter(x => x < 0).length, p: permutation(changes, seed, 4096),
    };
  }
  const effects = Object.values(comparisons);
  holm(effects.map(e => e.p)).forEach((adjustedP, i) => {
    const e = effects[i];
    e.adjustedP = adjustedP;
    e.failures = [];
    if (e.cappedHours.ci95[1] > -gates.minimumHoursSaved) e.failures.push("capped time");
    if (e.extraMerges.ci95[0] < gates.minimumExtraMerges) e.failures.push("deliveries");
    if (e.escapesPer100.ci95[1] > gates.maxExtraEscapesPer100) e.failures.push("escapes per 100");
    if (e.initialReviewHours.ci95[1] > gates.maxExtraInitialReviewHours) e.failures.push("initial review wait");
    if (e.creditsPerPair.ci95[1] > gates.maxMeanAicPerGroup) e.failures.push("AI credits");
    if (adjustedP > .05) e.failures.push("Holm-adjusted significance");
    e.passed = !e.failures.length;
  });
  return comparisons;
}
