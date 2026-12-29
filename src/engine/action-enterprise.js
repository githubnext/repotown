import { fail, isObject, oneOf } from "./util.js";

export const HOSTED = ["hosted", "larger"];
export const SELF_HOSTED = ["persistent", "ephemeral"];
const SCOPES = ["enterprise", "organization", "team", "repository"];
// GitHub reports these cancellations as cancelled; the ledger separates work replaced by newer work.
const SUPERSEDED = ["pending replacement", "cancel-in-progress", "concurrency queue full"];

/**
 * The control a player or NPC may use, its plane and whether GitHub offers it.
 * Experimental controls are research hypotheses, not GitHub features.
 */
export const CONTROLS = Object.freeze({
  register: { plane: "author", native: true, summary: "Add or change a workflow, including runs-on, matrix, concurrency and needs" },
  dispatch: { plane: "author", native: true, summary: "Trigger a workflow the actor can write to" },
  cancel: { plane: "author", native: true, summary: "Cancel a workflow run" },
  rerun: { plane: "author", native: true, summary: "Re-run a completed workflow run" },
  group: { plane: "administrator", native: true, summary: "Create or delete a runner group" },
  access: { plane: "administrator", native: true, summary: "Choose organizations, repositories and workflows that may use a runner group" },
  assign: { plane: "administrator", native: true, summary: "Move a runner pool into a runner group" },
  budget: { plane: "administrator", native: true, summary: "Set a spending budget, alerts and stop usage" },
  disable: { plane: "administrator", native: true, summary: "Disable GitHub Actions for an organization or repository" },
  reservation: { plane: "administrator", native: false, summary: "Hold runners in a shared pool for one organization" },
  share: { plane: "administrator", native: false, summary: "Share queued capacity fairly by organization or team" },
  cap: { plane: "administrator", native: false, summary: "Limit concurrent runners of a hardware class per organization" },
  chargeback: { plane: "administrator", native: false, summary: "Internal showback or chargeback rates" },
  resize: { plane: "operator", native: true, summary: "Set self-hosted fleet size (for example ARC minRunners and maxRunners)" },
  online: { plane: "operator", native: true, summary: "Take self-hosted runners or shared infrastructure offline" },
  tune: { plane: "operator", native: true, summary: "Set self-hosted warm pool, idle expiry and cooldown" },
});

/** Simulation parameters that no player plane controls. */
export const ENVIRONMENT = Object.freeze({
  policy: "GitHub job assignment order",
  hostedLimit: "GitHub-hosted concurrency per organization",
  hostedProvisioning: "GitHub-hosted image start, capacity and scaling",
  outages: "Runner and dependency outages",
  weights: "Hypothetical scheduler weights (Phase 3 research)",
  ageSeconds: "Hypothetical scheduler aging (Phase 3 research)",
  backfillSeconds: "Hypothetical bounded backfill (Phase 3 research)",
  reserve: "Hypothetical protected slots (Phase 3 research)",
});

const names = v => Array.isArray(v) && v.every(s => typeof s === "string" && s && !Object.hasOwn(Object.prototype, s)) &&
  new Set(v).size === v.length;
const scope = v => v === "all" || names(v);
const money = n => Number.isFinite(n) && n >= 0;
const rates = r => r === undefined || isObject(r) && Object.values(r).every(money);

function runnerGroup(g, enterprise) {
  if (!isObject(g) || !names([g.id]) || typeof g.owner !== "string" || !g.owner) fail("Invalid runner group");
  g.repositories ??= "all";
  g.workflows ??= "all";
  g.public ??= false;
  if (g.owner === "enterprise") g.organizations ??= [];
  else if (g.organizations !== undefined) fail(`Organization runner groups cannot be shared: ${g.id}`);
  if (g.owner === "enterprise" && !scope(g.organizations) || !scope(g.repositories) || !scope(g.workflows) ||
      typeof g.public !== "boolean") fail(`Invalid runner group access: ${g.id}`);
  g.enterprise = enterprise;
  return g;
}

