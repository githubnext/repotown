import assert from "./assert.js";
import RepoTown from "../index.js";
import { DAY } from "../economy.js";
import { checkApprovals } from "./check-approvals.js";
import { sum, ratio } from "../experiment-statistics.js";

const people = ["ada", "bea", "cam", "dev", "eli"].map((id, i) => ({ id, avatar: i % 2 ? "mona" : "ducky", script: "idle" }));
const ids = people.map(p => p.id);
const books = new Map(RepoTown.playbooks.map(book => [book.id, book]));

const mixed = { issues: 10, days: 5, ci: true };
const interrupted = { ...mixed, interruptions: 4 };
const iteration = { ...mixed, policy: "rewrite", days: 12 };
const long = { issues: 30, days: 19, ci: true, history: "refactor" };
const agent = { ...mixed, policy: "agent" };
const partial = { ...agent, repair: { agentCoverage: 40 } };

// Shared controls are simulated just once per seed. Only the listed contrasts
// are matched: never compare a five-day cohort directly to a 19-day backlog.
export const arms = {
  control: {}, small: { size: 20 }, large: { size: 400 }, flatter: { size: 400, repair: { sizeExponent: .45 } },
  poor: { quality: 35 }, excellent: { quality: 95 }, steeper: { quality: 35, repair: { qualityExponent: 2 } },
  noDefects: { repair: { defectDensity: 0 } }, dense: { repair: { defectDensity: 8 } },
  noSpread: { repair: { sigma: 0 } }, wide: { repair: { sigma: 1.5 } },
  novice: { skills: [35, 55] }, unfamiliar: { familiarity: 10 },
  expert: { skills: [90, 100], familiarity: 95 },
  brief: { brief: true }, juniorReview: { reviewer: 40 }, blind: { repair: { thoroughness: 0 } },
  thorough: { repair: { thoroughness: 180 } }, tests: { ci: true },
  mixed, interrupted, oneMeeting: { ...mixed, interruptions: 1 }, deferred: { ...mixed, policy: "deferred" },
  interruptedDeferred: { ...interrupted, policy: "deferred" }, noCheckpoint: { ...interrupted, checkpointPercent: 0 },
  weak: { ...iteration, repair: { repairQuality: 35 } }, strong: { ...iteration, repair: { repairQuality: 95 } },
  weakLow: { ...iteration, repair: { repairQuality: 35, thoroughness: 35 } },
  strongLow: { ...iteration, repair: { repairQuality: 95, thoroughness: 35 } },
  clean: long, debt: { ...long, history: "rapid" },
  noDebtMultiplier: { ...long, history: "rapid", repair: { debtFactor: 0 } },
  agent, fast: { ...agent, repair: { agentSpeed: 200 } }, expensive: { ...agent, repair: { agentCost: 200 } },
  unreliable: { ...agent, repair: { agentQuality: 40 } }, partial,
  partialLong: { ...partial, days: 19 }, fallback: { ...partial, days: 19, fallback: true },
  batched: { ...mixed, policy: "batched" }, senior: { ...mixed, policy: "senior" },
  adaptive: { ...mixed, policy: "adaptive" },
};


function scenario(seed, {
  size = 100, quality = 70, skills = [65, 95], familiarity = 65, reviewer = 85, interruptions = 0,
  repair = {}, checkpointPercent = 60, issues = 0, history = "", ci = false, policy = "immediate", brief = false, fallback = false,
}) {
  const developers = Object.fromEntries(ids.map((id, i) => [id, {
    skills: { ui: i < 2 ? skills[i] : reviewer }, familiarity: i < 2 ? familiarity : 75,
  }]));
  const regions = ["form", "page", "menu", "list"];
  const work = i => ({ domain: "ui", regions: [regions[i % regions.length]], priority: i % 3 ? "maintenance" : "security" });
  const pulls = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, size,
    work: { ...work(i), ...(!history && { regions: [`patch${i}`] }), initialQuality: quality, authorId: ids[i % 2] } }));
  const previous = history ? Array.from({ length: 3 }, (_, i) => ({
    id: `old${i}`, state: "merged", work: { domain: "ui", regions, strategy: history },
  })) : [];
  const input = { name: "sample/repair", host: false, people, pulls: [...previous, ...pulls],
    issues: Array.from({ length: issues }, (_, i) => ({ id: `issue${i}`, work: work(i) })),
    runs: ci ? [{ id: "ci", status: "success" }] : [] };
  const meetings = Array.from({ length: interruptions }, (_, i) => ({ start: 600 + 105 * i, minutes: 60 / interruptions }));
  const world = RepoTown.createWorld(input, { seed, step: .25, features: { agents: true, sessions: true },
    simulation: { developers, repair, checkpointPercent, meetings, flakePercent: 0, weeklyCoins: 500 } });
  checkApprovals(world);
  const review = structuredClone(books.get("town.review")), fix = structuredClone(books.get("town.repair"));
  const rule = review.contributes.find(c => c.rule).rule;
  rule.priority = 10;
  if (brief) {
    delete rule.model.workHours;
    rule.model.workMinutes = [[15, 50], [30, 50]];
  }
  fix.contributes.find(c => c.rule).rule.action.policy = policy;
  if (fallback) {
    const human = structuredClone(fix.contributes.find(c => c.rule));
    human.id = "human";
    human.rule.action.policy = "deferred";
    human.rule.repair = { agentEligible: false };
    fix.contributes.push(human);
  }
  world.playbooks.enable(review, issues ? ids : ids.slice(2));
  world.playbooks.enable(fix, issues ? ids : ids.slice(0, 2));
  if (issues) world.playbooks.enable(books.get("town.code"), ids);
  return { world, pulls };
}

