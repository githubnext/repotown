import { binaryContrast, binaryDesign, bootstrap, mean } from "./experiment-statistics.js";
import { initialAgentCandidates, testingSimulation, testingStudySettings } from "./testing-study.js";
import { fail } from "./util.js";

export const verificationControl = Object.freeze({
  strategy: "ai-generated", orgArchetype: "saas", agentSharePct: 85,
  sameAgentForTests: 1, differentModelFamily: 0, independentSpec: 0,
  propertyValidation: 0, humanAssertionReviewPct: 15, testingBudgetHours: 24,
});

const verificationLevels = {
  sameAgentForTests: [1, 0], differentModelFamily: [0, 1], independentSpec: [0, 1],
  propertyValidation: [0, 1], humanAssertionReviewPct: [15, 80], agentSharePct: [85, 30],
  testingBudgetHours: [24, 36],
};

export function validateTestingSeeds(seeds) {
  if (!Array.isArray(seeds) || !seeds.length || new Set(seeds).size !== seeds.length ||
      seeds.some(seed => !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)) {
    fail("Testing comparisons require nonempty, distinct uint32 seeds");
  }
}

const changed = (a, b) => Object.keys({ ...a, ...b }).filter(k => a[k] !== b[k]);

// Audit the effective settings, not arm labels or omitted defaults. A comparison
// of policies is valid even when its individual mechanisms are not identified.
export function testingTreatmentAudit(arms, reference) {
  const base = testingStudySettings(arms[reference]);
  const comparisons = Object.entries(arms).filter(([name]) => name !== reference).map(([arm, config]) => {
    const settings = testingStudySettings(config);
    const factors = changed(base, settings);
    const candidates = initialAgentCandidates(settings);
    const generation = candidates > 0;
    const workloadChanges = factors.filter(k =>
      ["agentSharePct", "orgArchetype", "interfaceVolatilityPct", "releasePerWeek"].includes(k));
    const coupledBom = (generation || initialAgentCandidates(base) > 0) &&
      factors.some(k => ["sameAgentForTests", "differentModelFamily"].includes(k));
    const confounded = factors.length > 1 || workloadChanges.length > 0 || coupledBom;
    return {
      arm, factors, workloadChanges, coupledBom, confounded, agentGenerationEnabled: generation,
      initialAgentCandidates: candidates,
      interpretation: !factors.length ? "equivalent-settings" : confounded ? "total-policy-only" : "single-setting",
    };
  });
  return {
    reference, comparisons,
    unsupported: [
      "Bundled contrasts do not identify individual mechanisms. Equal seeds alone do not guarantee equal intake.",
      "Legacy generator identity and family switches can also replace BOM materials; initial candidate counts precede adaptive reallocation.",
      "Agent generation, reviewed candidates and realized effort must be measured; disabled generation is not zero error risk.",
      "Synthetic comparisons do not establish statistical independence, external effectiveness or settlement of unpaid maintenance.",
    ],
  };
}

const round = value => Number(value.toFixed(4));

function pairedEffect(values, key, active = true) {
  const ci = bootstrap(values, `testing:paired:${key}`);
  const leaveOneOut = values.length > 1
    ? values.map((_, i) => mean(values.filter((_, j) => j !== i))) : [];
  return {
    pairs: values.length, delta: round(mean(values)), ci95: ci?.map(round) ?? null,
    leaveOneOutRange: leaveOneOut.length ? [round(Math.min(...leaveOneOut)), round(Math.max(...leaveOneOut))] : null,
    decision: !active ? "inactive" : values.length < 4 ? "insufficient-evidence" :
      values.every(v => v === 0) ? "no-observed-difference" : ci[0] <= 0 && ci[1] >= 0 ? "inconclusive" :
        mean(values) < 0 ? "lower-in-simulation" : "higher-in-simulation",
  };
}

function runPanel(arms, seeds, steps, controls = {}) {
  validateTestingSeeds(seeds);
  if (!Number.isInteger(steps) || steps < 1 || steps > 156) fail("Invalid paired testing horizon");
  const workload = { ...arms.control, maxHorizonWeeks: Math.max(4, steps) };
  const blocks = {};
  const summaries = {};
  for (const [arm, config] of Object.entries(arms)) {
    const rows = seeds.map((seed, index) => {
      const model = testingSimulation(seed, { ...config, maxHorizonWeeks: workload.maxHorizonWeeks }, { workload, ...controls });
      for (let i = 0; i < steps; i++) model.advance();
      const { escapedDefects, regressionRecurrence, automationRoi, testingCost, assetDecay } = model.measures();
      const { workloadDigest, ...exposure } = model.exposure();
      const row = { workloadDigest, ...exposure, escapedDefects, regressionRecurrence, automationRoi, testingCost, assetDecay };
      if (Object.values(row).some(value => !Number.isFinite(value))) fail(`Missing testing measurement: ${arm}/${seed}`);
      if (arm !== "control") {
        const control = blocks.control[index];
        for (const k of ["workloadDigest", "revisions", "introducedDefects", "runnerCapacity", "teamCapacityHours", "existingAssets", "openingBacklogUsd"]) {
          if (row[k] !== control[k]) fail(`Unmatched ${k}: ${arm}/${seed}`);
        }
      }
      return row;
    });
    blocks[arm] = rows;
    summaries[arm] = Object.fromEntries(Object.keys(rows[0]).filter(k => k !== "workloadDigest")
      .map(k => [k, round(mean(rows.map(row => row[k])))]));
  }
  const compare = (arm, reference = "control", metric = "escapedDefects", active = true) => ({
    arm, reference, metric, factors: changed(arms[reference], arms[arm]),
    ...pairedEffect(blocks[arm].map((row, i) => row[metric] - blocks[reference][i][metric]), `${reference}:${arm}:${metric}`, active),
  });
  return {
    blocks, compare,
    report: {
      seeds: [...seeds], steps, workloadDigests: blocks.control.map(row => row.workloadDigest),
      settings: arms, exposure: summaries,
    },
  };
}

