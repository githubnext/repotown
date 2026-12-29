import RepoTown from "../../src/engine/index.js";
import { DAY as GAME_DAY } from "../../src/engine/economy.js";
import { STUDY, rank, schema } from "../../src/engine/playbooks/decision.js";
import { HOUR } from "../../src/engine/playbooks/settings.js";
import { onDuty } from "../../src/engine/playbooks/attention.js";
import { seat } from "../../src/engine/playbooks/board.js";
import { draw } from "../../src/engine/playbooks/manifest.js";
import { checkApprovals } from "../check-approvals.mjs";
import { studyWorkload } from "../playbook-study.mjs";
import { policyCatalog } from "./catalog.mjs";
import { digest, miningSample } from "./data.mjs";
import { inCohort, predict, scores } from "./metrics.mjs";
import { predictNpc } from "./npc-policy.mjs";
import { counts, frequency, mean, ratio, sum } from "./statistics.mjs";

const books = new Map(RepoTown.playbooks.map(book => [book.id, book]));
const families = new Map(policyCatalog().contributes.filter(row => row.point === "policy.workloads").map(row => [row.id, row.workload]));
export const stressors = {
  empty: { empty: true, population: 0 }, solo: { population: 1 }, large: { population: 64 },
  burst: { burst: 64 }, broke: { coins: 0, agents: false }, indebted: { debt: true, rapid: true, repeats: 3 },
  outages: { flake: 99, triage: true, build: 60 }, turnover: { turnover: true },
  novice: { skill: 5 }, reviewers: { reviewers: 1 }, saturated: { sessions: 1, issues: 72, agents: true },
  priorities: { intervention: "alternate" }, unfamiliar: { manager: true, triage: true, meetings: false, reviewers: 1 },
  player: { intervention: "pause" }, distributed: { repositories: 6, fixed: true },
  endurance: { duration: 336, burst: 64 }, compound: { burst: 64, debt: true, coins: 5, flake: 95, reviewers: 1, turnover: true },
};

