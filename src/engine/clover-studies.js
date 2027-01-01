// Browser-portable Clover studies router, conversation context, dual execution client, and Primer Study Card renderer.
import { elements } from "./dom.js";
import { OCTICONS, octiconSvg } from "./octicons.js";
import { browserStudyDiagnostics, formatStudyDiagnostics } from "./study-diagnostics.js";
import { validateMetricDependencyGraph } from "../../public/study-metrics.js";
import {
  compareStudyArms, DECISION_META, explainStudyResult, formatNum, formatSigned, formatStudyLimitations,
  metricDefinition, normalizeDirection, studyLimitations, summarizeStudyRun,
} from "./study-semantics.js";

/** @type {ReadonlyArray<{ id: string, title: string, category: string, odd: string, summary: string, question: string, arms: ReadonlyArray<string>, metrics: ReadonlyArray<string>, seeds: ReadonlyArray<number>, steps: number, keywords: ReadonlyArray<string> }>} */
export const TESTING_STUDIES = Object.freeze([
  Object.freeze({
    id: "testing-strategy-comparison",
    title: "Testing Strategy Comparison",
    category: "testing",
    odd: "testing-effectiveness.md#14-experimental-study-suite-studies-ag",
    summary: "Compare equal-budget manual, exploratory, traditional CI, weak-oracle CI, AI-generated, agentic exploratory, and adaptive hybrid strategies.",
    question: "Which testing strategy delivers the strongest defect detection and production quality per unit of cost?",
    arms: Object.freeze(["Scripted manual", "Manual exploratory", "Human-authored CI", "Weak-oracle CI", "Automated regression + exploration", "AI-generated testing", "Agentic exploratory", "Adaptive hybrid allocation"]),
    metrics: Object.freeze(["actualDefectDetection", "escapedDefects", "productionQuality", "behavioralCoverage", "codeCoverage", "netRoi"]),
    seeds: Object.freeze([7, 19, 41, 73, 101, 137, 163, 191]),
    steps: 16,
    keywords: Object.freeze(["exploratory", "strategy comparison", "compare strategies", "scripted-manual", "traditional-ci", "property-based", "generative", "agentic-exploratory", "hybrid", "improve quality", "marginal discovery"]),
  }),
  Object.freeze({
    id: "testing-automation-roi",
    title: "Testing Automation Break-Even and ROI",
    category: "testing",
    odd: "testing-effectiveness.md#14-experimental-study-suite-studies-ag",
    summary: "Evaluate upfront automated test creation cost, ongoing maintenance burden, avoided incident cost, break-even horizon and net ROI.",
    question: "Which automation investments pay off once maintenance burden and avoided incidents are counted?",
    arms: Object.freeze(["Manual baseline", "High-cadence stable", "Moderate SaaS cadence", "High interface volatility", "Low cadence costly implementation", "Maintenance-starved automation", "Expensive runners with selection"]),
    metrics: Object.freeze(["automationRoi", "netRoi", "breakEven", "projectedBreakEven", "testingCost", "maintenanceBurden"]),
    seeds: Object.freeze([7, 19, 41, 73, 101, 137, 163, 191]),
    steps: 24,
    keywords: Object.freeze(["automation roi", "paying off", "pay off", "payoff", "return on investment", "break-even", "breakeven", "avoided incident", "automation investment", "worth automating"]),
  }),
  Object.freeze({
    id: "testing-automation-saturation",
    title: "Testing Automation Saturation",
    category: "testing",
    odd: "testing-effectiveness.md#14-experimental-study-suite-studies-ag",
    summary: "Diagnose why escaped production defects can increase despite rising code coverage when behavioral coverage lags and assertions decay.",
    question: "Why do production defects increase despite higher code coverage as automated suites saturate?",
    arms: Object.freeze(["0% automation", "20% automation", "40% automation", "60% automation", "80% automation", "95% saturated automation", "95% coverage-only weak oracle"]),
    metrics: Object.freeze(["marginalDiscoveryValue", "codeCoverage", "behavioralCoverage", "mutationScore", "escapedDefects", "obsoleteTests"]),
    seeds: Object.freeze([7, 19, 41, 73, 101, 137, 163, 191]),
    steps: 18,
    keywords: Object.freeze(["higher coverage", "high coverage", "despite coverage", "code coverage", "behavioral coverage", "mutation score", "saturation", "saturat", "defects increasing", "defects rise", "shallow assertion"]),
  }),
  Object.freeze({
    id: "testing-flakiness-trust",
    title: "Testing Flakiness and Signal Trust",
    category: "testing",
    odd: "testing-effectiveness.md#14-experimental-study-suite-studies-ag",
    summary: "Model how flaky failures, false positives and quarantine policies affect failure precision, developer signal trust, ignored failures and escaped defects.",
    question: "How do test flakiness, quarantine policy and test retirement shape signal trust and escaped regressions?",
    arms: Object.freeze(["Hermetic reliable suite", "Moderate flake, no quarantine", "High flake, unmitigated", "High flake, 3x blind retries", "High flake, proactive quarantine", "High flake, high triage + repair"]),
    metrics: Object.freeze(["signalTrust", "flakinessRate", "falsePositiveRate", "failurePrecision", "ignoredFailures", "escapedDefects"]),
    seeds: Object.freeze([7, 19, 41, 73, 101, 137, 163, 191]),
    steps: 18,
    keywords: Object.freeze(["flakiness", "flaky", "quarantine", "signal trust", "false positive", "failure precision", "ignored failure", "repair or retire", "retire or repair", "noisy test", "obsolete test"]),
  }),
  Object.freeze({
    id: "testing-agent-independence",
    title: "Human and Agent Testing Complementarity",
    category: "testing",
    odd: "testing-effectiveness.md#14-experimental-study-suite-studies-ag",
    summary: "Measure correlated code-and-test generation errors, candidate acceptance rate, useful generation rate and independent oracle discovery.",
    question: "How much defect detection is lost when test-generating agents share correlated blind spots with code authors?",
    arms: Object.freeze(["Same agent, unreviewed", "Same agent + human review", "Separate agent, same family", "Cross-family + independent spec", "Independent agent + properties + replay", "Human exploratory + independent agent"]),
    metrics: Object.freeze(["correlatedErrors", "candidateAcceptanceRate", "usefulGenerationRate", "uniqueAutomatedDiscoveries", "uniqueManualDiscoveries", "escapedDefects"]),
    seeds: Object.freeze([7, 19, 41, 73, 101, 137, 163, 191]),
    steps: 16,
    keywords: Object.freeze(["agent independence", "correlated error", "independent oracle", "same model", "same agent", "ai-generated", "candidate acceptance", "useful generation", "blind spot", "shared failure"]),
  }),
  Object.freeze({
    id: "testing-organizational-maturity",
    title: "Organizational Maturity and Testing Regimes",
    category: "testing",
    odd: "testing-effectiveness.md#14-experimental-study-suite-studies-ag",
    summary: "Stress-test release frequency, CI gating discipline, flaky quarantine and maintenance capacity across organizational maturity levels.",
    question: "What happens to escaped defects, regression recurrence and maintenance backlog when release frequency doubles?",
    arms: Object.freeze(["Startup (exploratory lean)", "Startup (premature heavy CI)", "High-frequency SaaS", "Mature enterprise", "Legacy system (starved maintenance)", "Legacy system (rehabilitated)", "Regulated safety-critical"]),
    metrics: Object.freeze(["productionQuality", "netRoi", "automationRoi", "escapedDefects", "regressionRecurrence", "maintenanceBacklog"]),
    seeds: Object.freeze([7, 19, 41, 73, 101, 137, 163, 191]),
    steps: 20,
    keywords: Object.freeze(["double release", "release frequency", "release cadence", "organizational maturity", "ship twice", "twice as fast", "deployment frequency", "release pressure"]),
  }),
  Object.freeze({
    id: "testing-adaptive-allocation",
    title: "Adaptive Testing Allocation and Multi-Objective Frontiers",
    category: "testing",
    odd: "testing-effectiveness.md#14-experimental-study-suite-studies-ag",
    summary: "Rebalance engineering hours across manual scripted, exploratory, automated creation, maintenance and triage across quality, cost, speed, workload and risk.",
    question: "How should engineering time rebalance across test creation, exploratory charters, maintenance and triage?",
    arms: Object.freeze(["Static manual-heavy", "Static automation-heavy", "Static balanced", "Quality-first frontier", "Speed-and-cost lean frontier", "Low-human-workload agentic", "Adaptive MDV controller"]),
    metrics: Object.freeze(["productionQuality", "totalCost", "ciTurnaroundMinutes", "humanWorkloadHours", "operationalRisk", "marginalDiscoveryValue"]),
    seeds: Object.freeze([7, 19, 41, 73, 101, 137, 163, 191]),
    steps: 18,
    keywords: Object.freeze(["maintaining tests", "test maintenance", "maintenance burden", "maintenance backlog", "adaptive allocation", "allocate time", "engineering time", "triage hours", "asset decay"]),
  }),
]);

const TESTING_STUDY_MAP = new Map(TESTING_STUDIES.map(study => [study.id, study]));

function mergeTestingCatalog(entries = []) {
  const seen = new Set(entries.map(entry => entry.id));
  return [...entries, ...TESTING_STUDIES.filter(study => !seen.has(study.id))];
}

/**
 * Deterministically route a natural-language testing question or keyword prompt to one of the 7 `testing-*` studies.
 * @param {string} rawQuery
 * @returns {{ id: string, study: (typeof TESTING_STUDIES)[number], score: number, action: "describe" | "plan" | "run", command: string } | null}
 */
export function routeTestingStudy(rawQuery) {
  if (typeof rawQuery !== "string") return null;
  const q = rawQuery.trim().toLowerCase();
  if (!q) return null;
  const action = /\b(describe|inspect|details?|about|what is)\b/.test(q) ? "describe"
    : /\b(plan|estimate|budget)\b/.test(q) ? "plan" : "run";

  for (const study of TESTING_STUDIES) {
    if (q.includes(study.id)) {
      return { id: study.id, study, score: 100, action, command: `/studies ${action} ${study.id}` };
    }
  }

  /** @type {Array<[string, RegExp, number]>} */
  const patterns = [
    ["testing-automation-saturation", /\b(despite\s+(?:high(?:er)?\s+)?coverage|(?:code|higher|high)\s+coverage.*(?:defect|bug|escape|increas|ris)|(?:defect|bug|escape).*(?:despite|with|higher|high)\s+coverage|saturation|mutation\s+score|behavioral\s+coverage)\b/, 12],
    ["testing-automation-roi", /\b(automation.*(?:pay(?:ing)?\s+off|roi|return|worth|break[- ]?even)|(?:pay(?:ing)?\s+off|roi|break[- ]?even).*automation|which\s+automation\s+investments?|avoided\s+incident\s+cost)\b/, 12],
    ["testing-adaptive-allocation", /\b((?:how\s+much|share\s+of|hours?|engineering\s+time).*(?:maintain(?:ing)?\s+tests?|test\s+maintenance)|maintain(?:ing)?\s+tests?|maintenance\s+(?:burden|backlog|capacity|share)|adaptive\s+allocation|rebalance.*testing)\b/, 12],
    ["testing-flakiness-trust", /\b((?:which|what)\s+tests?.*(?:repair|retire|quarantine|prune|remove)|repair\s+or\s+retire|retire\s+or\s+repair|flak(?:y|iness)|quarantine\s+polic|signal\s+trust|false\s+positive|ignored\s+failures?)\b/, 12],
    ["testing-agent-independence", /\b(agent\s+independence|correlated\s+errors?|(?:same|independent)\s+(?:agent|model|oracle)|candidate\s+acceptance|useful\s+generation|ai[- ]generated\s+tests?)\b/, 12],
    ["testing-organizational-maturity", /\b((?:double|doubling|2x|twice|increase).*(?:release|deploy|ship).*(?:frequenc|cadence|rate)?|release\s+(?:frequenc|cadence)|organizational\s+maturity)\b/, 12],
    ["testing-strategy-comparison", /\b(exploratory\s+testing|additional\s+exploratory|testing\s+strateg(?:y|ies)|compare\s+testing|scripted[- ]manual|property[- ]based|agentic[- ]exploratory)\b/, 11],
  ];

  /** @type {Map<string, number>} */
  const scores = new Map();
  for (const [id, regex, weight] of patterns) {
    if (regex.test(q)) scores.set(id, (scores.get(id) ?? 0) + weight);
  }
  for (const study of TESTING_STUDIES) {
    for (const kw of study.keywords) {
      if (q.includes(kw)) scores.set(study.id, (scores.get(study.id) ?? 0) + 4);
    }
    for (const metric of study.metrics) {
      if (q.includes(metric.toLowerCase())) scores.set(study.id, (scores.get(study.id) ?? 0) + 3);
    }
  }

  let bestId = null;
  let bestScore = 0;
  for (const [id, score] of scores) {
    if (score > bestScore) {
      bestId = id;
      bestScore = score;
    }
  }
  if (!bestId || bestScore < 4) return null;
  const study = TESTING_STUDY_MAP.get(bestId);
  if (!study) return null;
  return { id: study.id, study, score: bestScore, action, command: `/studies ${action} ${study.id}` };
}

