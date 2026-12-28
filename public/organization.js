import { workflowCI } from "./engine/modules/actions.js";
import { DAY } from "./engine/modules/economy.js";
import { headOf } from "./engine/modules/playbooks/settings.js";

const roles = ["label", "reply", "review", "test", "repair"];
const outputs = { "add-labels": "label", "add-comment": "reply" };
const ratio = (a, b) => b ? a / b : null;
const money = n => Math.round(n * 100) / 100;
export const measurementVersion = 2;
const intake = r => r.label && (!r.reply || r.comment);
const done = r => r.merge && intake(r);
const qualified = r => done(r) && r.tested;
const automatic = r => qualified(r) && r.merge === "team" && r.review === "team" && r.label === "workflow" &&
  (!r.reply || r.comment === "workflow") && !r.touched;
const humanService = actor => actor === "manual" || actor === "assisted";
const factoryService = actor => actor === "workflow" || actor === "dispatched" || actor === "other";
const classified = (r, labels) => r.issue === "welcome" ? labels.includes("documentation") : labels.length > 0;

// Only successful command roots count. In particular, a queue dispatch also emits
// workflow:triggered, and one assignment can change several playbooks.
export function intervention(e, maintenance = false, correction = false) {
  if (e.by !== "You" || e.secondary || e.from || e.agent && e.type === "comment:added") return null;
  switch (e.type) {
    case "issue:filed": case "issue:edited":
      if (e.assignee && (e.type === "issue:filed" || e.changed.includes("assignee"))) return "delegation";
      return correction ? "recovery" : "direct";
    case "comment:added": return correction ? "recovery" : "direct";
    case "pull:built": case "pull:edited": case "pull:ready": case "pull:reviewed": case "pull:merged":
    case "pull:closed": case "merge_queue:requested": case "merge_queue:removed": case "release:published":
    case "dependency:upgraded": case "advisory:changed": case "repo:starred": return "direct";
    case "pull:repaired": case "pull:revised": return "recovery";
    case "workflow:changed": case "playbook:pinned": case "playbook:capacity": case "team:changed":
    case "playbook:requirement-changed": return maintenance ? "maintenance" : "configuration";
    case "playbook:enabled": return maintenance ? "maintenance" : "delegation";
    case "playbook:disabled": return "maintenance";
    case "session:requested": return "delegation";
    case "workflow:triggered": case "actions:dispatched":
      return e.trigger === "workflow_dispatch" ? "delegation" : null;
    case "organization:audit": case "agent:steered": case "session:replied": case "queue:cancelled":
    case "production:hold": case "production:oncall": return "supervision";
    default: return null;
  }
}

/** One obligation per contribution and responsibility, even after retries or duplicate deliveries.
 * @param {{assisted?: (role: string, row: {issue: string, pull: string}) => boolean,
 *   replyDay?: number, consumeReplyHint?: () => boolean, onPolicy?: (id: string, label: boolean, adapted: boolean) => void,
 *   onEvidence?: (activity: string, row: {domain: string, reply: boolean, size?: number}, target: string, consequence: string, success: boolean) => void,
 *   mastery?: ReturnType<typeof import("./mastery.js").createMastery>}} [options] */
