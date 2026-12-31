import { fields, freeze, whole } from "./playbooks/manifest.js";
import { fail, oneOf } from "./util.js";

// A missing observation is not a zero. Only the numeric study wire uses -1.
const fraction = (n, d) => d ? n / d : null;
const distinct = items => new Set(items).size;
const sum = items => items.reduce((n, item) => n + item, 0);
const mean = items => fraction(sum(items), items.length);
const grade = (unit, definition, scope = "attempt", version = 1) => ({ version, unit, definition, scope });
const panel = (unit, definition, version = 1) => grade(unit, definition, "matched panel", version);
const learning = definition => grade("fraction", definition, "scored learning probes");
export const gateVersion = 1;
export const policyVersion = 1;

export const gameplayGraders = freeze({
  uptime: grade("fraction", "Hours deployed and available divided by all observed working hours, including time before launch."),
  featureVelocity: grade("features/week", "Distinct working features delivered to an available service per observed week."),
  firstDecisionWeeks: grade("weeks", "Elapsed weeks before the first change to routing, staffing or an asset."),
  decisionDensity: grade("decisions/week", "State-changing player commands per observed week."),
  viableStrategies: panel("strategies", "Arms reaching the objective on at least half of matched seeds."),
  dominance: panel("fraction", "Largest share of seeds on which one arm beats all others on both uptime and feature velocity.", 2),
  diversity: grade("actions", "Distinct intervention types used."),
  repetitionShare: grade("fraction", "Interventions repeating an action on the same duty or campaign target set.", "attempt", 2),
  administrativeShare: grade("fraction", "Interventions spent on ownership, routing, repair and retirement."),
  waitingWeeks: grade("weeks", "Weeks with pending work and no legal intervention at the start."),
  firstChapterWeeks: grade("weeks", "First week meeting the opening chapter objective."),
  reachability: grade("binary", "All terminal objectives met without unresolved failure at the horizon."),
  peakPressure: grade("jobs", "Maximum unfinished duties plus undelivered product changes on the weekly difficulty curve."),
  scarceWeeks: grade("weeks", "Weeks closing with unserved reviews or work queued for runners."),
  outcomeDiversity: panel("outcomes", "Distinct final (success, uptime, feature velocity) tuples.", 2),
  accountingViolations: grade("weeks", "Weeks violating demand, service time, main checks or delivery accounting; not a proof of exploit resistance.", "attempt", 3),
  warningCoverage: grade("fraction", "Crisis onsets preceded by a warning on an earlier turn."),
  warningLeadRatio: grade("ratio", "Average warning lead divided by the configured intervention lead time."),
  recoveryOptions: grade("actions", "Mean distinct legal interventions on entering crisis, not guaranteed solutions."),
  recoveryCost: grade("USD", "Mean additional automation and vendor spend during completed recoveries."),
  recoveryWeeks: grade("weeks", "Mean duration of completed recoveries; unresolved episodes are censored."),
  unfairFailures: grade("events", "Terminal crisis without sufficient warning or an available response."),
  retainedAssets: grade("assets", "Active assets surviving the last observed chapter transition."),
  downstreamQueue: grade("jobs", "Product changes still in flight at cutoff."),
  maintenanceHours: grade("hours", "Paid human hours charged to workflow maintenance."),
  migrations: grade("events", "Transitions where an upstream queue shrinks and a downstream queue grows."),
  sustainability: grade("fraction", "Product changes delivered divided by total product demand."),
  financialSurvival: grade("binary", "No negative closing cash balance through cutoff."),
  responseHours: grade("hours", "Mean request-to-completion time for delivered duties, including manual recovery; open duties are censored."),
  withinShift: grade("fraction", "Fraction of all duty requests delivered within eight working hours, including outstanding duties in the denominator."),
  investmentReturn: grade("ratio", "Gross labor value less attributed costs, divided by attributed costs. No investment is missing."),
  opportunityCost: grade("USD", "Sum of the best positive one-week delay estimate still available at each close, not cash."),
  resourceEfficiency: grade("deliveries/$1000", "Working product changes per thousand dollars of metered enterprise spend."),
  tailMargin: grade("USD/week", "Operating profit per week in the last four observed weeks, or fewer if shorter."),
  exploitSignals: grade("weeks", "Scoring rewards a realized increase in a liability or unserved demand; inspect scoring weights."),
  voluntaryReplay: grade("binary", "Participant freely chose another attempt.", "human"),
  unaidedCompletion: grade("binary", "Participant completed without facilitator intervention.", "human"),
  causalUnderstanding: learning("Correct explanations / scored explanations."),
  counterfactualPrediction: learning("Correct predictions / scored predictions recorded before reveal."),
  skillGain: learning("Post-test accuracy minus pre-test accuracy."),
  transfer: learning("Accuracy on unfamiliar scenarios."),
  assistanceReduction: learning("Pre-test minus post-test fraction of unnecessary hints."),
  riskUnderstanding: learning("Correct automation risk and trade-off answers / scored answers."),
});