export const matchTestingStudy = routeTestingStudy;

function buildFallbackTestingStudy(entry, specOrOverrides = {}) {
  const seeds = Array.isArray(specOrOverrides.seeds) && specOrOverrides.seeds.length
    ? specOrOverrides.seeds
    : [...entry.seeds];
  const steps = Number.isSafeInteger(specOrOverrides.steps) && specOrOverrides.steps > 0
    ? specOrOverrides.steps
    : entry.steps;
  const selectedArms = Array.isArray(specOrOverrides.arms) && specOrOverrides.arms.length
    ? specOrOverrides.arms.filter(arm => entry.arms.includes(arm))
    : [...entry.arms];
  const armList = selectedArms.length ? selectedArms : [...entry.arms];
  /** @type {Record<string, Record<string, any>>} */
  const arms = {};
  for (const arm of armList) arms[arm] = { strategy: arm };
  const id = typeof specOrOverrides.id === "string" && specOrOverrides.id ? specOrOverrides.id : entry.id;
  const spec = {
    id,
    ...(id !== entry.id ? { template: entry.id } : {}),
    seeds,
    steps,
    arms: armList,
  };
  const runs = armList.flatMap(arm => seeds.map(seed => ({
    study: id,
    arm,
    seed,
    steps,
    config: arms[arm],
  })));
  return {
    spec,
    entry: {
      id: entry.id,
      title: entry.title,
      question: entry.question,
      odd: entry.odd,
      summary: entry.summary,
      category: entry.category,
      metrics: [...entry.metrics],
    },
    design: { arms, seeds, steps },
    runs,
  };
}

/** @type {ReadonlyArray<{ name: string, description: string, target?: "study" | "run" | "both" | "create" | "none" }>} */
export const STUDY_SUBCOMMANDS = Object.freeze([
  { name: "list", description: "List built-in and registered simulation studies.", target: "none" },
  { name: "search", description: "Search studies by keyword, question, ODD, or metric.", target: "none" },
  { name: "describe", description: "Inspect a study's question, ODD, arms, seeds, and metrics.", target: "study" },
  { name: "create", description: "Register a custom study from a template, seeds, and steps.", target: "create" },
  { name: "plan", description: "Validate a study design and check trial budget before running.", target: "study" },
  { name: "run", description: "Run matched trials in background workers with live progress.", target: "study" },
  { name: "runs", description: "List recorded study runs and their completion status.", target: "study" },
  { name: "status", description: "Check live progress of an active or completed study run.", target: "run" },
  { name: "watch", description: "Follow live trial updates for an active study run in chat.", target: "run" },
  { name: "cancel", description: "Stop an active study run while keeping completed trials.", target: "run" },
  { name: "resume", description: "Resume a stopped or partial run without repeating finished seeds.", target: "run" },
  { name: "results", description: "Show per-arm means, intervals, and TownSignal dashboard.", target: "both" },
  { name: "compare", description: "Compare arms on matched seeds with paired 95% bootstrap CIs.", target: "both" },
  { name: "explain", description: "Explain the scientific decision, censoring, and scope limits.", target: "both" },
  { name: "diagnose", description: "Inspect recorded evidence, qualification and remaining work without running trials.", target: "both" },
  { name: "replay", description: "Open an isolated synthetic trial at cutoff in a new tab.", target: "both" },
  { name: "dashboard", description: "Open the study dashboard without rerunning trials.", target: "both" },
  { name: "share", description: "Get a shareable study design link (inputs only, never results).", target: "study" },
  { name: "forecast", description: "Open synthetic outcome projections and sensitivity bands.", target: "none" },
  { name: "optimize", description: "Open matched policy optimization with separate holdouts.", target: "none" },
  { name: "research", description: "Open the sequential Research Laboratory budget exercise.", target: "none" },
  { name: "twin", description: "Inspect or run The Enterprise Digital Twin policy study.", target: "none" },
  { name: "workshop", description: "Inspect recurring work or preview a workflow: /studies workshop notes actions", target: "none" },
  { name: "calibration", description: "List or select a native adoption calibration point, or inspect a completed section.", target: "none" },
]);

let cachedStudiesMod = null;
async function loadStudiesRuntime() {
  if (cachedStudiesMod) return cachedStudiesMod;
  const inBuiltModules = import.meta.url.includes("/engine/modules/");
  const rel = inBuiltModules ? "../../studies.js" : "../../public/studies.js";
  cachedStudiesMod = await import(new URL(rel, import.meta.url).href);
  return cachedStudiesMod;
}

/**
 * Create a session-scoped study conversation context for follow-ups and disambiguation.
 * @param {{ maxBudget?: number }} [options]
 */
export function createStudyConversationContext({ maxBudget = 256 } = {}) {
  return {
    /** @type {string | null} */
    currentStudy: null,
    /** @type {Record<string, any> | null} */
    currentDraft: null,
    /** @type {string | null} */
    activeRun: null,
    /** @type {Array<{ runId: string, studyId: string, template: string, status: string, completedTrials: number, totalTrials: number, spec: any }>} */
    previousRuns: [],
    /** @type {string | null} */
    referenceArm: null,
    /** @type {string[]} */
    selectedMetrics: [],
    /** @type {number} */
    remainingBudget: maxBudget,
    /** @type {number} */
    initialBudget: maxBudget,
  };
}

/**
 * Compute `/studies` subcommand, study-ID, and run-ID completions for the Clover combobox.
 * @param {string} rawInput
 * @param {ReturnType<typeof createStudyConversationContext>} context
 * @param {ReadonlyArray<{ id: string, title: string }>} catalogEntries
 */
export function studyCompletions(rawInput, context, catalogEntries = []) {
  if (!/^\/studies\s/i.test(rawInput)) return null;
  const after = rawInput.replace(/^\/studies\s+/i, "");
  const endsWithSpace = /\s$/.test(rawInput);
  const parts = after.length ? after.trim().split(/\s+/) : [];

  // Completing the subcommand token: `/studies ` or `/studies r`
  if (parts.length === 0 || (parts.length === 1 && !endsWithSpace)) {
    const prefix = (parts[0] ?? "").toLowerCase();
    const starts = STUDY_SUBCOMMANDS.filter(cmd => cmd.name.startsWith(prefix));
    const contains = prefix
      ? STUDY_SUBCOMMANDS.filter(cmd => !starts.includes(cmd) && cmd.name.includes(prefix))
      : [];
    return [...starts, ...contains].map(cmd => ({
      word: `/studies ${cmd.name}`,
      value: `/studies ${cmd.name}`,
      description: cmd.description,
      kind: "Subcommand",
    }));
  }

  const sub = parts[0].toLowerCase();
  const meta = STUDY_SUBCOMMANDS.find(cmd => cmd.name === sub || (sub === "show" && cmd.name === "describe") || (sub === "stop" && cmd.name === "cancel"));
  if (!meta || meta.target === "none") return [];

  // For `/studies create <new-id> <template>`, complete template on argument index 2
  if (meta.target === "create") {
    if ((parts.length === 2 && endsWithSpace) || (parts.length === 3 && !endsWithSpace)) {
      const prefix = (parts[2] ?? "").toLowerCase();
      return matchStudyItems(catalogEntries, prefix, id => `/studies create ${parts[1]} ${id}`);
    }
    return [];
  }

  // Completing argument index 1: `/studies run ` or `/studies run rev`
  if ((parts.length === 1 && endsWithSpace) || (parts.length === 2 && !endsWithSpace)) {
    const prefix = (parts[1] ?? "").toLowerCase();
    const out = [];
    if (meta.target === "run" || meta.target === "both") {
      for (const run of context.previousRuns) {
        if (!prefix || run.runId.toLowerCase().includes(prefix) || run.studyId.toLowerCase().includes(prefix)) {
          out.push({
            word: `/studies ${sub} ${run.runId}`,
            value: `/studies ${sub} ${run.runId}`,
            description: `${run.studyId} · ${run.status} (${run.completedTrials}/${run.totalTrials} trials)`,
            kind: "Run",
          });
        }
      }
    }
    if (meta.target === "study" || meta.target === "both") {
      out.push(...matchStudyItems(catalogEntries, prefix, id => `/studies ${sub} ${id}`));
    }
    return out.slice(0, 24);
  }

  return [];
}

function matchStudyItems(catalogEntries, prefix, buildValue) {
  const allEntries = mergeTestingCatalog(catalogEntries);
  const starts = allEntries.filter(item => item.id.toLowerCase().startsWith(prefix));
  const contains = prefix ? allEntries.filter(item =>
    !starts.includes(item) && (item.id.toLowerCase().includes(prefix) || item.title.toLowerCase().includes(prefix)),
  ) : [];
  return [...starts, ...contains].slice(0, 20).map(item => ({
    word: buildValue(item.id),
    value: buildValue(item.id),
    description: item.title,
    kind: "Study",
  }));
}

/**
 * Build a normalized StudyCard payload in the browser (matching the server's `buildStudyCardPayload`).
 */
export function withBrowserRunMetadata(study, snapshot) {
  const valid = snapshot && Array.isArray(snapshot.metrics) && Array.isArray(snapshot.limitations) &&
    snapshot.metricDefinitions && typeof snapshot.metricDefinitions === "object" &&
    snapshot.metrics.every(metric => typeof metric === "string" && snapshot.metricDefinitions[metric]);
  const graph = valid ? validateMetricDependencyGraph(snapshot) : null;
  const status = graph?.status ?? "unknown";
  const declarationsKnown = Boolean(valid && (snapshot.limitationDeclarationsKnown === true ||
    (snapshot.limitationDeclarationsKnown === undefined && snapshot.limitations.length > 0)));
  return {
    ...study,
    limitationEntry: {
      id: study.entry.id,
      source: snapshot?.source,
      metricDependencyGraphVersion: snapshot?.metricDependencyGraphVersion,
      measurementVersion: snapshot?.measurementVersion,
      metrics: valid ? snapshot.metrics : [],
      metricDefinitions: graph && graph.coverage !== "unknown" && graph.coverage !== "invalid" ? snapshot.metricDefinitions : {},
      limitations: valid ? snapshot.limitations : [],
      metricDependencyGraphStatus: status,
      limitationDeclarationsKnown: declarationsKnown,
      restrictToKnownMetrics: true,
    },
    limitationSource: valid ? "browser-local run snapshot" : "unavailable browser-local run snapshot",
    limitationNotice: !valid
      ? "This browser-local run has no usable recorded measurement metadata; its limitation declarations are unknown."
      : declarationsKnown
        ? `Browser-local measurement metadata is editable and not authenticated. The recorded metric dependency graph is ${status}.`
        : "Recorded limitation declarations are unknown; browser-local measurement metadata is editable and not authenticated.",
  };
}

