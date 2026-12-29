import { createHmac } from "node:crypto";
import { canonical } from "../../src/engine/util.js";
import { inventoryBatch } from "../../src/engine/cao.js";
import { estimateWeightedCount } from "../../src/engine/latent-estimation.js";
import { group, mean, quantile, sum } from "../policy/statistics.mjs";
import { asOf, hour, ingest } from "./receipts.mjs";
import { digest } from "./enterprise-validation.mjs";

export const upstream = "e19a77b04c6f7e961065594065085a05e27f87f9";
export const funnel = ["inventory", "eligible", "considered", "selected", "dispatched", "executed",
  "proposed", "accepted", "sustained"];
const flags = [...funnel, "deferred", "admitted", "success", "noop", "rejected", "rework", "recurrent",
  "incident", "override", "remediated", "regressed", "abandoned"];
const measures = ["credits", "tokens", "runtime", "queueHours", "reviewHours", "reviewDelay", "mergeDelay",
  "maintenanceHours", "rank", "propensity", "expectedAdoption"];
const identifier = v => {
  if (!(typeof v === "string" && v.trim() || Number.isSafeInteger(v))) throw Error("Missing identity");
  return String(v);
};
const integer = (v, max = 1e9, min = 0) => {
  if (!Number.isSafeInteger(v) || v < min || v > max) throw Error("Invalid control limit");
  return v;
};
const enabled = v => {
  if (v != null && typeof v !== "boolean") throw Error("Expected boolean switch");
  return v !== false;
};
const mode = v => {
  if (!["review", "live"].includes(v)) throw Error("Unknown safe-output mode");
  return v;
};
const known = (obj, names) => {
  if (!obj || typeof obj !== "object" || Array.isArray(obj) || Object.keys(obj).some(k => !names.includes(k)))
    throw Error("Unsupported policy field; supply a resolved campaign policy v1");
};
const clock = (r, batch) => ({ at: hour(r.at), observedAt: hour(r.observedAt ?? batch.observedAt),
  ingestedAt: hour(batch.ingestedAt), retracted: r.retracted === true });

// Same HMAC namespace as receipts.ingest. A study key belongs to one
// enterprise. Never persist GitHub names, original IDs or arbitrary payloads.
export function twinKeys(secret) {
  if (typeof secret !== "string" || secret.length < 16) throw Error("Supply a private study key");
  const key = (...parts) => createHmac("sha256", secret).update(canonical(parts)).digest("hex").slice(0, 32);
  const repo = name => key("github", identifier(name).toLowerCase());
  const owner = name => key("github", "organization", identifier(name).toLowerCase());
  const tag = (kind, v) => `t${key(kind, identifier(v))}`;
  return { key, repo, owner, tag };
}

