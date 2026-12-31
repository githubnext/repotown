import { fail, isObject } from "./util.js";

// IDs are scoped to a simulation, not a reporting surface. An allocation,
// test result or asset view of the same execution must keep its ID.
export const transactionId = (...parts) => JSON.stringify(parts);
const stages = ["reserved", "committed", "settled", "released"];
const values = ["expenditure", "laborValue", "estimatedCost", "opportunityCost", "avoidedCost", "revenue", "counterfactualBenefit"];
const units = ["humanHours", "runnerHours", "credits", "tokens", "capacityHours", "estimatedHumanHours"];
const valid = n => Number.isFinite(n) && n >= 0;

/** @param {Record<string, any> & {cutoff?: number, repository?: string, center?: string}} input */
export function transaction(input) {
  const { id, source, time, clock, category, stage = "settled", quantities = {}, amounts = {}, currency = null } = input;
  if (![id, source, clock, category].every(s => typeof s === "string" && s.length) ||
      !stages.includes(stage) || !valid(time) || input.cutoff != null && (!valid(input.cutoff) || input.cutoff < time) ||
      !isObject(quantities) || !isObject(amounts) ||
      Object.keys(quantities).some(k => !units.includes(k) || !valid(quantities[k])) ||
      Object.keys(amounts).some(k => !values.includes(k) || !valid(amounts[k])) ||
      Object.keys(amounts).length && !(typeof currency === "string" && currency.length))
    fail("Invalid economic transaction");
  return { ...input, id, source, time, clock, category, stage, currency, quantities: { ...quantities }, amounts: { ...amounts } };
}

// Fold existing domain journals on demand. No second, unbounded event log.
export function reconcileEconomics(receipts) {
  const rows = new Map(), cutoffs = new Map(), stageTimes = new Map();
  for (const input of receipts) {
    const row = transaction(input), prior = rows.get(row.id);
    // A stock includes prior activity. Never add two cutoffs or the
    // individual payments behind the native payroll total to that stock.
    if (row.cutoff != null || row.source === "payroll" && row.stage === "settled") {
      const scope = transactionId(row.source, row.repository, row.center);
      const cutoff = row.cutoff ?? "events";
      if (cutoffs.has(scope) && cutoffs.get(scope) !== cutoff) fail(`Overlapping economic observations: ${scope}`);
      cutoffs.set(scope, cutoff);
    }
    if (prior) {
      const same = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => a[k] === b[k]);
      if (prior.source !== row.source || prior.currency !== row.currency || prior.clock !== row.clock ||
          !same(prior.quantities, row.quantities) || !same(prior.amounts, row.amounts) ||
          ["organization", "repository", "actor", "automation", "work", "run", "attempt", "incident",
            "center", "allocation", "defect", "repair", "valuation"].some(k => prior[k] !== row[k]))
        fail(`Conflicting economic transaction: ${row.id}`);
      // A terminal receipt can arrive first. Check every observed stage,
      // not just the one that currently contributes to the balance.
      const rank = stages.indexOf(row.stage), highest = stages.indexOf(prior.stage);
      const times = stageTimes.get(row.id) ?? new Map([[highest, prior.time]]);
      for (const [other, time] of times) {
        if (rank === other && row.time !== time || rank !== other && rank >= 2 && other >= 2 ||
            (rank - other) * (row.time - time) < 0)
          fail(`Conflicting economic transaction: ${row.id}`);
      }
      times.set(rank, row.time);
      stageTimes.set(row.id, times);
      if (highest >= rank) continue;
    }
    rows.set(row.id, row);
  }
  /** @type {Record<string, number>} */
  const quantities = {};
  const currencies = Object.create(null), outstanding = {};
  let unattributed = 0;
  for (const row of rows.values()) {
    if (row.stage === "released") continue;
    if (!row.organization && !row.repository && !row.actor && !row.automation && !row.work && !row.incident && !row.attempt) unattributed++;
    const bucket = row.stage === "settled" ? quantities : outstanding;
    for (const [unit, n] of Object.entries(row.quantities)) bucket[unit] = (bucket[unit] ?? 0) + Number(n);
    if (!row.currency) continue;
    const account = currencies[row.currency] ??= { reserved: 0, committed: 0, expenditure: 0, revenue: 0 };
    if (row.stage !== "settled") account[row.stage] += row.amounts.expenditure ?? 0;
    else for (const [key, n] of Object.entries(row.amounts)) account[key] = (account[key] ?? 0) + Number(n);
  }
  return { transactions: rows.size, unattributed, quantities, outstanding, currencies: { ...currencies } };
}