export function buildBrowserStudyCard(study, {
  run = null,
  comparison = null,
  selectedMetrics = undefined,
  referenceArm = undefined,
  shareUrl = "",
  studyUrl = "",
  dashboardUrl = "",
} = {}) {
  const { entry, spec, design, runs } = study;
  const metrics = (selectedMetrics?.length ? selectedMetrics : entry.metrics).slice(0, 6);
  const rows = run?.rows ?? [];
  const totalTrials = run?.totalTrials ?? runs.length;
  const completedTrials = run?.completedTrials ?? rows.length;
  const status = run?.status ?? "ready";
  const evidenceStudy = run ? withBrowserRunMetadata(study, run.measurementMetadataSnapshot) : study;
  const comp = comparison ?? (rows.length > 0 ? compareStudyArms(evidenceStudy, rows, {
    referenceArm,
    metrics,
    allowPartial: true,
  }) : null);

  const armSummaries = comp?.arms ?? (rows.length > 0
    ? summarizeStudyRun(study, rows, { allowPartial: true, metrics })
    : Object.keys(design.arms).map(arm => ({
      arm,
      completedSeeds: 0,
      expectedSeeds: design.seeds.length,
      metrics: Object.fromEntries(metrics.map(m => [m, {
        ...metricDefinition(entry, m),
        nTotal: 0, nObserved: 0, nMissing: 0, missingRate: 0,
        count: 0, mean: null, median: null, sd: null, min: null, max: null, ci95: null,
      }])),
    })));

  const decision = comp?.decision ?? (status === "running" ? {
    ...DECISION_META["insufficient-evidence"],
    rationale: `Running synthetic trials (${completedTrials} of ${totalTrials} complete)…`,
    caveats: [],
  } : status === "cancelled" ? {
    ...DECISION_META["insufficient-evidence"],
    rationale: `Stopped at ${completedTrials} of ${totalTrials} trials. Resume to finish all matched seeds.`,
    caveats: [],
  } : {
    ...DECISION_META.abstain,
    rationale: "Planned design; run the study to observe synthetic outcomes across matched seeds.",
    caveats: [],
  });

  return {
    kind: "study-card",
    studyId: run?.studyId ?? spec.id,
    template: entry.id,
    title: entry.title,
    question: entry.question,
    odd: entry.odd,
    historicalDoc: entry.historicalDoc || entry.archive || null,
    interpretation: entry.interpretation ?? null,
    runId: run?.runId ?? null,
    runSource: run?.source ?? "browser",
    status,
    completedTrials,
    totalTrials,
    steps: design.steps,
    seeds: design.seeds,
    arms: Object.keys(design.arms),
    referenceArm: comp?.referenceArm ?? referenceArm ?? Object.keys(design.arms)[0] ?? null,
    selectedMetrics: metrics,
    limitations: studyLimitations(evidenceStudy.limitationEntry ?? entry,
      selectedMetrics?.length ? selectedMetrics : entry.metrics, evidenceStudy.limitationSource,
      comp?.evaluatedGuardrails, comp?.implicitDecisionMetrics),
    limitationNotice: evidenceStudy.limitationNotice ?? null,
    armSummaries: armSummaries.map(a => ({
      arm: a.arm,
      completedSeeds: a.completedSeeds,
      expectedSeeds: a.expectedSeeds,
      metrics: Object.fromEntries(metrics.map(m => {
        const stat = a.metrics[m];
        return [m, {
          label: stat.label,
          direction: stat.direction,
          nObserved: stat.nObserved,
          nMissing: stat.nMissing,
          mean: stat.mean,
          ci95: stat.ci95,
        }];
      })),
    })),
    comparisons: (comp?.comparisons ?? []).map(c => ({
      referenceArm: c.referenceArm,
      candidateArm: c.candidateArm,
      sharedSeeds: c.sharedSeeds,
      primaryMetric: c.primaryMetric,
      decision: {
        status: c.decision.status,
        label: c.decision.label,
        tone: c.decision.tone,
        icon: c.decision.icon,
        rationale: c.decision.rationale,
      },
      metrics: c.metrics.map(m => ({
        metric: m.metric,
        label: m.label,
        direction: m.direction,
        nPaired: m.nPaired,
        missingRef: m.missingRef,
        missingArm: m.missingArm,
        referenceMean: m.referenceMean,
        candidateMean: m.candidateMean,
        meanDelta: m.meanDelta,
        pairedCi95: m.pairedCi95,
        decisionStatus: m.decision.status,
        decisionLabel: m.decision.label,
      })),
    })),
    decision: {
      status: decision.status,
      label: decision.label,
      tone: decision.tone,
      icon: decision.icon,
      rationale: decision.rationale,
      caveats: decision.caveats ?? [],
    },
    shareUrl,
    studyUrl,
    dashboardUrl: dashboardUrl || studyUrl,
  };
}

/**
 * Render an interactive, Primer-aligned Study Card using `elements(doc)` (never `innerHTML`).
 * Supports live in-place updates via `element.updateCard(nextCard)`.
 *
 * @param {Document} doc
 * @param {any} initialCard
 * @param {{
 *   onAction?: (action: string, card: any) => void | Promise<void>,
 *   onExport?: (card: any) => void,
 *   onDashboardClick?: (card: any, event: any) => void,
 * }} [handlers]
 */
export function renderStudyCard(doc, initialCard, handlers = {}) {
  const h = elements(doc);
  const icon = (name, label = "") => octiconSvg(doc, OCTICONS[name] ?? OCTICONS.beaker, "currentColor", label);
  const root = h("article", {
    class: "clover-study-card",
    "aria-label": `Study: ${initialCard.title ?? initialCard.studyId}`,
  });
  let inspectOpen = false;
  let current = initialCard;

  function downloadExport(card) {
    if (handlers.onExport) {
      handlers.onExport(card);
      return;
    }
    const win = doc.defaultView;
    if (!win?.Blob || !win?.URL?.createObjectURL) return;
    const blob = new win.Blob([JSON.stringify(card, null, 2)], { type: "application/json" });
    const href = win.URL.createObjectURL(blob);
    const link = h("a", { href, download: `${card.runId || card.studyId || "study"}.json` });
    link.click();
    setTimeout(() => win.URL.revokeObjectURL(href), 1000);
  }

  function render(card) {
    current = card;
    root.dataset.status = card.status ?? "ready";
    const decision = card.decision ?? DECISION_META.abstain;
    const badgeIcon = DECISION_META[decision.status]?.icon ?? decision.icon ?? "circle-slash";
    const badge = h("span", {
      class: "clover-study-badge",
      "data-decision": decision.status,
      title: decision.rationale || decision.label,
    }, icon(badgeIcon), h("span", {}, decision.label));

    const metaParts = [
      `${card.arms?.length ?? 0} arm${card.arms?.length === 1 ? "" : "s"}`,
      `${card.seeds?.length ?? 0} seed${card.seeds?.length === 1 ? "" : "s"}`,
      `${card.steps ?? 0} step${card.steps === 1 ? "" : "s"}`,
    ];
    if (card.runId) metaParts.unshift(card.runId);

    const head = h("header", { class: "clover-study-head" },
      h("div", { class: "clover-study-title" },
        icon("beaker"),
        h("code", {}, card.studyId),
        h("strong", {}, card.title)),
      badge);

    const question = h("p", { class: "clover-study-question" }, card.question);

    const total = Math.max(1, card.totalTrials || 1);
    const done = Math.min(total, Math.max(0, card.completedTrials || 0));
    const pct = Math.round((done / total) * 100);
    const statusLabel = card.status === "running"
      ? `Running ${done} / ${card.totalTrials} trials (${pct}%)`
      : card.status === "cancelled"
        ? `Stopped at ${done} / ${card.totalTrials} trials`
        : card.status === "failed"
          ? `Failed after ${done} / ${card.totalTrials} trials`
          : card.completedTrials > 0
            ? `${done} / ${card.totalTrials} trials complete · ${metaParts.join(" · ")}`
            : `Planned · ${card.totalTrials} trials · ${metaParts.join(" · ")}`;

    const progress = h("div", { class: "clover-study-progress-row" },
      h("div", {
        class: "clover-study-progress",
        role: "progressbar",
        "aria-label": `${card.title} trial progress`,
        "aria-valuemin": "0",
        "aria-valuemax": String(total),
        "aria-valuenow": String(done),
      }, h("span", { style: { width: `${pct}%` } })),
      h("small", { class: "clover-study-meta" }, statusLabel));

    const metricList = (card.selectedMetrics ?? []).slice(0, 4);
    const primaryComp = card.comparisons?.[0] ?? null;
    const metricRows = metricList.length && (card.completedTrials > 0 || primaryComp) ? h("div", {
      class: "clover-study-metrics",
      role: "list",
      "aria-label": "Selected study metrics",
    }, ...metricList.map(metricName => {
      const compMetric = primaryComp?.metrics?.find(m => m.metric === metricName);
      if (compMetric) {
        const refText = compMetric.referenceMean === null ? "— (censored)" : formatNum(compMetric.referenceMean);
        const candText = compMetric.candidateMean === null ? "— (censored)" : formatNum(compMetric.candidateMean);
        const deltaText = compMetric.meanDelta === null
          ? "censored"
          : `Δ ${formatSigned(compMetric.meanDelta)}${compMetric.pairedCi95 ? ` [${formatNum(compMetric.pairedCi95[0])}, ${formatNum(compMetric.pairedCi95[1])}]` : ""}`;
        const missingCount = (compMetric.missingRef ?? 0) + (compMetric.missingArm ?? 0);
        return h("div", { class: "clover-study-metric", role: "listitem" },
          h("span", { class: "clover-study-metric-name" }, compMetric.label),
          h("span", { class: "clover-study-metric-values" },
            `${primaryComp.referenceArm}: ${refText} → ${primaryComp.candidateArm}: ${candText}`),
          h("code", { class: "clover-study-metric-delta" },
            deltaText, missingCount > 0 ? ` (${missingCount} censored)` : ""));
      }
      const armValues = (card.armSummaries ?? []).map(a => {
        const stat = a.metrics?.[metricName];
        const val = !stat || stat.nObserved === 0 ? "—" : formatNum(stat.mean);
        return `${a.arm}: ${val}`;
      });
      const firstStat = card.armSummaries?.[0]?.metrics?.[metricName];
      return h("div", { class: "clover-study-metric", role: "listitem" },
        h("span", { class: "clover-study-metric-name" }, firstStat?.label ?? metricName),
        h("code", { class: "clover-study-metric-delta" }, armValues.join(" · ")));
    })) : null;

    const rationale = decision.rationale
      ? h("p", { class: "clover-study-rationale" }, decision.rationale)
      : null;

    const inspectDetails = h("details", {
      class: "clover-study-inspect",
      ...(inspectOpen ? { open: "" } : {}),
      ontoggle(event) { inspectOpen = Boolean(event.currentTarget?.open); },
    },
    h("summary", {}, "Study setup & assumptions"),
    h("div", { class: "clover-study-inspect-body" },
      h("div", {}, `Arms: ${(card.arms ?? []).join(", ") || "none"}`),
      h("div", {}, `Seeds (${card.seeds?.length ?? 0}): ${(card.seeds ?? []).slice(0, 12).join(", ")}${(card.seeds?.length ?? 0) > 12 ? "…" : ""}`),
      card.referenceArm ? h("div", {}, `Reference arm: ${card.referenceArm}`) : null,
      card.odd ? h("div", {}, `ODD: spec/empirical/${card.odd}`) : null,
      ...(decision.caveats ?? []).map(caveat => h("div", {}, `Caveat: ${caveat}`)),
      card.limitationNotice ? h("div", {}, `Note: ${card.limitationNotice}`) : null,
      ...(formatStudyLimitations(card.limitations ?? [], card.template ?? card.studyId)).map(note => h("div", {}, note)),
      card.interpretation ? h("div", {}, card.interpretation) : null));

    const actBtn = (action, labelText, iconName = null, primary = false) => h("button", {
      type: "button",
      class: primary ? "clover-study-btn clover-study-btn-primary" : "clover-study-btn",
      "data-study-action": action,
      onclick: () => {
        if (action === "inspect") {
          inspectOpen = !inspectOpen;
          inspectDetails.open = inspectOpen;
          handlers.onAction?.(action, current);
          return;
        }
        if (action === "export") {
          downloadExport(current);
          return;
        }
        void handlers.onAction?.(action, current);
      },
    }, iconName ? icon(iconName) : null, labelText);

    const actions = h("div", { class: "clover-study-actions" });
    const dashboardHref = card.dashboardUrl || card.studyUrl || "";
    if (dashboardHref) {
      actions.append(h("a", {
        class: "clover-study-btn clover-study-link",
        "data-study-action": "dashboard",
        href: dashboardHref,
        target: "_blank",
        rel: "noopener noreferrer",
        onclick: event => {
          if (handlers.onDashboardClick) handlers.onDashboardClick(current, event);
        },
      }, "Open dashboard"));
    }
    if (card.status === "running" || card.status === "queued" || card.status === "planned") {
      actions.append(actBtn("stop", "Stop", "circle-slash", true));
    } else {
      if (
        card.status === "cancelled" ||
        card.status === "paused" ||
        card.status === "interrupted" ||
        (card.completedTrials > 0 && card.completedTrials < card.totalTrials)
      ) {
        actions.append(actBtn("resume", "Resume", "play", true));
      }
      actions.append(actBtn("run", card.completedTrials > 0 ? "Run" : "Run", "play", card.completedTrials === 0));
    }
    if ((card.arms?.length ?? 0) >= 2 && card.completedTrials > 0) {
      actions.append(actBtn("compare", "Compare"));
    }
    actions.append(actBtn("inspect", "Inspect"));
    actions.append(actBtn("explain", "Explain"));
    if (card.studyUrl) {
      const seed = card.seeds?.[0] ?? 1;
      const arm = card.arms?.[0] ?? "";
      const replayUrl = buildReplayHref(card.studyUrl, arm, seed);
      actions.append(h("a", {
        class: "clover-study-btn clover-study-link",
        "data-study-action": "replay",
        href: replayUrl,
        target: "_blank",
        rel: "noopener noreferrer",
      }, "Replay"));
    } else {
      actions.append(actBtn("replay", "Replay"));
    }
    actions.append(actBtn("export", "Export", "copy"));

    root.replaceChildren(head, question, progress, ...(metricRows ? [metricRows] : []), ...(rationale ? [rationale] : []), inspectDetails, actions);
  }

  render(initialCard);
  return Object.assign(root, {
    updateCard: render,
    getCard: () => current,
  });
}

