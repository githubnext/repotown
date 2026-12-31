import { appleKeyboard, elements, keyLabel } from "./dom.js";
import { AVATARS, AVATAR_FILES, residentName } from "./catalog.js";
import { weatherTypes } from "./playbooks/on-call.js";
import { imageParts, imagePreview } from "./ui/images.js";
import { query, trackClover } from "./debug.js";
import { OCTICONS, octiconSvg } from "./octicons.js";
import { parseRef, resolveRef, urlOf } from "./refs.js";
import { stackBlockerReason } from "./model.js";
import { parseLabDraft, readLabReply } from "./lab.js";
import { SESSION_PROMPT_LIMIT } from "./workflow.js";
import { matchesSearch } from "./ui/action-browser.js";
import { controls, shortcuts, shortcutHint } from "./ui/shortcuts.js";
import { scope as soc2Scope, soc2Findings, soc2Sources } from "./ui/soc2.js";
import { OTEL_TABLES, otelRows } from "./minimap.js";
import { compile, rows, table } from "./query.js";
import {
  createCloverStudiesController, createStudyConversationContext, renderStudyCard, routeTestingStudy, studyCompletions,
} from "./clover-studies.js";

function consumeWindowStudiesToken(win) {
  if (!win?.location) return null;
  try {
    if (new URLSearchParams(win.location.search).has("practice")) return null;
  } catch { /* ignore */ }
  const raw = win.location.hash.slice(1);
  let fresh = null;
  if (raw && !raw.startsWith("{") && !raw.startsWith("%7B") && !raw.startsWith("run:") && raw.includes("=")) {
    const params = new URLSearchParams(raw);
    fresh = params.get("studies");
    if (fresh !== null) {
      params.delete("studies");
      const nextHash = params.toString();
      win.history?.replaceState?.(win.history.state, "", win.location.pathname + win.location.search + (nextHash ? `#${nextHash}` : ""));
    }
  }
  if (!win.document?.querySelector?.('meta[name="repotown-studies"]')) return null;
  try {
    if (fresh) win.sessionStorage?.setItem("repotown-studies", fresh);
    return fresh || win.sessionStorage?.getItem("repotown-studies") || null;
  } catch {
    return fresh;
  }
}

if (typeof window !== "undefined") consumeWindowStudiesToken(window);

