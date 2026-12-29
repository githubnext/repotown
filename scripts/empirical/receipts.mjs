import { createHmac } from "node:crypto";
import { canonical } from "../../src/engine/util.js";
import { instant } from "../replay-github.mjs";
import { caoAttempt, uasAttempt } from "./recovery.mjs";

export const capabilities = {
  github: ["issues", "pulls", "reviews", "timeline", "commits", "runs", "jobs", "checks", "runners", "assets"],
  cao: ["attempts"], uas: ["recordings"], linear: ["items"], jira: ["items"], azure: ["items", "pipelines"],
  enterprise: ["events"],
};
export const classes = {
  demand: ["arrive", "open", "submit"],
  environment: ["capacity", "calendar", "policy", "join", "leave", "install", "remove", "responsible"],
  decisions: ["assign", "unassign", "request", "withdraw", "approve", "changes", "dismiss", "comment", "commit",
    "work", "depend", "unlink", "priority", "reopen", "block", "unblock", "start", "finish", "cancel",
    "automate", "maintain", "complete", "abandon", "recover", "session", "shutdown", "invalidate"],
};
const types = Object.values(classes).flat();
const kinds = ["issue", "pull", "incident", "external", "remediation", "maintenance", "workflow", "job", "check",
  "review", "commit", "runner", "automation", "team", "policy", "calendar", "actor", "session"];
const named = v => typeof v === "string" && v.trim() || Number.isSafeInteger(v);
export function hour(t) {
  if (Number.isFinite(t)) return t;
  if (typeof t !== "string" || !/(Z|[+-]\d\d:\d\d)$/.test(t)) throw Error("Expected UTC hours or a zoned timestamp");
  return instant(t) / 3600000;
}

