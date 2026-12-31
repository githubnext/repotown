import { fail } from "../util.js";
import { expertise } from "./knowledge.js";
import { developer } from "./settings.js";

export function reviewAssignment(ctx, pull, entity, job, size) {
  const person = developer(ctx.config, job.owner);
  const quotation = ctx.reviewStudy?.quotations?.get(job);
  return {
    ...(quotation && { quotation }),
    domain: pull.domain, familiarity: person.familiarity ?? null,
    approvalSeats: pull.humanGoal ?? pull.required ?? null,
    checks: entity.checks ?? null,
    expertise: expertise(ctx, person, pull) ?? null,
    size, changeSize: (pull.revision > 0 ? pull.lastSize : null) ?? entity.size ?? null,
    // Initial scheduler demand includes conflicts, not setup or elapsed time.
    demandSeconds: Number.isFinite(job.units) ? job.units / 100 : null,
  };
}

// Count distinct defects, not channels. A confirmation may also be a discovery;
// neither a verdict nor detector effort measures coverage or independence.
export function reviewFindings(pull, actorId, at) {
  if (!Array.isArray(pull.bugs)) return { discoveries: null, confirmations: null };
  const revision = pull.revision ?? 0;
  const discoveries = pull.bugs.filter(b => b.found === "review" && b.detectedBy === actorId &&
    b.detectedRevision === revision && b.detectedAt === at).length;
  const confirmations = pull.bugs.filter(b => b.evidence?.some(e =>
    e.actorId === actorId && e.revision === revision && e.confirmedAt === at &&
    ["review", "manual", "exploratory"].includes(e.channel))).length;
  // Latent, at the end of this pass, including exploratory review. This is
  // neither a count of distinct escaped defects nor NPC-visible evidence.
  const undetectedAtVerdict = pull.bugs.filter(b => !b.found && !b.resolved).length;
  return { discoveries, confirmations, undetectedAtVerdict };
}

const key = (repo, request) => JSON.stringify([repo, request]);

// One job at a time per pull, but multiple attempts and reviewers per revision.
// Keep only scalar projections outside the simulation and its saved state.
export function reviewerLifecycle() {
  const attempts = [], active = new Map(), counts = new Map();
  let transitions = 0;
  function current(id, actorId) {
    const row = active.get(id);
    if (!row || row.actorId !== actorId) fail("Unmatched reviewer attempt");
    return row;
  }
  return {
    reviewStage({ stage, at, repositoryId, requestKey, actorId, ...detail }) {
      const id = key(repositoryId, requestKey);
      if (stage === "assigned") {
        if (active.has(id)) fail("Overlapping reviewer attempts");
        if (attempts.length >= 1024) fail("Reviewer attempt overflow");
        const attempt = (counts.get(id) ?? 0) + 1;
        counts.set(id, attempt);
        const row = { repositoryId, requestKey, actorId, attempt, ...detail, assignedAt: at,
          inspectionStartedAt: null, serviceSeconds: 0, inspectionSeconds: 0, interruptions: [],
          cancelledAt: null, verdictAt: null, verdict: null, productiveSeconds: null,
          effectiveEffortSeconds: null, discoveries: null, confirmations: null, coverage: null };
        attempts.push(row);
        active.set(id, row);
        return;
      }
      const row = current(id, actorId);
      const last = row.interruptions.at(-1);
      if (stage === "interrupted") {
        if (++transitions > 4096) fail("Reviewer interruption overflow");
        if (last?.resumedAt === null) fail("Duplicate reviewer interruption");
        row.interruptions.push({ at, resumedAt: null });
      } else if (stage === "resumed") {
        if (last?.resumedAt !== null || at < last.at) fail("Unmatched reviewer resumption");
        last.resumedAt = at;
      } else if (stage === "verdict") {
        Object.assign(row, detail, { verdictAt: at });
        active.delete(id);
      }
    },
    reviewCancelled({ actorId, pull, head, at }) {
      for (const [id, row] of active) {
        if (row.actorId === actorId && row.pull === pull && (!head || row.head === head)) {
          row.cancelledAt = at;
          active.delete(id);
          return;
        }
      }
      fail("Unmatched reviewer cancellation");
    },
    reviewWork({ repositoryId, requestKey, actorId, start, end, inspecting }) {
      const row = current(key(repositoryId, requestKey), actorId);
      row.serviceSeconds += end - start;
      if (inspecting) {
        row.inspectionStartedAt ??= start;
        row.inspectionSeconds += end - start;
      }
    },
    finish({ requests, events, archived }) {
      if (archived?.terminalRequests || archived?.events) fail("Incomplete reviewer history");
      const remaining = new Map(requests.map(r => [key(r.repo, r.key),
        { status: r.status, service: r.serviceOccupationSeconds, inspection: r.activeInspectionSeconds }]));
      let verdicts = 0;
      const rows = attempts.map(row => {
        const request = remaining.get(key(row.repositoryId, row.requestKey));
        if (!request) fail("Missing review request");
        request.service -= row.serviceSeconds;
        request.inspection -= row.inspectionSeconds;
        if (row.verdictAt != null) verdicts++;
        const status = row.verdictAt != null ? "verdict" : row.cancelledAt != null ? "cancelled" :
          request.status === "open" ? "right_censored" : request.status;
        return { ...row, status, requestStatus: request.status,
          partial: row.verdictAt == null && row.inspectionSeconds > 0 };
      });
      if (remaining.size !== requests.length || verdicts !== events.length ||
          [...remaining.values()].some(r => r.service !== 0 || r.inspection !== 0))
        fail("Unreconciled reviewer history");
      return structuredClone(rows);
    },
  };
}