export function control(document, environment, secret, prior = null) {
  const { repo, owner, tag } = twinKeys(secret);
  known(document, ["$schema", "version", "gh-aw-version", "control-plane"]);
  if (document.version !== 1 || !/^v\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(document["gh-aw-version"]))
    throw Error("Unsupported CAO schema or workflow revision");
  const cp = document["control-plane"];
  known(cp, ["scope", "campaigns", "inventory", "defaults", "activity", "web", "publishing", "marketplace"]);
  const defaults = ["mode", "max-repositories", "rollout-percent", "monthly-ai-credit-budget"];
  known(cp.defaults ?? {}, defaults);
  known(cp.scope ?? {}, ["allowed-owners", "allowed-repositories"]);
  const scope = cp.scope ?? {};
  if (prior && document["gh-aw-version"] !== prior.compiler) throw Error("New compiler requires an execution manifest");
  const controlOwner = prior?.controlOwner ?? owner(identifier(environment.control).split("/")[0]);
  const owners = scope["allowed-owners"]?.map(owner) ?? [controlOwner];
  const repositories = (scope["allowed-repositories"] ?? []).map(repo);
  const settings = cp.inventory ?? {};
  known(settings, ["max-scan-repositories", "cell-count", "cell-index", "batch-size", "batch-index"]);
  for (const v of Object.values(settings)) integer(v);
  const declared = {}, campaigns = [];
  for (const [name, c] of Object.entries(cp.campaigns ?? {})) {
    known(c, [...defaults, "icon", "enabled", "targets", "workers"]);
    const id = tag("campaign", name), existing = prior?.campaigns.find(c => c.id === id);
    const manifest = environment?.campaigns?.[name];
    if (!manifest && !existing) throw Error("Missing campaign revision");
    const workerPolicies = {}, workers = {}, targets = {};
    for (const [target, entry] of Object.entries(c.targets ?? {})) {
      known(entry, ["mode"]);
      const name = `fleet/${repo(target)}`;
      if (targets[name]) throw Error("Duplicate target");
      targets[name] = { mode: mode(entry.mode) };
    }
    for (const [worker, w] of Object.entries(c.workers ?? {})) {
      known(w, ["workflow", "max-mode", "enabled"]);
      const k = tag("worker", worker), workflow = tag("workflow", w.workflow);
      if (existing ? existing.workers[k]?.workflow !== workflow : manifest.workers?.[worker] !== w.workflow)
        throw Error("Manifest workflow mismatch");
      workerPolicies[k] = { workflow, enabled: enabled(w.enabled), "max-mode": mode(w["max-mode"] ?? "live") };
      workers[k] = { workflow, minutes: 1, credits: 1 };
    }
    const values = { ...cp.defaults, ...c };
    const suspended = existing ? prior.declared[id].suspended : enabled(manifest.suspended ?? false);
    const policy = { mode: mode(values.mode ?? "review"), enabled: enabled(c.enabled) && !suspended,
      "max-repositories": integer(values["max-repositories"] ?? 1, 1000, 1),
      "rollout-percent": integer(values["rollout-percent"] ?? 100, 100, 1), targets, workers: workerPolicies };
    declared[id] = { enabled: enabled(c.enabled), overrides: defaults.filter(k => Object.hasOwn(c, k)),
      monthlyCredits: integer(values["monthly-ai-credit-budget"] ?? 0, Number.MAX_SAFE_INTEGER),
      suspended };
    if (existing) {
      campaigns.push({ ...existing, policy, workers });
      continue;
    }
    campaigns.push({ id, revision: tag("version", manifest.version), policy, workers, version: 1, model: "empirical", strategy: "rank",
      environment: tag("environment", manifest.environment), cooldown: integer(manifest.cooldown ?? 0),
      schedule: { every: integer(manifest.every, 8760, 1), start: integer(manifest.start ?? 0) },
      reservation: integer((manifest.reservation ?? 0) * 1000), perTarget: integer(manifest.perTarget ?? 1, 1000, 1),
      resources: { budget: integer((manifest.budget ?? environment.budget) * 1000),
        concurrency: integer(manifest.concurrency ?? environment.concurrency), dispatches: integer(manifest.dispatches, 1000),
        orchestrator: { workflow: tag("workflow", manifest.orchestrator ?? name), minutes: 60,
          credits: integer((manifest.overhead ?? 1) * 1000, 1e9, 1) } } });
  }
  return { schema: 1, compiler: document["gh-aw-version"], declared, controlOwner, owners, repositories, settings, campaigns,
    budget: prior?.budget ?? integer(environment.budget * 1000), concurrency: prior?.concurrency ?? integer(environment.concurrency),
    reviewers: prior?.reviewers ?? integer(environment.reviewers), admission: prior?.admission ?? enabled(environment.admission) };
}

export function resolveControl(config, inventory) {
  const scoped = inventory.filter(r => (!config.owners.length || config.owners.includes(r.organization)) &&
    (!config.repositories.length || config.repositories.includes(r.repo)) && r.enrolled);
  if (config.repositories.length > (config.settings["max-scan-repositories"] ?? 1000))
    throw Error("Repository list exceeds scan limit");
  const candidates = inventoryBatch(scoped, config.settings);
  const campaigns = config.campaigns.map(c => {
    const { targets, workers } = c.policy;
    const modes = Object.fromEntries(candidates.map(r => [r.repo, Object.fromEntries(Object.entries(workers)
      .map(([id, w]) => [id, !config.admission || !c.policy.enabled || !w.enabled ? null :
        w["max-mode"] === "review" ? "review" : targets[r.name]?.mode ?? c.policy.mode]))]));
    const { dispatches } = c.resources;
    const width = Math.min(dispatches, Object.values(workers).filter(w => w.enabled).length);
    const cap = config.admission && c.policy.enabled && width ? Math.min(c.policy["max-repositories"],
      Math.ceil(candidates.length * c.policy["rollout-percent"] / 100), Math.floor(dispatches / width)) : 0;
    return { ...c, cap, modes, include: candidates.map(r => r.id), inventory: { "max-scan-repositories": 100000 },
      policy: { ...c.policy, enabled: c.policy.enabled && config.admission,
        targets: Object.fromEntries(inventory.filter(r => targets[r.name]).map(r => [r.name, targets[r.name]])) } };
  });
  return { ...config, campaigns };
}