export function serviceCost({ payroll = 0, runnerHours = 0, credits = 0 }, runnerPrice) {
  return payroll + runnerHours * runnerPrice + credits / 100;
}

export function investmentReturn(grossHours, laborHours, wage, cost) {
  const avoidedCost = grossHours * wage, netValue = avoidedCost - cost;
  return { avoidedCost, capacityReleased: grossHours - laborHours, netValue, roi: cost ? netValue / cost : null,
    paidBack: grossHours > 0 && netValue >= 0 };
}

export function cashPosition(capital, receipts, spend, insolvent = 0) {
  const profit = receipts - spend, cash = capital + profit;
  return { receipts, spend, profit, cash, insolvent: Number(insolvent || cash < 0) };
}

export function actionService(run, job, time = job.endedAt ?? run.endedAt) {
  const { repository, organization, actor, work = run.event.target || run.event.pull } = run.event;
  return transaction({ id: transactionId("actions", repository, run.id, job.key), source: "actions",
    category: "execution", time, clock: "second", repository, organization, actor, work,
    automation: run.workflow, attempt: job.key, run: run.id, quantities: { runnerHours: job.usage / 3600 },
    currency: "runner-cost-unit", amounts: { expenditure: job.cost } });
}

// Fiscal employment is paid by period. Its hourly allocation is not another
// invoice. Other portfolios actually debit payroll per occupied slot.
export function portfolioService(e, runnerPrice = null, fiscal = false) {
  const runner = e.type === "ci", credits = e.credits ?? 0;
  if (!runner && e.payroll == null && !credits) return null;
  const quantities = { ...runner && { runnerHours: 1 }, ...credits && { credits },
    ...e.payroll != null && { humanHours: 1 } };
  const priced = runnerPrice != null;
  const amounts = fiscal ? { laborValue: e.payroll ?? 0 } :
    { expenditure: priced ? serviceCost({ payroll: e.payroll, runnerHours: Number(runner), credits }, runnerPrice) : e.payroll ?? 0 };
  return transaction({ id: transactionId("portfolio", e.pool, e.time, e.work, e.actor, e.type, e.run, e.attempt),
    source: "portfolio", category: e.type, time: e.time, clock: "hour", organization: e.pool,
    repository: e.repo, actor: e.actor, work: e.work, automation: e.automation, attempt: e.attempt,
    incident: e.incident, run: e.run, step: e.step, kind: e.kind, manualTest: e.manualTest,
    quantities, currency: priced && !fiscal ? "USD" : "portfolio-unit", amounts });
}

export function payrollReceipt(repository, job, stage, time) {
  return transaction({ id: transactionId("payroll", repository, job.period, job.seat, job.key, job.rule, job.claimedAt),
    source: "payroll", stage, category: job.action, clock: "second", time, repository, actor: job.owner,
    work: job.target, currency: "coin", amounts: { expenditure: job.pay } });
}

export function nativeLabor(repository, now, accounting, payroll, jobs) {
  const rows = [];
  for (const actor of Object.values(accounting.actors)) {
    for (const [category, seconds] of Object.entries(actor.byActivity)) if (seconds)
      rows.push(transaction({ id: transactionId("intervals", repository, accounting.since, now, actor.actorId, category),
        source: "human-intervals", clock: "second", time: now, cutoff: now, repository, actor: actor.actorId, category,
        quantities: { humanHours: Number(seconds) / 3600 } }));
  }
  rows.push(transaction({ id: transactionId("payroll", repository, now), source: "payroll", category: "paid",
    clock: "second", time: now, cutoff: now, repository, currency: "coin", amounts: { expenditure: payroll.paid } }));
  for (const job of jobs.values()) if (job.pay) rows.push(payrollReceipt(repository, job, "reserved", job.claimedAt ?? job.ready));
  return rows;
}