export function scenario(seed, family, population, ordinal, settings = families.get(family) ?? stressors[family]) {
  if (!settings) throw new Error(`Unknown workload ${family}`);
  const namespace = digest(seed).slice(0, 12);
  const name = `study/${namespace}`, size = settings.population ?? population;
  const { developers, people, pulls, issues } = studyWorkload(settings.fixed, settings.issues ?? 24);
  const profiles = Object.values(developers), ids = Array.from({ length: size }, (_, i) => `npc-${namespace}-${String(i).padStart(2, "0")}`);
  const rename = id => ids[people.findIndex(p => p.id === id)];
  const roster = ids.map((id, i) => ({ ...people[i % people.length], id }));
  const residents = Object.fromEntries(ids.map((id, i) => {
    if (settings.town) {
      const { npcs, developers } = settings.town;
      const person = { ...developers[npcs[i].id] };
      if (person.buddies) person.buddies = person.buddies.map(b => ids[npcs.findIndex(n => n.id === b)]).filter(Boolean);
      return [id, person];
    }
    const person = structuredClone(profiles[i % profiles.length]);
    if (person.buddies) person.buddies = person.buddies.map(rename).filter(Boolean);
    // A new identity is not enough: vary capabilities and work mix on streams shared by all arms.
    for (const domain of Object.keys(person.skills))
      person.skills[domain] = settings.skill ?? Math.min(100, person.skills[domain] + draw(11, "skill", seed, i, domain) - 5);
    if (settings.sessions != null) person.sessionLimit = settings.sessions;
    if (settings.personality) {
      person.riskAversion = settings.personality === "cautious" ? 4 : 1;
      person.switchCost = settings.personality === "focused" ? 5 : 0;
    }
    if (settings.proficiency) person.proficiency = settings.proficiency;
    if (settings.manager && i === size - 1) person.role = "pm";
    return [id, person];
  }));
  const repositories = settings.repositories ?? 1, requests = settings.empty ? [] : [...pulls];
  for (const p of requests) {
    if ("authorId" in p.work) {
      const id = rename(p.work.authorId);
      if (id) p.work.authorId = id;
      else delete p.work.authorId;
    }
    if (settings.flake) delete p.checks;
    if (settings.opportunity === "draft") Object.assign(p, { state: "draft" });
    if (settings.opportunity === "failing") p.checks = "failure";
  }
  if (settings.opportunity === "backlog") for (const issue of issues) issue.work.unplaced = true;
  if (settings.opportunity === "epic") for (const issue of issues) Object.assign(issue, { labels: ["epic"] });
  for (const [i, item] of [...requests, ...issues].entries()) {
    if (!settings.fixed) item.work.priority = ["security", "maintenance", "ux"][draw(3, "priority", seed, item.id)];
    if (i % repositories) Object.assign(item, { repo: `${name}-${i % repositories}` });
  }
  const past = Array.from({ length: settings.debt ? (settings.repeats ?? 1) * pulls.length : 0 }, (_, i) =>
    ({ id: `past-${i}`, state: "merged", checks: "success", work: { ...pulls[i % pulls.length].work, strategy: "rapid" } }));
  const data = { name, host: false, people: roster, pulls: [...requests, ...past], issues: settings.empty ? [] : issues,
    runs: settings.empty ? [] : [{ id: "ci", status: "success" }] };
  const meetings = settings.meetings === false ? [] : [{ start: 540, minutes: 20 }];
  if (settings.meetings) meetings.push({ start: 780, minutes: 30 });
  const simulation = { developers: residents, weeklyCoins: settings.coins ?? 140, reviewCoins: 1,
    flakePercent: settings.flake ?? 25, buildMinutes: settings.build ?? 4, meetings };
  const game = { seed, step: GAME_DAY / 96, simulation, debt: { strategy: settings.rapid ? "rapid" : "standard" } };
  const intervention = settings.intervention ?? "none";
  const scenario = digest({ family, size, settings });
  const meta = { id: `${seed}/${family}/${size}`, group: seed, seed, family, ordinal, scenario, population: size, repositories, people: ids,
    intervention, stateHash: digest({ data, game }), sampling: { source: "natural", weight: 1 } };
  return { data, game, meta, settings };
}

function schedule(world, settings, ids, hours, playbooks) {
  const board = world.playbooks, schedule = [];
  if (!ids.length) return schedule;
  if (settings.town) {
    for (const book of playbooks) {
      const bindings = settings.town.npcs.flatMap((npc, i) =>
        npc.playbooks.filter(b => b.id === book.id).map(b => ({ ...b, id: ids[i] })));
      board.enable(book, bindings);
    }
    for (const { at, issues, pulls } of settings.arrivals ?? []) {
      schedule.push({ at, type: "arrival", apply() {
        const data = RepoTown.toState(world.model);
        data.issues.push(...issues);
        data.pulls.push(...pulls);
        world.update(data);
      } });
    }
    return schedule;
  }
  const replaced = new Map();
  for (const playbook of playbooks) for (const { rule } of playbook.contributes)
    if (rule) replaced.set(rule.action.id, playbook);
  const book = replaced.get("review") ?? books.get("town.review");
  const review = (who, priority = replaced.has("review") ? undefined : 5) =>
    board.enable(book, priority === undefined ? who : who.map(id => ({ id, priority })));
  let roster = ids;
  function assign() {
    review(roster.slice(0, settings.reviewers ?? roster.length));
    for (const id of ["repair", "code", ...(settings.agents === false ? [] : ["delegate"]), ...(settings.triage ? ["triage"] : []),
      ...(settings.manager ? ["assign", "createIssue", "createEpic", "place"] : [])]) {
      const stock = books.get(`town.${id}`);
      if (!replaced.has(stock.contributes.find(c => c.rule).rule.action.id)) board.enable(stock, roster);
    }
    for (const playbook of playbooks) if (playbook !== book) board.enable(playbook, roster);
  }
  assign();
  const at = Math.min(4, hours / 4);
  if (settings.burst) schedule.push({ at, type: "burst", apply() {
    const data = RepoTown.toState(world.model);
    data.issues.push(...studyWorkload(false, settings.burst).issues.map(i => ({ ...i, id: `burst-${i.id}` })));
    world.update(data);
  } });
  if (settings.turnover) schedule.push({ at, type: "turnover", apply() {
    const data = RepoTown.toState(world.model);
    roster = ids.map((id, i) => i % 2 ? id : `new-${id}`);
    data.people = data.people.map((p, i) => ({ ...p, id: roster[i] }));
    world.update(data);
    assign();
  } });
  if (settings.intervention === "alternate") {
    for (let i = 1; i <= 6; i++) schedule.push({ at: i * at / 3, type: "reprioritize", apply: () => review(roster, i % 2 ? 20 : 1) });
  } else if (settings.intervention === "pause") {
    schedule.push({ at, type: "pause", apply: () => board.disable(book.id) },
      { at: 2 * at, type: "resume", apply: () => review(roster) });
  } else if (settings.intervention === "prioritize-review") {
    schedule.push({ at, type: "redirect", apply: () => review(roster, 90) });
  }
  return schedule;
}

