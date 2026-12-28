import { ACTION_PERMISSIONS } from "./actions.js";
import { CHECKS, REVIEWS, MAX_FLOWS } from "./catalog.js";
import { normalize } from "./model.js";
import { fields, whole } from "./playbooks/manifest.js";
import { mergeFacts } from "./playbooks/review-path.js";
import { isObject } from "./util.js";

export const schema = "repotown.soc2/v2";

// Public listing only. These are report months, not findings or customer
// controls. Keep the catalogue fixed so offline replay never fetches a report.
export const ghec = {
  provider: "GitHub Enterprise Cloud", type: "SOC 2 Type 2", listedOn: "2026-12-28",
  source: "https://ghec.github.trust.page/resources#6ae4a7739f14f66574edb902",
  bridges: "https://ghec.github.trust.page/resources#6ae4a7739f14f66574edb910",
  bridgeMonths: [["2025-10", "2025-12"], ["2026-04", "2026-09"]],
};
const reports = [
  { id: "ghec-soc2-2025-03", from: "2024-10", through: "2025-03" },
  { id: "ghec-soc2-2025-09", from: "2025-04", through: "2025-09" },
  { id: "ghec-soc2-2026-03", from: "2025-10", through: "2026-03" },
];
export const reviewFlags = ["authorized", "scopeAccepted", "opinionAccepted", "exceptionsAddressed", "customerControlsMapped", "subservicesAssessed"];

function expect(condition, where) {
  if (!condition) throw new TypeError(`Invalid SOC 2 evidence: ${where}`);
}
const text = s => typeof s === "string" && s.trim().length > 0 && s.length <= 1024;
const pair = p => Array.isArray(p) && p.length === 2 && p.every(text);
// H is [opening key, head]; a synthetic pull can have no branch name.
const pin = p => Array.isArray(p) && p.length === 2 && text(p[0]) && (p[1] === "" || text(p[1]));
const list = (xs, valid) => Array.isArray(xs) && xs.every(valid);
const optional = (x, valid) => x === null || valid(x);
const bool = x => typeof x === "boolean";
const positive = n => Number.isSafeInteger(n) && n > 0;
const checks = s => CHECKS.includes(s);
const flags = ["authorized", "verified", "approved", "linked"];
const pushFields = ["repo", "head", "by", "checks", "jobChecks", ...flags];
const rights = new Map([["published", "publish"], ["deployed", "deploy"], ["verified", "verify"], ["detected", "verify"]]);
export const grantEvents = ["granted", "revoked", "delegated"];

function unique(items, keys, where) {
  expect(Array.isArray(items), where);
  const seen = new Set();
  for (const item of items) {
    fields(item, keys, where);
    const key = JSON.stringify(keys.map(k => item[k]));
    expect(keys.every(k => text(item[k])) && !seen.has(key), `invalid or duplicate ${where}`);
    seen.add(key);
  }
}

const month = s => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const date = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

function validatePolicy(policy) {
  fields(policy, ["requiredChecks", "expectedChanges", "ghec"], "policy");
  unique(policy.requiredChecks, ["workflow", "job"], "required check");
  unique(policy.expectedChanges, ["repo", "kind", "id"], "expected change");
  expect(policy.expectedChanges.every(c => c.kind === "merge" || c.kind === "push"), "expected change kind");
  if (policy.ghec !== null) {
    fields(policy.ghec, ["from", "through", "asOf"], "GHEC review period");
    const { from, through, asOf } = policy.ghec;
    expect(month(from) && month(through) && from <= through && date(asOf) && through <= asOf.slice(0, 7), "GHEC review period");
  }
}

const listedReports = scope => scope ? reports.filter(r => r.from <= scope.through && r.through >= scope.from) : [];

function providerReports(scope, reviews) {
  expect(Array.isArray(reviews), "provider reviews");
  const selected = listedReports(scope).map(r => ({ ...r, review: null }));
  for (const review of reviews) {
    const report = selected.find(r => r.id === review?.report);
    expect(report && !report.review, "unmatched or duplicate provider review");
    report.review = { ...review };
    for (const key of reviewFlags) report.review[key] ??= null;
  }
  return selected;
}