export function gradeAttempt({ rows, decisions, episodes, finished, success }) {
  const last = rows.at(-1);
  const completed = episodes.filter(e => e.end != null);
  const open = episodes.find(e => e.end == null);
  const changes = decisions.filter(d => d.week < rows.length);
  const interventions = changes.map(d => `${d.action}:${d.targets ? d.targets.toSorted().join(",") : d.task}`);
  const administration = changes.filter(d => !["actions", "shared", "agentic", "campaign", "prTests"].includes(d.action));
  const prior = rows.at(-5);
  return {
    financialSurvival: last ? Number(!last.insolvent) : null,
    responseHours: last?.responseHours >= 0 ? last.responseHours : null,
    withinShift: last?.withinShift >= 0 ? last.withinShift : null,
    investmentReturn: last ? fraction(last.savings, last.cost) : null,
    opportunityCost: sum(rows.map(r => r.delay)),
    resourceEfficiency: last ? fraction(last.product * 1000, last.spend) : null,
    tailMargin: last ? (last.profit - (prior?.profit ?? 0)) / Math.min(rows.length, 4) : null,
    exploitSignals: rows.filter(r => r.perverseReward).length,
    uptime: last?.uptime ?? null,
    featureVelocity: last?.featureVelocity ?? null,
    firstDecisionWeeks: changes[0]?.week ?? null,
    decisionDensity: fraction(changes.length, rows.length),
    diversity: distinct(changes.map(d => d.action)),
    repetitionShare: fraction(changes.length - distinct(interventions), changes.length),
    administrativeShare: fraction(administration.length, changes.length),
    waitingWeeks: rows.filter(r => r.waiting).length,
    firstChapterWeeks: rows.find(r => r.openingMet)?.week ?? null,
    reachability: finished ? Number(success) : null,
    peakPressure: last ? Math.max(...rows.map(r => r.outstanding + r.deliveryQueue)) : null,
    scarceWeeks: rows.filter(r => r.reviews || r.runners).length,
    accountingViolations: rows.filter(r => r.manual + r.accepted + r.outstanding !== r.requests ||
      r.outstanding < 0 || r.product > r.productDemand || r.value !== r.product * 10 + r.accepted + r.manual ||
      r.productDemand !== r.featureDemand + r.week || r.deliveryQueue + r.product !== r.productDemand ||
      r.features > r.rawFeatures || r.rawFeatures > r.featureDemand || r.features + r.unfinishedFeatures !== r.featureDemand ||
      r.product > r.deployments - r.escapes || r.outages !== r.recoveries + r.openOutages ||
      r.mainBlockedHours > r.week * 40 || r.mainFailures + r.deployments > r.mainTestHours ||
      r.mainTestHours + r.testRunnerHours > r.runnerHours ||
      r.availableHours + r.preDeploymentHours + r.outageHours !== r.week * 40).length,
    warningCoverage: fraction(episodes.filter(e => e.lead > 0).length, episodes.length),
    warningLeadRatio: mean(episodes.map(e => e.lead / e.required)),
    recoveryOptions: mean(episodes.map(e => e.options)),
    recoveryCost: mean(completed.map(e => e.cost)),
    recoveryWeeks: mean(completed.map(e => e.end - e.start)),
    unfairFailures: finished ? Number(!!open && (open.lead < open.required || !open.options)) : null,
    retainedAssets: rows.findLast(r => r.retained != null)?.retained ?? null,
    downstreamQueue: last?.deliveryQueue ?? null,
    maintenanceHours: last?.maintenance ?? null,
    migrations: rows.filter((r, i) => {
      const prev = rows[i - 1];
      return prev && (r.outstanding < prev.outstanding && r.deliveryQueue > prev.deliveryQueue ||
        r.runners < prev.runners && r.reviews > prev.reviews);
    }).length,
    sustainability: last ? fraction(last.product, last.productDemand) : null,
  };
}

export function scenarioReferences(arms, preferred) {
  if (!arms.every(name => /^[^/]+\/[^/]+$/.test(name))) return null;
  const references = new Map();
  for (const arm of arms) {
    const scenario = arm.split("/")[0];
    if (arm === preferred || !references.has(scenario)) references.set(scenario, arm);
  }
  return references;
}

