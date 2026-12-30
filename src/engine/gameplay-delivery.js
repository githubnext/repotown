import { defineActions } from "./actions.js";
import { fields, whole } from "./playbooks/manifest.js";
import { oneOf, random } from "./util.js";

export const productChecks = defineActions({ on: ["pull_request"], permissions: ["contents:read"],
  jobs: [{ id: "verify", steps: ["build", "test"] }] });

export function validateQuality(q) {
  const probabilities = ["defectPercent", "workflowDefectPercent", "manualDetection", "testDetection", "reviewDetection", "mainDetection", "outagePercent"];
  const hours = ["manualHours", "repairHours", "responseHours"];
  fields(q, [...probabilities, ...hours, "repairPolicy"], "scenario.quality");
  for (const key of probabilities) whole(q[key], 0, 100, key);
  for (const key of hours) whole(q[key], 1, 40, key);
  oneOf(q.repairPolicy, ["author", "none"], "product repair policy");
}

// Operational portfolios have neither a native town defect ledger nor an
// architecture plan. Pin one potential fault and detection tickets to each
// authored revision, never to the scheduler's policy-dependent work serial.
export function delivery(seed, q, submit, testAsset, chargeTest) {
  const outages = new Set(), ready = [], repairs = [], history = [];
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
    const { defect, severe, patch, mainTest } = revision(`${id}:${attempt}`, suite?.actions, "src/parcel.js", q.defectPercent);
    const work = submit("product", effort, { actor: author, priority: attempt ? 4 : 1, incident, product: true,
      deploy: 1, mainTest, ...repairsMain && { repairsMain }, ...patch },
      null, { change, defect, severe, suite });
    if (repairsMain) {
      totals.mainRepairPRs++;
      history.push({ at: clock, id, attempt, author, work, result: "repair", repairsMain, testing: suite?.id ?? "manual" });
    }
  }

  function observe(until) {
    const key = !totals.deployments ? "preDeploymentHours" : outages.size ? "outageHours" : "availableHours";
    totals[key] += until - clock;
    if (totals.mainBlocked) totals.mainBlockedHours += until - clock;
    clock = until;
  }

  function event(e, job) {
    const { change, defect, severe, suite } = job;
    const { id, attempt, author, feature } = change;
    const at = e.time + 1;
    if (e.type === "work") {
      if (e.manualTest) totals.manualTestHours++;
      else if (attempt) totals.repairHours++;
    }
    if (e.type === "ci" && e.kind === "push") totals.mainTestHours++;
    else if (e.type === "ci" && e.step === "test") {
      totals.testRunnerHours++;
      chargeTest(suite);
    }
    if (!["reject", "failed", "complete", "main-checks"].includes(e.type)) return;
    let result;
    if (e.type === "main-checks") {
      observe(at);
      if (e.conclusion === "success") {
        if (totals.mainBlocked) history.push({ at, id, attempt, author, work: e.work, result: "green", testing: "main" });
        totals.mainBlocked = 0;
        return;
      }
      totals.mainBlocked = 1;
      totals.mainFailures++;
      result = "main";
    } else if (e.type === "reject") {
      totals.reviewCaught++;
      result = "review";
    } else if (e.type === "failed") {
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
    history.push({ at, id, attempt, author, work: e.work, result, testing: result === "main" ? "main" : suite?.id ?? "manual" });
    if (q.repairPolicy === "author" && defect) {
      const escaped = e.type === "complete";
      const repairsMain = result === "main" ? e.work : escaped ? undefined : change.repairsMain;
      if (repairsMain) observe(at);
      repairs.push({ ...change, attempt: attempt + 1, deployed: change.deployed || escaped,
        repairsMain, incident: !!repairsMain || outages.has(id), effort: q.repairHours + (escaped ? q.responseHours : 0) });
    }
  }

  return { event, history,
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
      observe(time);
      const exposed = time - totals.preDeploymentHours;
      return { ...totals, uptime: time ? totals.availableHours / time : 0,
        deployedUptime: exposed ? totals.availableHours / exposed : null,
        featureVelocity: week ? totals.features / week : 0, unfinishedFeatures: totals.featureDemand - totals.features,
        openOutages: Number(outages.size > 0) };
    } };
}
