import { group } from "../experiment-statistics.js";
import { whole } from "../playbooks/manifest.js";
import { createProvenance, traceProvenance } from "../provenance.js";
import { groupEpisodes } from "../related.js";

const coverage = ["audit", "report", "intake", "assessment", "decision", "repair"];

// This log begins at delivery. Neither a missing reading nor a hidden condition
// gets a sequence number, an alias or an edge in the investigator's graph.
export function invisibleEvidence(policy) {
  const graph = createProvenance(), aliases = new Map(), deliveries = new WeakMap(), days = [], grades = new Map();
  const intakes = new WeakMap();
  let debt;
  function record({ day, available, estimates, decision, actualDebt, affordable, attempts, remaining }) {
    debt = actualDebt;
    const add = (type, source, details) => graph.append({ at: day, type, source, ...details });
    const audit = affordable && add("audit", "investigators", { workload: affordable, cost: 2 * affordable });
    for (const receipt of available) {
      const { key, source, repo, discovered } = receipt;
      if (!aliases.has(key)) aliases.set(key, `case-${aliases.size + 1}`);
      const id = add("report", source, { subject: aliases.get(key), repo: `repo-${repo + 1}`,
        latency: day - discovered, parents: source === "audit" ? [audit] : [] });
      deliveries.set(receipt, id);
    }
    const batches = group(available, r => r.source, receipts =>
      add("intake", receipts[0].source, { materials: receipts.map(r => deliveries.get(r)), workload: receipts.length }));
    for (const receipt of available) intakes.set(receipt, batches[receipt.source]);
    const point = policy.governance === "mean";
    const count = ["alerts", "backlog"].includes(policy.governance);
    const inputs = (point ? estimates.pointRecords : estimates.records).filter(r => r.delivered > day - policy.retention);
    const assessment = add("assessment", point ? policy.estimator : count ? "observed" : "bounds", {
      materials: [...new Set(inputs.map(r => intakes.get(r)))],
      estimate: point ? estimates.selected : count ? estimates.observed : estimates.upper,
    });
    const order = add("decision", policy.governance, { materials: [assessment],
      backlog: estimates.observed, accepted: decision, actorType: "governor" });
    const repairs = attempts.map(receipt => add("repair", "developers", {
      parents: [order], materials: [deliveries.get(receipt)],
      subject: aliases.get(receipt.key), repo: `repo-${receipt.repo + 1}`, cost: 3,
    }));
    days.push({ day, order, repairs, audits: affordable,
      summary: { estimate: estimates.selected, lower: estimates.lower, upper: estimates.upper, feasible: !!estimates.boundsFeasible },
      spent: policy.budget - remaining + 3 * attempts.length, decision, alerts: estimates.observed });
  }

  function retained(day) {
    whole(day, 1, days.length, "observed day");
    return graph.events().filter(e => e.at <= day &&
      (e.at > day - policy.retention || !["intake", "report"].includes(e.type)));
  }

  function view(day) {
    const rows = retained(day), frame = days[day - 1];
    const targets = frame.repairs.length ? frame.repairs : [frame.order];
    const ids = new Set(targets.flatMap(id => traceProvenance(rows, id).map(e => e.id)));
    const events = rows.filter(e => ids.has(e.id));
    const byId = new Map(events.map(e => [e.id, e]));
    const edges = events.flatMap(e => e.parents.filter(id => byId.has(id)).map(id => ({
      episode: day, source: id, target: e.id, from: byId.get(id).type, to: e.type,
      trait: e.materials.includes(id) ? "evidence" : "action",
    })));
    return structuredClone({ day, summary: frame.summary, events, episodes: groupEpisodes(1, edges).episodes,
      history: days.slice(0, day).map(({ alerts, spent, decision, audits, repairs }) =>
        ({ alerts, spent, decision, audits, attempts: repairs.length })),
      canCommit: day === days.length && !grades.has(day), grade: grades.get(day) });
  }

  function commit(day, claim) {
    whole(day, 1, days.length, "observed day");
    if (day !== days.length || grades.has(day)) throw new Error("Commit once at the latest observed day");
    if (!["above", "below", "uncertain"].includes(claim)) throw new Error("Choose a debt diagnosis");
    const answer = debt >= policy.limit ? "above" : "below";
    grades.set(day, { claim, answer, debt, correct: claim === "uncertain" ? null : claim === answer });
    return view(day);
  }

  // Enterprise telemetry v1 uses hours and a half-open observation window.
  function telemetry(day) {
    const events = retained(day).map(({ id, type, source, at, subject, repo, latency, cost, workload,
      backlog, accepted, actorType }) => ({
      id: `receipt-${id}`, type, actor: source, at: (at - 1) * 24, repo, latency, cost, workload,
      backlog, accepted, actorType, objects: [{ kind: "review", id: `day-${at}` },
        ...subject ? [{ kind: "incident", id: subject }] : []],
    }));
    return { version: 1, source: "invisible-enterprise", start: 0, end: day * 24,
      coverage: coverage.slice(), events, incomplete: true };
  }
  return { record, view, commit, telemetry };
}
