import { createActionRuntime } from "./action-runtime.js";
import { centralization } from "./centralization.js";
import { enterpriseTrial } from "./enterprise-twin.js";
import { enterprisePortfolio } from "./enterprise-example.js";
import { createPortfolio, restorePortfolio } from "./portfolio.js";
import { createGameplay } from "./gameplay.js";
import { gameDefinition } from "./gameplay-definition.js";
import { reconcileEconomics } from "./economic-accounting.js";
import { fingerprint } from "./convergence-workload.js";
import { sum } from "./experiment-statistics.js";
import { fail } from "./util.js";

// Fixed service replay, not a claim that these policies generate the same
// workload. Only the registered control arm pays for this independent panel.
function workshop(seed) {
  const definition = JSON.parse(gameDefinition("going-viral"));
  const { scenario } = definition.game;
  Object.assign(scenario, { developers: 4, opening: { triage: "assist", notes: "agentic", links: "shared", archive: "shared" } });
  Object.assign(scenario.market, { capital: 0, price: 0 });
  Object.assign(scenario.automation, { complexity: 1, frequency: 100, evolution: 0, churn: 0 });
  Object.assign(scenario.features, { arrivalPercent: 100, slots: 1, minHours: 1, maxHours: 1 });
  Object.assign(scenario.quality, { defectPercent: 100, workflowDefectPercent: 0, manualDetection: 0, testDetection: 0,
    reviewDetection: 0, mainDetection: 0, outagePercent: 100, repairHours: 1, responseHours: 1 });
  definition.game.capabilities = [{ id: "repeat", pressure: "customers", at: 1, title: "Repeat",
    hours: 2, frequency: 100, repo: "parcel" }];
  const game = createGameplay(seed, { definition: JSON.stringify(definition) });
  game.advance();
  if (game.snapshot().tasks.find(t => t.id === "notes").choices.includes("maintain"))
    game.act({ task: "notes", action: "maintain" });
  game.advance();
  game.advance();
  return { ...game.snapshot(), rows: game.transactions(), treatment: fingerprint(definition) };
}

function actions(seed) {
  const runtime = createActionRuntime({ seed, capacity: 1, pricing: { version: 1, perSecond: 2 / 3600 } });
  const build = { jobs: [{ id: "ci", needs: [], steps: ["test"] }] };
  for (const failure of [false, true, false]) {
    const run = runtime.submit({ type: "push", repository: "enterprise/r1" }, "ci", build,
      { durations: { ci: 3600 }, ...failure && { failStep: "test" } });
    runtime.advance(runtime.now + 3600);
    if (run.conclusion !== (failure ? "failure" : "success")) fail("Unmatched CI treatment");
  }
  return runtime.transactions();
}

function twin(seed, credits, hours) {
  const repo = "enterprise/r1", receipts = [];
  const worker = { workflow: "maintenance", minutes: 60, credits: 1000 };
  const campaign = { id: "maintenance", version: 1, model: "empirical", strategy: "local",
    schedule: { start: 0, every: 24 }, policy: { mode: "live", workers: { fix: { workflow: worker.workflow } } },
    workers: { fix: worker }, cooldown: 0, perTarget: 1, reservation: 0,
    resources: { budget: 1000000, concurrency: 1, dispatches: 1, orchestrator: worker } };
  const model = enterpriseTrial(seed, { inventory: [{ id: 1, name: repo, repo }],
    policy: { campaigns: [campaign], budget: 1000000, concurrency: 1, reviewers: 1 },
    initial: { reviewQueue: 0, hidden: 0, debt: 0, busy: [] }, receipt: row => receipts.push(row),
    sample: () => ({ eligible: true, executed: true, success: true, credits, runtime: 1, proposed: true,
      reviewHours: hours, accepted: true, sustained: true, incident: true, recurrent: false, maintenanceHours: 2 }) });
  model.step();
  const flows = model.read();
  return { incidents: flows["incidents"], maintenance: flows["maintenance"], runnerHours: flows["runnerHours"],
    accounting: reconcileEconomics(receipts) };
}