const totals = ["generated", "detected", "repaired", "intrinsicMinutes", "remainingMinutes", "completedMinutes", "activeMinutes",
  "humanMinutes", "agentMinutes", "elapsedMinutes", "flowMinutes", "reviewMinutes", "revisions", "reviews",
  "repairWaitMinutes", "reviewWaitMinutes", "ciMinutes", "escaped", "regressions", "abandoned", "escalations",
  "debtMinutes", "implementationMinutes"];

export function run(seed, options = {}) {
  const { world, pulls } = scenario(seed, options), board = world.playbooks;
  const initialDebt = world.model.debt.principal;
  const days = options.days ?? 5;
  const jobs = Object.fromEntries(ids.map(id => [id, 0]));
  world.on("playbook:completed", ({ owner }) => jobs[owner]++);
  for (let i = 0; i < days * DAY / world.game.step; i++) world.step();
  const { stats, ledger, error, payroll } = board.snapshot();
  assert.equal(error, null);
  const rows = board.repairs(), merged = rows.filter(p => p.state === "merged");
  assert.equal(rows.length, pulls.length + stats.submissions);
  assert.equal(merged.length, stats.merges);
  for (const pull of pulls) {
    const p = rows.find(r => r.id === pull.id);
    assert.equal(p.initialQuality, pull.work.initialQuality);
    assert.equal(p.initialSize, pull.size);
  }
  for (const p of rows) {
    assert(p.quality >= 0 && p.quality <= 100 && p.observedQuality >= 0 && p.observedQuality <= 100);
    assert(p.repaired <= p.detected && p.detected <= p.generated);
    assert(p.completedMinutes <= p.assignedMinutes,
      `${seed} ${p.id}: completed ${p.completedMinutes} > assigned ${p.assignedMinutes}`);
    if (p.state === "merged") assert.equal(p.repaired + p.escaped, p.generated);
    for (const key of totals) assert(Number.isFinite(p[key]) && p[key] >= 0, `Invalid ${p.id}.${key}`);
  }
  const total = field => sum(rows.map(p => p[field]));
  const initial = sum(Object.values(ledger).map(r => r.initial));
  assert.equal(total("generated"), initial + total("regressions"));
  const capacityMinutes = Math.max(...rows.map(p => p.capacityMinutes));
  assert(Number.isFinite(capacityMinutes) && capacityMinutes > 0);
  const clean = merged.filter(p => !p.escaped);
  /** @type {Record<string, number | null>} */
  const metrics = {
    ...Object.fromEntries(totals.map(key => [key, total(key)])),
    initial, initialPerPR: initial / rows.length, pulls: rows.length, submissions: stats.submissions,
    merges: merged.length, cleanMerges: clean.length, open: rows.filter(p => p.state === "open").length,
    mergedShare: merged.length / rows.length, zeroReworkShare: ratio(merged.filter(p => !p.activeMinutes).length, merged.length),
    regressionsPerRevision: ratio(total("regressions"), total("revisions")),
    queued: rows.filter(p => p.queued).length, capacityMinutes, repairShare: ratio(total("humanMinutes"), capacityMinutes),
    initialDebt, principal: world.model.debt.principal, interest: world.model.debt.interest,
    tokenCost: stats.tokenCost, coinsPaid: payroll.paid, flowBreaks: stats.flowBreaks,
    adaCleanMerges: clean.filter(p => world.model.byId.get(p.id)?.work?.authorId === "ada").length,
  };
  // Completed job notifications arrive one step after settlement. Do not
  // extend any PR observations or include new work in the measured window.
  world.step();
  assert.equal(world.errors.length, 0, JSON.stringify(world.errors));
  metrics.adaJobs = jobs.ada;
  metrics.busiestJobs = Math.max(...Object.values(jobs));
  return { seed, metrics, rows };
}