const GUIDE = "/clover", GUIDE_DESCRIPTION = "Choose a saved search or use + to browse all saved searches and actions.";
const PLAYER = 0, WORLD_COMMAND = 2, LOCAL_OP = 4;
const guideRequest = text => text === GUIDE ? "" : text.startsWith(`${GUIDE} `) ? text.slice(GUIDE.length).trim() : null;
let menus = 0;
const levelCommand = /^\/(levels|level)(?:\s+(.+))?$/;
const pagesRequest = /^(?:open |show me |start |learn |where is |how do i open )?(?:the )?(?:pages workshop|web dev(?:elopment)?(?: workshop| experience)?)[.!?]?$/i;
const blockerQuestion = /^(?:why is (?:this(?: pr)?|it|(?:pr )?(#\d+)) blocked|what(?: is|['’]s) blocking (?:this(?: pr)?|it|(?:pr )?(#\d+)))\??$/i;

const otelHelp = "Query simulated OpenTelemetry locally with /otel SELECT … FROM otelMetrics. Try /otel for examples.";
const soc2Help = "/soc2 checks the town locally. /soc2 on sets the SOC 2 goal and adds a monitoring tile. /soc2 off removes it.";
const testingHelp = "Inspect observable testing effectiveness locally with /testing [question], or run /studies run testing-strategy-comparison.";

/** @type {ReadonlyArray<{ id: string, label: string, prompt: string, studyId: string }>} */
export const TESTING_STARTER_PROMPTS = Object.freeze([
  Object.freeze({
    id: "coverage-defects",
    label: "Why are defects rising despite coverage?",
    prompt: "Why are production defects increasing despite higher coverage?",
    studyId: "testing-automation-saturation",
  }),
  Object.freeze({
    id: "automation-roi",
    label: "Which automation investments pay off?",
    prompt: "Which automation investments are paying off?",
    studyId: "testing-automation-roi",
  }),
  Object.freeze({
    id: "test-maintenance",
    label: "How much time is spent maintaining tests?",
    prompt: "How much engineering time is spent maintaining tests?",
    studyId: "testing-adaptive-allocation",
  }),
  Object.freeze({
    id: "repair-or-retire",
    label: "Which tests should we repair or retire?",
    prompt: "Which tests should we repair or retire?",
    studyId: "testing-flakiness-trust",
  }),
  Object.freeze({
    id: "exploratory-quality",
    label: "Would exploratory testing improve quality?",
    prompt: "Would additional exploratory testing improve quality?",
    studyId: "testing-strategy-comparison",
  }),
  Object.freeze({
    id: "double-release-cadence",
    label: "What if we double release frequency?",
    prompt: "What happens if we double release frequency?",
    studyId: "testing-organizational-maturity",
  }),
]);

const TESTING_METRIC_KEYS = [
  "codeCoverage", "behavioralCoverage", "mutationScore", "actualDefectDetection", "productionQuality",
  "escapedDefects", "regressionRecurrence", "uniqueConfirmedDefects", "lifetimeCost", "testingCost",
  "manualCost", "automatedCost", "avoidedIncidentCost", "netRoi", "breakEven", "maintenanceBurden",
  "maintenanceBacklog", "assetDecay", "obsoleteTests", "flakiness", "falsePositiveRate", "failurePrecision",
  "signalTrust", "ignoredFailures", "candidateAcceptanceRate", "usefulGenerationRate", "correlatedErrors",
  "uniqueManualDiscoveries", "uniqueAutomatedDiscoveries", "overlappingDiscoveries", "marginalDiscoveryValue",
  "releasePerWeek",
];
const ALLOCATION_KEYS = ["manualScripted", "exploratory", "automatedCreation", "maintenance", "triage"];
const ALLOCATION_ALIASES = {
  manualScripted: ["manualScripted", "manualScriptedHours", "manualHours", "manual"],
  exploratory: ["exploratory", "exploratoryHours"],
  automatedCreation: ["automatedCreation", "automationHours", "automationCreationHours", "automation"],
  maintenance: ["maintenance", "maintenanceHours", "testMaintenanceHours"],
  triage: ["triage", "triageHours", "investigationHours"],
};
const CONFIRMED_DEFECT_STATUSES = new Set(["confirmed", "fixed", "escaped", "investigated", "resolved", "detected"]);

function isPlainRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readObservableNumber(sources, keys, { allowNegative = false } = {}) {
  for (const src of sources) {
    if (!isPlainRecord(src)) continue;
    for (const key of keys) {
      if (!Object.hasOwn(src, key)) continue;
      const val = src[key];
      if (typeof val === "number" && Number.isFinite(val)) {
        if (!allowNegative && val < 0) continue;
        return val;
      }
    }
  }
  return null;
}

function readObservableString(sources, keys) {
  for (const src of sources) {
    if (!isPlainRecord(src)) continue;
    for (const key of keys) {
      if (!Object.hasOwn(src, key)) continue;
      const val = src[key];
      if (typeof val === "string" && val.trim()) return val.trim();
    }
  }
  return null;
}

/**
 * Strip privileged scientific ground-truth fields (unconfirmed `status === "latent"` defects,
 * `latentDefects`, `groundTruth`, and uninvestigated `underlyingCause`) by reading only
 * whitelisted player-observable properties.
 * @param {any} stateOrTesting
 */
export function sanitizeTestingState(stateOrTesting) {
  const candidate = typeof stateOrTesting === "function" ? stateOrTesting(false) : stateOrTesting;
  if (!isPlainRecord(candidate)) return null;
  const nestedTesting = Object.hasOwn(candidate, "testing") && isPlainRecord(candidate.testing)
    ? candidate.testing
    : (Object.hasOwn(candidate, "model") && isPlainRecord(candidate.model) && Object.hasOwn(candidate.model, "testing") && isPlainRecord(candidate.model.testing)
      ? candidate.model.testing
      : null);
  const raw = nestedTesting ?? candidate;
  const metricsSrc = Object.hasOwn(raw, "metrics") && isPlainRecord(raw.metrics) ? raw.metrics : null;
  const coverageSrc = Object.hasOwn(raw, "coverage") && isPlainRecord(raw.coverage) ? raw.coverage : null;
  const economicsSrc = Object.hasOwn(raw, "economics") && isPlainRecord(raw.economics) ? raw.economics : null;
  const sustainabilitySrc = Object.hasOwn(raw, "sustainability") && isPlainRecord(raw.sustainability) ? raw.sustainability : null;
  const agenticSrc = Object.hasOwn(raw, "agentic") && isPlainRecord(raw.agentic) ? raw.agentic : null;
  const organizationSrc = Object.hasOwn(raw, "organization") && isPlainRecord(raw.organization) ? raw.organization : null;
  const orgHoursSrc = organizationSrc && Object.hasOwn(organizationSrc, "hours") && isPlainRecord(organizationSrc.hours) ? organizationSrc.hours : null;
  const policySrc = Object.hasOwn(raw, "policy") && isPlainRecord(raw.policy) ? raw.policy : null;
  const hoursSrc = Object.hasOwn(raw, "allocationHours") && isPlainRecord(raw.allocationHours) ? raw.allocationHours : null;
  const assetsMetaSrc = Object.hasOwn(raw, "assets") && isPlainRecord(raw.assets) ? raw.assets : null;

  /** @type {Record<string, number | null>} */
  const metrics = {};
  let metricCount = 0;
  for (const key of TESTING_METRIC_KEYS) {
    let val = null;
    if (key === "netRoi") {
      const automatedCost = readObservableNumber([metricsSrc, economicsSrc, raw], ["automatedCost", "testingCost", "totalTestingCost"]);
      const rawRoi = readObservableNumber([metricsSrc, economicsSrc, raw], ["netRoi", "roi", "automationRoi"], { allowNegative: true });
      val = rawRoi === -1 && (automatedCost === 0 || automatedCost === null) ? null : rawRoi;
    } else if (key === "breakEven") {
      val = readObservableNumber([metricsSrc, economicsSrc, raw], ["breakEven", "realizedBreakEvenTick", "projectedBreakEven"]);
    } else if (key === "marginalDiscoveryValue") {
      const rawMdv = readObservableNumber([metricsSrc, economicsSrc, raw], ["marginalDiscoveryValue"], { allowNegative: true });
      val = rawMdv === -1 ? null : rawMdv;
    } else if (key === "releasePerWeek") {
      val = readObservableNumber([metricsSrc, policySrc, raw], ["releasePerWeek"]);
    } else if (key === "codeCoverage" || key === "behavioralCoverage" || key === "mutationScore") {
      val = readObservableNumber([metricsSrc, coverageSrc, raw], [key]);
    } else if (key === "lifetimeCost") {
      val = readObservableNumber([metricsSrc, economicsSrc, raw], ["lifetimeCost", "totalCost", "totalOwnershipCost", "lifetimeOwnershipCost"]);
    } else if (key === "testingCost") {
      val = readObservableNumber([metricsSrc, economicsSrc, raw], ["testingCost", "totalTestingCost"]);
    } else if (key === "maintenanceBurden") {
      val = readObservableNumber([metricsSrc, economicsSrc, sustainabilitySrc, raw], ["maintenanceBurden", "maintenanceShare"]);
    } else if (key === "maintenanceBacklog") {
      val = readObservableNumber([metricsSrc, sustainabilitySrc, raw], ["maintenanceBacklog", "totalMaintenanceDebt"]);
    } else if (key === "assetDecay") {
      val = readObservableNumber([metricsSrc, sustainabilitySrc, raw], ["assetDecay", "testAssetDecay", "meanDecay"]);
    } else if (key === "obsoleteTests") {
      val = readObservableNumber([metricsSrc, sustainabilitySrc, raw], ["obsoleteTests", "obsoleteCount"]);
    } else if (key === "flakiness") {
      val = readObservableNumber([metricsSrc, raw], ["flakiness", "flakinessRate", "meanFlakiness"]);
    } else if (key === "signalTrust") {
      val = readObservableNumber([metricsSrc, organizationSrc, raw], ["signalTrust", "meanSignalTrust"]);
    } else if (key === "ignoredFailures") {
      val = readObservableNumber([metricsSrc, organizationSrc, raw], ["ignoredFailures", "ignoredFailureRate"]);
    } else if (key === "candidateAcceptanceRate" || key === "usefulGenerationRate") {
      val = readObservableNumber([metricsSrc, agenticSrc, raw], [key]);
    } else {
      val = readObservableNumber([metricsSrc, economicsSrc, raw], [key]);
    }
    metrics[key] = val;
    if (val !== null) metricCount++;
  }

  /** @type {Record<string, number | null>} */
  const allocationHours = {};
  let hoursCount = 0;
  for (const key of ALLOCATION_KEYS) {
    const val = readObservableNumber([hoursSrc, orgHoursSrc, metricsSrc, raw], ALLOCATION_ALIASES[key]);
    allocationHours[key] = val;
    if (val !== null) hoursCount++;
  }

  const policy = {
    strategy: readObservableString([policySrc, raw], ["strategy", "defaultStrategy"]),
    quarantinePolicy: readObservableString([policySrc, raw], ["quarantinePolicy"]),
    automationSharePct: readObservableNumber([policySrc, raw], ["automationSharePct"]),
    exploratorySharePct: readObservableNumber([policySrc, raw], ["exploratorySharePct"]),
    maintenanceSharePct: readObservableNumber([policySrc, raw], ["maintenanceSharePct"]),
    releasePerWeek: readObservableNumber([policySrc, metricsSrc, raw], ["releasePerWeek"]),
  };
  const hasPolicy = Object.values(policy).some(v => v !== null);

  const rawAssets = Object.hasOwn(raw, "assets") && Array.isArray(raw.assets)
    ? raw.assets
    : (assetsMetaSrc && Object.hasOwn(assetsMetaSrc, "repairCandidates") && Array.isArray(assetsMetaSrc.repairCandidates)
      ? assetsMetaSrc.repairCandidates
      : []);
  const assets = [];
  for (const item of rawAssets.slice(0, 200)) {
    if (!isPlainRecord(item)) continue;
    const id = readObservableString([item], ["id"]);
    if (!id) continue;
    const componentIds = Object.hasOwn(item, "componentIds") && Array.isArray(item.componentIds)
      ? item.componentIds.filter(c => typeof c === "string" && c.trim()).slice(0, 24)
      : [];
    const brokenRaw = Object.hasOwn(item, "brokenAssertion")
      ? item.brokenAssertion
      : (Object.hasOwn(item, "assertionBroken") ? item.assertionBroken : false);
    const brokenAssertion = typeof brokenRaw === "boolean" ? brokenRaw : (typeof brokenRaw === "number" && brokenRaw > 0);
    const strategyName = isPlainRecord(item.strategy)
      ? readObservableString([item.strategy], ["name"])
      : readObservableString([item], ["strategy"]);
    assets.push({
      id,
      strategy: strategyName ?? "unknown",
      status: readObservableString([item], ["status"]) ?? "active",
      componentIds,
      maintenanceDebt: readObservableNumber([item], ["maintenanceDebt"]) ?? 0,
      obsolescence: readObservableNumber([item], ["obsolescence"]) ?? 0,
      flakiness: readObservableNumber([item], ["flakiness"]) ?? 0,
      brokenAssertion,
      relevance: readObservableNumber([item], ["relevance"]) ?? 0.5,
      oracleQuality: readObservableNumber([item], ["oracleQuality"]) ?? 0.5,
      redundancy: readObservableNumber([item], ["redundancy"]) ?? 0,
    });
  }

  const confirmedDefects = [];
  for (const defectListKey of ["confirmedDefects", "defects"]) {
    if (!Object.hasOwn(raw, defectListKey) || !Array.isArray(raw[defectListKey])) continue;
    for (const entry of raw[defectListKey].slice(0, 200)) {
      if (!isPlainRecord(entry) || !Object.hasOwn(entry, "status")) continue;
      const status = typeof entry.status === "string" ? entry.status.trim().toLowerCase() : "";
      if (!CONFIRMED_DEFECT_STATUSES.has(status)) continue;
      confirmedDefects.push({
        id: readObservableString([entry], ["id"]) ?? `defect-${confirmedDefects.length + 1}`,
        status,
        severity: readObservableNumber([entry], ["severity"]),
        discoveredBy: readObservableString([entry], ["discoveredBy"]),
        componentId: readObservableString([entry], ["componentId"]),
      });
    }
    if (confirmedDefects.length) break;
  }

  const hasTelemetry = metricCount > 0 || hoursCount > 0 || hasPolicy || assets.length > 0 || confirmedDefects.length > 0;
  return { hasTelemetry, metrics, allocationHours, policy, assets, confirmedDefects };
}

function fmtRate(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return "unobserved";
  const pct = val <= 1 ? val * 100 : val;
  return `${pct.toFixed(1)}%`;
}

function fmtPctValue(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return "unobserved";
  return `${val.toFixed(1)}%`;
}

function fmtCountOrNum(val, decimals = 1) {
  if (val === null || val === undefined || !Number.isFinite(val)) return "unobserved";
  return Number.isInteger(val) ? String(val) : val.toFixed(decimals);
}

function fmtCurrency(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return "unobserved";
  return `$${Math.round(val).toLocaleString("en-US")}`;
}

function fmtRoi(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return "unobserved";
  const pct = Math.abs(val) <= 10 ? val * 100 : val;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}% (${val >= 0 ? "+" : ""}${val.toFixed(2)}x)`;
}

function classifyTestingQuestion(question) {
  if (typeof question !== "string") return null;
  const q = question.trim().toLowerCase();
  if (!q) return null;
  if (/\b(?:why\b.*(?:defect|bug|incident|escape|regression)s?.*(?:coverage|test)|(?:despite|with|even\s+with)\s+(?:high(?:er)?|rising|increasing|more)\s+(?:code\s+)?coverage|(?:code\s+)?coverage.*(?:defect|bug|escape)s?\s+(?:increas|ris|grow|climb)|automation\s+saturation|behavioral\s+coverage\s+vs\s+code\s+coverage)\b/.test(q)) {
    return { intent: "coverage-defects", studyId: "testing-automation-saturation" };
  }
  if (/\b(?:which\s+automation\s+investments?.*pay(?:ing)?\s+off|automation\s+(?:investments?\s+)?(?:pay(?:ing)?\s+off|roi|payoff|return|break[- ]?even|worth)|are\s+(?:our\s+)?(?:automated\s+tests?|automation\s+investments?)\s+paying\s+off|what\s+is\s+(?:our\s+|the\s+)?(?:testing|automation)\s+roi)\b/.test(q)) {
    return { intent: "automation-roi", studyId: "testing-automation-roi" };
  }
  if (/\b(?:how\s+much\s+(?:engineering\s+)?(?:time|effort|capacity|hours?)\b.*(?:maintain(?:ing)?|upkeep|triage|fixing)\s+tests?|(?:engineering\s+)?(?:time|hours?|effort|share)\s+spent\s+(?:on\s+)?(?:maintain(?:ing)?\s+tests?|test\s+maintenance|flaky\s+triage)|test\s+maintenance\s+(?:time|burden|hours?|backlog|cost|share))\b/.test(q)) {
    return { intent: "maintenance-time", studyId: "testing-adaptive-allocation" };
  }
  if (/\b(?:which\s+tests?\s+should\s+(?:we|i)\s+(?:repair|retire|quarantine|fix|remove|prune|delete)|repair\s+or\s+retire|retire\s+or\s+repair|tests?\s+to\s+(?:repair|retire|quarantine)|quarantine\s+or\s+retire)\b/.test(q)) {
    return { intent: "repair-or-retire", studyId: "testing-flakiness-trust" };
  }
  if (/\b(?:would\s+(?:additional|more|extra|increasing)\s+exploratory\s+testing|exploratory\s+testing.*(?:improve|help|worth|impact|quality|value)|should\s+(?:we|i)\s+(?:add|increase|invest\s+in|run\s+more)\s+exploratory\s+testing|agentic[- ]exploratory\s+testing)\b/.test(q)) {
    return { intent: "exploratory-quality", studyId: "testing-strategy-comparison" };
  }
  if (/\b(?:what\s+happens\s+if\s+(?:we|you)\s+double\s+release\s+(?:frequency|cadence|rate)|double\s+(?:our\s+|the\s+)?release\s+(?:frequency|cadence|rate)|doubling\s+release\s+(?:frequency|cadence)|ship(?:ping)?\s+twice\s+as\s+(?:often|fast|frequently)|2x\s+release\s+(?:frequency|cadence))\b/.test(q)) {
    return { intent: "double-release-cadence", studyId: "testing-organizational-maturity" };
  }
  if (/\b(?:correlated\s+(?:test\s+)?errors?|agent\s+independence|same[- ]model\s+(?:oracle|test)|independent\s+test\s+oracle|ai[- ]generated\s+test\s+(?:quality|acceptance|blind\s+spots?))\b/.test(q)) {
    return { intent: "agent-independence", studyId: "testing-agent-independence" };
  }
  return null;
}

function rankTestAssets(assets) {
  const active = assets.filter(a => a.status !== "retired");
  const retire = [];
  const repair = [];
  const quarantine = [];
  for (const a of active) {
    const shouldRetire = a.obsolescence > 0.45 ||
      (a.redundancy >= 0.55 && a.flakiness >= 0.25 && a.relevance < 0.45) ||
      (a.obsolescence > 0.35 && a.relevance < 0.3 && a.maintenanceDebt >= 0.4);
    if (shouldRetire) {
      const score = a.obsolescence + 0.5 * a.redundancy + 0.5 * a.flakiness + 0.3 * a.maintenanceDebt - 0.6 * a.relevance;
      retire.push({ asset: a, score });
      continue;
    }
    const needsRepair = a.relevance >= 0.45 && (a.brokenAssertion || a.maintenanceDebt >= 0.25 || a.status === "broken" || a.status === "degraded");
    if (needsRepair) {
      const score = a.relevance * (0.6 + 0.4 * a.oracleQuality) * ((a.brokenAssertion ? 0.6 : 0) + a.maintenanceDebt + 0.4 * a.flakiness);
      repair.push({ asset: a, score });
      continue;
    }
    if (a.flakiness >= 0.2 || a.status === "flaky" || a.status === "quarantined") {
      const score = a.flakiness * (0.5 + 0.5 * a.relevance);
      quarantine.push({ asset: a, score });
    }
  }
  repair.sort((x, y) => y.score - x.score);
  retire.sort((x, y) => y.score - x.score);
  quarantine.sort((x, y) => y.score - x.score);
  return { repair: repair.map(r => r.asset), retire: retire.map(r => r.asset), quarantine: quarantine.map(r => r.asset) };
}

function summarizeAssetStrategies(assets) {
  /** @type {Map<string, { strategy: string, count: number, valueSum: number, dragSum: number, relevanceSum: number, debtSum: number, flakySum: number }>} */
  const groups = new Map();
  for (const a of assets) {
    if (a.status === "retired") continue;
    const g = groups.get(a.strategy) ?? { strategy: a.strategy, count: 0, valueSum: 0, dragSum: 0, relevanceSum: 0, debtSum: 0, flakySum: 0 };
    g.count++;
    g.valueSum += a.relevance * a.oracleQuality * (1 - 0.5 * a.obsolescence);
    g.dragSum += a.maintenanceDebt + 0.7 * a.flakiness + 0.7 * a.obsolescence + 0.4 * a.redundancy;
    g.relevanceSum += a.relevance;
    g.debtSum += a.maintenanceDebt;
    g.flakySum += a.flakiness;
    groups.set(a.strategy, g);
  }
  return [...groups.values()].map(g => ({
    strategy: g.strategy,
    count: g.count,
    netScore: (g.valueSum - 0.5 * g.dragSum) / g.count,
    avgRelevance: g.relevanceSum / g.count,
    avgDebt: g.debtSum / g.count,
    avgFlakiness: g.flakySum / g.count,
  })).sort((a, b) => b.netScore - a.netScore);
}

/**
 * Produce a structured, epistemically safe testing diagnosis for one of the testing effectiveness questions.
 * Never reads or discloses unconfirmed latent defects or hidden underlying causes.
 * @param {string} question
 * @param {any} stateOrTesting
 */
export function diagnoseTestingQuestion(question, stateOrTesting) {
  const match = classifyTestingQuestion(question);
  if (!match) return null;
  const sanitized = sanitizeTestingState(stateOrTesting);
  const command = `/studies run ${match.studyId}`;
  if (!sanitized || !sanitized.hasTelemetry) {
    const fallbackByIntent = {
      "coverage-defects": `No active testing telemetry is recorded in this town yet. Escaped defects commonly rise alongside code coverage when assertions execute lines without checking behavioral invariants, obsolete or flaky checks erode developer signal trust, or generated tests share blind spots with code changes.\n- Compare saturation arms with ${command} or inspect behavioralCoverage, mutationScore, signalTrust and correlatedErrors once testing telemetry is active.`,
      "automation-roi": `No active testing telemetry is recorded in this town yet. Automation pays off only when avoided incident cost exceeds automated creation, runner execution and ongoing maintenance burden over the suite's break-even horizon.\n- Evaluate matched investment shares with ${command}.`,
      "maintenance-time": `No active testing telemetry is recorded in this town yet. Track allocationHours (maintenance and triage vs manualScripted, exploratory and automatedCreation), maintenanceBurden and maintenanceBacklog to see whether suite upkeep is crowding out new discovery.\n- Compare static and adaptive budgets with ${command}.`,
      "repair-or-retire": `No active testing telemetry is recorded in this town yet. Prioritize repairing broken assertions on high-relevance, non-obsolete tests, quarantine flaky checks to protect signal trust, and retire assets with obsolescence > 45% or high redundancy and low relevance.\n- Compare quarantine and retirement policies with ${command}.`,
      "exploratory-quality": `No active testing telemetry is recorded in this town yet. Exploratory charters add the highest marginal value when behavioralCoverage trails codeCoverage, escaped defects persist, or automated generation suffers correlated blind spots.\n- Compare strategies on matched workloads with ${command}.`,
      "double-release-cadence": `No active testing telemetry is recorded in this town yet. Doubling release frequency roughly doubles change pass-through and flaky CI friction unless automated behavioral gates, flaky quarantine and maintenance capacity scale first.\n- Stress-test release cadence across maturity levels with ${command}.`,
      "agent-independence": `No active testing telemetry is recorded in this town yet. Correlated errors occur when code and test agents share model assumptions, inflating candidate volume without independent oracle coverage.\n- Compare independent oracle arms with ${command}.`,
    };
    return { intent: match.intent, studyId: match.studyId, command, answer: fallbackByIntent[match.intent], sanitized };
  }

  const { metrics: m, allocationHours: h, policy: p, assets, confirmedDefects } = sanitized;
  const totalHours = ALLOCATION_KEYS.reduce((sum, k) => sum + (h[k] ?? 0), 0);
  const hasHours = ALLOCATION_KEYS.some(k => h[k] !== null);
  const lines = [];

  if (match.intent === "coverage-defects") {
    const codeCov = m.codeCoverage;
    const behCov = m.behavioralCoverage;
    const gap = codeCov !== null && behCov !== null
      ? ((codeCov <= 1 ? codeCov * 100 : codeCov) - (behCov <= 1 ? behCov * 100 : behCov))
      : null;
    const brokenCount = assets.filter(a => a.status !== "retired" && a.brokenAssertion).length;
    const staleCount = assets.filter(a => a.status !== "retired" && a.obsolescence > 0.45).length;
    lines.push(`**Production defects are escaping because code execution coverage outpaces oracle depth and signal trust** (confirmed observations only; uninvestigated latent defects remain unobserved).`);
    lines.push(`- Coverage vs oracle gap: codeCoverage ${fmtRate(codeCov)}, behavioralCoverage ${fmtRate(behCov)}${gap !== null ? ` (${gap >= 0 ? "+" : ""}${gap.toFixed(1)} pp gap)` : ""}, mutationScore ${fmtRate(m.mutationScore)}, actualDefectDetection ${fmtRate(m.actualDefectDetection)}.`);
    lines.push(`- Confirmed production impact: escapedDefects ${fmtCountOrNum(m.escapedDefects)}, regressionRecurrence ${fmtCountOrNum(m.regressionRecurrence)}, productionQuality ${fmtRate(m.productionQuality)}${confirmedDefects.length ? ` (${confirmedDefects.length} confirmed defect records)` : ""}.`);
    lines.push(`- Suite erosion and blind spots: obsoleteTests ${fmtCountOrNum(m.obsoleteTests)}, assetDecay ${fmtRate(m.assetDecay)}, flakiness ${fmtRate(m.flakiness)}, signalTrust ${fmtRate(m.signalTrust)}, ignoredFailures ${fmtCountOrNum(m.ignoredFailures)}, correlatedErrors ${fmtRate(m.correlatedErrors)}${assets.length ? ` (${brokenCount} broken assertions, ${staleCount} obsolete assets)` : ""}.`);
    lines.push(`- Next step: strengthen behavioral/property-based or exploratory oracles, quarantine noisy checks, and compare arms with ${command}.`);
  } else if (match.intent === "automation-roi") {
    const roi = m.netRoi;
    const verdict = roi === null ? "Automation ROI depends on avoided incident cost vs upkeep"
      : roi > 0.05 ? "Automation investments are net positive overall"
      : roi >= -0.05 ? "Automation investments are near break-even"
      : "Automation spend currently exceeds avoided incident cost";
    const breakEvenText = m.breakEven !== null ? `tick ${fmtCountOrNum(m.breakEven, 0)}` : "not yet reached";
    const byStrategy = summarizeAssetStrategies(assets);
    lines.push(`**${verdict}**: netRoi ${fmtRoi(roi)}, break-even ${breakEvenText}${p.strategy ? ` (policy: ${p.strategy}${p.automationSharePct !== null ? `, ${fmtPctValue(p.automationSharePct)} automation share` : ""})` : ""}.`);
    lines.push(`- Cost vs avoided loss: avoidedIncidentCost ${fmtCurrency(m.avoidedIncidentCost)}, automatedCost ${fmtCurrency(m.automatedCost)}, manualCost ${fmtCurrency(m.manualCost)}, testingCost ${fmtCurrency(m.testingCost)}, lifetimeCost ${fmtCurrency(m.lifetimeCost)}.`);
    lines.push(`- Discovery efficiency: uniqueAutomatedDiscoveries ${fmtCountOrNum(m.uniqueAutomatedDiscoveries)}, overlappingDiscoveries ${fmtCountOrNum(m.overlappingDiscoveries)}, candidateAcceptanceRate ${fmtRate(m.candidateAcceptanceRate)}, usefulGenerationRate ${fmtRate(m.usefulGenerationRate)}, maintenanceBurden ${fmtRate(m.maintenanceBurden)}.`);
    if (byStrategy.length) {
      const top = byStrategy[0];
      const bottom = byStrategy.length > 1 ? byStrategy.at(-1) : null;
      lines.push(`- Maintained assets by strategy: best payoff in ${top.strategy} (${top.count} assets, relevance ${fmtRate(top.avgRelevance)}, debt ${fmtRate(top.avgDebt)}, flakiness ${fmtRate(top.avgFlakiness)})${bottom ? `; highest drag in ${bottom.strategy} (${bottom.count} assets, debt ${fmtRate(bottom.avgDebt)}, flakiness ${fmtRate(bottom.avgFlakiness)})` : ""}.`);
    }
    lines.push(`- Next step: concentrate automation in high-relevance behavioral gates, retire high-drag redundant suites, or run ${command}.`);
  } else if (match.intent === "maintenance-time") {
    const maint = h.maintenance ?? 0;
    const triage = h.triage ?? 0;
    const upkeep = maint + triage;
    const maintShare = totalHours > 0 ? (maint / totalHours) * 100 : null;
    const upkeepShare = totalHours > 0 ? (upkeep / totalHours) * 100 : null;
    const highDebtAssets = assets.filter(a => a.status !== "retired" && (a.maintenanceDebt >= 0.3 || a.brokenAssertion)).length;
    lines.push(`**Test maintenance and triage consume ${hasHours ? `${upkeep.toFixed(1)} h (${upkeepShare !== null ? `${upkeepShare.toFixed(1)}%` : "0.0%"} of ${totalHours.toFixed(1)} testing hours)` : `maintenanceBurden ${fmtRate(m.maintenanceBurden)}`}**.`);
    if (hasHours) {
      lines.push(`- Engineering hour breakdown: maintenance ${fmtCountOrNum(h.maintenance)} h${maintShare !== null ? ` (${maintShare.toFixed(1)}%)` : ""}, triage ${fmtCountOrNum(h.triage)} h, automatedCreation ${fmtCountOrNum(h.automatedCreation)} h, exploratory ${fmtCountOrNum(h.exploratory)} h, manualScripted ${fmtCountOrNum(h.manualScripted)} h.`);
    }
    lines.push(`- Debt and decay pressure: maintenanceBurden ${fmtRate(m.maintenanceBurden)}, maintenanceBacklog ${fmtCountOrNum(m.maintenanceBacklog)}, assetDecay ${fmtRate(m.assetDecay)}, obsoleteTests ${fmtCountOrNum(m.obsoleteTests)}${p.maintenanceSharePct !== null ? `, configured maintenanceSharePct ${fmtPctValue(p.maintenanceSharePct)}` : ""}${assets.length ? ` (${highDebtAssets}/${assets.filter(a => a.status !== "retired").length} active assets need upkeep)` : ""}.`);
    lines.push(`- Next step: retire obsolete high-debt tests so maintenance hours stop crowding out discovery, and compare schedules with ${command}.`);
  } else if (match.intent === "repair-or-retire") {
    const { repair, retire, quarantine } = rankTestAssets(assets);
    lines.push(`**Prioritize high-relevance broken suites for repair and retire obsolete or redundant noisy tests**${p.quarantinePolicy ? ` (quarantinePolicy: ${p.quarantinePolicy})` : ""}.`);
    if (repair.length) {
      const topRepair = repair.slice(0, 3).map(a => `${a.id} (${a.strategy}${a.componentIds.length ? ` on ${a.componentIds.join("/")}` : ""}: relevance ${fmtRate(a.relevance)}, debt ${fmtRate(a.maintenanceDebt)}${a.brokenAssertion ? ", broken assertion" : ""})`);
      lines.push(`- Repair (${repair.length}): ${topRepair.join("; ")}.`);
    } else {
      lines.push("- Repair (0): no active high-relevance assets currently show broken assertions or elevated maintenance debt.");
    }
    if (retire.length) {
      const topRetire = retire.slice(0, 3).map(a => `${a.id} (${a.strategy}: obsolescence ${fmtRate(a.obsolescence)}, redundancy ${fmtRate(a.redundancy)}, flakiness ${fmtRate(a.flakiness)}, relevance ${fmtRate(a.relevance)})`);
      lines.push(`- Retire (${retire.length}): ${topRetire.join("; ")}.`);
    } else {
      lines.push(`- Retire (0): no tracked assets exceed the obsolescence (>45%) or redundant-flaky retirement threshold (suite obsoleteTests: ${fmtCountOrNum(m.obsoleteTests)}).`);
    }
    if (quarantine.length || m.flakiness !== null) {
      const topQuar = quarantine.slice(0, 3).map(a => `${a.id} (flakiness ${fmtRate(a.flakiness)}, relevance ${fmtRate(a.relevance)})`);
      lines.push(`- Quarantine / trust signals: ${quarantine.length ? `${topQuar.join("; ")} · ` : ""}suite flakiness ${fmtRate(m.flakiness)}, falsePositiveRate ${fmtRate(m.falsePositiveRate)}, failurePrecision ${fmtRate(m.failurePrecision)}, signalTrust ${fmtRate(m.signalTrust)}, ignoredFailures ${fmtCountOrNum(m.ignoredFailures)}.`);
    }
    lines.push(`- Next step: repair the top high-relevance checks first, retire obsolete drag, and evaluate trust recovery with ${command}.`);
  } else if (match.intent === "exploratory-quality") {
    const expHours = h.exploratory;
    const expShare = totalHours > 0 && expHours !== null ? (expHours / totalHours) * 100 : p.exploratorySharePct;
    const covGap = m.codeCoverage !== null && m.behavioralCoverage !== null
      ? ((m.codeCoverage <= 1 ? m.codeCoverage * 100 : m.codeCoverage) - (m.behavioralCoverage <= 1 ? m.behavioralCoverage * 100 : m.behavioralCoverage))
      : null;
    const mdv = m.marginalDiscoveryValue;
    const highValue = (mdv !== null && mdv > 0.15) || (covGap !== null && covGap > 12) ||
      (m.correlatedErrors !== null && (m.correlatedErrors <= 1 ? m.correlatedErrors : m.correlatedErrors / 100) > 0.15) ||
      ((expShare === null || expShare < 20) && (m.escapedDefects ?? 0) > 0);
    lines.push(highValue
      ? "**Yes — additional exploratory testing has strong expected quality upside** for unscripted interaction and specification gaps."
      : "**Additional exploratory testing offers modest marginal upside right now** unless paired with CI maintenance and flaky-gate cleanup.");
    lines.push(`- Exploratory posture: exploratory hours ${fmtCountOrNum(expHours)}${expShare !== null ? ` (${expShare.toFixed(1)}% share)` : ""}${p.strategy ? `, strategy ${p.strategy}` : ""}, marginalDiscoveryValue ${fmtCountOrNum(mdv, 2)}.`);
    lines.push(`- Discovery complementarity: uniqueManualDiscoveries ${fmtCountOrNum(m.uniqueManualDiscoveries)}, uniqueAutomatedDiscoveries ${fmtCountOrNum(m.uniqueAutomatedDiscoveries)}, overlappingDiscoveries ${fmtCountOrNum(m.overlappingDiscoveries)}.`);
    lines.push(`- Blind-spot indicators: codeCoverage ${fmtRate(m.codeCoverage)} vs behavioralCoverage ${fmtRate(m.behavioralCoverage)}, correlatedErrors ${fmtRate(m.correlatedErrors)}, escapedDefects ${fmtCountOrNum(m.escapedDefects)}, productionQuality ${fmtRate(m.productionQuality)}.`);
    lines.push(`- Next step: target exploratory or agentic-exploratory charters at high-churn components and compare strategies with ${command}${m.correlatedErrors !== null ? " (or /studies run testing-agent-independence)" : ""}.`);
  } else if (match.intent === "double-release-cadence") {
    const currentCadence = m.releasePerWeek ?? p.releasePerWeek ?? 1;
    const doubledCadence = currentCadence * 2;
    const detect = m.actualDefectDetection !== null ? (m.actualDefectDetection <= 1 ? m.actualDefectDetection : m.actualDefectDetection / 100) : null;
    const passThroughPct = detect !== null ? (1 - detect) * 100 : null;
    const projectedEscapes = m.escapedDefects !== null ? m.escapedDefects * (detect !== null && detect < 0.75 ? 2.1 : 1.7) : null;
    lines.push(`**Doubling release frequency from ${fmtCountOrNum(currentCadence)} to ${fmtCountOrNum(doubledCadence)} releases/week will amplify escaped regressions and CI triage load** unless gating trust and maintenance scale with cadence.`);
    lines.push(`- Defect pass-through projection: actualDefectDetection ${fmtRate(m.actualDefectDetection)}${passThroughPct !== null ? ` (${passThroughPct.toFixed(1)}% unscreened pass-through)` : ""}, baseline escapedDefects ${fmtCountOrNum(m.escapedDefects)}${projectedEscapes !== null ? ` → ~${projectedEscapes.toFixed(1)} under unmitigated 2× cadence` : ""}, regressionRecurrence ${fmtCountOrNum(m.regressionRecurrence)}, productionQuality ${fmtRate(m.productionQuality)}.`);
    lines.push(`- Gate and upkeep strain at 2× runs: flakiness ${fmtRate(m.flakiness)}, falsePositiveRate ${fmtRate(m.falsePositiveRate)}, signalTrust ${fmtRate(m.signalTrust)}, ignoredFailures ${fmtCountOrNum(m.ignoredFailures)}, maintenanceBurden ${fmtRate(m.maintenanceBurden)}, maintenanceBacklog ${fmtCountOrNum(m.maintenanceBacklog)}.`);
    lines.push(`- Readiness levers: enforce flaky quarantine${p.quarantinePolicy ? ` (current: ${p.quarantinePolicy})` : ""}, raise behavioralCoverage (${fmtRate(m.behavioralCoverage)}) and maintenanceSharePct${p.maintenanceSharePct !== null ? ` (current: ${fmtPctValue(p.maintenanceSharePct)})` : ""}, and stress-test with ${command}.`);
  } else {
    lines.push(`**Independent test oracles reduce shared blind spots** when AI-generated checks mirror implementation assumptions.`);
    lines.push(`- Generation and independence metrics: correlatedErrors ${fmtRate(m.correlatedErrors)}, candidateAcceptanceRate ${fmtRate(m.candidateAcceptanceRate)}, usefulGenerationRate ${fmtRate(m.usefulGenerationRate)}, uniqueAutomatedDiscoveries ${fmtCountOrNum(m.uniqueAutomatedDiscoveries)}, overlappingDiscoveries ${fmtCountOrNum(m.overlappingDiscoveries)}.`);
    lines.push(`- Next step: pair AI-generated tests with property-based invariants or independent exploratory probes, and compare arms with ${command}.`);
  }

  return { intent: match.intent, studyId: match.studyId, command, answer: lines.join("\n"), sanitized };
}

