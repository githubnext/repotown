import { chargeCenter, remainingFunding } from "./enterprise.js";
import { filterLatentCounts, measure } from "./latent-estimation.js";
import { whole } from "./playbooks/manifest.js";
import { sum } from "./experiment-statistics.js";

// Cash flows conserve value. Only production, consumed resources and damage
// cross the boundary. A reserve is a promise, not a second expense.
export function securityLedger() {
  const accounts = new Map(), entries = [];
  let opening = 0, value = 0, expense = 0, damage = 0;
  function open(id, capital) {
    if (!id || accounts.has(id)) throw new Error("Duplicate or missing account");
    opening += whole(capital, 0, 1e9, "capital");
    accounts.set(id, { id, balance: capital, opening: capital });
  }
  function account(id) {
    if (!accounts.has(id)) throw new Error(`Unknown account ${id}`);
    return accounts.get(id);
  }
  function post(at, kind, category, amount, from, to, ref = "", center = undefined) {
    whole(amount, 0, 1e9, category);
    const debit = from && account(from), credit = to && account(to);
    if (kind === "transfer" ? !debit || !credit || from === to :
      kind === "product" ? debit || !credit :
        !["expense", "damage"].includes(kind) || !debit || credit) throw new Error("Invalid posting");
    if (!amount) return;
    if (center) {
      if (amount > remainingFunding(center)) throw new Error("Unfunded security decision");
      chargeCenter(center, category, amount);
    }
    if (debit) debit.balance -= amount;
    if (credit) credit.balance += amount;
    if (kind === "expense") expense += amount;
    if (kind === "damage") damage += amount;
    if (kind === "product") value += amount;
    entries.push({ at, kind, category, amount, from, to, ref });
  }
  function reconcile() {
    const welfare = value - expense - damage;
    if (sum([...accounts.values()].map(a => a.balance)) !== opening + welfare) {
      throw new Error("Security accounts do not reconcile");
    }
    return { welfare, value, expense, damage };
  }
  return { open, account, post, entries, reconcile };
}

// Each observer keeps its own finite prefix. Missing evidence is not a clean
// measurement. Scoring truth never becomes part of the observer's record.
export function economicActor(id, objective, budget, tolerance, horizon) {
  const records = new Map();
  function observe(subject, count, sensitivity) {
    const history = [...(records.get(subject)?.history ?? []), count].slice(-horizon);
    const estimate = filterLatentCounts(history, { initialMean: 2, sensitivity,
      initialVariance: 2, processVariance: .4, forecastSteps: 0 }).filtered.at(-1);
    const risk = estimate.mean + (1 - tolerance) * Math.sqrt(estimate.variance);
    records.set(subject, { history, risk, estimate });
    return risk;
  }
  return { id, objective, budget, tolerance, horizon, records, observe };
}

export function sampleControls(defects, sensitivity, coverage, rng) {
  let count = 0, available = false;
  for (let i = 0; i < 8; i++) {
    const result = measure({ truth: i < defects, sensitivity, specificity: .97, coverage, reporting: 1, random: rng });
    available ||= result.observed;
    count += Number(result.finding);
  }
  return available ? count : null;
}

export function responsibility({ liability, cap, service, warranty }, harm, negligent, stale) {
  const share = { consumer: 0, shared: .5, supplier: .8, negligence: Number(negligent), strict: 1 }[liability];
  if (share == null) throw new RangeError("Unknown responsibility rule");
  return Math.min(harm, cap, Math.max(Math.round(share * harm), service, stale ? warranty : 0));
}

// Annual aggregate limit, per-occurrence retention. Freeze the award when
// filed: later renewals can neither top it up nor retroactively exclude it.
export function fileClaim(policy, at, loss, systemic, evidence) {
  if (!policy || at < policy.start || at >= policy.end) return { amount: 0, reason: "uninsured" };
  if (policy.exclude && systemic) return { amount: 0, reason: "common cause excluded" };
  if (policy.evidence && !evidence) return { amount: 0, reason: "missing evidence" };
  const amount = Math.min(policy.remaining, Math.max(0, loss - policy.deductible));
  const reason = !policy.remaining ? "limit exhausted" : !amount ? "below deductible" : "investigation";
  policy.remaining -= amount;
  return { amount, reason };
}