/** Validate an enterprise block and link runner pools to their groups. Mutates config. */
export function enterpriseConfig(config) {
  const e = config.enterprise;
  if (!isObject(e) || !names([e.id])) fail("Invalid enterprise");
  e.runnerGroups ??= [];
  e.budgets ??= [];
  e.policies ??= {};
  e.infrastructure ??= [];
  e.teams ??= {};
  e.billing ??= {};
  e.billing.rates ??= {};
  e.billing.quantum ??= 60;
  if (!Array.isArray(e.runnerGroups) || !names(e.runnerGroups.map(g => g?.id)) || !Array.isArray(e.budgets) ||
      !names(e.budgets.map(b => b?.id)) || !Array.isArray(e.infrastructure) || !names(e.infrastructure.map(d => d?.id)) ||
      !isObject(e.teams) || !Object.values(e.teams).every(t => names([t])) || !rates(e.billing.rates) ||
      !(Number.isFinite(e.billing.quantum) && e.billing.quantum > 0) || !isObject(e.policies))
    fail("Invalid enterprise groups, budgets, teams or billing");
  const groups = new Map(e.runnerGroups.map(g => [g.id, runnerGroup(g, e.id)]));
  const deps = new Set(e.infrastructure.map(d => d.id));
  for (const d of e.infrastructure) {
    d.operators ??= [];
    if (!names(d.operators)) fail(`Invalid dependency operators: ${d.id}`);
    for (const o of d.outages ?? [])
      if (!(Number.isFinite(o.start) && Number.isFinite(o.end) && o.end > o.start)) fail("Invalid dependency outage");
  }
  const hypotheses = [];
  if (e.chargeback != null) {
    if (!isObject(e.chargeback) || !rates(e.chargeback.rates)) fail("Invalid chargeback rates");
    oneOf(e.chargeback.model, ["showback", "chargeback"], "chargeback model");
    e.chargeback.rates ??= {};
    hypotheses.push("chargeback");
  }
  for (const b of e.budgets) {
    b.target ??= b.scope === "enterprise" ? e.id : undefined;
    b.basis ??= "billing";
    b.alerts ??= [.75, .9, 1];
    b.stop ??= false;
    oneOf(b.scope, SCOPES, "budget scope");
    oneOf(b.basis, ["billing", "chargeback"], "budget basis");
    if (!names([b.target]) || !money(b.limit) || typeof b.stop !== "boolean" ||
        !Array.isArray(b.alerts) || !b.alerts.every(a => a > 0 && a <= 1)) fail(`Invalid budget: ${b.id}`);
    if (b.basis === "chargeback") hypotheses.push("chargeback budget");
  }
  const p = e.policies;
  p.disabled ??= {};
  p.disabled.organizations ??= [];
  p.disabled.repositories ??= [];
  p.shareBy ??= "repository";
  p.reservations ??= [];
  p.caps ??= [];
  oneOf(p.shareBy, ["repository", "organization", "team"], "fair-share unit");
  if (!names(p.disabled.organizations) || !names(p.disabled.repositories) || !Array.isArray(p.reservations) ||
      !Array.isArray(p.caps)) fail("Invalid enterprise policies");
  const pools = new Map(config.pools.map(pool => [pool.id, pool]));
  for (const r of p.reservations) if (!names([r.organization]) || !pools.has(r.pool) ||
      !(Number.isSafeInteger(r.slots) && r.slots > 0)) fail("Invalid capacity reservation");
  for (const c of p.caps) if (c.organization != null && !names([c.organization]) || !names([c.hardwareClass]) ||
      !(Number.isSafeInteger(c.max) && c.max >= 0)) fail("Invalid hardware cap");
  if (p.shareBy !== "repository") hypotheses.push("organization fair share");
  if (p.reservations.length) hypotheses.push("capacity reservation");
  if (p.caps.length) hypotheses.push("hardware cap");
  if (hypotheses.length && e.experimental !== true)
    fail(`Label hypothetical enterprise policies experimental: ${hypotheses.join(", ")}`);
  for (const pool of config.pools) {
    pool.hardwareClass ??= pool.gpu ? "gpu" : pool.kind === "larger" ? "larger" :
      SELF_HOSTED.includes(pool.kind) ? "self-hosted" : "standard";
    pool.operators ??= [];
    pool.dependencies ??= [];
    if (!names([pool.hardwareClass]) || !names(pool.operators) || !names(pool.dependencies) ||
        pool.dependencies.some(d => !deps.has(d))) fail(`Invalid pool ownership: ${pool.id}`);
    if (HOSTED.includes(pool.kind) && pool.operators.length) fail(`GitHub-hosted pools have no operators: ${pool.id}`);
    const group = pool.group == null ? null : groups.get(pool.group);
    if (group === undefined && e.runnerGroups.length) fail(`Unknown runner group: ${pool.group}`);
    if (group && (group.owner === "enterprise" ? pool.organization != null : pool.organization !== group.owner))
      fail(`Runner pool ${pool.id} does not belong to the owner of ${group.id}`);
    pool.access = group ?? null;
  }
  return config;
}

