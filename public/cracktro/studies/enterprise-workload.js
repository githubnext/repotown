import { createActionRuntime } from "../../engine/modules/action-runtime.js";
import { actionsConsole, enterpriseView, npcAdministrator } from "../../engine/modules/action-administration.js";
import { verifyLedger } from "../../engine/modules/action-enterprise.js";
import { defineActions } from "../../engine/modules/actions.js";
import { random } from "../../engine/modules/util.js";
import { sum } from "../../engine/modules/experiment-statistics.js";
import { delivery } from "./runner-commons.js";

const ENTERPRISE = "acme";
// Synthetic organizations. Columns are relative demand, AW adoption, GPU share and roles.
const TOPOLOGIES = {
  commons: [
    { id: "payments", weight: 1, adoption: .5, gpu: .12, critical: true },
    { id: "platform", weight: 1.4, adoption: 1, gpu: .02 },
    { id: "mobile", weight: .8, adoption: .4, gpu: .02 },
    { id: "research", weight: .6, adoption: 1.6, gpu: .35, growing: true },
    { id: "data", weight: 1.1, adoption: .8, gpu: .25 },
    { id: "web", weight: 1.2, adoption: .6, gpu: 0 },
  ],
  // Held out from policy design: different names, sizes and a different critical unit.
  transfer: [
    { id: "retail", weight: 1.6, adoption: .7, gpu: .02 },
    { id: "logistics", weight: .9, adoption: .3, gpu: .05 },
    { id: "ml", weight: .7, adoption: 1.8, gpu: .45, growing: true },
    { id: "identity", weight: .8, adoption: .4, gpu: .1, critical: true },
    { id: "support", weight: 1.3, adoption: 1.2, gpu: 0 },
  ],
};

/** Workload and environment regimes. Every policy sees the same regime, offers and outages. */
export const REGIMES = {
  steady: {},
  correlated: { correlated: true },
  adoption: { ramp: true, correlated: true, adoption: .25 },
  scarce: { gpu: 1, gpuDemand: 1.6 },
  review: { capacity: 14, adoption: .8, reviewFactor: 2.2 },
  latency: { latency: 360 },
  transfer: { topology: "transfer", orgs: 5, heterogeneity: .9 },
};

/** Administrator policies. Values not native to GitHub are marked experimental in the kernel. */
export const POLICIES = {
  shared: {},
  dedicated: { infrastructure: "dedicated" },
  reserved: { admin: "reserved" },
  "org-fair": { admin: "org-fair" },
  "gpu-cap": { admin: "gpu-cap" },
  "gpu-dedicated": { admin: "gpu-dedicated" },
  "org-owned": { infrastructure: "org-owned" },
  chargeback: { admin: "chargeback" },
  "budget-historical": { budget: "historical" },
  "budget-equal": { budget: "equal" },
  "budget-pooled": { budget: "pooled" },
};

const jain = xs => xs.length && sum(xs) > 0 ? sum(xs) ** 2 / (xs.length * sum(xs.map(x => x * x))) : 0;

export function organizations(config) {
  const { topology = "commons", orgs = 4, heterogeneity = .6 } = config;
  const rows = TOPOLOGIES[topology]?.slice(0, orgs);
  if (!rows || rows.length !== orgs) throw new Error("Invalid enterprise topology");
  const h = heterogeneity;
  return rows.map((o, i) => ({ ...o, index: i, weight: 1 + h * (o.weight - 1), adoption: 1 + h * (o.adoption - 1),
    critical: !!o.critical || (i === 0 && !rows.some(r => r.critical)) }));
}

/** People who may act, using portfolio governance plus enterprise owners. */
export function enterpriseDirectory(orgs, repos) {
  const repositories = orgs.flatMap(o => Array.from({ length: repos }, (_, k) => ({ id: `${o.id}/r${k}`, org: o.id,
    grants: { [`${o.id}-author`]: "write" } })));
  return { enterprise: { id: ENTERPRISE, owners: ["enterprise-admin"] },
    organizations: orgs.map(o => ({ id: o.id, owners: [`${o.id}-admin`], members: [`${o.id}-author`, `${o.id}-ops`] })),
    teams: orgs.map(o => ({ id: `${o.id}-core`, org: o.id })), repositories,
    actors: ["enterprise-admin", "central-ops", ...orgs.flatMap(o => ["admin", "author", "ops"].map(r => `${o.id}-${r}`))]
      .map(id => ({ id })) };
}