function github(batch, add) {
  const nested = (row, parent) => ({ ...row, repo: row.repo ?? parent.repo, observedAt: row.observedAt ?? parent.observedAt });
  function review(r, pull) {
    const type = { APPROVED: "approve", CHANGES_REQUESTED: "changes", COMMENTED: "comment" }[r.state?.toUpperCase()];
    if (type && r.submitted_at != null) add(type, "pull", pull, r.submitted_at, r, { actor: r.user,
      links: [{ kind: "review", id: r.id }] });
  }
  function timeline(e, kind, id) {
    const type = { assigned: "assign", unassigned: "unassign", review_requested: "request",
      review_request_removed: "withdraw", review_dismissed: "dismiss", reopened: "reopen", closed: "abandon",
      merged: "complete", ready_for_review: "unblock", convert_to_draft: "block", commented: "comment",
      connected: "depend", disconnected: "unlink" }[e.event];
    if (e.event === "reviewed") review(e, id);
    else if (e.event === "committed") commit(e, id);
    else if (type) add(type, kind, id, e.created_at, e, { actor: e.actor,
      target: e.assignee ?? e.requested_reviewer ?? e.dismissed_review?.user,
      links: e.dismissed_review?.review_id ? [{ kind: "review", id: e.dismissed_review.review_id }] :
        e.source?.issue ? [{ kind: e.source.issue.pull_request ? "pull" : "issue",
        id: e.source.issue.number, repo: e.source.issue.repository?.full_name }] : [] });
  }
  function commit(c, pull) {
    add("commit", pull == null ? "commit" : "pull", pull ?? c.sha,
      c.created_at ?? c.commit?.committer?.date ?? c.committer?.date, c, {
        actor: c.author, links: pull == null ? [] : [{ kind: "commit", id: c.sha }] });
  }
  for (const collection of ["issues", "pulls"]) for (const r of batch[collection] ?? []) {
    const pull = collection === "pulls" || r.pull_request;
    const kind = pull ? "pull" : r.workKind ?? "issue";
    if (!pull && !["maintenance", "remediation", "issue", "incident"].includes(kind))
      throw Error("Invalid intake classification");
    const id = r.number;
    // Only immutable creation facts belong at creation. Current lists and labels
    // without their own revision clock are not historical observations.
    add(kind === "pull" ? "open" : "arrive", kind, id, r.created_at, r, { actor: r.user,
      ...(!pull && r.workKind && { category: r.category, links: r.workflow_id == null ? [] :
        [{ kind: "automation", id: r.workflow_id }] }) });
    for (const e of r.timeline ?? []) timeline(nested(e, r), kind, id);
    for (const e of r.reviews ?? []) review(nested(e, r), id);
    for (const c of Array.isArray(r.commits) ? r.commits : []) commit(nested(c, r), id);
    if (r.updated_at != null && Number.isFinite(r.priority)) add("priority", kind, id, r.updated_at, r, { priority: r.priority });
    if (r.closed_at != null && r.merged_at == null)
      add(!pull && r.state_reason === "completed" ? "complete" : "abandon", kind, id, r.closed_at, r,
        !pull && r.workKind ? { category: r.category } : {});
    if (r.merged_at != null) add("complete", kind, id, r.merged_at, r);
  }
  for (const r of batch.reviews ?? []) review(r, r.pull_number);
  for (const e of batch.timeline ?? []) timeline(e, e.kind, e.number);
  for (const c of batch.commits ?? []) commit(c, c.pull_number);
  for (const a of batch.assets ?? []) {
    if (!["install", "maintain", "remove"].includes(a.type)) throw Error("Expected a dated workflow revision");
    add(a.type, "automation", a.id, a.at, a, a);
  }
  function check(r, kind, run = null) {
    const key = kind === "workflow" ? `${r.id}:${r.run_attempt ?? 1}` : r.id;
    const links = [];
    if (kind === "workflow" && r.workflow_id != null) links.push({ kind: "automation", id: r.workflow_id });
    if (run ?? r.run_id) links.push({ kind: "workflow", id: run ?? `${r.run_id}:${r.run_attempt ?? 1}` });
    if (r.head_sha) links.push({ kind: "commit", id: r.head_sha });
    for (const p of r.pull_requests ?? []) links.push({ kind: "pull", id: p.number });
    const created = r.created_at ?? r.queued_at;
    const started = r.run_started_at ?? r.started_at;
    if (created != null) add("submit", kind, key, created, r, { links, labels: r.labels });
    if (started != null) add("start", kind, key, started, r, { links, runner: r.runner_id, labels: r.labels });
    const finished = r.completed_at ?? (r.status === "completed" ? r.updated_at : null);
    if (finished != null) add(r.conclusion === "cancelled" ? "cancel" : "finish", kind, key, finished, r, {
      links, result: r.conclusion });
    else if (r.updated_at != null && ["waiting", "pending", "action_required"].includes(r.status))
      add("block", kind, key, r.updated_at, r);
    for (const j of r.jobs ?? []) check(nested(j, r), "job", key);
  }
  for (const r of batch.runs ?? []) check(r, "workflow");
  for (const j of batch.jobs ?? []) check(j, "job");
  for (const c of batch.checks ?? []) check(c, "check");
  for (const r of batch.runners ?? []) add("capacity", "runner", r.id, r.at ?? r.observedAt ?? batch.observedAt, r,
    { capacity: r.capacity ?? Number(r.status === "online"), labels: r.labels?.map(l => l.name ?? l), busy: r.busy });
}

