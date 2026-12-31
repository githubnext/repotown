import { defineActions } from "./actions.js";
import { createDefectIdentity, defectIdentityId, projectDefectLifecycle } from "./defect-identity.js";
import { fields, freeze, whole } from "./playbooks/manifest.js";
import { verifyNativeRepairs } from "./playbooks/quality.js";
import { recordTestingEvidence } from "./testing-evidence.js";
import { oneOf, random } from "./util.js";

export const productChecks = defineActions({ on: ["pull_request"], permissions: ["contents:read"],
  jobs: [{ id: "verify", steps: ["build", "test"] }] });

// The contracts are shared, not the sampling models or their clocks.
export const deliveryQualityProfiles = freeze({
  gameplay: { id: "gameplay-reduced", clock: "portfolio-hours", defects: "one-ticket-per-revision",
    detection: "fixed-conditional-probabilities", repair: "replace-revision", production: "immediate-observation" },
  native: { id: "native-town", clock: "seconds", defects: "workload-and-quality",
    detection: "reach-assertions-and-review-effort", repair: "per-finding", production: "separate-board" },
});

export function validateQuality(q) {
  const probabilities = ["defectPercent", "workflowDefectPercent", "manualDetection", "testDetection", "reviewDetection", "mainDetection", "outagePercent"];
  const hours = ["manualHours", "repairHours", "responseHours"];
  fields(q, [...probabilities, ...hours, "repairPolicy"], "scenario.quality");
  for (const key of probabilities) whole(q[key], 0, 100, key);
  for (const key of hours) whole(q[key], 1, 40, key);
  oneOf(q.repairPolicy, ["author", "none"], "product repair policy");
}

function productDefect(change, path, repair) {
  const { id, author, attempt, parentDefectId } = change;
  const identity = createDefectIdentity({ defectId: defectIdentityId(id, attempt), repositoryId: "parcel",
    originatingChangeId: id, originatingRevision: attempt, affectedComponents: [path],
    parentDefectId, originatingRepairId: repair?.repairId });
  return { id: identity.defectId, identity, authorId: author, codeRevision: attempt, status: "latent",
    discoveredBy: [], evidence: [] };
}

function repairAttempt({ id, author, attempt, parentDefectId }) {
  return { repairId: JSON.stringify(["parcel", id, "repair", attempt, author]), repositoryId: "parcel",
    targetId: id, actorId: author, assisted: false, fromRevision: attempt - 1, resultingRevision: attempt,
    targetDefectIds: [parentDefectId], resolvedDefectIds: [parentDefectId], incompleteDefectIds: [],
    introducedDefectIds: [], effortSeconds: 0, verificationStatus: "pending", verifiedAt: null,
    verifiedBy: null, verificationCheckId: null };
}

function detector(e, job, result) {
  switch (result) {
    case "manual": return { channel: "manual", strategy: "scripted-manual", actorId: job.change.author,
      checkId: `manual:${e.work}` };
    case "review": return { channel: "review", strategy: "code-review", actorId: e.actor,
      checkId: `review:${e.work}:${e.actor}` };
    case "test": return { channel: "automated", strategy: "traditional-ci", actorId: "CI",
      assetId: job.suite.id, checkId: job.testRun };
    case "main": return { channel: "automated", strategy: "traditional-ci", actorId: "CI",
      assetId: "main", checkId: e.run };
    case "escape":
    case "outage": return { channel: "incident", strategy: "production-incident", actorId: "production",
      checkId: `deployment:${e.work}` };
  }
}

function verify(job, actorId, checkId, at) {
  if (!job.repair) return;
  const { repair, defect, change } = job;
  const bugs = defect?.confirmedAt != null ? [{ identity: defect.identity, found: true }] : [];
  verifyNativeRepairs({ revision: change.attempt, repair: { attempts: [repair] }, bugs }, actorId, checkId, at);
}