/**
 * Answer a natural-language testing effectiveness question quantitatively from observable town/study state,
 * or return `null` when the question is not a testing effectiveness query.
 * @param {string} question
 * @param {any} stateOrTesting
 * @returns {string | null}
 */
export function answerTestingQuestion(question, stateOrTesting) {
  return diagnoseTestingQuestion(question, stateOrTesting)?.answer ?? null;
}

function getViewerTestingState(viewer) {
  if (typeof viewer?.world?.playbooks?.testing === "function") return viewer.world.playbooks.testing(false);
  if (typeof viewer?.world?.testing === "function") return viewer.world.testing(false);
  return viewer?.model?.testing ?? viewer?.world?.testing ?? viewer?.world?.model?.testing ?? viewer?.testing ?? null;
}

function summarizeTestingItem(sanitized) {
  if (!sanitized?.hasTelemetry) return "Testing telemetry: no observations yet";
  const { metrics: m, policy: p, assets } = sanitized;
  const parts = [
    p.strategy && `strategy ${p.strategy}`,
    m.codeCoverage !== null && `codeCoverage ${fmtRate(m.codeCoverage)}`,
    m.behavioralCoverage !== null && `behavioralCoverage ${fmtRate(m.behavioralCoverage)}`,
    m.escapedDefects !== null && `escapedDefects ${fmtCountOrNum(m.escapedDefects)}`,
    m.netRoi !== null && `netRoi ${fmtRoi(m.netRoi)}`,
    m.maintenanceBurden !== null && `maintenanceBurden ${fmtRate(m.maintenanceBurden)}`,
    m.signalTrust !== null && `signalTrust ${fmtRate(m.signalTrust)}`,
    assets.length > 0 && `${assets.filter(a => a.status !== "retired").length} active test assets`,
  ].filter(Boolean);
  return `Testing telemetry (confirmed observations only): ${parts.join(" · ") || "active"}`;
}