export function projectBatch(input, secret) {
  if (input.version !== 2 || input.authorized !== true) throw Error("Expected authorized twin export v2");
  const { key, tag, repo, owner } = twinKeys(secret);
  const enterprise = tag("enterprise", input.enterprise), ingestedAt = hour(input.ingestedAt);
  const store = ingest(input.batches ?? [], secret);
  const records = [];
  function put(kind, r, identity, data) {
    records.push({ kind, ...clock(r, input), id: key(kind, r.eventId ?? identity), ...data });
  }
  for (const r of input.inventory ?? []) {
    const target = repo(r.repo);
    put("inventory", r, [target, hour(r.at)], { repo: target, name: `fleet/${target}`,
      organization: owner(r.repo.split("/")[0]), team: r.team == null ? null : key("github", null, "team", String(r.team)),
      ordinal: integer(r.ordinal, 1e9, 1), enrolled: enabled(r.enrolled) && !r.archived && !r.disabled,
      size: r.size == null ? null : integer(r.size) });
  }
  for (const r of input.policies ?? []) put("policy", r, hour(r.at), {
    revision: tag("revision", r.revision), config: control(r.cao, r.environment, secret) });
  for (const r of input.windows ?? []) {
    if (!(hour(r.end) > hour(r.at)) || !["complete", "partial", "unavailable"].includes(r.status))
      throw Error("Invalid campaign coverage");
    if (r.saturation != null && !(Number.isFinite(r.saturation) && r.saturation >= 0 && r.saturation <= 1))
      throw Error("Invalid saturation");
    put("window", r, [hour(r.at), hour(r.end)], { end: hour(r.end), status: r.status,
      reviewQueue: r.reviewQueue == null ? null : integer(r.reviewQueue), saturation: r.saturation ?? null });
  }
  for (const batch of input.batches ?? []) for (const recording of batch.recordings ?? []) {
    const info = recording.find(e => e.type === "workflow.info").data;
    const execution = key("github", repo(info.repository), "workflow", `${info.runId}:${Number(info.runAttempt)}`);
    for (const event of recording) {
      if (event.type !== "usage.report" || !event.data?.requestId) continue;
      const { data, timestamp } = event;
      const at = typeof timestamp === "number" ? timestamp / 3600000 : hour(timestamp);
      const values = { credits: data.aic ?? null, cumulative: data.totalAic ?? null,
        input: data.usage?.inputTokens ?? null, output: data.usage?.outputTokens ?? null };
      if (Object.values(values).some(n => n != null && (!Number.isFinite(n) || n < 0))) throw Error("Invalid UAS usage");
      const phase = tag("phase", data.phase ?? "unknown");
      put("usage", { at, observedAt: event.observedAt ?? batch.observedAt }, [execution, phase, identifier(data.requestId)],
        { execution, phase, ...values, model: data.model == null ? null : tag("model", data.model) });
    }
  }
  for (const r of input.dashboard ?? []) {
    const data = { repo: r.target == null ? null : repo(r.target) };
    for (const k of ["campaign", "version", "worker", "operation", "opportunity", "workflow", "model",
      "evidence", "outcome", "memory", "reason"]) data[k] = r[k] == null ? null : tag(k, r[k]);
    data.session = r.session == null || !r.repository ? null : key("github", repo(r.repository), "session", identifier(r.session));
    data.actor = r.actor == null ? null : key("github", "actor", identifier(r.actor).toLowerCase());
    data.tools = (r.tools ?? []).map(t => tag("tool", t));
    data.mode = r.mode == null ? null : mode(r.mode);
    data.load = r.busy == null ? null : enabled(r.busy) ? "busy" : "normal";
    for (const k of flags) data[k] = r[k] == null ? null : Number(enabled(r[k]));
    for (const k of measures) {
      const v = r[k];
      if (v != null && (!Number.isFinite(v) || v < 0 || ["propensity", "expectedAdoption"].includes(k) && v > 1))
        throw Error(`Invalid ${k} observation`);
      data[k] = v ?? null;
    }
    data.execution = r.run == null || r.repository == null || r.attempt == null ? null :
      key("github", repo(r.repository), "workflow", `${identifier(r.run)}:${integer(r.attempt, 1e9, 1)}`);
    data.pull = r.pull == null || !data.repo ? null : key("github", data.repo, "pull", identifier(r.pull));
    const identity = [data.repo, data.campaign, data.operation, data.worker, data.opportunity, data.execution];
    data.unlinked = !data.repo || !data.campaign || !data.version || !data.worker || !data.operation ||
      !data.opportunity && !data.execution || Boolean(r.executed && !data.execution);
    put("decision", r, data.unlinked ? [identity, hour(r.at), data] : identity, data);
  }
  return { version: 2, enterprise, study: store.study, ingestedAt, records,
    events: store.events, coverage: store.coverage };
}

