// The AI Credits (AIC) economy of agent factories, modelled on GitHub Agentic Workflows (github/gh-aw). 1 AIC is
// $0.01 of model inference. Every run costs AIC drawn from a stochastic model fitted to real gh-aw runs; a
// factory's max-daily-ai-credits stalls it for the rest of a game day, its max-ai-credits stops a run that goes over,
// and the city's monthly budget breaks every factory once it runs dry. Game coins are separate from gh-aw
// adoption evidence: fallback acceptance is not a human decision, even when it earns coins.
import { fail, isObject, hash } from "./util.js";
import { ENGINES } from "./catalog.js";
import { transaction, transactionId } from "./economic-accounting.js";

// A game day lasts as long as the schedule trigger's "daily" interval; a month is 30 days.
const DAY = 20, DAYS = 30, HOUR = DAY / 24;

/**
 * The cost model, fitted to 219 github/gh-aw agentic workflow runs with AI Credits (2026-12-05 to 12-12; overall
 * median 3.8 AIC, p90 13.7, p99 58, a log-normal with sigma 1.1). Run cost = exp(mu + sigma * Z): mu is the
 * factory's log-median (its engine's median run, plus a little per tool, plus a fixed per-factory offset, as
 * workflows differ) and sigma the run-to-run spread of its trigger (event-triggered workflows are steady, scheduled
 * and manual ones vary more). 14% of runs fail, at about a third of the cost and with no outputs.
 */
const COST = Object.freeze({
  median: Object.freeze({ copilot: 4.0, claude: 9.0, codex: 4.1, pi: 1.95, agy: 4.0 }),
  tool: 0.15,
  spread: 0.45,
  sigma: Object.freeze({ issues: 0.6, pull_request: 0.6, ready_for_review: 0.6, issue_comment: 0.6, push: 0.6, workflow_dispatch: 0.9, schedule: 1.2 }),
  failure: 0.14,
  failedCost: 0.36,
  max: 250,
});

/**
 * Adoption and Value of each safe output, from gh-aw delivery and adoption data (agent pull requests opened
 * 2026-10-01 to 11-20: 79% merged after a median 2 h; agent issues: 14% completed after a median 10 min, the rest
 * closed as not planned; comments, labels and reviews are accepted on delivery). lag is the median hours to the
 * decision and lagSd its log spread. value is the coins an adopted output earns (a game weighting: a merged pull
 * request is worth more than a comment).
 */
const VALUE = Object.freeze({
  "add-comment": Object.freeze({ value: 1, adopt: 0.97, lag: 0, lagSd: 0 }),
  "add-labels": Object.freeze({ value: 1, adopt: 0.99, lag: 0, lagSd: 0 }),
  "close-issue": Object.freeze({ value: 3, adopt: 0.9, lag: 0, lagSd: 0 }),
  "create-issue": Object.freeze({ value: 4, adopt: 0.14, lag: 0.16, lagSd: 2, rejectLag: 2, rejectSd: 2 }),
  "create-pull-request": Object.freeze({ value: 10, adopt: 0.79, lag: 2, lagSd: 2, rejectLag: 2, rejectSd: 2.2 }),
});

// Game defaults: a monthly city budget, per-factory guardrails and the cost to build a factory.
const DEFAULTS = Object.freeze({ budget: 2000, maxAic: 100, maxDailyAic: 60, build: 10 });
const MAX_LAG = 3 * DAY;

// gh-aw-adoption-v1 rules for the publications, mutations and delegations the town ships.
const FALLBACK = new Set(["add-comment", "add-labels", "remove-labels", "close-issue", "close-pull-request",
  "update-issue", "assign-to-agent", "add-reviewer", "create-pull-request-review-comment", "push-to-pull-request-branch"]);

