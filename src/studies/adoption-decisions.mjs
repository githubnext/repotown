import { isDeepStrictEqual as same } from "node:util";
import { adoptionSeries } from "../engine/adoption-factorial.js";
import { arms, resolveTreatment } from "../engine/adoption-treatment.js";
import { mean, percentile, sum } from "../engine/experiment-statistics.js";
import { draws, minPairedSeeds } from "../engine/paired-difference.js";
import { random } from "../engine/util.js";
import { development, hazards, minutes as quotes } from "./adoption-calibration.mjs";
import { transferStudy } from "./adoption-transfer.mjs";

const policies = [...arms];
const capacity = "B+session";
const investment = "verificationVsAgentCapacity";
const adoption = ["B-A", "D-C", "F-E", "H-G"];
const reviewers = ["E-A", "F-B", "G-C", "H-D"];
const byKey = (keys, read) => Object.fromEntries(keys.map(k => [k, read(k)]));

function key({ agentHazard, minutes }) {
  if (!hazards.includes(agentHazard) || !quotes.includes(minutes))
    throw new Error("Unsupported adoption decision point");
  return `${agentHazard}:${minutes}`;
}

function normalize(points, read) {
  const total = sum(points.map(read));
  if (!Number.isFinite(total) || total <= 0) throw new Error("Invalid adoption population mass");
  return points.map(p => ({ ...p, weight: read(p) / total }));
}

function panel(rows, population, capacityRows) {
  if (!Array.isArray(rows) || !rows.length || !Array.isArray(population) || !population.length ||
      capacityRows !== undefined && !Array.isArray(capacityRows))
    throw new Error("Expected adoption observations and an accepted population");
  const seeds = [...new Set(rows.map(r => r.seed))].sort((a, b) => a - b);
  if (seeds.some(seed => development.includes(seed))) throw new Error("Development seeds cannot enter adoption decisions");
  const inputs = new Map(), cells = new Map(), weights = new Map();
  for (const p of population) {
    if (!Number.isFinite(p.weight) || p.weight < 0) throw new Error("Invalid adoption population weight");
    const id = key(p);
    weights.set(id, (weights.get(id) ?? 0) + p.weight);
  }
  function add(row, extraSession) {
    const { seed, arm, resolved, effective, inputs: scenario, values } = row;
    const id = key(resolved);
    const expected = resolveTreatment({ mask: arms.indexOf(arm), testingMode: "natural",
      agentHazard: resolved.agentHazard, verificationMinutes: resolved.minutes, extraSession });
    if (!same(expected, resolved) || !same(resolveTreatment(row.requested), resolved) ||
        !["defectLineage", "verificationDemand", "laborAccounting"].every(k => row.requested[k] === true) ||
        effective?.adopters !== expected.adopters || effective.reviewers !== expected.reviewers ||
        effective.reviewEffort !== expected.reviewEffort || effective.verificationMinutes !== expected.minutes ||
        scenario?.seed !== seed || extraSession && arm !== "B")
      throw new Error(`Unmatched adoption decision treatment ${id}/${arm}/${seed}`);
    const { verificationMinutes, ...fixed } = scenario;
    if (verificationMinutes !== resolved.minutes || !same(row.demand, fixed.demand) ||
        inputs.has(seed) && !same(inputs.get(seed), fixed))
      throw new Error(`Unmatched adoption decision inputs ${seed}`);
    inputs.set(seed, fixed);
    const { cleanMerges, merges, defectiveMerges, unfinishedDemand, extraPeerInspectionHours } = values;
    if (![cleanMerges, merges, defectiveMerges, unfinishedDemand].every(x => Number.isSafeInteger(x) && x >= 0) ||
        cleanMerges + defectiveMerges !== merges || !Number.isFinite(extraPeerInspectionHours) || extraPeerInspectionHours < 0)
      throw new Error(`Invalid adoption decision outcomes ${id}/${arm}/${seed}`);
    if (!["ada", "bea", "cam", "dev"].every(a => row.population[a].sessionLimit === (extraSession ? 2 : 1)))
      throw new Error(`Unmatched session limit ${id}/${arm}/${seed}`);
    if (!cells.has(id)) cells.set(id, { agentHazard: resolved.agentHazard, minutes: resolved.minutes,
      factorial: [], extra: new Map() });
    const { factorial, extra } = cells.get(id);
    if (!extraSession) factorial.push({ seed, arm, values: { cleanMerges, merges, unfinishedDemand, extraPeerInspectionHours } });
    else {
      const peak = row.tasks.peakDelegatedSessions;
      if (!seeds.includes(seed) || extra.has(seed) || ![0, 1, 2].includes(peak) ||
          !Number.isSafeInteger(values.concurrentAuthorTasks) || !Number.isSafeInteger(values.delegations) ||
          peak > values.concurrentAuthorTasks || peak > values.delegations || !peak && values.delegations)
        throw new Error(`Unmatched extra session ${id}/${seed}`);
      extra.set(seed, row);
    }
  }
  rows.forEach(row => add(row, false));
  if (capacityRows !== undefined) capacityRows.forEach(row => add(row, true));
  const points = [];
  for (const [id, { agentHazard, minutes, factorial, extra }] of cells) {
    const series = adoptionSeries(factorial, seeds);
    const weight = weights.get(id);
    if (capacityRows !== undefined && extra.size !== seeds.length)
      throw new Error(`Incomplete extra session panel ${id}`);
    if (weight > 0) {
      if (extra.size) for (const [metric, values] of Object.entries(series))
        values[capacity] = seeds.map(seed => extra.get(seed).values[metric]);
      const exposure = seeds.map((seed, i) => ({ seed, extraPeerInspectionHours: series.extraPeerInspectionHours.F[i],
        ...(extra.size && { peakDelegatedSessions: extra.get(seed).tasks.peakDelegatedSessions }) }));
      points.push({ agentHazard, minutes, weight, series, exposure });
    }
    weights.delete(id);
  }
  if ([...weights.values()].some(w => w > 0)) throw new Error("Missing accepted adoption decision point");
  points.sort((a, b) => a.agentHazard - b.agentHazard || a.minutes - b.minutes);
  return { seeds, points: normalize(points, p => p.weight) };
}