function validateReports(a) {
  const selected = listedReports(a.policy.ghec);
  expect(Array.isArray(a.providerReports) && selected.length === a.providerReports.length, "provider report population");
  for (const [i, r] of a.providerReports.entries()) {
    fields(r, ["id", "from", "through", "review"], "provider report");
    expect(r.id === selected[i].id && r.from === selected[i].from && r.through === selected[i].through, "provider report listing");
    const { review } = r;
    if (review === null) continue;
    fields(review, ["report", "by", "reviewedOn", ...reviewFlags], "provider review");
    expect(review.report === r.id && text(review.by) && date(review.reviewedOn) && review.reviewedOn.slice(0, 7) > r.through &&
      reviewFlags.every(k => optional(review[k], bool)), "provider review");
  }
}

function validateJobs(jobs) {
  expect(Array.isArray(jobs), "job receipts");
  const seen = new Set();
  for (const j of jobs) {
    fields(j, ["workflow", "job", "head", "execution", "conclusion"], "job receipt");
    expect(text(j.workflow) && text(j.job) && text(j.head) && text(j.execution) && !seen.has(j.execution) &&
      ["success", "failure", "skipped", "neutral", "cancelled", "pending", null].includes(j.conclusion), "invalid or duplicate job receipt");
    seen.add(j.execution);
  }
}

function validatePush(row) {
  expect(text(row.repo) && text(row.head) && optional(row.by, text) && optional(row.checks, checks) &&
    flags.every(key => optional(row[key], bool)), "push receipt");
  validateJobs(row.jobChecks);
}

function validateCapture(a) {
  const { recording: r, excluded } = a;
  const labels = ["unmergedPulls", "nonDefaultPushes", "unclassifiedPushes", "sessionDeliveries"];
  fields(excluded, labels, "excluded");
  for (const key of labels) whole(excluded[key], 0, Number.MAX_SAFE_INTEGER, key);
  if (a.source !== "trace") return expect(r === null, "unexpected recording");
  fields(r, ["firstTime", "lastTime", "frames", "trigger", "reason", "diagnoseComplete"], "recording");
  whole(r.frames, 1, 2000, "recording frames");
  expect(Number.isFinite(r.firstTime) && Number.isFinite(r.lastTime) && r.firstTime >= 0 && r.lastTime >= r.firstTime &&
    optional(r.trigger, text) && optional(r.reason, text) && optional(r.diagnoseComplete, bool), "recording");
  expect((r.reason !== "stopped" || r.diagnoseComplete === false) === a.gaps.includes("trace:incomplete"), "recording completeness");
}

