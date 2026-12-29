import { campaignEvidence } from "./campaign-evidence.mjs";

export const simulatorRevision = "e19a77b04c6f7e961065594065085a05e27f87f9";

// The Actions runtime restarts each week. Never join two "run:1" receipts
// across that boundary, or project a workflow conclusion as a recovery.
export function securityEvidence(events, until, key) {
  const attempts = [], dashboard = [];
  for (const e of events) {
    if (e.stage !== "executed" || !e.worker || !e.seconds || e.hour > until) continue;
    const run = `${e.week}/${e.run}`;
    attempts.push({ "runtime-repository": e.repo, run, "run-attempt": 1, observedAt: e.hour,
      "started-at": Math.round(e.hour * 3600000 - e.seconds * 1000), "completed-at": Math.round(e.hour * 3600000) });
    dashboard.push({ repository: e.repo, run, attempt: 1, campaign: e.campaign, worker: e.worker,
      operation: `${e.week}/${e.dispatch}`, target: e.target, workflow: e.workflow, observedAt: e.hour,
      credits: e.credits, noop: e.outcome === "noop" });
  }
  return campaignEvidence({ version: 1, authorized: true, until, dashboard,
    batches: [{ source: "cao", authorized: true, observedAt: until, attempts }] }, key);
}

// A narrow, offline projection of one control snapshot, not a GitHub API.
export function simulatorSnapshot(input) {
  const { version, revision, memory, ledger, alerts, memberships, runs } = input;
  if (version !== 1 || revision !== simulatorRevision || memory != null && memory.version !== 1)
    throw Error("Unsupported security evidence mapping");
  const work = new Map(), transactions = new Set();
  let previous = null, time = 0;
  for (const tx of ledger ?? []) {
    if (tx.version !== 6 || !tx.id || transactions.has(tx.id) || tx.previous !== previous ||
      !Number.isSafeInteger(tx.at) || tx.at < time) throw Error("Invalid work queue chain");
    previous = tx.id;
    time = tx.at;
    transactions.add(tx.id);
    for (const { kind, work_id: id, claim_id: claim, dispatch_id: dispatch } of tx.operations) {
      const current = work.get(id);
      if (!id) throw Error("Missing work identity");
      if (kind === "Work" && !current) work.set(id, { state: "available" });
      else if (kind === "Claim" && current?.state === "available" && claim && dispatch)
        work.set(id, { state: "claimed", claim, dispatch });
      else if (kind === "ClaimCancellation" && current?.state === "claimed" && current.claim === claim)
        work.set(id, { state: "available" });
      else if (kind === "Completion" && current?.state === "claimed" && current.claim === claim && current.dispatch === dispatch)
        work.set(id, { state: "completed" });
      else throw Error("Inconsistent synthetic queue transition");
    }
  }
  return { considered: memory?.last_run.considered ?? null,
    deferred: memory?.last_run.decisions.filter(d => d.decision === "deferred").length ?? null,
    queued: ledger == null ? null : [...work.values()].filter(w => w.state !== "completed").length,
    alerts: alerts?.filter(a => a.state === "open").length ?? null,
    members: memberships?.filter(m => m.state === "active").length ?? null,
    executions: runs?.filter(r => r.status === "completed").length ?? null,
    authorized: null, verified: null, securityDebt: null };
}
