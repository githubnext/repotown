import { same } from "./playbooks/runners.js";
import { authorityAt } from "./provenance.js";
import { grantEvents, toEvidence, validateEvidence } from "./soc2-evidence.js";

const controls = {
  checks: ["CC8.1", "Find the validation result for this revision at the change gate."],
  approval: ["CC8.1", "Find the approval recorded for the exact revision before it merged."],
  separation: ["CC5.1", "Compare the author with the approving reviewer at merge time."],
  access: ["CC6.3", "Verify the pusher's authorization at the time of this change."],
  authority: ["CC6.3", "Trace effective grants and delegations for this actor, repository and right at the event."],
  signature: [null, "Check the verified signature record for this commit."],
  gate: ["CC8.1", "Verify the approved automated promotion decision for this commit."],
  record: ["CC2.1", "Link the change decision, commit, validation and delivery records."],
  output: ["CC6.3", "Reconcile this delivery with the trigger-time safe outputs."],
  completion: [null, "Match the delivered output and destination to a successful completed run."],
  privilege: ["CC6.3", "Restrict PR job permissions; isolate publishing from validation."],
  reentry: ["CC5.1", "Inspect the return path for feedback and independent stop conditions."],
  route: ["CC6.3", "Reconcile the directed factory pair with the approved handoff list."],
  coverage: ["CC2.1", "Collect complete, in-scope evidence before drawing conclusions."],
};
const restricted = new Set(["contents:write", "actions:write", "deployments:write", "packages:write", "pages:write"]);
const verdict = value => value == null ? "gap" : value ? "supported" : "violation";
const matches = (value, expected) => verdict(value == null ? null : value === expected);
const both = (a, b) => a === "violation" || b === "violation" ? "violation" :
  a === "gap" || b === "gap" ? "gap" : "supported";

// Report a shortest witness. A factory name alone cannot join two observed runs.
function returnPath(graph, start) {
  const pending = [start], parent = new Map([[start, null]]);
  for (const edge of pending) {
    if (edge.to === start.from) {
      const path = [];
      for (let step = edge; step; step = parent.get(step)) path.push(step);
      return path.reverse();
    }
    for (const next of graph) {
      if (next.from !== edge.to || next.source !== edge.target || parent.has(next)) continue;
      pending.push(next);
      parent.set(next, edge);
    }
  }
  return null;
}

/** The independent Lean evaluator emits the same ordered [ref, rule, verdict] triples. */
export function evaluate(a) {
  validateEvidence(a);
  const results = [];
  function test(row, rule, outcome, path = null) {
    results.push({ row, rule, outcome, path });
  }
  for (const m of a.merges) {
    if (!m.atMerge) {
      for (const rule of ["checks", "approval", "separation"]) test(m, rule, "gap");
      continue;
    }
    test(m, "checks", matches(m.checks, "success"));
    const revision = m.pin && m.reviewedPin ? same(m.pin, m.reviewedPin) : null;
    test(m, "approval", both(matches(m.review, "approved"), verdict(revision)));
    test(m, "separation", verdict(m.author && m.reviewer ? m.author !== m.reviewer : null));
  }
  for (const p of a.pushes) {
    test(p, "checks", matches(p.checks, "success"));
    test(p, "access", verdict(p.authorized));
    test(p, "signature", verdict(p.verified));
    test(p, "gate", verdict(p.approved));
    test(p, "record", verdict(p.linked));
  }
  for (const d of a.deliveries) {
    test(d, "output", verdict(d.configured?.includes(d.output)));
    const emitted = d.outputs?.some(([output, target]) => output === d.output && target === d.target);
    test(d, "completion", both(matches(d.failed, false), verdict(emitted)));
  }
  for (const job of a.jobs) test(job, "privilege", verdict(job.permissions?.every(p => !restricted.has(p))));
  const grants = new Map();
  for (const e of a.access) {
    const scope = JSON.stringify([e.repo, e.right]);
    if (!grants.has(scope)) grants.set(scope, new Map());
    const history = grants.get(scope);
    if (grantEvents.includes(e.type)) history.set(e.subject, e);
    else test(e, "authority", verdict(e.complete && e.actor ?
      authorityAt(history.values(), e.actor, e.repo, e.right, e.at).allowed : null));
  }
  for (const graph of a.graphs) for (const edge of graph) {
    const path = returnPath(graph, edge);
    test(edge, "reentry", verdict(!path), path);
    if (a.routes) test(edge, "route", verdict(a.routes.some(([from, to]) => from === edge.from && to === edge.to)));
  }
  if (!results.length) test({ ref: "no-observations" }, "coverage", "gap");
  for (const ref of a.gaps) test({ ref }, "coverage", "gap");
  return results;
}

export function check(a) {
  const counts = { supported: 0, violation: 0, gap: 0 }, findings = [];
  for (const { row, rule, outcome, path } of evaluate(a)) {
    counts[outcome]++;
    if (outcome === "supported") continue;
    const [relatedCriterion, action] = controls[rule];
    findings.push({ relatedCriterion, rule, outcome, action, evidence: row, ...(path && { path }) });
  }
  const population = [];
  if (a.jobs.length || a.graphs.some(g => g[0].source === null)) population.push("configuration");
  if (a.merges.some(m => !m.atMerge)) population.push("snapshot");
  if (a.merges.some(m => m.atMerge) || a.pushes.length || a.deliveries.length ||
    a.access.some(e => !grantEvents.includes(e.type)) || a.graphs.some(g => g[0].source !== null)) population.push("observed activity");
  const status = counts.violation ? "violations" : counts.gap ? "inconclusive" : "no-exceptions-observed";
  return { profile: a.schema, source: a.source, population, status, counts, findings };
}

export function checkTown(model, episodes) {
  const evidence = toEvidence(model);
  if (episodes) {
    const recent = toEvidence(episodes);
    // Work components repeat the town's declared routes; only add observed calls.
    evidence.graphs.push(...recent.graphs.filter(graph => graph[0].source !== null));
    evidence.gaps.push(...recent.gaps);
  } else evidence.gaps.push("episodes:unavailable");
  return check(evidence);
}