// Only these projected fields cross the evidence boundary. Recheck imported
// artifacts too: absent fields must not turn into false, empty lists or passes.
export function validateEvidence(a) {
  fields(a, ["schema", "source", "gaps", "routes", "policy", "providerReports", "recording", "excluded", "merges", "pushes", "jobs", "deliveries", "graphs", "access"], "evidence");
  expect(a.schema === schema && ["town", "monitor", "trace", "diagnostic", "episodes", "provenance"].includes(a.source) &&
    list(a.gaps, text) && optional(a.routes, rs => list(rs, pair)), "schema, source, gaps or routes");
  validatePolicy(a.policy);
  validateReports(a);
  validateCapture(a);
  const refs = new Set();
  function rows(items, keys, check) {
    expect(Array.isArray(items), "expected evidence array");
    for (const row of items) {
      fields(row, ["ref", ...keys], "observation");
      // Both implicit Actions jobs point to the same saved run.
      const key = JSON.stringify([row.ref, row.job]);
      expect(text(row.ref) && !refs.has(key), "missing or duplicate reference");
      refs.add(key);
      check(row);
    }
  }
  rows(a.merges, ["repo", "id", "atMerge", "head", "checks", "jobChecks", "review", "author", "reviewer", "pin", "reviewedPin", "reviewRef"], m => {
    expect(text(m.repo) && text(m.id) && bool(m.atMerge) && (!m.atMerge || ["trace", "diagnostic", "monitor"].includes(a.source)) &&
      optional(m.head, text) && optional(m.checks, checks) && optional(m.review, r => REVIEWS.includes(r)) &&
      optional(m.author, text) && optional(m.reviewer, text) && optional(m.reviewRef, text) &&
      optional(m.pin, pin) && optional(m.reviewedPin, pin), "merge");
    validateJobs(m.jobChecks);
    expect(m.atMerge || !m.jobChecks.length, "snapshot cannot attest to job execution");
  });
  rows(a.pushes, pushFields, validatePush);
  rows(a.jobs, ["workflow", "job", "permissions"], j => {
    expect(text(j.workflow) && (text(j.job) || j.job === null && j.permissions === null) &&
      optional(j.permissions, ps => list(ps, p => text(p) && Object.hasOwn(ACTION_PERMISSIONS, p))), "job");
  });
  rows(a.deliveries, ["agent", "runId", "output", "target", "configured", "failed", "outputs", "triggerRef", "completionRef"], d => {
    expect(text(d.agent) && positive(d.runId) && text(d.output) && text(d.target) &&
      optional(d.configured, xs => list(xs, text)) && optional(d.failed, bool) && optional(d.outputs, xs => list(xs, pair)) &&
      optional(d.triggerRef, text) && optional(d.completionRef, text), "delivery");
  });
  let last = 0, at = 0;
  rows(a.access, ["id", "at", "type", "repo", "actor", "subject", "right", "parents", "complete"], e => {
    expect(positive(e.id) && e.id > last && Number.isSafeInteger(e.at) && e.at >= at && text(e.repo) &&
      optional(e.actor, text) && optional(e.subject, text) && bool(e.complete) &&
      list(e.parents, p => positive(p) && p < e.id) &&
      (grantEvents.includes(e.type) ? text(e.subject) && ["publish", "deploy", "verify"].includes(e.right) :
        rights.has(e.type) && rights.get(e.type) === e.right), "authority history");
    last = e.id;
    at = e.at;
  });
  expect(Array.isArray(a.graphs), "graphs");
  for (const graph of a.graphs) {
    expect(Array.isArray(graph) && graph.length > 0 && graph.length <= MAX_FLOWS, "graph size");
    const runs = new Map();
    rows(graph, ["from", "to", "trait", "source", "target"], e => {
      expect(text(e.from) && text(e.to) && text(e.trait) && (e.source === null) === (graph[0].source === null), "edge");
      if (e.source === null) expect(e.target === null && e.trait === "dispatch-workflow", "declared route");
      else for (const [run, factory] of [[e.source, e.from], [e.target, e.to]]) {
        expect(positive(run) && (!runs.has(run) || runs.get(run) === factory), "run identity");
        runs.set(run, factory);
      }
    });
  }
  return a;
}

function provenance(a, events) {
  let last = 0, time = 0, complete = true;
  for (const [i, e] of events.entries()) {
    expect(positive(e?.id) && e.id > last && Number.isSafeInteger(e.at) && e.at >= time && text(e.type) &&
      list(e.parents, p => positive(p) && p < e.id), `provenance event ${i}`);
    // The investigator projection preserves the original sequence numbers.
    // A hole could hide a grant OR a revocation. Do not infer either.
    if (e.id !== last + 1 || e.type === "delegated" && !e.actor) complete = false;
    last = e.id;
    time = e.at;
    const right = grantEvents.includes(e.type) ? e.right : rights.get(e.type);
    if (grantEvents.includes(e.type)) expect(text(right), "missing grant scope");
    if (!right || e.type === "deployed" && e.initial === true) continue;
    a.access.push({ ref: `/${i}`, id: e.id, at: e.at, type: e.type, repo: e.repo, actor: e.actor ?? null,
      subject: e.subject ?? null, right, parents: e.parents, complete });
  }
  if (!complete) a.gaps.push("provenance:partial-history");
}

function addGraph(a, edges, path, town = false) {
  expect(Array.isArray(edges), path);
  const graph = [];
  for (const [i, edge] of edges.entries()) {
    const ref = `${path}/${i}`;
    expect(isObject(edge) && text(edge.from) && text(edge.to), ref);
    const trait = town ? edge.label : edge.trait;
    if (!town) expect(text(trait), ref);
    if (town || edge.source == null && edge.target == null) {
      // Shared work, mentions and aggregate traits do not establish a call.
      if (trait === "dispatch-workflow") graph.push({ ref, from: edge.from, to: edge.to, trait, source: null, target: null });
    } else {
      graph.push({ ref, from: edge.from, to: edge.to, trait, source: edge.source, target: edge.target });
    }
  }
  if (graph.length) a.graphs.push(graph);
}