export function gradeStrategies(trials, arms, seeds) {
  if (arms.length < 2 || !seeds.length || distinct(arms) !== arms.length || distinct(seeds) !== seeds.length ||
      trials.length !== arms.length * seeds.length) return null;
  const references = scenarioReferences(arms, arms[0]);
  if (references) {
    const scenarios = [...references.keys()];
    return { scenarios: Object.fromEntries(scenarios.map(scenario => {
      const group = arms.filter(name => name.startsWith(`${scenario}/`));
      const label = name => name.split("/")[1];
      return [scenario, gradeStrategies(trials.filter(t => group.includes(t.arm)).map(t => ({ ...t, arm: label(t.arm) })),
        group.map(label), seeds)];
    })) };
  }
  const wins = new Map(arms.map(arm => [arm, 0])), reached = new Map(wins), accepted = new Map(wins);
  const outcomes = new Set();
  for (const seed of seeds) {
    const group = trials.filter(t => t.seed === seed);
    if (group.length !== arms.length || arms.some(arm => !group.some(t => t.arm === arm))) return null;
    if (group.some(({ state }) => ![0, 1].includes(state?.reachability) ||
      !Number.isFinite(state.uptime) || state.uptime < 0 || state.uptime > 1 ||
      !Number.isFinite(state.featureVelocity) || state.featureVelocity < 0)) return null;
    for (const { arm, state } of group) {
      reached.set(arm, reached.get(arm) + state.reachability);
      if (state.gameAccepted === 1) accepted.set(arm, accepted.get(arm) + 1);
      outcomes.add(JSON.stringify([state.reachability, state.uptime, state.featureVelocity]));
      if (group.every(t => t.arm === arm || state.uptime > t.state.uptime && state.featureVelocity > t.state.featureVelocity))
        wins.set(arm, wins.get(arm) + 1);
    }
  }
  const viable = arms.filter(name => reached.get(name) * 2 >= seeds.length);
  return { viableStrategies: viable.length, viable, wins: Object.fromEntries(wins), gatePasses: Object.fromEntries(accepted),
    dominance: Math.max(...wins.values()) / seeds.length, outcomeDiversity: outcomes.size };
}

const instruments = {
  "GUESS-18": ["usability", "narratives", "engrossment", "enjoyment", "creativeFreedom",
    "audioAesthetics", "personalGratification", "socialConnectivity", "visualAesthetics"],
  PENS: ["autonomy", "competence", "relatedness", "presence", "intuitiveControls"],
};

// Accept de-identified, externally scored dimensions. Never generate items,
// impute answers, rescore licensed instruments or pool them with policy runs.
export function participantEvidence({ cohort, questionnaires = [], probes = {}, voluntaryReplay = undefined, unaidedCompletion = undefined }) {
  if (typeof cohort !== "string" || !/^[a-z0-9-]{1,48}$/.test(cohort)) fail("Expected a cohort code");
  if (!Array.isArray(questionnaires) || questionnaires.length > 2) fail("Expected at most two instruments");
  const scores = {};
  for (const row of questionnaires) {
    fields(row, ["instrument", "protocol", "dimensions"], "questionnaire");
    const id = oneOf(row.instrument, Object.keys(instruments), "instrument");
    if (scores[id] || typeof row.protocol !== "string" || !row.protocol.trim() || row.protocol.length > 160)
      fail("Expected one published scoring protocol reference per instrument");
    fields(row.dimensions, instruments[id], id);
    const values = Object.values(row.dimensions);
    if (!values.length || !values.every(Number.isFinite)) fail("Expected externally scored dimensions");
    scores[id] = structuredClone(row);
  }
  const keys = ["causalUnderstanding", "counterfactualPrediction", "pre", "post", "transfer", "hintsBefore", "hintsAfter", "riskUnderstanding"];
  fields(probes, keys, "probes");
  const rate = key => {
    const pair = probes[key];
    if (pair == null) return null;
    if (!Array.isArray(pair) || pair.length !== 2) fail(`Expected [correct, total] for ${key}`);
    return whole(pair[0], 0, whole(pair[1], 1, 10000, key), key) / pair[1];
  };
  const difference = (a, b) => a == null || b == null ? null : a - b;
  for (const value of [voluntaryReplay, unaidedCompletion])
    if (value !== undefined && typeof value !== "boolean") fail("Expected a human observation (true or false)");
  return { cohort, scores, voluntaryReplay: voluntaryReplay ?? null, unaidedCompletion: unaidedCompletion ?? null, educational: {
    causalUnderstanding: rate("causalUnderstanding"), counterfactualPrediction: rate("counterfactualPrediction"),
    skillGain: difference(rate("post"), rate("pre")), transfer: rate("transfer"),
    assistanceReduction: difference(rate("hintsBefore"), rate("hintsAfter")), riskUnderstanding: rate("riskUnderstanding"),
  } };
}
