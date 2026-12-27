import { fail, oneOf } from "./util.js";
import { MAX_ENTITIES } from "./catalog.js";
import { fields, whole, DOMAINS, STRATEGIES } from "./playbooks/manifest.js";
import { domainOf, regionsOf, sizeOf } from "./playbooks/settings.js";

export function defineDebt(input = {}) {
  if (input === false) return null;
  if (input === true) input = {};
  fields(input, ["strategy", "interestPercent", "savingPercent"], "game.debt");
  return Object.freeze({
    strategy: oneOf(input.strategy ?? "standard", STRATEGIES, "game.debt.strategy"),
    interestPercent: whole(input.interestPercent ?? 20, 0, 100, "game.debt.interestPercent"),
    savingPercent: whole(input.savingPercent ?? 30, 0, 50, "game.debt.savingPercent"),
  });
}

const sum = values => values.reduce((a, b) => a + b, 0);
const interest = (config, principal) => Math.min(30, Math.ceil(principal * config.interestPercent / 100));

// Minutes of additional work, not a health score. Freeze the quote at planning
// time: concurrent merges cannot retroactively change the cost of a job.
export function quoteDebt(debt, item, regions, minutes, { strategy = item.work?.strategy, skill = 75, implementation = minutes } = {}) {
  if (!debt) return null;
  const { config } = debt;
  strategy ??= config.strategy;
  const domain = domainOf(item);
  const balances = regions.map(id => debt.regions.get(`${domain}:${id}`)?.principal ?? 0);
  const cap = Math.floor(minutes / regions.length);
  const charges = balances.map(n => Math.min(cap, interest(config, n)));
  // A shortcut can save coding time, not the analysis and tests around it.
  const saving = strategy === "rapid" ? Math.floor(Math.min(minutes, implementation, regions.length * 60) * config.savingPercent / 100) : 0;
  const standard = sizeOf(item) * 2 + Number(item.health != null && item.health < 60) + Number(skill < 70);
  const changes = balances.map(n => {
    if (strategy === "refactor") return 0 - Math.min(n, cap, 30);
    return strategy === "rapid" ? 30 : standard;
  });
  const extra = sum(charges) + (strategy === "refactor" ? -sum(changes) : -saving);
  return { domain, regions, changes, charges, extra, minutes };
}

function debtMetrics(debt, item, repo) {
  let principal = 0, forecast = 0, benefit = 0;
  for (const id of regionsOf(debt.seed, item, repo)) {
    const row = debt.regions.get(`${domainOf(item)}:${id}`);
    if (!row?.principal) continue;
    const { principal: n, touches } = row, rate = interest(debt.config, n);
    const horizon = Math.min(10, touches), cost = Math.min(n, 30);
    principal += n;
    forecast += horizon * rate;
    benefit += horizon * (rate - interest(debt.config, n - cost)) - cost;
  }
  return { principal, forecast, benefit };
}

export function readQuote(plan) {
  fields(plan, ["domain", "regions", "changes", "charges", "extra", "minutes"], "debt plan");
  oneOf(plan.domain, DOMAINS, "debt domain");
  const { regions, changes, charges, extra } = plan;
  if (!Array.isArray(regions) || !regions.length || regions.length > 8 || new Set(regions).size !== regions.length ||
      regions.some(id => typeof id !== "string" || !id.trim() || id.length > 120) ||
      !Array.isArray(changes) || !Array.isArray(charges) || changes.length !== regions.length || charges.length !== regions.length)
    fail("Invalid debt regions");
  for (const n of changes) whole(n, -30, 30, "debt change");
  for (const n of charges) whole(n, 0, 30, "debt interest");
  whole(plan.minutes, 1, 10080, "debt base minutes");
  whole(extra, -Math.floor(plan.minutes / 2), Math.min(480, plan.minutes * 2), "debt effort");
  return plan;
}

// The journal retains merge order (not floor order) and the original footprint
// even when a repair replaces the head or the source PR disappears.
export function readDebt(saved) {
  if (saved == null) return null;
  fields(saved, ["seed", "config", "entries"], "saved debt");
  const { seed, entries } = saved, config = defineDebt(saved.config);
  if (!config || !(typeof seed === "string" || Number.isFinite(seed)) || !Array.isArray(entries) ||
      entries.length > MAX_ENTITIES || new Set(entries.map(e => e?.id)).size !== entries.length) fail("Invalid saved debt");
  const orders = new Set();
  for (const entry of entries) {
    fields(entry, ["id", "building", "plan", "order", "escapes"], "debt entry");
    if (![entry.id, entry.building].every(id => typeof id === "string" && id.length && id.length <= 120)) fail("Invalid debt attribution");
    readQuote(entry.plan);
    if (entry.escapes != null) {
      if (!entry.order || !Array.isArray(entry.escapes) || entry.escapes.length !== entry.plan.regions.length)
        fail("Invalid escaped debt");
      for (const minutes of entry.escapes) whole(minutes, 0, 64 * 10080, "escaped debt");
    }
    if (entry.order) orders.add(entry.order);
    whole(entry.order, 0, entries.length, "debt merge order");
  }
  if (orders.size !== entries.filter(e => e.order).length || [...orders].some(n => n > orders.size)) fail("Invalid debt merge order");
  return { seed, config, entries: structuredClone(entries) };
}

