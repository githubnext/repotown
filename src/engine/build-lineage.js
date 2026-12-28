import { createProvenance } from "./provenance.js";
import { fail } from "./util.js";

const union = rows => [...new Set(rows.flatMap(row => row.origins))];

// Resources are versioned names, not a closed enum. A model provider, MCP
// service or agent environment can issue the same consumption receipts.
export function buildLineage(conditions = []) {
  const log = createProvenance(), leases = new Map(), cache = new Map(), epochs = new Map();
  const artifacts = new Map(), deployments = [], attempts = [], verifications = [];
  const faults = structuredClone(conditions);
  for (const f of faults) {
    if (!f.origin || !f.resource || !Number.isSafeInteger(f.start) || f.start < 0 ||
        f.end != null && (!Number.isSafeInteger(f.end) || f.end <= f.start)) fail("Invalid integrity interval");
  }
  function consume(at, resource, inputs = []) {
    const active = faults.filter(f => f.resource === resource && f.start <= at && at < (f.end ?? Infinity));
    const origins = [...new Set([...union(inputs), ...active.map(f => f.origin)])];
    const id = log.append({ at, type: "consumed", subject: resource, origins, materials: inputs.map(i => i.id) });
    return { id, resource, origins };
  }
  function invalidate(at, key) {
    cache.delete(key);
    epochs.set(key, (epochs.get(key) ?? 0) + 1);
    log.append({ at, type: "invalidated", subject: key });
  }
  function start(run, job, pool, at) {
    const { repository: repo, organization: org, team, sha, build } = run.event;
    if (!build) return;
    const prior = leases.get(job.key);
    const environment = `environment:${job.runner}`;
    const resources = [`pool:${pool.id}`, `runner:${job.runner}`, environment,
      `workflow:${run.workflow}@${run.revision}`, ...build.resources];
    const execution = resources.map(key => consume(at, key));
    const source = consume(at, `source:${repo}@${sha}`);
    const inputs = [source, ...execution, ...(build.dependencies ?? []).map(key => consume(at, key))], restored = [];
    const writes = [];
    for (const key of build.caches ?? []) {
      const entry = cache.get(key);
      if (entry) {
        inputs.push(consume(at, key, [entry]));
        restored.push({ key, producer: entry.producer });
      } else writes.push({ key, epoch: epochs.get(key) ?? 0 });
    }
    for (const name of build.inputs ?? []) {
      const artifact = artifacts.get(name) ?? fail(`Missing material: ${name}`);
      inputs.push(consume(at, build.store, [artifact]));
    }
    if (prior) inputs.push(prior);
    const info = { repo, org, team, sha, run: run.id, job: job.key, previous: job.previous ?? run.parent,
      kind: build.kind, pool: pool.id, runner: job.runner, environment, ephemeral: pool.kind === "ephemeral", resources, restored,
      inputs: build.inputs ?? [], started: at, wait: at - run.createdAt,
      sourceIntegrity: !source.origins.length, executionIntegrity: !union(execution).length, origins: union(inputs) };
    const id = log.append({ at, type: "execution", subject: job.key, ...info, materials: inputs.map(i => i.id) });
    leases.set(job.key, { ...info, id, writes });
  }
  function finish(run, job, at) {
    const lease = leases.get(job.key);
    if (!lease) return;
    leases.delete(job.key);
    const { writes, ...info } = lease;
    log.append({ at, type: "completed", subject: job.key, conclusion: job.conclusion, parents: [info.id] });
    attempts.push({ ...info, at, conclusion: job.conclusion });
    if (job.conclusion !== "success") return;
    const { build } = run.event;
    const name = `artifact:${job.key}`;
    const stored = consume(at, build.store, [info]);
    const origins = stored.origins;
    const id = log.append({ at, type: "artifact", subject: name, repo: info.repo, origins, materials: [stored.id] });
    const signer = consume(at, build.signer);
    const valid = !signer.origins.length;
    const attestation = log.append({ at, type: "attestation", subject: name, valid, parents: [id, signer.id] });
    const artifact = { ...info, name, id, at, origins, attestation, valid, store: build.store, signer: build.signer,
      // Synthetic reproducibility result. A matching output alone cannot establish independence.
      output: JSON.stringify([info.repo, info.sha, origins]) };
    artifacts.set(name, artifact);
    for (const { key, epoch } of writes) {
      // Invalidation also fences late writes from jobs that started before the purge.
      if (cache.has(key) || (epochs.get(key) ?? 0) !== epoch) continue;
      cache.set(key, { ...consume(at, key, [info]), producer: name });
    }
    if (build.verify) {
      const other = artifacts.get(build.verify) ?? fail("Missing verification subject");
      const independent = other.pool !== info.pool && other.store !== build.store && other.signer !== build.signer &&
        !other.resources.some(key => info.resources.includes(key)) &&
        ![other, artifact].some(a => a.restored.length || a.inputs.length);
      const match = other.output === artifact.output;
      const verified = independent && match && other.valid && valid;
      log.append({ at, type: "verification", subject: other.name, parents: [other.attestation, attestation], independent, match });
      verifications.push({ at, name: other.name, witness: name, independent, match, verified });
    }
  }
  function deploy(at, name, service, resources) {
    const artifact = artifacts.get(name) ?? fail("Unknown deployment artifact");
    const path = [artifact.store, ...resources].map(key => consume(at, key));
    const origins = union([artifact, ...path]);
    const promotion = log.append({ at, type: "promoted", subject: name, repo: artifact.repo, origins,
      materials: [artifact.id, ...path.map(r => r.id)], parents: [artifact.attestation] });
    const id = log.append({ at, type: "deployed", subject: service, repo: artifact.repo, origins, materials: [promotion] });
    const row = { id, at, name, service, repo: artifact.repo, origins, resources };
    deployments.push(row);
    return row;
  }
  return { start, finish, invalidate, deploy, artifacts, attempts, deployments, verifications, events: log.events };
}

// Temporal grader. Never infer a material edge from sharing an environment.
export function buildImpact(history, at, resource = null) {
  const builds = [...history.artifacts.values()].filter(a => a.at <= at);
  const deployments = history.deployments.filter(d => d.at <= at);
  const current = new Map(deployments.map(d => [d.service, d]));
  const exposed = row => row.origins.length > 0;
  const groups = new Map();
  for (const row of builds) for (const origin of row.origins) {
    if (!groups.has(origin)) groups.set(origin, []);
    groups.get(origin).push(row.name);
  }
  const verified = history.verifications.filter(v => v.at <= at && v.verified &&
    !exposed(history.artifacts.get(v.name)) && !exposed(history.artifacts.get(v.witness)));
  const recovered = builds.filter(a => verified.some(v => v.name === a.name));
  return {
    colocated: builds.filter(a => a.resources.includes(resource)).map(a => a.name),
    confirmed: builds.filter(exposed).map(a => a.name),
    services: [...new Set(deployments.filter(exposed).map(d => d.service))],
    remaining: [...current.values()].filter(exposed),
    rebuild: builds.filter(a => exposed(a) && !recovered.some(r => r.repo === a.repo && r.sha === a.sha && r.at > a.at))
      .map(a => a.name),
    verified, common: Object.fromEntries([...groups].filter(([, names]) => names.length > 1)),
  };
}
