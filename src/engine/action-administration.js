import { governance } from "./portfolio-governance.js";
import { CONTROLS, SELF_HOSTED } from "./action-enterprise.js";
import { fail } from "./util.js";

const deny = reason => [false, reason];
const allow = reason => [true, reason];

/**
 * The only way players and NPCs change Actions capacity, access or spending.
 * Each command is authorized against its control plane and recorded, allowed or not.
 * Denied commands never reach the kernel.
 *
 * directory uses the portfolio governance shape plus enterprise owners:
 * { enterprise: { id, owners }, organizations, teams, repositories, actors }.
 */
export function actionsConsole(runtime, directory) {
  const policy = governance(directory);
  const actors = new Map((directory.actors ?? []).map(a => [a.id, a]));
  const repos = new Map((directory.repositories ?? []).map(r => [r.id, r]));
  const teams = new Map((directory.teams ?? []).map(t => [t.id, t]));
  const owners = new Set(directory.enterprise?.owners ?? []);
  const audit = [];
  const person = id => actors.has(id) && !["app", "agent"].includes(actors.get(id).kind) && actors.get(id).employed !== false;
  const enterpriseOwner = id => person(id) && owners.has(id);
  const orgOwner = (id, org) => policy.canManage(id, org);
  const config = () => runtime.config;
  const group = id => config().enterprise.runnerGroups.find(g => g.id === id);
  const pool = id => config().pools.find(p => p.id === id);

  function manages(actor, owner) {
    if (owner === "enterprise") return enterpriseOwner(actor) ? allow("enterprise owner") : deny("Only enterprise owners manage enterprise runner groups");
    return orgOwner(actor, owner) ? allow("organization owner") : deny(`Only ${owner} owners manage its runner groups`);
  }

  function decide(actor, command) {
    const control = CONTROLS[command.type];
    if (control.plane === "author") {
      const run = command.run && runtime.get(command.run);
      const repository = command.repository ?? command.event?.repository ?? run?.event.repository;
      if (!repos.has(repository)) return deny("Unknown repository");
      return policy.canWrite(actor, repository) ? allow("write access") : deny(`${actor} cannot write to ${repository}`);
    }
    if (control.plane === "operator") {
      const target = pool(command.pool) ?? config().enterprise?.infrastructure.find(d => d.id === command.pool);
      if (!target) return deny("Unknown runner pool or dependency");
      if (target.kind && !SELF_HOSTED.includes(target.kind))
        return deny("GitHub-hosted capacity is an environmental parameter, not a customer control");
      return target.operators.includes(actor) ? allow("infrastructure operator") : deny(`${actor} does not operate ${command.pool}`);
    }
    if (!config().enterprise) return deny("No enterprise is configured");
    if (!control.native) return enterpriseOwner(actor) ? allow("enterprise owner · experimental policy") :
      deny("Only enterprise owners can try hypothetical enterprise policies");
    switch (command.type) {
      case "group": return manages(actor, group(command.id)?.owner ?? command.owner);
      case "access": {
        const g = group(command.group);
        return g ? manages(actor, g.owner) : deny("Unknown runner group");
      }
      case "assign": {
        const p = pool(command.pool), g = command.group == null ? null : group(command.group);
        if (!p || command.group != null && !g) return deny("Unknown runner pool or group");
        if (p.kind === "hosted") return deny("Standard GitHub-hosted runners cannot join runner groups");
        const [ok, reason] = manages(actor, g?.owner ?? p.organization ?? "enterprise");
        return ok && p.group && group(p.group) ? manages(actor, group(p.group).owner) : [ok, reason];
      }
      case "budget": {
        const b = config().enterprise.budgets.find(x => x.id === command.id) ?? command;
        if (enterpriseOwner(actor)) return allow("enterprise owner");
        const org = b.scope === "organization" ? b.target : b.scope === "repository" ? repos.get(b.target)?.org :
          b.scope === "team" ? teams.get(b.target)?.org : null;
        return org && orgOwner(actor, org) ? allow("organization owner") : deny("Only enterprise or organization owners set budgets");
      }
      case "disable": {
        if (enterpriseOwner(actor)) return allow("enterprise owner");
        const org = command.scope === "repository" ? repos.get(command.target)?.org : null;
        return org && orgOwner(actor, org) ? allow("organization owner") :
          deny("Only enterprise owners disable organizations; organization owners disable their repositories");
      }
    }
    return deny("Unsupported command");
  }

  function perform(command) {
    switch (command.type) {
      case "register": return runtime.register(command.repository, command.workflow, command.spec, command.metadata);
      case "dispatch": return runtime.publish(command.event, command.workflow ?? null).map(r => r.id);
      case "cancel": return runtime.cancel(command.run, command.reason ?? "cancelled");
      case "rerun": return runtime.rerun(command.run, command.delay ?? 0).id;
      case "resize": return runtime.resize(command.pool, command.capacity);
      case "online": return runtime.setOnline(command.pool, command.online);
      case "tune": return runtime.tune(command.pool, command.settings);
      default: return runtime.administer(command);
    }
  }

  function execute(actor, command) {
    const control = CONTROLS[command?.type] ?? fail("Unknown Actions control");
    const [allowed, reason] = decide(actor, command);
    const row = { at: runtime.now, actor, plane: control.plane, command: command.type, native: control.native,
      target: command.group ?? command.pool ?? command.id ?? command.repository ?? command.target ?? command.run ?? null,
      decision: allowed ? "allowed" : "denied", reason };
    if (allowed) {
      try { row.result = perform(command) ?? null; }
      catch (error) { Object.assign(row, { decision: "invalid", reason: error.message }); }
    }
    audit.push(row);
    return row;
  }

  return { execute, can: (actor, command) => decide(actor, command)[0], audit, planes: planes(directory, runtime) };
}