export function withDebt(model, game, previous = null, consequences = null) {
  const saved = previous?.name === model.name && previous.host === model.host ? previous.debt : model.savedDebt ?? model.debt;
  const config = saved?.config ?? game.debt, seed = saved?.seed ?? game.seed ?? model.name;
  const entries = new Map((saved?.entries ?? []).map(row => [row.id, row]));
  const regions = new Map(), buildings = new Map(), deltas = new Map();
  const debt = { config, seed, regions, principal: 0, borrowed: 0, repaid: 0, interest: 0, entries: [] };
  let order = 0;
  function building(id) {
    if (!buildings.has(id)) buildings.set(id, { debt: 0, interest: 0 });
    return buildings.get(id);
  }
  function region(id) {
    if (!regions.has(id)) regions.set(id, { principal: 0, interest: 0, touches: 0, balances: new Map() });
    return regions.get(id);
  }
  function deliver({ plan, building: owner }) {
    plan.regions.forEach((id, i) => {
      const r = region(`${plan.domain}:${id}`);
      r.touches++;
      r.interest += plan.charges[i];
      building(owner).interest += plan.charges[i];
      debt.interest += plan.charges[i];
    });
  }
  function merge(entry) {
    const { id, building: owner, plan } = entry;
    entries.set(id, { ...entry, order: ++order });
    let delta = 0;
    plan.regions.forEach((key, i) => {
      const r = region(`${plan.domain}:${key}`), change = plan.changes[i];
      if (change < 0) {
        // Repay only this region, oldest outstanding building first.
        let left = -change;
        for (const [source, balance] of r.balances) {
          if (!left) break;
          const paid = Math.min(left, balance);
          if (paid === balance) r.balances.delete(source);
          else r.balances.set(source, balance - paid);
          building(source).debt -= paid;
          debt.repaid += paid;
          r.principal -= paid;
          delta -= paid;
          left -= paid;
        }
      }
      // A refactor can repay old balances but never its own new debt.
      const borrowed = Math.max(0, change) + (entry.escapes?.[i] ?? 0);
      if (borrowed) {
        r.balances.set(owner, (r.balances.get(owner) ?? 0) + borrowed);
        building(owner).debt += borrowed;
        debt.borrowed += borrowed;
        r.principal += borrowed;
        delta += borrowed;
      }
    });
    deltas.set(id, delta);
  }
  for (const row of entries.values()) deliver(row);
  for (const row of [...entries.values()].filter(e => e.order).sort((a, b) => a.order - b.order)) merge(row);
  for (const e of model.entities) {
    if (e.kind !== "pull") continue;
    let row = entries.get(e.id);
    if (!row) {
      const plan = e.debtPlan ?? quoteDebt(debt, e, regionsOf(seed, e, model.name), 60 * sizeOf(e));
      row = { id: e.id, building: e.feature || e.id, plan, order: 0 };
      entries.set(e.id, row);
      deliver(row);
    }
    if (!row.order && e.state === "merged") {
      const outcome = consequences?.(e.id);
      if (outcome) {
        const { plan } = row;
        // Replace the previous health proxy on standard work with actual escaped findings.
        const changes = plan.changes.map(n => n > 0 && n < 30 ? 0 : n);
        row = { ...row, plan: { ...plan, changes }, escapes: outcome.charges };
      }
      merge(row);
    }
  }
  debt.entries = [...entries.values()];
  debt.principal = debt.borrowed - debt.repaid;
  const byId = new Map(model.byId);
  const entities = model.entities.map(e => {
    if (!["feature", "issue", "pull"].includes(e.kind)) return e;
    const item = { ...e };
    if (e.kind === "pull") {
      const { plan } = entries.get(e.id);
      item.debtDelta = deltas.get(e.id) ?? sum(plan.changes);
      item.debtEffort = 1 + plan.extra / plan.minutes;
    }
    if (e.kind === "feature" || e.kind === "pull" && !e.feature) Object.assign(item, building(e.id));
    if (e.kind !== "feature") item.debtMetrics = debtMetrics(debt, e, model.name);
    byId.set(e.id, item);
    return item;
  });
  const result = { ...model, entities, byId, debt };
  delete result.savedDebt;
  return result;
}