export function campaignPrefix(batches, until, knownAt = until) {
  const untilHour = hour(until), knownHour = hour(knownAt);
  const store = { version: 2, events: [], coverage: [] };
  const latest = new Map(), conflicts = new Set(), seen = new Map();
  let study, enterprise;
  for (const batch of batches) {
    if (batch.version !== 2 || !batch.study || study && (study !== batch.study || enterprise !== batch.enterprise))
      throw Error("Incompatible enterprise or study key");
    if (batch.ingestedAt >= knownHour) continue;
    ({ study, enterprise } = batch);
    for (const k of ["events", "coverage"]) for (const row of batch[k]) {
      if (row.observedAt >= knownHour || k === "events" && row.at >= untilHour) continue;
      const fingerprint = digest(row);
      const previous = seen.get(fingerprint);
      if (previous) previous.ingestedAt = Math.min(previous.ingestedAt, batch.ingestedAt);
      else {
        const receipt = { ...row, ingestedAt: batch.ingestedAt };
        store[k].push(receipt);
        seen.set(fingerprint, receipt);
      }
    }
    for (const row of batch.records) {
      if (row.observedAt >= knownHour || row.at >= untilHour || row.kind === "window" && row.end > knownHour) continue;
      const old = latest.get(row.id);
      if (!old || old.observedAt < row.observedAt) {
        conflicts.delete(row.id);
        latest.set(row.id, row);
      } else if (old.observedAt === row.observedAt) {
        if (digest({ ...old, ingestedAt: row.ingestedAt }) !== digest(row)) conflicts.add(row.id);
        else if (row.ingestedAt < old.ingestedAt) latest.set(row.id, row);
      }
    }
  }
  const history = asOf(store, untilHour, knownHour);
  const records = [...latest.values()].filter(r => !r.retracted && !conflicts.has(r.id))
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  const of = kind => records.filter(r => r.kind === kind);
  const rosters = group(of("inventory"), r => r.repo, rows => rows);
  const inventory = Object.values(rosters).map(rows => ({ ...rows.at(-1), id: rows.at(-1).ordinal }));
  const policies = of("policy");
  const workflows = new Map(), usage = new Map();
  for (const receipt of of("usage")) {
    if (!usage.has(receipt.execution)) usage.set(receipt.execution, new Map());
    const phases = usage.get(receipt.execution);
    if (!phases.has(receipt.phase)) phases.set(receipt.phase, []);
    phases.get(receipt.phase).push(receipt);
  }
  for (const e of history.events) if (e.objects[0].kind === "workflow") {
    const id = e.objects[0].id;
    if (!workflows.has(id)) workflows.set(id, []);
    workflows.get(id).push(e);
  }
  const rows = [], unlinked = [], charged = new Map();
  for (const r of of("decision")) {
    const target = rosters[r.repo]?.findLast(entry => entry.at <= r.at);
    if (r.unlinked || !target) { unlinked.push(r.id); continue; }
    const events = workflows.get(r.execution) ?? [];
    const start = events.find(e => e.type === "start"), finish = events.find(e => ["cancel", "finish"].includes(e.type));
    const { organization, size } = target;
    const row = { ...r, organization, size, provenance: events.flatMap(e => e.provenance ?? [e]).map(e => e.id) };
    const phases = usage.get(r.execution);
    if (phases) {
      const groups = [...phases.values()], requests = groups.flat();
      row.provenance.push(...requests.map(q => q.id));
      // Request reports are evidence, not a second charge. A cumulative
      // phase reading supersedes its constituent per-request deltas.
      const credits = groups.map(xs => xs.findLast(x => x.cumulative != null)?.cumulative ??
        (xs.every(x => x.credits != null) ? sum(xs.map(x => x.credits)) : null));
      if (finish && credits.every(Number.isFinite)) row.credits ??= sum(credits);
      if (finish && requests.every(x => x.input != null && x.output != null))
        row.tokens ??= sum(requests.map(x => x.input + x.output));
    }
    if (start) {
      if (row.executed === 0) conflicts.add(r.id);
      row.executed = 1;
      if (finish) row.runtime ??= finish.at - start.at;
    }
    if (finish?.result) {
      const success = Number(finish.result === "success");
      if (row.success != null && row.success !== success) conflicts.add(r.id);
      row.success = success;
    }
    if (row.execution && row.executed) {
      const first = charged.get(row.execution);
      if (first) {
        for (const k of ["credits", "runtime", "tokens"]) {
          if (row[k] != null && first[k] != null && first[k] !== row[k]) conflicts.add(row.execution);
          first[k] ??= row[k];
        }
        row.shared = true;
      } else charged.set(row.execution, row);
    }
    rows.push(row);
  }
  for (const [i, p] of policies.entries()) if (p.at === policies[i - 1]?.at) conflicts.add(p.id);
  const unresolved = [...history.conflicts, ...conflicts].sort();
  return { version: 2, enterprise, study, until: untilHour, knownAt: knownHour, history, rows, inventory, policies, usage: of("usage"),
    windows: of("window"),
    unlinked, conflicts: unresolved, manifest: digest([history, records, unresolved]) };
}

