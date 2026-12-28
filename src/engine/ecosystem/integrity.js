import { fail, oneOf, random } from "../util.js";
import { fields, whole } from "../playbooks/manifest.js";
import { ratio } from "../experiment-statistics.js";
import { createProvenance, authorityAt, observeProvenance, observationSettings } from "../provenance.js";
import { satisfies, validateVersion } from "./resolver.js";

const key = ({ name, version }) => `${name}@${version}`;
const distinct = values => [...new Set(values)];
const rights = ["publish", "deploy", "verify"];

export function provenanceSettings(options) {
  fields(options, ["observe", "enforceAuthority"], "provenance");
  observationSettings(options.observe ?? {});
  if ("enforceAuthority" in options && typeof options.enforceAuthority !== "boolean")
    fail("Invalid authority policy");
}

// Faults are private experiment inputs, never release metadata or NPC settings.
// Only actual material edges carry a failure. A decision, review, advisory or
// previous deployment may explain an action without contaminating its output.
function integrity(rows, faults, seed) {
  const origins = new Set(faults.map(f => `${f.stage}:${key(f)}`));
  const affected = new Set(), compromised = new Set();
  for (const row of rows) {
    if (!origins.has(`${row.type}:${row.subject}`) && !row.materials.some(p => affected.has(p))) continue;
    affected.add(row.id);
    if (row.type === "deployed" && random(`${seed}:susceptibility:${row.repo}`)() < row.susceptibility)
      compromised.add(row.id);
  }
  return { affected, compromised };
}

