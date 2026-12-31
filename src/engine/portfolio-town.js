import { createWorld } from "./world.js";
import { portable } from "./checkpoint.js";
import { blockingFailure, checksAllowMerge } from "./checks.js";
import { toState } from "./workflow.js";
import { AVATARS } from "./catalog.js";
import { STARTERS } from "./playbooks/manifest.js";
import { calendarFor, onDuty } from "./playbooks/calendar.js";
import { fail } from "./util.js";

// Each board keeps its own Git history and playbook clock. Only the coordinator
// can grant a resident time; the local board cannot mint additional labor.
export function portfolioTown(repo, seed, saved, enterprise = false) {
  const { residents, simulation } = repo.town;
  const { continuation, id, current: prior, ...domains } = saved ?? {};
  let current = prior ?? null, leased = null, access, task;
  const lease = {
    available: id => id === leased,
    permits(id, action) {
      if (action === "review") return id !== current?.author;
      if (action === "delegate" || action === "code") return id === current?.author &&
        (action === "delegate") === (task?.execution?.method === "delegate");
      return id === current?.author;
    },
    agentAvailable: () => !!current?.agentLease,
    required: () => current?.required,
    canLand(p) {
      if (!task || (task.execution?.method === "delegate" ? p.sponsor : p.author) !== task.actor) return false;
      const pull = world.model.byId.get(p.id);
      if (pull.closes !== current.issue || !checksAllowMerge(pull)) return false;
      const evidence = { ...task, passedChecks: passedChecks() };
      if (!access.canMerge(task.actor, evidence, p.votes)) return false;
      current.votes = [...p.votes];
      return true;
    },
  };
  const data = {
    name: `${repo.org ?? "independent"}/${repo.id}`, host: false,
    people: residents.map((id, i) => ({ id, avatar: AVATARS[i % AVATARS.length] })),
    runs: [{ id: "portfolio-ci", workflow: { on: ["pull_request", "merge_group"], jobs: ["build", "test"] } }],
  };
  if (saved && (!continuation || id !== repo.id)) fail("Missing leased town checkpoint");
  const world = createWorld(data, {
    seed: JSON.stringify([seed, repo.id]), defaultScript: "idle", closedIssueRetentionDays: 0,
    simulation: { ...simulation, runnerSlots: 1 },
  }, { portfolioLease: lease, checkpoint: saved && { ...continuation, domains } });
  let usage = world.actions.service;
  const passedChecks = () => {
    const rows = pullFor()?.checkObservations ?? [];
    const passed = rows.filter(r => r.conclusion === "success").map(r => r.context);
    return passed.length ? ["ci", ...new Set(passed)] : [];
  };
  if (!saved) for (const action of ["code", "repair", "review", ...enterprise ? ["delegate"] : []])
    world.playbooks.enable(STARTERS.find(book => book.id === `town.${action}`), residents);

  function admit(w, required) {
    if (current) return current.id === w.id;
    const issue = `task-${w.id}-${w.revision ?? 1}`;
    const rows = toState(world.model);
    const operations = w.operations ?? (simulation?.architecture && w.component &&
      [{ type: "implementation", component: w.component }]);
    rows.issues.push({ id: issue, title: w.title ?? w.id, work: { assigneeId: w.actor,
      ...(operations && { operations }), ...(simulation?.architecture && w.component && { regions: [w.component] }) } });
    world.update(rows);
    current = { id: w.id, author: w.actor, issue, required: Math.max(required, simulation?.requiredReviewers ?? 0), votes: [] };
    return true;
  }
  const pullFor = () => world.model.entities.find(e => e.kind === "pull" && e.closes === current.issue);
  function enqueue(w, governance, by) {
    if (current?.id !== w.id || !current.pull || !simulation?.mergeQueue) return false;
    task = w;
    access = governance;
    try {
      const status = world.queueStatus(current.pull);
      return status?.ready && !status.queued && world.addToMergeQueue(current.pull, status.H, by);
    } finally {
      task = null;
    }
  }
  function invalidate(id) {
    if (current?.id !== id) return;
    const rows = toState(world.model);
    rows.pulls = rows.pulls.filter(p => p.closes !== current.issue);
    rows.issues = rows.issues.filter(issue => issue.id !== current.issue);
    world.update(rows);
    current = null;
  }
  function candidates(w) {
    const now = world.playbooks.snapshot().now;
    const available = id => onDuty(now, calendarFor(world.game.simulation, id));
    const pull = pullFor();
    if (!pull || blockingFailure(pull) || pull.review === "changes" || pull.conflict) return available(w.actor) ? [w.actor] : [];
    if (!checksAllowMerge(pull)) return [];
    const { owners, findings, votes } = world.playbooks.inspect(pull.id);
    if (owners.includes(w.actor) || findings.some(finding => finding.blocking)) return available(w.actor) ? [w.actor] : [];
    return (w.reviewers ?? []).filter(id => available(id) && id !== w.actor && !votes.includes(id) && (!owners.length || owners.includes(id)));
  }
  function advance(w, governance, emit) {
    task = w;
    access = governance;
    const prior = world.playbooks.snapshot().runners;
    // 25 native frames at 30 Hz correspond to one simulated playbook hour.
    for (let frame = 0; frame < 25; frame++) world.step();
    leased = null;
    if (current) delete current.agentLease;
    if (world.errors.length) fail(world.errors[0].message);
    const after = world.playbooks.snapshot().runners;
    for (const [kind, row] of Object.entries(after)) {
      if (row.completed !== prior[kind].completed)
        emit("town-check", w, { kind, completed: row.completed - prior[kind].completed, failed: row.failed - prior[kind].failed });
    }
    if (current) {
      const pull = pullFor();
      if (pull && current.pull !== pull.id) {
        current.pull = pull.id;
        if (w.execution) w.execution.stage = "submitted";
        emit("town-pull", w, { pull: pull.id, actor: w.actor });
      }
      if (pull?.state === "merged") {
        w.approvals = current.votes;
        w.passedChecks = passedChecks();
        w.remaining = 0;
        w.phase = "review";
        emit("town-merge", w, { pull: pull.id, reviewers: [...current.votes] });
        current = null;
      }
    }
    task = null;
    const total = world.actions.service;
    const seconds = total - usage;
    usage = total;
    return seconds;
  }
  return {
    admit, candidates, advance, invalidate, enqueue, lease(id) { leased = id; },
    leaseAgent() { current.agentLease = true; },
    architecture: () => simulation?.architecture ? world.playbooks.snapshot().architecture : null,
    deliberation: () => world.playbooks.deliberationMetrics(),
    get active() { return current?.id; },
    save() {
      if (task || leased) fail("Cannot checkpoint a partial portfolio slot");
      const { domains, ...continuation } = world.checkpoint();
      return { id: repo.id, current: portable(current), continuation, ...domains };
    },
  };
}