function buildReplayHref(studyUrl, arm, seed) {
  try {
    const url = new URL(studyUrl);
    url.search = new URLSearchParams({ cityTime: "", arm: String(arm), seed: String(seed) }).toString();
    return url.href;
  } catch {
    return studyUrl;
  }
}

/**
 * Parse inline key=value flags or positional arguments for `/studies` subcommands.
 * Supports quoted values like `vs="One approval"` or `arms="One approval,Two approvals"`.
 * @param {string} raw
 */
export function parseStudyArgs(raw) {
  /** @type {string[]} */
  const positionals = [];
  /** @type {Record<string, string>} */
  const flags = {};
  const tokenRe = /([a-zA-Z]+)=(?:"([^"]*)"|'([^']*)'|(\S+))|"([^"]*)"|'([^']*)'|(\S+)/g;
  for (const match of raw.matchAll(tokenRe)) {
    if (match[1]) {
      flags[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
    } else {
      positionals.push(match[5] ?? match[6] ?? match[7] ?? "");
    }
  }
  return { positionals, flags };
}

/**
 * Create a dual-mode Clover studies controller supporting both browser-local workers
 * and loopback server API (`/.repotown/studies`), never mutating the active simulated town.
 *
 * @param {{
 *   viewer?: any,
 *   serverApi?: { endpoint: string, token: string, fetch?: typeof fetch } | null,
 *   context?: ReturnType<typeof createStudyConversationContext>,
 *   runStudyOverride?: (study: any, progress: (done: number, total: number, row?: any) => void, options?: any) => Promise<{ summary: any, rows: any[] }>,
 * }} [options]
 */
