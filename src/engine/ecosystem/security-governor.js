import { forecast } from "../action-provisioning.js";
import { governance } from "../governance.js";
import { fields, whole } from "../playbooks/manifest.js";
import { collectProvenance } from "../provenance.js";
import { oneOf } from "../util.js";
import { agentArmsRace } from "./agent-arms-race.js";

export function portfolioAdmission(policy, critical, bills, effective) {
  if (policy.strategy !== "guarded" || !critical) return true;
  const [developer, ...reviewers] = bills;
  return effective >= policy.minChecks && reviewers.slice(0, 3).some(check =>
    check.family !== developer.family && check.dataset !== developer.dataset && check.pool !== developer.pool);
}

// Weekly portfolio actuator. Repository requests contend with mandates on
// the same delayed, metered ledger as the operational governor.
export function portfolioGovernor(sites, policy) {
  const { strategy, stacks, pace, reserve, limit, minChecks } = policy;
  const initial = {}, actuators = {};
  for (const { repo, index, critical } of sites) {
    initial[repo] = ["rebuild", "guarded"].includes(strategy) || strategy === "critical" && !critical ? 0 : index % stacks;
    actuators[repo] = { min: 0, max: stacks - 1, delay: reserve ? 1 : 3, minimum: 4, cost: reserve ? 2 : 6 };
  }
  const rights = Object.keys(initial);
  const enterprise = { id: "portfolio", scope: "enterprise", rights, interval: 1,
    propose({ day, observation: o, active }) {
      if (strategy === "diffuse") return [];
      const orders = [];
      let changes = 0;
      const counts = o.counts.slice();
      for (const { repo, index, critical } of sites) {
        const current = active[repo];
        let value = index % stacks;
        if (strategy === "critical" && !critical || strategy === "rebuild" && day <= 52) value = 0;
        if (strategy === "guarded") {
          const over = counts[current] * 100 > sites.length * limit;
          const concentrated = counts.reduce((s, n) => s + (n / sites.length) ** 2, 0) * 100 > policy.hhi;
          const target = counts.indexOf(Math.min(...counts));
          if ((!over && !concentrated && (!critical || o.coverage[index] >= minChecks)) ||
              counts[current] <= counts[target] + 1) {
            orders.push({ key: repo, value: current, reason: "Maintain exposure limits" });
            continue;
          }
          value = target;
        }
        if (value !== current) {
          if (changes >= pace) value = current;
          else changes++;
          counts[current]--;
          counts[value]++;
        }
        orders.push({ key: repo, value, reason: "Balance exposure within migration capacity",
          expected: "Separate critical workloads and limit supplier share" });
      }
      return orders;
    } };
  const teams = { id: "leads", scope: "repository", rights, interval: 4,
    propose({ observation: o, active }) {
      return sites.flatMap(({ repo, index }) => {
        const scores = o.counts.map((count, i) => .5 * count + o.experience[index][i] +
          2 * Number(active[repo] === i) - 12 * o.reports[i] + o.experiment[index][i]);
        const value = scores.indexOf(Math.max(...scores));
        return value === active[repo] ? [] : [{ key: repo, value, reason: "Local price, experience and reports",
          expected: "Lower operating cost and fewer returns" }];
      }).slice(0, pace);
    } };
  return { initial, ...governance({ initial, actuators, controllers: [enterprise, teams],
    objective: { limit, minChecks, hhi: policy.hhi, pace } }) };
}

export const families = ["open", "adaptive", "fixed", "threshold", "aimd", "pi", "buckets",
  "backpressure", "forecast", "hybrid"];
export const scenarios = ["steady", "ramp", "surge", "cheap", "incident", "shortage", "holiday",
  "outage", "repeated", "campaigns", "compound"];
const defaults = { controller: "hybrid", scenario: "repeated", topology: "hub", warmup: 28, intervention: 98,
  recovery: 56, demand: 2, shock: 6, limit: 180, quota: 3, allocation: 45, verifiers: 2, elasticity: 1,
  coverage: 95, sampling: 95, uncertainty: 10, latency: 2, retention: 21, outage: 0, bias: 100,
  provision: 7, cooldown: 4, gain: 6, target: 75, delegated: 0, shadow: 0, benign: 0, reliability: 85,
  pressure: "continuous", size: 1 };