function formatObservableTestingSubcommand(viewer, args) {
  const pb = viewer?.world?.playbooks;
  const incident = /^incident\s+(.+)$/i.exec(args);
  if (incident) {
    const info = pb?.inspectTestingIncident?.(incident[1]);
    if (!info) return "No retained incident report for this ID.";
    return [
      `**Incident ${info.incidentId}** · cause: ${info.attributionStatus ?? "unknown"}`,
      ...(info.attributionHistory ?? []).map(row =>
        `- ${row.status} (${row.source}${row.investigationId ? ` ${row.investigationId}` : ""}) · ${[
          ...row.componentIds, ...row.defectRefs.map(ref => `${ref.repositoryId}/${ref.defectId}`),
        ].join(", ") || "no linked cause"} · evidence: ${row.evidenceIds.join(", ") || "none"}`),
      `- Realized incident: $${(info.deduplicatedIncidentCost ?? 0).toFixed(2)} · previously modeled: $${(info.revealedModeledCost ?? 0).toFixed(2)}`,
    ].join("\n");
  }
  const evidence = /^evidence\s+(\S+)\s+(.+)$/i.exec(args);
  if (evidence) {
    const receipt = pb?.inspectTestingEvidence?.(evidence[1], evidence[2]);
    return receipt
      ? `Confirmed evidence processed at ${receipt.confirmedAt} · check: ${receipt.checkId} · ${receipt.retained ? "detail retained" : "archived receipt"}.`
      : "No confirmed receipt available. This does not establish that evidence was never submitted.";
  }
  const inspectMatch = /^(?:inspect|defect)\s+(\S+)$/i.exec(args);
  if (inspectMatch) {
    const id = inspectMatch[1];
    if (typeof pb?.inspectDefect !== "function") {
      return "Defect inspection requires an active town simulation with testing enabled.";
    }
    const info = pb.inspectDefect(id, false);
    if (!info) {
      return `No confirmed defect found for "${id}" (unknown or unconfirmed; latent defects are never exposed).`;
    }
    const disc = info.firstDiscovery
      ? `${info.firstDiscovery.channel ?? "observed"}${info.firstDiscovery.actorId ? ` by ${info.firstDiscovery.actorId}` : ""}${info.firstDiscovery.checkId ? ` (${info.firstDiscovery.checkId})` : ""}`
      : "unrecorded";
    const lines = [
      `**Defect ${info.id}** · status: ${info.status} · category: ${info.category} · origin: ${info.originChangeId} (r${info.originRevision})`,
      `- First discovery: ${disc}${info.independentConfirmers.length ? ` · independent confirmers: ${info.independentConfirmers.join(", ")}` : ""}`,
      ...info.confirmations.map(c => `- ${c.assetId ?? c.actorId ?? c.detectorKey}: ${c.classification} · shared: ${c.sharedDimensions.join(", ") || "none recorded"} · missing: ${c.unknownDimensions.join(", ") || "none"} · evidence: ${c.evidenceId ?? "historical"}`),
      "- These comparisons describe recorded dependencies, not statistical independence.",
      `- Exercising suites (${info.exercisingAssets.length}): ${info.exercisingAssets.slice(0, 4).map(a => `${a.id} (${a.strategy})`).join(", ") || "none"}`,
      `- Repairs (${info.repairs.length}): ${info.repairedBy.join(", ") || "none"} · independentlyVerified: ${info.independentlyVerified ? "yes" : "no"}${info.introducedRegressions.length ? ` · confirmed regressions: ${info.introducedRegressions.join(", ")}` : ""}`,
      `- Effort & cost: ${info.economicAttribution.totalEngineeringHours} h · $${info.economicAttribution.totalAmountUsd.toFixed(2)} · duplicate entries: ${info.duplicateAttributionAudit.hasDuplicateEntryIds ? "yes" : "no"}`,
    ];
    if (info.escapeExplanation) {
      lines.push(`- Possible escape contributors (not a diagnosis): ${info.escapeExplanation.reasons.join(", ")}`);
    }
    return lines.join("\n");
  }

  const checkMatch = /^check\s+(\S+)$/i.exec(args);
  if (checkMatch) {
    const id = checkMatch[1];
    if (typeof pb?.inspectTestingCheck !== "function") {
      return "Check inspection requires an active town simulation with testing enabled.";
    }
    const info = pb.inspectTestingCheck(id, false);
    if (!info) return `No check run found for "${id}".`;
    return [
      `**Check ${info.checkId}** · target: ${info.target} (r${info.revision}) · conclusion: ${info.conclusion} (${info.symptom})`,
      `- Suites exercised: ${(info.exercisingAssetIds ?? []).join(", ") || "none"} · failing: ${(info.failingAssetIds ?? []).join(", ") || "none"}`,
      `- Investigations (${info.investigations.length}): ${info.investigations.map(i => `${i.investigationId} (${i.diagnosis} by ${i.actorId})`).join(", ") || "none"}`,
      `- Cost: $${info.economicAttribution.totalAmountUsd.toFixed(2)} (${info.economicAttribution.totalEngineeringHours} h)`,
    ].join("\n");
  }

  const trustMatch = /^(?:trust|beliefs)\s+(\S+)$/i.exec(args);
  if (trustMatch) {
    const actorId = trustMatch[1];
    if (typeof pb?.inspectQualityBeliefs !== "function") {
      return "Actor belief inspection requires an active town simulation with testing enabled.";
    }
    const info = pb.inspectQualityBeliefs(actorId);
    if (!info) return `No quality belief record found for "${actorId}".`;
    const tb = info.testingBeliefs;
    return [
      `**Quality beliefs for ${info.actorId}**`,
      tb
        ? `- Signal trust: ${(tb.signalTrust * 100).toFixed(1)}% · protection confidence: ${(tb.protectionConfidence * 100).toFixed(1)}% · exploratory value: ${(tb.perceivedExploratoryValue * 100).toFixed(1)}% · automation ROI: ${(tb.perceivedAutomationRoi * 100).toFixed(1)}%`
        : "- Testing beliefs: not tracked",
      `- Rationale: ${info.trustRationale.join("; ") || "baseline prior"}`,
    ].join("\n");
  }

  if (/^quality$/i.test(args)) {
    if (typeof pb?.qualitySummary !== "function") {
      return "Quality summary requires an active town simulation with testing enabled.";
    }
    const sum = pb.qualitySummary(false);
    if (!sum) return "Testing quality telemetry is not enabled in this town.";
    const q = sum.qualityMeasurements;
    const ec = sum.economicReconciliation;
    return [
      `**Observable quality summary** (mode: ${sum.epistemicMode})`,
      `- Confirmed defects: ${q.confirmedDefects} · first discoveries: ${q.firstDiscoveries} · incidents: ${q.incidents} · regressions: ${q.regressions} · residual: ${q.residualDefects}`,
      `- Confirmations: ${q.totalConfirmations} · distinct detectors: ${q.distinctConfirmations} · structurally independent: ${q.independentConfirmations} · correlated: ${q.correlatedConfirmations} · unknown: ${q.unknownIndependence}`,
      `- Effort & efficiency: duplicate discovery ${q.duplicateDiscoveryEffortHours.toFixed(2)} h · discovery efficiency: ${q.discoveryEfficiency != null ? `${q.discoveryEfficiency.toFixed(3)}/h` : "n/a"}`,
      `- Economics: expenditure $${ec.totalExpenditureUsd.toFixed(2)} · avoided incident value $${ec.avoidedIncidentCostUsd.toFixed(2)} · conserved: ${ec.conserved ? "yes" : "no"}`,
    ].join("\n");
  }

  return null;
}

export function testingCommandReply(viewer, rawArgs = "") {
  const args = rawArgs.trim();
  const testingState = getViewerTestingState(viewer);
  if (args && !/^(?:help|questions|prompts|list)$/i.test(args)) {
    const subcommand = formatObservableTestingSubcommand(viewer, args);
    if (subcommand) return subcommand;
    const direct = answerTestingQuestion(args, testingState);
    if (direct) return direct;
    const routed = routeTestingStudy(args);
    if (routed) {
      return `${routed.study.title} (${routed.id}): ${routed.study.summary}\n- Run ${routed.command} to evaluate arms (${routed.study.arms.join(", ")}).`;
    }
  }
  const sanitized = sanitizeTestingState(testingState);
  const header = sanitized?.hasTelemetry
    ? summarizeTestingItem(sanitized)
    : "Testing diagnostics inspect confirmed, player-observable suite metrics without exposing latent defects.";
  return [
    header,
    ...TESTING_STARTER_PROMPTS.map(item => `- /testing ${item.prompt}`),
    "Run /studies list or /studies run testing-strategy-comparison to compare testing policies.",
  ].join("\n");
}

function testingPromptCompletions(rawInput) {
  const match = /^\/testing\s+(.*)$/i.exec(rawInput);
  if (!match) return null;
  const q = match[1].trim().toLowerCase();
  return TESTING_STARTER_PROMPTS
    .filter(item => !q || item.prompt.toLowerCase().includes(q) || item.label.toLowerCase().includes(q) || item.studyId.includes(q))
    .map(item => ({
      word: `/testing ${item.prompt}`,
      value: `/testing ${item.prompt}`,
      description: `${item.label} (${item.studyId})`,
      kind: "Prompt",
    }));
}