function episodes(a, input) {
  expect(Array.isArray(input.episodes) && Array.isArray(input.traits), "episode report");
  whole(input.runs, 0, Number.MAX_SAFE_INTEGER, "episode runs");
  for (const key of ["limited", "pending", "error"]) {
    if (key in input) expect(bool(input[key]), key);
    if (input[key]) a.gaps.push(`episodes:${key}`);
  }
  for (const [i, group] of input.episodes.entries()) addGraph(a, group, `/episodes/${i}`);
}

function design(a, model, path, previous, raw = null) {
  const flows = model.flows ?? [];
  const routes = JSON.stringify(flows.map(f => [f.from, f.to, f.label]));
  if (previous.routes !== routes) addGraph(a, flows, `${path}/flows`, true);
  previous.routes = routes;
  const jobs = new Map();
  let run = -1;
  for (const [i, e] of model.entities.entries()) {
    if (e.kind !== "run") continue;
    run++;
    if (!e.workflow || e.workflow.enabled === false) continue;
    const { on, permissions, jobs: definitions } = e.workflow;
    expect(Array.isArray(on) && Array.isArray(definitions), "Actions definition");
    if (!on.some(t => ["pull_request", "pull_request_target", "ready_for_review"].includes(t))) continue;
    const base = `${path}/${raw ? `runs/${run}` : `entities/${i}`}`;
    // GitHub's run list reports no job definitions. The simulator's defaults
    // are evidence for synthetic runs only, not the imported workflow.
    if (e.jobsUnknown) {
      const key = JSON.stringify([e.id, null]);
      jobs.set(key, null);
      if (!previous.jobs?.has(key)) a.jobs.push({ ref: base, workflow: e.id, job: null, permissions: null });
      continue;
    }
    const workflow = raw ? raw.runs[run].workflow : e.workflow;
    for (const [j, job] of definitions.entries()) {
      const scopes = job.permissions ?? (permissions?.length ? permissions : null);
      const key = JSON.stringify([e.id, job.id]), value = JSON.stringify(scopes);
      jobs.set(key, value);
      const ref = !workflow ? base : workflow.jobs == null ? `${base}/workflow` :
        `${base}/workflow/jobs/${Array.isArray(workflow.jobs) ? j : job.id}`;
      if (previous.jobs?.get(key) !== value) a.jobs.push({
        ref, workflow: e.id, job: job.id, permissions: scopes,
      });
    }
  }
  previous.jobs = jobs;
}

function merge(a, ref, repo, id, gate, people = [], event = null, approval = null) {
  const author = gate?.author ?? null;
  const reviewer = approval?.by;
  let jobChecks = gate?.jobChecks ?? [];
  // Diagnostics cap arrays and network replicas can omit large job lists.
  // A prefix may demonstrate failure, but cannot prove all matrix legs passed.
  if (gate?.jobCount != null) whole(gate.jobCount, jobChecks.length, Number.MAX_SAFE_INTEGER, "merge job count");
  if (gate?.jobCount > jobChecks.length) {
    validateJobs(jobChecks);
    a.gaps.push(`${ref}:partial-job-list`);
    jobChecks = jobChecks.filter(j => j.conclusion === "failure");
  }
  a.merges.push({
    ref, repo: gate?.repo ?? repo, id, atMerge: event !== null, checks: gate?.checks ?? null,
    head: gate?.head ?? null, jobChecks,
    review: gate?.review ?? null, author,
    reviewer: reviewer && (reviewer === "You" || reviewer === author || people.some(p => p.id === reviewer)) ? reviewer : null,
    reviewRef: approval?.ref ?? null, pin: event?.H ?? null, reviewedPin: approval?.pin ?? null,
  });
}

function town(a, data, path) {
  expect(isObject(data) && ["name", "branch", "pulls", "agents", "runs", "issues", "flows", "entities"].some(k => k in data),
    "expected a repository state, trace or episode report");
  const raw = !Array.isArray(data.entities);
  const model = raw ? normalize(data) : data;
  expect(text(model.name), "town name");
  design(a, model, path, {}, raw ? data : null);
  const pulls = raw ? model.entities.filter(e => e.kind === "pull") : model.entities;
  for (const [i, e] of pulls.entries()) if (e.kind === "pull") {
    if (e.state === "merged") merge(a, `${path}/${raw ? "pulls" : "entities"}/${i}`, model.name, e.id, mergeFacts(model, e));
    else a.excluded.unmergedPulls++;
  }
}

