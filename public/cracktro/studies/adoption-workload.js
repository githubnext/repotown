import { canonical } from "../../engine/modules/util.js";
import { compressIntake } from "../../engine/modules/adoption-treatment.js";
import { advanceTrust, arrivals, authors } from "./ai-trust-town.js";

const tuple = ({ id, work }) => [id, work.assigneeId, work.domain, work.priority, ...work.regions];
const implementation = action => action === "code" || action === "delegate";

export function prepareWorkload(seed, scenario, treatment) {
  const { panel, horizonDays, workloadSeed = seed, drain = false } = treatment;
  if (!["matched", "endogenous"].includes(panel) || ![4, 7].includes(horizonDays) ||
      horizonDays === 7 && panel !== "matched" ||
      typeof drain !== "boolean" || drain && horizonDays !== 7 ||
      ![treatment.implementation, treatment.defects].every(mode => ["native", "matched"].includes(mode)))
    throw new Error("Invalid adoption workload treatment");
  const batches = Array.from({ length: horizonDays }, (_, day) =>
    drain && day >= 4 ? [] : arrivals(workloadSeed, day, 1));
  const intake = treatment.compressedIntake ? compressIntake(batches) : batches;
  const demand = intake.map(day => day.map(tuple));
  if (canonical(scenario.data.issues.map(tuple)) !== canonical(demand[0]))
    throw new Error("Unmatched initial adoption tasks");
  const receipts = { claims: [], assessments: [] };
  const delegates = new Map();
  const trace = treatment.sessionTrace && (receipts.sessions = { decisions: [], releases: [], byOwner: {} });
  if (trace) for (const owner of authors) trace.byOwner[owner] = {
    noTask: 0, occupiedSeconds: [0, 0, 0], executingSeconds: [0, 0, 0], overloadSeconds: 0,
  };
  if (treatment.extraSession) receipts.peakDelegatedSessions = 0;
  const active = new Map(), submitted = new Set(), started = new Set();
  let nextDay = 0, extraTasks = 0, cancelledImplementations = 0, abandoned = 0;
  let concurrentImplementations = 0, concurrentAuthorTasks = 0;
  let dayFour;

  function attach(world) {
    world.playbooks.observeImplementationStudy({
      matchImplementation: treatment.implementation === "matched",
      matchDefects: treatment.defects === "matched",
      agentHazard: treatment.agentHazard,
      ...(trace && {
        sessionDecision(row) {
          if (!trace.byOwner[row.owner]) return;
          if (row.tasks.length) trace.decisions.push(row);
          else trace.byOwner[row.owner].noTask++;
        },
        sessionInterval(id, dt, occupied, executing, overloadSeconds) {
          const actor = trace.byOwner[id];
          if (!actor) return;
          actor.occupiedSeconds[occupied] += dt;
          actor.executingSeconds[executing] += dt;
          actor.overloadSeconds += overloadSeconds;
        },
      }),
      claimed(row) { receipts.claims.push(row); },
      assessed(row) { receipts.assessments.push(row); },
    });
    // Use ordered events for both edges: a single world step can release and reclaim a seat.
    world.on("playbook:claimed", ({ action, target, owner }) => {
      if (!implementation(action)) return;
      if (active.has(target)) throw new Error("Duplicate active implementation");
      started.add(target);
      active.set(target, owner);
      if (treatment.extraSession && action === "delegate") {
        delegates.set(owner, (delegates.get(owner) ?? 0) + 1);
        receipts.peakDelegatedSessions = Math.max(receipts.peakDelegatedSessions, delegates.get(owner));
      }
      concurrentImplementations = Math.max(concurrentImplementations, active.size);
      concurrentAuthorTasks = Math.max(concurrentAuthorTasks, [...active.values()].filter(id => id === owner).length);
    });
    function finish({ action, target, owner, time }, completed) {
      if (!implementation(action)) return;
      if (active.get(target) !== owner) throw new Error("Unmatched implementation release");
      active.delete(target);
      if (trace && action === "delegate") trace.releases.push({ owner, target, at: time, completed });
      if (treatment.extraSession && action === "delegate") delegates.set(owner, delegates.get(owner) - 1);
      if (completed) submitted.add(owner);
      else cancelledImplementations++;
    }
    world.on("playbook:completed", row => finish(row, true));
    world.on("playbook:cancelled", row => finish(row, false));
    world.on("playbook:abandoned", () => abandoned++);
  }

  function advance(town, world, day) {
    if (day !== nextDay || day >= horizonDays) throw new Error("Invalid adoption workload day");
    if (!day) attach(world);
    // Additional opportunities, not forced starts: at most one per submitting author per day.
    if (day && panel === "endogenous") {
      const extra = arrivals(workloadSeed, day, 2).slice(authors.length).filter(issue => submitted.has(issue.work.assigneeId));
      extraTasks += extra.length;
      intake[day].push(...extra);
      demand[day].push(...extra.map(tuple));
    }
    submitted.clear();
    if (day) {
      const state = town.toState(world.model);
      state.issues.push(...intake[day]);
      world.update(state);
    }
    for (const row of demand[day]) {
      const issue = world.model.byId.get(row[0]);
      if (issue?.kind !== "issue" || canonical(tuple(issue)) !== canonical(row))
        throw new Error("Unmatched adoption task intake");
    }
    advanceTrust(town, world, seed, treatment, day, undefined, { addDemand: false });
    nextDay++;
    // Capture before the next dispatch, which can have the same timestamp.
    if (treatment.testingMode && nextDay === 4 && horizonDays === 7) {
      const { reviewLedger: ledger } = world.playbooks.snapshot();
      dayFour = {
        arrived: ledger.obligations.length,
        open: ledger.obligations.filter(s => s.status === "open").map(s => s.id),
        waitingSeconds: ledger.requests.reduce((n, r) => n + r.waitingSeconds, 0),
      };
    }
  }

  function queueObservation(ledger, intervals) {
    const runs = intervals.filter(r => r.category === "inspection");
    const inspected = new Set(runs.map(r => canonical([r.repositoryId, r.requestKey, r.actorId])));
    const carry = new Set(dayFour?.open);
    return {
      inspectionRuns: runs.length, inspectedPairs: inspected.size,
      eligibleRevisions: ledger.requests.filter(r => r.lifecycle.firstEligibleCandidateAt != null).length,
      offeredRevisions: ledger.requests.filter(r => r.lifecycle.firstOfferAt != null).length,
      onShiftBlockerSeconds: ledger.onShiftBlockerSeconds,
      ...(dayFour && { dayFour: {
        arrived: dayFour.arrived, open: carry.size, waitingSeconds: dayFour.waitingSeconds,
        carryOutcomes: ledger.obligations.filter(s => carry.has(s.id)).map(s => s.status),
      } }),
    };
  }

  function observe(world) {
    if (nextDay !== horizonDays) throw new Error("Incomplete adoption workload");
    const { claims, assessments } = receipts;
    const { stats, jobs, ledger } = world.playbooks.save();
    const pending = jobs.filter(([, job]) => implementation(job.action));
    const initialDefects = assessments.reduce((n, row) => n + row.defects.length, 0);
    if (claims.length !== stats.submissions + cancelledImplementations + active.size ||
        pending.length !== active.size || pending.some(([, job]) => active.get(job.target) !== job.owner) ||
        initialDefects !== Object.values(ledger).reduce((n, row) => n + row.initial, 0))
      throw new Error("Unreconciled implementation or defect exposure");
    return {
      tasksStarted: started.size, unstartedTasks: demand.flat().length - started.size, extraTasks,
      implementationClaims: claims.length, implementationsInProgress: active.size, cancelledImplementations,
      concurrentImplementations, concurrentAuthorTasks, abandoned,
      matchedImplementationClaims: claims.filter(row => row.matched).length,
      implementationDemandHours: claims.reduce((n, row) => n + row.base, 0) / 3600,
      implementationDelayHours: claims.reduce((n, row) => n + row.delay, 0) / 3600,
      initialDefectExposures: assessments.length, matchedDefectExposures: assessments.filter(row => row.matched).length,
      initialDefects,
    };
  }
  return { demand, advance, observe, receipts, queueObservation };
}