function estimate({ agentHazard, minutes, weight, series }, indices, metric, choices) {
  // Subtract paired counts before division so exact ties survive non-binary means.
  const totals = byKey(choices, a => sum(indices.map(i => series[metric][a][i])));
  const levels = byKey(choices, a => totals[a] / indices.length);
  const differences = byKey([...adoption, ...reviewers], ([a, , b]) => totals[a] - totals[b]);
  differences.adoption = mean(adoption.map(k => differences[k]));
  differences.reviewers = mean(reviewers.map(k => differences[k]));
  if (choices.includes(capacity)) differences[investment] = totals.F - totals[capacity];
  const effects = byKey(Object.keys(differences), k => differences[k] / indices.length);
  return { agentHazard, minutes, weight, levels, effects };
}

function summarize(points, contrasts) {
  const mass = sum(points.map(p => p.weight));
  const average = read => sum(points.map(p => p.weight * read(p))) / mass;
  const effects = byKey(contrasts, k => {
    const delta = average(p => p.effects[k]);
    const probabilityImproves = average(p => Number(p.effects[k] > 0));
    const probabilityWorsens = average(p => Number(p.effects[k] < 0));
    return { delta, probabilityImproves, probabilityWorsens,
      probabilityTied: average(p => Number(p.effects[k] === 0)),
      probabilityAboveMargin: average(p => Number(p.effects[k] > 1)),
      reversalFrequency: 2 * probabilityImproves * probabilityWorsens };
  });
  const choices = Object.keys(points[0].levels);
  const levels = byKey(choices, a => average(p => p.levels[a]));
  const expectedRegret = byKey(choices, a => average(p => Math.max(...Object.values(p.levels)) - p.levels[a]));
  return { effects, levels, expectedRegret };
}

function simulation(points, indices, choices, main) {
  if (indices.length < minPairedSeeds) return { status: "insufficient-evidence", draws: 0, ci95: null };
  const rng = random("adoption-decisions:paired-seeds:v1");
  const samples = Array.from({ length: draws }, () => {
    // Reuse each whole seed draw across the grid as well as across arms.
    const sample = indices.map(() => Math.floor(rng() * indices.length));
    return summarize(points.map(p => estimate(p, sample, "cleanMerges", choices)), main);
  });
  function interval(read) {
    const ordered = samples.map(read).sort((a, b) => a - b);
    return [percentile(ordered, .025), percentile(ordered, .975)];
  }
  return { status: "exploratory", draws, ci95: {
    effects: byKey(main, k => byKey(["delta", "probabilityImproves", "reversalFrequency"],
      field => interval(r => r.effects[k][field]))),
    expectedRegret: byKey(choices, a => interval(r => r.expectedRegret[a])),
  } };
}

/** Verified native observations; the separate convergence trial records share seed IDs, not policies. */
export function adoptionDecisions(rows, population, transferTrials = undefined, capacityRows = undefined) {
  const { seeds, points } = panel(rows, population, capacityRows);
  const choices = capacityRows ? [...policies, capacity] : policies;
  const main = ["adoption", "reviewers", ...(capacityRows ? [investment] : [])];
  const indices = seeds.map((_, i) => i);
  const accepted = points.map(p => ({ ...estimate(p, indices, "cleanMerges", choices),
    unfinishedDemand: byKey(choices, a => mean(p.series.unfinishedDemand[a])), exposure: p.exposure }));
  const exposure = accepted.flatMap(p => p.exposure);
  const fitted = summarize(accepted, [...main, ...adoption, ...reviewers]);
  const stress = read => summarize(normalize(accepted, read), main);
  const commonScope = transferTrials === undefined ? null : transferStudy(seeds, transferTrials);
  return {
    status: seeds.length < minPairedSeeds ? "insufficient-evidence" : "exploratory",
    seeds, metric: "cleanMerges", estimand: "policy-availability", fitted,
    verificationVsAgentCapacity: capacityRows ? { status: "availability-only", comparison: "F vs B+session",
      pairs: exposure.length, noSecondSession: exposure.filter(x => x.peakDelegatedSessions < 2).length,
      noExtraInspection: exposure.filter(x => x.extraPeerInspectionHours === 0).length,
      budgetMatched: false, realizedEffect: "unsupported" } :
      { status: "unsupported", probabilityImproves: null, reason: "No additional agent capacity arm." },
    priorSensitivity: {
      uniformAccepted: stress(() => 1),
      lowerHazard: stress(p => p.weight / p.agentHazard),
      higherHazard: stress(p => p.weight * p.agentHazard),
      shorterQuote: stress(p => p.weight / p.minutes),
      longerQuote: stress(p => p.weight * p.minutes),
    },
    uncertainty: {
      simulation: simulation(points, indices, choices, main),
      parameter: { accepted },
      measurement: { status: "proxy-sensitivity",
        allMerges: summarize(points.map(p => estimate(p, indices, "merges", choices)), main) },
      structural: { cleanDeliveryTransfer: "unsupported", commonScope },
    },
  };
}