const normal = rng => {
  const u = Math.max(rng(), 1e-12), v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
// A fixed normal deviate per string (the factory's own cost level), from two hashes.
const fixedNormal = key => Math.sqrt(-2 * Math.log(Math.max(hash(`${key}:u`), 1e-12))) * Math.cos(2 * Math.PI * hash(`${key}:v`));
const round = v => Math.round(v * 100) / 100;

/** A factory's log-median run cost: its engine, its tools and its own offset (fixed by its id). */
function logMedian(agent) {
  const engine = ENGINES.includes(agent.engine) ? agent.engine : "copilot";
  return Math.log(COST.median[engine] ?? COST.median.copilot) + COST.tool * (agent.workflow?.tools?.length ?? 0) + COST.spread * fixedNormal(`aic:${agent.id}`);
}

/**
 * Samples one run of agent { id, engine, workflow } with rng () => [0, 1): { aic, failed }. trigger is the event
 * that started it (default the workflow's own). Costs are in AIC, rounded to cents of a credit.
 */
function sampleRun(agent, rng, trigger) {
  if (!isObject(agent)) fail("sampleRun: expects an agent");
  if (typeof rng !== "function") fail("sampleRun: rng must be a function () => [0, 1)");
  const on = trigger ?? agent.workflow?.on ?? "workflow_dispatch";
  const sigma = COST.sigma[on] ?? COST.sigma.workflow_dispatch;
  let aic = Math.exp(logMedian(agent) + sigma * normal(rng));
  const failed = rng() < COST.failure;
  if (failed) aic *= COST.failedCost;
  return { aic: round(Math.min(COST.max, Math.max(0.01, aic))), failed };
}

/** Sample game rewards and proposal delays, not the lifecycle status of fallback outputs. */
function sampleAdoption(output, rng) {
  const v = VALUE[output];
  if (!v) return null;
  const adopted = rng() < v.adopt;
  const [median, sd] = adopted ? [v.lag, v.lagSd] : [v.rejectLag ?? v.lag, v.rejectSd ?? v.lagSd];
  const after = median > 0 ? Math.min(MAX_LAG, median * HOUR * Math.exp(sd * normal(rng))) : 0;
  return { adopted, after, value: adopted ? v.value : 0 };
}

const credits = (value, where, allowZero = false) => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || (!allowZero && value === 0) || value > 1e9) fail(`${where} must be a positive number of AI Credits`);
  return Math.round(value * 100) / 100;
};
/** Validates a workflow's AIC guardrail; null or undefined keeps the default. */
const guardrail = (value, where) => (value == null ? null : credits(value, where));

/**
 * Validates game.economy: false turns the economy off (runs are free and never fail); otherwise
 * { budget, maxAic, maxDailyAic, build } in AI Credits override the defaults.
 */
function defineEconomy(input) {
  if (input === false) return null;
  if (input == null || input === true) return DEFAULTS;
  if (!isObject(input)) fail("game.economy must be false or an object { budget, maxAic, maxDailyAic, build }");
  for (const key of Object.keys(input)) if (!Object.hasOwn(DEFAULTS, key)) fail(`game.economy.${key} is not an economy option (${Object.keys(DEFAULTS).join(", ")})`);
  /** @type {Record<keyof typeof DEFAULTS, number>} */
  const out = { ...DEFAULTS };
  for (const key of ["budget", "maxAic", "maxDailyAic"]) if (input[key] != null) out[key] = credits(input[key], `game.economy.${key}`);
  if (input.build != null) out.build = credits(input.build, "game.economy.build", true);
  return Object.freeze(out);
}

/**
 * The economy state of one world. host: { time, emit(type, detail) }. settings come from defineEconomy (null is
 * off). The runner asks it before each run (check), charges each finished run (charge) and credits adoptions.
 */
