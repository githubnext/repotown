import { createCheckStore, evaluateChecks, projectPull, pullTarget } from "./checks.js";
import { createProviders } from "./check-providers.js";
import { checkProvenance, investigateChecks } from "./check-evidence.js";
import { fail } from "./util.js";

export function createCheckService(host, clock, saved) {
  const store = createCheckStore(saved?.observations);
  const waits = new Map(saved?.waits), dirty = new Set();
  const retired = saved?.retired ?? [];
  const groups = new Set(saved?.groups);
  let groupVersion = 0;
  const promotions = new Map(saved?.promotions);
  const providers = createProviders(host.seed, publish, saved?.providers);
  const pull = id => {
    const e = host.model.byId.get(id);
    if (e?.kind !== "pull") fail(`Unknown check target ${id}`);
    return e;
  };
  const targetOf = id => pullTarget(host.model.name, pull(id));
  function publish(input) {
    if (input.subject === "merge_group" && !groups.has(input.target) &&
        !retired.some(r => r.subject === input.subject && r.target === input.target)) return false;
    const row = store.publish(input);
    if (!row) return false;
    if (row.subject === "pull_request") dirty.add(row.target);
    else {
      if (row.subject === "merge_group") groupVersion++;
      store.retain(row);
      if (row.subject === "commit" && !retired.some(r => r.subject === "commit" &&
          r.repository === row.repository && r.target === row.target))
        retire({ repository: row.repository, target: row.target, subject: row.subject });
    }
    host.emit("check:observed", { target: row.target, observation: row });
    return true;
  }
  function flush() {
    providers.advance(clock());
    for (const id of dirty) if (host.model.byId.get(id)?.kind !== "pull") {
      store.clear({ repository: host.model.name, subject: "pull_request", target: id });
      dirty.delete(id);
    }
    if (dirty.size) host.edit(() => {});
  }
  function decide(target, policy, options = {}) {
    return evaluateChecks(target, store.rows(target), policy, options);
  }
  function project(model, e, old, activity) {
    const target = pullTarget(model.name, e);
    if (activity) {
      if (activity === "ready_for_review" && old.checks === "failure" && !old.checkObservations?.length)
        publish({ ...target, provider: "import", context: "CI", execution: "draft", requestedAt: clock(),
          completedAt: clock(), status: "completed", conclusion: "failure" });
      providers.trigger(target, activity, e.work?.files?.map(f => f.path) ?? [], clock());
    }
    const changed = dirty.delete(e.id);
    store.retain(target);
    const rows = store.rows(target);
    if (!rows.length && !e.requiredChecks) return e;
    const result = { ...e };
    const decision = projectPull(result, target, rows);
    if (decision.current.some(r => r.provider === "import" && r.conclusion === "failure")) result.checks = "failure";
    if (changed || activity || JSON.stringify(old?.requiredChecks) !== JSON.stringify(e.requiredChecks))
      host.emit("check:decision", { target: e.id, head: target.head, eligible: decision.eligible,
        observations: decision.current.map(r => r.id), reasons: decision.reasons });
    if (e.requiredChecks) {
      const now = clock();
      let wait = waits.get(e.id);
      if (!wait || wait.head !== target.head || wait.mergeSha !== target.mergeSha) {
        wait = { ...target, at: now, waiting: 0, blocked: 0 };
        waits.set(e.id, wait);
      }
      if (wait.pending) wait.waiting += now - wait.at;
      if (wait.alone) wait.blocked += now - wait.at;
      wait.at = now;
      wait.pending = !decision.eligible && ["open", "draft"].includes(e.state);
      wait.alone = wait.pending && e.state === "open" && !e.stack.blocked;
      if (e.state === "merged") wait.mergedAt ??= now;
    }
    return result;
  }
  function forget(e, repository) {
    dirty.delete(e.id);
    store.clear(pullTarget(repository, e));
    waits.delete(e.id);
    promotions.delete(e.id);
  }
  function retire(target) {
    if (target.subject === "merge_group") groups.delete(target.target);
    retired.push(target);
    if (retired.length > 32) store.clear(retired.shift());
  }
  function jobChecks(e) {
    const head = e.work?.head ?? e.sourceMerge?.head;
    if (!head) return [];
    return decide(targetOf(e.id), e).current.filter(r => r.provider === "github-actions" &&
      r.app === "github-actions" && r.evidence?.known).map(r => Object.freeze({
      workflow: r.workflow, job: r.job, execution: r.evidence.key, head,
      conclusion: r.conclusion === "timed_out" ? "failure" : r.conclusion,
    }));
  }
  function trigger(target, activity, files) {
    if (target.subject === "merge_group") groups.add(target.target);
    return providers.trigger(target, activity, files, clock());
  }
  function metrics(id) {
    const target = targetOf(id), rows = store.rows(target), wait = waits.get(id);
    return checkMetrics(evaluateChecks(target, rows, pull(id)), wait, clock());
  }
  function promotion(e, group) {
    if (!e.requiredChecks && !e.checkObservations?.length) return;
    const target = targetOf(e.id);
    const { current, eligible, reasons } = decide(target, e);
    const groupChecks = group ? decide(group, e).current : [];
    promotions.set(e.id, { target, decision: { current, eligible, reasons, groupChecks }, at: clock() });
  }
  function provenance(id) {
    const gate = promotions.get(id);
    if (gate) return checkProvenance(gate.target, gate.decision, gate.at, true);
    const target = targetOf(id);
    return checkProvenance(target, decide(target, pull(id)), clock());
  }
  if (!saved) for (const e of host.model.entities) if (e.kind === "pull") {
    for (const row of e.checkObservations ?? []) if (row.status === "completed" || !row.evidence?.board) store.publish(row);
    if (e.requiredChecks) project(host.model, e, null, null);
  }
  return { publish, project, forget, flush, decide, jobChecks, trigger, nextTime: providers.nextTime,
    get groupVersion() { return groupVersion; },
    retire, promotion, save: () => ({ observations: store.snapshot(), waits: [...waits], retired, groups: [...groups],
      promotions: [...promotions], providers: providers.save() }),
    api: { register: providers.register, target: targetOf, metrics, provenance,
      investigate: (id, policy = {}) => investigateChecks(provenance(id), policy, host.seed),
      observations: target => store.rows(typeof target === "string" ? targetOf(target) : target),
      decision: (id, options) => decide(targetOf(id), pull(id), options),
      publish(row) {
        if (row.provider === "github-actions") fail("Actions owns this publisher");
        if ((row.evidence?.reportedAt ?? row.completedAt ?? row.startedAt ?? row.requestedAt) > clock())
          fail("Check notification is in the future");
        if (row.subject === "pull_request" && row.repository !== targetOf(row.target).repository)
          fail("Check repository does not match pull");
        const changed = publish(row);
        flush();
        return changed;
      },
      cancel(id) { const changed = providers.cancel(id, clock()); flush(); return changed; },
    } };
}