export function observeOrganization(world, tape, options = {}) {
  const { assisted = () => false, mastery } = options;
  const rows = [], byId = new Map();
  function add(batch) {
    for (const input of batch) {
      if (byId.has(input.issue) || byId.has(input.pull)) throw new Error("Duplicate contribution");
      const row = { ...input, failures: new Set(), attempts: new Set(), corrections: new Set() };
      rows.push(row);
      byId.set(row.issue, row);
      byId.set(row.pull, row);
    }
    rows.sort((a, b) => a.day - b.day);
  }
  add(tape);
  const dayFrames = Math.round(DAY / world.game.step);
  const changed = new Map(), daily = [], audits = new Map();
  const running = new Map(), intervals = new Map(), reviewers = new Set();
  const agents = () => world.model.entities.filter(e => e.kind === "agent" && e.workflow.on === "issues");
  const policies = new Map(agents().map(e => [e.id, {
    reply: e.workflow.outputs.includes("add-comment"), configured: false, adapted: false, hinted: false,
  }]));
  const costs = Object.fromEntries(roles.map(role => [role, { setup: 0, maintenance: 0, credits: 0 }]));
  const affected = e => e?.kind === "run" ? ["test"] : (e?.workflow?.outputs ?? []).map(id => outputs[id]).filter(Boolean);
  for (const e of world.model.entities) if (e.kind === "agent" || e.kind === "run") changed.set(e.id, affected(e));
  for (const b of world.playbooks.entries()) if (b.enabled) {
    changed.set(b.manifest.id, b.manifest.contributes.map(c => c.rule?.action.id).filter(id => roles.includes(id)));
  }
  const operations = { direct: 0, configuration: 0, maintenance: 0, recovery: 0, delegation: 0, supervision: 0 };
  let interventions = 0, setup = 0, maintenance = 0, capital = 0, recoveryCredits = 0;
  let quiet = { start: 0, end: null };
  let streak = 0, autonomousDays = 0, day = 1, ended = false;
  const active = () => rows.filter(r => r.day <= day);
  const manual = () => rows.some(r => r.manual);
  function charge(kind) {
    interventions++;
    operations[kind]++;
    quiet.end = world.frame;
    quiet = { start: world.frame, end: null };
  }
  const off = world.on("*", e => {
    const row = byId.get(e.target || e.id);
    const key = e.type === "team:changed" ? "team" : e.type === "playbook:capacity" ? "runners" : e.id;
    const previousRoles = changed.get(key);
    const correction = e.type === "issue:edited" && e.changed.includes("labels") && row?.failures.has("label") ||
      e.type === "comment:added" && row?.issue === e.target && row?.failures.has("reply");
    const kind = intervention(e, !!previousRoles, correction);
    if (kind) charge(kind);
    const player = !!kind;
    function configure(assigned) {
      if (player) {
        if (previousRoles) maintenance++;
        else setup++;
      }
      if (e.by === "You") for (const role of new Set([...(previousRoles ?? []), ...assigned]))
        costs[role][previousRoles ? "maintenance" : "setup"]++;
      changed.set(key, assigned);
    }
    if (e.type === "workflow:changed") {
      const assigned = e.outputs ? e.outputs.map(id => outputs[id]).filter(Boolean) : affected(world.model.byId.get(e.id));
      const previous = policies.get(e.id);
      if (e.on === "issues") {
        const reply = assigned.includes("reply");
        const adapted = player && day >= options.replyDay && previous?.reply === false && reply;
        const configured = player && assigned.includes("label") && !previousRoles?.includes("label");
        if (player) options.onPolicy?.(e.id, configured, adapted);
        policies.set(e.id, { reply, configured,
          adapted, hinted: adapted && !!options.consumeReplyHint?.() });
      } else policies.delete(e.id);
      configure(assigned);
    }
    if (["playbook:enabled", "playbook:disabled", "playbook:pinned"].includes(e.type)) {
      if (e.id === "town.review") {
        reviewers.clear();
        if (e.by === "You") for (const id of e.developers ?? []) reviewers.add(id);
      }
      const book = world.playbooks.entries().find(b => b.manifest.id === e.id);
      configure((book?.manifest.contributes ?? []).map(c => c.rule?.action.id).filter(id => roles.includes(id)));
    }
    if (e.type === "team:changed") configure(["review", "repair"]);
    if (e.type === "playbook:capacity") configure(["test"]);
    if (e.type === "economy:charged" && e.reason) capital += e.aic;
    if (!row || row.day > day) return;
    const human = role => assisted(role, row) ? "assisted" : "manual";
    function evidence(activity, target, consequence, success = true, policy = false, hinted = false) {
      options.onEvidence?.(activity, row, target, consequence, success);
      mastery?.record({ activity, target, tick: world.frame, attempt: 0, success, consequence,
        domain: policy ? "policy" : row.domain,
        difficulty: policy ? (activity === "adapt-policy" ? 3 : 2) : row.reply ? 3 : row.size >= 25 ? 2 : 1,
        assistance: hinted || assisted(activity, row) ? "hint" : null });
    }
    if (player) row.touched = true;
    function correct(role) {
      row.attempts.add(role);
      if (row.failures.has(role)) row.corrections.add(role);
    }
    if (e.type === "entity:changed" && e.id === row.issue && e.changed.includes("labels") && row.label) {
      const issue = world.model.byId.get(row.issue);
      if (issue && !classified(row, issue.labels)) {
        row.label = null;
        row.failures.add("label");
      } else if (issue && factoryService(row.label) && !issue.labels.includes("agentic-workflow")) row.label = "team";
    }
    if (e.type === "issue:edited" && e.changed.includes("labels")) {
      if (player) correct("label");
      row.label = classified(row, e.labels) ? player ? human("label") : "team" : null;
      if (!row.label) row.failures.add("label");
      if (player && e.labels.length) evidence("intake", row.issue, row.label ? "classified" : "incorrect-label", !!row.label);
    }
    if (e.type === "comment:added" && !e.agent && e.by && e.target === row.issue) {
      if (player) correct("reply");
      row.comment ??= player ? human("reply") : "team";
    }
    if (e.type === "entity:changed" && e.id === row.pull && !row.merge) {
      if (e.previous.review === "approved") row.review = row.reviewHead = row.assignedHead = row.manualApproval = null;
      if (e.previous.checks === "success") row.head = null;
    }
    if (e.type === "pull:reviewed" && !row.merge) {
      row.attempts.add("review");
      row.review = e.verdict !== "approved" ? null : player ? human("review") : "team";
      row.manualApproval = player && row.review && humanService(row.label);
      row.reviewHead = e.H?.[1];
      if (!row.review || player) row.assignedHead = null;
    }
    if (e.type === "playbook:claimed" && e.action === "review") row.claimed ??= world.frame;
    if (e.type === "playbook:completed" && e.action === "review" && !row.merge) {
      row.attempts.add("review");
      if (e.result === "Approved") {
        row.review = "team";
        row.reviewHead = e.head;
        row.assignedHead = reviewers.has(e.owner) && e.rule === "town.review/review" ? e.head : null;
      }
    }
    const replaced = e.type === "playbook:replaced" || e.type === "entity:changed" && e.id === row.pull &&
      (e.changed.includes("work") || e.previous.state === "merged");
    if (replaced || ["playbook:rerequested", "pull:repaired", "pull:revised", "pull:edited", "pull:specification"].includes(e.type)) {
      row.head = row.review = row.reviewHead = row.assignedHead = row.manualApproval = row.tested = null;
      if (replaced) row.merge = row.repair = row.interval = row.governed = null;
    }
    if ((e.type === "pull:repaired" || e.type === "pull:revised") && row.failed) {
      row.repair = player ? human("repair") : "team";
      if (player) row.corrections.add("repair");
    }
    if (e.type === "playbook:checks" && !row.merge) {
      const pull = world.model.byId.get(row.pull);
      if (!pull || headOf(pull) !== e.head) return;
      row.head = e.testPassed && e.checks === "success" ? e.head : null;
      if (row.head || e.checks === "failure") {
        row.attempts.add("test");
        evidence("tests", row.pull, row.head ? "tested-head" : "failed-check", !!row.head);
      }
      if (e.checks === "failure") {
        row.failed = true;
        row.repair = null;
        row.failures.add("test");
      }
    }
    if (e.type === "pull:merged" && !row.merge && (player || e.by === "Developers" || e.by === "Merge queue")) {
      row.merge = player ? human("review") : "team";
      if (row.reviewHead !== e.H?.[1] && row.reviewHead != null) row.review = null;
      row.tested = !!row.head && row.head === e.H?.[1] && world.model.byId.get(row.pull)?.checks === "success";
      if (!row.tested) row.head = null;
      if (!player) {
        evidence("team", row.pull, "team-merge");
        if (row.review === "team" && row.assignedHead && row.assignedHead === e.H?.[1])
          evidence("assign-review", "town.review", "assigned-reviewer-landed-head", true, true);
      } else if (humanService(row.label) && row.manualApproval && humanService(row.review)) {
        row.manual = true;
        evidence("review", row.pull, "approved-and-merged");
      }
    }
    if (e.type === "workflow:triggered" && e.target === row.issue) {
      running.set(e.runId, { agent: e.id, row, trigger: e.trigger, configured: e.configured, policy: policies.get(e.id) });
    }
    const run = running.get(e.runId);
    if (e.type === "workflow:completed" && run?.row === row && run.agent === e.id && !run.pending) {
      const out = run.configured;
      run.pending = new Set(e.outputs.filter(o => o.target === row.issue).map(o => o.output));
      if (e.failed || !run.pending.size) running.delete(e.runId);
      if (e.failed || [...row.failures].some(role => out.some(id => outputs[id] === role))) recoveryCredits += e.aic;
      for (const id of out) {
        const role = outputs[id];
        if (!role) continue;
        costs[role].credits += e.aic / out.length;
        row.attempts.add(role);
        if (e.failed || !run.pending.has(id)) row.failures.add(role);
      }
    }
    if (e.type === "workflow:cancelled" && run?.row === row && !e.output) {
      for (const id of run.configured) if (outputs[id]) row.failures.add(outputs[id]);
      running.delete(e.runId);
    }
    if ((e.type === "workflow:delivered" || e.type === "workflow:cancelled") && run?.row === row &&
        run.agent === e.agent && e.target === row.issue && run.pending?.delete(e.output)) {
      if (!run.pending.size) running.delete(e.runId);
      const actor = run.trigger === "issues" ? "workflow" : run.trigger === "workflow_dispatch" ? "dispatched" : "other";
      const policy = actor === "workflow" && run.policy;
      if (e.type === "workflow:cancelled") {
        if (outputs[e.output]) row.failures.add(outputs[e.output]);
      } else if (e.output === "add-labels" && row.issue !== "welcome" && world.model.byId.get(row.issue)?.labels.includes("agentic-workflow")) {
        row.label ??= actor;
        if (actor === "workflow") evidence("triage", row.issue, "label-delivered");
        if (policy?.configured) evidence("configure-intake", e.agent, "configured-label-delivered", true, true);
      } else if (e.output === "add-comment" && !row.comment) {
        row.comment = actor;
        if (policy?.adapted) row.adapted = { id: e.agent, hinted: policy.hinted };
      }
    }
    if (row.reply && automatic(row) && !row.governed) {
      row.governed = true;
      if (manual() && quiet.start < (row.day - 1) * dayFrames) row.interval = quiet;
      evidence("govern", row.issue, "tested-merge-with-label-and-reply");
      if (row.adapted) evidence("adapt-policy", row.adapted.id, "revised-reply-policy-delivered", true, true, row.adapted.hinted);
    }
  });

  function service(r, role) {
    if (role === "reply") return r.comment;
    if (role === "review") return r.merge && r.review;
    if (role === "test") return r.tested && "workflow";
    if (role === "repair") return r.tested && r.repair;
    return r.label;
  }
  function responsibilities(board) {
    const installed = new Set(agents().flatMap(e => e.workflow.outputs.map(id => outputs[id])));
    if (workflowCI(world.model, "pull_request")?.test) installed.add("test");
    for (const b of world.playbooks.entries()) if (b.enabled)
      for (const c of b.manifest.contributes) if (c.rule) installed.add(c.rule.action.id);
    return Object.fromEntries(roles.map(role => {
      const eligible = active().filter(r => role === "reply" ? r.reply : role !== "repair" || r.failed);
      const count = fn => eligible.filter(fn).length;
      const served = count(r => service(r, role)), team = count(r => service(r, role) === "team");
      const workflow = count(r => service(r, role) === "workflow"), exceptions = count(r => r.failures.has(role));
      const corrections = count(r => r.corrections.has(role)), recovered = count(r => r.failures.has(role) && service(r, role));
      const manual = count(r => service(r, role) === "manual"), helped = count(r => service(r, role) === "assisted");
      const attempts = count(r => r.attempts.has(role) || r.failures.has(role) || service(r, role));
      const dispatched = count(r => service(r, role) === "dispatched"), other = count(r => service(r, role) === "other");
      const independent = team + workflow;
      const audited = audits.get(role) ?? 0;
      const duration = intervals.get(role)?.best ?? 0;
      let stage = workflow ? "automated" : team ? "delegated" : manual ? "manual" : helped ? "assisted" :
        dispatched ? "dispatched" : other ? "other" : "unobserved";
      if (team + workflow && audited) stage = "supervised";
      if (independent >= 2 && duration >= 2 && recovered === exceptions) {
        stage = audited && independent > audited && served === eligible.length ? "governed" : "autonomous";
      }
      return [role, { installed: installed.has(role), stage, eligible: eligible.length, served, manual, assisted: helped,
        team, workflow, dispatched, other, attempts, exceptions, corrections, recovered, audited, independent, duration,
        residentSeconds: role === "review" ? board?.stats.reviewSeconds ?? 0 : role === "repair" ? repairEffort(board) : 0,
        coverage: ratio(served, eligible.length), reliability: ratio(count(r => service(r, role) && !r.failures.has(role)), attempts),
        correctness: ratio(count(r => service(r, role) && qualified(r)), served),
        ...costs[role], credits: money(costs[role].credits) }];
    }));
  }
  function repairEffort(board) {
    return Math.round((board?.repairs ?? []).reduce((n, r) => n + r.humanMinutes, 0) * 60);
  }
  function counts() {
    const arrived = active(), count = fn => arrived.filter(fn).length, completed = count(done);
    const { wallet, spent, runs, failures: runFailures, stalledDays } = world.economy();
    const failures = count(r => r.failed), unresolved = count(r => r.failed && !r.head);
    const verifiedRepairs = count(r => r.repair && r.head);
    return { measurementVersion, arrived: arrived.length, completed, remaining: arrived.length - completed, qualified: count(qualified),
      delegated: count(r => done(r) && r.merge === "team"), automated: count(automatic),
      workflowCompleted: count(r => done(r) && factoryService(r.label) && (!r.reply || factoryService(r.comment))),
      manual: count(r => done(r) && r.merge !== "team"), interventions, setup, maintenance, recoveryOps: operations.recovery,
      operations: { ...operations }, failures, verifiedRepairs, unresolved,
      incompleteIntake: count(r => !intake(r)), recovered: count(r => r.failed && qualified(r)),
      missingLabels: count(r => !r.label), missingReplies: count(r => r.reply && !r.comment), open: count(r => !r.merge),
      wallet, spent, runs, runFailures, stalledDays, capital: money(capital), recoveryCredits: money(recoveryCredits) };
  }
  function roundMetrics() {
    const { arrived, open, completed, interventions, qualified, failures, verifiedRepairs, unresolved, incompleteIntake, recovered } = counts();
    const stretches = new Map();
    const autonomous = rows.filter(r => r.reply && automatic(r));
    for (const { interval } of autonomous) {
      if (interval && (interval.end ?? world.frame) - interval.start >= 2 * dayFrames)
        stretches.set(interval, (stretches.get(interval) ?? 0) + 1);
    }
    return { measurementVersion, arrived, merged: arrived - open, completed, interventions, qualified, failures,
      verifiedRepairs, unresolved, incompleteIntake, recovered, manual: Number(manual()),
      verified: rows.filter(r => r.merge === "team" && r.tested).length,
      triaged: rows.filter(r => r.label === "workflow").length, autonomous: autonomous.length,
      handsOff: Math.max(0, ...stretches.values()) };
  }
  function closeDay() {
    const current = counts(), previous = daily.at(-1);
    const quiet = current.interventions === (previous?.interventions ?? 0);
    streak = quiet && current.automated > (previous?.automated ?? 0) ? streak + 1 : 0;
    autonomousDays = Math.max(autonomousDays, streak);
    for (const [role, r] of Object.entries(responsibilities(world.playbooks.snapshot()))) {
      const last = intervals.get(role) ?? { count: 0, days: 0, best: 0 };
      const days = quiet && r.independent > last.count ? last.days + 1 : 0;
      intervals.set(role, { count: r.independent, days, best: Math.max(last.best, days) });
    }
    daily.push({ day, ...current, streak });
  }
  function snapshot() {
    const c = counts(), board = world.playbooks.snapshot(), stats = board?.stats;
    const repairSeconds = repairEffort(board);
    const residentSeconds = (stats?.reviewSeconds ?? 0) + repairSeconds;
    const reviewWaitTicks = active().filter(r => r.claimed || !r.merge).reduce((n, r) =>
      n + (r.claimed ?? world.frame) - (r.day - 1) * dayFrames, 0);
    const red = active().filter(r => !r.merge && world.model.byId.get(r.pull)?.checks === "failure").length;
    const blocked = active().find(r => !r.merge);
    const gap = active().find(r => (!r.label || r.reply && !r.comment) && world.model.byId.has(r.issue));
    const wait = blocked && world.playbooks.inspect(blocked.pull)?.reason;
    const economy = world.economy();
    const stalled = Number(economy.broken || Object.values(economy.factories).some(factory => factory.stalled));
    const bottlenecks = { red, reviews: c.open - red, labels: c.missingLabels, replies: c.missingReplies,
      runners: board?.runners.pr.capacityWait ?? 0, stalled };
    const bottleneck = Object.entries(bottlenecks).filter(([, n]) => n).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "none";
    const obligations = c.missingLabels + c.missingReplies + c.open;
    return { ...c, roles: responsibilities(board), autonomousDays, streak, obligations, red, bottleneck, bottlenecks,
      intakeGap: gap ? `${gap.issue}: needs ${!gap.label ? "a label" : "a reply"}` : null,
      runnerWait: board?.runners.pr.wait ?? 0, reviewWaitTicks,
      waiting: wait ? `${blocked.pull}: ${wait}` : null, residentSeconds, repairSeconds,
      operationsPerCompletion: ratio(c.interventions, c.completed), creditsPerCompletion: ratio(c.spent, c.completed),
      effortPerCompletion: ratio(residentSeconds, c.completed), delegatedRate: ratio(c.delegated, c.arrived),
      automatedRate: ratio(c.automated, c.arrived), backlogGrowth: c.remaining - (daily[0]?.remaining ?? 0),
      history: structuredClone(daily) };
  }
  function audit() {
    if (ended) return "The attempt is over.";
    charge(intervention({ type: "organization:audit", by: "You" }));
    for (const [role, r] of Object.entries(responsibilities(world.playbooks.snapshot())))
      if (r.independent && !audits.has(role)) audits.set(role, r.independent);
    return organizationText(snapshot());
  }
  const open = () => active().filter(r => !r.merge).map(r => ({ issue: r.issue, pull: r.pull, hand: humanService(r.label) }));
  function outcome(issue) {
    const row = byId.get(issue);
    if (!row || row.day > day) throw new Error("Unknown contribution");
    return { complete: !!done(row), qualified: !!qualified(row), automatic: !!automatic(row),
      delegated: !!done(row) && row.merge === "team", labeled: row.label === "workflow", reviewed: service(row, "review") === "team" };
  }
  return { snapshot, counts, roundMetrics, manual, open, closeDay, nextDay() { day++; }, audit, add, outcome, end() { ended = true; off(); } };
}