function connector(batch, add) {
  const { source, authorized } = batch;
  if (["cao", "uas"].includes(source)) {
    if (authorized !== true) throw Error("CAO/UAS export requires authorization");
    for (const record of batch.attempts ?? batch.recordings ?? []) {
      const r = source === "cao" ? caoAttempt(record) : uasAttempt(record);
      const info = source === "uas" ? record.find(e => e.type === "workflow.info") : null;
      const id = `${r.run}:${r.number}`, row = { repo: r.repo, observedAt: info?.observedAt ?? record.observedAt };
      add("automate", "automation", id, r.started / 3600000, row, { links: [{ kind: "workflow", id }] });
      add("start", "workflow", id, r.started / 3600000, row);
      // A session shutdown can bound the recording, but not the workflow.
      if (r.finished != null && (!info || info.data.completedAt != null)) {
        const result = info ? info.data.conclusion : r.conclusion;
        add(result === "cancelled" ? "cancel" : "finish", "workflow", id, r.finished / 3600000, row, { result });
      }
      if (source === "uas") for (const e of record) {
        if (["session.start", "session.shutdown"].includes(e.type))
          add(e.type === "session.start" ? "session" : "shutdown", "session", e.data?.sessionId ?? id,
            typeof e.timestamp === "number" ? e.timestamp / 3600000 : e.timestamp,
            { ...row, observedAt: e.observedAt ?? batch.observedAt }, { links: [{ kind: "workflow", id }] });
        if (e.type === "workflow.job_result" && e.data?.jobId != null)
          add(e.data.result === "cancelled" ? "cancel" : "finish", "job", e.data.jobId,
            typeof e.timestamp === "number" ? e.timestamp / 3600000 : e.timestamp,
            { ...row, observedAt: e.observedAt ?? batch.observedAt }, { links: [{ kind: "workflow", id }], result: e.data.result });
      }
    }
  }
  for (const r of batch.items ?? []) {
    const f = r.fields ?? r, id = r.id ?? r.key;
    add("arrive", "external", id, f.createdAt ?? f.created ?? f["System.CreatedDate"], r);
    const end = f.completedAt ?? f.resolutiondate ?? f["Microsoft.VSTS.Common.ClosedDate"];
    if (end != null) add("complete", "external", id, end, r);
  }
  for (const p of batch.pipelines ?? []) {
    add("submit", "workflow", p.id, p.queueTime, p);
    if (p.startTime != null) add("start", "workflow", p.id, p.startTime, p);
    if (p.finishTime != null) add(p.result === "canceled" ? "cancel" : "finish", "workflow", p.id, p.finishTime, p,
      { result: { succeeded: "success", failed: "failure", canceled: "cancelled" }[p.result] });
  }
}