function summarize(snap, base, decisions, events, initial, disruptions) {
  const { stats, payroll, open, issues, now, ledger, outstanding } = snap, start = base.now;
  const elapsed = (now - start) / HOUR, total = (ledger, k) => sum(Object.values(ledger).map(row => row[k]));
  const diff = field => stats[field] - base.stats[field];
  const logs = decisions.filter(d => d.time >= start && d.time < now);
  const completed = events.filter(e => e.type === "playbook:completed" && e.time >= start && e.time < now);
  const reviews = completed.filter(e => e.action === "review"), first = new Map();
  for (const event of reviews) if (initial.has(event.target) && !first.has(event.target))
    first.set(event.target, (event.time - start) / HOUR);
  const failures = new Map(), recovery = [];
  for (const event of events) if (event.type === "playbook:checks" && event.time >= start && event.time < now) {
    if (event.checks === "failure") failures.set(event.target, failures.get(event.target) ?? event.time);
    else if (event.checks === "success" && failures.has(event.target)) {
      recovery.push((event.time - failures.get(event.target)) / HOUR);
      failures.delete(event.target);
    }
  }
  const delegation = logs.filter(d => d.action === "delegate"), owners = counts(logs.map(d => d.owner));
  const redirected = disruptions.find(s => s.type === "redirect");
  const choices = redirected ? logs.filter(d => d.time >= redirected.time && d.offers.some(o => o.action === "review") &&
    d.offers.some(o => o.action !== "review")) : [];
  const last = new Map();
  let oscillations = 0;
  for (const d of logs) {
    const [a, b] = last.get(d.owner) ?? [];
    if (a === d.action && b !== a) oscillations++;
    last.set(d.owner, [b, d.action]);
  }
  const recoveryEvent = disruptions.length && completed.find(e => e.time >= disruptions[0].time);
  const escaped = total(ledger, "escaped") - total(base.ledger, "escaped"), exposure = diff("managedMerges");
  return { horizon: elapsed, merges: diff("merges"), throughput: diff("merges") / elapsed, reviews: diff("reviews"),
    reviewHours: mean([...first.values()]), cappedHours: initial.size ? (sum([...first.values()]) + elapsed * (initial.size - first.size)) / initial.size : null,
    unreviewed: initial.size - first.size, issueAge: mean(issues), open, openIssues: issues.length, outstanding,
    unresolved: logs.filter(d => !d.outcome || d.outcome.time >= now).length, debtGrowth: snap.debt - base.debt,
    pending: total(ledger, "pending"), escaped, exposure, escapesPer100: ratio(100 * escaped, exposure),
    ciRecovery: mean(recovery), ciUnresolved: failures.size, ciTests: diff("prTests"), ciFlakes: diff("prFlakes"),
    delegation: ratio(delegation.filter(d => d.outcome?.status === "completed" && d.outcome.time < now).length, delegation.length),
    paid: payroll.paid - base.payroll.paid, reserved: payroll.reserved, available: payroll.available,
    attention: ratio(diff("flowSeconds") + diff("steeringSeconds") + diff("meetingSeconds") + diff("travelSeconds"), snap.capacity - base.capacity),
    concentration: logs.length ? Math.max(...Object.values(owners)) / logs.length : null,
    collisions: diff("collisions"), cancelled: events.filter(e => e.type === "playbook:cancelled" && e.time >= start && e.time < now).length,
    diversity: logs.length ? frequency(logs.map(d => d.action)).entropy : null, oscillations, decisions: logs.length,
    recoveryHours: recoveryEvent ? (recoveryEvent.time - disruptions[0].time) / HOUR : null,
    playerControl: ratio(choices.filter(d => d.action === "review").length, choices.length), playerRequests: choices.length };
}

