import { matchesPatterns } from "./action-language.js";
import { fail, hash } from "./util.js";

export const azurePipelines = Object.freeze({ provider: "azure-pipelines", app: "azure-pipelines",
  context: "integration-tests", workflow: "integration", triggers: ["pull_request"], queue: 60, duration: 120 });

// This queue models delivery, not Actions capacity. A lost terminal message
// leaves a pending receipt; only a new publication can change that.
export function createProviders(seed, publish, saved) {
  const providers = new Map(), pending = new Map(saved?.pending);
  let serial = saved?.serial ?? 0;
  function register(input) {
    const config = { queue: 0, duration: 1, delay: 0, reliability: 1, loss: 0, cost: 0,
      triggers: ["pull_request"], app: input.provider, ...structuredClone(input) };
    const { provider, app, context, queue, duration, delay, reliability, loss, cost, triggers, paths } = config;
    const names = list => Array.isArray(list) && list.length && list.every(s => typeof s === "string" && s.trim() && s.length <= 512);
    if (!names([provider, app, context, config.workflow ?? context]) || !names(triggers) || paths && !names(paths) ||
        ![queue, duration, delay, reliability, loss, cost].every(n => Number.isFinite(n) && n >= 0) ||
        reliability > 1 || loss > 1 || provider === "github-actions") fail("Invalid synthetic check provider");
    const key = JSON.stringify([provider, app, context, config.workflow]);
    if (providers.has(key)) fail("Duplicate check provider");
    providers.set(key, config);
    return key;
  }
  for (const config of saved?.providers ?? []) register(config);
  function cancel(execution, now) {
    const request = pending.get(execution);
    if (!request || now >= request.end) return false;
    pending.delete(execution);
    publish({ ...request.row, status: "completed", conclusion: "cancelled", completedAt: now });
    return true;
  }
  function trigger(target, activity, files, now) {
    const executions = [];
    for (const [key, config] of providers) {
      const { provider, app, context, workflow, triggers, paths, capacity, cost } = config;
      if (config.cancelSuperseded) for (const [id, prior] of pending) {
        const old = prior.row;
        if (prior.key === key && old.repository === target.repository && old.subject === target.subject &&
            old.target === target.target && (old.head !== target.head || old.mergeSha !== target.mergeSha)) cancel(id, now);
      }
      if (!triggers.includes(activity) && !(activity !== "ready_for_review" && triggers.includes(target.subject)) ||
          paths && !files.some(f => matchesPatterns(paths, f))) continue;
      const sequence = ++serial, execution = `external:${sequence}`, start = now + config.queue, end = start + config.duration;
      const draw = label => hash(JSON.stringify([seed, key, target, sequence, label]));
      const row = { ...target, provider, app, context, workflow, execution, sequence, requestedAt: now,
        status: "queued", ...(capacity && { evidence: { capacity } }) };
      pending.set(execution, { key, row, start, end, report: end + config.delay, cost,
        outcome: draw("outcome") < config.reliability ? "success" : "failure", lost: draw("delivery") < config.loss });
      publish(row);
      executions.push(execution);
    }
    return executions;
  }
  function advance(now) {
    for (const [id, request] of pending) {
      const { row, start, end, report, outcome, lost, cost } = request;
      if (now < start) continue;
      if (row.status === "queued") {
        Object.assign(row, { startedAt: start, status: "in_progress" });
        publish(row);
      }
      if (now < report) continue;
      pending.delete(id);
      if (!lost) publish({ ...row, status: "completed", conclusion: outcome, completedAt: end, cost,
        evidence: { ...row.evidence, reportedAt: report } });
    }
  }
  function nextTime() {
    let next = Infinity;
    for (const request of pending.values())
      next = Math.min(next, request.row.status === "queued" ? request.start : request.report);
    return next;
  }
  return { register, trigger, advance, cancel, nextTime,
    save: () => structuredClone({ providers: [...providers.values()], pending: [...pending], serial }) };
}