const maxima = { warmup: 365, intervention: 365, recovery: 365, demand: 12, shock: 12, limit: 2000,
  quota: 12, verifiers: 8, elasticity: 4, retention: 365, bias: 300, provision: 60,
  cooldown: 30, gain: 30, delegated: 1, shadow: 1, benign: 1, size: 3 };
export function governorConfig(input = {}) {
  fields(input, [...Object.keys(defaults), "fixed"], "governor");
  const p = { ...defaults, ...input };
  oneOf(p.controller, families, "controller");
  oneOf(p.scenario, scenarios, "scenario");
  oneOf(p.topology, ["hub", "distributed"], "topology");
  oneOf(p.pressure, ["continuous", "increasing", "bursty", "correlated"], "pressure");
  for (const [key, value] of Object.entries(defaults)) {
    if (typeof value !== "number") continue;
    const min = ["intervention", "limit", "cooldown", "provision", "size", "verifiers"].includes(key) ? 1 : 0;
    whole(p[key], min, maxima[key] ?? 100, key);
  }
  whole(p.warmup + p.intervention + p.recovery, 1, 365, "horizon");
  if ("fixed" in input) {
    const contracts = rules(p);
    fields(input.fixed, Object.keys(contracts), "fixed interventions");
    for (const [key, value] of Object.entries(input.fixed)) whole(value, contracts[key].min, contracts[key].max, key);
    if (p.controller !== "fixed") throw new Error("Fixed interventions require the fixed controller");
  }
  return p;
}

function environment(day, p) {
  const t = day - p.warmup;
  const active = t > 0 && t <= p.intervention;
  const is = name => active && p.scenario === name;
  const incident = (is("incident") || is("compound")) && (t - 1) % 42 < 7;
  const surge = is("surge") || (is("repeated") || is("compound")) && (t - 1) % 28 < 10;
  const shortage = is("shortage") && t <= 14;
  const extra = surge ? p.shock : is("ramp") ? Math.floor(p.shock * t / p.intervention) :
    is("cheap") ? Math.ceil(p.demand * (Math.SQRT2 - 1)) :
      is("campaigns") ? (Number(t <= 56) + Number(t > 21)) * Math.ceil(p.shock / 2) : 0;
  return { demand: Math.min(12, p.demand + extra), price: is("cheap") ? 1 : 2,
    absent: shortage ? 2 : 0, shortage: Number(incident || shortage),
    holiday: is("holiday") && (t - 1) % 28 < 3, blackout: incident || is("outage") && t <= 21 };
}

// Only receipts cross this boundary. Even a signed repair may be a false positive.
function observer(seed, p) {
  const records = [];
  const telemetry = { coverage: p.coverage / 100, sampling: p.sampling / 100, latency: p.latency,
    retention: p.retention, uncertainty: p.uncertainty / 100, outage: p.outage / 100, group: "region", window: 7 };
  function ingest(m, blackout) {
    if (blackout) return;
    const { day, delivered, queue, perceived, discoveries, signoffs, admitted, automated, inference,
      developmentQueue, deploymentQueue, compute, online, offered, requested, teams } = m;
    const row = { id: day, at: day, type: "receipt", delivered, queue, perceived, discoveries, signoffs,
      admitted, automated, inference, developmentQueue, deploymentQueue, compute, online, offered, requested, teams };
    records.push(...collectProvenance([row], { telemetry }, seed, "telemetry"));
  }
  function read(day) {
    while (records.length && records[0].expires <= day) records.shift();
    const window = records.filter(r => r.ingestedAt <= day && r.access === "open").slice(-14);
    if (!window.length) return null;
    const latest = window.at(-1), a = window[0].row, b = latest.row;
    const elapsed = Math.max(1, b.at - a.at);
    const rate = key => (b[key] - a[key]) / elapsed;
    // Assumed introduction prior and average severities, not fitted to each town.
    const risk = r => Math.max(r.perceived, .26 * r.delivered - .9 * r.signoffs) * 2.5;
    let estimate = risk(a);
    const demand = [];
    for (const [i, { row, uncertain }] of window.entries()) {
      estimate += (uncertain ? .12 : .35) * (risk(row) - estimate);
      const prev = window[i - 1]?.row;
      if (prev) demand.push((row.offered - prev.offered) / (row.at - prev.at));
    }
    const trend = (risk(b) - risk(a)) / elapsed;
    const age = day - b.at;
    const prediction = forecast(demand, 0, p.bias / 100, latest.uncertain ? 2 : 1);
    return { at: b.at, age, stale: age > 14, uncertain: latest.uncertain, samples: window.length,
      estimate, trend, change: Math.abs(risk(b) - estimate) > 5, queue: b.queue,
      development: b.developmentQueue, release: b.deploymentQueue, pending: b.perceived,
      introductions: .26 * rate("delivered"), discovery: rate("discoveries"), recovery: .9 * rate("signoffs"),
      headroom: 1 - rate("compute") * 240 / (900 * (b.online + 2)),
      exhaustion: estimate >= p.limit ? 0 : trend > 0 ? (p.limit - estimate) / trend : -1,
      demand: prediction, automated: b.automated, inference: b.inference,
      local: b.requested.map((n, i) => n - b.teams[i]) };
  }
  return { ingest, read };
}