export function simulate(input, options = {}) {
  const step = episode(input, options, null).next();
  if (!step.done) throw new Error("Unexpected asynchronous simulation");
  return step.value;
}

export async function simulateAdvised(input, options, cognition) {
  if (!options.skills || !cognition || options.shadow || options.branch || options.replay)
    throw new Error("Advised simulation requires a live skill controller without interventions");
  const run = episode(input, options, cognition);
  for (let step = run.next(); ; step = run.next()) {
    if (step.done) return step.value;
    await step.value;
  }
}

function* episode(input, options, cognition) {
  const { data, game, meta, settings } = input;
  const { policy = "utility", authority = 1, shadow = false, incumbent = "utility", incumbentAuthority = 1, cohort = {},
    warmup = 0, horizons = [24, 72, 120], replay, branch } = options;
  const hours = horizons.at(-1) + warmup, violations = [], observations = [], events = [], timings = [];
  if (!horizons.length || ![warmup, ...horizons].every(x => Number.isInteger(x * 4) && x >= 0) ||
      horizons.some((h, i) => !h || i && h <= horizons[i - 1])) throw new Error("Expected increasing quarter-hour horizons");
  let draining = false, quarantined = false, fallbackFailed = false, forked = false, capacity = 0, exposed = 0;
  function decide(observation, proposal) {
    const n = observations.length, { offers } = observation;
    if (draining) return { applied: offers.map(() => 0) };
    const d = { ...observation, id: `${meta.id}:${n}`, town: data.name, family: meta.family,
      slot: meta.people.indexOf(observation.owner), outcome: null };
    const cut = digest(d);
    let intervention = null, chosen, candidate = null;
    if (replay && (!branch || n <= branch.index)) {
      const recorded = replay[n];
      if (!recorded || cut !== recorded.cut) throw new Error(`Decision replay diverged at ${d.id}`);
      const applied = recorded.applied, ranking = rank(offers, applied);
      if (proposal && proposal.applied.some((n, i) => n !== applied[i])) throw new Error(`Skill replay diverged at ${d.id}`);
      intervention = recorded.intervention;
      if (branch && n === branch.index) {
        if (recorded.selected === branch.choice || !offers[branch.choice]) throw new Error("Expected a different eligible alternative");
        intervention = branch.choice;
        forked = true;
      }
      chosen = { applied, selected: intervention ?? ranking[0], ranking, probabilities: recorded.probabilities };
      if (!forked && chosen.selected !== recorded.selected) throw new Error(`Arbitration replay diverged at ${d.id}`);
    } else {
      const start = performance.now();
      if (violations.length || world.errors.length) quarantined = true;
      if (!quarantined) {
        try {
          if (options.faultAt !== undefined && inCohort(d, cohort) && exposed++ === options.faultAt)
            throw new RangeError("Synthetic inference failure");
          candidate = proposal ?? options.probe?.(d) ?? (options.npcSelectors ? predictNpc(options.npcSelectors, d, authority, options.townSelector, policy === "utility" ? null : policy) :
            predict(policy, d, authority, cohort));
        } catch (error) {
          if (!(error instanceof RangeError || error instanceof TypeError)) throw error;
          quarantined = true;
          violations.push({ at: d.id, reason: error.message });
        }
      }
      timings.push(performance.now() - start);
      chosen = candidate;
      if (shadow || quarantined) {
        try {
          chosen = fallbackFailed ? predict("utility", d) : predict(incumbent, d, incumbentAuthority, cohort);
        } catch (error) {
          if (!(error instanceof RangeError || error instanceof TypeError)) throw error;
          fallbackFailed = true;
          violations.push({ at: d.id, reason: error.message, fallback: true });
          chosen = predict("utility", d);
        }
      }
      if (!shadow && policy === "random") intervention = chosen.selected;
    }
    const { selected, applied, ranking } = chosen;
    const probabilities = chosen.probabilities && !(branch && n === branch.index) ?
      chosen.probabilities : offers.map((_, i) => Number(i === selected));
    observations.push({ ...d, cut, selected, action: offers[selected].action, applied, intervention, probabilities,
      reference: intervention === null ? scores(offers, applied) : null,
      ...(shadow && candidate && { shadow: candidate, baselineRanking: ranking }) });
    return { applied, intervention };
  }
  decide.skillSignals = options.skillSignals;
  // Cognition cannot be paired with a study intervention. Log the controller's real choices read-only.
  const experimentalSkills = options.skills && { ...options.skills, rank(observation) {
    if (draining) return null;
    const proposal = options.skills.rank(observation);
    if (cognition) decide(observation, proposal);
    return proposal;
  } };
  const host = { experimentalSkills, ...(cognition ? { cognition } : { [STUDY]: decide }) };
  const world = RepoTown.createWorld(data, game, host), board = world.playbooks;
  checkApprovals(world);
  const scheduleRows = schedule(world, settings, meta.people, hours, options.playbooks ?? []), changes = [];
  const claims = new Map();
  let claimed = 0;
  world.on("*", event => {
    if (event.type === "pull:built") options.onPull?.(event);
    if (!event.type.startsWith("playbook:")) return;
    events.push(event);
    const key = seat(event.action, event.target);
    if (event.type === "playbook:claimed") {
      const d = observations[claimed++], chosen = d?.offers[d.selected];
      if (!d || claims.has(key) || d.owner !== event.owner || chosen.target !== event.target || chosen.rule !== event.rule ||
          chosen.action !== event.action || d.time !== event.time || event.pay > d.available) violations.push({ reason: "Illegal claim", key });
      claims.set(key, d);
    } else if (["playbook:completed", "playbook:cancelled"].includes(event.type)) {
      const d = claims.get(key);
      if (!d || d.owner !== event.owner) { violations.push({ reason: "Unattributed settlement", key }); return; }
      claims.delete(key);
      d.outcome = { decision: d.id, choice: d.selected, owner: d.owner, target: event.target, action: d.action,
        time: event.time, status: event.type.slice("playbook:".length), result: event.result,
        ...(event.publishedHead != null && { publishedHead: event.publishedHead }) };
    }
  });
  const start = 9 * HOUR;
  function snapshot(tick) {
    const saved = board.save(), state = board.snapshot();
    if (!state) return null;
    const { payroll, stats, ledger, now, error } = state, { issued, available, paid, reserved, expired } = payroll;
    if (error || Math.min(available, paid, reserved, expired) < 0 || issued !== available + paid + reserved + expired ||
        sum(saved.jobs.map(([, j]) => j.pay)) !== reserved) violations.push({ tick, reason: error ?? "Payroll violation" });
    for (const row of Object.values(ledger)) if (row.initial + row.regressions !== row.removed + row.escaped + row.pending)
      violations.push({ tick, reason: "Defect accounting" });
    const open = saved.items.filter(([, p]) => p.kind === "pull").map(([id]) => id);
    return { payroll, stats, ledger, now, capacity, open: open.length, cohort: open, outstanding: saved.jobs.length,
      issues: saved.items.filter(([, p]) => p.kind === "issue").map(([, p]) => (now - p.opened) / HOUR),
      debt: world.model.debt.principal };
  }
  const snapshots = [];
  let base = warmup ? null : snapshot(0);
  scheduleRows.sort((a, b) => a.at - b.at);
  let next = 0;
  if (cognition) yield world.cognition.idle();
  for (let tick = 0; tick < hours * 4; tick++) {
    while (next < scheduleRows.length && tick === Math.ceil(scheduleRows[next].at * 4)) {
      const change = scheduleRows[next++];
      change.apply();
      changes.push({ time: start + tick * 900, type: change.type });
    }
    if (onDuty(start + tick * 900)) capacity += 900 * meta.population;
    world.step();
    if (cognition) yield world.cognition.idle();
    // Observers read the world after each step; they must not edit it.
    options.observe?.(world, (tick + 1) / 4, hours);
    if (tick + 1 === warmup * 4) base = snapshot(tick + 1);
    if (horizons.includes((tick + 1) / 4 - warmup)) snapshots.push(snapshot(tick + 1));
  }
  const state = digest(JSON.parse(JSON.stringify({ board: board.save(), data: RepoTown.toState(world.model) })));
  const advisor = world.cognition?.metrics();
  world.cognition?.close();
  // Events are delivered at the next tick. Never sample the drained tick or call the policy on it.
  draining = true;
  world.step();
  if (claimed !== observations.length) violations.push({ reason: "Missing decision or claim" });
  if (world.errors.length) violations.push(...world.errors);
  if (replay && (branch ? !forked : claimed !== replay.length)) throw new Error("Incomplete decision replay");
  function interval(snapshot, from, duration) {
    if (!snapshot) return { horizon: duration, merges: 0, open: 0, outstanding: 0, exposure: 0, escapesPer100: null, decisions: 0 };
    const initial = new Set(from.cohort);
    for (const e of events) if (e.type === "playbook:completed" && e.action === "review" && e.time < from.now) initial.delete(e.target);
    return summarize(snapshot, from, observations, events, initial, changes.filter(c => c.time >= from.now && c.time < snapshot.now));
  }
  const windows = snapshots.map((s, i) => interval(s, base, horizons[i]));
  const intervals = snapshots.map((s, i) => i ? interval(s, snapshots[i - 1], horizons[i] - horizons[i - 1]) : windows[i]);
  const metrics = windows.at(-1);
  const run = { ...meta, start, end: start + hours * HOUR, decisions: observations,
    totals: { claimed, completed: events.filter(e => e.type === "playbook:completed").length,
      cancelled: events.filter(e => e.type === "playbook:cancelled").length },
    arrivals: settings.turnover ? observations.map(d => d.owner).filter(id => !meta.people.includes(id)) : [] };
  return { run, windows, intervals, metrics, violations, state, schedule: changes, timings, quarantined, events,
    ...(advisor && { advisor }) };
}