function confirm(e, job, result, at) {
  const { defect, repair, severe } = job;
  const source = detector(e, job, result);
  recordTestingEvidence(defect, { ...source, observedAt: at, confirmedAt: at });
  if (repair) repair.introducedDefectIds.push(defect.id);
  if (e.type === "complete") {
    defect.status = "escaped";
    defect.escapedObserved = true;
    defect.escapedAt = at;
    if (severe) defect.incidentAt = at;
  } else verify(job, source.actorId, source.checkId, at);
  // No tickets, private detector indexes or unobserved severity in player history.
  const { identity, id, authorId, status, evidence, firstConfirmationEvidenceId, discoveredBy, firstObservedAt,
    confirmedAt, escapedObserved, escapedAt, incidentAt } = defect;
  return { identity, id, authorId, status, evidence, firstConfirmationEvidenceId, discoveredBy, firstObservedAt,
    confirmedAt, regression: !!repair, ...escapedObserved && { escapedObserved, escapedAt, incidentAt },
    lifecycle: projectDefectLifecycle({ defect, merged: result === "main" }) };
}

// Pin one potential fault and detection tickets to each authored revision,
// never to the scheduler's policy-dependent work serial.
export function delivery(seed, q, submit, testAsset, chargeTest) {
  const outages = new Set(), ready = [], repairs = [], history = [];
  const profile = deliveryQualityProfiles.gameplay;
  const record = row => history.push(freeze({ ...row, qualityProfile: profile.id }));
  const totals = { product: 0, productDemand: 0, featureDemand: 0, features: 0, deployments: 0, featureDeployments: 0, rawFeatures: 0,
    escapes: 0, manualCaught: 0, testsCaught: 0, reviewCaught: 0, manualTestHours: 0, testRunnerHours: 0,
    mainTestHours: 0, mainFailures: 0, mainRepairPRs: 0, mainBlockedHours: 0, mainBlocked: 0,
    repairHours: 0, outages: 0, recoveries: 0, outageHours: 0, preDeploymentHours: 0, availableHours: 0 };
  let clock = 0;

  function revision(id, suite, path, risk) {
    const hit = (name, percent) => random(`quality:${seed}:${id}:${name}`)() * 100 < percent;
    const defect = hit("defect", risk);
    const test = !defect || !hit(suite ? "actions" : "manual", suite ? q.testDetection : q.manualDetection);
    const review = !defect || !hit("review", q.reviewDetection);
    return { defect, severe: defect && hit("outage", q.outagePercent), mainTest: !defect || !hit("main", q.mainDetection),
      patch: { files: [{ path, build: true, test, review }],
        ...suite ? { actions: suite } : { manualTestHours: q.manualHours, ci: 1 } } };
  }

  function schedule(change) {
    const { id, author, effort, attempt, incident, repairsMain } = change;
    const suite = testAsset();
    const path = "src/parcel.js";
    const { defect: faulty, severe, patch, mainTest } = revision(`${id}:${attempt}`, suite?.actions, path, q.defectPercent);
    const repair = attempt ? repairAttempt(change) : null;
    const defect = faulty ? productDefect(change, path, repair) : null;
    const work = submit("product", effort, { actor: author, priority: attempt ? 4 : 1, incident, product: true,
      deploy: 1, mainTest, ...repairsMain && { repairsMain }, ...patch },
      null, { change, defect, repair, severe, suite });
    if (repairsMain) {
      totals.mainRepairPRs++;
      record({ at: clock, id, attempt, author, work, result: "repair", repairsMain, repairId: repair.repairId,
        testing: suite?.id ?? "manual" });
    }
  }

  function accrue(row, until) {
    const key = !totals.deployments ? "preDeploymentHours" : outages.size ? "outageHours" : "availableHours";
    row[key] += until - clock;
    if (totals.mainBlocked) row.mainBlockedHours += until - clock;
  }

  function observe(until) {
    accrue(totals, until);
    clock = until;
  }

  function event(e, job) {
    if (job.settled) return;
    const { change, defect, repair, severe, suite } = job;
    const { id, attempt, author, feature } = change;
    const at = e.time + 1;
    if (e.type === "work") {
      if (e.manualTest) totals.manualTestHours++;
      else {
        if (defect) defect.identity.introducedAt = at;
        if (repair) {
          totals.repairHours++;
          repair.startedAt ??= e.time;
          repair.effortSeconds += 3600;
          repair.at = at;
        }
      }
    }
    if (e.type === "ci" && e.kind === "push") totals.mainTestHours++;
    else if (e.type === "ci" && e.step === "test") {
      totals.testRunnerHours++;
      job.testRun = e.run;
      chargeTest(suite, e);
    }
    if (!["reject", "failed", "complete", "main-checks"].includes(e.type)) return;
    let result;
    if (e.type === "main-checks") {
      observe(at);
      if (e.conclusion === "success") {
        verify(job, "CI", e.run, at);
        if (totals.mainBlocked) record({ at, id, attempt, author, work: e.work, result: "green", testing: "main" });
        totals.mainBlocked = 0;
        return;
      }
      if (e.conclusion !== "failure") return;
      totals.mainBlocked = 1;
      totals.mainFailures++;
      result = "main";
    } else if (e.type === "reject") {
      totals.reviewCaught++;
      result = "review";
    } else if (e.type === "failed") {
      if (e.failure !== (suite ? "test" : "manual test")) return;
      if (suite) totals.testsCaught++;
      else totals.manualCaught++;
      result = suite ? "test" : "manual";
    } else {
      observe(at);
      totals.deployments++;
      if (feature) {
        totals.featureDeployments++;
        if (!change.deployed) totals.rawFeatures++;
      }
      if (defect) {
        totals.escapes++;
        if (severe) {
          if (!outages.size) totals.outages++;
          outages.add(id);
        }
        result = severe ? "outage" : "escape";
      } else {
        result = outages.delete(id) ? "restored" : "clean";
        if (result === "restored" && !outages.size) totals.recoveries++;
        ready.push(change);
        // A clean change deployed during another incident is not usable yet.
        if (!outages.size) for (const delivered of ready.splice(0)) {
          totals.product++;
          if (delivered.feature) totals.features++;
        }
      }
    }
    job.settled = true;
    // Only confirmed regressions can appear on a repair. A green check is
    // never allowed to disclose the ticket for a later production escape.
    const finding = defect && confirm(e, job, result, at);
    const incidentId = result === "outage" || result === "main" ? finding.firstConfirmationEvidenceId : change.incidentId;
    record({ at, id, attempt, author, work: e.work, result, testing: result === "main" ? "main" : suite?.id ?? "manual",
      ...incidentId && { incidentId },
      ...finding && { defect: finding }, ...repair && { repair } });
    if (q.repairPolicy === "author" && finding) {
      const escaped = e.type === "complete";
      const repairsMain = result === "main" ? e.work : escaped ? undefined : change.repairsMain;
      if (repairsMain) observe(at);
      repairs.push({ ...change, attempt: attempt + 1, parentDefectId: defect.id, incidentId, deployed: change.deployed || escaped,
        repairsMain, incident: !!repairsMain || outages.has(id), effort: q.repairHours + (escaped ? q.responseHours : 0) });
    }
  }

  return { event, profile, get history() { return history.slice(); },
    workflow(id, path) {
      return revision(id, productChecks, path, q.workflowDefectPercent);
    },
    offer(change) {
      totals.productDemand++;
      if (change.feature) totals.featureDemand++;
      schedule({ ...change, attempt: 0, incident: false });
    },
    respond() {
      for (const change of repairs.splice(0)) schedule(change);
    },
    measures(week, time) {
      const row = { ...totals };
      accrue(row, time);
      const exposed = time - row.preDeploymentHours;
      return { ...row, uptime: time ? row.availableHours / time : 0,
        deployedUptime: exposed ? row.availableHours / exposed : null,
        featureVelocity: week ? totals.features / week : 0, unfinishedFeatures: totals.featureDemand - totals.features,
        openOutages: Number(outages.size > 0) };
    } };
}