export function checkMetrics(decision, wait, now) {
  const providers = new Map(), current = decision.current[0];
  const rows = [...decision.current, ...decision.superseded.filter(r => r.head === current?.head && r.mergeSha === current.mergeSha)];
  for (const r of rows) {
    if (!providers.has(r.provider)) providers.set(r.provider, { attempts: 0, queueSeconds: 0, executionSeconds: 0, cost: 0 });
    const p = providers.get(r.provider);
    p.attempts++;
    p.cost += r.cost;
    if (r.startedAt != null) {
      p.queueSeconds += r.startedAt - r.requestedAt;
      p.executionSeconds += (r.completedAt ?? now) - r.startedAt;
    }
  }
  const required = [...decision.satisfied, ...decision.failed, ...decision.pending].flatMap(r => r.observations);
  const finished = r => r.evidence?.reportedAt ?? r.completedAt ?? now;
  const last = required.sort((a, b) => finished(b) - finished(a))[0];
  return { providers: Object.fromEntries(providers), missing: decision.missing.length,
    stale: decision.superseded.length + decision.current.filter(r => r.conclusion === "stale").length,
    optionalFailures: decision.optionalFailures.length, blockingFailures: decision.failed.length,
    rerunAmplification: decision.current.length ? rows.length / decision.current.length : 0,
    costPerValidatedRevision: decision.eligible && decision.current.length ? rows.reduce((sum, r) => sum + r.cost, 0) : null,
    criticalProvider: decision.missing[0]?.provider ?? last?.provider ?? null,
    waitingSeconds: (wait?.waiting ?? 0) + (wait?.pending ? now - wait.at : 0),
    blockedSeconds: (wait?.blocked ?? 0) + (wait?.alone ? now - wait.at : 0) };
}