const clamp = (value, max) => Math.min(max, Math.max(0, Math.round(value)));
function regulate(p, o, active, state, day) {
  const target = p.limit * p.target / 100, cap = p.quota, prior = Math.min(cap, active.admission);
  if (p.controller === "fixed") return cap;
  if (!o || o.stale) return prior;
  const error = (target - o.estimate) / p.limit;
  switch (p.controller) {
    case "threshold":
      if (o.estimate >= target) state.closed = true;
      else if (o.estimate < .75 * target) state.closed = false;
      return state.closed ? 0 : cap;
    case "aimd": return error < 0 ? Math.floor(prior / 2) : Math.min(cap, prior + 1);
    case "pi": {
      const next = (state.integral ?? 0) + error * .4;
      const raw = cap / 2 + p.gain * error + next;
      if (!(raw > cap && error > 0 || raw < 0 && error < 0)) state.integral = next;
      return clamp(raw, cap);
    }
    case "buckets": {
      const dt = day - (state.day ?? 0);
      state.day = day;
      state.risk = Math.max(0, Math.min(10, (state.risk ?? 5) + dt * (.1 + o.recovery) -
        .26 * (o.automated - (state.used ?? 0))));
      state.compute = Math.max(0, Math.min(72, (state.compute ?? 24) + 20 * dt -
        (o.inference - (state.spent ?? 0))));
      state.used = o.automated;
      state.spent = o.inference;
      return Math.min(cap, Math.floor(Math.min(state.risk / .26, state.compute / 2) / p.cooldown));
    }
    case "backpressure": return clamp(cap + Math.min(1, o.development / 20) - o.queue / 4 - o.release / 6, cap);
    case "forecast":
    case "hybrid": {
      let best = -Infinity, choice = 0;
      for (let n = 0; n <= cap; n++) {
        const paths = o.demand.paths;
        const score = paths.reduce((sum, demand) => {
          const daily = Math.min(n * 5 / 7, demand + o.development / 14);
          const end = o.estimate + o.age * o.trend + 14 * 2.5 * (.26 * (daily + 1.4) - o.recovery);
          return sum + 14 * daily - 4 * Math.max(0, end - target) - Math.abs(prior - n);
        }, 0) / paths.length;
        if (score > best) { best = score; choice = n; }
      }
      return choice;
    }
    default: throw new Error("Missing admission policy");
  }
}

// [initial, minimum, maximum, implementation days, commitment days, switching credits]
function rules(p) {
  const limits = {
    admission: [16, 0, 16, 1, p.cooldown, 1], concurrency: [24, 1, 24, 1, 3, 1],
    fanout: [2, 0, 2, 1, 3, 1], repoQuota: [16, 0, 16, 1, 3, 1], orgQuota: [24, 0, 24, 1, 3, 1],
    reservation: [0, 0, 12, 2, 7, 1], priority: [0, 0, 7, 1, 3, 1], inference: [24, 0, 24, 1, 3, 1],
    model: [0, 0, 1, 7, 14, 2], diverse: [1, 0, 1, 7, 14, 2], approval: [50, 50, 100, 2, 7, 1],
    autonomy: [5, 0, 5, 7, 14, 2], release: [6, 0, 6, 1, 1, 1], responders: [0, 0, 2, 14, 28, 3],
    extra: [0, 0, p.elasticity, p.provision, 14, 4], pace: [100, 0, 100, 1, 3, 1],
    allocation: [50, 0, 100, 2, 7, 1], verifiers: [8, 1, 8, 2, 7, 1],
  };
  return Object.fromEntries(Object.entries(limits).map(([key, [initial, min, max, delay, minimum, cost]]) =>
    [key, { initial, min, max, delay, minimum, cost, needsEvidence: p.controller !== "fixed" }]));
}