/** GitHub runner-group access for one workflow run. */
export function admits(group, event, workflow) {
  if (group.owner === "enterprise" ? group.organizations !== "all" && !group.organizations.includes(event.organization) :
    group.owner !== event.organization) return false;
  return (group.repositories === "all" || group.repositories.includes(event.repository)) &&
    (group.workflows === "all" || group.workflows.includes(workflow)) && (event.visibility !== "public" || group.public);
}

export const disabled = (e, event) => e.policies.disabled.organizations.includes(event.organization) ||
  e.policies.disabled.repositories.includes(event.repository);

/**
 * Per-second rates from configured per-minute prices. GitHub bills hosted minutes, not self-hosted runners.
 * Prices are scenario inputs, never current GitHub list prices.
 */
export const billingRate = (e, pool) => HOSTED.includes(pool.kind) ? (e.billing.rates[pool.hardwareClass] ?? 0) / 60 : 0;
export const chargeRate = (e, pool) => (e.chargeback?.rates[pool.hardwareClass] ?? 0) / 60;
export const team = (e, event) => e.teams[event.repository] ?? event.team ?? "unassigned";

export function unitOf(config, event) {
  const by = config.enterprise?.policies.shareBy;
  return by === "organization" ? event.organization ?? event.repository :
    by === "team" ? team(config.enterprise, event) : event.repository;
}

export function scopes(e, event) {
  return [`enterprise:${e.id}`, `organization:${event.organization}`, `team:${team(e, event)}`,
    `repository:${event.repository}`];
}

export const outcome = job => job.conclusion === "cancelled" ?
  SUPERSEDED.includes(job.reason) ? "superseded" : "cancelled" : job.conclusion ?? "open";

export function enterpriseState(saved) {
  return saved ?? { spend: {}, charged: {}, interference: {}, contention: {}, opportunity: {}, alerts: {},
    exhausted: {}, units: {}, violations: 0, rejected: 0, commands: 0 };
}

const add = (row, key, n) => { row[key] = (row[key] ?? 0) + n; };

/** Accrue billing and chargeback for seconds of one grant. */
export function accrue(e, state, pool, event, grant, seconds, used = seconds) {
  const billed = billingRate(e, pool) * seconds, charged = chargeRate(e, pool) * used;
  grant.billed = (grant.billed ?? 0) + billed;
  grant.charged = (grant.charged ?? 0) + charged;
  for (const key of scopes(e, event)) {
    if (billed) add(state.spend, key, billed);
    if (charged) add(state.charged, key, charged);
  }
  return { billed, charged };
}