export function instrumentEcosystem(state, saved, faults, users) {
  const { provenance: options, seed } = state;
  provenanceSettings(options);
  const log = createProvenance(saved?.events), references = new Map(), artifacts = new Map(), locks = new Map();
  const services = new Map(), initial = new Map(), grants = new Map();
  const repositories = new Set(state.repositories.map(r => r.name));
  if (saved && (!Array.isArray(saved.events) || !Array.isArray(saved.faults))) fail("Invalid integrity checkpoint");
  const inputs = structuredClone(saved?.faults ?? faults);
  if (!Array.isArray(inputs) || inputs.length > 256) fail("Invalid synthetic integrity inputs");
  for (const f of inputs) {
    fields(f, ["name", "version", "stage", "impersonation"], "integrity input");
    if ("impersonation" in f && typeof f.impersonation !== "boolean") fail("Invalid identity input");
    if (!state.packages.some(p => p.name === f.name)) fail("Unknown integrity input");
    validateVersion(f.version);
    oneOf(f.stage, ["source", "build", "artifact"], "integrity stage");
  }
  function index(row) {
    if (row.right && ["granted", "delegated", "revoked"].includes(row.type)) {
      if (!grants.has(row.repo)) grants.set(row.repo, []);
      grants.get(row.repo).push(row);
    }
    if (row.sequence) references.set(row.sequence, row.id);
    if (row.type === "available") artifacts.set(row.subject, row.id);
    if (row.type === "installed") locks.set(row.repo, row.id);
    if (row.type === "deployed") {
      services.set(row.repo, row.id);
      if (row.initial) initial.set(row.repo, row.materials[0]);
    }
  }
  for (const row of log.events()) {
    if (row.at > state.now) fail("Future ecosystem provenance");
    index(row);
  }
  const add = (type, repo, actor, data = {}) => log.append({
    at: state.now, type, repo, org: repo?.split("/")[0], actor, ...data,
  });
  const authority = (actor, repo, right) => authorityAt(grants.get(repo) ?? [], actor, repo, right, state.now);
  function permission(type, repo, subject, right, actor, causes = []) {
    oneOf(type, ["granted", "delegated", "revoked"], "permission change");
    oneOf(right, rights, "ecosystem permission");
    if (!repositories.has(repo) || !subject || !actor) fail("Invalid permission change");
    if (type !== "delegated" && actor !== "organization") fail("Only the organization may change direct grants");
    const chain = type === "delegated" ? authority(actor, repo, right).chain :
      type === "revoked" ? authority(subject, repo, right).chain : [];
    if (type === "delegated" && (!chain.length || actor === subject)) fail("Invalid delegation");
    const parents = [...chain, ...causes];
    const id = add(type, repo, actor, { subject, right, parents, witnesses: [subject] });
    index({ id, type, at: state.now, repo, actor, subject, right, parents });
    return id;
  }
  function authorized(repo, actor, right) {
    if (!options.enforceAuthority || authority(actor, repo, right).allowed) return true;
    add("denied", repo, actor, { right, reason: "No effective grant" });
    return false;
  }
  function publication(repo, actor, subject, parents, materials = []) {
    const source = add("source", repo, actor, { subject, parents, materials });
    const build = add("build", repo, "release workflow", { subject, materials: [source] });
    return add("artifact", repo, "release workflow", { subject, materials: [build] });
  }
  const artifact = edge => artifacts.get(key(edge)) ?? fail(`Missing package provenance: ${key(edge)}`);
  function capture(r, edges, subject = r.name) {
    const runtime = edges.filter(e => e.runtime);
    const build = add("service-build", r.name, "build workflow", {
      subject, parents: locks.has(r.name) && (edges === r.installed || edges === r.deployed) ? [locks.get(r.name)] : [],
      materials: distinct(runtime.map(artifact)),
      inputs: runtime.map(e => ({ name: e.name, version: e.version, depth: e.depth, from: e.from })),
    });
    return add("image", r.name, "build workflow", { subject, materials: [build] });
  }
  function activate(r, actor, image, parents, first = false, sequence = null) {
    const count = users(r);
    const id = add("deployed", r.name, actor, { subject: r.name, materials: [image], parents,
      susceptibility: r.susceptibility ?? 1, users: count, initial: first, sequence, witnesses: r.maintainers ?? [] });
    services.set(r.name, id);
    if (first) initial.set(r.name, image);
    if (count) add("consumed", r.name, "service", { subject: `${r.name}:customers`, users: count, materials: [id] });
    return id;
  }
  if (!saved) {
    for (const r of state.repositories) {
      add("repository", r.name, null, { subject: r.name });
      for (const actor of r.maintainers ?? []) {
        add("identity", r.name, actor, { subject: actor });
        for (const right of rights) permission("granted", r.name, actor, right, "organization");
      }
      if (r.policy.autoDeploy && r.maintainers?.length)
        permission("delegated", r.name, "deployment workflow", "deploy", r.maintainers[0]);
    }
    for (const pkg of state.packages) for (const version of pkg.versions) {
      const subject = `${pkg.name}@${version.version}`;
      const output = publication(pkg.repo, "initial publisher", subject, []);
      artifacts.set(subject, add("available", pkg.repo, "registry", { subject, public: true, materials: [output],
        attestation: version.attestation, reputation: version.reputation }));
    }
    for (const r of state.repositories) if (r.deployedInitially !== false)
      activate(r, "initial deployment", capture(r, r.deployed), [], true);
  }
  function record(event, context) {
    const { type, repo, actor, parent, name, version, pr, range, reason } = event;
    const subject = name && version ? key(event) : name ?? (pr ? `PR ${pr}` : repo);
    const parents = [parent, ...context?.parents ?? []].map(p => references.get(p)).filter(Boolean);
    parents.push(...context?.auditParents ?? []);
    const r = context?.repository;
    let id;
    if (type === "published") {
      const output = publication(repo, actor, subject, [...parents, ...authority(actor, repo, "publish").chain]);
      id = add(type, repo, actor, { subject, materials: [output], sequence: event.id, attestation: event.attestation });
    } else if (type === "deployed") {
      id = activate(r, actor, context.image ?? capture(r, r.deployed), [...parents, ...authority(actor, repo, "deploy").chain], false, event.id);
    } else {
      if (type === "installed" || type === "opened") parents.push(...event.changes.map(artifact));
      id = add(type, repo, actor, { subject, range, reason, sequence: event.id,
        attestation: event.attestation, reputation: event.reputation, decision: event.decision, minutes: event.minutes, channel: event.channel,
        ...(type === "opened" && { control: r.policy.verifyArtifacts ? "Attestation required" : "Attestation optional" }),
        ...(type === "installed" && { inputs: r.installed.filter(e => e.runtime).map(key) }),
        public: ["available", "disclosed", "withdrawn", "deprecated"].includes(type),
        witnesses: r?.maintainers ?? [], ...(type === "available" ? { materials: parents } : { parents }) });
      if (type === "installed") locks.set(repo, id);
      if (type === "available") artifacts.set(subject, id);
    }
    references.set(event.id, id);
    return id;
  }
  function verify(repo, actor) {
    const id = services.get(repo);
    if (!id || !authorized(repo, actor, "verify")) return;
    const { affected } = integrity(log.events(), inputs, seed);
    const r = state.repositories.find(r => r.name === repo);
    add(affected.has(id) ? "detected" : "verified", repo, actor,
      { subject: repo, parents: [id, ...authority(actor, repo, "verify").chain],
        inputs: r.deployed.map(({ name, version }) => ({ name, version })) });
  }
  function observe(audience = "investigator", at = state.now, actor = null) {
    if (at > state.now) fail("Cannot observe the future");
    return observeProvenance(log.events(), options.observe ?? {}, seed, audience, at, actor);
  }
  // Only a completed inspection can sample these signals. An apparently valid
  // publication record is not evidence that the underlying contribution is safe.
  function inspect(subject, reviewer, literacy) {
    const input = inputs.find(f => key(f) === subject && f.stage === "source");
    const draw = random(JSON.stringify([seed, subject, reviewer, "inspection"]));
    return { mismatch: draw() < (input?.impersonation ? .95 * literacy : .025),
      anomaly: draw() < (input ? .8 * literacy : .04) };
  }
  return { record, capture, authorized, verify, permission, observe, add, authority, inspect,
    initial: repo => initial.get(repo),
    fork(repo, actor, from, to) {
      const output = publication(repo, actor, key(to), [], [artifact(from)]);
      artifacts.set(key(to), add("available", repo, actor, { subject: key(to), materials: [output], public: true,
        reputation: to.reputation }));
    },
    save: () => ({ faults: inputs, events: log.events() }),
  };
}

