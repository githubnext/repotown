import { same } from "./playbooks/runners.js";
import { authorityAt } from "./provenance.js";
import { addActivity, ghec, grantEvents, reviewFlags, toEvidence, validateEvidence } from "./soc2-evidence.js";

const controls = {
  checks: ["CC8.1", "Find the validation result for this revision at the change gate."],
  namedCheck: ["CC8.1", "Verify the required workflow and job ran successfully on this exact revision before promotion."],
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
  providerPeriod: ["CC9.2", "Obtain assurance for the uncovered months. Bridge letters do not extend an auditor's opinion."],
  providerReview: ["CC9.2", "Have an authorized reviewer assess scope, opinion, exceptions, customer controls and subservice dependencies."],
};
const restricted = new Set(["contents:write", "actions:write", "deployments:write", "packages:write", "pages:write"]);
const verdict = value => value == null ? "gap" : value ? "supported" : "violation";
const matches = (value, expected) => verdict(value == null ? null : value === expected);
const both = (a, b) => a === "violation" || b === "violation" ? "violation" :
  a === "gap" || b === "gap" ? "gap" : "supported";

const changeKey = (repo, kind, id) => JSON.stringify([repo, kind, id]);
function changes(a, observedOnly) {
  const keys = new Set();
  for (const m of a.merges) if (!observedOnly || m.atMerge) keys.add(changeKey(m.repo, "merge", m.id));
  for (const p of a.pushes) keys.add(changeKey(p.repo, "push", p.head));
  return keys;
}

function adjacentMonth(month, offset) {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + offset);
  return d.toISOString().slice(0, 7);
}

function uncoveredMonths(scope, reports) {
  const gaps = [];
  let from = scope.from;
  for (const report of reports) {
    if (report.from > from) gaps.push({ from, through: adjacentMonth(report.from, -1) });
    from = adjacentMonth(report.through, 1);
  }
  if (from <= scope.through) gaps.push({ from, through: scope.through });
  return gaps;
}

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
  function namedChecks(row, head) {
    for (const required of a.policy.requiredChecks) {
      const jobChecks = row.jobChecks.filter(j => j.workflow === required.workflow && j.job === required.job);
      const current = jobChecks.filter(j => j.head === head);
      // Every retained matrix leg must have run. A skipped or neutral result
      // can satisfy GitHub branch protection but does not show execution.
      const outcome = current.some(j => j.conclusion === "failure") ? "violation" :
        current.length && current.every(j => j.conclusion === "success") ? "supported" : "gap";
      test({ ...row, required, jobChecks }, "namedCheck", outcome);
    }
  }
  for (const m of a.merges) {
    namedChecks(m, m.atMerge && m.pin?.[1] === m.head ? m.head : null);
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
    namedChecks(p, p.head);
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
  if (a.policy.expectedChanges.length) {
    const observed = changes(a, true);
    for (const [i, expected] of a.policy.expectedChanges.entries()) {
      if (!observed.has(changeKey(expected.repo, expected.kind, expected.id)))
        test({ ref: `/policy/expectedChanges/${i}`, expected }, "coverage", "gap");
    }
  }
  // Evaluate reliance separately, after checking for an empty town population.
  const scope = a.policy.ghec;
  if (scope) {
    const reports = a.providerReports;
    const uncovered = uncoveredMonths(scope, reports);
    test({ ref: "/policy/ghec", ...scope, uncovered }, "providerPeriod", uncovered.length ? "gap" : "supported");
    for (const [i, { id, from, through, review }] of reports.entries()) {
      const current = review && review.reviewedOn <= scope.asOf;
      const outcome = current ? reviewFlags.map(k => verdict(review[k])).reduce(both) : "gap";
      test({ ref: `/providerReports/${i}`, report: id, from, through, review, asOf: scope.asOf }, "providerReview", outcome);
    }
  }
  return results;
}

export function check(a) {
  const counts = { supported: 0, violation: 0, gap: 0 }, findings = [];
  const results = evaluate(a);
  for (const { row, rule, outcome, path } of results) {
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
  const coverage = {
    recording: a.recording, excluded: a.excluded, limitations: a.gaps,
    distinctChanges: changes(a, false).size, observedChanges: changes(a, true).size,
    expectedChanges: a.policy.expectedChanges.length, missingChanges: findings.filter(f => f.evidence.expected).length,
    records: a.merges.length + a.pushes.length + a.jobs.length + a.deliveries.length + a.access.length +
      a.graphs.reduce((sum, graph) => sum + graph.length, 0),
    evaluations: counts.supported + counts.violation + counts.gap,
  };
  const period = results.find(r => r.rule === "providerPeriod");
  const provider = a.policy.ghec && { ...ghec, ...a.policy.ghec,
    period: period.outcome, uncovered: period.row.uncovered,
    reports: results.filter(r => r.rule === "providerReview").map(({ row, outcome }) => ({ ...row, outcome })) };
  return { profile: a.schema, source: a.source, population, coverage, provider, status, counts, findings };
}

export function checkTown(model, episodes, { policy = {}, reviews = [], activity = null } = {}) {
  const evidence = toEvidence(model, { policy, reviews });
  if (activity) addActivity(evidence, model, activity);
  if (episodes) {
    const recent = toEvidence(episodes);
    // Work components repeat the town's declared routes; only add observed calls.
    evidence.graphs.push(...recent.graphs.filter(graph => graph[0].source !== null));
    evidence.gaps.push(...recent.gaps);
  } else evidence.gaps.push("episodes:unavailable");
  return check(evidence);
}