export const spent = (state, b) => (b.basis === "chargeback" ? state.charged : state.spend)[`${b.scope}:${b.target}`] ?? 0;

/** A stop budget blocks new billable grants. Running jobs are never preempted. */
export function budgetGate(e, state, pool, event) {
  const keys = scopes(e, event);
  for (const b of e.budgets) {
    const rate = b.basis === "chargeback" ? chargeRate(e, pool) : billingRate(e, pool);
    if (b.stop && rate > 0 && keys.includes(`${b.scope}:${b.target}`) && spent(state, b) >= b.limit) return b.id;
  }
  return null;
}

export function capGate(e, busy, pool, event) {
  for (const c of e.policies.caps) {
    if (c.hardwareClass !== pool.hardwareClass || c.organization != null && c.organization !== event.organization) continue;
    if ((busy.get(`${pool.hardwareClass}|${event.organization}`) ?? 0) >= c.max) return "hardware cap";
  }
  return null;
}

/** Runners another organization has reserved and is not using. */
export function held(e, occupancy, pool, organization) {
  let n = 0;
  for (const r of e.policies.reservations) if (r.pool === pool.id && r.organization !== organization)
    n += Math.max(0, r.slots - (occupancy.get(`${pool.id}|${r.organization}`) ?? 0));
  return n;
}

/** Apply an administrator command to a copy of the enterprise block. Authorization belongs to the caller. */
export function applyCommand(e, command) {
  if (!isObject(command) || !Object.hasOwn(CONTROLS, command.type) || CONTROLS[command.type].plane !== "administrator")
    fail("Unknown administrator command");
  const p = e.policies;
  const upsert = (rows, row) => {
    const i = rows.findIndex(r => r.id === row.id);
    if (command.remove) { if (i < 0) fail(`Unknown ${command.type}: ${row.id}`); rows.splice(i, 1); }
    else if (i < 0) rows.push(row);
    else rows[i] = row;
  };
  switch (command.type) {
    case "group": {
      const { id, owner, organizations, repositories, workflows, public: open } = command;
      upsert(e.runnerGroups, { id, owner, organizations, repositories, workflows, public: open });
      break;
    }
    case "access": {
      const group = e.runnerGroups.find(g => g.id === command.group) ?? fail("Unknown runner group");
      for (const key of ["organizations", "repositories", "workflows", "public"])
        if (command[key] !== undefined) group[key] = command[key];
      break;
    }
    case "budget": {
      const { id, scope: kind, target, limit, stop, basis, alerts } = command;
      upsert(e.budgets, { id, scope: kind, target, limit, stop, basis, alerts });
      break;
    }
    case "disable": {
      const list = p.disabled[command.scope === "organization" ? "organizations" : "repositories"];
      const i = list.indexOf(command.target);
      if (command.disabled && i < 0) list.push(command.target);
      if (!command.disabled && i >= 0) list.splice(i, 1);
      break;
    }
    case "reservation": p.reservations = command.reservations; break;
    case "share": p.shareBy = command.shareBy; break;
    case "cap": p.caps = command.caps; break;
    case "chargeback": e.chargeback = command.chargeback; break;
    case "assign": break;
  }
  if (CONTROLS[command.type].native === false) e.experimental = true;
  return e;
}

const blank = () => ({ attempts: 0, seconds: 0, usage: 0, billed: 0, charged: 0 });
function tally(rows, key, entry) {
  const row = rows[key] ??= blank();
  row.attempts++;
  row.seconds += entry.seconds;
  row.usage += entry.usage;
  row.billed += entry.billed;
  row.charged += entry.charged;
}

/**
 * Attribute every runner grant once. Billing is what GitHub would invoice for hosted minutes;
 * chargeback is an internal allocation of all runner-seconds, including idle capacity.
 */