function controllers(p) {
  if (["open", "adaptive"].includes(p.controller)) return [];
  const proposal = (key, value, reason, expected) => ({ key, value, reason, expected });
  const hybrid = p.controller === "hybrid";
  const list = [];
  function add(scope, interval, rights, propose) {
    list.push({ id: `${scope}:${p.controller}`, scope, interval, rights, propose });
  }
  if (p.fixed) add("enterprise", 1, Object.keys(p.fixed), () => Object.entries(p.fixed).map(([key, value]) =>
    proposal(key, value, "Fixed enterprise envelope", "Enforce the configured resource or permission bound")));
  add("workflow", p.cooldown, ["admission"], ({ day, observation: o, active }, state) =>
    [proposal("admission", regulate(p, o, active, state, day), `${p.controller}: target ${p.target}% of budget`,
      "Limit autonomous reviews per staffed day")]);
  add("organization", 7, ["allocation", "verifiers", "reservation", "extra"], ({ observation: o }) => {
    const stressed = o && (o.queue > 7 || o.exhaustion >= 0 && o.exhaustion < 28);
    return [proposal("allocation", p.allocation, "Scan allowance", "Share credits with discovery"),
      proposal("verifiers", p.verifiers, "Verification slots", "Bound concurrent checks"),
      proposal("reservation", hybrid && stressed ? 4 : 0, "Queue > 7 or runway < 28 days", "Protect inference for defense"),
      proposal("extra", stressed && (hybrid || p.controller === "forecast") ? p.elasticity : 0,
        "Queue > 7 or runway < 28 days", "Lease general runners from daily credits")];
  });
  if (hybrid) {
    add("enterprise", 1, ["admission", "priority", "release"], ({ observation: o }) => {
      const unsafe = o && o.estimate >= p.limit;
      return [...unsafe ? [proposal("admission", 0, "Estimated debt at budget", "Stop new automated reviews")] : [],
        proposal("priority", unsafe ? 5 : 0, "Estimated debt at budget", "Advance older defensive work"),
        proposal("release", unsafe && o.change ? 0 : 6, "Over budget and abrupt change", "Hold releases until reassessment")];
    });
    add("repository", 7, ["repoQuota", "concurrency"], ({ observation: o }) => {
      const busy = p.delegated && o && Math.max(...o.local) > 14;
      return [proposal("repoQuota", busy ? Math.max(1, p.quota - 1) : 16, "Local backlog > 14", "Limit a single team’s claims"),
        proposal("concurrency", busy ? 6 : 24, "Local backlog > 14", "Leave dispatch slots for defense")];
    });
    add("agent", 7, ["fanout"], ({ observation: o }) => [proposal("fanout", o?.queue > 12 ? 1 : 2,
      "Defense queue > 12", "Suppress second child sessions")]);
    add("organization", 28, ["responders"], ({ observation: o }) => [proposal("responders", o?.queue > 14 ? 1 : 0,
      "Defense queue > 14", "Transfer one reviewer to the desk")]);
  }
  return list.map((c, i) => ({ ...c, id: `${c.id}:${i}` }));
}

export function exportGovernor(input = {}) {
  const p = governorConfig(input);
  return { simulationOnly: true, assumptions: p, objective: { maximize: "delivered value", limit: p.limit,
    unit: "open severity", target: p.target, creditsPerDay: 24 }, actuators: rules(p),
    controllers: controllers(p).map(({ propose: _propose, ...contract }) => contract),
    telemetry: ["UAS session starts and continuations", "queue claims", "deployment receipts",
      "detector alerts", "grader sign-offs", "runner service", "inference charges"],
    mapping: { admission: "workflow admission", concurrency: "dispatch and queue claims", fanout: "child sessions",
      pace: "campaign pacing or suspension", inference: "execution and continuation budget",
      autonomy: "safe-output permission", approval: "human approval", minimum: "cooldown / quiet window",
      extra: "enterprise allocation", diverse: "independent grader" } };
}

export function securityGovernor(seed, input = {}, study = undefined) {
  return simulate(seed, input, false, study);
}

export function oracleBenchmark(seed, input = {}) {
  return simulate(seed, input, true);
}