export function selection(rows) {
  const stages = Object.fromEntries(funnel.map(k => [k, { yes: rows.filter(r => r[k]).length,
    no: rows.filter(r => r[k] === 0).length, missing: rows.filter(r => r[k] == null).length }]));
  const frame = rows.filter(r => r.eligible === 1), selected = frame.filter(r => r.selected);
  const violations = frame.filter(r => r.propensity === 0 || r.propensity === 1).length;
  const supported = selected.length > 0 && selected.length < frame.length && !violations &&
    rows.every(r => r.inventory === 1 && r.eligible != null) &&
    frame.every(r => r.propensity != null && r.selected != null) && selected.every(r => r.accepted != null);
  const captures = selected.map(r => ({ key: r.id, source: "selection", inclusion: r.propensity }));
  const weighted = supported ? estimateWeightedCount(captures, "selection", { population: frame.length }) : null;
  const observed = selected.filter(r => r.accepted != null);
  const adopted = sum(observed.map(r => r.accepted));
  return { stages, violations, weighted, selectionRate: frame.every(r => r.selected != null) ? mean(frame.map(r => r.selected)) : null,
    ipw: supported ? sum(selected.map(r => r.accepted / r.propensity)) / frame.length : null,
    doublyRobust: supported && frame.every(r => r.expectedAdoption != null) ?
      mean(frame.map(r => r.expectedAdoption + (r.selected ? (r.accepted - r.expectedAdoption) / r.propensity : 0))) : null,
    bounds: frame.length ? [adopted / frame.length, (adopted + frame.length - observed.length) / frame.length] : null,
    limitations: ["Unobserved demand outside the frame", "Unmeasured confounding", "Selection is not random assignment"] };
}

export function campaignProfiles(rows) {
  return group(rows, r => canonical([r.campaign, r.version, r.worker]), cases => {
    const result = cases.filter(r => r.executed && !r.shared);
    const proposed = result.filter(r => r.proposed);
    function estimate(xs, k) {
      const values = xs.map(r => r[k]).filter(Number.isFinite);
      return { observed: values.length, missing: xs.length - values.length, mean: mean(values),
        interval: values.length ? [.05, .95].map(q => quantile(values, q)) : null };
    }
    return { eligible: estimate(cases, "eligible"), selected: estimate(cases.filter(r => r.eligible), "selected"),
      dispatched: estimate(cases.filter(r => r.selected), "dispatched"),
      activation: estimate(cases.filter(r => r.dispatched), "executed"),
      ...Object.fromEntries(["runtime", "queueHours", "credits", "tokens", "success", "noop", "proposed"]
        .map(k => [k, estimate(result, k)])),
      ...Object.fromEntries(["accepted", "reviewDelay", "mergeDelay", "rework", "maintenanceHours", "recurrent",
        "regressed", "sustained", "abandoned"].map(k => [k, estimate(proposed, k)])) };
  });
}