export const replayLog = run => run.decisions.map(({ cut, selected, applied, intervention }) => ({ cut, selected, applied, intervention }));

export function replayFailure(input, trial, design) {
  const { seed, family, population, decisions } = trial.run, applied = replayLog(trial.run);
  const fault = trial.violations[0].at ?? null;
  const index = decisions.findIndex(d => d.id === fault);
  const before = index > 0 ? decisions.slice(0, index).findLast(d => inCohort(d, design.cohort)) : null;
  const lastSafe = before ? { id: before.id, cut: before.cut, selected: before.selected } : null;
  const { horizons, warmup } = design.simulation;
  const replay = simulate(input, { horizons, warmup, replay: applied });
  return { seed, family, population, fault, lastSafe, applied, state: trial.state, actual: replay.state,
    passed: !replay.violations.length && replay.state === trial.state && digest(replay.windows) === digest(trial.windows) };
}

export function acquisitionInputs(design) {
  const inputs = design.seeds.data.map((seed, i) => {
    const family = design.workloads[i % design.workloads.length], population = design.populations[Math.floor(i / design.workloads.length) % design.populations.length];
    return scenario(seed, family, population, i, design.conditions?.[family]);
  });
  for (const plan of design.mining ?? []) {
    const input = scenario(plan.seed, plan.family, plan.population, inputs.length, { ...design.conditions?.[plan.family], ...plan.conditions });
    input.meta.sampling = miningSample(plan.source);
    inputs.push(input);
  }
  if (design.split.method === "chronological" && design.mining?.length) {
    inputs.sort((a, b) => Number(a.meta.sampling.source === "natural") - Number(b.meta.sampling.source === "natural"));
    inputs.forEach((input, i) => { input.meta.ordinal = i; });
  }
  return inputs;
}