export function shadowAdvice(org, estimates) {
  const independent = Object.entries(estimates).filter(([, s]) =>
    Object.values(s.dimensions).some(d => d.independentSuccesses > 0)).map(([id]) => id);
  const health = ratio(org.qualified, org.arrived);
  const maturity = Object.fromEntries(Object.entries(org.roles).map(([id, r]) => [id, r.stage]));
  const signals = { health, independent, maturity, leverage: org.operationsPerCompletion, bottlenecks: org.bottlenecks };
  const missed = org.runFailures && (org.missingLabels || org.missingReplies);
  if (org.red || org.bottlenecks.stalled || missed || org.remaining > 3)
    return { signals, kind: "recovery", suggestion: org.red ? "Assign Repair findings; confirm a fresh green test." :
      org.bottlenecks.stalled || missed ? "Audit failed runs and the credit cap. Cover missed outputs." : "Compare reviewer coverage with the queue." };
  if (org.roles.label.manual || org.missingLabels || org.missingReplies || !org.roles.reply.installed)
    return { signals, kind: "automation", suggestion: "Compare manual intake with an Issues workflow that labels and replies." };
  return { signals, kind: "responsibility", suggestion: independent.length && org.qualified ?
    "Audit verified deliveries and plan capacity for the next burst." : "Verify a team merge against the tested head." };
}

