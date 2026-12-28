import { createActionRuntime } from "../action-runtime.js";
import { buildImpact, buildLineage } from "../build-lineage.js";
import { createPortfolio } from "../portfolio.js";
import { createProduction } from "../production.js";
import { collectProvenance } from "../provenance.js";
import { whole } from "../playbooks/manifest.js";
import { fail, oneOf, random } from "../util.js";

const hour = 3600, slot = hour / 4, alarm = 2 * hour;
const orgs = ["north", "south"];
const names = ["atlas", "beacon", "cedar", "delta", "ember", "fjord"];
const product = id => ({ id, quality: 1, debt: 0, size: 1 });
const unique = values => [...new Set(values)];
const modes = ["passive", "selective", "broad", "independent"];

function enterprise(seed) {
  const draw = random(`build:intake:${seed}`);
  const services = names.map((name, i) => {
    const org = orgs[Math.floor(i / 3)];
    return { repo: `${org}/${name}`, org, team: `${org}-${i % 2 ? "web" : "core"}`, actor: `dev-${name}`,
      customers: 50 + Math.floor(draw() * 450), tier: i % 3 === 0 ? "critical" : "standard",
      dependency: `lib-${name}@1`, duration: (2 + Math.floor(draw() * 4)) * slot };
  });
  const work = [];
  for (const { repo, actor } of services) {
    for (let at = 1; at < 12; at++) {
      if (at !== 2 && draw() < .42) continue;
      const repair = at === 2;
      work.push({ id: `${repair ? "patch" : "change"}-${at}-${actor}`, repo, actor, at,
        effort: 1, priority: repair ? 2 : 0 });
    }
  }
  return { services, work };
}

function topology(services, config) {
  const { pools = 1, capacity = 6, verifiers = 0, layout = "partition", ephemeral = false } = config;
  whole(pools, 1, 6, "pools");
  whole(capacity, pools, 24, "capacity");
  whole(verifiers, 0, 6, "verifiers");
  oneOf(layout, ["partition", "tier", "redundant", "adaptive"], "layout");
  const lanes = Array.from({ length: pools }, (_, i) => {
    const group = services.filter((s, j) => layout === "redundant" ||
      (layout === "tier" ? Number(s.tier === "standard") : Math.floor(j * pools / services.length)) === i);
    return { id: `lane-${i}`, repositories: group.map(s => s.repo), enterprise: "harbor",
      capacity: Math.floor(capacity / pools) + Number(i < capacity % pools),
      kind: ephemeral ? "ephemeral" : "persistent", provision: ephemeral ? slot : 0, labels: ["build"] };
  });
  if (layout === "adaptive" && (capacity !== services.length || pools !== 1)) fail("Adaptive isolation requires six shared runners");
  if (layout === "adaptive") for (const s of services)
    lanes.push({ id: `reserve-${s.actor}`, repositories: [s.repo], enterprise: "harbor",
      capacity: 0, kind: "persistent", provision: 0, labels: ["build"] });
  if (verifiers) lanes.push({ id: "witness", repositories: services.map(s => s.repo), enterprise: "harbor",
    capacity: verifiers, kind: "ephemeral", provision: 0, labels: ["verify"] });
  return lanes;
}

// Reconstruct the possible blast radius from observed producer stamps only.
export function suspectBuilds(receipts, pool, until = alarm) {
  const possible = new Set();
  for (const r of receipts) {
    if (r.type !== "build") continue;
    if (r.pool === pool && r.started < until || r.restored.some(c => possible.has(c.producer)) ||
        r.inputs.some(name => possible.has(name))) possible.add(r.name);
  }
  return receipts.filter(r => possible.has(r.name) && r.type === "build");
}