const pushKey = ({ repo, head, by }) => JSON.stringify([repo, head, by]);

function monitor(a, receipts) {
  const proofs = new Map(), approvals = new Map(), triggered = new Map(), completed = new Map();
  expect(Array.isArray(receipts), "expected an array of push receipts");
  for (const receipt of receipts) {
    fields(receipt, pushFields, "receipt");
    const row = { jobChecks: [], ...receipt };
    validatePush(row);
    expect(text(row.by) && !proofs.has(pushKey(row)), "anonymous or duplicate receipt");
    proofs.set(pushKey(row), row);
  }
  function event(e, ref, repo, branch, people = []) {
    expect(text(e?.type), ref);
    const id = e.id;
    if (e.type === "pull:reviewed") {
      expect(text(id) && ["approved", "changes"].includes(e.verdict) && optional(e.H ?? null, pin), ref);
      if (e.verdict === "approved") approvals.set(id, { ref, by: e.by, pin: e.H });
      else approvals.delete(id);
    } else if (e.type === "pull:merged") {
      merge(a, ref, repo, id, e.gate, people, e, approvals.get(id));
      approvals.delete(id);
    } else if (["pull:repaired", "pull:edited", "pull:closed", "pull:built", "pull:revised", "pull:specification",
      "entity:removed", "entity:added"].includes(e.type) ||
      e.type === "entity:changed" && e.kind === "pull" && (e.changed.includes("work") || e.previous?.state === "closed")) {
      approvals.delete(id);
    } else if (e.type === "git:commit-push") {
      expect(text(e.branch) && text(e.head), ref);
      if (!branch) { a.excluded.unclassifiedPushes++; a.gaps.push(`${ref}:unknown-default-branch`); return; }
      if (e.branch !== branch) { a.excluded.nonDefaultPushes++; return; }
      const push = { repo, head: e.head, by: e.by || null };
      const key = pushKey(push);
      a.pushes.push({ ref, ...push, checks: null, jobChecks: [], authorized: null, verified: null, approved: null, linked: null, ...proofs.get(key) });
      proofs.delete(key);
    } else if (["workflow:triggered", "workflow:completed", "workflow:delivered"].includes(e.type)) {
      if (e.type === "workflow:delivered" && e.output === "session") { a.excluded.sessionDeliveries++; return; }
      const agent = e.type === "workflow:delivered" ? e.agent : id;
      expect(text(agent) && positive(e.runId), ref);
      const key = JSON.stringify([agent, e.runId]);
      if (e.type === "workflow:triggered") {
        expect(!triggered.has(key) && !completed.has(key) && list(e.configured, text), ref);
        triggered.set(key, { ref, configured: e.configured });
      } else if (e.type === "workflow:completed") {
        expect(!completed.has(key) && bool(e.failed) && Array.isArray(e.outputs), ref);
        const outputs = e.outputs.map(o => [o.output, o.target]);
        expect(list(outputs, pair), ref);
        completed.set(key, { ref, outputs, failed: e.failed });
      } else {
        const start = triggered.get(key), end = completed.get(key);
        a.deliveries.push({ ref, agent, runId: e.runId, output: e.output, target: e.target,
          configured: start?.configured ?? null, triggerRef: start?.ref ?? null,
          failed: end?.failed ?? null, outputs: end?.outputs ?? null, completionRef: end?.ref ?? null });
      }
    }
  }
  return { event, proofs };
}

// Only events seen while the local monitor was running can replace a snapshot.
export function addActivity(a, model, { items, limited }) {
  a.source = "monitor";
  const watcher = monitor(a, []);
  const snapshots = a.merges;
  a.merges = [];
  for (const [i, { event, branch, people }] of items.entries())
    watcher.event(event, `/activity/${i}`, model.name, branch, people);
  const observed = new Set(a.merges.map(m => JSON.stringify([m.repo, m.id, m.head])));
  for (const m of snapshots) if (!observed.has(JSON.stringify([m.repo, m.id, m.head]))) a.merges.push(m);
  if (limited) a.gaps.push("monitor:bounded-history");
}