export function acquire(design, provenance) {
  const runs = acquisitionInputs(design).map(input => {
    const result = simulate(input, { policy: design.logging, horizons: design.simulation.horizons, warmup: design.simulation.warmup });
    if (result.violations.length) throw new Error(`Invalid source run: ${JSON.stringify(result.violations[0])}`);
    return result.run;
  });
  return { version: 1, schema, provenance: { ...provenance, collection: design.logging }, runs };
}

export function counterfactual(input, options = {}) {
  // Mining replays the original logging policy even when the candidate applies to a narrower cohort.
  const { policy = "utility", index, choice, candidate, cohort = {}, candidateCohort = cohort } = options;
  const base = simulate(input, options);
  const rows = base.run.decisions, eligible = d => d.offers.length > 1 && inCohort(d, candidateCohort);
  const changed = candidate && index == null ? rows.findIndex(d => eligible(d) &&
    predict(candidate, d, 1, candidateCohort).selected !== d.selected) : -1;
  const n = index ?? (changed >= 0 ? changed : rows.findIndex(eligible)), d = rows[n];
  if (!d || !eligible(d)) throw new Error("No branchable decision in this cohort");
  const proposal = candidate ? predict(candidate, d, 1, candidateCohort) : null;
  const alternative = choice ?? proposal?.ranking.find(j => j !== d.selected) ?? d.offers.findIndex((_, j) => j !== d.selected);
  const fork = simulate(input, { ...options, policy, replay: base.run.decisions, branch: { index: n, choice: alternative } });
  if (digest(base.schedule) !== digest(fork.schedule)) throw new Error("Different external workloads");
  const other = fork.run.decisions[n];
  const effects = base.windows.flatMap((a, i) => {
    const b = fork.windows[i], elapsed = a.horizon + (options.warmup ?? 0) - (d.time - base.run.start) / HOUR;
    return elapsed <= 0 ? [] : [{ hoursAfterDecision: elapsed, baseline: a, alternative: b, difference: Object.fromEntries(
      Object.keys(a).map(key => [key, a[key] == null || b[key] == null ? null : b[key] - a[key]])) }];
  });
  return { version: 1, seed: input.meta.seed, decision: d.id, cut: d.cut, state: input.meta.stateHash, schedule: base.schedule,
    candidateSelected: proposal?.selected ?? null, candidateChangedDecision: proposal ? proposal.selected === alternative : null,
    prefix: base.run.decisions.slice(0, n).map(({ cut, applied, selected, intervention }) => ({ cut, applied, selected, intervention })),
    immediate: [d, other].map(row => ({ offer: row.offers[row.selected], outcome: row.outcome })),
    effects, subsequentDecisions: [base, fork].map(r => r.run.decisions.length - n - 1),
    population: [base, fork].map(r => counts(r.run.decisions.slice(n + 1).map(row => `${row.owner}:${row.action}`))),
    violations: [...base.violations, ...fork.violations],
    attribution: "Paired total effects in this simulator, including contention and subsequent decisions; not real-world causal estimates." };
}

export function uniformChoice(values, seed, key) {
  return values[draw(values.length, seed, key)];
}