export function sharedBuild(seed, config = {}) {
  const { services, work } = enterprise(seed);
  const { scenario = "incident", policy = "selective", layout = "partition", coverage = 100,
    capacity = 6, pools = 1, verifiers = 0, isolatedCache = false } = config;
  oneOf(policy, [...modes, "manual"], "policy");
  oneOf(scenario, ["incident", "benign", "outage", "independent", "persistent"], "scenario");
  whole(coverage, 0, 100, "coverage");
  const lanes = topology(services, config);
  const draw = random(`build:incident:${seed}`);
  const target = Math.floor(draw() * services.length);
  const suspect = lanes.find(p => p.repositories.includes(services[target].repo));
  const end = (2 + Math.floor(draw() * 6)) * slot;
  const incident = { origin: "fleet", resource: `pool:${suspect.id}`, start: 0, end };
  const first = lanes.slice(0, lanes.indexOf(suspect)).reduce((n, l) => n + l.capacity, 1);
  const resident = `environment:${suspect.id}:${first}`;
  const conditions = scenario === "incident" ? [incident] : scenario === "persistent" ?
    [{ origin: "resident", resource: resident, start: 0 }] : scenario === "independent" ?
      lanes.flatMap(p => Array.from({ length: p.capacity }, () => p.id)).slice(0, 2)
        .map((id, i) => ({ origin: `host-${i}`, resource: `runner:${id}:${i + 1}`, start: 0, end })) : [];
  if (scenario === "outage") Object.assign(suspect, { outages: [{ start: slot, end }] });
  const lineage = buildLineage(conditions);
  const runtime = createActionRuntime({ seed, pools: lanes, fidelity: "detailed", policy: "priority" }, null, { lineage });
  const byRepo = new Map(services.map(s => [s.repo, s]));
  const production = new Map(services.map(s => [s.repo, createProduction({ seed, repository: s.repo,
    roster: [s.actor], config: { baseline: 0 }, initial: product("initial"), journal: false })]));
  const ready = [], recovery = new Map(), delivered = new Set();
  const staff = createPortfolio({ seed, switchCost: 0, organizations: orgs.map(id => {
    const members = services.filter(s => s.org === id).map(s => s.actor);
    return { id, members, owners: members, baseRole: "write", runners: 0 };
  }), actors: services.map(s => ({ id: s.actor })), repositories: services.map(s => ({ id: s.repo, org: s.org })),
  work }, null, { access() {}, event(e) { if (e.type === "complete") ready.push(e); } });
  let now = 0, action, nextArtifact = 0, nextCheck = 0, replaced = false, opened = pools;
  let customerMinutes = 0, outageMinutes = 0, peakBacklog = 0, poolSeconds = 0;
  const receipts = [], promotions = [], current = new Map(), held = new Set(), isolated = new Set();
  const decisions = [], issued = [];
  const keys = s => [`dependencies:${isolatedCache ? s.repo : s.tier}`, `build:${s.repo}`];
  function submit(s, sha, kind, verify = null) {
    const witness = kind === "verify", controlled = kind !== "ordinary";
    const zone = witness ? "independent" : "primary";
    const build = { kind, verify, store: `store:${zone}`, signer: `identity:${zone}`,
      resources: [`action:compile@1:${zone}`, `image:linux@4:${zone}`, `toolchain:2:${zone}`,
        `delegation:${s.team}:${zone}`, `identity:builder:${zone}`], caches: controlled ? [] : keys(s),
      dependencies: [s.dependency] };
    const event = { type: "push", enterprise: "harbor", repository: s.repo, organization: s.org, team: s.team,
      sha, revision: "v1", actor: s.actor, priority: controlled ? 10 : 0, build };
    const run = runtime.submit(event, `reusable:${zone}`, { jobs: [{ id: "compile", runsOn: witness ? "verify" : "build",
      steps: ["build", "upload-artifact"], retries: 1, retryDelay: slot }] }, { durations: { compile: s.duration } });
    issued.push(run);
  }
  for (const s of services) submit(s, `${s.actor}-base`, "ordinary");

  function recordBuilds() {
    for (const a of [...lineage.artifacts.values()].slice(nextArtifact)) {
      nextArtifact++;
      const { at, repo, name, started, sha, kind, runner, pool, environment, restored, inputs, valid, resources } = a;
      const row = { type: "build", id: name, at, repo, name, started, sha, kind, runner, pool, environment,
        restored, inputs, valid, resources, store: a.store, signer: a.signer, team: a.team };
      if (collectProvenance([row], { investigator: { coverage: coverage / 100 } }, seed, "investigator").length)
        receipts.push(row);
      if (kind === "verify") continue;
      if (kind === "rebuild" && verifiers) submit(byRepo.get(repo), sha, "verify", name);
      else promotions.push(a);
    }
    for (const check of lineage.verifications.slice(nextCheck)) {
      nextCheck++;
      receipts.push({ type: "verification", ...check });
      if (check.verified) promotions.push(lineage.artifacts.get(check.name));
    }
  }
  function respond(choice, focus = null) {
    oneOf(choice, modes, "response");
    const signal = receipts.find(r => r.type === "alert");
    if (!signal || action || policy === "passive") fail("No open investigation");
    if (choice === "independent" && !verifiers) fail("Independent rebuild requires verification capacity");
    const evidence = suspectBuilds(receipts, signal.pool);
    const scope = choice === "broad" ? services.map(s => s.repo) : unique(evidence.map(a => a.repo));
    if (focus && (choice === "broad" || !scope.includes(focus))) fail("No observed path to this repository");
    action = choice;
    if (choice === "passive") return;
    for (const repo of focus ? [focus] : scope) {
      const s = byRepo.get(repo), ticket = `recover-${s.actor}`;
      const prior = evidence.findLast(r => r.repo === repo) ?? receipts.findLast(r => r.repo === repo && r.type === "build");
      const sha = prior?.sha ?? `${s.actor}-base`;
      staff.command({ kind: "work", org: s.org, by: s.actor, id: ticket,
        patch: { repo, actor: s.actor, at: staff.time, priority: 10, effort: 1 } });
      recovery.set(ticket, sha);
      held.add(repo);
      production.get(repo).hold(true);
      decisions.push({ at: now, repo, sha, choice });
      for (const key of keys(s)) lineage.invalidate(now, key);
    }
    if (scope.length && (choice === "broad" || layout === "adaptive")) {
      for (const p of lanes.slice(0, pools)) {
        if (choice !== "broad" && p.id !== signal.pool) continue;
        runtime.setOnline(p.id, false);
        isolated.add(p.id);
      }
    }
  }
  function replace() {
    for (const id of isolated) {
      const lane = lanes.find(p => p.id === id);
      runtime.resize(id, 0);
      if (layout === "adaptive") {
        for (const s of services) runtime.resize(`reserve-${s.actor}`, 1);
        opened = services.length;
      } else {
        runtime.setOnline(id, true);
        runtime.resize(id, lane.capacity);
      }
    }
    replaced = true;
    receipts.push({ type: "replacement", at: now, pools: [...isolated] });
  }

  function promote() {
    let slots = 2;
    for (const [repo, host] of production) {
      const offline = held.has(repo) && action !== "selective";
      const live = current.get(repo);
      if (offline) outageMinutes += 15 * byRepo.get(repo).customers;
      else if (live?.origins.length) customerMinutes += 15 * byRepo.get(repo).customers;
      const index = promotions.findIndex(a => a.repo === repo && a.valid && (!held.has(repo) || a.kind === "rebuild"));
      if (index !== -1 && slots) {
        const [a] = promotions.splice(index, 1);
        if (a.kind === "rebuild") host.hold(false);
        if (!host.request(product(a.name))) fail("Production refused artifact");
        slots--;
      }
      host.step();
      const name = host.snapshot(false).version.id;
      if (name === "initial" || name === live?.name) continue;
      const deployed = lineage.deploy(now, name, repo, ["pipeline:stable", "identity:release", "deployment:harbor"]);
      current.set(repo, deployed);
      receipts.push({ type: "deployment", at: now, repo, name, resources: deployed.resources });
      const a = lineage.artifacts.get(name);
      delivered.add(a.sha);
      if (a.kind === "rebuild") {
        held.delete(repo);
        // A released hold must not promote an older queued copy of the incident.
        for (let i = promotions.length - 1; i >= 0; i--)
          if (promotions[i].repo === repo && promotions[i].started < a.started) promotions.splice(i, 1);
      }
    }
  }
  function advance() {
    if (now >= 14 * hour) fail("Study horizon reached");
    if (now === hour) for (const s of services) submit(s, `${s.actor}-base`, "ordinary");
    for (let i = 0; i < 4; i++) {
      if (!replaced && isolated.size && now >= decisions[0].at + hour) replace();
      poolSeconds += opened * slot;
      now += slot;
      runtime.advance(now);
      recordBuilds();
      promote();
      peakBacklog = Math.max(peakBacklog, held.size);
    }
    staff.step();
    for (const e of ready.splice(0)) submit(byRepo.get(e.repo), recovery.get(e.work) ?? e.work,
      recovery.has(e.work) ? "rebuild" : "ordinary");
    // The same noisy detector warning is issued on benign and outage twins.
    if (now === alarm) {
      receipts.push({ type: "alert", at: now, pool: suspect.id });
      if (!["manual", "passive"].includes(policy)) respond(policy);
    }
  }
  function measure() {
    const rows = [...lineage.artifacts.values()];
    const bad = rows.filter(a => a.origins.length);
    const impact = buildImpact(lineage, now);
    const verified = new Set(impact.verified.map(v => v.name));
    const recovered = impact.services.map(repo => lineage.deployments.find(d => d.repo === repo &&
      verified.has(d.name) && !d.origins.length && d.at > lineage.deployments.findLast(r => r.repo === repo && r.origins.length).at));
    const attempts = issued.flatMap(r => r.jobs).filter(j => j.startedAt != null);
    const loads = new Map();
    for (const j of attempts) loads.set(j.pool, (loads.get(j.pool) ?? 0) + 1);
    const unnecessary = decisions.filter(d => !bad.some(a => a.repo === d.repo && a.at <= d.at));
    const patch = work.filter(w => w.id.startsWith("patch") && w.at * hour < now);
    const delayed = patch.filter(w => !delivered.has(w.id));
    const poolCost = (poolSeconds + (capacity + verifiers) * now) / hour;
    const possible = suspectBuilds(receipts, suspect.id);
    const failures = new Set(bad.flatMap(a => a.origins));
    const common = [...failures].filter(origin => unique(bad.filter(a => a.origins.includes(origin)).map(a => a.repo)).length > 1);
    return { repositories: unique(bad.map(a => a.repo)).length, organizations: unique(bad.map(a => a.org)).length,
      services: impact.services.length, exposed: impact.remaining.length, commonCauses: common.length,
      concentration: [...loads.values()].reduce((n, k) => n + (k / attempts.length) ** 2, 0),
      customerMinutes, outageMinutes, quarantines: decisions.length, unnecessaryQuarantines: unnecessary.length,
      unnecessaryRebuilds: unnecessary.filter(d => rows.some(a => a.kind === "rebuild" && a.repo === d.repo)).length,
      backlog: held.size, peakBacklog,
      amplification: issued.filter(r => r.event.build.kind !== "ordinary").flatMap(r => r.jobs)
        .filter(j => j.startedAt != null).length / Math.max(1, bad.length),
      recoveryMinutes: recovered.length && recovered.every(Boolean) ?
        (Math.max(...recovered.map(d => d.at)) - lineage.deployments.find(d => d.origins.length).at) / 60 : -1,
      unresolved: recovered.filter(d => !d).length, verified: verified.size,
      utilization: runtime.service / (now * (capacity + verifiers) || 1),
      queueMinutes: issued.reduce((n, r) => n + r.jobs.reduce((m, j) => m +
        (j.startedAt == null ? 0 : j.startedAt - j.eligibleAt), 0), 0) / 60,
      queued: issued.filter(r => !r.conclusion).length, failed: lineage.attempts.filter(j => j.conclusion === "failure").length,
      patchesPending: delayed.length, patchMinutes: patch.reduce((n, w) => n +
        ((lineage.deployments.find(d => lineage.artifacts.get(d.name).sha === w.id)?.at ?? now) - w.at * hour) / 60, 0),
      ordinary: work.filter(w => !w.id.startsWith("patch") && delivered.has(w.id)).length,
      developerHours: staff.humanLabor().spent, infrastructureDollars: poolCost,
      totalDollars: poolCost + staff.humanLabor().spent * 50 + receipts.length * .02,
      recall: bad.length ? possible.filter(a => bad.includes(lineage.artifacts.get(a.name))).length / bad.length : -1,
      cacheHits: rows.reduce((n, a) => n + a.restored.length, 0) };
  }
  return { advance, respond, measures: measure, lineage,
    view(at = now) {
      whole(at, 0, now, "cutoff");
      const visible = receipts.filter(r => r.at <= at);
      const signal = visible.find(r => r.type === "alert");
      return structuredClone({ at, services, receipts: visible, decisions: decisions.filter(d => d.at <= at),
        possible: signal ? suspectBuilds(visible, signal.pool).map(a => a.name) : [] });
    } };
}