// Append receipts, never overwrite the information set at an earlier origin.
export function ingest(batches, secret, previous = null) {
  if (typeof secret !== "string" || secret.length < 16) throw Error("Supply a private study key (at least 16 characters)");
  const key = (...parts) => createHmac("sha256", secret).update(canonical(parts)).digest("hex").slice(0, 32);
  const study = key("study");
  if (previous && (previous.version !== 2 || previous.study !== study)) throw Error("Incompatible local event store");
  const events = new Map(), coverage = new Map();
  const put = (map, value) => map.set(canonical(value), value);
  for (const e of previous?.events ?? []) put(events, e);
  for (const c of previous?.coverage ?? []) put(coverage, c);
  for (const batch of batches) {
    const { source } = batch;
    if (!Object.hasOwn(capabilities, source)) throw Error("Unknown observation provider");
    for (const field of new Set(Object.values(capabilities).flat()))
      if (batch[field] != null && (!capabilities[source].includes(field) || !Array.isArray(batch[field])))
        throw Error(`Unsupported ${source} collection: ${field}`);
    const provider = ["cao", "uas"].includes(source) || source === "enterprise" && batch.namespace === "github" ? "github" : source;
    const repoKey = repo => {
      if (!named(repo)) throw Error("Missing repository identity");
      return key(provider, String(repo).toLowerCase());
    };
    const actorKey = a => {
      const id = a?.id ?? a?.login ?? a;
      return named(id) ? key(provider, "actor", String(id).toLowerCase()) : null;
    };
    function object(kind, id, repo) {
      if (!kinds.includes(kind) || !named(id)) throw Error("Invalid observation object");
      return { kind, id: kind === "actor" ? actorKey(id) :
        key(provider, ["runner", "team", "calendar"].includes(kind) ? null : repo, kind, String(id)) };
    }
    for (const c of batch.coverage ?? []) {
      const start = hour(c.start), end = hour(c.end), observedAt = hour(c.observedAt ?? batch.observedAt);
      if (!(end > start) || !c.types.every(t => types.includes(t)) ||
          !["complete", "partial", "unavailable"].includes(c.status)) throw Error("Invalid collection coverage");
      put(coverage, { source, repo: repoKey(c.repo ?? batch.repo), start, end, observedAt,
        types: [...new Set(c.types)].sort(), status: c.status });
    }
    function add(type, kind, id, date, row, fields = {}) {
      if (!types.includes(type)) throw Error("Unsupported event class");
      const at = hour(date), observedAt = hour(row.observedAt ?? batch.observedAt);
      const repo = repoKey(row.repo ?? row.repository?.full_name ?? batch.repo), root = object(kind, id, repo);
      const actor = actorKey(fields.actor), target = actorKey(fields.target);
      const links = (fields.links ?? []).map(l => object(l.kind, l.id, l.repo == null ? repo : repoKey(l.repo)));
      if (actor) links.push({ kind: "actor", id: actor });
      if (target) links.push({ kind: "actor", id: target });
      const objects = [...new Map([root, ...links].map(o => [o.id, o])).values()];
      const revision = source === "enterprise" ? row.eventId : null;
      const detail = type === "commit" ? row.sha ?? null : ["comment", "approve", "changes", "dismiss"].includes(type) ?
        row.id ?? actor : ["depend", "unlink"].includes(type) ? links.map(o => o.id) :
          ["join", "leave"].includes(type) ? [actor, fields.team ?? null] : target;
      const event = { source, repo, at, observedAt, type, objects, actor, target,
        id: key(source, repo, root.id, revision ?? [type, at, detail]),
        confidence: fields.confidence ?? (actor ? fields.actor?.login && !fields.actor.id ? .5 : 1 : 0),
        missing: [...(fields.missing ?? [])].sort(), retracted: row.retracted === true };
      if (!Number.isFinite(event.confidence) || event.confidence < 0 || event.confidence > 1 ||
          event.missing.some(k => !["actor", "assignment", "dependency", "start", "outcome", "calendar"].includes(k)))
        throw Error("Invalid identity confidence or missingness");
      if (fields.team != null) event.team = key(provider, null, "team", String(fields.team));
      if (fields.organization != null) event.organization = key(provider, "organization", String(fields.organization));
      if (fields.population != null) event.population = key(provider, "population", String(fields.population));
      if (fields.category != null) {
        if (!["preventive", "dependency", "corrective", "evolution", "security", "deferred", "unknown"].includes(fields.category))
          throw Error("Invalid maintenance category");
        event.category = fields.category;
      }
      if (fields.runner != null) event.runner = key(provider, null, "runner", String(fields.runner));
      if (fields.labels) event.labels = fields.labels.map(l => key("label", String(l).toLowerCase())).sort();
      if (typeof fields.busy === "boolean") event.busy = fields.busy;
      if (kind === "automation") {
        if (fields.owner != null) event.owner = actorKey(fields.owner);
        if (fields.assetKind != null) {
          if (!["actions", "action", "script", "bot", "tool", "agentic", "shared"].includes(fields.assetKind))
            throw Error("Invalid automation kind");
          event.assetKind = fields.assetKind;
        }
        if (fields.pins != null) {
          event.pins = {};
          for (const [name, version] of Object.entries(fields.pins)) {
            if (!["action", "runtime", "tool", "api", "model", "prompt", "service", "template"].includes(name) ||
                typeof version !== "string" || !/^\d+\.\d+\.\d+$/.test(version)) throw Error("Invalid automation pin");
            event.pins[name] = version;
          }
        }
        if (typeof fields.documentation === "boolean") event.documentation = fields.documentation;
        for (const k of ["debt", "runs", "failures", "maintenanceHours", "configuration", "implementation"]) {
          if (fields[k] == null) continue;
          if (!Number.isSafeInteger(fields[k]) || fields[k] < (["configuration", "implementation"].includes(k) ? 1 : 0))
            throw Error("Invalid automation measure");
          event[k] = fields[k];
        }
      }
      if (["person", "bot", "agent"].includes(fields.actorType)) event.actorType = fields.actorType;
      else if (fields.actor?.type) event.actorType = fields.actor.type === "Bot" ? "bot" : "person";
      for (const k of ["capacity", "approvals", "cost", "priority", "elapsed"]) if (fields[k] != null) {
        if (!Number.isFinite(fields[k]) || k !== "priority" && fields[k] < 0 ||
            ["capacity", "approvals"].includes(k) && !Number.isSafeInteger(fields[k])) throw Error("Invalid event measure");
        event[k] = fields[k];
      }
      if (fields.calendar) {
        if (!Array.isArray(fields.calendar) || !fields.calendar.length || fields.calendar.some(v => typeof v !== "boolean"))
          throw Error("Invalid working calendar");
        event.calendar = fields.calendar;
      }
      if (type === "capacity" && event.capacity == null || type === "policy" && event.approvals == null ||
          type === "responsible" && !actor ||
          type === "calendar" && (!event.calendar || !actor) || ["join", "leave"].includes(type) && (!event.team || !actor))
        throw Error("Incomplete environmental observation");
      if (["success", "failure", "cancelled", "timed_out", "skipped", "neutral"].includes(fields.result))
        event.result = fields.result;
      put(events, event);
    }
    if (source === "github") github(batch, add);
    else if (source === "enterprise") for (const e of batch.events) add(e.type, e.kind, e.object, e.at, e, e);
    else connector(batch, add);
  }
  const ordered = map => [...map.keys()].sort().map(k => map.get(k));
  return { version: 2, study, events: ordered(events), coverage: ordered(coverage) };
}

