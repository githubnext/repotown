const roles = ["none", "read", "triage", "write", "maintain", "admin"];

function rank(role = "none") {
  const index = roles.indexOf(role);
  if (index < 0) throw new Error(`Unknown repository role: ${role}`);
  return index;
}

function index(items = []) {
  const result = new Map();
  for (const item of items) {
    if (!item.id || result.has(item.id)) throw new Error(`Invalid or duplicate id: ${item.id}`);
    result.set(item.id, item);
  }
  return result;
}

function add(map, key, value) {
  if (!map.has(key)) map.set(key, new Set());
  map.get(key).add(value);
}

function grant(grants, id) {
  return grants && Object.hasOwn(grants, id) ? rank(grants[id]) : 0;
}

/** Build read-only policy queries over a fixed portfolio configuration. */
export function governance(config = {}) {
  const repos = index(config.repositories);
  const orgs = index(config.organizations);
  const actors = index(config.actors);
  const teams = index(config.teams);
  const owners = new Map(), roster = new Map(), children = new Map(), direct = new Map();
  const targets = new Map();
  const isApp = id => actors.get(id)?.kind === "app";

  function validateRules(scope) {
    for (const rule of [scope, ...(scope.rulesets ?? [])]) {
      const count = rule.approvals ?? 0;
      if (!Number.isSafeInteger(count) || count < 0) throw new Error("Invalid approval count");
      if (rule.repositories) targets.set(rule, new Set(rule.repositories));
    }
  }

  for (const org of orgs.values()) {
    validateRules(org);
    owners.set(org.id, new Set(org.owners));
    roster.set(org.id, new Set([...(org.members ?? []), ...(org.owners ?? [])]));
  }
  for (const repo of repos.values()) validateRules(repo);

  const validated = new Set();
  for (const team of teams.values()) {
    if (!orgs.has(team.org)) throw new Error(`Unknown team organization: ${team.org}`);
    const path = new Set();
    for (let t = team; !validated.has(t.id); t = teams.get(t.parent)) {
      if (path.has(t.id)) throw new Error(`Team cycle: ${t.id}`);
      path.add(t.id);
      if (!t.parent) break;
      if (teams.get(t.parent)?.org !== team.org) throw new Error(`Invalid team parent: ${t.parent}`);
    }
    for (const id of path) validated.add(id);
    if (team.parent) add(children, team.parent, team.id);
    for (const actor of team.members ?? []) {
      if (isApp(actor)) throw new Error(`Apps cannot join teams: ${actor}`);
      roster.get(team.org).add(actor);
      add(direct, actor, team.id);
    }
    for (const repo of Object.keys(team.grants ?? {})) {
      if (repos.get(repo)?.org !== team.org) throw new Error(`Invalid team grant: ${repo}`);
    }
  }

  function members(teamId) {
    const found = new Set();
    const pending = [teamId];
    while (pending.length) {
      const id = pending.pop();
      for (const actor of teams.get(id)?.members ?? []) found.add(actor);
      for (const child of children.get(id) ?? []) pending.push(child);
    }
    return [...found];
  }

  // Walk upward only for this actor. Never materialize a team × repository matrix.
  function memberships(actor, org) {
    const result = new Set();
    for (const id of direct.get(actor) ?? []) {
      let team = teams.get(id);
      while (team && team.org === org && !result.has(team.id)) {
        result.add(team.id);
        team = teams.get(team.parent);
      }
    }
    return result;
  }

  function canManage(actor, org) {
    return !isApp(actor) && actors.get(actor)?.kind !== "agent" && actors.get(actor)?.employed !== false && owners.get(org)?.has(actor) === true;
  }

  function role(actor, repoId) {
    const repo = repos.get(repoId);
    if (!repo || !actor || actors.get(actor)?.employed === false) return "none";
    if (isApp(actor)) return roles[grant(actors.get(actor).installations, repoId)];
    if (canManage(actor, repo.org)) return "admin";
    let access = Math.max(grant(repo.grants, actor), repo.visibility === "public" ? rank("read") : 0);
    if (roster.get(repo.org)?.has(actor)) {
      access = Math.max(access, rank(orgs.get(repo.org).baseRole));
      for (const id of memberships(actor, repo.org)) {
        access = Math.max(access, grant(teams.get(id).grants, repoId));
      }
    }
    return roles[access];
  }

  function canWrite(actor, repo) {
    return rank(role(actor, repo)) >= rank("write");
  }

  function canApprove(actor, work) {
    return actor !== work.actor && !isApp(actor) && actors.get(actor)?.kind !== "agent" &&
      actor !== work.execution?.owner && canWrite(actor, work.repo);
  }

  function policy(work, actor = undefined) {
    const repo = repos.get(work.repo);
    if (!repo) throw new Error(`Unknown repository: ${work.repo}`);
    const org = orgs.get(repo.org);
    let codeOwners = repo.owners ?? [];
    for (const entry of repo.codeOwners ?? []) {
      if (work.path?.startsWith(entry.prefix)) codeOwners = entry.owners;
    }
    let approvals = Math.max(repo.approvals ?? 0, org?.approvals ?? 0, codeOwners.length ? 1 : 0);
    const checks = new Set();
    if (work.workflowChange) {
      approvals = Math.max(1, approvals);
      checks.add("ci");
    }
    for (const scope of [org, repo]) {
      for (const rule of scope?.rulesets ?? []) {
        if (targets.has(rule) && !targets.get(rule).has(repo.id)) continue;
        if (rule.branch && rule.branch !== (work.branch ?? "main")) continue;
        if (actor && rule.bypass?.includes(actor)) continue;
        if (actor && rule.bypassTeams?.length) {
          const ids = memberships(actor, repo.org);
          if (rule.bypassTeams.some(id => ids.has(id))) continue;
        }
        approvals = Math.max(approvals, rule.approvals ?? 0);
        for (const check of rule.checks ?? []) checks.add(check);
      }
    }
    return { approvals, codeOwners, checks };
  }

  function canMerge(actor, work, approvalIds = []) {
    if (!canWrite(actor, work.repo)) return false;
    const destination = work.workflowChange?.destination;
    if (destination && !canMerge(actor, { ...work, path: `.github/workflows/${destination}.yml`,
      workflowChange: { id: destination } }, approvalIds)) return false;
    const { approvals, codeOwners, checks } = policy(work, actor);
    for (const check of checks) {
      if (!work.passedChecks?.includes(check)) return false;
    }
    let count = 0, ownerApproved = !codeOwners.length;
    for (const reviewer of new Set(approvalIds)) {
      if (!canApprove(reviewer, work)) continue;
      count++;
      if (!ownerApproved) {
        const ids = memberships(reviewer, repos.get(work.repo).org);
        ownerApproved = codeOwners.some(id => ids.has(id));
      }
    }
    return count >= approvals && ownerApproved;
  }

  return { role, canWrite, canManage, canApprove, canMerge, required: work => policy(work).approvals, members };
}