/** Split integer capacity by weight, at least one runner each, largest remainders first. */
export function split(total, weights) {
  const w = sum(weights), raw = weights.map(x => total * x / w);
  const out = raw.map(x => Math.max(1, Math.floor(x)));
  const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) if (sum(out) < total) out[i]++;
  return out;
}

/** The arm's runner topology. Fleet composition belongs to operators; groups belong to administrators. */
function topology(config, orgs) {
  const { infrastructure = "shared", capacity = 8, gpu = 2, hostedCapacity = 6, latency = 120, headroom = .25, admin } = config;
  /** @type {any[]} */
  const groups = [{ id: "gpu-runners", owner: "enterprise", organizations: "all" }];
  /** @type {any[]} */
  const pools = [
    { id: "hosted", kind: "hosted", capacity: hostedCapacity, labels: ["ubuntu-latest"], cpu: 2, memory: 8 },
  ];
  const fleet = { kind: "persistent", labels: ["fleet"], cpu: 4, memory: 16, dependencies: ["registry"] };
  if (admin === "gpu-dedicated") {
    const critical = orgs.find(o => o.critical).id;
    groups.push({ id: `${critical}-gpu`, owner: "enterprise", organizations: [critical] });
    groups[0].organizations = orgs.filter(o => !o.critical).map(o => o.id);
    pools.push({ id: "gpu-critical", kind: "larger", capacity: 1, labels: ["gpu"], gpu: 1, group: `${critical}-gpu` });
    if (gpu > 1) pools.push({ id: "gpu", kind: "larger", capacity: gpu - 1, labels: ["gpu"], gpu: 1, group: "gpu-runners" });
  } else pools.push({ id: "gpu", kind: "larger", capacity: gpu, labels: ["gpu"], gpu: 1, group: "gpu-runners" });
  if (infrastructure === "shared") {
    groups.push({ id: "commons", owner: "enterprise", organizations: "all" });
    pools.push({ ...fleet, id: "fleet", capacity, group: "commons", operators: ["central-ops"] });
  } else {
    // Dedicated fleets lose multiplexing, so each is sized with headroom over its baseline share.
    const shares = split(Math.ceil(capacity * (1 + headroom)), orgs.map(o => o.weight));
    for (const [i, o] of orgs.entries()) {
      const owned = infrastructure === "org-owned";
      groups.push(owned ? { id: `${o.id}-fleet`, owner: o.id } : { id: `${o.id}-fleet`, owner: "enterprise", organizations: [o.id] });
      pools.push({ ...fleet, id: `fleet-${o.id}`, capacity: shares[i], group: `${o.id}-fleet`,
        ...(owned ? { organization: o.id, operators: [`${o.id}-ops`], min: 0, warm: 0, max: 2 * shares[i],
          startup: { samples: [.75 * latency, 1.25 * latency] }, startupFailure: .02, cooldown: 90, idleExpiry: 120,
          pendingLimit: 6, quantum: 30, startupCost: 0 } : { operators: ["central-ops"] }) });
    }
  }
  return { groups, pools };
}