function campaign(seed, jobs) {
  const receipts = [];
  const model = centralization(seed, { repositories: 2, staff: 0, wage: 60, runner: 2 }, row => {
    if (row.transaction) receipts.push(row.transaction);
  }, {
    workflows: [], start() {}, available: () => 80, consume() {},
    intake({ repositories, week, enqueue, charge }) {
      if (week) return;
      for (const [i, job] of jobs.entries()) {
        const repo = repositories[i % 2];
        const asset = { repo, id: job.id, workflow: job.kind, version: 1 };
        if (job.hours) enqueue(asset, repo.team, job.kind, job.hours);
        if (job.credits || job.runner) charge(asset, repo.team, job.kind, 0, (job.runner ?? 0) * 60, job.credits);
      }
    },
  });
  const { cost } = model.step();
  if (Math.abs(cost - sum(receipts.map(r => r.amounts.expenditure))) > 1e-8) fail("Unbalanced campaign costs");
  return jobs.map(({ id }) => {
    const rows = receipts.filter(row => row.automation === id);
    const report = reconcileEconomics(rows);
    if (!rows.length || report.transactions !== rows.length || report.unattributed) fail("Missing campaign service");
    return { id, ...report.quantities, expenditure: report.currencies.USD.expenditure };
  });
}

const total = (rows, key) => sum(rows.map(row => row.quantities[key] ?? 0));
const paid = rows => sum(rows.map(r => r.amounts.expenditure));

export function economicPanel(seed) {
  const { current, rows, deliveries, assets, treatment, economics } = workshop(seed);
  const ci = actions(seed), report = reconcileEconomics(rows);
  const labor = rows.filter(r => r.quantities.humanHours);
  const manual = labor.filter(r => r.task === "repeat" && r.category === "manual");
  const assisted = labor.filter(r => r.task === "triage" && r.category === "manual");
  const supervise = labor.filter(r => r.category === "supervision");
  const maintenance = labor.filter(r => r.category === "maintenance");
  const incident = deliveries.find(r => r.result === "outage" &&
    deliveries.some(d => d.repair?.targetDefectIds.includes(r.defect.id)));
  const repair = labor.filter(r => r.defect === incident?.defect.id && r.incident === incident?.incidentId && !r.manualTest &&
    r.category === "repair" && r.actor === incident?.author);
  const shared = assets.filter(a => a.kind === "shared" || a.task === "template");
  const sharedRows = rows.filter(r => r.amounts.expenditure != null && shared.some(a => a.id === r.automation));
  const inputs = [
    { id: "recurring", kind: "operations", hours: manual.length },
    { id: "assisted", kind: "operations", hours: assisted.length, credits: total(assisted, "credits") },
    { id: "supervision", kind: "supervision", hours: supervise.length },
    { id: "ci", kind: "ci", runner: 1 },
    { id: "maintenance", kind: "repair", hours: maintenance.length },
    { id: "recovery", kind: "failed", runner: total(ci.slice(1), "runnerHours") },
    { id: "escape", kind: "incident", hours: repair.length },
    ...shared.map(a => ({ id: a.id, kind: "installation", hours: a.humanHours, runner: a.runnerHours, credits: a.credits })),
  ];
  const services = campaign(seed, inputs);
  const twinRow = twin(seed, total(assisted, "credits"), 2);
  const enterprise = createPortfolio(enterprisePortfolio(seed));
  enterprise.run(6);
  const checkpoint = enterprise.snapshot(), center = checkpoint.enterprise.centers[0];
  const fiscal = reconcileEconomics(restorePortfolio(JSON.parse(JSON.stringify(checkpoint))).transactions());
  const { reserved, committed, revenue, expenditure } = report.currencies.USD;
  if (!incident || !current.insolvent || !twinRow.incidents || !twinRow.maintenance || shared.length !== 3 ||
      !manual.length || !assisted.length || !repair.length || !maintenance.length || !center.committed ||
      report.unattributed || report.transactions !== rows.length)
    fail("Missing economic treatment or receipt");
  return { version: 1, seed, treatment, inputs, digest: fingerprint(inputs), services,
    defect: incident.defect.id, evidence: incident.defect.firstConfirmationEvidenceId, repair: repair[0].repair,
    actions: ci, twin: { debt: twinRow.maintenance, runnerHours: twinRow.runnerHours,
      credits: twinRow.accounting.quantities.credits },
    enterprise: { committed: center.committed, actual: center.actual, journal: fiscal.currencies["portfolio-unit"] },
    gameplay: { payroll: paid(manual), remediation: paid(repair), allocation: paid(sharedRows),
      gross: sum(shared.map(a => a.grossHours)), netValue: sum(shared.map(a => a.netValue)),
      cash: current.cash, committed: economics.committed, journal: { reserved, committed, expenditure, revenue } } };
}
