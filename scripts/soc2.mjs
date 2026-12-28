import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { same } from "../src/engine/playbooks/runners.js";
import { authorityAt } from "../src/engine/provenance.js";
import { grantEvents, toEvidence, validateEvidence } from "./soc2-evidence.mjs";

const controls = {
  checks: ["CC8.1", "Inspect validation for this revision; require success at the change gate."],
  approval: ["CC8.1", "Obtain approval for the merged revision, not an earlier head."],
  separation: ["CC5.1", "Compare identifiable author and approving reviewer; verify independent approval."],
  access: ["CC6.3", "Verify the pusher's authorization at the time of this change."],
  authority: ["CC6.3", "Trace effective grants and delegations for this actor, repository and right at the event."],
  signature: ["CC6.3", "Check the verified signature record for this commit."],
  gate: ["CC8.1", "Verify the approved automated promotion decision for this commit."],
  record: ["CC2.1", "Link the change decision, commit, validation and delivery records."],
  output: ["CC6.3", "Reconcile this delivery with the trigger-time safe outputs."],
  completion: ["CC8.1", "Match the delivered output and destination to a successful completed run."],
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
    const [criterion, action] = controls[rule];
    findings.push({ criterion, rule, outcome, action, evidence: row, ...(path && { path }) });
  }
  const status = counts.violation ? "violations" : counts.gap ? "inconclusive" : "no-exceptions-observed";
  return { profile: a.schema, source: a.source, status, counts, findings };
}

const usage = `node scripts/soc2.mjs [--export] [--routes pairs.json] [--receipts pushes.json] INPUT.json
Check a town, trace, City diagnostic, episodes, provenance array or exported evidence.
--export emits recheckable evidence instead. This is a local control profile, not a SOC 2 opinion.
Exit: 0 no observed exceptions or exported, 1 control violation, 2 invalid input, 3 evidence gaps only.`;
const read = async path => JSON.parse(await readFile(path, "utf8"));

if (import.meta.main) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: {
      export: { type: "boolean" }, routes: { type: "string" }, receipts: { type: "string" }, help: { type: "boolean", short: "h" },
    } });
    if (values.help) console.log(usage);
    else {
      if (positionals.length !== 1) throw new Error(usage);
      const input = await read(positionals[0]);
      if (input?.schema && (values.routes || values.receipts)) throw new Error("Re-export the original input to change routes or receipts");
      const a = input?.schema ? validateEvidence(input) : toEvidence(input, {
        routes: values.routes ? await read(values.routes) : null, receipts: values.receipts ? await read(values.receipts) : [],
      });
      if (values.export) console.log(JSON.stringify(a, null, 2));
      else {
        const report = check(a);
        console.log(JSON.stringify(report, null, 2));
        process.exitCode = report.counts.violation ? 1 : report.counts.gap ? 3 : 0;
      }
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
