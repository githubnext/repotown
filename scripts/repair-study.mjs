// Independent observations are entire towns, never PRs, developers or ticks.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import RepoTown from "../src/engine/index.js";
import { DAY } from "../src/engine/economy.js";
import { checkApprovals } from "./check-approvals.mjs";
import { contrast, scorecard } from "./playbook-study.mjs";

const map = (object, fn) => Object.fromEntries(Object.entries(object).map(([key, value]) => [key, fn(value, key)]));
const sum = values => values.reduce((a, b) => a + b, 0);
const ratio = (n, d) => d ? n / d : null;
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
const arms = {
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

const panels = {
  A: ["control", "small", "large"], B: ["control", "poor", "excellent"], C: ["control", "noSpread", "wide"],
  D: ["control", "novice", "unfamiliar", "expert"], E: ["control", "brief", "juniorReview", "blind", "thorough", "tests"],
  F: ["mixed", "interrupted", "deferred", "interruptedDeferred"], G: ["weak", "strong", "weakLow", "strongLow"],
  H: ["clean", "debt"], I: ["mixed", "agent"], J: ["mixed", "deferred", "batched", "senior", "adaptive"],
  density: ["control", "noDefects", "dense"], sizeExponent: ["large", "flatter"], qualityExponent: ["poor", "steeper"],
  frequency: ["oneMeeting", "interrupted"], recovery: ["interrupted", "noCheckpoint"], debtFactor: ["debt", "noDebtMultiplier"],
  agentParameters: ["agent", "fast", "expensive", "unreliable", "partial"],
  agentFallback: ["partialLong", "fallback"],
};

export function distribution(values) {
  const sorted = values.filter(v => v != null).sort((a, b) => a - b);
  assert(sorted.every(Number.isFinite));
  const n = sorted.length;
  if (!n) return { n };
  const total = sum(sorted), mean = total / n;
  const moment = k => sum(sorted.map(x => (x - mean) ** k)) / n;
  const sd = Math.sqrt(moment(2));
  const q = p => sorted[Math.ceil(n * p) - 1];
  return { n, mean, p50: q(.5), p90: q(.9), p99: q(.99), zeroShare: sorted.filter(v => !v).length / n,
    skewness: sd ? moment(3) / sd ** 3 : null, topFifthShare: ratio(sum(sorted.slice(-Math.ceil(n / 5))), total) };
}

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
  assert.deepEqual(world.errors, []);
  metrics.adaJobs = jobs.ada;
  metrics.busiestJobs = Math.max(...Object.values(jobs));
  return { seed, metrics, rows };
}

function summarizePRs(runs) {
  const rows = runs.flatMap(run => run.rows);
  const merged = rows.filter(p => p.state === "merged");
  const fields = ["intrinsicMinutes", "activeMinutes", "elapsedMinutes", "flowMinutes", "reviews", "revisions", "repairWaitMinutes"];
  return { ...Object.fromEntries(fields.map(key => [key, distribution(rows.map(p => p[key]))])),
    mergedActiveMinutes: distribution(merged.map(p => p.activeMinutes)),
    positiveMergedMinutes: distribution(merged.filter(p => p.activeMinutes > 0).map(p => p.activeMinutes)) };
}

export function study(count = 32, panel = "development") {
  assert(Number.isSafeInteger(count) && count >= 2, "Use at least two distinct seeds");
  assert(["development", "validation"].includes(panel), "Expected development or validation");
  const seeds = Array.from({ length: count }, (_, i) => `repair-${panel}-${i}`);
  const runs = map(arms, (options, arm) => seeds.map(seed => {
    try { return run(seed, options); }
    catch (cause) { throw new Error(`Repair study: ${arm}, ${seed}`, { cause }); }
  }));
  const means = map(runs, rows => scorecard(rows));
  const distributions = map(runs, summarizePRs);
  const comparisons = map(panels, ([base, ...others]) =>
    Object.fromEntries(others.map(name => [name, contrast(runs[base], runs[name])])));
  const interactions = {
    interruptionByDeferral: contrast(runs.deferred, runs.interruptedDeferred, runs.mixed, runs.interrupted),
    repairQualityByDetection: contrast(runs.weak, runs.strong, runs.weakLow, runs.strongLow),
  };
  const checks = {
    size: means.small.initial < means.control.initial && means.control.initial < means.large.initial,
    quality: means.poor.initial > means.control.initial && means.control.initial > means.excellent.initial,
    noDefects: means.noDefects.initial === 0,
    zeroWork: distributions.control.mergedActiveMinutes.zeroShare > 0 && distributions.control.mergedActiveMinutes.zeroShare < 1,
    rightTail: distributions.control.mergedActiveMinutes.skewness > 0,
    assistanceUsed: means.agent.agentMinutes > 0,
    history: means.debt.initialDebt > means.clean.initialDebt,
  };
  const noMerges = map(runs, rows => rows.filter(row => !row.metrics.merges).map(row => row.seed));
  const measurements = map(runs, rows => map(rows[0].metrics, (_, key) => rows.map(row => row.metrics[key])));
  return { seeds, arms, panels, means, distributions, comparisons, interactions, checks, noMerges, measurements };
}

