import { fail, oneOf } from "../util.js";
import { policyStatus } from "../checks.js";
import { calendar } from "./calendar.js";
import { ecosystemSettings, validateRelease } from "./settings.js";
import { compareVersions, packageName, resolveDependencies, satisfies, validateRange } from "./resolver.js";
import { topologyMetrics } from "./network.js";
import { adoption, checkAttestation, compatibility, lagOf, securityReview } from "./policy.js";
import { instrumentEcosystem } from "./integrity.js";
import { securityInteractions, reviewLoad } from "./security.js";

const DAY = 1440, HISTORY = 2048;
const byName = rows => new Map(rows.map(row => [row.name, row]));
const unique = rows => [...new Set(rows.map(row => row.name))];
const keyOf = e => `${e.name}@${e.version}`;
const sameEdge = (a, b) => a.from === b.from && a.name === b.name && a.kind === b.kind && a.version === b.version;
const additions = (edges, base) => edges.filter(e => !base.some(x => sameEdge(x, e)));
const installed = edges => edges.map(({ name, version }) => ({ name, version }));
const running = edges => edges.filter(e => e.runtime);
const latest = pkg => pkg.versions.filter(v => !v.withdrawn && !v.version.split("+")[0].includes("-") &&
    (!v.channel || ["stable", "latest"].includes(v.channel)))
  .sort((a, b) => compareVersions(b.version, a.version))[0];
const nextPatch = version => {
  const [major, minor, patch] = version.split(".");
  return `${major}.${minor}.${Number.parseInt(patch, 10) + 1}`;
};

function initial(config) {
  const { packages, repositories, registries = [], seed = 1, provenance } = structuredClone(ecosystemSettings(config));
  const catalog = byName(packages);
  for (const repo of repositories) {
    repo.dependencies ??= [];
    repo.policy ??= {};
    const { edges, conflicts } = resolveDependencies(catalog, repo.dependencies, { lock: repo.lock ?? [] });
    Object.assign(repo, { installed: conflicts.length ? [] : edges, deployed: [], conflicts: conflicts.map(reason => ({ reason })),
      pending: [], prs: [], alerts: [], exposedAt: null, incidentAt: null, available: 0, runner: 0,
      generation: 0, effort: 0, automation: 0, failures: 0, reviews: 0, support: 0, adopted: 0 });
    if (repo.deployedInitially !== false) repo.deployed = running(repo.installed);
  }
  return { format: 1, packages, repositories, registries, seed, ...(provenance && { provenance }), now: 0, serial: 0, queue: [], history: [],
    disclosures: [], counts: { opened: 0, merged: 0, failed: 0, incidents: 0, recovered: 0, developerMinutes: 0,
      ciMinutes: 0, exposureMinutes: 0, contributions: 0, releases: 0, deployments: 0, issues: 0, recoveryMinutes: 0,
      peakOpen: 0, open: 0, migrations: 0, upgradeMinutes: 0, maxCascade: 0, replaced: 0, automation: 0 } };
}