const order = [...classes.environment, ...classes.demand, "reopen", "request", "assign", "start", "work", "commit",
  ...classes.decisions.filter(t => !["reopen", "request", "assign", "start", "work", "commit", "complete"].includes(t)), "complete"];
export const chronological = (a, b) => a.at - b.at || order.indexOf(a.type) - order.indexOf(b.type) || a.id.localeCompare(b.id);

export function asOf(store, until, known = until) {
  if (store.version !== 2 || !Number.isFinite(until) || !Number.isFinite(known)) throw Error("Invalid historical clock");
  const revisions = new Map();
  for (const e of store.events) if (e.observedAt < known) {
    if (!revisions.has(e.id)) revisions.set(e.id, []);
    revisions.get(e.id).push(e);
  }
  const events = [], conflicts = [];
  for (const rows of revisions.values()) {
    rows.sort((a, b) => b.observedAt - a.observedAt);
    const latest = rows[0];
    const tied = rows.filter(e => e.observedAt === latest.observedAt);
    // GitHub exposes the same close both as a summary and a richer timeline row.
    if (tied.length === 2 && latest.source === "github" && ["complete", "abandon"].includes(latest.type) &&
        tied.filter(e => e.actor).length === 1) {
      if (latest.at < until) events.push(tied.find(e => e.actor));
    } else if (tied.length > 1) {
      if (rows.some(e => e.at < until)) conflicts.push(latest.id);
    } else if (!latest.retracted && latest.at < until) events.push(latest);
  }
  const coverage = store.coverage.filter(c => c.observedAt < known && c.start < until)
    .map(c => ({ ...c, end: Math.min(until, c.end) }));
  const merged = new Set(events.filter(e => e.type === "complete").map(e => [e.objects[0].id, e.at].join(":")));
  const attempts = new Map(), resolved = [];
  for (const e of events) {
    const root = e.objects[0];
    if (e.type === "abandon" && merged.has([root.id, e.at].join(":"))) continue;
    const automation = e.type === "automate" && ["cao", "uas"].includes(e.source);
    if (!automation && (!["workflow", "job"].includes(root.kind) || !["start", "finish", "cancel"].includes(e.type))) {
      resolved.push(e);
      continue;
    }
    const key = `${root.id}:${["start", "automate"].includes(e.type) ? e.type : "end"}`;
    if (!attempts.has(key)) attempts.set(key, []);
    attempts.get(key).push(e);
  }
  // A CAO or UAS export may describe the same GitHub run attempt.
  for (const rows of attempts.values()) {
    if (rows.length === 1) { resolved.push(rows[0]); continue; }
    const results = new Set(rows.map(e => e.result).filter(Boolean));
    if (results.size > 1 || rows.some(e => e.at !== rows[0].at || e.type !== rows[0].type)) {
      conflicts.push(...rows.map(e => e.id));
      continue;
    }
    const primary = rows.find(e => e.source === "github") ?? rows[0];
    resolved.push({ ...primary, ...(results.size && { result: [...results][0] }),
      provenance: rows.map(({ source, observedAt, id }) => ({ source, observedAt, id })) });
  }
  return { version: 2, until, events: resolved.sort(chronological), conflicts: conflicts.sort(), coverage };
}
