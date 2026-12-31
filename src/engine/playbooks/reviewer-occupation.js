import { fail } from "../util.js";
import { humanConservationTolerance } from "./human-accounting.js";

function totals(withTransitions = false) {
  return {
    scheduledSeconds: 0, occupiedSeconds: 0, blockedSeconds: 0, idleSeconds: 0,
    reviewSeconds: 0, otherSeconds: 0, inspectionSeconds: 0, preparationSeconds: 0,
    contextSeconds: 0, travelSeconds: 0, overheadSeconds: 0, cognitiveSeconds: 0, securitySeconds: 0,
    ...(withTransitions && { coordinationSeconds: 0 }),
    serviceSeconds: 0, serviceInspectionSeconds: 0, allocationGapSeconds: 0,
    offShiftSeconds: 0, residualSeconds: 0, disagreementSeconds: 0,
    unmatchedInspectionSeconds: 0, unattributedIntervals: 0,
  };
}

function check(actual, expected, label) {
  if (!Number.isFinite(actual) || !Number.isFinite(expected) ||
      Math.abs(actual - expected) > humanConservationTolerance(expected))
    fail(`Unreconciled reviewer ${label}: ${actual} vs ${expected}`);
}

export function reconcileReviewerTime(t) {
  check(t.occupiedSeconds + t.blockedSeconds + t.idleSeconds, t.scheduledSeconds, "schedule");
  check(t.reviewSeconds + t.otherSeconds, t.occupiedSeconds, "occupation");
  check(t.inspectionSeconds + t.preparationSeconds + t.contextSeconds + t.travelSeconds + t.overheadSeconds,
    t.reviewSeconds, "review phases");
}

function category(row) {
  if (row.reviewCoordination) return "overhead";
  switch (row.activity) {
    case "inspection": return "inspection";
    case "review-preparation": return "preparation";
    case "context-reconstruction": return "context";
    case "travel": return "travel";
    default: return "overhead";
  }
}

function appendRun(runs, row) {
  const last = runs.at(-1);
  if (last?.end === row.start && last.repositoryId === row.repositoryId &&
      last.pull === row.pull && last.head === row.head && last.requestKey === row.requestKey &&
      last.phase === row.phase && last.activity === row.activity && last.category === row.category &&
      last.cognitiveLimited === row.cognitiveLimited && last.allocatedFraction === row.allocatedFraction &&
      last.inspecting === row.inspecting && last.matched === row.matched) {
    last.end = row.end;
    last.elapsedSeconds += row.elapsedSeconds;
    last.serviceSeconds += row.serviceSeconds;
    last.offShiftSeconds += row.offShiftSeconds;
  } else runs.push(row);
}

// Service is a wall clock. Only the human ledger can say how much capacity
// was spent; unmatched evidence must not manufacture any human occupation.
function join(t, runs, { human, service, offShift }) {
  const { actorId, repositoryId, pull, head, start, end } = human ?? service ?? offShift;
  const matched = Boolean(human && service);
  const elapsedSeconds = human?.elapsedSeconds ?? 0;
  const serviceSeconds = service ? end - start : 0;
  const offShiftSeconds = offShift?.offShiftSeconds ?? human?.offShiftSeconds ?? 0;
  const inspection = human?.activity === "inspection" ? elapsedSeconds : 0;
  const serviceInspection = service?.inspecting ? serviceSeconds : 0;
  t.serviceSeconds += serviceSeconds;
  t.serviceInspectionSeconds += serviceInspection;
  t.offShiftSeconds += offShiftSeconds;
  t.disagreementSeconds += Math.abs(inspection - serviceInspection);
  if (matched) t.allocationGapSeconds += serviceSeconds - offShiftSeconds - elapsedSeconds;
  else {
    t.unattributedIntervals++;
    t.residualSeconds += elapsedSeconds || serviceSeconds || offShiftSeconds;
    t.unmatchedInspectionSeconds += inspection + serviceInspection;
  }
  appendRun(runs, {
    actorId, repositoryId, pull, head, requestKey: service?.requestKey ?? null, start, end,
    phase: human?.phase ?? offShift?.phase ?? null, activity: human?.activity ?? null, category: human ? category(human) : null,
    cognitiveLimited: human?.cognitiveLimited ?? null, allocatedFraction: human?.allocatedFraction ?? null,
    elapsedSeconds, serviceSeconds, inspecting: service?.inspecting ?? null, matched,
    offShiftSeconds,
  });
}

export function reviewerTeams(actors, membership) {
  const teams = new Map();
  for (const [id, row] of Object.entries(actors)) {
    const name = membership[id];
    if (typeof name !== "string" || !name) fail("Missing reviewer team");
    if (!teams.has(name)) teams.set(name, totals("coordinationSeconds" in row));
    const team = teams.get(name);
    for (const key of Object.keys(team)) team[key] += row[key];
  }
  for (const team of teams.values()) reconcileReviewerTime(team);
  return Object.fromEntries(teams);
}

