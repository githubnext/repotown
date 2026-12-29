import { createProvenance } from "./provenance.js";
import { createInvestigation } from "./investigation.js";
import { investigationTelemetry } from "./investigation-telemetry.js";

// Materialize the selected cut only on inspection. The simulation uses seconds;
// the investigation collector uses whole minutes and its own receipt IDs.
export function checkProvenance(target, decision, at, merged = false) {
  const graph = createProvenance();
  const append = (type, seconds, parents, detail = {}) => graph.append({
    at: Math.floor(seconds / 60), repo: target.repository, subject: target.target, head: target.head,
    type, source: "repository", entityType: target.subject, parents, ...detail,
  });
  const rows = [...decision.current, ...decision.groupChecks ?? []];
  const commit = append("commit", Math.min(at, ...rows.map(r => r.requestedAt)), []);
  const execution = new Map(), observations = [];
  const events = rows.flatMap(row => [{ row, time: row.requestedAt, start: true },
    { row, time: row.evidence?.reportedAt ?? row.completedAt ?? row.startedAt ?? row.requestedAt, start: false }]);
  for (const { row, time, start } of events.sort((a, b) => a.time - b.time)) {
    const key = JSON.stringify([row.provider, row.app, row.execution, row.attempt]);
    const detail = { source: row.provider, actor: row.app, execution: row.execution,
      entityType: row.subject, subject: row.target, head: row.head, mergeSha: row.mergeSha };
    if (start) {
      if (!execution.has(key)) execution.set(key, append("execution", time, [commit], detail));
    } else observations.push(append("check", time, [execution.get(key)], { ...detail, context: row.context,
      observation: row.id, conclusion: row.conclusion, status: row.status }));
  }
  const policy = append("check:decision", at, observations.length ? observations : [commit],
    { eligible: decision.eligible, reasons: decision.reasons });
  if (merged) append("merge", at, [policy]);
  return graph.events();
}

export function investigateChecks(events, policy, seed) {
  const { desk } = createInvestigation({ events, policy, seed, start: events.at(-1).at,
    receipt: row => ({ type: row.context ? `${row.context}: ${row.conclusion ?? row.status}` : row.type,
      subject: row.subject, actor: row.actor, inputs: row.parents, outputs: [row.id],
      signal: row.conclusion === "failure" || row.eligible === false ? "alert" : null }),
    grade: view => ({ discovered: view.evidence.length, total: events.length }) });
  return { desk, telemetry: () => investigationTelemetry(desk.view().evidence) };
}