export function responsibilityText(id, r) {
  const actors = [["manual", r.manual], ["assisted", r.assisted], ["developer", r.team], ["workflow", r.workflow],
    ["dispatched", r.dispatched], ["other workflow", r.other]]
    .filter(([, n]) => n).map(([actor, n]) => `${n} ${actor}`).join(", ");
  return `${id}: ${r.stage} · ${r.installed ? "installed" : "not installed"} · ${r.served}/${r.eligible} served` +
    `${actors ? ` (${actors})` : ""} · ${r.exceptions} exceptions · ${r.corrections} corrected`;
}

export function organizationText(s) {
  const previous = s.history.at(-1);
  const opportunity = !s.roles.review.installed && s.open ? "Assign Review open PRs to a resident." :
    s.bottlenecks.runners ? "Compare CI wait with runner capacity." : shadowAdvice(s, {}).suggestion;
  return [`${s.completed}/${s.arrived} complete · ${s.qualified} tested · ${s.manual} player merges · ${s.delegated} developer merges · ${s.workflowCompleted} workflow intake · ${s.automated} hands-off`,
    `${s.interventions} operations (${Object.entries(s.operations).map(([kind, n]) => `${n} ${kind}`).join(", ")}) · ${s.autonomousDays} consecutive hands-off days`,
    `${s.capital} setup + ${money(s.spent - s.capital)} operating AI Credits · ${Math.round(s.residentSeconds / 60)} resident minutes · ${s.runFailures}/${s.runs} failed runs`,
    `${s.remaining} unfinished · ${s.open} unmerged · ${s.missingLabels} missing labels · ${s.missingReplies} missing replies · ${s.red} red`,
    `PRs with failed checks: ${s.failures} · Unresolved: ${s.unresolved} · Verified fixes: ${s.verifiedRepairs} · Fully recovered: ${s.recovered} · Incomplete intake: ${s.incompleteIntake}`,
    ...(previous ? [`Day ${previous.day}: ${previous.completed} complete, ${previous.remaining} unfinished, ${previous.interventions} operations, ${previous.spent} credits spent.`] : []),
    ...Object.entries(s.roles).map(([id, r]) => responsibilityText(id, r)),
    `CI queue: ${s.bottlenecks.runners} waiting · ${Math.round(s.runnerWait / 60)} minutes accumulated wait`,
    ...[s.intakeGap, s.waiting].filter(Boolean),
    `Bottleneck: ${s.bottleneck}. ${opportunity}`].join("\n");
}