function testingStarterSuggestions(prefix) {
  const q = prefix.trim().toLowerCase();
  if (q.length < 4) return [];
  return TESTING_STARTER_PROMPTS
    .filter(item => item.prompt.toLowerCase().includes(q) || item.label.toLowerCase().includes(q))
    .map(item => ({ word: item.label, search: null, value: item.prompt }));
}
function otelReply(viewer, sql) {
  if (!sql || /^help$/i.test(sql)) return [
    "Read retained observations with one RepoTown SQL SELECT. /otel tables lists the available tables.",
    "/otel SELECT service, status, failed FROM otelServices",
    "/otel SELECT at, requests, failed FROM otelMetrics WHERE service = 'airport' AND complete ORDER BY at DESC LIMIT 5",
    "/otel SELECT service, gen_ai_request_model, traceId FROM otelLogs WHERE gen_ai_agent_name IS NOT NULL",
    "Times are production hours. Missing values are unknown, not zero. Spans are sampled.",
  ].join("\n");
  if (/^tables$/i.test(sql)) return `Simulated OTel tables: ${OTEL_TABLES.join(", ")}`;
  const p = viewer.world.production;
  if (!p?.otel) return p ? "Build the Observability Center from the production airport to collect signals." :
    "OTel queries require a town with simulated production and an Observability Center.";
  const compiled = compile(sql, { tables: OTEL_TABLES });
  if (compiled.selects.length !== 1) throw new Error("Run one OTel SELECT at a time.");
  const [select] = compiled.selects;
  const data = otelRows(p, viewer.model)[select.table];
  const limit = 10;
  let matched = false;
  const result = rows(compiled, { [select.table]: args => {
    const input = table(data, select.aggregate || select.projection ? args :
      { ...args, limit: Math.min(args.limit ?? Infinity, limit + 1) });
    matched = input.length > 0;
    return input;
  } });
  const title = `${select.table} · ${p.at} h${p.otel.collector.offline ? " · Collector offline" : ""}`;
  if (!matched || !result.length) return `${title}\nNo matching rows. Missing evidence does not mean zero failures.`;
  const lines = [title];
  for (const row of result.slice(0, limit)) {
    const line = Object.entries(row).map(([k, v]) => `${k}: ${v == null ? "unknown" : JSON.stringify(v)}`).join(" · ");
    lines.push(line.length > 360 ? `${line.slice(0, 359)}…` : line);
  }
  if (result.length > limit) lines.push(`Showing the first ${limit} rows. Narrow the query with WHERE.`);
  return lines.join("\n");
}

function mergeEvidence(model, pull) {
  const { stack, state, checks, review } = pull;
  const reasons = [];
  if (state !== "open") reasons.push(state);
  if (stack.conflict || pull.sourceMerge?.problem) reasons.push(stackBlockerReason(model, pull));
  if (stack.ciBlocked) reasons.push(`required checks: ${checks || "missing"}`);
  if (state === "open" && review !== "approved") reasons.push("approval required");
  const status = stack.ready ? "ready to merge" : `${state === "open" ? "blocked — " : ""}${reasons.join("; ")}`;
  const evidence = [status, !stack.ciBlocked && `checks: ${checks || "none"}`, `review: ${review || "none"}`];
  return `PR ${pull.ref || pull.id}: ${evidence.filter(Boolean).join(" · ")}.`;
}

function describeLesson(city, command, argument) {
  if (command === "levels") {
    const result = query(city, { what: "levels", match: argument });
    if (!("items" in result) || !result.items.length) return { text: "No matching levels. Try /levels." };
    return { text: result.items.map(row => {
      const status = row.progress?.blockedBy ? ` · needs ${row.progress.blockedBy}` : row.progress?.complete ? " · complete" : "";
      return `${row.number}. ${row.goal} (${row.id}${status})`;
    }).join("\n") };
  }
  const result = query(city, { what: "level", ref: argument });
  if (!("level" in result)) throw new Error("Level details unavailable.");
  const { level, attempt } = result;
  return { text: [level.goal, level.brief, attempt && `Now: ${attempt.action ?? "Complete"}`,
    level.townbyte && `TownByte: ${level.townbyte.base} → ${level.townbyte.head}`,
    ...(level.reviewCriteria ?? []).map(text => `- ${text}`)].filter(Boolean).join("\n"),
  practice: `?practice&level=${result.id}` };
}