export function operatingRegion(row, prior) {
  if (!prior || row.day - prior.day !== 28) throw new Error("Expected a 28-day operating window");
  const lateRate = (row.delivered - prior.delivered) / 28;
  const lateAuto = (row.automated - prior.automated) / 28;
  const productive = Number(lateRate >= 2 && lateAuto >= .25);
  const lateGrowth = row.debt - prior.debt;
  const growing = Number(lateGrowth > 7);
  return { lateRate, lateAuto, productive, lateGrowth, growing,
    bounded: Number(!row.violations && productive && !growing) };
}

function simulate(seed, input, oracle, study = undefined) {
  const policy = exportGovernor(input), p = policy.assumptions;
  const horizon = study?.horizon ?? p.warmup + p.intervention + p.recovery;
  const race = agentArmsRace(seed, { development: 100, defense: 50, autonomy: 5, diverse: 1,
    adaptive: Number(p.controller === "adaptive"), benign: p.benign, size: p.size, topology: p.topology,
    pressure: p.pressure, devReliability: p.reliability, defReliability: p.reliability }, horizon, study?.plant);
  const sensor = observer(seed, oracle ? { ...p, latency: 0, coverage: 100, sampling: 100, outage: 0,
    uncertainty: 0, retention: 21 } : p);
  const rules = controllers(p);
  if (study?.investment) {
    policy.actuators.learning = study.investment.rule;
    rules.push(study.investment.controller);
  }
  const initial = Object.fromEntries(Object.entries(policy.actuators).map(([k, v]) => [k, v.initial]));
  const loop = governance({ ...policy, initial, controllers: rules, shadow: !!p.shadow });
  let row = { ...race.measures(), ...race.ledger(), limit: p.limit, estimate: -1, exhaustion: -1,
    admission: 16, violations: 0, excess: 0, overshoot: 0, switches: 0, reversals: 0, overhead: 0,
    streak: 0, longest: 0, direction: 0, observation: null, active: initial, deferred: 0,
    admissions: 0, completions: 0, signedToday: 0 };
  function advance() {
    const day = row.day + 1;
    if (day > horizon) throw new Error("Governor horizon exceeded");
    const env = environment(day, p), observed = sensor.read(day);
    if (study) Object.assign(env, study.demand(day, env.demand));
    const observation = oracle && observed ? { ...observed, estimate: row.debt } : observed;
    const { active, cost, applied } = loop.step(day, observation, 24 - p.elasticity);
    const m = race.advance({ ...active, ...env, cost, delegated: p.delegated && !p.shadow, shadow: p.shadow });
    const ledger = race.ledger();
    const excess = Math.max(0, ledger.debt - p.limit);
    const streak = excess ? row.streak + 1 : 0;
    const direction = Math.sign(active.admission - row.admission);
    const result = { completions: m.delivered - row.delivered, admissions: ledger.admitted - row.admitted,
      queue: m.queue, signedToday: ledger.signoffs - row.signoffs };
    const plan = race.investments.at(-1);
    if (plan?.at === day + 7) loop.history.push({ day, due: plan.at, id: "finance:adaptive", scope: "enterprise",
      key: "investment", value: plan.action, observation: plan.observed, objective: policy.objective,
      reason: "Fortnightly #536 investment", expected: `Invest in ${plan.action}`, authority: "finance",
      outcome: "allow", shadow: !!p.shadow });
    if (plan?.applied === day) {
      const decision = loop.history.at(-1);
      decision.applied = day;
      decision.cost = 4;
      applied.push(decision);
    }
    loop.measure(day, result);
    row = { ...m, ...ledger, ...result, observation, limit: p.limit, admission: active.admission,
      estimate: observation?.estimate ?? -1, exhaustion: observation?.exhaustion ?? -1, active,
      switches: row.switches + applied.length,
      reversals: row.reversals + Number(direction * row.direction < 0), direction: direction || row.direction,
      overhead: row.overhead + cost + (plan?.applied === day ? 4 : 0), streak, longest: Math.max(row.longest, streak),
      violations: row.violations + Number(excess > 0), excess: row.excess + excess,
      overshoot: Math.max(row.overshoot, excess), deferred: ledger.offered - ledger.rejected - ledger.automated };
    sensor.ingest(row, !oracle && env.blackout);
    return row;
  }
  return { horizon, advance, measures: () => row, decisions: loop.history, events: race.events };
}
