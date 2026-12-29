import { whole } from "../playbooks/manifest.js";
import { createProvenance, traceProvenance } from "../provenance.js";
import { groupEpisodes } from "../related.js";

const coverage = ["audit", "report", "intake", "assessment", "decision", "repair"];

// This log begins at delivery. Neither a missing reading nor a hidden condition
// gets a sequence number, an alias or an edge in the investigator's graph.
export function invisibleEvidence(policy) {
  const graph = createProvenance(), aliases = new Map(), deliveries = new WeakMap(), days = [], grades = new Map();
  let debt;
  function record({ day, available, estimates, decision, actualDebt, affordable, attempts, remaining }) {
    debt = actualDebt;
    const add = (type, source, details) => graph.append({ at: day, type, source, ...details });
    const audit = affordable && add("audit", "investigators", { workload: affordable, cost: 2 * affordable });
    const reports = [];
    for (const receipt of available) {
      const { key, source, repo, discovered } = receipt;
      if (!aliases.has(key)) aliases.set(key, `case-${aliases.size + 1}`);
      const id = add("report", source, { subject: aliases.get(key), repo: `repo-${repo + 1}`,
        latency: day - discovered, parents: source === "audit" ? [audit] : [] });
      deliveries.set(receipt, id);
      reports.push(id);
    }
    const intake = reports.length && add("intake", "collector", { materials: reports, workload: reports.length });
    const inputs = days.slice(Math.max(0, day - policy.retention)).map(row => row.intake);
    if (policy.retention) inputs.push(intake);
    const assessment = add("assessment", policy.estimator, {
      materials: inputs.filter(Boolean), backlog: estimates.observed, estimate: estimates.selected,
      lower: estimates.lower, upper: estimates.upper, feasible: !!estimates.boundsFeasible,
    });
    const order = add("decision", policy.governance, { materials: [assessment],
      backlog: estimates.observed, accepted: decision, actorType: "governor" });
    const repairs = attempts.map(receipt => add("repair", "developers", {
      parents: [order], materials: [deliveries.get(receipt)],
      subject: aliases.get(receipt.key), repo: `repo-${receipt.repo + 1}`, cost: 3,
    }));
    days.push({ day, intake, assessment, order, repairs, audits: affordable,
      spent: policy.budget - remaining + 3 * attempts.length, decision, alerts: estimates.observed });
  }

  function retained(day) {
    whole(day, 1, days.length, "observed day");
    return graph.events().filter(e => e.at <= day &&
      (e.at > day - policy.retention || !["intake", "report"].includes(e.type)));
  }

  function view(day) {
    const rows = retained(day), frame = days[day - 1];
    const events = traceProvenance(rows, frame.order).concat(rows.filter(e => frame.repairs.includes(e.id)));
    const byId = new Map(events.map(e => [e.id, e]));
    const edges = events.flatMap(e => e.parents.map(id => ({
      episode: day, source: id, target: e.id, from: byId.get(id).type, to: e.type,
      trait: e.materials.includes(id) ? "evidence" : "action",
    })));
    return structuredClone({ day, events, episodes: groupEpisodes(1, edges).episodes,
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