export function createCloverStudiesController({
  viewer = null,
  serverApi = null,
  context = createStudyConversationContext(),
  runStudyOverride = undefined,
} = {}) {
  /** @type {Map<string, any>} */
  const localRunRecords = new Map();
  /** @type {Map<string, { controller: AbortController, listeners: Set<(record: any) => void>, promise: Promise<any> }>} */
  const activeBrowserRuns = new Map();
  let runSeq = 0;

  async function apiPost(body) {
    if (!serverApi) throw new Error("Server studies API is not configured.");
    const fetchFn = serverApi.fetch ?? globalThis.fetch;
    const origin = typeof location !== "undefined" ? location.origin : new URL(serverApi.endpoint, "http://127.0.0.1").origin;
    const response = await fetchFn(serverApi.endpoint, {
      method: "POST",
      mode: "same-origin",
      redirect: "error",
      headers: {
        Authorization: `Bearer ${serverApi.token}`,
        "Content-Type": "application/json",
        ...(typeof window === "undefined" ? { Origin: origin } : {}),
      },
      body: JSON.stringify(body),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `Studies server error (HTTP ${response.status}).`);
    return payload;
  }

  async function apiGetRun(runId) {
    if (!serverApi) throw new Error("Server studies API is not configured.");
    const fetchFn = serverApi.fetch ?? globalThis.fetch;
    const response = await fetchFn(`${serverApi.endpoint}/runs/${encodeURIComponent(runId)}`, {
      mode: "same-origin",
      redirect: "error",
      headers: { Authorization: `Bearer ${serverApi.token}` },
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `Studies server error (HTTP ${response.status}).`);
    return payload;
  }

  function recordContextRun(runInfo) {
    const entry = {
      runId: runInfo.runId,
      studyId: runInfo.studyId,
      template: runInfo.template ?? runInfo.studyId,
      status: runInfo.status,
      completedTrials: runInfo.completedTrials ?? 0,
      totalTrials: runInfo.totalTrials ?? 0,
      spec: runInfo.spec,
    };
    const idx = context.previousRuns.findIndex(r => r.runId === entry.runId);
    if (idx >= 0) context.previousRuns.splice(idx, 1);
    context.previousRuns.unshift(entry);
    if (entry.status === "running" || entry.status === "queued" || entry.status === "planned") context.activeRun = entry.runId;
    else if (context.activeRun === entry.runId) context.activeRun = null;
  }

  const hasBrowserStorage = () => typeof window !== "undefined" ||
    Boolean(Object.getOwnPropertyDescriptor(globalThis, "localStorage")?.value);

  async function catalogChoices() {
    const mod = await loadStudiesRuntime();
    const items = mergeTestingCatalog([...mod.catalog.values(), ...mod.gameplayFamilies.values()]).map(e => ({ id: e.id, title: e.title }));
    if (hasBrowserStorage()) {
      try {
        for (const saved of mod.savedStudies()) {
          const tpl = saved.template ?? saved.id;
          const entry = mod.catalog.get(tpl) ?? TESTING_STUDY_MAP.get(tpl);
          items.push({ id: saved.id, title: entry ? `${entry.title} (local)` : saved.id });
        }
      } catch { /* ignore */ }
    }
    return items;
  }

  function safeStudyLinks(mod, spec) {
    try {
      return { shareUrl: mod.shareLink(spec), studyUrl: mod.studyLink(spec) };
    } catch {
      const base = mod.studyLink({ id: "dummy" }).replace(/#.*$/, "");
      const url = `${base}#${encodeURIComponent(spec.id)}`;
      return { shareUrl: url, studyUrl: url };
    }
  }

  async function resolveLocalSpec(idOrSpec, overrides = {}) {
    const mod = await loadStudiesRuntime();
    let baseSpec = idOrSpec;
    if (typeof baseSpec === "string") {
      let saved = null;
      if (hasBrowserStorage()) {
        try { saved = mod.savedStudies().find(item => item.id === baseSpec); } catch { /* ignore */ }
      }
      if (!saved && context.currentDraft?.id === baseSpec) saved = context.currentDraft;
      baseSpec = saved ?? baseSpec;
    }
    const lookupId = typeof baseSpec === "string" ? baseSpec : (baseSpec?.template ?? baseSpec?.id);
    const hasOverrides = overrides.seeds !== undefined || overrides.steps !== undefined || overrides.arms !== undefined;
    try {
      const baseStudy = await mod.resolveStudy(baseSpec);
      if (!hasOverrides) return baseStudy;
      const customSpec = {
        id: mod.catalog.has(baseStudy.spec.id) ? `${baseStudy.spec.id}-custom` : baseStudy.spec.id,
        template: baseStudy.entry.id,
        ...(baseStudy.spec.family && { family: baseStudy.spec.family }),
        ...(baseStudy.spec.measurementVersion !== undefined
          ? { measurementVersion: baseStudy.spec.measurementVersion } : {}),
        seeds: overrides.seeds ?? baseStudy.design.seeds,
        steps: overrides.steps ?? baseStudy.design.steps,
        arms: baseStudy.spec.family ? Object.fromEntries((overrides.arms ?? Object.keys(baseStudy.design.arms))
          .map(name => [name, baseStudy.design.arms[name]])) : overrides.arms ?? Object.keys(baseStudy.design.arms),
      };
      const resolved = await mod.resolveStudy(customSpec);
      return { ...resolved, displayId: baseStudy.spec.id };
    } catch (err) {
      const fallbackEntry = lookupId ? TESTING_STUDY_MAP.get(lookupId) : null;
      if (!fallbackEntry || lookupId === "testing-automation-roi") throw err;
      const specObj = typeof baseSpec === "object" && baseSpec ? baseSpec : { id: lookupId };
      const built = buildFallbackTestingStudy(fallbackEntry, {
        ...specObj,
        ...(overrides.seeds !== undefined ? { seeds: overrides.seeds } : {}),
        ...(overrides.steps !== undefined ? { steps: overrides.steps } : {}),
        ...(overrides.arms !== undefined ? { arms: overrides.arms } : {}),
      });
      return hasOverrides && built.spec.id === fallbackEntry.id
        ? { ...built, spec: { ...built.spec, id: `${fallbackEntry.id}-custom`, template: fallbackEntry.id }, displayId: fallbackEntry.id }
        : built;
    }
  }

  function parseOverrides(flags) {
    /** @type {{ seeds?: number[], steps?: number, arms?: string[], metrics?: string[], referenceArm?: string, candidateArm?: string, direction?: any, budget?: number }} */
    const out = {};
    if (flags.seeds !== undefined) {
      if (!/^\d+(,\d+)*$/.test(flags.seeds)) throw new Error("Use comma-separated seeds, e.g. 7,19.");
      out.seeds = flags.seeds.split(",").map(Number);
    }
    if (flags.steps !== undefined) {
      const n = Number(flags.steps);
      if (!Number.isSafeInteger(n) || n < 1) throw new Error("Steps must be a positive integer.");
      out.steps = n;
    }
    if (flags.arms !== undefined) {
      out.arms = flags.arms.split(",").map(s => s.trim()).filter(Boolean);
    }
    if (flags.metrics !== undefined) {
      out.metrics = flags.metrics.split(",").map(s => s.trim()).filter(Boolean);
    }
    if (flags.vs !== undefined || flags.ref !== undefined || flags.reference !== undefined) {
      out.referenceArm = flags.vs ?? flags.ref ?? flags.reference;
    }
    if (flags.arm !== undefined || flags.candidate !== undefined) {
      out.candidateArm = flags.arm ?? flags.candidate;
    }
    if (flags.direction !== undefined) {
      out.direction = normalizeDirection(flags.direction) ?? undefined;
    }
    if (flags.budget !== undefined) {
      const b = Number(flags.budget);
      if (!Number.isSafeInteger(b) || b < 0) throw new Error("Budget must be a non-negative integer.");
      out.budget = b;
    }
    return out;
  }

  function formatMeansReply(study, summary) {
    const { spec, entry, runs } = study;
    const labelId = study.displayId ?? spec.id;
    return `${labelId} · ${runs.length} trials complete. Means by arm:\n` + summary.map(({ arm, means, observations }) =>
      `${arm}: ${entry.metrics.map((name, i) => `${name} ${observations[i].length ? +means[i].toFixed(3) : "—"}`).join(", ")}`).join("\n");
  }

  function withLimitations(text, card) {
    const notes = formatStudyLimitations(card.limitations ?? [], card.template ?? card.studyId);
    return [text, ...(card.limitationNotice ? [`Note: ${card.limitationNotice}`] : []), ...notes].join("\n");
  }

  function resolveDisambiguatedRun(targetArg, { filterStatus = null, actionName = "inspect" } = {}) {
    if (targetArg) {
      const exact = context.previousRuns.find(r => r.runId === targetArg);
      if (exact) return { runId: exact.runId };
      const byStudy = context.previousRuns.filter(r =>
        (r.studyId === targetArg || r.template === targetArg) && (!filterStatus || r.status === filterStatus),
      );
      if (byStudy.length === 1) return { runId: byStudy[0].runId };
      if (byStudy.length > 1) {
        return {
          ambiguous: byStudy,
          message: `Multiple runs match "${targetArg}". Specify a run ID:\n` +
            byStudy.map(r => `- /studies ${actionName} ${r.runId} (${r.studyId} · ${r.status} · ${r.completedTrials}/${r.totalTrials} trials)`).join("\n"),
        };
      }
      return { studyId: targetArg };
    }

    const candidates = filterStatus
      ? context.previousRuns.filter(r => r.status === filterStatus)
      : context.previousRuns;

    if (candidates.length === 0) {
      if (context.currentStudy) return { studyId: context.currentStudy };
      throw new Error(`No recorded study runs yet. Try /studies run <study-id>.`);
    }
    if (candidates.length === 1) return { runId: candidates[0].runId };

    if (filterStatus === "running" && context.activeRun) {
      const activeMatches = candidates.filter(r => r.status === "running");
      if (activeMatches.length === 1) return { runId: activeMatches[0].runId };
    }

    // Multiple plausible runs exist without an explicit runId: ask for disambiguation rather than guessing.
    return {
      ambiguous: candidates,
      message: `Multiple study runs are plausible — choose which run to ${actionName}:\n` +
        candidates.slice(0, 6).map(r => `- /studies ${actionName} ${r.runId} (${r.studyId} · ${r.status} · ${r.completedTrials}/${r.totalTrials} trials)`).join("\n"),
    };
  }

  function syncContextToStudy(study, overrides = {}) {
    context.currentStudy = study.displayId ?? study.spec.id;
    context.currentDraft = study.spec;
    if (overrides.referenceArm) context.referenceArm = overrides.referenceArm;
    else if (!context.referenceArm || !Object.hasOwn(study.design.arms, context.referenceArm)) {
      context.referenceArm = Object.keys(study.design.arms)[0] ?? null;
    }
    if (overrides.metrics) {
      context.selectedMetrics = overrides.metrics;
    } else if (context.selectedMetrics.length) {
      const valid = context.selectedMetrics.filter(m => study.entry.metrics.includes(m));
      context.selectedMetrics = valid;
    }
  }

  async function startBrowserExecution(study, existingRecord = null, callbacks = {}) {
    const mod = await loadStudiesRuntime();
    const labelId = study.displayId ?? study.spec.id;
    const initialRows = existingRecord?.rows ?? [];
    const neededTrials = study.runs.length - initialRows.length;
    if (neededTrials > context.remainingBudget) {
      throw new Error(`Run needs ${neededTrials} trial(s), exceeding remaining session budget (${context.remainingBudget}). Increase with budget=<N> or run fewer seeds.`);
    }
    const runId = existingRecord?.runId ?? `local-${labelId}-${++runSeq}`;
    const record = existingRecord ?? {
      runId,
      source: "browser",
      studyId: labelId,
      template: study.entry.id,
      spec: study.spec,
      design: study.design,
      measurementMetadataSnapshot: mod.studyMeasurementMetadataSnapshot(study.entry),
      status: "running",
      completedTrials: initialRows.length,
      totalTrials: study.runs.length,
      rows: [...initialRows],
    };
    record.status = "running";
    localRunRecords.set(runId, record);
    recordContextRun(record);

    const controller = new AbortController();
    const listeners = new Set();
    if (callbacks.onUpdate) listeners.add(callbacks.onUpdate);

    const links = safeStudyLinks(mod, study.spec);
    const makeCard = (comparison = null) => buildBrowserStudyCard(study, {
      run: record,
      comparison,
      selectedMetrics: context.selectedMetrics.length ? context.selectedMetrics : undefined,
      referenceArm: context.referenceArm ?? undefined,
      shareUrl: links.shareUrl,
      studyUrl: links.studyUrl,
      dashboardUrl: links.studyUrl,
    });

    const initialCard = makeCard();
    const runner = runStudyOverride ?? mod.runStudy;
    let previousCompleted = initialRows.length;

    const promise = (async () => {
      try {
        const { summary, rows } = await runner(study, (done, total) => {
          const delta = Math.max(0, done - previousCompleted);
          previousCompleted = done;
          context.remainingBudget = Math.max(0, context.remainingBudget - delta);
          record.completedTrials = done;
          record.totalTrials = total;
          recordContextRun(record);
          const nextCard = makeCard();
          const statusText = `Running ${labelId} (${done} / ${total} trials)…`;
          for (const listener of listeners) listener({ statusText, card: nextCard, done: false });
        }, {
          signal: controller.signal,
          initialRows,
          onRow(row) {
            if (!record.rows.some(r => r.arm === row.arm && r.seed === row.seed)) record.rows.push(row);
          },
        });
        record.rows = rows;
        record.completedTrials = rows.length;
        record.status = "completed";
        recordContextRun(record);
        mod.saveLocalRun(record);
        if (viewer?.ui?.showStudy) {
          await mod.showStudy(viewer, study, rows);
        }
        const finalCard = makeCard();
        const finalText = formatMeansReply(study, summary);
        for (const listener of listeners) listener({ statusText: finalText, card: finalCard, done: true, summary, rows });
        return { summary, rows, card: finalCard, text: finalText };
      } catch (error) {
        if (Array.isArray(error?.partialRows)) {
          record.rows = error.partialRows;
          record.completedTrials = record.rows.length;
        }
        const cancelled = controller.signal.aborted || error?.name === "AbortError";
        record.status = cancelled ? "cancelled" : "failed";
        recordContextRun(record);
        mod.saveLocalRun(record);
        const stoppedCard = makeCard();
        const stoppedText = cancelled
          ? `Stopped ${labelId} (${record.completedTrials} / ${record.totalTrials} trials kept). Use /studies resume ${runId} to continue.`
          : `Study ${labelId} failed: ${error.message}`;
        for (const listener of listeners) listener({ statusText: stoppedText, card: stoppedCard, done: true, error: cancelled ? null : error });
        if (!cancelled) throw error;
        return { card: stoppedCard, text: stoppedText, cancelled: true };
      } finally {
        activeBrowserRuns.delete(runId);
      }
    })();

    activeBrowserRuns.set(runId, { controller, listeners, promise });
    return {
      runId,
      text: `Running ${labelId} (${record.completedTrials} / ${record.totalTrials} trials)…`,
      card: initialCard,
      completion: promise,
    };
  }

  async function startServerExecution(target, overrides, callbacks = {}) {
    const mod = await loadStudiesRuntime();
    const planned = await apiPost({
      action: "plan",
      ...(typeof target === "string" ? { id: target } : { spec: target }),
      ...overrides,
      budget: { maxTrials: context.remainingBudget },
    });
    if (!planned.plan.withinBudget) {
      throw new Error(`Run needs ${planned.plan.totalTrials} trial(s), exceeding remaining session budget (${context.remainingBudget}).`);
    }
    const started = await apiPost({
      action: "run",
      ...(typeof target === "string" ? { id: target } : { spec: target }),
      ...overrides,
      wait: false,
      budget: { maxTrials: context.remainingBudget },
    });
    const runInfo = { ...started.run, source: "server" };
    recordContextRun(runInfo);
    const spec = runInfo.spec ?? { id: runInfo.studyId };
    const decorateCard = card => ({
      ...card,
      runSource: "server",
      dashboardUrl: mod.studyRunLink(runInfo.runId, { spec, token: serverApi.token }),
    });
    const initialCard = decorateCard(started.studyCard);
    const completion = pollServerRun(runInfo.runId, decorateCard, callbacks.onUpdate);
    return {
      runId: runInfo.runId,
      text: `Running ${runInfo.studyId} (${runInfo.completedTrials} / ${runInfo.totalTrials} trials)…`,
      card: initialCard,
      completion,
    };
  }

  async function pollServerRun(runId, decorateCard, onUpdate) {
    const mod = await loadStudiesRuntime();
    let prevDone = 0;
    for (let attempt = 0; attempt < 600; attempt++) {
      const state = await apiPost({ action: "status", runId });
      const run = { ...state.run, source: "server" };
      const delta = Math.max(0, (run.completedTrials ?? 0) - prevDone);
      prevDone = run.completedTrials ?? 0;
      context.remainingBudget = Math.max(0, context.remainingBudget - delta);
      recordContextRun(run);
      const card = decorateCard(state.studyCard);
      if (run.status === "running" || run.status === "queued" || run.status === "planned") {
        onUpdate?.({ statusText: `Running ${run.studyId} (${run.completedTrials} / ${run.totalTrials} trials)…`, card, done: false });
        await new Promise(r => setTimeout(r, 40));
        continue;
      }
      if (run.status === "completed") {
        const full = await apiGetRun(runId);
        const study = await mod.resolveStudy(full.spec ?? run.studyId);
        if (viewer?.ui?.showStudy && Array.isArray(full.rows) && full.rows.length === study.runs.length) {
          await mod.showStudy(viewer, study, full.rows);
        }
        const summary = Array.isArray(full.rows) && full.rows.length === study.runs.length
          ? mod.dashboard(study, full.rows)
          : [];
        const finalText = summary.length
          ? formatMeansReply(study, summary)
          : `${run.studyId} · ${run.completedTrials} trials complete (${run.runId}).`;
        const finalCard = decorateCard(full.studyCard ?? card);
        onUpdate?.({ statusText: finalText, card: finalCard, done: true, rows: full.rows });
        return { text: finalText, card: finalCard, rows: full.rows };
      }
      const endText = run.status === "cancelled" || run.status === "paused" || run.status === "interrupted"
        ? `Stopped ${run.studyId} (${run.completedTrials} / ${run.totalTrials} trials kept). Use /studies resume ${runId} to continue.`
        : `Study ${run.studyId} failed: ${run.error || "worker error"}`;
      onUpdate?.({ statusText: endText, card, done: true });
      return { text: endText, card };
    }
    throw new Error(`Timed out polling study run ${runId}.`);
  }

  /**
   * Handle any `/studies ...` command string.
   * @param {string} rawText
   * @param {{ onUpdate?: (state: { statusText: string, card: any, done: boolean }) => void }} [callbacks]
   */
  async function handleCommand(rawText, callbacks = {}) {
    const mod = await loadStudiesRuntime();
    const trimmed = rawText.trim();
    const body = trimmed.replace(/^\/studies(?:\s+|$)/i, "").trim();

    if (/^workshop(?:\s|$)/i.test(body)) {
      const { replayWorkshop, workshopBalance, workshopLimitations, workshopLimitationSummary } = await import("./gameplay.js");
      const args = body.slice("workshop".length).trim();
      const [task, action, extra] = args.split(/\s+/);
      const input = args.startsWith("{") ? JSON.parse(args) : { policy: "human", ...(args && { preview: { task, action } }) };
      if (!args.startsWith("{") && extra) throw new Error("Use /studies workshop TASK TEMPLATE or a workshop JSON object.");
      if (input.evidence) throw new Error("Keep participant evidence local. Use repotown studies workshop with a trace file.");
      const { report } = replayWorkshop(input);
      const summary = report.sample ? report.sample.samples.map(s => `${s.type}: ${s.decision}`).join(" · ") :
        report.tasks.filter(t => t.requests).map(t => `${t.id}: ${t.requests} requests · ${t.asset?.stage ?? t.mode}`).join("\n");
      const url = new URL("./going-viral.html", mod.studyLink({ id: "going-viral" }));
      url.hash = encodeURIComponent(JSON.stringify(input.checkpoint ? input : { ...input, policy: report.policy }));
      const { week, uptime, featureVelocity, mainBlocked, mainBlockedHours } = report.current;
      const delivery = week ? `${(100 * uptime).toFixed(1)}% uptime since start · ${featureVelocity.toFixed(2)} features/week` :
        "No release time observed";
      const branch = mainBlocked ? "Main failed: team feature work paused until a repair PR passes" : "Main not blocked";
      const context = workshopLimitations(report.game, mod.catalog.get("going-viral"));
      const caveats = workshopLimitationSummary(context);
      return { text: `${report.game.title} · Week ${week} · ${report.status}\n${delivery}\n${workshopBalance(report)}\n${branch} · ${mainBlockedHours} h blocked so far\n${summary}\n${caveats}\nCheckpoint ${report.checkpoint.id}`,
        checkpoint: report.checkpoint,
        href: url.href, label: "Open Automation Workshop" };
    }
    if (/^register\s+/i.test(body)) {
      const jsonText = body.replace(/^register\s+/i, "").trim();
      const spec = JSON.parse(jsonText);
      const study = await mod.registerStudy(spec);
      context.currentStudy = study.spec.id;
      context.currentDraft = study.spec;
      context.referenceArm = Object.keys(study.design.arms)[0] ?? null;
      context.selectedMetrics = [];
      if (serverApi) {
        await apiPost({ action: "create", spec: study.spec }).catch(() => {});
      }
      const card = buildBrowserStudyCard(study, safeStudyLinks(mod, study.spec));
      return {
        text: `${study.spec.id} · ${study.runs.length} trials · ${study.design.steps} steps\n${study.entry.question}\nRegistered locally. Try /studies run ${study.spec.id}`,
        card,
      };
    }

    const { positionals, flags } = parseStudyArgs(body);
    const sub = (positionals[0] || "list").toLowerCase();
    const rest = positionals.slice(1);
    if (sub === "calibration") {
      if (!serverApi) throw new Error("Adoption calibration requires the local Studies server.");
      const [point, ids, extra] = rest;
      if (extra || Object.keys(flags).length) throw new Error("Use /studies calibration [POINT | SECTION RUN_IDS].");
      const calibration = await apiPost({ action: "adoption-calibration",
        ...(ids ? { section: point, runIds: ids.split(",") } : { point }) });
      if (!point) return { calibration, text: `Adoption calibration: ${calibration.points.join(", ")}` };
      if (ids) {
        const section = JSON.stringify(calibration[point]);
        const preview = section.length <= 3000 ? section : `${section.slice(0, 3000)}… (preview; full section in calibration.${point})`;
        return { calibration, text: `${calibration.scope}\n${point}: ${preview}` };
      }
      const study = await resolveLocalSpec(calibration);
      syncContextToStudy(study);
      return { calibration, text: `${study.spec.id}: ${study.runs.length} trials. Use /studies plan then /studies run.` };
    }
    const overrides = parseOverrides(flags);
    if (overrides.budget !== undefined) context.remainingBudget = overrides.budget;

    const isNaturalTestingQuery =
      (sub === "compare" && rest.length >= 2 && rest[0]?.toLowerCase() !== "vs" && rest[1]?.toLowerCase() !== "vs") ||
      (["describe", "show", "plan", "run", "explain"].includes(sub) && rest.length >= 2 &&
        !rest[0]?.includes("=") && !/^extrapolat/i.test(rest[1] ?? "") &&
        !mod.catalog.has(rest[0]) && !mod.gameplayFamilies.has(rest[0]) && !TESTING_STUDY_MAP.has(rest[0]) && !localRunRecords.has(rest[0]) &&
        context.currentDraft?.id !== rest[0]);
    if (isNaturalTestingQuery) {
      const routed = routeTestingStudy(body);
      if (routed) {
        const study = await resolveLocalSpec(routed.id, overrides);
        syncContextToStudy(study, overrides);
        const card = buildBrowserStudyCard(study, {
          selectedMetrics: context.selectedMetrics.length ? context.selectedMetrics : undefined,
          referenceArm: context.referenceArm ?? undefined,
          ...safeStudyLinks(mod, study.spec),
        });
        return {
          text: `${study.entry.title} (${study.spec.id}): ${study.entry.question}\nMatched testing study · ${study.runs.length} trials across ${Object.keys(study.design.arms).length} arms. Try /studies run ${study.spec.id} or /studies plan ${study.spec.id}.`,
          card,
        };
      }
    }

    if (sub === "forecast" && !rest.length) {
      const href = new URL("./studies.html?cityTime#forecast", mod.studyLink({ id: "dummy" })).href;
      return {
        text: "Compare synthetic projections on matched scenarios. Nothing is applied to your town.",
        href,
        label: "Forecast study outcomes",
      };
    }

    if (sub === "optimize" && !rest.length) {
      const href = new URL("./studies.html#optimize", mod.studyLink({ id: "dummy" })).href;
      return {
        text: "Compare candidate gameplay and rollout policies with separate development, validation, and held-out panels. Nothing is installed automatically.",
        href,
        label: "Optimize gameplay policies",
      };
    }

    if (sub === "research" && !rest.length) {
      const href = new URL("./studies.html#research-laboratory", mod.studyLink({ id: "dummy" })).href;
      return {
        text: "Spend a bounded research budget across matched synthetic experiments before committing a policy.",
        href,
        label: "Open the Research Laboratory",
      };
    }

    if (sub === "twin") {
      const twinStudy = await mod.resolveStudy("enterprise-digital-twin");
      context.currentStudy = twinStudy.spec.id;
      context.currentDraft = twinStudy.spec;
      context.referenceArm = Object.keys(twinStudy.design.arms)[0] ?? null;
      const card = buildBrowserStudyCard(twinStudy, {
        shareUrl: mod.shareLink(twinStudy.spec),
        studyUrl: mod.studyLink(twinStudy.spec),
      });
      return {
        text: `${twinStudy.entry.title} (${twinStudy.spec.id}): ${twinStudy.entry.question}\nTry /studies run enterprise-digital-twin or inspect its dashboard.`,
        card,
      };
    }

    if (sub === "list" && !rest.length) {
      const lines = mergeTestingCatalog([...mod.catalog.values(), ...mod.gameplayFamilies.values()]).map(entry => `${entry.id}: ${entry.title}`);
      if (hasBrowserStorage()) {
        try {
          for (const saved of mod.savedStudies()) lines.push(`${saved.id}: ${saved.template} (local)`);
        } catch { /* ignore */ }
      }
      lines.push("/studies create my-review review-gates 7,19", "/studies run my-review");
      return {
        text: lines.join("\n"),
        href: new URL("./studies.html", mod.studyLink({ id: "dummy" })).href,
        label: "Browse studies",
      };
    }

    if (sub === "search") {
      const query = rest.join(" ").trim();
      if (!query) throw new Error("Usage: /studies search <keyword>");
      const needle = query.toLowerCase();
      const allEntries = mergeTestingCatalog([...mod.catalog.values(), ...mod.gameplayFamilies.values()]);
      const matches = allEntries.filter(entry =>
        [entry.id, entry.title, entry.question, entry.odd, entry.summary, entry.category, ...(entry.arms ?? []), ...(entry.keywords ?? []), ...entry.metrics]
          .some(v => String(v ?? "").toLowerCase().includes(needle)),
      );
      const routed = routeTestingStudy(query);
      if (routed) {
        const routedEntry = allEntries.find(entry => entry.id === routed.id) ?? routed.study;
        if (!matches.some(entry => entry.id === routedEntry.id)) matches.unshift(routedEntry);
      }
      if (!matches.length) {
        return { text: `No studies matched "${query}". Try /studies list to browse all studies.` };
      }
      if (matches.length === 1) context.currentStudy = matches[0].id;
      return {
        text: `Studies matching "${query}" (${matches.length}):\n` +
          matches.slice(0, 10).map(e => `- ${e.id}: ${e.title} — ${e.question}`).join("\n"),
        href: new URL("./studies.html", mod.studyLink({ id: "dummy" })).href,
        label: "Browse studies",
      };
    }

    if (sub === "create") {
      const [id, template, seedsArg, stepsArg, ...extra] = rest;
      if (!id || !template || extra.length) {
        throw new Error("Usage: /studies create <id> <template> [seeds] [steps]");
      }
      if (seedsArg && !/^\d+(,\d+)*$/.test(seedsArg)) {
        throw new Error("Use comma-separated seeds, e.g. 7,19.");
      }
      const spec = {
        id,
        template,
        ...(seedsArg ? { seeds: seedsArg.split(",").map(Number) } : overrides.seeds ? { seeds: overrides.seeds } : {}),
        ...(stepsArg ? { steps: Number(stepsArg) } : overrides.steps ? { steps: overrides.steps } : {}),
        ...(overrides.arms ? { arms: overrides.arms } : {}),
      };
      let study;
      if (hasBrowserStorage()) {
        try {
          study = await mod.registerStudy(spec);
        } catch (err) {
          const fallbackEntry = TESTING_STUDY_MAP.get(template);
          if (!fallbackEntry || template === "testing-automation-roi") throw err;
          study = buildFallbackTestingStudy(fallbackEntry, spec);
        }
      } else {
        if (mod.catalog.has(id) || mod.gameplayFamilies.has(id) || TESTING_STUDY_MAP.has(id) || context.currentDraft?.id === id) throw new Error(`Study already registered: ${id}`);
        study = await resolveLocalSpec(spec);
      }
      if (serverApi) {
        await apiPost({ action: "create", spec: study.spec }).catch(() => {});
      }
      context.currentStudy = study.spec.id;
      context.currentDraft = study.spec;
      context.referenceArm = Object.keys(study.design.arms)[0] ?? null;
      context.selectedMetrics = [];
      const card = buildBrowserStudyCard(study, safeStudyLinks(mod, study.spec));
      return {
        text: `${study.spec.id} · ${study.runs.length} trials · ${study.design.steps} steps\n${study.entry.question}\nRegistered locally. Try /studies run ${study.spec.id}`,
        card,
      };
    }

    if (sub === "describe" || sub === "show") {
      const target = rest[0] ?? context.currentDraft ?? context.currentStudy;
      if (!target) throw new Error("Specify a study ID, e.g. /studies describe review-gates.");
      const study = await resolveLocalSpec(target);
      syncContextToStudy(study, overrides);
      const existingRows = lookupSavedRows(mod, study);
      const runObj = existingRows ? {
        runId: null,
        status: "completed",
        completedTrials: existingRows.length,
        totalTrials: study.runs.length,
        rows: existingRows,
      } : null;
      const card = buildBrowserStudyCard(study, {
        run: runObj,
        selectedMetrics: context.selectedMetrics.length ? context.selectedMetrics : undefined,
        referenceArm: context.referenceArm ?? undefined,
        ...safeStudyLinks(mod, study.spec),
      });
      return {
        text: `${study.spec.id} · ${study.runs.length} trials · ${study.design.steps} steps\n${study.entry.question}`,
        card,
      };
    }

    if (sub === "plan") {
      const target = rest[0] ?? context.currentDraft ?? context.currentStudy;
      if (!target) throw new Error("Specify a study ID to plan, e.g. /studies plan review-gates seeds=7,19,23.");
      const study = await resolveLocalSpec(target, overrides);
      syncContextToStudy(study, overrides);
      const within = study.runs.length <= context.remainingBudget;
      const card = buildBrowserStudyCard(study, {
        selectedMetrics: context.selectedMetrics.length ? context.selectedMetrics : undefined,
        referenceArm: context.referenceArm ?? undefined,
        ...safeStudyLinks(mod, study.spec),
      });
      return {
        text: `Planned ${study.spec.id}: ${Object.keys(study.design.arms).length} arm(s) × ${study.design.seeds.length} seed(s) = ${study.runs.length} trial(s) (${study.design.steps} steps). ` +
          (within ? `Within remaining budget (${context.remainingBudget} trials).` : `Exceeds remaining budget (${context.remainingBudget} trials).`),
        card,
      };
    }

    if (sub === "run") {
      const target = rest[0] ?? context.currentDraft ?? context.currentStudy;
      if (!target) throw new Error("Specify a study ID to run, e.g. /studies run review-gates.");
      const study = await resolveLocalSpec(target, overrides);
      syncContextToStudy(study, overrides);

      if (serverApi && !runStudyOverride) {
        return startServerExecution(study.spec, overrides, callbacks);
      }
      return startBrowserExecution(study, null, callbacks);
    }

    if (sub === "runs") {
      const filterId = rest[0] ?? "";
      if (serverApi) {
        const res = await apiPost({ action: "runs", studyId: filterId });
        for (const r of [...res.runs].reverse()) recordContextRun({ ...r, source: "server" });
      }
      const list = filterId
        ? context.previousRuns.filter(r => r.studyId === filterId || r.template === filterId)
        : context.previousRuns;
      if (!list.length) {
        return { text: filterId ? `No runs recorded for "${filterId}".` : "No study runs recorded in this session yet." };
      }
      return {
        text: `Recorded runs (${list.length}):\n` +
          list.slice(0, 10).map(r => `- ${r.runId}: ${r.studyId} · ${r.status} (${r.completedTrials}/${r.totalTrials} trials)`).join("\n"),
      };
    }

    if (sub === "status" || sub === "watch") {
      const resolved = resolveDisambiguatedRun(rest[0], {
        filterStatus: sub === "watch" && !rest[0] ? "running" : null,
        actionName: sub,
      });
      if (resolved.ambiguous) return { text: resolved.message, disambiguation: resolved.ambiguous };
      if (!resolved.runId) throw new Error("No active or recorded run found. Start one with /studies run <id>.");
      const runId = resolved.runId;

      if (serverApi && !localRunRecords.has(runId)) {
        const state = await apiPost({ action: "status", runId });
        const run = { ...state.run, source: "server" };
        recordContextRun(run);
        const card = {
          ...state.studyCard,
          runSource: "server",
          dashboardUrl: mod.studyRunLink(runId, { spec: run.spec, token: serverApi.token }),
        };
        const completion = sub === "watch" && run.status === "running"
          ? pollServerRun(runId, c => ({ ...c, runSource: "server", dashboardUrl: mod.studyRunLink(runId, { spec: run.spec, token: serverApi.token }) }), callbacks.onUpdate)
          : undefined;
        return {
          text: `${run.runId} (${run.studyId}): ${run.status} · ${run.completedTrials} / ${run.totalTrials} trials`,
          card,
          completion,
        };
      }

      const record = localRunRecords.get(runId);
      if (!record) throw new Error(`Unknown study run: ${runId}`);
      const study = await resolveLocalSpec(record.spec);
      const card = buildBrowserStudyCard(study, {
        run: record,
        ...safeStudyLinks(mod, study.spec),
      });
      const active = activeBrowserRuns.get(runId);
      if (sub === "watch" && active && callbacks.onUpdate) {
        active.listeners.add(callbacks.onUpdate);
      }
      return {
        text: `${record.runId} (${record.studyId}): ${record.status} · ${record.completedTrials} / ${record.totalTrials} trials`,
        card,
        completion: sub === "watch" ? active?.promise : undefined,
      };
    }

    if (sub === "cancel" || sub === "stop") {
      const resolved = resolveDisambiguatedRun(rest[0], { filterStatus: rest[0] ? null : "running", actionName: "cancel" });
      if (resolved.ambiguous) return { text: resolved.message, disambiguation: resolved.ambiguous };
      if (!resolved.runId) throw new Error("No active study run to cancel.");
      const runId = resolved.runId;

      if (serverApi && !localRunRecords.has(runId)) {
        const cancelled = await apiPost({ action: "cancel", runId });
        recordContextRun({ ...cancelled.run, source: "server" });
        return {
          text: `Stopped ${cancelled.run.studyId} (${cancelled.run.completedTrials} / ${cancelled.run.totalTrials} trials kept). Use /studies resume ${runId} to continue.`,
          card: {
            ...cancelled.studyCard,
            runSource: "server",
            dashboardUrl: mod.studyRunLink(runId, { spec: cancelled.run.spec, token: serverApi.token }),
          },
        };
      }

      const active = activeBrowserRuns.get(runId);
      if (active) {
        active.controller.abort(new DOMException("Cancelled by user.", "AbortError"));
        const outcome = await active.promise.catch(() => null);
        if (outcome) return { text: outcome.text, card: outcome.card };
      }
      const record = localRunRecords.get(runId);
      if (!record) throw new Error(`Unknown study run: ${runId}`);
      record.status = "cancelled";
      recordContextRun(record);
      const study = await resolveLocalSpec(record.spec);
      const card = buildBrowserStudyCard(study, {
        run: record,
        ...safeStudyLinks(mod, study.spec),
      });
      return {
        text: `Stopped ${record.studyId} (${record.completedTrials} / ${record.totalTrials} trials kept). Use /studies resume ${runId} to continue.`,
        card,
      };
    }

    if (sub === "resume") {
      const resolved = resolveDisambiguatedRun(rest[0], {
        filterStatus: rest[0] ? null : "cancelled",
        actionName: "resume",
      });
      if (resolved.ambiguous) return { text: resolved.message, disambiguation: resolved.ambiguous };
      if (!resolved.runId) throw new Error("No stopped study run to resume.");
      const runId = resolved.runId;

      if (serverApi && !localRunRecords.has(runId)) {
        const resumed = await apiPost({ action: "resume", runId, wait: false });
        const run = { ...resumed.run, source: "server" };
        recordContextRun(run);
        const decorateCard = c => ({
          ...c,
          runSource: "server",
          dashboardUrl: mod.studyRunLink(runId, { spec: run.spec, token: serverApi.token }),
        });
        return {
          runId,
          text: `Running ${run.studyId} (${run.completedTrials} / ${run.totalTrials} trials)…`,
          card: decorateCard(resumed.studyCard),
          completion: pollServerRun(runId, decorateCard, callbacks.onUpdate),
        };
      }

      const record = localRunRecords.get(runId);
      if (!record) throw new Error(`Unknown study run: ${runId}`);
      const study = await resolveLocalSpec(record.spec);
      return startBrowserExecution(study, record, callbacks);
    }

    if (sub === "results" || sub === "dashboard") {
      if (overrides.metrics) context.selectedMetrics = overrides.metrics;
      const resolved = resolveDisambiguatedRun(rest[0], { actionName: sub });
      if (resolved.ambiguous) return { text: resolved.message, disambiguation: resolved.ambiguous };

      if (resolved.runId && serverApi && !localRunRecords.has(resolved.runId)) {
        const full = await apiGetRun(resolved.runId);
        const study = await mod.resolveStudy(full.spec ?? full.run.studyId);
        context.currentStudy = study.spec.id;
        if (viewer?.ui?.showStudy && Array.isArray(full.rows) && full.rows.length === study.runs.length) {
          await mod.showStudy(viewer, study, full.rows);
        }
        const summary = Array.isArray(full.rows) && full.rows.length === study.runs.length
          ? mod.dashboard(study, full.rows)
          : [];
        const card = {
          ...full.studyCard,
          runSource: "server",
          dashboardUrl: mod.studyRunLink(resolved.runId, { spec: study.spec, token: serverApi.token }),
        };
        return {
          text: withLimitations(summary.length ? formatMeansReply(study, summary) : `${study.spec.id} · ${full.rows?.length ?? 0} / ${study.runs.length} trials.`, card),
          card,
        };
      }

      const record = resolved.runId ? localRunRecords.get(resolved.runId) : null;
      const study = record ? await resolveLocalSpec(record.spec) : await resolveLocalSpec(resolved.studyId);
      syncContextToStudy(study, overrides);
      const rows = record?.rows ?? lookupSavedRows(mod, study);
      if (!rows || !rows.length) {
        throw new Error(`No results yet. Try /studies run ${study.spec.id}`);
      }
      const snapshot = record ? record.measurementMetadataSnapshot
        : hasBrowserStorage() ? mod.lastRunMeasurementMetadata(study) : null;
      const evidenceStudy = withBrowserRunMetadata(study, snapshot);
      if (viewer?.ui?.showStudy && rows.length === study.runs.length) {
        await mod.showStudy(viewer, study, rows);
      }
      const summary = rows.length === study.runs.length ? mod.dashboard(study, rows) : [];
      const card = buildBrowserStudyCard(study, {
        run: record ?? { runId: null, status: "completed", completedTrials: rows.length, totalTrials: study.runs.length, rows,
          measurementMetadataSnapshot: snapshot },
        selectedMetrics: context.selectedMetrics.length ? context.selectedMetrics : undefined,
        referenceArm: context.referenceArm ?? undefined,
        ...safeStudyLinks(mod, study.spec),
      });
      return {
        text: withLimitations(summary.length ? formatMeansReply(study, summary) : `${study.spec.id} · ${rows.length} / ${study.runs.length} trials observed.`, {
          ...card, limitations: studyLimitations(evidenceStudy.limitationEntry, study.entry.metrics, evidenceStudy.limitationSource),
        }),
        card,
      };
    }

    if (sub === "compare") {
      // Support `/studies compare [id] vs <arm>` as well as `vs=<arm>`
      let targetArg = rest[0];
      let vsArm = overrides.referenceArm;
      const vsIdx = rest.findIndex(tok => tok.toLowerCase() === "vs");
      if (vsIdx >= 0) {
        targetArg = vsIdx === 0 ? undefined : rest[0];
        vsArm = rest.slice(vsIdx + 1).join(" ").trim() || vsArm;
      }
      if (vsArm) context.referenceArm = vsArm;
      if (overrides.metrics) context.selectedMetrics = overrides.metrics;

      const resolved = resolveDisambiguatedRun(targetArg, { actionName: "compare" });
      if (resolved.ambiguous) return { text: resolved.message, disambiguation: resolved.ambiguous };

      if (resolved.runId && serverApi && !localRunRecords.has(resolved.runId)) {
        const res = await apiPost({
          action: "compare",
          runId: resolved.runId,
          referenceArm: context.referenceArm ?? undefined,
          candidateArm: overrides.candidateArm,
          metrics: context.selectedMetrics.length ? context.selectedMetrics : undefined,
          direction: overrides.direction,
        });
        const comp = res.comparison;
        return {
          text: withLimitations(`${comp.studyId} vs "${comp.referenceArm}" · ${comp.decision.label}: ${comp.decision.rationale}`, res.studyCard),
          card: {
            ...res.studyCard,
            runSource: "server",
            dashboardUrl: mod.studyRunLink(resolved.runId, { spec: res.run.spec, token: serverApi.token }),
          },
        };
      }

      const record = resolved.runId ? localRunRecords.get(resolved.runId) : null;
      const study = record ? await resolveLocalSpec(record.spec) : await resolveLocalSpec(resolved.studyId);
      syncContextToStudy(study, { referenceArm: vsArm, metrics: overrides.metrics });
      const rows = record?.rows ?? lookupSavedRows(mod, study);
      if (!rows || !rows.length) throw new Error(`No results yet. Try /studies run ${study.spec.id}`);
      const snapshot = record ? record.measurementMetadataSnapshot
        : hasBrowserStorage() ? mod.lastRunMeasurementMetadata(study) : null;
      const evidenceStudy = withBrowserRunMetadata(study, snapshot);
      const report = compareStudyArms(evidenceStudy, rows, {
        referenceArm: context.referenceArm ?? undefined,
        candidateArm: overrides.candidateArm,
        metrics: context.selectedMetrics.length ? context.selectedMetrics : undefined,
        direction: overrides.direction,
        allowPartial: true,
      });
      context.referenceArm = report.referenceArm;
      const card = buildBrowserStudyCard(study, {
        run: record ?? { runId: null, status: "completed", completedTrials: rows.length, totalTrials: study.runs.length, rows,
          measurementMetadataSnapshot: snapshot },
        comparison: report,
        selectedMetrics: report.selectedMetrics,
        referenceArm: report.referenceArm,
        ...safeStudyLinks(mod, study.spec),
      });
      return {
        text: withLimitations(`${report.title} (${report.studyId}) vs "${report.referenceArm}" · ${report.decision.label}: ${report.decision.rationale}`, card),
        card,
      };
    }

    if (sub === "diagnose") {
      const resolved = resolveDisambiguatedRun(rest[0], { actionName: "diagnose" });
      if (resolved.ambiguous) return { text: resolved.message, disambiguation: resolved.ambiguous };
      const record = localRunRecords.get(resolved.runId ?? resolved.studyId);
      if (serverApi && !record) {
        const diagnosis = await apiPost({ action: "diagnose", runId: resolved.runId ?? resolved.studyId });
        return { text: formatStudyDiagnostics(diagnosis), diagnosis };
      }
      const study = await resolveLocalSpec(record?.spec ?? resolved.studyId);
      const rows = record?.rows ?? lookupSavedRows(mod, study);
      if (!record && !rows?.length) throw new Error(`No recorded results for ${study.spec.id}.`);
      const diagnosis = await browserStudyDiagnostics(study, record ?? {
        rows, status: "completed", measurementMetadataSnapshot: hasBrowserStorage() ? mod.lastRunMeasurementMetadata(study) : null,
      });
      return { text: formatStudyDiagnostics(diagnosis), diagnosis };
    }

    if (sub === "explain") {
      if (overrides.referenceArm) context.referenceArm = overrides.referenceArm;
      if (overrides.metrics) context.selectedMetrics = overrides.metrics;
      const extrapolated = flags.extrapolate === "true" || flags.extrapolated === "true" ||
        rest.some(tok => /^extrapolat/i.test(tok));
      const targetArg = rest.find(tok => !/^extrapolat/i.test(tok));
      const resolved = resolveDisambiguatedRun(targetArg, { actionName: "explain" });
      if (resolved.ambiguous) return { text: resolved.message, disambiguation: resolved.ambiguous };

      if (resolved.runId && serverApi && !localRunRecords.has(resolved.runId)) {
        const res = await apiPost({
          action: "explain",
          runId: resolved.runId,
          referenceArm: context.referenceArm ?? undefined,
          candidateArm: overrides.candidateArm,
          metrics: context.selectedMetrics.length ? context.selectedMetrics : undefined,
          direction: overrides.direction,
          extrapolated,
        });
        return {
          text: res.explanation,
          card: {
            ...res.studyCard,
            runSource: "server",
            dashboardUrl: mod.studyRunLink(resolved.runId, { spec: res.run.spec, token: serverApi.token }),
          },
        };
      }

      const record = resolved.runId ? localRunRecords.get(resolved.runId) : null;
      const study = record ? await resolveLocalSpec(record.spec) : await resolveLocalSpec(resolved.studyId);
      syncContextToStudy(study, overrides);
      const rows = record?.rows ?? lookupSavedRows(mod, study) ?? [];
      const snapshot = record ? record.measurementMetadataSnapshot
        : hasBrowserStorage() ? mod.lastRunMeasurementMetadata(study) : null;
      const evidenceStudy = rows.length ? withBrowserRunMetadata(study, snapshot) : study;
      const { report, text } = explainStudyResult(evidenceStudy, rows, {
        referenceArm: context.referenceArm ?? undefined,
        candidateArm: overrides.candidateArm,
        metrics: context.selectedMetrics.length ? context.selectedMetrics : undefined,
        direction: overrides.direction,
        extrapolated,
        allowPartial: true,
      });
      const card = buildBrowserStudyCard(study, {
        run: record ?? (rows.length ? { runId: null, status: "completed", completedTrials: rows.length,
          totalTrials: study.runs.length, rows, measurementMetadataSnapshot: snapshot } : null),
        comparison: report,
        selectedMetrics: report.selectedMetrics,
        referenceArm: report.referenceArm,
        ...safeStudyLinks(mod, study.spec),
      });
      return { text, card };
    }

    if (sub === "replay") {
      const target = rest[0] ?? context.currentDraft ?? context.currentStudy;
      if (!target) throw new Error("Specify a study ID to replay, e.g. /studies replay review-gates.");
      const record = typeof target === "string" ? localRunRecords.get(target) : undefined;
      const study = record ? await resolveLocalSpec(record.spec) : await resolveLocalSpec(target);
      context.currentStudy = study.spec.id;
      const armNames = Object.keys(study.design.arms);
      const arm = overrides.candidateArm ?? rest[1] ?? armNames[0];
      if (!Object.hasOwn(study.design.arms, arm)) {
        throw new Error(`Unknown arm "${arm}". Available arms: ${armNames.join(", ")}.`);
      }
      const seed = rest[2] !== undefined ? Number(rest[2]) : (overrides.seeds?.[0] ?? study.design.seeds[0]);
      if (!study.design.seeds.includes(seed)) {
        throw new Error(`Seed ${seed} is not in ${study.spec.id} (${study.design.seeds.join(", ")}).`);
      }
      const href = buildReplayHref(safeStudyLinks(mod, study.spec).studyUrl, arm, seed);
      return {
        text: `Replay ${study.spec.id} (${arm}, seed ${seed}, step ${study.design.steps}) in an isolated tab. Your active town is unchanged.`,
        href,
        label: `Replay ${arm} · seed ${seed}`,
      };
    }

    if (sub === "share") {
      const target = rest[0] ?? context.currentDraft ?? context.currentStudy;
      if (!target) throw new Error("Specify a study ID to share, e.g. /studies share review-gates.");
      const study = await resolveLocalSpec(target);
      context.currentStudy = study.spec.id;
      const links = safeStudyLinks(mod, study.spec);
      return {
        text: links.shareUrl,
        href: links.studyUrl,
        label: "Study details and downloads",
      };
    }

    if (!rest.length && (mod.catalog.has(sub) || mod.gameplayFamilies.has(sub) || TESTING_STUDY_MAP.has(sub))) {
      const study = await resolveLocalSpec(sub, overrides);
      syncContextToStudy(study, overrides);
      const card = buildBrowserStudyCard(study, {
        selectedMetrics: context.selectedMetrics.length ? context.selectedMetrics : undefined,
        referenceArm: context.referenceArm ?? undefined,
        ...safeStudyLinks(mod, study.spec),
      });
      return {
        text: `${study.spec.id} · ${study.runs.length} trials · ${study.design.steps} steps\n${study.entry.question}\nTry /studies run ${study.spec.id} or /studies plan ${study.spec.id}.`,
        card,
      };
    }

    const routedTesting = routeTestingStudy(body);
    if (routedTesting) {
      const study = await resolveLocalSpec(routedTesting.id, overrides);
      syncContextToStudy(study, overrides);
      const card = buildBrowserStudyCard(study, {
        selectedMetrics: context.selectedMetrics.length ? context.selectedMetrics : undefined,
        referenceArm: context.referenceArm ?? undefined,
        ...safeStudyLinks(mod, study.spec),
      });
      return {
        text: `${study.spec.id}: ${study.entry.title}\n${study.entry.question}\nRecommended command: ${routedTesting.command}`,
        card,
      };
    }

    throw new Error(
      "Usage: /studies [list | search QUERY | describe ID | create ID TEMPLATE [SEEDS] [STEPS] | plan [ID] | run [ID] | runs [ID] | status [RUN] | watch [RUN] | cancel [RUN] | resume [RUN] | results [ID] | compare [ID] [vs ARM] | explain [ID] | diagnose [RUN] | replay [ID] [ARM] [SEED] | dashboard [ID] | share [ID] | forecast | optimize | research | twin]",
    );
  }

  function lookupSavedRows(mod, study) {
    if (!hasBrowserStorage()) return null;
    try { return mod.lastRun(study); } catch { return null; }
  }

  return {
    context,
    catalogChoices,
    handleCommand,
    localRunRecords,
  };
}