function trace(a, input, watcher) {
  const recording = input.replay ?? input;
  expect(recording.version === 1 && Array.isArray(recording.frames), "trace version");
  whole(recording.frames.length, 1, 2000, "trace length");
  const diagnoseComplete = input.complete ?? null;
  if (recording.reason !== "stopped" || diagnoseComplete === false) a.gaps.push("trace:incomplete");
  const designState = {}, repo = recording.frames[0]?.model?.name;
  let prior = new Map(), lastFrame = -1, time = -1;
  for (const [i, cut] of recording.frames.entries()) {
    const path = `${input.replay ? "/replay" : ""}/frames/${i}`, { events, model } = cut;
    expect(Number.isSafeInteger(cut.frame) && cut.frame >= 0 && cut.frame >= lastFrame && Number.isFinite(cut.time) && cut.time >= 0 && cut.time >= time &&
      Array.isArray(events) && text(repo) && model?.name === repo && Array.isArray(model.entities), path);
    lastFrame = cut.frame;
    time = cut.time;
    if (cut.errors?.length && !a.gaps.includes("trace:errors")) a.gaps.push("trace:errors");
    design(a, model, `${path}/model`, designState);
    const pulls = new Map(model.entities.filter(e => e.kind === "pull").map(e => [e.id, e]));
    // A merge visible at the end of this tick may be dispatched next tick.
    // Only the event carries gate-time facts; don't also count its snapshot.
    const next = recording.frames[i + 1];
    const merged = new Set();
    if (next?.frame === cut.frame + 1) for (const e of next.events) if (e.type === "pull:merged") merged.add(e.id);
    for (const [j, e] of events.entries()) {
      watcher.event(e, `${path}/events/${j}`, repo, model.branch?.label, model.people);
      if (e.type === "pull:merged") merged.add(e.id);
    }
    for (const [j, e] of model.entities.entries()) {
      if (e.kind !== "pull" || e.state !== "merged" || merged.has(e.id) || prior.get(e.id)?.state === "merged") continue;
      merge(a, `${path}/model/entities/${j}`, repo, e.id, mergeFacts(model, e));
    }
    prior = pulls;
  }
  a.recording = { firstTime: recording.frames[0].time, lastTime: time, frames: recording.frames.length,
    trigger: recording.root?.type ?? null, reason: recording.reason ?? null, diagnoseComplete };
  a.excluded.unmergedPulls = [...prior.values()].filter(e => e.state !== "merged").length;
}

export function toEvidence(input, { routes = null, receipts = [], policy = {}, reviews = [] } = {}) {
  expect(isObject(input) || Array.isArray(input), "expected a JSON object or provenance array");
  expect(isObject(policy), "policy must be an object");
  const profile = { requiredChecks: [], expectedChanges: [], ghec: null, ...policy };
  const a = { schema, source: "town", gaps: [], routes, merges: [], pushes: [], deliveries: [], jobs: [], graphs: [], access: [],
    policy: profile, recording: null, providerReports: providerReports(profile.ghec, reviews),
    excluded: { unmergedPulls: 0, nonDefaultPushes: 0, unclassifiedPushes: 0, sessionDeliveries: 0 } };
  const watcher = monitor(a, receipts);
  if (Array.isArray(input)) {
    a.source = "provenance";
    provenance(a, input);
  } else if ("replay" in input || "frames" in input) {
    a.source = "trace";
    trace(a, input, watcher);
  } else if ("episodes" in input) {
    a.source = "episodes";
    episodes(a, input);
  } else if (isObject(input.events) && "items" in input.events) {
    a.source = "diagnostic";
    expect(text(input.state?.repo) && Array.isArray(input.events.items), "City diagnostic");
    expect(text(input.state.id) && input.state.id === input.events.city, "diagnostic state and events must describe the same city");
    a.gaps.push("diagnostic:bounded-history");
    const items = input.events.items;
    for (let i = items.length - 1; i >= 0; i--) watcher.event(items[i], `/events/items/${i}`, input.state.repo, null);
  } else town(a, input.data ?? input, input.data ? "/data" : "");
  expect(!watcher.proofs.size, "receipt does not match a default-branch push");
  return validateEvidence(a);
}