const outcomes = {
  A: ["initialPerPR", "activeMinutes", "reviews"], B: ["activeMinutes", "escapesPer100", "merges"],
  C: ["zeroReworkShare", "activeMinutes", "open"], D: ["activeMinutes", "elapsedMinutes", "regressionsPerRevision"],
  E: ["reviewMinutes", "detected", "escapesPer100", "activeMinutes"], F: ["flowMinutes", "repairWaitMinutes", "merges"],
  G: ["mergedShare", "revisions", "abandoned"], H: ["implementationMinutes", "activeMinutes", "interest", "submissions"],
  I: ["humanMinutes", "agentMinutes", "reviewMinutes", "escapesPer100", "cleanMerges", "tokenCost"],
  J: ["adaJobs", "adaCleanMerges", "escalations", "repairShare", "merges", "cleanMerges"],
  agentFallback: ["queued", "humanMinutes", "cleanMerges"],
};

function fieldsFor(key) {
  return outcomes[key] ?? (key === "agentParameters" ? outcomes.I : ["initialPerPR", "activeMinutes", "merges"]);
}

// Preserve primary outcome columns and their denominators without copying
// thousands of derived statistics into the ordinary playbook archive.
export function observations({ node, commit, dirty, seeds, arms, panels, measurements }) {
  const columns = map(measurements, (series, arm) => {
    const keys = Object.keys(panels).filter(key => panels[key].includes(arm)).flatMap(fieldsFor);
    const keep = new Set(["merges", "escaped", "open", "queued", "activeMinutes", "regressions", "revisions", ...keys]);
    return Object.fromEntries(Object.entries(series).filter(([key]) => keep.has(key)));
  });
  return { node, commit, dirty, seeds, arms, panels, measurements: columns };
}

function report(data) {
  const number = x => x == null ? "—" : Number(x.toFixed(3));
  const effect = ({ delta, ci95, n }) => `${number(delta)} [${ci95?.map(number).join(", ") ?? "—"}] (${n})`;
  const lines = [
    "# RepoTown repair study", "",
    `${data.commit}${data.dirty ? " (dirty)" : ""}, Node ${data.node}; ${data.seeds[0]} through ${data.seeds.at(-1)}.`,
    "Simulated treatment minus reference, paired 95% bootstrap intervals (towns). See spec/repair-study.md for units and censoring.", "",
    "Panel | Reference → treatment | Outcome | Reference | Treatment | Difference [95% CI] (n)",
    "---|---|---|---:|---:|---:",
  ];
  for (const [key, [base, ...others]] of Object.entries(panels)) {
    for (const arm of others) for (const field of fieldsFor(key)) {
      lines.push([key, `${base} → ${arm}`, field, number(data.means[base][field]), number(data.means[arm][field]),
        effect(data.comparisons[key][arm][field])].join(" | "));
    }
  }
  lines.push("", "Interaction | Merges | Active minutes", "---|---:|---:");
  for (const [key, metrics] of Object.entries(data.interactions))
    lines.push([key, effect(metrics.merges), effect(metrics.activeMinutes)].join(" | "));
  lines.push("", "Arm | PR distribution | n | P50 | P90 | P99 | Zero share | Skewness | Top fifth share",
    "---|---|---:|---:|---:|---:|---:|---:|---:");
  for (const arm of panels.C) for (const [key, d] of Object.entries(data.distributions[arm]))
    lines.push([arm, key, d.n, ...[d.p50, d.p90, d.p99, d.zeroShare, d.skewness, d.topFifthShare].map(number)].join(" | "));
  lines.push("", "## Structural checks", "");
  for (const [key, ok] of Object.entries(data.checks)) lines.push(`- ${key}: ${ok ? "observed" : "not observed"}`);
  for (const [key, seeds] of Object.entries(data.noMerges))
    if (seeds.length) lines.push(`- No merge by cutoff (${key}): ${seeds.join(", ")}`);
  return lines.join("\n");
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    seeds: { type: "string", default: "32" }, panel: { type: "string" }, markdown: { type: "boolean" },
  } });
  const git = (...args) => execFileSync("git", args, { cwd: import.meta.dirname, encoding: "utf8" }).trim();
  const commit = git("rev-parse", "HEAD"), dirty = !!git("status", "--porcelain", "--", "../src/engine", ".");
  const data = { node: process.version, commit, dirty, ...study(Number(values.seeds), values.panel) };
  console.log(values.markdown ? report(data) : JSON.stringify(data));
  if (data.seeds.length >= 32 && Object.values(data.checks).includes(false)) process.exitCode = 1;
}