export function reviewerOccupation(reviewerIds, membership) {
  const actors = new Map(Array.from(reviewerIds, id => [id, totals()]));
  const pairs = new Map(), requests = new Map();
  function collect(type, row) {
    const { actorId, repositoryId, pull, head, start, end } = row;
    if (![start, end].every(Number.isFinite) || end <= start) fail("Invalid review interval");
    const key = JSON.stringify([actorId, repositoryId, pull, head, start, end]);
    const pair = pairs.get(key) ?? {};
    if (pair[type]) fail(`Duplicate ${type} review interval`);
    pair[type] = { ...row };
    pairs.set(key, pair);
  }

  function human(row) {
    const t = actors.get(row.actorId);
    if (!t || row.occupation === "portfolio-leased") return;
    if (row.occupation === "off-shift") return collect("offShift", row);
    const seconds = row.elapsedSeconds;
    if (!(seconds > 0) || !(row.allocatedFraction > 0 && row.allocatedFraction <= 1))
      fail("Invalid reviewer allocation");
    check(seconds, (row.end - row.start) * row.allocatedFraction, "allocation");
    t.scheduledSeconds += seconds;
    t[`${row.occupation}Seconds`] += seconds;
    if (row.occupation !== "occupied") return;
    if (row.interruptionReason === "security-review") {
      t.securitySeconds += seconds;
      t.otherSeconds += seconds;
    } else if (row.pull != null || row.activity === "inspection" || row.activity === "review-preparation") {
      t.reviewSeconds += seconds;
      t[`${category(row)}Seconds`] += seconds;
      // Coordination is a subset of overhead, not preparation or inspection.
      if (row.activity === "coordination") t.coordinationSeconds = (t.coordinationSeconds ?? 0) + seconds;
      if (row.cognitiveLimited) t.cognitiveSeconds += seconds;
      collect("human", row);
    } else t.otherSeconds += seconds;
  }

  function service(row) {
    const { actorId, repositoryId, pull, head, requestKey, start, end, inspecting } = row;
    if (!requestKey || !pull || !head || !repositoryId || typeof inspecting !== "boolean")
      fail("Invalid reviewer service identity");
    const key = JSON.stringify([repositoryId, requestKey]);
    const r = requests.get(key) ?? { pull, head, seconds: 0, inspecting: 0 };
    if (r.pull !== pull || r.head !== head)
      fail("Inconsistent reviewer request identity");
    r.seconds += end - start;
    if (inspecting) r.inspecting += end - start;
    requests.set(key, r);
    if (actors.has(actorId)) collect("service", row);
  }

  function finish(humanAccounting, reviewLedger) {
    const archived = new Map(requests);
    for (const req of reviewLedger.requests) {
      const key = JSON.stringify([req.repo, req.key]);
      const r = requests.get(key);
      if (r && (req.pull !== r.pull || req.head !== r.head))
        fail("Unreconciled reviewer request identity");
      check(r?.seconds ?? 0, req.serviceOccupationSeconds, "service");
      check(r?.inspecting ?? 0, req.activeInspectionSeconds, "active inspection");
      archived.delete(key);
    }
    let serviceSeconds = 0, inspectionSeconds = 0;
    for (const r of archived.values()) {
      serviceSeconds += r.seconds;
      inspectionSeconds += r.inspecting;
    }
    check(serviceSeconds, reviewLedger.archived?.serviceOccupationSeconds ?? 0, "archived service");
    check(inspectionSeconds, reviewLedger.archived?.activeInspectionSeconds ?? 0, "archived inspection");

    const rows = structuredClone(actors), runs = new Map(Array.from(actors.keys(), id => [id, []]));
    for (const pair of pairs.values()) {
      const id = (pair.human ?? pair.service ?? pair.offShift).actorId;
      join(rows.get(id), runs.get(id), pair);
    }
    const organization = totals(!!humanAccounting.transitions);
    for (const [id, t] of rows) {
      if (humanAccounting.transitions) t.coordinationSeconds ??= 0;
      const snapshot = humanAccounting.actors[id];
      for (const key of ["scheduledSeconds", "occupiedSeconds", "blockedSeconds", "idleSeconds"])
        check(t[key], snapshot?.[key] ?? 0, `${id} ${key}`);
      check(t.inspectionSeconds + t.securitySeconds, snapshot?.byActivity.inspection ?? 0, `${id} inspection`);
      reconcileReviewerTime(t);
      for (const key of Object.keys(organization)) organization[key] += t[key];
    }
    const actorsById = Object.fromEntries(rows);
    const teams = reviewerTeams(actorsById, membership);
    reconcileReviewerTime(organization);
    for (const [key, seconds] of Object.entries(organization))
      check(Object.values(teams).reduce((n, t) => n + t[key], 0), seconds, `organization ${key}`);
    return { actors: actorsById, teams, organization, intervals: [...runs.values()].flat() };
  }
  return { human, service, finish };
}