export function insuranceMarket(ledger, p) {
  const { post, account } = ledger;
  const carriers = ["Harbor", "Beacon"].map((id, i) => {
    ledger.open(id, p.capital);
    return { ...economicActor(id, "underwriting surplus", p.capital, .35 + .25 * i, 3 + i),
      reserve: 0, failed: false, paid: new Map(), book: [], history: [] };
  });
  const treaty = economicActor("Mutual", "limit aggregate catastrophe loss", p.capital, .25, 5);
  ledger.open(treaty.id, treaty.budget);
  const totals = { premiums: 0, transferred: 0, reinsured: 0, expenses: 0, withdrawn: 0, defaults: 0 };
  function renew() {
    for (const c of carriers) c.book = [];
  }
  function quote(c, at, customer, size, root, signal, certified, prevention) {
    const risk = c.observe(customer, signal, p.quality / 100);
    const capital = account(c.id).balance - c.reserve;
    const limit = p.limit * size;
    if (c.failed || capital < .12 * (limit + sum(c.book.map(b => b.limit))) ||
        p.mandatory && !certified) {
      totals.withdrawn++;
      return null;
    }
    const experience = (c.paid.get(customer) ?? 0) / (4 + Math.floor(at / 4));
    const same = c.book.filter(b => b.root === root).length;
    const loading = p.book === "balanced" ? same * 3 : p.book === "concentrated" ? (same ? -2 : 1) : 0;
    const discount = p.insurance === "incentive" ? p.discount * Math.min(1, prevention / (15 * size)) / 100 : 0;
    const price = p.insurance === "flat" ? 10 * size :
      (size * (4 + risk * 2.4 + loading - 2 * Number(certified) - c.tolerance) + experience) *
      (1 - discount) * (1 - p.deductible / 60) * (p.limit / 60) ** .4;
    return { carrier: c.id, customer, start: at, end: at + 4, root, risk, limit, remaining: limit,
      premium: Math.max(2, Math.round(price)), deductible: p.deductible * size,
      exclude: p.exclude, evidence: p.mandatory };
  }
  function bind(policy, center) {
    const { carrier, customer, start, premium } = policy;
    const c = carriers.find(row => row.id === carrier);
    c.book.push(policy);
    c.history.push(policy);
    post(start, "transfer", "insurance", premium, customer, carrier, customer, center);
    post(start, "transfer", "reinsurance", Math.ceil(premium * .15), carrier, treaty.id, customer);
    totals.premiums += premium;
  }
  function reserve(at, claim) {
    if (!claim.amount) return;
    const c = carriers.find(row => row.id === claim.carrier);
    c.reserve += claim.amount;
    const cost = Math.min(1, Math.max(0, account(c.id).balance));
    post(at, "expense", "investigation", cost, c.id, null, claim.id);
    totals.expenses += cost;
  }
  function settle(at, claim) {
    if (!claim.amount) return 0;
    const c = carriers.find(row => row.id === claim.carrier);
    c.reserve -= claim.amount;
    const ceded = Math.min(account(treaty.id).balance, Math.floor(Math.max(0, claim.amount - 12) * .5));
    post(at, "transfer", "treaty recovery", ceded, treaty.id, c.id, claim.id);
    const paid = Math.min(account(c.id).balance, claim.amount);
    post(at, "transfer", "indemnity", paid, c.id, claim.firm, claim.id);
    if (paid < claim.amount && !c.failed) {
      c.failed = true;
      totals.defaults++;
    }
    c.paid.set(claim.firm, (c.paid.get(claim.firm) ?? 0) + paid);
    totals.reinsured += ceded;
    totals.transferred += paid;
    return paid;
  }
  return { carriers, totals, treaty, renew, quote, bind, reserve, settle };
}
