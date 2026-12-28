import { availableSeconds, normalizeCalendar } from "../playbooks/calendar.js";
import { fail } from "../util.js";

export const FRIDAY_START = "2026-12-18T16:00:00Z";

// One shared case file per observable subject. Intake, serviced evidence and
// an independent inspection are different clocks, even with automatic routing.
export function responseDesk({ responders, continuous, distributed, automated, threshold, warning,
  record, inspect, notify, feedback, staffing = undefined, requireAuthorization = false, canAuthorize = undefined,
  traceEvidence = false, autonomousContainment = false, canReopen = undefined }) {
  const cases = new Map(), queue = [];
  let busy = 0, available = 0, last = 0;
  let calendars, start, handoffMinutes = 0;
  if (typeof traceEvidence !== "boolean") fail("Invalid evidence tracing policy");
  if (canReopen != null && typeof canReopen !== "function") fail("Invalid investigation reopening policy");
  if (typeof autonomousContainment !== "boolean" || autonomousContainment && requireAuthorization)
    fail("Invalid autonomous containment policy");
  if (typeof requireAuthorization !== "boolean" ||
      requireAuthorization && typeof canAuthorize !== "function") fail("Invalid containment authorization policy");
  if (staffing != null) {
    if (typeof staffing !== "object" || Array.isArray(staffing) ||
        !Array.isArray(responders) || new Set(responders).size !== responders.length ||
        responders.some(id => typeof id !== "string" || !id) ||
        !Number.isSafeInteger(staffing.start) || staffing.start < 0 ||
        !Number.isSafeInteger(staffing.handoffMinutes ?? 0) || (staffing.handoffMinutes ?? 0) < 0 ||
        (staffing.handoffMinutes ?? 0) % 15 ||
        !staffing.calendars || typeof staffing.calendars !== "object" || Array.isArray(staffing.calendars))
      fail("Invalid response desk staffing");
    start = staffing.start;
    handoffMinutes = staffing.handoffMinutes ?? 0;
    calendars = new Map(responders.map(id => {
      if (!Object.hasOwn(staffing.calendars, id)) fail(`Missing response desk calendar for ${id}`);
      return [id, normalizeCalendar(staffing.calendars[id], `responseDesk.${id}`)];
    }));
  }

  function corroborate(file, stage, { actor, origin, independent }, id) {
    if (!independent) return [];
    const candidates = file[stage];
    if (!candidates.has(actor)) candidates.set(actor, new Map());
    const observations = candidates.get(actor);
    if (observations.has(origin)) return [];
    observations.set(origin, id);
    const parents = independentEvidence(candidates);
    const type = stage === "received" ? "sufficient" : "recognized";
    if (parents.length === 2 && !file[type]) file[type] = record(type, file.subject, "desk", { parents });
    return parents;
  }

  function submit(report) {
    const { actor, subject, origin, cause, repo, independent, confidence } = report;
    if (!cases.has(subject)) cases.set(subject, { subject, received: new Map(), reviewed: new Map(), reporters: new Map(), origins: new Set() });
    const file = cases.get(subject);
    const duplicate = file.origins.has(origin);
    if (file.previousOrigins?.has(origin)) fail("Reopened investigation requires new evidence");
    file.origins.add(origin);
    const id = record("report", subject, actor, { repo, independent, duplicate, confidence,
      parents: [cause, ...(file.reopening ? [file.reopening] : [])], correlated: [origin], witnesses: ["desk"] });
    corroborate(file, "received", report, id);
    if (traceEvidence && !file.evidenceReady) {
      if (file.evidenceWaitAt == null) {
        file.evidenceWaitAt = last;
        file.evidenceStart = id;
      }
      if (independentEvidence(file.received).length >= threshold) {
        flushEvidence(file, id);
        file.evidenceReady = true;
      }
    }
    queue.push({ file, report, id, remaining: automated ? 15 : 45 });
  }

  function finish({ file, report, id, contain }, responder) {
    const { subject } = file;
    if (contain) {
      file.hold = record("contain", subject, responder, { parents: [id], scope: subject });
      return;
    }
    if (report) {
      const triage = record("triage", subject, responder, { parents: [id], witnesses: ["desk"] });
      const parents = corroborate(file, "reviewed", report, triage);
      if (!file.reporters.has(report.actor)) {
        file.reporters.set(report.actor, triage);
        if (file.result) feedback(subject, report.actor, file.result, triage);
      }
      if (file.result) return;
      if (!file.warning && warning === "early" && parents.length) {
        file.warning = record("warning", subject, responder, { parents });
        notify(subject, file.warning);
      }
      if (!file.request && parents.length >= threshold) {
        file.request = record("verify-request", subject, responder, { parents: [
          ...parents, ...(file.recognized ? [file.recognized] : []), ...(file.evidenceWait ? [file.evidenceWait] : []),
        ] });
        queue.push({ file, id: file.request, remaining: 60 });
      }
      return;
    }
    const finding = inspect(subject);
    const result = record("inspection", subject, responder, { parents: [id], finding });
    file.result = { id: result, finding };
    if (finding === "concern") {
      if (warning === "verified") {
        file.warning = record("warning", subject, responder, { parents: [result] });
        notify(subject, file.warning);
      }
      if (autonomousContainment) {
        file.hold = record("contain", subject, "automation", { parents: [result], scope: subject });
      } else if (requireAuthorization) {
        file.containmentRequest = record("containment-request", subject, responder, { parents: [result] });
        file.authorizationWaitAt = last;
      } else queue.push({ file, id: result, contain: true, remaining: 60 });
    } else if (file.warning && finding === "clear") {
      const correction = record("correction", subject, responder, { parents: [result, file.warning] });
      file.correction = correction;
      notify(subject, correction, true);
    }
    for (const [actor, triage] of file.reporters) feedback(subject, actor, file.result, triage);
  }

  function reopen(subject, actor, cause) {
    const file = cases.get(subject);
    if (!file || file.result?.finding !== "clear" || queue.some(job => job.file === file) ||
        typeof actor !== "string" || !actor || !Number.isSafeInteger(cause) || cause < 1 ||
        typeof canReopen !== "function" || !canReopen(actor, subject, cause))
      fail("Investigation reopen denied");
    const id = record("reopen", subject, actor, {
      parents: [file.result.id, cause, ...(file.correction ? [file.correction] : [])],
    });
    file.previousOrigins = new Set(file.origins);
    file.received = new Map();
    file.reviewed = new Map();
    file.reporters = new Map();
    delete file.result;
    delete file.request;
    delete file.sufficient;
    delete file.recognized;
    delete file.warning;
    delete file.correction;
    delete file.evidenceReady;
    delete file.evidenceWaitAt;
    delete file.evidenceStart;
    delete file.evidenceWait;
    file.reopening = id;
    return id;
  }

  function authorizeContainment(subject, actor, cause) {
    const file = cases.get(subject);
    if (!requireAuthorization || !file?.containmentRequest || file.authorization ||
        typeof actor !== "string" || !actor || !Number.isSafeInteger(cause) || cause < 1 ||
        !canAuthorize(actor, subject, cause)) fail("Containment authorization denied");
    flushAuthorization(file);
    const id = record("containment-authorized", subject, actor, { parents: [file.authorizationWait ?? file.containmentRequest, cause] });
    file.authorization = id;
    queue.push({ file, id, contain: true, remaining: 60 });
  }

  function flushAuthorization(file) {
    if (!file.containmentRequest || file.authorization || file.authorizationWaitAt === last) return;
    file.authorizationWait = record("authorization-wait", file.subject, "desk", {
      temporal: { start: file.authorizationWaitAt, end: last, category: "authorization-wait" },
      stage: "authorization", parents: [file.authorizationWait ?? file.containmentRequest],
    });
    file.authorizationWaitAt = last;
  }

  function flushEvidence(file, cause = undefined) {
    if (file.evidenceWaitAt == null || file.evidenceReady || file.evidenceWaitAt === last) return;
    file.evidenceWait = record("evidence-wait", file.subject, "desk", {
      temporal: { start: file.evidenceWaitAt, end: last, category: "missing-evidence" },
      stage: "evidence", parents: [file.evidenceWait ?? file.evidenceStart, ...(cause ? [cause] : [])],
    });
    file.evidenceWaitAt = last;
  }

  function flush(job) {
    if (!job.span) return;
    const { type, actor, start, end, reason, from } = job.span;
    job.id = record(type, job.file.subject, actor, { temporal: {
      start, end, category: reason ?? "service",
    }, ...(from && { from }),
      stage: job.contain ? "containment" : job.report ? "triage" : "inspection", parents: [job.id] });
    delete job.span;
  }

  // Charge one completed quarter-hour. A local desk may only take reports
  // from its own partition; evidence, once reviewed, is shared across desks.
  function serve(at) {
    if ((calendars || requireAuthorization || traceEvidence) && (!Number.isSafeInteger(at) || at !== last + 15 ||
        calendars && !Number.isSafeInteger(start + at * 60))) fail("Invalid response desk time");
    if (calendars || requireAuthorization || traceEvidence) last = at;
    const minute = (at - 15) % 1440;
    if (!calendars && !continuous && (minute < 540 || minute >= 1020)) return;
    const completed = [], active = new Map(), staffed = new Set(), waiting = calendars ? [...queue] : [];
    for (const responder of responders) {
      if (calendars) {
        const end = start + at * 60, profile = calendars.get(responder);
        if (availableSeconds(end, profile) - availableSeconds(end - 900, profile) !== 900) continue;
      }
      staffed.add(responder);
    }
    for (const [i, responder] of responders.entries()) {
      if (!staffed.has(responder)) continue;
      available += 15;
      const index = queue.findIndex(job => (!job.owner || job.owner === responder ||
        handoffMinutes && !staffed.has(job.owner)) &&
        (!distributed || !job.report || job.report.team % responders.length === i));
      if (index < 0) continue;
      const job = queue[index];
      if (job.owner && job.owner !== responder) {
        job.transfer = { from: job.owner, remaining: handoffMinutes };
      }
      job.owner = responder;
      busy += 15;
      if (job.transfer) {
        active.set(job, { category: "handoff", from: job.transfer.from });
        job.transfer.remaining -= 15;
        if (!job.transfer.remaining) delete job.transfer;
      } else {
        active.set(job, { category: "service" });
        job.remaining -= 15;
      }
      if (!job.remaining) completed.push([queue.splice(index, 1)[0], responder]);
    }
    if (calendars) for (const job of waiting) {
      const eligible = responders.some((responder, i) => staffed.has(responder) &&
        (!job.owner || job.owner === responder || handoffMinutes && !staffed.has(job.owner)) &&
        (!distributed || !job.report || job.report.team % responders.length === i));
      const activity = active.get(job), serving = !!activity;
      const type = serving ? activity.category === "handoff" ? "desk-handoff" : "desk-service" : "desk-wait";
      const actor = serving ? job.owner : "desk";
      const reason = serving ? activity.category === "handoff" ? "handoff" : undefined : eligible ? "contention" : "unstaffed";
      if (job.span && (job.span.type !== type || job.span.actor !== actor ||
          job.span.reason !== reason || job.span.from !== activity?.from || job.span.end !== at - 15)) flush(job);
      if (!job.span) job.span = { type, actor, start: at - 15, end: at, ...(reason && { reason }),
        ...(activity?.from && { from: activity.from }) };
      else job.span.end = at;
    }
    for (const [job, responder] of completed) {
      flush(job);
      finish(job, responder);
    }
  }

  return { submit, serve, authorizeContainment, reopen, hold: subject => cases.get(subject)?.hold,
    flush: () => {
      for (const job of queue) flush(job);
      for (const file of cases.values()) { flushAuthorization(file); flushEvidence(file); }
    },
    metrics: () => ({ pending: queue.length, investigatorMinutes: busy, utilization: available ? busy / available : 0,
      unresolved: [...cases.values()].filter(f => !f.result || f.result.finding === "uncertain").length,
      ...(requireAuthorization && { pendingAuthorization: [...cases.values()]
        .filter(f => f.containmentRequest && !f.authorization).length }) }) };
}

// Match witnesses to origins, allowing a later observation to free a shared
// origin for someone else. Keep the actual evidence IDs for the causal trace.
export function independentEvidence(candidates) {
  const matched = new Map();
  function assign(actor, seen) {
    for (const [origin, id] of candidates.get(actor)) {
      if (seen.has(origin)) continue;
      seen.add(origin);
      const previous = matched.get(origin);
      if (!previous || assign(previous.actor, seen)) {
        matched.set(origin, { actor, id });
        return true;
      }
    }
    return false;
  }
  for (const actor of candidates.keys()) assign(actor, new Set());
  return [...matched.values()].map(e => e.id);
}