/** One clock per ecosystem. Adapters are process-local; the graph, calendar and work in flight are JSON data. */
export function createEcosystem(config, saved = null, faults = []) {
  const s = saved ? structuredClone(saved) : initial(config);
  if (saved) {
    if (s.format !== 1 || !Array.isArray(s.queue) || s.queue.length > 100000 || !Array.isArray(s.history) ||
        s.history.length > HISTORY || !Number.isSafeInteger(s.serial) || s.serial < 0 ||
        !Number.isSafeInteger(s.now) || s.now < 0 || s.queue.some((e, i) => {
          const parent = s.queue[(i - 1) >> 1];
          return !Number.isSafeInteger(e.at) || e.at < s.now || !Number.isSafeInteger(e.id) || e.id > s.serial ||
            i && (parent.at > e.at || parent.at === e.at && parent.id >= e.id);
        }))
      fail("Invalid ecosystem snapshot");
    ecosystemSettings({ ...s, packages: s.packages.map(p => ({ ...p, versions: p.versions.map(v => ({ ...v, at: 0 })) })) });
  }
  const repos = byName(s.repositories), packages = byName(s.packages), registries = byName(s.registries);
  const hosts = new Map(), consumers = new Map(), publishers = new Map(), adoptions = new Map();
  if (faults.length && (!s.provenance || saved) || saved && !!s.provenance !== !!s.audit) fail("Invalid provenance initialization");
  const audit = s.provenance && instrumentEcosystem(s, s.audit, faults, r => hosts.get(r.name)?.users() ?? r.users ?? 0);
  delete s.audit;
  const pending = new Map();
  function watch(r, pr, add) {
    for (const name of unique(pr.changes)) {
      if (!pending.has(name)) pending.set(name, new Map());
      if (add) pending.get(name).set(pr, r);
      else pending.get(name).delete(pr);
    }
  }
  let topology, boardVersion = 0;
  const counts = s.counts, { schedule, advance } = calendar(s);
  const get = (map, name) => map.get(name) ?? fail(`Unknown ecosystem node: ${name}`);
  const registry = pkg => registries.get(pkg.registry ?? "npm");
  function index(r, add) {
    for (const name of new Set([...unique([...r.dependencies, ...r.installed, ...r.deployed]), ...r.conflicts.flatMap(c => c.blocked ?? [])])) {
      if (!consumers.has(name)) consumers.set(name, new Set());
      if (add) consumers.get(name).add(r.name);
      else consumers.get(name).delete(r.name);
    }
    for (const key of new Set(r.installed.map(keyOf))) adoptions.set(key, (adoptions.get(key) ?? 0) + (add ? 1 : -1));
  }
  for (const r of repos.values()) {
    index(r, true);
    for (const pr of r.prs) watch(r, pr, true);
  }
  for (const pkg of packages.values()) {
    if (!publishers.has(pkg.repo)) publishers.set(pkg.repo, []);
    publishers.get(pkg.repo).push(pkg);
  }
  function record(type, repo, actor, data = {}, parent = null, context = {}) {
    const event = { id: ++s.serial, type, at: s.now, repo, actor, parent, ...data };
    audit?.record(event, { repository: repos.get(repo), ...context });
    if (audit && type === "discovered") return event.id;
    if (s.history.length === HISTORY) s.history.shift();
    s.history.push(event);
    hosts.get(repo)?.event(structuredClone(event));
    return event.id;
  }
  function publish(name, release, actor, parent = null, auditParents = []) {
    const pkg = get(packages, name), v = structuredClone(release), previous = latest(pkg);
    validateRelease(v);
    if (typeof actor !== "string" || !actor.trim() || actor.length > 120) fail("Package publication needs an actor");
    const p = repos.get(pkg.repo)?.policy;
    const blocked = p?.preflight && previous && (v.regression || previous.capabilities?.some(c =>
      !v.capabilities?.includes(c) || v.changed?.includes(c)));
    const reason = audit && !audit.authorized(pkg.repo, actor, "publish") ? "permission" :
      blocked ? "contract" : registry(pkg)?.available === false ? "registry unavailable" :
      pkg.status === "abandoned" ? "abandoned" : pkg.versions.length + (pkg.pending?.length ?? 0) >= 256 ? "version limit" :
      pkg.versions.some(x => x.version === v.version) || pkg.pending?.includes(v.version) ? "duplicate" : null;
    const data = { name, version: v.version };
    if (reason) {
      record("publication-failed", pkg.repo, actor, { ...data, reason }, parent);
      return false;
    }
    (pkg.pending ??= []).push(v.version);
    if (p?.attest && !("attestation" in v)) v.attestation = {
      valid: true, subject: keyOf(data), repository: pkg.repo, issuer: "release workflow",
    };
    if (v.attestation) data.attestation = v.attestation;
    const id = record("published", pkg.repo, actor, data, parent, { auditParents });
    schedule("propagate", registry(pkg)?.delay ?? 0, { name, release: v, actor }, id);
    counts.releases++;
    return true;
  }
  function scheduleScan(r, after, parent) {
    const interval = r.policy.schedule || 1;
    const at = Math.ceil((s.now + after) / interval) * interval;
    if (r.scanAt != null && r.scanAt <= at) return;
    r.scanAt = at;
    schedule("scan", at - s.now, { repo: r.name }, parent);
  }
  function discover(r, edges, parent) {
    const stale = edges.filter(edge => {
      const pkg = packages.get(edge.name);
      return r.alerts.includes(edge.name) || pkg.versions.length > 1 &&
        pkg.versions.some(v => !v.withdrawn && compareVersions(v.version, edge.version) > 0);
    });
    if (!stale.length) return;
    r.pending = [...new Set([...r.pending, ...unique(stale)])];
    scheduleScan(r, 0, parent);
  }
  if (!saved) for (const r of repos.values()) discover(r, r.installed, null);
  function notify(name, parent) {
    // Index insertion order changes when a lock is replaced or a save is restored.
    for (const repo of [...consumers.get(name) ?? []].sort()) {
      const r = repos.get(repo);
      const retry = r.conflicts.filter(c => c.blocked?.includes(name)).map(c => c.name);
      r.pending = [...new Set([...r.pending, name, ...retry])];
      scheduleScan(r, 0, parent);
      docks(r);
    }
  }
  function exposure(r) {
    const affected = e => s.disclosures.some(a => a.name === e.name && satisfies(e.version, a.range));
    r.alerts = unique(r.installed.filter(affected));
    r.liveAlerts = unique(r.deployed.filter(affected));
    if (r.liveAlerts.length && r.exposedAt == null) r.exposedAt = s.now;
    if (!r.liveAlerts.length && r.exposedAt != null) {
      counts.exposureMinutes += s.now - r.exposedAt;
      r.exposedAt = null;
    }
  }
  function docks(r) {
    const host = hosts.get(r.name);
    if (!host) return;
    host.docks(unique([...r.dependencies, ...r.installed.filter(e => r.alerts.includes(e.name))]).map(name => {
      const pkg = packages.get(name);
      return { name, version: r.installed.find(e => e.name === name)?.version ?? "", upstream: pkg?.repo,
        latest: pkg && latest(pkg)?.version, alert: r.alerts.includes(name) };
    }));
  }
  function work(r, minutes, type, data, parent) {
    const reserve = r.policy.reviewReserve ?? 0;
    const protectedWork = reserve && ["review", "attestation", "verify", "screen", "inspect", "escalate"].includes(type);
    const lane = protectedWork ? "reviewAvailable" : "available";
    const capacity = (r.policy.capacity ?? 240) * (hosts.get(r.name)?.availability() ?? 1) *
      (protectedWork ? reserve : 1 - reserve);
    if (!capacity) {
      record("unavailable", r.name, "maintainer", { task: type }, parent);
      return false;
    }
    const actor = type === "inspect" && !data.task.decision.delegate ? data.task.decision.verifier : data.task?.reviewer ??
      data.reviewer ?? data.actor ?? r.maintainers?.[0] ?? "maintainer";
    const host = hosts.get(r.name);
    let token;
    if (r.policy.securityReview && host?.securityWork &&
        ["screen", "inspect", "escalate", "attestation", "verify", "incident-report"].includes(type)) {
      const id = ++s.serial;
      const queued = host.securityWork(actor, r.name, minutes, id);
      if (queued === false) {
        record("unavailable", r.name, actor, { task: type }, parent);
        return false;
      }
      if (queued) token = id;
    }
    r[lane] = Math.max(s.now, r[lane] ?? 0) + Math.ceil(minutes * DAY / capacity);
    counts.developerMinutes += minutes;
    r.effort += minutes;
    if (r.policy.securityReview && audit) data.commitment = audit.add("work-committed", r.name, actor, { subject: type,
      minutes, capacity, due: r[lane], parents: data.cause ? [data.cause] : [], witnesses: r.maintainers ?? [] });
    // A mounted resident must actually serve the interruption as well as meet the lane deadline.
    if (token != null) (r.residentWork ??= []).push({ token, type, data, actor, parent, due: r[lane] });
    else schedule(type, r[lane] - s.now, { ...data, repo: r.name }, parent);
    return true;
  }
  function close(r, pr, reason, parent) {
    const i = r.prs.indexOf(pr);
    if (i < 0) return;
    r.prs.splice(i, 1);
    watch(r, pr, false);
    counts.open--;
    if (reason !== "merged") {
      if (pr.pull) hosts.get(r.name)?.close(pr.pull);
      record(reason, r.name, pr.actor, { pr: pr.id }, parent);
    }
    if (r.pending.length) scheduleScan(r, 1, parent);
  }
  function supersede(r, pr, replaced, parent) {
    const remaining = pr.packages.filter(name => !replaced.includes(name));
    close(r, pr, "superseded", parent);
    if (!remaining.length) return;
    r.pending = [...new Set([...r.pending, ...remaining])];
    scheduleScan(r, 0, parent);
  }
  function invalidate(name, affected, parent) {
    for (const [pr, r] of [...pending.get(name) ?? []].sort(([a], [b]) => a.id - b.id)) {
      if (!pr.changes.some(e => e.name === name && affected(e.version))) continue;
      supersede(r, pr, [], parent);
    }
  }
  function resolve(r, names, declarations, actor, parent) {
    const { edges, conflicts, blocked = [] } = resolveDependencies(packages, declarations, {
      lock: r.installed, update: names, rules: r.policy.rules, advisories: s.disclosures,
    });
    const reason = conflicts.length ? blocked.length ? "No mutually compatible remediation" : conflicts[0] :
      edges.some(e => registry(packages.get(e.name))?.available === false) ? "Registry unavailable" : null;
    if (!reason) return edges;
    index(r, false);
    r.conflicts = r.conflicts.filter(c => !names.includes(c.name));
    for (const name of names) r.conflicts.push({ name, reason, blocked });
    index(r, true);
    record("conflict", r.name, actor, { names, reason }, parent);
  }
  function assess(r, name, changes, parent) {
    const pkg = packages.get(name);
    const versions = [...new Set(changes.filter(e => e.name === name).map(e => e.version))];
    if (!versions.length) return;
    let effort = 0, delay = 0;
    for (const version of versions) {
      const v = pkg.versions.find(v => v.version === version);
      const evidence = adoption(r, pkg, v, s.now, adoptions.get(keyOf({ name, version })) ?? 0,
        hosts.get(r.name)?.debt() ?? r.policy.debt ?? 0);
      if (evidence.action !== "upgrade") {
        record(evidence.action, r.name, "maintainer", { name, version, evidence }, parent);
        return;
      }
      effort += evidence.effort;
      delay = Math.max(delay, evidence.delay);
    }
    if (!delay) return { name, versions, effort, security: r.alerts.includes(name) };
    if (!r.pending.includes(name)) r.pending.push(name);
    scheduleScan(r, delay, parent);
  }
  function propose(r, choices, actor, parent, declarations = r.dependencies, verified = null) {
    const p = r.policy, host = hosts.get(r.name), names = choices.map(c => c.name);
    const edges = resolve(r, names, declarations, actor, parent);
    if (!edges) return;
    const changes = additions(edges, r.installed);
    if (!changes.length && declarations === r.dependencies) return;
    // A queued manual task, group or rebase may now resolve different versions.
    if (choices.some(c => c.versions)) {
      choices = names.map(name => assess(r, name, changes, parent)).filter(Boolean);
      if (choices.length !== names.length) {
        if (choices.length) return propose(r, choices, actor, parent);
        return;
      }
    }
    for (const pr of r.prs.slice()) if (pr.packages.some(name => names.includes(name))) {
      if (JSON.stringify(pr.edges) === JSON.stringify(edges)) return;
      supersede(r, pr, names, parent);
    }
    if (r.prs.length >= (p.openLimit ?? 5) || actor === "Dependabot" && r.automation >= (p.budget ?? 10000)) {
      r.pending = [...new Set([...r.pending, ...names])];
      return;
    }
    if ((p.verifyArtifacts || p.securityReview) && changes.length && (!verified || additions(changes, verified).length)) {
      const reviewer = r.maintainers?.[0] ?? "reviewer", load = reviewLoad(r, s.now);
      const releases = changes.map(edge => packages.get(edge.name).versions.find(v => v.version === edge.version));
      const voluntary = audit && !p.verifyArtifacts;
      if (voluntary) {
        const ready = Math.max(0, ...releases.map(v => v.at ?? 0)) + (s.provenance.observe?.npc?.latency ?? 0);
        if (ready > s.now) {
          schedule("read-release", ready - s.now, { repo: r.name, choices, actor, declarations, generation: r.generation }, parent);
          return true;
        }
      }
      const observed = voluntary && audit.observe("npc", s.now, reviewer);
      const evidence = [];
      const decisions = changes.map((edge, i) => {
        const subject = keyOf(edge);
        const release = voluntary ? observed.findLast(e => e.type === "available" && e.subject === subject) : releases[i];
        if (!release) return { subject, observed: false, verify: false, report: false };
        if (voluntary) evidence.push(release.id);
        const { verify, report } = securityReview(r, { version: edge.version, reputation: release.reputation },
          actor, s.now, s.seed, { load, subject });
        return { subject, reputation: release.reputation ?? .5, present: !!release.attestation, verify, report };
      });
      parent = record("verification-opportunity", r.name, reviewer, {
        decision: { load, actor, mandatory: !!p.verifyArtifacts, decisions },
      }, parent, { auditParents: evidence });
      if (decisions.some(d => d.verify)) {
        if (audit && !audit.authorized(r.name, reviewer, "verify")) return false;
        return work(r, 15, "attestation", { choices, actor, reviewer, decisions, declarations, changes, generation: r.generation }, parent);
      }
    }
    const failures = compatibility(edges, packages, r, s.seed);
    const security = choices.some(c => c.security);
    const effort = choices.reduce((total, c) => total + c.effort, 0);
    const pr = { id: ++s.serial, state: "checking", generation: r.generation, actor, packages: names, choices, changes: installed(changes),
      edges, declarations, failures, security, effort, opened: s.now, parent, pull: "" };
    r.prs.push(pr);
    if (host) pr.pull = host.open(pr);
    if (host && !pr.pull) {
      r.prs.pop();
      record("refused", r.name, actor, { reason: "town capacity" }, parent);
      return;
    }
    watch(r, pr, true);
    if (actor === "Dependabot") { r.automation++; counts.automation++; }
    counts.opened++;
    counts.peakOpen = Math.max(counts.peakOpen, ++counts.open);
    const id = record("opened", r.name, actor, { pr: pr.id, changes: pr.changes, security, pull: pr.pull, effort }, parent);
    pr.parent = id;
    pr.managed = !!host?.managed(pr.pull);
    if (pr.managed) {
      host.startCI(pr.pull);
      return true;
    }
    const minutes = p.ciMinutes ?? 10;
    r.runner = Math.max(s.now, r.runner) + minutes;
    counts.ciMinutes += minutes;
    schedule("check", r.runner - s.now, { repo: r.name, pr: pr.id }, id);
    return true;
  }
  function scan(r, parent) {
    const choices = [], p = r.policy;
    for (const name of r.pending.splice(0)) {
      const edges = resolve(r, [name], r.dependencies, "maintainer", parent);
      if (!edges) continue;
      const choice = assess(r, name, additions(edges, r.installed), parent);
      if (choice) choices.push(choice);
    }
    for (const group of p.group && choices.length ? [choices] : choices.map(c => [c])) {
      if (p.mode === "manual") work(r, 20, "manual", { choices: group }, parent);
      else propose(r, group, "Dependabot", parent);
    }
  }
  function report(r, failure, parent, contribution = !!r.policy.contribute, actor = null) {
    const pkg = packages.get(failure.name);
    if (!pkg?.repo || pkg.repo === r.name || !actor && !r.policy.report && !contribution) return false;
    const key = keyOf(failure);
    if (r.reports?.includes(key)) return false;
    if (!work(r, contribution ? 90 : 15, "report", { failure, contribution, actor }, parent)) return false;
    r.reports = [...(r.reports ?? []).slice(-255), key];
    return true;
  }
  function feedback(r, { failure, parent, actor, contribution }) {
    const { name, version, reason } = failure, pkg = packages.get(name), upstream = repos.get(pkg.repo);
    const by = actor ?? r.maintainers?.[0] ?? r.name;
    const issue = hosts.get(pkg.repo)?.issue(name, version, reason, r.name, by);
    const id = record("reported", pkg.repo, by, { name, version, reason, consumer: r.name, contribution, ...(issue && { issue }) }, parent);
    counts.issues++;
    upstream.support++;
    if (contribution) counts.contributions++;
    if (upstream.policy.repair) repair(upstream, pkg, version, id, contribution);
  }
  function repair(upstream, pkg, version, parent, contribution, actor = null) {
    if (pkg.repairing || pkg.status === "abandoned" || latest(pkg)?.version !== version) return false;
    pkg.repairing = work(upstream, contribution ? 30 : upstream.policy.repairMinutes ?? 180,
      "repair", { name: pkg.name, version, actor }, parent);
    return pkg.repairing;
  }
  function checked(r, pr, failure, parent) {
    if (pr.state !== "checking") return;
    if (failure) {
      pr.state = "failed";
      r.failures++;
      counts.failed++;
      const id = record("failed", r.name, "CI", { pr: pr.id, ...failure }, parent);
      if (failure.name) report(r, failure, id);
      return;
    }
    pr.state = "review";
    const id = record("passed", r.name, "CI", { pr: pr.id }, parent);
    pr.parent = id;
    if (pr.managed) return;
    if (!r.policy.autoMerge && !r.policy.manualReview) return;
    const minutes = Math.ceil(((r.policy.reviewMinutes ?? 30) + pr.effort + Math.min(60, r.reviews * 2)) * (r.policy.ai ? .6 : 1));
    work(r, minutes, "review", { pr: pr.id }, id);
  }
  function merge(r, pr, by, parent) {
    if (pr.generation !== r.generation) return rebase(r, pr, parent);
    const host = hosts.get(r.name);
    if (host) return host.merge(pr.pull, by);
    land(r, [pr], pr.edges, by, parent);
  }
  function rebase(r, pr, parent) {
    close(r, pr, "rebased", parent);
    const changes = new Map(pr.choices.filter(c => c.replaces).map(c => [c.replaces, c.name]));
    const declarations = changes.size ? r.dependencies.map(d => changes.has(d.name) ?
      { ...d, name: changes.get(d.name), range: "*" } : d) : r.dependencies;
    propose(r, pr.choices, pr.actor, parent, declarations);
  }
  // Keep a checked head only if its exact lock delta still applies. A shared
  // subtree, changed declaration or different resolution needs another check.
  function combine(r, base, pr) {
    if (pr.generation !== r.generation) return null;
    if (base === r.installed) return pr.edges;
    if (pr.choices.some(c => c.replaces)) return null;
    const removed = additions(r.installed, pr.edges);
    if (additions(removed, base).length) return null;
    const lock = [...additions(base, removed), ...additions(pr.edges, r.installed)];
    const { edges, conflicts } = resolveDependencies(packages, r.dependencies, { lock });
    return !conflicts.length && edges.length === lock.length && !additions(edges, lock).length ? edges : null;
  }
  function batch(r, ids) {
    const prs = r.prs.filter(pr => pr.pull && ids.includes(pr.pull));
    if (prs.length > 1 && prs.some(pr => pr.choices.some(c => c.replaces))) return null;
    let edges = r.installed;
    for (const pr of prs) {
      if (pr.state !== "review") return null;
      edges = combine(r, edges, pr);
      if (!edges) return null;
    }
    return { prs, edges };
  }
  function observe(r, pr, pull) {
    if (pr.review !== pull.review) {
      pr.review = pull.review;
      boardVersion++;
    }
    if (pull.state === "closed") close(r, pr, "closed", pr.parent);
    else if (pr.managed) {
      const status = policyStatus(pull);
      if (status === "failure" || status === "success")
        checked(r, pr, status === "failure" ? pr.failures.find(f => f.detected) ?? { reason: "CI" } : null, pr.parent);
    }
  }
  function land(r, prs, edges, by, parent) {
    const declarations = prs[0].declarations, changes = additions(edges, r.installed);
    const replaced = r.dependencies.some(d => !declarations.some(c => c.name === d.name));
    for (const pr of prs) close(r, pr, "merged", parent ?? pr.parent);
    const others = hosts.has(r.name) ? r.prs.map(pr => [pr, replaced ? null : combine(r, edges, pr)]) : [];
    index(r, false);
    if (replaced) {
      counts.replaced++;
      topology = null;
    }
    r.dependencies = declarations;
    r.installed = edges;
    r.generation++;
    exposure(r);
    const updated = new Set(prs.flatMap(p => p.packages));
    r.conflicts = r.conflicts.filter(c => c.name && !updated.has(c.name) && edges.some(e => e.name === c.name) &&
      (!c.blocked?.length || c.blocked.some(name => r.alerts.includes(name) || !edges.some(e => e.name === name))));
    index(r, true);
    let id = parent;
    for (const pr of prs) {
      counts.merged++;
      counts.migrations += pr.effort;
      counts.upgradeMinutes += s.now - pr.opened;
      id = record("installed", r.name, by, { changes: pr.changes, pull: pr.pull, pr: pr.id }, parent ?? pr.parent,
        { parents: prs.map(p => p.parent) });
    }
    discover(r, changes.filter(e => !updated.has(e.name)), id);
    for (const [other, lock] of others) if (lock) {
      other.edges = lock;
      other.generation = r.generation;
    }
    docks(r);
    for (const [other, lock] of others) if (!lock && r.prs.includes(other)) rebase(r, other, id);
    if (r.policy.autoDeploy && !hosts.get(r.name)?.production())
      schedule("deploy", r.policy.deployMinutes ?? 30, { repo: r.name, generation: r.generation }, id);
    if (r.policy.republish) for (const pkg of publishers.get(r.name) ?? []) republish(pkg, r, unique(changes), by, id);
  }
  function republish(pkg, r, names, by, parent) {
    const base = latest(pkg);
    if (!base || r.installed.some(e => e.name === pkg.name)) return;
    const inputs = base.dependencies?.filter(d => names.includes(d.name));
    if (!inputs?.length) return;
    // Several landings can precede propagation of the first patch. Coalesce
    // later inputs and apply them to the next available release, not its parent.
    if (pkg.pending?.length) {
      pkg.followUp = { names: [...new Set([...pkg.followUp?.names ?? [], ...unique(inputs)])], by, parent };
      return;
    }
    const dependencies = base.dependencies.map(d => {
      const change = names.includes(d.name) && r.installed.find(e => e.name === d.name);
      return change && d.range !== change.version ? { ...d, range: change.version } : d;
    });
    if (dependencies.every((d, i) => d === base.dependencies[i])) return;
    const { attestation: _previous, ...metadata } = base;
    const release = { ...metadata, version: nextPatch(base.version), dependencies };
    if (publish(pkg.name, release, by, parent)) hosts.get(r.name)?.release(pkg.name, release, by);
  }
  function deploy(r, actor, parent, edges = r.installed, image = null) {
    if (audit && !audit.authorized(r.name, actor, "deploy")) return false;
    index(r, false);
    r.deployed = running(edges);
    index(r, true);
    exposure(r);
    counts.deployments++;
    const id = record("deployed", r.name, actor, { changes: installed(r.deployed) }, parent, { image });
    const failure = compatibility(r.deployed, packages, r, s.seed)[0];
    r.runtimeFailure = failure ? { failure, id } : null;
    if (!failure || !hosts.get(r.name)?.production()) observeRuntime(r, id);
  }
  function observeRuntime(r, id) {
    const failure = r.runtimeFailure?.failure;
    if (failure && r.incidentAt == null) {
      r.incidentAt = s.now;
      counts.incidents++;
      counts.maxCascade = Math.max(counts.maxCascade, failure.depth);
      const incident = record("incident", r.name, "production", failure, id);
      report(r, failure, incident);
    } else if (!failure && r.incidentAt != null) {
      counts.recovered++;
      counts.recoveryMinutes += s.now - r.incidentAt;
      r.incidentAt = null;
      record("recovered", r.name, "production", {}, id);
    }
  }
  const interactions = audit && securityInteractions({ state: s, audit, work, schedule, publish, hosts });
  function handle(e) {
    const { name, parent, actor } = e, pkg = packages.get(name), r = repos.get(e.repo);
    const pr = e.pr && r.prs.find(p => p.id === e.pr);
    if (e.pr && !pr) return;
    if (r && ["repair", "review", "manual", "report", "document", "test", "attestation", "verify",
      "screen", "inspect", "escalate", "incident-report"].includes(e.type) &&
        (r.policy.capacity === 0 || hosts.get(r.name)?.availability() === 0)) {
      if (e.type === "repair") pkg.repairing = false;
      record("unavailable", r.name, "maintainer", { task: e.type }, parent);
      return;
    }
    switch (e.type) {
      case "message": case "read-request": case "screen": case "read-assignment": case "inspect": case "read-inspection": case "escalate":
        interactions.handle(r, e);
        break;
      case "propagate": {
        const v = e.release;
        pkg.pending = pkg.pending.filter(x => x !== v.version);
        const followUp = !pkg.pending.length && pkg.followUp;
        if (followUp) delete pkg.followUp;
        if (registry(pkg)?.available === false) {
          record("publication-failed", pkg.repo, actor, { name, version: v.version, reason: "registry unavailable" }, parent);
          break;
        }
        pkg.versions.push({ ...v, at: s.now });
        const id = record("available", pkg.repo, actor, { name, version: v.version,
          ...(v.reputation != null && { reputation: v.reputation }),
          ...(v.attestation && { attestation: v.attestation }) }, parent);
        notify(name, id);
        if (followUp) republish(pkg, repos.get(pkg.repo), followUp.names, followUp.by, followUp.parent);
        break;
      }
      case "scan":
        if (r.scanAt === e.at) { r.scanAt = null; scan(r, parent); }
        break;
      case "manual": if (e.choices.length) propose(r, e.choices, "maintainer", parent); break;
      case "read-release": case "attestation": {
        if (!e.choices.length) break;
        if (e.generation !== r.generation) {
          r.pending = [...new Set([...r.pending, ...unique(e.choices)])];
          scheduleScan(r, 0, parent);
          break;
        }
        if (e.type === "read-release") {
          propose(r, e.choices, actor, parent, e.declarations);
          break;
        }
        if (audit && !audit.authorized(r.name, e.reviewer, "verify")) break;
        const failures = [];
        for (const [i, edge] of e.changes.entries()) {
          if (!e.decisions[i].verify) continue;
          const item = packages.get(edge.name);
          const reason = checkAttestation(item, item.versions.find(v => v.version === edge.version));
          if (!reason) continue;
          const failure = { name: edge.name, version: edge.version, reason };
          const id = record("held", r.name, e.reviewer, failure, parent);
          if (e.decisions[i].report) report(r, failure, id, false, e.reviewer);
          failures.push(failure);
        }
        if (!failures.length) propose(r, e.choices, actor, record("attested", r.name, e.reviewer, {}, parent), e.declarations, e.changes);
        break;
      }
      case "verify": audit.verify(r.name, actor); break;
      case "incident-report": {
        const id = record("reported", r.name, actor, { reason: "Runtime inspection", channel: "incident" }, null,
          { auditParents: [e.detection] });
        for (const input of e.inputs) schedule("disclose", 0, { name: input.name, range: input.version }, id);
        break;
      }
      case "check": {
        const failure = pr.failures.find(f => f.detected);
        hosts.get(r.name)?.check(pr.pull, !!failure);
        checked(r, pr, failure, parent);
        break;
      }
      case "review": {
        const reviewer = r.maintainers?.[0] ?? "maintainer";
        r.reviews++;
        if (pr.state === "review" && (r.policy.autoMerge || r.policy.manualReview)) {
          if (audit) pr.parent = record("reviewed", r.name, reviewer, { pr: pr.id }, parent);
          merge(r, pr, reviewer, pr.parent);
        }
        break;
      }
      case "report": feedback(r, e); break;
      case "test":
        r.policy.coverage = 1;
        record("tests-added", r.name, actor, { name }, parent);
        break;
      case "document": {
        const release = pkg.versions.find(v => v.version === e.version);
        release.migration = e.guidance;
        notify(name, record("documented", r.name, actor, { name, version: e.version }, parent));
        break;
      }
      case "repair": {
        pkg.repairing = false;
        const bad = latest(pkg);
        if (bad?.version !== e.version || r.policy.capacity === 0) break;
        const base = pkg.versions.filter(v => !v.withdrawn && compareVersions(v.version, bad.version) < 0)
          .sort((a, b) => compareVersions(b.version, a.version))[0];
        if (!base) break;
        const version = nextPatch(bad.version), by = actor ?? r.maintainers?.[0] ?? "maintainer";
        const { attestation: _previous, ...metadata } = base;
        const fix = { ...metadata, version, fix: true, notes: `Restore compatibility after ${bad.version}` };
        if (publish(name, fix, by, parent)) hosts.get(pkg.repo)?.release(name, fix, by);
        break;
      }
      case "deploy": if (e.generation === r.generation) deploy(r, "deployment workflow", parent); break;
      case "discover": {
        const id = record("discovered", pkg.repo, "maintainer", { name }, parent);
        schedule("disclose", e.disclosure, { name, range: e.range }, id);
        break;
      }
      case "disclose": {
        if (s.disclosures.some(a => a.name === name && a.range === e.range)) break;
        if (s.disclosures.length >= 1024) fail("Ecosystem disclosure limit");
        s.disclosures.push({ name, range: e.range, at: s.now });
        const id = record("disclosed", pkg.repo, "maintainer", { name, range: e.range }, parent);
        invalidate(name, version => satisfies(version, e.range), id);
        for (const repo of consumers.get(name) ?? []) exposure(repos.get(repo));
        notify(name, id);
        break;
      }
      default: fail("Unknown ecosystem event");
    }
  }
  function proposalFor(r, name) {
    return r.prs.find(p => p.packages.includes(name) ||
      p.state === "failed" && p.failures.find(f => f.detected)?.name === name);
  }
  function evidence(r, name) {
    const pkg = get(packages, name);
    const pr = proposalFor(r, name);
    const release = latest(pkg);
    const versions = r.installed.filter(e => e.name === name).map(e => e.version);
    return { name, installed: [...new Set(versions)].slice(0, 8), latest: release?.version,
      age: release && s.now - (release.at ?? 0), adopters: release ? adoptions.get(`${name}@${release.version}`) ?? 0 : 0,
      guidance: release?.migration?.slice(0, 300), alert: r.alerts.includes(name), status: pkg.status,
      check: pr?.state, pull: pr?.pull, effort: pr?.effort, issueCount: pkg.repo === r.name ? r.support : undefined };
  }
  function view() {
    return structuredClone({ now: s.now, history: s.history,
      packages: s.packages.map(({ name, repo, versions, status }) => ({ name, repo, status,
        versions: versions.map(({ version, at = 0, notes, migration, withdrawn, deprecated }) => ({ version, at, notes, migration, withdrawn, deprecated })) })),
      repositories: s.repositories.map(r => ({
        name: r.name, dependencies: r.dependencies, installed: r.installed, deployed: r.deployed,
        fidelity: hosts.has(r.name) ? "full" : r.fidelity === "aggregate" ? "aggregate" : "reduced",
        blocked: !!r.conflicts.length || r.prs.some(p => p.state === "failed"), incident: r.incidentAt != null,
        open: r.prs.length, prs: r.prs.map(({ id, packages, state, pull }) => ({ id, packages, state, pull })),
        maintainers: r.maintainers ?? [], capacity: r.policy.capacity ?? 240, users: hosts.get(r.name)?.users() ?? r.users ?? 0,
        ...lagOf(r, packages, s.now), alerts: r.alerts, liveAlerts: r.liveAlerts ?? [], conflicts: r.conflicts.map(c => c.reason),
      })) });
  }
  function metrics() {
    const m = { ...counts, consumers: 0, lag: 0, lagMinutes: 0, missedFixes: 0, backlog: 0, affected: 0,
      direct: 0, transitive: 0, depth: 0, deployedExposure: 0, unsupportedShare: 0, maintainerConcentration: 0,
      potential: 0, exposed: 0, blocked: 0, unsupported: 0, usersAtRisk: 0, downstreamUsers: 0, fragmentation: 0,
      maintenancePerConsumer: 0, cost: 0, successRate: 0, timeToUpgrade: 0, replacementCost: 0 };
    const versions = new Map(), owners = new Map();
    let installedCount = 0, assignments = 0;
    for (const r of repos.values()) {
      for (const id of new Set(r.maintainers)) {
        owners.set(id, (owners.get(id) ?? 0) + 1);
        assignments++;
      }
      const users = hosts.get(r.name)?.users() ?? r.users ?? 0;
      if (r.installed.length) { m.consumers++; m.downstreamUsers += users; }
      const lag = lagOf(r, packages, s.now);
      m.lag += lag.lag;
      m.lagMinutes += lag.lagMinutes;
      m.missedFixes += lag.missedFixes;
      m.backlog += r.pending.length + r.prs.length;
      if (r.incidentAt != null) { m.affected++; m.usersAtRisk += users; }
      if (r.alerts.length) m.exposed++;
      if (r.exposedAt != null) { m.exposureMinutes += s.now - r.exposedAt; m.deployedExposure++; }
      if (r.conflicts.length || r.prs.some(pr => pr.state === "failed")) m.blocked++;
      if (r.alerts.length || r.dependencies.some(d => s.disclosures.some(a => d.name === a.name && packages.get(d.name)?.versions
        .some(v => satisfies(v.version, a.range) && satisfies(v.version, d.range))))) m.potential++;
      for (const edge of r.installed) {
        installedCount++;
        m.depth = Math.max(m.depth, edge.depth);
        if (edge.depth === 1) m.direct++;
        else m.transitive++;
        if (!versions.has(edge.name)) versions.set(edge.name, new Set());
        versions.get(edge.name).add(edge.version);
        const pkg = packages.get(edge.name);
        if (["unsupported", "abandoned"].includes(pkg.status) ||
            pkg.versions.some(v => v.version === edge.version && (v.unsupported || v.abandoned))) {
          m.unsupported++;
          m.replacementCost += 60 * edge.depth;
        }
      }
    }
    for (const set of versions.values()) m.fragmentation += set.size - 1;
    for (const n of owners.values()) m.maintainerConcentration += (n / assignments) ** 2;
    m.unsupportedShare = m.unsupported / Math.max(1, installedCount);
    m.cost = counts.developerMinutes + .1 * counts.ciMinutes;
    m.maintenancePerConsumer = counts.developerMinutes / Math.max(1, m.consumers);
    m.successRate = counts.merged / Math.max(1, counts.opened);
    m.timeToUpgrade = counts.upgradeMinutes / Math.max(1, counts.merged);
    return m;
  }
  return {
    publish, view, metrics, save: () => structuredClone({ ...s, ...(audit && { audit: audit.save() }) }), get now() { return s.now; },
    ...(audit && { investigation: {
      observe: audit.observe, permission: (type, repo, subject, right, actor) => audit.permission(type, repo, subject, right, actor),
      request(name, release, input) {
        const pkg = get(packages, name);
        validateRelease(release);
        return interactions.request(get(repos, pkg.repo), name, structuredClone(release), input);
      },
      report(repo, actor) {
        const r = get(repos, repo);
        const evidence = audit.observe("npc", s.now, actor).findLast(e => e.repo === repo && e.actor === actor &&
          ["detected", "verified"].includes(e.type));
        if (evidence?.type !== "detected" || evidence.id === r.lastReport) return false;
        if (!work(r, 15, "incident-report", { actor, detection: evidence.id, inputs: evidence.inputs }, null)) return false;
        r.lastReport = evidence.id;
        return true;
      },
      verify(repo, actor) {
        const r = get(repos, repo);
        if (!audit.authorized(repo, actor, "verify")) return false;
        return work(r, 30, "verify", { actor }, null);
      },
    } }),
    get version() { return `${s.now}:${s.serial}:${s.queue.length}:${boardVersion}`; },
    evidence: (repo, name) => evidence(get(repos, repo), name),
    cohorts() {
      const rows = new Map();
      for (const r of repos.values()) {
        if (hosts.has(r.name) || r.fidelity !== "aggregate") continue;
        const mode = r.policy.mode ?? "manual";
        if (!rows.has(mode)) rows.set(mode, { mode, repositories: 0, users: 0, open: 0, exposed: 0, affected: 0, effort: 0 });
        const row = rows.get(mode);
        row.repositories++;
        row.users += r.users ?? 0;
        row.open += r.prs.length;
        row.exposed += Number(r.exposedAt != null);
        row.affected += Number(r.incidentAt != null);
        row.effort += r.effort;
      }
      return [...rows.values()];
    },
    topology: () => structuredClone(topology ??= topologyMetrics(s.repositories, s.packages)),
    impact(repo) {
      const r = get(repos, repo), downstream = new Set();
      for (const pkg of publishers.get(repo) ?? []) {
        for (const name of consumers.get(pkg.name) ?? []) {
          if (name !== repo && repos.get(name).installed.some(e => e.name === pkg.name)) downstream.add(name);
        }
      }
      let users = 0, obligations = 0;
      for (const name of downstream) {
        const d = repos.get(name);
        users += hosts.get(name)?.users() ?? d.users ?? 0;
        obligations += d.installed.filter(e => packages.get(e.name).repo === repo).length;
      }
      return { consumers: downstream.size, users, obligations, supportRequests: r.support, effort: r.effort,
        minutesPerConsumer: r.effort / Math.max(1, downstream.size), capacity: r.policy.capacity ?? 240 };
    },
    includes: name => repos.has(name),
    advanceTo: to => advance(to, handle),
    attach(name, host) {
      const r = get(repos, name);
      if (hosts.has(name)) fail(`Duplicate ecosystem world: ${name}`);
      hosts.set(name, host);
      docks(r);
      return {
        finishReview(token, completed, minute) {
          const index = r.residentWork?.findIndex(job => job.token === token) ?? -1;
          if (index < 0) return;
          const [{ type, data, actor, parent, due }] = r.residentWork.splice(index, 1);
          if (!completed) record("unavailable", r.name, actor, { task: type }, parent);
          else schedule(type, Math.max(s.now, minute, due) - s.now, { ...data, repo: r.name }, parent);
        },
        resume() {
          // A graph checkpoint can be mounted with a fresh neighbor board.
          // Reconnect its timed checks, but never assume a missing runner result.
          for (const pr of r.prs.slice()) {
            if (pr.pull && host.hasPull(pr.pull)) continue;
            pr.pull = "";
            if (pr.managed) rebase(r, pr, pr.parent);
            else {
              pr.pull = host.open(pr);
              if (!pr.pull) close(r, pr, "refused", pr.parent);
            }
          }
        },
        tracks: name => r.installed.some(e => e.name === name) || r.dependencies.some(d => d.name === name),
        // Only the root declaration denotes a unique application contract.
        // Transitive installations can legitimately resolve several versions.
        contracts(pr = null) {
          const edges = pr?.edges ?? r.installed;
          const result = new Map();
          for (const { name, version, from } of edges) {
            if (from !== null || pr && !pr.changes.some(c => c.name === name && c.version === version)) continue;
            const v = packages.get(name).versions.find(v => v.version === version);
            result.set(name, { version, capabilities: [...new Set(v.capabilities)], changed: [...new Set(v.changed)] });
          }
          return result;
        },
        ship(tag, actor) {
          for (const pkg of publishers.get(name) ?? []) {
            const v = pkg.releases?.find(v => (v.tag ?? `v${v.version}`) === tag);
            if (v) publish(pkg.name, v, actor);
          }
        },
        canLand: ids => !!batch(r, ids),
        prepare(model) {
          const merged = r.prs.filter(pr => model.byId.get(pr.pull)?.state === "merged");
          if (!merged.length) return;
          return batch(r, merged.map(pr => pr.pull)) ?? fail("Dependency merge requires a current checked lock");
        },
        sync(model, landing) {
          for (const pr of r.prs.slice()) {
            const pull = model.byId.get(pr.pull);
            if (pull) observe(r, pr, pull);
          }
          if (landing) land(r, landing.prs, landing.edges, "merge", null);
        },
        artifact(edges = r.installed, build = undefined) {
          return { edges, image: audit?.capture(r, edges, build), regression: compatibility(running(edges), packages, r, s.seed).length > 0 };
        },
        deployed: (edges, image) => deploy(r, "production", null, edges, image),
        canDeploy: () => !audit || audit.authorized(r.name, "production", "deploy"),
        initial: r.deployed,
        initialImage: audit?.initial(name),
        observed() {
          if (r.runtimeFailure) observeRuntime(r, r.runtimeFailure.id);
        },
      };
    },
    advisory({ name, range, discovery = 0, disclosure = 0 }) {
      get(packages, name);
      validateRange(range);
      if (!Number.isSafeInteger(disclosure) || disclosure < 0 || s.disclosures.length >= 1024)
        fail("Invalid advisory delay or limit");
      schedule("discover", discovery, { name, range, disclosure });
    },
    status(name, status, version = null) {
      const pkg = get(packages, name);
      oneOf(status, ["abandoned", "deprecated", "unsupported", "withdrawn"], "package status");
      if (status === "withdrawn" || version) {
        const v = pkg.versions.find(v => v.version === version) ?? fail("Unknown package version");
        v[status] = true;
      } else pkg.status = status;
      const id = record(status, pkg.repo, "maintainer", { name, version });
      if (status === "withdrawn") invalidate(name, candidate => candidate === version, id);
      notify(name, id);
    },
    capacity(repo, minutes) {
      if (!Number.isSafeInteger(minutes) || minutes < 0 || minutes > 1e7) fail("Invalid maintenance capacity");
      const r = get(repos, repo);
      r.policy.capacity = minutes;
      record("capacity", repo, "maintainer", { minutes });
    },
    registry(name, available) {
      if (typeof available !== "boolean") fail("Invalid registry availability");
      get(registries, name).available = available;
      record("registry", null, "registry", { name, available });
    },
    decide(repo, action, name, actor, replacement = null) {
      const r = get(repos, repo);
      const pkg = get(packages, name);
      oneOf(action, ["upgrade", "defer", "pin", "ignore", "replace", "fork", "test", "report", "contribute",
        "document", "repair", "deploy", "merge"], "dependency decision");
      if (typeof actor !== "string" || !actor.trim() || actor.length > 120) fail("Dependency decision needs an actor");
      if (action === "document" || action === "repair") {
        const version = latest(pkg)?.version;
        if (pkg.repo !== repo || !version) fail("Expected a published package owned by this repository");
        if (action === "document") {
          if (typeof replacement !== "string" || !replacement.trim() || replacement.length > 2000) fail("Expected migration guidance");
          return work(r, 60, "document", { name, version, actor, guidance: replacement }, record(action, repo, actor, { name }));
        }
        const notice = audit?.observe("npc", s.now, actor).findLast(e => e.type === "disclosed" &&
          e.subject === name && satisfies(version, e.range));
        return repair(r, pkg, version, record(action, repo, actor, { name }, null,
          { auditParents: notice ? [notice.id] : [] }), false, actor);
      }
      if (action === "deploy" && hosts.get(repo)?.production()) fail("Use the production deployment workflow");
      if (action === "fork" || action === "replace") {
        packageName(replacement);
        if (!r.dependencies.some(d => d.name === name)) fail("Only direct declarations can be replaced");
        if (action === "replace") get(packages, replacement);
        else {
          if (packages.has(replacement) || packages.size >= 30000) fail("Cannot create fork package");
          const { attestation: _previous, ...base } = get(packages, name).versions.find(v =>
            v.version === r.installed.find(e => !e.from && e.name === name)?.version) ?? fail("No installed release to fork");
          const fork = { name: replacement, repo, versions: [structuredClone(base)], forkOf: name };
          audit?.fork(repo, actor, { name, version: base.version }, { name: replacement, version: base.version, reputation: base.reputation });
          s.packages.push(fork);
          packages.set(replacement, fork);
          if (!publishers.has(repo)) publishers.set(repo, []);
          publishers.get(repo).push(fork);
        }
      } else if (replacement != null) fail("Unexpected replacement");
      const id = record(action, repo, actor, { name });
      if (action === "deploy") return deploy(r, actor, id);
      const pr = proposalFor(r, name);
      if (action === "merge" && pr?.state === "review") return merge(r, pr, actor, id);
      if (action === "report" || action === "contribute") {
        const f = pr?.state === "failed" ? pr.failures.find(f => f.detected) : r.incidentAt != null && r.runtimeFailure?.failure;
        return !!f && report(r, f, id, action === "contribute", actor);
      }
      if (action === "ignore" || action === "defer") {
        if (action === "ignore") r.policy.ignore = [...new Set([...r.policy.ignore ?? [], name])];
        r.pending = r.pending.filter(n => n !== name);
        for (const task of s.queue) if (task.repo === repo && ["manual", "read-release", "attestation"].includes(task.type))
          task.choices = task.choices.filter(c => c.name !== name);
        for (const task of r.residentWork ?? []) if (task.type === "attestation")
          task.data.choices = task.data.choices.filter(c => c.name !== name);
        for (const other of r.prs.slice()) if (other.packages.includes(name)) supersede(r, other, [name], id);
        return;
      }
      if (action === "test") return work(r, 60, "test", { name, actor }, id);
      if (action === "pin") {
        r.dependencies = r.dependencies.map(d => d.name === name ? { ...d, range: r.installed.find(e => !e.from && e.name === name)?.version ?? d.range } : d);
        r.generation++;
        for (const other of r.prs.slice()) {
          if (other.choices.some(c => c.replaces === name)) close(r, other, "superseded", id);
          else if (other.packages.includes(name)) supersede(r, other, [name], id);
          else rebase(r, other, id);
        }
      }
      if (action === "replace" || action === "fork" || action === "upgrade") {
        const target = replacement ? get(packages, replacement).name : name;
        const deps = replacement ? r.dependencies.map(d => d.name === name ? { ...d, name: target, range: "*" } : d) : r.dependencies;
        return !!propose(r, [{ name: target, effort: replacement ? 60 : 5, replaces: replacement ? name : null }], actor, id, deps);
      }
    },
  };
}
