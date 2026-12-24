// Offline replay of the frozen company sprint, not a policy installation.
import assert from "node:assert/strict";
import RepoTown from "../src/engine/index.js";
import { DAY } from "../src/engine/economy.js";
import { linesForRegions } from "../src/engine/playbooks/coding.js";
import { STUDY } from "../src/engine/playbooks/decision.js";
import { draw } from "../src/engine/playbooks/manifest.js";
import { HOUR } from "../src/engine/playbooks/settings.js";
import { checkApprovals } from "./check-approvals.mjs";
import { checkCut } from "./extension-study.mjs";
import { digest } from "./policy/data.mjs";
import { predict } from "./policy/metrics.mjs";
import { bootstrap, holm, mean, permutation, shuffled, sum } from "./policy/statistics.mjs";

const domains = [["ui", "api", "a11y"], ["db", "release", "ops"], ["ci", "test"]];
const proficiency = ["experienced", "practiced", "practiced", "practiced", "learning"];
const books = ["town.review", "town.code", "town.repair", "town.triage"].map(id => RepoTown.playbooks.find(b => b.id === id));
const series = (length, fn) => Array.from({ length }, (_, i) => fn(i));

function roster(index, names, { population, seeds }) {
  const { exclusiveReposPerTeam, developersPerTeam } = population;
  const ids = [index * 2 + 1, index * 2 + 2].map(i => `t${i}`);
  const repos = names.map((name, i) => {
    const side = Math.floor(i / exclusiveReposPerTeam), skills = domains[side];
    return { name, teams: side === 2 ? ids : [ids[side]], domain: skills[i % skills.length] };
  });
  const developers = {}, people = [];
  const teams = ids.map((id, side) => {
    const staff = series(developersPerTeam, i => `d${(index * 2 + side) * developersPerTeam + i + 1}`);
    for (const [i, owner] of staff.entries()) {
      const skills = Object.fromEntries([...domains[side], ...domains[2]].map(d => [d, 68 + draw(27, seeds.roster, owner, d)]));
      developers[owner] = { team: id, skills, proficiency: proficiency[i], riskAversion: 1 + draw(2, seeds.roster, owner, "risk"),
        switchCost: draw(3, seeds.roster, owner, "switch"), sessionLimit: 0 };
      people.push({ id: owner, avatar: i % 2 ? "ducky" : "mona", script: "idle" });
    }
    return { id, repos: repos.filter(r => r.teams.includes(id)).map(r => r.name), staff };
  });
  return { index, repos, teams, developers, people };
}

// Draw all demand before any decisions. Repository-specific regions can collide
// within a shared repository but not across unrelated ones on the same board.
function intake(g, seed, { population, schedule }) {
  const repos = new Map(g.repos.map(r => [r.name, r]));
  const pulls = [], work = [], batches = schedule.intakeHours.map(at => ({ at, issues: [] }));
  function make(name, team, at, authorId) {
    const repo = repos.get(name), slug = name.split("/")[1], id = `${authorId ? "p" : "i"}-${slug}-${work.length}`;
    const size = draw(100, seed, id, "size"), rank = draw(100, seed, id, "priority");
    const regions = series(size < 70 ? 1 : size < 94 ? 2 : 4, i => `${slug}-${i}`);
    const priority = rank < 45 ? "maintenance" : rank < 90 ? "ux" : "security";
    const item = { id, repo: name, work: { domain: repo.domain, priority, regions, requireCI: true, ...(authorId && { authorId }) } };
    work.push({ id, at, team: team.id, shared: repo.teams.length === 2, opening: !!authorId, item });
    return item;
  }
  for (const [side, team] of g.teams.entries()) {
    const exclusive = population.exclusiveReposPerTeam;
    const own = shuffled(team.repos.slice(0, exclusive), `${seed}/${side}/carry`);
    for (const [i, author] of team.staff.entries()) {
      const repo = i === team.staff.length - 1 ? team.repos[exclusive + side] : own[i];
      const pull = make(repo, team, 0, author);
      pulls.push({ ...pull, size: linesForRegions(pull.work.regions.length) });
    }
    for (let week = 0; week < 2; week++) {
      const pass = shuffled(team.repos, `${seed}/${side}/pass/${week}`);
      for (const [i, repo] of pass.entries()) {
        const batch = batches[week * 5 + Math.floor(i / 2)];
        batch.issues.push(make(repo, team, batch.at));
      }
    }
  }
  for (const batch of batches) batch.issues = shuffled(batch.issues, `${seed}/sort/${batch.at}`);
  assert.equal(pulls.length, schedule.startingPullsPerGroup);
  assert.equal(new Set(work.map(w => w.id)).size, pulls.length + schedule.newIssuesPerGroup);
  assert.equal(new Set(work.map(w => w.item.repo)).size, repos.size);
  return { work, pulls, batches };
}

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
  const { population, settings } = design;
  const width = population.teamsPerGroup * population.exclusiveReposPerTeam + population.sharedReposPerGroup;
  const order = shuffled(series(population.inventory, i => `synthetic/r${String(i + 1).padStart(5, "0")}`), design.seeds.topology);
  assert.equal(seeds.length, population.teams / population.teamsPerGroup);
  assert.equal(inputHashes.length, seeds.length);
  return index => {
    const seed = seeds[index];
    assert.equal(seed, `${design.seeds.holdout}/${index}`);
    const g = roster(index, order.slice(index * width, (index + 1) * width), design);
    const { work, pulls, batches } = intake(g, seed, design);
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