export function enterpriseLedger(state, pools, attempts) {
  const e = state.config.enterprise, ent = state.enterprise;
  const entries = [];
  for (const job of attempts) for (const grant of job.grants ?? []) {
    const pool = pools.get(grant.pool), seconds = grant.assigned + grant.execution + grant.cleanup;
    entries.push({ enterprise: e.id, organization: job.organization ?? "none", team: team(e, job),
      repository: job.repository, workflow: job.workflow, job: job.id, attempt: job.key, session: job.session ?? null,
      pool: pool.id, hardwareClass: pool.hardwareClass, kind: pool.kind, outcome: outcome(job), seconds,
      usage: grant.execution + grant.cleanup, rounding: grant.rounding ?? 0, rate: billingRate(e, pool) * 60,
      billed: grant.billed ?? 0, charged: grant.charged ?? 0 });
  }
  const dimensions = ["organization", "team", "repository", "workflow", "session", "pool", "hardwareClass", "kind", "outcome"];
  /** @type {Record<string, Record<string, ReturnType<typeof blank>>>} */
  const by = Object.fromEntries(dimensions.map(d => [d, {}]));
  const total = blank();
  for (const entry of entries) {
    total.attempts++;
    for (const k of ["seconds", "usage", "billed", "charged"]) total[k] += entry[k];
    for (const d of dimensions) tally(by[d], entry[d] ?? "none", entry);
  }
  // Each pool's internal cost is its online runner-seconds. Consumers pay for use; owners absorb the rest.
  const online = new Map(state.online);
  const owners = {};
  let internal = 0;
  for (const pool of pools.values()) {
    const rate = chargeRate(e, pool), used = by.pool[pool.id]?.usage ?? 0;
    const idle = Math.max(0, (online.get(pool.id) ?? 0) - used);
    internal += rate * (online.get(pool.id) ?? 0);
    add(owners, pool.organization ?? `enterprise:${e.id}`, rate * idle);
  }
  const allocation = { ...owners };
  for (const [org, row] of Object.entries(by.organization)) add(allocation, org, row.charged);
  const elapsed = Math.max(1, state.now - state.config.start);
  const budgets = e.budgets.map(b => {
    const amount = spent(ent, b), rate = amount / elapsed;
    return { ...b, spent: amount, fraction: b.limit ? amount / b.limit : amount ? Infinity : 0,
      exhaustedAt: ent.exhausted[b.id] ?? null, forecast: rate > 0 && amount < b.limit ? state.now + (b.limit - amount) / rate : null };
  });
  return { billing: { model: "GitHub-hosted minutes", quantum: e.billing.quantum, total: total.billed },
    chargeback: { model: e.chargeback?.model ?? "none", experimental: !!e.chargeback, total: internal,
      consumers: total.charged, owners, allocation },
    entries, total, by, budgets, interference: ent.interference, contention: ent.contention,
    opportunity: ent.opportunity, violations: ent.violations, rejected: ent.rejected, commands: ent.commands };
}

/** Throws if the ledger is not conserved or a grant was billed twice. */
export function verifyLedger(ledger, totals) {
  const close = (a, b) => Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(a), Math.abs(b));
  // Recompute each grant independently; accruing a second time would double its amount.
  for (const e of ledger.entries) if (!close(e.billed, e.rate * (e.usage + e.rounding) / 60)) fail(`Duplicate or missing billing: ${e.attempt}`);
  if (!close(ledger.total.billed, totals.billed ?? 0) || !close(ledger.total.charged, totals.charged ?? 0))
    fail("Ledger does not match kernel totals");
  for (const rows of Object.values(ledger.by)) {
    const sum = k => Object.values(rows).reduce((n, r) => n + r[k], 0);
    if (Object.keys(rows).length && !(close(sum("billed"), ledger.total.billed) && close(sum("charged"), ledger.total.charged)))
      fail("Ledger dimension is not conserved");
  }
  const allocated = Object.values(ledger.chargeback.allocation).reduce((n, x) => n + x, 0);
  if (!close(allocated, ledger.chargeback.total)) fail("Chargeback allocation is not conserved");
  return true;
}