function matches(row, disclosure) {
  const separator = row.subject.lastIndexOf("@");
  return row.subject.slice(0, separator) === disclosure.subject &&
    satisfies(row.subject.slice(separator + 1), disclosure.range);
}

// This reconstruction is deliberately blind. A broad disclosure can implicate
// clean releases; a missing material link breaks the chain, not just its label.
export function reconstruct(rows) {
  const disclosures = rows.filter(e => e.type === "disclosed");
  const suspected = new Map(), edges = new Set(), roots = [], deployments = [];
  for (const row of rows) {
    if (row.type === "available") {
      const notice = disclosures.find(d => matches(row, d));
      if (notice) {
        suspected.set(row.id, Math.max(notice.observedAt, row.observedAt));
        roots.push(row);
      }
    }
    for (const id of row.materials) if (suspected.has(id)) {
      edges.add(`${id}:${row.id}`);
      const at = Math.max(suspected.get(id), row.observedAt);
      suspected.set(row.id, Math.min(at, suspected.get(row.id) ?? Infinity));
    }
    if (row.type === "deployed" && suspected.has(row.id)) deployments.push(row);
  }
  return { roots, deployments, edges, suspected };
}

// Grading is a separate, offline operation on a private checkpoint. No live
// policy, town event, dashboard or investigator callback receives this result.
export function integrityReport(save, at = save.now) {
  whole(at, 0, save.now, "incident cutoff");
  const rows = save.audit.events.filter(e => e.at <= at);
  const { affected, compromised } = integrity(rows, save.audit.faults, save.seed);
  const seen = observeProvenance(rows, save.provenance.observe ?? {}, save.seed, "investigator", at);
  const observed = reconstruct(seen), evidence = new Set(seen.map(e => e.id));
  const notices = rows.filter(e => e.type === "disclosed"), roots = new Map(), edges = new Set();
  const noticesAt = new Map(), states = new Map(), deployments = [], episodes = [];
  const metrics = { exposureMinutes: 0, preDisclosureMinutes: 0, dwellMinutes: 0, customerMinutes: 0, depth: 0,
    residual: 0, verified: 0, contained: 0 };
  for (const row of rows) {
    if (affected.has(row.id)) {
      if (row.type === "available") {
        roots.set(row.subject, row);
        noticesAt.set(row.id, notices.find(d => matches(row, d))?.at ?? Infinity);
      }
      for (const parent of row.materials) if (noticesAt.has(parent)) {
        edges.add(`${parent}:${row.id}`);
        noticesAt.set(row.id, Math.min(noticesAt.get(row.id) ?? Infinity, noticesAt.get(parent)));
      }
      if (row.type === "service-build") for (const input of row.inputs)
        if (roots.has(key(input))) metrics.depth = Math.max(metrics.depth, input.depth);
    }
    if (!row.repo) continue;
    if (!states.has(row.repo)) states.set(row.repo, { repo: row.repo, exposed: false, compromised: false,
      detected: false, contained: false, remediated: false, verified: false });
    const state = states.get(row.repo);
    if (row.type === "held") { state.contained = true; metrics.contained++; }
    if (row.type === "installed") state.remediated = !!state.everExposed && !row.inputs.some(k => roots.has(k));
    if (row.type === "deployed") {
      if (state.active) state.active.end = row.at;
      state.active = null;
      state.verified = false;
      state.susceptible = random(`${save.seed}:susceptibility:${row.repo}`)() < row.susceptibility;
      state.compromised = compromised.has(row.id);
      state.exposed = affected.has(row.id);
      if (state.exposed) {
        deployments.push(row);
        state.everExposed = true;
        state.active = { repo: row.repo, deployment: row.id, start: row.at, end: at, users: row.users,
          compromised: state.compromised, detectedAt: null };
        episodes.push(state.active);
      }
    }
    if (row.type === "detected" && state.active) {
      state.detected = true;
      state.active.detectedAt ??= row.at;
    }
    if (row.type === "verified" && !state.exposed && state.everExposed) state.verified = true;
  }
  for (const e of episodes) {
    const duration = e.end - e.start;
    metrics.exposureMinutes += duration;
    metrics.preDisclosureMinutes += Math.max(0, Math.min(e.end, noticesAt.get(e.deployment)) - e.start);
    if (!e.compromised) continue;
    metrics.customerMinutes += duration * e.users;
    metrics.dwellMinutes += (e.detectedAt ?? e.end) - e.start;
  }
  for (const state of states.values()) {
    if (state.compromised) metrics.residual++;
    if (state.verified) metrics.verified++;
  }
  const correct = [...observed.edges].filter(edge => edges.has(edge)).length;
  const first = deployments.length && Math.min(...deployments.map(e => e.at));
  const reconstructed = deployments.length && deployments.every(e => observed.suspected.has(e.id));
  return { states: [...states.values()], episodes, affected: [...affected], observed,
    metrics: { ...metrics, breadth: new Set(deployments.map(e => e.repo)).size,
      observedBreadth: new Set(observed.deployments.map(e => e.repo)).size,
      duration: episodes.length ? Math.max(...episodes.map(e => e.end)) - first : 0,
      precision: ratio(correct, observed.edges.size), recall: ratio(correct, edges.size),
      attribution: ratio(observed.roots.filter(e => e.actor && roots.get(e.subject)?.actor === e.actor).length, roots.size),
      completeness: ratio([...affected].filter(id => evidence.has(id)).length, affected.size),
      reconstructionMinutes: reconstructed ? Math.max(...deployments.map(e => observed.suspected.get(e.id))) - first : null,
    } };
}