/** Commands an enterprise owner issues at the start of an arm, through the desk. */
function policyCommands(config, orgs, budgetTotal) {
  const { admin, budget = "none" } = config;
  const out = [];
  const critical = orgs.find(o => o.critical).id;
  if (admin === "reserved") out.push({ type: "reservation", reservations: [{ organization: critical, pool: "fleet", slots: 2 }] });
  if (admin === "org-fair") out.push({ type: "share", shareBy: "organization" });
  if (admin === "gpu-cap") out.push({ type: "cap", caps: [{ hardwareClass: "gpu", max: 1 }] });
  if (admin === "chargeback") out.push({ type: "chargeback", chargeback: { model: "chargeback", rates: config.internalRates } });
  if (budget === "pooled")
    out.push({ type: "budget", id: "enterprise", scope: "enterprise", target: ENTERPRISE, limit: budgetTotal, stop: true });
  else if (budget !== "none") {
    // Historical allocation uses pre-period demand weights, before any organization grows.
    const weights = orgs.map(o => budget === "equal" ? 1 : o.weight);
    for (const [i, o] of orgs.entries()) out.push({ type: "budget", id: o.id, scope: "organization", target: o.id,
      limit: budgetTotal * weights[i] / sum(weights), stop: true });
  }
  return out;
}