/** Which planes each actor may act in. Used to hide controls a player cannot use. */
export function planes(directory, runtime) {
  const policy = governance(directory);
  const owners = new Set(directory.enterprise?.owners ?? []);
  return actor => ({
    author: (directory.repositories ?? []).some(r => policy.canWrite(actor, r.id)),
    administrator: owners.has(actor) || (directory.organizations ?? []).some(o => policy.canManage(actor, o.id)),
    operator: [...runtime.config.pools, ...runtime.config.enterprise?.infrastructure ?? []]
      .some(p => p.operators?.includes(actor) && (!p.kind || SELF_HOSTED.includes(p.kind))),
  });
}

/**
 * NPC administrators use declarative rules over the same dashboard the player sees,
 * and act only through the console.
 */
export function npcAdministrator(console, actor, rules) {
  const fired = new Set();
  return view => {
    const rows = [];
    for (const [i, rule] of rules.entries()) {
      if (rule.once !== false && fired.has(i)) continue;
      const value = rule.metric.split(".").reduce((o, k) => o?.[k], view);
      if (!(Number.isFinite(value) && (rule.above != null ? value > rule.above : value < rule.below))) continue;
      fired.add(i);
      rows.push(console.execute(actor, typeof rule.command === "function" ? rule.command(view) : rule.command));
    }
    return rows;
  };
}

/** The enterprise administration dashboard derived from an Actions inspection. */
export function enterpriseView(metrics, config, directory) {
  const ledger = metrics.ledger;
  if (!ledger) fail("Inspection has no enterprise ledger");
  const e = config?.enterprise ?? {};
  const orgs = (directory.organizations ?? []).map(o => ({ id: o.id,
    teams: (directory.teams ?? []).filter(t => t.org === o.id).map(t => t.id),
    repositories: (directory.repositories ?? []).filter(r => r.org === o.id).map(r => r.id) }));
  const queue = {};
  for (const run of metrics.runs) for (const job of run.jobs) {
    if (!["capacity", "provisioning", "budget", "policy"].includes(job.phase)) continue;
    const row = queue[run.event.organization] ??= { waiting: 0, budget: 0, policy: 0, oldest: 0 };
    row.waiting++;
    if (job.phase === "budget" || job.phase === "policy") row[job.phase]++;
    row.oldest = Math.max(row.oldest, metrics.now - (job.eligibleAt ?? job.since));
  }
  const busy = new Map();
  for (const r of metrics.runners) if (r.job) busy.set(r.pool, (busy.get(r.pool) ?? 0) + 1);
  return {
    now: metrics.now, enterprise: e.id,
    topology: orgs,
    groups: (e.runnerGroups ?? []).map(g => ({ ...g, pools: (config.pools ?? []).filter(p => p.group === g.id).map(p => p.id) })),
    pools: (config.pools ?? []).map(p => ({ id: p.id, kind: p.kind, hardwareClass: p.hardwareClass, organization: p.organization ?? null,
      group: p.group ?? null, operators: p.operators ?? [], runners: metrics.runners.filter(r => r.pool === p.id).length,
      busy: busy.get(p.id) ?? 0, utilization: metrics.pools[p.id]?.utilization ?? 0 })),
    queue, budgets: ledger.budgets, attribution: ledger.by, billing: ledger.billing, chargeback: ledger.chargeback,
    violations: { access: ledger.violations, rejected: ledger.rejected,
      budget: Object.values(queue).reduce((n, q) => n + q.budget, 0), policy: Object.values(queue).reduce((n, q) => n + q.policy, 0) },
    contention: ledger.contention, interference: ledger.interference, opportunity: ledger.opportunity,
    policies: { ...e.policies, experimental: !!e.experimental },
  };
}