export function organizationReport(s, seed, day, director = null) {
  const metrics = ["completed", "qualified", "manual", "delegated", "workflowCompleted", "automated", "interventions", "setup", "maintenance",
    "recoveryOps", "capital", "spent", "recoveryCredits", "wallet", "runs", "runFailures", "remaining", "open",
    "missingLabels", "missingReplies", "incompleteIntake", "failures", "unresolved", "verifiedRepairs", "recovered", "streak"];
  const categories = Object.keys(s.operations);
  metrics.push(...categories.filter(k => k !== "maintenance" && k !== "recovery"));
  const samples = [...s.history.filter(d => d.day < day).slice(-3).map(d => ({ ...d })), { ...s, day }];
  const decision = director?.decisions.at(-1);
  if (decision && director.mode !== "off" && director.mode !== "fixed") {
    const axes = ["pressure", "capacity", "readiness", "recovery", "target"];
    metrics.unshift(...axes);
    for (const sample of samples) {
      const d = director.decisions.findLast(row => row.input.day === sample.day);
      for (const key of axes) sample[key] = d ? Math.round(100 * (key === "target" ? d.pace.target : d.estimates[key])) : null;
    }
  }
  const rows = metrics.flatMap(metric => {
    const valueOf = sample => Object.hasOwn(sample, metric) ? sample[metric] : sample.operations[metric];
    const peak = Math.max(...samples.map(valueOf));
    return samples.flatMap(sample => {
      const value = valueOf(sample), arm = sample.day === day ? "Now" : `End of day ${sample.day}`;
      if (value == null) return [];
      return [{ kind: "mean", arm, metric, value, peak }, { kind: "trial", arm, metric, value, seed }];
    });
  });
  const id = metrics.includes("pressure") ? `Director · ${decision.pace.phase} · ${s.bottleneck}` : "Organization · cumulative";
  return { id, steps: day, seeds: 1, metrics, rows: rows.map((row, i) => ({ id: String(i), ...row })) };
}