// Keep the player boundary separate from the research API. The reserve witness
// accepts no ordinary jobs, so adding it cannot change pre-decision execution.
export function sharedDesk(seed, config, steps) {
  whole(steps, 1, 14, "hours");
  const cutoff = Math.min(2, steps);
  function replay(policy, focus = null) {
    const verifiers = policy === "independent" ? Math.max(1, config.verifiers ?? 0) : config.verifiers;
    const trial = sharedBuild(seed, { ...config, verifiers, policy: "manual" });
    for (let i = 0; i < cutoff; i++) trial.advance();
    if (policy && steps >= 2) trial.respond(policy, focus);
    return trial;
  }
  let trial = replay(null), committed = false;
  return {
    view: at => trial.view(at),
    commit(choice, focus = null) {
      if (committed || steps <= 2) fail("No open investigation");
      oneOf(choice, modes, "response");
      trial = replay(choice, focus);
      committed = true;
      for (let i = cutoff; i < steps; i++) trial.advance();
    },
    reveal(at, resource) {
      if (!committed) fail("Commit a response before revealing ground truth");
      whole(at, 0, steps * hour, "cutoff");
      return buildImpact(trial.lineage, at, resource);
    },
    compare() {
      if (!committed) fail("Commit a response before comparing outcomes");
      return modes.map(choice => {
        const run = replay(choice);
        for (let i = cutoff; i < steps; i++) run.advance();
        return { choice, ...run.measures() };
      }).concat({ choice: "Your response", ...trial.measures() });
    },
  };
}