const githubUrl = /https:\/\/(?:github\.com|[\w-]+\.github\.io)\/[^\s<>()]*/gi;
const shorthand = /(?<=^|[\s([{,:<])(?:(?:[a-z0-9-]{1,39}\/(?!\.{1,2}#)[a-z0-9_.-]{1,100})?#|GH-)[1-9]\d{0,14}\b/i;
const plainToken = new RegExp(`${githubUrl.source}|\`[^\`]*\`|(?<ref>${shorthand.source})`, "gi");
const bold = String.raw`\*\*(?<bold>[^\s*](?:[^*]|\*(?!\*))*?(?<=[^\s*]))\*\*`;
const cloverToken = new RegExp(String.raw`\[([^[\]]+)\]\((${githubUrl.source})\)|:(?<icon>[a-z][a-z0-9-]*):|${bold}|${plainToken.source}`, "gi");

function reference(label, href) {
  const number = /^https:\/\/github\.com\//i.test(href) ? parseRef(href).number : 0;
  const id = Number.isSafeInteger(number) && number > 0 ? `#${number}` : "";
  const title = id ? label.replace(new RegExp(`\\(${id}\\)|${id}\\b`, "g"), "").trim() : label;
  return { href, label, title, id };
}

function inline(text, format) {
  const parts = [];
  let offset = 0;
  for (const match of text.matchAll(format ? cloverToken : plainToken)) {
    const [source, label, href] = match;
    const { icon: code, ref, bold: strong } = match.groups;
    if (source.startsWith("`")) continue;
    if (offset < match.index) parts.push(text.slice(offset, match.index));
    offset = match.index + source.length;
    if (strong) parts.push({ bold: inline(strong, true) });
    else if (href) parts.push(label.trim() ? reference(label.trim(), href) : { href });
    else if (code) {
      const icon = code === "smile" ? "smiley" : code;
      parts.push(Object.hasOwn(OCTICONS, icon) ? { icon, label: code.replaceAll("-", " ") } : source);
    } else if (ref) parts.push({ ref });
    else {
      const url = source.replace(/[.,;!?]+$/, "");
      parts.push({ href: url });
      offset = match.index + url.length;
    }
  }
  if (offset < text.length) parts.push(text.slice(offset));
  return parts;
}

export function parseCloverMessage(text, format = true) {
  return text.split(/\r?\n/).map(line => {
    const item = format && /^ {0,3}(?:[-*+]|(\d{1,9})[.)])\s+(\S.*)$/.exec(line);
    const parts = format ? imageParts(item ? item[2] : line, value => inline(value, true)) : inline(line, false);
    if (!item) return { parts };
    return { list: item[1] ? "ol" : "ul", start: item[1] ? Number(item[1]) : undefined, parts };
  });
}

// Without a Copilot connection, Clover still offers local commands and saved searches.
export async function cloverConsole(viewer, key, footer, {
  lab = null, mentor = null, director = false, pagesUrl = null, workshop = null,
  studiesServerApi = undefined, runStudyOverride = undefined,
} = {}) {
  if (workshop && key) throw new Error("Pages workshop chat is local only.");
  const headers = { Authorization: `Bearer ${key}` };
  let catalog = { repo: viewer.model.repo || viewer.model.name, skills: [], commands: [], chatOnly: false };
  if (key) {
    const response = await fetch("/.repotown/clover", { headers, mode: "same-origin", redirect: "error" });
    catalog = await response.json();
    if (!response.ok) throw new Error(catalog.error);
  }
  const host = viewer.el;
  const h = elements(host.ownerDocument);
  const win = host.ownerDocument.defaultView;
  const studiesToken = consumeWindowStudiesToken(win);
  const studiesMeta = host.ownerDocument.querySelector?.('meta[name="repotown-studies"]');
  const resolvedStudiesApi = studiesServerApi !== undefined
    ? studiesServerApi
    : (studiesToken && studiesMeta ? { endpoint: studiesMeta.getAttribute("content") || "/.repotown/studies", token: studiesToken } : null);
  let studyContext = createStudyConversationContext();
  let studiesController = createCloverStudiesController({
    viewer,
    serverApi: resolvedStudiesApi,
    context: studyContext,
    runStudyOverride,
  });
  let studyCatalogItems = [];
  let studyCatalogLoading = false;
  function ensureStudyCatalog() {
    if (studyCatalogLoading || studyCatalogItems.length) return;
    studyCatalogLoading = true;
    studiesController.catalogChoices().then(items => {
      studyCatalogItems = items;
      if (/^\/studies\s/i.test(input.value) && !menuDismissed) suggest();
    }).catch(() => {}).finally(() => { studyCatalogLoading = false; });
  }
  const enter = keyLabel(shortcuts.send.key, win);
  const chatHelp = `Press T to chat or / for commands. Use Tab to complete a command and ${enter} to send.`;
  const canvas = () => host.querySelector(".ccity-gl");
  const skills = catalog.skills.map(name => `/${name}`);
  const sdk = catalog.commands.map(name => `/${name}`);
  const extraSkills = skills.filter(name => !sdk.includes(name));
  const pagesGuide = "/pages for the local Pages workshop: learn HTML, CSS and JavaScript.";
  const guideHelp = `${GUIDE}: ${GUIDE_DESCRIPTION} Type “${GUIDE} open” and choose a suggestion.\nSelect a PR and ask “Why is this blocked?” for a local explanation.\n/levels [search] lists lessons. /level [id] shows the brief and review criteria.${pagesUrl ? `\n${pagesGuide}` : ""}`;
  const commandHelp = "/tiles [filter] explores the tile catalog · /soc2 for SOC 2 checks · /otel for telemetry queries · /cursor for position · /cursor tile to inspect · /cursor move right 3 to move · /lab for studies, swarms and scenarios · /clear clears the chat · /controls for shortcuts · /skills for commands and skills";
  const workshopHelp = "Ask /pages for a hint about this challenge. Ask again for a stronger hint. Try /pages checks or /pages publish for status. Chat stays in this browser.";
  const builtins = new Map(workshop ? [["/help", workshopHelp], ["/skills", workshopHelp]] : [
    ["/help", key
      ? `${catalog.chatOnly ? "Ask me about this town. Try “Which PRs need review?” or “Build a UI extension for open issues.”" : `Ask me about this town or ${catalog.repo} on GitHub. Try “Which PRs need review?” or “Build a UI extension for open issues.”`}\n${chatHelp}\n${guideHelp}\n${[...sdk, GUIDE].join(" · ")} · ${commandHelp}`
      : `${guideHelp}\nChat about GitHub needs the local preview with the Copilot SDK.\n${chatHelp}\n${GUIDE} · ${commandHelp}`],
    ["/controls", controls(win)],
    ["/skills", [
      `Local searches: ${GUIDE} ${GUIDE_DESCRIPTION}`,
      "Local campaign commands: /levels [search] · /level [id]",
      pagesUrl && pagesGuide,
      mentor && "Campaign: /mastery · /mastery profile [skill] · /mastery evidence [skill]",
      director && "The Growing Organization: /director · /difficulty · /contracts",
      "Local studies: /studies list · /studies create ID TEMPLATE · /studies run ID · /studies share ID",
      `Testing diagnostics: ${testingHelp}`,
      otelHelp,
      soc2Help,
      "Local Lab: /lab opens the control center · /lab draft JSON reviews a swarm or scenario",
      "Keyboard cursor: /cursor · /cursor tile · /cursor move <direction> [steps]",
      "Tile catalog: /tiles [filter]",
      "Chat maintenance: /clear",
      sdk.length && `Built-in Copilot SDK commands: ${sdk.join(" ")}`,
      extraSkills.length && `Additional local skills: ${extraSkills.join(" ")}`,
      key && !catalog.chatOnly && !skills.length && "No local skills yet. Add .repotown/skills/<name>/SKILL.md and restart the server.",
      `Type a command or skill followed by your request, then press ${enter}.`,
    ].filter(Boolean).join("\n")],
  ]);
  const weatherUsage = `/weather <${weatherTypes.join("|")}|auto>`;
  /** @type {Map<string, {level: number, run: (args: string) => string}>} */
  const localCommands = new Map([...builtins].map(([name, text]) => [name, { level: PLAYER, run: () => text }]));
  if (mentor) localCommands.set("/mastery", { level: LOCAL_OP, run: mentor });
  if (mentor && director) for (const name of ["director", "difficulty", "contracts"])
    localCommands.set(`/${name}`, { level: LOCAL_OP, run: args => mentor(`${name} ${args}`.trim()) });
  localCommands.set("/list", { level: PLAYER, run: () => {
    const names = viewer.model.people.filter(p => AVATARS.includes(p.avatar)).map(residentName);
    return `Residents (${names.length}): ${names.join(", ") || "none"}`;
  } });
  localCommands.set("/tiles", { level: LOCAL_OP, run: value => {
    hide();
    viewer.exploreTiles(value);
    return "";
  } });
  localCommands.set("/cursor", { level: LOCAL_OP, run: value => {
    const move = /^(?:move )?(left|right|up|down)(?: ([1-9]\d{0,2}))?$/i.exec(value);
    if (!move && value && value !== "info" && value !== "tile")
      return "Usage: /cursor [info|tile|move <left|right|up|down> [1-999]]";
    const steps = Number(move?.[2] ?? 1);
    const direction = move?.[1].toLowerCase();
    const info = move ? viewer.moveCursor(direction === "left" ? -steps : direction === "right" ? steps : 0,
      direction === "up" ? -steps : direction === "down" ? steps : 0) : viewer.cursorInfo();
    if (!info.enabled) return "Keyboard cursor is off. Turn it on in Settings → Preferences → Keyboard cursor.";
    if (!info.available) return "The keyboard cursor is unavailable in this view. Return to the town map.";
    const { tile } = info;
    if (value === "tile") return `Tile at x ${tile.x.toFixed(2)}, z ${tile.z.toFixed(2)}: ${tile.kind}${tile.id ? ` (${tile.id})` : ""}. ${tile.description}${tile.actions.length ? ` · Build: ${tile.actions.join(", ")}` : ""}`;
    return `Cursor: ${Math.round(info.x)}, ${Math.round(info.y)} px on a ${info.width} × ${info.height} map. ${tile.description}`;
  } });
  const clearChat = () => {
    hideTip();
    chatId = undefined;
    gameDraft = undefined;
    studyContext = createStudyConversationContext();
    studiesController = createCloverStudiesController({
      viewer,
      serverApi: resolvedStudiesApi,
      context: studyContext,
      runStudyOverride,
    });
    history.length = 0;
    log.replaceChildren();
    proposal.hidden = true;
    proposal.replaceChildren();
  };
  localCommands.set("/clear", { level: PLAYER, run: value => {
    if (value) return "Usage: /clear";
    clearChat();
    return "";
  } });
  localCommands.set("/weather", { level: WORLD_COMMAND, run: value => {
    if (!weatherTypes.includes(value) && value !== "auto") return `Usage: ${weatherUsage}`;
    if (!viewer.world.setWeather || (viewer.world.weather == null && !viewer.world.production))
      return "Weather requires a local simulated town with weather turned on.";
    (viewer.setWeather ?? viewer.world.setWeather)(value === "auto" ? null : value);
    return value === "auto" ? "Weather: auto. The simulation controls the sky again." : `Weather: ${value}.`;
  } });
  localCommands.set("/testing", { level: PLAYER, run: value => testingCommandReply(viewer, value) });
  const commands = workshop ? [...builtins.keys(), "/clear", "/pages"] :
    [...new Set([...localCommands.keys(), ...sdk, GUIDE, ...extraSkills, "/levels", "/level", "/studies", "/otel", "/soc2", "/lab", ...(pagesUrl ? ["/pages"] : [])])];
  const commandDescriptions = {
    "/help": "Show chat help and examples.",
    "/controls": "Show keyboard shortcuts.",
    "/skills": "List enabled commands and skills.",
    "/list": "Show the residents in town.",
    "/tiles": "Explore available tiles, optionally filtered by name.",
    "/cursor": "Read the keyboard cursor, inspect its tile, or move it. Try /cursor move right 3.",
    "/clear": "Clear the conversation.",
    "/weather": `Override the town weather (operator): ${[...weatherTypes, "auto"].join(", ")}.`,
    "/testing": "Diagnose testing coverage, ROI, maintenance, flakiness, exploratory value and release cadence.",
    [GUIDE]: GUIDE_DESCRIPTION,
    "/levels": "List campaign lessons, optionally matching a search.",
    "/level": "Show a lesson’s brief and review criteria.",
    "/mastery": "Inspect progress, ask for a hint or observe pacing in shadow mode.",
    "/director": "Inspect pacing, explain a choice, export history or change mode.",
    "/difficulty": "Choose relaxed, balanced, challenging, expert or custom.",
    "/contracts": "Inspect, accept, decline, postpone or request an offer.",
    "/studies": "List, create, run and share studies or open a dashboard.",
    "/otel": otelHelp,
    "/soc2": soc2Help,
    "/lab": "Open the Lab or review a synthetic swarm or scenario draft.",
    "/pages": workshop ? "Get the next challenge hint, checks or publishing status." : "Learn HTML, CSS and JavaScript in the local Pages workshop.",
  };
  const entries = commands.map(word => ({ word, kind: sdk.includes(word) || !skills.includes(word) ? "Command" : "Skill",
    description: commandDescriptions[word] ?? catalog.descriptions?.[word.slice(1)] ?? "" }))
    .sort((a, b) => a.word.localeCompare(b.word));
  const toggle = h("button", { class: "clover-toggle", "aria-label": "Chat with Clover", title: `${shortcutHint("chat", "Chat with Clover")} or ${shortcutHint("commands", "use a skill")}`, "aria-keyshortcuts": `${shortcuts.chat.key} ${shortcuts.commands.key}` },
    h("img", { alt: "", src: "engine/assets/avatars/clover.jpg" }), workshop ? "Chat with Clover" : h("kbd", {}, "/"));
  const log = h("div", { class: "clover-log", role: "log", "aria-label": "Clover conversation" });
  const proposal = h("section", { class: "clover-plan", hidden: true, "aria-label": "Create Agent Session", "aria-live": "polite" });
  const placeholder = workshop ? "Ask for a hint or type /…" : key ? "Ask Clover or type / for skills…" : "Find a saved search or type / for commands…";
  const menuId = `clover-commands-${++menus}`;
  const menu = h("div", { class: "clover-commands", id: menuId, role: "listbox", "aria-label": "Commands and skills", hidden: true });
  const input = h("input", { type: "text", maxLength: SESSION_PROMPT_LIMIT, autocomplete: "off", "aria-label": "Message Clover", placeholder,
    role: "combobox", "aria-autocomplete": "list", "aria-controls": menuId, "aria-expanded": "false" });
  const icon = name => octiconSvg(host.ownerDocument, OCTICONS[name], "currentColor");
  const send = h("button", { type: "submit", "aria-label": "Send", title: `Send (${enter})` }, icon("arrow-right"));
  const close = h("button", { type: "button", "aria-label": "Close chat", title: "Close chat (Esc)", "aria-keyshortcuts": "Escape" }, icon("x"));
  const suggestions = h("div", { class: "clover-suggestions" });
  const browse = workshop ? null : h("button", { type: "button", "aria-label": "Browse actions and saved searches", title: shortcutHint("browse", "", win), "aria-keyshortcuts": shortcuts.browse.key,
    onclick() { viewer.browseActions(hide); } }, icon("plus"));
  const form = h("form", { hidden: true }, suggestions, menu,
    h("div", { class: "clover-line" }, browse, input, close, send));
  const chat = h("section", { class: "clover-console", "aria-label": "Clover chat" }, log, proposal, form);
  host.append(chat);
  const history = [];
  let chatId, cursor, draft, matches = [], completion = -1, busy = false;
  let menuItems = [], active = 0, menuDismissed = false;
  let selectedSearch, tipTarget;
  const messages = new WeakMap();
  const hideTip = () => { if (tipTarget) viewer.hideTooltip(tipTarget); tipTarget = null; };
  // In-town references reuse the building tooltip; the item's label stays the accessible description.
  function tip(el, ref, hint) {
    const show = () => { if (viewer.showTooltip(ref, el, hint)) tipTarget = el; };
    for (const type of ["mouseenter", "focus"]) el.addEventListener(type, show);
    for (const type of ["mouseleave", "blur"]) el.addEventListener(type, () => { if (tipTarget === el) hideTip(); });
    return el;
  }

  function renderPart(part) {
    if (typeof part === "string") return part;
    if (part.bold) return h("strong", { class: "clover-bold" }, part.bold.map(renderPart));
    if (part.ref) {
      const ref = part.ref.replace(/^GH-(?=\d+$)/i, "#");
      const item = resolveRef(viewer.model, ref);
      if (item?.kind === "issue" || item?.kind === "pull") {
        return tip(h("button", { type: "button", class: "clover-ref", "aria-description": item.label,
          onclick: () => { collapse(); viewer.guide(`entity:${item.id}`); } }, part.ref), item.id, "Click to show in town");
      }
      const { repo, number } = parseRef(ref);
      const target = repo || (viewer.model.host === "https://github.com" && viewer.model.repo);
      if (!target) return part.ref;
      const href = urlOf({ kind: "issue", number }, "https://github.com", target);
      return h("a", { href, target: "_blank", rel: "noopener noreferrer" }, part.ref);
    }
    if (part.src) return imagePreview(h, part);
    if (part.icon) return octiconSvg(host.ownerDocument, OCTICONS[part.icon], "currentColor", part.label);
    const { href, label, title, id } = part;
    const attrs = { href, target: "_blank", rel: "noopener noreferrer" };
    const item = /^https:\/\/github\.com\//i.test(href) ? resolveRef(viewer.model, href) : null;
    const link = !label ? h("a", attrs, href) : h("a", { ...attrs, class: "clover-ref", ...item ? { "aria-description": label } : { title: label } },
      title && h("span", {}, title), id && h("strong", {}, title ? ` ${id}` : id));
    return item ? tip(link, item.id, "Click to open on GitHub \u2197") : link;
  }
  function bubble(who, avatar) {
    const file = who === "Clover" ? "assets/avatars/clover.jpg" : AVATAR_FILES[avatar];
    const face = file ? h("img", { alt: "", src: `engine/${file}` }) : icon(who === "You" ? "person" : "agent");
    return h("span", { class: "clover-who", role: "img", "aria-label": who, title: who }, face);
  }
  function renderText(container, text, format) {
    if (workshop) {
      container.append(text);
      return container;
    }
    let list;
    for (const [i, line] of parseCloverMessage(text, format).entries()) {
      const { list: tag, start, parts } = line;
      if (tag) {
        if (list?.localName !== tag) {
          list = h(tag, tag === "ol" ? { start } : {});
          container.append(list);
        }
        list.append(h("li", {}, parts.map(renderPart)));
      } else {
        if (i && !list) container.append("\n");
        list = null;
        container.append(...parts.map(renderPart));
      }
    }
    return container;
  }
  function append(row, entry, before = null) {
    messages.set(row, entry);
    log.insertBefore(row, before);
    if (log.childElementCount > 100) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
    return row;
  }
  function message(who, text, transient = true, { avatar = null, literal = false } = {}) {
    const body = h("div", {}, bubble(who, avatar));
    if (literal) body.append(h("code", {}, text));
    else renderText(body, text, who === "Clover");
    const row = append(body, { who, text });
    if (transient) setTimeout(() => row.classList.add("past"), 10000);
    return row;
  }
  // Like the Copilot app, a reasoning block stays collapsed under its summary heading.
  function reasoning(text, before) {
    const [, title, rest] = /^\*\*([^*\n]+)\*\*[ \t]*\r?\n?([\s\S]*)$/.exec(text) ?? [null, "", text];
    const body = renderText(h("div", {}), rest.trim() || title, true);
    return append(h("div", { class: "clover-reasoning" }, h("details", {},
      h("summary", {}, h("span", {}, "Reasoning"), title ? h("span", {}, title) : null), body)), { who: "Clover", kind: "reasoning", text }, before);
  }
  function explainPull(text, ref) {
    message("You", text);
    const pull = resolveRef(viewer.model, ref ?? query(viewer.debugId, "navigation").selected);
    if (pull?.kind !== "pull") {
      message("Clover", ref ? `No pull request matches ${ref} in this town.` : "Select a pull request or ask “What is blocking #2?”");
      return;
    }
    const row = message("Clover", mergeEvidence(viewer.model, pull));
    const pullId = pull.id;
    function action(id, label, relatedIssue = false) {
      return h("button", { type: "button", class: "clover-ref", "data-control": id, onclick() {
        hide();
        if (!viewer.inspectPull(pullId, relatedIssue)) {
          message("Clover", "That item is no longer available in this town.");
          open();
        }
      } }, label);
    }
    row.append("\n", action("inspectPull", "Inspect PR"));
    if (viewer.model.byId.get(pull.closes)?.kind === "issue") row.append(" · ", action("relatedIssue", "Show related issue", true));
  }
  function checkSoc2(text) {
    message("You", text, true, { literal: true });
    const arg = text.slice(5).trim().toLowerCase();
    if (arg && arg !== "on" && arg !== "off") return message("Clover", soc2Help);
    const report = viewer.soc2(arg ? arg === "on" : undefined);
    if (!report) return message("Clover", "SOC 2 monitoring is off for this town.");
    const row = message("Clover", `SOC 2 · ${report.summary}\n${soc2Scope(report)}`, true, { literal: true });
    function link(id, label) {
      return h("button", { type: "button", class: "clover-ref", "data-id": id, onclick() {
        if (!viewer.model.byId.has(id)) {
          message("Clover", "That item is no longer available. Run /soc2 again.");
          return;
        }
        hide();
        viewer.select(id);
        viewer.focus(id);
        viewer.inspect(id);
      } }, h("span", {}, label));
    }
    row.append(soc2Sources(h), ...soc2Findings(h, report, viewer.world.model.byId, link, true));
    if (report.tileId) row.append(link(report.tileId, "Open SOC 2 tile"), " · Checks every 6 town hours · /soc2 off to stop");
    else row.append("Use /soc2 on to add the monitoring tile and see all findings.");
    log.scrollTop = log.scrollHeight;
  }
  // The input path supplies the permission level, never a resident ID, job or message field.
  function runLocal(text, level) {
    const [name, ...args] = text.split(/\s+/);
    const command = localCommands.get(name);
    if (!command || (args.length && builtins.has(name))) return false;
    if (level < command.level) message("Clover", `${name} requires an operator.`);
    else if (args.length && name === "/list") message("Clover", `Usage: ${name}`);
    else {
      try {
        const reply = command.run(args.join(" "));
        if (reply) message("Clover", name === "/help" ? `${reply}\n/list for residents · ${weatherUsage} (operator only)` : reply);
      } catch (error) {
        message("Clover", error.message);
      }
    }
    return true;
  }
  viewer.world.on("playbook:completed", ({ action, owner, result }) => {
    if (action !== "chat") return;
    const person = viewer.model.byId.get(owner);
    message(`NPC: ${person?.kind === "person" ? residentName(person) : owner}`, result, true, { avatar: person?.avatar });
    if (result.startsWith("/") && !runLocal(result, PLAYER)) message("Clover", "That command is unavailable to NPCs.");
  });
  function replaceDraft(value) {
    input.value = value;
    // Notify the field controls without restarting the current Tab completion cycle.
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function closeMenu() {
    menuItems = [];
    menu.hidden = true;
    menu.replaceChildren();
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function highlight(index) {
    active = index;
    for (const [i, row] of [...menu.children].entries()) row.setAttribute("aria-selected", String(i === index));
    menu.children[index].scrollIntoView?.({ block: "nearest" });
    input.setAttribute("aria-activedescendant", `${menuId}-${index}`);
  }
  function renderMenuItems(items) {
    menuItems = items;
    if (!menuItems.length) return closeMenu();
    menu.replaceChildren(...menuItems.map((entry, i) => h("div", { role: "option", id: `${menuId}-${i}`, title: entry.description,
      onpointerdown: event => event.preventDefault(), onpointermove: () => i === active || highlight(i),
      onclick: () => choose({ word: entry.word, value: entry.value ?? entry.word, search: null }) },
    h("strong", {}, entry.word), h("span", {}, entry.description), h("small", {}, entry.kind))));
    menu.hidden = false;
    input.setAttribute("aria-expanded", "true");
    highlight(0);
  }
  // Like the Copilot app, list matching commands and skills while the player types the leading slash token.
  function showMenu(prefix) {
    const name = prefix.slice(1);
    const starts = entries.filter(entry => entry.word.toLowerCase().startsWith(prefix));
    const contains = name ? entries.filter(entry => !starts.includes(entry) && entry.word.slice(1).toLowerCase().includes(name)) : [];
    renderMenuItems([...starts, ...contains]);
  }
  function choose({ word, value, search }, cycling = false) {
    closeMenu();
    replaceDraft(`${value} `);
    selectedSearch = search && { search, draft: input.value };
    updateSend();
    input.focus();
    if (!search && (word === GUIDE || word === "/studies" || word === "/testing" || /^\/studies\s+[a-z]+$/i.test(word)) && (!cycling || matches.length === 1)) suggest();
    else suggestions.replaceChildren();
  }
  function updateSend() {
    const trimmed = input.value.trim();
    send.disabled = busy && !builtins.has(trimmed) && !/^\/(?:studies|testing)(?:\s|$)/i.test(trimmed);
  }
  function suggest() {
    selectedSearch = null;
    updateSend();
    completion = -1;
    const explicit = input.value.startsWith(`${GUIDE} `);
    const slash = !explicit && input.value.startsWith("/");
    const prefix = (explicit ? input.value.slice(GUIDE.length + 1).trimStart() : input.value).toLowerCase();
    if (slash && !/\s/.test(input.value) && !menuDismissed) showMenu(prefix);
    else if (!workshop && /^\/studies\s/i.test(input.value) && !menuDismissed) {
      ensureStudyCatalog();
      renderMenuItems(studyCompletions(input.value, studyContext, studyCatalogItems) ?? []);
    } else if (!workshop && /^\/testing\s/i.test(input.value) && !menuDismissed) {
      renderMenuItems(testingPromptCompletions(input.value) ?? []);
    } else closeMenu();
    if (workshop || slash || !/\p{L}/u.test(prefix)) {
      matches = [];
      suggestions.replaceChildren();
      return;
    }
    const searches = !slash && (explicit || !key) ? viewer.ui.searches : [];
    const choices = [];
    for (const search of searches) {
      const heading = search.heading.toLowerCase();
      const duplicate = searches.some(s => s !== search && s.heading.toLowerCase() === heading);
      choices.push({ word: duplicate ? `${search.heading} (${search.id})` : search.heading, search });
    }
    matches = choices.filter(({ word, search }) => word.toLowerCase().startsWith(prefix) ||
      (search && prefix.length >= 2 && matchesSearch(search, prefix))).map(({ word, search }) =>
      ({ word, search, value: search ? `${GUIDE} ${word}` : word }));
    if (!explicit && !matches.length && getViewerTestingState(viewer)) {
      matches = testingStarterSuggestions(prefix);
    }
    suggestions.replaceChildren(...matches.map(match => h("button", { type: "button", onclick: () => choose(match) }, match.word)));
  }
  function open(prefix = "") {
    form.hidden = false;
    log.inert = false;
    cursor = history.length;
    input.value = prefix;
    menuDismissed = false;
    if (!log.childElementCount) message("Clover", workshop ? workshopHelp : key ? `Hi! Ask me about this town, UI extensions or ${catalog.repo} on GitHub. GitHub is read-only · Copilot uses credits.`
      : "Hi!");
    suggest();
    log.scrollTop = log.scrollHeight;
    input.focus();
  }
  function collapse() {
    hideTip();
    form.hidden = true;
    log.inert = true;
    closeMenu();
    canvas()?.focus({ preventScroll: true });
    log.scrollTop = log.scrollHeight;
  }
  function hide() {
    input.value = "";
    collapse();
  }
  const { planetariums } = viewer;
  let tileId = "clover.planetarium", gameDraft;
  try { if (!workshop) await planetariums.ready; }
  catch (error) { message("Clover", `Could not restore the Planetarium: ${error.message}`, false); }
  if (key) planetariums.edit = id => {
    if (busy) { message("Clover", "Wait for Clover to finish."); return; }
    tileId = id;
    open(`Update the Planetarium extension ${id}: `);
  };
  footer.prepend(toggle);
  trackClover(viewer, () => ({
    open: !form.hidden, busy, proposal: proposal.hidden ? null : proposal.getAttribute("aria-label"),
    items: Array.from(log.children, row => ({ ...messages.get(row) })),
  }));
  function tileComparison(tiles) {
    const preview = h("div", { class: "clover-tiles" });
    const select = h("select", { "aria-label": "Tile to compare" },
      tiles.map(({ id, view }, i) => h("option", { value: i }, `${id} (${view.kind})`)));
    const images = h("div", { class: "clover-tile-pair" }), size = h("div");
    function render() {
      const { view } = tiles[select.selectedIndex];
      const { kind, state } = view;
      const ref = view.ref ?? viewer.model.entities.find(e => e.kind === kind && (!state || e.state === state))?.id;
      try {
        const { dimensions, dataUrl, currentDataUrl } = query(viewer.debugId, { what: "tile", tile: view, ref, compare: true });
        const figure = (label, src) => h("figure", {}, h("img", { src, alt: `${label} ${kind} tile` }), h("figcaption", {}, label));
        images.replaceChildren(figure("Current", currentDataUrl), figure("Proposed", dataUrl));
        const { width, depth, height } = dimensions;
        size.textContent = `${ref ?? kind} · ${width} × ${depth} footprint · ${Number(height.toFixed(3))} high`;
      } catch (error) {
        images.replaceChildren();
        size.textContent = `Cannot preview ${kind}: ${error.message}`;
      }
    }
    select.onchange = render;
    preview.append(...(tiles.length > 1 ? [select] : []), size, images);
    render();
    return preview;
  }
  // Preview proposed faces as the hand renders them, with copy counts from proposed decks.
  function cardComparison(contributes) {
    const faces = contributes.filter(entry => entry.point === "city.cards");
    if (!faces.length || !viewer.cards?.preview) return null;
    const copies = new Map();
    for (const { view } of contributes.filter(entry => entry.point === "city.decks"))
      for (const id of view.cards) {
        const decks = copies.get(id) ?? new Map();
        copies.set(id, decks.set(view.title, (decks.get(view.title) ?? 0) + 1));
      }
    const rules = Object.assign({}, ...contributes.filter(entry => entry.point === "city.cardGames").map(entry => entry.view.cards ?? {}));
    try {
      return h("section", { class: "clover-cards", "aria-label": "Proposed cards" }, viewer.cards.preview(faces.map(({ id, view }) => {
        const rule = rules[id], decks = Array.from(copies.get(id) ?? [], ([title, count]) => `${count} in ${title}`);
        const subtitle = view.subtitle || (rule ? [rule.type, ...(rule.tags ?? [])].filter(Boolean).join(" · ") : "");
        return { ...view, id, subtitle, caption: [id, ...decks].join(" · ") };
      })));
    } catch (error) {
      return h("div", { role: "alert" }, `Cannot preview cards: ${error.message.replace(/^RepoTown: /, "")}`);
    }
  }
  function showProposal({ plan, contributes, summary, proposal: proposalId }) {
    const approval = { chat: chatId, proposal: proposalId };
    const manifest = contributes && { version: 1, id: tileId, contributes };
    const approved = planetariums.manifest(tileId);
    gameDraft = contributes?.some(entry => entry.point === "city.cardGames") ? { manifest, approved } : undefined;
    const action = approved ? "Reload" : "Install";
    const error = h("div", { role: "alert" });
    const create = h("button", { type: "button", disabled: !manifest && !viewer.createSession }, manifest ? `${action} extension` : "Create session");
    const dismiss = h("button", { type: "button" }, "Dismiss");
    const hint = manifest ? planetariums.browser ? "Saves in this browser for this town. No files are written."
      : `Writes ${manifest.id}.json under .repotown/extensions/ in the local ${catalog.repo} checkout. No commit or push.`
      : !viewer.createSession ? "Agent sessions aren’t available in this town."
      : viewer.live ? "Review before starting a cloud task. Uses credits." : "Simulated R&D lab · No GitHub changes";
    function clear() {
      gameDraft = undefined;
      proposal.hidden = true;
      proposal.replaceChildren();
      (form.hidden ? canvas() : input)?.focus({ preventScroll: true });
    }
    dismiss.onclick = clear;
    create.onclick = async () => {
      try {
        if (manifest) {
          if (busy) throw new Error("Wait for Clover to finish.");
          if (gameDraft && approved !== planetariums.manifest(manifest.id))
            throw new Error("The Planetarium changed. Ask Clover to revise the current version.");
          busy = create.disabled = dismiss.disabled = true;
          updateSend();
          try {
            await planetariums.save(manifest, summary, approval);
            viewer.guide(`entity:${manifest.id}`);
            message("Clover", `${action}ed the extension. Open the Planetarium to edit it with me.`);
          } finally {
            busy = create.disabled = dismiss.disabled = false;
            updateSend();
          }
        } else viewer.createSession(plan);
      }
      catch (e) { error.textContent = e.message.replace(/^RepoTown: /, ""); return; }
      clear();
      hide();
    };
    const title = manifest ? "Clover’s UI extension" : "Clover’s plan";
    proposal.setAttribute("aria-label", manifest ? title : "Create Agent Session");
    const steps = h("div", { class: "clover-steps", tabIndex: 0 });
    if (manifest) {
      steps.append(h("div", { class: "clover-summary" }, summary));
      const tiles = contributes.filter(entry => entry.point === "city.tiles");
      if (tiles.length) steps.append(tileComparison(tiles));
      const cards = cardComparison(contributes);
      if (cards) steps.append(cards);
      steps.append(h("details", {}, h("summary", {}, "Review JSON"), h("code", {}, JSON.stringify(manifest, null, 2))));
    } else steps.textContent = plan;
    proposal.replaceChildren(h("strong", {}, title), steps,
      h("small", {}, hint), error, h("div", { class: "clover-actions" }, create, dismiss));
    proposal.hidden = false;
    log.scrollTop = log.scrollHeight;
  }
  async function ask(body, onReasoning) {
    for (;;) {
      let payload = JSON.stringify(body);
      if (body.queryId && new TextEncoder().encode(payload).length > 2 * 1024 * 1024) {
        payload = JSON.stringify({ chat: body.chat, queryId: body.queryId,
          result: { error: "Inspection exceeds Clover's 2 MiB limit. Request fewer rows or inspect an individual panel." } });
      }
      const response = await fetch("/.repotown/clover", {
        method: "POST", mode: "same-origin", redirect: "error", headers: { ...headers, "Content-Type": "application/json" },
        body: payload,
      });
      const result = await response.json();
      if (response.ok && Array.isArray(result.reasoning))
        for (const text of result.reasoning) if (typeof text === "string" && text.trim()) onReasoning(text);
      if (!response.ok || !result.queryId) return { response, result };
      const { chat, queryId, ui: { what = "ui", ref, panel, match, customOnly, limit, offset } } = result;
      try {
        const inspection = await query(viewer.debugId, what === "ui" ? { what, match, customOnly, limit, offset } :
          { what, ref, panel, limit, match, ...(["levels", "dashboardSnapshot"].includes(what) && { offset: offset ?? 0 }) });
        const approved = planetariums.manifest(tileId);
        body = { chat, queryId, result: what === "ui" ?
          { ...inspection, points: viewer.ui.points, approved,
            ...(gameDraft?.manifest.id === tileId && gameDraft.approved === approved && { draft: gameDraft.manifest }),
            projection: viewer.ui.cloverProjection } : inspection };
      } catch (error) {
        body = { chat, queryId, result: { error: error.message } };
      }
    }
  }
  toggle.onclick = () => form.hidden ? open() : hide();
  close.onclick = hide;
  host.addEventListener("keydown", event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!form.hidden || event.target.closest("input,textarea,select,[contenteditable],dialog,[role=dialog]:not(.ccity-fs),[role=alertdialog]")) return;
    if (event.key !== "/" && event.key.toLowerCase() !== "t") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) open(event.key === "/" ? "/" : "");
  }, true);
  input.oninput = () => {
    menuDismissed = false;
    suggest();
  };
  chat.onkeydown = event => {
    event.stopPropagation();
    if (event.isComposing) return;
    if (proposal.contains(event.target) && event.key !== "Escape") return;
    // Option can produce a symbol or a dead key rather than the letter K.
    const optionK = event.code === "KeyK" && !event.ctrlKey && !event.metaKey && !event.shiftKey && appleKeyboard(win);
    const picking = !menu.hidden && event.target === input;
    if (browse && event.altKey && (event.key.toLowerCase() === "k" || optionK)) browse.click();
    else if (picking && event.key === "Escape") {
      menuDismissed = true;
      closeMenu();
    } else if (event.key === "Escape") hide();
    else if (picking && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      highlight((active + (event.key === "ArrowUp" ? -1 : 1) + menuItems.length) % menuItems.length);
    } else if (picking && (event.key === "Tab" || (event.key === "Enter" && input.value.trim() !== menuItems[active].word))) {
      choose({ word: menuItems[active].word, value: menuItems[active].word, search: null });
    }
    else if (event.key === "Tab" && matches.length && event.target === input) {
      if (event.shiftKey && completion < 0) completion = 0;
      completion = (completion + (event.shiftKey ? -1 : 1) + matches.length) % matches.length;
      choose(matches[completion], true);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      if (cursor === history.length) draft = input.value;
      cursor = Math.max(0, Math.min(history.length, cursor + (event.key === "ArrowUp" ? -1 : 1)));
      replaceDraft(history[cursor] ?? draft);
      menuDismissed = true;
      suggest();
    } else if (event.key === "PageUp" || event.key === "PageDown") {
      log.scrollTop += (event.key === "PageUp" ? -1 : 1) * log.clientHeight;
    } else return;
    event.preventDefault();
  };
  function attachStudyCardToRow(row, initialText, initialCard) {
    const textSpan = h("span", {});
    renderText(textSpan, initialText, true);
    row.replaceChildren(bubble("Clover", null), textSpan);
    let cardEl = null;
    const updateInPlace = ({ statusText, card }) => {
      if (typeof statusText === "string") {
        textSpan.replaceChildren();
        renderText(textSpan, statusText, true);
      }
      if (card) {
        if (cardEl) cardEl.updateCard(card);
        else {
          cardEl = createCardElement(card);
          row.append(cardEl);
        }
      }
      messages.set(row, { who: "Clover", text: statusText ?? initialText, ...(card && { studyCard: card }) });
      log.scrollTop = log.scrollHeight;
    };
    const createCardElement = card => renderStudyCard(host.ownerDocument, card, {
      async onAction(action, currentCard) {
        try {
          if (action === "stop") {
            const stopped = await studiesController.handleCommand(`/studies cancel ${currentCard.runId || ""}`);
            updateInPlace({ statusText: stopped.text, card: stopped.card });
          } else if (action === "resume") {
            const resumed = await studiesController.handleCommand(`/studies resume ${currentCard.runId || ""}`, {
              onUpdate: updateInPlace,
            });
            updateInPlace({ statusText: resumed.text, card: resumed.card });
          } else if (action === "run") {
            const started = await studiesController.handleCommand(`/studies run ${currentCard.studyId}`, {
              onUpdate: updateInPlace,
            });
            updateInPlace({ statusText: started.text, card: started.card });
          } else if (action === "compare") {
            const compared = await studiesController.handleCommand(`/studies compare ${currentCard.runId || currentCard.studyId}`);
            updateInPlace({ statusText: compared.text, card: compared.card });
          } else if (action === "explain") {
            const explained = await studiesController.handleCommand(`/studies explain ${currentCard.runId || currentCard.studyId}`);
            updateInPlace({ statusText: explained.text, card: explained.card });
          }
        } catch (error) {
          message("Clover", error.message);
        }
      },
    });
    if (initialCard) {
      cardEl = createCardElement(initialCard);
      row.append(cardEl);
    }
    messages.set(row, { who: "Clover", text: initialText, ...(initialCard && { studyCard: initialCard }) });
    log.scrollTop = log.scrollHeight;
    return updateInPlace;
  }

  form.onsubmit = async event => {
    event.preventDefault();
    const text = input.value.trim();
    const local = builtins.get(text);
    const isStudiesCmd = !workshop && /^\/(?:studies|testing)(?:\s|$)/i.test(text);
    if (!text || text === "/" || (busy && !local && !isStudiesCmd)) return;
    const search = selectedSearch?.draft === input.value && selectedSearch.search;
    if (history.at(-1) !== text) history.push(text);
    if (history.length > 100) history.shift();
    cursor = history.length;
    replaceDraft("");
    suggest();
    input.focus({ preventScroll: true });
    if (workshop) {
      if (text === "/clear") return clearChat();
      message("You", text);
      const question = text.replace(/^\/pages(?:\s+|$)/i, "");
      message("Clover", local ?? (question.startsWith("/") ? workshopHelp : workshop(question)));
      return;
    }
    if (/^\/pages(?:\s|$)/i.test(text) || (pagesUrl && pagesRequest.test(text))) {
      message("You", text);
      if (!pagesUrl) message("Clover", "The Pages workshop is unavailable in this preview.");
      else {
        const row = message("Clover", "Build a visitor counter with HTML, CSS and JavaScript. Git and Pages stay local.");
        row.append("\n", h("a", { href: pagesUrl(), target: "_blank", rel: "noopener noreferrer" }, "Open Pages workshop"));
        log.scrollTop = log.scrollHeight;
      }
      return;
    }
    if (/^\/soc2(?:\s|$)/i.test(text)) {
      checkSoc2(text);
      return;
    }
    if (/^\/otel(?:\s|$)/i.test(text)) {
      // SQL literals and retained values are data, not Clover links, images or references.
      message("You", text, true, { literal: true });
      let reply;
      try { reply = otelReply(viewer, text.slice(5).trim()); }
      catch (error) { reply = `OTel query failed: ${error.message} Try /otel for examples.`; }
      message("Clover", reply, true, { literal: true });
      return;
    }
    if (text.startsWith("/") && runLocal(text, LOCAL_OP)) return;
    if (/^\/lab(?:\s|$)/.test(text)) {
      message("You", text);
      try {
        const draft = /^\/lab\s+draft\s+([\s\S]+)$/.exec(text);
        if (text !== "/lab" && !draft) throw new Error("Usage: /lab or /lab draft JSON");
        lab.open(draft ? parseLabDraft(draft[1]) : null);
      } catch (error) { message("Clover", `Could not open the Lab: ${error.message}`); }
      return;
    }
    if (/^\/studies(?:\s|$)/i.test(text)) {
      message("You", text);
      const row = message("Clover", "Loading studies…", false);
      let updateRow = null;
      let latestBuffered = null;
      try {
        const result = await studiesController.handleCommand(text, {
          onUpdate(update) {
            if (updateRow) updateRow(update);
            else latestBuffered = update;
          },
        });
        if (result.card) {
          updateRow = attachStudyCardToRow(row, result.text, result.card);
          if (latestBuffered) updateRow(latestBuffered);
        } else {
          row.replaceChildren(bubble("Clover", null));
          renderText(row, result.text, true);
          if (result.href && result.label) {
            row.append("\n", h("a", { href: result.href, target: "_blank", rel: "noopener noreferrer" }, result.label));
          }
          messages.set(row, { who: "Clover", text: result.text });
          log.scrollTop = log.scrollHeight;
        }
      } catch (error) {
        row.replaceChildren(bubble("Clover", null));
        renderText(row, error.message, true);
        messages.set(row, { who: "Clover", text: error.message });
        log.scrollTop = log.scrollHeight;
      }
      return;
    }
    const lesson = levelCommand.exec(text);
    if (lesson) {
      message("You", text);
      try {
        const { text: brief, practice } = describeLesson(viewer.debugId, lesson[1], lesson[2]);
        const row = message("Clover", brief);
        // A bare query string cannot be followed from chat; open the lesson beside this town like /studies does.
        if (practice) row.append("\n", h("a", { href: practice, target: "_blank", rel: "noopener noreferrer" }, "Practice this lesson"));
      }
      catch (error) { message("Clover", `${error.message}. Try /levels.`); }
      return;
    }
    const request = guideRequest(text);
    if (search) {
      message("You", text);
      if (viewer.ui.searches.includes(search)) {
        hide();
        const action = viewer.guide(`list:${search.id}`);
        if (action) {
          message("Clover", action.label);
          return;
        }
        open();
      }
      message("Clover", "That saved search is no longer available or has no matches.");
      return;
    }
    const question = blockerQuestion.exec(request ?? text);
    if (question) return explainPull(text, question[1] ?? question[2]);
    const testingRaw = getViewerTestingState(viewer);
    if (request === null && !text.startsWith("/")) {
      const testingReply = (testingRaw || !key) ? answerTestingQuestion(text, testingRaw) : null;
      if (testingReply) {
        message("You", text);
        message("Clover", testingReply);
        return;
      }
    }
    if (request !== null) {
      message("You", text);
      message("Clover", guideHelp);
      return;
    }
    if (!key) {
      message("You", text);
      const command = text.startsWith("/") && /^\/\S*/.exec(text)[0];
      message("Clover", command ? `${command} is not a command. Press / to list the commands. ${guideHelp}` : `Chat about GitHub needs the local preview with the Copilot SDK. ${guideHelp}`);
      return;
    }
    message("You", text);
    const waiting = message("Clover", "Thinking…", false);
    busy = true;
    updateSend();
    try {
      const { name, entities, people } = viewer.model;
      const items = [...entities, ...people].filter(e => e.kind !== "soc2")
        .map(({ id, kind, ref, label, state }) => ({ id, kind, ref, label, state }));
      const sanitizedTesting = sanitizeTestingState(testingRaw);
      if (sanitizedTesting?.hasTelemetry) {
        items.push({
          id: "testing-telemetry",
          kind: "observatory",
          ref: "testing",
          label: summarizeTestingItem(sanitizedTesting),
          state: "open",
        });
      }
      const town = sanitizedTesting?.hasTelemetry
        ? { name, live: !!viewer.world.live, items, testing: sanitizedTesting }
        : { name, live: !!viewer.world.live, items };
      const { response, result } = await ask({ chat: chatId, prompt: text, town },
        thought => reasoning(thought, waiting));
      if (response.status === 410 || response.status === 503) chatId = undefined;
      if (!response.ok) message("Clover", result.error);
      else {
        chatId = result.chat;
        let labReply = false;
        if (result.answer) {
          try {
            const draft = readLabReply(result.answer);
            if (draft) {
              labReply = true;
              const row = message("Clover", draft.text || `Drafted ${draft.design.title} for the Lab.`, false);
              row.append(" ", h("button", { type: "button", onclick: () => lab.open(draft.design) }, "Review Lab draft"));
              log.scrollTop = log.scrollHeight;
            } else if (result.studyCard) {
              const card = result.studyCard;
              studyContext.currentStudy = card.studyId ?? studyContext.currentStudy;
              if (card.referenceArm) studyContext.referenceArm = card.referenceArm;
              if (Array.isArray(card.selectedMetrics) && card.selectedMetrics.length) {
                studyContext.selectedMetrics = [...card.selectedMetrics];
              }
              if (card.runId) {
                const idx = studyContext.previousRuns.findIndex(r => r.runId === card.runId);
                if (idx >= 0) studyContext.previousRuns.splice(idx, 1);
                studyContext.previousRuns.unshift({
                  runId: card.runId,
                  studyId: card.studyId,
                  template: card.template ?? card.studyId,
                  status: card.status ?? "completed",
                  completedTrials: card.completedTrials ?? 0,
                  totalTrials: card.totalTrials ?? 0,
                  spec: { id: card.studyId },
                });
              }
              const row = message("Clover", result.answer, false);
              attachStudyCardToRow(row, result.answer, card);
            } else message("Clover", result.answer);
          } catch (error) {
            labReply = true;
            message("Clover", `I could not produce a valid Lab draft: ${error.message}`);
          }
        } else if (result.studyCard) {
          const row = message("Clover", result.studyCard.decision?.rationale || result.studyCard.title, false);
          attachStudyCardToRow(row, result.studyCard.decision?.rationale || result.studyCard.title, result.studyCard);
        }
        if (!labReply && (result.plan || result.contributes)) showProposal(result);
      }
    } catch {
      message("Clover", "Could not reach the local server. Press Up in chat to try again.");
    } finally {
      waiting.remove();
      busy = false;
      updateSend();
    }
  };
}