export function enterpriseWorkload(input, seed) {
  if (input.regime != null && !Object.hasOwn(REGIMES, input.regime)) throw new Error("Unknown enterprise regime");
  const config = { ...REGIMES[input.regime ?? "steady"], ...input };
  const { repos = 3, demand = 90, horizon = 7200, adoption = .3, ramp = false, correlated = false, amplification = 3,
    gpuDemand = 1, growth = 1.5, deadline = 420, elasticity = .5, qualityLoss = .25, reviewFactor = 1, outage = true,
    budgetTotal = 450, rates = { standard: 1, gpu: 8 }, internal = { "self-hosted": .4 } } = config;
  if (![adoption, elasticity, qualityLoss].every(x => x >= 0 && x <= 1) || !(demand > 0) || !(horizon > 0) ||
      !Number.isInteger(repos) || repos < 1 || repos > 8 || !Number.isInteger(amplification) || amplification < 1)
    throw new Error("Invalid enterprise workload");
  const orgs = organizations(config);
  const directory = enterpriseDirectory(orgs, repos);
  const growing = orgs.find(o => o.growing)?.id ?? null;
  const shocks = random(`${seed}:outage`);
  const outageAt = 1500 + Math.floor(shocks() * 2400);
  const { groups, pools } = topology(config, orgs);
  const owned = config.infrastructure === "org-owned";
  // Schedules fire on minute 0 of each hour; the epoch puts the first burst 20 minutes in.
  const runtime = createActionRuntime({ seed, policy: config.policy ?? (config.admin === "org-fair" ? "fair" : "fifo"), failureRate: .05,
    cleanup: 5, traceLimit: 64, slo: 300, starvationSeconds: 900, epoch: 2400,
    ...(owned && { provisioning: { policy: "reactive", budget: 1e9, quotas: Object.fromEntries(orgs.map(o => [o.id, 64])),
      up: 1, down: 2, bias: 1, spread: 1, cancelRate: 0 } }),
    enterprise: { id: ENTERPRISE, experimental: true, runnerGroups: groups, billing: { rates, quantum: 60 },
      chargeback: { model: "showback", rates: internal },
      teams: Object.fromEntries(directory.repositories.map(r => [r.id, `${r.org}-core`])),
      infrastructure: [{ id: "registry", operators: ["central-ops"],
        outages: outage ? [{ start: outageAt, end: outageAt + 300 }] : [] }] },
    pools }, null, {
    quote(e, workflow) { return { sampleKey: [e.repository, workflow, e.scheduledAt ?? e.sha] }; },
  });
  const desk = actionsConsole(runtime, directory);
  const matrix = n => ({ shard: Array.from({ length: n }, (_, i) => i) });
  const step = (step, mean) => [{ step, seconds: { distribution: "lognormal", mean, sigma: .6 } }];
  const definition = (kind, shards = amplification, minute = 0) => defineActions({
    ci: { on: ["pull_request"], concurrency: "ci-${{ github.ref }}", cancelInProgress: true,
      jobs: [{ id: "build", runsOn: "fleet", steps: step("build", 70), retries: 1 },
        { id: "test", runsOn: "fleet", needs: ["build"], steps: step("test", 60), strategy: { matrix: matrix(2) }, retries: 1 }] },
    lint: { on: ["pull_request"], jobs: [{ id: "lint", steps: step("lint", 30) }] },
    gpu: { on: ["pull_request"], jobs: [{ id: "verify", runsOn: "gpu", hardware: { gpu: 1 }, steps: step("test", 240) }] },
    agent: { on: ["issues"], jobs: [{ id: "session", runsOn: "fleet", steps: step("test", 120),
      strategy: { matrix: matrix(shards), maxParallel: 3, failFast: false } }] },
    sweep: { on: ["schedule"], cron: `${minute} * * * *`,
      jobs: [{ id: "triage", runsOn: "fleet", steps: step("test", 90), strategy: { matrix: matrix(2) } }] },
  }[kind]);
  const scope = { enterprise: ENTERPRISE };
  for (const o of orgs) for (let k = 0; k < repos; k++) {
    const repository = `${o.id}/r${k}`, meta = { ...scope, organization: o.id };
    for (const kind of ["ci", "lint", "gpu", "agent"])
      runtime.register(repository, kind, definition(kind), { ...meta, workflowClass: kind });
  }
  const author = o => `${o}-author`;
  // Each adopting repository schedules a sweep. Correlated schedules share minute 0; staggered ones spread.
  const sweeps = orgs.flatMap(o => Array.from({ length: repos }, (_, k) => ({ org: o.id, repository: `${o.id}/r${k}`,
    threshold: (k + .5) / repos, adoption: o.adoption, minute: correlated ? 0 : (o.index * 17 + k * 23) % 60 })));
  const level = (o, t) => Math.min(1, (ramp ? adoption + (1 - adoption) * Math.min(1, t / horizon) : adoption) * o.adoption);
  const swept = new Set();
  function schedule(t) {
    for (const s of sweeps) if (!swept.has(s.repository) && s.threshold <= level(orgs.find(o => o.id === s.org), t)) {
      swept.add(s.repository);
      desk.execute(author(s.org), { type: "register", repository: s.repository, workflow: "sweep",
        spec: definition("sweep", amplification, s.minute), metadata: { ...scope, organization: s.org, workflowClass: "sweep" } });
    }
  }
  for (const command of policyCommands({ ...config, internalRates: internal }, orgs, budgetTotal))
    desk.execute("enterprise-admin", command);
  // Player or scripted commands, authorized like any other actor's.
  for (const { actor, command } of input.commands ?? []) desk.execute(actor, command);
  // Organization owners raise their own budget once near exhaustion. Enterprise budgets still apply.
  const npcs = config.playbooks ? orgs.map(o => npcAdministrator(desk, `${o.id}-admin`, [{ metric: `budget.${o.id}.fraction`,
    above: .9, command: view => ({ ...view.budget[o.id], limit: view.budget[o.id].limit * 1.25, type: "budget" }) }])) : [];

  // Offers come from one seed stream, indexed by offer, so every policy sees the same work.
  const arrivals = random(`${seed}:arrivals`);
  const interval = () => -3600 * Math.log1p(-arrivals()) / demand;
  const offers = [], prs = new Map(), offered = Object.fromEntries(orgs.map(o => [o.id, 0]));
  const shards = Object.fromEntries(orgs.map(o => [o.id, amplification]));
  let next = interval(), review = 900;
  const weightAt = (o, t) => o.weight * (o.growing ? 1 + growth * Math.min(1, t / horizon) : 1);
  function offer() {
    const id = offers.length + 1, rng = random(`${seed}:offer:${id}`);
    const total = sum(orgs.map(o => weightAt(o, next)));
    let u = rng() * total, o = orgs[0];
    for (const x of orgs) { o = x; if ((u -= weightAt(x, next)) < 0) break; }
    const repository = `${o.id}/r${Math.floor(rng() * repos)}`;
    const roll = rng(), push = rng(), quality = rng(), session = rng();
    const kind = roll < o.gpu * gpuDemand ? "gpu" : roll < .75 ? "ci" : "lint";
    const previous = prs.get(repository);
    const update = kind === "ci" && previous && push < .12;
    const pr = update ? previous : id;
    prs.set(repository, pr);
    const change = { review: 40 + Math.floor(80 * rng()), integration: 50 + Math.floor(70 * rng()), finding: quality < .12,
      value: 1 + Math.floor(9 * rng()), debt: rng() < .2 ? 30 : 0, incident: rng() < .05 };
    if (!update) offered[o.id] += change.value;
    const event = { ...scope, organization: o.id, repository, sha: `change:${id}`, ref: `refs/pull/${pr}/merge`,
      type: "pull_request", actor: author(o.id), change, critical: o.critical };
    desk.execute(author(o.id), { type: "dispatch", event, workflow: kind });
    let agent = null;
    if (session < level(o, next)) {
      // A shorter fan-out explores less; findings rise by qualityLoss at one shard. The draw is shared.
      const loss = qualityLoss * (1 - shards[o.id] / amplification);
      const work = { review: 30 + Math.floor(90 * rng()), integration: 40 + Math.floor(60 * rng()),
        value: 1 + Math.floor(5 * rng()), debt: rng() < .3 ? 30 : 0, incident: rng() < .06 };
      const draw = rng();
      agent = { ...work, finding: draw < .2 + loss };
      offered[o.id] += agent.value;
      desk.execute(author(o.id), { type: "dispatch", workflow: "agent", event: { ...scope, organization: o.id, repository,
        sha: `session:${id}`, type: "issues", activity: "assigned", actor: "copilot", session: `session:${id}`, change: agent } });
    }
    offers.push({ at: next, organization: o.id, repository, kind, update, session: !!agent });
    next += interval();
  }
  // Workflow authors respond to internal charges only when an arm uses chargeback. This is an assumed elasticity.
  function respond() {
    if (npcs.length) {
      const view = enterpriseView(runtime.inspect(), runtime.config, directory);
      view.budget = Object.fromEntries(view.budgets.map(b => [b.target, b]));
      for (const npc of npcs) npc(view);
    }
    const e = runtime.config.enterprise;
    if (e.chargeback?.model !== "chargeback" || !elasticity) return;
    const { ledger } = runtime.inspect();
    const total = ledger.total.charged, weight = sum(orgs.map(o => weightAt(o, runtime.now)));
    for (const o of orgs) {
      const share = (ledger.by.organization[o.id]?.charged ?? 0) / (total || 1);
      if (share <= weightAt(o, runtime.now) / weight || shards[o.id] <= 1) continue;
      shards[o.id] = Math.max(1, Math.round(shards[o.id] * (1 - elasticity)));
      for (let k = 0; k < repos; k++) desk.execute(author(o.id), { type: "register", repository: `${o.id}/r${k}`,
        workflow: "agent", spec: definition("agent", shards[o.id]), metadata: { ...scope, organization: o.id, workflowClass: "agent" } });
    }
  }
  function advance(until) {
    while (Math.min(next, review) <= until) {
      if (review <= next) {
        runtime.advance(review);
        respond();
        review += 900;
      } else {
        runtime.advance(next);
        schedule(next);
        offer();
      }
    }
    runtime.advance(until);
    schedule(until);
    runtime.check();
  }

  function observe() {
    const metrics = runtime.inspect();
    const { now, runs, resources, totals, classes, ledger } = metrics;
    verifyLedger(ledger, totals);
    const view = enterpriseView(metrics, runtime.config, directory);
    const fleet = runtime.config.pools.filter(p => p.labels.includes("fleet")).map(p => p.id);
    const used = sum(fleet.map(id => ledger.by.pool[id]?.usage ?? 0));
    const available = sum(fleet.map(id => metrics.pools[id]?.online ?? 0));
    const capacity = {};
    for (const p of runtime.config.pools) capacity[p.hardwareClass] = (capacity[p.hardwareClass] ?? 0) + p.capacity * now;
    const perOrg = orgs.map(o => {
      const own = runs.filter(r => r.event.organization === o.id);
      const d = delivery(own, now, { reviewFactor, integrationFactor: 1 });
      const rows = ledger.entries.filter(x => x.organization === o.id);
      const usage = cls => sum(rows.filter(x => x.hardwareClass === cls).map(x => x.usage));
      const dominant = Math.max(...Object.keys(capacity).map(cls => usage(cls) / (capacity[cls] || 1)));
      const late = own.filter(r => r.event.critical && r.workflow === "ci" && r.conclusion !== "cancelled" &&
        (r.endedAt ?? now) - r.createdAt > deadline).length;
      const waits = own.flatMap(r => r.jobs).filter(j => j.startedAt != null && j.eligibleAt != null).map(j => j.startedAt - j.eligibleAt);
      const queue = view.queue[o.id] ?? { waiting: 0, budget: 0, policy: 0 };
      return { id: o.id, critical: o.critical, growing: o.growing ?? false, offered: offered[o.id], ...d,
        ratio: offered[o.id] ? d.value / offered[o.id] : 1, billed: ledger.by.organization[o.id]?.billed ?? 0,
        charged: ledger.chargeback.allocation[o.id] ?? 0, dominant, weight: weightAt(o, now), late,
        wait: waits.length ? sum(waits) / waits.length : 0, interference: ledger.interference[o.id] ?? 0,
        budgetWaiting: queue.budget, policyWaiting: queue.policy, gpuWait: sum(own.flatMap(r => r.jobs)
          .filter(j => j.id === "verify" && j.startedAt != null).map(j => j.startedAt - (j.eligibleAt ?? j.startedAt))) };
    });
    const pick = k => sum(perOrg.map(o => o[k]));
    const ratios = perOrg.map(o => o.ratio);
    const infrastructure = ledger.chargeback.total, billed = ledger.billing.total;
    const accepted = pick("accepted");
    const critical = perOrg.find(o => o.critical);
    return {
      value: pick("value"), accepted, merged: pick("merged"), offered: pick("offered"),
      cost: billed + infrastructure, billed, infrastructure, costPerAccepted: (billed + infrastructure) / (accepted || 1),
      utilization: used / (available || 1), idle: Math.max(0, available - used),
      p95: resources.latency.p95 ?? 0, eligibleWait: resources.eligibleWait, misses: resources.misses,
      criticalMisses: critical.late, criticalRatio: critical.ratio,
      budgetExhausted: ledger.budgets.filter(b => b.exhaustedAt != null).length,
      budgetWaiting: pick("budgetWaiting"), policyWaiting: pick("policyWaiting"),
      interference: sum(Object.values(ledger.interference)),
      opportunity: sum(Object.values(ledger.opportunity)),
      jain: jain(ratios), worst: Math.min(...ratios), growthRatio: perOrg.find(o => o.growing)?.ratio ?? 1,
      drf: jain(perOrg.map(o => o.dominant / o.weight)),
      gpuStarved: classes.gpu?.starved ?? 0, gpuWait: classes.gpu?.eligibleWait ?? 0,
      reviewQueue: pick("reviewQueue"), integrationQueue: pick("integrationQueue"), reviewLoad: pick("reviewLoad"),
      interruptions: pick("accepted") + pick("rework") + pick("reviewQueue"),
      rework: pick("rework"), debt: pick("debt"), incidents: pick("incidents"),
      superseded: ledger.by.outcome.superseded?.attempts ?? 0, failedSeconds: ledger.by.outcome.failure?.usage ?? 0,
      sessions: offers.filter(x => x.session).length, violations: ledger.violations, rejected: ledger.rejected,
      commands: desk.audit.filter(r => r.plane !== "author").length,
      authorChanges: desk.audit.filter(r => r.command === "register").length,
      denied: desk.audit.filter(r => r.decision !== "allowed").length,
      success: totals.successful, backlog: runtime.pending,
      organizations: JSON.stringify(perOrg), growing, critical: critical.id,
    };
  }
  return { advance, observe, runtime, desk, directory, offers, orgs, outageAt, view: () =>
    enterpriseView(runtime.inspect(), runtime.config, directory) };
}