function createEconomy(host, settings, rng) {
  const counts = () => ({ delivered: 0, acceptedHuman: 0, acceptedFallback: 0, rejected: 0, unknown: 0 });
  const totals = counts();
  function adoption(c) {
    const adopted = c.acceptedHuman + c.acceptedFallback;
    const decided = adopted + c.rejected;
    return { ...c, adopted, pending: c.delivered - decided - c.unknown, rate: decided ? adopted / decided : null };
  }
  const factories = new Map(), targetValue = new Map();
  let wallet = settings?.budget ?? 0, spent = 0, value = 0, runs = 0, failures = 0, month = 0, day = 0, broken = false;
  let stalledDays = 0, lastStall = -1, exhaustedDay = 0;
  const pending = [];
  const factory = id => {
    if (!factories.has(id)) factories.set(id, { day: -1, today: 0, spent: 0, lastAic: null, value: 0, runs: 0, stalled: false, counts: counts() });
    const f = factories.get(id);
    if (f.day !== day) { f.day = day; f.today = 0; f.stalled = false; }
    return f;
  };
  const capOf = (agent, key) => agent.workflow?.[key] ?? settings[key];
  function breakIfEmpty(id) {
    if (wallet > 0 || broken) return;
    broken = true;
    exhaustedDay = (day % DAYS) + 1;
    host.emit("economy:broken", { id, month: month + 1, day: exhaustedDay });
  }

  /** Rolls the calendar forward; returns true when a new month refilled the budget. */
  function clock(now) {
    if (!settings) return false;
    const d = Math.floor(now / DAY + 1e-9);
    if (d === day) return false;
    const m = Math.floor(d / DAYS);
    const refill = m !== month;
    day = d;
    if (refill) {
      month = m; wallet = settings.budget; spent = 0; broken = false;
      stalledDays = 0; lastStall = -1; exhaustedDay = 0;
      for (const f of factories.values()) f.spent = 0;
      host.emit("economy:month", { month: month + 1, budget: wallet });
    }
    host.emit("economy:day", { day: (day % DAYS) + 1, month: month + 1 });
    return refill;
  }

  /** Whether agent may start a run now: "ok", "stalled" (its daily cap is spent) or "broken" (no budget left). */
  function check(agent, manual) {
    if (!settings) return "ok";
    if (broken) return "broken";
    const f = factory(agent.id), cap = capOf(agent, "maxDailyAic");
    // gh-aw skips the daily guardrail for manual workflow_dispatch runs: a person chose to spend.
    if (manual || f.today < cap) return "ok";
    if (!f.stalled) {
      f.stalled = true;
      if (lastStall !== day) { lastStall = day; stalledDays++; }
      host.emit("economy:stalled", { id: agent.id, today: round(f.today), cap });
    }
    return "stalled";
  }
  /** Samples a run's cost when it starts. */
  function quote(agent, trigger, effort = 1) {
    if (!settings) return { aic: 0, failed: false };
    const run = sampleRun(agent, rng, trigger), cap = capOf(agent, "maxAic");
    run.aic = Math.max(0.01, round(run.aic * effort));
    // max-ai-credits: the firewall stops a run at its per-run budget, and a stopped run fails.
    return run.aic > cap ? { aic: cap, failed: true, capped: true } : run;
  }
  /** Charges a finished run; returns { aic, failed } with failed set when the budget ran out during the run. */
  function charge(agent, run, transaction = undefined) {
    if (!settings) return { aic: 0, failed: false };
    const f = factory(agent.id), aic = Math.min(run.aic, wallet), short = run.aic > wallet;
    wallet = round(wallet - aic); spent = round(spent + aic);
    f.today = round(f.today + aic); f.spent = round(f.spent + aic); f.lastAic = aic; f.runs++; runs++;
    const failed = run.failed || short;
    if (failed) failures++;
    host.emit("economy:charged", { id: agent.id, aic, failed, capped: !!run.capped, wallet, today: f.today,
      ...transaction && { transaction: { ...transaction, quantities: { credits: aic === run.aic ? transaction.quantities.credits : aic } } } });
    breakIfEmpty(agent.id);
    return { aic, failed };
  }
  /** Charges a flat cost; throws when the budget cannot pay it. */
  function pay(id, amount, reason, category = "implementation", incident = null) {
    if (!settings || !amount) return;
    if (broken || wallet < amount) fail(`${reason} costs ${amount} AIC; only ${round(wallet)} AIC left this month`);
    wallet = round(wallet - amount); spent = round(spent + amount);
    factory(id).spent = amount;
    host.emit("economy:charged", { id, aic: amount, failed: false, capped: false, wallet, reason,
      transaction: transaction({ id: transactionId("wallet", host.repository, id, month, spent), source: "economy",
        category, incident, clock: "second", time: host.time, repository: host.repository,
        automation: id, quantities: { credits: amount } }) });
    breakIfEmpty(id);
  }
  function recordDelivery(id) {
    const local = factory(id).counts;
    totals.delivered++;
    local.delivered++;
    return local;
  }
  function recordOutcome(local, outcome) {
    totals[outcome]++;
    local[outcome]++;
  }
  function credit(id, output, target, outcome, earned) {
    if (earned) {
      value += earned;
      factory(id).value += earned;
      targetValue.set(target, (targetValue.get(target) ?? 0) + earned);
    }
    const adopted = outcome === "acceptedHuman" || outcome === "acceptedFallback";
    host.emit("economy:value", { id, output, target, adopted, outcome, value: earned, total: value });
  }
  /** Only applied effects reach here, not dispatched runs or parcels in transit. */
  function deliver(agent, output, target) {
    const a = sampleAdoption(output, rng);
    const local = recordDelivery(agent.id);
    if (output === "create-pull-request" || output === "create-issue") {
      pending.push({ agent: agent.id, output, target, adopted: a.adopted, local, due: host.time + a.after });
    } else {
      const outcome = FALLBACK.has(output) ? "acceptedFallback" : "unknown";
      recordOutcome(local, outcome);
      if (a) credit(agent.id, output, target, outcome, a.value);
    }
  }
  /** Check the delivered proposal against current evidence before paying its simulated reward. */
  function due(decide) {
    if (!pending.length) return [];
    const now = host.time, out = [];
    for (let i = 0; i < pending.length;) {
      if (pending[i].due > now + 1e-9) { i++; continue; }
      const outcome = decide(pending[i]);
      if (outcome === "pending") { i++; continue; }
      const p = pending.splice(i, 1)[0];
      recordOutcome(p.local, outcome);
      p.adopted = outcome === "acceptedHuman";
      p.value = p.adopted ? VALUE[p.output].value : 0;
      credit(p.agent, p.output, p.target, outcome, p.value);
      if (outcome !== "unknown") out.push(p);
    }
    return out;
  }
  function forget(id) { factories.delete(id); targetValue.delete(id); }

  function factoryStatus(agent) {
    if (!settings) return null;
    const f = factory(agent.id);
    return { today: round(f.today), maxDailyAic: capOf(agent, "maxDailyAic"), maxAic: capOf(agent, "maxAic"),
      spent: round(f.spent), lastAic: f.lastAic, value: f.value, runs: f.runs, stalled: f.stalled, adoption: adoption(f.counts) };
  }
  /** A plain snapshot for HUDs, tests and clients. */
  function snapshot(agents = []) {
    if (!settings) return null;
    const monthDay = (day % DAYS) + 1;
    const brokenDays = broken ? monthDay - exhaustedDay + 1 - Number(lastStall === day - monthDay + exhaustedDay) : 0;
    return { day: monthDay, month: month + 1, days: DAYS, dayLength: DAY, budget: settings.budget, wallet: round(wallet),
      spent: round(spent), value, runs, failures, broken, stalledDays: stalledDays + brokenDays, exhaustedDay,
      pending: pending.length, targetValue: Object.fromEntries(targetValue),
      adoption: adoption(totals), factories: Object.fromEntries(agents.map(a => [a.id, factoryStatus(a)])) };
  }
  const awaitsAdoption = (id, head = null) => pending.some(p => p.target === id && p.output === "create-pull-request" &&
    (!head || !p.authorized || !p.authorized.every((part, i) => part === head[i])));
  const revoke = id => {
    for (const p of pending) if (p.target === id) delete p.authorized;
  };
  const saveAdoptions = () => pending.filter(p => p.output === "create-pull-request")
    .map(({ agent, target, adopted, due, authorized }) => ({ agent, target, adopted, remaining: Math.max(0, due - host.time),
      ...(authorized && { authorized: [...authorized] }) }));
  function restoreAdoptions(entries, saved = null) {
    if (saved) {
      if (![saved.wallet, saved.spent, saved.value, saved.runs, saved.failures, saved.month, saved.day].every(v =>
        Number.isFinite(v) && v >= 0) || saved.wallet > (settings?.budget ?? 0)) fail("Invalid saved Actions economy");
      ({ wallet, spent, value, runs, failures, month, day, broken, stalledDays, lastStall, exhaustedDay } = saved);
      Object.assign(totals, saved.totals);
      for (const [id, state] of saved.factories) factories.set(id, state);
      for (const [id, amount] of saved.targetValue) targetValue.set(id, amount);
    }
    for (const { agent, target, adopted, remaining, authorized } of entries) {
      if (typeof target !== "string" || typeof agent !== "string" || typeof adopted !== "boolean" ||
          authorized && (!adopted || remaining || !Array.isArray(authorized) || authorized.length !== 2 ||
            authorized.some(part => typeof part !== "string")) ||
          !Number.isFinite(remaining) || remaining < 0 || remaining > MAX_LAG || awaitsAdoption(target)) fail("Invalid saved adoption");
      const local = saved && factories.has(agent) ? factories.get(agent).counts : recordDelivery(agent);
      pending.push({ agent, target, adopted, authorized, output: "create-pull-request", local, due: host.time + remaining });
    }
    for (const { agent, target, adopted, remaining } of saved?.issues ?? [])
      pending.push({ agent, target, adopted, output: "create-issue", local: factory(agent).counts, due: host.time + remaining });
  }
  const save = () => ({ wallet, spent, value, runs, failures, month, day, broken, stalledDays, lastStall, exhaustedDay,
    totals, factories: [...factories], targetValue: [...targetValue],
    issues: pending.filter(p => p.output === "create-issue").map(({ agent, target, adopted, due }) =>
      ({ agent, target, adopted, remaining: Math.max(0, due - host.time) })) });
  return { get on() { return !!settings; }, get broken() { return broken; }, get pending() { return pending.length; },
    get spent() { return spent; },
    settings, clock, check, quote, charge, pay, deliver, due, forget, factoryStatus, snapshot,
    awaitsAdoption, saveAdoptions, restoreAdoptions, save, revoke };
}

export { COST, VALUE, DAY, DAYS, DEFAULTS, credits, defineEconomy, guardrail, sampleRun, sampleAdoption, createEconomy };