export function pairedVerificationEffects({ seeds, steps = 16, levels = {} }) {
  const factors = Object.keys(verificationLevels);
  for (const [name, pair] of Object.entries(levels)) {
    if (!factors.includes(name) || !Array.isArray(pair) || pair.length !== 2 || pair[0] !== verificationControl[name] ||
        pair[1] === pair[0] || !Number.isInteger(pair[1])) fail(`Invalid verification levels: ${name}`);
  }
  const design = { ...verificationLevels, ...levels };
  const arms = { control: verificationControl };
  for (const name of factors) {
    // A different model is only feasible with a separate verification actor.
    const reference = name === "differentModelFamily" ? arms.sameAgentForTests : arms.control;
    arms[name] = { ...reference, [name]: design[name][1] };
  }
  const factorials = [["sameAgentForTests", "independentSpec"], ["propertyValidation", "humanAssertionReviewPct"]];
  for (const names of factorials) {
    arms[names.join("+")] = { ...arms.control, ...binaryDesign(names, design).at(-1) };
  }
  arms.bundle = { ...arms.differentModelFamily, independentSpec: design.independentSpec[1],
    humanAssertionReviewPct: design.humanAssertionReviewPct[1], propertyValidation: design.propertyValidation[1] };
  const { blocks, compare, report } = runPanel(arms, seeds, steps);
  const effects = factors.map(name => {
    const reference = name === "differentModelFamily" ? "sameAgentForTests" : "control";
    const exposure = report.exposure[name];
    const active = name === "agentSharePct" ? exposure.agentAuthoredRevisions !== report.exposure.control.agentAuthoredRevisions :
      name === "testingBudgetHours" ? exposure.humanWorkloadHours !== report.exposure.control.humanWorkloadHours :
      name === "propertyValidation" ? exposure.propertyChecks > 0 :
      name === "humanAssertionReviewPct" ? exposure.humanReviews > 0 : exposure.agentAuthorCandidates > 0;
    return compare(name, reference, "escapedDefects", active);
  });
  const factorial = factorials.map(([a, b]) => {
    const cells = ["control", a, b, `${a}+${b}`];
    const active = factor => effects.find(e => e.arm === factor).decision !== "inactive";
    const contrast = (left, right) => pairedEffect(seeds.map((_, i) =>
      binaryContrast(cells.map(id => blocks[id][i]), [a, b], left, right, r => r.escapedDefects)
    ), `${a}:${b}:${left}:${right}`, active(left) && active(right));
    return { factors: [a, b], main: { [a]: contrast(a, a), [b]: contrast(b, b) }, interaction: contrast(a, b) };
  });
  return {
    ...report, effects, factorial, bundle: compare("bundle"),
    estimand: "Paired change in escaped defects on fixed intake; downstream discovery, repair and realized effort may differ.",
    limitation: "Exploratory marginal 95% bootstrap intervals, not simultaneous claims. No unique decomposition or empirical ranking.",
  };
}

export function pairedMaintenanceEffects(volatility, starvation, seeds) {
  const churn = runPanel({ control: volatility.baselineConfig, interfaceOnly: volatility.treatmentConfig },
    seeds, volatility.steps, { interfaceOnly: true });
  const control = starvation.baselineConfig;
  const starved = { ...control, maintenanceSharePct: starvation.treatmentConfig.maintenanceSharePct };
  const fixedTotal = runPanel({ control, starved }, seeds, starvation.steps);
  const fixedCreation = runPanel({ control, starved }, seeds, starvation.steps, { fixedCreation: true });
  const describe = (panel, treatment) => ({
    ...panel.report, effects: ["escapedDefects", "automationRoi", "maintenanceSpendUsd", "maintenanceBacklogUsd",
      "assetsCreated", "existingAssetQuality"].map(metric => panel.compare(treatment, "control", metric)),
  });
  return {
    interfaceOnly: describe(churn, "interfaceOnly"),
    fixedTotal: describe(fixedTotal, "starved"),
    fixedCreation: describe(fixedCreation, "starved"),
  };
}
